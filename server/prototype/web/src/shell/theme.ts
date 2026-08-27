/**
 * Theme controller — three states: system (default), dark, light.
 *
 * Deliberately NOT React state. The pre-paint script in index.html reads the
 * same localStorage key and stamps data-theme on <html> before first paint, so
 * a dark reload never flashes white. If React owned the value it could only
 * apply it after hydration, which is exactly the flash the inline script
 * exists to prevent. React subscribes to this instead.
 */
export type Theme = 'system' | 'dark' | 'light';

export const THEME_KEY = 'ps-theme';

const listeners = new Set<(t: Theme) => void>();

export function readTheme(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'dark' || v === 'light' ? v : 'system';
  } catch {
    // A private window can throw on access, not just return null.
    return 'system';
  }
}

export function applyTheme(mode: Theme): void {
  const root = document.documentElement;
  if (mode === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
  try {
    if (mode === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, mode);
  } catch { /* storage blocked — the attribute is still applied for this page */ }
  for (const fn of listeners) fn(mode);
}

/** system -> dark -> light -> system, so the OS setting stays reachable. */
export function cycleTheme(): Theme {
  const next: Record<Theme, Theme> = { system: 'dark', dark: 'light', light: 'system' };
  const t = next[readTheme()];
  applyTheme(t);
  return t;
}

export function onThemeChange(fn: (t: Theme) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const themeIcon = (t: Theme): string => ({ system: '◐', dark: '☾', light: '☀' }[t]);
export const themeTitle = (t: Theme): string => ({
  system: 'Following your system setting',
  dark: 'Dark theme',
  light: 'Light theme',
}[t]);
