import fs from "node:fs";
const src = fs.readFileSync("PPCBank_Copilot_Workspace.jsx", "utf8");
const ui = src.slice(src.indexOf("/* ---------------------------------------------------------------- helpers */"));

const ALLOW = [
  /^(PPCBank Copilot|SLA|EN|KO|PDF|HTML|CAF-02|B1\.7\.3)$/,
  /^CAF-02 — completed example$/,   // mock screenshot label = file content
  /^Fees \d{4}$/,
];
const hits = [];

ui.split("\n").forEach((line, i) => {
  // JSX text nodes between tags
  for (const m of line.matchAll(/>([^<>{}\n]{4,80})</g)) {
    const txt = m[1].trim();
    if (!txt || !/[a-z]/.test(txt)) continue;
    if (/^[\d\s.,%·/—–-]+$/.test(txt)) continue;
    if (ALLOW.some((re) => re.test(txt))) continue;
    hits.push({ line: i + 1, kind: "text", txt });
  }
  // literal title / placeholder / aria-label attributes
  for (const m of line.matchAll(/(?:title|placeholder|aria-label)="([^"]{4,80})"/g)) {
    if (ALLOW.some((re) => re.test(m[1]))) continue;
    hits.push({ line: i + 1, kind: "attr", txt: m[1] });
  }
});

if (!hits.length) {
  console.log("no unwrapped English render sites found");
} else {
  console.log(`${hits.length} possible unwrapped strings:\n`);
  hits.forEach((h) => console.log(`  L${String(h.line).padStart(4)} [${h.kind}] ${h.txt}`));
}
