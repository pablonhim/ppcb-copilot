# PPCBank AI Copilot — Progress Report

| | |
|---|---|
| **Date** | 25 August 2026 |
| **Version** | 0.9.0 |
| **Live demo** | https://ppcbank-ai-copilot.vercel.app |
| **Prepared by** | KOSIGN |
| **Status** | Prototype — ready for stakeholder review |

> Open the link and share **that** address. It works without a login. The
> longer deployment URLs ending in `-kosign.vercel.app` require a Vercel
> account and will show a sign-in page.

---

## 1. What changed today

Today's work responded to two inputs: the **PPCB Banking Operations Copilot
mock-up requirements** document, and the directive on **LLM deployment**. Both
are now reflected in the running prototype and in the written documents.

### 1.1 A guided demo any presenter can run

The prototype now opens with a **seven-task execution flow** in the lower-right
corner. Each task states where to go, what to do, and — for the two typing
steps — the exact words to enter. One control runs it automatically if you
would rather watch than click.

| # | Task | Where |
|---|---|---|
| 1 | Document ingestion and vector indexing | Admin · Knowledge Library |
| 2 | Metadata tagging and RBAC scope | Admin · Document metadata |
| 3 | Maker-checker governance and audit | Admin · Publishing approval |
| 4 | Sensitive credential guardrail | Copilot · Question box |
| 5 | Nine-part operational response | Copilot · Response stream |
| 6 | Source citation and attachments | Copilot · Side panel |
| 7 | Multi-role escalation and RBAC switch | Sidebar · Role switcher |

Two properties matter more than the list itself:

- **A task cannot be ticked by hand.** Each one turns green only when the
  application reports the thing actually happened — a document reaching the
  index, the guardrail firing, an answer completing, a citation opening, a role
  changing. There is no way to mark the demo complete without performing it.
- **Order is enforced.** Doing task 4 before tasks 1–3 still runs the real
  control and still writes the audit entry, but the task does not tick until
  everything before it has. The sequence is the story.

A **Skip to Dashboard** button on the setup screen jumps straight past the
four-step installation for a repeat demo.

### 1.2 Knowledge governance is now a three-stage chain

Ingestion, tagging and approval are separate, visible gates rather than one
upload action:

```
Upload → Parsing → Vectorizing → Live in index      (still a Draft)
      → Tag: owner, effective date, visibility scope (becomes Pending)
      → Approve and publish                          (becomes Published)
```

A document that has not been tagged has no visibility scope, so **it cannot be
published**. Indexing alone never makes knowledge visible to a teller. An
author still cannot approve their own submission.

### 1.3 LLM deployment posture recorded — decision D-01 closed

Following the directive, **Phase 1 generates with an external enterprise cloud
LLM endpoint.** This is now written into the PRD as feature **F-15** (ten
requirements) and drawn into the architecture diagrams.

The point the documents make unambiguously:

| Never leaves PPCBank | Leaves per query, under contract |
|---|---|
| Source documents and attachments | The retrieved context chunks, permission-filtered first |
| The vector index and its embeddings | The staff member's question, after the guardrail |
| Document metadata, ownership, classification | Role and language as prompt context |
| The audit trail | *nothing else* |

Both documents previously claimed *"nothing crosses out of the bank."* That
sentence has been rewritten rather than softened — it is no longer true for
Phase 1, and an inaccurate first sentence would not survive an IT Security
review. Moving to an on-premise model in a later phase is an adapter and a
configuration change: the corpus never moves, so nothing is re-indexed.

**Three items pass to PPCB IT Security before go-live:** contractual
zero-retention and no-training terms, an approved endpoint region, and NBC
comfort with the egress described above.

### 1.4 Interface refinements

- **Response typography** benchmarked and tightened — one reading size, one
  rhythm, list numbering set in the same face as the prose it belongs to, and a
  section gap large enough that the nine sections read as nine sections.
- **Even split** between the conversation and the source panel, 50/50, with a
  smooth panel animation instead of a jump.
- **Source panel simplified** to the one thing a citation was clicked to see —
  the clause, its version, effective date and owning department. The tabs it
  used to carry are gone; the checklist now sits inside the answer.
- **Colour removed from every control.** Buttons, links and active states are
  now ink rather than a brand colour, consistent with the grayscale response
  layer.

---

## 2. Coverage against the requirements document

| Requirement | Status |
|---|---|
| Natural-language operational questions | Delivered |
| Nine mandatory answer sections | Delivered |
| Policy fact vs AI interpretation vs recommendation, visibly separate | Delivered |
| Required vs suggested actions, with the clause behind each | Delivered |
| Source citation with clause, version, effective date, owner | Delivered |
| Split-view evidence inspection | Delivered |
| Refuses to guess when no approved source exists | Delivered |
| Conflicting documents shown, not silently resolved | Delivered |
| Superseded versions excluded, and the exclusion declared | Delivered |
| Clarifying questions when context is missing | Delivered |
| Permission-aware retrieval — restricted topics refused without naming them | Delivered |
| Three roles: Staff, Supervisor, Knowledge Administrator | Delivered |
| Supervisor escalation with mandatory written rationale | Delivered |
| Knowledge administration: upload, classify, version, scope | Delivered |
| Maker-checker publishing | Delivered |
| Reported-answer triage assigned to a policy owner | Delivered |
| Security audit trail | Delivered |
| Credential interception (CEO's specific request) | Delivered |
| English / Korean interface | Delivered |
| Khmer interface | Partial — chrome translated, answer content not |
| Expiry enforcement | Specified, not built |
| Server-side credential re-validation | Specified, not built — **see §4** |

---

## 3. How this was verified

Every claim above is checked automatically. Two independent suites run on
every change:

| Suite | Assertions | What it proves |
|---|---|---|
| Static and headless | **298** | Structure, translation coverage, no colour in the response layer, component integrity across eight render permutations |
| Real browser (Chromium) | **83** | The seven-task flow driven end to end at two window sizes, with real measurements |

**Zero failures in both.** Selected browser measurements from today's run:

```
prose rhythm                24.025px = 1.55       (benchmarked target)
list numbering              15.5px, Lora          (matches the prose)
conversation / panel split  695 / 696 px          (even)
panel animation             14 distinct widths across 22 frames
citation badge ground       rgb(240, 239, 232)    (grey, not white)
nine sections rendered      9/9
```

The browser suite exists because a headless renderer has no layout engine and
cannot see a mis-positioned panel. It also screenshots each step, so the flow
can be reviewed without running it.

---

## 4. Open items, stated plainly

1. **Server-side credential re-validation is a blocking prerequisite, not a
   nice-to-have.** The guardrail currently runs in the browser. That is the
   right place for it — it stops a PIN before the network is touched — but a
   modified client could bypass it, and with an external generation endpoint
   that would put customer data outside the bank. The production API must run
   the same classifier and reject on match. Recorded as PRD F-15.10.

2. **Khmer answer content is not translated.** The interface is; the answers
   are not. A Cambodian bank will test this. We can generate the copy, but it
   should be reviewed by a native speaker before it is shown to PPCB.

3. **Expiry dates are captured but not enforced.** A document past its
   expiration date is not yet excluded from answers. Recorded as PRD F-13.7.

4. **The demo controller and the Skip button are presenter tools**, not product
   features, and must be removable by configuration before go-live.

5. **The admin console has no mobile navigation.** On a phone the section rail
   is hidden entirely. Anyone opening the link from a message on their phone
   will hit this.

---

## 5. Documents updated today

| File | What it now contains |
|---|---|
| `PPCBank_Enterprise_AI_Copilot_PRD.md` | Features F-10 … F-15 added; D-01 closed; architecture and hosting sections revised |
| `PPCBank_Copilot_PRD.html` | The same, as a designed page — 158 KB, 52 sections |
| `DOCS_SYSTEM_FLOW.md` | Six diagrams: ingestion and governance, teller query with the four security gates, supervisor escalation, the audit trail, and the Phase 1 generation boundary |
| `VERIFICATION_REPORT.md` | The eight review criteria, automated, with pass/fail per item |

---

## 6. Suggested next step

The prototype answers the *what*. The three items in §4.1–4.3 are what stand
between it and something PPCB IT Security can sign off. We would suggest
agreeing the Phase 1 department and use cases at the review meeting, so the
next build works against real documents rather than labelled samples.
