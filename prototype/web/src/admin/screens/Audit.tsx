/**
 * Audit Logs — append-only record (BR-05 / Wall 7).
 *
 * The NO CLAUSE filter is the one an auditor actually reaches for: it narrows to
 * refusals and shows the question that was asked, which is how you find out what
 * staff wanted that the library could not answer.
 */
import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Api } from '../../api';
import type { AuditQaDetail, AuditRow } from '../../types';
import { ErrorBox, Loading, useAsync } from '../../ui/useAsync';

/**
 * The label for a raw category key. The API returns keys only — the wording is
 * the client's, and it is the same wording the dependency-free client uses.
 */
const CATEGORY_LABEL: Record<string, string> = {
  ALL: 'ALL EVENTS', QA: 'Q&A LOGS', DOC_LIFECYCLE: 'DOCUMENT LIFECYCLE',
  ACCESS: 'ACCESS CHANGES', APPROVAL: 'APPROVALS', ADMIN: 'ADMIN ACTIONS',
  AUTH: 'SIGN-IN', EVAL: 'EVALUATION', REVIEW: 'QUALITY REVIEW', FEEDBACK: 'FEEDBACK',
};

export function AuditScreen() {
  const [category, setCategory] = useState('ALL');
  const [outcome, setOutcome] = useState('ALL');

  // The action filter comes from the server's own `outcomes` list rather than a
  // hard-coded action name, so a renamed audit action does not silently stop
  // matching.
  const [action, setAction] = useState<string | null>(null);

  const q = useAsync(
    () => Api.audit({ category, ...(action ? { action } : {}), limit: 200 }),
    [category, action],
  );

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="audit log" />;
  const d = q.data;

  const pickOutcome = (key: string, act: string | null) => { setOutcome(key); setAction(act); };

  return (
    <>
      <div className="panel" style={{ maxWidth: 1240 }}>
        <div className="ph">
          FILTERS
          <span className="r">
            {d.total} OF {d.grandTotal} ROWS · APPEND-ONLY: THE TABLE ITSELF REJECTS UPDATE AND DELETE
          </span>
        </div>
        <div className="rb" style={{ padding: '11px 16px' }}>
          {d.categories.map((c) => (
            <span
              key={c}
              className={`chip${category === c ? ' sel' : ''}`}
              data-cat={c}
              role="button" tabIndex={0}
              onClick={() => setCategory(c)}
              onKeyDown={(e) => { if (e.key === 'Enter') setCategory(c); }}
            >{CATEGORY_LABEL[c] ?? c}</span>
          ))}
        </div>
        <div className="rb" style={{ padding: '0 16px 11px' }}>
          {d.outcomes.map((o) => (
            <span
              key={o.key}
              className={`chip${outcome === o.key ? ' sel' : ''}`}
              {...(o.key === 'REFUSED' ? { id: 'noClause' } : {})}
              data-outcome={o.key}
              role="button" tabIndex={0}
              title={o.key === 'REFUSED'
                ? 'Questions the system refused to answer, with the question that was asked'
                : ''}
              onClick={() => pickOutcome(o.key, o.action)}
              onKeyDown={(e) => { if (e.key === 'Enter') pickOutcome(o.key, o.action); }}
            >{o.label}</span>
          ))}
        </div>
      </div>

      <div className="panel" style={{ maxWidth: 1240 }}>
        <div className="ph">
          ENTRIES
          <span className="r">
            <a
              className="btn ghost"
              href={`/api/audit/export?category=${encodeURIComponent(category)}`
                + (action ? `&action=${encodeURIComponent(action)}` : '')}
            >⬇ Export CSV (watermarked)</a>
          </span>
        </div>
        {outcome === 'REFUSED' ? (
          <p className="askhint" style={{ margin: '-2px 16px 10px' }}>
            SHOWING EVERY QUESTION THE SYSTEM DECLINED TO ANSWER — BOTH THE PRE-MODEL REFUSAL
            (NOTHING RETRIEVABLE) AND THE CITATION-ENFORCEMENT REFUSAL (BR-01: PROSE WITH NO USABLE
            CLAUSE IS NEVER PUBLISHED)
          </p>
        ) : null}
        <table>
          <thead><tr>
            <th style={{ width: '11%' }}>TIME</th>
            <th style={{ width: '14%' }}>ACTOR</th>
            <th style={{ width: '15%' }}>EVENT</th>
            <th>DETAIL</th>
            <th style={{ width: '9%' }}>REF</th>
          </tr></thead>
          <tbody>
            {d.rows.length ? d.rows.map((r) => (
              <tr key={r.id}>
                <td className="rev">{(r.created_at ?? '').slice(5, 16)}</td>
                <td>{r.actor_name ?? 'SYSTEM'}<div className="dm">{r.category}</div></td>
                <td>
                  <span className="accpill" style={eventStyle(r.category, r.action)}>{r.action}</span>
                </td>
                <td><Detail row={r} /></td>
                <td className="rev">{r.target ?? '—'}</td>
              </tr>
            )) : (
              <tr><td colSpan={5} className="empty">No entries match this filter.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="mono" style={{ fontSize: '9.5px', color: 'var(--ink-mute)', maxWidth: 1240 }}>
        {d.total} OF {d.grandTotal} ENTRIES MATCH · APPEND-ONLY — NO EDIT, NO DELETE, FOR ANY ROLE
        INCLUDING SUPER ADMIN (THE TABLE ITSELF REFUSES UPDATE/DELETE) · RETENTION PER BANK POLICY
        (OPEN POINT Q6) · EXPORTS WATERMARKED
      </p>
    </>
  );
}

/** Category / action colouring, as the mockup specifies it. */
function eventStyle(category: string, action: string): CSSProperties {
  if (/REFUS/i.test(action)) return { background: 'var(--red-soft)', color: 'var(--red)' };
  if (category === 'APPROVAL') return { background: 'var(--teal-soft)', color: 'var(--teal)' };
  if (category === 'ACCESS') return { background: 'var(--brass-soft)', color: 'var(--brass-dark)' };
  if (category === 'ADMIN') return { background: 'var(--red-soft)', color: 'var(--red)' };
  return {};
}

/**
 * The detail cell. A Q&A row's question is inside detail_json, not a column, so
 * it is parsed here — and rendered as the question plus its outcome, because
 * "what was asked and what came back" is the only reading of a Q&A audit row
 * that an auditor needs.
 */
function Detail({ row }: { row: AuditRow }) {
  let j: AuditQaDetail | null = null;
  try { j = JSON.parse(row.detail_json ?? 'null') as AuditQaDetail | null; } catch { j = null; }
  if (!j) {
    return <span className="mono" style={{ fontSize: '9.5px', color: 'var(--ink-mute)' }}>
      {(row.detail_json ?? '').slice(0, 300)}</span>;
  }

  if (row.category === 'QA' && j.question) {
    const refused = !!j.refused || /REFUS/i.test(row.action);
    const cites = Array.isArray(j.citations) ? j.citations : [];
    const toks = j.tokensIn != null && j.tokensOut != null ? ` · ${j.tokensIn + j.tokensOut} tok` : '';
    const cost = j.cost != null ? ` · $${j.cost.toFixed(4)}` : '';
    return (
      <>
        <div className="qasked">Q: “{j.question}”</div>
        <div className="qmeta">
          → {refused
            ? <span className="noclause">⊘ NO RELEVANT CLAUSE FOUND — no answer generated</span>
            : cites.length
              ? <>cited {cites.join(', ')}{j.cacheHit ? <span className="cachedtag">⚡ CACHED</span> : null}</>
              : 'no citation recorded'}
          {toks}{cost}
        </div>
      </>
    );
  }

  if (row.category === 'FEEDBACK' && j.comment) {
    return <div className="qasked">“{j.comment}”</div>;
  }

  return (
    <span className="mono" style={{ fontSize: '9.5px', color: 'var(--ink-mute)' }}>
      {Object.entries(j).map(([k, v]) => `${k}: ${typeof v === 'object'
        ? JSON.stringify(v) : String(v)}`).join(' · ').slice(0, 300)}
    </span>
  );
}
