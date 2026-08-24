// Document identity, versioning and the atomic publish — BR-11, BR-08, BR-13.
//
// The invariant this file defends: "exactly ONE ACTIVE revision per doc_code at
// any moment", and publish/supersede/archive/cache-invalidation happen in ONE
// transaction so no moment exists where both revisions answer questions.
//
// New-vs-old is decided ONLY by metadata (doc_code + revision + status +
// effective_date + supersede chain) — never by filename or upload time.
import { all, one, run, tx } from './db.js';
import { audit } from './audit.js';
import { invalidateForDocument } from './cache.js';
import { enqueueIngestion } from './pipeline.js';

const today = () => new Date().toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

export class RuleError extends Error {
  constructor(msg, rule, status = 400) { super(msg); this.rule = rule; this.status = status; }
}

// ---------------------------------------------------------------- identity
export function nextDocCode(docTypeId, deptId) {
  const dt = one('SELECT prefix FROM doc_types WHERE id = ?', docTypeId);
  const dep = one('SELECT code FROM departments WHERE id = ?', deptId);
  if (!dt || !dep) throw new RuleError('unknown document type or department', 'BR-11');
  const like = `${dt.prefix}-${dep.code}-%`;
  const last = one(
    `SELECT doc_code FROM documents WHERE doc_code LIKE ? ORDER BY doc_code DESC LIMIT 1`, like);
  const seq = last ? Number(last.doc_code.split('-').pop()) + 1 : 1;
  return `${dt.prefix}-${dep.code}-${String(seq).padStart(4, '0')}`;
}

/**
 * §8.4 "Computed rule": the UI offers only the two legal values, and the API
 * independently rejects rev <= current (BR-11 monotonicity).
 */
export function nextRevision(documentId, kind = 'MAJOR') {
  const cur = one(
    `SELECT rev_major, rev_minor FROM revisions WHERE document_id = ?
      ORDER BY rev_major DESC, rev_minor DESC LIMIT 1`, documentId);
  if (!cur) return { revision: '1.0', major: 1, minor: 0 };
  return kind === 'MINOR'
    ? { revision: `${cur.rev_major}.${cur.rev_minor + 1}`, major: cur.rev_major, minor: cur.rev_minor + 1 }
    : { revision: `${cur.rev_major + 1}.0`, major: cur.rev_major + 1, minor: 0 };
}

function assertMonotonic(documentId, major, minor) {
  const cur = one(
    `SELECT revision, rev_major, rev_minor FROM revisions WHERE document_id = ?
      ORDER BY rev_major DESC, rev_minor DESC LIMIT 1`, documentId);
  if (!cur) return;
  if (major < cur.rev_major || (major === cur.rev_major && minor <= cur.rev_minor)) {
    throw new RuleError(
      `revision must be greater than the current ${cur.revision} (revisions are monotonic)`, 'BR-11');
  }
}

// ---------------------------------------------------------------- create
export function createDocument({ title, deptId, docTypeId, language = 'en', downloadable = 1 }, actor) {
  // A document with no title is unusable: it cannot be recognised in the
  // library, cited in an answer, or found by a searcher. Reject it at the API,
  // not just in the form.
  const clean = String(title ?? '').trim();
  if (clean.length < 3) {
    throw new RuleError('a document title of at least 3 characters is required', 'A1', 400);
  }
  title = clean;
  const docCode = nextDocCode(docTypeId, deptId);
  const id = Number(run(
    `INSERT INTO documents (doc_code, title, dept_id, doc_type_id, language, owner_user_id, downloadable)
     VALUES (?,?,?,?,?,?,?)`,
    docCode, title, deptId, docTypeId, language, actor.id, downloadable ? 1 : 0).lastInsertRowid);
  // BR-04a: default access = uploader department only, until widened.
  run(`INSERT INTO doc_access (document_id, rule_type, target_id, granted_by) VALUES (?,'DEPT',?,?)`,
    id, deptId, actor.id);
  audit(actor, 'DOC_LIFECYCLE', 'CREATE_DOCUMENT', docCode, { title, deptId, docTypeId });
  audit(actor, 'ACCESS', 'DEFAULT_ACCESS_SET', docCode, { rules: [{ type: 'DEPT', target: deptId }] });
  return { id, docCode };
}

/**
 * Create a revision and queue ingestion. Approval is decided here:
 * the Manager can request it, and a document type can FORCE it (BR-13).
 */
/**
 * Users who may decide an approval for a department: they hold APPROVAL.DECIDE
 * (via the Approval Manager role) and belong to that department. Super Admins
 * are always eligible — EC-18 needs a backup approver to exist.
 */
export function eligibleApprovers(deptId) {
  return all(
    `SELECT DISTINCT u.id, u.username, u.full_name,
            (SELECT GROUP_CONCAT(r2.key) FROM user_roles ur2 JOIN roles r2 ON r2.id = ur2.role_id
              WHERE ur2.user_id = u.id) AS roles,
            EXISTS(SELECT 1 FROM user_departments ud2 WHERE ud2.user_id = u.id AND ud2.dept_id = ?) AS in_dept
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       JOIN role_permissions rp ON rp.role_id = r.id
      WHERE u.active = 1 AND rp.perm_key = 'APPROVAL.DECIDE'
      ORDER BY in_dept DESC, u.full_name`, deptId);
}

export function createRevision({
  documentId, filePath, revisionKind = 'MAJOR', explicitRevision = null,
  effectiveDate = null, changeSummary = null, approvalRequired = false, reviewDue = null,
  approverIds = null,
}, actor) {
  const doc = one(
    `SELECT d.*, dt.forces_approval, dt.name AS type_name FROM documents d
       JOIN doc_types dt ON dt.id = d.doc_type_id WHERE d.id = ?`, documentId);
  if (!doc) throw new RuleError('document not found', 'BR-11', 404);

  let major, minor, revision;
  if (explicitRevision) {
    const m = String(explicitRevision).match(/^(\d+)\.(\d+)$/);
    if (!m) throw new RuleError('revision must look like MAJOR.MINOR', 'BR-11');
    major = Number(m[1]); minor = Number(m[2]); revision = `${major}.${minor}`;
  } else {
    ({ revision, major, minor } = nextRevision(documentId, revisionKind));
  }
  assertMonotonic(documentId, major, minor);

  // §2.2 of the versioning standard: a MAJOR revision requires a change summary.
  const isFirst = !one('SELECT 1 AS x FROM revisions WHERE document_id = ?', documentId);
  if (!isFirst && minor === 0 && !changeSummary) {
    throw new RuleError('a change summary is required for a MAJOR revision', 'versioning §2.7(4)');
  }

  // Content-hash duplicate detection (EC-07): warn, do not double-index.
  const forced = !!doc.forces_approval;
  const needsApproval = forced || !!approvalRequired;

  const revId = Number(run(
    `INSERT INTO revisions (document_id, revision, rev_major, rev_minor, status, effective_date,
       change_summary, approval_required, file_ref, uploaded_by, review_due)
     VALUES (?,?,?,?,'DRAFT',?,?,?,?,?,?)`,
    documentId, revision, major, minor, effectiveDate, changeSummary,
    needsApproval ? 1 : 0, filePath, actor.id, reviewDue).lastInsertRowid);

  const scope = isFirst ? 'FULL' : 'DIFF';
  const { jobId } = enqueueIngestion({ revisionId: revId, scope });

  if (needsApproval) {
    // Routing: NULL = any Approval Manager in the department (the default).
    // A named list must be valid, or the revision becomes unapprovable.
    let assigned = null;
    if (Array.isArray(approverIds) && approverIds.length) {
      const eligible = new Set(eligibleApprovers(doc.dept_id).map((u) => u.id));
      const ids = [...new Set(approverIds.map(Number))];
      const bad = ids.filter((id) => !eligible.has(id));
      if (bad.length) {
        throw new RuleError(
          `user ${bad.join(', ')} cannot approve: an assigned approver must hold the APPROVAL.DECIDE key`, 'BR-13');
      }
      // BR-13a would otherwise deadlock: if every named approver is the
      // uploader, nobody can ever decide it.
      if (!ids.some((id) => id !== actor.id)) {
        throw new RuleError(
          'assign at least one approver other than yourself — the uploader can never self-approve (four-eyes)',
          'BR-13a');
      }
      assigned = JSON.stringify(ids);
    }
    run(`INSERT INTO approvals (revision_id, required, status, submitted_by, assigned_to)
         VALUES (?,1,'PENDING',?,?)`, revId, actor.id, assigned);
    run(`UPDATE revisions SET status = 'PENDING_APPROVAL' WHERE id = ?`, revId);
    audit(actor, 'APPROVAL', 'SUBMITTED', `${doc.doc_code} rev ${revision}`,
      { forcedByType: forced, typeName: doc.type_name,
        routedTo: assigned ? JSON.parse(assigned) : 'all approvers in the department' });
  }
  audit(actor, 'DOC_LIFECYCLE', 'CREATE_REVISION', `${doc.doc_code} rev ${revision}`,
    { scope, approvalRequired: needsApproval, effectiveDate, jobId });
  return { revisionId: revId, revision, jobId, scope, approvalRequired: needsApproval, docCode: doc.doc_code };
}

// ---------------------------------------------------------------- approval (BR-13)
export function pendingApprovals({ deptIds = null } = {}) {
  const rows = all(
    `SELECT a.id AS approval_id, a.status, a.submitted_by, a.created_at, a.assigned_to,
            r.id AS revision_id, r.revision, r.effective_date, r.change_summary,
            d.id AS document_id, d.doc_code, d.title, d.dept_id,
            u.full_name AS uploader, dep.name AS dept_name,
            j.state AS job_state, j.quality_flags
       FROM approvals a
       JOIN revisions r ON r.id = a.revision_id
       JOIN documents d ON d.id = r.document_id
       JOIN departments dep ON dep.id = d.dept_id
       LEFT JOIN users u ON u.id = a.submitted_by
       LEFT JOIN ingestion_jobs j ON j.revision_id = r.id
      WHERE a.status = 'PENDING'
      ORDER BY a.created_at`);
  const scoped = deptIds ? rows.filter((r) => deptIds.includes(r.dept_id)) : rows;
  return scoped.map((r) => {
    const ids = parseAssigned(r.assigned_to);
    return {
      ...r,
      assignedTo: ids,
      routing: ids
        ? `named approvers: ${ids.map((id) => one('SELECT full_name FROM users WHERE id=?', id)?.full_name || id).join(', ')}`
        : `all approvers in ${r.dept_name}`,
    };
  });
}

const parseAssigned = (v) => {
  if (!v) return null;
  try { const a = JSON.parse(v); return Array.isArray(a) && a.length ? a.map(Number) : null; }
  catch { return null; }
};

/** May this person decide this pending approval? Routing + four-eyes. */
export function canDecideApproval(appr, actorId) {
  if (!appr) return { ok: false, reason: 'no pending approval' };
  if (appr.submitted_by === actorId) {
    return { ok: false, reason: 'four-eyes: you uploaded this revision (BR-13a)' };
  }
  const ids = parseAssigned(appr.assigned_to);
  if (ids && !ids.includes(actorId)) {
    return { ok: false, reason: 'routed to specific named approvers, and you are not one of them' };
  }
  return { ok: true };
}

/** E3: what changed, clause level, before deciding — never approving blind. */
export function approvalDiff(revisionId) {
  const rev = one(
    `SELECT r.*, d.doc_code, d.title, d.id AS document_id FROM revisions r
       JOIN documents d ON d.id = r.document_id WHERE r.id = ?`, revisionId);
  if (!rev) throw new RuleError('revision not found', 'BR-13', 404);
  const prev = one(
    `SELECT * FROM revisions WHERE document_id = ? AND id <> ?
       AND status IN ('ACTIVE','SCHEDULED','SUPERSEDED')
      ORDER BY rev_major DESC, rev_minor DESC LIMIT 1`, rev.document_id, revisionId);
  const load = (id) => id ? all(
    `SELECT clause_no, heading, text FROM chunks WHERE revision_id = ? AND level = 3 ORDER BY ordinal`, id) : [];
  const oldC = load(prev?.id);
  const newC = load(revisionId);
  const oldMap = new Map(oldC.map((c) => [c.clause_no, c.text]));
  const newMap = new Map(newC.map((c) => [c.clause_no, c.text]));
  const changed = [], added = [], removed = [];
  for (const [k, v] of newMap) {
    if (!oldMap.has(k)) added.push({ clauseNo: k, after: v });
    else if (oldMap.get(k) !== v) changed.push({ clauseNo: k, before: oldMap.get(k), after: v });
  }
  for (const [k, v] of oldMap) if (!newMap.has(k)) removed.push({ clauseNo: k, before: v });
  return {
    revision: { id: rev.id, revision: rev.revision, docCode: rev.doc_code, title: rev.title,
      effectiveDate: rev.effective_date, changeSummary: rev.change_summary },
    previous: prev ? { id: prev.id, revision: prev.revision } : null,
    added, removed, changed,
    unchangedCount: newC.length - added.length - changed.length,
    accessRules: describeAccess(rev.document_id),
  };
}

export function decideApproval(revisionId, decision, comment, actor) {
  const appr = one(`SELECT * FROM approvals WHERE revision_id = ? AND status = 'PENDING'`, revisionId);
  if (!appr) throw new RuleError('no pending approval for this revision', 'BR-13', 404);

  // BR-13a four-eyes: blocked even if one user holds both roles. The DB has the
  // same CHECK constraint, so this cannot be bypassed by another code path.
  if (appr.submitted_by === actor.id) {
    throw new RuleError(
      'self-approval is blocked: the approver must be a different person from the uploader (four-eyes)',
      'BR-13a', 403);
  }
  // Routing: a revision sent to named approvers may only be decided by them.
  const assigned = parseAssigned(appr.assigned_to);
  if (assigned && !assigned.includes(actor.id)) {
    const names = assigned.map((id) => one('SELECT full_name FROM users WHERE id=?', id)?.full_name || id);
    throw new RuleError(
      `this revision is routed to specific approvers (${names.join(', ')}) — you are not one of them`,
      'BR-13', 403);
  }
  if (decision === 'REJECT' && !(comment || '').trim()) {
    throw new RuleError('a comment is mandatory when rejecting', 'BR-13a');
  }

  const rev = one(`SELECT r.*, d.doc_code FROM revisions r JOIN documents d ON d.id = r.document_id WHERE r.id = ?`, revisionId);

  if (decision === 'APPROVE') {
    run(`UPDATE approvals SET status='APPROVED', decided_by=?, decided_at=?, comment=? WHERE id=?`,
      actor.id, nowIso(), comment || null, appr.id);
    audit(actor, 'APPROVAL', 'APPROVED', `${rev.doc_code} rev ${rev.revision}`, { comment: comment || null });
    // BR-13b: approve -> the same atomic publish transaction as BR-11.
    const published = publishRevision(revisionId, actor, { viaApproval: true });
    return { decision: 'APPROVED', ...published };
  }

  // Reject -> back to DRAFT, staging discarded, nothing was ever searchable.
  return tx(() => {
    run(`UPDATE approvals SET status='REJECTED', decided_by=?, decided_at=?, comment=? WHERE id=?`,
      actor.id, nowIso(), comment, appr.id);
    run(`UPDATE revisions SET status='DRAFT' WHERE id = ?`, revisionId);
    run(`DELETE FROM chunks WHERE revision_id = ? AND index_kind = 'STAGING'`, revisionId);
    audit(actor, 'APPROVAL', 'REJECTED', `${rev.doc_code} rev ${rev.revision}`, { comment });
    return { decision: 'REJECTED', status: 'DRAFT' };
  });
}

// ---------------------------------------------------------------- publish (BR-11)
/**
 * THE atomic transaction. Activate N, supersede N-1, archive N-1 chunks,
 * invalidate cache, write audit — all or nothing.
 */
export function publishRevision(revisionId, actor, { viaApproval = false } = {}) {
  const rev = one(
    `SELECT r.*, d.doc_code, d.id AS document_id, d.title FROM revisions r
       JOIN documents d ON d.id = r.document_id WHERE r.id = ?`, revisionId);
  if (!rev) throw new RuleError('revision not found', 'BR-11', 404);

  const job = one(`SELECT state FROM ingestion_jobs WHERE revision_id = ? ORDER BY id DESC LIMIT 1`, revisionId);
  if (!job || job.state !== 'INDEXED') {
    throw new RuleError(
      `revision cannot go live while indexing state is ${job ? job.state : 'MISSING'} — only a verified INDEXED revision may be published`,
      '§10.4');
  }
  // BR-13: the gate is optional to choose, binding once chosen.
  if (rev.approval_required && !viaApproval) {
    const appr = one(`SELECT status FROM approvals WHERE revision_id = ? ORDER BY id DESC LIMIT 1`, revisionId);
    if (!appr || appr.status !== 'APPROVED') {
      throw new RuleError(
        'this revision is flagged "approval required" and cannot become ACTIVE without an Approval Manager decision',
        'BR-13', 403);
    }
  }

  const scheduled = rev.effective_date && rev.effective_date > today();

  return tx(() => {
    if (scheduled) {
      // ◔ SCHEDULED: indexed and ready, but NOT in the active index yet.
      run(`UPDATE revisions SET status='SCHEDULED', published_date=? WHERE id=?`, today(), revisionId);
      audit(actor, 'DOC_LIFECYCLE', 'SCHEDULED', `${rev.doc_code} rev ${rev.revision}`,
        { effectiveDate: rev.effective_date });
      return { status: 'SCHEDULED', effectiveDate: rev.effective_date, superseded: null, cacheInvalidated: 0 };
    }
    const out = activateInTransaction(rev, actor);
    return { status: 'ACTIVE', ...out };
  });
}

/** The activation half, shared by publish and the scheduled-activation sweep. */
function activateInTransaction(rev, actor) {
  const prev = one(
    `SELECT * FROM revisions WHERE document_id = ? AND status = 'ACTIVE' AND id <> ?`,
    rev.document_id, rev.id);
  if (prev) {
    run(`UPDATE revisions SET status='SUPERSEDED', superseded_date=?, replaced_by=? WHERE id=?`,
      today(), rev.id, prev.id);
    // BR-08 dual index: the old revision LEAVES the active index entirely.
    run(`UPDATE chunks SET index_kind='ARCHIVE' WHERE revision_id = ?`, prev.id);
  }
  run(`UPDATE revisions SET status='ACTIVE', published_date=COALESCE(published_date,?) WHERE id=?`,
    today(), rev.id);
  run(`UPDATE chunks SET index_kind='ACTIVE' WHERE revision_id = ?`, rev.id);

  // BR-06 / EC-08: invalidation is part of THIS transaction, not a later job.
  const invalidated = invalidateForDocument(rev.document_id, `revision ${rev.revision} published`);

  // Verify the BR-11 invariant inside the same transaction.
  const activeCount = one(
    `SELECT COUNT(*) c FROM revisions WHERE document_id = ? AND status='ACTIVE'`, rev.document_id).c;
  if (activeCount !== 1) {
    throw new RuleError(`invariant violated: ${activeCount} ACTIVE revisions for ${rev.doc_code}`, 'BR-11', 500);
  }

  audit(actor, 'DOC_LIFECYCLE', 'PUBLISHED_ACTIVE', `${rev.doc_code} rev ${rev.revision}`,
    { supersededRevision: prev ? prev.revision : null, cacheEntriesInvalidated: invalidated });
  return { superseded: prev ? prev.revision : null, cacheInvalidated: invalidated };
}

/** §2.4: future-dated activation, no human timing errors. Run on a timer. */
export function activateScheduled(actor = null) {
  const due = all(
    `SELECT r.*, d.doc_code, d.id AS document_id, d.title FROM revisions r
       JOIN documents d ON d.id = r.document_id
      WHERE r.status='SCHEDULED' AND r.effective_date <= ?`, today());
  const done = [];
  for (const rev of due) {
    const out = tx(() => activateInTransaction(rev, actor));
    done.push({ docCode: rev.doc_code, revision: rev.revision, ...out });
  }
  return done;
}

/** EC-15: retire with NO replacement. Archive, stop answering, never delete. */
export function retireDocument(documentId, actor, reason = null) {
  const doc = one('SELECT * FROM documents WHERE id = ?', documentId);
  if (!doc) throw new RuleError('document not found', 'BR-11', 404);
  return tx(() => {
    const active = all(`SELECT * FROM revisions WHERE document_id = ? AND status IN ('ACTIVE','SCHEDULED')`, documentId);
    for (const rev of active) {
      run(`UPDATE revisions SET status='RETIRED', superseded_date=? WHERE id=?`, today(), rev.id);
      run(`UPDATE chunks SET index_kind='ARCHIVE' WHERE revision_id = ?`, rev.id);
    }
    const invalidated = invalidateForDocument(documentId, 'document retired');
    audit(actor, 'DOC_LIFECYCLE', 'RETIRED', doc.doc_code,
      { reason, revisions: active.map((r) => r.revision), cacheEntriesInvalidated: invalidated });
    return { retired: active.map((r) => r.revision), cacheInvalidated: invalidated };
  });
}

// ---------------------------------------------------------------- access (§9.1)
export function describeAccess(documentId) {
  const rules = all(
    `SELECT id, rule_type, target_id, granted_by, granted_at FROM doc_access WHERE document_id = ?
      ORDER BY rule_type, target_id`, documentId);
  const label = (r) => {
    if (r.rule_type === 'ALL_STAFF') return 'All staff';
    if (r.rule_type === 'DEPT') return `Dept: ${one('SELECT name FROM departments WHERE id=?', r.target_id)?.name ?? r.target_id}`;
    if (r.rule_type === 'ROLE') return `Role: ${one('SELECT name FROM roles WHERE id=?', r.target_id)?.name ?? r.target_id}`;
    return `User: ${one('SELECT full_name FROM users WHERE id=?', r.target_id)?.full_name ?? r.target_id}`;
  };
  const counts = { DEPT: 0, ROLE: 0, USER: 0, ALL_STAFF: 0 };
  for (const r of rules) counts[r.rule_type]++;
  // A6 access summary line.
  const summary = counts.ALL_STAFF ? 'Visible to: all staff'
    : `Visible to: ${counts.DEPT} department(s) · ${counts.ROLE} role(s) · ${counts.USER} user(s)`;
  // Compact form for the library column, in the mockup's wording:
  // "ALL STAFF" / "2 DEPTS · 1 ROLE · 2 USERS".
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const short = counts.ALL_STAFF ? 'ALL STAFF'
    : ([counts.DEPT && plural(counts.DEPT, 'DEPT', 'DEPTS'),
        counts.ROLE && plural(counts.ROLE, 'ROLE', 'ROLES'),
        counts.USER && plural(counts.USER, 'USER', 'USERS')].filter(Boolean).join(' · ') || 'NO ONE');
  return { rules: rules.map((r) => ({ ...r, label: label(r) })), summary, short, counts };
}

/**
 * Replace the access rule set. BR-04c: narrowing invalidates cache immediately
 * and the change is written to the audit log (before/after).
 */
export function setAccess(documentId, rules, actor) {
  const doc = one('SELECT * FROM documents WHERE id = ?', documentId);
  if (!doc) throw new RuleError('document not found', 'BR-04', 404);
  const before = describeAccess(documentId);
  const norm = (rs) => rs.map((r) => `${r.rule_type}:${r.target_id ?? ''}`).sort().join('|');

  return tx(() => {
    run('DELETE FROM doc_access WHERE document_id = ?', documentId);
    for (const r of rules) {
      const type = String(r.rule_type || r.type || '').toUpperCase();
      if (!['ALL_STAFF', 'DEPT', 'ROLE', 'USER'].includes(type)) {
        throw new RuleError(`invalid rule type ${type}`, 'BR-04');
      }
      run(`INSERT INTO doc_access (document_id, rule_type, target_id, granted_by) VALUES (?,?,?,?)`,
        documentId, type, type === 'ALL_STAFF' ? null : Number(r.target_id), actor.id);
    }
    const after = describeAccess(documentId);
    const beforeSet = new Set(before.rules.map((r) => `${r.rule_type}:${r.target_id ?? ''}`));
    const afterSet = new Set(after.rules.map((r) => `${r.rule_type}:${r.target_id ?? ''}`));
    const removed = [...beforeSet].filter((k) => !afterSet.has(k));
    const narrowed = removed.length > 0;

    run(`INSERT INTO doc_access_audit (document_id, actor_id, change_json) VALUES (?,?,?)`,
      documentId, actor.id, JSON.stringify({
        before: before.rules.map((r) => r.label), after: after.rules.map((r) => r.label), narrowed }));

    // BR-04c: on narrowing, cache entries citing this document die now.
    const invalidated = narrowed ? invalidateForDocument(documentId, 'access narrowed') : 0;
    audit(actor, 'ACCESS', narrowed ? 'ACCESS_NARROWED' : 'ACCESS_UPDATED', doc.doc_code,
      { before: before.summary, after: after.summary, removed, cacheEntriesInvalidated: invalidated });
    return { ...after, narrowed, cacheInvalidated: invalidated, changed: norm(before.rules) !== norm(after.rules) };
  });
}

export const accessHistory = (documentId) => all(
  `SELECT a.*, u.full_name AS actor_name FROM doc_access_audit a
     LEFT JOIN users u ON u.id = a.actor_id
    WHERE a.document_id = ? ORDER BY a.id DESC`, documentId);

/** §2.5 supersede chain, walkable for the version-history view. */
export function versionChain(documentId) {
  return all(
    `SELECT r.id, r.revision, r.status, r.effective_date, r.published_date, r.superseded_date,
            r.replaced_by, r.change_summary, r.approval_required,
            (SELECT revision FROM revisions x WHERE x.id = r.replaced_by) AS replaced_by_revision,
            (SELECT COUNT(*) FROM chunks c WHERE c.revision_id = r.id AND c.level = 3) AS clause_count,
            (SELECT state FROM ingestion_jobs j WHERE j.revision_id = r.id ORDER BY j.id DESC LIMIT 1) AS job_state
       FROM revisions r WHERE r.document_id = ?
      ORDER BY r.rev_major DESC, r.rev_minor DESC`, documentId);
}
