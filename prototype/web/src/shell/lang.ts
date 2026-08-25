/**
 * UI language for the staff assistant.
 *
 * Modelled on theme.ts and for the same reason: the choice belongs to the
 * viewer's browser, not to a React tree, so it survives a reload and is read
 * once rather than threaded through props. React subscribes to it.
 *
 * The catalogue itself comes from the SERVER (/api/i18n). Two clients draw this
 * chrome and a catalogue kept per client is one that drifts — the audit filter
 * list and the role ordering both taught that. What lives here is only the
 * choice and the lookup.
 */
import type { Catalogue, LangOption } from '../types';

export const LANG_KEY = 'ps-lang';

const listeners = new Set<(code: string) => void>();

export function readLang(): string {
  try {
    return localStorage.getItem(LANG_KEY) || 'en';
  } catch {
    // A private window can throw on access, not just return null.
    return 'en';
  }
}

export function applyLang(code: string): void {
  try { localStorage.setItem(LANG_KEY, code); } catch { /* private window */ }
  // Real `lang` on the document: it is what picks the right font for Khmer and
  // Korean, and what a screen reader switches voice on.
  document.documentElement.setAttribute('lang', code);
  for (const fn of listeners) fn(code);
}

export function onLangChange(fn: (code: string) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Until the catalogue arrives, every lookup returns its English-shaped key. */
export const EMPTY: Catalogue = { lang: 'en', langs: [], reviewed: true, strings: {} };

/**
 * A key the catalogue does not have returns the key itself rather than an empty
 * string, so a missing string is visible in the UI instead of being a silent
 * gap that only shows up as a blank button.
 */
export function translator(cat: Catalogue) {
  return (key: string): string => cat.strings[key] ?? key;
}

export type { Catalogue, LangOption };
