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

CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL);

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
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
`;

export function getDb() {
  if (_db) return _db;
  if (config.dbFile !== ':memory:') fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
  _db = new DatabaseSync(config.dbFile);
  _db.exec(SCHEMA);
  migrate(_db);
  return _db;
}

// Idempotent additive migrations, so an existing data/policy.db keeps working
// without a reseed. Each ALTER throws harmlessly if the column already exists.
function migrate(db) {
  const adds = [
    `ALTER TABLE answer_cache ADD COLUMN older_json TEXT NOT NULL DEFAULT '[]'`,
    // Approval routing: NULL = any Approval Manager in the owning department
    // (the BR-13 / E1 default). A JSON array of user ids = routed to those
    // named approvers only.
    `ALTER TABLE approvals ADD COLUMN assigned_to TEXT`,
    // Chat grouping (see conversations above).
    `ALTER TABLE qa_logs ADD COLUMN conversation_id INTEGER`,
  ];
  for (const sql of adds) {
    try { db.exec(sql); } catch { /* column already present */ }
  }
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
