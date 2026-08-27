/* The design document is only useful if its numbers are the app's numbers.
   This checks every concrete claim in it against the source. */
import fs from "node:fs";
const doc = fs.readFileSync("DESIGN_SYSTEM.md", "utf8");
const src = fs.readFileSync("PPCBank_Copilot_Workspace.jsx", "utf8");
const css = fs.readFileSync("preview/index.css", "utf8");

let bad = 0;
const t = (name, ok, detail) => {
  if (ok) console.log("ok   " + name + (detail ? "  " + detail : ""));
  else { bad += 1; console.log("BAD  " + name + (detail ? "  " + detail : "")); }
};

/* every hex the document quotes must exist in the theme */
const hexes = [...new Set((doc.match(/`#[0-9A-Fa-f]{6}`/g) || []).map((h) => h.slice(1, -1)))];
const theme = src.slice(src.indexOf("const THEME = {"), src.indexOf("const LANGS = ["));
const missing = hexes.filter((h) => !theme.includes(h) && !doc.includes("retired"));
t(`every quoted hex is a real token (${hexes.length} checked)`, missing.length === 0,
  missing.length ? "absent: " + missing.join(", ") : "");

/* the values the document leans on */
const CLAIMS = [
  ["response body size and rhythm", "text-[15.5px] leading-[1.55]"],
  ["section heading", "mt-9 mb-1.5 font-serif text-[17.5px]"],
  ["section indent", 'SECTION_INDENT = "pl-6"'],
  ["marker face", "marker:font-serif marker:text-[15.5px]"],
  ["response block", "rounded-xl bg-[var(--sunken)] px-5 py-4"],
  ["checklist wrap", "rounded-xl border border-[var(--border)] px-4 py-3"],
  ["citation active", "bg-[var(--hover)] text-[var(--tx1)]"],
  ["citation resting", "bg-[var(--sunken)] text-[var(--tx3)]"],
  ["ink fill", "bg-[var(--tx1)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--page)]"],
  ["dock geometry", "fixed bottom-4 right-4 z-[46] flex w-[min(360px,92vw)]"],
  ["composer", "rounded-2xl bg-[var(--card)] p-1.5 shadow-[0_0_0_1px_var(--border)]"],
  ["panel transition", "transition-[transform,flex-grow,opacity] duration-[260ms]"],
  ["disclosure easing", "duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)]"],
  ["grid disclosure", 'grid-rows-[1fr]" : "grid-rows-[0fr]'],
  ["fixed anchoring", "getBoundingClientRect()"],
  ["scroll stamping", 'setAttribute("data-scrolling", "")'],
  ["sidebar widths", 'open ? "w-60" : "w-12"'],
  ["km falls back to en", "UI.km = {"],
];
for (const [label, needle] of CLAIMS) t(label, src.includes(needle));

/* fonts live in the stylesheet, not the component */
t("sans stack", css.includes('--font-sans: "Inter", "Noto Sans KR", "Noto Sans Khmer"'));
t("serif stack", css.includes('--font-serif: "Lora", "Noto Sans KR", "Noto Sans Khmer"'));

/* the two rules the document opens with */
t("no accent survives", !/var\(--accent\)/.test(src));
t("no hard white on an ink fill", !/bg-\[var\(--tx1\)\][^"]*text-white/.test(src));
/* the THEME object has a "dark": key, so match a Tailwind utility rather than
   the bare word */
t("no dark: variants in the markup", !/\bdark:[a-z[]/.test(src));

/* radius counts quoted in §4.1 */
const count = (p) => (src.match(new RegExp(p, "g")) || []).length;
t("rounded-full is the default", count("rounded-full") > count("rounded-xl") + count("rounded-lg"),
  `${count("rounded-full")} vs ${count("rounded-xl")} + ${count("rounded-lg")}`);

/* the z-index ladder */
for (const z of ["z-10", "z-20", "z-30", "z-40", "z-\\[46\\]", "z-50", "z-\\[60\\]", "z-\\[80\\]"]) {
  t("z ladder " + z.replace(/\\\\/g, ""), count(z) > 0);
}

console.log(bad ? `\n${bad} claims do not match the source` : "\ndesign document matches the source");
process.exit(bad ? 1 : 0);
