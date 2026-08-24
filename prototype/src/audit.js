// Wall 7 / BR-05: append-only audit trail with no exemptions.
// The table itself refuses UPDATE and DELETE (triggers in db.js), so this module
// only ever inserts. Super Admin actions are logged exactly like everyone else.
import { run, all, one } from './db.js';

export const CATEGORIES = ['QA', 'DOC_LIFECYCLE', 'ACCESS', 'APPROVAL', 'ADMIN', 'AUTH', 'EVAL', 'REVIEW', 'FEEDBACK'];

export function audit(actor, category, action, target, detail) {
  run(`INSERT INTO audit_log (actor_id, actor_name, category, action, target, detail_json)
       VALUES (?,?,?,?,?,?)`,
    actor?.id ?? null,
    actor?.full_name ?? actor?.username ?? 'system',
    category, action, target ?? null,
    detail === undefined ? null : JSON.stringify(detail));
}

/**
 * Shared filter builder so the listing and its count can never disagree.
 * `action` accepts a comma-separated list, which is what lets the UI filter to
 * "the refusals" — an outcome that spans two actions (a refusal decided before
 * the model was called, and one forced by citation enforcement afterwards).
 */
function buildFilter({ category, actorId, q, action } = {}) {
  const where = [];
  const params = [];
  if (category && category !== 'ALL') { where.push('category = ?'); params.push(category); }
  if (actorId) { where.push('actor_id = ?'); params.push(actorId); }
  if (action) {
    const list = String(action).split(',').map((s) => s.trim()).filter(Boolean);
    if (list.length) {
      where.push(`action IN (${list.map(() => '?').join(',')})`);
      params.push(...list);
    }
  }
  // Free text covers the asked question too, because it lives in detail_json.
  if (q) { where.push('(action LIKE ? OR target LIKE ? OR detail_json LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export function listAudit(opts = {}) {
  const { limit = 200, offset = 0 } = opts;
  const { clause, params } = buildFilter(opts);
  return all(`SELECT * FROM audit_log ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`,
    ...params, limit, offset);
}

export function auditCount(opts = {}) {
  const o = typeof opts === 'string' ? { category: opts } : opts;   // legacy call shape
  const { clause, params } = buildFilter(o);
  return one(`SELECT COUNT(*) c FROM audit_log ${clause}`, ...params).c;
}

/** The two actions that together mean "the system declined to answer" (BR-01). */
export const REFUSAL_ACTIONS = 'ANSWER_REFUSED,CITATION_ENFORCEMENT_REFUSAL';

/** AUDIT.EXPORT: exports are watermarked with the exporter identity (Wall 7). */
export function exportCsv(rows, actor) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ['id', 'created_at', 'actor_id', 'actor_name', 'category', 'action', 'target', 'detail_json'];
  const lines = [
    `# Policy Search System audit export — exported by ${actor.full_name} (user ${actor.id}) at ${new Date().toISOString()}`,
    `# WATERMARK: ${actor.username}:${actor.id}`,
    header.join(','),
    ...rows.map((r) => header.map((h) => esc(r[h])).join(',')),
  ];
  return lines.join('\n');
}
