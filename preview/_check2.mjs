import fs from "node:fs";
const src = fs.readFileSync("PPCBank_Copilot_Workspace.jsx", "utf8");
const set = (re, i = 1) => new Set([...src.matchAll(re)].map((m) => m[i]));

const cites = set(/"([a-z0-9.\-]+)":\s*\{\s*doc:\s*"([a-z0-9\-]+)",\s*section:/g);
const secs = set(/^      "([^"]+)":\s*\{\n\s*crumb:/gm);
const citeDocs = [...src.matchAll(/"([a-z0-9.\-]+)":\s*\{\s*doc:\s*"([a-z0-9\-]+)",\s*section:\s*"([^"]+)"/g)];
const docKeys = set(/^  "([a-z0-9\-]+)":\s*\{\n\s*kind:/gm);
const forms = set(/^  "([A-Z]{3}-\d{2})":\s*\{\n\s*code:/gm);
const links = set(/^  (\w+):\s*\{ label: "/gm);
const atts = set(/^  "([a-z\-]+)":\s*\{\n\s*name:/gm);

const ok = (n, c, extra = "") => console.log((c ? "ok   " : "BAD  ") + n + (extra ? "  " + extra : ""));

ok(`${cites.size} citations defined`, cites.size > 0);
ok(`${docKeys.size} documents (${[...docKeys].join(", ")})`, docKeys.size >= 3);
ok("every citation resolves to a section", citeDocs.every((c) => secs.has(c[3])),
  citeDocs.filter((c) => !secs.has(c[3])).map((c) => c[1]).join(", "));
ok("every citation's doc exists", citeDocs.every((c) => docKeys.has(c[2])),
  citeDocs.filter((c) => !docKeys.has(c[2])).map((c) => c[2]).join(", "));

const usedForms = set(/form:\s*"([A-Z]{3}-\d{2})"/g);
ok(`${forms.size} forms defined, ${usedForms.size} referenced`, [...usedForms].every((f) => forms.has(f)),
  [...usedForms].filter((f) => !forms.has(f)).join(", "));

const usedLinks = new Set([...src.matchAll(/items:\s*\[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/"([a-z\-]+)"/g)].map((x) => x[1])));
const linkRefs = [...usedLinks].filter((k) => links.has(k) || atts.has(k));
ok("link/attachment block items all resolve", linkRefs.length === usedLinks.size,
  [...usedLinks].filter((k) => !links.has(k) && !atts.has(k)).join(", "));

const usedAtts = new Set([...src.matchAll(/attachments:\s*\[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/"([a-z\-]+)"/g)].map((x) => x[1])));
ok(`${atts.size} attachments defined, ${usedAtts.size} referenced`, [...usedAtts].every((a) => atts.has(a)),
  [...usedAtts].filter((a) => !atts.has(a)).join(", "));

const types = new Set([...src.matchAll(/type:\s*"(xlsx|docx|pdf|png|jpg)"/g)].map((m) => m[1]));
ok(`attachment formats present: ${[...types].sort().join(", ")}`, types.size === 5);

const answers = [...src.matchAll(/^  ([a-z]+):\s*\{$/gm)].map((m) => m[1]);
ok(`${answers.length} answers: ${answers.join(", ")}`, answers.includes("notice") && answers.includes("gwform"));
