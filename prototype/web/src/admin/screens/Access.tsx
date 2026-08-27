/**
 * Search Access — who can find a document (BR-04).
 *
 * Edits are held in a local working set and committed as ONE PUT, which is what
 * the mockup implies and what the server's audit entry expects (it records a
 * single before/after pair, not a per-tag trickle).
 *
 * One deliberate departure from the vanilla client: adding a department, role or
 * user opens a real picker instead of `window.prompt()` asking for a list
 * number. The prompt was a shortcut in a dependency-free file; it is not a
 * design decision worth carrying over.
 */
import { useMemo, useState } from 'react';
import { Api, ApiError } from '../../api';
import type { AccessTargets, AccessRule, DraftRule } from '../../types';
import { Modal } from '../../ui/Modal';
import { toast } from '../../ui/Toasts';
import { ErrorBox, Loading, useAsync } from '../../ui/useAsync';
import type { Nav } from '../AdminApp';
import { T } from '../../shell/adminI18n';

type RuleType = AccessRule['rule_type'];

const CARDS: { type: RuleType; title: string; desc: string; tagCls: string; icon: string }[] = [
  { type: 'ALL_STAFF', title: 'All staff', tagCls: '', icon: '',
    desc: 'Every authenticated employee can find this document in search' },
  { type: 'DEPT', title: 'Departments', tagCls: '', icon: '🏢',
    desc: 'All members of these departments' },
  { type: 'ROLE', title: 'Roles', tagCls: 'role', icon: '◆',
    desc: 'Any user holding these roles, in any department' },
  { type: 'USER', title: 'Specific users', tagCls: 'usr', icon: '👤',
    desc: 'Named staff granted individual access' },
];

/** Strip the "Department: " style prefix the server puts on a rule label. */
const shortLabel = (s: string) => String(s).replace(/^[^:]+:\s*/, '');

export function AccessScreen({ documentId, nav }: { documentId: number; nav: Nav }) {
  const q = useAsync(async () => {
    const [detail, access] = await Promise.all([Api.document(documentId), Api.access(documentId)]);
    // A Doc Manager holds DOC.ACCESS.VIEW, so the target lists are reachable —
    // but a role without it must still see the read-only view rather than an error.
    const targets = await Api.accessTargets().catch(() => null);
    return { detail, access, targets };
  }, [documentId]);

  const [working, setWorking] = useState<DraftRule[] | null>(null);
  const [picking, setPicking] = useState<RuleType | null>(null);
  const [saving, setSaving] = useState(false);

  const rules = useMemo<DraftRule[]>(() => working
    ?? (q.data?.access.rules ?? []).map((r) => ({
      rule_type: r.rule_type, target_id: r.target_id, label: r.label ?? '', id: r.id,
    })), [working, q.data]);

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="access rules" />;

  const { detail, access, targets } = q.data;
  const doc = detail.document;
  const cur = detail.revisions.find((r) => r.status === 'ACTIVE');
  const editable = detail.canManage;
  const allStaff = rules.some((r) => r.rule_type === 'ALL_STAFF');
  const dirty = working !== null;

  const toggle = (type: RuleType) => {
    setWorking(type === 'ALL_STAFF'
      ? (allStaff ? rules.filter((r) => r.rule_type !== 'ALL_STAFF')
        : [{ rule_type: 'ALL_STAFF', target_id: null, label: 'All staff' }])
      : rules.filter((r) => r.rule_type !== type));
  };

  const removeAt = (type: RuleType, i: number) => {
    let seen = -1;
    setWorking(rules.filter((r) => (r.rule_type === type ? ++seen !== i : true)));
  };

  const save = async () => {
    setSaving(true);
    try {
      const out = await Api.setAccess(documentId,
        rules.map((r) => (r.target_id == null
          ? { rule_type: r.rule_type }
          : { rule_type: r.rule_type, target_id: r.target_id })));
      toast(out.narrowed ? 'Access narrowed' : 'Access saved',
        `${out.short}${out.cacheInvalidated ? ` · ${out.cacheInvalidated} cached answers invalidated` : ''}`,
        out.narrowed ? 'warn' : 'ok');
      setWorking(null);
      nav.openDocument(documentId);
    } catch (e) {
      toast('Refused', e instanceof ApiError ? e.message : String(e), 'err');
    } finally { setSaving(false); }
  };

  return (
    <>
      <div className="accwrap">
        <div className="backbar">
          <button className="btn ghost" onClick={nav.back}>{nav.returnTo?.label ?? '← Back'}</button>
        </div>

        <div className="dochead">
          <div>
            <h3>{doc.title}</h3>
            <div className="dm2">
              {doc.doc_code} · REV {cur?.revision ?? '—'} · {doc.dept_name.toUpperCase()} ·
              {' '}{cur?.clause_count ?? 0} CLAUSES INDEXED
            </div>
          </div>
          <div className="sum">
            Visible in search to<br />
            <b>{(access.summary || '').replace(/^Visible to:\s*/, '')}</b>
          </div>
        </div>

        {CARDS.map((c) => {
          const mine = rules.filter((r) => r.rule_type === c.type);
          const on = allStaff ? c.type === 'ALL_STAFF' : mine.length > 0;
          return (
            <div key={c.type} className={`rule ${on ? '' : 'dis'}`} data-rule={c.type}>
              <div className="rh">
                <span className={`sw ${on ? '' : 'off'} ${editable ? '' : 'ro'}`} data-sw={c.type}
                  role={editable ? 'button' : undefined} tabIndex={editable ? 0 : -1}
                  onClick={() => { if (editable) toggle(c.type); }}
                  onKeyDown={(e) => {
                    if (editable && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(c.type); }
                  }} />
                <div><div className="rt">{c.title}</div><div className="rd">{c.desc}</div></div>
              </div>
              <div className="rb">
                {c.type === 'ALL_STAFF' ? (
                  <span style={{ fontSize: 12, color: 'var(--ink-mute)' }}>
                    {on ? 'On — every authenticated employee can find this document'
                      : 'Off — access limited by the rules below (any match grants access)'}
                  </span>
                ) : (
                  <>
                    {mine.map((r, i) => (
                      <span key={`${r.target_id}:${i}`} className={`tagx ${c.tagCls}`}>
                        {c.icon} {shortLabel(r.label)}
                        {editable ? (
                          <span className="x" data-rm={r.id ?? `new${i}`} role="button" tabIndex={0}
                            title="Remove"
                            onClick={() => removeAt(c.type, i)}
                            onKeyDown={(e) => { if (e.key === 'Enter') removeAt(c.type, i); }}>✕</span>
                        ) : null}
                      </span>
                    ))}
                    {editable ? (
                      <button className="addt" data-add={c.type} onClick={() => setPicking(c.type)}>
                        ＋ Add {c.type.toLowerCase()}
                      </button>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          );
        })}

        {editable ? (
          <div className="savebar">
            <button className="btn gold" id="saveAcc" disabled={saving || !dirty} onClick={() => void save()}>
              {saving ? 'Saving…' : 'Save access rules'}
            </button>
            <button className="btn ghost" id="cancelAcc"
              onClick={() => (dirty ? setWorking(null) : nav.openDocument(documentId))}>
              {dirty ? 'Discard changes' : 'Cancel'}
            </button>
            <span className="note">SAVING INVALIDATES RELATED CACHED ANSWERS · CHANGE IS AUDIT-LOGGED</span>
          </div>
        ) : (
          <p className="askhint">
            READ-ONLY — YOU HOLD DOC.ACCESS.VIEW BUT NOT DOC.ACCESS.MANAGE FOR THIS DEPARTMENT
          </p>
        )}

        <div className="acclog">
          <p className="sectionlbl">ACCESS CHANGE HISTORY</p>
          {access.history.length ? access.history.map((h) => {
            let c: { before?: string[]; after?: string[]; narrowed?: boolean } = {};
            try { c = JSON.parse(h.change_json); } catch { /* a malformed row must not blank the page */ }
            return (
              <div key={h.id} className="qrow">
                <span className="qn">{(h.changed_at || '').slice(5, 10)}</span>
                <span className="grow">
                  {h.actor_name ?? 'System'} — before: {(c.before ?? []).join(', ') || '—'}
                  {' → '}after: {(c.after ?? []).join(', ') || '—'}
                </span>
                <span className="accpill" style={{
                  marginLeft: 'auto',
                  ...(c.narrowed ? { background: 'var(--red-soft)', color: 'var(--red)' } : {}),
                }}>{c.narrowed ? 'NARROWED' : 'UPDATED'}</span>
              </div>
            );
          }) : <div className="empty">{T('No access changes recorded yet.')}</div>}
        </div>
      </div>

      {picking ? (
        <TargetPicker
          type={picking}
          targets={targets}
          already={rules.filter((r) => r.rule_type === picking).map((r) => r.target_id)}
          onClose={() => setPicking(null)}
          onPick={(target_id, label) => {
            setWorking([...rules.filter((r) => r.rule_type !== 'ALL_STAFF'),
              { rule_type: picking, target_id, label }]);
            setPicking(null);
          }}
        />
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------- the picker */
function TargetPicker({ type, targets, already, onClose, onPick }: {
  type: RuleType;
  targets: AccessTargets | null;
  already: (number | null)[];
  onClose: () => void;
  onPick: (targetId: number, label: string) => void;
}) {
  const [filter, setFilter] = useState('');

  if (!targets) {
    return (
      <Modal title="Cannot load targets" onClose={onClose}>
        <div className="alert">
          The department, role and user lists need the DOC.ACCESS.VIEW permission, which your role does not carry.
        </div>
      </Modal>
    );
  }

  const options: { id: number; label: string; sub: string }[] =
    type === 'DEPT' ? targets.departments.map((x) => ({ id: x.id, label: x.name, sub: x.code }))
      : type === 'ROLE' ? targets.roles.map((x) => ({ id: x.id, label: x.name, sub: x.key }))
        : targets.users.map((x) => ({
          id: x.id, label: x.full_name, sub: `${x.username} · ${x.departments ?? 'no department'}`,
        }));

  const needle = filter.trim().toLowerCase();
  const shown = options.filter((o) => !already.includes(o.id))
    .filter((o) => !needle || `${o.label} ${o.sub}`.toLowerCase().includes(needle));

  return (
    <Modal title={`Add ${type.toLowerCase().replace(/_/g, ' ')}`} onClose={onClose}>
      <div className="ffield">
        <label>FILTER</label>
        <input autoFocus value={filter} placeholder="Type to narrow the list…"
          onChange={(e) => setFilter(e.target.value)} />
      </div>
      <div className="approverlist" style={{ marginTop: 10, maxHeight: 320, overflowY: 'auto' }}>
        {shown.length ? shown.map((o) => (
          <label key={o.id} className="approver" role="button" tabIndex={0}
            onClick={() => onPick(o.id, o.label)}
            onKeyDown={(e) => { if (e.key === 'Enter') onPick(o.id, o.label); }}>
            <span><b>{o.label}</b> <span className="rd">{o.sub}</span></span>
          </label>
        )) : (
          <div className="empty">
            {options.length ? 'Everything matching is already granted.' : 'Nothing to choose from.'}
          </div>
        )}
      </div>
    </Modal>
  );
}
