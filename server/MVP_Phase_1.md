# MVP — Phase 1

*Internal Policy & Guideline Search System (RAG) · Phnom Penh Commercial Bank*

---

## Name

**PPCBank Policy Search — Phase 1 (Core System)**

A runnable internal search system that answers a staff question about bank policy in plain language and **always names the document and clause the answer came from**, or refuses.

Two front ends over one API:

| | Who it is for | Where |
|---|---|---|
| **Policy Assistant** | **everyone** — ask, read the source, nothing else. This is where every question is asked, whatever your role | `/chat` |
| **Admin Workspace** | Doc Managers, Approval Managers, Auditors, Super Admin — documents, approvals, audit, settings | `/` |

Staff hold no administration key, so sign-in takes them straight to the chat; the four administration roles land in the workspace and its rail links across. One sign-in, and the role decides what you see.

This is **P1 — Core System** in the phased plan (§14 of the requirement spec), delivered on top of the P0 proof of concept: full ingestion pipeline, RBAC, semantic cache, incremental re-index, and the admin dashboard.

---

## Reason

A bank's policies are correct, current, and effectively unfindable. They sit in Word and PDF files across shared drives; the version in circulation is often not the version in force; and the person who knows which clause applies is in another department.

The cost is not inconvenience. It is a teller quoting last year's cash-advance limit to a customer, and a compliance breach that nobody notices until the audit.

Three things follow from that, and they are why this is a **RAG** system rather than a chatbot:

1. **An uncited answer is worse than no answer.** A confident wrong number is acted upon. Citation is enforced in code (BR-01) — the model's references are validated against the clauses actually retrieved, unmatched references are dropped, and an answer left with no citation becomes a refusal. The model is never trusted to cite honestly.

2. **Superseded policy must not compete with current policy.** When a revision publishes, the old clauses *leave* the active index (BR-08). They remain readable on request, but they can no longer be retrieved as the answer.

3. **Nobody may be shown a document they are not entitled to see.** Permission is a **pre-filter before retrieval**, not a check afterwards, and a restricted document answers 404 rather than "no access" — because "you may not see this" already discloses that it exists (BR-04, EC-10).

The whole system exists to make those three things true at the same time.

---

## Scope

### Input

| | |
|---|---|
| **Documents** | **`.docx` and `.pdf` only** — the two formats the bank actually holds policy in. Max 50 MB, PPCBank's own CBS filename rules enforced verbatim. The parser also reads `.md` and `.txt`, which is how the seeded demonstration corpus is built, but neither can be uploaded |
| **Upload route** | drag-and-drop or file picker, or a pick from the sample corpus. The format gate runs **before** the name and size checks, so a spreadsheet is refused for being the wrong kind of thing rather than for having the wrong filename |
| **Document metadata** | title, owning department, document type, effective date, change summary, approval routing, search-access rules |
| **Structure the parser looks for** | `Article N` · `មាត្រា` (Khmer) · `제N조` (Korean) · Roman numerals `I.`–`X.` for circulars |
| **Questions** | free text from staff, optionally narrowed by department and document type, optionally including superseded versions. The scope is **one setting shared by both front ends**, so the same question cannot answer in one and refuse in the other |
| **Administration** | users, role assignment, role→permission-key mapping, branches, departments, document types & code scheme |
| **Configuration** | LLM provider and model, embedding model, retrieval widths, refusal threshold, cache TTL and similarity — by environment variable |
| **Interface language** | the chat client in English, Khmer and Korean; the **sign-in screen and the admin workspace** in Korean and English, **Korean by default**, as one shared choice |

### Output

| | |
|---|---|
| **An answer** | **text — the clause itself, quoted** — with each claim carrying a clickable clause chip and the original file attached beside it. Or the standard refusal, which names the scope filter in force if one caused it |
| **Sources** | document code, revision, department, type, effective date; `VIEW` opens the extracted text with the asked terms highlighted, `VIEW ORIGIN` frames the real file when the document is downloadable |
| **A permanent identity per document** | `doc_code` = `TYPE-DEPT-NNNN` (e.g. `POL-CMP-0001`), never reissued, never rewritten |
| **An audit trail** | append-only; SQLite triggers reject UPDATE and DELETE for everyone, Super Admin included; CSV exports watermarked with the exporter and timestamp |
| **Per-user history** | auto-saved, searchable, own-only, undeletable, flagged when a cited revision has been superseded since |
| **Operational reporting** | monthly usage and cost split by whether a model was called, cost per department, cache hit rate, indexing queue, golden-set GO / NO-GO |

### Explicitly out of scope in Phase 1

- Writing or editing policy text — the system reads documents, it does not author them
- Any answer not grounded in an indexed clause — there is no general-knowledge fallback
- Automatic translation of policy content between Khmer, English and Korean
- Integration with the core banking system (CBS) or the Groupware approval workflow
- Public or customer-facing access of any kind

---

## Functions

### 1. Ingestion — file to searchable clause

Upload → parse → **clause-preserving chunking** → three-level index → verify → publish.

Clauses are never split on a token count that ignores meaning: an oversized clause is split with its number inherited by every part, so a citation always resolves. The job state machine reports weighted, honest progress, raises four families of quality flag (including image-only PDFs routed to OCR and flagged low-confidence rather than invented), retries up to three times, monitors stale heartbeats, and **verifies before it goes green**.

Re-indexing is incremental (AC-04): a new revision is diffed clause by clause against the previous one and unchanged clauses reuse their embedding.

### 2. Retrieval — three-level narrowing

`LV1 documents → LV2 chapters → LV3 clauses`, hybrid vector + BM25, reranked, capped at **≤ 5 clauses** to the model (AC-03). The hierarchy is what keeps cost flat as the corpus grows: the model reads a handful of clauses, never the corpus.

Below the refusal threshold the system says *no relevant clause found* instead of guessing.

### 3. Answering with enforced citation

The model writes from the retrieved clauses only. Its references are then **validated in code** against those clauses; anything unmatched is dropped; an answer with nothing left standing becomes a refusal (BR-01, AC-05).

### 4. Semantic cache

A repeated question — in meaning, not in wording — is served without a model call. Four walls: scoped to the asker's permissions, transactionally invalidated on publish or access change, borderline similarity counts as a miss, 30-day TTL. The chat tile says which happened: **teal `AI`** for a model call, **brass bolt** for a cache hit.

### 5. Document lifecycle & the approval gate

Permanent `doc_code`, monotonic `MAJOR.MINOR`, exactly one ACTIVE revision per document enforced inside the publish transaction (BR-11).

Approval is optional but binding, and a document type can **force** it regardless of what the uploader ticked (BR-13). Self-approval is blocked in code *and* by a database `CHECK (decided_by <> submitted_by)`. A sequential approval **line** — five signatures, modelled on the bank's real circular POU-019/0826 — allows only the current step to act and only the last to publish; `RETURN` keeps the staged index and the signatures collected, `REJECT` discards them.

### 6. Access control

26 permission keys across 5 roles, union across roles, department-scoped, enforced on **every** route. Menus render from keys — hidden, not disabled — and the API check is the real boundary (§8.0(4)).

### 7. Administration

Users, roles, role→permission-key editing, branches, departments, document types & code scheme. The org chart is a strict tree: **BRANCH → DEPARTMENT → EMPLOYEE**, where a person's branch is *derived* from their department and cannot be set on them, so it can never contradict itself.

Guards worth naming: no self-lockout, the last Super Admin cannot be removed, Super Admin's key set is immutable, referenced rows are retired rather than deleted, an approver on an open line cannot be deactivated, and every change is audit-logged with before/after **in the same transaction as the change**.

### 8. Audit & evaluation

Append-only audit of every action. A golden-set "mystery shopper" exam scores TOP-1 clause accuracy, average clauses per answer, and fabricated citations, and returns an explicit **GO / NO-GO** — the exam is the go/no-go, not opinions (§8.5).

### 9. The way in — a sign-in screen that teaches the permission model

The permission model *is* the demonstration, so the sign-in screen explains it before anyone signs in. Each role gets a panel: what it may do in one sentence, which surface it lands on, and every screen it gets on each surface — **served by `menuFor()`, the same function that builds the real menu**, so the panel cannot promise a screen the role is redirected away from.

Three decisions worth naming, because each was a correction:

- **One chip per panel is bold: the screen that role exists for.** Read flat, five panels of four-to-six chips say the roles are much the same. They are not — the Approval Manager holds no upload key at all. The bold chip is *derived*, not listed: it is the screen gated by the rarest permission the role holds, counted across the roles that exist. A hand-written "strong point per role" table would be a second copy of the permission model, and a second copy drifts.

  | Role | Is for |
  |---|---|
  | Super Admin | **Settings** |
  | Auditor / Compliance | **Audit Logs** |
  | Approval Manager | **Approvals** |
  | Document Manager | **Document Library** |
  | Staff / Employee | **Ask** (they have no workspace at all) |

- **The card is the sign-in.** Clicking a persona signs you in; the username/password form is folded away behind a link. The card sends the seeded password *only while that account still has it* — an account whose password was changed opens the form with the username filled instead, because a shortcut list must not contain shortcuts that cannot work.

- **Korean leads.** PPCBank is Korean-owned, so the screen renders in Korean with an English switch, remembered per browser. It is a **separate catalogue** from the chat's: that one is English/Khmer/Korean and requires a Khmer value for every key, which would have meant inventing Khmer for a screen nobody asked to be in Khmer. The Korean is marked unreviewed in the payload it is served in.

**The workspace speaks the same language.** Picking English at sign-in lands you in an English workspace, and the switch is in the topbar as well — **one choice, two surfaces, one stored preference.** The whole of the chrome is translated: rail, breadcrumbs, screen titles, table headers, panel headings, buttons, form labels, empty states, the account menu. Verified by driving every screen in both languages and both clients and finding **nothing left in English**.

Two things are deliberately *not* translated, and the reasons are worth having on the slide:

- **The long explanatory tooltips.** This interface teaches as it goes — most controls carry a paragraph explaining the rule behind them, often naming a business rule. Machine-drafted Korean for a paragraph that explains a compliance guarantee is worse than English a reader can look up.
- **The bank's own content.** Document titles, clause text, department names, audit detail, permission keys. The value of a policy answer is that it is the bank's wording, not a paraphrase of it.

The catalogue is keyed by the **English source text** rather than by invented keys, which is what makes that split safe: an untranslated string renders as the English, never as a raw key. A test then extracts every string the two clients actually pass through the lookup and requires a Korean entry for each, so a new string added without a translation fails the suite rather than appearing as an English button in a Korean panel.

Inside the workspace the same principle applies to the rail: screens above the line, your account below it. **Asking is the chat client's job** — the workspace had a second Ask screen, which meant two histories and two sets of scope chips to keep in step, so it is hidden from the menu (the route still works, and `ASK.QUERY` still guards it). My Profile and Sign out live in the avatar menu, the same control the chat client has, rather than being offered twice a hand-span apart.

### What is in the build today

*Measured from the seeded demo database on 2026-08-27; the evidence rows move as the system is used.*

| | |
|---|---|
| Documents · revisions | **176** · 186 (158 ACTIVE) |
| Index | **1,490** LV3 clauses ACTIVE + 775 LV1/LV2 summaries; 82 clauses ARCHIVE |
| Org | 12 branches · 19 departments · 5 document types |
| Access | 8 users · 5 roles · 26 permission keys |
| Evidence | 680 questions logged · 2,411 audit rows · 32 golden-set items |
| Cost | $2.0873 total, **$0.00307 per question**; 16.0% served from cache with no model call |
| Retrieval | 65% of model-called answers were sent the full 5-clause cap; 293 prompt clause tokens on average |
| Tests | **911 assertions, 0 failures**, plus three structural suites: 16 rail-parity checks, 13 translation-coverage checks, every React class defined in a shared stylesheet, and no single-element selector used as a list |
| Code | ~23,500 lines (server 8,700 · dependency-free clients 6,650 · React 8,100) + ~2,950 of tests, **zero runtime dependencies** (Node's built-in SQLite, pure-JS retrieval) |

---

## Next Plan

### P2 — Hardening (next, ~4 weeks per §14)

1. **Replace the stand-in embedder.** This is the single highest-value change. The current `embed()` is an honest local stand-in — a concept-token bag, not a neural model — and it is why the golden set scores **TOP-1 62.5% against a 90% target and reads NO-GO**. Citation enforcement and the narrowing already hold at 0 fabrications and 2.80 clauses per answer; it is retrieval ranking that the stub costs. Swapping that one function changes nothing else in the codebase. **Blocked on Q2** (which languages the model must cover).
2. **Answer the open-question register.** 19 questions (Q1–Q19) are recorded in §13 of the spec and referenced throughout. Q1 (approved network boundary for the model), Q2 (languages) and Q9 (whether the bank has an ISO document-control code scheme) gate real work.
3. **Load test and security review** against the sizing estimate.
4. **Automate the evaluation run** in CI — the CLI already exits non-zero on NO-GO, so it can gate a release today.
5. **UAT with each department writing its own golden questions.** The people who know which clause is correct are the people who wrote the clause; a golden set assembled by engineers tests what engineers assumed.
6. **Have a native speaker review the Korean and Khmer.** All three catalogues are machine-drafted and say so — they are served with `reviewed: false`, and the interface reports it rather than hiding it. The sign-in screen is the one that explains the permission model, so unreviewed wording there is worth an hour of somebody's time.

### Before any real deployment

- **Set `SESSION_SECRET`.** Without it a signing key is generated per instance, so every redeploy signs everyone out.
- Decide document retention and the audit-log retention window.
- Confirm the branch codes: `0100`, `0126` and `0133` are observed in the CBS screenshots the bank supplied; the rest are assigned in the same four-digit shape and await confirmation (**Q10**).

### Go-live

Full migration of 1,000+ documents, training, and handover. The sizing arithmetic for 1,000 → 10,000 documents is worked through in `Infrastructure_Sizing_Estimate.md`.

### Candidates for a later phase — not committed

Khmer/Korean translation of policy *content* (the UI is already multilingual, and the Khmer and Korean catalogues are marked unreviewed); CBS and Groupware integration; a mobile client; per-clause change subscriptions for staff.

---

## What changed most recently

*Since the last review. Grouped the way the work actually divided, for anyone building a deck from this.*

**One question, one place to ask it.** The workspace had its own Ask screen alongside the chat client's — two histories, two sets of scope chips, and each rail linking to the other. Asking is now the chat's job alone. Hidden from the menu rather than deleted: the route and its permission key are unchanged.

**Scope is one setting, not two.** The same question could answer in the chat and refuse in the workspace, because each screen kept its own filter. It is one shared preference now, and a refusal caused by a narrowed scope says so instead of reading as *"no such policy."*

**The sign-in screen explains the permission model.** A panel per role, served by the same function that builds the real menu, with one chip bolded to say what the role exists for. Korean by default with an English switch. Clicking a card signs you in.

**The workspace speaks Korean or English.** The whole of the chrome, sharing the sign-in screen's choice — pick EN there and the workspace comes up in English. Driven screen by screen in both clients and both languages with nothing left untranslated. The long teaching tooltips and the bank's own content stay English on purpose.

**Your account lives in one place.** The avatar menu — name, roles, department, branch, and the actions on them — is the same control on both surfaces. It is how a member of Staff changes their own password, which before this was impossible for them: the only password route required an administration key.

**Everything below is now measurable rather than asserted.**

| | |
|---|---|
| Approvals | search, status and date filters, done server-side so they are correct past the page limit |
| Upload | drag-and-drop; Word and PDF only, refused on format before name or size |
| Dashboard | monthly usage and cost, split green for a model call and gold for a cache hit |
| Small screens | the workspace rail becomes a strip rather than disappearing — below 900px it previously left no navigation at all |
| Typography | aligned to the bank's sibling product, type scale included |

**Accessibility is measured, not eyeballed.** Every new coloured surface was checked with a contrast script that walks to the first opaque ancestor. It caught three failures that looked fine: a hover strip at 2.37:1 in dark mode, a link at 3.61:1, and a chip painted in a role colour that only passed for one role out of five. All now sit above 4.5:1 in both themes.

---

## Reference

| | |
|---|---|
| Specification | `Policy_Search_System_Requirement_Spec.md` — business rules, acceptance criteria, edge cases, §13 open questions |
| Evaluation | `Golden_Set_Evaluation_Explained.md` — what TOP-1, CLAUSES, HALLUC. and VERDICT each measure |
| Cost & security | `Cost_Saving_and_Data_Security_Methodology.md` |
| Sizing | `Infrastructure_Sizing_Estimate.md` |
| Client facts | `PPCBank_Client_Profile.md` — every asserted fact with its public source |
| Format findings | `PPCBank_Document_Format_Analysis.md` — the two real documents the bank supplied, analysed |
| Running it | `prototype/README.md` |
