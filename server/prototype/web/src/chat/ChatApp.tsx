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
import type { AskResponse, Citation, Conversation, DocumentDetail, ReferenceDoc, OlderVersion, ScopeChips } from '../types';
import { Login } from '../shell/Login';
import { useSession } from '../shell/useSession';
import { useSharedScope } from '../shell/scope';
import { cycleTheme, onThemeChange, readTheme, themeIcon, themeTitle } from '../shell/theme';
import { EMPTY, applyLang, onLangChange, readLang, translator } from '../shell/lang';
import type { Catalogue } from '../types';
import { FileViewer } from '../ui/FileViewer';
import { Highlight } from '../ui/Highlight';
import { FormModal } from '../ui/Modal';
import { ScopeWas } from '../ui/ScopeWas';
import { ToastHost, toast } from '../ui/Toasts';
import { AnswerBody } from './AnswerBody';

/* The QUESTIONS stay English on purpose. They are prompts against an English
 * corpus: translating them would put a question to the retriever that the
 * documents cannot answer, and a suggestion that reliably refuses is worse than
 * no suggestion. Only the category label above each one is translated. */
const SUGGEST: [string, string][] = [
  ['suggest.limits', 'What is the maximum cash advance on a credit card?'],
  ['suggest.deadlines', 'How quickly must a suspicious transaction be reported?'],
  ['suggest.entitlements', 'How many days of annual leave do I get?'],
  ['suggest.thresholds', 'Do I need documents for a remittance below USD 5,000?'],
];

/**
 * The assistant's mark: the letters AI.
 *
 * It was a four-point spark, which is a decoration — it said "assistant", not
 * "a model was called for this one". The tile now carries the two words the
 * reader is actually distinguishing between: AI against the cache bolt beside
 * it. Text rather than an asset so it inherits the tile colour through
 * currentColor, and so it stays legible at 28px on any display.
 */
function AiMark() {
  return <span className="ailbl" aria-hidden="true">AI</span>;
}

/**
 * The mark for an answer no model was asked for. A bolt rather than a second
 * spark: at 16px the two have to be told apart at a glance, and the bolt is
 * already the cache's glyph in the footer line.
 */
function CacheMark() {
  return (
    <svg className="aimark" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M13 2 6 13.5h4.5L9 22l9-11.5h-4.5L13 2Z" />
    </svg>
  );
}

/* Did a MODEL actually write this?
 *
 * The test is TOKENS, not `cacheHit`. A refusal raised because nothing was
 * retrievable never reaches the model either, so keying on the cache alone would
 * badge it as model-written. Tokens are the honest signal: a cache hit reports
 * zero (asserted in the suite), a pre-generation refusal reports zero, and both
 * a generated answer and the citation-enforcement refusal that DID cost a call
 * report more than zero. */
const usedModel = (r: AskResponse) => ((r.tokensIn || 0) + (r.tokensOut || 0)) > 0;

const MARK_TITLE = {
  model: 'A model wrote this answer from the retrieved clauses — it cost tokens.',
  cache: 'Served from the semantic cache: the same question in meaning was already answered for someone '
    + 'with the same permissions, so no model was called and no tokens were spent (§10.6).',
  refused: 'No model was called — nothing retrievable matched, so no answer was generated rather than '
    + 'guessed (BR-01).',
} as const;

/**
 * The tile beside an answer, which says whether a model was actually called:
 * teal spark for one that cost tokens, brass bolt for one served without a call.
 *
 * The footer already reports this in words, but a footer is read once and a tile
 * is scannable down the whole transcript — which is the question a cost-conscious
 * reader actually has.
 */
function BotIcon({ res }: { res: AskResponse | null; }) {
  /* No claim while the reply is still being written, and none for a request that
   * failed outright: "no model was called" would be a statement about an answer
   * that does not exist. */
  if (!res) return <span className="ic" role="img" aria-label="Assistant"><AiMark /></span>;
  if (usedModel(res)) {
    return (
      <span className="ic" role="img" aria-label="Written by a model" title={MARK_TITLE.model}>
        <AiMark />
      </span>
    );
  }
  const cached = !!res.cacheHit;
  return (
    <span className="ic nocall" role="img"
      aria-label={cached ? 'Served from the cache, no model call' : 'Refused without a model call'}
      title={cached ? MARK_TITLE.cache : MARK_TITLE.refused}>
      <CacheMark />
    </span>
  );
}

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
  /* Scope narrowing, same contract as the admin Ask screen: chips are generated
   * per user by /scope-chips, and an empty selection means "everything I may
   * see". It can only narrow, never widen, so no permission check rides on it. */
  const [chips, setChips] = useState<ScopeChips>({ departments: [], docTypes: [] });
  /* Shared with the Ask screen rather than held here, so the same question
   * cannot answer differently depending on which screen it was typed into. */
  const scope = useSharedScope(s.user?.id ?? 0, chips);
  const { deptIds, docTypeIds } = scope;
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [theme, setTheme] = useState(readTheme());
  const [lang, setLang] = useState(readLang());
  const [cat, setCat] = useState<Catalogue>(EMPTY);
  // `tr`, not `t`: this file already binds `t` to a Turn in turns.map(...).
  const tr = translator(cat);
  const [drawer, setDrawer] = useState<{ documentId: number; clauseNo?: string | null | undefined; question?: string | null | undefined } | null>(null);
  const [fileOpen, setFileOpen] = useState<{ documentId: number; revisionId: number; question?: string | null } | null>(null);

  /* null = closed. Two views in one popup rather than a modal: the profile is a
   * handful of read-only facts about the person already signed in, and a
   * full-screen overlay for that would cover the conversation they were
   * reading. */
  const [acct, setAcct] = useState<'root' | 'profile' | null>(null);
  /* Staff never see the admin workspace, so this menu is the ONLY place they
   * can change their password. It opens the SAME dialog the admin workspace
   * uses — theme.css carries it now, so there is one password form, not two
   * that drift. */
  const [pw, setPw] = useState(false);
  const acctRef = useRef<HTMLDivElement>(null);

  const streamRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => onThemeChange(setTheme), []);
  useEffect(() => onLangChange(setLang), []);

  /* Escape and a click anywhere else both close it. Without the outside-click a
   * menu opened by accident can only be dismissed by choosing something from
   * it, which is how people end up signing out when they meant to look. */
  useEffect(() => {
    if (!acct) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAcct(null); };
    const onClick = (e: MouseEvent) => {
      if (!acctRef.current?.contains(e.target as Node)) setAcct(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [acct]);

  /* The catalogue is fetched, not bundled, so both clients read the same one.
   * Failing to load it leaves every lookup returning its key — visible, which is
   * the point: a silently English screen would hide that the switch is broken. */
  useEffect(() => {
    Api.i18n(lang).then(setCat).catch(() => setCat(EMPTY));
  }, [lang]);

  const loadConvs = useCallback(() => {
    Api.conversations().then(setConvs).catch(() => setConvs([]));
  }, []);

  useEffect(() => { if (s.user) loadConvs(); }, [s.user, loadConvs]);

  useEffect(() => {
    if (!s.user) return;
    // A convenience, not a guarantee: if it fails the composer simply searches
    // everything the user is permitted to see.
    Api.chips().then(setChips).catch(() => { /* chips are a convenience */ });
  }, [s.user]);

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
      const r = await Api.ask({
        question: q,
        includeOld,
        deptIds: deptIds.length ? deptIds : null,
        docTypeIds: docTypeIds.length ? docTypeIds : null,
        conversationId: convId,
        newConversation: isNew,
      });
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
  }, [busy, convId, includeOld, deptIds, docTypeIds, loadConvs]);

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

  const clearScope = scope.clear;

  if (!s.ready) return <div className="lg"><div className="lgbox"><div className="tg">LOADING…</div></div></div>;
  if (!s.user) return <Login variant="chat" message={s.expired} onSignedIn={() => void s.refresh()} />;

  // Decided once on the server (rbac.js ADMIN_KEYS), not re-derived per client.
  const canAdmin = s.user.canAdmin;

  /* Chip ids resolve to names for the composer line, so a filter is never left
   * showing as a bare number the reader has to guess at. */
  const pick = (all: { id: number; name: string }[], ids: number[]) =>
    all.filter((c) => ids.includes(c.id)).map((c) => c.name);
  const scopeNames = [...pick(chips.departments, deptIds), ...pick(chips.docTypes, docTypeIds)];
  const narrowed = scopeNames.length > 0;

  const today = new Date().toISOString().slice(0, 10);
  const yest = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const week = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  /* Translated, like every other label in this client. These four were the only
     strings still hardcoded in English, so a Khmer or Korean reader got a rail
     of translated conversations under English date headings. */
  const bucket = (d: string) => (d === today ? tr('nav.today')
    : d === yest ? tr('nav.yesterday')
      : d >= week ? tr('nav.thisWeek') : tr('nav.earlier'));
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
            <button className="newchat" id="new" onClick={newChat}>{tr('nav.newChat')}</button>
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
          {chips.departments.length || chips.docTypes.length ? (
            <div className="scopefil" id="scope">
              <div className="ft">{tr('scope.title')} <span className="opt">{tr('scope.optional')}</span></div>
              <button
                className={`scopepill${narrowed ? '' : ' on'}`}
                title="Everything you are permitted to search. This is the default — the filters below only narrow it."
                onClick={clearScope}
              >
                {tr('scope.all')}
              </button>
              {chips.departments.map((d) => (
                <button
                  key={`d${d.id}`}
                  className={`scopepill dept${deptIds.includes(d.id) ? ' on' : ''}`}
                  data-d={d.id}
                  title={`${d.n} ${d.name} document${d.n === 1 ? '' : 's'} you may see. A department you cannot access never appears here.`}
                  onClick={() => scope.flipDept(d.id)}
                >
                  {d.name}
                </button>
              ))}
              {chips.docTypes.map((t) => (
                <button
                  key={`t${t.id}`}
                  className={`scopepill type${docTypeIds.includes(t.id) ? ' on' : ''}`}
                  data-t={t.id}
                  title={`Document type — ${t.n} within your permitted set.`}
                  onClick={() => scope.flipType(t.id)}
                >
                  {t.name}
                </button>
              ))}
            </div>
          ) : null}

          <div className="railfoot">
            <div className="acct" ref={acctRef}>
              {acct ? (
                <div className="acctmenu" role="menu">
                  {acct === 'root' ? (
                    <>
                      <div className="who">
                        <div className="n">{s.user.full_name}</div>
                        <div className="u">{s.user.username}</div>
                      </div>
                      <button className="acctitem" role="menuitem" onClick={() => setAcct('profile')}>
                        <span className="ic">👤</span>{tr('menu.profile')}
                      </button>
                      <button className="acctitem" role="menuitem" onClick={() => { setAcct(null); setPw(true); }}>
                        <span className="ic">🔑</span>{tr('menu.password')}
                      </button>
                      {canAdmin ? (
                        <button className="acctitem" role="menuitem" id="toAdmin"
                          onClick={() => { window.location.href = '/'; }}>
                          <span className="ic">⚙</span>{tr('nav.admin')}
                        </button>
                      ) : null}
                      <div className="acctsep" />
                      <button className="acctitem danger" role="menuitem" id="out"
                        onClick={() => { void s.signOut(); }}>
                        <span className="ic">⏏</span>{tr('nav.signOut')}
                      </button>
                    </>
                  ) : (
                    <>
                      <button className="acctback" onClick={() => setAcct('root')}>{tr('menu.back')}</button>
                      <div className="accthead">
                        <span className="av">{initials(s.user.full_name)}</span>
                        <span className="acctwho">
                          <span className="n">{s.user.full_name}</span>
                          <span className="u">{s.user.username}</span>
                        </span>
                      </div>
                      <div className="acctroles">
                        {s.user.roleLabels.map((r) => <span className="acctrole" key={r}>{r}</span>)}
                      </div>
                      <dl className="acctfacts">
                        {s.user.email ? <><dt>{tr('profile.email')}</dt><dd>{s.user.email}</dd></> : null}
                        <dt>{tr('profile.departments')}</dt>
                        <dd>{s.user.departments.length
                          ? s.user.departments.map((d) => (
                            <div key={d.id}>{d.name}{d.managed
                              ? <span className="mg"> · {tr('profile.manages')}</span> : null}</div>
                          ))
                          : tr('nav.noDepartment')}</dd>
                        {s.user.branch ? (
                          <><dt>{tr('profile.branch')}</dt>
                            <dd>{s.user.branch.code} {s.user.branch.name}</dd></>
                        ) : null}
                        <dt>{tr('profile.keys')}</dt><dd>{s.user.perms.length}</dd>
                      </dl>
                    </>
                  )}
                </div>
              ) : null}

              {pw ? (
                <FormModal
                  title={tr('menu.password')}
                  note={tr('pw.why')}
                  submit={tr('menu.password')}
                  onClose={() => setPw(false)}
                  fields={[
                    { k: 'currentPassword', label: tr('pw.current'), type: 'password' },
                    { k: 'newPassword', label: tr('pw.new'), type: 'password', hint: tr('pw.hint') },
                    { k: 'confirm', label: tr('pw.repeat'), type: 'password' },
                  ]}
                  onSave={async (v) => {
                    /* Checked here because the server never sees the confirmation
                       — it cannot tell a typo from a deliberate value. */
                    if (String(v.newPassword ?? '') !== String(v.confirm ?? '')) {
                      throw new Error(tr('pw.mismatch'));
                    }
                    await Api.changeOwnPassword(String(v.currentPassword ?? ''), String(v.newPassword ?? ''));
                    toast(tr('pw.done'), '');
                  }}
                />
              ) : null}

              <button className="acctbtn" aria-haspopup="menu" aria-expanded={acct !== null}
                onClick={() => setAcct(acct ? null : 'root')}>
                <span className="av">{initials(s.user.full_name)}</span>
                <span className="acctwho">
                  <span className="nm">{s.user.full_name}</span><br />
                  <span className="rl">{s.user.departments.map((d) => d.name).join(', ') || tr('nav.noDepartment')}</span>
                </span>
                <span className="cv">{acct ? '▾' : '▴'}</span>
              </button>
            </div>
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
              {includeOld ? tr('hdr.oldOn') : tr('hdr.oldOff')}
            </span>
            {cat.reviewed ? null : (
              <span className="langnote" title="These strings were written for the prototype and have not been reviewed by PPCBank.">
                DRAFT TRANSLATION
              </span>
            )}
            <span className="langbar" role="group" aria-label={tr('lang.title')}>
              {cat.langs.map((l) => (
                <button key={l.code} type="button" lang={l.code} title={l.name}
                  aria-pressed={l.code === cat.lang}
                  className={l.code === cat.lang ? 'on' : ''}
                  onClick={() => applyLang(l.code)}>
                  {l.label}
                </button>
              ))}
            </span>
            <button className="themebtn" id="themebtn" title={themeTitle(theme)}
              onClick={() => { const th = cycleTheme(); toast('Appearance', themeTitle(th)); }}>
              {themeIcon(theme)}
            </button>
          </div>

          <div className="stream" id="stream" ref={streamRef}>
            <div className="col" id="col">
              {turns.length === 0 ? (
                <div className="hello">
                  <h2>{tr('hello.title')}</h2>
                  <p>{s.user.departments.length ? tr('hello.subPermitted') : tr('hello.subAll')}</p>
                  <div className="sugg">
                    {SUGGEST.map(([k, q]) => (
                      <button key={q} data-q={q} onClick={() => void send(q)}>
                        <span className="k">{tr(k)}</span>{q}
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
            {narrowed ? (
              <div className="scopenow">
                SCOPE
                {scopeNames.map((n) => <span className="sv" key={n}>{n}</span>)}
                <button className="clr" onClick={clearScope}
                  title="Search everything you are permitted to see again.">{tr('scope.clear')}</button>
              </div>
            ) : null}
            <div className="compin">
              <textarea
                id="msg"
                ref={taRef}
                rows={1}
                value={draft}
                placeholder={tr('composer.placeholder')}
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
            <div className="foot">{tr('composer.foot')}</div>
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
        <div className="bot"><span className="ic" role="img" aria-label="Assistant"><AiMark /></span><div className="bd">
          <div className="norel"><b>SOMETHING WENT WRONG</b>{turn.error}</div>
        </div></div>
      </div>
    );
  }
  if (!r) {
    return (
      <div className="turn">{you}
        <div className="bot"><span className="ic" role="img" aria-label="Assistant"><AiMark /></span><div className="bd">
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
        <div className="bot"><BotIcon res={r} /><div className="bd">
          <div className="norel">
            <b>NO RELEVANT CLAUSE FOUND</b>
            {r.answer} Nothing in the policies you can see answers this, so no answer was invented.
            Try different wording, or ask the owning department.
            <ScopeWas scope={r.scope} />
          </div>
          {footer}
        </div></div>
      </div>
    );
  }

  return (
    <div className="turn">{you}
      <div className="bot"><BotIcon res={r} /><div className="bd">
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
        <button data-open={doc.documentId} onClick={() => onReadInApp(doc.documentId)}>VIEW</button>
        {doc.canDownload ? (
          <button data-file={`${doc.documentId}:${doc.revisionId}`}
            onClick={() => onOpenFile(doc.documentId, doc.revisionId)}>VIEW ORIGIN ATTACHES</button>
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
        <button data-open={old.documentId} onClick={() => onReadInApp(old.documentId)}>VIEW</button>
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
