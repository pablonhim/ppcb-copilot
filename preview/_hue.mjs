/* Grayscale guard for the response layer.

   The approved rule for the AI response is: no brand hue, no semantic colour.
   Emphasis comes from weight and from the icon. This has regressed three times
   — green ticks, amber exception blocks, teal approvals — because every new
   block type arrives with its own idea of what "warning" should look like.
   This fails the build instead of waiting for someone to notice on screen.

   The shell (sidebar, console, dashboards, setup) is deliberately NOT checked:
   colour is fine there, and status pills in an admin table are useful.        */

import fs from "node:fs";
const src = fs.readFileSync("PPCBank_Copilot_Workspace.jsx", "utf8");

/* every component that can render inside a chat answer or the panel beside it */
const ANSWER_LAYER = [
  "RichText", "Citation", "Cites", "Calc", "Callout", "Pill", "SourceChip", "SourceStack",
  "SourcePreviewCard", "InlineSources", "RetrievalChips", "NoticeCard", "LinkGroup",
  "ActionTag", "Actions", "Thinking", "NoSource", "ConflictView", "ClarifyView", "Evidence",
  "Checks", "Interpretation", "SectionHead", "RestrictedView", "SupersededBanner",
  "SourcesSection", "EvidenceFooter", "SecurityIntercept", "MaskedNote", "Answer",
  "ChecklistView", "SourcesView", "DocumentView",
];

/* Semantic and brand tokens. `--focus` is exempt only as a keyboard focus
   ring, which is checked separately below. */
const BANNED = /--ok\b|--ok-bg|--warn\b|--warn-bg|--warn-tx|--accent|--link|text-(red|green|amber|yellow|blue|emerald|teal)-\d/g;

/* grays are allowed; anything with a colour cast is not */
const isGray = (hex) => {
  const h = hex.length === 4
    ? hex.slice(1).split("").map((c) => parseInt(c + c, 16))
    : [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...h) - Math.min(...h) <= 6;
};

const bodyOf = (name) => {
  const i = src.indexOf(`function ${name}(`);
  if (i < 0) return null;
  const rest = src.slice(i + 10);
  const m = rest.match(new RegExp("\\n(?:function |const [A-Z])"));
  return rest.slice(0, m ? m.index : 6000);
};

/* --card2 is #FCFCF9 against a #FBFAF4 page: a block filled with it reads as
   white and disappears. Highlighted blocks in a response use --sunken, the
   same fill as the evidence block. Two components are exempt: the inline
   citation badge is deliberately near-invisible until active, and the source
   hover card carries a ring instead of a fill. */
const SURFACE_EXEMPT = new Set(["Citation", "SourcePreviewCard"]);

let bad = 0;
let missing = 0;
for (const name of ANSWER_LAYER) {
  const b = bodyOf(name);
  if (!b) { missing += 1; console.log(`??  ${name} — component not found, guard is stale`); continue; }

  if (!SURFACE_EXEMPT.has(name) && b.includes("bg-[var(--card2)]")) {
    bad += 1;
    console.log(`BAD  ${name.padEnd(20)} bg-[var(--card2)] — use --sunken for a highlighted block`);
  }

  const tokens = [...new Set(b.match(BANNED) || [])];
  const hexes = [...new Set(b.match(/#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b/g) || [])].filter((h) => !isGray(h));
  /* --focus is fine as a ring, never as a fill or a text colour */
  const focusMisuse = [...new Set(b.match(/(?:text|bg|border)-\[var\(--focus\)\]/g) || [])];

  const hits = [...tokens, ...hexes, ...focusMisuse];
  if (hits.length) {
    bad += hits.length;
    console.log(`BAD  ${name.padEnd(20)} ${hits.join("  ")}`);
  }
}

if (bad === 0 && missing === 0) {
  console.log(`ok  response layer is grayscale — ${ANSWER_LAYER.length} components clean`);
} else {
  console.log(`\n${bad} hue references and ${missing} stale entries in the response layer`);
  process.exitCode = 1;
}
