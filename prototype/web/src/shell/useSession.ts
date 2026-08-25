/**
 * Session state, shared by both apps.
 *
 * /api/session answers 200 whether or not you are signed in, so a first visit
 * does not log a 401 in the console — the same reason the vanilla client calls
 * it that way.
 */
import { useCallback, useEffect, useState } from 'react';
import { Api, ApiError, onSessionLost, SESSION_ENDED } from '../api';
import { installApiLinkGuard } from './apiLinkGuard';
import type { MenuItem, Principal } from '../types';

export interface Session {
  ready: boolean;
  user: Principal | null;
  /** Set when the session ended under the app, so Login can say why. */
  expired: string | null;
  menu: MenuItem[];
  provider: string;
  build: string;
  error: string | null;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

export function useSession(): Session {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<Principal | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [provider, setProvider] = useState('offline');
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await Api.session();
    if (r.authenticated && r.user) {
      setUser(r.user);
      setMenu(r.menu ?? []);
      setProvider(r.provider ?? 'offline');
    } else {
      setUser(null);
      setMenu([]);
    }
  }, []);

  useEffect(() => {
    load().catch(() => setUser(null)).finally(() => setReady(true));
  }, [load]);

  /* Any 401 from any screen drops straight back to sign-in. Dropping the user
   * is what re-renders the shell as <Login>; the message is so the visitor is
   * told their session ended rather than silently finding themselves logged
   * out mid-task. */
  useEffect(() => {
    const dropToLogin = (message: string) => { setUser(null); setMenu([]); setExpired(message); };
    onSessionLost(dropToLogin);
    // Download and export anchors bypass api() entirely; see apiLinkGuard.
    const stopGuard = installApiLinkGuard(() => dropToLogin(SESSION_ENDED));
    return () => { onSessionLost(null); stopGuard(); };
  }, []);

  const signIn = useCallback(async (username: string, password: string) => {
    setError(null);
    setExpired(null);
    try {
      await Api.login(username, password);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'sign-in failed');
      throw e;
    }
  }, [load]);

  const signOut = useCallback(async () => {
    await Api.logout();
    setUser(null);
    setMenu([]);
  }, []);

  return {
    ready, user, menu, provider, error, expired,
    // The server stamps the build token on <body> so a stale cached bundle is
    // visible rather than mysterious.
    build: document.body.dataset.build ?? 'dev',
    signIn, signOut, refresh: load,
  };
}

/** Permission check, mirroring can() on the server. The API enforces it too. */
export const can = (user: Principal | null, key: string): boolean =>
  !!user && user.perms.includes(key);
