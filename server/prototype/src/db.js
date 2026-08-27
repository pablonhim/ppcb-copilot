// Schema + connection. Mirrors spec §10.2 "Suggested Data Model" and §10.4
// `ingestion_jobs`. Uses Node's built-in SQLite so the prototype has zero
// dependencies; every table maps 1:1 to the PostgreSQL/pgvector design.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

let _db = null;

export const SCHEMA = `
PRAGMA foreign_keys = ON;

/* The org chart is a three-level tree: BRANCH > DEPARTMENT > EMPLOYEE.
 *
 * A department belongs to exactly one branch, so an employee's branch is
 * DERIVED from their department rather than stored on the user — there is one
 * place a person's location is recorded, and it cannot contradict itself.
 *
 * The CODE stays UNIQUE BANK-WIDE, not per branch: it is the middle segment of
 * every doc_code the department issues (POL-CMP-0001) and those are permanent
 * (BR-11). Two departments called "Credit" under different branches therefore
 * need distinct codes (CRE and, say, CCV-CRE).
 *
 * branch_id is nullable in the DDL but REQUIRED by the application. SQLite
 * cannot add a NOT NULL column to an existing table, so declaring it NOT NULL
 * here would give a fresh database a stricter schema than a migrated one — a
 * trap worth more than the constraint. It is enforced in exactly one place
 * instead, src/admin.js, and migrate() below backfills any row that predates
 * the column. */
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  branch_id INTEGER REFERENCES branches(id));

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, full_name TEXT NOT NULL,
  email TEXT, password_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, name TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id INTEGER NOT NULL REFERENCES roles(id), perm_key TEXT NOT NULL,
  PRIMARY KEY (role_id, perm_key));

CREATE TABLE IF NOT EXISTS user_roles (
  user_id INTEGER NOT NULL REFERENCES users(id), role_id INTEGER NOT NULL REFERENCES roles(id),
  PRIMARY KEY (user_id, role_id));

-- managed = 1 grants Doc-Manager scope over that department ("dept" in §9.0)
CREATE TABLE IF NOT EXISTS user_departments (
  user_id INTEGER NOT NULL REFERENCES users(id), dept_id INTEGER NOT NULL REFERENCES departments(id),
  managed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, dept_id));

-- §8.4: doc types are setting-managed and carry behavior (prefix + forced approval)
CREATE TABLE IF NOT EXISTS doc_types (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  prefix TEXT NOT NULL, forces_approval INTEGER NOT NULL DEFAULT 0);

/* Branches — the ROOT of the org chart. Departments hang off a branch
 * (departments.branch_id above) and employees off a department, so this is where
 * a person's location ultimately comes from.
 *
 * PPCBank's own documents use this code space: a teller is "[122122] Reaksa
 * Soem" at "Chroy Changvar Branch[0133]". Departments still own documents and
 * drive access rules (BR-04) — the tree adds WHERE a department sits, it does
 * not move document ownership onto the branch. */
CREATE TABLE IF NOT EXISTS branches (
  id INTEGER PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,               -- PPCBank uses four digits: 0100, 0133
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'BRANCH'
    CHECK (kind IN ('HEAD_OFFICE','BRANCH','PROVINCIAL','SUB_BRANCH')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));

-- Permanent identity (BR-11 / versioning Part 2 §2.1): doc_code never changes
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY, doc_code TEXT UNIQUE NOT NULL, title TEXT NOT NULL,
  dept_id INTEGER NOT NULL REFERENCES departments(id),
  doc_type_id INTEGER NOT NULL REFERENCES doc_types(id),
  language TEXT NOT NULL DEFAULT 'en', owner_user_id INTEGER REFERENCES users(id),
  downloadable INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));

-- Lifecycle lives on the revision, never on the document (BR-11)
CREATE TABLE IF NOT EXISTS revisions (
  id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents(id),
  revision TEXT NOT NULL,
  rev_major INTEGER NOT NULL, rev_minor INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN
    ('DRAFT','PENDING_APPROVAL','SCHEDULED','ACTIVE','SUPERSEDED','RETIRED')),
  effective_date TEXT, published_date TEXT, superseded_date TEXT,
  replaced_by INTEGER REFERENCES revisions(id),
  change_summary TEXT, approval_required INTEGER NOT NULL DEFAULT 0,
  content_hash TEXT, file_ref TEXT, source_text TEXT,
  uploaded_by INTEGER REFERENCES users(id), review_due TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (document_id, revision));

-- level 1=doc summary, 2=chapter summary, 3=clause source text (Epic C / §10.3)
-- index_kind ACTIVE vs ARCHIVE is the dual-index design (BR-08)
CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY, revision_id INTEGER NOT NULL REFERENCES revisions(id),
  level INTEGER NOT NULL CHECK (level IN (1,2,3)),
  parent_id INTEGER REFERENCES chunks(id),
  clause_no TEXT, heading TEXT, ordinal INTEGER NOT NULL DEFAULT 0,
  text TEXT NOT NULL, token_count INTEGER NOT NULL DEFAULT 0,
  embedding BLOB, index_kind TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (index_kind IN ('STAGING','ACTIVE','ARCHIVE')));
CREATE INDEX IF NOT EXISTS idx_chunks_lookup ON chunks(index_kind, level, revision_id);

-- BR-04 / §9.1 union access rules
CREATE TABLE IF NOT EXISTS doc_access (
  id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents(id),
  rule_type TEXT NOT NULL CHECK (rule_type IN ('ALL_STAFF','DEPT','ROLE','USER')),
  target_id INTEGER, granted_by INTEGER REFERENCES users(id),
  granted_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_doc_access_doc ON doc_access(document_id);

CREATE TABLE IF NOT EXISTS doc_access_audit (
  id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents(id),
  actor_id INTEGER REFERENCES users(id), change_json TEXT NOT NULL,
  changed_at TEXT NOT NULL DEFAULT (datetime('now')));

-- §10.4 exact implementation shape
CREATE TABLE IF NOT EXISTS ingestion_jobs (
  id INTEGER PRIMARY KEY, revision_id INTEGER NOT NULL REFERENCES revisions(id),
  scope TEXT NOT NULL CHECK (scope IN ('FULL','DIFF')),
  state TEXT NOT NULL CHECK (state IN
    ('QUEUED','PROCESSING','VERIFYING','INDEXED','NEEDS_REVIEW','FAILED')),
  stage TEXT CHECK (stage IN ('PARSING','CHUNKING','SUMMARIZING','EMBEDDING','COMMIT')),
  total_units INTEGER NOT NULL DEFAULT 0, done_units INTEGER NOT NULL DEFAULT 0,
  stage_progress TEXT,
  attempts INTEGER NOT NULL DEFAULT 0, error_code TEXT, error_detail TEXT,
  quality_flags TEXT,
  changed_clauses INTEGER, total_clauses INTEGER,
  heartbeat_at TEXT, started_at TEXT, finished_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));

-- BR-13a four-eyes enforced in the schema itself, not only in code
CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY, revision_id INTEGER NOT NULL REFERENCES revisions(id),
  required INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  submitted_by INTEGER NOT NULL REFERENCES users(id),
  decided_by INTEGER REFERENCES users(id), decided_at TEXT, comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (decided_by IS NULL OR decided_by <> submitted_by));

/* ---------------------------------------------------------------------------
 * APPROVAL LINE (approval_steps)
 *
 * The single-approver model above came from BR-13's "four-eyes" wording. The
 * real PPCBank circular POU-019/0826 carries FIVE sequential signatures —
 * Officer, Unit Manager, Unit Manager, Senior Manager, Senior Manager — and the
 * bank's own CBS runs an ordered line per business category
 * (Teller -> Chief Teller -> Branch Manager, statuses 01:Requested ->
 * 02:Approving -> 03:Approve). One approver was never going to be enough.
 *
 * A revision with no rows here behaves exactly as before, so the existing
 * single-approver flow is untouched.
 * ------------------------------------------------------------------------- */
CREATE TABLE IF NOT EXISTS approval_steps (
  id INTEGER PRIMARY KEY,
  approval_id INTEGER NOT NULL REFERENCES approvals(id),
  seq INTEGER NOT NULL,                    -- 1-based position in the line
  role_label TEXT NOT NULL,                -- 'Officer', 'Unit Manager', 'Senior Manager'
  assignee_id INTEGER REFERENCES users(id),-- NULL = anyone holding role_label
  status TEXT NOT NULL DEFAULT 'WAITING'
    CHECK (status IN ('WAITING','CURRENT','APPROVED','REJECTED','RETURNED')),
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT, comment TEXT,
  UNIQUE (approval_id, seq));

CREATE INDEX IF NOT EXISTS idx_steps_approval ON approval_steps(approval_id, seq);

-- BR-05 / BR-12: qa_logs is both the audit record and the user history view
CREATE TABLE IF NOT EXISTS qa_logs (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  question TEXT NOT NULL, answer TEXT NOT NULL,
  cited_chunk_ids TEXT NOT NULL DEFAULT '[]', cited_revision_ids TEXT NOT NULL DEFAULT '[]',
  citations_json TEXT NOT NULL DEFAULT '[]',
  tokens_in INTEGER NOT NULL DEFAULT 0, tokens_out INTEGER NOT NULL DEFAULT 0,
  cost REAL NOT NULL DEFAULT 0, cache_hit INTEGER NOT NULL DEFAULT 0,
  refused INTEGER NOT NULL DEFAULT 0, include_old INTEGER NOT NULL DEFAULT 0,
  scope_json TEXT, latency_ms INTEGER NOT NULL DEFAULT 0,
  trace_json TEXT,
  provider TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_qa_user ON qa_logs(user_id, created_at DESC);

-- §10.6 semantic cache. perm_doc_ids = documents cited, used for BR-04b scoping.
CREATE TABLE IF NOT EXISTS answer_cache (
  id INTEGER PRIMARY KEY, question TEXT NOT NULL, question_norm TEXT NOT NULL,
  embedding BLOB NOT NULL, answer TEXT NOT NULL,
  citations_json TEXT NOT NULL, older_json TEXT NOT NULL DEFAULT '[]',
  cited_chunk_ids TEXT NOT NULL,
  cited_revision_ids TEXT NOT NULL, perm_doc_ids TEXT NOT NULL,
  include_old INTEGER NOT NULL DEFAULT 0, refused INTEGER NOT NULL DEFAULT 0,
  /* The scope filter the question was asked under, canonicalised (see
   * answer.js scopeKeyOf). Part of the cache KEY, exactly like include_old: an
   * answer found while narrowed to one department is not the answer to the same
   * question asked bank-wide, and serving one for the other made the scope
   * chips look broken on every repeated question. '' = unnarrowed. */
  scope_key TEXT NOT NULL DEFAULT '',
  tokens_in INTEGER DEFAULT 0, tokens_out INTEGER DEFAULT 0, cost REAL DEFAULT 0,
  hits INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL, invalidated_at TEXT, invalidated_reason TEXT);

CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY, qa_log_id INTEGER NOT NULL REFERENCES qa_logs(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  vote TEXT NOT NULL CHECK (vote IN ('UP','DOWN')), comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));

-- Wall 7: append-only. Triggers make UPDATE/DELETE impossible for everyone,
-- Super Admin included (BR-05 "no exemptions").
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY, actor_id INTEGER, actor_name TEXT,
  category TEXT NOT NULL,
  action TEXT NOT NULL, target TEXT, detail_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log
  BEGIN SELECT RAISE(ABORT, 'audit_log is append-only (BR-05 / Wall 7)'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log
  BEGIN SELECT RAISE(ABORT, 'audit_log is append-only (BR-05 / Wall 7)'); END;

CREATE TABLE IF NOT EXISTS eval_sets (
  id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, description TEXT);
CREATE TABLE IF NOT EXISTS eval_items (
  id INTEGER PRIMARY KEY, set_id INTEGER NOT NULL REFERENCES eval_sets(id),
  question TEXT NOT NULL, expected_doc_code TEXT, expected_clause TEXT,
  expect_refusal INTEGER NOT NULL DEFAULT 0, as_user TEXT);
CREATE TABLE IF NOT EXISTS eval_runs (
  id INTEGER PRIMARY KEY, set_id INTEGER NOT NULL REFERENCES eval_sets(id),
  started_at TEXT NOT NULL DEFAULT (datetime('now')), finished_at TEXT,
  total INTEGER DEFAULT 0, passed INTEGER DEFAULT 0, accuracy REAL DEFAULT 0,
  avg_chunks REAL DEFAULT 0, fabricated INTEGER DEFAULT 0, notes TEXT);
CREATE TABLE IF NOT EXISTS eval_results (
  id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES eval_runs(id),
  item_id INTEGER NOT NULL REFERENCES eval_items(id), passed INTEGER NOT NULL,
  got_doc_code TEXT, got_clause TEXT, chunk_count INTEGER, refused INTEGER,
  detail TEXT);

-- Chat grouping for the staff-facing UI. A conversation is only a grouping over
-- qa_logs: the log rows remain the audit record (BR-05) and the user still
-- cannot delete them (BR-12).
CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_conv_user ON conversations(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
/* Superseded by src/session.js: tokens are signed and carry the user id, so
 * there is nothing to look up and no row to write. The table is left in the
 * schema because an existing database has one and dropping it would make a
 * migrated database differ from a fresh one for no gain — nothing reads it. */
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
`;

/* file_ref used to hold an ABSOLUTE path, which pinned a database to the machine
 * that wrote it: every source card read "source file not available on this
 * server" anywhere else, and "anywhere else" includes every Vercel instance,
 * since the seed runs in the build container and the function runs from /var/task.
 *
 * Rewrites those rows to the portable form config.js resolves (samples/... and
 * uploads/...). Keyed on the LAST "prototype/" segment so a path written under
 * any checkout directory converts, and idempotent so it is free to run on every
 * open. A row it cannot place is left alone rather than mangled.
 */
function portableFileRefs(db) {
  let rows;
  try { rows = db.prepare('SELECT id, file_ref FROM revisions WHERE file_ref IS NOT NULL').all(); }
  catch { return; }   // table not created yet on a first-ever open
  const upd = db.prepare('UPDATE revisions SET file_ref = ? WHERE id = ?');
  let moved = 0;
  for (const r of rows) {
    const ref = String(r.file_ref);
    if (ref.startsWith('samples/') || ref.startsWith('uploads/')) continue;  // already portable
    // A Windows-written path uses backslashes; compare on one separator.
    const norm = ref.split(String.fromCharCode(92)).join('/');
    const at = norm.toLowerCase().lastIndexOf('/prototype/');
    const tail = at >= 0 ? norm.slice(at + '/prototype/'.length) : norm;
    let next = null;
    if (tail.startsWith('samples/')) next = tail;
    else if (tail.startsWith('data/uploads/')) next = `uploads/${tail.slice('data/uploads/'.length)}`;
    if (!next || next === ref) continue;
    upd.run(next, r.id);
    moved++;
  }
  if (moved) console.log('[db] rewrote %d absolute file_ref path(s) to portable form', moved);
}

export function getDb() {
  if (_db) return _db;
  if (config.dbFile !== ':memory:') fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
  _db = new DatabaseSync(config.dbFile);
  _db.exec(SCHEMA);
  migrate(_db);
  portableFileRefs(_db);
  return _db;
}

// Idempotent additive migrations, so an existing data/policy.db keeps working
// without a reseed. Each ALTER throws harmlessly if the column already exists.
function migrate(db) {
  const adds = [
    `ALTER TABLE answer_cache ADD COLUMN older_json TEXT NOT NULL DEFAULT '[]'`,
    // Scope is part of the cache key. See the answer_cache DDL above.
    `ALTER TABLE answer_cache ADD COLUMN scope_key TEXT NOT NULL DEFAULT ''`,
    // Approval routing: NULL = any Approval Manager in the owning department
    // (the BR-13 / E1 default). A JSON array of user ids = routed to those
    // named approvers only.
    `ALTER TABLE approvals ADD COLUMN assigned_to TEXT`,
    // Chat grouping (see conversations above).
    `ALTER TABLE qa_logs ADD COLUMN conversation_id INTEGER`,
    // PPCBank Groupware circular metadata, from the real POU-019/0826 sample:
    // the bank's own document number, its distribution list, and the document
    // it references. See src/chunk.js circularHeader().
    `ALTER TABLE documents ADD COLUMN bank_doc_no TEXT`,
    `ALTER TABLE revisions ADD COLUMN distribution TEXT`,
    `ALTER TABLE revisions ADD COLUMN reference_no TEXT`,
    // A circular carries its user guide as a separate file (152 pages in the
    // sample). Attachments belong to the revision that issued them.
    `ALTER TABLE revisions ADD COLUMN attachment_refs TEXT NOT NULL DEFAULT '[]'`,
    /* Superseded by departments.branch_id: the org chart is now
     * BRANCH > DEPARTMENT > EMPLOYEE and a person's branch is derived from
     * their department. The column is left in place on an existing database
     * because audit rows already written reference the value it held, and BR-05
     * says history is never rewritten — but nothing reads it any more. */
    `ALTER TABLE users ADD COLUMN branch_id INTEGER REFERENCES branches(id)`,
    // Deactivating beats deleting: audit rows and document ownership reference
    // these rows forever (BR-05), so they are retired, not removed.
    `ALTER TABLE departments ADD COLUMN active INTEGER NOT NULL DEFAULT 1`,
    // The parent branch. See the departments DDL above for why it is not
    // declared NOT NULL.
    `ALTER TABLE departments ADD COLUMN branch_id INTEGER REFERENCES branches(id)`,
  ];
  for (const sql of adds) {
    try { db.exec(sql); } catch { /* column already present */ }
  }

  /* Backfill: every department that predates the parent-branch column belongs
   * to head office, which is what it meant when departments were a bank-wide
   * axis. Done here rather than in the seed so an existing data/policy.db is
   * consistent without a reseed. */
  try {
    const ho = db.prepare(
      `SELECT id FROM branches WHERE kind = 'HEAD_OFFICE' ORDER BY code LIMIT 1`).get();
    if (ho) db.prepare('UPDATE departments SET branch_id = ? WHERE branch_id IS NULL').run(ho.id);
  } catch { /* branches table not created yet on a first run; the seed handles it */ }
}

export function closeDb() { if (_db) { _db.close(); _db = null; } }

/** Run fn inside a transaction; used for the BR-11 atomic publish. */
export function tx(fn) {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try { const out = fn(db); db.exec('COMMIT'); return out; }
  catch (e) { try { db.exec('ROLLBACK'); } catch { /* already rolled back */ } throw e; }
}

export const all = (sql, ...p) => getDb().prepare(sql).all(...p);
export const one = (sql, ...p) => getDb().prepare(sql).get(...p);
export const run = (sql, ...p) => getDb().prepare(sql).run(...p);
