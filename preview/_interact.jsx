/* Live interaction harness. The SSR pass proves the tree renders; this proves
   the handlers behind it actually run — which is where a demo dies, because a
   throwing onClick looks fine in a build and blank on stage.

   Build with:  npx vite build --ssr preview/_interact.jsx --outDir dist-int
   Run with:    node dist-int/_interact.js                                    */

import React from "react";
import { JSDOM } from "jsdom";
import fs from "node:fs";

/* some assertions are about the source itself, not the rendered tree */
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

/* jsdom implements neither scrolling nor pointer capture; the app calls both */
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

let pass = 0;
let fail = 0;
const t = (name, cond) => {
  if (cond) { pass += 1; console.log("ok   " + name); }
  else { fail += 1; console.log("BAD  " + name); }
};

/* A fresh root per scenario. Re-rendering the same root keeps component state,
   so the defaultLang / defaultView props would be ignored on the second pass. */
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
const click = async (el, label) => {
  if (!el) { fail += 1; console.log("BAD  cannot click: " + label); return false; }
  await act(async () => { el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
  return true;
};
const type = async (value) => {
  const ta = document.querySelector("textarea");
  if (!ta) { fail += 1; console.log("BAD  no composer"); return; }
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value").set;
  await act(async () => {
    setter.call(ta, value);
    ta.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
};
const submit = async () => {
  const form = document.querySelector("form");
  await act(async () => { form.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })); });
};

/* ================================================== 1. credential guardrail */
console.log("\n--- GUARDRAIL ---");
await render({ defaultView: "teller", defaultSetupDone: true, defaultLang: "en" });
t("copilot mounts", text().includes("Access scope"));

await type("The customer card 4821 5566 9012 3344 was declined. What now?");
t("warning appears while typing", text().includes("Sensitive data detected"));
t("the card pattern is named", text().includes("Card number"));

await submit();
await wait(50);
t("the thread shows the interception", text().includes("Stopped before sending"));
t("it states nothing was sent", text().includes("Nothing was sent to the model"));
t("the digits are gone from the bubble", !text().includes("4821 5566 9012 3344"));
t("the masked bubble is labelled", text().includes("Sensitive digits removed"));
t("no answer was generated", !text().includes("Applicable sources") && !text().includes("Evidence status"));
t("composer was cleared", document.querySelector("textarea").value === "");

/* the recovery path has to work, or the teller is stuck */
await click(byText("button", "Ask this instead"), "ask instead");
await wait(60);
t("the safe rewrite reached the composer", document.querySelector("textarea").value.length > 10);
t("the rewrite carries no digits", !/\d{4}/.test(document.querySelector("textarea").value));

/* ============================================ 2. a clean question still works */
console.log("\n--- NORMAL ANSWER (nine sections) ---");
await render({ defaultView: "teller", defaultSetupDone: true, defaultLang: "en" });
await type("What documents are required for a Korean customer with an E-Type visa to open a Savings Account?");
await submit();
await wait(4200);
const body = text();
t("1 short answer", body.includes("Short answer"));
t("2 customer eligibility", body.includes("Customer eligibility"));
t("3 required documents", body.includes("Required documents"));
t("4 compliance checks", body.includes("Compliance checks"));
t("5 operational procedure", body.includes("How to process it"));
t("6 exception and approval", body.includes("Exception"));
t("7 applicable sources", body.includes("Applicable sources"));
t("8 recommended next action", body.includes("Recommended next action"));
t("9 evidence status", body.includes("Evidence status") && body.includes("Fully supported by approved policy"));
t("the version relied on is named", body.includes("v4.2"));
t("AI interpretation is marked apart", body.includes("AI interpretation") || body.includes("interpretation"));
t("the superseded predecessor is declared", body.includes("Superseded version excluded"));
t("source metadata sits beside the citation", body.includes("Clause 3.2.1") && body.includes("Retail Banking Department"));

/* ==================================================== 3. permission-aware RBAC */
console.log("\n--- RBAC ---");
await render({ defaultView: "teller", defaultSetupDone: true, defaultLang: "en" });
await type("A customer made repeated cash deposits just under the AML reporting threshold. What should I do?");
await submit();
await wait(3000);
const asTeller = text();
t("the teller is refused", asTeller.includes("outside your access scope"));
t("the refusal names no document", !asTeller.includes("AML Red Flag Indicators"));
t("it routes to a department instead", asTeller.includes("Compliance Department"));
t("no structuring guidance leaked", !asTeller.includes("structuring indicator"));

const sup = byText('button[role="tab"]', "Supervisor");
await click(sup, "supervisor tab");
await wait(80);
await type("A customer made repeated cash deposits just under the AML reporting threshold. What should I do?");
await submit();
await wait(3200);
const asSup = text();
t("the supervisor gets the answer", asSup.includes("structuring indicator") || asSup.includes("reported internally"));
t("the source is now named", asSup.includes("AML Red Flag Indicators"));

/* ============================================ 4. the trail an auditor reads */
console.log("\n--- AUDIT TRAIL ---");
await click(byText('button[role="tab"]', "Knowledge Admin"), "admin tab");
await wait(80);
await click(byText("button", "Governance"), "governance section");
await wait(80);
const gov = text();
t("the console opens on governance", gov.includes("Security audit trail"));
t("the access denial was recorded", gov.includes("Access denied"));
t("the masking rule is stated", gov.includes("replaced with dots"));

/* =============================================== 5. reported answers workflow */
console.log("\n--- REPORTED ANSWERS ---");
t("seeded reports are listed", gov.includes("Reported answers") && gov.includes("RPT-00"));
const selects = all("select").filter((s) => (s.textContent || "").includes("Retail Banking Department"));
t("an owner can be chosen", selects.length > 0);
const resolveBtns = all("button").filter((b) => (b.textContent || "").trim() === "Mark resolved");
t("resolve is blocked until an owner exists", resolveBtns.some((b) => b.disabled));

/* ============================================ 6. the demo progress bar */
console.log("\n--- DEMO BAR ---");
/* the bar itself is exercised in section 10, where the tour flag is cleared —
   here we only check that the second tracker is gone for good */
t("the floating review checklist is gone from the screen", !text().includes("Review checklist") && !text().includes("Mock-up review checklist"));
t("and gone from the source", !src.includes("ComplianceDrawer") && !src.includes("CHECKLIST_ITEMS"));
t("its copy went with it", !src.includes("chkNlq") && !src.includes("chkButton"));

/* ================================================ 7. Korean end to end */
console.log("\n--- KOREAN ---");
await render({ defaultView: "teller", defaultSetupDone: true, defaultLang: "ko" });
await type("고객 카드 4821 5566 9012 3344 승인이 거절되었습니다.");
await submit();
await wait(60);
t("the guardrail fires in Korean", text().includes("전송 전 차단됨"));
t("the Korean copy is complete", !text().includes("Stopped before sending"));

await render({ defaultView: "teller", defaultSetupDone: true, defaultLang: "ko" });
await type("저축예금 계좌 개설에 필요한 서류는 무엇인가요?");
await submit();
await wait(4200);
const ko = text();
t("Korean answer renders the nine sections", ko.includes("요약 답변") && ko.includes("근거 상태"));
t("Korean section 7 is translated", ko.includes("적용 근거 문서"));
t("no English leaked into the Korean answer", !ko.includes("Recommended next action"));

/* ============================================ 8. the supervisor augmentation */
console.log("\n--- SUPERVISOR ---");
await render({ defaultView: "teller", defaultSetupDone: true, defaultLang: "en" });
await click(byText('button[role="tab"]', "Supervisor"), "supervisor tab");
await wait(150);
t("the escalation queue is visible on arrival", text().includes("ESC-0142"));
t("the access scope reflects the higher clearance", text().includes("Level 3"));

await click(byText("button", "ESC-0142"), "open a case");
await wait(150);
const esc = text();
t("the case carries the original question", esc.includes("E-Type visa"));
t("it shows the cited evidence", esc.includes("3.2.1") || esc.includes("Account Opening Policy"));
t("it names why it was escalated", esc.includes("cannot approve") || esc.includes("named approver"));
t("there is an audit timeline", esc.includes("Escalated to Branch Supervisor"));
const decide = all("button").filter((b) => /^(approve|decline)/i.test((b.textContent || "").trim()));
t("a decision needs a written reason first", decide.length > 0 && decide.every((b) => b.disabled));

/* ================================================= 9. new chat vs reset demo */
console.log("\n--- NEW SEARCH ---");
await render({ defaultView: "teller", defaultSetupDone: true, defaultLang: "en" });
await type("What documents are required for a Korean customer with an E-Type visa to open a Savings Account?");
await submit();
await wait(4200);
t("an answer is on screen", text().includes("Applicable sources"));

/* expand the sidebar so the labelled control is the one under test */
await click(document.querySelector('button[aria-label="Show history"]'), "expand sidebar");
await wait(80);
const newBtn = all("button").find((b) => (b.textContent || "").trim() === "New Search");
await click(newBtn, "new search");
await wait(120);
const after = text();
t("the thread is cleared", !after.includes("Applicable sources"));
t("it lands on the Copilot, not onboarding", !after.includes("Get the Copilot ready") && !after.includes("Connect where the documents live"));
t("the landing cards are back", after.includes("Account Opening") && after.includes("Digital Support"));
t("the language was not reset", after.includes("Access scope"));
t("past queries survive in the sidebar", after.includes("Today's queries") || after.includes("Branch Card Info Update"));
t("the composer is empty and ready", document.querySelector("textarea").value === "");

/* the full reset is a different control and must still do the full reset */
t("reset is not the same action as new search", src.includes("const newChat = useCallback") && src.includes("const resetDemo = useCallback"));
const newChatBody = src.slice(src.indexOf("const newChat = useCallback"), src.indexOf("const resetDemo = useCallback"));
t("new search never touches the setup flag", !newChatBody.includes("SetupDone"));
t("new search never touches the console state", !/setIndexRows|setReports|setAudit|setPublishOk/.test(newChatBody));
t("new search keeps the sidebar history", !newChatBody.includes("setHistory"));
t("new search keeps language, theme and role", !/setLang|setTheme|setRole/.test(newChatBody));



/* ================ 10. the seven-task action-driven controller ============= */
console.log("\n--- DEMO CONTROLLER ---");
const askQ = async (q, settle) => { await type(q); await submit(); await wait(settle); };
const dock = () => document.querySelector('[data-demo="review"]');
const barTicks = () => all('[data-demo="review"] [data-task-done="1"]').length;
const dockTicks = () => all('[data-demo="review"] [data-task-done="1"]').length;
const runStep = async (label) => {
  const btn = document.querySelector('[data-demo="run-step"]');
  await click(btn, "auto-execute: " + label);
};

dom.window.localStorage.clear();
await render({ defaultSetupDone: true, defaultLang: "en" });
await wait(300);
t("the floating list is the only tracker", Boolean(dock()) && !document.querySelector('[data-demo="bar"]'));
t("the header counts the tasks", text().includes("0/7 complete"));
t("the widget lists the same seven", all('[data-demo="review"] [data-task-row]').length === 7);
t("six tasks are locked behind the first", all('[data-demo="review"] [data-task-locked="1"]').length === 6);

/* out of order: the evidence is recorded, the task is not ticked */
await click(byText('button[role="tab"]', "Staff"), "staff");
await wait(250);
await askQ("Customer account PIN is 4829 and CVV is 992. Can we process the update?", 500);
t("the guardrail really fires out of order", text().includes("Stopped before sending"));
t("but the task does not tick out of order", dockTicks() === 0);

/* now walk the sequence with auto-execute */
await click(document.querySelector('[data-demo="reset-tasks"]'), "reset tasks");
await wait(500);
await render({ defaultSetupDone: true, defaultLang: "en" });
await wait(300);

const ORDER = ["ingest", "tag", "publish", "guard", "answer", "cite", "rbac"];
const SETTLE = [4200, 1200, 1200, 1600, 5600, 1400, 1200];
for (let i = 0; i < ORDER.length; i += 1) {
  await runStep(ORDER[i]);
  await wait(SETTLE[i]);
  t(`task ${i + 1} (${ORDER[i]}) completes in sequence`, dockTicks() === i + 1);
  /* the last task's popover offers Finish rather than Next task */
  const nxt = byText("button", "Next task") || byText("button", "Finish");
  if (nxt) { await click(nxt, "advance"); await wait(250); }
}
t("all seven read as complete", barTicks() === 7);
t("the counter reports completion", text().includes("7/7 complete"));

/* the copy control */
await render({ defaultSetupDone: true, defaultLang: "en" });
await wait(300);
t("each task shows what to do, not a copy button", text().includes("Customer account PIN is 4829") && !document.querySelector('[data-demo="copy-step"]'));
t("only the current task is executable", all('[data-demo="run-step"]').length === 1);
t("copy is wired to the step's own text", src.includes("const copyStep = useCallback") && src.includes("navigator.clipboard.writeText"));
t("auto-execute drives the real paths, not a fake result", src.includes("later(() => send(text), 320)") && src.includes("ingestPreset({ dept: DEPARTMENTS[0]"));


/* ============================================ 11. reset for the next demo */
console.log("\n--- RESET DEMO STATE ---");
await render({ defaultSetupDone: true, defaultLang: "en" });
await wait(300);
await click(byText('button[role="tab"]', "Staff"), "staff");
await wait(250);
await askQ("What documents are required for a Korean customer with an E-Type visa to open a Savings Account?", 4400);
t("there is something to reset", text().includes("Applicable sources"));

const resetBtn = document.querySelector('[data-demo="reset-tasks"]');
t("the reset control sits inside the task list", Boolean(resetBtn));
await click(resetBtn, "reset");
await wait(600);
const post = text();
t("the conversation is cleared", !post.includes("Applicable sources"));
t("every task is unticked again", all('[data-demo="review"] [data-task-done="1"]').length === 0);
/* setup-done is only written by the wizard, so read the screen rather than the
   flag: the app must still be the Copilot, not back in the setup guide */
t("the setup is left alone — this resets the demo, not the install",
  Boolean(document.querySelector("textarea")) && !post.includes("Connect where the documents live"));

console.log(`
${pass} passed · ${fail} failed`);
if (fail) process.exitCode = 1;
process.exit(fail ? 1 : 0);
