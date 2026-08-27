/**
 * Document Library.
 *
 * Two details from the vanilla client are behaviour, not decoration, and are
 * kept exactly: the whole row is the target (same affordance as a source block
 * in an answer), and the access pill / action button stop propagation so they
 * do not both fire. The closing note is a claim about the security model —
 * documents outside your access rules are ABSENT, not greyed out (BR-04).
 */
import { useMemo, useState } from 'react';
import { Api } from '../../api';
import type { IngestionJob, LibraryRow, Principal } from '../../types';
import { can } from '../../shell/useSession';
import { ErrorBox, Loading, useAsync } from '../../ui/useAsync';
import type { Nav, ReturnTo } from '../AdminApp';
import { T } from '../../shell/adminI18n';

const LIB_BACK: ReturnTo = { screen: 'lib', label: '← Back to Library' };

export const statClass = (badge: string | undefined) => ({
  INDEXED: 'idx', NEEDS_REVIEW: 'fail', FAILED: 'fail', PROCESSING: 'proc',
  REINDEXING: 'proc', QUEUED: 'queued', SCHEDULED: 'sched', SUPERSEDED: 'ret', RETIRED: 'ret',
}[badge ?? ''] ?? 'ret');

/** The second line under the title: whichever of the three facts matters most. */
function subline(d: LibraryRow): string {
  const j: IngestionJob | null = d.job;
  if (j?.qualityFlags?.length) {
    return `OCR / quality review required — ${j.qualityFlags
      .map((f) => f.type + (f.pages ? ` pages ${f.pages.join(',')}` : '')).join('; ')}`;
  }
  if (j?.scope === 'DIFF' && j.changedClauses != null && d.indexStatus.badge !== 'INDEXED') {
    return `re-indexing changed sections only — ${j.changedClauses} of ${j.totalClauses} clauses`;
  }
  const base = d.current ? `${d.current.clauseCount} clauses` : 'no active revision';
  return base + (d.pending.length ? ` · ${d.pending.length} pending` : '');
}

export function LibraryScreen({ user, nav }: { user: Principal; nav: Nav }) {
  const [filter, setFilter] = useState('');
  /* Empty means unbounded on that side, so one date alone is a valid filter.
   * Unlike the text search this goes to the SERVER: it decides which rows exist,
   * not merely which of the fetched ones are shown. */
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const q = useAsync(() => Api.library({ from, to }), [from, to]);

  const rows = q.data ?? [];
  const shown = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((d) => `${d.title} ${d.doc_code} ${d.dept_name} ${d.doc_type_name}`
      .toLowerCase().includes(needle));
  }, [rows, filter]);

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="library" />;

  return (
    <>
      <div className="toolrow">
        <div className="search">🔍 <input id="ls" value={filter}
          placeholder="Search by title, department, document type…"
          onChange={(e) => setFilter(e.target.value)} /></div>
        {/* Filters on EFFECTIVE date — when the rule started to apply, which is
            the date someone means when they ask what was in force. */}
        <span className="daterange">
          <span className="lbl">{T('EFFECTIVE')}</span>
          <input type="date" aria-label="Effective from" value={from} max={to || undefined}
            onChange={(e) => setFrom(e.target.value)} />
          <span className="sep">→</span>
          <input type="date" aria-label="Effective to" value={to} min={from || undefined}
            onChange={(e) => setTo(e.target.value)} />
          {from || to ? (
            <button className="clr" title="Clear the date range"
              onClick={() => { setFrom(''); setTo(''); }}>✕</button>
          ) : null}
        </span>
        {can(user, 'DOC.UPLOAD')
          ? <button className="btn gold" id="up" onClick={() => nav.go('upl')}>{T('⬆ Upload document')}</button>
          : null}
      </div>

      <table>
        <thead><tr>
          {/* Every column EXCEPT the title carries a width, so the title is the one that
              absorbs a wide window. Leaving them all to the auto layout put the surplus in
              INDEX STATUS, whose pill is nowrap and cannot give it back — a 200px dead gap
              beside a 16-character badge. */}
          <th>{T('DOCUMENT')}</th><th style={{ width: '11%' }}>{T('DEPARTMENT')}</th>
          <th style={{ width: '11%' }}>{T('TYPE')}</th><th style={{ width: '12%' }}>{T('AUTHOR')}</th>
          <th style={{ width: '9%' }}>{T('EFFECTIVE')}</th><th style={{ width: '5%' }}>{T('REV')}</th>
          <th style={{ width: '12%' }}>{T('INDEX STATUS')}</th><th style={{ width: '13%' }}>{T('SEARCH ACCESS')}</th>
          <th style={{ width: '8%' }} />
        </tr></thead>
        <tbody>
          {shown.length ? shown.map((d) => {
            const b = d.indexStatus;
            const j = d.job;
            const label = T(b.badge === 'NEEDS_REVIEW' && d.canManage ? 'Review'
              : b.badge === 'SUPERSEDED' ? 'History' : 'Details');
            return (
              <tr key={d.id} className="clickrow" data-row={d.id} title={`Open ${d.doc_code}`}
                onClick={() => nav.openDocument(d.id, { from: LIB_BACK })}>
                <td>
                  <div className="dt">{d.title}</div>
                  <div className="dm">{d.doc_code} · {subline(d)}</div>
                </td>
                <td>{d.dept_name}</td>
                <td>{d.doc_type_name}</td>
                {/* The uploader of the revision this row shows — the current one.
                    An earlier revision may have a different author; the version
                    history on the document page names each. */}
                <td title={d.current?.uploadedBy
                  ? `Filed revision ${d.current.revision} of this document` : ''}>
                  {d.current?.uploadedBy ?? '—'}
                </td>
                <td className="rev">{d.current?.effectiveDate ?? '—'}</td>
                <td className="rev">{d.current?.revision ?? '—'}</td>
                <td>
                  <span className={`stat ${statClass(b.badge)}`}>{b.label ?? '—'}</span>
                  {j && j.progress > 0 && j.progress < 100
                    ? <div className="pbar" style={{ margin: '6px 0 0' }}>
                      <div className="fillp" style={{ width: `${j.progress}%` }} /></div>
                    : null}
                </td>
                <td>
                  {d.canManage ? (
                    <span className="accpill" data-acc={d.id} title="Edit who can find this in search"
                      onClick={(e) => {
                        e.stopPropagation();
                        nav.openAccess(d.id, LIB_BACK);
                      }}>{d.accessShort || '—'} ✎</span>
                  ) : <span className="accpill">{d.accessShort || '—'}</span>}
                </td>
                <td>
                  <button className="btn ghost" data-doc={d.id}
                    style={{ padding: '5px 10px', fontSize: '11.5px' }}
                    onClick={(e) => { e.stopPropagation(); nav.openDocument(d.id, { from: LIB_BACK }); }}>
                    {label}
                  </button>
                </td>
              </tr>
            );
          }) : (
            <tr><td colSpan={9} className="empty">
              {rows.length ? 'Nothing matches that search.'
                : (from || to) ? 'No document has an effective date in that range.'
                  : 'No documents you can see.'}
            </td></tr>
          )}
        </tbody>
      </table>

      <p className="askhint">
        {rows.length} DOCUMENT{rows.length === 1 ? '' : 'S'} VISIBLE TO YOU ·
        DOCUMENTS OUTSIDE YOUR ACCESS RULES ARE ABSENT FROM THIS LIST AND FROM SEARCH — NOT GREYED OUT
      </p>
    </>
  );
}
