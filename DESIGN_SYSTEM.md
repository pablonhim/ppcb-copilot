# PPCBank AI Copilot — Design System

| | |
|---|---|
| Version | 0.9.0 |
| Date | 26 August 2026 |
| Source of truth | `PPCBank_Copilot_Workspace.jsx` — every value below is extracted from it, not authored here |
| Stack | React 19 · Tailwind CSS v4 · lucide-react |
| Enforced by | `npm run verify` (298 assertions) · `npm run e2e` (83, real Chromium) |

Read this before adding anything. Two rules explain most of the rest:

1. **The response layer carries no colour.** Not one hue. Emphasis comes from
   weight, glyph and fill, never from a green tick or an amber ground. This has
   regressed three times, so `preview/_hue.mjs` fails the build on it.
2. **Every clickable thing is ink.** There is no brand accent anywhere. A
   filled control is `--tx1` on `--page`, which inverts correctly in both
   themes; `text-white` on a fill is a bug, because `--tx1` is near-white in
   dark mode.

---

## 1. Colour

Both themes are defined as CSS custom properties in one `THEME` object and
applied as inline `style` on the root element. There is no `dark:` variant
anywhere in the markup — switching theme is one state change and no reflow.

### 1.1 Surfaces

| Token | Light | Dark | Use |
|---|---|---|---|
| `--ground` | `#FFFFFF` | `#101112` | Behind everything; rarely referenced |
| `--page` | `#FBFAF4` | `#191A1A` | The app ground. Paper, not white. Also the label colour on an ink fill |
| `--card` | `#FFFFFF` | `#202222` | Raised surfaces: composer, docks, panels, modals |
| `--card2` | `#FCFCF9` | `#1D1F1F` | **Near-invisible against `--page`.** Only for a surface that carries its own ring |
| `--sunken` | `#F0EFE8` | `#2D2F2F` | The workhorse fill: quiet buttons, badges, blocks inside a response, sender bubbles |
| `--hover` | `#E5E3D9` | `#3A3C3C` | Hover on `--sunken` |
| `--hover2` | `#F4F3EC` | `#353737` | Hover on `--card` |
| `--hover3` | `#F7F6F0` | `#252727` | Hover on a borderless row |

> **`--card2` trap.** In light mode it is `#FCFCF9` against a `#FBFAF4` page —
> a one-unit difference. A block filled with it reads as white and disappears.
> Highlighted blocks in a response use `--sunken`. `_hue.mjs` enforces this,
> with two exemptions: the inline citation badge and the source hover card.

### 1.2 Text

| Token | Light | Dark | Use |
|---|---|---|---|
| `--tx1` | `#13343B` | `#F1F1F1` | Headings, ink fills, active state, every clickable thing |
| `--tx2` | `#2C4F56` | `#D8DADA` | Emphasis inside a quiet block; hover on an ink fill |
| `--tx3` | `#496A70` | `#B4B7B7` | Secondary text, table cells |
| `--body` | `#3D5C63` | `#C4C7C7` | **The single response prose colour.** Nothing in an answer is another colour |
| `--tx4` | `#6B6B65` | `#9AA0A0` | Captions, metadata, satisfied-state glyphs |
| `--tx5` | `#8E8E86` | `#7E8585` | Eyebrows, hints, the quietest legible text |
| `--tx6` | `#BEBDB4` | `#5F6565` | Empty circles, struck-through text, disabled rules |

### 1.3 Lines

`--border` `#E9E6DC` / `#2E3030` — the standard divider and ring.
`--border2` `#F1EFE8` / `#262828` — inner dividers inside an already-bounded block.
`--border3` `#D9D5C8` / `#3D3F3F` — the one you can actually see; inputs, emphasis.

### 1.4 The four semantic tokens — chrome only

| Token | Light | Dark | Use |
|---|---|---|---|
| `--ok` / `--ok-bg` | `#1D7A4D` / `#E6F4EC` | `#5FC08D` / `#15291E` | A completed demo task, a health dot. **Never in a response** |
| `--warn` / `--warn-bg` / `--warn-tx` | `#D9A03C` / `#FDF6E3` / `#6B4A12` | `#C08A2E` / `#2A2313` / `#EBD9A8` | Admin table states only. **Never in a response** |
| `--focus` | `#8A8D8D` | `#8A8D8D` | Keyboard focus ring. One neutral that reads on both grounds |
| `--accent` | `#13343B` | `#13343B` | Retired. Kept only so the token does not dangle — do not use it |

### 1.5 Contrast, measured

Computed from the tokens above, not estimated.

| Pair | Light | Dark |
|---|---|---|
| Response body on page | **6.90:1** AA | **10.25:1** AAA |
| Headings on page | **12.69:1** AAA | **15.44:1** AAA |
| Body on card | 7.22:1 AAA | 9.40:1 AAA |
| Label on ink fill | 12.69:1 AAA | 15.44:1 AAA |
| `--tx4` caption on page | 5.13:1 AA | 6.57:1 AA |
| `--tx5` caption on page | 3.16:1 AA-large | 4.64:1 AA |
| `--tx3` on sunken | 5.09:1 AA | 6.67:1 AA |

`--tx5` is below 4.5:1 in light mode. That is deliberate and it is the floor —
use it only at 11px+ for eyebrows and hints, never for anything a teller must
read to do their job.

---

## 2. Typography

Two faces, two jobs. `--font-sans` is Inter for all chrome; `--font-serif` is
Lora for answer prose only. Both fall through to Noto Sans KR and Noto Sans
Khmer, so Hangul and Khmer render in one consistent face regardless of which
Latin face is in play.

```
--font-sans:  "Inter", "Noto Sans KR", "Noto Sans Khmer", ui-sans-serif, system-ui
--font-serif: "Lora",  "Noto Sans KR", "Noto Sans Khmer", Georgia, serif
```

### 2.1 The response scale

Benchmarked against Perplexity, then tightened. One reading size, one rhythm.

| Role | Size | Line height | Face | Colour |
|---|---|---|---|---|
| Section heading | 17.5px semibold | 1.35 | serif | `--tx1` |
| Body, list item, check row, callout | **15.5px** | **1.55** | serif | `--body` |
| AI interpretation | 15px | 1.55 | serif | `--tx4` |
| Metadata under a source | 12.5px | 1.5 | sans | `--tx5` |
| Citation badge | 11px mono | 1.35 | mono | `--tx3` |

**Why 1.55 and not 1.7.** At 1.7 a paragraph break, a list gap and a section
break all measured about the same, so the nine sections stopped reading as nine
sections. The hierarchy lives in the ratio between those three gaps, not in the
absolute line height.

**List markers must match their prose.** `marker:font-serif
marker:text-[15.5px] marker:text-[var(--body)]` — without the explicit
`marker:font-serif` they fall back to the sans stack and the numbering looks
like it belongs to a different document.

### 2.2 The chrome scale

15px section standfirst · 14px table cells and primary buttons · 13.5px body
copy in panels · 13px captions and secondary buttons · 12.5px labels, tabs,
badges · 11.5px dock rows · 11px uppercase eyebrows (`font-medium uppercase
tracking-wide`, always `--tx5`).

Do not introduce a new size. If something needs to be smaller than 11px it
needs to be somewhere else.

---

## 3. Space and rhythm

### 3.1 The response

```
Section heading            mt-9 mb-1.5     ← the largest gap. Always.
  Body paragraph           mt-2.5
  List                     mt-2, space-y-1.5, pl-6
  Check rows               mt-2, py-2, divided by --border
  Callout                  my-4
```

The section gap must stay larger than any gap inside a section. That is the
whole mechanism.

### 3.2 Section indentation

`SECTION_INDENT = "pl-6"` (24px). A numbered heading hangs its number in that
gutter (`absolute left-0`, serif 15px, `--tx5`) and everything belonging to the
section is set in the heading's text column. Unnumbered headings do not indent
their content — that keeps older answer shapes unchanged.

### 3.3 Layout

| Region | Value |
|---|---|
| Sidebar, expanded | `w-60` (240px) |
| Sidebar, collapsed rail | `w-12` (48px) |
| Admin console rail | `w-60`, `hidden md:flex` |
| Header | `h-12`, no fill, no border |
| Conversation ↔ source panel | `flex-1` each — an even split, measured at 695/696px |
| Conversation, no panel | `max-w-3xl`, `px-4` |
| Conversation, panel open | `max-w-full`, `px-8` |
| Floating dock | `bottom-4 right-4`, `w-[min(360px,92vw)]` |

The split is two flex children at `1fr`, not a hard-coded percentage. Dragging
the handle replaces the conversation's `flex-1` with an explicit pixel width.

---

## 4. Shape, elevation, motion

### 4.1 Radius

`rounded-full` (116 uses) — every button, pill and badge. The default.
`rounded-2xl` — the composer only.
`rounded-xl` (34) — cards, docks, panels, blocks inside a response.
`rounded-lg` (70) — menu rows, small inputs, icon buttons.
`rounded-md` — inline citation badges.

### 4.2 Elevation

Four levels, and nothing between them:

```
flat            no shadow                                  in-flow content
hairline        shadow-[0_0_0_1px_var(--border)]           composer, ring-as-border
raised          shadow-[0_4px_18px_rgba(0,0,0,0.14),
                        0_0_0_1px_var(--border)]           docks
floating        shadow-[0_6px_24px_rgba(0,0,0,0.16),
                        0_0_0_1px_var(--border)]           the task list
```

Prefer a ring over a shadow for anything in the flow. A response block gets a
fill or a border, never a shadow.

### 4.3 Motion

One easing for anything spatial: `cubic-bezier(0.32,0.72,0,1)`.

| Duration | Use |
|---|---|
| 150–200ms | Colour and opacity — hovers, tooltips, toasts |
| 220ms | Disclosure — a dock or row expanding via `grid-rows-[0fr] → [1fr]` |
| 260ms | The source panel opening |
| 300ms | Sidebar width |

**Never `transition-all` on anything that changes layout.** It animates
properties that cannot interpolate (`width: 0 → auto`) and the result is a jump
followed by a slide. The source panel animates `transform`, `flex-grow` and
`opacity` only — measured at 14 distinct widths across 22 frames, which is what
"smooth" means in a number.

Height animations use the grid-rows trick, not `max-height`:

```jsx
<div className={`grid transition-all duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)]
  ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
  <div className="overflow-hidden">…</div>
</div>
```

---

## 5. Components

### 5.1 Buttons

```jsx
/* primary — the only filled control */
"inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-2
 text-[13.5px] font-medium text-[var(--page)] transition-colors
 hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2
 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"

/* secondary */
"rounded-full bg-[var(--sunken)] px-3.5 py-1.5 text-[13px] font-medium
 text-[var(--tx1)] transition-colors hover:bg-[var(--hover)]
 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"

/* quiet — text only */
"rounded-full px-2.5 py-1.5 text-[13px] font-medium text-[var(--tx5)]
 transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)]"

/* icon */
"rounded-lg p-1.5 text-[var(--tx5)] transition-colors
 hover:bg-[var(--sunken)] hover:text-[var(--tx1)]"
```

`disabled` is `disabled:opacity-45 disabled:cursor-not-allowed`, or
`disabled:bg-[var(--sunken)] disabled:text-[var(--tx5)]` on a filled control.

Tailwind v4 preflight sets buttons to `cursor: default`. Add `cursor-pointer`
to anything actually clickable — the app does this globally in one style block.

### 5.2 State by fill weight, not hue

This is how the grayscale rule survives contact with real states:

| State | Treatment |
|---|---|
| Required / approved / selected | Solid `bg-[var(--tx1)] text-[var(--page)]` |
| Suggested / available / unselected | `bg-[var(--sunken)] text-[var(--tx4)]` |
| Confirmed fact | `Check` glyph, `--tx4` — sits back |
| Needs checking | `TriangleAlert` glyph, `--tx1` — comes forward |
| Ask the customer | `Info` glyph, `--tx5` — quietest |

A three-step weight ramp doing the work hue used to do. The glyph carries the
meaning; the weight carries the priority.

### 5.3 Response blocks

Every highlighted block in an answer is the same object:

```jsx
"rounded-xl bg-[var(--sunken)] px-5 py-4"
```

No border, no left accent rule, no shadow. Heading `text-[15px] font-semibold
text-[var(--tx1)]` with a `--tx4` glyph; body `font-serif text-[15.5px]
leading-[1.55] text-[var(--body)]`. Used by: no approved source, conflicting
documents, access restricted, credential interception, superseded banner.

The one exception is the in-answer checklist, which is bounded rather than
filled: `rounded-xl border border-[var(--border)] px-4 py-3`, no dividers
between rows.

### 5.4 Citation badge

```jsx
"ml-1 inline-block max-w-[210px] truncate rounded-md px-1.5 py-[2px]
 align-baseline font-mono text-[11px] leading-[1.35] transition-colors"
+ active ? "bg-[var(--hover)] text-[var(--tx1)]"
         : "bg-[var(--sunken)] text-[var(--tx3)] hover:bg-[var(--hover)]
            hover:text-[var(--tx1)]"
```

Grey ground, never white. No icon — the reference is the content. Deliberately
quieter than the prose it annotates.

### 5.5 Overlays that escape a clipping ancestor

The sidebar clips its overflow to animate width, so anything drawn inside it
and outside its box is cut off. Menus, tooltips and popovers measure their
trigger and draw at fixed coordinates:

```jsx
const b = el.getBoundingClientRect();
setPos({ left: Math.round(b.right + 8), top: Math.round(b.top + b.height / 2) });
// then: className="fixed z-[60] -translate-y-1/2" style={{ left, top }}
```

Re-measure on `resize` and on `scroll` with `capture: true` — scroll events do
not bubble.

Live examples: `RailTip`, `ProfileMenu`, `ScopeMenu`, `AccessScopeBadge`.

**Two rules for the next anchored overlay**, both learned from a card that
shipped cropped. No component in the app needs them today — the popover they
were written for has been retired — so they are guidance rather than code you
can copy:

1. **Fit the window on all four edges, not just the one you are avoiding.**
   Checking that a card clears the top is not enough. With the anchor itself
   scrolled below the fold, "above the anchor" is also off-screen. Every
   candidate position needs `y >= top && y + height <= viewportHeight - margin`,
   and the fallback needs clamping.
2. **Watch the box, do not sample it.** Measuring once after paint is wrong:
   the serif face loads later, the copy reflows taller, and nothing re-renders.
   Use a `ResizeObserver` on the card, plus `document.fonts.ready`, and cap
   its height so the content scrolls rather than the card overflowing.

If the anchor may be off-screen, scroll it into view before drawing — a
spotlight on something nobody can see explains nothing.

### 5.6 Tooltips

One visual, two placements. Inverted ground, no arrow:

```jsx
"rounded-lg bg-[var(--tx1)] px-2.5 py-1.5 text-[12.5px] font-normal
 leading-[1.45] text-[var(--card)] shadow-lg"
```

Never use the `title` attribute for anything a user needs — it appears late, in
the wrong place, unstyled. Use the drawn tooltip and keep `aria-label` for the
accessible name.

### 5.7 Z-index

```
10  in-flow stacking inside a panel
20  composer, floating source dock
30  sidebar, header, mobile scrim
40  source panel
46  floating task list        ← above the panel, below any dialog
50  modals
60  menus, tooltips, anchored overlays
80  toasts
```

Eight levels, all of them in use. Add to this list rather than inventing a
value between two of them.

### 5.8 Scrollbars

Gutter always reserved so nothing reflows; thumb transparent until the
container is scrolled or hovered. CSS alone cannot detect "is being scrolled",
so one capture-phase listener stamps `data-scrolling` on the element that moved
and clears it 700ms later.

---

## 6. Icons

lucide-react throughout. No emoji in the interface — a lucide glyph instead,
every time.

| Size | Use |
|---|---|
| `h-3 w-3` | Inside a badge or pill |
| `h-3.5 w-3.5` | Buttons, rows, inline — the default |
| `h-4 w-4` | Section glyphs, primary buttons |
| `h-6 w-6`+ | Empty states only |

Stroke weight carries emphasis: `2` for quiet and decorative, `2.25` for
default interactive, `2.5` for emphasis, `3`–`3.5` for a check inside a small
filled shape.

Give an icon-only control an `aria-label`. `_check.mjs` verifies every icon
name exists in lucide and that every import is used.

---

## 7. Bilingual layout

Three languages: `en`, `ko`, `km`. Two dictionaries, deliberately separate:

- **`UI`** — key-based chrome strings, `t("key")`. The production-correct
  pattern. `UI.km` spreads `UI.en` so a missing Khmer key falls back rather
  than rendering a key name.
- **`KO` / `KM`** — content maps keyed by the English string, `L(string)`. For
  answer bodies, document titles, action labels.

**Source documents are never translated.** A citation must reproduce approved
text verbatim; a badge says why the panel is in another language. That is a
compliance property, not an oversight.

Layout consequences:

- Korean runs ~10% longer than English, Khmer ~25% longer and taller. Never
  fix a height to fit English.
- Khmer needs more line height — the shared 1.55 was chosen with it in mind.
- Any component reading copy must own a `useT()`. The shell **is** the language
  provider and therefore cannot call `t()` — it reads `DICT[lang][s]` directly.
  `_check.mjs` fails the build if a component uses `t(` without the hook; this
  caught a white-screen crash once.

---

## 8. What the build refuses

| Check | Refuses |
|---|---|
| `check:hue` | Any `--ok` / `--warn` / `--accent` / `--link`, non-grey hex, or non-ring `--focus` inside the 33 response-layer components. Also `--card2` as a block fill |
| `check:components` | An unknown lucide name, an unused import, an unresolved JSX component, a component reading copy without `useT()` |
| `check:i18n` | Any content string with no Korean |
| `check:ssr` | 190 structural assertions across 8 render permutations — catches TDZ and undefined identifiers that `vite build` passes |
| `check:interact` | 89 assertions in jsdom — proves handlers run |
| `e2e` | 83 assertions in Chromium — the only suite that can see layout, because jsdom returns zero for every `getBoundingClientRect` |

`vite build` passing means nothing. Three white-screen bugs shipped past a
green build: an icon used but never imported, a callback referencing `send`
before initialisation, and a duplicate `Lock` import.

---

## 9. Decisions worth not relitigating

**No brand accent.** The teal went because it sat on exactly the elements the
eye lands on. Swap class patterns, not the token — a flat token swap gives you
white-on-white in dark mode.

**Grayscale responses.** Regressed three times before it was enforced in CI.
Every new block type arrives with its own idea of what "warning" looks like.

**Response prose is serif, chrome is sans.** The answer is a document; the
application around it is an application.

**One tracker, in the corner.** A top progress bar and a floating checklist
both existed; two progress trackers ask the reader which to believe.

**Nothing ticks itself.** Every checklist row derives from state the feature
produced. There is no setter, and CI fails if one is added.

---

## 10. Reuse checklist

Adding a component:

- [ ] Colours from tokens. No hex outside `THEME`
- [ ] Inside a response? No hue, no shadow, no border wrap. `--sunken` fill, one body size, one body colour
- [ ] Filled control? `bg-[var(--tx1)] text-[var(--page)]` — never `text-white`
- [ ] Radius from §4.1. Elevation from §4.2. Easing `cubic-bezier(0.32,0.72,0,1)`
- [ ] No `transition-all` on anything affecting layout
- [ ] Anchored overlay? Fixed positioning, `ResizeObserver`, fits all four edges
- [ ] Reads copy? `useT()`, keys in `UI.en` **and** `UI.ko`
- [ ] Icon-only? `aria-label`, and a drawn tooltip rather than `title`
- [ ] Type size already in §2.1 or §2.2 — do not add one
- [ ] `npm run verify && npm run e2e` both green before calling it done
