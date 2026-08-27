/**
 * Users & Roles pane — full CRUD.
 *
 * /admin/users carries the aggregates AND the option lists the forms need
 * (roles, departments, branches, permission keys, the password policy) in one
 * round trip, so no form has to fetch anything of its own.
 *
 * SUPER_ADMIN's permission set is locked in the UI as well as the API: removing
 * an administrative key from it would leave the system unadministrable with no
 * way back through any screen.
 */
import { useEffect, useState } from 'react';
import { Api } from '../../../api';
import type { AdminRole, AdminUser } from '../../../types';
import type { DeptPick, Field, Option } from '../../../ui/Modal';
import { ConfirmModal, FormModal } from '../../../ui/Modal';
import { toast } from '../../../ui/Toasts';
import { ErrorBox, Loading, useAsync } from '../../../ui/useAsync';
import { T } from '../../../shell/adminI18n';

type Dialog =
  | { kind: 'addUser' }
  | { kind: 'editUser'; user: AdminUser }
  | { kind: 'roles'; user: AdminUser }
  | { kind: 'depts'; user: AdminUser }
  | { kind: 'password'; user: AdminUser }
  | { kind: 'active'; user: AdminUser }
  | { kind: 'perms'; role: AdminRole };

const asStrings = (v: unknown): string[] => (Array.isArray(v) ? v as string[] : []);
const asPicks = (v: unknown): DeptPick[] => (Array.isArray(v) ? v as DeptPick[] : []);
const asString = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The roles a user holds right now, as keys. */
/**
 * Role names for a row: the server's ranked labels, with role_keys as the
 * fallback. A newer bundle talking to an older server finds roleLabels absent,
 * and printing "none" there would be a false statement about permissions.
 */
const roleLabelsOf = (u: AdminUser): string[] => (
  u.roleLabels?.length
    ? u.roleLabels
    : (u.role_keys ?? '').split(',').filter(Boolean).map((k) => k.replace(/_/g, ' '))
);

const heldRoles = (u: { role_keys?: string | null }): string[] =>
  (u.role_keys ?? '').split(',').filter(Boolean);

export function UsersPane({ onCount }: { onCount: (s: string) => void }) {
  const q = useAsync(() => Api.adminUsers(), []);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  useEffect(() => {
    if (q.data) onCount(`${q.data.users.length} USERS · ${q.data.roles.length} ROLES`);
  }, [q.data, onCount]);

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="users & roles" />;
  const d = q.data;

  const roleOpts: Option[] = d.roles.map((r) => ({
    value: r.key,
    label: `${r.name} (${r.permCount} keys)`,
    ...(r.immutable ? { hint: 'Permission set is locked' } : {}),
  }));
  /**
   * Department options, each labelled with the BRANCH it sits under.
   *
   * There is no branch field on a person: BRANCH > DEPARTMENT > EMPLOYEE means
   * choosing the department IS choosing the branch, so the branch has to be
   * visible at the moment of choosing. The API refuses a set that spans two
   * branches, and the label is what stops somebody assembling one by accident.
   */
  const deptOpts: Option[] = d.departments.filter((x) => x.active !== 0)
    .map((x) => ({
      value: String(x.id),
      label: `${x.code} — ${x.name}`
        + (x.branch_code ? `  ·  ${x.branch_code} ${x.branch_name}` : '  ·  no branch'),
    }));

  const close = () => setDialog(null);
  const done = (title: string, text: string) => { toast(title, text); q.reload(); };

  /** The user's current departments, decoded from the "CMP* HRM" summary column. */
  const currentDepts = (u: AdminUser): DeptPick[] =>
    (u.dept_codes ?? '').split(' ').filter(Boolean).map((c) => {
      const managed = c.endsWith('*');
      const dep = d.departments.find((x) => x.code === (managed ? c.slice(0, -1) : c));
      return dep ? { deptId: dep.id, managed } : null;
    }).filter((x): x is DeptPick => x !== null);

  return (
    <>
      <div className="panel" style={{ maxWidth: 1240 }}>
        <div className="ph">{T('USERS')}
          <span className="r">A USER MAY HOLD SEVERAL ROLES — MENUS ARE THE UNION
            <button className="addbtn" id="addUser" onClick={() => setDialog({ kind: 'addUser' })}>
              + Add user
            </button>
          </span>
        </div>
        <table>
          <thead><tr>
            <th style={{ width: '15%' }}>{T('USER')}</th><th style={{ width: '8%' }}>{T('LOGIN')}</th>
            <th style={{ width: '20%' }}>{T('ROLES')}</th>
            <th style={{ width: '16%' }}>{T('DEPARTMENT · BRANCH')}</th><th style={{ width: '6%' }}>{T('ASKED')}</th>
            <th style={{ width: '11%' }}>{T('LAST LOGIN')}</th><th style={{ width: '6%' }}>{T('STATE')}</th>
            <th style={{ width: '13%' }}>{T('MANAGE')}</th>
          </tr></thead>
          <tbody>
            {d.users.map((u) => (
              <tr key={u.id} {...(u.active ? {} : { className: 'dim' })}>
                <td><b>{u.full_name}</b><br />
                  <span className="mono" style={{ fontSize: '9.5px', color: 'var(--ink-mute)' }}>
                    {u.email ?? ''}</span></td>
                <td className="mono">{u.username}</td>
                {/* The PRIMARY role, ranked by the server — the same ranking the
                    sign-in screen groups by, so the two cannot disagree about
                    which role is primary. The rest are named on the tooltip, and
                    the Roles dialog still shows every one.

                    role_keys is the FALLBACK, and it matters: a browser holding
                    a newer bundle than the server it is talking to would find
                    primaryRoleLabel absent and — before this — printed "none"
                    for every user in the bank. On a permissions screen that is
                    not a cosmetic glitch, it is a false statement about who can
                    do what. "none" is now reachable only when the person really
                    holds no role. */}
                <td className="roleset" title={roleLabelsOf(u).length > 1
                  ? `Holds ${roleLabelsOf(u).length} roles: ${roleLabelsOf(u).join(', ')}` : ''}>
                  {roleLabelsOf(u).length
                    ? <span className="tagx role">◆ {roleLabelsOf(u)[0]}{
                      roleLabelsOf(u).length > 1 ? ` +${roleLabelsOf(u).length - 1}` : ''}</span>
                    : <span className="mono" style={{ color: 'var(--ink-mute)' }}>{T('none')}</span>}
                </td>
                {/* One column, because it is one fact. BRANCH > DEPARTMENT >
                    EMPLOYEE means the branch is DERIVED from the department and
                    is never set on a person — showing them apart invited the
                    reading that they are two independent choices. Stacked, so
                    "0100 Head Quarters" gets a line to itself instead of
                    wrapping into three inside a narrow column. */}
                <td className="deptcell"
                  title="* = may manage that department. The branch comes from the department — it is never set on a person.">
                  <span className="mono d">{u.dept_codes || '—'}</span>
                  <span className="mono b">{u.branch_code
                    ? `${u.branch_code} ${u.branch_name}`
                    : 'no department'}</span>
                </td>
                <td className="mono">{u.questions}</td>
                <td className="mono" style={{ fontSize: '9.5px' }}>
                  {(u.last_login ?? 'never').slice(0, 10)}</td>
                <td>{u.active
                  ? <span className="tagx">active</span>
                  : <span className="tagx role">disabled</span>}</td>
                <td className="acts">
                  <button data-eu={u.id} onClick={() => setDialog({ kind: 'editUser', user: u })}>Edit</button>
                  <button data-er={u.id} onClick={() => setDialog({ kind: 'roles', user: u })}>Roles</button>
                  <button data-ed={u.id} onClick={() => setDialog({ kind: 'depts', user: u })}>Depts</button>
                  <button data-ep={u.id} onClick={() => setDialog({ kind: 'password', user: u })}>Password</button>
                  <button data-ea={u.id} {...(u.active ? { className: 'warn' } : {})}
                    onClick={() => setDialog({ kind: 'active', user: u })}>
                    {u.active ? 'Disable' : 'Enable'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel" style={{ maxWidth: 1240 }}>
        <div className="ph">{T('ROLES → PERMISSION KEYS')}
          <span className="r">READ FROM THE DATABASE ON EVERY REQUEST — A CHANGE TAKES EFFECT IMMEDIATELY</span>
        </div>
        <table>
          <thead><tr>
            <th style={{ width: '16%' }}>{T('ROLE')}</th><th style={{ width: '6%' }}>{T('KEYS')}</th>
            <th style={{ width: '7%' }}>{T('MEMBERS')}</th><th>{T('PERMISSION KEYS')}</th>
            <th style={{ width: '11%' }}>{T('MANAGE')}</th>
          </tr></thead>
          <tbody>
            {d.roles.map((r) => {
              const drift = r.perms.length !== r.defaultPerms.length
                || r.perms.some((k) => !r.defaultPerms.includes(k));
              return (
                <tr key={r.key}>
                  <td>
                    <b>{r.name}</b><br />
                    <span className="mono" style={{ fontSize: 9, color: 'var(--ink-mute)' }}>{r.key}</span>
                    {drift ? (
                      <><br /><span className="tagx role" title="Differs from the set this role ships with">
                        changed from default</span></>
                    ) : null}
                  </td>
                  <td className="mono">{r.permCount}</td>
                  <td className="mono">{r.members}</td>
                  <td>{r.perms.map((k) => <span key={k} className="accpill">{k}</span>)}</td>
                  <td className="acts">
                    {r.immutable ? (
                      <span className="tagx"
                        title="Removing an administrative key from Super Admin would leave the system unadministrable with no way back through the UI">
                        🔒 locked
                      </span>
                    ) : (
                      <button data-erp={r.key} onClick={() => setDialog({ kind: 'perms', role: r })}>
                        Permissions
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ---------------------------------------------------------- dialogs */}
      {dialog?.kind === 'addUser' ? (
        <FormModal
          title="Add user"
          note="The account is created active. A user with no role can sign in and see nothing, so at least one is required."
          submit="Create user"
          onClose={close}
          fields={[
            { k: 'username', label: 'Username', type: 'text',
              hint: '3–32 chars, lowercase, starts with a letter' },
            { k: 'fullName', label: 'Full name', type: 'text' },
            { k: 'email', label: 'Email', type: 'email', hint: 'Optional, must be unique' },
            { k: 'password', label: 'Password', type: 'password',
              hint: `At least ${d.passwordPolicy.minLength} characters, with a letter and a digit` },
            { k: 'role', label: 'Role', type: 'radio', v: 'STAFF', options: roleOpts },
            { k: 'department', label: 'Department', type: 'deptone', v: null, options: deptOpts,
              hint: <>The department decides which branch they are in — there is no separate branch to
                pick. Tick <b>manage</b> to make them a Doc / Approval Manager for that
                department.</> },
          ]}
          onSave={async (v) => {
            const username = asString(v.username);
            // One department in, the list of one the API expects out.
            const one = v.department as DeptPick | null;
            const picks = one ? [one] : [];
            await Api.createUser({
              username,
              fullName: asString(v.fullName),
              email: asString(v.email),
              password: asString(v.password),
              // One role, sent as the list the API expects.
              roles: asString(v.role) ? [asString(v.role)] : [],
              departments: picks,
            });
            const home = d.departments.find((x) => x.id === picks[0]?.deptId);
            done('User created', `${username} — ${asString(v.role).replace(/_/g, ' ')}`
              + (home?.branch_code ? ` at ${home.branch_code} ${home.branch_name}` : ''));
          }}
        />
      ) : null}

      {dialog?.kind === 'editUser' ? (
        <FormModal
          title={`Edit ${dialog.user.full_name}`}
          note={<>Login <b>{dialog.user.username}</b> cannot be changed — it appears in every audit row
            already written. Branch is{' '}
            <b>{dialog.user.branch_code
              ? `${dialog.user.branch_code} ${dialog.user.branch_name}`
              : 'not set'}</b>, derived from their department — change it with <b>Depts</b>.</>}
          onClose={close}
          fields={[
            { k: 'fullName', label: 'Full name', type: 'text', v: dialog.user.full_name },
            { k: 'email', label: 'Email', type: 'email', v: dialog.user.email ?? '' },
          ]}
          onSave={async (v) => {
            const u = dialog.user;
            await Api.updateUser(u.id, {
              fullName: asString(v.fullName),
              email: asString(v.email) || null,
            });
            done('User updated', u.full_name);
          }}
        />
      ) : null}

      {dialog?.kind === 'roles' ? (
        <FormModal
          title={`Role — ${dialog.user.full_name}`}
          note={heldRoles(dialog.user).length > 1 ? (
            <>This person currently holds <b>{heldRoles(dialog.user).length} roles</b> ({heldRoles(dialog.user).join(', ').replace(/_/g, ' ')}). Saving here leaves them with the <b>one</b> selected below. Takes effect on their next request.</>
          ) : (
            <>One role per person. It decides their menu and their permission keys, and takes effect on their next request.</>
          )}
          onClose={close}
          fields={[{
            k: 'role', label: 'Role', type: 'radio', options: roleOpts,
            v: heldRoles(dialog.user)[0] ?? null,
          }]}
          onSave={async (v) => {
            const u = dialog.user;
            // The API takes a list; the UI now only ever offers one of them.
            const role = typeof v.role === 'string' ? v.role : '';
            await Api.setUserRoles(u.id, role ? [role] : []);
            done('Role updated', `${u.full_name} — ${role.replace(/_/g, ' ')}`);
          }}
        />
      ) : null}

      {dialog?.kind === 'depts' ? (
        <FormModal
          title={`Departments — ${dialog.user.full_name}`}
          note={<>Departments decide which documents they can reach (BR-04) and, with <b>manage</b>, which
            they may revise or approve — and, because the org chart is BRANCH → DEPARTMENT → EMPLOYEE,
            <b> which branch they are in</b>. Every department picked must be under the same branch.</>}
          onClose={close}
          fields={[{
            k: 'departments', label: 'Departments', type: 'depts',
            v: currentDepts(dialog.user), options: deptOpts,
            hint: 'Each option shows the branch it sits under',
          }]}
          onSave={async (v) => {
            const u = dialog.user;
            await Api.setUserDepartments(u.id, asPicks(v.departments));
            done('Departments updated', u.full_name);
          }}
        />
      ) : null}

      {dialog?.kind === 'password' ? (
        <FormModal
          title={`Reset password — ${dialog.user.full_name}`}
          note="The password is hashed with scrypt and a fresh salt. It is never stored in plain text, never returned by the API, and never written to the audit log — only the fact of the reset is."
          submit="Reset password"
          onClose={close}
          fields={[{
            k: 'password', label: 'New password', type: 'password',
            hint: `At least ${d.passwordPolicy.minLength} characters, with a letter and a digit`,
          }]}
          onSave={async (v) => {
            const u = dialog.user;
            await Api.setUserPassword(u.id, asString(v.password));
            done('Password reset', u.full_name);
          }}
        />
      ) : null}

      {dialog?.kind === 'active' ? (
        <ConfirmModal
          title={`${dialog.user.active ? 'Disable' : 'Enable'} ${dialog.user.full_name}`}
          note={dialog.user.active
            ? 'They will not be able to sign in. Their history, questions and audit rows are kept — accounts '
              + 'are never deleted, because the audit trail references them permanently (BR-05).'
            : 'They will be able to sign in again with their existing password.'}
          submit={dialog.user.active ? 'Disable account' : 'Enable account'}
          onClose={close}
          onSave={async () => {
            const u = dialog.user;
            await Api.updateUser(u.id, { active: !u.active });
            done(u.active ? 'Account disabled' : 'Account enabled', u.full_name);
          }}
        />
      ) : null}

      {dialog?.kind === 'perms' ? (
        <FormModal
          title={`Permission keys — ${dialog.role.name}`}
          note={<><b>{dialog.role.members}</b> user(s) hold this role. The backend reads these keys from the
            database on every request, so a change takes effect immediately — including for anyone signed in
            now.</>}
          submit="Save permission keys"
          wide
          onClose={close}
          fields={[{
            k: 'perms', label: 'Permission keys', type: 'checks',
            v: dialog.role.perms, options: d.permissionKeys.map((k) => ({ value: k, label: k })),
          }]}
          onSave={async (v) => {
            const r = dialog.role;
            const perms = asStrings(v.perms);
            await Api.setRolePermissions(r.key, perms);
            done('Role updated', `${r.name} — ${perms.length} keys`);
          }}
        />
      ) : null}
    </>
  );
}

/** Re-exported so the Field type stays referenced where forms are declared. */
export type { Field };
