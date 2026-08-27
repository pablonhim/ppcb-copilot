import fs from "node:fs";
const s = fs.readFileSync("PPCBank_Copilot_Workspace.jsx", "utf8");
const cut = (a, b) => s.slice(s.indexOf(a), s.indexOf(b));

/* every human-readable string that lives in the console's data tables */
const admin = cut("const TOP_SOPS", "const LANGS = [");
const need = new Set();
const KEYS = [
  "label", "value", "unit", "name", "every", "last",
  "title", "body", "cta", "done", "a", "b", "result", "text", "limit",
  "topic", "note", "owner", "branch", "query",
];
for (const k of KEYS)
  for (const m of admin.matchAll(new RegExp(k + ':\\s*"([^"]+)"', "g"))) need.add(m[1]);
/* bare entries in string arrays, e.g. CATEGORIES */
for (const m of admin.matchAll(/^  "([^"]+)",$/gm)) need.add(m[1]);

const ko = cut("const KO = {", "const LangCtx");
const have = new Set([...ko.matchAll(/"((?:[^"\\]|\\.)*)"\s*:/g)].map((m) => m[1]));

/* Codes, paths, hostnames and filenames must read the same in every language —
   translating them stops them pointing at the same thing. */
const SKIP = [
  /^\d/,
  /\.(pdf|html|xlsx|docx|jpg|jpeg|png)$/i,
  /^(PUBLIC_INTERNAL|DEPARTMENT|RESTRICTED|CONFIDENTIAL)$/,
  /^Operational$/, /^Files$/, /^Active$/,
  /^\/\//, /^svc_/, /^ppcb-/,
  /^Claude/, /^On-Premise Llama/,
];
const missing = [...need].filter((x) => !have.has(x) && !SKIP.some((r) => r.test(x)));

console.log(`admin data strings ${need.size} · untranslated ${missing.length}`);
missing.forEach((m) => console.log("  " + JSON.stringify(m)));
