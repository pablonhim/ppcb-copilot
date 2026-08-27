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
import { T } from '../../shell/adminI18n';

// Category labels and their order come from the server (see the /audit route),
// so this client and the dependency-free one cannot disagree about either.

export function AuditScreen() {
  const [category, setCategory] = useState('ALL');
  const [outcome, setOutcome] = useState('ALL');

  // The action filter comes from the server's own `outcomes` list rather than a
  // hard-coded action name, so a renamed audit action does not silently stop
  // matching.
  const [action, setAction] = useState<string | null>(null);
  /* Empty means unbounded on that side, so one date alone is a valid filter:
   * "everything since Monday" is a question people actually ask. */
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const q = useAsync(
    () => Api.audit({ category, ...(action ? { action } : {}), from, to, limit: 200 }),
    [category, action, from, to],
  );

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="audit log" />;
  const d = q.data;

  const pickOutcome = (key: string, act: string | null) => { setOutcome(key); setAction(act); };

  /* The export carries the SAME range as the screen. A CSV that quietly held
   * more than what was on screen would be a different document from the one
   * the auditor thought they were taking away. */
  const exportHref = `/api/audit/export?category=${encodeURIComponent(category)}`
    + (action ? `&action=${encodeURIComponent(action)}` : '')
    + (from ? `&from=${encodeURIComponent(from)}` : '')
    + (to ? `&to=${encodeURIComponent(to)}` : '');

  /* Two `.toolrow`s, which is what the mockup uses for a row of filter chips —
   * NOT `.rb` inside a `.panel`. `.rb` is styled as `.rule .rb`, so outside a
   * rule card it has no flex, no gap and no wrapping at all: the chips crammed
   * together and a two-word label like "QUALITY REVIEW" broke across lines. */
  return (
    <>
      <div className="toolrow">
        <span className="scopebar" style={{ margin: 0 }}><span className="lbl">CATEGORY</span></span>
        {d.categories.map((c) => (
          <span
            key={c.key}
            className={`chip${category === c.key ? ' sel' : ''}`}
            data-cat={c.key}
            role="button" tabIndex={0}
            onClick={() => setCategory(c.key)}
            onKeyDown={(e) => { if (e.key === 'Enter') setCategory(c.key); }}
          >{c.label}</span>
        ))}
      </div>

      <div className="toolrow">
        <span className="scopebar" style={{ margin: 0 }}><span className="lbl">Q&amp;A OUTCOME</span></span>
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
        <div style={{ flex: 1 }} />
        {/* Placed with the export button, because the two belong together: the
            range you pick is the range you take away. Either side may be left
            empty — "everything since Monday" is a question people ask. */}
        <span className="daterange">
          <span className="lbl">DATE</span>
          <input type="date" aria-label="From date" value={from} max={to || undefined}
            onChange={(e) => setFrom(e.target.value)} />
          <span className="sep">→</span>
          <input type="date" aria-label="To date" value={to} min={from || undefined}
            onChange={(e) => setTo(e.target.value)} />
          {from || to ? (
            <button className="clr" title="Clear the date range"
              onClick={() => { setFrom(''); setTo(''); }}>✕</button>
          ) : null}
        </span>
        <a className="btn ghost" href={exportHref}
          title="Exports the CURRENT filter, watermarked with exporter name + timestamp.">
          ⬇ Export CSV (watermarked)
        </a>
      </div>

      <div className="panel" style={{ maxWidth: 1240 }}>
        <div className="ph">
          {T('ENTRIES')}
          <span className="r">
            {d.total} OF {d.grandTotal} ROWS · APPEND-ONLY: THE TABLE ITSELF REJECTS UPDATE AND DELETE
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
            <th style={{ width: '11%' }}>{T('TIME')}</th>
            <th style={{ width: '14%' }}>{T('ACTOR')}</th>
            <th style={{ width: '15%' }}>{T('EVENT')}</th>
            <th>{T('DETAIL')}</th>
            <th style={{ width: '9%' }}>{T('REF')}</th>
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
              <tr><td colSpan={5} className="empty">{T('No entries match this filter.')}</td></tr>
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
