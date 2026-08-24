// HTTP API. Every route names the ONE permission key that guards it, per §8.0(4):
// "frontend renders by key, backend enforces the same key on every API. UI
// hiding is convenience; the API check is the real security boundary."
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { all, one, run } from './db.js';
import { config, ROOT } from './config.js';
import { loadPrincipal, require_, can, managesDept, PermissionError, PERMS, ROLE_PERMS, ROLE_NAMES } from './rbac.js';
import { audit, listAudit, exportCsv, auditCount, REFUSAL_ACTIONS } from './audit.js';
import * as lifecycle from './lifecycle.js';
import * as pipeline from './pipeline.js';
import * as cache from './cache.js';
import * as answerSvc from './answer.js';
import * as evalSvc from './eval.js';
import { scopeChips, permittedDocumentIds } from './retrieval.js';
import { providerName } from './llm.js';

// ---------------------------------------------------------------- auth
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
export const makeHash = (pw) => { const s = crypto.randomBytes(16).toString('hex'); return `${s}:${hash(pw, s)}`; };
const verify = (pw, stored) => {
  const [s, h] = String(stored).split(':');
  if (!s || !h) return false;
  const a = Buffer.from(h, 'hex');
  const b = Buffer.from(hash(pw, s), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

function login(username, password) {
  const u = one('SELECT * FROM users WHERE username = ? AND active = 1', username);
  if (!u || !verify(password, u.password_hash)) return null;
  const token = crypto.randomBytes(24).toString('hex');
  run('INSERT INTO sessions (token, user_id) VALUES (?,?)', token, u.id);
  audit({ id: u.id, full_name: u.full_name }, 'AUTH', 'LOGIN', u.username, null);
  return { token, principal: loadPrincipal(u.id) };
}

function principalFor(req) {
  const cookie = /(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || '');
  const token = req.headers['x-session'] || (cookie ? cookie[1] : null);
  if (!token) return null;
  const s = one('SELECT user_id FROM sessions WHERE token = ?', token);
  // EC-09: the permitted set is resolved per REQUEST, never cached in a session,
  // so a department transfer takes effect on the next question.
  return s ? loadPrincipal(s.user_id) : null;
}

// ---------------------------------------------------------------- menu (§8.1)
/** Hidden, not disabled: items the role cannot use are simply absent. */
function menuFor(p) {
  const has = (k) => can(p, k);
  const m = [];
  m.push({ key: 'ask', icon: '🔍', label: 'Ask (Chat)', children: [
    { label: 'New question / scope filters' },
    { label: 'My History', visible: has('ASK.HISTORY.OWN') },
    { label: 'Include old versions', visible: has('ASK.OLDVERSIONS') },
  ].filter((c) => c.visible !== false) });
  if (has('DOC.VIEW')) {
    m.push({ key: 'library', icon: '📚', label: 'Document Library', children: [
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
  if (has('APPROVAL.QUEUE.VIEW')) {
    m.push({ key: 'approvals', icon: '✔', label: 'Approvals', children: [
      { label: has('APPROVAL.DECIDE') ? 'Pending queue (own department)' : 'My submissions (status only)' },
      { label: 'Review screen — clause-level diff', visible: has('APPROVAL.DECIDE') },
      { label: 'Approval history', visible: has('APPROVAL.HISTORY.VIEW') },
    ].filter((c) => c.visible !== false) });
  }
  if (has('DASH.VIEW') || has('DASH.INDEXQUEUE.OWN')) {
    m.push({ key: 'admin', icon: '📊', label: 'Admin Dashboard', reduced: !has('DASH.VIEW'), children: [
      { label: 'KPI cards', visible: has('DASH.VIEW') },
      { label: 'Indexing queue & status' },
      { label: 'Token usage & cost per department', visible: has('DASH.VIEW') },
      { label: 'Evaluation runs & accuracy trend', visible: has('DASH.VIEW') },
      { label: 'Run evaluation set', visible: has('DASH.EVAL.RUN') },
      { label: 'Cache statistics / clear cache', visible: has('DASH.VIEW') },
    ].filter((c) => c.visible !== false) });
  }
  if (has('AUDIT.VIEW')) {
    m.push({ key: 'audit', icon: '🛡', label: 'Audit Logs', children: [
      { label: 'Q&A logs' }, { label: 'Document lifecycle log' },
      { label: 'Access change log' }, { label: 'Admin action log' },
      { label: 'Export (CSV, watermarked)', visible: has('AUDIT.EXPORT') },
    ].filter((c) => c.visible !== false) });
  }
  if (has('ADMIN.USERS')) {
    m.push({ key: 'settings', icon: '⚙', label: 'Settings', children: [
      { label: 'Users & role assignment' }, { label: 'Roles & permission keys' },
      { label: 'Departments' }, { label: 'Document types & code scheme' },
      { label: 'LLM / embedding configuration' }, { label: 'Cache & retention policies' },
      { label: 'Evaluation set management' },
    ] });
  }
  m.push({ key: 'profile', icon: '👤', label: 'My Profile', children: [
    { label: 'My departments & roles (read-only)' }, { label: 'Language preference' },
  ] });
  return m;
}

// ---------------------------------------------------------------- library
function libraryRows(p, { q = null, deptId = null, status = null } = {}) {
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
  return {
    document: d,
    revisions: withJobs,
    clauses,
    access: can(p, 'DOC.ACCESS.VIEW') ? lifecycle.describeAccess(id) : null,
    accessHistory: can(p, 'DOC.ACCESS.VIEW') ? lifecycle.accessHistory(id) : null,
    canManage: managesDept(p, d.dept_id),
    nextRevision: { major: lifecycle.nextRevision(id, 'MAJOR'), minor: lifecycle.nextRevision(id, 'MINOR') },
  };
}

// ---------------------------------------------------------------- upload
function saveUpload({ filename, contentBase64, samplePath }) {
  if (samplePath) {
    const p = path.resolve(config.samplesDir, path.basename(samplePath));
    if (!fs.existsSync(p)) throw Object.assign(new Error(`sample not found: ${samplePath}`), { status: 400 });
    return p;
  }
  if (!filename || !contentBase64) throw Object.assign(new Error('filename and contentBase64 (or samplePath) required'), { status: 400 });
  const dir = path.join(ROOT, 'data', 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  const safe = `${Date.now()}_${path.basename(filename).replace(/[^\w.\-]/g, '_')}`;
  const dest = path.join(dir, safe);
  fs.writeFileSync(dest, Buffer.from(contentBase64, 'base64'));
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
    res.setHeader('set-cookie', `sid=${r.token}; HttpOnly; Path=/; SameSite=Lax`);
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
  if (seg[0] === 'demo-users' && method === 'GET') {
    // Prototype convenience only: lets the login screen list the seeded personas.
    return json(res, 200, all(
      `SELECT u.username, u.full_name, GROUP_CONCAT(r.key) roles FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id
        GROUP BY u.id ORDER BY u.id`).map((u) => ({ ...u, password: 'demo1234' })));
  }

  const p = principalFor(req);
  if (!p) return json(res, 401, { error: 'not authenticated' });

  if (seg[0] === 'logout' && method === 'POST') {
    const cookie = /(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || '');
    const token = req.headers['x-session'] || (cookie ? cookie[1] : null);
    if (token) run('DELETE FROM sessions WHERE token = ?', token);
    audit(p, 'AUTH', 'LOGOUT', p.username, null);
    return json(res, 200, { ok: true });
  }
  if (seg[0] === 'me') return json(res, 200, { user: p, menu: menuFor(p), provider: providerName() });

  // ---- ask / history ----------------------------------------------------
  if (seg[0] === 'ask' && method === 'POST') {
    require_(p, 'ASK.QUERY');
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

  // ---- documents --------------------------------------------------------
  if (seg[0] === 'documents' && !seg[1] && method === 'GET') {
    require_(p, 'DOC.VIEW');
    return json(res, 200, libraryRows(p, { q: qp.get('q'), deptId: qp.get('deptId'), status: qp.get('status') }));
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
      departments: all('SELECT id, code, name FROM departments ORDER BY name'),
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
    if (!rev || !rev.file_ref || !fs.existsSync(rev.file_ref)) {
      return json(res, 404, { error: 'source file is not available on this server' });
    }
    const buf = fs.readFileSync(rev.file_ref);
    const ext = path.extname(rev.file_ref).toLowerCase();
    const types = { '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
      '.pdf': 'application/pdf',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
    const safe = `${doc.doc_code}_rev${rev.revision}${ext}`;
    // Inline for formats a browser renders; attachment otherwise.
    const inline = ext === '.pdf' || ext === '.txt' || ext === '.md';
    audit(p, 'QA', 'SOURCE_FILE_OPENED', `${doc.doc_code} rev ${rev.revision}`,
      { file: path.basename(rev.file_ref), bytes: buf.length });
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
    let size = null;
    try { size = rev.file_ref ? fs.statSync(rev.file_ref).size : null; } catch { size = null; }
    const ext = rev.file_ref ? path.extname(rev.file_ref).toLowerCase().replace('.', '') : null;
    return json(res, 200, {
      documentId: doc.id, revisionId: rev.id, docCode: doc.doc_code, title: doc.title,
      revision: rev.revision, status: rev.status, effectiveDate: rev.effective_date,
      deptName: doc.dept_name, docTypeName: doc.doc_type_name,
      kind: ext ? ext.toUpperCase() : null,
      fileName: rev.file_ref ? path.basename(rev.file_ref) : null,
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
    return json(res, 200, rows.map((r) => {
      const verdict = lifecycle.canDecideApproval(
        { submitted_by: r.submitted_by, assigned_to: r.assigned_to }, p.id);
      return { ...r,
        canDecide: can(p, 'APPROVAL.DECIDE') && verdict.ok,
        blockedReason: verdict.ok ? null : verdict.reason };
    }));
  }
  if (seg[0] === 'approvals' && seg[1] === 'history' && method === 'GET') {
    require_(p, 'APPROVAL.HISTORY.VIEW');
    let rows = all(
      `SELECT a.*, r.revision, d.doc_code, d.title, d.dept_id,
              su.full_name AS submitted_by_name, du.full_name AS decided_by_name
         FROM approvals a JOIN revisions r ON r.id = a.revision_id
         JOIN documents d ON d.id = r.document_id
         LEFT JOIN users su ON su.id = a.submitted_by LEFT JOIN users du ON du.id = a.decided_by
        WHERE a.status <> 'PENDING' ORDER BY a.decided_at DESC LIMIT 100`);
    if (!can(p, 'APPROVAL.DECIDE') && !can(p, 'AUDIT.VIEW') && !can(p, 'ADMIN.USERS')) {
      rows = rows.filter((r) => r.submitted_by === p.id);
    }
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
    const filter = { category: qp.get('category'), action: qp.get('action'), q: qp.get('q') };
    return json(res, 200, {
      total: auditCount(filter),
      grandTotal: auditCount({}),
      rows: listAudit({ ...filter, limit: Number(qp.get('limit') || 200) }),
      categories: ['ALL', 'QA', 'DOC_LIFECYCLE', 'ACCESS', 'APPROVAL', 'ADMIN', 'AUTH', 'EVAL', 'REVIEW', 'FEEDBACK'],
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
    const rows = listAudit({ category: qp.get('category'), action: qp.get('action'), q: qp.get('q'), limit: 100000 });
    const csv = exportCsv(rows, p);
    audit(p, 'AUDIT', 'EXPORT', qp.get('category') || 'ALL',
      { rows: rows.length, action: qp.get('action') || null, watermark: `${p.username}:${p.id}` });
    res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="audit_export_${p.username}.csv"` });
    return res.end(csv);
  }

  // ---- settings ---------------------------------------------------------
  if (seg[0] === 'settings' && method === 'GET') {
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
      departments: all('SELECT * FROM departments ORDER BY code'),
      docTypes: all('SELECT * FROM doc_types ORDER BY code'),
      llm: { provider: providerName(), model: config.llm.model, effort: config.llm.effort,
        fallbacks: config.llm.fallbacks, priceIn: config.llm.priceIn, priceOut: config.llm.priceOut },
      cache: { enabled: config.cache.enabled, ttlDays: config.cache.ttlDays, similarity: config.cache.similarity,
        note: 'Permission scoping is not a setting — it is a built-in seatbelt (§8.5).' },
      retrieval: config.retrieval,
    });
  }
  if (seg[0] === 'admin' && seg[1] === 'activate-scheduled' && method === 'POST') {
    require_(p, 'ADMIN.USERS');
    return json(res, 200, { activated: lifecycle.activateScheduled(p) });
  }

  return json(res, 404, { error: `no route for ${method} ${url.pathname}` });
}

export { menuFor, principalFor, json, libraryRows, documentDetail };
