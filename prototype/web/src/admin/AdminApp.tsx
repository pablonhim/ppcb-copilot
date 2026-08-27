/**
 * The admin workspace shell: sidebar, topbar, screen dispatch.
 *
 * Screens are state, not URL routes — deliberately, and the same as the
 * dependency-free client. Adding a router would change browser-back behaviour
 * on an internal tool that has none today, and would be a behaviour change
 * dressed up as a migration. The trade-off is that a screen is not
 * deep-linkable; the ⌘K palette covers navigation instead.
 */
import { useCallback, useEffect, useState } from 'react';
import { Api } from '../api';
import type { Principal } from '../types';
import { Login } from '../shell/Login';
import { can, useSession } from '../shell/useSession';
import { cycleTheme, onThemeChange, readTheme, themeIcon, themeTitle } from '../shell/theme';
import { T, adminLangs, loadAdminLang, readSigninLang, writeSigninLang } from '../shell/adminI18n';
import { ToastHost, toast } from '../ui/Toasts';
import { AccountMenu } from './AccountMenu';
import { CommandPalette } from './CommandPalette';
import { AskScreen } from './screens/Ask';
import { LibraryScreen } from './screens/Library';
import { DocumentScreen } from './screens/DocumentDetail';
import { AccessScreen } from './screens/Access';
import { UploadScreen } from './screens/Upload';
import { ApprovalsScreen } from './screens/Approvals';
import { DashboardScreen } from './screens/Dashboard';
import { AuditScreen } from './screens/Audit';
import { SettingsScreen } from './screens/Settings';
import { ProfileScreen } from './screens/Profile';

export type ScreenKey =
  | 'ask' | 'lib' | 'det' | 'acc' | 'upl' | 'apr' | 'adm' | 'aud' | 'set' | 'prof';

/** Screen key -> [crumb, title], exactly the mockup's `meta` map. */
const META: Record<ScreenKey, [string, string]> = {
  ask: ['WORKSPACE / ASK', 'Ask about internal policies'],
  lib: ['WORKSPACE / DOCUMENT LIBRARY', 'Document Library'],
  acc: ['DOCUMENT LIBRARY / ACCESS CONTROL', 'Search Access'],
  upl: ['DOCUMENT LIBRARY / UPLOAD', 'Upload Document'],
  det: ['DOCUMENT LIBRARY / DETAIL', 'Document Detail'],
  apr: ['ADMINISTRATION / APPROVALS', 'Approvals — Pending Revisions'],
  adm: ['ADMINISTRATION / DASHBOARD', 'Dashboard'],
  aud: ['ADMINISTRATION / AUDIT LOGS', 'Audit Logs — Append-Only Record'],
  set: ['ADMINISTRATION / SETTINGS', 'Settings'],
  prof: ['WORKSPACE / MY PROFILE', 'My Profile'],
};

// `det`, `acc` and `upl` are reached only from another screen, never from the
// sidebar, so they are absent from `menu` and from the sidebar's visibility set
// by design. The server is the one that refuses a screen you may not reach
// (§8.0(4)); the sidebar only decides what is worth offering.

/** Menu key from the API -> screen key. */
const SCREEN_OF: Record<string, ScreenKey> = {
  ask: 'ask', library: 'lib', approvals: 'apr', admin: 'adm',
  audit: 'aud', settings: 'set', profile: 'prof',
};

/** Where the Back control returns to, and what it should say. */
export interface ReturnTo { screen: ScreenKey; label: string }

export interface Nav {
  go: (screen: ScreenKey) => void;
  openDocument: (documentId: number, o?: { clauseNo?: string | null; question?: string | null; from?: ReturnTo }) => void;
  openAccess: (documentId: number, from?: ReturnTo) => void;
  newRevision: (documentId: number) => void;
  openApproval: (revisionId: number) => void;
  returnTo: ReturnTo | null;
  back: () => void;
}

export function AdminApp() {
  const s = useSession();
  const [screen, setScreen] = useState<ScreenKey>('ask');
  const [docId, setDocId] = useState<number | null>(null);
  const [revId, setRevId] = useState<number | null>(null);
  const [focus, setFocus] = useState<{ clauseNo: string | null; question: string | null }>(
    { clauseNo: null, question: null });
  const [returnTo, setReturnTo] = useState<ReturnTo | null>(null);
  const [theme, setTheme] = useState(readTheme());
  const [cmdk, setCmdk] = useState(false);
  const [docsIndexed, setDocsIndexed] = useState(0);
  const [pending, setPending] = useState(0);
  const [includeOld, setIncludeOld] = useState(false);
  const [lang, setLang] = useState(readSigninLang());
  /* The chrome is not drawn until the catalogue is in. Rendering English and
     flipping to Korean a beat later is a visible flash of the wrong language,
     and on this screen that reads as a bug rather than as loading. */
  const [langReady, setLangReady] = useState(false);

  useEffect(() => {
    let live = true;
    setLangReady(false);
    void loadAdminLang(lang).then(() => { if (live) setLangReady(true); });
    return () => { live = false; };
  }, [lang]);

  const pickLang = (code: string) => { writeSigninLang(code); setLang(code); };

  /* Re-read the stored choice when a user appears.

     This component RENDERS the sign-in screen, so it is already mounted while
     you pick a language there — and useState(readSigninLang()) ran once, before
     the pick. Choosing EN on the sign-in screen and signing in gave a KOREAN
     workspace with the switch showing Korean, while localStorage said `en`. The
     dependency-free client never had this: it loads the catalogue inside
     doLogin(), after the choice. */
  useEffect(() => { if (s.user) setLang(readSigninLang()); }, [s.user]);

  useEffect(() => onThemeChange(setTheme), []);

  // Land on the screen this role's landing page names.
  useEffect(() => {
    /* Falls back to the library, not to Ask: Ask is no longer a workspace screen,
       so it would have been an empty rail with a hidden screen behind it. */
    if (s.user) setScreen(SCREEN_OF[s.user.landing] ?? 'lib');
  }, [s.user]);

  const loadCounts = useCallback(async (user: Principal) => {
    /* Counted from the library, not the dashboard. /dashboard needs DASH.VIEW,
     * which only an Auditor and a Super Admin hold — so for everybody else the
     * request 403d, the catch swallowed it, and the header confidently printed
     * "0 DOCS INDEXED" over a fully indexed corpus. A badge that is merely
     * unavailable must not render as a number. */
    try {
      const rows = await Api.library();
      setDocsIndexed(rows.filter((r) => r.indexStatus?.badge === 'INDEXED').length);
    } catch { /* DOC.VIEW is in every role that reaches this shell; still cosmetic */ }
    if (can(user, 'APPROVAL.QUEUE.VIEW')) {
      try { setPending((await Api.approvals()).length); } catch { setPending(0); }
    }
  }, []);

  useEffect(() => { if (s.user) void loadCounts(s.user); }, [s.user, loadCounts]);

  // ⌘K / Ctrl+K anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdk((v) => !v);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const go = useCallback((next: ScreenKey) => {
    setScreen(next);
    setDocId(null);
    setRevId(null);
    setReturnTo(null);
    setFocus({ clauseNo: null, question: null });
  }, []);

  const openDocument = useCallback((id: number, o?: {
    clauseNo?: string | null; question?: string | null; from?: ReturnTo;
  }) => {
    setDocId(id);
    setFocus({ clauseNo: o?.clauseNo ?? null, question: o?.question ?? null });
    setReturnTo(o?.from ?? { screen, label: screen === 'ask' ? '← Back to answer' : '← Back' });
    setScreen('det');
  }, [screen]);

  const openAccess = useCallback((id: number, from?: ReturnTo) => {
    setDocId(id);
    setReturnTo(from ?? { screen: 'det', label: '← Back to document' });
    setScreen('acc');
  }, []);

  const newRevision = useCallback((id: number) => {
    setDocId(id);
    setReturnTo({ screen: 'det', label: '← Back to document' });
    setScreen('upl');
  }, []);

  const openApproval = useCallback((id: number) => { setRevId(id); setScreen('apr'); }, []);

  const back = useCallback(() => {
    const to = returnTo?.screen ?? 'lib';
    // The Ask thread and the document detail both keep their own docId; every
    // other destination is a fresh start.
    if (to !== 'ask' && to !== 'det') setDocId(null);
    setRevId(null);
    setReturnTo(null);
    setScreen(to);
  }, [returnTo]);

  const nav: Nav = { go, openDocument, openAccess, newRevision, openApproval, returnTo, back };

  /* The sign-in screen brings its own catalogue, so langReady gates only the
     signed-in shell — waiting for it before Login would delay the one screen
     that already knows how to translate itself. */
  if (!s.ready || (s.user && !langReady)) {
    return <div className="loginwrap"><div className="loginbox"><div className="tag">LOADING…</div></div></div>;
  }
  if (!s.user) return <Login variant="admin" message={s.expired} onSignedIn={() => void s.refresh()} />;

  /* Staff have no administration keys, so every item under ADMINISTRATION is
   * hidden for them (§8.0(1) — hidden, not disabled) and this workspace is a
   * shell around the two things the chat client already does better. Send them
   * there instead of leaving them in a room with nothing in it.
   *
   * A replace(), not an assign(): Back should return to wherever they came from,
   * not to a page that immediately bounces them here again. */
  if (!s.user.canAdmin) {
    window.location.replace('/chat');
    return <div className="loading">TAKING YOU TO THE POLICY ASSISTANT…</div>;
  }

  const visible = new Set(s.menu.map((m) => SCREEN_OF[m.key]).filter(Boolean) as ScreenKey[]);
  const [crumb, title] = META[screen];

  const item = (key: ScreenKey, icon: string, label: string, pill?: { text: string; gold?: boolean }) => {
    if (!visible.has(key)) return null;
    return (
      <a data-s={key} className={screen === key ? 'active' : ''} key={key}
        onClick={() => go(key)}
        onKeyDown={(e) => { if (e.key === 'Enter') go(key); }}
        tabIndex={0} role="link">
        <span className="ic">{icon}</span> {label}
        {pill ? <span className="pill" {...(pill.gold ? { style: { background: 'var(--brass)' } } : {})}>{pill.text}</span> : null}
      </a>
    );
  };

  /* Dashboard sits ABOVE the workspace group, ungrouped: it is the overview the
     rest drill down from. A role without a dashboard key renders nothing here
     and the rail simply starts at WORKSPACE. The order matches the command
     palette, which lists the menu as the SERVER declares it. */
  const dashItem = item('adm', '📊', T('Dashboard'));
  const adminItems = [
    item('apr', '✔', T('Approvals'), pending ? { text: String(pending), gold: true } : undefined),
    item('aud', '🛡', T('Audit Logs')),
    item('set', '⚙', T('Settings')),
  ].filter(Boolean);

  return (
    <>
      <div className="app">
        <aside className="sidebar">
          {/* The white lockup is PPCBank's own artwork, and it already says
              "PPCBank" — so the line under it names the SYSTEM rather than
              repeating the bank. */}
          <div className="logo">
            <img className="brandlogo" src="/brand/ppcbank-logo-white.svg"
              alt="PPCBank" width={130} height={26} />
            <div className="sys">{T('Policy Search')}</div>
            <div className="tag">{T('PHNOM PENH COMMERCIAL BANK · RAG')}</div>
          </div>
          <nav className="nav">
            {dashItem}
            <div className="grp">{T('WORKSPACE')}</div>
            {item('lib', '📚', T('Document Library'))}
            {adminItems.length ? <div className="grp" key="g2">{T('ADMINISTRATION')}</div> : null}
            {adminItems}
          </nav>
          {/* The footer is the ACCOUNT group now.
              My Profile and Sign out were rail items AND items in the avatar
              menu below them — the same two actions offered twice, a hand-span
              apart, which is a question about which one is the real one. The
              avatar menu keeps them: it is the control that already carries
              your name, your roles and your department, it is the one the chat
              client has too, and it is where a password change lives. So the
              rail is screens only.

              My Profile is hidden, not gone: it stays in the menu the SERVER
              declares, so ⌘K still finds it and the avatar menu still opens it.

              The chat link comes down here to sit with the account, because it
              is the same kind of thing as the rest of the footer — it leaves
              this workspace rather than moving inside it. */}
          <div className="userbox">
            <a className="chatlink" id="toChat" tabIndex={0} role="link"
              title="The staff-facing chat client — ask and read sources, no administration."
              onClick={() => { window.location.href = '/chat'; }}>
              <span className="ic">💬</span>
              <span className="lb">{T('Policy Assistant (chat) →')}</span>
            </a>
            <AccountMenu
              user={s.user}
              onProfile={() => setScreen('prof')}
              onSignOut={() => { void s.signOut(); }}
            />
          </div>
        </aside>

        <div className="main">
          <div className="topbar">
            <div>
              <div className="crumb" id="crumb">{T(crumb)}</div>
              <h2 id="ttl">{T(title)}</h2>
            </div>
            <div className="right">
              <span className="badge ok">{docsIndexed} {T('DOCS INDEXED')}</span>
              {can(s.user, 'ASK.OLDVERSIONS') ? (
                <span
                  className={`badge tog${includeOld ? ' on' : ''}`}
                  id="togOld"
                  role="button"
                  tabIndex={0}
                  title={includeOld
                    ? 'ON — superseded clauses may be cited, each labelled [OLD — superseded date] with the revision that replaced it (BR-10).'
                    : 'OFF — only current revisions answer. Superseded matches appear in a separate collapsed list. Turn on for historical or audit questions.'}
                  onClick={() => setIncludeOld((v) => !v)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIncludeOld((v) => !v); } }}
                >
                  ⏱ {T(includeOld ? 'INCLUDE OLD VERSIONS: ON' : 'INCLUDE OLD VERSIONS: OFF')}
                </span>
              ) : null}
              <span className="badge conf">{T('CONFIDENTIAL')}</span>
              <button className="badge" id="cmdkbtn" title="Jump to a screen or document (⌘K / Ctrl+K)"
                style={{ cursor: 'pointer', border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink-mute)' }}
                onClick={() => setCmdk(true)}>⌘K</button>
              {/* The same control as the sign-in bar, so the two read as one
                  setting rather than two that happen to agree. */}
              {adminLangs().length ? (
                <div className="signinlang topbarlang">
                  {adminLangs().map((l) => (
                    <button key={l.code} type="button" title={l.name}
                      className={`slbtn${l.code === lang ? ' on' : ''}`}
                      onClick={() => pickLang(l.code)}>{l.label}</button>
                  ))}
                </div>
              ) : null}
              <button className="themebtn" id="themebtn" title={themeTitle(theme)}
                onClick={() => { const t = cycleTheme(); toast('Appearance', themeTitle(t)); }}>
                {themeIcon(theme)}
              </button>
            </div>
          </div>

          <div className={`content${screen === 'ask' ? ' chat' : ''}`} id="content">
            <section className="screen on" id="scr">
              {screen === 'ask' ? (
                <AskScreen user={s.user} nav={nav} includeOld={includeOld}
                  onIncludeOldOff={() => setIncludeOld(false)} />
              ) : null}
              {screen === 'lib' ? <LibraryScreen user={s.user} nav={nav} /> : null}
              {screen === 'det' && docId ? (
                <DocumentScreen
                  documentId={docId}
                  focusClause={focus.clauseNo}
                  focusQuestion={focus.question}
                  user={s.user}
                  nav={nav}
                />
              ) : null}
              {screen === 'acc' && docId ? <AccessScreen documentId={docId} nav={nav} /> : null}
              {screen === 'upl' ? <UploadScreen user={s.user} nav={nav} documentId={docId} /> : null}
              {screen === 'apr' ? (
                <ApprovalsScreen
                  user={s.user}
                  nav={nav}
                  revisionId={revId}
                  onPendingChange={setPending}
                />
              ) : null}
              {screen === 'adm' ? <DashboardScreen user={s.user} /> : null}
              {screen === 'aud' ? <AuditScreen /> : null}
              {screen === 'set' ? <SettingsScreen /> : null}
              {screen === 'prof' ? <ProfileScreen user={s.user} build={s.build} provider={s.provider} /> : null}
            </section>
          </div>
        </div>
      </div>

      {cmdk ? (
        <CommandPalette
          visible={[...visible] as ScreenKey[]}
          meta={META}
          onClose={() => setCmdk(false)}
          onGo={(k) => { setCmdk(false); go(k); }}
          onOpenDocument={(id) => { setCmdk(false); openDocument(id, { from: { screen: 'lib', label: '← Back to Library' } }); }}
        />
      ) : null}

      <ToastHost />
    </>
  );
}
