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

**Zero runtime dependencies.** No `npm install`, no Docker, no Postgres, no GPU,
no API key. It uses Node's built-in SQLite and pure-JS retrieval.

```bash
cd prototype
node src/seed.js --reset     # build the demo bank — 175 documents, users, history (~40s)
node server.js               # http://localhost:4000
node test/smoke.js           # 186 acceptance tests
```

Requires Node 22.5+ (built-in `node:sqlite`). Verified on Node 24.15 / Windows 11.

**Two front ends over one API:**

| URL | UI | For |
|---|---|---|
| `/` | **Admin workspace** — library, upload, approvals, dashboard, audit, settings | Doc Managers, Approval Managers, Auditors, Super Admin |
| `/chat` | **Policy Assistant** — a chat client: ask, cite, read sources | Staff. In production this is what most of the bank gets |

Both share the session, the API and every server-side guarantee. The chat client
exposes only the staff surface (`ASK.*`, `DOC.VIEW`/`DOC.DOWNLOAD`) — it has no
document-management or administration screens at all, and the permission keys are
still checked on every request regardless of which client calls.

---

## 1. Sign in as any of eight personas

Password for all: `demo1234`. Each role sees a **different menu, a different
library, and different answers** — that is the point of the demo.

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

1. **Ask + citations.** As `rathana`, ask *"What is the maximum cash advance on a
   credit card?"* → answer with `GDL-CRD-0001 Article 5`. Open **Retrieval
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
    clauses per answer, fabricated-citation count, and an explicit GO / NO-GO.

## 3. What is actually implemented

| Spec | Implemented behaviour | Where |
|---|---|---|
| Epic C, §10.3 | LV1 doc → LV2 chapter → LV3 clause narrowing; hybrid vector + BM25; rerank; ≤5 clauses | `src/retrieval.js`, `src/bm25.js` |
| BR-01, AC-05 | Citation enforcement **in code**, not in the prompt — model refs are validated against retrieved clauses, unmatched refs are dropped, no citation ⇒ refusal | `src/answer.js` |
| BR-03 | Clause-preserving chunking on `Article N` / `មាត្រា` / `제N조`; oversized clauses split with the number inherited by every part | `src/chunk.js` |
| BR-04/04a/04b/04c, §9.1 | Union access rules (all-staff / dept / role / user), enforced as a **pre-filter before retrieval**; restricted docs 404 rather than "no access" | `src/retrieval.js`, `src/lifecycle.js` |
| BR-08/09/10, AC-08 | Dual index: `index_kind` ACTIVE vs ARCHIVE. Superseded clauses **leave** the active index, so they cannot outrank current content | `src/lifecycle.js` |
| BR-11 | Permanent `doc_code`, monotonic MAJOR.MINOR, full lifecycle, **one ACTIVE per doc_code** verified inside the publish transaction | `src/lifecycle.js` |
| BR-12, EC-16/17 | Auto-saved per-user history, searchable, own-only, undeletable, with SOURCE REVISED SINCE detection | `src/answer.js` |
| BR-13/13a/13b | Optional-but-binding gate; type-forced approval; self-approval blocked in code **and** by a DB `CHECK (decided_by <> submitted_by)`; reject needs a comment | `src/lifecycle.js`, `src/db.js` |
| §10.4 | Full job state machine, weighted honest progress, four quality-flag families, stale-heartbeat monitor, retry ≤3, verify-before-green, badge precedence | `src/pipeline.js` |
| §10.5 | Status is computed and has **no setter** anywhere in the API; review screen resolves causes and the system flips the badge | `src/pipeline.js` |
| §10.6 | Semantic cache with all four walls: permission scope, transactional invalidation, borderline ⇒ miss, 30-day TTL | `src/cache.js` |
| §9.0 | All 26 permission keys, 5 roles, union across roles, dept scoping, enforced on **every** route | `src/rbac.js`, `src/api.js` |
| BR-05, Wall 7 | Append-only audit — SQLite triggers reject UPDATE/DELETE for everyone incl. Super Admin; watermarked exports | `src/db.js`, `src/audit.js` |
| §8.1 | Menus rendered from permission keys — hidden, not disabled | `src/api.js` (`menuFor`) |
| Mockup | UI follows `../policy_search_system_mockup.html`: its `<style>` block is the base stylesheet **verbatim**, and every screen renders live data into its class structure | `public/styles.css`, `public/app.js` |
| A2, AC-04 | Incremental re-index: clause diff vs previous revision; unchanged clauses reuse their embedding | `src/pipeline.js` |
| D2, §8.5 | Golden-set runner with GO / NO-GO verdict and independent fabrication check | `src/eval.js` |
| §10.5.5 | 3 × 👎 on one clause in 7 days → auto-escalation to the owning Doc Manager | `src/answer.js` |
| EC-01 | Image-only PDF → OCR path → low-confidence flag → review, never invented text | `src/parse.js` |
| Formats | `.txt`, `.md`, **`.docx`** (built-in ZIP reader), `.pdf` (text-operator extractor) | `src/parse.js` |
| B2, §9.0 | **OPEN FILE opens a viewer popup in the app**, not a new browser tab: `ORIGINAL` frames the real file (PDF), `TEXT` shows the text the index extracted with the asked terms highlighted. A *view-in-app-only* document has no download but still opens in `TEXT` | `src/api.js` (`/documents/:id/text`), `public/app.js`, `public/chat.js` |

`node test/smoke.js` proves each of these: **186 assertions, 0 failures**, every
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

### The corpus: 175 documents, built on PPCBank's real product taxonomy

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

Measured over all 32 golden questions (offline provider, 175 documents):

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

The golden set scores **62.5% (20/32)** on the 175-document library, **0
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

- **At 175 documents some questions legitimately have more than one correct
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
    seed.js              the demo bank
    make-samples.js      generates the .docx and the scanned PDF
  samples/               7 policy documents (+2 generated binaries)
  public/                UI (mockup design tokens)
  test/smoke.js          100 acceptance tests
  data/                  created at runtime (SQLite + uploads)
```

`data/` is disposable — delete it and re-run the seed at any time.
