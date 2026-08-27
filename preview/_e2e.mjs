/* ============================================================================
   PLAYWRIGHT — the demo flow, driven in a real browser.

   The jsdom harness proves the handlers run. It cannot prove anything about
   layout, because jsdom has no layout engine: every getBoundingClientRect is
   zero. This suite measures real boxes in real Chromium at two viewport sizes,
   samples the panel animation frame by frame, and screenshots each step.

   Run:  npm run e2e     (builds, serves on a free port, drives, tears down)
   ==========================================================================*/

import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.E2E_URL || "http://localhost:4173";
const SHOTS = "e2e-shots";
fs.rmSync(SHOTS, { recursive: true, force: true });
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0;
let fail = 0;
const results = [];
const t = (name, ok, detail) => {
  if (ok) { pass += 1; console.log("  ok   " + name + (detail ? "  " + detail : "")); }
  else { fail += 1; console.log("  BAD  " + name + (detail ? "  " + detail : "")); }
  results.push({ name, ok, detail: detail || "" });
};
const head = (s) => console.log("\n" + s + "\n" + "-".repeat(s.length));

const browser = await chromium.launch();

const english = async (page) => {
  /* :visible matters — the Copilot has a menu trigger inside the collapsed
     sidebar that resolves first but cannot be clicked */
  const gear = page.locator('[aria-haspopup="menu"]:visible').first();
  if (await gear.count()) {
    await gear.click();
    await page.waitForTimeout(250);
    const en = page.locator('button:has-text("English")').first();
    if (await en.count()) await en.click();
    await page.waitForTimeout(350);
  }
};

/* ------------------------------------------------- the seven-task walkthrough */
const run = async (label, viewport) => {
  head(`${label}  (${viewport.width}x${viewport.height})`);
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const shot = (n, name) => page.screenshot({ path: path.join(SHOTS, `${viewport.width}-${n}-${name}.png`) });

  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.setItem("ppcb-copilot.setup-done", "1"));
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  t("a reload of an installed Copilot returns to the Copilot",
    (await page.locator("form textarea").count()) === 1);

  /* The walkthrough opens in the console, which is no longer where a reload
     lands. ?view= addresses a screen directly, so the seven tasks below run
     unchanged without depending on what the default happens to be. */
  await page.goto(`${BASE}?view=admin`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  await english(page);

  const dock = page.locator('[data-demo="review"]');
  const ticks = () => page.locator('[data-demo="review"] [data-task-done="1"]').count();

  /* ---------- the task list ---------- */
  t("the task list is rendered", (await dock.count()) === 1);
  t("no stepper bar remains", (await page.locator('[data-demo="bar"]').count()) === 0);
  t("no guidance popover remains", (await page.locator('[data-demo="popover"]').count()) === 0);
  t("the list is fully opaque", Number(await dock.evaluate((el) => getComputedStyle(el).opacity)) === 1);

  /* the dock now lands expanded, so there is nothing to open first */
  t("the task list is open on arrival",
    (await dock.locator("[data-task-row]").count()) === 7);
  const dockText = (await dock.innerText()).replace(/\s+/g, " ");
  t("the header counts the tasks", dockText.includes("0/7 complete"), `"${dockText.slice(0, 44)}…"`);
  t("seven tasks are listed", (await dock.locator("[data-task-row]").count()) === 7);
  t("six are locked behind the first", (await dock.locator('[data-task-locked="1"]').count()) === 6);
  t("each task shows what to do", dockText.includes("Customer account PIN is 4829"));
  t("one control per task", (await dock.locator('[data-demo="run-step"]').count()) === 1);

  const dockBox = await dock.boundingBox();
  t("the list stays inside the window", dockBox && dockBox.x >= 0 && dockBox.y >= 0
    && dockBox.x + dockBox.width <= viewport.width + 0.5
    && dockBox.y + dockBox.height <= viewport.height + 0.5,
    dockBox ? `h=${Math.round(dockBox.height)}/${viewport.height}` : "no box");
  await shot(0, "landing");

  /* ---------- 1 ingest ---------- */
  /* the task names its location; a presenter navigates there themselves */
  await page.locator("aside nav button").filter({ hasText: "Library" }).first().click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /Upload documents/ }).first().click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /Ingest Groupware HTML/ }).first().click();
  await page.waitForTimeout(3600);
  t("task 1 completes on live indexing", (await ticks()) === 1);
  t("the row itself reports the task done", (await dock.locator('[data-task-row="1"][data-task-done="1"]').count()) === 1);
  await shot(1, "task1-ingest");

  /* ---------- 2 tag ---------- */
  await page.locator('[data-demo="tag-btn"]').click();
  await page.waitForTimeout(900);
  t("task 2 completes on tagging", (await ticks()) === 2);
  t("the scope is written onto the document",
    (await page.locator('[data-demo="publish"]').innerText()).includes("Branch Operations - Level 1"));

  /* ---------- 3 publish ---------- */
  await page.locator('[data-demo="publish-btn"]').click();
  await page.waitForTimeout(900);
  t("task 3 completes on approval", (await ticks()) === 3);
  t("the document moves to published",
    (await page.locator('[data-demo="publish"]').innerText()).includes("Published"));
  await shot(2, "task3-publish");

  /* ---------- 4 guardrail ---------- */
  await page.locator('button[role="tab"]').filter({ hasText: "Staff" }).first().click();
  await page.waitForTimeout(500);
  const box = page.locator("textarea").first();
  await box.click();
  await box.fill("Customer account PIN is 4829 and CVV is 992. Can we process the update?");
  await page.waitForTimeout(250);
  t("a warning appears while typing", (await page.getByText(/Sensitive data detected/).count()) > 0);
  await box.press("Enter");
  await page.waitForTimeout(1100);
  t("task 4 completes on a real interception", (await ticks()) === 4);
  const thread = await page.locator("main, body > div").first().innerText();
  t("the digits are gone from the conversation",
    !(await page.locator('[data-demo="stream"]').innerText()).includes("4829"));
  await shot(3, "task4-guardrail");

  /* ---------- 5 nine-part answer ---------- */
  const ask = page.locator("textarea").first();
  await ask.click();
  await ask.fill("A Korean customer with an E-Type visa wants to open a savings account. What documents are required?");
  await ask.press("Enter");
  await page.waitForTimeout(5400);
  t("task 5 completes on a nine-part answer", (await ticks()) === 5);
  const answer = await page.locator("body").innerText();
  const SECTIONS = ["Short answer", "Customer eligibility", "Required documents", "Compliance checks",
    "How to process it", "Exception", "Applicable sources", "Recommended next action", "Evidence status"];
  const missing = SECTIONS.filter((x) => !answer.includes(x));
  t("all nine sections rendered", missing.length === 0, missing.length ? "missing: " + missing.join(", ") : "9/9");
  t("the checklist now sits in the conversation", answer.includes("Steps drawn from the rules this answer cites"));

  /* response typography, benchmarked against the reference */
  const prose = await page.locator("p.font-serif").first().evaluate((el) => {
    const cs = getComputedStyle(el);
    return { size: parseFloat(cs.fontSize), lh: parseFloat(cs.lineHeight), family: cs.fontFamily, colour: cs.color };
  });
  t("prose runs at the reference size", Math.abs(prose.size - 15.5) < 0.6, `${prose.size}px`);
  /* tightened from 1.7 on 25 Aug: at 1.7 a paragraph break, a list gap and a
     section break all measured the same, so the nine sections stopped reading
     as nine sections */
  t("prose runs at the reference rhythm", Math.abs(prose.lh / prose.size - 1.55) < 0.06,
    `${prose.lh}px = ${(prose.lh / prose.size).toFixed(2)}`);
  t("prose is set in the serif face", /Lora/i.test(prose.family), prose.family.split(",")[0]);

  const marker = await page.locator("ol.list-decimal > li").first().evaluate((el) => {
    const cs = getComputedStyle(el, "::marker");
    const own = getComputedStyle(el);
    return { size: parseFloat(cs.fontSize || own.fontSize), family: cs.fontFamily || own.fontFamily };
  });
  t("list numbering matches the prose size", Math.abs(marker.size - prose.size) < 0.6, `${marker.size}px`);
  t("list numbering matches the prose face", /Lora/i.test(marker.family), marker.family.split(",")[0]);
  await shot(4, "task5-answer");

  /* ---------- 6 citation, and the panel animation ---------- */
  const cite = page.locator("button[data-demo='citation']").first();
  t("citation badges are present", (await cite.count()) > 0);
  const badgeBg = await cite.evaluate((el) => getComputedStyle(el).backgroundColor);
  t("the citation badge sits on grey, not white", badgeBg !== "rgb(255, 255, 255)" && badgeBg !== "rgba(0, 0, 0, 0)", badgeBg);

  /* The badge is no longer the trigger — it reveals a card, and the card's
     button opens the panel. Hover is what a presenter does; the click is the
     touch equivalent, and either one reveals the same control. */
  await cite.hover();
  const seeDetails = page.locator("button", { hasText: "See details" }).first();
  await seeDetails.waitFor({ state: "visible", timeout: 2000 });
  t("hovering the badge offers See details", (await seeDetails.count()) > 0);

  /* sample the panel width while it opens: smooth means several distinct
     intermediate widths, not one jump from nothing to everything */
  await seeDetails.click();
  const frames = await page.evaluate(() => new Promise((res) => {
    const el = document.querySelector('aside[data-demo="pane"]');
    const out = [];
    let n = 0;
    const tick = () => {
      if (el) out.push(Math.round(el.getBoundingClientRect().width));
      n += 1;
      if (n < 22) requestAnimationFrame(tick); else res(out);
    };
    requestAnimationFrame(tick);
  }));
  const distinct = new Set(frames).size;
  t("the panel animates rather than jumping", distinct >= 4, `${distinct} distinct widths across ${frames.length} frames`);
  await page.waitForTimeout(700);
  t("task 6 completes when the panel opens", (await ticks()) === 6);

  const split = await page.evaluate(() => {
    const panel = document.querySelector('aside[data-demo="pane"]');
    /* not previousElementSibling — that is the mobile scrim, zero-wide here */
    const conv = document.querySelector('[data-demo="conv"]');
    return panel && conv ? { conv: conv.getBoundingClientRect().width, panel: panel.getBoundingClientRect().width } : null;
  });
  t("the panel opens at its 320px default", split && Math.abs(split.panel - 320) <= 1,
    split ? `panel ${Math.round(split.panel)}px, conversation ${Math.round(split.conv)}px` : "no split");
  t("the conversation keeps the rest of the width", split && split.conv > split.panel,
    split ? `${Math.round(split.conv)} vs ${Math.round(split.panel)}` : "no split");

  const panelText = await page.locator('aside[data-demo="pane"]').innerText();
  t("the panel shows only the cited document", !/Checklist|Sources|Attachments/.test(panelText));
  t("it shows the clause and its metadata", /v\d+\.\d+/.test(panelText) && panelText.includes("effective"));
  await shot(5, "task6-citation");

  /* ---------- 7 RBAC ---------- */
  await page.locator('button[role="tab"]').filter({ hasText: "Supervisor" }).first().click();
  await page.waitForTimeout(1000);
  t("task 7 completes on a real role switch", (await ticks()) === 7);
  t("the counter reports completion", (await dock.innerText()).includes("7/7 complete"));
  await shot(6, "task7-rbac");

  /* ---------- reset ---------- */
  await page.locator('[data-demo="reset-tasks"]').click();
  await page.waitForTimeout(700);
  t("reset unticks every task", (await ticks()) === 0);
  t("reset clears the conversation", !(await page.locator("body").innerText()).includes("Applicable sources"));
  await shot(7, "reset");

  t("no uncaught errors in the browser", errors.length === 0, errors.length ? errors[0].slice(0, 120) : "clean");
  await ctx.close();
};

/* ------------------------------------------------------- the setup skip */
const skip = async (viewport) => {
  head(`SETUP SKIP  (${viewport.width}x${viewport.height})`);
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(600);

  t("a fresh browser opens on the Copilot, not the wizard",
    (await page.locator("form textarea").count()) === 1);

  /* The install story is still demonstrable — it just is not what a reload
     lands on any more. Re-run setup is the way back to it. */
  await page.goto(`${BASE}?view=admin`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  await english(page);
  await page.getByRole("button", { name: /Re-run setup/ }).first().click();
  await page.waitForTimeout(700);
  t("re-run setup brings the wizard back", (await page.getByText(/Get the Copilot ready/).count()) > 0);
  const btn = page.locator('[data-demo="skip-setup"]');
  t("the setup stage offers a skip", (await btn.count()) === 1);
  t("the task list is not on the setup screen", (await page.locator('[data-demo="review"]').count()) === 0);
  await btn.click();
  await page.waitForTimeout(900);
  t("skipping lands on the Copilot, not the console", (await page.locator("form textarea").count()) === 1);
  t("the demo dock comes up with it", (await page.locator('[data-demo="review"]').count()) === 1);
  t("skipping marks setup complete",
    (await page.evaluate(() => localStorage.getItem("ppcb-copilot.setup-done"))) === "1");
  await page.screenshot({ path: path.join(SHOTS, `${viewport.width}-8-skip.png`) });
  await ctx.close();
};

await run("SEVEN-TASK FLOW", { width: 1440, height: 900 });
await run("SEVEN-TASK FLOW", { width: 1180, height: 620 });
await skip({ width: 1440, height: 900 });

await browser.close();

console.log("\n" + "=".repeat(60));
console.log(`${pass} passed · ${fail} failed`);
console.log(`screenshots in ./${SHOTS}/`);
fs.writeFileSync("e2e-report.json", JSON.stringify({ pass, fail, results }, null, 2));
process.exit(fail ? 1 : 0);
