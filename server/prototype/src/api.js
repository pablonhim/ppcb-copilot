// HTTP API. Every route names the ONE permission key that guards it, per §8.0(4):
// "frontend renders by key, backend enforces the same key on every API. UI
// hiding is convenience; the API check is the real security boundary."
import fs from 'node:fs';
import path from 'node:path';
import { all, one, run } from './db.js';
import { config, resolveRef, asDay } from './config.js';
import { loadPrincipal, require_, can, managesDept, PermissionError, PERMS, ROLE_PERMS, ROLE_NAMES, ROLE_SUMMARY, LANDING, rankRoles, permsForRole, ADMIN_KEYS } from './rbac.js';
import { audit, listAudit, exportCsv, auditCount, REFUSAL_ACTIONS } from './audit.js';
import { inspectPrompt } from './guardrail.js';
import * as lifecycle from './lifecycle.js';
import * as pipeline from './pipeline.js';
import * as cache from './cache.js';
import * as answerSvc from './answer.js';
import * as evalSvc from './eval.js';
import { scopeChips, permittedDocumentIds } from './retrieval.js';
import { providerName } from './llm.js';
import * as parse from './parse.js';
import { verifyHash } from './hash.js';
import * as admin from './admin.js';
import * as session from './session.js';
import { catalogue as i18nCatalogue } from './i18n.js';
import { signinCatalogue } from './i18n-signin.js';
import { adminCatalogue } from './i18n-admin.js';

// ---------------------------------------------------------------- auth
// Hashing lives in ./hash.js so src/admin.js can use it too (api.js imports
// admin.js, so the dependency cannot run the other way).
export { makeHash } from './hash.js';

function login(username, password) {
  const u = one('SELECT * FROM users WHERE username = ? AND active = 1', username);
  if (!u || !verifyHash(password, u.password_hash)) return null;
  // Signed, not stored: see src/session.js for why there is no longer a row.
  const token = session.issue(u.id);
  audit({ id: u.id, full_name: u.full_name }, 'AUTH', 'LOGIN', u.username, null);
  return { token, principal: loadPrincipal(u.id) };
}

function principalFor(req) {
  const userId = session.verify(session.tokenFrom(req));
  if (!userId) return null;
  /* EC-09: the permitted set is resolved per REQUEST, never carried in the
   * token, so a department transfer takes effect on the next question — and
   * loadPrincipal returns null for a deactivated account, so a token issued
   * before the account was switched off stops working immediately. */
  return loadPrincipal(userId);
}

// ---------------------------------------------------------------- menu (§8.1)
/** Hidden, not disabled: items the role cannot use are simply absent. */
function menuFor(p) {
  /* Each screen also reports the permission keys it was BUILT from, collected as
   * they are consulted rather than listed by hand beside it — a hand-written list
   * is a second copy of the gates, and a second copy drifts. roleSurface() reads
   * them to work out which screen a role is actually FOR; the rail ignores them.
   *
   * opens() starts a screen and RESETS the collection, so a top-level key that
   * came back false cannot leak into the next screen's list. has() appends.
   */
  let gates = [];
  const has = (k) => { gates.push(k); return can(p, k); };
  const opens = (...keys) => { gates = [...keys]; return keys.some((k) => can(p, k)); };
  const m = [];
  const screen = (entry) => { m.push({ ...entry, keys: [...new Set(gates)] }); gates = []; };
  /* Dashboard first, above the workspace screens: it is the overview the rest
     drill down from, and the command palette lists the menu in THIS order, so
     the sidebar and the palette have to agree on what leads. Roles without a
     dashboard key simply start at Ask. */
  if (opens('DASH.VIEW', 'DASH.INDEXQUEUE.OWN')) {
    screen({ key: 'admin', icon: '📊', label: 'Dashboard', reduced: !has('DASH.VIEW'), children: [
      { label: 'KPI cards', visible: has('DASH.VIEW') },
      { label: 'Indexing queue & status' },
      { label: 'Token usage & cost per department', visible: has('DASH.VIEW') },
      { label: 'Evaluation runs & accuracy trend', visible: has('DASH.VIEW') },
      { label: 'Run evaluation set', visible: has('DASH.EVAL.RUN') },
      { label: 'Cache statistics / clear cache', visible: has('DASH.VIEW') },
    ].filter((c) => c.visible !== false) });
  }
  /* Asking is the CHAT client's job, not the workspace's.
   *
   * Both surfaces had an Ask screen, which meant two places to ask the same
   * question, two histories to look through and two sets of scope chips to keep
   * in step — the chat rail links here and the workspace rail links there. The
   * workspace keeps what only it can do: documents, approvals, audit, settings.
   *
   * Hidden from the menu, not deleted: the screen and its route still work, so
   * a bookmark keeps functioning and nothing about the permission model changes
   * (ASK.QUERY is still what /ask checks).
   */
  if (opens('DOC.VIEW')) {
    screen({ key: 'library', icon: '📚', label: 'Document Library', children: [
      { label: 'Browse / filter documents' },
      { label: 'Document detail (clauses, index status)' },
      { label: 'Version history (supersede chain)' },
      { label: 'Upload new document', visible: has('DOC.UPLOAD') },
      { label: 'Upload new revision', visible: has('DOC.REVISE') },
      { label: 'Retire / supersede document', visible: has('DOC.RETIRE') },
      { label: 'Search Access tab', visible: has('DOC.ACCESS.VIEW') },
      { label: 'Trigger re-index / OCR review', visible: has('DOC.REINDEX') },
    ].filter((c) => c.visible !== false) });
  }
  if (opens('APPROVAL.QUEUE.VIEW')) {
    screen({ key: 'approvals', icon: '✔', label: 'Approvals', children: [
      { label: has('APPROVAL.DECIDE') ? 'Pending queue (own department)' : 'My submissions (status only)' },
      { label: 'Review screen — clause-level diff', visible: has('APPROVAL.DECIDE') },
      { label: 'Approval history', visible: has('APPROVAL.HISTORY.VIEW') },
    ].filter((c) => c.visible !== false) });
  }
  if (opens('AUDIT.VIEW')) {
    screen({ key: 'audit', icon: '🛡', label: 'Audit Logs', children: [
      { label: 'Q&A logs' }, { label: 'Document lifecycle log' },
      { label: 'Access change log' }, { label: 'Admin action log' },
      { label: 'Export (CSV, watermarked)', visible: has('AUDIT.EXPORT') },
    ].filter((c) => c.visible !== false) });
  }
  if (opens('ADMIN.USERS')) {
    screen({ key: 'settings', icon: '⚙', label: 'Settings', children: [
      { label: 'Users & role assignment' }, { label: 'Roles & permission keys' },
      { label: 'Departments' }, { label: 'Document types & code scheme' },
      { label: 'LLM / embedding configuration' }, { label: 'Cache & retention policies' },
      { label: 'Evaluation set management' },
    ] });
  }
  /* No gate at all: everyone has a profile, which is why it can never be the
     screen that tells you what a role is for. gates is already empty here. */
  screen({ key: 'profile', icon: '👤', label: 'My Profile', children: [
    { label: 'My departments & roles (read-only)' }, { label: 'Language preference' },
  ] });
  return m;
}

/**
 * What a role actually SEES after signing in — for the sign-in screen.
 *
 * menuFor() builds the ADMIN workspace menu, and a role holding no
 * administration key never gets there: sign-in sends them to the chat client
 * instead, because every administration item would be hidden and the workspace
 * would be an empty shell (§8.0(1), ADMIN_KEYS).
 *
 * So advertising "Document Library" to Staff was a promise about a screen they
 * are redirected away from. They read documents through the citations on an
 * answer, not from the library screen — which is a different thing and worth
 * saying differently.
 */
/**
 * The screen a role is FOR.
 *
 * Read flat, five panels of four-to-six chips say the roles are much the same.
 * They are not: one chip on each panel is the reason the role exists. The
 * Approval Manager holds no upload key at all — Approvals IS the role. The
 * Auditor changes nothing anywhere, so Audit Logs is theirs. Bolding that one
 * chip is the difference between a list and an explanation.
 *
 * DERIVED, not listed. A "strong point per role" table would be a second copy
 * of the permission model, and a second copy drifts — grant Settings to a new
 * role and the table still says Super Admin alone. So the signature is the
 * screen gated by the RAREST key this role holds, counted across the roles that
 * actually exist: literally "the screen fewest others can do this on".
 *
 * A screen with no gate (My Profile) can never win, and a screen whose every key
 * everybody holds is not a distinction — which is why Staff, who hold nothing
 * rare, fall through to the surface they land on instead.
 */
const ALL_ROLE_KEYS = Object.keys(ROLE_PERMS);
const holdersOf = (key) => ALL_ROLE_KEYS
  .filter((r) => permsForRole(r).includes(key)).length;

function markSignature(menu, perms) {
  const scored = menu.map((m) => {
    const held = (m.keys || []).filter((k) => perms.includes(k));
    return {
      key: m.key,
      /* Infinity, not 0: an ungated screen must lose the comparison, never win it. */
      rarity: held.length ? Math.min(...held.map(holdersOf)) : Infinity,
      /* The Dashboard REPORTS on the other screens — indexing queue, cost,
         evaluation runs, cache — so its rare keys are rare because the screens
         they report on are. It ties with Settings for Super Admin and with Audit
         Logs for the Auditor, and in both cases the other screen is the answer.
         So it loses ties. It does not lose outright: a role whose ONLY rare key
         is a dashboard key really is a dashboard role, and would still win. */
      overview: m.key === "admin",
    };
  });
  /* One winner, not a set. Two bold chips on a panel is two answers to a
     question that has one. */
  const best = [...scored].sort((a, b) => a.rarity - b.rarity
    || Number(a.overview) - Number(b.overview))[0];
  /* Rarity equal to the number of roles means every role holds it, which
     distinguishes nobody — Staff land here, and fall through to the chat. */
  const tells = best && Number.isFinite(best.rarity) && best.rarity < ALL_ROLE_KEYS.length;
  return menu.map((m) => ({ ...m, signature: tells && m.key === best.key }));
}
function roleSurface(roleKey) {
  const perms = permsForRole(roleKey);
  const has = (k) => perms.includes(k);
  const canAdmin = ADMIN_KEYS.some(has);
  const workspace = canAdmin ? markSignature(menuFor({ perms }), perms) : [];
  /* Every role can ask questions, and the workspace rail links to the chat
   * unconditionally — so an administrator gets BOTH surfaces, not one. Only the
   * landing differs: no administration key means the workspace would be an
   * empty shell, so sign-in goes straight to the chat instead. */
  /* Each entry carries the KEY as well as the English label. The sign-in screen
   * is bilingual (see i18n-signin.js) and looks these up; an entry with no
   * translation falls back to the label, so a screen added later appears in
   * English rather than as a raw key. */
  return {
    /* Both named for an administrator, because one sign-in reaches both: the
       workspace is where they land and the rail links straight to the chat.
       Staff get the chat alone — the workspace would be an empty shell, so
       sign-in never takes them there. */
    landsIn: canAdmin
      ? 'Admin workspace + Policy Assistant (chat)'
      : 'Policy Assistant (chat)',
    landsInKey: canAdmin ? 'where.both' : 'where.chat',
    workspace: workspace.map((m) => ({
      key: `screen.${m.key}`, label: m.label, signature: m.signature,
    })),
    chat: [
      /* Staff hold no key any other role lacks, so nothing in their workspace
         could be bolded — they have no workspace. Asking IS the role, which is
         what their summary says in words, so the signature falls through to
         here. For every other role the point is upstairs, and bolding a chat
         chip as well would say they have two. */
      { key: 'chat.ask', label: 'Ask', signature: !workspace.some((m) => m.signature) },
      ...(has('ASK.HISTORY.OWN') ? [{ key: 'chat.history', label: 'My conversations' }] : []),
      ...(has('DOC.VIEW') ? [{ key: 'chat.sources', label: 'Cited sources' }] : []),
      ...(has('DOC.DOWNLOAD') ? [{ key: 'chat.files', label: 'Original files' }] : []),
      { key: 'chat.password', label: 'Change password' },
      { key: 'chat.profile', label: 'My profile' },
    ],
  };
}

// ---------------------------------------------------------------- approvals
/**
 * One filter contract for BOTH approval lists, deliberately shaped like the
 * library's: a text key, a status, and a date range.
 *
 * The range is on the SUBMITTED date, not the decided date, because submitted
 * is the one date every row has — a pending row has not been decided yet. A
 * range whose meaning changed depending on whether the row happened to be
 * decided would be a filter that quietly lies about what it searched, which is
 * the same failure as a scope chip that means different things on two screens.
 */
/* The statuses either list can be filtered to. PENDING selects the queue and
 * APPROVED / REJECTED select the history, because those are the same field on
 * the same table — the page shows them as two sections, the data does not. */
const APPROVAL_STATUSES = [
  { key: 'ALL', label: 'ALL' },
  { key: 'PENDING', label: '⏳ PENDING' },
  { key: 'APPROVED', label: '✓ APPROVED' },
  { key: 'REJECTED', label: '✕ REJECTED' },
];
const APPROVAL_STATUS_KEYS = APPROVAL_STATUSES.map((x) => x.key);

const approvalKey = (r) => [r.doc_code, r.title, r.revision,
  r.uploader, r.submitted_by_name, r.decided_by_name, r.change_summary]
  .filter(Boolean).join(" ").toLowerCase();

/** Text key + submitted-date range. Status is applied by each route. */
function approvalMatches(r, { q, fromDay, toDay }) {
  if (q && !approvalKey(r).includes(q)) return false;
  if (fromDay || toDay) {
    const day = (r.created_at || "").slice(0, 10);
    if (!day) return false;
    if (fromDay && day < fromDay) return false;
    if (toDay && day > toDay) return false;
  }
  return true;
}

const approvalFilterFrom = (qp) => ({
  q: (qp.get("q") || "").trim().toLowerCase() || null,
  fromDay: asDay(qp.get("from")),
  toDay: asDay(qp.get("to")),
});

// ---------------------------------------------------------------- library
function libraryRows(p, { q = null, deptId = null, status = null, from = null, to = null } = {}) {
  /* The range applies to the EFFECTIVE date of the revision on show — when the
   * rule started to apply, which is the date a person means when they ask what
   * was in force. Not the upload date, which is an administrative fact about
   * the file. A document with no effective date cannot satisfy a range, so it
   * drops out while one is set rather than being quietly kept. */
  const fromDay = asDay(from);
  const toDay = asDay(to);
  const permitted = permittedDocumentIds(p);
  // Auditor sees all document METADATA for oversight (§8.1 note 2); everyone
  // else is limited to their permitted set.
  const seeAllMetadata = can(p, 'AUDIT.VIEW') || can(p, 'ADMIN.USERS');
  const rows = all(
    `SELECT d.id, d.doc_code, d.title, d.dept_id, d.downloadable, dep.name AS dept_name,
            dt.name AS doc_type_name, dt.forces_approval
       FROM documents d JOIN departments dep ON dep.id = d.dept_id
       JOIN doc_types dt ON dt.id = d.doc_type_id ORDER BY d.doc_code`);
  const out = [];
  for (const d of rows) {
    if (!seeAllMetadata && !permitted.has(d.id)) continue;          // BR-04 invisibility
    if (deptId && d.dept_id !== Number(deptId)) continue;
    if (q && !`${d.doc_code} ${d.title}`.toLowerCase().includes(String(q).toLowerCase())) continue;
    const chain = lifecycle.versionChain(d.id);
    const current = chain.find((r) => r.status === 'ACTIVE') || chain[0];
    const job = current ? one(
      'SELECT * FROM ingestion_jobs WHERE revision_id = ? ORDER BY id DESC LIMIT 1', current.id) : null;
    const badge = current ? pipeline.badgeFor(current, job) : { badge: 'NONE', label: '—' };
    if (status && badge.badge !== status) continue;
    if (fromDay || toDay) {
      const eff = current?.effective_date || null;
      if (!eff) continue;
      if (fromDay && eff < fromDay) continue;
      if (toDay && eff > toDay) continue;
    }
    // One call, not two: describeAccess runs several queries, and at 100+
    // documents calling it twice per row doubles the library load for nothing.
    const acc = lifecycle.describeAccess(d.id);
    out.push({
      ...d,
      access: acc.summary,
      accessShort: acc.short,
      current: current ? {
        revisionId: current.id, revision: current.revision, status: current.status,
        effectiveDate: current.effective_date, clauseCount: current.clause_count,
        changeSummary: current.change_summary,
        // Who filed THIS revision. Null where the uploader row has gone.
        uploadedBy: current.uploaded_by_name || null,
        uploadedById: current.uploaded_by || null,
      } : null,
      pending: chain.filter((r) => r.status === 'PENDING_APPROVAL' || r.status === 'DRAFT' || r.status === 'SCHEDULED')
        .map((r) => ({ revisionId: r.id, revision: r.revision, status: r.status })),
      revisionCount: chain.length,
      indexStatus: badge,
      job: job ? { id: job.id, state: job.state, stage: job.stage, scope: job.scope,
        progress: pipeline.computeProgress(job), qualityFlags: JSON.parse(job.quality_flags || 'null'),
        changedClauses: job.changed_clauses, totalClauses: job.total_clauses,
        errorCode: job.error_code, errorDetail: job.error_detail } : null,
      canManage: managesDept(p, d.dept_id),
    });
  }
  return out;
}

/**
 * Is this revision generated demonstration text rather than a real document?
 *
 * The demo corpus uses PPCBank's real product names, which is exactly why the UI
 * has to say so wherever the text is shown. The marker is written into the
 * document itself by src/make-corpus.js, above the first chapter, so it is never
 * chunked and never citable — this just surfaces it as a flag the UI can badge.
 * A document PPCBank uploads has no marker and is never badged.
 */
const SPECIMEN_MARK = 'SPECIMEN — GENERATED DEMONSTRATION DOCUMENT';
const isSpecimen = (text) => !!text && text.slice(0, 600).includes(SPECIMEN_MARK);

function documentDetail(p, id) {
  const d = one(
    `SELECT d.*, dep.name AS dept_name, dt.name AS doc_type_name, dt.forces_approval
       FROM documents d JOIN departments dep ON dep.id = d.dept_id
       JOIN doc_types dt ON dt.id = d.doc_type_id WHERE d.id = ?`, id);
  if (!d) throw Object.assign(new Error('document not found'), { status: 404 });
  const permitted = permittedDocumentIds(p);
  const seeAllMetadata = can(p, 'AUDIT.VIEW') || can(p, 'ADMIN.USERS');
  // BR-04: a restricted document is invisible — same 404 as a nonexistent one.
  if (!permitted.has(d.id) && !seeAllMetadata) throw Object.assign(new Error('document not found'), { status: 404 });

  const chain = lifecycle.versionChain(id);
  const withJobs = chain.map((r) => {
    const job = one('SELECT * FROM ingestion_jobs WHERE revision_id = ? ORDER BY id DESC LIMIT 1', r.id);
    const appr = one('SELECT * FROM approvals WHERE revision_id = ? ORDER BY id DESC LIMIT 1', r.id);
    // versionChain deliberately withholds file_ref (a server path). The UI only
    // needs to know a file exists and what kind it is, to offer the viewer.
    const fref = one('SELECT file_ref FROM revisions WHERE id = ?', r.id)?.file_ref || null;
    const kind = fref ? path.extname(fref).slice(1).toUpperCase() : null;
    return {
      ...r,
      hasFile: !!fref,
      fileKind: kind,
      specimen: isSpecimen(one('SELECT source_text FROM revisions WHERE id = ?', r.id)?.source_text),
      indexStatus: pipeline.badgeFor(r, job),
      job: job ? { id: job.id, state: job.state, stage: job.stage, scope: job.scope,
        progress: pipeline.computeProgress(job),
        qualityFlags: JSON.parse(job.quality_flags || 'null'),
        changedClauses: job.changed_clauses, totalClauses: job.total_clauses,
        errorCode: job.error_code, errorDetail: job.error_detail } : null,
      approval: appr ? { status: appr.status, submittedBy: appr.submitted_by,
        decidedBy: appr.decided_by, decidedAt: appr.decided_at, comment: appr.comment } : null,
    };
  });
  const active = chain.find((r) => r.status === 'ACTIVE');
  const clauses = active ? all(
    `SELECT id, clause_no, heading, token_count, substr(text,1,400) AS excerpt, index_kind
       FROM chunks WHERE revision_id = ? AND level = 3 ORDER BY ordinal`, active.id) : [];
  /* How often this document has actually answered a question, and what staff
   * made of those answers.
   *
   * Joined through cited_revision_ids rather than matched on the JSON text: the
   * ids are a JSON array, and a LIKE '%3%' would count revision 3 for every
   * answer that cited 13 or 30. json_each turns the array into rows so the join
   * is an equality on an integer.
   *
   * It counts the DOCUMENT, not the revision on show — an answer that quoted
   * rev 1.0 is still this document being used, and hiding it when 2.0 publishes
   * would make the number reset for no reason a reader could see.
   */
  const answered = all(
    `SELECT DISTINCT q.id
       FROM qa_logs q
      WHERE q.refused = 0
        AND EXISTS (SELECT 1 FROM json_each(q.cited_revision_ids) je
                      JOIN revisions r ON r.id = je.value
                     WHERE r.document_id = ?)`, id).map((r) => r.id);
  const votes = answered.length
    ? one(`SELECT SUM(vote = 'UP') up, SUM(vote = 'DOWN') down
             FROM feedback WHERE qa_log_id IN (${answered.map(() => '?').join(',')})`, ...answered)
    : { up: 0, down: 0 };
  return {
    document: d,
    revisions: withJobs,
    clauses,
    // Answers this document produced, and how staff rated them.
    usage: { answers: answered.length, up: Number(votes?.up || 0), down: Number(votes?.down || 0) },
    access: can(p, 'DOC.ACCESS.VIEW') ? lifecycle.describeAccess(id) : null,
    accessHistory: can(p, 'DOC.ACCESS.VIEW') ? lifecycle.accessHistory(id) : null,
    canManage: managesDept(p, d.dept_id),
    nextRevision: { major: lifecycle.nextRevision(id, 'MAJOR'), minor: lifecycle.nextRevision(id, 'MINOR') },
  };
}

// ---------------------------------------------------------------- upload
/** The sample corpus, newest first, excluding the generated demo subfolder. */
function sampleCorpus() {
  try {
    return fs.readdirSync(config.samplesDir, { withFileTypes: true })
      .filter((e) => e.isFile() && parse.supportedExtensions.includes(path.extname(e.name).toLowerCase()))
      .map((e) => e.name)
      .sort();
  } catch { return []; }
}

export function saveUpload({ filename, contentBase64, samplePath }) {
  if (samplePath) {
    const p = path.resolve(config.samplesDir, path.basename(samplePath));
    if (!fs.existsSync(p)) throw Object.assign(new Error(`sample not found: ${samplePath}`), { status: 400 });
    return p;
  }
  if (!filename || !contentBase64) throw Object.assign(new Error('filename and contentBase64 (or samplePath) required'), { status: 400 });

  /* PPCBank's own upload rules, quoted verbatim from the CBS check dialog in
   * the user guide it supplied:
   *   "File size can't be bigger than 50MB!"
   *   "File name can't contain special characters!"
   *   "File name length allow only 100 characters!"
   *   "File can't be uploaded from network drive!"
   *
   * Staff are already trained on these, and enforcing the SAME limits here
   * means a file the bank's own systems accept is a file this one accepts.
   * Rejecting early with the bank's own wording beats a generic 413 after the
   * whole payload has been read. (The network-drive rule is client-side by
   * nature — the server never sees where the bytes came from — so it is
   * documented rather than enforced.) */
  const base = path.basename(filename);
  /* Format first, before the name and size checks: "that is not a Word or PDF
     file" is the useful answer, and it is true regardless of what else is
     wrong with the name. */
  const ext = path.extname(base).toLowerCase();
  if (!config.upload.accept.includes(ext)) {
    throw Object.assign(new Error(
      `${ext || 'that'} is not an accepted format — upload Word (.docx) or PDF`), { status: 400 });
  }
  if (base.length > config.upload.maxFilenameChars) {
    throw Object.assign(new Error(
      `file name is ${base.length} characters — the limit is ${config.upload.maxFilenameChars}`), { status: 400 });
  }
  if (/[^\w.\- ()]/.test(base)) {
    throw Object.assign(new Error(
      'file name contains special characters — use letters, digits, spaces, dot, hyphen, underscore and brackets only'),
    { status: 400 });
  }
  const bytes = Buffer.from(contentBase64, 'base64');
  if (bytes.length > config.upload.maxBytes) {
    throw Object.assign(new Error(
      `file is ${(bytes.length / 1048576).toFixed(1)} MB — the limit is ${config.upload.maxBytes / 1048576} MB`),
    { status: 413 });
  }

  const dir = config.uploadsDir;
  fs.mkdirSync(dir, { recursive: true });
  const safe = `${Date.now()}_${base.replace(/[^\w.\-]/g, '_')}`;
  const dest = path.join(dir, safe);
  fs.writeFileSync(dest, bytes);
  return dest;
}

// ---------------------------------------------------------------- routes
const json = (res, status, body) => {
  const s = JSON.stringify(body, null, 2);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(s) });
  res.end(s);
};

export async function handleApi(req, res, url, body) {
  const seg = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const method = req.method;
  const qp = url.searchParams;

  // ---- unauthenticated ---------------------------------------------------
  if (seg[0] === 'login' && method === 'POST') {
    const r = login(body.username, body.password);
    if (!r) return json(res, 401, { error: 'invalid credentials' });
    res.setHeader('set-cookie', session.cookieFor(r.token, req));
    return json(res, 200, { token: r.token, user: r.principal, menu: menuFor(r.principal) });
  }
  // Boot-time probe. Deliberately 200 whether or not a session exists: /api/me
  // must stay a 401 for unauthenticated callers (correct REST, and the smoke
  // test relies on it), but the client should not have to provoke a 401 — and a
  // red console error — just to find out whether to show the login screen.
  if (seg[0] === 'session' && method === 'GET') {
    const p0 = principalFor(req);
    return json(res, 200, p0
      ? { authenticated: true, user: p0, menu: menuFor(p0), provider: providerName() }
      : { authenticated: false });
  }
  /* UI language for the staff assistant. Unauthenticated on purpose: the
   * sign-in card is itself translated, so the catalogue has to be readable
   * before anyone has signed in — and a 401 here would trip the clients' own
   * "401 means the session died" rule while drawing the login screen. */
  /* Before the bare /i18n route below, which would otherwise swallow both of
     these — the same ordering trap /me/password hit. */
  if (seg[0] === 'i18n' && seg[1] === 'admin' && method === 'GET') {
    /* Unauthenticated like the others. It carries no data — only the chrome of
       a workspace whose every route checks its own permission key — and the
       client fetches it while drawing the shell, before /me has resolved. */
    return json(res, 200, adminCatalogue(qp.get('lang')));
  }
  if (seg[0] === 'i18n' && seg[1] === 'signin' && method === 'GET') {
    /* Unauthenticated, like /i18n and /demo-users: the sign-in screen has to
     * render before anybody is signed in. Korean by default. */
    return json(res, 200, signinCatalogue(qp.get('lang')));
  }
  if (seg[0] === 'i18n' && method === 'GET') {
    return json(res, 200, i18nCatalogue(qp.get('lang')));
  }

  if (seg[0] === 'demo-users' && method === 'GET') {
    /* Prototype convenience only: lets the login screen list the seeded personas.
     *
     * The ORDER and the primary role are decided here, not in each client. Both
     * front ends group these cards by role, and a ranking duplicated per client
     * is a ranking that drifts — the same lesson the audit category list taught.
     * §8.0(5) already ranks the roles most-privileged-first for the landing
     * page, so that ranking is reused rather than a second one invented.
     *
     * Rows arrive sorted, so a client groups by walking the list and starting a
     * new group whenever primaryRole changes. It never needs the rank itself. */
    /* active = 1 only. Every card here signs you in the moment it is clicked,
     * so offering a deactivated account is offering a button that can only fail:
     * login() matches on "username = ? AND active = 1", and the screen answers
     * "invalid credentials" for an account that exists and is simply switched
     * off. A shortcut list must not contain shortcuts that cannot work. */
    // Every role, in rank order — the sort below reads a position from it.
    const order = rankRoles(Object.keys(ROLE_PERMS));
    /* The seeded password, and the only one a card may send. Every account here
     * starts with it (src/seed.js), but this prototype can CHANGE a password
     * from the account menu — and now that the card is the sign-in, an account
     * whose password moved on is a card that can only fail. So the row carries
     * the password only while it is still the seeded one, and a card without one
     * opens the form with the username filled instead of pretending. Same rule
     * as active = 1 above: a shortcut list must not contain shortcuts that
     * cannot work. */
    const DEMO_PW = 'demo1234';
    const rows = all(
      `SELECT u.username, u.full_name, u.password_hash, GROUP_CONCAT(r.key) roles FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id
        WHERE u.active = 1
        GROUP BY u.id ORDER BY u.id`)
      .map((u) => {
        // Most-privileged first, so roleKeys[0] is the one that decides the group.
        const roleKeys = rankRoles((u.roles || '').split(','));
        const { password_hash: hash, ...row } = u;
        return {
          ...row,
          roleKeys,
          roleLabels: roleKeys.map((k) => ROLE_NAMES[k] || k),
          primaryRole: roleKeys[0] || null,
          primaryRoleLabel: roleKeys.length ? (ROLE_NAMES[roleKeys[0]] || roleKeys[0]) : 'No role',
          // One sentence on what the group can do; see rbac.js ROLE_SUMMARY.
          primaryRoleSummary: roleKeys.length ? (ROLE_SUMMARY[roleKeys[0]] || '') : '',
          /* Where this role lands and what it gets there — see roleSurface().
           * Computed from the same keys the app itself checks, so the sign-in
           * screen cannot promise a screen the role is redirected away from. */
          primaryRoleLandsIn: roleKeys.length ? roleSurface(roleKeys[0]).landsIn : '',
          primaryRoleLandsInKey: roleKeys.length ? roleSurface(roleKeys[0]).landsInKey : '',
          /* The workspace menu, empty for a role that never reaches it, and the
           * chat surface, which every role gets. */
          primaryRoleMenus: roleKeys.length ? roleSurface(roleKeys[0]).workspace : [],
          primaryRoleChatMenus: roleKeys.length ? roleSurface(roleKeys[0]).chat : [],
          /* null, not the literal, when the account has moved on: the client
             reads a missing password as "make them type it". */
          password: verifyHash(DEMO_PW, hash) ? DEMO_PW : null,
        };
      })
      .sort((a, b) => order.indexOf(a.primaryRole) - order.indexOf(b.primaryRole)
        || a.full_name.localeCompare(b.full_name));
    return json(res, 200, rows);
  }

  const p = principalFor(req);
  if (!p) return json(res, 401, { error: 'not authenticated' });

  if (seg[0] === 'logout' && method === 'POST') {
    /* Clearing the cookie is the whole of sign-out now. A signed token cannot
     * be un-signed, so one already copied out of the browser stays valid until
     * it expires — the trade documented at the top of src/session.js, and the
     * reason SESSION_TTL_HOURS is short. */
    res.setHeader('set-cookie', session.cookieFor(null, req, { clear: true }));
    audit(p, 'AUTH', 'LOGOUT', p.username, null);
    return json(res, 200, { ok: true });
  }
  /* Before the catch-all below, which matches /me/anything.
   *
   * No permission key: everybody may change their own password, and gating it
   * behind ADMIN.USERS — the only password route that existed — meant Staff
   * could not change theirs at all. The current password is the check. */
  if (seg[0] === 'me' && seg[1] === 'password' && method === 'POST') {
    return json(res, 200, admin.changeOwnPassword(p, body.currentPassword, body.newPassword));
  }
  if (seg[0] === 'me') return json(res, 200, { user: p, menu: menuFor(p), provider: providerName() });

  // ---- ask / history ----------------------------------------------------
  if (seg[0] === 'ask' && method === 'POST') {
    require_(p, 'ASK.QUERY');
    /* Credential interception runs BEFORE retrieval, before conversation
       history and before any model call — the same ordering the React client
       uses, enforced here because the client is not a control. The prompt is
       never persisted: only the masked form and the classes it tripped. */
    const intercepted = inspectPrompt(body.question);
    if (intercepted) {
      audit(p, 'QA', 'CREDENTIAL_INTERCEPTED', null, {
        classes: intercepted.classes.map((c) => c.id),
        masked: intercepted.masked,
      });
      return json(res, 400, intercepted);
    }
    if (body.includeOld) require_(p, 'ASK.OLDVERSIONS');
    const out = await answerSvc.ask(p, body.question, {
      includeOld: !!body.includeOld,
      scope: { deptIds: body.deptIds || null, docTypeIds: body.docTypeIds || null, effectiveFrom: body.effectiveFrom || null },
      // Chat client only: groups turns and enables follow-up expansion.
      conversationId: body.conversationId ?? null,
      newConversation: !!body.newConversation,
    });
    return json(res, 200, out);
  }

  // ---- conversations (staff chat UI). Own conversations only, and there is no
  // delete: history is a view over the audit log (BR-12 / BR-05).
  if (seg[0] === 'conversations' && !seg[1] && method === 'GET') {
    require_(p, 'ASK.HISTORY.OWN');
    return json(res, 200, answerSvc.listConversations(p));
  }
  if (seg[0] === 'conversations' && seg[1] && method === 'GET') {
    require_(p, 'ASK.HISTORY.OWN');
    return json(res, 200, answerSvc.conversationMessages(p, Number(seg[1])));
  }
  if (seg[0] === 'conversations' && method === 'DELETE') {
    require_(p, 'ASK.HISTORY.OWN');
    return json(res, 403, {
      error: 'conversations cannot be deleted — question history is part of the immutable audit record',
      rule: 'BR-12 / BR-05',
    });
  }
  if (seg[0] === 'scope-chips') { require_(p, 'ASK.QUERY'); return json(res, 200, scopeChips(p)); }
  if (seg[0] === 'history' && !seg[1] && method === 'GET') {
    require_(p, 'ASK.HISTORY.OWN');
    return json(res, 200, answerSvc.history(p, { q: qp.get('q'), limit: Number(qp.get('limit') || 100) }));
  }
  if (seg[0] === 'history' && seg[1] && method === 'GET') {
    require_(p, 'ASK.HISTORY.OWN');
    return json(res, 200, answerSvc.reopen(p, Number(seg[1])));
  }
  if (seg[0] === 'feedback' && method === 'POST') {
    require_(p, 'ASK.QUERY');
    return json(res, 200, answerSvc.recordFeedback(p, Number(body.qaLogId), body.vote, body.comment));
  }

  /**
   * What the upload screen is allowed to accept, served rather than hard-coded.
   *
   * Both clients used to carry their own copy of the limits and of the sample
   * corpus list, and they had already drifted: one dropzone advertised "max
   * 100 MB" against a 50 MB server limit. The numbers here are the same ones
   * saveUpload() enforces and parse.js can actually read, so the form can
   * refuse a file before spending a minute encoding and posting it — and the
   * message it refuses with is the same one the server would have given.
   */
  if (seg[0] === 'upload' && seg[1] === 'options' && method === 'GET') {
    require_(p, 'DOC.UPLOAD');
    return json(res, 200, {
      maxBytes: config.upload.maxBytes,
      maxFilenameChars: config.upload.maxFilenameChars,
      /* What the form should OFFER and accept — the two formats a policy
       * arrives in. parse.supportedExtensions is wider because the seeded
       * corpus is markdown; that is a fixture, not an upload. */
      extensions: config.upload.accept,
      parses: parse.supportedExtensions,
      /* Read from disk, not listed by hand: a sample that has been renamed or
       * removed would otherwise stay in the dropdown and fail on submit. */
      samples: sampleCorpus(),
    });
  }

  // ---- documents --------------------------------------------------------
  if (seg[0] === 'documents' && !seg[1] && method === 'GET') {
    require_(p, 'DOC.VIEW');
    return json(res, 200, libraryRows(p, { q: qp.get('q'), deptId: qp.get('deptId'),
      status: qp.get('status'), from: qp.get('from'), to: qp.get('to') }));
  }
  /**
   * Targets for document access rules: departments, roles and users, with their
   * REAL database ids. Guarded by DOC.ACCESS.VIEW, because a Document Manager
   * must be able to grant access to a role or a named user (A5) without holding
   * Super Admin. Previously the client read /api/settings for this, which is
   * ADMIN.USERS-only — so a Doc Manager saw an empty picker — and it derived role
   * ids from array position, which only happened to line up with the table.
   */
  if (seg[0] === 'access-targets' && method === 'GET') {
    require_(p, 'DOC.ACCESS.VIEW');
    return json(res, 200, {
      departments: all(
        `SELECT d.id, d.code, d.name, b.code AS branch_code, b.name AS branch_name
           FROM departments d LEFT JOIN branches b ON b.id = d.branch_id
          ORDER BY b.code, d.name`),
      roles: all('SELECT id, key, name FROM roles ORDER BY id'),
      users: all(`SELECT u.id, u.username, u.full_name,
                         (SELECT GROUP_CONCAT(d.name) FROM user_departments ud
                           JOIN departments d ON d.id = ud.dept_id WHERE ud.user_id = u.id) AS departments
                    FROM users u WHERE u.active = 1 ORDER BY u.full_name`),
    });
  }

  // Who may be named as an approver for a department (upload form).
  if (seg[0] === 'approvers' && method === 'GET') {
    if (!can(p, 'DOC.UPLOAD') && !can(p, 'DOC.REVISE')) throw new PermissionError('DOC.UPLOAD');
    const deptId = Number(qp.get('deptId'));
    if (!deptId) return json(res, 400, { error: 'deptId is required' });
    return json(res, 200, lifecycle.eligibleApprovers(deptId).map((u) => ({
      ...u, isSelf: u.id === p.id, inDept: !!u.in_dept })));
  }

  if (seg[0] === 'documents' && !seg[1] && method === 'POST') {
    require_(p, 'DOC.UPLOAD');
    const deptId = Number(body.deptId);
    if (!managesDept(p, deptId)) throw new PermissionError('DOC.UPLOAD (own department only)');
    const filePath = saveUpload(body);
    const { id, docCode } = lifecycle.createDocument({
      title: body.title, deptId, docTypeId: Number(body.docTypeId),
      language: body.language || 'en', downloadable: body.downloadable !== false }, p);
    const rev = lifecycle.createRevision({
      documentId: id, filePath, explicitRevision: body.revision || '1.0',
      effectiveDate: body.effectiveDate || null, changeSummary: body.changeSummary || 'Initial version',
      approvalRequired: !!body.approvalRequired, reviewDue: body.reviewDue || null,
      approverIds: body.approverIds || null }, p);
    // Optional: set search access at upload time instead of leaving the BR-04a
    // default (uploader department only).
    let access = null;
    if (Array.isArray(body.accessRules) && body.accessRules.length) {
      require_(p, 'DOC.ACCESS.MANAGE');
      access = lifecycle.setAccess(id, body.accessRules, p);
    }
    pipeline.drainQueue().catch(() => {});
    return json(res, 201, { documentId: id, docCode, ...rev, access: access ? access.summary : null });
  }
  if (seg[0] === 'documents' && seg[1] && !seg[2] && method === 'GET') {
    require_(p, 'DOC.VIEW');
    return json(res, 200, documentDetail(p, Number(seg[1])));
  }
  if (seg[0] === 'documents' && seg[1] && seg[2] === 'revisions' && method === 'POST') {
    require_(p, 'DOC.REVISE');
    const d = one('SELECT dept_id FROM documents WHERE id = ?', Number(seg[1]));
    if (!d) return json(res, 404, { error: 'document not found' });
    if (!managesDept(p, d.dept_id)) throw new PermissionError('DOC.REVISE (own department only)');
    const filePath = saveUpload(body);
    const rev = lifecycle.createRevision({
      documentId: Number(seg[1]), filePath,
      revisionKind: body.revisionKind || 'MAJOR', explicitRevision: body.revision || null,
      effectiveDate: body.effectiveDate || null, changeSummary: body.changeSummary || null,
      approvalRequired: !!body.approvalRequired, reviewDue: body.reviewDue || null,
      approverIds: body.approverIds || null }, p);
    let access = null;
    if (Array.isArray(body.accessRules) && body.accessRules.length) {
      require_(p, 'DOC.ACCESS.MANAGE');
      access = lifecycle.setAccess(Number(seg[1]), body.accessRules, p);
    }
    pipeline.drainQueue().catch(() => {});
    return json(res, 201, { ...rev, access: access ? access.summary : null });
  }
  if (seg[0] === 'documents' && seg[1] && seg[2] === 'index-status' && method === 'GET') {
    require_(p, 'DOC.VIEW');
    const chain = lifecycle.versionChain(Number(seg[1]));
    return json(res, 200, chain.map((r) => {
      const job = one('SELECT * FROM ingestion_jobs WHERE revision_id = ? ORDER BY id DESC LIMIT 1', r.id);
      return { revisionId: r.id, revision: r.revision, status: r.status,
        state: job?.state ?? null, stage: job?.stage ?? null,
        progress: job ? pipeline.computeProgress(job) : null,
        qualityFlags: JSON.parse(job?.quality_flags || 'null'),
        error: job?.error_code ? { code: job.error_code, detail: job.error_detail } : null,
        badge: pipeline.badgeFor(r, job) };
    }));
  }
  /**
   * B2 / §8.1: open or download the original source file.
   * Three independent gates, all enforced here rather than in the UI:
   *   1. DOC.DOWNLOAD permission key
   *   2. the asker's document access (a restricted document 404s, as everywhere)
   *   3. the per-document `downloadable` switch (§9.0 note *: view-in-app only)
   * The file is addressed by revision id — never by a client-supplied path.
   */
  if (seg[0] === 'documents' && seg[1] && seg[2] === 'file' && method === 'GET') {
    require_(p, 'DOC.DOWNLOAD');
    const docId = Number(seg[1]);
    const permitted = permittedDocumentIds(p);
    if (!permitted.has(docId)) return json(res, 404, { error: 'document not found' });
    const doc = one('SELECT id, doc_code, title, downloadable FROM documents WHERE id = ?', docId);
    if (!doc) return json(res, 404, { error: 'document not found' });
    if (!doc.downloadable) {
      return json(res, 403, { error: 'download is disabled for this document — view in app only', rule: '§9.0' });
    }
    const revId = Number(qp.get('revisionId')) || null;
    const rev = revId
      ? one('SELECT id, revision, file_ref FROM revisions WHERE id = ? AND document_id = ?', revId, docId)
      : one(`SELECT id, revision, file_ref FROM revisions WHERE document_id = ? AND status='ACTIVE'`, docId);
    const absFile = rev?.file_ref ? resolveRef(rev.file_ref) : null;
    if (!rev || !absFile || !fs.existsSync(absFile)) {
      return json(res, 404, { error: 'source file is not available on this server' });
    }
    const buf = fs.readFileSync(absFile);
    const ext = path.extname(absFile).toLowerCase();
    const types = { '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
      '.pdf': 'application/pdf',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
    const safe = `${doc.doc_code}_rev${rev.revision}${ext}`;
    // Inline for formats a browser renders; attachment otherwise.
    const inline = ext === '.pdf' || ext === '.txt' || ext === '.md';
    audit(p, 'QA', 'SOURCE_FILE_OPENED', `${doc.doc_code} rev ${rev.revision}`,
      { file: path.basename(absFile), bytes: buf.length });
    res.writeHead(200, {
      'content-type': types[ext] || 'application/octet-stream',
      'content-length': buf.length,
      'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${safe}"`,
    });
    return res.end(buf);
  }

  /**
   * The document as the pipeline read it. Guarded by DOC.VIEW rather than
   * DOC.DOWNLOAD on purpose: this is the "view in app only" path (§9.0 note *),
   * so a document whose download is switched off can still be READ in the app —
   * and it shows staff exactly the text the answers were built from.
   */
  if (seg[0] === 'documents' && seg[1] && seg[2] === 'text' && method === 'GET') {
    require_(p, 'DOC.VIEW');
    const docId = Number(seg[1]);
    if (!permittedDocumentIds(p).has(docId)) return json(res, 404, { error: 'document not found' });
    const doc = one(`SELECT d.id, d.doc_code, d.title, d.downloadable, dep.name AS dept_name,
                            dt.name AS doc_type_name
                       FROM documents d JOIN departments dep ON dep.id = d.dept_id
                       JOIN doc_types dt ON dt.id = d.doc_type_id WHERE d.id = ?`, docId);
    if (!doc) return json(res, 404, { error: 'document not found' });
    const revId = Number(qp.get('revisionId')) || null;
    const rev = revId
      ? one('SELECT * FROM revisions WHERE id = ? AND document_id = ?', revId, docId)
      : one(`SELECT * FROM revisions WHERE document_id = ? AND status='ACTIVE'`, docId);
    if (!rev) return json(res, 404, { error: 'revision not found' });
    const absRef = rev.file_ref ? resolveRef(rev.file_ref) : null;
    let size = null;
    try { size = absRef ? fs.statSync(absRef).size : null; } catch { size = null; }
    const ext = absRef ? path.extname(absRef).toLowerCase().replace('.', '') : null;
    return json(res, 200, {
      documentId: doc.id, revisionId: rev.id, docCode: doc.doc_code, title: doc.title,
      revision: rev.revision, status: rev.status, effectiveDate: rev.effective_date,
      deptName: doc.dept_name, docTypeName: doc.doc_type_name,
      kind: ext ? ext.toUpperCase() : null,
      fileName: absRef ? path.basename(absRef) : null,
      bytes: size,
      // Renderable natively in a browser frame?
      inlineRenderable: ext === 'pdf',
      downloadable: !!doc.downloadable,
      canDownload: !!doc.downloadable && can(p, 'DOC.DOWNLOAD') && size !== null,
      specimen: isSpecimen(rev.source_text),
      text: rev.source_text || null,
    });
  }

  if (seg[0] === 'documents' && seg[1] && seg[2] === 'access' && method === 'GET') {
    require_(p, 'DOC.ACCESS.VIEW');
    return json(res, 200, { ...lifecycle.describeAccess(Number(seg[1])), history: lifecycle.accessHistory(Number(seg[1])) });
  }
  if (seg[0] === 'documents' && seg[1] && seg[2] === 'access' && method === 'PUT') {
    require_(p, 'DOC.ACCESS.MANAGE');
    const d = one('SELECT dept_id FROM documents WHERE id = ?', Number(seg[1]));
    if (!d) return json(res, 404, { error: 'document not found' });
    if (!managesDept(p, d.dept_id)) throw new PermissionError('DOC.ACCESS.MANAGE (own department only)');
    return json(res, 200, lifecycle.setAccess(Number(seg[1]), body.rules || [], p));
  }
  if (seg[0] === 'documents' && seg[1] && seg[2] === 'retire' && method === 'POST') {
    require_(p, 'DOC.RETIRE');
    const d = one('SELECT dept_id FROM documents WHERE id = ?', Number(seg[1]));
    if (!d) return json(res, 404, { error: 'document not found' });
    if (!managesDept(p, d.dept_id)) throw new PermissionError('DOC.RETIRE (own department only)');
    return json(res, 200, lifecycle.retireDocument(Number(seg[1]), p, body.reason));
  }

  // ---- revisions --------------------------------------------------------
  if (seg[0] === 'revisions' && seg[1] && seg[2] === 'publish' && method === 'POST') {
    require_(p, 'DOC.REVISE');
    return json(res, 200, lifecycle.publishRevision(Number(seg[1]), p));
  }
  if (seg[0] === 'revisions' && seg[1] && seg[2] === 'reindex' && method === 'POST') {
    require_(p, 'DOC.REINDEX');
    const { jobId } = pipeline.enqueueIngestion({ revisionId: Number(seg[1]), scope: body.scope || 'FULL' });
    audit(p, 'DOC_LIFECYCLE', 'REINDEX_REQUESTED', `revision:${seg[1]}`, { jobId });
    pipeline.drainQueue().catch(() => {});
    return json(res, 202, { jobId });
  }

  // ---- review (§10.5.3) -------------------------------------------------
  if (seg[0] === 'jobs' && seg[1] && seg[2] === 'review' && method === 'POST') {
    require_(p, 'DOC.REINDEX');
    const out = pipeline.resolveFlags(Number(seg[1]), body, p);
    pipeline.drainQueue().catch(() => {});
    return json(res, 200, out);
  }
  if (seg[0] === 'jobs' && method === 'GET') {
    require_(p, 'DASH.INDEXQUEUE.OWN');
    const rows = all(
      `SELECT j.*, r.revision, d.doc_code, d.title, d.dept_id FROM ingestion_jobs j
         JOIN revisions r ON r.id = j.revision_id JOIN documents d ON d.id = r.document_id
        ORDER BY j.id DESC LIMIT 100`);
    // Doc Manager sees only their own departments (the "reduced dashboard").
    const visible = can(p, 'DASH.VIEW') ? rows : rows.filter((r) => managesDept(p, r.dept_id));
    return json(res, 200, visible.map((j) => ({
      id: j.id, docCode: j.doc_code, title: j.title, revision: j.revision,
      state: j.state, stage: j.stage, scope: j.scope, progress: pipeline.computeProgress(j),
      qualityFlags: JSON.parse(j.quality_flags || 'null'),
      changedClauses: j.changed_clauses, totalClauses: j.total_clauses,
      errorCode: j.error_code, errorDetail: j.error_detail, finishedAt: j.finished_at })));
  }

  // ---- approvals (BR-13) ------------------------------------------------
  if (seg[0] === 'approvals' && !seg[1] && method === 'GET') {
    require_(p, 'APPROVAL.QUEUE.VIEW');
    const deptScope = can(p, 'ADMIN.USERS') ? null : p.deptIds;
    let rows = lifecycle.pendingApprovals({ deptIds: deptScope });
    // The §9.0 dagger: without APPROVAL.DECIDE you see only your own submissions.
    if (!can(p, 'APPROVAL.DECIDE')) rows = rows.filter((r) => r.submitted_by === p.id);
    /* Filtering runs AFTER both permission cuts, never instead of one of them:
     * a filter narrows what you may already see (BR-04). */
    const filter = approvalFilterFrom(qp);
    rows = rows.filter((r) => approvalMatches(r, filter));
    return json(res, 200, rows.map((r) => {
      const verdict = lifecycle.canDecideApproval(
        { submitted_by: r.submitted_by, assigned_to: r.assigned_to }, p.id);
      return { ...r,
        canDecide: can(p, 'APPROVAL.DECIDE') && verdict.ok,
        blockedReason: verdict.ok ? null : verdict.reason };
    }));
  }
  if (seg[0] === 'approvals' && seg[1] === 'filters' && method === 'GET') {
    require_(p, 'APPROVAL.QUEUE.VIEW');
    return json(res, 200, { statuses: APPROVAL_STATUSES });
  }
  if (seg[0] === 'approvals' && seg[1] === 'history' && method === 'GET') {
    require_(p, 'APPROVAL.HISTORY.VIEW');
    /* Status and the date range go in the SQL, not after it: the LIMIT means a
     * filter applied afterwards would only ever search the newest 100 rows and
     * would report "nothing in March" from a list that stopped at April. */
    const filter = approvalFilterFrom(qp);
    const wantStatus = APPROVAL_STATUS_KEYS.includes(qp.get('status')) ? qp.get('status') : null;
    const where = ["a.status <> 'PENDING'"];
    const args = [];
    /* The §9.0 dagger, in the SQL rather than after it. Applied to the fetched
     * page it silently interacted with the LIMIT: a submitter saw only their own
     * rows out of the newest hundred, so their older decisions were missing with
     * nothing to indicate it. */
    if (!can(p, 'APPROVAL.DECIDE') && !can(p, 'AUDIT.VIEW') && !can(p, 'ADMIN.USERS')) {
      where.push('a.submitted_by = ?'); args.push(p.id);
    }
    if (wantStatus && wantStatus !== 'ALL') { where.push('a.status = ?'); args.push(wantStatus); }
    if (filter.fromDay) { where.push("date(a.created_at) >= ?"); args.push(filter.fromDay); }
    if (filter.toDay) { where.push("date(a.created_at) <= ?"); args.push(filter.toDay); }
    let rows = all(
      `SELECT a.*, r.revision, d.doc_code, d.title, d.dept_id,
              su.full_name AS submitted_by_name, du.full_name AS decided_by_name
         FROM approvals a JOIN revisions r ON r.id = a.revision_id
         JOIN documents d ON d.id = r.document_id
         LEFT JOIN users su ON su.id = a.submitted_by LEFT JOIN users du ON du.id = a.decided_by
        WHERE ${where.join(' AND ')} ORDER BY a.decided_at DESC LIMIT 100`, ...args);
    if (filter.q) rows = rows.filter((r) => approvalKey(r).includes(filter.q));
    return json(res, 200, rows);
  }
  if (seg[0] === 'approvals' && seg[1] && seg[2] === 'diff' && method === 'GET') {
    require_(p, 'APPROVAL.QUEUE.VIEW');
    return json(res, 200, lifecycle.approvalDiff(Number(seg[1])));
  }
  if (seg[0] === 'approvals' && seg[1] && seg[2] === 'decide' && method === 'POST') {
    require_(p, 'APPROVAL.DECIDE');
    return json(res, 200, lifecycle.decideApproval(Number(seg[1]), body.decision, body.comment, p));
  }
  // ---- approval LINE (multi-step, from real sample POU-019/0826) ---------
  // Reading the line is part of seeing the queue; defining it is a management
  // act, so it needs DOC.REVISE on top.
  if (seg[0] === 'approvals' && seg[1] && seg[2] === 'line' && method === 'GET') {
    require_(p, 'APPROVAL.QUEUE.VIEW');
    const line = lifecycle.approvalLine(Number(seg[1]));
    return json(res, 200, { line, canDecide: line ? lifecycle.canDecideStep(Number(seg[1]), p) : null });
  }
  if (seg[0] === 'approvals' && seg[1] && seg[2] === 'line' && method === 'PUT') {
    require_(p, 'DOC.REVISE');
    return json(res, 200, lifecycle.setApprovalLine(Number(seg[1]), body.steps, p));
  }
  if (seg[0] === 'approvals' && seg[1] && seg[2] === 'resubmit' && method === 'POST') {
    require_(p, 'DOC.REVISE');
    return json(res, 200, lifecycle.resubmitToLine(Number(seg[1]), p));
  }

  // ---- dashboard / cache / eval ----------------------------------------
  if (seg[0] === 'dashboard' && method === 'GET') {
    const reduced = !can(p, 'DASH.VIEW');
    require_(p, reduced ? 'DASH.INDEXQUEUE.OWN' : 'DASH.VIEW');
    const docs = one(`SELECT COUNT(*) c FROM documents`).c;
    const activeRevs = one(`SELECT COUNT(*) c FROM revisions WHERE status='ACTIVE'`).c;
    const activeChunks = one(`SELECT COUNT(*) c FROM chunks WHERE index_kind='ACTIVE' AND level=3`).c;
    const archiveChunks = one(`SELECT COUNT(*) c FROM chunks WHERE index_kind='ARCHIVE' AND level=3`).c;
    if (reduced) {
      return json(res, 200, { reduced: true, documents: docs, activeRevisions: activeRevs,
        note: 'Doc Manager dashboard: own-department indexing queue only — no cost, evaluation or cache administration (§8.1 note 3).' });
    }
    return json(res, 200, {
      reduced: false, documents: docs, activeRevisions: activeRevs,
      activeIndexClauses: activeChunks, archiveIndexClauses: archiveChunks,
      usage: answerSvc.usageStats(), cache: cache.stats(),
      evalRuns: evalSvc.listRuns(10), escalations: answerSvc.escalations(),
      provider: providerName(),
    });
  }
  if (seg[0] === 'cache' && !seg[1] && method === 'GET') {
    require_(p, 'DASH.VIEW');
    return json(res, 200, { stats: cache.stats(), entries: cache.listEntries(50) });
  }
  if (seg[0] === 'cache' && seg[1] === 'clear' && method === 'POST') {
    require_(p, 'DASH.CACHE.CLEAR');
    const n = cache.clearAll(body.reason || `manual clear by ${p.username}`);
    audit(p, 'ADMIN', 'CACHE_CLEARED', null, { entriesInvalidated: n, reason: body.reason || null });
    return json(res, 200, { invalidated: n });
  }
  if (seg[0] === 'eval' && seg[1] === 'sets' && method === 'GET') {
    require_(p, 'DASH.VIEW'); return json(res, 200, evalSvc.listSets());
  }
  if (seg[0] === 'eval' && seg[1] === 'runs' && !seg[2] && method === 'GET') {
    require_(p, 'DASH.VIEW'); return json(res, 200, evalSvc.listRuns(50));
  }
  if (seg[0] === 'eval' && seg[1] === 'runs' && seg[2] && method === 'GET') {
    require_(p, 'DASH.VIEW'); return json(res, 200, evalSvc.runDetail(Number(seg[2])));
  }
  if (seg[0] === 'eval' && seg[1] === 'run' && method === 'POST') {
    require_(p, 'DASH.EVAL.RUN');
    const setId = Number(body.setId) || evalSvc.listSets()[0]?.id;
    return json(res, 200, await evalSvc.runEvalSet(setId, p));
  }

  // ---- audit ------------------------------------------------------------
  if (seg[0] === 'audit' && !seg[1] && method === 'GET') {
    require_(p, 'AUDIT.VIEW');
    const filter = { category: qp.get('category'), action: qp.get('action'), q: qp.get('q'),
      from: qp.get('from'), to: qp.get('to') };
    return json(res, 200, {
      total: auditCount(filter),
      grandTotal: auditCount({}),
      rows: listAudit({ ...filter, limit: Number(qp.get('limit') || 200) }),
      /* Category filters, in the order they are shown and with the wording they
       * are shown with. Both live HERE rather than in each client, because they
       * had drifted: the two front ends were displaying the same ten filters in
       * two different orders, one of them calling REVIEW "REVIEW ACTIONS" and
       * the other "QUALITY REVIEW". One ordered list, one label each.
       *
       * The order is the reading order of a bank's day: what staff asked, what
       * happened to documents, who was let in, who signed off, what was
       * reviewed — then the administrative and system events. */
      categories: [
        { key: 'ALL', label: 'ALL EVENTS' },
        { key: 'QA', label: 'Q&A LOGS' },
        { key: 'DOC_LIFECYCLE', label: 'DOCUMENT LIFECYCLE' },
        { key: 'ACCESS', label: 'ACCESS CHANGES' },
        { key: 'APPROVAL', label: 'APPROVALS' },
        { key: 'REVIEW', label: 'QUALITY REVIEW' },
        { key: 'ADMIN', label: 'ADMIN ACTIONS' },
        { key: 'AUTH', label: 'SIGN-IN' },
        { key: 'EVAL', label: 'EVALUATION' },
        { key: 'FEEDBACK', label: 'FEEDBACK' },
      ],
      // Outcome filters over the Q&A log, so an auditor can go straight to the
      // questions the system declined to answer.
      outcomes: [
        { key: 'ALL', label: 'ALL OUTCOMES', action: null },
        { key: 'REFUSED', label: '⊘ NO CLAUSE', action: REFUSAL_ACTIONS },
        { key: 'CACHED', label: '⚡ CACHED', action: 'ANSWER_CACHED' },
        { key: 'ANSWERED', label: '✓ ANSWERED', action: 'ANSWER_GENERATED' },
      ],
    });
  }
  if (seg[0] === 'audit' && seg[1] === 'export' && method === 'GET') {
    require_(p, 'AUDIT.EXPORT');
    /* The export honours the SAME filter as the screen it was clicked from,
     * date range included. An export that quietly widened the range would be
     * a different document from the one the auditor was looking at, and they
     * would have no way to tell. */
    const rows = listAudit({ category: qp.get('category'), action: qp.get('action'), q: qp.get('q'),
      from: qp.get('from'), to: qp.get('to'), limit: 100000 });
    const csv = exportCsv(rows, p);
    audit(p, 'AUDIT', 'EXPORT', qp.get('category') || 'ALL',
      { rows: rows.length, action: qp.get('action') || null,
        from: qp.get('from') || null, to: qp.get('to') || null,
        watermark: `${p.username}:${p.id}` });
    res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="audit_export_${p.username}.csv"` });
    return res.end(csv);
  }

  // ---- settings ---------------------------------------------------------
  if (seg[0] === 'settings' && !seg[1] && method === 'GET') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, {
      users: all(`SELECT u.id, u.username, u.full_name, u.email, u.active,
                         GROUP_CONCAT(DISTINCT r.key) roles,
                         GROUP_CONCAT(DISTINCT dep.name) departments
                    FROM users u LEFT JOIN user_roles ur ON ur.user_id=u.id
                    LEFT JOIN roles r ON r.id=ur.role_id
                    LEFT JOIN user_departments ud ON ud.user_id=u.id
                    LEFT JOIN departments dep ON dep.id=ud.dept_id
                   GROUP BY u.id ORDER BY u.id`),
      roles: Object.entries(ROLE_PERMS).map(([key, perms]) => ({ key, name: ROLE_NAMES[key], permCount: perms.length, perms })),
      permissionKeys: PERMS,
      departments: all(
        `SELECT dep.*, b.code AS branch_code, b.name AS branch_name
           FROM departments dep LEFT JOIN branches b ON b.id = dep.branch_id
          ORDER BY b.code, dep.name`),
      docTypes: all('SELECT * FROM doc_types ORDER BY code'),
      llm: { provider: providerName(), model: config.llm.model, effort: config.llm.effort,
        fallbacks: config.llm.fallbacks, priceIn: config.llm.priceIn, priceOut: config.llm.priceOut },
      cache: { enabled: config.cache.enabled, ttlDays: config.cache.ttlDays, similarity: config.cache.similarity,
        note: 'Permission scoping is not a setting — it is a built-in seatbelt (§8.5).' },
      retrieval: config.retrieval,
    });
  }
  /* ---- settings detail panes -------------------------------------------
   * The cards on the Settings screen show a summary; each of these returns the
   * full table behind one card. Separate from /settings so the aggregates
   * (document counts per department, per type) are only computed when someone
   * actually opens the pane. Same permission key — this is all Super Admin. */
  if (seg[0] === 'settings' && seg[1] && method === 'GET') {
    require_(p, 'ADMIN.USERS');
    const pane = seg[1];

    if (pane === 'users') {
      return json(res, 200, { pane, rows: all(
        `SELECT u.id, u.username, u.full_name, u.email, u.active,
                GROUP_CONCAT(DISTINCT r.key) AS role_keys,
                (SELECT GROUP_CONCAT(dep.code || CASE WHEN ud2.managed THEN '*' ELSE '' END, ' ')
                   FROM user_departments ud2 JOIN departments dep ON dep.id = ud2.dept_id
                  WHERE ud2.user_id = u.id)                                        AS dept_codes,
                (SELECT COUNT(*) FROM qa_logs q WHERE q.user_id = u.id)            AS questions,
                (SELECT COUNT(*) FROM audit_log a WHERE a.actor_id = u.id)         AS audit_rows,
                (SELECT MAX(a.created_at) FROM audit_log a
                  WHERE a.actor_id = u.id AND a.action = 'LOGIN')                  AS last_login
           FROM users u
           LEFT JOIN user_roles ur ON ur.user_id = u.id
           LEFT JOIN roles r ON r.id = ur.role_id
          GROUP BY u.id ORDER BY u.username`),
      roles: Object.entries(ROLE_PERMS).map(([key, perms]) =>
        ({ key, name: ROLE_NAMES[key], permCount: perms.length, perms })) });
    }

    if (pane === 'departments') {
      return json(res, 200, { pane, rows: all(
        `SELECT dep.id, dep.code, dep.name, dep.branch_id,
                b.code AS branch_code, b.name AS branch_name,
                (SELECT COUNT(*) FROM documents d WHERE d.dept_id = dep.id)   AS documents,
                (SELECT COUNT(*) FROM documents d JOIN revisions rv ON rv.document_id = d.id
                  WHERE d.dept_id = dep.id AND rv.status = 'ACTIVE')          AS active_revisions,
                (SELECT COUNT(*) FROM user_departments ud WHERE ud.dept_id = dep.id) AS members,
                (SELECT GROUP_CONCAT(u.full_name, ', ') FROM user_departments ud
                   JOIN users u ON u.id = ud.user_id
                  WHERE ud.dept_id = dep.id AND ud.managed = 1)               AS managers,
                -- rule_type is 'DEPT', not 'DEPARTMENT'. Getting this wrong
                -- returned a silent zero for every department rather than an
                -- error, which is exactly how a wrong column name hides.
                (SELECT COUNT(*) FROM doc_access da
                  WHERE da.rule_type = 'DEPT' AND da.target_id = dep.id)      AS granted_by_rule
           FROM departments dep LEFT JOIN branches b ON b.id = dep.branch_id
          ORDER BY b.code, dep.name`) });
    }

    if (pane === 'doctypes') {
      return json(res, 200, { pane, rows: all(
        `SELECT dt.id, dt.code, dt.name, dt.prefix, dt.forces_approval,
                (SELECT COUNT(*) FROM documents d WHERE d.doc_type_id = dt.id) AS documents,
                (SELECT COUNT(*) FROM documents d JOIN revisions rv ON rv.document_id = d.id
                  WHERE d.doc_type_id = dt.id AND rv.status = 'ACTIVE')        AS active_revisions,
                (SELECT COUNT(*) FROM documents d JOIN revisions rv ON rv.document_id = d.id
                  WHERE d.doc_type_id = dt.id AND rv.status = 'PENDING_APPROVAL') AS pending,
                (SELECT MIN(d.doc_code) FROM documents d WHERE d.doc_type_id = dt.id) AS first_code,
                (SELECT MAX(d.doc_code) FROM documents d WHERE d.doc_type_id = dt.id) AS last_code
           FROM doc_types dt ORDER BY dt.code`),
      // The per-type coverage floor is a real setting the CIR type needs, so
      // show it here rather than leaving it invisible in config.
      coverageFloors: { default: config.pipeline.clauseCoverageFloor,
        ...config.pipeline.coverageFloorByType } });
    }

    if (pane === 'llm') {
      // Grouped so the screen can say which knobs are read-only and which
      // trigger a re-embed of the whole corpus.
      const embedded = one(`SELECT COUNT(*) c FROM chunks WHERE embedding IS NOT NULL`).c;
      return json(res, 200, { pane, groups: [
        { group: 'Answer model', rebuilds: false, rows: [
          ['Provider', providerName(), 'LLM_PROVIDER', 'offline needs no network and no key'],
          ['Model', config.llm.model, 'LLM_MODEL', 'the model that writes the answer from retrieved clauses'],
          ['Reasoning effort', config.llm.effort, 'LLM_EFFORT', 'higher effort costs more per answer'],
          ['Refusal fallbacks', config.llm.fallbacks ? 'on' : 'off', 'LLM_FALLBACKS',
            'server-side fallback when the primary model declines'],
          ['Price in / out per Mtok', `$${config.llm.priceIn} / $${config.llm.priceOut}`, 'LLM_PRICE_IN / _OUT',
            'used for the cost figures shown with every answer'],
        ] },
        { group: 'Embedding', rebuilds: true, rows: [
          ['Model', 'lexicon-stub (dependency-free)', 'EMBED_MODEL',
            'CHANGING THIS RE-EMBEDS EVERY CLAUSE and schedules a golden-set re-run'],
          ['Dimensions', String(config.embedDims), 'EMBED_DIMS', 'vector width stored per chunk'],
          ['Clauses currently embedded', String(embedded), '—', 'the work a model change would repeat'],
        ] },
        { group: 'Retrieval widths (read-only here)', rebuilds: false, rows: [
          ['LV1 documents', String(config.retrieval.lv1TopDocs), 'LV1_TOP', 'document shortlist width'],
          ['LV2 chapters', String(config.retrieval.lv2TopChapters), 'LV2_TOP', 'chapter shortlist width'],
          ['Clauses to the model', String(config.retrieval.finalChunks), 'FINAL_CHUNKS',
            'the per-answer cost ceiling (C2 / AC-03)'],
          ['Hybrid blend', `vector ${config.retrieval.vectorWeight} / BM25 ${config.retrieval.bm25Weight}`,
            'W_VEC / W_BM25', 'how lexical and semantic scores are combined'],
          ['Refusal threshold', String(config.retrieval.refusalThreshold), 'REFUSAL_THRESHOLD',
            'below this the system says "no relevant clause" instead of guessing'],
        ] },
      ] });
    }
    return json(res, 404, { error: `no settings pane "${pane}"` });
  }

  /* ---- ADMINISTRATION: users, roles, departments, branches ---------------
   * Every route below is ADMIN.USERS. The rules (no self-lockout, no orphaned
   * references, validation, audit-before-effect) live in src/admin.js — this is
   * routing only, so a rule cannot be bypassed by reaching it another way. */
  if (seg[0] === 'admin' && seg[1] === 'users' && !seg[2] && method === 'GET') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, { users: admin.listUsers(), roles: admin.listRoles(),
      departments: admin.listDepartments(), branches: admin.listBranches(),
      permissionKeys: PERMS, passwordPolicy: { minLength: 8, needsLetterAndDigit: true } });
  }
  if (seg[0] === 'admin' && seg[1] === 'users' && !seg[2] && method === 'POST') {
    require_(p, 'ADMIN.USERS');
    return json(res, 201, admin.createUser(body, p));
  }
  if (seg[0] === 'admin' && seg[1] === 'users' && seg[2] && !seg[3] && method === 'PUT') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, admin.updateUser(Number(seg[2]), body, p));
  }
  if (seg[0] === 'admin' && seg[1] === 'users' && seg[2] && seg[3] === 'roles' && method === 'PUT') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, admin.setUserRoles(Number(seg[2]), body.roles, p));
  }
  if (seg[0] === 'admin' && seg[1] === 'users' && seg[2] && seg[3] === 'departments' && method === 'PUT') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, admin.setUserDepartments(Number(seg[2]), body.departments, p));
  }
  if (seg[0] === 'admin' && seg[1] === 'users' && seg[2] && seg[3] === 'password' && method === 'POST') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, admin.setUserPassword(Number(seg[2]), body.password, p));
  }

  if (seg[0] === 'admin' && seg[1] === 'roles' && !seg[2] && method === 'GET') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, { roles: admin.listRoles(), permissionKeys: PERMS });
  }
  if (seg[0] === 'admin' && seg[1] === 'roles' && seg[2] && seg[3] === 'permissions' && method === 'PUT') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, admin.setRolePermissions(seg[2], body.perms, p));
  }

  if (seg[0] === 'admin' && seg[1] === 'departments' && !seg[2] && method === 'GET') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, { departments: admin.listDepartments() });
  }
  if (seg[0] === 'admin' && seg[1] === 'departments' && !seg[2] && method === 'POST') {
    require_(p, 'ADMIN.USERS');
    return json(res, 201, admin.createDepartment(body, p));
  }
  if (seg[0] === 'admin' && seg[1] === 'departments' && seg[2] && method === 'PUT') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, admin.updateDepartment(Number(seg[2]), body, p));
  }
  if (seg[0] === 'admin' && seg[1] === 'departments' && seg[2] && method === 'DELETE') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, admin.deleteDepartment(Number(seg[2]), p));
  }

  if (seg[0] === 'admin' && seg[1] === 'branches' && !seg[2] && method === 'GET') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, { branches: admin.listBranches(), kinds: admin.BRANCH_KINDS });
  }
  if (seg[0] === 'admin' && seg[1] === 'branches' && !seg[2] && method === 'POST') {
    require_(p, 'ADMIN.USERS');
    return json(res, 201, admin.createBranch(body, p));
  }
  if (seg[0] === 'admin' && seg[1] === 'branches' && seg[2] && method === 'PUT') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, admin.updateBranch(Number(seg[2]), body, p));
  }
  if (seg[0] === 'admin' && seg[1] === 'branches' && seg[2] && method === 'DELETE') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, admin.deleteBranch(Number(seg[2]), p));
  }

  /* Document types (§8.4). Same ADMIN.USERS gate as the rest of settings — a
   * type carries the doc_code prefix and the forced-approval flag, so editing
   * one changes how future documents are identified and gated. */
  if (seg[0] === 'admin' && seg[1] === 'doctypes' && !seg[2] && method === 'POST') {
    require_(p, 'ADMIN.USERS');
    return json(res, 201, admin.createDocType(body, p));
  }
  if (seg[0] === 'admin' && seg[1] === 'doctypes' && seg[2] && method === 'PUT') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, admin.updateDocType(Number(seg[2]), body, p));
  }
  if (seg[0] === 'admin' && seg[1] === 'doctypes' && seg[2] && method === 'DELETE') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, admin.deleteDocType(Number(seg[2]), p));
  }

  if (seg[0] === 'admin' && seg[1] === 'activate-scheduled' && method === 'POST') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, { activated: lifecycle.activateScheduled(p) });
  }

  return json(res, 404, { error: `no route for ${method} ${url.pathname}` });
}

export { menuFor, principalFor, json, libraryRows, documentDetail };
