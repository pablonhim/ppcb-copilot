/**
 * Every class the React client renders must exist in the SHARED stylesheets.
 *
 * Both front ends import the same theme.css / styles.css / chat.css, so a class
 * name that only one of them uses is invisible drift: the React screen renders
 * unstyled and reads as a CSS bug rather than a typo. This check exists because
 * it found exactly that — `.cv` / `.cg` in the chat rail where the approved
 * mockup defines `.conv` / `.grp`.
 *
 *   node test/classnames.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Classes the mockup carries as MARKERS rather than styling hooks: the
 * dependency-free client selects on them (`$$('.chip.type')`), and the React
 * client keeps them so the two trees match. They are deliberately unstyled.
 */
const MARKERS = new Set(['type']);

const sheets = ['public/theme.css', 'public/styles.css', 'public/chat.css'];
const css = sheets.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
const defined = new Set([...css.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]));

const webSrc = path.join(ROOT, 'web/src');
if (!fs.existsSync(webSrc)) {
  console.log('web/src is absent — nothing to check (the React client is optional)');
  process.exit(0);
}

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(d, e.name))
    : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []);

const used = new Map();
for (const f of walk(webSrc)) {
  const src = fs.readFileSync(f, 'utf8');
  // className="a b" and className={`a ${x} b`} — interpolations are dropped,
  // since a computed class is checked wherever its literal is written.
  for (const m of src.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
    const raw = (m[1] ?? m[2] ?? '').replace(/\$\{[^}]*\}/g, ' ');
    for (const c of raw.split(/[\s'"]+/).filter(Boolean)) {
      if (!used.has(c)) used.set(c, new Set());
      used.get(c).add(path.relative(ROOT, f).split(path.sep).join('/'));
    }
  }
}

const orphans = [...used.entries()]
  .filter(([c]) => !defined.has(c) && !MARKERS.has(c))
  .sort(([a], [b]) => a.localeCompare(b));

console.log(`${used.size} class names used by the React client · ${defined.size} defined in ${sheets.length} shared stylesheets`);

if (!orphans.length) {
  console.log('\n  PASS  every class the React client renders is defined in the shared stylesheets');
  process.exit(0);
}

console.log(`\n  FAIL  ${orphans.length} class name(s) are not in the shared stylesheets:`);
for (const [c, files] of orphans) console.log(`          .${c}  <-  ${[...files].join(', ')}`);
console.log('\n        Either the class is a typo for one the mockup defines, or it is a new');
console.log('        component that belongs in public/styles.css so BOTH clients get it.');
process.exit(1);
