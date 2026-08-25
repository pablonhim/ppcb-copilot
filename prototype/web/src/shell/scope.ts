/**
 * The scope filter, shared by the Ask screen and the chat client.
 *
 * Why it is shared. Ask and chat are two separate documents (index.html and
 * chat.html), so each used to hold its own scope in component state. Narrowing
 * Ask to Compliance and then asking the same question in chat gave a different
 * answer — correctly, because the two screens were searching different sets —
 * but nothing said so, and "the same question answers differently depending on
 * which screen I am on" is not a defensible thing for a policy system to do.
 *
 * One setting, persisted, so the two screens cannot silently disagree. Follows
 * the theme and language precedent: a localStorage key both apps read, plus a
 * subscription so two open tabs converge instead of drifting.
 *
 * Two guards that matter more than the sharing:
 *
 *  1. STAMPED WITH THE USER. Scope chips are generated per user from their
 *     access rules (§8.3). localStorage is per BROWSER, and this demo is used
 *     by signing in as one persona after another in the same window — so a
 *     stored scope carries the id of whoever set it and is ignored for anybody
 *     else. Otherwise one persona's filter silently follows the next.
 *
 *  2. INTERSECTED WITH THE CHIPS. Only ids the server actually offered this
 *     user survive a restore. A department they can no longer see would
 *     otherwise narrow the search to nothing, invisibly, with no chip lit to
 *     explain it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScopeChips } from '../types';

export const SCOPE_KEY = 'ps-scope';

export interface Scope { deptIds: number[]; docTypeIds: number[] }

const EMPTY_SCOPE: Scope = { deptIds: [], docTypeIds: [] };

const listeners = new Set<(s: Scope) => void>();

const nums = (v: unknown): number[] =>
  (Array.isArray(v) ? v.map(Number).filter((n) => Number.isFinite(n)) : []);

/** The raw stored value, or null when absent, unreadable, or another user's. */
function stored(userId: number): Scope | null {
  try {
    const raw = localStorage.getItem(SCOPE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { u?: unknown; d?: unknown; t?: unknown };
    if (Number(v.u) !== userId) return null;
    return { deptIds: nums(v.d), docTypeIds: nums(v.t) };
  } catch {
    // A private window can throw on access, and a hand-edited key can be junk.
    return null;
  }
}

/** Restore, keeping only ids this user was actually offered. */
export function readScope(userId: number, chips: ScopeChips): Scope {
  const s = stored(userId);
  if (!s) return EMPTY_SCOPE;
  const has = (list: { id: number }[], id: number) => list.some((x) => x.id === id);
  return {
    deptIds: s.deptIds.filter((id) => has(chips.departments, id)),
    docTypeIds: s.docTypeIds.filter((id) => has(chips.docTypes, id)),
  };
}

export function writeScope(userId: number, s: Scope): void {
  try {
    if (!s.deptIds.length && !s.docTypeIds.length) localStorage.removeItem(SCOPE_KEY);
    else localStorage.setItem(SCOPE_KEY, JSON.stringify({ u: userId, d: s.deptIds, t: s.docTypeIds }));
  } catch { /* blocked storage still leaves the in-page selection working */ }
  listeners.forEach((fn) => fn(s));
}

/** In-page changes and changes made in another tab. */
export function onScopeChange(userId: number, fn: (s: Scope) => void): () => void {
  listeners.add(fn);
  const fromOtherTab = (e: StorageEvent) => {
    if (e.key === SCOPE_KEY) fn(stored(userId) ?? EMPTY_SCOPE);
  };
  window.addEventListener('storage', fromOtherTab);
  return () => { listeners.delete(fn); window.removeEventListener('storage', fromOtherTab); };
}

/**
 * The scope as screen state. Identical on both screens by construction — the
 * point is that neither owns it.
 *
 * `chips` arrives asynchronously, so the restore waits for it: filtering
 * against an empty chip list would drop every stored id and clear the filter
 * the user set.
 */
export function useSharedScope(userId: number, chips: ScopeChips) {
  const [scope, setScope] = useState<Scope>(EMPTY_SCOPE);
  const restored = useRef(false);
  const ready = chips.departments.length > 0 || chips.docTypes.length > 0;

  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    setScope(readScope(userId, chips));
  }, [ready, chips, userId]);

  useEffect(() => onScopeChange(userId, setScope), [userId]);

  const set = useCallback((next: Scope) => {
    setScope(next);
    writeScope(userId, next);
  }, [userId]);

  const flipDept = useCallback((id: number) => {
    setScope((cur) => {
      const next = { ...cur, deptIds: flip(cur.deptIds, id) };
      writeScope(userId, next);
      return next;
    });
  }, [userId]);

  const flipType = useCallback((id: number) => {
    setScope((cur) => {
      const next = { ...cur, docTypeIds: flip(cur.docTypeIds, id) };
      writeScope(userId, next);
      return next;
    });
  }, [userId]);

  const clear = useCallback(() => set(EMPTY_SCOPE), [set]);

  return { ...scope, flipDept, flipType, clear };
}

const flip = (list: number[], id: number) =>
  (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
