/* ===========================================================================
 * ADMINISTRATION — users, role assignment, role permissions, departments,
 * branches, document types.
 *
 * Everything here is guarded by ADMIN.USERS at the route, so this module's job
 * is the RULES, not the authorisation. The rules are the point: an
 * administration screen is the one place where a careless click can lock the
 * bank out of its own system, grant somebody more than their job needs, or
 * quietly break the audit trail. Each guard below exists because of a specific
 * way that could happen.
 *
 * Four principles, applied consistently:
 *
 *  1. NEVER DELETE WHAT IS REFERENCED. Audit rows (BR-05) and document
 *     ownership point at users, departments and branches forever. Rows are
 *     DEACTIVATED, never removed, unless nothing references them at all.
 *
 *  2. NO SELF-LOCKOUT, NO SYSTEM-LOCKOUT. You cannot deactivate yourself,
 *     remove your own last administrative role, or remove the last active
 *     Super Admin. SUPER_ADMIN's permission set is immutable.
 *
 *  3. VALIDATE ON THE SERVER. The UI is convenience; this is the boundary
 *     (§8.0(4)). Every field is checked here even when the form checks it too.
 *
 *  4. AUDIT BEFORE IT TAKES EFFECT. Every mutation writes an append-only audit
 *     row inside the same transaction as the change, with the before and after
 *     values, so "who changed this and to what" is always answerable.
 * ========================================================================= */
import { all, one, run, tx } from './db.js';
import { audit } from './audit.js';
import { PERMS, ROLE_PERMS, ROLE_NAMES, IMMUTABLE_ROLES, permsForRole, rankRoles } from './rbac.js';
import { makeHash, verifyHash } from './hash.js';

export class AdminError extends Error {
  constructor(message, rule = '§9.0', status = 400) {
    super(message);
    this.rule = rule;
    this.status = status;
  }
}
const bad = (m, rule, status) => { throw new AdminError(m, rule, status); };

// ---------------------------------------------------------------- validation
const MIN_PASSWORD = 8;

const cleanStr = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');

function checkUsername(v) {
  const u = String(v ?? '').trim().toLowerCase();
  if (u.length < 3 || u.length > 32) bad('username must be 3–32 characters', '§9.0');
  if (!/^[a-z][a-z0-9._-]*$/.test(u)) {
    bad('username must start with a letter and contain only lowercase letters, digits, dot, hyphen or underscore', '§9.0');
  }
  return u;
}

function checkFullName(v) {
  const n = cleanStr(v);
  if (n.length < 2 || n.length > 80) bad('full name must be 2–80 characters', '§9.0');
  return n;
}

function checkEmail(v) {
  const e = String(v ?? '').trim().toLowerCase();
  if (!e) return null;                       // optional
  if (e.length > 120 || !/^[^\s@]+@[^\s@.]+\.[^\s@]+$/.test(e)) bad(`"${e}" is not a valid email address`, '§9.0');
  return e;
}

function checkPassword(v) {
  const p = String(v ?? '');
  if (p.length < MIN_PASSWORD) bad(`password must be at least ${MIN_PASSWORD} characters`, '§9.0');
  if (!/[a-z]/i.test(p) || !/[0-9]/.test(p)) bad('password must contain at least one letter and one digit', '§9.0');
  return p;
}

function checkCode(v, { len = null, min = 2, max = 8, label = 'code' } = {}) {
  const c = String(v ?? '').trim().toUpperCase();
  if (len && c.length !== len) bad(`${label} must be exactly ${len} characters`, '§9.0');
  if (!len && (c.length < min || c.length > max)) bad(`${label} must be ${min}–${max} characters`, '§9.0');
  if (!/^[A-Z0-9]+$/.test(c)) bad(`${label} must be letters and digits only`, '§9.0');
  return c;
}

// ---------------------------------------------------------------- lockout guards
const activeSuperAdmins = () => all(
  `SELECT u.id, u.username FROM users u
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id
    WHERE r.key = 'SUPER_ADMIN' AND u.active = 1`);

/** Refuse a change that would leave the system with no active Super Admin. */
function guardLastSuperAdmin(afterFn) {
  const before = activeSuperAdmins().length;
  if (before === 0) return;                  // nothing to protect
  if (afterFn() === 0) {
    bad('this would leave the system with no active Super Admin — assign the role to somebody else first',
      '§9.0', 409);
  }
}

const roleIdsOf = (userId) => all(
  'SELECT r.key FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?',
  userId).map((r) => r.key);

// ---------------------------------------------------------------- users
/**
 * Every user with their derived branch.
 *
 * `branch_id` is NOT read from the user row — it comes through the department,
 * because that is the only place the org chart records it. The subquery picks
 * the lowest department id, which is unambiguous: normaliseDepts() refuses a
 * department set that spans branches.
 */
export function listUsers() {
  const rows = all(
    `WITH home AS (
       SELECT ud.user_id, MIN(d.id) AS dept_id
         FROM user_departments ud JOIN departments d ON d.id = ud.dept_id
        GROUP BY ud.user_id)
     SELECT u.id, u.username, u.full_name, u.email, u.active,
            d.branch_id AS branch_id, b.code AS branch_code, b.name AS branch_name,
            (SELECT GROUP_CONCAT(r.key) FROM user_roles ur JOIN roles r ON r.id = ur.role_id
              WHERE ur.user_id = u.id)                                          AS role_keys,
            (SELECT GROUP_CONCAT(d2.code || CASE WHEN ud.managed THEN '*' ELSE '' END, ' ')
               FROM user_departments ud JOIN departments d2 ON d2.id = ud.dept_id
              WHERE ud.user_id = u.id)                                          AS dept_codes,
            (SELECT COUNT(*) FROM qa_logs q WHERE q.user_id = u.id)             AS questions,
            (SELECT COUNT(*) FROM audit_log a WHERE a.actor_id = u.id)          AS audit_rows,
            (SELECT MAX(a.created_at) FROM audit_log a
              WHERE a.actor_id = u.id AND a.action = 'LOGIN')                   AS last_login
       FROM users u
       LEFT JOIN home h      ON h.user_id = u.id
       LEFT JOIN departments d ON d.id = h.dept_id
       LEFT JOIN branches b  ON b.id = d.branch_id
      ORDER BY u.username`);
  return rows.map((u) => {
    const roleKeys = rankRoles((u.role_keys || '').split(','));
    return {
      ...u,
      roleKeys,
      roleLabels: roleKeys.map((k) => ROLE_NAMES[k] || k),
      primaryRole: roleKeys[0] || null,
      primaryRoleLabel: roleKeys.length ? (ROLE_NAMES[roleKeys[0]] || roleKeys[0]) : null,
    };
  });
}

export function createUser(input, actor) {
  const username = checkUsername(input.username);
  const fullName = checkFullName(input.fullName ?? input.full_name);
  const email = checkEmail(input.email);
  const password = checkPassword(input.password);
  const roles = [...new Set(input.roles || [])];
  if (!roles.length) bad('a user needs at least one role — a user with none can sign in and see nothing', '§9.0');
  for (const r of roles) if (!ROLE_PERMS[r]) bad(`unknown role "${r}"`, '§9.0');
  const depts = normaliseDepts(input.departments);
  // BRANCH > DEPARTMENT > EMPLOYEE: there is no branch to pick for a person.
  if (input.branchId !== undefined && input.branchId !== null && input.branchId !== '') {
    bad('a branch is not set on a person — it comes from their department. '
      + 'Assign the department that sits under the branch you mean.', '§9.0');
  }

  if (one('SELECT id FROM users WHERE username = ?', username)) {
    bad(`username "${username}" is already taken`, '§9.0', 409);
  }
  if (email && one('SELECT id FROM users WHERE email = ?', email)) {
    bad(`email "${email}" is already used by another account`, '§9.0', 409);
  }

  return tx(() => {
    const info = run(
      `INSERT INTO users (username, full_name, email, password_hash, active)
       VALUES (?,?,?,?,1)`, username, fullName, email, makeHash(password));
    const id = Number(info.lastInsertRowid);
    setRolesInTx(id, roles);
    setDeptsInTx(id, depts);
    audit(actor, 'ADMIN', 'USER_CREATED', username,
      { fullName, email, roles, departments: depts, branch: depts[0]?.branchCode ?? null });
    return { id, username };
  });
}

export function updateUser(id, input, actor) {
  const u = existingUser(id);
  const patch = {};
  if (input.fullName !== undefined || input.full_name !== undefined) {
    patch.full_name = checkFullName(input.fullName ?? input.full_name);
  }
  if (input.email !== undefined) {
    patch.email = checkEmail(input.email);
    if (patch.email && one('SELECT id FROM users WHERE email = ? AND id <> ?', patch.email, id)) {
      bad(`email "${patch.email}" is already used by another account`, '§9.0', 409);
    }
  }
  if (input.branchId !== undefined) {
    bad('a branch is not set on a person — it comes from their department. '
      + 'Move them to a department under the branch you mean.', '§9.0');
  }
  if (input.active !== undefined) {
    const next = input.active ? 1 : 0;
    if (!next) {
      // Two separate footguns: locking yourself out, and stalling an approval.
      if (id === actor.id) bad('you cannot deactivate your own account', '§9.0', 409);
      guardLastSuperAdmin(() => activeSuperAdmins().filter((s) => s.id !== id).length);
      const open = openApprovalStepsFor(id);
      if (open.length) {
        bad(`${u.full_name} is the assigned approver on ${open.length} open approval step(s) `
          + `(${open.map((o) => o.doc_code).join(', ')}) — reassign the line first or it will stall`,
        'BR-13', 409);
      }
    }
    patch.active = next;
  }
  if (!Object.keys(patch).length) bad('nothing to update', '§9.0');

  return tx(() => {
    const sets = Object.keys(patch).map((k) => `${k} = ?`).join(', ');
    run(`UPDATE users SET ${sets} WHERE id = ?`, ...Object.values(patch), id);
    audit(actor, 'ADMIN', 'USER_UPDATED', u.username,
      { before: pick(u, Object.keys(patch)), after: patch });
    return { id, ...patch };
  });
}

export function setUserPassword(id, password, actor) {
  const u = existingUser(id);
  const pw = checkPassword(password);
  return tx(() => {
    run('UPDATE users SET password_hash = ? WHERE id = ?', makeHash(pw), id);
    // The password itself is never audited, only the fact of the reset.
    audit(actor, 'ADMIN', 'USER_PASSWORD_RESET', u.username,
      { by: actor.username, self: id === actor.id });
    return { id, reset: true };
  });
}

/**
 * Somebody changing their OWN password.
 *
 * Deliberately not setUserPassword(). The rules differ in both directions:
 * this one needs no ADMIN.USERS key, because everybody may change their own —
 * without it a Staff member cannot change their password at all — and it
 * REQUIRES the current one, which an administrator reset does not.
 *
 * That second half is the point. A session left open on a shared branch
 * terminal is enough to reach this screen; it must not be enough to lock the
 * real owner out of their own account.
 */
export function changeOwnPassword(actor, currentPassword, newPassword) {
  const u = existingUser(actor.id);
  if (!verifyHash(String(currentPassword ?? ''), u.password_hash)) {
    bad('your current password is not correct', '§9.0', 403);
  }
  const pw = checkPassword(newPassword);
  if (verifyHash(pw, u.password_hash)) {
    bad('the new password is the same as the current one', '§9.0');
  }
  return tx(() => {
    run('UPDATE users SET password_hash = ? WHERE id = ?', makeHash(pw), actor.id);
    // The fact, never the password (BR-05).
    audit(actor, 'AUTH', 'PASSWORD_CHANGED', u.username, { self: true });
    return { changed: true };
  });
}

export function setUserRoles(id, roles, actor) {
  const u = existingUser(id);
  const next = [...new Set(roles || [])];
  if (!next.length) bad('a user needs at least one role', '§9.0');
  for (const r of next) if (!ROLE_PERMS[r]) bad(`unknown role "${r}"`, '§9.0');
  const before = roleIdsOf(id);

  // You may not remove your OWN administrative role: that is a lockout in one
  // click, and the person best placed to notice is not the one doing it.
  if (id === actor.id && before.includes('SUPER_ADMIN') && !next.includes('SUPER_ADMIN')) {
    bad('you cannot remove Super Admin from your own account — have another Super Admin do it', '§9.0', 409);
  }
  if (before.includes('SUPER_ADMIN') && !next.includes('SUPER_ADMIN')) {
    guardLastSuperAdmin(() => activeSuperAdmins().filter((s) => s.id !== id).length);
  }

  return tx(() => {
    setRolesInTx(id, next);
    audit(actor, 'ADMIN', 'USER_ROLES_SET', u.username, { before, after: next });
    return { id, roles: next };
  });
}

export function setUserDepartments(id, departments, actor) {
  const u = existingUser(id);
  const next = normaliseDepts(departments);
  const before = all(
    `SELECT d.code, ud.managed FROM user_departments ud JOIN departments d ON d.id = ud.dept_id
      WHERE ud.user_id = ?`, id);
  return tx(() => {
    setDeptsInTx(id, next);
    audit(actor, 'ADMIN', 'USER_DEPARTMENTS_SET', u.username, { before, after: next });
    return { id, departments: next };
  });
}

// ---------------------------------------------------------------- roles
export function listRoles() {
  return Object.keys(ROLE_PERMS).map((key) => {
    const r = one('SELECT id, name FROM roles WHERE key = ?', key);
    const perms = permsForRole(key);
    return {
      key,
      name: r?.name || key,
      perms,
      permCount: perms.length,
      immutable: IMMUTABLE_ROLES.has(key),
      // What the code seeds it with, so drift from the shipped default is visible.
      defaultPerms: ROLE_PERMS[key],
      members: one(
        `SELECT COUNT(*) c FROM user_roles ur JOIN roles r ON r.id = ur.role_id
          WHERE r.key = ?`, key).c,
    };
  });
}

export function setRolePermissions(roleKey, permKeys, actor) {
  if (!ROLE_PERMS[roleKey]) bad(`unknown role "${roleKey}"`, '§9.0', 404);
  if (IMMUTABLE_ROLES.has(roleKey)) {
    bad(`${roleKey} permissions cannot be changed — removing an administrative key from it `
      + 'would make the system unadministrable, with no way back through the UI', '§9.0', 409);
  }
  if (!Array.isArray(permKeys)) {
    bad('the request must carry a "perms" array of permission keys', '§9.0');
  }
  const next = [...new Set(permKeys)];
  for (const k of next) if (!PERMS.includes(k)) bad(`unknown permission key "${k}"`, '§9.0');
  if (!next.length) {
    bad('a role with no permission keys can sign in and do nothing — deactivate its members instead', '§9.0');
  }
  const before = permsForRole(roleKey);
  const role = one('SELECT id FROM roles WHERE key = ?', roleKey);
  if (!role) bad(`role "${roleKey}" is not in the database`, '§9.0', 404);

  // Changing a role you hold yourself can silently strip your own access on the
  // very next request (EC-09 resolves permissions per request). Allowed, but
  // never for administrative keys.
  if (roleIdsOf(actor.id).includes(roleKey)) {
    const losing = before.filter((k) => !next.includes(k));
    const admin = losing.filter((k) => k === 'ADMIN.USERS' || k === 'AUDIT.VIEW');
    if (admin.length) {
      bad(`you hold ${roleKey} yourself — removing ${admin.join(', ')} from it would revoke your own `
        + 'access on your next request. Have another Super Admin make this change', '§9.0', 409);
    }
  }

  return tx(() => {
    run('DELETE FROM role_permissions WHERE role_id = ?', role.id);
    for (const k of next) {
      run('INSERT OR IGNORE INTO role_permissions (role_id, perm_key) VALUES (?,?)', role.id, k);
    }
    audit(actor, 'ADMIN', 'ROLE_PERMISSIONS_SET', roleKey, {
      before, after: next,
      added: next.filter((k) => !before.includes(k)),
      removed: before.filter((k) => !next.includes(k)),
      members: one(`SELECT COUNT(*) c FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                     WHERE r.key = ?`, roleKey).c,
    });
    return { key: roleKey, perms: next };
  });
}

// ---------------------------------------------------------------- departments
/** Departments, ordered as the org tree reads: by branch, then by name. */
export function listDepartments() {
  return all(
    `SELECT dep.id, dep.code, dep.name, dep.active,
            dep.branch_id, b.code AS branch_code, b.name AS branch_name, b.kind AS branch_kind,
            (SELECT COUNT(*) FROM documents d WHERE d.dept_id = dep.id)          AS documents,
            (SELECT COUNT(*) FROM documents d JOIN revisions rv ON rv.document_id = d.id
              WHERE d.dept_id = dep.id AND rv.status = 'ACTIVE')                 AS active_revisions,
            (SELECT COUNT(*) FROM user_departments ud WHERE ud.dept_id = dep.id) AS members,
            (SELECT GROUP_CONCAT(u.full_name, ', ') FROM user_departments ud
               JOIN users u ON u.id = ud.user_id
              WHERE ud.dept_id = dep.id AND ud.managed = 1)                      AS managers,
            (SELECT COUNT(*) FROM doc_access da
              WHERE da.rule_type = 'DEPT' AND da.target_id = dep.id)             AS granted_by_rule
       FROM departments dep LEFT JOIN branches b ON b.id = dep.branch_id
      ORDER BY b.code, dep.name`);
}

/**
 * The parent branch of a new or moved department. Required: a department with no
 * branch would leave its members with no location, since a person's branch is
 * derived from their department.
 */
function requireBranch(branchId, verb) {
  if (branchId === undefined || branchId === null || branchId === '') {
    bad(`a department sits under a branch — choose the branch to ${verb} it under`, '§9.0');
  }
  const b = existingBranch(branchId);
  if (!b.active) {
    bad(`${b.code} ${b.name} is closed — reopen it, or pick an open branch`, '§9.0', 409);
  }
  return b;
}

export function createDepartment(input, actor) {
  const code = checkCode(input.code, { min: 2, max: 6, label: 'department code' });
  const name = checkFullName(input.name);
  const branch = requireBranch(input.branchId ?? input.branch_id, 'create');
  if (one('SELECT id FROM departments WHERE code = ?', code)) {
    bad(`department code "${code}" already exists`, '§9.0', 409);
  }
  // Two branches may each have a "Credit" department, so the name is unique
  // WITHIN a branch rather than bank-wide. The CODE stays globally unique — it
  // is the middle segment of every permanent doc_code (BR-11).
  if (one('SELECT id FROM departments WHERE lower(name) = lower(?) AND branch_id = ?', name, branch.id)) {
    bad(`${branch.code} ${branch.name} already has a department named "${name}"`, '§9.0', 409);
  }
  return tx(() => {
    const info = run('INSERT INTO departments (code, name, active, branch_id) VALUES (?,?,1,?)',
      code, name, branch.id);
    audit(actor, 'ADMIN', 'DEPARTMENT_CREATED', code,
      { name, branch: `${branch.code} ${branch.name}` });
    return { id: Number(info.lastInsertRowid), code, name, branchId: branch.id };
  });
}

export function updateDepartment(id, input, actor) {
  const d = one('SELECT * FROM departments WHERE id = ?', id) || bad('department not found', '§9.0', 404);
  const patch = {};
  // Both a branch move and a code rename have a consequence worth stating, and
  // one edit can do both — so they accumulate rather than overwrite.
  const warnings = [];
  const targetBranch = (input.branchId ?? input.branch_id) !== undefined
    ? requireBranch(input.branchId ?? input.branch_id, 'move').id
    : d.branch_id;
  if (input.name !== undefined) {
    patch.name = checkFullName(input.name);
    if (one('SELECT id FROM departments WHERE lower(name) = lower(?) AND branch_id = ? AND id <> ?',
      patch.name, targetBranch, id)) {
      bad(`that branch already has a department named "${patch.name}"`, '§9.0', 409);
    }
  }
  if ((input.branchId ?? input.branch_id) !== undefined && targetBranch !== d.branch_id) {
    patch.branch_id = targetBranch;
    // Moving a department moves its people with it, because their branch is
    // derived from it. Say how many rather than letting it be a surprise.
    const moved = one('SELECT COUNT(*) c FROM user_departments WHERE dept_id = ?', id).c;
    const to = existingBranch(targetBranch);
    if (moved) {
      warnings.push(`${moved} member(s) move to ${to.code} ${to.name} with the department — `
        + "a person's branch follows their department");
    }
  }
  if (input.code !== undefined) {
    patch.code = checkCode(input.code, { min: 2, max: 6, label: 'department code' });
    if (one('SELECT id FROM departments WHERE code = ? AND id <> ?', patch.code, id)) {
      bad(`department code "${patch.code}" already exists`, '§9.0', 409);
    }
    // The code appears inside every doc_code already issued (POL-CMP-0001), and
    // those are permanent by BR-11. Renaming the code does not rewrite them, so
    // say so rather than letting an admin discover it later.
    const issued = one('SELECT COUNT(*) c FROM documents WHERE dept_id = ?', id).c;
    if (issued && patch.code !== d.code) {
      warnings.push(`${issued} existing document code(s) keep the old prefix ${d.code} — `
        + 'doc_code is permanent (BR-11) and is not rewritten');
    }
  }
  if (input.active !== undefined) {
    const next = input.active ? 1 : 0;
    if (!next) {
      const docs = one(`SELECT COUNT(*) c FROM documents d JOIN revisions rv ON rv.document_id = d.id
                         WHERE d.dept_id = ? AND rv.status = 'ACTIVE'`, id).c;
      if (docs) {
        bad(`${d.name} still owns ${docs} active document(s) — retire or move them before deactivating it`,
          'BR-11', 409);
      }
    }
    patch.active = next;
  }
  const warning = warnings.join(' · ') || null;
  if (!Object.keys(patch).length) bad('nothing to update', '§9.0');

  return tx(() => {
    const sets = Object.keys(patch).map((k) => `${k} = ?`).join(', ');
    run(`UPDATE departments SET ${sets} WHERE id = ?`, ...Object.values(patch), id);
    audit(actor, 'ADMIN', 'DEPARTMENT_UPDATED', d.code,
      { before: pick(d, Object.keys(patch)), after: patch, warning });
    return { id, ...patch, warning };
  });
}

export function deleteDepartment(id, actor) {
  const d = one('SELECT * FROM departments WHERE id = ?', id) || bad('department not found', '§9.0', 404);
  const refs = {
    documents: one('SELECT COUNT(*) c FROM documents WHERE dept_id = ?', id).c,
    members: one('SELECT COUNT(*) c FROM user_departments WHERE dept_id = ?', id).c,
    accessRules: one(`SELECT COUNT(*) c FROM doc_access WHERE rule_type='DEPT' AND target_id = ?`, id).c,
  };
  const total = refs.documents + refs.members + refs.accessRules;
  if (total) {
    bad(`${d.name} is still referenced (${refs.documents} document(s), ${refs.members} member(s), `
      + `${refs.accessRules} access rule(s)) — deactivate it instead so the audit trail stays intact`,
    'BR-05', 409);
  }
  return tx(() => {
    run('DELETE FROM departments WHERE id = ?', id);
    audit(actor, 'ADMIN', 'DEPARTMENT_DELETED', d.code, { name: d.name, referenced: refs });
    return { id, deleted: true };
  });
}

// ---------------------------------------------------------------- branches
export const BRANCH_KINDS = ['HEAD_OFFICE', 'BRANCH', 'PROVINCIAL', 'SUB_BRANCH'];

/**
 * Branches with what hangs off them. Staff are counted THROUGH departments,
 * because that is the only path from a branch to a person now — a branch with
 * no departments has no staff by construction, which is exactly what the tree
 * BRANCH > DEPARTMENT > EMPLOYEE means.
 */
export function listBranches() {
  return all(
    `SELECT b.id, b.code, b.name, b.kind, b.active,
            (SELECT COUNT(*) FROM departments d WHERE d.branch_id = b.id)            AS departments,
            (SELECT COUNT(*) FROM departments d
              WHERE d.branch_id = b.id AND d.active = 1)                             AS active_departments,
            (SELECT COUNT(DISTINCT ud.user_id) FROM user_departments ud
               JOIN departments d ON d.id = ud.dept_id
              WHERE d.branch_id = b.id)                                              AS members,
            (SELECT COUNT(DISTINCT ud.user_id) FROM user_departments ud
               JOIN departments d ON d.id = ud.dept_id
               JOIN users u ON u.id = ud.user_id
              WHERE d.branch_id = b.id AND u.active = 1)                              AS active_members
       FROM branches b ORDER BY b.code`);
}

export function createBranch(input, actor) {
  // PPCBank's branch codes are four digits (0100 head office, 0133 Chroy
  // Changvar, 0126 Kandal Provincial), so the code is validated to that shape.
  const code = checkCode(input.code, { len: 4, label: 'branch code' });
  if (!/^[0-9]{4}$/.test(code)) bad('branch code must be four digits, e.g. 0133', '§9.0');
  const name = checkFullName(input.name);
  const kind = String(input.kind || 'BRANCH').toUpperCase();
  if (!BRANCH_KINDS.includes(kind)) bad(`kind must be one of ${BRANCH_KINDS.join(', ')}`, '§9.0');
  if (one('SELECT id FROM branches WHERE code = ?', code)) bad(`branch code "${code}" already exists`, '§9.0', 409);
  if (one('SELECT id FROM branches WHERE lower(name) = lower(?)', name)) {
    bad(`a branch named "${name}" already exists`, '§9.0', 409);
  }
  if (kind === 'HEAD_OFFICE') {
    const hq = one(`SELECT code FROM branches WHERE kind = 'HEAD_OFFICE'`);
    if (hq) bad(`head office is already ${hq.code} — a bank has one`, '§9.0', 409);
  }
  return tx(() => {
    const info = run('INSERT INTO branches (code, name, kind, active) VALUES (?,?,?,1)', code, name, kind);
    audit(actor, 'ADMIN', 'BRANCH_CREATED', code, { name, kind });
    return { id: Number(info.lastInsertRowid), code, name, kind };
  });
}

export function updateBranch(id, input, actor) {
  const b = one('SELECT * FROM branches WHERE id = ?', id) || bad('branch not found', '§9.0', 404);
  const patch = {};
  if (input.name !== undefined) {
    patch.name = checkFullName(input.name);
    if (one('SELECT id FROM branches WHERE lower(name) = lower(?) AND id <> ?', patch.name, id)) {
      bad(`a branch named "${patch.name}" already exists`, '§9.0', 409);
    }
  }
  if (input.code !== undefined) {
    patch.code = checkCode(input.code, { len: 4, label: 'branch code' });
    if (!/^[0-9]{4}$/.test(patch.code)) bad('branch code must be four digits, e.g. 0133', '§9.0');
    if (one('SELECT id FROM branches WHERE code = ? AND id <> ?', patch.code, id)) {
      bad(`branch code "${patch.code}" already exists`, '§9.0', 409);
    }
  }
  if (input.kind !== undefined) {
    patch.kind = String(input.kind).toUpperCase();
    if (!BRANCH_KINDS.includes(patch.kind)) bad(`kind must be one of ${BRANCH_KINDS.join(', ')}`, '§9.0');
    if (patch.kind === 'HEAD_OFFICE') {
      const hq = one(`SELECT code FROM branches WHERE kind = 'HEAD_OFFICE' AND id <> ?`, id);
      if (hq) bad(`head office is already ${hq.code} — a bank has one`, '§9.0', 409);
    }
  }
  if (input.active !== undefined) {
    const next = input.active ? 1 : 0;
    if (!next) {
      const dep = one('SELECT COUNT(*) c FROM departments WHERE branch_id = ? AND active = 1', id).c;
      if (dep) {
        bad(`${b.name} still has ${dep} active department(s) — retire or move them first, `
          + 'because closing the branch would leave their members with no location', '§9.0', 409);
      }
    }
    patch.active = next;
  }
  if (!Object.keys(patch).length) bad('nothing to update', '§9.0');
  return tx(() => {
    const sets = Object.keys(patch).map((k) => `${k} = ?`).join(', ');
    run(`UPDATE branches SET ${sets} WHERE id = ?`, ...Object.values(patch), id);
    audit(actor, 'ADMIN', 'BRANCH_UPDATED', b.code, { before: pick(b, Object.keys(patch)), after: patch });
    return { id, ...patch };
  });
}

export function deleteBranch(id, actor) {
  const b = one('SELECT * FROM branches WHERE id = ?', id) || bad('branch not found', '§9.0', 404);
  const dep = one('SELECT COUNT(*) c FROM departments WHERE branch_id = ?', id).c;
  if (dep) {
    bad(`${b.name} still has ${dep} department(s) under it — move or delete those first, `
      + 'or close the branch instead', '§9.0', 409);
  }
  return tx(() => {
    run('DELETE FROM branches WHERE id = ?', id);
    audit(actor, 'ADMIN', 'BRANCH_DELETED', b.code, { name: b.name, kind: b.kind });
    return { id, deleted: true };
  });
}

// ---------------------------------------------------------------- document types
/* §8.4: a document type is not a label, it is BEHAVIOUR. It carries two things
 * that outlive the row itself:
 *
 *   1. The PREFIX, which becomes the first segment of every doc_code the type
 *      issues (POL-CMP-0001) and is permanent by BR-11.
 *   2. FORCES APPROVAL, which overrides whatever the uploader ticked (BR-13).
 *
 * So the prefix is treated like the department code it sits next to: renaming it
 * is allowed but warned about loudly, because it does NOT rewrite the codes
 * already issued. Prefixes are unique bank-wide — nextDocCode() finds the next
 * sequence by matching "<prefix>-<dept>-%", so two types sharing a prefix would
 * share a number line and the doc_code would stop identifying the type.
 */
const docTypeRefs = (id) => ({
  documents: one('SELECT COUNT(*) c FROM documents WHERE doc_type_id = ?', id).c,
});

export function listDocTypes() {
  return all(`SELECT dt.*,
                (SELECT COUNT(*) FROM documents d WHERE d.doc_type_id = dt.id) AS documents
                FROM doc_types dt ORDER BY dt.code`);
}

export function createDocType(input, actor) {
  const code = checkCode(input.code, { min: 2, max: 8, label: 'type code' });
  const name = checkFullName(input.name);
  // The prefix defaults to the code because that is how all five seeded types
  // are shaped; the field stays separate so a bank with its own ISO scheme can
  // diverge (open point Q9).
  const prefix = checkCode(input.prefix ?? input.code, { min: 2, max: 8, label: 'code prefix' });
  const forces = (input.forcesApproval ?? input.forces_approval) ? 1 : 0;

  if (one('SELECT id FROM doc_types WHERE code = ?', code)) {
    bad(`document type "${code}" already exists`, '§8.4', 409);
  }
  if (one('SELECT id FROM doc_types WHERE prefix = ?', prefix)) {
    const owner = one('SELECT code FROM doc_types WHERE prefix = ?', prefix);
    bad(`prefix "${prefix}" is already used by type ${owner.code} — a prefix must identify one type, `
      + 'because it is the first segment of every doc_code that type issues (BR-11)', 'BR-11', 409);
  }
  return tx(() => {
    const info = run('INSERT INTO doc_types (code, name, prefix, forces_approval) VALUES (?,?,?,?)',
      code, name, prefix, forces);
    audit(actor, 'ADMIN', 'DOC_TYPE_CREATED', code,
      { name, prefix, forcesApproval: !!forces });
    return { id: Number(info.lastInsertRowid), code, name, prefix, forces_approval: forces };
  });
}

export function updateDocType(id, input, actor) {
  const t = one('SELECT * FROM doc_types WHERE id = ?', id) || bad('document type not found', '§8.4', 404);
  const issued = docTypeRefs(id).documents;
  const patch = {};
  const warnings = [];

  if (input.name !== undefined) patch.name = checkFullName(input.name);

  if (input.code !== undefined) {
    patch.code = checkCode(input.code, { min: 2, max: 8, label: 'type code' });
    if (one('SELECT id FROM doc_types WHERE code = ? AND id <> ?', patch.code, id)) {
      bad(`document type "${patch.code}" already exists`, '§8.4', 409);
    }
  }

  if (input.prefix !== undefined) {
    patch.prefix = checkCode(input.prefix, { min: 2, max: 8, label: 'code prefix' });
    if (one('SELECT id FROM doc_types WHERE prefix = ? AND id <> ?', patch.prefix, id)) {
      const owner = one('SELECT code FROM doc_types WHERE prefix = ? AND id <> ?', patch.prefix, id);
      bad(`prefix "${patch.prefix}" is already used by type ${owner.code}`, 'BR-11', 409);
    }
    // Same consequence as renaming a department code, and for the same reason:
    // the codes already issued keep the old prefix forever, so the type ends up
    // with two number lines. Say it rather than let it be discovered later.
    if (issued && patch.prefix !== t.prefix) {
      warnings.push(`${issued} existing document code(s) keep the old prefix ${t.prefix} — `
        + `doc_code is permanent (BR-11). New documents will be numbered ${patch.prefix}-…-0001 onwards`);
    }
  }

  if ((input.forcesApproval ?? input.forces_approval) !== undefined) {
    const next = (input.forcesApproval ?? input.forces_approval) ? 1 : 0;
    if (next !== t.forces_approval) {
      patch.forces_approval = next;
      // Per the spec's own note on this setting: flipping it affects FUTURE
      // revisions only. Live documents are untouched — this is not a way to
      // retroactively send published policy back through the gate.
      const live = one(`SELECT COUNT(*) c FROM documents d JOIN revisions rv ON rv.document_id = d.id
                         WHERE d.doc_type_id = ? AND rv.status = 'ACTIVE'`, id).c;
      if (live) {
        warnings.push(`${live} live revision(s) are untouched — this applies to revisions submitted `
          + 'from now on (BR-13)');
      }
    }
  }

  const warning = warnings.join(' · ') || null;
  if (!Object.keys(patch).length) bad('nothing to update', '§8.4');

  return tx(() => {
    const sets = Object.keys(patch).map((k) => `${k} = ?`).join(', ');
    run(`UPDATE doc_types SET ${sets} WHERE id = ?`, ...Object.values(patch), id);
    audit(actor, 'ADMIN', 'DOC_TYPE_UPDATED', t.code,
      { before: pick(t, Object.keys(patch)), after: patch, warning });
    return { id, ...patch, warning };
  });
}

export function deleteDocType(id, actor) {
  const t = one('SELECT * FROM doc_types WHERE id = ?', id) || bad('document type not found', '§8.4', 404);
  const refs = docTypeRefs(id);
  if (refs.documents) {
    bad(`${t.name} still classifies ${refs.documents} document(s) — a type cannot be removed while any `
      + 'doc_code carries its prefix, because those codes are permanent (BR-11)', 'BR-11', 409);
  }
  return tx(() => {
    run('DELETE FROM doc_types WHERE id = ?', id);
    audit(actor, 'ADMIN', 'DOC_TYPE_DELETED', t.code, { name: t.name, prefix: t.prefix });
    return { id, deleted: true };
  });
}

// ---------------------------------------------------------------- helpers
function existingUser(id) {
  return one('SELECT * FROM users WHERE id = ?', Number(id)) || bad('user not found', '§9.0', 404);
}
function existingBranch(id) {
  return one('SELECT * FROM branches WHERE id = ?', Number(id)) || bad('branch not found', '§9.0', 404);
}
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

/**
 * [{deptId, managed}] with every id verified to exist.
 *
 * The org chart is BRANCH > DEPARTMENT > EMPLOYEE, so a person's branch is
 * derived from their department. That only has one answer if every department
 * they hold sits under the SAME branch, and this is where that is enforced —
 * the alternative is a user who is at two branches at once and a `branch` field
 * that reports whichever row the query happened to return first.
 */
function normaliseDepts(input) {
  const list = Array.isArray(input) ? input : [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    const deptId = Number(raw.deptId ?? raw.dept_id ?? raw.id ?? raw);
    if (!deptId || seen.has(deptId)) continue;
    const d = one(
      `SELECT d.id, d.code, d.active, d.branch_id, b.code AS branch_code, b.name AS branch_name
         FROM departments d LEFT JOIN branches b ON b.id = d.branch_id
        WHERE d.id = ?`, deptId);
    if (!d) bad(`department ${deptId} does not exist`, '§9.0');
    if (!d.active) bad(`department ${d.code} is deactivated — reactivate it before assigning members`, '§9.0');
    seen.add(deptId);
    out.push({
      deptId,
      code: d.code,
      branchId: d.branch_id,
      branchCode: d.branch_code,
      branchName: d.branch_name,
      managed: !!(raw.managed ?? raw.manage ?? false),
    });
  }

  const branches = [...new Map(out.filter((d) => d.branchId)
    .map((d) => [d.branchId, d])).values()];
  if (branches.length > 1) {
    bad('these departments belong to different branches — '
      + branches.map((b) => `${b.code} is under ${b.branchCode} ${b.branchName}`).join(', ')
      + '. An employee sits under one branch, so pick departments from a single branch.',
    '§9.0', 409);
  }
  return out;
}

function setRolesInTx(userId, roleKeys) {
  run('DELETE FROM user_roles WHERE user_id = ?', userId);
  for (const key of roleKeys) {
    const r = one('SELECT id FROM roles WHERE key = ?', key);
    if (!r) bad(`role "${key}" is not in the database`, '§9.0');
    run('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?,?)', userId, r.id);
  }
}

function setDeptsInTx(userId, depts) {
  run('DELETE FROM user_departments WHERE user_id = ?', userId);
  for (const d of depts) {
    run('INSERT OR IGNORE INTO user_departments (user_id, dept_id, managed) VALUES (?,?,?)',
      userId, d.deptId, d.managed ? 1 : 0);
  }
}

/** Open approval steps this user is the named assignee for (BR-13). */
function openApprovalStepsFor(userId) {
  return all(
    `SELECT s.seq, s.role_label, d.doc_code
       FROM approval_steps s
       JOIN approvals a  ON a.id = s.approval_id
       JOIN revisions r  ON r.id = a.revision_id
       JOIN documents d  ON d.id = r.document_id
      WHERE s.assignee_id = ? AND a.status = 'PENDING'
        AND s.status IN ('WAITING','CURRENT')`, userId);
}
