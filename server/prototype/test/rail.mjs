/**
 * The two admin rails must offer the same things, in the same order.
 *
 * There are two front ends over one API — React (web/src) and dependency-free
 * (public/app.js) — and the rail is the part most likely to drift, because it is
 * the part every feature touches. A screen added to one and forgotten in the
 * other is not a visible error: the second client simply has one fewer link, and
 * whoever is looking at it has no way to know something is missing.
 *
 * It also pins the ACCOUNT decision. My Profile and Sign out used to be rail
 * items AND items in the avatar menu directly below them — the same two actions
 * offered twice, a hand-span apart. The avatar menu keeps them (it already
 * carries your name, roles and department, the chat client has the same control,
 * and a password change lives there), so the rail is screens only. Re-adding
 * either to the nav is the specific regression this catches, and it is an easy
 * one to make: the obvious place to put an account action is the account group
 * that used to be there.
 *
 *   node test/rail.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let pass = 0;
let fail = 0;
const ok = (cond, what, detail) => {
  if (cond) { pass++; console.log(`  PASS  ${what}`); return; }
  fail++;
  console.log(`  FAIL  ${what}`);
  if (detail) console.log(`        ${detail}`);
};

/* The <nav> of each client — the group headings and link labels, in order. */
const navOf = (src, openTag, closeTag) => {
  const from = src.indexOf(openTag);
  const to = src.indexOf(closeTag, from);
  if (from < 0 || to < 0) throw new Error(`no ${openTag} … ${closeTag} block found`);
  return src.slice(from, to);
};

const plain = read('public/app.js');
const react = read('web/src/admin/AdminApp.tsx');
const plainNav = navOf(plain, '<nav class="nav">', '</nav>');
const reactNav = navOf(react, '<nav className="nav">', '</nav>');

/* Group headings, in rail order. */
const groups = (nav) => [...nav.matchAll(/class(?:Name)?="grp"[^>]*>([^<{]+)</g)].map((m) => m[1].trim());
const plainGroups = groups(plainNav);
const reactGroups = groups(reactNav);

ok(plainGroups.join(' → ') === reactGroups.join(' → '),
  'both rails declare the same group headings in the same order',
  `plain [${plainGroups}] vs react [${reactGroups}]`);

ok(!plainGroups.includes('ACCOUNT') && !reactGroups.includes('ACCOUNT'),
  'neither rail carries an ACCOUNT group — the footer avatar menu is the account control',
  `plain [${plainGroups}] vs react [${reactGroups}]`);

/* Screen keys each rail asks item() for, in order.
   Both clients hoist the dashboard and the administration group into consts
   ABOVE the markup and interpolate them, so the order lives in the region from
   that first const down to </nav> — not in the <nav> block alone. Reading only
   the <nav> found one screen in each client and happily called them equal. */
const railOf = (src) => {
  const from = src.indexOf("const dashItem =");
  const to = src.indexOf("</nav>", from);
  if (from < 0 || to < 0) throw new Error("no dashItem … </nav> region found");
  return src.slice(from, to);
};
const ITEM = new RegExp(String.raw`item\('([a-z]+)'`, 'g');
const screens = (rail) => [...rail.matchAll(ITEM)].map((m) => m[1]);
const plainScreens = screens(railOf(plain));
const reactScreens = screens(railOf(react));

ok(plainScreens.join(' → ') === reactScreens.join(' → '),
  'both rails render the same screens in the same order',
  `plain [${plainScreens}] vs react [${reactScreens}]`);

ok(plainScreens[0] === 'adm' && reactScreens[0] === 'adm',
  'Dashboard is first in both rails, above the WORKSPACE group',
  `plain [${plainScreens}] vs react [${reactScreens}]`);

/* Without this, a region that failed to match reads as a pass: two empty lists
   are equal, and [][0] === undefined never equals 'adm' loudly. */
ok(plainScreens.length >= 5, 'the rail region was found — it lists every screen',
  `only [${plainScreens}] matched, so the order checks above proved nothing`);

/* The account actions must not be back in the nav. */
for (const [name, nav] of [['dependency-free', plainNav], ['React', reactNav]]) {
  ok(!/My Profile/i.test(nav) && !/item\('prof'/.test(nav),
    `the ${name} rail does not duplicate My Profile — the avatar menu opens it`);
  ok(!/Sign out/i.test(nav) && !/signOut|\/logout/.test(nav),
    `the ${name} rail does not duplicate Sign out — the avatar menu does it`);
}

/* My Profile is HIDDEN, not gone: the server still declares it, so the command
   palette finds it and the avatar menu can open it. Both are how you get there
   now, and both read the same list. */
const api = read('src/api.js');
ok(/key: 'profile'/.test(api),
  "the SERVER still declares the profile screen — ⌘K and the avatar menu reach it");
ok(/#acctProfile'\)\.onclick = \(\) => \{ close\(\); S\.screen = 'prof'/.test(plain),
  'the dependency-free avatar menu opens the profile screen');
ok(/onProfile=\{\(\) => setScreen\('prof'\)\}/.test(react),
  'the React avatar menu opens the profile screen');

/* The chat link moved down to the footer, in both clients, and it is styled —
   it left the .nav a rules behind when it left the nav. */
const footerOf = (src, tag) => {
  const from = src.indexOf(tag);
  return src.slice(from, from + 700);
};
for (const [name, footer] of [
  ['dependency-free', footerOf(plain, '<div class="userbox">')],
  ['React', footerOf(react, '<div className="userbox">')],
]) {
  ok(/chatlink/.test(footer) && /toChat/.test(footer),
    `the ${name} chat link sits in the rail footer, beside the account`);
}

const css = ['public/theme.css', 'public/styles.css'].map(read).join('\n');
for (const cls of ['chatlink', 'lb']) {
  ok(css.includes(`.${cls}`),
    `.${cls} is defined in a shared stylesheet — the footer link is not a bare <a>`);
}

console.log(`\n  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
