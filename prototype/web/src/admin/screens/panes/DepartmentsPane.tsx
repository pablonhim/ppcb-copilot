/**
 * Branches & Departments pane — full CRUD over the org chart.
 *
 * The chart is a tree: BRANCH > DEPARTMENT > EMPLOYEE. A department is created
 * UNDER a branch, and an employee's branch follows their department rather than
 * being set on them, so this screen is where a person's location is really
 * decided. The department table is therefore grouped by branch — the shape of
 * the table is the shape of the org chart.
 *
 * Delete dialogs state what references the row BEFORE the button is pressed. The
 * server refuses a delete that would orphan an audit reference (BR-05); saying
 * so in advance turns a refusal into a decision.
 */
import { Fragment, useEffect, useState } from 'react';
import { Api } from '../../../api';
import type { AdminBranch, AdminDepartment } from '../../../types';
import type { Option } from '../../../ui/Modal';
import { ConfirmModal, FormModal } from '../../../ui/Modal';
import { toast } from '../../../ui/Toasts';
import { ErrorBox, Loading, useAsync } from '../../../ui/useAsync';
import { T } from '../../../shell/adminI18n';

type Dialog =
  | { kind: 'addBranch' }
  | { kind: 'editBranch'; branch: AdminBranch }
  | { kind: 'delBranch'; branch: AdminBranch }
  | { kind: 'addDept' }
  | { kind: 'editDept'; dept: AdminDepartment }
  | { kind: 'delDept'; dept: AdminDepartment };

const asString = (v: unknown): string => (typeof v === 'string' ? v : '');

export function DepartmentsPane({ onCount }: { onCount: (s: string) => void }) {
  const q = useAsync(async () => {
    const [depts, branches] = await Promise.all([Api.adminDepartments(), Api.adminBranches()]);
    return { departments: depts.departments, branches: branches.branches, kinds: branches.kinds };
  }, []);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  useEffect(() => {
    if (q.data) onCount(`${q.data.branches.length} BRANCHES · ${q.data.departments.length} DEPARTMENTS`);
  }, [q.data, onCount]);

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="branches & departments" />;
  const { departments: deps, branches: brs, kinds } = q.data;

  const kindOpts: Option[] = kinds.map((k) => ({ value: k, label: k.replace(/_/g, ' ') }));
  const branchOpts: Option[] = brs.filter((b) => b.active)
    .map((b) => ({ value: String(b.id), label: `${b.code} ${b.name}` }));
  const unmanaged = deps.filter((r) => !r.managers).length;
  const unparented = deps.filter((r) => !r.branch_id).length;

  // The department table reads as the tree: a branch header row, then its units.
  const byBranch: { key: string; label: string; rows: AdminDepartment[] }[] = [];
  for (const r of deps) {
    const key = r.branch_id ? String(r.branch_id) : 'none';
    const label = r.branch_id
      ? `${r.branch_code} ${r.branch_name}`
      : 'NO BRANCH — these predate the org tree and need one assigned';
    const g = byBranch.find((x) => x.key === key);
    if (g) g.rows.push(r); else byBranch.push({ key, label, rows: [r] });
  }
  const close = () => setDialog(null);
  const done = (title: string, text: string, kind: 'ok' | 'warn' = 'ok') => {
    toast(title, text, kind); q.reload();
  };

  return (
    <>
      <div className="panel" style={{ maxWidth: 1240 }}>
        <div className="ph">{T('BRANCHES')}
          <span className="r">{brs.length} TOTAL · THE TOP OF THE ORG CHART
            <button className="addbtn" id="addBranch" onClick={() => setDialog({ kind: 'addBranch' })}>
              + Add branch
            </button>
          </span>
        </div>
        <table>
          <thead><tr>
            <th style={{ width: '9%' }}>{T('CODE')}</th><th style={{ width: '27%' }}>{T('NAME')}</th>
            <th style={{ width: '13%' }}>{T('KIND')}</th><th style={{ width: '10%' }}>{T('DEPARTMENTS')}</th>
            <th style={{ width: '10%' }}>{T('STAFF')}</th>
            <th style={{ width: '9%' }}>{T('STATE')}</th><th>{T('MANAGE')}</th>
          </tr></thead>
          <tbody>
            {brs.map((b) => (
              <tr key={b.id} {...(b.active ? {} : { className: 'dim' })}>
                <td className="mono"><b>{b.code}</b></td>
                <td>{b.name}</td>
                <td className="mono" style={{ fontSize: '9.5px' }}>{b.kind.replace(/_/g, ' ')}</td>
                <td className="mono">
                  {b.departments ? (
                    <>
                      {b.active_departments}
                      {b.departments !== b.active_departments
                        ? <span style={{ color: 'var(--ink-mute)' }}> of {b.departments}</span> : null}
                    </>
                  ) : (
                    <span className="tagx role" title="A branch with no departments can hold no staff">
                      none
                    </span>
                  )}
                </td>
                <td className="mono" title="Counted through this branch's departments">
                  {b.active_members}
                  {b.members !== b.active_members
                    ? <span style={{ color: 'var(--ink-mute)' }}> of {b.members}</span> : null}
                </td>
                <td>{b.active
                  ? <span className="tagx">active</span>
                  : <span className="tagx role">closed</span>}</td>
                <td className="acts">
                  <button data-eb={b.id} onClick={() => setDialog({ kind: 'editBranch', branch: b })}>Edit</button>
                  <button data-xb={b.id} className="warn"
                    onClick={() => setDialog({ kind: 'delBranch', branch: b })}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel" style={{ maxWidth: 1240 }}>
        <div className="ph">{T('DEPARTMENTS')}
          <span className="r">
            {deps.length} TOTAL · {unmanaged} WITH NO MANAGER
            {unparented ? ` · ${unparented} WITH NO BRANCH` : ''}
            <button className="addbtn" id="addDept" onClick={() => setDialog({ kind: 'addDept' })}>
              + Add department
            </button>
          </span>
        </div>
        {/* Grouped under its branch, so the table reads as the org chart does. */}
        <table>
          <thead><tr>
            <th style={{ width: '7%' }}>{T('CODE')}</th><th style={{ width: '18%' }}>{T('NAME')}</th>
            <th style={{ width: '8%' }}>{T('DOCS')}</th><th style={{ width: '8%' }}>{T('ACTIVE')}</th>
            <th style={{ width: '7%' }}>{T('MEMBERS')}</th><th style={{ width: '21%' }}>{T('MANAGERS')}</th>
            <th style={{ width: '14%' }}>{T('ACCESS RULE')}</th><th>{T('MANAGE')}</th>
          </tr></thead>
          <tbody>
            {byBranch.map((g) => (
              <Fragment key={g.key}>
                <tr className="grouprow">
                  <td colSpan={8} className="mono" data-branchgroup={g.key}>
                    🏛 {g.label} — {g.rows.length} department{g.rows.length === 1 ? '' : 's'}
                  </td>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.id} {...(r.active === 0 ? { className: 'dim' } : {})}>
                    <td className="mono" style={{ paddingLeft: 22 }}><b>{r.code}</b></td>
                    <td>{r.name}</td>
                    <td className="mono">{r.documents}</td>
                    <td className="mono">{r.active_revisions}</td>
                    <td className="mono">{r.members}</td>
                    <td>{r.managers ?? <span className="tagx role">none assigned</span>}</td>
                    <td className="mono" style={{ fontSize: '9.5px' }}>
                      {r.granted_by_rule
                        ? `${r.granted_by_rule} doc${r.granted_by_rule === 1 ? '' : 's'} scoped`
                        : <span style={{ color: 'var(--ink-mute)' }}>not used</span>}
                    </td>
                    <td className="acts">
                      <button data-edp={r.id} onClick={() => setDialog({ kind: 'editDept', dept: r })}>Edit</button>
                      <button data-xdp={r.id} className="warn"
                        onClick={() => setDialog({ kind: 'delDept', dept: r })}>Delete</button>
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mono" style={{ fontSize: '9.5px', color: 'var(--ink-mute)', maxWidth: 1240 }}>
        THE ORG CHART IS A TREE: BRANCH → DEPARTMENT → EMPLOYEE. A DEPARTMENT SITS UNDER ONE BRANCH,
        AND A PERSON&rsquo;S BRANCH FOLLOWS THEIR DEPARTMENT — IT IS NOT SET ON THEM, SO IT CANNOT
        CONTRADICT ITSELF. DEPARTMENTS STILL OWN DOCUMENTS AND DRIVE ACCESS RULES (BR-04); THE BRANCH
        SAYS WHERE THE DEPARTMENT SITS. A DEPARTMENT WITH NO MANAGER CAN STILL OWN DOCUMENTS, BUT
        NOBODY CAN REVISE OR APPROVE THEM.<br />
        DEPARTMENT CODES ARE UNIQUE BANK-WIDE, NOT PER BRANCH: THE CODE IS THE MIDDLE SEGMENT OF EVERY
        doc_code THE DEPARTMENT ISSUES, AND THOSE ARE PERMANENT (BR-11).<br />
        BRANCH CODES 0100, 0126 AND 0133 ARE OBSERVED IN THE CBS SCREENSHOTS PPCBANK SUPPLIED;
        THE OTHERS ARE ASSIGNED IN THE SAME FOUR-DIGIT SHAPE AND AWAIT CONFIRMATION (OPEN POINT Q10).
      </p>

      {/* ---------------------------------------------------------- dialogs */}
      {dialog?.kind === 'addBranch' ? (
        <FormModal
          title="Add branch"
          note="PPCBank branch codes are four digits. Head office is unique — there can be only one."
          submit="Create branch"
          onClose={close}
          fields={[
            { k: 'code', label: 'Branch code', type: 'text', hint: 'Four digits, e.g. 0134' },
            { k: 'name', label: 'Branch name', type: 'text' },
            { k: 'kind', label: 'Kind', type: 'select', v: 'BRANCH', options: kindOpts },
          ]}
          onSave={async (v) => {
            await Api.createBranch({
              code: asString(v.code), name: asString(v.name), kind: asString(v.kind),
            });
            done('Branch created', `${asString(v.code)} ${asString(v.name)}`);
          }}
        />
      ) : null}

      {dialog?.kind === 'editBranch' ? (
        <FormModal
          title={`Edit ${dialog.branch.name}`}
          onClose={close}
          fields={[
            { k: 'code', label: 'Branch code', type: 'text', v: dialog.branch.code, hint: 'Four digits' },
            { k: 'name', label: 'Branch name', type: 'text', v: dialog.branch.name },
            { k: 'kind', label: 'Kind', type: 'select', v: dialog.branch.kind, options: kindOpts },
            { k: 'active', label: 'Open', type: 'toggle', v: !!dialog.branch.active, on: 'branch is open',
              hint: 'A branch with active departments cannot be closed — retire or move them first, '
                + 'or their members would be left with no location' },
          ]}
          onSave={async (v) => {
            const b = dialog.branch;
            await Api.updateBranch(b.id, {
              code: asString(v.code), name: asString(v.name), kind: asString(v.kind), active: v.active === true,
            });
            done('Branch updated', b.name);
          }}
        />
      ) : null}

      {dialog?.kind === 'delBranch' ? (
        <ConfirmModal
          title={`Delete ${dialog.branch.name}?`}
          note={dialog.branch.departments
            ? <><b>{dialog.branch.departments} department(s)</b> sit under this branch
              {dialog.branch.members ? <> with <b>{dialog.branch.members} member(s)</b> between them</> : null}.
              Deletion will be refused — move or delete those departments first, or close the branch instead.</>
            : 'No department sits under this branch, so it can be removed outright.'}
          submit="Delete branch"
          onClose={close}
          onSave={async () => {
            const b = dialog.branch;
            await Api.deleteBranch(b.id);
            done('Branch deleted', b.name);
          }}
        />
      ) : null}

      {dialog?.kind === 'addDept' ? (
        <FormModal
          title="Add department"
          note={<>A department sits <b>under a branch</b>, and everyone in it is located there — a person&rsquo;s
            branch follows their department. The code becomes the middle part of every
            {' '}<span className="mono">doc_code</span> this department issues
            (<span className="mono">POL-<b>CMP</b>-0001</span>), and those are permanent (BR-11).</>}
          submit="Create department"
          onClose={close}
          fields={[
            { k: 'branchId', label: 'Under branch', type: 'select',
              v: branchOpts[0]?.value ?? '', options: branchOpts,
              hint: 'Only open branches are listed — a closed branch cannot take a new department' },
            { k: 'code', label: 'Department code', type: 'text',
              hint: '2–6 letters or digits, e.g. WMG. Unique bank-wide, not per branch' },
            { k: 'name', label: 'Department name', type: 'text' },
          ]}
          onSave={async (v) => {
            const branchId = Number(asString(v.branchId));
            await Api.createDepartment({
              code: asString(v.code), name: asString(v.name), branchId,
            });
            const b = brs.find((x) => x.id === branchId);
            done('Department created',
              `${asString(v.code)} — ${asString(v.name)} under ${b ? `${b.code} ${b.name}` : 'its branch'}`);
          }}
        />
      ) : null}

      {dialog?.kind === 'editDept' ? (
        <FormModal
          title={`Edit ${dialog.dept.name}`}
          {...(dialog.dept.documents ? {
            note: <>{dialog.dept.documents} document code(s) already carry the prefix
              {' '}<b>{dialog.dept.code}</b>. Changing the code does not rewrite them — doc_code is permanent
              (BR-11).</>,
          } : {})}
          onClose={close}
          fields={[
            { k: 'branchId', label: 'Under branch', type: 'select',
              v: dialog.dept.branch_id ? String(dialog.dept.branch_id) : '', options: branchOpts,
              hint: dialog.dept.members
                ? `Moving this department moves its ${dialog.dept.members} member(s) to the new branch `
                  + 'with it — their branch follows their department'
                : 'Where this department sits in the org chart' },
            { k: 'code', label: 'Department code', type: 'text', v: dialog.dept.code },
            { k: 'name', label: 'Department name', type: 'text', v: dialog.dept.name },
            { k: 'active', label: 'In use', type: 'toggle', v: dialog.dept.active !== 0,
              on: 'department is in use',
              hint: 'A department owning active documents cannot be retired — move or retire them first' },
          ]}
          onSave={async (v) => {
            const r = dialog.dept;
            const out = await Api.updateDepartment(r.id, {
              code: asString(v.code),
              name: asString(v.name),
              active: v.active === true,
              branchId: Number(asString(v.branchId)),
            });
            done('Department updated', out.warning ?? r.name, out.warning ? 'warn' : 'ok');
          }}
        />
      ) : null}

      {dialog?.kind === 'delDept' ? (
        <ConfirmModal
          title={`Delete ${dialog.dept.name}?`}
          note={dialog.dept.documents + dialog.dept.members + dialog.dept.granted_by_rule ? (
            <>This department is referenced by <b>{dialog.dept.documents} document(s)</b>,
              {' '}<b>{dialog.dept.members} member(s)</b> and
              {' '}<b>{dialog.dept.granted_by_rule} access rule(s)</b>. Deletion will be refused so the audit
              trail stays intact (BR-05) — retire it instead.</>
          ) : 'Nothing references this department, so it can be removed outright.'}
          submit="Delete department"
          onClose={close}
          onSave={async () => {
            const r = dialog.dept;
            await Api.deleteDepartment(r.id);
            done('Department deleted', r.name);
          }}
        />
      ) : null}
    </>
  );
}
