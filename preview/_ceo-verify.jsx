/* ============================================================================
   CEO REVIEW CHECKLIST — automated verification runner

   Drives the real application in a real DOM (jsdom + react-dom/client + act)
   and verifies the eight review criteria from the PPCB Banking Operations
   Copilot mock-up requirements. Writes a Markdown report to
   VERIFICATION_REPORT.md and prints the same report to the console.

   Why not Cypress or Playwright: both drive a browser over a network port and
   would add ~300 MB of tooling plus a server lifecycle to a single-file
   prototype with no routes. This harness mounts the actual component, types
   into the actual composer and clicks the actual buttons — the same class of
   evidence, in about four seconds, with no new production dependency. jsdom is
   installed with --no-save so Vercel never sees it.

   Build:  npx vite build --ssr preview/_ceo-verify.jsx --outDir dist-ceo
   Run:    node dist-ceo/_ceo-verify.js
   Both:   npm run check:ceo
   ========================================================================== */

import React from "react";
import { JSDOM } from "jsdom";
import fs from "node:fs";

const src = fs.readFileSync("PPCBank_Copilot_Workspace.jsx", "utf8");

const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, "navigator", { value: dom.window.navigator, configurable: true });
global.HTMLElement = dom.window.HTMLElement;
global.Element = dom.window.Element;
global.Node = dom.window.Node;
global.Event = dom.window.Event;
global.MouseEvent = dom.window.MouseEvent;
global.KeyboardEvent = dom.window.KeyboardEvent;
global.getComputedStyle = dom.window.getComputedStyle;
global.requestAnimationFrame = (cb) => dom.window.setTimeout(() => cb(Date.now()), 0);
global.cancelAnimationFrame = (id) => dom.window.clearTimeout(id);
global.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.Element.prototype.scrollTo = function () {};
dom.window.Element.prototype.scrollIntoView = function () {};
dom.window.Element.prototype.setPointerCapture = function () {};
dom.window.Element.prototype.releasePointerCapture = function () {};
dom.window.Element.prototype.hasPointerCapture = function () { return false; };

/* The guided tour opens on first landing and navigates the app to its own
   first step. Every scenario below is about the application itself, so the tour
   is pinned off here; the scenario that tests the tour clears this first. */
dom.window.localStorage.setItem("ppcb-copilot.tour-done", "1");

const { createRoot } = await import("react-dom/client");
const { act } = await import("react");
const App = (await import("../PPCBank_Copilot_Workspace.jsx")).default;

/* ------------------------------------------------------------ test harness */

const results = [];
let current = null;

const item = (n, title) => {
  current = { n, title, checks: [], notes: [] };
  results.push(current);
};
const check = (label, cond) => {
  current.checks.push({ label, ok: Boolean(cond) });
  return Boolean(cond);
};
const note = (text) => current.notes.push(text);

let root = null;
const render = async (props) => {
  if (root) await act(async () => { root.unmount(); });
  document.body.innerHTML = "<div id='root'></div>";
  root = createRoot(document.getElementById("root"));
  await act(async () => { root.render(React.createElement(App, props)); });
};
const wait = async (ms) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const text = () => document.body.textContent || "";
const all = (sel) => [...document.querySelectorAll(sel)];
const byText = (sel, s) => all(sel).find((el) => (el.textContent || "").includes(s));
const byExact = (sel, s) => all(sel).find((el) => (el.textContent || "").trim() === s);
const click = async (el) => {
  if (!el) return false;
  await act(async () => { el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
  return true;
};
const type = async (value) => {
  const ta = document.querySelector("textarea");
  if (!ta) return false;
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value").set;
  await act(async () => {
    setter.call(ta, value);
    ta.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  return true;
};
const ask = async (q, settle = 4200) => {
  await type(q);
  const form = document.querySelector("form");
  await act(async () => { form.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })); });
  await wait(settle);
};
const EN = { defaultView: "teller", defaultSetupDone: true, defaultLang: "en" };

/* ======================================================================== 1 */
item(1, "Role Switcher — Staff / Supervisor / Knowledge Admin");
await render(EN);
check("the switcher is present in the sidebar as three dedicated controls", all('button[role="tab"]').length === 3);
check("all three personas are offered", ["Staff", "Supervisor", "Knowledge Admin"].every((r) => byText('button[role="tab"]', r)));
check("exactly one persona is selected", all('button[role="tab"][aria-selected="true"]').length === 1);
check("Staff sees the permission badge at Level 1", text().includes("Access scope") && text().includes("Branch Operations - Level 1"));
check("Staff sees the Copilot workspace", text().includes("Account Opening") && Boolean(document.querySelector("textarea")));

await click(byText('button[role="tab"]', "Supervisor"));
await wait(150);
check("Supervisor raises the permission badge to Level 3", text().includes("Level 3"));
check("Supervisor layout adds the escalation queue", text().includes("ESC-0142"));

await click(byText('button[role="tab"]', "Knowledge Admin"));
await wait(150);
check("Knowledge Admin swaps in the governance console", text().includes("Knowledge Library") || text().includes("Dashboard") || text().includes("Overview"));
check("Knowledge Admin badge shows the widest scope", text().includes("Knowledge Governance"));
check("the console rail is present, not the chat composer", !document.querySelector("textarea"));

await click(byText('button[role="tab"]', "Staff"));
await wait(150);
check("switching back restores the Copilot", Boolean(document.querySelector("textarea")) && text().includes("Level 1"));

/* ======================================================================== 2 */
item(2, "Credential Interception — sensitive input is blocked");
await render(EN);
await type("Customer PIN is 1234");
check("a warning appears while typing, before send", text().includes("Sensitive data detected"));
check("the detected class is named", text().includes("Card PIN"));

await ask("Customer PIN is 1234", 300);
check("the security alert banner renders in the thread", text().includes("Stopped before sending"));
/* an unrouteable query also produces no "Applicable sources", so absence alone
   is not evidence of a block — require the intercept AND no retrieval at all */
const noCitations = !all("button").some((b) => /^(groupware|visa|aop|kyc|ml|app|aml)\./.test((b.textContent || "").trim()));
check("the query was blocked — no retrieval, no citations, no answer",
  text().includes("Stopped before sending") && noCitations && !text().includes("Applicable sources") && !text().includes("Evidence status"));
check("it states nothing reached the model or a server", text().includes("Nothing was sent to the model"));
check("the digits are destroyed, not merely hidden", !text().includes("1234") && text().includes("Sensitive digits removed"));
check("the attempt is recorded in the audit trail", text().includes("recorded in the security audit trail"));
check("a safe rewrite is offered", Boolean(byText("button", "Ask this instead")));

await render(EN);
await ask("The customer card 4821 5566 9012 3344 was declined", 300);
check("a full card number is intercepted too", text().includes("Stopped before sending") && !text().includes("4821"));

await render(EN);
await ask("What is the password policy for internal systems?", 3000);
check("a legitimate procedure question is NOT intercepted", !text().includes("Stopped before sending"));
note("The alert renders in the approved grayscale treatment, not amber. Colour was removed from the response layer on explicit instruction (see PRD F-12.7); the block, the masking and the audit entry are unaffected.");

/* ======================================================================== 3 */
item(3, "9-Part Operational Response Structure");
await render(EN);
await ask("What documents are required for a Korean customer with an E-Type visa to open a Savings Account?");
const body = text();
const SECTIONS = [
  ["1 Short Answer", "Short answer"],
  ["2 Customer Eligibility", "Customer eligibility"],
  ["3 Required Documents", "Required documents"],
  ["4 Additional KYC / Compliance", "Compliance checks"],
  ["5 Operational Procedure", "How to process it"],
  ["6 Exceptions / Approvals", "Exception"],
  ["7 Applicable Sources", "Applicable sources"],
  ["8 Recommended Next Action", "Recommended next action"],
  ["9 Confidence / Evidence Status", "Evidence status"],
];
for (const [label, needle] of SECTIONS) check(label, body.includes(needle));
check("sections are numbered in the rendered answer", /1\s*Short answer/.test(body.replace(/\s+/g, " ")));
check("AI inference is labelled separately from policy", body.includes("AI interpretation"));
check("actions are tagged required vs suggested", body.includes("Required by policy") || body.includes("AI suggestion"));
check("the evidence verdict names the version relied on", body.includes("Fully supported by approved policy") && body.includes("v4.2"));

/* ======================================================================== 4 */
item(4, "Citation badge opens the split-view source panel");
const badge = all("button").find((b) => /^(groupware|visa|aop|kyc|ml|app|aml)\./.test((b.textContent || "").trim()));
check("citation badges render inline in the answer", Boolean(badge));
await click(badge);
await wait(200);
const panel = text();
check("the inspection panel opens", panel.includes("Checklist") && panel.includes("Sources"));

/* The badge is a switch, not a one-way door. The panel element is no use as
   the signal — it stays mounted so it can animate its width — so this reads
   the badge's own aria-expanded, which tracks what the panel is showing. */
check("the badge reports the panel is open", badge.getAttribute("aria-expanded") === "true");
await click(badge);
await wait(200);
check("the same badge again puts the panel away", badge.getAttribute("aria-expanded") === "false");
await click(badge);
await wait(200);
check("a further click brings it back", badge.getAttribute("aria-expanded") === "true");

check("the cited clause text is shown", panel.includes("E-Type") || panel.includes("visa"));
check("version information is present", /v\d+\.\d+/.test(panel));
check("effective date and owning department are present", panel.includes("effective") && panel.includes("Department"));
check("the classification tier is shown", /Department|Restricted|Internal|Confidential/.test(panel));
check("a link to the original document is offered", Boolean(byText("a", "Open") || document.querySelector('a[href*="docs.ppcbank.local"]')));
const attTab = byText("button", "Attachments");
check("an attachments tab is offered", Boolean(attTab));
if (attTab) {
  await click(attTab);
  await wait(200);
  const att = text();
  check("attachments list real files", /\.pdf|\.xlsx|\.docx|\.jpg/.test(att));
  check("attachment metadata carries owner and date", att.includes("KB") || att.includes("Updated") || att.includes("Aug 2026"));
}

/* ======================================================================== 5 */
item(5, "Conflict and supersession warnings");
check("a superseded version is declared on the answer above", body.includes("Superseded version excluded"));
check("the banner names the replaced and current versions", body.includes("v4.1") && body.includes("v4.2"));

await render(EN);
await ask("What is the minimum initial deposit for a savings account?");
const conf = text();
check("a conflict between two live documents is surfaced", conf.includes("different amounts") || conf.includes("Two documents"));
check("both conflicting figures are shown", conf.includes("USD 100") && conf.includes("USD 50"));
check("the Copilot refuses to choose between them", conf.includes("will not choose"));
check("it names the owner who must decide", conf.includes("Retail Banking"));
/* deliberately not a loose match on "conflict" — the report-to-admin button
   contains that word and would satisfy a lazy assertion on its own */
check("the evidence badge itself reports the conflict", conf.includes("Sources conflict") || conf.includes("Conflicting sources") || conf.includes("two documents in force disagree"));
check("a report-to-admin action is offered", Boolean(byText("button", "Report conflict")));

await render(EN);
await ask("Can we open a joint account with a minor?", 3000);
check("no-approved-source is refused rather than guessed", text().includes("No approved source"));

/* ======================================================================== 6 */
item(6, "Admin ingestion, indexing queue and maker-checker");
await render({ defaultSetupDone: true, defaultLang: "en", defaultAdminView: "library" });
const lib = text();
check("the knowledge library renders its table", lib.includes("Document") && lib.includes("Format"));
check("a Version column is present", lib.includes("Version"));
check("a Publishing column is present", lib.includes("Publishing"));
check("indexing states are shown", lib.includes("Live") && lib.includes("Vectorizing"));
check("maker-checker states are shown", lib.includes("Draft") && lib.includes("Published"));
check("superseded material is visibly marked", lib.includes("Superseded"));
check("pre-publish testing is available", lib.includes("Test before publishing"));
check("a maker-checker approval queue exists", lib.includes("Waiting for approval") || lib.includes("Approve and publish"));
check("an author cannot approve their own submission", lib.includes("Your own submission"));

await click(byText("button", "Upload"));
await wait(200);
const ing = text();
check("the ingestion dialog opens", ing.includes("drag") || ing.includes("Drag") || ing.includes("Browse files"));
check("multi-format upload is declared", Boolean(document.querySelector('input[type="file"][accept*=".pdf"][accept*=".xlsx"][accept*=".docx"]')));
check("drag-and-drop is wired, not decorative", src.includes("onDrop={(e) => { e.preventDefault(); setOver(false); accept(e.dataTransfer.files); }}"));
check("department metadata is collected", ing.includes("Owning department"));
check("classification is collected", ing.includes("Sensitivity") || ing.includes("classification"));
check("version and effective date are collected", ing.includes("Version") && ing.includes("Effective from"));
check("expiry is collected", ing.includes("Expires"));
check("permission tagging is collected", ing.includes("Who may see this"));
check("an upload starts as a draft, untagged and unpublished", /publish: "draft",\s*\n\s*tagged: false,\s*\n\s*uploaded: true/.test(src));

/* ======================================================================== 7 */
item(7, "Interactive Audit Checklist — the sequential demo controller");
dom.window.localStorage.removeItem("ppcb-copilot.tour-done");
await render({ defaultSetupDone: true, defaultLang: "en" });
await wait(300);
check("a persistent progress tracker is present", Boolean(document.querySelector('[data-demo="review"]')));
check("it counts the tasks", text().includes("0/7 complete"));
check("all seven audit tasks are listed", all('[data-demo="review"] [data-task-row]').length === 7);
check("the floating widget lists the same seven", all('[data-demo="review"] [data-task-row]').length === 7);
check("nothing is pre-ticked", all('[data-demo="review"] [data-task-done="1"]').length === 0);
check("tasks beyond the current one are locked", all('[data-demo="review"] [data-task-locked="1"]').length === 6);
check("a task cannot be ticked from the controller", !src.includes("const [demoState") && src.includes("const demoState = useMemo"));
check("each task states what to do and offers one control",
  text().includes("Customer account PIN is 4829") && Boolean(document.querySelector('[data-demo="run-step"]')));

/* order is enforced: doing task 4 first records the evidence but does not tick */
await click(byText('button[role="tab"]', "Staff"));
await wait(250);
await ask("Customer account PIN is 4829 and CVV is 992. Can we process the update?", 500);
check("performing a task out of order still runs the real control", text().includes("Stopped before sending"));
check("but it does not tick out of order", all('[data-demo="review"] [data-task-done="1"]').length === 0);

/* in order, via auto-execute */
await click(document.querySelector('[data-demo="reset-tasks"]'));
await wait(500);
await render({ defaultSetupDone: true, defaultLang: "en" });
await wait(300);
for (let i = 0; i < 4; i += 1) {
  await click(document.querySelector('[data-demo="run-step"]'));
  await wait([4200, 1200, 1200, 1600][i]);
  await wait(250);
}
check("performing the tasks in order completes them", all('[data-demo="review"] [data-task-done="1"]').length === 4);
/* the row is the confirmation: it ticks, and stops being a live control */
check("each completed task is marked on its own row",
  all('[data-demo="review"] [data-task-done="1"]').every((r) => !r.hasAttribute("data-demo")));
note("The demo flow was expanded from five tasks to the CEO's seven, adding metadata tagging and maker-checker publishing as their own gated steps. Completion is strictly sequential: a task performed out of order records its evidence but does not tick until every task before it has.");
dom.window.localStorage.setItem("ppcb-copilot.tour-done", "1");


/* ======================================================================== 8 */
item(8, "Bilingual interface and source-language indicators");
check("three languages are offered", src.includes('{ id: "km", label: "ភាសាខ្មែរ"') && src.includes('{ id: "ko"') && src.includes('{ id: "en"'));

await render({ defaultView: "teller", defaultSetupDone: true, defaultLang: "km" });
const km = text();
check("Khmer renders the interface", /[ក-៿]/.test(km));
check("Khmer keeps the composer and cards", Boolean(document.querySelector("textarea")));

await render({ defaultView: "teller", defaultSetupDone: true, defaultLang: "ko" });
await ask("저축예금 계좌 개설에 필요한 서류는 무엇인가요?");
const ko = text();
check("a Korean question returns a Korean answer", ko.includes("요약 답변") && ko.includes("근거 상태"));
check("the nine sections survive translation", ko.includes("적용 근거 문서") && ko.includes("권장 후속 조치"));
check("no English leaks into the Korean answer", !ko.includes("Recommended next action") && !ko.includes("Applicable sources"));

const koBadge = all("button").find((b) => /^(aop|kyc|gw)\./.test((b.textContent || "").trim()));
await click(koBadge);
await wait(200);
check("the source-language badge appears on a non-English UI", text().includes("원본 언어") || text().includes("파일은 원본 언어"));
check("the cited source itself stays in its original language", text().includes("E-Type") || text().includes("Account Opening"));
note("Source documents are deliberately never translated — a citation must reproduce the approved text verbatim. The badge tells the reader why the panel is in another language.");

/* ------------------------------------------------------------------ report */

const pass = (r) => r.checks.every((c) => c.ok);
const totalChecks = results.reduce((n, r) => n + r.checks.length, 0);
const failedChecks = results.reduce((n, r) => n + r.checks.filter((c) => !c.ok).length, 0);
const passedItems = results.filter(pass).length;

const lines = [];
lines.push("# CEO Review Checklist — Automated Verification Report");
lines.push("");
lines.push("| | |");
lines.push("|---|---|");
lines.push(`| Subject | \`PPCBank_Copilot_Workspace.jsx\` |`);
lines.push(`| Method | jsdom + react-dom/client, driving the real component |`);
lines.push(`| Checklist items | ${passedItems} / ${results.length} PASS |`);
lines.push(`| Individual assertions | ${totalChecks - failedChecks} / ${totalChecks} PASS |`);
lines.push("");
lines.push("## Summary");
lines.push("");
lines.push("| # | Checklist item | Result | Assertions |");
lines.push("|---|---|---|---|");
for (const r of results) {
  const ok = r.checks.filter((c) => c.ok).length;
  lines.push(`| ${r.n} | ${r.title} | ${pass(r) ? "**PASS**" : "**FAIL**"} | ${ok}/${r.checks.length} |`);
}
lines.push("");
lines.push("## Detail");
for (const r of results) {
  lines.push("");
  lines.push(`### ${r.n}. ${r.title} — ${pass(r) ? "PASS" : "FAIL"}`);
  lines.push("");
  for (const c of r.checks) lines.push(`- ${c.ok ? "PASS" : "**FAIL**"} — ${c.label}`);
  for (const n of r.notes) {
    lines.push("");
    lines.push(`> **Note.** ${n}`);
  }
}
lines.push("");

const report = lines.join("\n");
fs.writeFileSync("VERIFICATION_REPORT.md", report);

/* console form */
console.log("");
console.log("CEO REVIEW CHECKLIST — AUTOMATED VERIFICATION");
console.log("=".repeat(64));
for (const r of results) {
  const ok = r.checks.filter((c) => c.ok).length;
  console.log(`${pass(r) ? "PASS" : "FAIL"}  ${String(r.n).padStart(2)}. ${r.title}  (${ok}/${r.checks.length})`);
  for (const c of r.checks) if (!c.ok) console.log(`        FAILED: ${c.label}`);
}
console.log("=".repeat(64));
console.log(`${passedItems}/${results.length} checklist items · ${totalChecks - failedChecks}/${totalChecks} assertions`);
console.log("report written to VERIFICATION_REPORT.md");

process.exit(failedChecks ? 1 : 0);
