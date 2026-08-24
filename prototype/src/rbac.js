// Permission keys and role mapping — a direct transcription of spec §9.0.
// Enforcement rule from §8.0(4): "UI hiding is convenience; the API check is the
// real security boundary." Every route in api.js names one of these keys.
import { all, one } from './db.js';

export const PERMS = [
  'ASK.QUERY', 'ASK.HISTORY.OWN', 'ASK.OLDVERSIONS',
  'DOC.VIEW', 'DOC.DOWNLOAD', 'DOC.UPLOAD', 'DOC.REVISE', 'DOC.RETIRE',
  'DOC.ACCESS.MANAGE', 'DOC.ACCESS.VIEW', 'DOC.REINDEX',
  'APPROVAL.QUEUE.VIEW', 'APPROVAL.DECIDE', 'APPROVAL.HISTORY.VIEW',
  'DASH.INDEXQUEUE.OWN', 'DASH.VIEW', 'DASH.EVAL.RUN', 'DASH.CACHE.CLEAR',
  'AUDIT.VIEW', 'AUDIT.EXPORT',
  'ADMIN.USERS', 'ADMIN.ROLES', 'ADMIN.DEPTS', 'ADMIN.LLM', 'ADMIN.RETENTION',
  'ADMIN.EVALSETS',
];

const STAFF = ['ASK.QUERY', 'ASK.HISTORY.OWN', 'ASK.OLDVERSIONS', 'DOC.VIEW', 'DOC.DOWNLOAD'];

// §9.0 enforcement notes: Approval Manager = Staff keys PLUS approval keys, and
// explicitly WITHOUT any DOC.UPLOAD/REVISE/RETIRE/ACCESS.MANAGE key (BR-13a).
export const ROLE_PERMS = {
  STAFF,
  DOC_MANAGER: [
    ...STAFF, 'DOC.UPLOAD', 'DOC.REVISE', 'DOC.RETIRE',
    'DOC.ACCESS.MANAGE', 'DOC.ACCESS.VIEW', 'DOC.REINDEX',
    'APPROVAL.QUEUE.VIEW', 'APPROVAL.HISTORY.VIEW', // "own only" — see ownSubmissionsOnly
    'DASH.INDEXQUEUE.OWN',
  ],
  APPROVAL_MANAGER: [
    ...STAFF, 'APPROVAL.QUEUE.VIEW', 'APPROVAL.DECIDE', 'APPROVAL.HISTORY.VIEW',
  ],
  AUDITOR: [
    ...STAFF, 'DOC.ACCESS.VIEW', 'APPROVAL.HISTORY.VIEW',
    'DASH.INDEXQUEUE.OWN', 'DASH.VIEW', 'AUDIT.VIEW', 'AUDIT.EXPORT',
  ],
  SUPER_ADMIN: [...PERMS],
};

export const ROLE_NAMES = {
  STAFF: 'Staff / Employee',
  DOC_MANAGER: 'Document Manager',
  APPROVAL_MANAGER: 'Approval Manager',
  AUDITOR: 'Auditor / Compliance',
  SUPER_ADMIN: 'Super Admin',
};

// §8.0(5) default landing page per role, most-privileged first.
export const LANDING = [
  ['SUPER_ADMIN', 'admin'], ['AUDITOR', 'audit'], ['APPROVAL_MANAGER', 'approvals'],
  ['DOC_MANAGER', 'library'], ['STAFF', 'ask'],
];

/** Full principal: roles, permission keys (union across roles), departments. */
export function loadPrincipal(userId) {
  const u = one('SELECT id, username, full_name, email, active FROM users WHERE id = ?', userId);
  if (!u || !u.active) return null;
  const roles = all(
    'SELECT r.key FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?',
    userId).map((r) => r.key);
  // §8.0(2): multiple roles = union of their keys.
  const perms = new Set();
  for (const r of roles) for (const p of ROLE_PERMS[r] || []) perms.add(p);
  const depts = all(
    `SELECT d.id, d.code, d.name, ud.managed
       FROM user_departments ud JOIN departments d ON d.id = ud.dept_id
      WHERE ud.user_id = ?`, userId);
  return {
    ...u,
    roles,
    perms: [...perms],
    departments: depts,
    deptIds: depts.map((d) => d.id),
    managedDeptIds: depts.filter((d) => d.managed).map((d) => d.id),
    landing: (LANDING.find(([r]) => roles.includes(r)) || [null, 'ask'])[1],
  };
}

export const can = (principal, key) => !!principal && principal.perms.includes(key);

/** "dept" scope from §9.0: permitted only where document.department is managed. */
export const managesDept = (principal, deptId) =>
  !!principal && (principal.roles.includes('SUPER_ADMIN') || principal.managedDeptIds.includes(deptId));

/**
 * The dagger note in §9.0: a Doc Manager holding APPROVAL.QUEUE.VIEW sees only
 * the status of their OWN submissions, never a decision right.
 */
export const ownSubmissionsOnly = (principal) =>
  !!principal && !principal.perms.includes('APPROVAL.DECIDE');

export class PermissionError extends Error {
  constructor(key) {
    super(`Forbidden: missing permission key ${key}`);
    this.status = 403; this.permKey = key;
  }
}

export function require_(principal, key) {
  if (!can(principal, key)) throw new PermissionError(key);
  return true;
}
