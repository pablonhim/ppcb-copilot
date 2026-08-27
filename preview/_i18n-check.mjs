/* Korean coverage check. Extracts every UI-facing content string from the
   component's data layer and verifies the embedded KO dictionary covers it.
   Run after editing any answer, form, or scope text. */
import fs from "node:fs";
const src = fs.readFileSync("PPCBank_Copilot_Workspace.jsx", "utf8");

const at = (n) => { const i = src.indexOf(n); if (i < 0) throw new Error("anchor: " + n); return i; };
const cut = (a, b) => src.slice(at(a), at(b));

/* DOCS and attachment file contents are excluded on purpose: the copilot
   answers in the user's language but cites sources verbatim (PRD F-02.7). */
const region = [
  cut("const SCOPES = [", "const ROLES = {"),
  cut("const ROLES = {", "citation registry"),
  cut("const GROUPWARE = {", "const GW_LINKS = {"),
  cut("const GW_LINKS = {", "answers */"),
  cut("const ANSWERS = {", "/* Keyword routing"),
  cut("const SHORTCUTS = [", "const EMPTY_ANSWER"),
].join("\n");

const attNotes = [...cut("const ATTACHMENTS = {", "const GW_LINKS = {").matchAll(/note:\s*"([^"]+)"/g)].map((m) => m[1]);

const keys = ["summary", "text", "title", "label", "desc", "hint", "note", "reason",
  "resultNote", "placeholder", "intro", "routesTo", "body", "user", "branch", "tag",
  "scope", "route", "question", "reporter", "claim", "meta", "why", "finding", "owner", "approvedBy"];
const need = new Set(attNotes);
for (const k of keys)
  for (const m of region.matchAll(new RegExp(k + ':\\s*"((?:[^"\\\\]|\\\\.)*)"', "g"))) need.add(m[1]);
for (const m of region.matchAll(/options:\s*\[([^\]]*)\]/g))
  for (const o of m[1].matchAll(/"([^"]+)"/g)) need.add(o[1]);

const koBlock = cut("const KO = {", "const LangCtx");
const have = new Set([...koBlock.matchAll(/"((?:[^"\\]|\\.)*)"\s*:/g)].map((m) => m[1]));

const SKIP = [/^\d[\d\s]+$/, /^ACT-\d+$/, /^(Sokha Lim|Dara Kem|Vannak So)$/, /^(guide|required|ai)$/, /^PHNOM PENH/, /^Subject: /,
  /^Approved by the Operations Committee/, /^All card activation exceptions shall be/,
  /^Telephone requests to CCD for channel reset are discontinued\.$/, /^https?:/, /^(USD |GW-)/,
  /^(On-Premise Llama|DeepSeek-R1|Claude 3.5 Sonnet)/];

const list = [...need].filter((x) => x);
const missing = list.filter((s) => !have.has(s) && !SKIP.some((re) => re.test(s)));
const skipped = list.filter((s) => SKIP.some((re) => re.test(s)));

console.log(`content strings ${list.length} · translated ${have.size} · source-verbatim ${skipped.length} · MISSING ${missing.length}`);
if (missing.length) { console.log("\n--- MISSING KOREAN ---"); missing.forEach((s) => console.log("  " + JSON.stringify(s))); process.exitCode = 1; }
else console.log("full Korean coverage");
