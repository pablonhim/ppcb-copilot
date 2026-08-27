# Internal Policy & Guideline Search System (RAG)
## Requirement Specification — Rev 1.0

| | |
|---|---|
| **Client** | **Phnom Penh Commercial Bank Plc (PPCBank)** — 567 staff, licensed by the National Bank of Cambodia |
| **Project** | Internal Policy & Guideline Search System |
| **Type** | Document Management + RAG-based Natural Language Search (Chatbot) |
| **Document volume** | 1,000+ documents (Word / PDF), growing |
| **Prepared by** | KOSIGN — Development Team |
| **Date** | 2026-08 |
| **Status** | Draft for internal planning & vendor response |

Facts about PPCBank cited in this document — headcount, capital, regulator,
branch names, product names — are sourced from the bank's own public website and
recorded with their provenance in **`PPCBank_Client_Profile.md`**. Nothing about
the bank is estimated here without being labelled as an assumption.

---

## 1. Objective

Build an internal system that allows PPCBank staff to ask questions in natural language (chatbot style) and receive **accurate answers with the exact clause cited** (document name + Article/Clause number), sourced from 1,000+ internal policy and guideline documents — while keeping **LLM token/API operating costs flat** as document volume grows, through a 3-level hierarchical indexing architecture.

### 1.1 Why PPCBank specifically

PPCBank's banking licence carries a standing obligation, stated on the bank's own
site: *"Phnom Penh Commercial Bank Plc shall abide by the law on Banking and
Financial Institutions and all rules, regulations, circulars, and conditions
issued by the National Bank of Cambodia."*

Three consequences follow directly, and they are the reason for three of the
hardest requirements in this specification:

1. **A bank that must comply with all NBC rules must be able to prove what its
   own current policy says.** Hence BR-01: every answer cites the clause it came
   from, enforced in code, and an answer with no supporting clause is a refusal
   rather than a guess.
2. **A regulated institution must be able to show who asked what, and what they
   were told.** Hence BR-05: the audit log is append-only at the database level —
   no role, including Super Admin, can alter or delete an entry.
3. **PPCBank is 60% Korean-owned** (Jeonbuk Bank 50% and JB Woori Capital 10%,
   both JB Financial Group; OK Next 40%, OK Financial Group) and operates a
   Korea Desk, a Japan Desk and a China Desk. Governance material therefore
   arrives in Korean as well as Khmer and English. Hence the clause parser in
   BR-03 recognises `Article N`, `មាត្រា` **and** `제N조` — this is an operating
   reality of the bank, not a speculative feature.

## 2. Problem Statement

- Staff currently search policies manually (file server / shared folder). Finding the correct clause takes too long and often returns outdated versions.
- Full-document RAG (feeding whole documents into an LLM) becomes **too expensive at 1,000+ documents** — token cost grows linearly with corpus size.
- Answers without a cited source cannot be trusted for compliance-sensitive banking work.
- Document revisions currently require full reprocessing, which is slow and costly.

**Concretely, at PPCBank.** The bank runs a wide retail and business product set
under its own product names — Heng Heng, Piggy Bank, Buddy Bank, VIP and Junior
Savings, SongKhoem Installment, Songkhoem Loan, Annatean Rohas, Car for Cash,
SME 100 / 300 / 700 / 1000, smartBiz, smartPay, PPCBank KHQR, Fast Account
(e-KYC), Global Easy Transfer, Western Union, UPI Money Express, Visa Prestige
Plus, CSS Card, Visa Business Gold, PPCBank Pay, the API Suites, and the trade
finance set (Letter of Credit, Document Collection, Bank Guarantee, Escrow).
Each carries its own limits, eligibility rules and approval authority.

A teller asked *"what is the minimum opening deposit for a Heng Heng Account?"*
needs one clause from one current document, and needs to be able to show the
customer where it comes from. A relationship manager asked whether an SME 700
facility can be approved without Credit Committee sign-off needs the same. That
question shape — **named product, specific number, cite the clause** — is what
this system is built to answer, and it is why answers name their source clause
rather than paraphrasing.

Branch-level variation makes it sharper still: PPCBank's published branch hours
differ between the Main, Heng Ly Market and Preah Sihanouk Provincial branches
and the rest of the network. "When does my branch close on Saturday" has a
different correct answer per branch, so a single confident paraphrase is worse
than useless — the answer must be traceable to the document that governs *that*
branch.

## 3. Scope

### 3.1 Two corrections from PPCBank's supplied samples

Circular **POU-019/0826** and its attachment changed two things in this
specification. Both are implemented; the full gap analysis is in
`PPCBank_Document_Format_Analysis.md`.

1. **Clause structure is not only `Article N`.** PPCBank's internal circulars
   are numbered with **Roman-numeral sections** (`I. Purpose`, `II. Process
   Change`, …). The supplied sample chunked to **zero clauses at 0.00 coverage**
   against the original pattern. Roman-numeral sections are now first-class
   clause units, cited as `Section III`, and the clause-coverage floor is set
   **per document type** — a circular's salutation, preamble and signature block
   are legitimately outside any numbered section, so holding it to the policy
   floor of 0.80 would have sent every circular to the review queue.

2. **BR-13's approval gate is a LINE, not a single approver.** The sample carries
   **five sequential signatures** (Officer → Unit Manager → Unit Manager →
   Senior Manager → Senior Manager), and PPCBank's CBS runs the same shape for
   card operations (Teller → Chief Teller → Branch Manager, statuses
   `01:Requested` → `02:Approving` → `03:Approve`). BR-13 now models an ordered
   line in which only the current step may act and only the final signature
   publishes. Two consequences:
   - **Four-eyes is re-derived.** In the real document the drafting Officer is
     also the first signatory, so the rule cannot be "the author may not sign".
     It is now *no one person may occupy two steps of the same line* (BR-13a).
   - **A third decision exists.** PPCBank distinguishes `04:Reject` ("cannot be
     modified and must be processed again") from `05:Cancel to modify` ("can
     still be modified"). Reject discards the staged index; **Return** keeps both
     the index and the signatures already given and resubmits to the same step.

### In Scope
- Document ingestion (Word `.docx`, PDF) with metadata tagging
- Clause-preserving chunking (`Article N` / `제N조` / `មាត្រា` **and Roman-numeral
  `I.`–`X.` sections** — no arbitrary token truncation)
- **Groupware circulars** as a document type, with the bank's own document number
  (`POU-019/0826`), distribution list, reference field and attachments
- 3-level hierarchical index (LV1 document summary → LV2 chapter summary → LV3 clause source text 300–500 tokens)
- Hybrid retrieval: vector search + keyword (BM25) + reranking
- Chat interface with mandatory source citation (document + clause number)
- Question/answer caching for repeated queries
- Incremental re-indexing (changed portions only)
- Answer quality evaluation framework
- Admin dashboard (documents, index status, usage, cost)

### Out of Scope (Phase 1)
- Document authoring/editing workflow (system is read/search only for policies)
- Cross-system integration (HR, Core Banking) — Phase 2 candidate
- Mobile native app (responsive web only)

## 4. User Roles

| Role | Description |
|---|---|
| **Super Admin** | System configuration, tenant/LLM settings, cost monitoring, user management |
| **Document Manager** (per department) | Upload, tag metadata, publish/retire documents, trigger re-index |
| **Approval Manager** (per department) | Approves or rejects document revisions that were marked "approval required" before they can go ACTIVE. Cannot upload or edit documents (separation of duties) |
| **Staff / Employee** | Ask questions, view answers + cited sources, open source document, give feedback (👍/👎) |
| **Auditor / Compliance** | Read-only access to query logs, answer logs, evaluation reports |

## 5. User Stories

### Epic A — Document Management
- **A1.** As a Document Manager, I can upload Word/PDF files with metadata (department, document type, effective date, revision version) so documents are searchable and traceable.
- **A2.** As a Document Manager, I can upload a **new revision** of an existing document, and the system re-indexes **only the changed sections**.
- **A3.** As a Document Manager, I can retire/supersede a document so old versions are excluded from answers (but kept for audit).
- **A4.** As a Document Manager, I can see indexing status per document (Queued / Processing / Indexed / Failed).
- **A5.** As a Document Manager, I can set **who can reach this document in search** at upload time or later: **All staff**, specific **department(s)**, specific **role(s)**, or specific **user(s)** — and combine them (e.g., Credit Dept + all Compliance Officers + 2 named staff).
- **A6.** As a Document Manager, I can see an **access summary** per document ("Visible to: 3 departments · 1 role · 2 users") and an access change history (who changed access, when).
- **A7.** As a Document Manager, at upload (or revision) time I can choose **"Approval required"** for this document. If chosen, the revision goes to PENDING_APPROVAL and **cannot become ACTIVE/searchable until an Approval Manager approves it**. If not chosen, it proceeds directly through the normal pipeline.

### Epic E — Approval Workflow
- **E1.** As an Approval Manager, I receive a **notification** when a revision in my department is submitted for approval, and I see a **pending-approvals queue** with document, revision, uploader, change summary, and diff vs the previous revision.
- **E2.** As an Approval Manager, I can **Approve** (revision proceeds to SCHEDULED/ACTIVE per its effective date) or **Reject with a mandatory comment** (revision returns to DRAFT; the Document Manager is notified with the comment).
- **E3.** As an Approval Manager, I can view exactly **what changed** (clause-level diff, metadata changes, access-rule changes) before deciding — never approving blind.
- **E4.** As a Document Manager, I can see the approval status and history of my submissions (Pending / Approved by whom, when / Rejected with comment).

### Epic B — Search & Answer (Staff)
- **B1.** As Staff, I can ask a question in natural language and receive an answer that **cites document name + clause number**.
- **B2.** As Staff, I can click a cited clause to view the original source text (and open the source file).
- **B3.** As Staff, I can filter my question scope by department/document type/effective date.
- **B4.** As Staff, when no relevant clause exists, the system clearly answers **"No relevant clause found"** instead of guessing.
- **B5.** As Staff, I can rate an answer (helpful / not helpful) with an optional comment.
- **B6.** As Staff, current-revision sources always appear first; superseded matches appear only in a separate collapsed **"Older versions"** list marked **OLD VERSION**. If I need historical policy (audit, dispute), I can turn on the **"Include old versions"** scope filter and every old citation is labeled with its superseded date and current replacement.
- **B7.** As Staff, every question I ask is **saved to my personal history automatically** — no manual save. I can start a **New question** any time without losing previous ones.
- **B8.** As Staff, I can **review my history** in the UI (grouped Today / Yesterday / This week), **search my own past questions**, and reopen any item to see the full answer and citations exactly as given at that time.
- **B9.** As Staff, when I reopen a past answer whose cited document has **since been revised**, the item is flagged **"SOURCE REVISED SINCE"** and the reopened view shows a banner suggesting I re-ask to get the current rule — so I never act on an outdated answer by accident.

### Epic C — Cost-Efficient Retrieval (System)
- **C1.** As the System, I narrow candidates LV1 → LV2, then feed **only LV3 clause text** into the final answer prompt.
- **C2.** As the System, I combine vector similarity and BM25 keyword score, then **rerank** to select minimal chunks (target ≤ 3–5 chunks per answer).
- **C3.** As the System, I serve **cached answers** for semantically repeated questions without calling the LLM.

### Epic D — Administration & Quality
- **D1.** As a Super Admin, I can monitor daily/monthly token usage and cost per department.
- **D2.** As a Super Admin, I can run the **evaluation set** (golden Q&A pairs) and view accuracy trends per release.
- **D3.** As an Auditor, I can review who asked what and which sources were cited (immutable log).

## 6. Business Rules

| # | Rule |
|---|---|
| BR-01 | Every generated answer **must** include ≥1 citation (document title + clause number). Answers without a retrievable source must return the "no relevant clause" response. |
| BR-02 | Only the **latest effective revision** of a document is used for answering. Superseded revisions remain stored for audit but are excluded from retrieval. |
| BR-03 | Chunking must preserve clause boundaries (Article N). A clause longer than 500 tokens is split with clause number inherited by all parts. |
| BR-04 | Retrieval respects **document-level access control**: every document has an access list (All staff / departments / roles / specific users). Search, answers, and citations only ever include documents in the asker's permitted set. A restricted document is **invisible** — it never appears even as "no access" in results. |
| BR-04a | Access rules are **additive (union)**: a user can reach a document if ANY rule matches (their department, OR their role, OR their user ID is listed). Default for new uploads = uploader's department only, until the Manager widens it. |
| BR-04b | The **answer cache is permission-scoped**: a cached answer is reused only for users whose permitted document set covers all cited sources. Cached answers must never leak restricted content across permission boundaries. |
| BR-04c | When a document's access list is narrowed, related cache entries are invalidated immediately and the change is written to the audit log. |
| BR-05 | All Q&A interactions are logged (user, timestamp, question, retrieved chunk IDs, answer, cost) — retention per bank audit policy. |
| BR-06 | Cache entries are invalidated automatically when any cited source document is revised or retired. |
| BR-07 | Uploaded files are virus-scanned and stored encrypted at rest; original files never leave the approved network boundary. |
| BR-08 | **Version priority in ranking**: only the latest effective revision of each document is embedded in the active retrieval index. Superseded revisions live in a separate **archive index** — they can never compete with, or rank above, current content, no matter how large the corpus grows. |
| BR-09 | **Old version display**: superseded content is never mixed into normal results. It appears only in a separate, collapsed "Older versions" list below current sources, each entry clearly marked **OLD VERSION** with revision number and superseded date. |
| BR-10 | Old versions are searchable **only on explicit request** (user turns on "Include old versions" scope filter — e.g., for historical/audit questions). Even then, answers label every old-version citation as `[OLD — superseded YYYY-MM-DD]` and state the current revision that replaced it. |
| BR-11 | **Document identity & lifecycle**: each document has a permanent `doc_code`; revisions use MAJOR.MINOR numbering (monotonic); lifecycle = DRAFT → PENDING_APPROVAL → SCHEDULED → **ACTIVE** → SUPERSEDED → RETIRED. Exactly **one ACTIVE revision per doc_code** at any moment; publish/supersede/archive/cache-invalidation happen in one atomic transaction. New-vs-old is decided **only** by this metadata, never by filename or upload time. (Full best practice: see `Project_Story_and_Versioning_Best_Practice.md` Part 2.) |
| BR-12 | **Personal Q&A history**: every question is auto-saved to the asker's history (a user-scoped view over `qa_logs`). Staff can review, search, and reopen their own past Q&A only — never other users'. History cannot be deleted by the user (audit integrity, BR-05); reopened answers are shown **as answered at that time**, with a **"source revised since"** warning when any cited document has a newer ACTIVE revision than the one cited. |
| BR-13 | **Optional-but-binding approval gate**: "Approval required" is chosen per document/revision by the Document Manager (a Super Admin policy can also force it for whole document types, e.g., all Policies). Once chosen, the revision **cannot reach ACTIVE without an Approval Manager's approval** — the choice is optional, the consequence is not. Approval is per-revision (a MAJOR revision of an approved document requires approval again if flagged). |
| BR-13a | **Separation of duties (four-eyes)**: the approver must be a different person from the uploader — the system blocks self-approval even if one user holds both roles. Rejection requires a comment. All approve/reject actions are audit-logged (who, when, which revision, comment). |
| BR-13b | Approval interacts with the lifecycle atomically: Approve → revision moves to SCHEDULED (future effective date) or ACTIVE (immediate) via the same atomic publish transaction (BR-11). Reject → revision returns to DRAFT, never partially indexed. A pending revision never blocks the current ACTIVE revision from answering. |

## 7. Workflow / Process Flow

### 7.0 Full System Workflow — One Picture

![How the Policy Search System Works](how_it_works_diagram.png)
*(Diagram files: `how_it_works_diagram.svg` / `.png` — keep alongside this document. Also included as slide 6 of the proposal deck.)*

```
INSIDE THE BANK'S NETWORK — data never leaves
A · DOCUMENT SIDE (occasional)
  Doc Manager uploads → STAGING pipeline (parse→chunk→summarize→embed→verify;
  quality doubt → NEEDS REVIEW) → [optional-but-binding APPROVAL GATE, four-eyes]
  → ATOMIC PUBLISH → new rev into ACTIVE INDEX · old rev into ARCHIVE (marked OLD)

B · QUESTION SIDE (hundreds/day)
  Staff asks → PERMISSION PRE-FILTER (restricted removed BEFORE search)
  → CACHE CHECK — HIT (~46%): cached answer <1s, $0, no AI call
  → MISS: LV1 1,247→3 → LV2 41→4 → LV3 hybrid+rerank→2–5 clauses
  → AI receives ONLY those clauses (~2K tokens) → ANSWER + citations
    (no source → "NO RELEVANT CLAUSE" — never a guess) · ~$0.004

AFTER EVERY ANSWER (automatic, $0): cache · staff history · append-only audit · 👎 routing
```


### 7.1 Document Ingestion
```
Document Manager → Upload file + metadata
→ System: virus scan → parse (Word/PDF) → clause-aware chunking
→ Generate LV3 chunks → summarize LV2 chapters → summarize LV1 document
→ Embed (vector) + index (BM25) → status: Indexed
→ Result: document searchable; Manager notified
```

### 7.2 Question → Answer (RAG pipeline)
```
Staff → Ask question
→ System: check semantic cache → HIT: return cached answer (cost ≈ 0)
→ MISS: permission filter → LV1 search (select candidate documents)
→ LV2 search within candidates (select chapters)
→ LV3 hybrid retrieval (vector + BM25) → rerank → top 3–5 clauses
→ LLM generates answer using ONLY LV3 clause text + citation
→ Result: answer + clickable citations; log + cache stored
```

### 7.3 Document Revision
```
Document Manager → Upload new revision
→ System: diff vs previous version → re-chunk changed sections only
→ Re-embed changed chunks → refresh affected LV1/LV2 summaries
→ Invalidate related cache entries → supersede old revision
→ Result: answers now cite the new revision
```

### 7.4 Approval Workflow (when "Approval required" is chosen)
```
Document Manager → uploads revision, checks "Approval required" → submit
→ System: run ingestion pipeline in staging (parse/chunk/verify — NOT searchable)
→ status PENDING_APPROVAL → notify department's Approval Manager(s)
→ Approval Manager → opens queue → reviews clause-level diff + metadata + access rules
   ├─ Approve → System: atomic publish (BR-11): ACTIVE or SCHEDULED
   │            → supersede previous, archive, invalidate cache, audit log
   │            → Result: revision live; Doc Manager notified
   └─ Reject (comment required) → System: revision → DRAFT, staging discarded
                → Result: Doc Manager notified with comment; current version keeps answering
Rule: approver ≠ uploader (system-enforced, BR-13a)
```

## 8. UI Menu Structure — Defined Per Role

### 8.0 Menu Rendering Rules

1. **Hidden, not disabled** — a menu item the user's role does not permit is **not rendered at all** (no greyed-out items; the menu itself must not reveal restricted functions).
2. **Multiple roles = union** — a user holding several roles (e.g., Doc Manager + Auditor) sees the union of both menus.
3. **Scope inside a menu ≠ menu visibility** — e.g., everyone sees *Document Library*, but what's inside is filtered by document access rules (§9.1) and department scope.
4. **Every menu item maps to a permission key** (§9.0) — frontend renders by key, backend enforces the same key on every API. UI hiding is convenience; **the API check is the real security boundary**.
5. **Default landing page per role**: Staff → Policy Assistant (chat) · Doc Manager → Document Library · Approval Manager → Approvals · Auditor → Audit Logs · Super Admin → Dashboard. A landing must name a screen that role's menu still offers — asserted per role, because when Ask moved to the chat surface `STAFF → Ask` silently became a landing on a screen the workspace no longer lists.
6. **Approval Manager menu** = Staff menus (Ask, Library read) **plus** the ✔ Approvals menu below. It deliberately excludes upload/revise/access management — separation of duties (BR-13a).

```
✔ Approvals                        [APPROVAL MANAGER · S.ADMIN]
   ├─ Pending queue (own department) — document, rev, uploader, change summary
   ├─ Review screen — clause-level diff vs previous revision, metadata & access changes
   ├─ Approve → goes live (atomic publish)  /  Reject → back to DRAFT (comment required)
   └─ Approval history (approved/rejected, by whom, when, comments)
```

### 8.1 Full Menu Tree with Role Visibility

> **Where Ask is delivered.** Every role below may ask, and does — but on the
> **chat surface**, not in the admin workspace. Building it in both gave the same
> question two screens, two histories and two sets of scope chips to keep in step;
> the workspace's copy is hidden from its menu (the route and `ASK.QUERY` are
> unchanged, so a bookmark still works). Staff therefore land in the chat rather
> than on an Ask screen inside a workspace they hold no administration key for.
> The permission model in this table is unaffected: it says who may ask, not which
> client the box is in.
>
> **Where My Profile is delivered.** In the rail *footer*, from the avatar menu
> that also holds Change password and Sign out — the same control on both
> surfaces, which is what gives Staff a way to change their own password at all.

```
LEFT MENU                                    STAFF   DOC MGR   AUDITOR   S.ADMIN
─────────────────────────────────────────────────────────────────────────────────
🔍 Ask (Chat)                                  ●        ●         ●         ●
   ├─ New question / scope filters             ●        ●         ●         ●
   ├─ Answer + citations + older versions      ●        ●         ●         ●
   ├─ "Include old versions" filter            ●        ●         ●         ●
   ├─ My History (auto-saved, search, reopen)  ●        ●         ●         ●
   └─ Feedback (👍/👎 + comment)                ●        ●         ●         ●

📚 Document Library                            ●        ●         ●         ●
   ├─ Browse / search / filter documents      view①    own dept  view-all②  all
   ├─ Document detail (clauses, index status)  ●        ●         ●         ●
   ├─ Version history (supersede chain)        ●        ●         ●         ●
   ├─ Open / download source file             view①     ●         ●         ●
   ├─ ⬆ Upload new document                    —     ● own dept    —         ●
   ├─ ⬆ Upload new revision                    —     ● own dept    —         ●
   ├─ Retire / supersede document              —     ● own dept    —         ●
   ├─ Search Access tab (dept/role/user)       —     ● own dept  view-only   ●
   ├─ Access change history                    —     ● own dept    ●         ●
   └─ Trigger re-index / OCR review            —     ● own dept    —         ●

📊 Admin Dashboard                             —        ▲③         ● (read)  ●
   ├─ KPI cards (docs, questions, cache, cost) —        ▲③         ●         ●
   ├─ Indexing queue & status                  —     ▲ own dept    ●         ●
   ├─ Token usage & cost per department        —        —          ●         ●
   ├─ Evaluation runs & accuracy trend         —        —          ●         ●
   ├─ Run evaluation set                       —        —          —         ●
   └─ Cache statistics / clear cache           —        —        view / —    ●

🛡 Audit Logs                                  —        —          ●         ●
   ├─ Q&A logs (who asked what, sources, cost) —        —          ●         ●
   ├─ Document lifecycle log (publish/retire)  —        —          ●         ●
   ├─ Access change log (grants/revocations)   —        —          ●         ●
   ├─ Admin action log (settings changes)      —        —          ●         ●
   └─ Export (CSV/PDF, watermarked)            —        —          ●         ●

⚙ Settings                                    —        —          —         ●
   ├─ Users & role assignment                  —        —          —         ●
   ├─ Roles & permission keys                  —        —          —         ●
   ├─ Departments                              —        —          —         ●
   ├─ Document types & code scheme             —        —          —         ●
   ├─ LLM / embedding model configuration      —        —          —         ●
   ├─ Cache & retention policies               —        —          —         ●
   └─ Evaluation set management                —        —          —         ●

👤 My Profile (rail footer, avatar menu)        ●        ●         ●         ●
   ├─ My departments & roles (read-only)       ●        ●         ●         ●
   └─ Language preference (UI)                 ●        ●         ●         ●
```
① Staff see only documents their access rules permit (§9.1); download of source files can be further restricted per document.
② Auditor sees all document **metadata and logs** for audit purposes; opening restricted source **content** still requires access rules or a logged break-glass grant (bank to confirm — see Q7).
③ Doc Manager sees a **reduced dashboard**: only the indexing queue and status for their own department's documents — no cost, evaluation, or cache administration.

### 8.2 What Each Role Experiences (Summary)

*Landing pages are as delivered. Ask is on the chat surface (see the note in §8.1), so Staff — who hold no administration key — land there rather than inside the workspace.*

| Role | Menus visible | Landing page | One-line description |
|---|---|---|---|
| **Staff** | Ask · Document Library (read) · Profile | Policy Assistant (chat) | Ask questions, review own history, read permitted documents |
| **Document Manager** | Ask · Document Library (manage, own dept) · Admin Dashboard (own-dept indexing only) · Profile | Document Library | Everything Staff has + upload/revise/retire + access rules + re-index, limited to own department |
| **Approval Manager** | Ask · Document Library (read) · ✔ Approvals (own dept) · Profile | Approvals | Reviews clause-level diffs and approves/rejects revisions flagged "approval required"; cannot upload or edit (four-eyes) |
| **Auditor** | Ask · Document Library (read-all metadata) · Admin Dashboard (read) · Audit Logs · Profile | Audit Logs | Read-only oversight: all logs, costs, evaluation results, access history; can change nothing |
| **Super Admin** | All menus | Admin Dashboard | Full control including settings, users, LLM config; all actions audit-logged like everyone else |

### 8.3 UI Label Dictionary — Every Word on Screen, Explained

**Rule for this project: no label ships without a definition here and a tooltip in the UI.** This table is the single source for UX writing, tooltips, user training, and translations.

| Label | Where | Plain meaning |
|---|---|---|
| PARSING | Stage strip | Open the Word/PDF file and extract raw text + structure (headings, articles, tables) |
| CHUNKING | Stage strip | Cut text into clause-sized pieces (Article N, 300–500 tokens) along clause boundaries — never mid-rule |
| SUMMARIZING | Stage strip | Write LV2 chapter summaries + the LV1 document summary that make cheap narrowing search possible |
| EMBEDDING | Stage strip | Convert each clause into a vector ("meaning fingerprint") so different wording still matches; slowest stage (~45% of work) |
| COMMIT | Stage strip | Write everything into the live indexes in one atomic all-or-nothing transaction — never half-updated |
| VERIFY | Stage strip | Count chunks in the index + run one test search; only then does the badge turn ● INDEXED |
| New revision | Detail/Library action | Upload form pre-filled for THIS document (doc code locked, next revision suggested) — updates never create a "new document", so the version chain stays unbroken |
| Search access | Detail/Library action | Open the document's Access tab: who can find it in search (all staff / departments / roles / named users) |
| Retire document | Detail action | End of life WITHOUT replacement: archive, stops answering, staff get "no current policy". Never deleted (audit). Must show a confirmation dialog stating the consequence |
| Review | Library action (NEEDS REVIEW rows) | Open the side-by-side review screen for the flagged pages/clauses only |
| Details | Library action (processing rows) | Open the document detail with live index progress — watch, nothing to do |
| History | Library action (superseded rows) | Open the version history / supersede chain — old versions can only be inspected |
| Approve / Reject | Approvals | Approve = atomic publish (ACTIVE or SCHEDULED per effective date). Reject = back to DRAFT, mandatory comment, uploader notified |
| Approval required | Upload toggle | Optional per revision — but once chosen, the revision cannot go ACTIVE without an Approval Manager (four-eyes: uploader can't self-approve) |
| Change summary | Upload field | Human note of what changed; required for MAJOR revisions; shown in version history and to the approver |
| SOURCE REVISED SINCE | My History | This past answer cited a document that has been revised afterward — re-ask for the current rule |
| ⚡ CACHED | My History | Answer served from cache (a repeated question) at ≈ zero cost |
| ⊘ NO CLAUSE | My History / Ask | The system found no relevant source and refused to guess — the honesty response |
| Include old versions | Ask scope filter | Opt-in for historical questions; old citations are labeled [OLD — superseded date] with the current replacement named |
| Scope chips (Ask) | Ask screen | **Generated per user, never hardcoded**: chips = the user's permitted document set (from access rules) ∩ document metadata (department, doc type). "All my departments" = union of departments the user may search. A collection the user cannot access never appears as a chip. Scope narrows *within* permissions; it never widens beyond them — convenience on top of security, not security itself |

**Convention:** actions are verbs ("Retire document"), states are nouns/adjectives ("SUPERSEDED"); an action keeps the same word through its whole flow (button "Approve" → toast "Approved" → history "Approved by …").

### 8.4 Where Form Options Come From — Three Sourcing Patterns

No dropdown in this system is hardcoded. Every option list has one of three sources, and developers must implement the matching pattern:

| Pattern | Example field | Source | Implementation rule |
|---|---|---|---|
| **Live data** | Upload → DOCUMENT | `documents` table, filtered to the user's managed departments | Searchable autocomplete (1,000+ docs — a plain dropdown is unusable). Pre-selected + locked when arriving via a document's "New revision" button |
| **Computed rule** | Upload → REVISION | Derived from the selected document's current revision: MAJOR → next whole number (7.0 → 8.0), MINOR → next decimal (7.0 → 7.1). No list exists; no free typing | UI offers only the two legal values; API independently rejects rev ≤ current (BR-11) |
| **Setting-managed** | Upload → DOCUMENT TYPE | Settings → Document Types & Code Scheme (Super Admin) | Each type carries behavior: code prefix (POL/GDL/SOP/MAN) and whether it **forces** the approval gate (BR-13). Selecting a forced type locks "Approval required" ON |
| (same) | Ask → Scope chips | User's permitted set ∩ metadata (§8.3) | Generated per user at load; never a shared static list |



### 8.5 Settings Explained — Plain Language, Real-World

Every Settings card, its analogy, its owner, and — most importantly — **what actually happens when you change it**:

| Setting | Real-world analogy | Who / how often | What happens when changed | Danger note |
|---|---|---|---|---|
| **Users & Roles** | ID card (account) + job title deciding which keys you carry (role → permission keys). Two jobs = both key sets (union) | Super Admin · weekly-ish (joiners/leavers/transfers) | Effective on the person's next request — immediate, no logout | Least privilege: don't hand out Super Admin broadly |
| **Departments** | The org chart on the HR wall — one list feeding three uses: document ownership, scope chips, manager scoping | Super Admin · rarely (reorgs) | Rename once → everywhere follows. New dept must exist before documents can be assigned | Removing a dept requires transferring its documents first — no orphans |
| **Document Types & Code Scheme** | Colored folders in a paper archive — the color carries rules (red = needs director's signature). Type carries code prefix + forced-approval flag | Super Admin · almost never after setup | Flipping "forces approval" affects *future* revisions only; live documents untouched | If the bank has an ISO document-control standard, map to their codes (Q9) |
| **LLM & Embedding** | Which expert the bank employs and where they sit ("approved boundary" = inside the building — documents never leave, Q1) | Super Admin + IT · rare | Answer model swap = cheap, next question uses it. **Embedding model swap = rebuild the whole card catalog**: every clause re-embedded (hours + cost) and the golden exam re-taken before trusting it | Never swap embeddings casually; it's a planned migration |
| **Cache & Retention** | Front-desk FAQ sheet (cache) + the record-keeping law (retention). TTL 30d = the FAQ sheet is rewritten monthly as a staleness safety net | Super Admin · per compliance guidance (Q6) | TTL change applies to new cache entries; retention change applies at the next cleanup cycle | Cache **permission-scoping is not a setting** — a built-in seatbelt, cannot be switched off |
| **Evaluation Sets** | The mystery-shopper exam — each department writes questions with known correct clauses; the system re-takes the exam after every release/model change | Super Admin runs; departments own the questions | Adding harder questions may lower the score — that's a better exam, not a bug | Score below the agreed threshold = don't ship. The exam is the go/no-go, not opinions |



## 9. Permission Requirements (RBAC)

### 9.0 Permission Key Matrix (for development)

Every API endpoint and menu item is guarded by one key. Frontend and backend share this list.

| Permission key | Description | Staff | Doc Mgr | Auditor | S.Admin |
|---|---|:---:|:---:|:---:|:---:|
| `ASK.QUERY` | Ask questions, receive cited answers | ✅ | ✅ | ✅ | ✅ |
| `ASK.HISTORY.OWN` | View/search/reopen own Q&A history | ✅ | ✅ | ✅ | ✅ |
| `ASK.OLDVERSIONS` | Use "Include old versions" filter | ✅ | ✅ | ✅ | ✅ |
| `DOC.VIEW` | Browse/read documents (access-rule filtered) | ✅ | ✅ | ✅ | ✅ |
| `DOC.DOWNLOAD` | Download original source files | ✅* | ✅ | ✅ | ✅ |
| `DOC.UPLOAD` | Upload new documents | — | ✅ dept | — | ✅ |
| `DOC.REVISE` | Upload new revisions | — | ✅ dept | — | ✅ |
| `DOC.RETIRE` | Retire/supersede documents | — | ✅ dept | — | ✅ |
| `DOC.ACCESS.MANAGE` | Edit document access rules | — | ✅ dept | — | ✅ |
| `DOC.ACCESS.VIEW` | View access rules & change history | — | ✅ dept | ✅ | ✅ |
| `DOC.REINDEX` | Trigger re-index / resolve OCR review | — | ✅ dept | — | ✅ |
| `APPROVAL.QUEUE.VIEW` | View pending approvals (own dept) | — | own only† | — | ✅ |
| `APPROVAL.DECIDE` | Approve / reject a pending revision | — | — | — | ✅ |
| `APPROVAL.HISTORY.VIEW` | View approval history | — | own only† | ✅ | ✅ |
| `DASH.INDEXQUEUE.OWN` | Indexing queue for own dept | — | ✅ | ✅ | ✅ |
| `DASH.VIEW` | Full dashboard (cost, eval, cache) read | — | — | ✅ | ✅ |
| `DASH.EVAL.RUN` | Execute evaluation runs | — | — | — | ✅ |
| `DASH.CACHE.CLEAR` | Invalidate/clear cache manually | — | — | — | ✅ |
| `AUDIT.VIEW` | View all audit log categories | — | — | ✅ | ✅ |
| `AUDIT.EXPORT` | Export logs (watermarked) | — | — | ✅ | ✅ |
| `ADMIN.USERS` | Manage users & role assignment | — | — | — | ✅ |
| `ADMIN.ROLES` | Manage roles & permission keys | — | — | — | ✅ |
| `ADMIN.DEPTS` | Manage departments | — | — | — | ✅ |
| `ADMIN.LLM` | LLM/embedding configuration | — | — | — | ✅ |
| `ADMIN.RETENTION` | Cache & retention policy settings | — | — | — | ✅ |
| `ADMIN.EVALSETS` | Manage golden evaluation sets | — | — | — | ✅ |

\* `DOC.DOWNLOAD` for Staff can be switched off per document (view-in-app only) — useful for highly sensitive policies.

**Enforcement notes for developers:**
- The matrix columns show Staff / Doc Mgr / Auditor / S.Admin. The **Approval Manager role** = all Staff keys **plus** `APPROVAL.QUEUE.VIEW` and `APPROVAL.DECIDE` (dept-scoped), and explicitly **without** any `DOC.UPLOAD/REVISE/RETIRE/ACCESS.MANAGE` keys (BR-13a). † "own only" for Doc Mgr = they see the status/history of their **own submissions**, not the decision rights.
- `APPROVAL.DECIDE` additionally enforces `approver.user_id ≠ revision.uploaded_by` at the API level — holding the key is not enough (four-eyes).
- "✅ dept" = permitted only where `document.department ∈ user.managed_departments`
- Backend checks the key on **every** request (`@PreAuthorize`-style), independent of UI
- Role→key mapping stored in DB (`roles`, `role_permissions`), editable only via `ADMIN.ROLES`, all changes audit-logged
- Super Admin actions are **not exempt** from audit logging (BR-05)

### 9.1 Document-Level Access Control (Search Visibility)

Beyond system roles (RBAC above), **each document carries its own access list** deciding who can reach it in search:

| Access rule type | Example | Who can search/see it |
|---|---|---|
| **All staff** (widest rule) | General Code of Conduct | Everyone authenticated — **must be chosen deliberately**; it is not the upload default (BR-04a: new uploads start as uploader's department only) |
| **Department(s)** | Credit Risk Manual → Credit Dept, Risk Dept | Members of listed departments |
| **Role(s)** | Board Approval SOP → Branch Manager role | Users holding a listed role |
| **Specific user(s)** | M&A Guideline draft → 5 named staff | Only listed users |

Rules combine as a **union** (any match grants access). Enforcement happens **before retrieval** (pre-filter on LV1/LV2/LV3 indexes), not after answer generation — so restricted text never enters the LLM prompt for an unauthorized asker.

**Workflow — set access:**
```
Document Manager → open document → Access tab → select rule types
→ add departments / roles / users → Save
→ System: update doc_access rules → invalidate affected cache entries
→ write audit entry (actor, before/after, timestamp)
→ Result: search visibility changes immediately for all users
```

**Workflow — enforcement at question time:**
```
Staff asks question
→ System resolves user's permitted document set (dept ∪ roles ∪ user grants)
→ All LV1/LV2/LV3 retrieval filtered to permitted set
→ Answer + citations only from permitted documents
→ Cache lookup/store keyed within permission scope (BR-04b)
```

## 10. Technical Architecture (Proposed)

### 10.1 Components
```
[React Web UI]
   │ HTTPS / SSO (AD or OAuth2)
[API Gateway / Spring Boot Backend]
   ├── Document Service     — upload, metadata, versioning
   ├── Ingestion Pipeline   — parse → chunk → summarize → embed (async, queue-based)
   ├── Retrieval Service    — LV1→LV2→LV3, hybrid (vector + BM25), rerank
   ├── Answer Service       — LLM call, citation enforcement, semantic cache
   ├── Eval Service         — golden set runner, accuracy reports
   └── Audit/Log Service
[PostgreSQL + pgvector]  — metadata, chunks, embeddings, logs
[Object Storage]         — original files (encrypted)
[LLM Provider]           — configurable (on-prem / API within approved boundary)
```

### 10.2 Suggested Data Model (core tables)
- `documents` (id, title, dept_id, doc_type, effective_date, revision, status, file_ref)
- `chunks` (id, document_id, level [1|2|3], clause_no, text, token_count, embedding vector)
- `qa_logs` (id, user_id, question, answer, cited_chunk_ids[], tokens_in/out, cost, created_at)
- `answer_cache` (question_embedding, answer, cited_chunk_ids[], invalidated_at)
- `eval_sets` / `eval_runs` (golden Q&A, scores per run)
- `users`, `roles`, `departments`
- `doc_access` (id, document_id, rule_type [ALL_STAFF|DEPT|ROLE|USER], target_id, granted_by, granted_at) — union of matching rules grants search visibility
- `doc_access_audit` (id, document_id, actor_id, change_json [before/after], changed_at)
- `approvals` (id, document_rev_id, required BOOLEAN, status [PENDING|APPROVED|REJECTED], submitted_by, decided_by, decided_at, comment) — with DB constraint `decided_by <> submitted_by`

### 10.3 Why this controls token cost
- LV1/LV2 narrowing = retrieval over small summaries, not full corpus → **cost independent of total document count**
- **Dual-index design (BR-08)**: active index holds only latest revisions; superseded revisions move to a separate archive index at publish time. The active index therefore stays ~constant in size even after years of revisions — old content can never crowd out or outrank current content, and retrieval stays fast.
- Final prompt contains only 3–5 LV3 clauses (~1,500–2,500 tokens) regardless of corpus size
- Semantic cache removes cost of repeated questions (policies attract highly repetitive questions)
- Incremental re-index means revision cost ∝ changed pages, not document size

### 10.4 Index Status — Meaning, Detection & Implementation

**Plain meaning (for business readers):** INDEX STATUS answers one question — *"Can staff find and get answers from this document yet, and if not, why not?"* Like a library: a newly arrived book can't be found by readers until the librarian catalogs it. Nobody sets this status manually; the system computes it by watching the ingestion pipeline work (like a delivery app's "preparing → on the way → delivered").

| Badge | Plain meaning | Action needed |
|---|---|---|
| ○ QUEUED | In the to-do pile; worker hasn't started | None — wait |
| ◐ PROCESSING n% | Being parsed → chunked → summarized → embedded | None — wait |
| ● INDEXED | **Verified** findable: chunk counts match across DB/vector/BM25 indexes AND a smoke retrieval query succeeds. Green = *verified*, not just *finished* | None |
| ▲ NEEDS REVIEW | Pipeline finished but **not confident** — quality flags raised. The honesty badge: catches silent errors (e.g., blurry scan misread as USD 5,000 vs 50,000) before they reach answers | Doc Manager reviews flagged pages/clauses |
| ✖ FAILED | Could not process (corrupt/password-locked file, 3 retries exhausted, worker died) | Doc Manager fixes file, presses Retry |
| ◐ RE-INDEXING n% | New revision: diff computed vs previous, **only changed clauses** re-processed (e.g., 18 of 220). Old revision keeps answering until the atomic final commit — never a half-updated moment | None — wait |
| ◔ SCHEDULED | Indexed and ready; auto-activates at its effective date | None — automatic |
| ■ SUPERSEDED | Lifecycle state (not pipeline): old revision archived, audit-only | None |

**Quality flags that trigger NEEDS_REVIEW:**
(a) OCR mean confidence < 90% on any page · (b) clause-pattern coverage < 80% (text unmappable to "Article N" structure) · (c) anomalous chunks (empty, < 20 or > 800 tokens) · (d) detected language ≠ declared metadata language

**State machine:**
```
QUEUED → PROCESSING(PARSING→CHUNKING→SUMMARIZING→EMBEDDING→COMMIT) → VERIFYING
  → INDEXED ✅ | NEEDS_REVIEW ⚠ (human resolves → re-run) | FAILED ✖ (retry ≤3, backoff)
New revision → same pipeline with scope=DIFF (changed clauses only) = RE-INDEXING
```

**Progress % (honest, weighted by real cost):**
PARSING 10% (unit: page) · CHUNKING 10% (clause) · SUMMARIZING 25% (chapter+doc) · EMBEDDING 45% (chunk — the dominant stage) · COMMIT 10% (batch). `progress = Σ stage_weight × done/total`. For DIFF jobs, totals count changed clauses only.

**Implementation:**
```sql
ingestion_jobs (
  id, document_rev_id, scope ENUM('FULL','DIFF'),
  state ENUM('QUEUED','PROCESSING','VERIFYING','INDEXED','NEEDS_REVIEW','FAILED'),
  stage ENUM('PARSING','CHUNKING','SUMMARIZING','EMBEDDING','COMMIT'),
  total_units INT, done_units INT, attempts INT DEFAULT 0,
  error_code TEXT, error_detail TEXT,
  quality_flags JSONB,   -- e.g. [{"type":"OCR_LOW","pages":[12,13,14],"conf":0.71}]
  heartbeat_at TIMESTAMPTZ, started_at TIMESTAMPTZ, finished_at TIMESTAMPTZ
)
```
- Upload API only creates the job (QUEUED) and returns immediately — never index synchronously
- Worker updates stage/done_units/heartbeat atomically per batch; a monitor marks stale-heartbeat (>10 min) jobs FAILED-retryable
- Atomic visibility: FULL = document simply not searchable until INDEXED; DIFF = old revision answers until final COMMIT swaps in the same transaction as supersede + cache invalidation (BR-11)
- API: `GET /documents/{id}/index-status → {state, stage, progress, quality_flags, error}`; Library polls or WebSocket; Doc Manager notified on INDEXED / NEEDS_REVIEW / FAILED

**UI badge precedence (first match wins):** SUPERSEDED/RETIRED → FAILED → NEEDS_REVIEW → RE-INDEXING n% → PROCESSING/QUEUED → INDEXED(+ACTIVE) → SCHEDULED.

### 10.5 Who Sets Badges & Who Reviews — Plain Explanation

> **One-line rule:** *Document badges = machine, before search. Feedback = human, after reading. The searcher never approves or fixes anything.*

#### 10.5.1 Who sets what, when

| Badge | Where | Set by | When |
|---|---|---|---|
| INDEX STATUS (● INDEXED, ▲ NEEDS REVIEW, ✖ FAILED, ◐ PROCESSING…) | Document Library | 🤖 **System** (pipeline) | At upload/revision time — **before** any search is possible |
| History badges (✓ ANSWERED, ⊘ NO CLAUSE, ⚡ CACHED, SOURCE REVISED SINCE) | My History panel | 🤖 **System** (per question) | Automatically, right after each answer |
| 👍 / 👎 Feedback | Under each answer | 🙋 **Human searcher** — the ONLY badge a person sets | After reading the answer |

Key points:
- Searching or reading a document **never changes** its index status. A document searched 1,000 times and one searched 0 times both stay ● INDEXED. The badge describes the machine's work on the document, not people's activity with it.
- No badge is ever manually chosen from a dropdown. Because statuses are computed and never hand-edited, **auditors can fully trust them** — nobody can mark a broken document "INDEXED" to hide a problem.
- The Doc Manager interacts with ▲ NEEDS REVIEW, but even they don't type a status: they fix the cause, the pipeline re-runs, and the **system** flips the badge itself.

#### 10.5.2 How the Doc Manager knows a document NEEDS REVIEW

The Manager doesn't hunt for problems — **problems come to them, with the exact location** (which pages, which clauses, why):

```
Upload finishes → System detects quality flags → status = NEEDS REVIEW
   ├─ 1. 🔔 In-app + email notification:
   │      "Staff Overseas Travel SOP needs review — OCR confidence low on pages 12–14"
   ├─ 2. Document Library: ▲ NEEDS REVIEW badge on the document row
   ├─ 3. Admin Dashboard: item in the Manager's own-department indexing queue
   └─ 4. Daily digest email: "2 documents pending review in Compliance"
```

This precision is possible because quality flags store detail:
`{"type":"OCR_LOW","pages":[12,13,14],"conf":0.71}` — so the notification says *"check pages 12–14"*, not *"check this 84-page document."*

#### 10.5.3 The Review screen (what the Manager actually does)

Side-by-side view showing **only the flagged parts**:

```
LEFT: original page image          RIGHT: what the system extracted
(page 12 of the scanned PDF)       "…limit of USD 5,000 per trip…" ⚠ conf 71%

Manager chooses one:
  [✓ Text is correct]   → flag cleared
  [✎ Correct the text]  → e.g. fixes "5,000" → "50,000"; corrected clause re-embedded
  [⬆ Replace file]      → uploads a cleaner scan; pipeline re-runs
```

All flags resolved → system re-verifies → badge flips to ● INDEXED → **only now** the document becomes searchable. Minutes, not hours, because only flagged spots are checked. Every review action is audit-logged (who confirmed page 12, when).

```
Doc Manager → resolves quality flags on Review screen
→ System: re-embed corrected clauses → re-verify counts + smoke query
→ set status INDEXED → document enters active search index
→ Result: staff can now find and cite it; review actions audit-logged
```

#### 10.5.4 Why the searcher must NOT be the reviewer

1. **They can't see it** — a NEEDS REVIEW document is not in the search index yet; unverified text must never reach an answer in a bank.
2. **Wrong person, wrong knowledge** — the Doc Manager owns the document and knows what Article 12 *should* say; a searcher from another department doesn't (and the document may be access-restricted anyway).
3. **Accountability** — review is an audited action that must belong to the accountable document owner, not anonymous crowd-checking.

#### 10.5.5 The searcher's real role — reporting after go-live

Once a document is ● INDEXED and answering, a searcher who notices something wrong uses **👎 Not helpful + comment**. That feedback routes to the owning Doc Manager as a *signal*:

> **Escalation rule (suggested):** 3 × 👎 on answers citing the same clause within 7 days → that clause is auto-flagged for Doc Manager attention.

```
Searcher → 👎 Not helpful + comment on an answer
→ System: record feedback against the cited clause; check escalation rule
→ threshold reached → notify owning Doc Manager with the clause + comments
→ Doc Manager reviews clause (content error? outdated? chunking issue?) → fixes if needed
→ Result: quality loop closed — searchers report, Managers review, system tracks
```

**Summary:** *Before go-live: system detects → Doc Manager reviews. After go-live: searcher reports (👎) → Doc Manager reviews.*

### 10.6 Semantic Cache — The Simple Principle (Staff A / Staff B)

> **Pay the expert once per question-meaning; every repeat of the same meaning is served from the notebook for free.**

Every fresh answer costs LLM tokens (~$0.004). The cache removes that cost for repeats:

```
Staff A → asks "max limit for credit card cash advance?"
→ System: full pipeline → LLM answer → COST ~$0.004
→ Cache stores: [meaning-fingerprint of question] + [answer + citations]

Staff B → asks "how much cash can I take from a credit card?"  (different words, same meaning)
→ System: fingerprint B's question (~$0.0001, no LLM) → similarity ≥ threshold → HIT
→ Result: A's answer served in < 1s · LLM not called · COST ≈ $0
```

"Similar" = same **meaning**, not same words — the embedding fingerprint matches paraphrases. Hence *semantic* cache.

**The 4 safety principles that make it bank-grade:**
1. **Permission wall** — a cached answer is served to B only if B may see **all** cited documents; otherwise MISS (BR-04b). No leakage across access boundaries.
2. **Freshness wall** — publishing a new revision deletes all cache entries citing it, in the same transaction (BR-06). A cached answer can never quote a superseded rule.
3. **When unsure, pay** — borderline similarity (e.g., 85% vs a 95% threshold) = MISS, generate fresh. A wrong free answer costs more than $0.004. Threshold tuned via the evaluation set.
4. **30-day TTL** — no entry survives past the TTL even if all else missed. Belt on top of suspenders.

Impact: policy questions are highly repetitive (payday, quarter-end), so hit rates of ~40–50% are realistic — nearly half of all questions at ≈ zero cost. Together with the hierarchical index (each paid answer cheap), this is the second pillar of the flat-cost requirement.



## 11. Acceptance Criteria (Key)

| # | Criteria |
|---|---|
| AC-01 | Given an indexed document, when Staff asks a question answerable by one of its clauses, the answer cites the correct document + clause number in top result ≥ **90%** on the agreed evaluation set. |
| AC-02 | End-to-end answer latency ≤ **8s** (cache miss), ≤ **1s** (cache hit) at agreed concurrency. |
| AC-03 | Final LLM prompt contains **only LV3 chunks** (verified in logs); average ≤ 5 chunks per answer. |
| AC-04 | Uploading a revision re-processes only changed sections (verified by chunk diff count in logs). |
| AC-05 | A question with no relevant source returns the standard "no relevant clause found" response — **zero fabricated citations** in evaluation runs. |
| AC-06 | Staff cannot receive answers citing documents outside their permission scope (verified by role-based test matrix). |
| AC-07 | All Q&A events appear in the audit log with user, question, cited chunks, and cost. |
| AC-08 | With default filters, **zero superseded-revision citations** appear in answers or top results on the evaluation set. Old versions appear only in the marked "Older versions" list, and only rank when "Include old versions" is explicitly enabled. |

## 12. Edge Cases

| # | Case | Expected Behavior |
|---|---|---|
| EC-01 | Scanned PDF (image only, no text layer) | Route to OCR pipeline; flag low-confidence pages for manual review |
| EC-02 | Two documents contain conflicting clauses | Answer cites both, ordered by effective date; flags conflict to Document Manager |
| EC-03 | Question in mixed language (e.g., Khmer + English) | Multilingual embedding model; BM25 with language-aware tokenizer |
| EC-04 | Clause longer than 500 tokens | Split with inherited clause number (BR-03) |
| EC-05 | Question matches a retired document only | Return "no relevant clause in current policies"; optionally note a superseded document existed |
| EC-06 | LLM provider timeout/outage | Graceful error + retry; never return uncited fallback text |
| EC-07 | Upload of duplicate document (same content, new file) | Detect via content hash; warn Manager instead of double-indexing |
| EC-08 | Cache hit but source revised seconds ago | BR-06 invalidation is transactional with revision publish — revised-first, cache-cleared-before-visible |
| EC-09 | User transfers department mid-day | Permitted document set is resolved per question (live), not per session — access follows the HR/role source of truth immediately |
| EC-10 | Question answerable only by a document the user cannot access | Return standard "no relevant clause found" — never reveal that a restricted document exists (BR-04) |
| EC-11 | Two users, different permissions, ask the same question | Cache is permission-scoped (BR-04b): the restricted-source answer is served only to users whose permitted set covers all cited documents |
| EC-12 | A named user in a USER rule leaves the bank | Deactivating the user account removes all USER grants; audit trail retained |
| EC-13 | Rev N and Rev N−1 have nearly identical text (small amendment) | Only Rev N lives in the active index (BR-08); no near-duplicate competition in ranking is possible by design |
| EC-14 | Staff asks "what was the limit **before** the 2026 change?" | Detected historical intent → suggest enabling "Include old versions"; answer then cites Rev N−1 marked `[OLD — superseded 2026-03-01]` alongside the current rule |
| EC-15 | Document retired with **no** replacement | Moves to archive index; default answers say "no current policy"; old text findable only via the old-versions filter, marked OLD |
| EC-16 | Staff reopens a past answer whose cited document was revised afterward | Answer displayed as originally given (immutable), with banner: "Policy revised since this answer (Rev 4.2 → 4.3) — re-ask for the current rule"; history item flagged SOURCE REVISED SINCE (BR-12) |
| EC-17 | Staff searches personal history for a question asked months ago | History search covers the user's own qa_logs full-text (question + answer), within audit retention period; results remain permission-checked at reopen time |
| EC-18 | Uploader also holds Approval Manager role | System blocks self-approval (BR-13a); another Approval Manager in the department must decide. If the department has only one Approval Manager who is the uploader, escalate to Super Admin-designated backup approver |
| EC-19 | Revision pending approval while its effective date passes | Revision stays PENDING; it activates only after approval (immediately, since the effective date already passed). The previous ACTIVE revision keeps answering the whole time — approval delay never creates a gap |
| EC-20 | Approval-required revision is rejected | Returns to DRAFT with the mandatory comment; staging index discarded; nothing was ever searchable; full trail in audit log |

## 13. Risks & Open Questions (to confirm with the bank)

> **This table is the single open-question register for the whole document set.** Every companion document (methodology, sizing estimate, project story, proposal deck) refers to these `Q` numbers and defines no list of its own. Q1–Q7 are the questions that gate the **cost and sizing numbers** — these are the seven presented in the proposal deck; Q8–Q9 are design confirmations that do not change the numbers; Q10–Q12 are PPCBank-specific facts the public record cannot supply.

| # | Question | Impact |
|---|---|---|
| Q1 | Deployment boundary: on-premise vs private cloud? Which LLM providers are approved? | Architecture & cost — highest impact |
| Q2 | Document languages (Korean / English / Khmer / mixed)? | Embedding + BM25 tokenizer choice |
| Q3 | Concurrent users, expected questions/day, and the agreed **latency SLA**? | Sizing (GPU concurrency), latency SLA, cost projection |
| Q4 | SSO method (AD / LDAP / OAuth2)? | Auth integration effort |
| Q5 | Are all documents visible to all staff, or department-restricted? | RBAC-aware retrieval complexity |
| Q6 | Audit log retention period? | Storage design |
| Q7 | Auditor access to **restricted document content**: metadata/logs only (default), or full content via logged "break-glass" access? | Audit module design |
| Q8 | Restricted-document behavior for an unauthorized asker: **invisible** (default, EC-10) or a "request access" hint? | Ask-screen UX + information-disclosure policy |
| Q9 | Version numbering: adopt the proposed `doc_code` + MAJOR.MINOR scheme, or map to the bank's existing (ISO-style) document-control standard? | Metadata standard, code scheme, migration effort |
| Q10 | **Internal division structure.** Our department taxonomy is inferred from PPCBank's *customer-facing* product structure, not from an org chart — we added Trade Finance, FinTech, SME Banking and Foreign Desk on that basis. What are the real internal divisions and their reporting lines? | Access model (BR-04 dept scoping), document ownership, approval routing |
| Q11 | **Korean-language governance material.** Must Korean-language documents be *searchable in Korean* by the Korea Desk and Korean-speaking staff, or are they always translated into English/Khmer before publication? | Embedding model choice, BM25 tokenizer, whether `제N조` parsing is on the critical path |
| Q12 | **Today's document inventory.** How many internal policy documents exist now, in what formats, where are they held, and how many carry no text layer (scans)? | Migration effort, OCR licensing, PoC corpus selection |

| Q13 | Should a circular's **attachment** be indexed as its own searchable document, retrieved only alongside its parent, or held as a downloadable artefact? A screenshot walkthrough yields 8–15 indexable words per page | Retrieval quality — indexing them independently risks confident citations of caption text |
| Q14 | Is the **approval line fixed per document type / issuing unit**, or set per document? PPCBank's CBS configures it per business category (screen `[804019]`) | Whether the line is master data or per-document workflow |
| Q15 | Are **PPCBank's own document number (`POU-019/0826`) and our `doc_code` both needed**, or should the bank's number be the sole identifier? | The remainder of Q9, now that the bank's real scheme is known |
| Q16 | How is the circular **`Reference:`** field used — supersession, related reading, or free text? | Whether it drives the version chain or is metadata |
| Q17 | Is the **distribution list (`Receive:`)** the authoritative access rule, and is its vocabulary controlled? | Whether BR-04 rules can be derived from the document rather than re-entered |
| Q18 | Do **circulars expire or get superseded** by a later circular on the same subject, and is that recorded today? | Whether BR-08's archive model applies to circulars as to policies |
| Q19 | **What units sit under a branch?** The org chart is modelled as a strict tree — BRANCH → DEPARTMENT → EMPLOYEE — so a person's branch is derived from their department and cannot contradict it. All nineteen departments we inferred are *head-office functions* (Compliance, HR, Credit, Card Business…), which leaves the eleven city and provincial branches with no departments and therefore no staff. Does each branch run its own units (Branch Credit, Branch Operations), do branch staff belong to a head-office department while being *posted* to a branch, or is there a third arrangement? | Where every employee sits, which documents they can reach (BR-04 dept scoping), and who may approve for a branch |

> Q10–Q12 arise specifically from grounding this proposal in PPCBank's published
> information (see `PPCBank_Client_Profile.md` §8). They are the points where the
> public record runs out and the bank has to tell us.
>
> **Q13–Q18 arise from the two real documents PPCBank supplied** — circular
> POU-019/0826 and its 152-page attachment. The full analysis, including twelve
> gaps between this specification and the bank's actual format and what was
> changed in response, is in **`PPCBank_Document_Format_Analysis.md`**. Two
> corrections to this specification follow from it and are recorded in §3.1
> below.
>
> **Q19 is the open end of a decision already taken.** The org chart is now a
> strict tree, so the prototype cannot represent a person who sits at one branch
> while belonging to another branch's department — that state is refused rather
> than stored, which is the point. Whether the bank needs it is Q19. Until it is
> answered, staffing a branch means first creating a department under it.

## 14. Suggested Phased Plan

| Phase | Duration (est.) | Deliverables |
|---|---|---|
| **P0 — PoC** | 4–6 weeks | 50 representative docs, ingestion + 3-level index + chat with citations, accuracy report vs golden set |
| **P1 — Core System** | 8–10 weeks | Full ingestion pipeline, RBAC, cache, incremental re-index, admin dashboard |
| **P2 — Hardening** | 4 weeks | Eval framework automation, audit module, load test, security review, UAT |
| **Go-live** | — | Full 1,000+ document migration, training, handover |

---
*Prepared as internal planning material in response to the bank's Development Request Rev 1.0.*
