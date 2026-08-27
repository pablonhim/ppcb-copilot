# PPCBank Enterprise AI Copilot — Product Requirement Document

**Replacing the Visa Card Operations Prototype (v1/v2) with a scalable, prompt-driven Enterprise AI Copilot Engine**

| | |
|---|---|
| **Document** | PRD v1.1 — PPCBank Enterprise AI Copilot |
| **Formerly** | PPCBank Visa Card Operations Prototype v2 (KOSIGN) |
| **Author** | Principal AI Product Manager, Enterprise Banking — KOSIGN |
| **Client** | PPCBank (Phnom Penh Commercial Bank) |
| **Business owner (bank side)** | Payment Department (PAY), with RMD/COM for compliance, IAD for audit |
| **Status** | Draft for CEO / client review — supersedes the Prototype v2 direction |
| **Date** | 2026-08-21 |
| **Related artifacts** | `PPCBank_Visa_Card_Guideline_v5_Requirements_Extraction.md` · `PPCBank_Card_Ops_Pain_Points.md` · `PPCBank_Card_Ops_Full_Story_v2.md` · `PPCBank_Card_Ops_Whole_Story_Spec.md` · `PPCBank_Visa_Card_Rules_Matrix_v5.xlsx` · `PPCBank_Card_Ops_Prototype_v2.jsx` |

> **Provenance note.** The functional, rule, and pain-point content in this PRD is traced to the KOSIGN analysis artifacts listed above, which derive from *Visa Card Guideline v5 (effective 19/12/2025, approved by Executive Committee)*. The rejection of Prototype v1/v2 is recorded here as **stated stakeholder feedback**; no written rejection memo exists in the artifact set. §1.3 is therefore a reconstructed root-cause analysis built from the prototype's own architecture plus that feedback, and should be confirmed in the project retrospective before being quoted externally.

---

## Table of Contents

1. [Executive Summary & Historical Context](#1-executive-summary--historical-context)
2. [Product Vision & Core Objectives](#2-product-vision--core-objectives)
3. [Core Features & Functional Requirements](#3-core-features--functional-requirements)
4. [Technical & System Architecture](#4-technical--system-architecture)
5. [Release Plan & Phasing](#5-release-plan--phasing)
6. [Risks, Assumptions & Open Decisions](#6-risks-assumptions--open-decisions)
7. [Appendix A — UI Design & Code Generation Prompt](#appendix-a--ui-design--code-generation-prompt)

---

# 1. Executive Summary & Historical Context

## 1.1 Project identity

**PPCBank Enterprise AI Copilot** is a single conversational workspace where any PPCBank staff member — starting with branch tellers — asks an operational question in natural language and receives a step-by-step answer, grounded in the bank's own manuals **and its live Groupware announcements**, with clickable citations to the exact governing passage and inline buttons that execute the next real action.

The corpus is deliberately two-sided. **Policy manuals** state the standing rule; **HTML Groupware announcements, notices and circulars** state what changed this morning. An answer that quotes the manual but misses a notice marked *effective immediately* is wrong in practice even when it is correct on paper — so both are indexed in one retrieval space, and recency is part of the ranking.

It replaces **Prototype v1/v2**, a role-based back-office dashboard for Visa card operations.

## 1.2 What we built, and what the stakeholders actually asked for

Prototype v2 (`PPCBank_Card_Ops_Prototype_v2.jsx`, ~1,000 lines of React) delivered a competent traditional admin application:

- Top navigation tabs: **Dashboard · Applications · Approvals · Card Registry · Collections · Settings**
- Static metric cards on the dashboard
- A modal application wizard (WF-01) with a live limit calculator
- A 10-permission × 8-role RBAC toggle matrix
- A cardholder mobile-app simulation and a PAY-owned settings surface

Judged as a card-operations demo it worked: it proved the rule engine, the routing function, and un-bypassable hard gates. Judged against what the CEO and client wanted, it was **the wrong product category**. It was rejected on presentation.

The gap in one line:

> We were asked for a **librarian who answers questions about 1,000+ manuals**. We delivered a **data-entry screen for one of them.**

## 1.3 Root cause analysis

Five distinct failures, in causal order. RC-01 is the origin; the rest follow from it.

### RC-01 — Corpus scale was misread: one sample was treated as the whole requirement

*Visa Card Guideline v5* and the Groupware guides were handed over as **representative samples of a corpus exceeding 1,000 internal operational manuals, guidelines, circulars, and SOPs**. The team read them as the *complete and final specification* for a system.

Every downstream decision inherited this error. The BRD extraction (`§4`–`§8`) is an excellent document — it is also the proof of the mistake: it converts one guideline into a closed set of forms, states, and matrices. That process is inherently **O(n) in manuals**. At n = 1, it ships. At n = 1,000+, it is roughly 1,000 hand-built modules and a permanent maintenance liability — every guideline revision becomes a code change and a redeploy.

**The required architecture is O(1) in manuals:** one ingestion pipeline, one retrieval layer, one conversational surface. Adding manual #1,001 must be an upload, not a sprint.

### RC-02 — Hardcoded business logic instead of a retrieval layer

Guideline prose was transcribed directly into TypeScript/JSX control flow. From the prototype:

```js
// PPCBank_Card_Ops_Prototype_v2.jsx — Guideline v5 §6.2, frozen into source
const limitVariable = (kScore, payroll) => {
  if (payroll || !kScore) return 0.8;
  if (kScore < 750) return 0;
  if (kScore >= 1201) return 1.0;
  // ... six more K-Score bands
};
```

This pattern cannot generalise. It answers exactly the questions someone anticipated at build time and is silent on everything else — which is most of what a teller actually asks.

> **Important qualification, and the single most valuable asset carried forward.** RC-02 is a criticism of *scope*, not of *correctness*. For the narrow class of questions where a wrong answer is a regulatory event — credit limit arithmetic, approval-tier routing, delinquency staging — deterministic code is **mandatory**, and an LLM reasoning over retrieved prose is **not acceptable** to NBC or IAD. See §2.5 and F-05: these functions survive as the copilot's **typed tool layer**, not as its user interface.

### RC-03 — Navigation-first IA in place of intent-first interaction

The tab bar forced the user to translate their problem into the team's information architecture *before* they could ask anything. A teller facing a customer does not think "this is a Card Registry task." They think:

> *"The customer's card was captured by our ATM yesterday — what do I do, and what do I have to make them sign?"*

Answering that requires **B17, B19.2, WF-04**, the Card Capture Record, the 15-working-day return timer, and the replacement-fee conversation — four documents and one active timer. Prototype v2 offered a table of cards with action buttons. The user has to already know the answer to find it.

### RC-04 — Static metric cards optimised for the wrong reader

The dashboard's counters (`Pending Approvals`, `Active Cards`, `Overdue`) are **management reporting**, useful to PAY monthly and to a branch teller never. Prime screen real estate was spent on the smallest audience. There is no measured evidence tellers ever used them; the design assumed a reader who was not the primary user.

### RC-05 — Single-process scope in a multi-domain bank

The prototype covered exactly one product line: Visa cards. The corpus spans deposits, loans, remittance, trade finance, AML/KYC, HR, IT security, and branch operations. The chosen architecture had **no extension path** to a second domain other than building a second application. Nothing in v2 is reusable for a loan-operations question.

### Root cause, consolidated

| # | Failure | Consequence | Fixed by |
|---|---|---|---|
| RC-01 | 1 manual read as the whole corpus | Architecture that cannot reach 1,000+ | RAG ingestion pipeline (F-07) |
| RC-02 | Guideline prose hardcoded in JSX | Only pre-anticipated questions answerable | Retrieval + generation (F-02); rules demoted to tools (F-05) |
| RC-03 | Navigation-first IA | User must know the answer to find it | Conversational center stage (F-01) |
| RC-04 | Static metrics for the wrong reader | Prime screen space wasted | Reference panel + task widgets (F-03, F-04) |
| RC-05 | Single-domain scope | No path to domain #2 | Domain-agnostic corpus + tool registry (F-05, F-07) |

## 1.4 What we salvage — this is a pivot, not a write-off

Roughly **70% of the analysis investment carries forward**. What is discarded is the presentation layer, not the thinking.

| Asset from v1/v2 | Fate | Role in the Copilot |
|---|---|---|
| BRD extraction (roles, products, matrices, WF-01…WF-08) | **Keep** | Gold-standard eval set + seed corpus for ingestion |
| `calcLimit`, `limitVariable` (B6.2) | **Keep, relocate** | Deterministic tool `compute_credit_limit` (F-05) |
| `approverFor` (B5/B6 matrix) | **Keep, relocate** | Deterministic tool `route_approval` (F-05) |
| `stageOf` (B15 delinquency) | **Keep, relocate** | Deterministic tool `get_collection_stage` (F-05) |
| 10 × 8 RBAC permission matrix | **Keep, extend** | Drives permission-aware retrieval + action gating (F-06) |
| Hard gates (B16.2.3 zero balance, B21 ACTIVE-only PIN) | **Keep** | Server-side guards on task widgets (F-04) |
| Pain Points PP-01…PP-12 | **Keep** | Objective baselines and success metrics (§2.3) |
| Open Questions OQ-1…OQ-8 | **Keep** | Retrieval ambiguity test cases (§6.3) |
| Tab-based shell, static dashboard, modal wizards | **Discard** | Replaced by conversational workspace |

## 1.5 The ask

Approval to build the Enterprise AI Copilot per §3–§4, on the phasing in §5, with the decision gates in §6.4 resolved before Phase 2 commits. Phase 1 (Sections 5.1) is a 6-week grounded-answer pilot on ~50 manuals for one branch — deliberately sized to prove or kill the direction before the platform spend.

---

# 2. Product Vision & Core Objectives

## 2.1 Vision

> **Every PPCBank staff member has instant, cited, actionable access to every rule the bank operates by — by asking.**

The bank's operational knowledge stops being a **bookshelf** that staff must know how to search, and becomes a **colleague** they can ask. The copilot answers in the user's language, shows exactly which regulation governs the answer, and offers the next action as a button rather than a set of directions to a different screen.

## 2.2 The strategic shift

| Dimension | Prototype v1/v2 (rejected) | Enterprise AI Copilot (this PRD) |
|---|---|---|
| Primary interaction | Click through tabs | Type a question |
| Knowledge location | Hardcoded in React source | Indexed corpus + vector store |
| Corpus capacity | 1 guideline | 1,000+ manuals **plus internal HTML Groupware announcements**, growing |
| Content types | PDF policy text only | PDF/DOCX manuals, HTML notices, and linked .xlsx/.docx/.pdf/.jpg/.png attachments |
| Adding a manual | Development sprint + redeploy | Upload → auto-index (< 30 min) |
| Guideline v6 supersedes v5 | Code change across modules | Re-ingest; version-aware retrieval |
| Domain coverage | Visa cards only | Any domain in the corpus |
| Answer provenance | None | Mandatory citation, page-accurate |
| Screen center | Data table | Conversation |
| Unanswerable question | Silent / not in any tab | Explicit "not in corpus" + escalation |
| Scaling cost | Linear in manuals | Flat in manuals |

## 2.3 Objectives & Key Results

Baselines marked **TBD** must be measured during Phase 0 discovery (time-and-motion study at two pilot branches). Targets are directional until baselined — we do not ship invented numbers to the Executive Committee.

### OBJ-1 — Collapse time-to-answer for frontline operational questions

| KR | Metric | Baseline | Target (Phase 2 exit) |
|---|---|---|---|
| KR-1.1 | Median time to a cited answer | TBD (est. 8–20 min: search shelf, call PAY, ask supervisor) | **< 30 seconds** |
| KR-1.2 | Questions escalated to PAY by phone/email | TBD | **−50%** |
| KR-1.3 | Self-service resolution rate (no human escalation) | 0% | **≥ 70%** |

### OBJ-2 — Make the guideline impossible to apply incorrectly

Directly targets **PP-02, PP-03, PP-04** from the Pain Points analysis.

| KR | Metric | Baseline | Target |
|---|---|---|---|
| KR-2.1 | Credit-limit calculation errors (B6.2) | TBD | **0** (deterministic tool, F-05) |
| KR-2.2 | Approval-routing errors / bounced requests (B5/B6) | TBD | **0** (deterministic tool, F-05) |
| KR-2.3 | Answer groundedness — every factual claim traceable to a cited passage | n/a | **≥ 95%** on the gold eval set |
| KR-2.4 | Unsupported-claim ("hallucination") rate on eval set | n/a | **< 1%**, and **0** in the rules/limits/approval class |

### OBJ-3 — Prove flat scaling across the corpus

| KR | Metric | Baseline | Target |
|---|---|---|---|
| KR-3.1 | Manuals indexed and queryable | 1 (hardcoded) | **1,000+** |
| KR-3.1b | HTML Groupware announcements indexed, with effective dates | 0 | **100% of published notices, within 30 min of publication** |
| KR-3.2 | Time to onboard a new manual | ~1 sprint | **< 30 min, zero code** |
| KR-3.3 | Operational domains served | 1 (cards) | **≥ 4** (cards, deposits, loans, AML/KYC) |
| KR-3.4 | Retrieval precision@5 on gold eval set | n/a | **≥ 0.85** |

### OBJ-4 — Enterprise-grade trust, security and auditability

| KR | Metric | Baseline | Target |
|---|---|---|---|
| KR-4.1 | Authentication | Role dropdown in prototype | **100% Active Directory SSO** |
| KR-4.2 | Confidentiality breaches via retrieval (B1.7.3 / BR-RSK-08) | n/a | **0** — permission-aware retrieval, enforced pre-generation |
| KR-4.3 | Actions with a complete immutable audit event | Partial | **100%** |
| KR-4.4 | IAD able to reconstruct any answer (query → chunks → prompt → answer) | Impossible | **100% replayable** |

### OBJ-5 — Adoption

| KR | Metric | Target |
|---|---|---|
| KR-5.1 | Weekly active tellers at pilot branches | **≥ 80%** of headcount |
| KR-5.2 | Median sessions per user per week | **≥ 5** |
| KR-5.3 | Thumbs-up rate on answers | **≥ 85%** |
| KR-5.4 | CSAT with frontline staff | **≥ 4.2 / 5** |

## 2.4 Users and jobs to be done

| Persona | Volume | Primary job | Copilot value |
|---|---|---|---|
| **Branch Teller** *(primary — design for this user)* | Highest | "Customer is at my counter with a situation I have not seen before." | Cited step-by-step procedure + the forms to complete, in seconds |
| **Chief Teller** | High | Verify application completeness before routing (WF-01 step 2) | Document checklist widget; eligibility pre-check |
| **Branch Manager** | Medium | Approve within authority (≤ $3,000) | Routing confirmation + the exact rule authorising the decision |
| **PAY Officer / Manager** | Medium | Central routing hub; issuance; fee waivers; settings ownership | Cross-manual answers; corpus and rule-config ownership |
| **CRS Manager / Senior Manager** | Low | Unsecured & loan-secured tiers | Limit-engine transparency: inputs, band, formula, result |
| **CCD Agent** | High | Activation, suspend/un-suspend, lost/stolen hotline | Script + policy at call speed (B12, B15, B23) |
| **CMD Officer** | Low | Collections from Grace+30 | Stage rules and required actions (B15) |
| **IAD Auditor** | Low | Independent opinion (B1.4.1) | Replayable answer trail; usage and override reporting |
| **RMD / COM** | Low | Risk & compliance review | Corpus currency; conflict and superseded-version reporting |

**Language requirement (non-negotiable).** The corpus and the user base are **trilingual: English, Khmer (ខ្មែរ), and Korean (한국어)**. A Khmer-speaking teller must be able to ask in Khmer and receive an answer in Khmer citing an English-language guideline. This is a first-class functional requirement (F-02.7, F-07.4), not a localisation afterthought.

## 2.5 Design principles

1. **RAG answers questions; deterministic tools make decisions.** Never let the model compute a credit limit, choose an approver, or evaluate a hard gate by reasoning over retrieved prose. Those go to typed functions with test coverage (F-05). This is the direct lesson of RC-02 and the reason v2's rule engine survives.
2. **No answer without a citation.** An uncited factual claim is a defect, not a stylistic issue. If retrieval returns nothing above threshold, the correct output is *"I cannot find this in the corpus"* plus an escalation path — never a plausible guess.
3. **Permissions gate retrieval, not just rendering.** A document the user is not cleared to read must never enter the prompt. Enforced in the retrieval filter, before generation. (B1.7.3 / BR-RSK-08.)
4. **The next action belongs in the conversation.** If the answer is "submit a Cardholder Request Form to PAY," the button to do that renders inline. No "now navigate to…".
5. **Version and effective date are part of every fact.** v5 effective 19/12/2025 supersedes v4. Retrieval defaults to what is in force **today** and must be explicit when quoting superseded or not-yet-effective text.
6. **The system never invents authority.** Where the corpus is ambiguous (OQ-1…OQ-8), the copilot surfaces the ambiguity and names the owner who must resolve it. It does not pick an answer.
7. **Every screen element survives the real-world test.** Carried forward verbatim from v2's design principles: no control appears where it has no meaning.

## 2.6 Non-goals for this release

| Not in scope | Rationale |
|---|---|
| Replacing core banking or the card management system | Copilot reads and orchestrates; it is not a system of record |
| Autonomous credit decisions | L3 autonomy is out of the question under NBC oversight; humans keep every decision the guideline assigns them |
| Customer-facing chatbot | Internal staff tool only. Customer channels are a separate roadmap item |
| Editing manuals in-app | Authoring stays in Groupware; the copilot consumes published documents |
| Rewriting Guideline v5 into v6 | Policy work owned by PAY / Executive Committee (see PP-10, PP-11) |
| The v2 back-office CRUD screens | Superseded. Where transactional UI is still needed it arrives as an inline widget (F-04) |

---

# 3. Core Features & Functional Requirements

Priority: **M** = Must (Phase 1–2) · **S** = Should (Phase 3) · **C** = Could (backlog).

## F-01 — Conversational Interface (Center Workspace)

The primary and permanent surface. There is no tab bar.

| ID | Requirement | Pri |
|---|---|---|
| F-01.1 | A persistent prompt composer anchored center/bottom of the viewport, present in every state of the app. Multi-line, auto-growing, `Enter` sends and `Shift+Enter` newlines. | M |
| F-01.2 | Empty state shows a centered composer with a role-aware greeting and **quick-action suggestion chips**. Chips are configurable per role and reorder by that user's frequency of use. | M |
| F-01.3 | Seed chip set for Branch Teller: *Check Card Activation Rules* · *Guide Credit Limit Increase* · *Card Captured at ATM* · *Report Lost or Stolen Card* · *Close a Card with Outstanding Balance* · *Calculate Unsecured Credit Limit*. | M |
| F-01.4 | Responses **stream token-by-token**, with a visible retrieval phase indicator (*Searching 1,047 manuals…* → *Reading 6 sources…* → *Composing*). | M |
| F-01.5 | Multi-turn context retained within a session; follow-ups such as *"and if the customer is a foreigner?"* resolve against prior turns. | M |
| F-01.6 | Named, persisted conversation threads with search over the user's own history. | M |
| F-01.7 | Every assistant message carries: copy, thumbs up/down, *Show retrieved sources*, and *Regenerate*. Negative feedback opens a required free-text reason and writes to the eval backlog. | M |
| F-01.8 | Response bodies render Markdown: ordered procedures, tables (for matrices such as B5/B6), and fenced formulas. | M |
| F-01.9 | Voice input (Khmer + English STT) for hands-busy counter work. | C |
| F-01.10 | Answers ≥ 5 steps automatically render as a **checklist widget** (F-04) rather than prose. | S |

## F-02 — RAG & Source Citation Engine

The trust mechanism. Without this the product is unusable in a regulated bank.

| ID | Requirement | Pri |
|---|---|---|
| F-02.1 | Every factual claim carries ≥ 1 inline citation tag rendered at the sentence or step level. | M |
| F-02.2 | Citation tag format: `[Doc short name vN, §Section]` — e.g. `[Visa Guidelines v5, §6.2]`, `[Visa Guidelines v5, B12.3]`. Tags are visually distinct, non-intrusive, keyboard-focusable. | M |
| F-02.3 | Citation resolves to `{document_id, version, section_code, page_no, char_span, bbox}` — sufficient to highlight the exact passage, not merely open the document. | M |
| F-02.4 | Clicking a citation opens the Reference Panel (F-03) at that page with the passage highlighted. Escape/back returns focus to the message. | M |
| F-02.5 | Hovering a citation shows a preview tooltip with the first ~200 characters of the cited passage. | S |
| F-02.6 | Retrieval is **version-aware**: only documents in force on the query date are returned by default. Superseded text is returned only on explicit request and is labelled `SUPERSEDED`. | M |
| F-02.7 | Cross-lingual retrieval: a Khmer or Korean query retrieves relevant English passages and vice versa; the answer is written in the query's language while citations retain the source language. | M |
| F-02.8 | Below the confidence threshold the copilot returns an explicit no-answer with the nearest related sources and a *Escalate to PAY* action. Fabrication is a P1 defect. | M |
| F-02.9 | **Conflict detection**: when two in-force documents contradict, both are surfaced side by side, flagged `CONFLICT`, and routed to the owning department rather than silently resolved. | S |
| F-02.10 | `Show retrieved sources` exposes the full retrieved set with relevance scores, including chunks the model did not cite. | M |
| F-02.11 | Answers state the effective date of governing text where it materially affects the answer. | M |
| F-02.12 | Where a Groupware announcement modifies standing manual text, the answer leads with the announcement, labels it `EFFECTIVE IMMEDIATELY` where applicable, and cites both the notice and the manual clause it overrides. | M |

## F-03 — Split-View Reference Panel

| ID | Requirement | Pri |
|---|---|---|
| F-03.1 | Collapsible right-hand panel, ~38% width on desktop, resizable by drag, collapsed state persisted per user. | M |
| F-03.2 | Collapsed to a rail showing source-count badges; expands on citation click or rail click. | M |
| F-03.3 | Tabs: **Sources** (retrieved documents) · **Preview** (rendered page) · **Checklist** (step tracker) · **Data** (tool-call results). | M |
| F-03.4 | Preview renders the true source page — PDF/DOCX fidelity, not a text reflow — with the cited passage highlighted and scrolled into view. | M |
| F-03.5 | In-document navigation: page paging, jump-to-section by code (`B15`, `WF-04`), and in-document find. | M |
| F-03.6 | Every source card shows title, version, effective date, owning department, page, and relevance score. | M |
| F-03.7 | Multiple sources open as a stack with breadcrumb history; back/forward supported. | S |
| F-03.8 | *Open full document* launches the authoritative copy in Groupware in a new tab. | S |
| F-03.9 | Panel content is **query-scoped**: it reflects the selected message, and reverts when the user selects a different message in the thread. | M |
| F-03.10 | On tablet/mobile the panel becomes a full-screen sheet over the conversation. | S |
| F-03.11 | Downloading or printing source documents is governed by document ACL and every attempt is audited (B1.7.3). | M |

### Multi-format attachment handling

Groupware notices circulate their substance as attachments — the fee table, the signed notice, the draft process, the form sample. A drawer that renders only the notice body leaves the teller to hunt for the file that actually answers the question.

| ID | Requirement | Pri |
|---|---|---|
| F-03.12 | The drawer carries a dedicated **Attachments** tab, listing every file linked from the active answer or notice as a preview card: filename, format badge, size, last-modified date, owning department, and a one-line note. | M |
| F-03.13 | **In-drawer preview without download**, per format — **.xlsx** rendered as a scrollable sheet with headers and cells intact (fee schedules, rate tables); **.docx** rendered as formatted document text (policy drafts); **.pdf** rendered page-accurate with highlight support (signed notices); **.jpg/.png** rendered as a zoomable image (form samples, workflow diagrams). | M |
| F-03.14 | Each card exposes **Preview** (renders inline in the drawer) and **Download** (retrieves the original file). Both are ACL-checked server-side and both write an audit event (B1.7.3). | M |
| F-03.15 | Preview is a **server-side render**: no attachment is executed or opened by a native client application, and macros in Office formats are never evaluated. | M |
| F-03.16 | Attachment text is extracted, chunked and indexed like any other source, so the copilot can cite a cell in a fee schedule or a clause in a signed PDF directly. | M |
| F-03.17 | Unsupported or oversized formats degrade to a metadata card with Download only, and never to a broken preview. | S |

## F-04 — Inline Task Widgets (Agentic Actions)

Where the copilot stops being a search box and starts being a colleague.

| ID | Requirement | Pri |
|---|---|---|
| F-04.1 | The model may emit typed widget directives that render as interactive React components inside the message stream. | M |
| F-04.2 | **Checklist widget** — ordered steps with checkboxes, per-step citation, progress persisted to the thread. Renders WF-01…WF-08 procedures. | M |
| F-04.3 | **Upload widget** — *Upload Attachment* with document-type validation, attaching evidence to a request (directly addresses PP-01). | M |
| F-04.4 | **Form widget** — model-specified fields for structured capture (Cardholder Request Form, Card Capture Record) pre-filled from context where known. | M |
| F-04.5 | **Submit widget** — *Submit for Review* / *Route to PAY* / *Request CRS Approval*. Destination is computed by the `route_approval` tool (F-05), never chosen by the user or the model. | M |
| F-04.6 | **Calculator widget** — limit computation showing inputs, K-Score band, formula, and result, with `[Visa Guidelines v5, §6.2]` cited. Values come from the deterministic tool. | M |
| F-04.7 | **Approval widget** — for approver roles, approve/reject with mandatory reason, rendered only when the user's role matches the computed tier. | M |
| F-04.8 | Every widget is **server-side authorised at execution time** against the RBAC matrix. Client-side gating is presentation only; a forged widget action must fail server-side. | M |
| F-04.9 | Hard gates render as **disabled controls with a cited reason** — e.g. close disabled with *"Card has $640 outstanding — cannot close [Visa Guidelines v5, B16.2.3]"*. Carried forward from v2's proven pattern (PP-04). | M |
| F-04.10 | Widget actions with side effects require explicit confirmation and write an immutable audit event (actor, role, action, inputs, before/after). | M |
| F-04.11 | Widget state survives page reload and is visible to the next authorised actor in the workflow. | S |
| F-04.12 | Widget catalogue is registry-driven, so a new widget is a registration plus a component — no changes to the orchestration layer. | S |

### Inline Groupware actions

The copilot must close the loop it opens. If the answer is "raise CAF-02", the form opens from the answer — the teller never leaves the thread to go hunting through the Groupware menu tree.

| ID | Requirement | Pri |
|---|---|---|
| F-04.13 | Answers render **inline Groupware action buttons** bound to a specific internal workflow — e.g. `Open CAF-02 Form`, `Open Groupware Notice`, `View Policy Attachment` — emitted as typed directives, never as free-text links the model invented. | M |
| F-04.14 | Triggering a form action opens a **live HTML form preview inside the inspection drawer**: real fields, values pre-filled from the card and customer record, the routing destination shown read-only, and the required-attachment list enforced before Submit enables. | M |
| F-04.15 | **Operational links** (Card Control Report, CBC PLUS Enquiry, Pickup Records, CCD queue) render as a labelled link group in the chat stream, resolving to real intranet URLs and opening in a new tab. | M |
| F-04.16 | Submission posts to the Groupware workflow API and returns the **reference number and routing destination**, which the copilot restates in the thread so the teller can read it to the customer. | M |
| F-04.17 | The **form is chosen by the system, not the user**: the copilot maps request type → form code → routing queue from the indexed procedure. A teller cannot select the wrong form from the answer. | M |
| F-04.18 | Every form action is RBAC-checked at execution and audited with actor, role, form code, attachments and resulting reference (F-06.9). | M |

## F-05 — Deterministic Tool & Rule Layer

**This is the requirement that makes the copilot auditable.** The LLM decides *which* tool to call and how to explain the result; it never performs the calculation.

| ID | Requirement | Pri |
|---|---|---|
| F-05.1 | Tool registry exposing typed, individually unit-tested functions to the orchestrator via function calling. | M |
| F-05.2 | `compute_credit_limit(salary, installments, k_score, payroll_flag, product, security)` → `{limit_variable, computed_limit, cap, max_allowed, eligible, gate_failures[], citations[]}`. Ports v2 `calcLimit`/`limitVariable` verbatim. | M |
| F-05.3 | `route_approval(security, segment, amount)` → `{required_role, matrix_cell, citations[]}`. Ports v2 `approverFor`. | M |
| F-05.4 | `get_collection_stage(grace_days)` → `{stage, responsible_actors[], required_actions[], citations[]}`. Ports v2 `stageOf`. | M |
| F-05.5 | `check_eligibility_gates(applicant)` → per-gate pass/fail with citation, covering PRD-03 gates (income ≥ $500, K-Score ≥ 750, ≤ 3 micro-loans, ≤ 3 CBC inquiries/30d, clean 2-year history, ≥ 6 months employment). | M |
| F-05.6 | `lookup_card(pan_or_id)` / `lookup_customer(id)` → read-only core-banking and CMS reads, ACL-filtered, PII-masked in logs. | M |
| F-05.7 | `check_hard_gate(action, subject)` → authoritative allow/deny with cited reason. Backs F-04.9. | M |
| F-05.8 | Every tool returns its own citations, so tool-derived numbers are cited exactly like retrieved prose. | M |
| F-05.9 | Rule parameters (approval thresholds `t1`/`t2`/`t3`, billing anchors, auto-approve flags) are **configuration owned by PAY**, editable without deployment — carried forward from v2 Settings, including the L2 auto-approve flag defaulting to OFF pending Guideline v6. | M |
| F-05.10 | Tool call and result are recorded in the audit trail and shown in the Reference Panel **Data** tab. | M |
| F-05.11 | Regression suite pinned to the BRD worked examples (e.g. salary $1,500 / installments $300 / K-Score 980 → **$1,440**) runs in CI; a failure blocks release. | M |
| F-05.12 | Write-capable tools (submit request, record decision) are separated from read tools and require both RBAC authorisation and maker–checker where the guideline demands it. | M |

## F-06 — Enterprise Security, AD Integration & RBAC

| ID | Requirement | Pri |
|---|---|---|
| F-06.1 | Authentication via **Active Directory** — OIDC/SAML through ADFS or Microsoft Entra ID; LDAP bind as fallback. No local password store. | M |
| F-06.2 | Single sign-on with silent re-auth; session timeout and absolute lifetime per PPCBank IT security policy. | M |
| F-06.3 | **AD group → application role** mapping, administered by PAY, covering the nine roles in the v2 matrix (Cardholder excluded — staff tool only). | M |
| F-06.4 | RBAC permission matrix carried forward and extended: v2's 10 action permissions plus **document-class read permissions**. Permissions remain **data, not code**. | M |
| F-06.5 | **Permission-aware retrieval (critical).** Each chunk carries an ACL derived from its document's classification and owning department. The retrieval filter applies the user's effective permissions **before** candidate selection. Unauthorised content never reaches the prompt. | M |
| F-06.6 | Document classification scheme: `PUBLIC_INTERNAL` · `DEPARTMENT` · `RESTRICTED` · `CONFIDENTIAL`, with per-class role grants. Default for unclassified ingest is the most restrictive. | M |
| F-06.7 | Approval flows respect authority tiers: Branch Teller (no approval), Chief Teller (form verification), Branch Manager (≤ $3,000), PAY Manager, CRS Manager, CRS Senior Manager, Credit Committee. No self-escalation: the approve permission only acts on items the amount matrix routes to that role. | M |
| F-06.8 | Admin lockout guard carried forward — the last holder of `settings_manage` cannot be revoked. | M |
| F-06.9 | Immutable, append-only audit log: authentication, every query, retrieved chunk IDs, tool calls, widget actions, document opens, permission changes. Exportable for IAD (B1.4.1). | M |
| F-06.10 | PII and PAN masking in all logs, prompts, and telemetry. PAN never leaves the tool boundary unmasked. | M |
| F-06.11 | Prompt-injection defence: retrieved document content is delimited and treated as untrusted data; tool authorisation is never derived from document text. | M |
| F-06.12 | Data residency and model-hosting posture must satisfy NBC expectations and B1.7.3. **D-01 is resolved: Phase 1 generates externally** under zero-retention terms, with the corpus and index remaining inside the bank — see **F-15**. The residency case therefore rests on egress content, not on where the model sits. | M |
| F-06.13 | Per-user and per-role rate limits and cost ceilings, with alerting on anomalous query volume. | S |

## F-07 — Corpus Ingestion & Lifecycle Management (1,000+ Manuals)

The feature that makes RC-01 structurally impossible to repeat.

| ID | Requirement | Pri |
|---|---|---|
| F-07.1 | Bulk ingestion of PDF, DOCX, XLSX, PPTX, HTML and scanned images at 1,000+ document scale. | M |
| F-07.2 | **OCR** for scanned documents, with Khmer script support and a manual-review queue below a confidence threshold. | M |
| F-07.3 | **Structure-aware chunking** that preserves the corpus's own hierarchy — section codes (`B6.2.5`), workflow IDs (`WF-04`), rule IDs (`BR-LIM-04`), table integrity, and page/bbox coordinates. Naive fixed-window chunking is explicitly rejected: it is what makes precise citation impossible. | M |
| F-07.4 | Language detection per document and per chunk; trilingual embedding (en/km/ko) in one shared vector space. | M |
| F-07.5 | Mandatory metadata per document: `title, short_name, version, effective_date, superseded_by, owning_department, classification, approval_body, language, source_uri`. Ingestion fails closed if `version`, `effective_date`, or `classification` is absent. | M |
| F-07.6 | **Version chains**: v6 supersedes v5 without deleting v5; retrieval defaults to in-force text, audit can still reach superseded text. | M |
| F-07.7 | Table extraction into a queryable form — the B5/B6 approval matrix and the Rules Matrix XLSX must be retrievable as structured data, not flattened prose. | M |
| F-07.8 | Groupware connector for scheduled sync, so newly published manuals are indexed automatically. | S |
| F-07.9 | Corpus admin console (PAY/RMD): ingest status, coverage, per-document query analytics, stale-document flags, and re-index controls. | M |
| F-07.10 | New-manual onboarding SLA: **< 30 minutes** from upload to queryable, no code changes. | M |
| F-07.11 | Coverage reporting: which queries found nothing — the corpus gap backlog. | S |
| F-07.12 | Deduplication and near-duplicate detection across the corpus. | S |
| F-07.13 | **Ingest internal HTML Groupware announcements, notices and circulars** on the same pipeline as policy manuals — one retrieval space, one citation format, one ACL model. | M |
| F-07.14 | Announcement metadata additionally captures `notice_ref`, `issuing_department`, `effective_from`, `supersedes[]` and an `effective_immediately` flag; retrieval boosts in-force announcements over standing manual text where they conflict. | M |
| F-07.15 | Files attached to an announcement (.xlsx/.docx/.pdf/.jpg/.png) are ingested as **child documents** of that notice, inheriting its ACL and effective date, and are individually retrievable and citable. | M |
| F-07.16 | Announcements are indexed within **30 minutes of publication** to Groupware — the operational value of a notice decays fastest on day one. | M |

## F-08 — Answer Quality, Evaluation & Observability

| ID | Requirement | Pri |
|---|---|---|
| F-08.1 | **Gold eval set** of ≥ 300 question/answer/citation triples built from the BRD, Pain Points, and the eight workflows, curated with PAY. | M |
| F-08.2 | Automated eval in CI measuring retrieval precision/recall@k, groundedness, citation accuracy, and refusal correctness. Release gate on KR-2.3, KR-2.4, KR-3.4. | M |
| F-08.3 | Regression alerting when a corpus change or model/prompt update degrades eval scores. | M |
| F-08.4 | Full request tracing: query → retrieved chunk IDs and scores → tool calls → prompt → response → feedback. Replayable for IAD (KR-4.4). | M |
| F-08.5 | Product analytics: query volume by role/branch/domain, chip usage, citation click-through, widget completion, escalation rate. | M |
| F-08.6 | Human-in-the-loop review queue: thumbs-down items triaged weekly into corpus fixes, prompt fixes, or tool defects. | M |
| F-08.7 | **Adversarial eval suite** covering prompt injection, ACL bypass attempts, superseded-version traps, and the OQ-1…OQ-8 ambiguity cases. | S |

## F-10 — Multi-Role RBAC & Access Context

Extends F-06. Where F-06 defines the permission model, F-10 defines what the
user *sees* of it. Status: **Built** = implemented in the prototype and covered
by an automated check; **Planned** = specified, not yet built.

| ID | Requirement | Pri | Status |
|---|---|---|---|
| F-10.1 | A segmented role control in the top navigation offering three personas: **Staff / Branch Teller**, **Supervisor / Approver**, **Knowledge Administrator**. Selecting a persona changes the view *and* the effective permissions in a single act — the two are never settable independently, so no session can show a Teller looking at the governance console. | M | Built |
| F-10.2 | Each role carries a numeric clearance mapped onto the F-06.6 classification scheme: Branch Teller 2, Chief Teller 2, Branch Supervisor 3, Knowledge Administrator 4. Clearance *n* may retrieve every tier of rank ≤ *n*. | M | Built |
| F-10.3 | A persistent **access-scope badge** in the chat panel naming the current scope (e.g. *Branch Operations — Level 1*). Expanding it lists all four classification tiers, each marked Allowed or Blocked for this identity. | M | Built |
| F-10.4 | **Permission-aware refusal.** When an answer's sources exceed the caller's clearance, the answer is replaced by a refusal that does not name the document, does not summarise it, and does not confirm that it exists — confirming existence is itself a disclosure. The refusal routes the user to the owning department. | M | Built |
| F-10.5 | Every refusal writes an `access` event to the security audit trail with time, identity, branch and the question asked. | M | Built |
| F-10.6 | **Supervisor interface state**: an escalation queue in the sidebar, opened automatically on entering the role; a case view carrying the original question, the cited evidence, the reason for escalation, the staff member's note and an audit timeline. A decision cannot be recorded without a written rationale. | M | Built |
| F-10.7 | **Knowledge Administrator interface state**: the console, with Overview, Knowledge Library, Branch Analytics and Governance sections. | M | Built |
| F-10.8 | Chief Teller is retained as a staff-tier variant with endorsement rights but no elevated read clearance, switchable from the profile menu. | S | Built |
| F-10.9 | Role assignment in production derives from AD group membership (F-06.3); the in-app switcher is a demonstration affordance and must be disabled by configuration before production. | M | Planned |

**As built:** `RoleSwitcher`, `AccessScopeBadge`, `SupervisorReview`, `ROLES`,
`SENSITIVITY_RANK`, and the clearance comparison in the shell's `send`.

## F-11 — Credential & Sensitive Data Interception

A staff member typing a customer's card number into the box is not a model
problem. In production every question is written to the audit log (F-06.9), so
a card number in the box becomes a card number in the log, permanently — and if
inference is hosted externally, it has also left the bank. The guardrail exists
to make that outcome unreachable.

| ID | Requirement | Pri | Status |
|---|---|---|---|
| F-11.1 | Five detector classes, evaluated in the browser on every keystroke: **card number** (13–19 digits, separators tolerated), **CVV/CVC**, **OTP / one-time code**, **card PIN**, **password**. | M | Built |
| F-11.2 | A warning strip appears inside the composer while the pattern is present, naming the class detected — before the user presses send. | M | Built |
| F-11.3 | On submit the query is stopped **before routing, before conversation history, and before any retrieval or model call**. The interception path returns ahead of every other branch in the send handler. | M | Built |
| F-11.4 | An interception card renders in the thread stating: what class was detected; that nothing reached the model or any server; that the digits were destroyed rather than stored; and that the attempt was logged. It offers a safe rewrite of the question in one click. | M | Built |
| F-11.5 | **Masking.** Every digit is replaced before anything is retained. The user's own message bubble displays the masked text, labelled, so the destruction is visible rather than merely asserted. | M | Built |
| F-11.6 | A `credential` event is written to the security audit trail: time, identity, branch, detected classes, masked excerpt. Readable in Admin → Governance. | M | Built |
| F-11.7 | **False-positive guard.** Legitimate procedure questions must pass unimpeded — *"what is the password policy"*, *"비밀번호 재설정하는 방법"*, *"how do I reset a customer PIN at the counter"*. The password rule therefore requires a digit inside the candidate value. | M | Built |
| F-11.8 | Detection is bilingual. `\b` is an ASCII word boundary and does nothing beside Hangul, so Korean alternatives are listed unanchored. | M | Built |
| F-11.9 | **Server-side re-validation.** Client-side detection is a usability guardrail, not a security boundary — a modified client can bypass it. The production API must run the same classifier before persisting or forwarding any query, and reject on match. | M | Planned |
| F-11.10 | Detector patterns are configuration, not code, and are tunable by PPCBank without a release. | S | Planned |
| F-11.11 | Aggregate reporting on interception frequency by branch, to identify where retraining is needed. | S | Planned |

**As built:** `SENSITIVE_PATTERNS`, `scanSensitive`, `maskSensitive`,
`SecurityIntercept`, `MaskedNote`, and the guardrail branch in `send`.

## F-12 — Standardised 9-Part Operational Response

The response format is mandated, not suggested. A teller must find the same
information in the same place in every answer.

| # | Section | Contains | Status |
|---|---|---|---|
| 1 | **Short Answer** | The direct answer in two to four sentences. | Built |
| 2 | **Customer Eligibility** | Eligible / Not eligible / Additional verification required, each cited. | Built |
| 3 | **Required Documents** | Checklist form; a tick appears only against a confirmed requirement. | Built |
| 4 | **Additional KYC / Compliance Checks** | Visually separated from the standard document list. | Built |
| 5 | **Operational Procedure** | The recommended sequence, numbered. | Built |
| 6 | **Exceptions / Additional Approval** | Exception conditions and the approval authority they route to. | Built |
| 7 | **Applicable Sources** | Per source: title, clause, page, version, effective date, owning department, classification. | Built |
| 8 | **Recommended Next Action** | The immediate action, tagged Required by policy or AI suggestion. | Built |
| 9 | **Confidence / Evidence Status** | The evidence verdict naming the document version the answer stands on. | Built |

| ID | Requirement | Pri | Status |
|---|---|---|---|
| F-12.1 | Sections are numbered in the rendered answer so their order is legible as a contract rather than as prose that happens to be ordered. | M | Built |
| F-12.2 | A tick renders only against a confirmed requirement. Conditions needing verification and questions for the customer carry distinct glyphs. | M | Built |
| F-12.3 | **AI interpretation is rendered in its own labelled block** and is never presented as a policy requirement. | M | Built |
| F-12.4 | Actions are tagged **Required by policy** or **AI suggestion**; the required tag carries the clause it derives from. | M | Built |
| F-12.5 | The evidence status is stated twice: as a badge at the head of the answer for the glance, and as section 9 naming the version relied on. | M | Built |
| F-12.6 | Answers that cannot fill all nine sections — refusals, clarifying questions, troubleshooting flows — render the applicable subset **unnumbered**, rather than emitting empty numbered sections. | M | Built |
| F-12.7 | The response layer is grayscale. Emphasis comes from weight and glyph, never from hue; approval and requirement states differ by fill weight. Enforced in CI by `preview/_hue.mjs`. | M | Built |
| F-12.8 | Section 7 metadata is rendered from the citation registry, not authored per answer, so a document's version or effective date changes in one place. | M | Built |

**As built:** `Answer`, `SectionHead`, `Checks`, `Interpretation`,
`SourcesSection`, `EvidenceFooter`, `ActionTag`, `Evidence`.

## F-13 — Policy Conflict, Supersession & Expiry Warnings

The Copilot must never silently resolve a disagreement between two documents
that are both in force, and must never quote a version that has been replaced.

| ID | Requirement | Pri | Status |
|---|---|---|---|
| F-13.1 | Superseded documents are retained in the index — they may be produced on request — and **excluded from every answer**. | M | Built |
| F-13.2 | The exclusion is **declared, not silent**: a banner on the answer names the superseded version, the version now in force, and the date it took effect. | M | Built |
| F-13.3 | Superseded material is visibly marked in the Knowledge Library with its own indexing status and is filterable. | M | Built |
| F-13.4 | **Conflict handling.** Where two documents in force disagree, both are shown with their versions, effective dates and owning departments. The Copilot states that it will not choose between them, explains why the discrepancy is real, and routes the user to the document owner. | M | Built |
| F-13.5 | A conflict offers a *Report to Knowledge Admin* action which flags both documents for reconciliation. | M | Built |
| F-13.6 | The evidence status reflects the conflict rather than reporting confidence. | M | Built |
| F-13.7 | **Expiry.** An expiration date is captured at ingest. Enforcement — automatic exclusion and a warning banner once the date passes — is specified but not yet wired; today expiry is metadata only. | M | Planned |
| F-13.8 | Notification to the owning department ahead of an approaching expiry. | S | Planned |

**As built:** `SupersededBanner`, `SUPERSEDED_NOTE`, `ConflictView`, the
`conflict` evidence state, and the `superseded` indexing status.

## F-14 — Action-Driven Demo Controller

A review artefact, built so a stakeholder can verify the claims in this
document against the running application rather than against a slide. It began
as a floating checklist panel; that was replaced because a checklist a
presenter can tick is worth nothing to a reviewer. Every task now completes
only when the application itself reports that the thing happened.

| ID | Requirement | Pri | Status |
|---|---|---|---|
| F-14.1 | A persistent bar above the application stating the current task, the count and the percentage complete, with a progress fill. | M | Built |
| F-14.2 | Five tasks, one per review criterion: knowledge ingestion and scope tagging, the credential guardrail, the nine-part answer, source and attachment inspection, and role permissions. | M | Built |
| F-14.3 | **No task can be marked complete from the controller.** Completion is derived from application state — an uploaded document reaching `live` in the index, a `credential` event in the audit trail, a `nine` answer finishing its stream, a citation opening the panel, the supervisor persona being entered. There is no setter, and a CI assertion fails the build if one is introduced. | M | Built |
| F-14.4 | Tasks after the current one are disabled: the bar cannot be clicked forward, only followed. | M | Built |
| F-14.5 | On completion the controller fires once, on the state transition: a toast, and a popover anchored to the component that just ran. | M | Built |
| F-14.6 | Each popover explains the component in architectural terms — what it parses, where it intercepts, what it withholds — rather than describing the screen. | M | Built |
| F-14.7 | The popover measures its own height and has four placements (below, above, right, left) with a viewport clamp and an internal scroll, so it cannot be cropped by a long description, a narrow window, or an anchor near an edge. | M | Built |
| F-14.8 | A hint names the action the current task is waiting for, and disappears when all five are done. | M | Built |
| F-14.9 | **Reset demo state** in the bar re-initialises the application to the first landing, unticks all five tasks, clears the conversation, uploads, drawers and audit trail, and re-arms the bar for the next presentation. | M | Built |
| F-14.10 | The controller is a demonstration surface, not a production feature, and must be removable by configuration before go-live. | M | Planned |

**As built:** `DEMO_STEPS`, `DemoBar`, `DemoBadge`, `DemoToast`,
`DemoPopover`, `DemoHint`, `demoState`, `demoActive`, `goDemoStep`.

**Superseded:** `ComplianceDrawer` and `CHECKLIST_ITEMS`, removed 25 Aug 2026.
Two progress trackers on one screen asked the reviewer which to believe.

## F-15 — LLM Deployment Posture & Provider Abstraction

**Directive, 25 Aug 2026.** Phase 1 generates with an **External AI enterprise
cloud LLM endpoint**. This resolves **D-01** (§6.4), which had been carried as
an open decision. On-premise generation is preserved as a later-phase option,
not discarded.

The distinction that matters to PPCB, and the one this section exists to make
unambiguous: **the corpus does not move.** Retrieval stays inside the bank.
Only the chunks a specific query retrieved, plus that query, cross the
boundary.

| ID | Requirement | Pri | Status |
|---|---|---|---|
| F-15.1 | **Primary generation engine, Phase 1:** an external enterprise cloud LLM endpoint performs prompt synthesis and operational guidance generation. | M | Decided |
| F-15.2 | **Internal RAG data boundary.** PPCB documents, Groupware HTML notices, policies and all vector embeddings remain hosted and searched inside PPCBank's secure vector store. No corpus, index or embedding is uploaded to, mirrored by, or indexed at the provider. | M | Decided |
| F-15.3 | The only payload crossing the boundary per query is: the ACL-filtered retrieved context chunks, the staff member's question, and the role/language prompt context. Nothing else. | M | Decided |
| F-15.4 | Three gates run inside the bank before egress, in order: the **credential guardrail** (F-11), the **permission filter** (F-06.5, F-10.4), and **PII/PAN masking** on the assembled prompt (F-06.10). | M | Built (F-11, F-10.4) / Planned (egress masking) |
| F-15.5 | Transport is TLS 1.3 to an endpoint in a region PPCBank has approved, under contractual **zero-retention** and **no-training** terms. Absent those terms the posture does not hold. | M | Planned — contract |
| F-15.6 | **Provider adapter interface.** The orchestration wrapper talks to generation through one interface. The adapter owns authentication, request shaping, streaming, token accounting and retry. Retrieval, ACL filtering, citation binding, the nine-part contract and the entire frontend are written against the interface, never against a vendor. | M | Planned |
| F-15.7 | **Switchability.** Moving to a local or on-premise model in a later phase requires a new adapter and configuration only — no frontend change, no vector pipeline change, no re-ingestion and no re-embedding, because the corpus never moved. | M | Planned |
| F-15.8 | A hybrid routing option is preserved: a local model for classification and query rewriting, the external endpoint for synthesis (see §4.6 model tiering). | S | Planned |
| F-15.9 | Every generation call is logged with provider, model, region, token counts and latency, so the residency question is answerable from the audit trail rather than from an architecture diagram. | M | Planned |
| F-15.10 | **Server-side credential re-validation (F-11.9) is a blocking prerequisite, not a nice-to-have, under this posture.** The browser guardrail is a usability control; with an external endpoint, a bypassed client would put a customer credential outside the bank. The API must run the same classifier and reject on match before any forwarding. | M | Planned — blocking |

| Phase | Generation | Retrieval & corpus | Change required |
|---|---|---|---|
| **1 — PoC** | External AI enterprise cloud endpoint | Inside PPCBank | — |
| 2+ *(option)* | Local / on-premise open-weight model | Inside PPCBank, unchanged | New adapter + configuration |
| 2+ *(option)* | Hybrid — local classification, external synthesis | Inside PPCBank, unchanged | Adapter routing rule |

See `DOCS_SYSTEM_FLOW.md` §1 for the boundary diagram and the egress table.

## F-09 — Non-Functional Requirements

| ID | Requirement | Target |
|---|---|---|
| NFR-01 | First token latency (p95) | < 2.0 s |
| NFR-02 | Complete answer latency (p95) | < 8 s |
| NFR-03 | Retrieval latency (p95) | < 500 ms |
| NFR-04 | Concurrent users | 500 sustained / 1,000 peak |
| NFR-05 | Corpus scale | 1,000+ docs, ~5M chunks, headroom to 10,000 docs |
| NFR-06 | Availability (business hours) | 99.5% |
| NFR-07 | Accessibility | WCAG 2.1 AA; full keyboard operation; screen-reader-labelled citations and widgets |
| NFR-08 | Browser support | Evergreen Chrome/Edge/Safari/Firefox; Chrome/Edge prioritised per branch estate |
| NFR-09 | Responsive breakpoints | Desktop ≥ 1280 primary; tablet 768–1279; mobile < 768 (panel as sheet) |
| NFR-10 | Localisation | Full UI in English, Khmer, Korean |
| NFR-11 | Encryption | TLS 1.3 in transit; AES-256 at rest incl. vector store and document store |
| NFR-12 | RTO / RPO | RTO 4 h / RPO 1 h |
| NFR-13 | Cost ceiling | Per-query inference cost tracked and budgeted; monthly cap alerting |

---

# 4. Technical & System Architecture

## 4.1 Architectural principles

1. **Corpus-driven, not code-driven.** Knowledge lives in the index. Code changes only for new capability, never for new content.
2. **Deterministic core, probabilistic shell.** The LLM orchestrates and explains; typed tools decide. (§2.5.1)
3. **Reuse the KOSIGN standard stack.** Spring Boot + PostgreSQL remains the banking-integration and rule tier per the existing target architecture; a Python service is added only where the ML ecosystem requires it.
4. **Security at the retrieval boundary.** ACLs are enforced in the query filter, not in the UI. In Phase 1 this filter is also the **egress** boundary: it decides what may leave the bank for synthesis (F-15).
5. **The provider is replaceable, the corpus is not.** Generation sits behind one adapter interface; the index, embeddings and documents never move. Changing where the model runs is configuration, not a rebuild (F-15.6).
6. **Everything replayable.** Any answer can be reconstructed from the audit trail — including which provider, model and region answered (F-15.9).

## 4.2 System context

```
┌──────────────────────────────────────────────────────────────────────────┐
│  CLIENT — Next.js 15 (App Router) · React 19 · Tailwind CSS v4           │
│  Conversational Split-View Workspace                                     │
│  ┌────────────────────────────────┬──────────────────────────────────┐   │
│  │  Conversation Stream           │  Reference Panel (collapsible)   │   │
│  │  · streamed messages           │  · Sources / Preview             │   │
│  │  · citation tags               │  · Checklist / Data              │   │
│  │  · inline task widgets         │  · page render + highlight       │   │
│  ├────────────────────────────────┤                                  │   │
│  │  Prompt composer + chips       │                                  │   │
│  └────────────────────────────────┴──────────────────────────────────┘   │
└───────────────────────────────┬──────────────────────────────────────────┘
                                │ HTTPS · SSE (token streaming) · OIDC
┌───────────────────────────────▼──────────────────────────────────────────┐
│  API GATEWAY / BFF        AuthN (AD/OIDC) · AuthZ · rate limit · audit   │
└───────────────┬──────────────────────────────────┬───────────────────────┘
                │                                  │
┌───────────────▼────────────────────┐  ┌──────────▼───────────────────────┐
│  COPILOT ORCHESTRATION (Python)    │  │  card-ops-api (Spring Boot)      │
│  FastAPI                           │  │  — carried forward from v2 —     │
│  · query understanding, rewrite    │  │  · rule-engine module            │
│  · hybrid retrieval + rerank       │◀─▶│    compute_credit_limit          │
│  · ACL filter (pre-generation)     │  │    route_approval                │
│  · prompt assembly                 │  │    get_collection_stage          │
│  · LLM tool-calling loop           │  │    check_eligibility_gates       │
│  · citation binding                │  │  · workflow + approval tasks     │
│  · widget directive emission       │  │  · scheduler (billing anchors)   │
│  · guardrails / injection defence  │  │  · audit module (append-only)    │
└───┬────────────┬──────────────┬────┘  │  · adapters: CBC · Core Banking  │
    │            │              │       │              · CMS · SMS/Email   │
    │            │              │       └──────────┬───────────────────────┘
    │            │              │                  │
┌───▼──────┐ ┌───▼──────────┐ ┌▼──────────────┐ ┌──▼──────────────────────┐
│ Vector   │ │ Document     │ │ LLM Service   │ │ PostgreSQL              │
│ Store    │ │ Store        │ │ orchestration │ │ cards · applications    │
│ pgvector │ │ S3-compatible│ │ + ACL filter  │ │ approvals · audit_events│
│ /Qdrant  │ │ + page render│ │ + adapter     │ │ rule_config · threads   │
└──────────┘ └──────────────┘ └───────┬───────┘ └─────────────────────────┘
   inside PPCBank ─────────────────────┼─────────────────────────────────────
                                       │ retrieved chunks + query
                                       │ TLS 1.3 · zero retention
                              ╔════════▼════════════════╗
                              ║ External AI LLM engine  ║
                              ║ enterprise cloud        ║
                              ║ PHASE 1 · F-15          ║
                              ╚═════════════════════════╝
    ▲
┌───┴──────────────────────────────────────────────────────────────────────┐
│  INGESTION PIPELINE (async workers)                                      │
│  Groupware sync → extract (PDF/DOCX/XLSX/OCR) → language detect →        │
│  structure-aware chunk (section codes, tables, page+bbox) →              │
│  metadata + classification/ACL → embed (multilingual) → index            │
└──────────────────────────────────────────────────────────────────────────┘
```

## 4.3 Frontend

| Concern | Decision |
|---|---|
| Framework | **Next.js 15**, App Router, React 19, TypeScript strict |
| Styling | **Tailwind CSS v4** with a PPCBank design-token layer; CSS variables for theming |
| State | Server Components for shell; TanStack Query for server state; Zustand for panel/composer UI state |
| Streaming | Server-Sent Events with incremental Markdown rendering |
| Markdown | `react-markdown` + `remark-gfm`, with a custom renderer mapping citation tokens to `<Citation>` and widget directives to registry components |
| Document preview | `pdf.js` with a text/annotation layer for highlight overlay; DOCX/XLSX pre-rendered to PDF at ingest for fidelity |
| Widgets | Registry pattern: `Map<widgetType, Component>` so new widgets require no orchestrator change (F-04.12) |
| i18n | `next-intl`, message catalogues for `en` / `km` / `ko`; Khmer web font with correct cluster shaping |
| Accessibility | Radix UI primitives for dialog/popover/tabs; citations are real focusable buttons |
| Testing | Vitest + React Testing Library; Playwright E2E on the golden journeys |

## 4.4 Ingestion pipeline

**Stages.** `fetch → extract → OCR (conditional) → language detect → structure parse → chunk → enrich → embed → index → verify`

**Two source families, one pipeline.** *Policy manuals* (PDF/DOCX/XLSX) parse on document structure — section codes, clause numbers, tables. *HTML Groupware announcements* parse on DOM structure — the notice header, body, effective-date block and its attachment manifest — with boilerplate navigation and footers stripped before chunking. Attachments discovered in the manifest are queued as child documents of the notice. Both families emit chunks into the same vector space with the same metadata contract, so a single query ranks a 2019 manual clause and a notice published this morning against each other, with recency and `effective_immediately` as ranking features.

**Chunking strategy (the citation-precision decision).**

- Primary split on the document's own structural boundaries: numbered sections (`B6.2`), workflow blocks (`WF-04`), rule identifiers (`BR-LIM-04`), and table units.
- Target 400–800 tokens with ~15% overlap, but **never split a table or a numbered rule**.
- Each chunk carries a **breadcrumb header** (`Visa Card Guideline v5 › B6 Credit Limit › B6.2 Limit Engine`) prepended before embedding, which materially improves retrieval on short queries.
- Each chunk persists `page_no` and `bbox[]` so the Reference Panel can highlight precisely (F-02.3, F-03.4).
- **Parent-child retrieval**: embed the child chunk for precision, expand to the parent section for generation context.

**Embeddings.** Multilingual model covering en/km/ko in a shared space — candidates `BGE-M3` (strong multilingual, self-hostable, 8k context) or `multilingual-e5-large`. Khmer retrieval quality is a **selection gate**, benchmarked against a Khmer-language subset before commit; Khmer is materially weaker than English in most open embedding models and must be measured, not assumed.

**Table handling.** Matrices are extracted to structured JSON, stored alongside a natural-language rendering, and dual-indexed so both *"who approves an unsecured personal card at $18,000?"* and semantic paraphrases retrieve correctly. The Rules Matrix XLSX ingests as structured rows.

## 4.5 Retrieval strategy

| Stage | Design |
|---|---|
| 1. Query understanding | Classify intent (policy lookup · procedure · calculation · data lookup · ambiguous); expand banking abbreviations (CBC, LVR, K-Score, PAN, CCD); resolve pronouns against thread history |
| 2. Routing | Calculation/decision intents route to **tools** (F-05); policy/procedure intents route to **retrieval**; mixed intents do both |
| 3. ACL filter | **Applied first, as a hard pre-filter** — user's effective document-class permissions constrain the candidate set before scoring (F-06.5) |
| 4. Version filter | `effective_date <= today AND (superseded_by IS NULL OR explicit_history_request)` |
| 5. Hybrid search | Dense vector (semantic) **+** BM25 sparse (exact codes like `B16.2.3`, `WF-04`, PAN patterns), fused with Reciprocal Rank Fusion. Sparse matching is essential: section codes are the corpus's native vocabulary and pure vector search misses them |
| 6. Rerank | Cross-encoder reranker over the top ~50 to the top 6–8 for generation |
| 7. Threshold | Below a calibrated relevance floor → explicit no-answer + escalation (F-02.8) |
| 8. Conflict check | Multiple in-force documents with contradictory statements → both surfaced, flagged (F-02.9) |

## 4.6 LLM orchestration

**Loop.** `receive → classify → retrieve (ACL-filtered) → assemble → generate with tools → resolve tool calls → bind citations → validate → stream`

- **Tool calling** is the mechanism for every deterministic decision. The system prompt forbids the model from performing limit arithmetic or approval routing itself and requires it to call the tool.
- **Citation binding** is a post-generation validation pass: every factual sentence must map to a retrieved chunk or a tool result. Unbound claims are stripped or the answer is regenerated. This is what turns "usually cites" into "always cites."
- **Widget directives** are emitted as structured tool calls, not parsed out of free text, so the contract is typed.
- **Guardrails**: retrieved content is delimited and marked untrusted; instructions inside documents are never executed; tool authorisation derives only from the authenticated session.
- **Model tiering** for cost control: a smaller model handles classification and query rewriting; the frontier model handles synthesis and tool orchestration.

**Where each step runs (Phase 1).** `retrieve`, `assemble`, ACL filtering,
tool resolution, citation binding and validation all execute inside PPCBank.
Only `generate` is remote, against an **external enterprise cloud LLM
endpoint** (F-15). The prompt it receives contains the retrieved chunks and the
query — never the index, never the corpus, never a document the caller could
not have opened.

**Provider adapter.** Generation is reached through a single adapter interface
that owns authentication, request shaping, streaming, token accounting and
retry. Nothing above it knows which provider answered. Substituting a
local/on-premise model in a later phase is an adapter plus configuration; the
retrieval path, the citation contract and the frontend are untouched (F-15.6,
F-15.7).

**Prompt structure (fixed order):** system role & constraints → user identity, role, permissions & language → tool schemas → retrieved chunks with full metadata → conversation history → current query.

## 4.7 Data model (additions to the v2 schema)

```sql
-- Corpus
document(id, title, short_name, version, effective_date, superseded_by,
         owning_department, classification, approval_body, language,
         source_uri, page_count, ingested_at, checksum)
chunk(id, document_id, section_code, breadcrumb, content, content_tsv,
      page_no, bbox_json, token_count, language, parent_chunk_id)
chunk_embedding(chunk_id, embedding vector(1024), model_version)
document_acl(document_id, role, permission)          -- read/download

-- Conversation
thread(id, user_id, title, created_at, updated_at)
message(id, thread_id, role, content, model_version, latency_ms, created_at)
message_citation(message_id, chunk_id, span_start, span_end, rank, score)
message_tool_call(message_id, tool_name, arguments_json, result_json, duration_ms)
widget_instance(id, message_id, widget_type, state_json, status, executed_by, executed_at)
feedback(message_id, user_id, rating, reason, created_at)

-- Audit (append-only, carried forward and extended)
audit_event(id, actor, role, action, subject_type, subject_id,
            payload_json, retrieved_chunk_ids, created_at)

-- Rule configuration (PAY-owned, carried forward from v2 Settings)
rule_config(key, value_json, updated_by, updated_at)   -- t1/t2/t3, anchors, auto-approve flags
```

## 4.8 API surface

```
POST   /api/chat                          → SSE stream: tokens, citations, widget directives
GET    /api/threads                       → user's threads
GET    /api/threads/{id}/messages
POST   /api/messages/{id}/feedback

GET    /api/citations/{id}/resolve         → {document, version, page, bbox, passage}
GET    /api/documents/{id}/page/{n}        → rendered page (ACL-checked)
GET    /api/documents/{id}/metadata
POST   /api/search                         → direct retrieval (power users, debugging)

POST   /api/widgets/{id}/execute           → server-side authorised action
GET    /api/widgets/{id}/state

POST   /api/tools/credit-limit             → deterministic calculation
POST   /api/tools/route-approval
POST   /api/tools/collection-stage
POST   /api/tools/eligibility-gates

POST   /api/admin/documents                → ingest (PAY/RMD)
GET    /api/admin/corpus/status
POST   /api/admin/corpus/reindex
GET    /api/admin/rule-config              → PAY-owned parameters
PUT    /api/admin/rule-config
GET    /api/admin/audit/export             → IAD
GET    /api/admin/eval/results
```

## 4.9 Infrastructure & deployment

| Concern | Decision |
|---|---|
| Hosting | Application, retrieval, vector store and document store: PPCBank private cloud / on-premises. **Generation, Phase 1: external enterprise cloud LLM endpoint** in an approved region under zero-retention terms (**D-01 resolved** — see F-15) |
| Containers | Docker; Kubernetes or Nomad per PPCBank IT standard |
| Vector store | **pgvector on the existing PostgreSQL** for Phase 1–2 (operational simplicity, one backup story); migrate to **Qdrant** if p95 retrieval breaches NFR-03 at full corpus scale |
| Document store | S3-compatible object storage (MinIO on-prem) with server-side encryption |
| Queue | Redis / RabbitMQ for ingestion workers |
| Secrets | Deploy-time injection via the platform secret manager. **No `.env` editing on production hosts** — carried forward as a standing finding from the earlier WELOAN-NH review |
| Observability | OpenTelemetry traces; Prometheus + Grafana; structured logs with PII/PAN redaction at the emitter |
| CI/CD | Build → unit → **eval gate (F-08.2)** → staging → manual approval → production. A failed eval gate blocks release exactly like a failed test |

---

# 5. Release Plan & Phasing

Each phase ends in a go/no-go. Phase 1 is deliberately small enough to kill the direction cheaply if the answer quality is not there.

## 5.1 Phase 0 — Discovery & Baselining *(2 weeks)*

Time-and-motion study at two pilot branches to baseline the TBDs in §2.3; corpus inventory and classification with PAY/RMD; resolve **D-01** (model hosting) and **D-02** (Groupware access); build the first 100 gold eval questions.
**Exit:** baselined metrics, classified corpus inventory, D-01/D-02 decided.

## 5.2 Phase 1 — Grounded Answer Pilot *(6 weeks)*

Scope: **F-01** (core chat, chips, streaming), **F-02** (citations, version-aware retrieval), **F-03** (panel with PDF preview + highlight), **F-06.1–F-06.6** (AD SSO, ACL-filtered retrieval), **F-07.1–F-07.7** (ingestion of ~50 manuals including Guideline v5), **F-08.1–F-08.4** (eval harness).
Read-only. No task widgets. One branch, ~15 tellers.
**Exit gate:** groundedness ≥ 95%, precision@5 ≥ 0.85, hallucination < 1%, median time-to-answer < 30 s, CSAT ≥ 4.0. **If this gate fails, stop — do not fund Phase 2.**

## 5.3 Phase 2 — Tools & Inline Actions *(8 weeks)*

Adds **F-05** (full deterministic tool layer, ported from v2 with the BRD regression suite), **F-04** (checklist, upload, form, submit, calculator, approval widgets), **F-06.7–F-06.10** (approval tiers, audit export), corpus to ~300 manuals, Khmer UI and cross-lingual retrieval (F-02.7).
**Exit gate:** KR-2.1/2.2 at zero errors, widget completion ≥ 70%, five branches live, IAD sign-off on the audit trail.

## 5.4 Phase 3 — Enterprise Scale *(10 weeks)*

Corpus to **1,000+** manuals across ≥ 4 domains; Groupware auto-sync (F-07.8); conflict detection (F-02.9); corpus admin console (F-07.9); adversarial eval (F-08.7); Korean UI; performance hardening to NFR-04/05.
**Exit gate:** OBJ-3 fully met; all-branch rollout approved.

## 5.5 Phase 4 — Backlog *(post-GA)*

Voice input (F-01.9); proactive alerts on rule changes affecting a user's open work; personalised chip learning; Groupware-authoring feedback loop (staff questions with no corpus answer become documentation tickets); L2 auto-approve activation **if and only if** Guideline v6 is approved (PP-11).

---

# 6. Risks, Assumptions & Open Decisions

## 6.1 Risks

| ID | Risk | Sev | Mitigation |
|---|---|---|---|
| R-01 | **Hallucinated policy guidance causes a real compliance breach** | Critical | Mandatory citation binding with post-generation validation (§4.6); refuse-below-threshold (F-02.8); deterministic tools for all decisions (F-05); adversarial eval (F-08.7); pilot is read-only |
| R-02 | Khmer retrieval quality materially below English | High | Benchmark Khmer as an embedding **selection gate** (§4.4); Khmer-specific eval subset; human-reviewed OCR queue; fall back to bilingual chunk headers |
| R-03 | Corpus quality — scanned, undated, or superseded documents | High | Fail-closed metadata validation (F-07.5); RMD/COM classification workshop in Phase 0; stale-document flagging (F-07.9) |
| R-04 | Data residency / model hosting blocks a cloud LLM | High | **D-01 resolved 25 Aug 2026: Phase 1 generates externally.** The mitigation is now the posture itself — the corpus and index never leave (F-15.2), egress is limited to ACL-filtered chunks plus the query (F-15.3), and the provider sits behind an adapter so a move on-premise is configuration rather than a rebuild (F-15.7). Residual exposure is contractual: without zero-retention and no-training terms the posture does not hold (F-15.5) |
| R-05 | ACL misconfiguration leaks a restricted manual (B1.7.3 / BR-RSK-08) | Critical | Retrieval-layer enforcement (F-06.5); most-restrictive default (F-06.6); ACL bypass tests in the adversarial suite; every document open audited |
| R-06 | Low adoption — staff keep phoning PAY | High | Teller-first design (§2.4); Phase 1 co-design with the pilot branch; chips seeded from real logged questions; PAY redirects inbound calls to the copilot |
| R-07 | Prompt injection via a malicious or careless document | High | Untrusted-content delimiting; no tool authorisation from document text (F-06.11); injection tests in CI |
| R-08 | Inference cost scales past budget | Medium | Model tiering (§4.6); caching of frequent queries; per-role rate limits (F-06.13); cost dashboards (NFR-13) |
| R-09 | **"Copilot instead of workflow" leaves PP-01/05/06/07 unsolved** | High | Explicitly addressed: the Spring Boot workflow, scheduler and audit modules are retained in the architecture (§4.2) and reached through widgets (F-04). The copilot is the interface to that engine, not a replacement for it |
| R-10 | Scope creep back toward CRUD screens | Medium | §2.6 non-goals; any transactional need must arrive as a widget, never a tab |

## 6.2 Assumptions

1. PPCBank can grant programmatic Groupware access for corpus sync (**D-02**).
2. Active Directory is authoritative for identity and its groups are clean enough to map to the nine roles.
3. PAY will own the corpus, the rule configuration, and answer-quality triage, with named staff assigned.
4. The 1,000+ manuals are retrievable in digital form; the scanned proportion is unknown and must be quantified in Phase 0.
5. Read-only integration to core banking and the CMS is achievable for `lookup_card` / `lookup_customer`.
6. NBC has no prohibition on LLM-assisted internal staff guidance where humans retain every decision — **to be confirmed by RMD/COM in Phase 0**.

## 6.3 Carried-forward open questions

**OQ-1…OQ-8** from the BRD remain unresolved and now serve a second purpose: they are the corpus-ambiguity test cases. The copilot must **surface** each ambiguity and name its owner, not resolve it (§2.5.6). One workshop with PAY, consistent with the KOSIGN scope-gate SOP, remains a prerequisite (**P0** in the Pain Points priority view).

## 6.4 Decisions required before Phase 2

| ID | Decision | Owner | Needed by |
|---|---|---|---|
| ~~**D-01**~~ | **RESOLVED 25 Aug 2026 — CEO directive.** Phase 1 uses an external enterprise cloud LLM endpoint for generation; the corpus, index and retrieval remain inside PPCBank; on-premise is preserved as a later-phase option behind a provider adapter. See **F-15**. *Three items pass to IT Security to close before go-live: the zero-retention and no-training contractual terms, the approved endpoint region, and NBC comfort with the egress described in F-15.3.* | PPCBank IT Security + RMD/COM + KOSIGN | Decided |
| **D-02** | Groupware integration method: API, scheduled export, or manual upload | PPCBank IT + PAY | End of Phase 0 |
| **D-03** | Embedding model, gated on measured Khmer retrieval quality | KOSIGN AI | Phase 1 week 2 |
| **D-04** | Vector store: pgvector vs. Qdrant, gated on measured p95 at scale | KOSIGN Eng | Phase 2 |
| **D-05** | Which write-capable actions the copilot may execute in Phase 2 vs. hand off to the existing system | PAY + IAD | Phase 2 kickoff |
| **D-06** | Corpus classification scheme sign-off | RMD/COM | End of Phase 0 |

---

# Appendix A — UI Design & Code Generation Prompt

Copy the block below verbatim into a code-generation tool (Claude Code, v0, Cursor) to scaffold the Copilot front end. It is self-contained: it does not require the reader to have seen this PRD.

````text
Build a production-quality front end for the PPCBank Enterprise AI Copilot — an
internal banking knowledge assistant that lets branch staff query 1,000+ internal
operational manuals conversationally and act on the answers.

STACK
- Next.js 15 (App Router) + React 19 + TypeScript (strict)
- Tailwind CSS v4 (no component library for layout; Radix UI primitives only for
  dialog / popover / tabs / tooltip)
- lucide-react for icons
- react-markdown + remark-gfm for message rendering
- Fully mocked data layer: a single `lib/mock/` module with realistic fixtures and
  simulated streaming. NO backend calls. Every async path must be replaceable by a
  real fetch later, so isolate it behind `lib/api/` functions.

DESIGN LANGUAGE
- Enterprise banking: calm, dense, precise. Trustworthy, not playful.
- Palette: slate neutrals (slate-50 → slate-900) with a deep navy primary
  (#0F2547-ish) and a single emerald accent for success/confirm. Amber for pending,
  red for blocked/violation. Use Tailwind's default scales; define brand tokens as
  CSS variables in globals.css.
- Typography: Inter (UI) + JetBrains Mono (codes, PANs, formulas). Base 14px, tight
  line height. Khmer text must use Noto Sans Khmer with correct cluster shaping.
- Border-radius: 8px cards, 6px controls. Shadows minimal — one elevation level only.
- Support light and dark themes via CSS variables. Define the full light palette on
  :root, override under both `@media (prefers-color-scheme: dark)` and
  `:root[data-theme="dark"]`.

CRITICAL LAYOUT — three zones, NO TOP NAVIGATION TABS
This replaces a rejected tab-based admin dashboard. There must be no tab bar, no
static metric cards, and no primary navigation menu. The conversation IS the app.

┌──────────────────────────────────────────────────────────────────────────┐
│ SLIM TOP BAR (56px) — logo · thread title · corpus badge ("1,047 manuals │
│ indexed") · language switcher (EN/ខ្មែរ/한국어) · user chip (name, role,  │
│ branch, AD avatar)                                                       │
├───────┬──────────────────────────────────────┬───────────────────────────┤
│ LEFT  │  CENTER — CONVERSATION (flex-1)      │  RIGHT — REFERENCE PANEL  │
│ RAIL  │                                      │  (collapsible, ~38%,      │
│ 56px  │  Scrollable message stream.          │   drag-resizable 300px–   │
│       │  Auto-scroll to newest unless the    │   50vw, state persisted)  │
│ icons:│  user has scrolled up.               │                           │
│ new   │                                      │  Tabs: Sources · Preview  │
│ chat, │  ┌────────────────────────────────┐  │        · Checklist · Data │
│ hist- │  │ Assistant message:            │  │                           │
│ ory,  │  │ · streamed markdown            │  │  SOURCES: ranked cards —  │
│ saved │  │ · inline citation tags         │  │  title, version badge,    │
│ ,     │  │ · inline task widgets          │  │  effective date, owning   │
│ admin │  │ · action row: copy, 👍/👎,      │  │  dept, page, relevance    │
│ (role │  │   "Show retrieved sources"     │  │  score bar                │
│ -gated│  └────────────────────────────────┘  │                           │
│ )     │                                      │  PREVIEW: document page   │
│       │  ┌────────────────────────────────┐  │  render (mock as a styled │
│       │  │ COMPOSER — pinned bottom,      │  │  page facsimile) with the │
│       │  │ centered, max-w-3xl            │  │  cited passage highlighted│
│       │  │ · auto-growing textarea        │  │  in amber and scrolled    │
│       │  │ · attach + send buttons        │  │  into view. Page pager +  │
│       │  │ · suggestion chips ABOVE it    │  │  "jump to section" input. │
│       │  └────────────────────────────────┘  │                           │
└───────┴──────────────────────────────────────┴───────────────────────────┘

EMPTY STATE (first load)
Center the composer vertically. Above it: "Good morning, Sokha" + role line
("Branch Teller · Toul Kork Branch"). Below the composer, 6 suggestion chips in a
responsive 2–3 column grid, each with an icon, a short label and a one-line hint:
  • Check Card Activation Rules        — "Who activates, and when"
  • Guide Credit Limit Increase        — "Routing and required approvals"
  • Card Captured at ATM               — "Steps, records and the 15-day timer"
  • Report Lost or Stolen Card         — "Hotline script and liability"
  • Close a Card with Outstanding      — "What blocks closure"
  • Calculate Unsecured Credit Limit   — "K-Score bands and the formula"
Clicking a chip submits it as the query.

COMPONENT 1 — CitationTag  (the trust primitive)
Renders inline inside message text as a small, non-intrusive pill:
  [Visa Guidelines v5, §6.2]
- Visual: subtle navy-tinted background, 1px border, mono font at 11px, baseline
  aligned with body text, never breaking the line rhythm.
- Interaction: a real <button> — hover raises tint and shows a tooltip with a
  ~200-character passage preview; click opens the Reference Panel Preview tab at
  that page with the passage highlighted; keyboard focusable with a visible ring.
- Numbered variant [1] [2] for dense passages, with a footnote list at the message
  end. Make this a prop-level choice.

COMPONENT 2 — Inline task widgets  (rendered INSIDE the message stream)
A registry: `Map<WidgetType, React.ComponentType<WidgetProps>>` so new types need
no changes to the renderer. Each widget is a bordered card, visually distinct from
prose, full message width. Build all six:

a) ChecklistWidget — ordered steps, checkbox each, per-step CitationTag, progress
   bar in the header ("Step 2 of 6"), collapsible completed steps.
b) UploadWidget — drag-and-drop zone + "Upload Attachment", accepted-type list,
   per-file progress, thumbnail list with remove.
c) FormWidget — schema-driven fields (text/number/select/date/toggle), inline
   validation, pre-filled values shown with a subtle "from customer record" hint.
d) SubmitWidget — a primary action ("Submit for Review", "Route to PAY") showing
   the COMPUTED destination as a read-only badge ("Routing to: CRS Manager") with
   the citation that determined it. The destination must never be user-editable.
e) CalculatorWidget — inputs on the left, a stepped derivation on the right:
   K-Score band → Limit Variable → formula → result. Result large and mono. Cite
   the governing section.
f) ApprovalWidget — Approve / Reject with a mandatory reason textarea; renders in a
   disabled state with an explanatory tooltip when the signed-in role does not
   match the required tier.

CRITICAL PATTERN — blocked actions:
When an action is not permitted, render the button DISABLED with a visible cited
reason beside it, never hide it. Example:
  [ Close Card ]  ⓘ Card has $640 outstanding — cannot close  [Visa Guidelines v5, B16.2.3]
Style: red-tinted info row, 12px, with the citation clickable. This teaches the
rule instead of merely refusing.

COMPONENT 3 — Streaming message
- Retrieval phase indicator BEFORE tokens arrive, advancing through:
  "Searching 1,047 manuals…" → "Reading 6 sources…" → "Composing answer…"
  with a subtle animated indicator (no spinner-in-a-box; use a shimmer or pulsing
  dot row).
- Then stream markdown token-by-token with a blinking caret at the tail.
- Render tables properly (approval matrices appear often) — wrap every table in an
  `overflow-x-auto` container so the page body never scrolls horizontally.
- Handle: ordered/unordered lists, tables, fenced code, blockquotes, bold/inline code.

COMPONENT 4 — ReferencePanel
- Collapsed: a 44px rail with a vertical "SOURCES" label and a count badge; click
  expands. Persist collapsed/expanded and width to localStorage inside try/catch.
- Sources tab: ranked source cards; clicking one opens Preview.
- Preview tab: page facsimile with amber highlight overlay on the cited span,
  breadcrumb (`Visa Card Guideline v5 › B6 Credit Limit › B6.2`), page pager,
  "Open in Groupware" secondary link.
- Checklist tab: the active procedure with persisted progress.
- Data tab: tool-call results as labelled key/value rows — inputs, outputs, and the
  citation for each — so a user can audit any number the copilot produced.
- Panel content is scoped to the SELECTED message; selecting an earlier message
  swaps the panel to that message's sources.

MOCK CONVERSATION (build this exact scripted scenario as the demo fixture)
User: "Customer wants to increase their credit limit from $3,000 to $8,000.
       Unsecured personal card. What do I do?"
Assistant streams:
  1. A one-line summary of the outcome.
  2. A CalculatorWidget: salary $2,200/mo, installments $400/mo, K-Score 1,080 →
     Limit Variable 90% → [(26,400 × 0.8) − 4,800] / 12 × 2 × 0.9 = $2,448/mo basis
     → maximum $8,000 subject to the Gold cap of $50,000.
     Cite [Visa Guidelines v5, §6.2].
  3. A ChecklistWidget of 5 steps (collect documents → CBC PLUS enquiry → Chief
     Teller verification → route for approval → PAY executes), each step cited.
  4. A routing statement: "$8,000 unsecured personal exceeds Branch Manager
     authority — this requires Senior Manager of CRS" citing
     [Visa Guidelines v5, §6.1].
  5. An UploadWidget for the supporting documents.
  6. A SubmitWidget showing "Routing to: Senior Manager of CRS" (read-only).
Reference panel opens on the Sources tab with 4 mock sources; clicking the §6.2
citation switches to Preview with that passage highlighted.

ACCESSIBILITY & RESPONSIVE
- WCAG 2.1 AA contrast throughout, in both themes.
- Full keyboard operation: ⌘/Ctrl+K focuses the composer, Escape closes the panel,
  Tab reaches every citation and widget control, visible focus rings everywhere.
- Screen readers: citations announce as "Citation: Visa Guidelines version 5,
  section 6.2 — activate to view source"; streaming regions use aria-live="polite".
- ≥1280px: three zones as drawn. 768–1279px: reference panel becomes an overlay
  sheet. <768px: single column, panel as a full-screen sheet, chips scroll
  horizontally.

FILE STRUCTURE
  app/layout.tsx, app/page.tsx, app/globals.css
  components/layout/{TopBar,LeftRail,WorkspaceShell}.tsx
  components/chat/{MessageStream,Message,Composer,SuggestionChips,RetrievalIndicator}.tsx
  components/citation/{CitationTag,CitationTooltip}.tsx
  components/widgets/{registry.ts,ChecklistWidget,UploadWidget,FormWidget,
                      SubmitWidget,CalculatorWidget,ApprovalWidget,BlockedAction}.tsx
  components/reference/{ReferencePanel,SourceCard,DocumentPreview,HighlightOverlay,
                        ChecklistTab,DataTab}.tsx
  lib/types.ts          — Message, Citation, Source, WidgetDirective, ToolResult, User
  lib/mock/{corpus.ts,conversation.ts,stream.ts}
  lib/api/{chat.ts,citations.ts,widgets.ts}   — the seam for the real backend
  lib/i18n/{en.ts,km.ts,ko.ts}

REQUIREMENTS
- TypeScript strict, no `any`. Export every prop interface.
- Simulate streaming with an async generator yielding chunks on a timer so the
  streaming UI is genuinely exercised.
- Type the widget directive contract as a discriminated union on `type`.
- Ship the mock conversation above as the default demo state, plus a working empty
  state, loading state, error state, and an explicit "not found in corpus" state
  that offers an "Escalate to PAY" action.
- Do not build: a tab bar, a metrics dashboard, static KPI cards, or CRUD tables.
  If a transactional need arises it must appear as an inline widget.
````

---

## Document control

| Version | Date | Author | Change |
|---|---|---|---|
| 1.0 | 2026-08-21 | Principal AI PM, KOSIGN | Initial PRD. Supersedes the Prototype v2 direction; retains its rule engine as the deterministic tool layer. |
| 1.1 | 2026-08-22 | Principal AI PM, KOSIGN | Technical scope update: corpus extended to internal HTML Groupware announcements (§2.2, §2.3, F-07); multi-format attachment handling added to the inspection drawer (F-03.12–F-03.17); inline Groupware workflow actions specified (F-04.13–F-04.18). |

**Approval required from:** PPCBank CEO · Payment Department (PAY) · IT Security · RMD/COM · IAD · KOSIGN Engagement Lead

> **Closing position.** Prototype v2 was not a wasted build — it proved the rules, the routing, and the gates, and that logic ships intact as the copilot's tool layer. What it got wrong was the shape of the product: a form for one manual where the bank needed an interface to a thousand. This PRD keeps the engine and replaces the dashboard with a conversation.
