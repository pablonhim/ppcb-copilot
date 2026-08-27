/**
 * Approvals — the queue, and the clause diff a decision is made on.
 *
 * Two things here are the product, not the plumbing:
 *
 *  - A blocked row says WHY it is blocked. "You uploaded this" is a different
 *    fact from "you are not an approver", and an approver who cannot act needs
 *    to know which it is.
 *  - When a revision carries a multi-step approval line (the shape of the real
 *    PPCBank circular POU-019/0826), the line is drawn with its five officers
 *    and only the CURRENT step gets buttons. RETURN is offered as a third
 *    option, because PPCBank code 05 — cancel to modify — keeps the staged
 *    index and the signatures already collected, while REJECT (04) discards
 *    the staging.
 */
import { useEffect, useState } from 'react';
import { Api, ApiError } from '../../api';
import type { ApprovalStep, Principal } from '../../types';
import { can } from '../../shell/useSession';
import { toast } from '../../ui/Toasts';
import { ErrorBox, Loading, useAsync } from '../../ui/useAsync';
import type { Nav } from '../AdminApp';
import { T } from '../../shell/adminI18n';

/** A server-side search still has to feel like typing, so the value settles first. */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

export function ApprovalsScreen({ user, nav, revisionId, onPendingChange }: {
  user: Principal;
  nav: Nav;
  revisionId: number | null;
  onPendingChange: (n: number) => void;
}) {
  return revisionId
    ? <DecideView user={user} nav={nav} revisionId={revisionId} onPendingChange={onPendingChange} />
    : <QueueView user={user} nav={nav} onPendingChange={onPendingChange} />;
}

/* ------------------------------------------------------------------- queue */
/**
 * The filter bar is deliberately the Document Library's, plus the one control
 * the library has no use for: a status. PENDING and APPROVED / REJECTED are the
 * same column on the same table — the page draws them as two sections, so the
 * status decides which sections exist rather than filtering within one.
 *
 * Every part of the filter goes to the SERVER. The library can search text in
 * the browser because it holds every row it is permitted to see; the approval
 * history is capped at 100 rows, so a filter applied to the fetched page would
 * search only the newest hundred and would answer "nothing in March" out of a
 * list that stopped at April.
 */
function QueueView({ user, nav, onPendingChange }: {
  user: Principal; nav: Nav; onPendingChange: (n: number) => void;
}) {
  const [key, setKey] = useState('');
  const [status, setStatus] = useState('ALL');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  // Typing is not a request per keystroke, but the search still has to be the
  // server's — so the value is debounced rather than moved into the browser.
  const q = useDebounced(key, 250);

  const filters = useAsync(() => Api.approvalFilters().catch(
    () => ({ statuses: [{ key: 'ALL', label: 'ALL' }] })), []);

  const wantPending = status === 'ALL' || status === 'PENDING';
  const wantHistory = status !== 'PENDING' && can(user, 'APPROVAL.HISTORY.VIEW');
  const filtered = !!(q || from || to || status !== 'ALL');

  const data = useAsync(async () => {
    const [rows, history] = await Promise.all([
      wantPending ? Api.approvals({ q, from, to }) : Promise.resolve([]),
      wantHistory ? Api.approvalHistory({ q, status, from, to }).catch(() => []) : Promise.resolve([]),
    ]);
    /* The sidebar badge counts what is REALLY pending. Reporting the filtered
     * length would make narrowing the page look like clearing the queue. */
    if (!filtered) onPendingChange(rows.length);
    return { rows, history };
  }, [user, q, status, from, to, wantPending, wantHistory, filtered]);

  if (data.error) return <ErrorBox error={data.error} />;
  if (!data.data) return <Loading what="approval queue" />;
  const { rows, history } = data.data;
  const canDecide = can(user, 'APPROVAL.DECIDE');
  const statuses = filters.data?.statuses ?? [{ key: 'ALL', label: 'ALL' }];
  const clear = () => { setKey(''); setStatus('ALL'); setFrom(''); setTo(''); };

  return (
    <div className="accwrap" style={{ maxWidth: 900 }}>
      <div className="toolrow">
        <div className="search">🔍 <input id="as" value={key}
          placeholder="Search by document, code, person or change summary…"
          onChange={(e) => setKey(e.target.value)} /></div>
        {/* SUBMITTED, not decided: it is the one date every row has, and a range
            whose meaning changed depending on whether a row happened to be
            decided would be a filter that misreports what it searched. */}
        <span className="daterange">
          <span className="lbl">SUBMITTED</span>
          <input type="date" aria-label="Submitted from" value={from} max={to || undefined}
            onChange={(e) => setFrom(e.target.value)} />
          <span className="sep">→</span>
          <input type="date" aria-label="Submitted to" value={to} min={from || undefined}
            onChange={(e) => setTo(e.target.value)} />
          {from || to ? (
            <button className="clr" title="Clear the date range"
              onClick={() => { setFrom(''); setTo(''); }}>✕</button>
          ) : null}
        </span>
      </div>

      <div className="toolrow">
        <span className="scopebar" style={{ margin: 0 }}><span className="lbl">STATUS</span></span>
        {statuses.map((st) => (
          <span
            key={st.key}
            className={`chip${status === st.key ? ' sel' : ''}`}
            data-status={st.key}
            role="button" tabIndex={0}
            onClick={() => setStatus(st.key)}
            onKeyDown={(e) => { if (e.key === 'Enter') setStatus(st.key); }}
          >{st.label}</span>
        ))}
        {filtered ? (
          <>
            <div style={{ flex: 1 }} />
            <button className="btn ghost" style={{ padding: '5px 11px', fontSize: '11.5px' }}
              onClick={clear}>{T('Clear filters')}</button>
          </>
        ) : null}
      </div>

      {wantPending ? (
        <>
          <p className="sectionlbl">
            {canDecide
              ? `PENDING APPROVAL (${rows.length})`
              : `MY SUBMISSIONS AWAITING APPROVAL (${rows.length}) — STATUS ONLY, NO DECISION RIGHT`}
            {filtered ? ' · FILTERED' : ''}
          </p>

          {rows.length ? rows.map((r) => (
            <div key={r.revision_id} className="rule">
              <div className="rh"><div style={{ flex: 1 }}>
                <div className="rt">
                  {r.title} — Rev {r.revision}
                  <span className="mono" style={{ fontSize: 10, fontWeight: 400, color: 'var(--ink-mute)' }}>
                    {' '}{r.doc_code} · submitted by {r.uploader ?? '—'} · {(r.created_at || '').slice(0, 10)} ·
                    {' '}effective {r.effective_date ?? 'immediately'} · index {r.job_state ?? '—'}
                  </span>
                </div>
                <div className="rd">Change summary: {r.change_summary ?? '(none provided)'}</div>
                <div className="rd" style={{ marginTop: 4 }}>
                  Routed to: <b>{r.routing || 'all approvers in the department'}</b>
                </div>
              </div></div>
              <div className="rb">
                {r.canDecide ? (
                  <>
                    <button className="btn gold" data-rev={r.revision_id}
                      onClick={() => nav.openApproval(r.revision_id)}>
                      {T('Open clause diff & decide')}
                    </button>
                    <span className="mono" style={{ fontSize: 9, color: 'var(--ink-mute)', marginLeft: 12 }}>
                      FOUR-EYES: UPLOADER CANNOT SELF-APPROVE
                    </span>
                  </>
                ) : (
                  <>
                    <span className="stat fail">BLOCKED</span>
                    <span className="mono" style={{ fontSize: 9, color: 'var(--ink-mute)', marginLeft: 10 }}>
                      {(r.blockedReason ?? 'no decision right').toUpperCase()}
                    </span>
                  </>
                )}
              </div>
            </div>
          )) : (
            <div className="empty">{filtered
              ? 'Nothing pending matches this filter.'
              : 'Nothing pending.'}</div>
          )}
        </>
      ) : null}

      {wantHistory ? (
        <div className="acclog">
          <p className="sectionlbl">APPROVAL HISTORY{filtered ? ' · FILTERED' : ''}</p>
          {history.length ? history.map((h) => (
            <div key={h.id} className="qrow">
              <span className="qn">{(h.decided_at ?? '').slice(5, 10)}</span>
              <span className="grow">
                {h.doc_code} {h.title} Rev {h.revision} —{' '}
                <b>{h.status === 'APPROVED' ? 'Approved' : 'Rejected'}</b> by {h.decided_by_name ?? '—'}
                {h.comment ? ` — “${h.comment}”` : ''}
              </span>
              <span className="accpill" style={{
                marginLeft: 'auto',
                ...(h.status === 'APPROVED'
                  ? { background: 'var(--teal-soft)', color: 'var(--teal)' }
                  : { background: 'var(--red-soft)', color: 'var(--red)' }),
              }}>{h.status}</span>
            </div>
          )) : (
            <div className="empty">{filtered
              ? 'No decision matches this filter.'
              : 'No decisions yet.'}</div>
          )}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------- the decision */
function DecideView({ nav, revisionId, onPendingChange }: {
  user: Principal; nav: Nav; revisionId: number; onPendingChange: (n: number) => void;
}) {
  const q = useAsync(async () => {
    const [diff, line] = await Promise.all([
      Api.approvalDiff(revisionId),
      Api.approvalLine(revisionId).catch(() => ({ line: null, canDecide: null })),
    ]);
    return { diff, ...line };
  }, [revisionId]);

  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: 'notice' | 'alert'; text: string } | null>(null);

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="clause diff" />;
  const { diff: d, line, canDecide } = q.data;
  const total = d.added.length + d.changed.length + d.removed.length;

  const decide = async (decision: 'APPROVE' | 'REJECT' | 'RETURN') => {
    if (decision !== 'APPROVE' && !comment.trim()) {
      setNote({ kind: 'alert', text: 'A comment is required when rejecting or returning — the uploader has to know what to change.' });
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const out = await Api.decide(revisionId, decision, comment);
      setNote({ kind: 'notice', text: `${out.decision}${out.status ? ` → ${out.status}` : ''}`
        + (out.superseded ? ` · superseded Rev ${out.superseded}` : '')
        + (out.cacheInvalidated ? ` · ${out.cacheInvalidated} cache entries invalidated` : '')
        + (out.nextStep ? ` · now with step ${out.nextStep}` : '')
        + (out.published ? ' · published' : '') });
      toast('Decision applied', out.decision);
      const remaining = await Api.approvals().catch(() => []);
      onPendingChange(remaining.length);
      window.setTimeout(() => nav.go('apr'), 1400);
    } catch (e) {
      setNote({ kind: 'alert',
        text: e instanceof ApiError ? e.message + (e.rule ? ` [${e.rule}]` : '') : String(e) });
    } finally { setBusy(false); }
  };

  const blocked = line && canDecide && !canDecide.ok;

  return (
    <div className="accwrap" style={{ maxWidth: 900 }}>
      <div className="dochead">
        <div>
          <h3>{d.revision.title} — Rev {d.revision.revision}</h3>
          <div className="dm2">
            {d.revision.docCode} · PREVIOUS {d.previous ? `REV ${d.previous.revision}` : 'NONE'} ·
            {' '}EFFECTIVE {d.revision.effectiveDate ?? 'IMMEDIATELY'}
          </div>
        </div>
        <div className="sum">
          Clause diff<br /><b>{total} of {total + d.unchangedCount} clauses changed</b>
        </div>
      </div>

      {line ? <ApprovalLineView steps={line.steps} current={line.current} /> : null}

      <div className="rule">
        <div className="rh"><div>
          <div className="rt">Change summary from the uploader</div>
          <div className="rd">{d.revision.changeSummary ?? '(none provided)'}</div>
        </div></div>
        <div className="rb" style={{ display: 'block' }}>
          <div className="diffblk">
            <div className="dh">CLAUSE DIFF — {total} OF {total + d.unchangedCount} CLAUSES CHANGED</div>
            {d.changed.map((c, i) => (
              <div key={`c${i}`}>
                <div className="old"><s>{c.clauseNo} …{(c.before ?? '').slice(0, 220)}…</s></div>
                <div className="new">{c.clauseNo} …{(c.after ?? '').slice(0, 220)}…</div>
              </div>
            ))}
            {d.added.map((c, i) => (
              <div key={`a${i}`} className="new">
                ＋ {c.clauseNo} NEW CLAUSE — …{(c.after ?? '').slice(0, 220)}…
              </div>
            ))}
            {d.removed.map((c, i) => (
              <div key={`r${i}`} className="old">
                <s>− {c.clauseNo} REMOVED — …{(c.before ?? '').slice(0, 220)}…</s>
              </div>
            ))}
            {total === 0 ? (
              <div style={{ color: 'var(--ink-mute)' }}>
                No clause text changed — metadata/editorial revision only.
              </div>
            ) : null}
          </div>

          <div className="mono" style={{ fontSize: 9, color: 'var(--ink-mute)', marginBottom: 10 }}>
            ACCESS RULES THAT WILL APPLY: {d.accessRules.rules.map((r) => r.label).join(' · ')}
          </div>

          <div className="ffield" style={{ marginBottom: 10 }}>
            <label>COMMENT (MANDATORY WHEN REJECTING OR RETURNING)</label>
            <input className="cmt" id="cmt" value={comment} placeholder="Reason for the decision"
              onChange={(e) => setComment(e.target.value)} />
          </div>

          {blocked ? (
            <div className="alert">{canDecide.why ?? 'You cannot decide this step.'}</div>
          ) : (
            <>
              <button className="btn gold" id="ap" disabled={busy} onClick={() => void decide('APPROVE')}>
                ✔ {line && line.current && line.current.seq < line.steps.length
                  ? 'Approve this step' : 'Approve — atomic publish'}
              </button>
              <button className="btn ghost" id="rj" disabled={busy} style={{ marginLeft: 8 }}
                onClick={() => void decide('REJECT')}>✕ Reject (comment required)</button>
              {line ? (
                <button className="btn ghost" id="rt" disabled={busy} style={{ marginLeft: 8 }}
                  title="PPCBank code 05 — cancel to modify. The staged index and the signatures already collected are kept."
                  onClick={() => void decide('RETURN')}>↩ Return for modification</button>
              ) : null}
            </>
          )}
          <button className="btn ghost" id="back" style={{ marginLeft: 8 }}
            onClick={() => nav.go('apr')}>← Queue</button>
          <span className="mono" style={{ fontSize: 9, color: 'var(--ink-mute)', marginLeft: 12 }}>
            FOUR-EYES: UPLOADER CANNOT SELF-APPROVE
          </span>
        </div>
      </div>

      <div id="dMsg">
        {busy ? <div className="loading">APPLYING DECISION…</div> : null}
        {note ? <div className={note.kind}>{note.text}</div> : null}
      </div>
    </div>
  );
}

/* --------------------------------------------------- the five-signature line */
function ApprovalLineView({ steps, current }: { steps: ApprovalStep[]; current: ApprovalStep | null }) {
  const mark = (s: ApprovalStep) => (s.status === 'APPROVED' ? '✓'
    : s.status === 'REJECTED' ? '✕' : s.status === 'RETURNED' ? '↩'
      : s.id === current?.id ? '◔' : '·');

  return (
    <div className="rule">
      <div className="rh"><div>
        <div className="rt">Approval line — {steps.length} step{steps.length === 1 ? '' : 's'}, in order</div>
        <div className="rd">
          Only the current step can act, and the document publishes when the last step approves. This is
          the shape of PPCBank&rsquo;s own signature block on circular POU-019/0826.
        </div>
      </div></div>
      <div className="rb" style={{ display: 'block' }}>
        {steps.map((s) => (
          <div key={s.id} className="qrow">
            <span className="qn">{mark(s)} {s.seq}</span>
            <span className="grow">
              <b>{s.role_label}</b>
              {s.assignee_name ? ` — ${s.assignee_name}` : ' — anyone holding the role'}
              {s.decided_name ? ` · decided by ${s.decided_name} ${(s.decided_at ?? '').slice(0, 10)}` : ''}
              {s.comment ? ` · “${s.comment}”` : ''}
            </span>
            <span className="accpill" style={{
              marginLeft: 'auto',
              ...(s.status === 'APPROVED' ? { background: 'var(--teal-soft)', color: 'var(--teal)' }
                : s.status === 'CURRENT' ? { background: 'var(--brass-soft)', color: 'var(--brass-dark)' }
                  : s.status === 'REJECTED' || s.status === 'RETURNED'
                    ? { background: 'var(--red-soft)', color: 'var(--red)' } : {}),
            }}>{s.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
