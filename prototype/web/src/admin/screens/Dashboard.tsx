/**
 * Dashboard — the mockup's `.cards` KPI strip, two `.two` panel rows, the
 * `.bars` cost chart and the indexing queue.
 *
 * Two round trips: /dashboard for the counts, cost and evaluation record, /jobs
 * for the queue. They are separate routes because a Doc Manager holds
 * DASH.INDEXQUEUE.OWN without DASH.VIEW — they get the queue and nothing else,
 * and the server decides that, so this screen reads `reduced` rather than
 * inferring it from permission keys.
 */
import { useState } from 'react';
import { Api } from '../../api';
import type { DashboardResponse, JobRow, Principal, UsageStats } from '../../types';
import { can } from '../../shell/useSession';
import { ErrorBox, Loading, useAsync } from '../../ui/useAsync';
import { statClass } from './Library';
import { T } from '../../shell/adminI18n';

/* The golden-set card carries four numbers that decide whether a build ships,
 * and none of them explains itself. The meaning lives on the hover, next to the
 * number, rather than only in a document nobody opens while looking at it.
 * Full write-up: Golden_Set_Evaluation_Explained.md */
const EVAL_TIP = {
  card: 'The mystery-shopper exam (§8.5): a fixed list of questions whose correct clause is already known, '
    + 'asked again after every release or model change. The run bypasses the semantic cache and asks as the '
    + 'user each item names, so it measures retrieval and permissions rather than the cache.',
  top1: 'Of the golden questions, the share where the FIRST citation was the document and clause the '
    + 'question was written against. Correct but ranked second counts as a miss — a person reads the top '
    + 'answer. Items marked expect-refusal pass only if the system refused. Target ≥ 90% (AC-01).',
  clauses: 'Average clauses handed to the answer model, counted over answers only — a refusal cites '
    + 'nothing and is excluded from both sides. This is the cost and precision dial: if it climbs, the '
    + 'LV1 → LV2 → LV3 narrowing has stopped narrowing. Target ≤ 5 (AC-03). Reported, but it does not '
    + 'decide the verdict.',
  halluc: 'Citations pointing at no real indexed clause. Every citation is looked up again in the chunks '
    + 'table after the run — independently of the enforcement in answer.js that is supposed to make this '
    + 'impossible. Above zero means that enforcement is broken, which is worse than a low score. '
    + 'Target 0 (AC-05).',
  verdict: 'GO only when TOP-1 ≥ 90% AND fabricated citations = 0. Both, no partial credit, no override '
    + 'on this screen. Adding harder questions may lower the score — per §8.5 that is a better exam, '
    + 'not a bug.',
};

/* With the dollar sign. It was missing here but present in the other client, so
   the same figure read as "$0.8856" on one dashboard and a bare "0.8856" on the
   other — a cost panel that does not name its currency is not reporting a cost. */
const money = (n: number) => `$${Number(n || 0).toFixed(4)}`;
/* Token counts run to six figures, and a six-figure number in a 9px column is
   read as noise. Thousands and millions, with the exact figure on the hover. */
const tokens = (n: number): string => {
  const v = Number(n || 0);
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(v);
};
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
/** "2026-08" -> "August 2026". Blank stays blank rather than becoming "undefined". */
const monthLabel = (m: string): string => {
  const [y, mm] = String(m || '').split('-');
  return MONTH_NAMES[Number(mm) - 1] ? `${MONTH_NAMES[Number(mm) - 1]} ${y}` : String(m || '—');
};
const pct = (n: number) => `${(Number(n || 0) * 100).toFixed(1)}%`;

export function DashboardScreen({ user }: { user: Principal }) {
  const q = useAsync(async () => {
    const dash = await Api.dashboard();
    // A reduced dashboard still gets the queue; an outright 403 on /jobs must
    // leave the rest of the screen standing.
    const jobs = await Api.jobs().catch(() => [] as JobRow[]);
    return { dash, jobs };
  }, []);

  const [evalMsg, setEvalMsg] = useState('');
  const [cacheMsg, setCacheMsg] = useState('');

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="dashboard" />;
  const d: DashboardResponse = q.data.dash;
  const jobs = q.data.jobs;

  if (d.reduced) {
    return (
      <>
        <p className="askhint" style={{ marginBottom: 14 }}>{d.note}</p>
        <QueuePanel jobs={jobs} />
      </>
    );
  }

  // Non-reduced payloads always carry these; the optionality is the reduced case.
  const u = d.usage;
  const c = d.cache;
  const last = d.evalRuns?.[0];
  if (!u || !c) return <ErrorBox error="the dashboard payload is missing its usage or cache block" />;

  /* Chronological, oldest first, which is the direction a cost trend is read in.
     The API returns newest-first because that is what a LIMIT wants. */
  const months = [...(u.byMonth ?? [])].reverse();
  /* The bar is sized by QUESTIONS, not by cost, because questions are what the
     two colours divide: a cached answer costs nothing, so a gold COST segment
     would always be zero height and the split would say nothing. Cost stays on
     the label and in the table, where a figure belongs. */
  const maxAsked = Math.max(...months.map((x) => x.questions), 1);
  const monthTokens = (x: { tokensIn: number; tokensOut: number }) => (x.tokensIn || 0) + (x.tokensOut || 0);
  const modelAnswered = (x: UsageStats['byMonth'][number]) => Math.max(0, (x.questions || 0) - (x.hits || 0));
  const monthTip = (x: UsageStats['byMonth'][number]) =>
    `${monthLabel(x.month)} — ${x.questions} question(s): ${modelAnswered(x)} answered by a model, `
    + `${x.hits} served from cache · ${(x.tokensIn || 0).toLocaleString()} tokens in + `
    + `${(x.tokensOut || 0).toLocaleString()} out · ${money(x.cost)}`;
  const verdictOk = !!last && last.accuracy >= 0.9 && !last.fabricated;

  const runEval = async () => {
    setEvalMsg('RUNNING THE GOLDEN SET…');
    try {
      const out = await Api.runEval();
      setEvalMsg(`${out.passed}/${out.total} · ${pct(out.accuracy)} · ${out.verdict}`);
      window.setTimeout(q.reload, 1300);
    } catch (e) { setEvalMsg(e instanceof Error ? e.message : String(e)); }
  };

  const clearCache = async () => {
    try {
      const out = await Api.clearCache('cleared from dashboard');
      setCacheMsg(`${out.invalidated} INVALIDATED`);
      window.setTimeout(q.reload, 900);
    } catch (e) { setCacheMsg(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <>
      <div className="cards">
        <div className="kpi"><div className="kl">DOCUMENTS INDEXED</div>
          <div className="kv">{d.documents}</div>
          <div className="kd up">{d.activeRevisions} active revisions</div></div>
        <div className="kpi"><div className="kl">QUESTIONS ASKED</div>
          <div className="kv">{u.questions}</div>
          <div className="kd">{u.refusals} refusals · avg {u.avgLatencyMs}ms</div></div>
        <div className="kpi"><div className="kl">CACHE HIT RATE</div>
          <div className="kv">{pct(c.hitRate)}</div>
          <div className="kd up">{c.servedFromCache} of {c.totalQuestions} answers free</div></div>
        <div className="kpi"><div className="kl">TOKEN COST TOTAL</div>
          <div className="kv">{money(u.cost)}</div>
          <div className="kd dn">{money(u.costPerAnswer)} per answer</div></div>
      </div>

      <div className="two">
        <div className="panel">
          <div className="ph">{T('MONTHLY USAGE & COST')}
            <span className="r">GREEN = A MODEL WAS CALLED · GOLD = SERVED FROM CACHE, NO TOKENS</span>
          </div>
          <div className="bars">
            {months.length ? months.map((x) => (
              <div className="bar" key={x.month} title={monthTip(x)}>
                <div className="col"
                  style={{ height: `${Math.max(3, (x.questions / maxAsked) * 100)}%` }}>
                  {x.hits ? (
                    <div className="seg cache"
                      style={{ height: `${(x.hits / x.questions) * 100}%` }} />
                  ) : null}
                  {modelAnswered(x) ? (
                    <div className="seg ai"
                      style={{ height: `${(modelAnswered(x) / x.questions) * 100}%` }} />
                  ) : null}
                </div>
                <div className="bl">{x.month}<br />{money(x.cost)}</div>
              </div>
            )) : <div className="empty">{T('No questions logged yet.')}</div>}
          </div>
          {/* A two-colour chart nobody can decode is a one-colour chart. */}
          {months.length ? (
            <div className="barleg">
              <span><i className="ai" />AI · A MODEL WAS CALLED</span>
              <span><i className="cache" />CACHED · FREE</span>
            </div>
          ) : null}
          {/* The chart carries the shape; the table carries the figures. A bar tall
              enough to read is not a number anybody can put in a report. */}
          {months.length ? (
            <table className="fit">
              <thead><tr><th style={{ width: '28%' }}>{T('MONTH')}</th>
                <th style={{ width: '14%' }}>AI</th><th style={{ width: '17%' }}>{T('CACHED')}</th>
                <th style={{ width: '18%' }}>{T('TOKENS')}</th><th>{T('COST')}</th></tr></thead>
              <tbody>
                {[...months].reverse().map((x) => (
                  <tr key={x.month} title={monthTip(x)}>
                    <td className="mono"><b>{x.month}</b></td>
                    <td className="mono" style={{ color: 'var(--teal)' }}>{modelAnswered(x)}</td>
                    <td className="mono" style={{ color: 'var(--brass-dark)' }}>{x.hits}</td>
                    <td className="mono">{tokens(monthTokens(x))}</td>
                    <td className="mono">{money(x.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </div>

        <div className="panel">
          <div className="ph" title={EVAL_TIP.card}>{T('EVALUATION — GOLDEN SET ACCURACY')}
            <span className="r">{last ? `LAST RUN ${(last.started_at || '').slice(0, 10)}` : 'NEVER RUN'}</span>
          </div>
          {last ? (
            <>
              <div className="qrow help" title={EVAL_TIP.top1}><span className="qn">TOP-1</span>
                <b style={{ color: last.accuracy >= 0.9 ? 'var(--teal)' : 'var(--red)' }}>
                  {pct(last.accuracy)}</b>&nbsp;correct clause cited first (target ≥ 90%)</div>
              <div className="qrow help" title={EVAL_TIP.clauses}><span className="qn">CLAUSES</span>
                <b>{Number(last.avg_chunks || 0).toFixed(2)}</b>
                &nbsp;average per answer (AC-03 target ≤ 5)</div>
              <div className="qrow help" title={EVAL_TIP.halluc}><span className="qn">HALLUC.</span>
                <b style={{ color: last.fabricated ? 'var(--red)' : 'var(--teal)' }}>
                  {last.fabricated}</b>&nbsp;fabricated citations (target: 0)</div>
              <div className="qrow help" title={EVAL_TIP.verdict}><span className="qn">VERDICT</span>
                <b style={{ color: verdictOk ? 'var(--teal)' : 'var(--red)' }}>
                  {verdictOk ? 'GO' : 'NO-GO'}</b>
                &nbsp;— the exam is the go/no-go, not opinions</div>
            </>
          ) : <div className="empty">{T('No evaluation run yet.')}</div>}
          <div className="qrow">
            {can(user, 'DASH.EVAL.RUN') ? (
              <button className="btn ghost" id="runEval"
                style={{ padding: '5px 11px', fontSize: '11.5px' }}
                onClick={() => void runEval()}>{T('Run evaluation set')}</button>
            ) : (
              <span style={{ color: 'var(--ink-mute)', fontSize: '11.5px' }}>
                Running the exam requires DASH.EVAL.RUN
              </span>
            )}
            <span id="evalMsg" className="mono"
              style={{ fontSize: '9.5px', color: 'var(--ink-mute)', marginLeft: 10 }}>{evalMsg}</span>
          </div>
        </div>
      </div>

      <div className="two">
        <div className="panel">
          <div className="ph">{T('TOKEN COST PER DEPARTMENT')} <span className="r">WHO IS ASKING</span></div>
          {u.byDept.length ? u.byDept.map((r) => (
            <div className="qrow" key={r.dept}>
              <span className="qn">{(r.dept || '').slice(0, 8).toUpperCase()}</span>
              <span className="grow">{r.dept}</span>
              <span>{r.questions} q</span>
              <span style={{ marginLeft: 'auto', fontFamily: 'var(--mono)' }}>{money(r.cost)}</span>
            </div>
          )) : <div className="empty">{T('No questions yet.')}</div>}
        </div>

        <div className="panel">
          <div className="ph">{T('SEMANTIC CACHE')}
            <span className="r">THRESHOLD {c.similarityThreshold} · TTL {c.ttlDays}d</span></div>
          <div className="qrow"><span className="qn">LIVE</span>
            <span className="grow">{c.liveEntries} entries serving answers</span></div>
          <div className="qrow"><span className="qn">DEAD</span>
            <span className="grow">{c.invalidatedEntries} invalidated by publishes / access changes</span></div>
          <div className="qrow"><span className="qn">SAVED</span>
            <span className="grow">≈ {c.approxTokensAvoided} tokens never sent to a model</span></div>
          <div className="qrow"><span className="qn">INDEX</span>
            <span className="grow">{d.activeIndexClauses} active clauses ·
              {' '}{d.archiveIndexClauses} archived (BR-08)</span></div>
          {can(user, 'DASH.CACHE.CLEAR') ? (
            <div className="qrow">
              <button className="btn ghost" id="clearCache"
                style={{ padding: '5px 11px', fontSize: '11.5px' }}
                onClick={() => void clearCache()}>{T('Clear cache')}</button>
              <span id="cacheMsg" className="mono"
                style={{ fontSize: '9.5px', color: 'var(--ink-mute)', marginLeft: 10 }}>{cacheMsg}</span>
            </div>
          ) : null}
        </div>
      </div>

      {d.escalations?.length ? (
        <div className="panel">
          <div className="ph">{T('CLAUSE ESCALATIONS FROM 👎 FEEDBACK')}
            <span className="r">SEARCHERS REPORT · MANAGERS REVIEW</span></div>
          {d.escalations.map((e, i) => (
            <div className="qrow" key={i}>
              <span className="qn">{(e.created_at || '').slice(5, 10)}</span>
              <span className="grow">{e.target}</span>
              <span className="accpill" style={{ marginLeft: 'auto' }}>ESCALATED</span>
            </div>
          ))}
        </div>
      ) : null}

      <QueuePanel jobs={jobs} />
    </>
  );
}

function QueuePanel({ jobs }: { jobs: JobRow[] }) {
  const badge = (j: JobRow) => (j.state === 'INDEXED' ? '● DONE'
    : j.state === 'NEEDS_REVIEW' ? '▲ REVIEW'
      : j.state === 'FAILED' ? '✖ FAILED' : `◐ ${j.progress}%`);

  return (
    <div className="panel">
      <div className="ph">{T('INDEXING QUEUE')} <span className="r">INCREMENTAL — CHANGED SECTIONS ONLY</span></div>
      {jobs.length ? jobs.slice(0, 12).map((j) => (
        <div className="qrow" key={j.id}>
          <span className="qn">#{j.id}</span>
          <span className="grow">
            {j.docCode} {j.title} Rev {j.revision} —{' '}
            {j.scope === 'DIFF' && j.changedClauses != null
              ? `diff: ${j.changedClauses} of ${j.totalClauses} clauses re-embedded`
              : 'full pipeline'}
            {j.qualityFlags?.length
              ? ` · ${j.qualityFlags.map((f) => f.type
                + (f.pages ? ` pages ${f.pages.join(',')}` : '')).join('; ')}`
              : ''}
            {j.errorCode ? ` · ${j.errorCode}` : ''}
          </span>
          <span className={`stat ${statClass(j.state === 'NEEDS_REVIEW' ? 'NEEDS_REVIEW'
            : j.state === 'INDEXED' ? 'INDEXED' : 'PROCESSING')}`}
          style={{ marginLeft: 'auto' }}>{badge(j)}</span>
        </div>
      )) : <div className="empty">{T('No ingestion jobs.')}</div>}
    </div>
  );
}
