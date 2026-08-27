/**
 * Every string the workspace wraps in T() must have a Korean translation.
 *
 * The admin catalogue is keyed by its ENGLISH SOURCE TEXT, which is what makes
 * partial coverage safe: a string with no translation renders as the English.
 * That safety is also the hazard. `T('Retire document')` with no entry looks
 * exactly like `T('Retire document')` with one — the screen renders, nothing
 * throws, and you find out when a Korean reader hits an English button in the
 * middle of a Korean panel.
 *
 * So the check is coverage of the ACTUAL call sites, not of a key list: extract
 * every literal passed to T() from both clients and require an entry for each.
 * Wrapping a new string without translating it fails here.
 *
 * It also catches the other direction — a translation for a string no client
 * asks for, which means the wording changed in the source and the catalogue
 * still carries the old one. That is the stale-half-of-a-screen failure the chat
 * catalogue's header warns about, and it is invisible at runtime.
 *
 *   node test/i18n-admin.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADMIN_KO, ADMIN_LANGS, ADMIN_DEFAULT, adminCatalogue } from '../src/i18n-admin.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0;
let fail = 0;
const ok = (cond, what, detail) => {
  if (cond) { pass++; console.log(`  PASS  ${what}`); return; }
  fail++;
  console.log(`  FAIL  ${what}`);
  if (detail) console.log(`        ${detail}`);
};

/* ---- gather the call sites ------------------------------------------- */
const walk = (d) => fs.readdirSync(d, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

const files = [path.join(ROOT, 'public/app.js')]
  .concat(walk(path.join(ROOT, 'web/src/admin')).filter((f) => /\.tsx?$/.test(f)));

/* Every string literal inside a T(...) call, parentheses balanced — so
   `T(includeOld ? 'INCLUDE OLD VERSIONS: ON' : '...: OFF')` yields BOTH arms.
   A regex that only matched `T('literal')` reported those two as unreachable
   translations, which is the wrong answer told confidently. */
const unescape = (t) => t.replace(/\\(['"\\])/g, '$1');

function literalsInTCalls(src) {
  const out = [];
  const re = /(?<![\w$.])T\(/g;
  for (const m of src.matchAll(re)) {
    let i = m.index + m[0].length;
    let depth = 1;
    let arg = '';
    while (i < src.length && depth) {
      const c = src[i];
      if (c === '(') depth++;
      else if (c === ')') { depth--; if (!depth) break; }
      arg += c; i++;
    }
    for (const q of arg.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)) {
      const s = unescape(q[1] ?? q[2] ?? '');
      if (!s) continue;
      /* Skip a COMPARISON OPERAND. `T(b === 'SUPERSEDED' ? 'History' : 'Details')`
         translates History and Details — 'SUPERSEDED' is a badge value being
         tested, and reporting it as an untranslated string is the wrong answer
         told confidently. Only the arms are text. */
      if (/(?:[=!]==?|[=!]=)\s*$/.test(arg.slice(0, q.index))) continue;
      out.push(s);
    }
  }
  return out;
}

/* Looked up through a VARIABLE, so no literal appears at the call site. The
   English lives in a map the client renders from; naming them here is the price
   of that indirection, and a short explicit list beats loosening the check. */
const INDIRECT = [
  /* AdminApp / app.js META: T(crumb) and T(title). */
  'WORKSPACE / ASK', 'WORKSPACE / DOCUMENT LIBRARY', 'WORKSPACE / MY PROFILE',
  'DOCUMENT LIBRARY / ACCESS CONTROL', 'DOCUMENT LIBRARY / DETAIL', 'DOCUMENT LIBRARY / UPLOAD',
  'ADMINISTRATION / APPROVALS', 'ADMINISTRATION / AUDIT LOGS', 'ADMINISTRATION / DASHBOARD',
  'ADMINISTRATION / SETTINGS',
  'Ask about internal policies', 'Approvals — Pending Revisions',
  'Audit Logs — Append-Only Record', 'Document Detail', 'Search Access', 'Upload Document',
  'Document Library', 'Dashboard', 'Settings', 'My Profile',
];

const used = new Map(); // english -> [where]
for (const f of files) {
  const rel = path.relative(ROOT, f).split(path.sep).join('/');
  for (const en of literalsInTCalls(fs.readFileSync(f, 'utf8'))) {
    if (!used.has(en)) used.set(en, []);
    used.get(en).push(rel);
  }
}
for (const en of INDIRECT) if (!used.has(en)) used.set(en, ['(indirect: META)']);

ok(used.size > 60, `both clients wrap a real number of strings — ${used.size} distinct`,
  `only ${used.size} found; the extractor probably stopped matching`);

/* ---- every wrapped string is translated ------------------------------- */
const missing = [...used.keys()].filter((en) => !(en in ADMIN_KO));
ok(missing.length === 0,
  'every string wrapped in T() has a Korean translation',
  missing.map((m) => `${JSON.stringify(m)}  <-  ${[...new Set(used.get(m))].join(', ')}`).join('\n        '));

/* ---- and nothing is translated that no client asks for ---------------- */
const orphan = Object.keys(ADMIN_KO).filter((en) => !used.has(en));
ok(orphan.length === 0,
  'every Korean translation is reachable from a call site',
  `${orphan.length} unreachable: ${orphan.map((o) => JSON.stringify(o)).join(', ')}`);

/* ---- the two clients agree on the shared chrome ----------------------- */
const inPlain = new Set([...used].filter(([, w]) => w.some((x) => x.startsWith('public/'))).map(([k]) => k));
const inReact = new Set([...used].filter(([, w]) => w.some((x) => x.startsWith('web/'))).map(([k]) => k));
const shared = [...inPlain].filter((k) => inReact.has(k));
ok(shared.length > 25,
  `the two clients wrap the same chrome — ${shared.length} strings in both`,
  `only ${shared.length} shared, which suggests one client was translated and the other was not`);

/* ---- one choice, two surfaces ---------------------------------------- */
/* Both clients must read the SIGN-IN key, not a key of their own: the workspace
   is what you land in from that screen, so choosing EN there and arriving in a
   Korean workspace is the switch not working. */
const KEY = 'ps-signin-lang';
for (const [name, file] of [
  ['the dependency-free client', 'public/app.js'],
  ['the React client', 'web/src/shell/adminI18n.ts'],
]) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  ok(src.includes(KEY), `${name} stores the language under the SIGN-IN key`,
    `${file} does not mention ${KEY}, so it keeps its own preference`);
}

/* React renders the sign-in screen from INSIDE the shell, so a language read
   once at mount is stale by the time anybody signs in — picking EN on the
   sign-in screen gave a Korean workspace. The re-read on s.user is the fix. */
{
  const src = fs.readFileSync(path.join(ROOT, 'web/src/admin/AdminApp.tsx'), 'utf8');
  ok(new RegExp(String.raw`if \(s\.user\) setLang\(readSigninLang\(\)\)`).test(src),
    'the React shell re-reads the language when a user appears',
    'without it, the choice made on the sign-in screen is ignored');
}

/* ---- the catalogue contract ------------------------------------------ */
ok(ADMIN_LANGS.map((l) => l.code).join(',') === 'ko,en',
  'Korean and English, Korean first — the same set the sign-in offers');
ok(ADMIN_DEFAULT === 'ko', 'Korean is the default');
ok(adminCatalogue('zz').lang === 'ko',
  'an unknown language falls back to the DEFAULT, not to English',
  'falling back to English would silently ignore a typo in a stored preference');
ok(Object.keys(adminCatalogue('en').strings).length === 0,
  'English carries no table — the source text IS English');
ok(adminCatalogue('en').reviewed === true && adminCatalogue('ko').reviewed === false,
  'Korean is marked NOT reviewed, and says so in the payload');

/* ---- and it is really Korean, not English echoed back ----------------- */
const notKorean = Object.entries(ADMIN_KO)
  .filter(([en, ko]) => en === ko)
  .filter(([en]) => /[a-z]/.test(en));           // 'AI', '⌘K' are the same in both
ok(notKorean.length === 0,
  'no entry is English echoed back as its own translation',
  notKorean.map(([en]) => JSON.stringify(en)).join(', '));

console.log(`\n  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
