/**
 * Document Detail — the version history, the index pipeline, the quality
 * review, and the clauses of the active revision.
 *
 * The Back control appears at the TOP as well as the bottom, deliberately:
 * arriving from a citation scrolls the cited clause into view, which puts the
 * bottom savebar off-screen.
 */
import { useEffect, useRef, useState } from 'react';
import { Api, ApiError } from '../../api';
import type { DocumentDetail as DocDetail, Principal, QualityFlag, Revision } from '../../types';
import { can } from '../../shell/useSession';
import { FileViewer } from '../../ui/FileViewer';
import { Highlight } from '../../ui/Highlight';
import { ConfirmModal } from '../../ui/Modal';
import { toast } from '../../ui/Toasts';
import { ErrorBox, Loading, useAsync } from '../../ui/useAsync';
import type { Nav } from '../AdminApp';
import { statClass } from './Library';
import { T } from '../../shell/adminI18n';

const STAGES = ['PARSING', 'CHUNKING', 'SUMMARIZING', 'EMBEDDING', 'COMMIT'];

/** Detail rows a quality flag may carry — the pipeline writes page-level hits. */
interface FlagHit { page?: number; conf?: number; text?: string }
const flagHits = (f: QualityFlag): FlagHit[] =>
  (Array.isArray(f.detail) ? f.detail as FlagHit[] : []).filter((x) => x.page != null);

export function DocumentScreen({ documentId, focusClause, focusQuestion, user, nav }: {
  documentId: number;
  focusClause: string | null;
  focusQuestion: string | null;
  user: Principal;
  nav: Nav;
}) {
  const [nonce, setNonce] = useState(0);
  const q = useAsync(() => Api.document(documentId), [documentId, nonce]);
  const [file, setFile] = useState<number | null>(null);
  const [retiring, setRetiring] = useState(false);
  const [fix, setFix] = useState({ clauseNo: '', text: '' });
  const citedRow = useRef<HTMLTableRowElement>(null);

  // Land the reader on the sentence they asked about.
  useEffect(() => { citedRow.current?.scrollIntoView({ block: 'center' }); }, [q.data, focusClause]);

  const reload = () => setNonce((n) => n + 1);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast('Done', ok); reload(); } catch (e) {
      const msg = e instanceof ApiError ? e.message + (e.rule ? ` [${e.rule}]` : '') : String(e);
      toast('Refused', msg, 'err');
    }
  };

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="document" />;

  const d: DocDetail = q.data;
  const doc = d.document;
  const cur: Revision | undefined = d.revisions.find((r) => r.status === 'ACTIVE') ?? d.revisions[0];
  const job = cur?.job ?? null;
  const b = cur?.indexStatus;
  const flags = job?.qualityFlags ?? [];
  const backLabel = nav.returnTo?.label ?? '← Back to Library';
  const firstFlag = flags[0];

  return (
    <>
      <div className="accwrap" style={{ maxWidth: 880 }}>
        <div className="backbar">
          <button className="btn ghost" id="backTop" onClick={nav.back}>{backLabel}</button>
          {focusClause ? (
            <span className="backnote">OPENED FROM A CITATION · {focusClause} IS MARKED BELOW</span>
          ) : null}
        </div>

        <div className="dochead">
          <div>
            <h3>{doc.title}</h3>
            <div className="dm2">
              {doc.doc_code} · REV {cur?.revision ?? '—'} · {doc.dept_name.toUpperCase()} ·
              {' '}EFFECTIVE {cur?.effective_date ?? '—'} · {doc.doc_type_name.toUpperCase()}
              {cur?.specimen ? (
                <span className="specimen"
                  title="Generated demonstration text under a real PPCBank product name. Not a statement of PPCBank policy.">
                  SPECIMEN · NOT PPCBANK POLICY
                </span>
              ) : null}
            </div>
          </div>
          <div className="sum">
            {cur?.hasFile ? (
              <button className="btn ghost" id="openFile" title="Open the source file in a viewer"
                onClick={() => setFile(cur.id)}>
                ⧉ View origin attaches{cur.fileKind ? ` · ${cur.fileKind}` : ''}
              </button>
            ) : null}
            <span className={`stat ${statClass(b?.badge)}`}>{b?.label ?? '—'}</span>
          </div>
        </div>

        <div className="dstat">
          <div className="db"><div className="l">LIFECYCLE</div>
            <div className="v">{cur?.status ?? '—'}{cur?.status === 'ACTIVE' ? ' (answering)' : ''}</div></div>
          <div className="db"><div className="l">CLAUSES</div>
            <div className="v">{cur?.clause_count ?? 0} total
              {job?.scope === 'DIFF' && job.changedClauses != null ? ` · ${job.changedClauses} changed` : ''}</div></div>
          <div className="db"><div className="l">{T('SEARCH ACCESS')}</div>
            <div className="v">{(d.access?.summary ?? '—').replace(/^Visible to:\s*/, '')}</div></div>
          {/* What this document has actually done, and what staff made of it.
              Counted across every revision, not just the one on show: an answer
              that quoted rev 1.0 is still this document being used.

              The votes show ALWAYS, including at zero. Hiding them on a document
              nobody has rated made the card mean different things on different
              documents — you could not tell "no votes" from "this card does not
              show votes". Zero is dimmed instead, so a real vote still stands
              out without the number ever going missing. */}
          <div className="db"><div className="l">ANSWERS</div>
            <div className="v">{d.usage.answers} cited
              <span className="votes">
                <span className={`up${d.usage.up ? ' on' : ''}`}
                  title="Staff marked an answer from this document helpful">👍 {d.usage.up}</span>
                <span className={`down${d.usage.down ? ' on' : ''}`}
                  title="Staff marked an answer from this document unhelpful">👎 {d.usage.down}</span>
              </span>
            </div></div>
          <div className="db"><div className="l">APPROVAL</div>
            <div className="v">{cur?.approval
              ? cur.approval.status
              : (doc.forces_approval ? 'Forced by document type' : 'Not required (Manager’s choice)')}</div></div>
        </div>

        {job && job.state !== 'INDEXED' ? (
          <div className="rule">
            <div className="rh"><div>
              <div className="rt">Index progress — {job.scope === 'DIFF' ? 'incremental (diff scope)' : 'full pipeline'}</div>
              <div className="rd">{job.scope === 'DIFF'
                ? `Only changed clauses are re-embedded: ${job.changedClauses} of ${job.totalClauses}. The current revision keeps answering until the atomic switch.`
                : 'The document is not searchable until the pipeline reaches INDEXED.'}</div>
            </div></div>
            <div className="rb" style={{ display: 'block' }}>
              <div className="pbar"><div className="fillp" style={{ width: `${job.progress}%` }} /></div>
              <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-mute)' }}>
                JOB #{job.id} · {job.stage ?? job.state} · {job.progress}%
              </div>
              <div className="stagerow">
                {STAGES.map((s) => {
                  // A job that reached VERIFYING / NEEDS_REVIEW / INDEXED has cleared
                  // `stage`, so "no current stage" means the pipeline stages are done —
                  // not that none of them ran.
                  const finished = ['VERIFYING', 'NEEDS_REVIEW', 'INDEXED'].includes(job.state);
                  const at = STAGES.indexOf(job.stage ?? '');
                  const me = STAGES.indexOf(s);
                  const cls = finished || (at > -1 && me < at) ? 'done' : (s === job.stage ? 'now' : 'todo');
                  return <span key={s} className={`stg ${cls}`}>
                    {cls === 'done' ? '✓ ' : cls === 'now' ? '◔ ' : ''}{s}</span>;
                })}
                {/* This panel renders only while the job is NOT indexed, so the
                    VERIFY pill can never be `done` here — it is in progress when
                    the pipeline is asking for review, and pending otherwise. */}
                <span className={`stg ${job.state === 'NEEDS_REVIEW' ? 'now' : 'todo'}`}>
                  {job.state === 'NEEDS_REVIEW' ? '◔ ' : ''}VERIFY
                </span>
              </div>
            </div>
          </div>
        ) : null}

        {flags.length && d.canManage && job ? (
          <div className="rule">
            <div className="rh"><div>
              <div className="rt">▲ Needs review — flagged parts only</div>
              <div className="rd">The pipeline finished but is not confident. It points at the exact pages, so you
                check those, not the whole document. Resolve the cause and the <b>system</b> re-verifies and flips
                the badge itself.</div>
            </div></div>
            <div className="rb" style={{ display: 'block' }}>
              {flags.map((f, i) => (
                <div key={i} className="flagbox">
                  <div className="fh">
                    {f.type}{f.pages ? ` · PAGES ${f.pages.join(', ')}` : ''}
                    {f.conf != null ? ` · MEAN CONFIDENCE ${(f.conf * 100).toFixed(0)}%` : ''}
                  </div>
                  {flagHits(f).map((x, k) => (
                    <div key={k} className="fx">
                      page {x.page} ({((x.conf ?? 0) * 100).toFixed(0)}%): &quot;{x.text}&quot;
                    </div>
                  ))}
                  {typeof f.detail === 'string' ? <div className="fx">{f.detail}</div> : null}
                </div>
              ))}
              <div className="formgrid" style={{ marginTop: 10 }}>
                <div className="ffield"><label>{T('CLAUSE TO CORRECT')}</label>
                  <input id="fixClause" value={fix.clauseNo} placeholder="e.g. Article 6"
                    onChange={(e) => setFix((v) => ({ ...v, clauseNo: e.target.value }))} /></div>
                <div className="ffield"><label>{T('CORRECTED TEXT')}</label>
                  <input id="fixText" value={fix.text} placeholder="Paste the correct clause text"
                    onChange={(e) => setFix((v) => ({ ...v, text: e.target.value }))} /></div>
              </div>
              <div className="savebar">
                <button className="btn ghost" id="okText" onClick={() => void act(
                  () => Api.reviewJob(job.id, {
                    action: 'confirm', ...(firstFlag ? { flagType: firstFlag.type } : {}),
                  }), 'text confirmed — the system re-verifies')}>✓ Text is correct</button>
                <button className="btn gold" id="fixIt" onClick={() => void act(
                  () => Api.reviewJob(job.id, {
                    action: 'correct',
                    ...(firstFlag ? { flagType: firstFlag.type } : {}),
                    clauseNo: fix.clauseNo, correctedText: fix.text,
                  }), 'clause corrected — re-verifying')}>✎ Correct the text</button>
                <span className="note">EVERY REVIEW ACTION IS AUDIT-LOGGED (WHO CONFIRMED WHICH PAGE, WHEN)</span>
              </div>
            </div>
          </div>
        ) : null}

        <div className="acclog revlist">
          <p className="sectionlbl">VERSION HISTORY — SUPERSEDE CHAIN</p>
          {d.revisions.map((r) => {
            const pill = r.status === 'ACTIVE'
              ? { background: 'var(--teal-soft)', color: 'var(--teal)' }
              : r.status === 'PENDING_APPROVAL'
                ? { background: 'var(--brass-soft)', color: 'var(--brass-dark)' }
                : {};
            return (
              <div key={r.id} className="qrow">
                <span className="qn">{r.revision}</span>
                <span className="grow">
                  <b>{r.status}</b> — eff. {r.effective_date ?? 'n/a'}
                  {r.change_summary ? ` · ${r.change_summary}` : ''}
                  {r.replaced_by_revision ? ` · replaced by Rev ${r.replaced_by_revision} · archive index` : ''}
                </span>
                <span className="accpill" style={{ marginLeft: 'auto', ...pill }}>{r.indexStatus.badge}</span>
                {r.status === 'DRAFT' && r.indexStatus.badge === 'INDEXED' && d.canManage ? (
                  <button className="btn ghost" data-pub={r.id}
                    style={{ padding: '4px 9px', fontSize: 11, marginLeft: 8 }}
                    onClick={() => void act(() => Api.publish(r.id), `Rev ${r.revision} published`)}>
                    Publish
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>

        {d.clauses.length ? (
          <div className="panel" style={{ marginTop: 16 }}>
            <div className="ph">{T('CLAUSES IN THE ACTIVE REVISION')}
              <span className="r">{d.clauses.length} LV3 UNITS{focusClause ? ` · SHOWING ${focusClause}` : ''}</span>
            </div>
            <table className="clausetbl">
              <thead><tr>
                <th style={{ width: '14%' }}>{T('CLAUSE')}</th><th style={{ width: '26%' }}>{T('HEADING')}</th>
                <th style={{ width: '8%' }}>{T('TOKENS')}</th><th>{T('EXCERPT')}</th>
              </tr></thead>
              <tbody>
                {d.clauses.map((c) => {
                  const cited = !!focusClause && c.clause_no === focusClause;
                  return cited ? (
                    <tr key={c.id} className="citedrow" id="citedrow" ref={citedRow}>
                      <td className="rev">{c.clause_no} <span className="citedtag">CITED</span></td>
                      <td>{c.heading ?? ''}</td>
                      <td className="rev">{c.token_count}</td>
                      <td><Highlight text={c.excerpt} question={focusQuestion} /></td>
                    </tr>
                  ) : (
                    <tr key={c.id}>
                      <td className="rev">{c.clause_no}</td>
                      <td>{c.heading ?? ''}</td>
                      <td className="rev">{c.token_count}</td>
                      <td><Highlight text={c.excerpt} question={focusQuestion} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        <div className="savebar" style={{ marginTop: 16 }}>
          {d.canManage ? (
            <button className="btn ghost" id="newRev"
              title="Opens the Upload form pre-filled for THIS document (doc code locked, next revision suggested). Keeps the version chain unbroken."
              onClick={() => nav.newRevision(documentId)}>⬆ New revision</button>
          ) : null}
          {can(user, 'DOC.ACCESS.VIEW') ? (
            <button className="btn ghost" id="goAcc" title="Decide who can find this document in search."
              onClick={() => nav.openAccess(documentId)}>Search access</button>
          ) : null}
          {d.canManage ? (
            <button className="btn ghost" id="retire"
              title="End of life WITHOUT replacement: archived, stops answering, staff get no current policy. Kept for audit — never deleted."
              onClick={() => setRetiring(true)}>Retire document</button>
          ) : null}
          <button className="btn ghost" id="back" onClick={nav.back}>{backLabel}</button>
        </div>
      </div>

      {retiring ? (
        <ConfirmModal
          title={`Retire “${doc.title}”?`}
          note="It stops answering questions and staff get “no current policy”. It is archived for audit, never deleted."
          submit="Retire document"
          onClose={() => setRetiring(false)}
          onSave={async () => {
            await Api.retire(documentId, 'retired from prototype UI');
            toast('Document retired', doc.doc_code);
            reload();
          }}
        />
      ) : null}

      {file != null ? (
        <FileViewer
          documentId={documentId}
          revisionId={file}
          question={focusQuestion}
          onClose={() => setFile(null)}
          onOpenClauses={() => setFile(null)}
        />
      ) : null}
    </>
  );
}
