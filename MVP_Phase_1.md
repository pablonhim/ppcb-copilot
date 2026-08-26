# MVP — Phase 1

*Internal Policy & Guideline Search System (RAG) · Phnom Penh Commercial Bank*

---

## Name

**PPCBank Policy Search — Phase 1 (Core System)**

A runnable internal search system that answers a staff question about bank policy in plain language and **always names the document and clause the answer came from**, or refuses.

Two front ends over one API:

| | Who it is for | Where |
|---|---|---|
| **Policy Assistant** | every member of staff — ask, read the source, nothing else | `/chat` |
| **Admin Workspace** | Doc Managers, Approval Managers, Auditors, Super Admin | `/` |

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
| **Documents** | `.docx` (built-in ZIP reader), `.pdf` (text-operator extractor), `.md`, `.txt` — max 50 MB, PPCBank's own CBS filename rules enforced verbatim |
| **Upload route** | drag-and-drop or file picker, or a pick from the sample corpus |
| **Document metadata** | title, owning department, document type, effective date, change summary, approval routing, search-access rules |
| **Structure the parser looks for** | `Article N` · `មាត្រា` (Khmer) · `제N조` (Korean) · Roman numerals `I.`–`X.` for circulars |
| **Questions** | free text from staff, optionally narrowed by department and document type, optionally including superseded versions |
| **Administration** | users, role assignment, role→permission-key mapping, branches, departments, document types & code scheme |
| **Configuration** | LLM provider and model, embedding model, retrieval widths, refusal threshold, cache TTL and similarity — by environment variable |

### Output

| | |
|---|---|
| **An answer** | prose, with each claim carrying a clickable clause chip — or the standard refusal, which names the scope filter in force if one caused it |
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

### What is in the build today

*Measured from the seeded demo database; the last three rows move as the system is used.*

| | |
|---|---|
| Documents · revisions | **176** · 186 (158 ACTIVE) |
| Index | **1,490** LV3 clauses ACTIVE + 775 LV1/LV2 summaries; 124 clauses ARCHIVE |
| Org | 12 branches · 19 departments · 5 document types |
| Access | 8 users · 5 roles · 26 permission keys |
| Evidence | 346 questions logged · 1,879 audit rows · 32 golden-set items |
| Tests | **616 assertions, 0 failures** |
| Code | ~12,800 lines, **zero runtime dependencies** (Node's built-in SQLite, pure-JS retrieval) |

---

## Next Plan

### P2 — Hardening (next, ~4 weeks per §14)

1. **Replace the stand-in embedder.** This is the single highest-value change. The current `embed()` is an honest local stand-in — a concept-token bag, not a neural model — and it is why the golden set scores **TOP-1 62.5% against a 90% target and reads NO-GO**. Citation enforcement and the narrowing already hold at 0 fabrications and 2.80 clauses per answer; it is retrieval ranking that the stub costs. Swapping that one function changes nothing else in the codebase. **Blocked on Q2** (which languages the model must cover).
2. **Answer the open-question register.** 19 questions (Q1–Q19) are recorded in §13 of the spec and referenced throughout. Q1 (approved network boundary for the model), Q2 (languages) and Q9 (whether the bank has an ISO document-control code scheme) gate real work.
3. **Load test and security review** against the sizing estimate.
4. **Automate the evaluation run** in CI — the CLI already exits non-zero on NO-GO, so it can gate a release today.
5. **UAT with each department writing its own golden questions.** The people who know which clause is correct are the people who wrote the clause; a golden set assembled by engineers tests what engineers assumed.

### Before any real deployment

- **Set `SESSION_SECRET`.** Without it a signing key is generated per instance, so every redeploy signs everyone out.
- Decide document retention and the audit-log retention window.
- Confirm the branch codes: `0100`, `0126` and `0133` are observed in the CBS screenshots the bank supplied; the rest are assigned in the same four-digit shape and await confirmation (**Q10**).

### Go-live

Full migration of 1,000+ documents, training, and handover. The sizing arithmetic for 1,000 → 10,000 documents is worked through in `Infrastructure_Sizing_Estimate.md`.

### Candidates for a later phase — not committed

Khmer/Korean translation of policy *content* (the UI is already multilingual, and the Khmer and Korean catalogues are marked unreviewed); CBS and Groupware integration; a mobile client; per-clause change subscriptions for staff.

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
