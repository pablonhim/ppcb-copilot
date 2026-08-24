/**
 * The staff Policy Assistant.
 *
 * Exposes exactly the staff surface of the spec: ASK.*, DOC.VIEW/DOC.DOWNLOAD
 * for sources. No document management, no administration. The guarantees are
 * unchanged because they live server-side: every answer is citation-enforced,
 * permission pre-filtered, and logged.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Api } from '../api';
import type { AskResponse, Citation, Conversation, DocumentDetail, ReferenceDoc, OlderVersion } from '../types';
import { Login } from '../shell/Login';
import { useSession } from '../shell/useSession';
import { cycleTheme, onThemeChange, readTheme, themeIcon, themeTitle } from '../shell/theme';
import { FileViewer } from '../ui/FileViewer';
import { Highlight } from '../ui/Highlight';
import { ToastHost, toast } from '../ui/Toasts';
import { AnswerBody } from './AnswerBody';

const SUGGEST: [string, string][] = [
  ['LIMITS', 'What is the maximum cash advance on a credit card?'],
  ['DEADLINES', 'How quickly must a suspicious transaction be reported?'],
  ['ENTITLEMENTS', 'How many days of annual leave do I get?'],
  ['THRESHOLDS', 'Do I need documents for a remittance below USD 5,000?'],
];

interface Turn { q: string; res: AskResponse | null; error?: string; open: boolean }

const money = (n: number) => `$${Number(n || 0).toFixed(4)}`;
const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

export function ChatApp() {
  const s = useSession();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [convId, setConvId] = useState<number | null>(null);
  const [title, setTitle] = useState('New chat');
  const [includeOld, setIncludeOld] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [theme, setTheme] = useState(readTheme());
  const [drawer, setDrawer] = useState<{ documentId: number; clauseNo?: string | null | undefined; question?: string | null | undefined } | null>(null);
  const [fileOpen, setFileOpen] = useState<{ documentId: number; revisionId: number; question?: string | null } | null>(null);

  const streamRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => onThemeChange(setTheme), []);

  const loadConvs = useCallback(() => {
    Api.conversations().then(setConvs).catch(() => setConvs([]));
  }, []);

  useEffect(() => { if (s.user) loadConvs(); }, [s.user, loadConvs]);

  // Keep the newest turn in view as answers stream in.
  useEffect(() => {
    const el = streamRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns]);

  const send = useCallback(async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setDraft('');
    const isNew = convId === null;
    setTurns((prev) => [...prev, { q, res: null, open: false }]);
    try {
      const r = await Api.ask({ question: q, includeOld, conversationId: convId, newConversation: isNew });
      setTurns((prev) => prev.map((t, i) => (i === prev.length - 1 ? { ...t, res: r } : t)));
      if (r.conversationId && r.conversationId !== convId) {
        setConvId(r.conversationId);
        if (isNew) setTitle(q.length > 58 ? `${q.slice(0, 55)}…` : q);
      }
      loadConvs();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setTurns((prev) => prev.map((t, i) => (i === prev.length - 1 ? { ...t, error: msg } : t)));
    } finally {
      setBusy(false);
      taRef.current?.focus();
    }
  }, [busy, convId, includeOld, loadConvs]);

  const openConv = useCallback(async (id: number) => {
    try {
      // The route returns { conversation, messages } — each message IS the
      // answer payload with its question on it, not a { question, res } pair.
      const c = await Api.conversation(id);
      setConvId(c.conversation.id);
      setTitle(c.conversation.title);
      setTurns(c.messages.map((m) => ({ q: m.question, res: m, open: false })));
    } catch (e) {
      toast('Cannot open', e instanceof Error ? e.message : String(e), 'err');
    }
  }, []);

  const newChat = () => { setConvId(null); setTurns([]); setTitle('New chat'); taRef.current?.focus(); };

  if (!s.ready) return <div className="lg"><div className="lgbox"><div className="tg">LOADING…</div></div></div>;
  if (!s.user) return <Login variant="chat" onSignedIn={() => void s.refresh()} />;

  const canAdmin = ['DOC.UPLOAD', 'DOC.REVISE', 'APPROVAL.DECIDE', 'AUDIT.VIEW', 'DASH.VIEW', 'ADMIN.USERS']
    .some((k) => s.user!.perms.includes(k));

  const today = new Date().toISOString().slice(0, 10);
  const yest = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const week = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const bucket = (d: string) => (d === today ? 'TODAY' : d === yest ? 'YESTERDAY' : d >= week ? 'THIS WEEK' : 'EARLIER');
  let lastBucket = '';

  return (
    <>
      <div className="wrap">
        <aside className="rail">
          <div className="top">
            <div className="brand">
              <span className="bi mark">
                <img src="/brand/ppcbank-mark.svg" alt="" width={28} height={28} />
              </span>
              <span className="bt">PPCBank<br />Assistant</span>
            </div>
            <button className="newchat" id="new" onClick={newChat}>＋ New chat</button>
          </div>
          <div className="convs" id="convs">
            {convs.map((c) => {
              const b = bucket((c.created_at ?? '').slice(0, 10));
              const head = b !== lastBucket ? b : null;
              lastBucket = b;
              return (
                // .conv and .grp, not .cv/.cg — those are the class names
                // chat.css styles, and the stylesheet is shared with the
                // dependency-free client.
                <div key={c.id}>
                  {head ? <div className="grp">{head}</div> : null}
                  <button className={`conv${c.id === convId ? ' on' : ''}`} data-c={c.id}
                    title={c.title} onClick={() => void openConv(c.id)}>
                    {c.title}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="railfoot">
            <div className="me">
              <span className="av">{initials(s.user.full_name)}</span>
              <span>
                <span className="nm">{s.user.full_name}</span><br />
                <span className="rl">{s.user.departments.map((d) => d.name).join(', ') || 'no department'}</span>
              </span>
            </div>
            {canAdmin ? (
              <button className="lnk" id="toAdmin" onClick={() => { window.location.href = '/'; }}>
                ⚙ Open admin workspace →
              </button>
            ) : null}
            <button className="lnk" id="out" onClick={() => { void s.signOut(); }}>⏏ Sign out</button>
          </div>
        </aside>

        <main className="main">
          <div className="hdr">
            <span className="ttl" id="ttl">{title}</span>
            <span className="sp" />
            <span
              className={`tog${includeOld ? ' on' : ''}`}
              id="old"
              role="button"
              tabIndex={0}
              title={includeOld
                ? 'ON — superseded clauses may be quoted, each labelled with the date it was replaced.'
                : 'OFF — only current policy answers. Turn on for historical questions.'}
              onClick={() => setIncludeOld((v) => !v)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIncludeOld((v) => !v); } }}
            >
              ⏱ OLD VERSIONS: {includeOld ? 'ON' : 'OFF'}
            </span>
            <button className="themebtn" id="themebtn" title={themeTitle(theme)}
              onClick={() => { const t = cycleTheme(); toast('Appearance', themeTitle(t)); }}>
              {themeIcon(theme)}
            </button>
          </div>

          <div className="stream" id="stream" ref={streamRef}>
            <div className="col" id="col">
              {turns.length === 0 ? (
                <div className="hello">
                  <h2>How can I help with policy today?</h2>
                  <p>
                    I answer only from the {s.user.departments.length
                      ? 'documents you are permitted to see' : 'policy library'} — and I quote the clause every time.
                  </p>
                  <div className="sugg">
                    {SUGGEST.map(([k, q]) => (
                      <button key={q} data-q={q} onClick={() => void send(q)}>
                        <span className="k">{k}</span>{q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : turns.map((t, i) => (
                <TurnView
                  key={i}
                  turn={t}
                  onToggleSources={() => setTurns((prev) =>
                    prev.map((x, j) => (j === i ? { ...x, open: !x.open } : x)))}
                  onCite={(c) => setDrawer({ documentId: c.documentId, clauseNo: c.clauseNo, question: t.q })}
                  onReadInApp={(documentId) => setDrawer({ documentId, question: t.q })}
                  onOpenFile={(documentId, revisionId) => setFileOpen({ documentId, revisionId, question: t.q })}
                />
              ))}
            </div>
          </div>

          <div className="comp">
            <div className="compin">
              <textarea
                id="msg"
                ref={taRef}
                rows={1}
                value={draft}
                placeholder="Ask about a policy, limit, deadline or procedure…"
                onChange={(e) => {
                  setDraft(e.target.value);
                  const el = e.target;
                  el.style.height = 'auto';
                  el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(draft); }
                }}
              />
              <button className="send" id="send" title="Send" disabled={busy} onClick={() => void send(draft)}>↑</button>
            </div>
            <div className="foot">
              EVERY ANSWER QUOTES ITS SOURCE CLAUSE · IF NOTHING APPLIES IT SAYS SO · YOUR QUESTIONS ARE LOGGED
            </div>
          </div>
        </main>
      </div>

      {drawer ? (
        <DocumentDrawer
          documentId={drawer.documentId}
          clauseNo={drawer.clauseNo ?? null}
          question={drawer.question ?? null}
          onClose={() => setDrawer(null)}
        />
      ) : null}

      {fileOpen ? (
        <FileViewer
          documentId={fileOpen.documentId}
          revisionId={fileOpen.revisionId}
          question={fileOpen.question ?? null}
          onClose={() => setFileOpen(null)}
          onOpenClauses={(documentId, question) => setDrawer({ documentId, question })}
        />
      ) : null}

      <ToastHost />
    </>
  );
}

/* ------------------------------------------------------------------ one turn */
function TurnView({ turn, onToggleSources, onCite, onReadInApp, onOpenFile }: {
  turn: Turn;
  onToggleSources: () => void;
  onCite: (c: Citation) => void;
  onReadInApp: (documentId: number) => void;
  onOpenFile: (documentId: number, revisionId: number) => void;
}) {
  const [meta, setMeta] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const r = turn.res;

  const you = <div className="you"><div className="b">{turn.q}</div></div>;

  if (turn.error) {
    return (
      <div className="turn">{you}
        <div className="bot"><span className="ic">◆</span><div className="bd">
          <div className="norel"><b>SOMETHING WENT WRONG</b>{turn.error}</div>
        </div></div>
      </div>
    );
  }
  if (!r) {
    return (
      <div className="turn">{you}
        <div className="bot"><span className="ic">◆</span><div className="bd">
          <div className="typing"><i /><i /><i /></div>
        </div></div>
      </div>
    );
  }

  const docs = [...(r.references ?? []), ...(r.olderVersions ?? [])];
  const nRefs = (r.references ?? []).length;

  const vote = async (v: 'UP' | 'DOWN') => {
    if (!r.qaLogId) return;
    try {
      const out = await Api.feedback(r.qaLogId, v,
        v === 'DOWN' ? (window.prompt('What was wrong? (optional)') ?? null) : null);
      setMeta(out.escalated?.length
        ? 'THANKS — FLAGGED TO THE DOCUMENT OWNER' : 'THANKS FOR THE FEEDBACK');
    } catch { /* feedback is best-effort; never block the reader on it */ }
  };

  const copy = async () => {
    const cites = (r.citations ?? []).map((c) => `${c.docCode} ${c.clauseNo}`).join('; ');
    try {
      await navigator.clipboard.writeText(`${r.answer}\n\nSource: ${cites}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch { /* clipboard unavailable */ }
  };

  const footer = (
    <div className="srcbar">
      {docs.length ? (
        <button className="srcbtn" onClick={onToggleSources}>
          {nRefs ? `${nRefs} source${nRefs === 1 ? '' : 's'}` : 'sources'} {turn.open ? '▴' : '▾'}
        </button>
      ) : null}
      <button className="act" title="Helpful" onClick={() => void vote('UP')}>👍</button>
      <button className="act" title="Not helpful" onClick={() => void vote('DOWN')}>👎</button>
      <button className="act" title="Copy answer" onClick={() => void copy()}>{copied ? '✓' : '⧉'}</button>
      <span className="meta">
        {meta ?? (r.cacheHit
          ? '⚡ instant · no AI call'
          : `${(r.tokensIn ?? 0) + (r.tokensOut ?? 0)} tokens · ${money(r.cost)}`)}
        {r.followUp ? ' · follow-up' : ''}
      </span>
    </div>
  );

  if (r.refused) {
    return (
      <div className="turn">{you}
        <div className="bot"><span className="ic">◆</span><div className="bd">
          <div className="norel">
            <b>NO RELEVANT CLAUSE FOUND</b>
            {r.answer} Nothing in the policies you can see answers this, so no answer was invented.
            Try different wording, or ask the owning department.
          </div>
          {footer}
        </div></div>
      </div>
    );
  }

  return (
    <div className="turn">{you}
      <div className="bot"><span className="ic">◆</span><div className="bd">
        <AnswerBody res={r} onCite={onCite} />
        {footer}
        <div className={`srcs${turn.open ? ' open' : ''}`}>
          {(r.references ?? []).map((x) => (
            <DocCard key={`r${x.revisionId}`} doc={x} onReadInApp={onReadInApp} onOpenFile={onOpenFile} />
          ))}
          {(r.olderVersions ?? []).map((x, i) => (
            <OldCard key={`o${i}`} old={x} onReadInApp={onReadInApp} />
          ))}
        </div>
      </div></div>
    </div>
  );
}

function DocCard({ doc, onReadInApp, onOpenFile }: {
  doc: ReferenceDoc;
  onReadInApp: (documentId: number) => void;
  onOpenFile: (documentId: number, revisionId: number) => void;
}) {
  return (
    <div className="doc">
      <div className="dt">{doc.title}
        <span className="cl">
          {doc.docCode} · Rev {doc.revision}
          {doc.file ? ` · ${doc.file.kind}${doc.file.size ? ` ${doc.file.size}` : ''}` : ''}
        </span>
      </div>
      <div className="qx">
        {doc.deptName} · {doc.docTypeName} · effective {doc.effectiveDate ?? 'n/a'}
        {doc.citedClauses?.length ? ` · quoted: ${doc.citedClauses.join(', ')}` : ''}
      </div>
      <div className="lk">
        <button data-open={doc.documentId} onClick={() => onReadInApp(doc.documentId)}>READ IN APP</button>
        {doc.canDownload ? (
          <button data-file={`${doc.documentId}:${doc.revisionId}`}
            onClick={() => onOpenFile(doc.documentId, doc.revisionId)}>OPEN FILE</button>
        ) : (
          <span className="nofile">{doc.downloadNote ?? 'no file'}</span>
        )}
      </div>
    </div>
  );
}

function OldCard({ old, onReadInApp }: { old: OlderVersion; onReadInApp: (id: number) => void }) {
  return (
    <div className="doc old">
      <div className="dt"><span className="oldtag">OLD VERSION</span> {old.docTitle}
        <span className="cl">Rev {old.revision} · {old.clauseNo} · superseded {old.supersededDate ?? '—'}</span>
      </div>
      <div className="qx">“…{old.excerpt}…”</div>
      <div className="lk">
        <button data-open={old.documentId} onClick={() => onReadInApp(old.documentId)}>READ IN APP</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- drawer */
function DocumentDrawer({ documentId, clauseNo, question, onClose }: {
  documentId: number;
  clauseNo: string | null;
  question: string | null;
  onClose: () => void;
}) {
  const [d, setD] = useState<DocumentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hitRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    Api.document(documentId)
      .then((x) => { if (live) setD(x); })
      .catch((e) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [documentId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Bring the cited clause into view once it has rendered.
  useEffect(() => { hitRef.current?.scrollIntoView({ block: 'center' }); }, [d]);

  const cur = d?.revisions.find((r) => r.status === 'ACTIVE') ?? d?.revisions[0];

  return (
    <div className="drawer open" id="drawer" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dpane">
        <div className="dhead">
          <span className="t" id="dt">{d?.document.title ?? 'Document'}</span>
          <button id="dclose" onClick={onClose}>Close</button>
        </div>
        <div className="dbody" id="db">
          {error ? <div className="norel"><b>CANNOT OPEN</b>{error}</div> : null}
          {!d && !error ? <div className="dmeta">LOADING…</div> : null}
          {d ? (
            <>
              <div className="dmeta">
                {d.document.doc_code} · REV {cur?.revision ?? '—'} · {d.document.dept_name.toUpperCase()}
                {' · '}{d.document.doc_type_name.toUpperCase()} · EFFECTIVE {cur?.effective_date ?? 'N/A'}
                {' · '}{d.clauses.length} CLAUSES
              </div>
              {d.clauses.map((c) => {
                const hit = !!clauseNo && c.clause_no === clauseNo;
                return (
                  <div key={c.id} className={`cls${hit ? ' hit' : ''}`} {...(hit ? { ref: hitRef, id: 'hit' } : {})}>
                    <div className="n">{c.clause_no}</div>
                    {c.heading ? <div className="h"><Highlight text={c.heading} question={question} /></div> : null}
                    <div className="x"><Highlight text={c.excerpt} question={question} /></div>
                  </div>
                );
              })}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
