/**
 * A querySelector result must never be treated as a list.
 *
 * Both dependency-free clients define two helpers:
 *
 *   $(sel)   ->  querySelector      ONE element, or null
 *   $$(sel)  ->  querySelectorAll   an array
 *
 * They differ by a single character, and `$(...)` has no `.forEach`, so the
 * mistake is not a wrong result — it is a TypeError that takes the whole screen
 * down with it, because these calls sit inside the try/catch that paints the
 * page. A dead category chip and a dead language switch look nothing alike from
 * the outside, but they were the same typo.
 *
 * This check exists because that typo shipped four times in one day, in four
 * different features, and nothing noticed. It was introduced mechanically:
 * String.prototype.replace() treats `$$` in the REPLACEMENT as an escape for a
 * literal `$`, so every patch that inserted `$$(` through a string replacement
 * silently wrote `$(`. Nothing in the suite looked at the clients' JavaScript,
 * so all four went out.
 *
 *   node test/selectors.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['public/app.js', 'public/chat.js'];

/* Array methods that prove the author expected a LIST. `.length` is deliberately
 * not here: an Element has no length either, but plenty of legitimate code reads
 * `.length` off something else on the same line. */
const LIST_METHODS = ['forEach', 'map', 'filter', 'find', 'some', 'every', 'slice', 'reduce'];

const pattern = new RegExp(
  // a `$(` not preceded by another `$`, its argument list, then a list method
  String.raw`(?<![$\w])\$\((?:"[^"]*"|'[^']*'|\x60[^\x60]*\x60)[^)]*\)\.(${LIST_METHODS.join('|')})\b`,
  'g',
);

let found = 0;
for (const rel of FILES) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) continue;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    for (const m of line.matchAll(pattern)) {
      found++;
      console.log(`  FAIL  ${rel}:${i + 1} uses $(...).${m[1]} — $() returns ONE element; use $$()`);
      console.log(`        ${line.trim()}`);
    }
  });
}

const scanned = FILES.filter((f) => fs.existsSync(path.join(ROOT, f)));
console.log(`\n${scanned.length} dependency-free client file(s) scanned for single-element selectors used as lists`);

if (!found) {
  console.log('\n  PASS  every selector used as a list is $$(), not $()');
  process.exit(0);
}
console.log(`\n  FAIL  ${found} selector(s) would throw at runtime and blank the screen they are on.`);
process.exit(1);
