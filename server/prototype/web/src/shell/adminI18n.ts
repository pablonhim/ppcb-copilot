/**
 * UI language for the ADMIN WORKSPACE.
 *
 * The catalogue lives on the server (`src/i18n-admin.js`) so the two clients
 * cannot drift; this is the React side of it, and the dependency-free side is
 * the `AL` store in `public/app.js`. Both read the SAME localStorage key as the
 * sign-in screen: the workspace is what you land in from it, so choosing EN
 * there and arriving in a Korean workspace would be the switch not working.
 *
 * A MODULE-LEVEL store rather than a context, on purpose. `T()` is called from
 * roughly a hundred places across ten screens; threading a `t` prop through all
 * of them would be a large edit whose only purpose is to re-derive what a module
 * import already gives. The re-render is handled where it belongs instead —
 * AdminApp holds the language in state and passes it as a `key`, so a change
 * remounts the tree and every `T()` is read again.
 *
 * Keyed by the ENGLISH SOURCE TEXT: `T('Document Library')` reads as what it
 * will show, and an untranslated string renders as the English rather than as a
 * raw key. See src/i18n-admin.js for what is deliberately left in English.
 */
import { Api } from '../api';
import type { AdminCatalogue } from '../types';

/** Shared with the sign-in screen — one choice, two surfaces. */
export const SIGNIN_LANG_KEY = 'ps-signin-lang';

export const readSigninLang = (): string => {
  try { return localStorage.getItem(SIGNIN_LANG_KEY) || 'ko'; } catch { return 'ko'; }
};

export const writeSigninLang = (code: string): void => {
  try { localStorage.setItem(SIGNIN_LANG_KEY, code); } catch { /* private window */ }
};

type Lang = { code: string; label: string; name: string };

const AL: { lang: string; strings: Record<string, string>; langs: Lang[] } = {
  lang: 'ko', strings: {}, langs: [],
};

/** The lookup. Falls back to the English it was given, which IS the source text. */
export const T = (en: string): string => AL.strings[en] ?? en;

export const adminLang = (): string => AL.lang;
export const adminLangs = (): Lang[] => AL.langs;

export async function loadAdminLang(code: string): Promise<void> {
  try {
    const c: AdminCatalogue = await Api.adminI18n(code);
    AL.lang = c.lang; AL.strings = c.strings; AL.langs = c.langs;
  } catch {
    /* The workspace still renders — in English, which is the source text. */
    AL.lang = 'en'; AL.strings = {}; AL.langs = [];
  }
}
