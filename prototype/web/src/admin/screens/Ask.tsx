/**
 * Ask — the core screen.
 *
 * The markup here is the approved mockup's, class for class: `.askwrap` >
 * `.askmain` (`.scopebar`, `.thread`, `.askbar`) beside `aside.hist`. The
 * history is a PERSISTENT sidebar, not a panel you toggle — it is how somebody
 * gets back to what they asked this morning, and the mockup puts it on screen
 * for that reason.
 *
 * Citation chips are woven INTO the prose where the answer refers to a clause,
 * because that is where a reader needs them. Anything the answer never
 * referenced is appended, so no cited source goes unshown.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Api } from '../../api';
import type {
  AnswerPayload, Citation, HistoryRow, Principal, ReferenceDoc, ScopeChips,
} from '../../types';
import { can } from '../../shell/useSession';
import { Highlight } from '../../ui/Highlight';
import { FileViewer } from '../../ui/FileViewer';
import { useSharedScope } from '../../shell/scope';
import { ScopeWas } from '../../ui/ScopeWas';
import { toast } from '../../ui/Toasts';
import type { Nav } from '../AdminApp';
import { T } from '../../shell/adminI18n';

const money = (n: number) => `$${Number(n || 0).toFixed(4)}`;
const hhmm = (ts: string) => (ts && ts.length >= 16 ? ts.slice(11, 16) : '');
const ASK_BACK = { screen: 'ask' as const, label: '← Back to answer' };

/** A reopened answer keeps the moment it was given (EC-16 / BR-12). */
interface Answer extends AnswerPayload { qaLogId: number; reopenedAt?: string }
type Item =
  | { role: 'q'; text: string }
  | { role: 'a'; res: Answer }
  | { role: 'wait' }
  | { role: 'err'; text: string };

export function AskScreen({ user, nav, includeOld, onIncludeOldOff }: {
  user: Principal;
  nav: Nav;
  includeOld: boolean;
  onIncludeOldOff: () => void;
}) {
  const [chips, setChips] = useState<ScopeChips>({ departments: [], docTypes: [] });
  /* Shared with the chat client rather than held here — see shell/scope.ts. */
  const scope = useSharedScope(user.id, chips);
  const { deptIds, docTypeIds } = scope;
  const [q, setQ] = useState('');
  const [thread, setThread] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);

  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [hq, setHq] = useState('');
  const [curHist, setCurHist] = useState<number | null>(null);

  const [file, setFile] = useState<{ documentId: number; revisionId: number } | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);

  const lastQuestion = [...thread].reverse().find((i) => i.role === 'q');
  const question = lastQuestion?.role === 'q' ? lastQuestion.text : null;

  useEffect(() => { Api.chips().then(setChips).catch(() => { /* chips are a convenience */ }); }, []);

  const loadHistory = useCallback((search?: string) => {
    if (!can(user, 'ASK.HISTORY.OWN')) return;
    Api.history(search).then(setHistory).catch(() => { /* best effort */ });
  }, [user]);
  useEffect(() => { loadHistory(); }, [loadHistory]);

  // The transcript scrolls; the input does not. Keep the newest turn in view.
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [thread]);


  const ask = useCallback(async (text: string) => {
    const asked = text.trim();
    if (!asked || busy) return;
    setBusy(true);
    setQ('');
    setCurHist(null);
    setThread((prev) => [...prev, { role: 'q', text: asked }, { role: 'wait' }]);
    try {
      const r = await Api.ask({
        question: asked,
        includeOld,
        deptIds: deptIds.length ? deptIds : null,
        docTypeIds: docTypeIds.length ? docTypeIds : null,
      });
      setThread((prev) => [...prev.slice(0, -1), { role: 'a', res: r }]);
      loadHistory(hq);
    } catch (e) {
      setThread((prev) => [...prev.slice(0, -1),
        { role: 'err', text: e instanceof Error ? e.message : String(e) }]);
    } finally {
      setBusy(false);
    }
  }, [busy, includeOld, deptIds, docTypeIds, hq, loadHistory]);

  /** Reopen a logged answer exactly as it was given — never re-run (BR-12). */
  const reopen = useCallback(async (id: number) => {
    try {
      const r = await Api.historyItem(id);
      setCurHist(id);
      setThread([
        { role: 'q', text: r.question },
        // /history/:id returns `id`; the renderer needs `qaLogId`, or the footer
        // reads "QA-undefined" and feedback posts an undefined id.
        { role: 'a', res: { ...r, qaLogId: r.id, reopenedAt: r.createdAt } },
      ]);
      if (r.banner) toast('Reopened', r.banner, 'warn');
    } catch (e) {
      toast('Cannot reopen', e instanceof Error ? e.message : String(e), 'err');
    }
  }, []);

  const allSel = !deptIds.length && !docTypeIds.length;

  return (
    <>
      <div className="askwrap">
        <div className="askmain">
          <div className="scopebar">
            <span className="lbl">SCOPE</span>
            <span className={`chip ${allSel ? 'sel' : ''}`} id="chipAll" role="button" tabIndex={0}
              title="Union of all departments whose documents YOU are permitted to search — generated from your access rules, different per user."
              onClick={scope.clear}
              onKeyDown={(e) => { if (e.key === 'Enter') scope.clear(); }}>
              All my departments
            </span>
            {chips.departments.map((d) => (
              <span key={`d${d.id}`} className={`chip dept ${deptIds.includes(d.id) ? 'sel' : ''}`}
                data-d={d.id} role="button" tabIndex={0}
                title={`Metadata filter: only ${d.name} documents you are permitted to see. Collections you cannot access never appear as chips.`}
                onClick={() => scope.flipDept(d.id)}
                onKeyDown={(e) => { if (e.key === 'Enter') scope.flipDept(d.id); }}>
                {d.name}
              </span>
            ))}
            {chips.docTypes.map((t) => (
              <span key={`t${t.id}`} className={`chip type ${docTypeIds.includes(t.id) ? 'sel' : ''}`}
                data-t={t.id} role="button" tabIndex={0}
                title="Metadata filter over document type, within your permitted set."
                onClick={() => scope.flipType(t.id)}
                onKeyDown={(e) => { if (e.key === 'Enter') scope.flipType(t.id); }}>
                {t.name}
              </span>
            ))}
            {includeOld ? (
              <span className="chip sel" id="chipOldMirror" role="button" tabIndex={0}
                title="Historical scope is on — click to turn it off. The switch also lives in the top bar."
                onClick={onIncludeOldOff}
                onKeyDown={(e) => { if (e.key === 'Enter') onIncludeOldOff(); }}>
                ⏱ OLD VERSIONS INCLUDED
              </span>
            ) : null}
          </div>

          <div className="thread" id="thread" ref={threadRef}>
            {thread.length ? thread.map((it, i) => {
              if (it.role === 'q') return <div className="q" key={i}>{it.text}</div>;
              if (it.role === 'wait') return <div className="loading" key={i}>THINKING…</div>;
              if (it.role === 'err') {
                return <div className="norel" key={i}><b>SOMETHING WENT WRONG</b>{it.text}</div>;
              }
              return (
                <AnswerCard
                  key={i}
                  idx={i}
                  res={it.res}
                  question={question}
                  nav={nav}
                  onOpenFile={(documentId, revisionId) => setFile({ documentId, revisionId })}
                />
              );
            }) : (
              <div className="empty">
                Ask a question below. Every answer cites the document and clause it came from —
                or says <b>no relevant clause found</b> rather than guessing.
              </div>
            )}
          </div>

          {/* Outside .thread on purpose: the transcript scrolls, the input stays. */}
          <div className="askbar">
            <div className="askrow">
              <input type="text" id="q" value={q}
                placeholder="Ask a question about policies or guidelines…"
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void ask(q); }} />
              <button id="askBtn" disabled={busy} onClick={() => void ask(q)}>
                {busy ? 'Asking…' : 'Ask'}
              </button>
            </div>
            <div className="askhint">
              ANSWERS ALWAYS CITE DOCUMENT + CLAUSE · REPEATED QUESTIONS SERVED FROM CACHE
            </div>
          </div>
        </div>

        {can(user, 'ASK.HISTORY.OWN') ? (
          <aside className="hist">
            <button className="newq" id="newq"
              onClick={() => { setThread([]); setCurHist(null); }}>＋ New question</button>
            <div className="hsearch">🔍 <input id="hq" value={hq} placeholder="Search my history…"
              onChange={(e) => { setHq(e.target.value); loadHistory(e.target.value); }} /></div>
            <div className="histlist" id="histList">
              {history.length ? <HistoryList rows={history} cur={curHist} onOpen={reopen} />
                : <div className="empty">{T('No questions yet.')}</div>}
              <div style={{ textAlign: 'center', marginTop: 4 }}>
                <span className="linkish">
                  {history.length} QUESTION{history.length === 1 ? '' : 'S'} IN MY HISTORY
                </span>
              </div>
            </div>
          </aside>
        ) : null}
      </div>

      {file ? (
        <FileViewer
          documentId={file.documentId}
          revisionId={file.revisionId}
          question={question}
          onClose={() => setFile(null)}
          onOpenClauses={(documentId, qq) => {
            setFile(null);
            nav.openDocument(documentId, { question: qq ?? null, from: ASK_BACK });
          }}
        />
      ) : null}
    </>
  );
}

/* --------------------------------------------------------- history sidebar */
function HistoryList({ rows, cur, onOpen }: {
  rows: HistoryRow[]; cur: number | null; onOpen: (id: number) => void;
}) {
  const out: ReactNode[] = [];
  let grp: string | null = null;
  for (const r of rows) {
    if (r.group !== grp) {
      grp = r.group;
      out.push(<div className="hgrp" key={`g${r.id}`}>{grp.toUpperCase()}</div>);
    }
    out.push(
      <div key={r.id} className={`hitem ${cur === r.id ? 'cur' : ''}`} data-h={r.id}
        role="button" tabIndex={0}
        onClick={() => onOpen(r.id)}
        onKeyDown={(e) => { if (e.key === 'Enter') onOpen(r.id); }}>
        <div className="hq">{r.question}</div>
        <div className="hm">
          {hhmm(r.createdAt)}{' '}
          {r.badges.map((b) => {
            if (b === 'NO_CLAUSE') return <span className="hs no" key={b}>⊘ NO CLAUSE</span>;
            if (b === 'CACHED') return <span className="hs cash" key={b}>⚡ CACHED</span>;
            if (b === 'SOURCE_REVISED_SINCE') {
              return <span className="hs rev" key={b}
                title={r.revisedSince.map((s) => `${s.docCode}: cited Rev ${s.citedRevision}`
                  + `, now Rev ${s.currentRevision ?? 'none'}`).join(' · ')}>SOURCE REVISED SINCE</span>;
            }
            return <span className="hs ok" key={b}>✓ ANSWERED</span>;
          })}
          {r.citationCount
            ? <span> {r.citationCount} source{r.citationCount === 1 ? '' : 's'}</span> : null}
        </div>
      </div>,
    );
  }
  return <>{out}</>;
}

/* ---------------------------------------------------------------- one answer */
function AnswerCard({ idx, res: r, question, nav, onOpenFile }: {
  idx: number;
  res: Answer;
  question: string | null;
  nav: Nav;
  onOpenFile: (documentId: number, revisionId: number) => void;
}) {
  const [oldOpen, setOldOpen] = useState(false);
  const [voted, setVoted] = useState<'UP' | 'DOWN' | null>(null);

  const openDoc = (documentId: number, clauseNo?: string | null) => nav.openDocument(documentId, {
    clauseNo: clauseNo ?? null, question, from: ASK_BACK,
  });

  const vote = async (v: 'UP' | 'DOWN') => {
    setVoted(v);
    try {
      const out = await Api.feedback(r.qaLogId, v);
      toast(v === 'UP' ? 'Marked helpful' : 'Marked not helpful',
        out.escalated?.length
          ? `${out.escalated.length} clause(s) escalated to the owning department`
          : 'Logged against this answer');
    } catch (e) {
      setVoted(null);
      toast('Feedback not recorded', e instanceof Error ? e.message : String(e), 'err');
    }
  };

  if (r.refused) {
    return (
      /* The scope is shown as its own line, not left inside the prose. "Broaden the
       * scope filter" used to print even when nothing was narrowed, and never said
       * WHICH filter was in force when something was — so a refusal caused by a
       * single selected department read as "this policy does not exist". */
      <div className="norel" data-idx={idx}>
        <b>NO RELEVANT CLAUSE FOUND</b>
        <Highlight text={r.answer} question={question} /> No answer was generated to avoid an
        uncited response.
        {r.scope ? null : ' Nothing you are permitted to see covers it — contact the owning Document Manager.'}
        <ScopeWas scope={r.scope} />
      </div>
    );
  }

  const older = r.olderVersions ?? [];
  const latency = Number(r.latencyMs) || 0;

  return (
    <div className="a" data-idx={idx}>
      <div className="ahead">
        <span className="dot" />
        <span className="t">
          {r.reopenedAt
            ? `REOPENED · AS ANSWERED ${r.reopenedAt}`
            : `ANSWER · ${r.citations.length} SOURCE${r.citations.length === 1 ? '' : 'S'} CITED`
              + (r.cacheHit ? ' · CACHED' : '')}
        </span>
        <span className="time">{latency >= 1000 ? `${(latency / 1000).toFixed(1)}s` : `${latency}ms`}</span>
      </div>

      <div className="body">
        <Prose res={r} idx={idx} question={question} onCite={openDoc} />
      </div>

      <div className="srcs">
        {r.citations.map((c, i) => (
          <div key={i} className="src" data-src={`${idx}:${i}`} role="button" tabIndex={0}
            title={`Open ${c.docCode} at ${c.clauseNo}`}
            onClick={() => openDoc(c.documentId, c.clauseNo)}
            onKeyDown={(e) => { if (e.key === 'Enter') openDoc(c.documentId, c.clauseNo); }}>
            <div className="st">
              {c.isOld ? <span className="oldtag">OLD VERSION</span> : null}{c.docTitle}
              <span className="cl">
                {c.docCode} · Rev {c.revision} · {c.clauseNo}
                {c.heading ? ` · ${c.heading}` : ''}
                {c.isOld && c.supersededDate ? ` · superseded ${c.supersededDate}` : ''}
              </span>
              <span className="opensrc">OPEN →</span>
            </div>
            <div className="sx">&ldquo;…<Highlight text={c.excerpt} question={question} />…&rdquo;</div>
            {c.isOld ? (
              <div className="repl">
                → REPLACED BY {c.replacedBy ?? 'A NEWER REVISION'} · SHOWN BECAUSE
                &quot;INCLUDE OLD VERSIONS&quot; IS ON
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {r.references.length ? (
        <div className="refwrap">
          <div className="refhead">
            REFERENCE DOCUMENTS — {r.references.length} SOURCE
            FILE{r.references.length === 1 ? '' : 'S'} BEHIND THIS ANSWER
          </div>
          {r.references.map((x) => (
            <RefRow key={`c${x.revisionId}`} doc={x} kind="cited"
              onOpenDoc={openDoc} onOpenFile={onOpenFile} />
          ))}
          {r.related.length ? (
            <>
              <div className="refhead sub">
                RELATED DOCUMENTS — {r.related.length} MORE IN YOUR PERMITTED SET MENTION THIS,
                NOT CITED IN THE ANSWER
              </div>
              {r.related.map((x) => (
                <RefRow key={`r${x.revisionId}`} doc={x} kind="related"
                  onOpenDoc={openDoc} onOpenFile={onOpenFile} />
              ))}
            </>
          ) : null}
        </div>
      ) : null}

      {older.length ? (
        <div className={`oldwrap${oldOpen ? ' open' : ''}`} data-old={idx}>
          <div className="oldhead" role="button" tabIndex={0}
            onClick={() => setOldOpen((v) => !v)}
            onKeyDown={(e) => { if (e.key === 'Enter') setOldOpen((v) => !v); }}>
            <span className="car">▶</span> OLDER VERSIONS — {older.length} SUPERSEDED
            MATCH{older.length > 1 ? 'ES' : ''} EXCLUDED FROM THIS ANSWER
          </div>
          <div className="oldbody">
            {older.map((c, i) => (
              <div key={i} className="oldsrc" data-old-src={`${idx}:${i}`} role="button" tabIndex={0}
                title={`Open ${c.docCode} version history`}
                onClick={() => openDoc(c.documentId, c.clauseNo)}
                onKeyDown={(e) => { if (e.key === 'Enter') openDoc(c.documentId, c.clauseNo); }}>
                <div className="st">
                  <span className="oldtag">OLD VERSION</span> {c.docTitle}
                  <span className="cl" style={{
                    fontFamily: 'var(--mono)', fontSize: 10,
                    color: 'var(--ink-mute)', fontWeight: 400,
                  }}>
                    Rev {c.revision} · {c.clauseNo} · superseded {c.supersededDate ?? '—'}
                  </span>
                </div>
                <div className="sx">&ldquo;…<Highlight text={c.excerpt} question={question} />…&rdquo;</div>
                <div className="repl">
                  → REPLACED BY {c.replacedBy ?? 'A NEWER REVISION'} · NOT USED IN ANSWERS UNLESS
                  &quot;INCLUDE OLD VERSIONS&quot; IS ON
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <Trace res={r} />

      <div className="afoot">
        <span className={`fb${voted === 'UP' ? ' on' : ''}`} data-fb={`${idx}:UP`}
          role="button" tabIndex={0}
          onClick={() => void vote('UP')}
          onKeyDown={(e) => { if (e.key === 'Enter') void vote('UP'); }}>👍 Helpful</span>
        <span className={`fb${voted === 'DOWN' ? ' on' : ''}`} data-fb={`${idx}:DOWN`}
          role="button" tabIndex={0}
          onClick={() => void vote('DOWN')}
          onKeyDown={(e) => { if (e.key === 'Enter') void vote('DOWN'); }}>👎 Not helpful</span>
        <span className="cached">
          LOGGED · QA-{String(r.qaLogId).padStart(6, '0')}{r.cacheHit ? ' · ⚡ CACHED' : ''}
        </span>
      </div>
    </div>
  );
}

/**
 * The answer prose with its citation chips woven in.
 *
 * The text is split into React nodes rather than assembled as an HTML string, so
 * model output can never be interpreted as markup. A marker with no matching
 * citation is left as written rather than silently deleted — BR-01 validates
 * citations server-side, so a leftover marker is information, not noise.
 */
const CITE_RE = /\s*\(see \[(\d+)\]\)|\s*\[(\d+)\]/g;

function Prose({ res: r, idx, question, onCite }: {
  res: Answer;
  idx: number;
  question: string | null;
  onCite: (documentId: number, clauseNo: string) => void;
}) {
  const chip = (c: Citation, i: number, key: string) => (
    <span className="cite" data-cite={`${idx}:${i}`} key={key} role="button" tabIndex={0}
      title="Open source clause"
      onClick={() => onCite(c.documentId, c.clauseNo)}
      onKeyDown={(e) => { if (e.key === 'Enter') onCite(c.documentId, c.clauseNo); }}>
      📄 {c.docTitle} · {c.clauseNo}
    </span>
  );

  const nodes: ReactNode[] = [];
  const used = new Set<number>();
  let last = 0;
  let key = 0;
  let m: RegExpExecArray | null;
  CITE_RE.lastIndex = 0;
  while ((m = CITE_RE.exec(r.answer)) !== null) {
    const i = Number(m[1] ?? m[2]) - 1;
    const c = r.citations[i];
    if (m.index > last) {
      nodes.push(<Highlight key={`t${key++}`}
        text={r.answer.slice(last, m.index)} question={question} />);
    }
    if (c) { used.add(i); nodes.push(' ', chip(c, i, `c${key++}`)); }
    else { nodes.push(m[0]); }
    last = m.index + m[0].length;
  }
  if (last < r.answer.length) {
    nodes.push(<Highlight key={`t${key++}`} text={r.answer.slice(last)} question={question} />);
  }

  const trailing = r.citations
    .map((c, i) => (used.has(i) ? null : chip(c, i, `x${i}`)))
    .filter(Boolean);

  return <>{nodes}{trailing.length ? ' ' : null}{trailing}</>;
}

/** The LV1→LV2→LV3 narrowing strip, or the cache hit that replaced it. */
function Trace({ res: r }: { res: Answer }) {
  const t = r.trace;
  if (r.cacheHit) {
    return (
      <div className="trace">
        <span className="tl">RETRIEVAL</span>
        <span className="step"><span className="bx">
          ⚡ SEMANTIC CACHE HIT · similarity <b>{t.cache?.similarity ?? r.cacheSimilarity}</b>
        </span></span>
        <span className="arw">→</span>
        <span className="step"><span className="bx">NO MODEL CALL · answer replayed</span></span>
        <span className="cost">0 tokens · $0</span>
      </div>
    );
  }
  const sent = t.lv3?.sent ?? 0;
  return (
    <div className="trace">
      <span className="tl">RETRIEVAL</span>
      <span className="step"><span className="bx">
        <span className="lv">LV1</span>{t.lv1?.in ?? '—'} docs → <b>{t.lv1?.out ?? '—'}</b>
      </span></span>
      <span className="arw">→</span>
      <span className="step"><span className="bx">
        <span className="lv">LV2</span>{t.lv2?.in ?? '—'} chapters → <b>{t.lv2?.out ?? '—'}</b>
      </span></span>
      <span className="arw">→</span>
      <span className="step"><span className="bx">
        <span className="lv">LV3</span>rerank {t.lv3?.candidates ?? '—'} →
        {' '}<b>{sent} clause{sent === 1 ? '' : 's'}</b>
      </span></span>
      <span className="cost">
        {(r.tokensIn + r.tokensOut) || t.promptTokens || 0} tokens · {money(r.cost)}
      </span>
    </div>
  );
}

/** B2: the documents behind the answer, with their source files. */
function RefRow({ doc, kind, onOpenDoc, onOpenFile }: {
  doc: ReferenceDoc;
  kind: 'cited' | 'related';
  onOpenDoc: (id: number) => void;
  onOpenFile: (documentId: number, revisionId: number) => void;
}) {
  return (
    <div className={`ref ${kind}`}>
      <div className="rf1">
        <span className="rfdoc">{doc.title}</span>
        <span className="rfcode">{doc.docCode} · Rev {doc.revision}{doc.isOld ? ' · OLD' : ''}</span>
        <span className="rffile">
          {doc.file ? `${doc.file.kind}${doc.file.size ? ` · ${doc.file.size}` : ''}` : 'no file'}
        </span>
      </div>
      <div className="rf2">
        {doc.deptName} · {doc.docTypeName} · effective {doc.effectiveDate ?? 'n/a'} ·
        {' '}{doc.clauseCount} clauses
        {kind === 'cited'
          ? ` · cited: ${(doc.citedClauses ?? []).join(', ')}`
          : doc.matchedClause ? ` · also mentions it in ${doc.matchedClause}` : ''}
      </div>
      <div className="rf3">
        {doc.canDownload ? (
          <button className="btn ghost" data-reffile={`${doc.documentId}:${doc.revisionId}`}
            onClick={() => onOpenFile(doc.documentId, doc.revisionId)}>⬇ View origin attaches</button>
        ) : (
          <span className="rfno" title={doc.downloadNote ?? ''}>
            ⃠ {doc.downloadNote ?? 'not downloadable'}
          </span>
        )}
        <button className="btn ghost" data-refdoc={doc.documentId}
          onClick={() => onOpenDoc(doc.documentId)}>Open document</button>
      </div>
    </div>
  );
}
