# PPCBank Policy & Guideline Search System — Runnable Prototype

A working implementation of the system described in
`../Policy_Search_System_Requirement_Spec.md`, built so the behaviour in the
proposal can be **demonstrated and tested**, not just described.

The demonstration library is built on **PPCBank’s real product taxonomy** (Heng
Heng, Piggy Bank, Songkhoem, SME 100–1000, smartBiz, PPCBank KHQR, Global Easy
Transfer, Visa Prestige Plus, CSS Card, PPCBank Pay, the trade finance set, the
Korea/Japan/China desks), sourced in `../PPCBank_Client_Profile.md`. **The clause
text is generated specimen material, not PPCBank policy** — every document says
so in its own text and carries a SPECIMEN badge in both UIs. See §4.

**The server has zero runtime dependencies.** No Docker, no Postgres, no GPU, no
API key. It uses Node's built-in SQLite and pure-JS retrieval.

```bash
cd prototype
node src/seed.js --reset     # build the demo bank — 176 documents, users, history (~40s)
node server.js               # http://localhost:4000
npm test                     # 911 acceptance tests + 4 structural suites
```

Requires Node 22.5+ (built-in `node:sqlite`). Verified on Node 24.15 / Windows 11.

### Two front ends over one API

Both clients render **the same approved mockup** and talk to the same API.

| URL | UI | For |
|---|---|---|
| `/` | **Admin workspace** — library, upload, approvals, dashboard, audit, settings | Doc Managers, Approval Managers, Auditors, Super Admin |
| `/chat` | **Policy Assistant** — a chat client: ask, cite, read sources | **Everyone.** Staff land here directly; the four administration roles land in the workspace and its rail links across. Asking happens here whatever your role — the workspace has no Ask screen in its menu |

They share the session, the API and every server-side guarantee. The chat client
exposes only the staff surface (`ASK.*`, `DOC.VIEW`/`DOC.DOWNLOAD`) — it has no
document-management or administration screens at all, and the permission keys are
still checked on every request regardless of which client calls.

### Two implementations of those front ends, and why both are kept

| Client | Stack | Served at | Needs |
|---|---|---|---|
| **React** | Vite 7 + React 19 + TypeScript 5.9, strict | `/` and `/chat` | one `npm install && npm run build` in `web/` |
| **Dependency-free** | one `.js` file per client, no build step | `/legacy` and `/legacy/chat` | nothing |

```bash
cd web
npm install
npm run build            # runs tsc --noEmit first, then vite build
cd .. && node server.js  # serves web/dist at / and /chat
npm run dev              # optional: Vite dev server on :5173, /api proxied to :4000
```

**The server picks whichever exists.** If `web/dist/` is absent, the
dependency-free client holds `/` and `/chat` and `node server.js` still works with
no toolchain at all. That is the point of keeping it: it is the fallback that
needs nothing, and the regression suites drive it.

**The design system is not duplicated.** `theme.css`, `styles.css` and `chat.css`
stay canonical in `public/` and are imported by the React entries, so the two
clients cannot drift — the approved mockup is the source of truth for both.

**What TypeScript is here for.** This project had already produced three bugs of
one kind: a field name that did not match the API (`rule_type = 'DEPARTMENT'`
where the column holds `'DEPT'` — a silent zero for all 19 departments, no error).
`web/src/types.ts` states every payload the API returns, and the build fails when
the client disagrees with it. During the migration that mechanism immediately
caught five more: `/dashboard` has no `queue` (that is `/jobs`), `/history` has no
`citations` array (only a count), `/audit` was returning bare category **keys**
where the type claimed objects, `/conversations/:id` returns
`{conversation, messages}` not `{id, title, turns}`, and a `Citation` carries
`excerpt`, not `text`. Each of those would have been a blank panel or a runtime
crash. The types are written against **live responses**, not guesses — a type
that lies is worse than no type, and the first draft of the dashboard type proved
it by crashing the screen on render.

*(The `/audit` one was later resolved the other way round: the route now returns
`{key, label}` objects in a fixed order, because the two clients had each been
keeping their own copy of that list and had drifted apart. See §3d.)*

---

## 1. Sign in as any of eight personas

**Click the card.** The sign-in screen is a panel per role — what it may do, which
surface it lands on, and every screen it gets there, with one chip bolded to say
what the role exists *for* (Settings for Super Admin, Approvals for the Approval
Manager, and so on; it is derived from the rarest permission the role holds, not
from a list somebody maintains). Clicking a persona signs you in as them.

The screen renders in **Korean by default** with an English switch, remembered per
browser — PPCBank is Korean-owned. The Korean is machine-drafted and served with
`reviewed: false`.

The username/password form is folded behind a link. It is still there because the
cards send the **seeded** password and this prototype can change one: an account
whose password has moved on shows *"Type X's password"* on its card and opens the
form with the username filled, rather than firing a request that can only fail.

Password for all, if you need it: `demo1234`. Each role sees a **different menu, a
different library, and different answers** — that is the point of the demo.

| Login | Person | Role(s) | What to look at |
|---|---|---|---|
| `sokha` | Sokha Dara | Staff (Credit) | Ask, citations, own history, refusals |
| `rathana` | Rathana Kim | Staff (Card Business) | Sees the card guideline; different permitted set |
| `dara` | Dara Chan | Doc Manager (Compliance) | Upload/revise, access rules, own-dept dashboard |
| `mealea` | Mealea Pich | Doc Manager (HR) | The ▲ NEEDS REVIEW scan and its review screen |
| `vichea` | Vichea Sok | Approval Manager (Compliance) | Pending queue, clause diff, approve/reject |
| `thida` | Thida Meng | Doc Manager **+** Approval Manager (FX) | Four-eyes: her own upload is blocked for her |
| `sophea` | Sophea Nou | Auditor | Append-only logs, watermarked export, read-only |
| `admin` | System Administrator | Super Admin | Settings, permission keys, eval runs, cache |

## 2. A five-minute guided tour

1. **Ask + citations.** In the **Policy Assistant** (`/chat`) as `rathana`, ask
   *"What is the maximum cash advance on a credit card?"* → answer with `GDL-CRD-0001 Article 5`. Open **Retrieval
   trace**: `LV1 105→8 · LV2 29→4 · LV3 → 5`, ~350 prompt clause tokens, ~`$0.005`.
   105 documents were in her permitted set; 8 reached LV2 and 5 clauses reached
   the model. That last number is the cost ceiling, and it does not move as the
   library grows.
1a. **A PPCBank product, asked the way staff ask it.** As `sokha`, ask *"What is
   the minimum opening deposit for a Heng Heng Account?"* → *"...requires a
   minimum opening deposit of USD 200..."* citing
   `GDL-OPS-0005 Heng Heng Account Guideline · Article 4`. Then *"What approval is
   needed for an SME 700 facility?"* → `GDL-SME-0001 · Article 6`. Click a source,
   then **OPEN FILE**: the popup shows the indexed text with your question's words
   highlighted — and a **SPECIMEN · NOT PPCBANK POLICY** badge, because the clause
   text is generated.
2. **Semantic cache.** Ask *"how much cash can I take from a credit card?"* —
   different words, same meaning → **⚡ CACHED**, `$0`, <10 ms, no model call.
3. **Honest refusal.** Ask *"What is the mandatory retirement age?"* →
   **⊘ NO CLAUSE**. Nothing invented.
4. **Invisible restriction.** Ask *"What is the approved valuation range for
   Project Meridian?"* → refusal. `POL-CRE-0001` exists and is ACTIVE, but is
   restricted to two named users, so sokha is not even told it exists. Sign in as
   `sophea` and ask again → answered.
5. **Old versions.** Ask *"What is the enhanced due diligence threshold?"* →
   **USD 25,000** (rev 2.0). Tick **Include old versions** → the superseded
   USD 50,000 clause appears, labelled `OLD VERSION` with its supersede date.
6. **SOURCE REVISED SINCE.** In My History, the pre-revision answer is flagged;
   reopen it → original answer, immutable, with a re-ask banner.
7. **The approval gate.** As `thida`, open **Approvals**: her own FX rev 3.1 is
   `BLOCKED — four-eyes: you uploaded this revision`. As `admin`, open the same
   row → clause-level diff → Approve or Reject (comment mandatory).
8. **The review screen.** As `mealea`, open `SOP-HRM-0001` → `▲ NEEDS REVIEW`,
   OCR confidence 71% **on pages 12–14**. The extracted text says
   *"USD 5,000 per trip"* but the page reads USD 50,000. Correct
   `Article 6` → the system re-verifies and flips the badge to ● INDEXED itself.
   Only now can it be published and answered from.
9. **Audit.** As `sophea`, browse the append-only log and export CSV — the file
   carries a watermark naming the exporter.
10. **Evaluation.** As `admin`, **Run evaluation set** → accuracy, average
    clauses per answer, fabricated-citation count, and an explicit GO / NO-GO. Each
    figure explains itself on hover; the full write-up is
    [`../Golden_Set_Evaluation_Explained.md`](../Golden_Set_Evaluation_Explained.md).

## 3. What is actually implemented

| Spec | Implemented behaviour | Where |
|---|---|---|
| Epic C, §10.3 | LV1 doc → LV2 chapter → LV3 clause narrowing; hybrid vector + BM25; rerank; ≤5 clauses | `src/retrieval.js`, `src/bm25.js` |
| BR-01, AC-05 | Citation enforcement **in code**, not in the prompt — model refs are validated against retrieved clauses, unmatched refs are dropped, no citation ⇒ refusal | `src/answer.js` |
| BR-03 | Clause-preserving chunking on `Article N` / `មាត្រា` / `제N조` (the Korean form matched nothing until the supplied samples exposed it) / Roman-numeral `I.`–`X.`; oversized clauses split with the number inherited by every part | `src/chunk.js` |
| BR-04/04a/04b/04c, §9.1 | Union access rules (all-staff / dept / role / user), enforced as a **pre-filter before retrieval**; restricted docs 404 rather than "no access" | `src/retrieval.js`, `src/lifecycle.js` |
| BR-08/09/10, AC-08 | Dual index: `index_kind` ACTIVE vs ARCHIVE. Superseded clauses **leave** the active index, so they cannot outrank current content | `src/lifecycle.js` |
| BR-11 | Permanent `doc_code`, monotonic MAJOR.MINOR, full lifecycle, **one ACTIVE per doc_code** verified inside the publish transaction | `src/lifecycle.js` |
| BR-12, EC-16/17 | Auto-saved per-user history, searchable, own-only, undeletable, with SOURCE REVISED SINCE detection | `src/answer.js` |
| BR-13/13a/13b | Optional-but-binding gate; type-forced approval; self-approval blocked in code **and** by a DB `CHECK (decided_by <> submitted_by)`; reject needs a comment | `src/lifecycle.js`, `src/db.js` |
| BR-13 **line** | Sequential multi-step approval from the real sample POU-019/0826: five signatures, only the CURRENT step may act, only the LAST publishes, and `RETURN` (PPCBank 05:Cancel to modify) keeps the index and the signatures while `REJECT` (04) discards them | `src/lifecycle.js` |
| BR-03 **circulars** | Roman-numeral sections (`I.`–`X.`) chunked as clauses, Groupware header block read as metadata, per-document-type coverage floor — the supplied sample went from **0 clauses / 0.00 coverage** to **8 sections / 0.71** | `src/chunk.js`, `src/pipeline.js` |
| §10.4 | Full job state machine, weighted honest progress, four quality-flag families, stale-heartbeat monitor, retry ≤3, verify-before-green, badge precedence | `src/pipeline.js` |
| §10.5 | Status is computed and has **no setter** anywhere in the API; review screen resolves causes and the system flips the badge | `src/pipeline.js` |
| §10.6 | Semantic cache with all four walls: permission scope, transactional invalidation, borderline ⇒ miss, 30-day TTL | `src/cache.js` |
| §9.0 | All 26 permission keys, 5 roles, union across roles, dept scoping, enforced on **every** route | `src/rbac.js`, `src/api.js` |
| §9.0 **admin** | Add / update users, role assignment, role→permission-key editing, departments and branches. Guards: no self-lockout, no removing the last Super Admin, SUPER_ADMIN keys immutable, retire-never-delete while referenced, approver-on-an-open-line protected, server-side validation, and every change audit-logged with before/after in the same transaction | `src/admin.js` |
| §9.0 **org chart** | A strict tree — **BRANCH → DEPARTMENT → EMPLOYEE**. A department is created *under* a branch; a person's branch is **derived** from their department and cannot be set on them. Guards: a department must name its branch, a closed branch cannot take one, a person's departments may not span two branches, moving a department moves its members, and a branch with departments can be neither closed nor deleted | `src/admin.js`, `src/rbac.js`, `src/db.js` |
| BR-05, Wall 7 | Append-only audit — SQLite triggers reject UPDATE/DELETE for everyone incl. Super Admin; watermarked exports | `src/db.js`, `src/audit.js` |
| §8.1 | Menus rendered from permission keys — hidden, not disabled | `src/api.js` (`menuFor`) |
| Mockup | UI follows `../policy_search_system_mockup.html`: its `<style>` block is the base stylesheet **verbatim**, and every screen renders live data into its class structure | `public/styles.css`, `public/app.js` |
| A2, AC-04 | Incremental re-index: clause diff vs previous revision; unchanged clauses reuse their embedding | `src/pipeline.js` |
| D2, §8.5 | Golden-set runner with GO / NO-GO verdict and independent fabrication check | `src/eval.js` |
| §10.5.5 | 3 × 👎 on one clause in 7 days → auto-escalation to the owning Doc Manager | `src/answer.js` |
| EC-01 | Image-only PDF → OCR path → low-confidence flag → review, never invented text | `src/parse.js` |
| Formats | **Upload accepts `.docx` and `.pdf` only** — the format gate runs before the name and size checks. The parser also reads `.txt` and `.md`, which is how the seeded corpus is built | `src/config.js`, `src/parse.js` |
| B2, §9.0 | **OPEN FILE opens a viewer popup in the app**, not a new browser tab: `ORIGINAL` frames the real file (PDF), `TEXT` shows the text the index extracted with the asked terms highlighted. A *view-in-app-only* document has no download but still opens in `TEXT` | `src/api.js` (`/documents/:id/text`), `public/app.js`, `public/chat.js` |

`node test/smoke.js` proves each of these: **911 assertions, 0 failures**, every
test named after the rule it verifies.

(The count moves by one or two between corpus revisions: two of the sections
assert once per returned citation, so the total is data-dependent by design.)

---

## 3a. The UI is the approved mockup, not a lookalike

`public/styles.css` is `../policy_search_system_mockup.html`'s `<style>` block
copied **verbatim**, with live-app-only rules (login screen, error surfaces,
data-driven widths) appended below a marked divider. `public/app.js` renders real
data into the mockup's own components:

| Mockup component | Live behaviour |
|---|---|
| `.thread` with `.q` bubbles and `.a` cards | the real Q&A transcript for this session |
| inline `.cite` chips inside the prose | one per cited clause; the answer's `(see [n])` markers are replaced in place, and clicking a chip opens that document |
| `.srcs` / `.src` blocks | the actual retrieved LV3 clause text, italic Newsreader excerpt |
| `.trace` LV1→LV2→LV3 strip + `.cost` | the real narrowing counts and token cost, or the cache-hit similarity |
| `.oldwrap` / `.oldsrc` / `.oldtag` | genuinely superseded clauses from the archive index, with supersede date and replacement |
| `.norel` | the BR-01 refusal, when nothing retrievable cleared the threshold |
| `.hist` panel with `.hgrp` / `.hitem` / `.hs` pills | the asker's own history, grouped, with ✓ ANSWERED / ⊘ NO CLAUSE / ⚡ CACHED / SOURCE REVISED SINCE |
| `.stat` badges, `.accpill` | computed index status and the access summary ("ALL STAFF", "2 DEPTS · 1 ROLE") |
| `.dstat` boxes, `.pbar`, `.stagerow` | live lifecycle, job progress and pipeline stage strip |
| `.rule` cards with `.sw` toggles and `.tagx` tags | the editable access rules; Save is one atomic PUT that invalidates cache |
| `.kpi` / `.panel` / `.bars` / `.qrow` | real usage, cost, cache and evaluation figures |

**Scrolling.** The mockup is a static page, so it let the whole document scroll. The
live app locks the viewport instead: the sidebar, topbar, scope bar, history-panel
header and the ask input are all fixed, and there are three independent scroll
regions — the chat transcript, the history list, and (on every other screen) the
content area. Below 1100px the history panel is hidden and normal page scrolling
returns, matching the mockup breakpoint.

Two deliberate departures: the mockup's hard-coded figures are replaced by real
ones (so the cost chart has as many bars as there are days of data, not six), and
the mockup's unwired "Filter ▾" button is not shipped — this build has no dead
controls.

**The React client renders the same markup.** `web/src/**` emits the mockup's own
class names, and it imports `public/theme.css` / `styles.css` / `chat.css` rather
than copying them, so a drift in one client shows up as a broken layout instead of
a subtly different one. Three differences from the dependency-free client are
intentional:

- **Screens are state, not URL routes** (`web/src/admin/AdminApp.tsx`) — parity
  with the existing client. Adding a router would change browser-back behaviour on
  an internal tool that has none today, which is a behaviour change dressed up as
  a migration. The cost is that a screen is not deep-linkable; ⌘K covers
  navigation.
- **Adding an access target opens a real picker**, not `window.prompt()` asking for
  a list number. The prompt was a shortcut in a dependency-free file, not a design
  decision worth carrying over.
- **`--mono` and `.sectionlbl`** were added to the shared stylesheet, because the
  mono stack and the small brass sub-section label were repeated inline in dozens
  of places and a React style object cannot hold a literal in step with the rest.

---

## 3b. The org chart is a tree: branch → department → employee

A **department belongs to exactly one branch**, and an **employee belongs to a
department**. A person's branch is therefore *derived* — it is not a field on the
user, and no screen offers one. `Settings → Branches & Departments` is where the
whole chart is edited; the departments table is grouped under its branch, so the
table has the shape of the chart.

**Why derived rather than stored.** The two together would be two answers to one
question. The demo data made that concrete before the change: `sokha` was
recorded at Chroy Changvar Branch while belonging to head-office Credit, so
"which branch is Sokha in" had two defensible answers and no way to choose. With
one place recording it, that state cannot be entered at all.

Five guards keep the derivation well defined, each refusing with a sentence that
says what to do instead:

| Attempt | Refusal |
|---|---|
| Create a department with no branch | *a department sits under a branch — choose the branch to create it under* |
| Create one under a **closed** branch | *0125 Kampot Branch is closed — reopen it, or pick an open branch* |
| Set a branch on a **person** | *a branch is not set on a person — it comes from their department* |
| Give somebody departments in **two** branches | *these departments belong to different branches — T4581 is under 0133…, BRN is under 0100…* |
| Close or delete a branch that still has departments | *…still has 1 active department(s) — retire or move them first, because closing the branch would leave their members with no location* |

Moving a department to another branch is allowed, and **moves its members with
it** — the save reports how many, because that is the part an admin would
otherwise discover afterwards.

Two names, two rules: a department **name** is unique *within* a branch (two
branches may each run a "Credit" desk), while its **code** stays unique
*bank-wide*, because the code is the middle segment of every `doc_code` the
department issues and those are permanent (BR-11).

> **What this leaves open — Q19.** All nineteen seeded departments are head-office
> functions (Compliance, HR, Credit, Card Business…), which is what they describe:
> an AML policy is issued by head-office Compliance, not by a branch. Under a
> strict tree that leaves the eleven city and provincial branches with **no
> departments and therefore no staff**. Staffing one means first creating a
> department under it. Whether PPCBank runs branch-level units, or posts
> head-office staff to branches, is spec open point **Q19** — the bank has to tell
> us, and until it does the prototype refuses to guess.

## 3c. The PPCBank logo — where it came from

`public/brand/` holds three files. Two are PPCBank's **own artwork, unmodified**,
downloaded from the bank's website:

| File | What it is | Source |
|---|---|---|
| `ppcbank-logo.svg` | full-colour lockup, 240×48 | `ppcbank.com.kh/wp-content/themes/ppcbank/dist/images/logo_23070778.svg` |
| `ppcbank-logo-white.svg` | white lockup, 240×48 | `…/logo-white_bbe2b081.svg` |
| `ppcbank-mark.svg` | the square mark alone, 48×48 | **derived** from `ppcbank-logo.svg` — same 17 paths, viewBox narrowed to the mark |

Nothing is redrawn or traced. The mark is the colour lockup with its viewBox
cropped to the icon and the two wordmark paths dropped, so it is the same
artwork at a different aspect ratio.

Where each one is used:

| Slot | Variant | Why |
|---|---|---|
| Admin sidebar | white lockup | the rail is navy `--ink-surface` |
| Both login cards | colour lockup | the card is on paper |
| Chat rail | mark | 28 px beside "PPCBank / Assistant" |
| Browser tab (all four entries) | mark | square, and legible at 16 px |

The sidebar and login headings now read **"Policy Search"** rather than
"PPCBank / Policy Search": the lockup already says PPCBank, and saying it twice
in 40 px of vertical space looked like a mistake.

> **One thing for the bank to confirm.** These are the assets published on
> ppcbank.com.kh, which is not the same as being handed a brand pack. Before this
> goes in front of anyone outside the project, ask PPCBank for the official files
> and their usage rules (minimum sizes, clear space, whether the white lockup is
> the approved treatment on a dark ground). Dropping in replacements is a
> file-for-file swap — nothing but `public/brand/` needs to change.

## 3d. Filter lists are served, not duplicated

The audit screen's two rows of filter chips are **ordered and labelled by the
server** (`GET /api/audit` → `categories`, `outcomes`). Each client used to keep
its own copy, and they had drifted: the same ten category filters appeared in two
different orders, and `REVIEW` was called *"REVIEW ACTIONS"* in one client and
*"QUALITY REVIEW"* in the other. Now there is one ordered list with one label
each, and a category added server-side shows up in both front ends without either
being touched.

Three layout faults were fixed with it, all in the shared stylesheet so both
clients get them:

- **`.chip` never breaks mid-label.** `white-space: nowrap` — without it
  *"QUALITY REVIEW"* wrapped onto two lines and read as two chips.
- **`.chip` has an explicit `line-height`.** The chips whose labels start with a
  mockup glyph (`⊘ ⚡ ✓`) were rendering one pixel taller than their neighbours,
  so the row sat very slightly uneven.
- **The filters use `.toolrow`, which is what the mockup uses for a row of
  chips.** The React screen had them in a `.panel > .rb`; `.rb` is styled as
  `.rule .rb`, so outside a rule card it had no flex, no gap and no wrapping at
  all, and the chips were crammed together. `test/classnames.mjs` catches a class
  that does not exist — it cannot catch one that exists but only under a
  different parent, which is why this needed the eye.

## 3e. The rail is screens; the avatar is your account

The workspace rail used to end in an ACCOUNT group — My Profile, Policy
Assistant, Sign out — sitting directly on top of an avatar menu whose items are
*My profile · Change password · Sign out*. Two of the three were offered twice,
a hand-span apart, which is a question rather than a convenience.

The avatar menu keeps them, on three counts: it already carries your name,
username, roles, department and branch, so the actions sit next to what they act
on; the chat client has the identical control, one component in `theme.css`
rather than two rails that drift; and a password change lives there and nowhere
else, which matters because Staff never reach the admin workspace at all and
before this had no way to change their own password.

- **My Profile is hidden, not deleted.** The server still declares it, so ⌘K
  finds it and the avatar menu opens it. Two ways in, one list.
- **Ask left the workspace menu** for the same reason — two Ask screens meant
  two histories and two sets of scope chips to keep in step. The route still
  works and `ASK.QUERY` still guards it.
- That surfaced a stale landing: `STAFF` mapped to `'ask'`, which was true until
  asking moved. It then named a screen the menu no longer offers, invisible only
  because the chat redirect fires first. Staff land in `'chat'` now, and both
  clients fall back to the library rather than to Ask.
- **The chat link moved to the footer** and reads *"Policy Assistant (chat) →"*.
  It leaves this workspace rather than moving inside it, so it takes nav-item
  metrics but a muted colour and never the active treatment.

`test/rail.mjs` holds all of it: 16 assertions that the two rails declare the
same groups and the same screens in the same order, that Dashboard leads, and
that neither nav duplicates an account action. Proven by re-introducing both
bugs — My Profile back in the nav fails 4, dropping Settings from one client
only fails 1.

## 4. Honest limitations — read this before demoing to the bank

The prototype is faithful about *architecture and rules*. Three components are
deliberate **stand-ins**, each isolated behind a seam so a real component drops
in without touching anything else. They are labelled in the source too.

**1. The embedding model is a lexicon stub, not a neural model** (`src/embed.js`).
It normalises text, drops stopwords, folds domain synonyms and phrases onto
canonical concepts, and hashes that into an L2-normalised vector. It genuinely
demonstrates paraphrase matching — but only for relationships the lexicon knows.
Consequences:
- A cache hit effectively requires the same canonical concept *set*. A real model
  gives smoother similarity.
- Cross-language matching works only for the few km/ko tokens seeded in the
  lexicon. Real multilingual behaviour depends on open question **Q2**.

**2. The reranker is a transparent feature blend, not a cross-encoder**
(`rerank()` in `src/retrieval.js`): hybrid score + exact-number match +
clause-number mention + heading-concept overlap + title-field weighting +
document affinity. Every term is explainable, and each was added to fix a
specific observed failure — but it cannot resolve semantics.

**3. There is no OCR engine.** For the scanned sample, `src/parse.js` reads an
`%OCR-SIM` payload the generator embeds, which is what makes the §10.5.3 review
walkthrough runnable end to end. A real PDF with no text layer and no OCR engine
raises `OCR_REQUIRED` and **fails honestly** rather than inventing text.

### The corpus: 176 documents, built on PPCBank's real product taxonomy

`node src/make-corpus.js` generates **167 synthetic documents** across **19
departments** and four document types, which the seed ingests alongside the 8
hand-written "hero" documents. Generation is deterministic (a PRNG seeded per
`doc_code`), so re-seeding reproduces the same library and the golden set stays
meaningful.

**45 of those documents cover PPCBank's published product set, 29 of them under a
distinctly PPCBank product name**, taken from
`ppcbank.com.kh` and recorded with provenance in `../PPCBank_Client_Profile.md`:
Heng Heng, Piggy Bank, Buddy Bank, Junior and VIP Savings, SongKhoem Installment,
Songkhoem Loan, Annatean Rohas, Car for Cash, SME 100 / 300 / 700 / 1000,
smartBiz, smartPay, PPCBank KHQR, Fast Account (e-KYC), Global Easy Transfer,
Western Union, UPI Money Express, Visa Prestige Plus, CSS Card, Visa Business
Gold, PPCBank Pay, API Suites, Letter of Credit, Bank Guarantee, Escrow Service,
and the Korea / Japan / China desks. Four departments exist because PPCBank
presents them as distinct businesses: **Trade Finance, FinTech, SME Banking,
Foreign Desk**.

> ### Every generated document says it is not PPCBank policy
>
> Using real product names is what makes the demo convincing, and is exactly why
> each generated file opens with a `SPECIMEN — GENERATED DEMONSTRATION DOCUMENT`
> notice, and why both front ends show a **SPECIMEN · NOT PPCBANK POLICY** badge
> wherever the text appears. The notice sits above the first chapter, so the
> clause chunker never sees it and it can never be retrieved or cited.
>
> A document PPCBank uploads carries no marker and is never badged. **Nothing in
> this library should ever be quoted as the bank's position.**

The library deliberately spans real states rather than 176 identical rows:

| | |
|---|---|
| 151 ACTIVE, 8 SCHEDULED, 4 PENDING_APPROVAL, 4 NEEDS_REVIEW, 7 with a superseded revision | lifecycle variety |
| all-staff / department / department+role / named-users-only (8 restricted) | the full BR-04 union model |
| 1,490 clauses in the active index, 117 in the archive | BR-08 dual index |

The NEEDS_REVIEW documents are not faked: the generator gives a few documents a
scanned-style cover page and contents list that genuinely fails the
`CLAUSE_COVERAGE_LOW` quality gate — and it is **exactly those documents**, verified,
so the one-line SPECIMEN notice does not push any clean document over the gate.

### Cost per answer: capped, not flat

Measured over all 32 golden questions (offline provider, 176 documents):

| | |
|---|---|
| Average end-to-end answer | **14 ms** |
| Average clause tokens in the prompt | **278** |
| Average clauses sent to the model | 3.97 of a maximum 5 |
| Questions hitting the 5-clause ceiling | 19 / 32 (59%) |
| Average clauses cited | 2.69 |
| **Average cost per answer** | **$0.00374** |

An earlier revision of this README claimed "sixteen times the documents, same
per-answer cost", citing $0.0016. **That comparison was wrong** — it measured a
single question that happened to retrieve one clause, and quoted it as if it were
the average.

The honest version is more useful anyway. Per-answer cost *did* rise as the
corpus grew, because the retriever now finds four or five plausible clauses where
eight documents offered one or two. But it is rising into a wall: **C2 / AC-03
caps the prompt at five clauses**, 59% of questions are already there, and the
prompt cannot grow past it. Adding the remaining 800+ documents of PPCBank's real
library cannot raise the per-answer cost.

That is stronger than "flat", and it is what to put to the bank: **cost per
answer has a hard ceiling that does not depend on corpus size.** Full-document
RAG has no ceiling at all.

### Measured accuracy — and a correction to what an earlier revision claimed

The golden set scores **62.5% (20/32)** on the 176-document library, **0
fabricated citations**, 2.69 clauses per answer → verdict **NO-GO** against the
AC-01 target of 90%.

Split by how the question is phrased:

| Question style | Score |
|---|---|
| **PPCBank product names** ("minimum for a Heng Heng Account", "margin on a documentary credit", "how often must API Suites credentials rotate") | **11/12 — 91.7%** |
| Generic banking wording ("loan-to-value limit for commercial property", "procurement threshold for a formal tender") | 9/20 — 45.0% |

**A 47-point gap on the same corpus with the same embedding stub.** A product
name is the highest-signal term a policy library contains, and PPCBank staff ask
in product names — so the number that matters for this client is the 91.7%, and
the generic 45% is the floor for questions that name nothing distinctive.

> #### Correction: part of the earlier accuracy loss was a corpus defect, not the embedding
>
> A previous revision reported 52.9% and attributed the whole drop from 85.7% (at
> 8 documents) to the lexicon-stub embedding hitting its ceiling. **That
> attribution was partly wrong, and the evidence was visible in the UI.**
>
> Asking *"what approval is needed for an SME 700 facility?"* returned three
> citations from three different documents, each stating a **different collateral
> requirement** — 107%, 114%, 108%. The generator was letting every document
> pick its own best title matches from a shared clause bank *independently*, so
> seven SME documents each claimed the "SME 700 Facility" clause and each rolled
> its own numbers. The retriever was not confused; the corpus genuinely contained
> seven contradictory SME 700 rules, and no ranking function can pick the "right"
> one when they are all equally valid matches.
>
> Two changes fixed it — primary clauses are now **awarded exclusively** to one
> document in a first pass, and a rule's numbers are seeded on *(subject, clause)*
> rather than on the document, so a clause carried by several documents states one
> consistent figure while its document-specific scope sentence still keeps the
> text distinct. Accuracy went **54.8% → 62.5%** overall and **72.7% → 91.7%** on
> product questions, with no change to retrieval, ranking or thresholds.
>
> The lesson is worth carrying into the real deployment: **a contradictory corpus
> looks exactly like a bad retriever.** Before tuning ranking on PPCBank's real
> library, check whether two documents state the same rule differently — because
> if they do, the system is right to be uncertain, and the fix is a document
> problem for the bank to resolve, not a model problem for us.

What remains is genuinely the embedding stub: failures are dominated by LV1
choosing the wrong *document* when the question names nothing distinctive, not by
clause selection within a correctly chosen document.

Three further honest caveats on that 62.5%:

- **At 176 documents some questions legitimately have more than one correct
  source.** "What is the outward remittance cut-off time?" is answered by both the
  hero FX Remittance Guideline and the generated Foreign Exchange Policy; "what
  approval is needed for an SME 700 facility?" is answered by both the SME 700 /
  1000 guideline and the SME Banking Programme Policy. The golden set asserts a
  single expected document, so a defensible citation scores as a miss. A
  production golden set lists acceptable answers per question. The measured
  figure therefore *understates* usefulness somewhat.
- The remainder are real misses of the near-miss kind already described above
  (a lexically matching heading beating body semantics).
- **12 of the 22 PPCBank product questions we wrote never entered the exam.**
  Their target document came out restricted or department-scoped in this seed, and
  a golden expectation pointing at a document the test user cannot see would fail
  for permission reasons rather than retrieval reasons. The seed now *reports*
  this rather than shrinking the exam silently — a golden set that quietly loses
  a third of its questions is worse than a small one that says so.

This is precisely why the proposal frames AC-01's ≥90% as a **PoC commitment
measured with a real embedding model and cross-encoder on the bank's own
documents** — and it is now a measured argument rather than a promise.

**The system correctly refuses to call this a pass.** Two representative failures,
both the same class of stub weakness:

- *"Is supporting documentation needed for a remittance of USD 5,000 **or more**?"*
  → cites Article 3 (the *below*-threshold rule) instead of Article 4. Article 3's
  heading is a near-perfect lexical match; only real semantics separate them.
- *"What is the branch vault cash holding limit?"* (asked by a user who cannot see
  the Operations SOP) → answers from "Cash Advance Limit" instead of refusing.
  **No permission leak** — the restricted document is never retrieved or cited;
  the retriever simply over-trusts the shared CASH+LIMIT concepts.

Both are exactly what a real embedding model plus cross-encoder reranker resolve,
which is why AC-01's ≥90% is framed in the proposal as a **PoC commitment measured
on the bank's own documents**, not a claim about this stub. The refusal threshold
was tuned on the golden set, as §10.6 principle 3 prescribes; accuracy is flat
across 0.20–0.50, and the default sits mid-plateau at 0.30.

### Also not built (and why)

- **Real SSO** — sessions are cookie + `x-session` token with scrypt-hashed
  passwords. AD/LDAP/OAuth2 is open question **Q4**.
- **Virus scanning, encryption at rest** (BR-07, Wall 6) — deployment concerns,
  not application logic.
- **Multipart upload** — the API takes `contentBase64` or a `samplePath` into
  `samples/`. The UI upload form uses `samplePath`.
- **Notifications** (E1, §10.5.2) — escalations and review triggers are written
  to the audit log rather than sent by email.
- **Khmer/Korean UI translation** — English only; the label dictionary (§8.3) is
  the input for that work.

---

## 5. Using a real Claude model instead of the offline provider

The default `offline` provider is deterministic and extractive: it builds the
answer from the retrieved clause text, so the whole pipeline — including citation
enforcement and refusals — runs with no network and no key. To use a real model:

```bash
npm install @anthropic-ai/sdk
export ANTHROPIC_API_KEY=sk-ant-...        # or: ant auth login
LLM_PROVIDER=anthropic node server.js
```

The SDK is loaded lazily, so it is not needed for the default path. The Claude
call (`src/llm.js`) uses:

- **`claude-opus-5`**, adaptive thinking (the Opus 5 default) at `effort: low` —
  answering from ≤5 supplied clauses is a simple grounded-extraction task.
- **`max_tokens: 2000`** — deliberately small, because a policy answer is one
  short paragraph (~400 output tokens per the sizing estimate).
- **A strict tool** (`answer_from_clauses`) so the model returns
  `{refused, answer, used_clause_refs}` with a validated shape instead of prose
  that has to be parsed.
- **Server-side refusal fallbacks on by default** (`betas:
  ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`): if a safety
  classifier declines, the API re-runs the request on a fallback model in the same
  call rather than the request simply stopping. Disable with `LLM_FALLBACKS=0`.
- A most-specific-first typed error chain, and `stop_reason: "refusal"` mapped to
  the standard refusal response — never to uncited fallback text (EC-06).

Switching providers changes nothing else: BR-01 enforcement lives in
`src/answer.js`, so a model can never talk its way past the citation rule.
With `LLM_PROVIDER=anthropic`, LV1/LV2 summaries are also model-written instead of
extractive.

## 6. Configuration

Everything is env-overridable; defaults in `src/config.js` map to §8.5 Settings.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` / `DB_FILE` | `4000` / `data/policy.db` | server and database |
| `LLM_PROVIDER` | `offline` | `offline` \| `anthropic` |
| `LLM_MODEL` / `LLM_EFFORT` | `claude-opus-5` / `low` | model and reasoning effort |
| `LLM_FALLBACKS` | `1` | server-side refusal fallbacks |
| `LV1_TOP` / `LV2_TOP` / `FINAL_CHUNKS` | `3` / `4` / `5` | narrowing widths (AC-03) |
| `W_VEC` / `W_BM25` | `0.6` / `0.4` | hybrid blend |
| `REFUSAL_THRESHOLD` | `0.30` | below this ⇒ "no relevant clause" |
| `CACHE_SIMILARITY` / `CACHE_TTL_DAYS` | `0.95` / `30` | cache gates 3 and 4 |
| `CACHE_ENABLED` | `1` | set `0` to demo the cost without caching |
| `PRICE_IN_PER_MTOK` / `PRICE_OUT_PER_MTOK` | `5` / `25` | cost model (Opus 5 rates) |
| `DOWNVOTE_THRESHOLD` | `3` | 👎 escalation rule |

## 7. How this maps to the proposed production stack

The proposal specifies React + Spring Boot + PostgreSQL/pgvector. This prototype
is layered so that port is mechanical rather than a rewrite:

| Prototype | Production |
|---|---|
| `src/db.js` schema | PostgreSQL DDL — same tables, `embedding vector(1024)` via pgvector |
| `src/embed.js` | a real multilingual embedding service (decided by Q2) |
| `src/bm25.js` | Postgres full-text search or OpenSearch, language-aware tokenizer |
| `rerank()` | a cross-encoder reranker |
| `src/pipeline.js` | the queue-based worker (same states, stages, flags, weights) |
| `src/api.js` route guards | `@PreAuthorize("hasAuthority('DOC.UPLOAD')")` |
| SQLite triggers on `audit_log` | Postgres rules / append-only partitions |
| `public/*` | the React app |

The business rules — citation enforcement, the permission pre-filter, the atomic
publish, cache scoping, four-eyes — live in plain modules with no SQLite-specific
logic, so they port as-is.

## 8. Layout

```
prototype/
  server.js              HTTP server (node:http) + static files
  src/
    config.js            all tunables (§8.5 Settings)
    db.js                schema (§10.2) + append-only audit triggers
    rbac.js              26 permission keys, 5 roles (§9.0)
    parse.js             .txt/.md/.docx/.pdf + OCR path (§10.4 PARSING)
    chunk.js             clause chunking, LV1/LV2 index keys, clause diff (BR-03)
    embed.js             embedding STUB + analyzer  ← replace with a real model
    bm25.js              BM25 keyword scoring (deck slide 5)
    pipeline.js          ingestion state machine, quality flags, review (§10.4/10.5)
    lifecycle.js         doc identity, atomic publish, approval, access (BR-11/13)
    retrieval.js         permission pre-filter, LV1→LV2→LV3, hybrid, rerank
    cache.js             semantic cache + 4 walls (§10.6)
    llm.js               provider seam: offline | anthropic
    answer.js            orchestration + BR-01 citation enforcement + history
    eval.js              golden-set runner, GO/NO-GO (D2)
    audit.js             append-only writes + watermarked export
    api.js               every route guarded by one permission key
    admin.js             user/role/branch/department CRUD + no-self-lockout guards
    hash.js              scrypt password hashing, constant-time verify
    seed.js              the demo bank
    make-corpus.js       generates the 176-document PPCBank specimen library
    make-samples.js      generates the .docx and the scanned PDF
  samples/               7 policy documents (+2 generated binaries)
  public/                the dependency-free client + the SHARED design system
    theme.css            semantic tokens, dark mode  ← imported by BOTH clients
    styles.css           the mockup's stylesheet     ← imported by BOTH clients
    chat.css             the chat client's sheet      ← imported by BOTH clients
    app.js, chat.js      the dependency-free clients (served at /legacy)
  web/                   the React client (served at / and /chat once built)
    index.html           admin entry          chat.html   staff-chat entry
    vite.config.ts       two entries, /api proxy, ../public allowed for the CSS
    src/
      types.ts           every API payload, written against live responses
      api.ts             the one place this app talks to the server
      shell/             session, theme, login
      ui/                Modal + FormModal, Toasts, FileViewer, Highlight, useAsync
      chat/              the staff Policy Assistant
      admin/             shell + ⌘K palette
        screens/         Library, DocumentDetail, Access, Upload,
                         Approvals, Dashboard, Audit, Settings, Profile
                         (Ask.tsx is still here and still routed -- it is
                          hidden from the RAIL, not deleted, so a bookmark
                          keeps working; asking is the chat client’s job)
        screens/panes/   the four Settings detail panes (Users, Departments,
                         Doctypes, Llm) with the administration CRUD
    dist/                build output — absent is fine, see the top of this file
  test/smoke.js          911 acceptance tests
  test/classnames.mjs    every React class must exist in the SHARED stylesheets
  test/selectors.mjs     no $() result used as a list -- that typo blanks a screen
  test/i18n-admin.mjs    every string the workspace translates must have Korean
  test/rail.mjs          the two admin rails must offer the same screens, in order,
                         and neither may duplicate an account action
  data/                  created at runtime (SQLite + uploads)
```

`data/` is disposable — delete it and re-run the seed at any time.
