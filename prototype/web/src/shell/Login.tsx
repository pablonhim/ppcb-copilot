/**
 * Sign-in, shared by both apps but styled by whichever stylesheet is loaded.
 * `variant` picks the markup the two mockups use — the admin login and the
 * chat login are different designs, not one design with a different heading.
 */
import { useEffect, useState } from 'react';
import { Api } from '../api';
import type { DemoUser } from '../types';

interface Props {
  variant: 'admin' | 'chat';
  message?: string | null | undefined;
  onSignedIn: () => void;
}

const initials = (name: string) => String(name || '?')
  .split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

export function Login({ variant, message, onSignedIn }: Props) {
  const [users, setUsers] = useState<DemoUser[]>([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('demo1234');
  const [error, setError] = useState<string | null>(message ?? null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Api.demoUsers()
      .then((list) => {
        const pick = variant === 'chat' ? list.filter((u) => /STAFF/.test(u.roles ?? '')) : list;
        setUsers(pick);
        setUsername((prev) => prev || pick[0]?.username || '');
      })
      .catch(() => { /* the seeded-persona shortcut is a convenience, not required */ });
  }, [variant]);

  const go = async (as?: string) => {
    const u = as ?? username;
    if (!u) return;
    setBusy(true);
    setError(null);
    try {
      await Api.login(u, password);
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
          <label htmlFor="u">USERNAME</label>
          <input id="u" value={username} autoComplete="username" onChange={(e) => setUsername(e.target.value)} />
          <label htmlFor="p">PASSWORD</label>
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
      <h1>Policy Search</h1>
      <div className="tag">PHNOM PENH COMMERCIAL BANK PLC · PROTOTYPE</div>
      <div className="lead">
        Sign in as one of the seeded roles. Each one sees a different menu, a different
        library and different answers — the permission model is the demo.
      </div>
      {error ? <div className="alert">{error}</div> : null}
      {/* Markup follows the approved mockup exactly — .persona with .av/.nm/.rl,
          and the two fields inside .ffield. The stylesheet is shared with the
          dependency-free client, so any drift here shows up as a broken layout
          rather than a different one. */}
      <div className="personas">
        {users.map((u) => (
          <button key={u.username} className="persona" data-u={u.username} disabled={busy}
            onClick={() => { setUsername(u.username); void go(u.username); }}>
            <span className="av">{initials(u.full_name)}</span>
            <span>
              <span className="nm">{u.full_name}</span><br />
              <span className="rl">{u.username} · {(u.roles ?? '').replace(/,/g, ' + ')}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="loginform">
        <div className="ffield">
          <label htmlFor="u">USERNAME</label>
          <input id="u" value={username} autoComplete="username"
            onChange={(e) => setUsername(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void go(); }} />
        </div>
        <div className="ffield">
          <label htmlFor="p">PASSWORD</label>
          <input id="p" type="password" value={password} autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void go(); }} />
        </div>
        <button className="btn gold" id="go" disabled={busy} onClick={() => void go()}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </div>
    </div></div>
  );
}
