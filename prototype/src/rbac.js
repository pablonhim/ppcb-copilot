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

/* What each role can actually DO, in one sentence.
 *
 * Written from ROLE_PERMS above, not from an idea of the job title: the sign-in
 * screen is the first place anyone meets the permission model, and a summary
 * that flatters a role is worse than none. Where a role is defined as much by
 * what it CANNOT do — an Approval Manager holds no upload key at all (BR-13a) —
 * the sentence says so, because that is the half people get wrong.
 *
 * Kept here beside the key sets so the two are edited together. The sign-in
 * screen is drawn by two clients, and a copy in each would drift.
 */
export const ROLE_SUMMARY = {
  STAFF: 'Asks questions and reads the documents they are permitted to see. No administration at all: uploads nothing, approves nothing.',
  DOC_MANAGER: 'Uploads, revises and retires documents in their own departments, and sets who may find them. Cannot approve their own submission.',
  APPROVAL_MANAGER: 'Approves or rejects a revision before it goes live. Holds no upload or edit key at all, by design.',
  AUDITOR: 'Reads and exports the audit log, and sees every document’s metadata for oversight. Changes nothing.',
  SUPER_ADMIN: 'Everything the other roles can do, plus users, roles, departments and settings. Its own permissions cannot be edited away.',
};

/**
 * The keys that make the admin workspace worth showing at all.
 *
 * A person holding none of them has nothing to do at `/`: every administration
 * item is hidden (§8.0(1) — hidden, not disabled), leaving a workspace shell
 * around the two things the chat client already does better. So the sign-in
 * sends them to /chat instead, and both clients decide that from ONE list.
 *
 * It was three lists — one in each client — which is the drift this codebase has
 * been bitten by twice already. It is computed on the principal now, so a client
 * asks `user.canAdmin` rather than re-deriving it.
 */
export const ADMIN_KEYS = [
  'DOC.UPLOAD', 'DOC.REVISE', 'APPROVAL.DECIDE', 'AUDIT.VIEW', 'DASH.VIEW', 'ADMIN.USERS',
];

// §8.0(5) default landing page per role, most-privileged first.
export const LANDING = [
  ['SUPER_ADMIN', 'admin'], ['AUDITOR', 'audit'], ['APPROVAL_MANAGER', 'approvals'],
  ['DOC_MANAGER', 'library'],
  /* Staff land in the CHAT, not on a workspace screen. This said 'ask', which
     was true until asking left the workspace; it then named a screen the menu
     no longer offers. Harmless while the redirect holds, and a trap the day it
     does not. */
  ['STAFF', 'chat'],
];

/**
 * Role keys, most-privileged first — so `rankRoles(keys)[0]` is the one a screen
 * files a person under.
 *
 * Reuses the §8.0(5) landing-page ranking rather than inventing a second order,
 * and lives here so the sign-in screen and the Users & Roles table cannot
 * disagree about which of someone's roles is the primary one. They already did:
 * the table listed Thida as "Doc Manager, Approval Manager" (database order)
 * while the sign-in filed her under Approval Manager.
 */
export function rankRoles(keys) {
  const order = LANDING.map(([key]) => key);
  const rankOf = (k) => { const i = order.indexOf(k); return i < 0 ? order.length : i; };
  return [...new Set(keys || [])].filter(Boolean).sort((a, b) => rankOf(a) - rankOf(b));
}

/** Full principal: roles, permission keys (union across roles), departments. */
/**
 * SUPER_ADMIN's key set is not editable at runtime.
 *
 * Every other role's permissions are stored in `role_permissions` and can be
 * adjusted by a Super Admin. Super Admin itself cannot, because the one thing an
 * administration screen must never be able to do is make the system
 * unadministrable — remove ADMIN.USERS from SUPER_ADMIN and nobody can put it
 * back through the UI.
 */
export const IMMUTABLE_ROLES = new Set(['SUPER_ADMIN']);

/**
 * Effective permission keys for a role, read from the DATABASE.
 *
 * This used to read the ROLE_PERMS constant while the Settings screen told
 * administrators that "role→permission-key mapping lives in the DB; every
 * change is audit-logged". The table existed and was seeded, but nothing ever
 * read it for authorisation, so the claim was false and any edit would have had
 * no effect. ROLE_PERMS is now the SEED and the fallback, not the authority.
 */
export function permsForRole(roleKey) {
  if (IMMUTABLE_ROLES.has(roleKey)) return ROLE_PERMS[roleKey] || [];
  const rows = all(
    `SELECT rp.perm_key FROM role_permissions rp JOIN roles r ON r.id = rp.role_id
      WHERE r.key = ? ORDER BY rp.perm_key`, roleKey);
  // An empty row set means the role was never seeded (an older database file),
  // not that the role has no permissions — falling back is safer than silently
  // stripping every key from everyone holding it.
  return rows.length ? rows.map((r) => r.perm_key) : (ROLE_PERMS[roleKey] || []);
}

export function loadPrincipal(userId) {
  const u = one('SELECT id, username, full_name, email, active FROM users WHERE id = ?', userId);
  if (!u || !u.active) return null;
  const roles = all(
    'SELECT r.key FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?',
    userId).map((r) => r.key);
  // §8.0(2): multiple roles = union of their keys.
  const perms = new Set();
  for (const r of roles) for (const p of permsForRole(r)) perms.add(p);
  const depts = all(
    `SELECT d.id, d.code, d.name, d.branch_id, ud.managed
       FROM user_departments ud JOIN departments d ON d.id = ud.dept_id
      WHERE ud.user_id = ?`, userId);
  /* BRANCH > DEPARTMENT > EMPLOYEE: the branch is derived, never stored on the
   * user. src/admin.js refuses a department set that spans more than one branch,
   * so "the first one" is the only one — and a user with no department yet
   * simply has no branch. */
  const branchId = depts.find((d) => d.branch_id)?.branch_id ?? null;
  const branch = branchId
    ? one('SELECT id, code, name, kind FROM branches WHERE id = ?', branchId) : null;
  return {
    ...u,
    roles,
    perms: [...perms],
    departments: depts,
    branch,
    deptIds: depts.map((d) => d.id),
    managedDeptIds: depts.filter((d) => d.managed).map((d) => d.id),
    landing: (LANDING.find(([r]) => roles.includes(r)) || [null, 'ask'])[1],
    // Human names for `roles`, index for index — so a client never has to
    // prettify a key like STAFF into 'Staff / Employee' and get it wrong.
    roleLabels: roles.map((r) => ROLE_NAMES[r] || r),
    // Whether the admin workspace has anything for them; see ADMIN_KEYS.
    canAdmin: ADMIN_KEYS.some((k) => perms.has(k)),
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
