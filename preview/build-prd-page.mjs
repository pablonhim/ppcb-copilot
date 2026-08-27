// Renders PPCBank_Enterprise_AI_Copilot_PRD.md into a designed, self-contained HTML page.
// Uses a real Markdown parser so the 260+ table rows are never hand-transcribed.
import fs from "node:fs";
import path from "node:path";
import { marked } from "marked";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "PPCBank_Enterprise_AI_Copilot_PRD.md");
const OUT = path.join(ROOT, "PPCBank_Copilot_PRD.html");

const md = fs.readFileSync(SRC, "utf8");

// ---- Slice the source: front matter | (drop the MD's own TOC) | body ----
const tocAt = md.indexOf("## Table of Contents");
const bodyAt = md.indexOf("\n# 1. Executive Summary");
if (tocAt < 0 || bodyAt < 0) throw new Error("PRD structure changed — cannot locate TOC or body anchor");

const frontMd = md.slice(0, tocAt).trim();
const bodyMd = md.slice(bodyAt).trim();

marked.setOptions({ gfm: true, breaks: false, mangle: false, headerIds: false });

// ---- Heading handling: stable ids, mono clause-number gutter, TOC harvest ----
const toc = [];
const used = new Map();
const slug = (s) => {
  let base = s.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "section";
  const n = (used.get(base) || 0) + 1;
  used.set(base, n);
  return n === 1 ? base : `${base}-${n}`;
};

// Splits "1.3 Root cause analysis" / "F-05 — Deterministic..." into clause number + title.
const splitClause = (inner) => {
  const m = inner.match(/^(\d+\.\d+|\d+\.|F-\d{2}|NFR|Appendix\s+[A-Z])\s*(?:—\s*)?([\s\S]*)$/);
  return m ? { num: m[1].replace(/\.$/, ""), title: m[2] } : { num: "", title: inner };
};

const renderBody = (source) => {
  let html = marked.parse(source);
  html = html.replace(/<h([12])>([\s\S]*?)<\/h\1>/g, (_all, lvl, inner) => {
    const { num, title } = splitClause(inner.trim());
    const plain = inner.replace(/<[^>]+>/g, "").trim();
    const id = slug(plain);
    toc.push({ level: Number(lvl), id, num, title: title.replace(/<[^>]+>/g, "").trim() });
    const gutter = num ? `<span class="hnum">${num}</span>` : "";
    return `<h${lvl} id="${id}" class="h${lvl}${num ? " has-num" : ""}">${gutter}<span class="htext">${title}</span></h${lvl}>`;
  });
  return html;
};

let body = renderBody(bodyMd);
let front = marked.parse(frontMd);

// ---- Tables: horizontal scroll container so the page body never scrolls sideways ----
const wrapTables = (h) => h.replace(/<table>/g, '<div class="tw"><table>').replace(/<\/table>/g, "</table></div>");
body = wrapTables(body);
front = wrapTables(front);

// ---- Encode state in form, not just text: magnitude + priority chips, clause-code cells ----
const MAGNITUDE = { Critical: "crit", High: "high", Highest: "high", Medium: "med", Low: "low" };
const PRIORITY = { M: ["must", "Must"], S: ["should", "Should"], C: ["could", "Could"] };
const CODE_CELL = /^(?:F-\d{2}\.\d+|NFR-\d+|R-\d+|D-\d+|KR-\d+\.\d+|RC-\d+|OBJ-\d+|PP-\d+|OQ-\d+|WF-\d+|BR-[A-Z]+-\d+|PRD-\d+)$/;

body = body.replace(/<td>([^<>]*)<\/td>/g, (all, raw) => {
  const t = raw.trim();
  if (PRIORITY[t]) return `<td class="c-pri"><span class="chip ${PRIORITY[t][0]}">${PRIORITY[t][1]}</span></td>`;
  if (MAGNITUDE[t]) return `<td class="c-mag"><span class="mag ${MAGNITUDE[t]}">${t}</span></td>`;
  if (CODE_CELL.test(t)) return `<td class="c-code"><code class="rid">${t}</code></td>`;
  return all;
});

// ---- The codegen prompt: its own scrollable, labelled panel ----
body = body.replace(
  /<pre><code class="language-text">([\s\S]*?)<\/code><\/pre>/,
  (_all, code) =>
    `<figure class="promptbox">
      <figcaption><span class="pb-label">UI code generation prompt</span><button class="pb-copy" type="button" data-copy>Copy prompt</button></figcaption>
      <pre><code class="language-text">${code}</code></pre>
    </figure>`
);

// ---- Sticky contents rail ----
const tocHtml = toc
  .map((t) => `<a class="t${t.level}" href="#${t.id}" data-target="${t.id}">${t.num ? `<span class="tnum">${t.num}</span>` : ""}<span class="tlabel">${t.title}</span></a>`)
  .join("\n");

const page = `<title>PPCBank Enterprise AI Copilot</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&family=Spectral:ital,wght@0,400;0,500;0,600;1,400&display=swap">
<style>
/* ---------- tokens: light is the complete set; dark redefines tokens only ---------- */
:root{
  --paper:#F6F7F4; --card:#FFFFFF; --sunk:#EFF2EC;
  --ink:#15201B; --ink-2:#55635C; --ink-3:#7C8A82;
  --rule:#DBE1D9; --rule-2:#E9EDE6;
  --ledger:#1E5C44; --ledger-ink:#123A2B; --ledger-soft:#E3EDE7;
  --stamp:#A0301E; --stamp-soft:#F7E5E1;
  --pending:#7A5E14; --pending-soft:#F4EAD3;
  --low:#4B5D6B; --low-soft:#E6EBEF;
  --shadow:0 1px 2px rgba(21,32,27,.06), 0 8px 24px -16px rgba(21,32,27,.18);
  --sans:"IBM Plex Sans",ui-sans-serif,system-ui,"Segoe UI",sans-serif;
  --serif:"Spectral",Georgia,"Times New Roman",serif;
  --mono:"IBM Plex Mono",ui-monospace,"SFMono-Regular",Consolas,monospace;
}
@media (prefers-color-scheme:dark){
  :root:not([data-theme="light"]){
    --paper:#0D1411; --card:#141D19; --sunk:#111A16;
    --ink:#E7ECE7; --ink-2:#9DABA3; --ink-3:#77857C;
    --rule:#25322B; --rule-2:#1A241F;
    --ledger:#68CB9E; --ledger-ink:#9FE0C1; --ledger-soft:#132A20;
    --stamp:#E8907B; --stamp-soft:#2E1916;
    --pending:#DBBA62; --pending-soft:#2B2312;
    --low:#9DB4C4; --low-soft:#1A242B;
    --shadow:0 1px 2px rgba(0,0,0,.5), 0 8px 24px -16px rgba(0,0,0,.7);
  }
}
:root[data-theme="dark"]{
  --paper:#0D1411; --card:#141D19; --sunk:#111A16;
  --ink:#E7ECE7; --ink-2:#9DABA3; --ink-3:#77857C;
  --rule:#25322B; --rule-2:#1A241F;
  --ledger:#68CB9E; --ledger-ink:#9FE0C1; --ledger-soft:#132A20;
  --stamp:#E8907B; --stamp-soft:#2E1916;
  --pending:#DBBA62; --pending-soft:#2B2312;
  --low:#9DB4C4; --low-soft:#1A242B;
  --shadow:0 1px 2px rgba(0,0,0,.5), 0 8px 24px -16px rgba(0,0,0,.7);
}

*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{
  margin:0; background:var(--paper); color:var(--ink);
  font-family:var(--sans); font-size:15px; line-height:1.65;
  font-feature-settings:"kern" 1;
}

/* reading progress — a hairline, not a bar */
#prog{position:fixed;top:0;left:0;height:2px;width:0;background:var(--ledger);z-index:60}

/* ---------- shell ---------- */
.wrap{max-width:1260px;margin:0 auto;padding:0 32px 96px}
.band{
  display:flex;align-items:center;justify-content:space-between;gap:16px;
  padding:14px 0;border-bottom:1px solid var(--rule);
  font-family:var(--mono);font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:var(--ink-3);
}
.band b{color:var(--ledger);font-weight:500}
.band .seal{display:inline-flex;align-items:center;gap:7px}
.band .dot{width:6px;height:6px;border-radius:50%;background:var(--ledger);flex:none}

/* ---------- masthead ---------- */
.masthead{padding:52px 0 40px;border-bottom:2px solid var(--ink);max-width:none}
.masthead h1{
  font-family:var(--serif);font-weight:600;font-size:clamp(2.1rem,4.6vw,3.4rem);
  line-height:1.06;letter-spacing:-.015em;margin:0 0 18px;text-wrap:balance;max-width:22ch;
}
.masthead > p{
  font-family:var(--serif);font-size:clamp(1.02rem,1.7vw,1.22rem);font-style:italic;
  color:var(--ink-2);line-height:1.5;margin:0 0 34px;max-width:56ch;
}
.masthead thead{display:none}
.masthead .tw{overflow:visible;border:0;margin:0}
.masthead table{
  width:100%;border-collapse:collapse;display:grid;
  grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:0 40px;
}
.masthead tbody,.masthead tr{display:contents}
.masthead td{
  border:0;border-top:1px solid var(--rule-2);padding:9px 0;font-size:13.5px;line-height:1.5;
}
.masthead td:first-child{
  font-family:var(--mono);font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;
  color:var(--ink-3);padding-top:11px;
}
.masthead td:first-child strong{font-weight:500;color:var(--ink-3)}
.masthead td:last-child{color:var(--ink);padding-bottom:11px}
.masthead td code{font-size:11.5px}
.masthead blockquote{
  margin:34px 0 0;padding:20px 24px;background:var(--sunk);
  border:1px solid var(--rule);border-left:3px solid var(--pending);border-radius:2px;
}
.masthead blockquote p{margin:0;font-size:13.5px;line-height:1.62;color:var(--ink-2);max-width:none}
.masthead blockquote strong{color:var(--ink)}

/* ---------- two-column body ---------- */
.cols{display:grid;grid-template-columns:236px minmax(0,1fr);gap:56px;align-items:start;padding-top:44px}

/* ---------- contents rail ---------- */
.rail{position:sticky;top:22px;max-height:calc(100vh - 44px);display:flex;flex-direction:column;min-width:0}
.rail h2{
  font-family:var(--mono);font-size:10px;letter-spacing:.16em;text-transform:uppercase;
  color:var(--ink-3);margin:0 0 12px;padding-bottom:10px;border-bottom:1px solid var(--rule);font-weight:500;
}
.rail nav{overflow-y:auto;display:flex;flex-direction:column;gap:1px;padding-right:6px;scrollbar-width:thin}
.rail a{
  display:flex;gap:9px;text-decoration:none;color:var(--ink-2);
  padding:4px 8px 4px 9px;border-left:2px solid transparent;border-radius:0 2px 2px 0;line-height:1.35;
}
.rail a:hover{color:var(--ink);background:var(--sunk)}
.rail a.t1{font-size:13px;font-weight:500;color:var(--ink);margin-top:9px}
.rail a.t1:first-child{margin-top:0}
.rail a.t2{font-size:12px;padding-left:19px}
.rail .tnum{font-family:var(--mono);font-size:10px;color:var(--ink-3);flex:none;padding-top:2px;font-variant-numeric:tabular-nums}
.rail a.active{border-left-color:var(--ledger);color:var(--ledger-ink);background:var(--ledger-soft)}
.rail a.active .tnum{color:var(--ledger)}
.rail a:focus-visible{outline:2px solid var(--ledger);outline-offset:1px}

/* ---------- prose ---------- */
.prose{min-width:0}
.prose > *{max-width:74ch}
.prose .tw,.prose .promptbox,.prose pre{max-width:none}
.prose p,.prose li{font-size:15px;line-height:1.68}
.prose p{margin:0 0 15px}
.prose h1,.prose h2,.prose h3,.prose h4{text-wrap:balance;letter-spacing:-.01em}
.prose .h1{
  font-family:var(--serif);font-weight:600;font-size:clamp(1.55rem,2.9vw,2.1rem);line-height:1.14;
  margin:76px 0 26px;padding-top:22px;border-top:2px solid var(--ink);
  display:grid;grid-template-columns:auto 1fr;gap:16px;align-items:baseline;
}
.prose .h1:first-child{margin-top:0}
.prose .h2{
  font-family:var(--serif);font-weight:600;font-size:1.24rem;line-height:1.28;
  margin:46px 0 15px;display:grid;grid-template-columns:auto 1fr;gap:13px;align-items:baseline;
}
.prose .hnum{
  font-family:var(--mono);font-weight:400;font-size:.62em;letter-spacing:.02em;
  color:var(--ledger);font-variant-numeric:tabular-nums;
}
.prose .h1 .hnum{font-size:.5em}
.prose h3{font-family:var(--sans);font-weight:600;font-size:1.02rem;margin:32px 0 11px;color:var(--ink)}
.prose h4{font-family:var(--mono);font-weight:500;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-3);margin:28px 0 10px}
.prose strong{font-weight:600}
.prose em{font-style:italic}
.prose a{color:var(--ledger-ink);text-decoration:underline;text-decoration-color:var(--rule);text-underline-offset:2px}
.prose a:hover{text-decoration-color:var(--ledger)}
.prose ul,.prose ol{margin:0 0 16px;padding-left:22px}
.prose li{margin:0 0 7px}
.prose li::marker{color:var(--ink-3);font-family:var(--mono);font-size:.86em}
.prose hr{border:0;border-top:1px solid var(--rule);margin:44px 0}

.prose blockquote{
  margin:22px 0;padding:16px 20px;background:var(--ledger-soft);
  border:0;border-left:3px solid var(--ledger);border-radius:0 2px 2px 0;
}
.prose blockquote p{margin:0 0 9px;font-family:var(--serif);font-size:15.5px;line-height:1.58;color:var(--ink)}
.prose blockquote p:last-child{margin:0}

.prose code{
  font-family:var(--mono);font-size:.845em;background:var(--sunk);
  border:1px solid var(--rule-2);border-radius:2px;padding:.1em .34em;
}
.prose pre{
  background:var(--sunk);border:1px solid var(--rule);border-radius:3px;
  padding:16px 18px;overflow-x:auto;margin:20px 0;
}
.prose pre code{
  background:none;border:0;padding:0;font-size:12px;line-height:1.6;color:var(--ink-2);
  white-space:pre;display:block;
}

/* ---------- tables ---------- */
.tw{overflow-x:auto;margin:22px 0;border:1px solid var(--rule);border-radius:3px;background:var(--card)}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
thead th{
  background:var(--sunk);text-align:left;font-family:var(--mono);font-weight:500;
  font-size:10px;letter-spacing:.11em;text-transform:uppercase;color:var(--ink-3);
  padding:10px 14px;border-bottom:1px solid var(--rule);white-space:nowrap;
}
tbody td{padding:10px 14px;border-bottom:1px solid var(--rule-2);font-size:13.4px;line-height:1.55;vertical-align:top}
tbody tr:last-child td{border-bottom:0}
tbody tr:hover{background:var(--sunk)}
td code{font-size:11.5px}
td.c-code,td.c-pri,td.c-mag{white-space:nowrap}
code.rid{
  font-family:var(--mono);font-size:11.5px;font-weight:500;color:var(--ledger-ink);
  background:var(--ledger-soft);border:1px solid transparent;border-radius:2px;padding:.14em .4em;
}

/* chips: state carried by form as well as label */
.chip,.mag{
  display:inline-block;font-family:var(--mono);font-size:9.5px;font-weight:500;
  letter-spacing:.09em;text-transform:uppercase;padding:.28em .55em;border-radius:2px;white-space:nowrap;
}
.chip.must{background:var(--ledger);color:var(--card)}
.chip.should{background:var(--ledger-soft);color:var(--ledger-ink);box-shadow:inset 0 0 0 1px var(--ledger)}
.chip.could{background:transparent;color:var(--ink-3);box-shadow:inset 0 0 0 1px var(--rule)}
.mag.crit{background:var(--stamp);color:var(--card)}
.mag.high{background:var(--stamp-soft);color:var(--stamp);box-shadow:inset 0 0 0 1px var(--stamp)}
.mag.med{background:var(--pending-soft);color:var(--pending);box-shadow:inset 0 0 0 1px var(--pending)}
.mag.low{background:var(--low-soft);color:var(--low);box-shadow:inset 0 0 0 1px var(--rule)}

/* ---------- codegen prompt panel ---------- */
.promptbox{margin:26px 0;border:1px solid var(--rule);border-radius:3px;background:var(--card);overflow:hidden}
.promptbox figcaption{
  display:flex;align-items:center;justify-content:space-between;gap:14px;
  padding:11px 16px;background:var(--sunk);border-bottom:1px solid var(--rule);
}
.pb-label{font-family:var(--mono);font-size:10px;letter-spacing:.13em;text-transform:uppercase;color:var(--ink-3)}
.pb-copy{
  font-family:var(--mono);font-size:10px;letter-spacing:.09em;text-transform:uppercase;
  background:var(--card);color:var(--ledger-ink);border:1px solid var(--rule);
  border-radius:2px;padding:5px 11px;cursor:pointer;
}
.pb-copy:hover{border-color:var(--ledger);background:var(--ledger-soft)}
.pb-copy:focus-visible{outline:2px solid var(--ledger);outline-offset:1px}
.promptbox pre{margin:0;border:0;border-radius:0;max-height:62vh;overflow:auto;background:var(--card)}
.promptbox pre code{font-size:11.5px;line-height:1.62}

/* ---------- responsive ---------- */
@media (max-width:1020px){
  .cols{grid-template-columns:1fr;gap:0}
  .rail{position:static;max-height:none;margin-bottom:40px;padding-bottom:24px;border-bottom:1px solid var(--rule)}
  .rail nav{max-height:280px}
  .prose > *{max-width:none}
}
@media (max-width:640px){
  .wrap{padding:0 18px 64px}
  .masthead{padding:34px 0 28px}
  .masthead table{grid-template-columns:1fr;gap:0}
  .band{font-size:9.5px;letter-spacing:.1em;flex-wrap:wrap;gap:8px}
  .prose .h1{margin-top:54px}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
:target{scroll-margin-top:26px}
</style>

<div id="prog"></div>
<div class="wrap">
  <div class="band">
    <span class="seal"><span class="dot"></span>Controlled document &nbsp;·&nbsp; <b>PRD v1.0</b></span>
    <span>KOSIGN &nbsp;·&nbsp; Enterprise Banking &nbsp;·&nbsp; Draft for CEO / client review</span>
  </div>

  <header class="masthead">${front}</header>

  <div class="cols">
    <aside class="rail">
      <h2>Contents</h2>
      <nav id="toc">${tocHtml}</nav>
    </aside>
    <main class="prose">${body}</main>
  </div>
</div>

<script>
(function () {
  // reading progress
  var prog = document.getElementById("prog");
  function onScroll() {
    var h = document.documentElement;
    var max = h.scrollHeight - h.clientHeight;
    prog.style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + "%";
  }
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // scroll-spy on the contents rail
  var links = [].slice.call(document.querySelectorAll("#toc a"));
  var map = {};
  links.forEach(function (a) { map[a.dataset.target] = a; });
  var heads = [].slice.call(document.querySelectorAll(".prose .h1, .prose .h2"));
  var current = null;
  function spy() {
    var best = null;
    for (var i = 0; i < heads.length; i++) {
      if (heads[i].getBoundingClientRect().top <= 120) best = heads[i]; else break;
    }
    if (!best) best = heads[0];
    if (!best || best === current) return;
    current = best;
    links.forEach(function (a) { a.classList.remove("active"); });
    var a = map[best.id];
    if (a) {
      a.classList.add("active");
      var nav = document.getElementById("toc");
      if (nav.scrollHeight > nav.clientHeight) {
        var t = a.offsetTop - nav.clientHeight / 2;
        if (Math.abs(nav.scrollTop - t) > 40) nav.scrollTop = t;
      }
    }
  }
  addEventListener("scroll", spy, { passive: true });
  spy();

  // copy the codegen prompt — falls back to selecting it when clipboard is blocked
  var btn = document.querySelector("[data-copy]");
  if (btn) {
    btn.addEventListener("click", function () {
      var code = document.querySelector(".promptbox pre code");
      if (!code) return;
      var done = function () { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy prompt"; }, 1800); };
      var fail = function () {
        try {
          var r = document.createRange(); r.selectNodeContents(code);
          var s = getSelection(); s.removeAllRanges(); s.addRange(r);
          btn.textContent = "Selected — press Ctrl+C";
        } catch (e) { btn.textContent = "Select manually"; }
        setTimeout(function () { btn.textContent = "Copy prompt"; }, 2600);
      };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code.textContent).then(done, fail);
        } else fail();
      } catch (e) { fail(); }
    });
  }
})();
</script>
`;

fs.writeFileSync(OUT, page);
const kb = (Buffer.byteLength(page) / 1024).toFixed(0);
console.log(`wrote ${path.basename(OUT)}  ${kb} KB`);
console.log(`toc entries: ${toc.length}  (h1: ${toc.filter((t) => t.level === 1).length}, h2: ${toc.filter((t) => t.level === 2).length})`);
console.log(`tables: ${(body.match(/<table>/g) || []).length}  chips: ${(body.match(/class="chip /g) || []).length}  magnitudes: ${(body.match(/class="mag /g) || []).length}  clause codes: ${(body.match(/class="rid"/g) || []).length}`);
console.log(`prompt panel: ${body.includes("promptbox") ? "yes" : "MISSING"}`);
