# Policy & Guideline Search System (RAG)
## Project Story, Decisions & Document Versioning Best Practice
**Rev 1.1 · 2026-08-21 · Companion to: `Policy_Search_System_Requirement_Spec.md`**

*Client: **Phnom Penh Commercial Bank Plc (PPCBank)**. Bank facts cited across this proposal set are sourced in `PPCBank_Client_Profile.md`.*

---

# PART 1 — The Whole Story (What Was Requested & Decided)

## 1.1 Origin — PPCBank's Development Request (Rev 1.0)

PPCBank sent a vendor development request for an **Internal Policy & Guideline Search System (RAG)**:

- **1,000+ documents** (policies, guidelines) in Word / PDF
- Staff ask questions in **natural language** → system answers with the **exact clause cited** (document name + Article number)
- **Core constraint: token/API cost must NOT grow as document volume grows**
- Their 4 requirement cards:
  1. **Ingestion** — Word/PDF parsing, metadata tagging (department, type, effective date, revision), clause-preserving chunking (Article N — no arbitrary token cuts)
  2. **Hierarchical indexing** — LV1 document summary → LV2 chapter summary → LV3 clause text (300–500 tokens); hybrid search (vector + BM25); only LV3 text enters the final answer
  3. **Retrieval & answers** — reranking to minimize chunks, mandatory citations, caching of repeated questions
  4. **Operations** — incremental re-index on revision (changed portions only), evaluation framework
- Their ask: feasibility + timeline with phased milestones

## 1.2 Our PM Review — Gaps Identified in Their Request

Before responding, we identified what the request is missing (now tracked as open questions **Q1–Q9** in the single register, `Policy_Search_System_Requirement_Spec.md` §13):

1. **No NFRs** — concurrent users, questions/day, latency target, accuracy target
2. **No deployment boundary** — on-prem vs private cloud; approved LLM providers (biggest cost/architecture impact for a bank)
3. **No access control statement** — are all documents visible to all staff?
4. **Document languages** unknown (Korean / English / Khmer / mixed) — affects embedding + BM25 tokenizer
5. **"Security" section has no security items** — auth (SSO), audit logging, retention
6. **No refusal rule** — system must say "no relevant clause found" rather than hallucinate
7. Their "Our Ask" omits **cost estimates** (dev + monthly operating at 1k/3k/5k docs) and a **PoC phase**

## 1.3 Decision Log (Chronological)

| # | Decision | Where it lives |
|---|---|---|
| D1 | Build 2-part system: **Document Management** + **RAG Search/Chatbot** with mandatory citations | Spec §1–3 |
| D2 | **5 roles**: Super Admin, Document Manager, **Approval Manager**, Staff, Auditor. (Started as 4; the Approval Manager was added with the approval gate — see D14 — deliberately *without* upload/revise/retire/access keys, so approval stays a separation-of-duties role) | Spec §4, §8.2, §9 |
| D3 | **Zero-hallucination policy**: no source → standard "no relevant clause found"; never fabricate citations | BR-01, AC-05 |
| D4 | 3-level hierarchical index + hybrid retrieval + rerank (≤3–5 chunks per answer) + semantic cache | Epic C, §10.3 |
| D5 | **Document-level search access control**: per document — All staff / Departments / Roles / Specific users; rules combine as **union**; enforced as **pre-filter before retrieval** (restricted text never enters the LLM prompt) | BR-04, §9.1 |
| D6 | **Cache is permission-scoped** — cached answers never leak across permission boundaries; narrowing access invalidates cache + audit-logged | BR-04b/c |
| D7 | Restricted docs are **invisible** in results (default) — do not reveal existence; behavior to confirm with bank (alt: "request access" hint) | EC-10, **Q8** |
| D8 | **Version priority by design (dual index)**: only latest effective revision lives in the active index; superseded revisions move to an archive index → old content can never outrank new, regardless of corpus growth | BR-08 |
| D9 | Old versions shown **only** in a separate collapsed "Older versions" list, marked **OLD VERSION** with superseded date + replacement rev | BR-09 |
| D10 | Old versions searchable only via explicit **"Include old versions"** filter (historical/audit questions); old citations labeled `[OLD — superseded YYYY-MM-DD]` | BR-10, EC-14 |
| D11 | Phased plan: **PoC (4–6 wks, 50 docs) → Core (8–10 wks) → Hardening (4 wks) → Go-live** | Spec §14 |
| D12 | **Document identity & lifecycle as the single truth for new-vs-old**: permanent `doc_code` + monotonic MAJOR.MINOR revisions + lifecycle DRAFT → PENDING_APPROVAL → SCHEDULED → ACTIVE → SUPERSEDED → RETIRED, with the invariant *exactly one ACTIVE revision per `doc_code`* and publish/supersede/archive/cache-invalidate in one atomic transaction. Never decided by filename or upload time | BR-11, Part 2 below |
| D13 | **Personal Q&A history**: every question auto-saved to the asker's own history (no manual save), searchable and reopenable; reopened answers are shown immutably *as answered then*, flagged **SOURCE REVISED SINCE** when a cited document has a newer ACTIVE revision. Users cannot delete history (audit integrity) | B7–B9, BR-12, EC-16/17 |
| D14 | **Optional-but-binding approval gate**: the Doc Manager may flag a revision "Approval required" (a Super Admin policy can force it per document type); once flagged, the revision **cannot reach ACTIVE** without an Approval Manager. **Four-eyes enforced**: approver ≠ uploader at API and DB level, rejection requires a comment, all decisions audit-logged | Epic E, BR-13/13a/13b, §7.4 |
| D15 | **Index status is machine-computed, never hand-set** — no status dropdown exists anywhere. Quality gates (low OCR confidence, poor clause-pattern coverage, anomalous chunks, language mismatch) raise ▲ NEEDS REVIEW and the document stays unsearchable until the owning Doc Manager resolves the flagged pages. Rationale: auditors can trust a badge nobody can fake | §10.4, §10.5 |
| D16 | **Division of review duties**: before go-live the *system* detects and the *Doc Manager* reviews; after go-live the *searcher* reports via 👎 (3 × 👎 on one clause in 7 days → auto-flag to the owner). The searcher never approves or fixes | §10.5.4, §10.5.5 |

## 1.4 Deliverables Produced So Far

| File | Content |
|---|---|
| `Policy_Search_System_Requirement_Spec.md` | Full requirement spec: objective, scope, **5 roles**, user stories (**Epics A–E**, incl. the approval workflow), business rules **BR-01–BR-13b**, workflows, **UI menu tree + label dictionary per role (§8)**, RBAC permission-key matrix + document access control (§9), architecture (Spring Boot + PostgreSQL/pgvector), data model, **index-status state machine & review loop (§10.4–10.5)**, semantic cache (§10.6), acceptance criteria AC-01–08, edge cases **EC-01–EC-20**, open questions **Q1–Q9 (the single register)**, phased plan |
| `Project_Story_and_Versioning_Best_Practice.md` | *(this file)* Decision log D1–D16 + the document versioning & governance standard (doc_code, MAJOR.MINOR, lifecycle, supersede chain, metadata standard) |
| `Cost_Saving_and_Data_Security_Methodology.md` | Executive answer to "what will it cost as we grow?" and "will our data leak?" — the token/taxi-meter explanation, 4 cost-saving mechanisms, the honest on-prem-vs-API comparison, and the **8 security walls** + AI-specific threat table |
| `Infrastructure_Sizing_Estimate.md` | On-prem sizing for 1,000 → 10,000 documents: storage math, GPU math, Tier A (PoC) / Tier B (production) configurations, indicative budget ranges, sizing drivers — final numbers to be measured in the PoC (Q3) |
| `policy_search_system_mockup.html` | Interactive UI mockup — **9 screens**: **Ask** (chat with citations, retrieval trace LV1→LV2→LV3, "no relevant clause" refusal, Older-versions strip, My History), **Document Library** (metadata, index status, SEARCH ACCESS column), **Search Access** (All staff / Dept / Role / User rules + change history), **Upload**, **Document Detail**, **Approvals**, **Audit Logs**, **Settings**, **Admin Dashboard** (flat cost vs doc growth, cache hit rate, eval accuracy, incremental index queue) |
| `Policy_Search_System_Proposal.pptx` | 16-slide client-facing proposal deck mirroring the spec (request → solution → pipeline → BM25 explained → full workflow → flat cost → document control → index status → trust loop → access control → roles → architecture → commitments → Q1–Q7 → phased plan) |
| `how_it_works_diagram.svg` / `.png` | The whole system in one picture (document lane + question lane + the three keys) — embedded in spec §7.0, methodology Part 0, and deck slide 6 |

---

# PART 2 — Best Practice: How the System Knows a Document Is NEW or OLD

> **Golden rule: never decide new/old from the filename or upload time.** New vs old is decided only by controlled metadata: **document code + revision number + status + effective date + supersede chain.**

## 2.1 Document Identity — One Code, Many Revisions

Every policy gets a **permanent document code** (`doc_code`) that never changes across revisions. Revisions are versions *of the same code*:

```
POL-CMP-0007   AML/CFT Policy          ← identity (never changes)
 ├─ Rev 5.0  ACTIVE      eff. 2026-01-15
 ├─ Rev 4.1  SUPERSEDED  eff. 2024-03-01 → replaced_by 5.0
 └─ Rev 4.0  SUPERSEDED  eff. 2023-06-01 → replaced_by 4.1
```

**Code convention (suggested):** `{TYPE}-{DEPT}-{SEQ}` → `POL-CMP-0007`, `GDL-FXB-0012`, `SOP-HRM-0003`
(TYPE: POL policy · GDL guideline · SOP · MAN manual; DEPT: 3-letter department code)

## 2.2 Version Numbering — MAJOR.MINOR

| Change | Bump | Example | Approval | Re-index |
|---|---|---|---|---|
| Rule/content change (limits, procedures, scope) | **MAJOR** | 4.1 → 5.0 | Full approval workflow | Changed clauses re-embedded; LV1/LV2 refreshed |
| Editorial only (typo, formatting, renumber) | **MINOR** | 5.0 → 5.1 | Document Manager | Changed clauses only |
| Working draft before approval | suffix | 5.0-draft | — | Not indexed for search |

**Rules:** revision numbers only go up (monotonic); the system rejects an upload whose rev ≤ current rev for the same `doc_code`; a **content hash** detects duplicate re-uploads (same content, new file → warn, don't re-index).

## 2.3 Status Lifecycle — The Single Truth for New vs Old

```
DRAFT → PENDING_APPROVAL → SCHEDULED → ACTIVE → SUPERSEDED → RETIRED
                              (future        (the ONE        (archive index,
                               effective      current         marked OLD)
                               date)          version)
```

| Status | In active search index? | Shown as |
|---|---|---|
| DRAFT / PENDING_APPROVAL | ❌ never | Only in Library to Managers |
| SCHEDULED (effective date in future) | ❌ not yet | Badge `SCHEDULED — effective YYYY-MM-DD` |
| **ACTIVE** | ✅ **the only version answering questions** | Normal citation |
| SUPERSEDED | ❌ archive index only | Collapsed "Older versions", **OLD VERSION** badge, strikethrough excerpt, `→ replaced by Rev X.X` |
| RETIRED (no replacement) | ❌ archive index only | "No current policy"; findable only via old-versions filter |

**Invariant: exactly ONE ACTIVE revision per `doc_code` at any moment.** Publishing Rev N performs, in a single transaction: activate Rev N → supersede Rev N−1 → move N−1 chunks to archive index → invalidate related cached answers → write audit entry. No moment exists where both revisions answer questions.

## 2.4 Effective Date vs Published Date

- **published_date** — when uploaded/approved in the system
- **effective_date** — when the rule legally starts applying (drives ACTIVE status)
- Upload today with effective date next month → status **SCHEDULED**; the current revision keeps answering until 00:00 of the effective date, then the switch happens automatically (same atomic transaction as above)
- Optional: 7-day **"Recently changed"** highlight on answers citing a newly effective revision, so staff notice the rule changed

## 2.5 Supersede Chain (Version Graph)

Every superseded revision stores `replaced_by → next rev id`, forming a walkable chain. This enables:
- "Older versions" list under answers (BR-09)
- Historical questions: *"what was the limit before the 2026 change?"* → old clause cited as `[OLD — superseded 2026-03-01]` **plus** the current rule (EC-14)
- Auditor view: full version history per `doc_code` with diffs
- **Clause-level diff between Rev N−1 and Rev N** is what powers incremental re-indexing (only changed clauses re-embedded — the bank's card 04)

## 2.6 Metadata Standard (Minimum Per Revision)

```yaml
doc_code:        POL-CMP-0007        # permanent identity
title:           AML/CFT Policy
revision:        "5.0"               # MAJOR.MINOR, monotonic per doc_code
status:          ACTIVE              # lifecycle state (single source of truth)
effective_date:  2026-01-15
published_date:  2026-01-10
superseded_date: null                # set when replaced
replaced_by:     null                # rev id of successor
department:      Compliance
doc_type:        Policy
approved_by:     Board Resolution 2026-002
review_due:      2027-01-15          # governance: periodic review reminder
content_hash:    sha256:…            # duplicate-upload detection
language:        [ko, en]
```

**File naming convention (for the source file itself):**
`POL-CMP-0007_AML-CFT-Policy_v5.0_eff2026-01-15.docx`
— human-readable, but the system still trusts metadata, never the filename.

## 2.7 Governance Best Practices (Recommend to the Bank)

1. **One owner per document** — each `doc_code` has a responsible Document Manager (department); no orphan policies
2. **Review due dates** — every ACTIVE document carries `review_due` (typically +12 months); dashboard flags overdue reviews so "current" also means "recently confirmed as current"
3. **No deletion, ever** — documents are superseded or retired, never deleted; archive index + original files retained per bank audit retention policy
4. **Change summary required** — publishing a MAJOR revision requires a short "what changed" note; shown in the Library version history and available to the chatbot for "what changed in Rev 5.0?" questions
5. **Scheduled effectivity over manual switching** — future-dated activation removes human timing errors on the go-live date of a policy
6. **Import hygiene for the initial 1,000+ docs migration** — a one-time cleanup pass: assign doc_codes, identify duplicate/obsolete files, mark the true current revision per code *before* indexing; garbage in the corpus is the #1 cause of bad RAG answers

## 2.8 How This Answers the User's Concern Directly

> *"When documents grow more and more, new will be old — make sure old is not first priority, list it down a different way, marked as old version."*

- Old is **structurally excluded** from ranking (archive index, §2.3) — not merely down-ranked
- Old appears **listed separately** (collapsed "Older versions" section) — never mixed with current results
- Old is **always marked** — OLD VERSION badge + superseded date + strikethrough excerpt + "replaced by Rev X.X"
- Growth-proof: the active index holds only ACTIVE revisions, so its size ≈ number of policies, not number of historical versions — search quality and cost stay flat over years

---

# PART 3 — Open Points to Confirm With the Bank

> **One register, one numbering.** All open points live in `Policy_Search_System_Requirement_Spec.md` **§13 as Q1–Q9**, and every document in the set (methodology, sizing estimate, this file, the deck) cites those `Q` numbers. The `O1–O6` labels used in earlier drafts of this file are retired — the mapping below is kept only so older printouts and emails can be traced.

| # | Open point (canonical) | Options / what it decides |
|---|---|---|
| **Q1** | Deployment boundary & approved LLM providers | on-prem / private cloud / approved API — architecture & cost, highest impact |
| **Q2** | Document languages | ko / en / km / mixed — embedding model + BM25 tokenizer |
| **Q3** | Concurrency, questions/day & latency SLA | needed for GPU sizing + cost projection (the numbers the PoC measures) |
| **Q4** | SSO method | AD / LDAP / OAuth2 — auth integration effort |
| **Q5** | Are all documents visible to all staff, or department-restricted? | RBAC-aware retrieval complexity |
| **Q6** | Audit log retention period | storage design |
| **Q7** | Auditor access to restricted document **content** | metadata/logs only (default) vs logged "break-glass" full content |
| **Q8** | Restricted-document behavior for an unauthorized asker | invisible (default, EC-10) vs "request access" hint |
| **Q9** | Version numbering | adopt the `doc_code` + MAJOR.MINOR scheme in Part 2, or map to the bank's existing (ISO-style) document-control standard and reuse their codes |

**Retired-label mapping (for traceability only):** O1→Q1 · O2→Q2 · O3→**Q8** · O4→**Q9** · O5→**Q3** · O6→**Q4 + Q6**.
Q1–Q7 are the questions that gate the cost/sizing numbers and are the seven presented in the proposal deck; Q8–Q9 are design confirmations that do not move the numbers.

*Next possible deliverables: vendor response proposal deck (PPTX) · ERD diagram · API specification · Khmer version of documents.*
