import { chromium } from "playwright";

const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1180, height: 620 } })).newPage();
await p.goto("http://localhost:4173", { waitUntil: "domcontentloaded" });
await p.evaluate(() => {
  localStorage.setItem("ppcb-copilot.setup-done", "1");
  localStorage.removeItem("ppcb-copilot.tour-done");
});
await p.reload({ waitUntil: "networkidle" });
await p.waitForTimeout(700);

const gear = p.locator('[aria-haspopup="menu"]').first();
await gear.click();
await p.waitForTimeout(250);
await p.locator('button:has-text("English")').first().click();
await p.waitForTimeout(400);

await p.getByRole("button", { name: /Upload documents/ }).first().click();
await p.waitForTimeout(400);
await p.getByRole("button", { name: /Ingest Groupware HTML/ }).first().click();
await p.waitForTimeout(4000);

const dump = async (label) => {
  const info = await p.evaluate(() => {
    const anchor = document.querySelector('[data-demo="queue"]');
    const card = document.querySelector('[data-demo="popover"]');
    const ar = anchor && anchor.getBoundingClientRect();
    const cr = card && card.getBoundingClientRect();
    return {
      anchor: ar ? { top: Math.round(ar.top), height: Math.round(ar.height) } : null,
      card: cr ? { top: Math.round(cr.top), height: Math.round(cr.height) } : null,
      styleTop: card ? card.style.top : null,
      vh: window.innerHeight,
    };
  });
  console.log(label, JSON.stringify(info));
};

await dump("t+4.0s ");
await p.waitForTimeout(2000);
await dump("t+6.0s ");
await p.waitForTimeout(3000);
await dump("t+9.0s ");

await b.close();
