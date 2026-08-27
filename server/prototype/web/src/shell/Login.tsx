/**
 * Sign-in, shared by both apps but styled by whichever stylesheet is loaded.
 * `variant` picks the markup the two mockups use — the admin login and the
 * chat login are different designs, not one design with a different heading.
 */
import { useEffect, useState } from 'react';
import { Api } from '../api';
import type { DemoUser, RoleMenuItem, SigninCatalogue } from '../types';

interface Props {
  variant: 'admin' | 'chat';
  message?: string | null | undefined;
  onSignedIn: () => void;
}

function MenuRow({ where, menus, t }: {
  where: string;
  menus?: RoleMenuItem[] | undefined;
  t: (key: string, fallback?: string) => string;
}) {
  if (!menus?.length) return null;
  return (
    <span className="rolemenus">
      <span className="rmw">{where}</span>
      {menus.map((m) => (
        <span className={`rm${m.signature ? ' sig' : ''}`} key={m.key}>
          {t(m.key, m.label)}</span>
      ))}
    </span>
  );
}

/* ---------------------------------------------------- sign-in language
 * Korean and English, Korean by default — PPCBank is Korean-owned, so the
 * sign-in leads in Korean. Separate from the chat client's three-language
 * catalogue: see src/i18n-signin.js for why.
 *
 * t(key, fallback) falls back to the ENGLISH the server already sent with the
 * personas, so a role or screen added later renders in English rather than as
 * a raw key. */
const SIGNIN_LANG_KEY = 'ps-signin-lang';
const readSigninLang = () => {
  try { return localStorage.getItem(SIGNIN_LANG_KEY) || 'ko'; } catch { return 'ko'; }
};

const initials = (name: string) => String(name || '?')
  .split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

/** The second line of the panel: the other roles this person holds, if any. */
function alsoHolds(u: DemoUser): string {
  const extra = (u.roleLabels ?? []).slice(1);
  return extra.length ? `Also holds: ${extra.join(', ')}` : '';
}

/**
 * Consecutive runs of the same primary role. The API already sorts the rows
 * most-privileged-first, so this only has to notice where the role changes —
 * deliberately NOT a ranking of its own, because the dependency-free client
 * would then need a second copy of it and the two would drift.
 */
function groupByRole(users: DemoUser[]) {
  const groups: { key: string | null; label: string; users: DemoUser[] }[] = [];
  for (const u of users) {
    const last = groups[groups.length - 1];
    if (last && last.key === (u.primaryRole ?? null)) last.users.push(u);
    else groups.push({ key: u.primaryRole ?? null, label: u.primaryRoleLabel || 'No role', users: [u] });
  }
  return groups;
}

export function Login({ variant, message, onSignedIn }: Props) {
  const [users, setUsers] = useState<DemoUser[]>([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('demo1234');
  const [error, setError] = useState<string | null>(message ?? null);
  const [busy, setBusy] = useState(false);
  const [cat, setCat] = useState<SigninCatalogue | null>(null);
  const [lang, setLang] = useState(readSigninLang());
  const [showForm, setShowForm] = useState<false | 'u' | 'p'>(false);

  /* Which field to land on when the form appears. The reveal link starts at the
     username; a card that could not shortcut has already filled it, so it
     starts at the password. Without this the form opens with focus nowhere and
     you have to go find it with the mouse. */
  useEffect(() => {
    if (!showForm) return;
    document.getElementById(showForm)?.focus();
  }, [showForm]);

  /* What the card promises. A card whose account no longer holds the seeded
     password cannot shortcut, so it says so and opens the form instead of
     firing a request we already know answers "invalid credentials". */
  const cardSays = (u: DemoUser) => (u.password
    ? t('card.signin', 'Sign in as {name}')
    : t('card.typepw', 'Type {name}’s password')).replace('{name}', u.full_name);
  const cardGo = (u: DemoUser) => {
    setUsername(u.username);
    if (!u.password) { setShowForm('p'); return; }
    void go(u.username, u.password);
  };

  useEffect(() => {
    let live = true;
    Api.signinI18n(lang)
      .then((c) => { if (live) setCat(c); })
      /* The screen still renders: every lookup falls through to the English the
         server sent with the personas. */
      .catch(() => { if (live) setCat(null); });
    return () => { live = false; };
  }, [lang]);

  const t = (key: string, fallback?: string) => cat?.strings?.[key] ?? fallback ?? '';
  const pickLang = (code: string) => {
    try { localStorage.setItem(SIGNIN_LANG_KEY, code); } catch { /* private window */ }
    setLang(code);
  };

  useEffect(() => {
    Api.demoUsers()
      .then((list) => {
        const pick = variant === 'chat' ? list.filter((u) => /STAFF/.test(u.roles ?? '')) : list;
        setUsers(pick);
        setUsername((prev) => prev || pick[0]?.username || '');
      })
      .catch(() => { /* the seeded-persona shortcut is a convenience, not required */ });
  }, [variant]);

  /* `pw` is the card's own seeded password, sent by /demo-users. A card must not
     depend on the state of a form that is now hidden — and it must not carry its
     own copy of the literal either. */
  const go = async (as?: string, pw?: string) => {
    const u = as ?? username;
    if (!u) return;
    setBusy(true);
    setError(null);
    try {
      await Api.login(u, pw ?? password);
      onSignedIn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'sign-in failed');
      setBusy(false);
    }
  };

  if (variant === 'chat') {
    return (
      <div className="lg"><div className="lgbox">
        <img className="brandlogo wide" src="/brand/ppcbank-logo.svg"
          alt="PPCBank" width={170} height={34} />
        <h1>Policy Assistant</h1>
        <div className="tg">INTERNAL POLICY &amp; GUIDELINE SEARCH</div>
        <p>
          Ask about any bank policy, guideline or procedure you are permitted to see.
          Every answer quotes the clause it came from.
        </p>
        {error ? <div className="lgerr">{error}</div> : null}
        {users.length ? (
          <div className="lgwho">
            {users.map((u) => (
              <button key={u.username} data-u={u.username} disabled={busy}
                onClick={() => { setUsername(u.username); void go(u.username); }}>
                {u.full_name}<span className="r"> — {u.username}</span>
              </button>
            ))}
          </div>
        ) : null}
        <div className="lgf">
          <label htmlFor="u">{t('form.username', 'USERNAME')}</label>
          <input id="u" value={username} autoComplete="username" onChange={(e) => setUsername(e.target.value)} />
          <label htmlFor="p">{t('form.password', 'PASSWORD')}</label>
          <input id="p" type="password" value={password} autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void go(); }} />
          <button id="go" disabled={busy} onClick={() => void go()}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </div>
      </div></div>
    );
  }

  return (
    <div className="loginwrap"><div className="loginbox">
      <img className="brandlogo wide" src="/brand/ppcbank-logo.svg"
        alt="PPCBank" width={170} height={34} />
      {/* The switch sits above everything: it changes what every other string
          on the screen says, so it has to be findable before you read any. */}
      {cat?.langs?.length ? (
        <div className="signinlang">
          {cat.langs.map((l) => (
            <button key={l.code} type="button" title={l.name}
              className={`slbtn${l.code === cat.lang ? ' on' : ''}`}
              onClick={() => pickLang(l.code)}>{l.label}</button>
          ))}
        </div>
      ) : null}
      <h1>{t('app.title', 'Policy Search')}</h1>
      <div className="tag">{t('app.tag', 'PHNOM PENH COMMERCIAL BANK PLC · PROTOTYPE')}</div>
      {/* One string, not two. Translating this replaced only the first LINE of
          the sentence and left the rest of the English sitting after it — the
          Korean screen ended in "…이 데모입니다.library and different answers".
          app.lead carries the whole sentence in both languages. */}
      <div className="lead">{t('app.lead',
        'Sign in as one of the seeded roles. Each one sees a different menu, a different '
        + 'library and different answers — the permission model is the demo.')}</div>
      {error ? <div className="alert">{error}</div> : null}
      {/* Grouped by role, most-privileged first — the API sends the rows in that
          order and marks each one's primary role, so the grouping is a walk over
          the list rather than a ranking this client keeps its own copy of. */}
      <div className="personas">
        {groupByRole(users).map((g) => (
          <div className="rolegrp" key={g.key ?? 'none'} data-role={g.key}>
            <div className="rolehd">
              <span className="sw" />
              {t(`role.${g.key}`, g.label)}
              <span className="ct">{g.users.length}</span>
              <span className="ln" />
            </div>
            <div className="rolerow">
              {g.users.map((u) => (
                /* The card IS the sign-in. It always was — clicking one has signed
                   you in since the personas existed — but nothing on it said so, so
                   it read as a description of a role and the form below it read as
                   the way in. The hover strip says it outright, and the title
                   carries the same sentence for a pointer that hovers without
                   reading. */
                <button key={u.username} className="persona" data-u={u.username} disabled={busy}
                  title={cardSays(u)}
                  onClick={() => cardGo(u)}>
                  <span className="av">{initials(u.full_name)}</span>
                  <span>
                    <span className="nm">{u.full_name}</span><br />
                    <span className="rl">{u.username}</span>
                    {/* The PRIMARY role only — the one this card is filed under.
                        A second badge said something true but turned the card
                        into a legend; the union of keys is the permission model
                        (§8.0(2)), not something a sign-in shortcut has to
                        teach. The full list is on the card's tooltip. */}
                    <span className="rolechips">
                      <span className="rolechip" data-role={u.primaryRole ?? undefined}>
                        {u.primaryRoleLabel}
                      </span>
                    </span>
                  </span>
                  {/* Absolutely positioned, so hovering a card never changes the
                      height of its row. A hover-revealed element that takes
                      layout space is the exact bug that once stretched every row
                      to its tallest panel and pushed the form off screen. */}
                  <span className="pgo">{cardSays(u)}</span>
                </button>
              ))}
            </div>
            {/* Below the cards, not beside them, and always shown. As a reserved
                column it stretched every row to the height of its tallest panel —
                the box grew past the viewport and the sign-in form became
                unreachable — and on four groups out of five it was an empty
                rectangle. Hover also hid it outright on a touch screen. */}
            <div className="rolewhat">
              <span className="sum">{t(`sum.${g.key}`, g.users[0]?.primaryRoleSummary)}</span>
              {/* Where they land. Staff hold no administration key, so sign-in
                  sends them to the chat client and the admin menu below would
                  be a promise about screens they never reach. */}
              <span className="lands">{t('panel.landsIn', 'Signs in to')} <b>{
                t(g.users[0]?.primaryRoleLandsInKey ?? '', g.users[0]?.primaryRoleLandsIn)}</b></span>
              {/* Where they do it. Served by menuFor(), the same function that
                  builds the real menu, so it cannot drift from what they see
                  a second after signing in. */}
              {/* One labelled row per surface. An administrator gets the
                  workspace AND the chat; a single unlabelled list would read as
                  one menu with two halves. */}
              <MenuRow where={t('panel.workspace', 'WORKSPACE')}
                menus={g.users[0]?.primaryRoleMenus} t={t} />
              <MenuRow where={t('panel.chat', 'CHAT')}
                menus={g.users[0]?.primaryRoleChatMenus} t={t} />
              {alsoHolds(g.users[0]!) ? <span className="also">{alsoHolds(g.users[0]!)}</span> : null}
            </div>
          </div>
        ))}
      </div>
      {/* Hidden, not removed.

          The cards send the SEEDED password, so a persona whose password was
          changed through the account menu — a feature this prototype has — can
          only be reached by typing one. Deleting the form would make that
          account unreachable and the only cure a reseed. So it collapses behind
          a link instead: out of the way, still there. */}
      {showForm ? (
        <div className="loginform">
          <div className="ffield">
            <label htmlFor="u">{t('form.username', 'USERNAME')}</label>
            <input id="u" value={username} autoComplete="username"
              onChange={(e) => setUsername(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void go(); }} />
          </div>
          <div className="ffield">
            <label htmlFor="p">{t('form.password', 'PASSWORD')}</label>
            <input id="p" type="password" value={password} autoComplete="current-password"
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void go(); }} />
          </div>
          <button className="btn gold" id="go" disabled={busy} onClick={() => void go()}>
            {busy ? t('form.busy', 'Signing in…') : t('form.submit', 'Sign in')}
          </button>
        </div>
      ) : (
        <button type="button" className="revealform" id="revealForm"
          onClick={() => setShowForm('u')}>
          {t('form.reveal', 'Sign in with a username and password')}</button>
      )}
    </div></div>
  );
}
