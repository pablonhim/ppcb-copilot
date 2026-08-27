# PPCBank Visa Card Operations — Pain Point Analysis

| | |
|---|---|
| **Source** | Visa Card Guideline v5 (19/12/2025) — pain points derived from the process as written |
| **Purpose** | Justify system design: what hurts today, why, and what the system fixes |
| **Prepared by** | KOSIGN · companion to Prototype, Whole Story Spec, Process Board |
| **Legend** | Impact: 🔴 Risk / 🟠 Delay / 🟡 Cost · Fix level: **L1** = system today (no policy change) · **L2** = needs Guideline v6 approval |

---

## The one-sentence problem

> Every decision rule in the guideline is precise, but every execution of it is manual — so the bank pays for precision twice: once to write the rule, and again every day to apply it by hand.

---

## Pain Points

### PP-01 — Paper round-trip for every request 🟠🟡 · Fix: L1
**Evidence:** "Branch shall officially request PAY with attached copies of supporting documents" appears in B5, B6, B8 (×3), B16, B20, B21 — every limit change, closing, re-issue, and account change.
**Pain:** Each request = form filled → hard copy filed at branch → official letter/scan to PAY → PAY processes → result back. Days of latency for minutes of work; customer waits at the counter or comes back.
**System fix:** Digital request with attached evidence, routed automatically to the right queue; status visible to branch and customer. The two rules that already waive hard copies (B20.1.2, B21.1.2) prove PPCB accepts digital routing in principle.

### PP-02 — Credit rules applied from memory 🔴 · Fix: L1
**Evidence:** B6.2 limit formula, 6-band K-Score table, and eligibility gates (salary ≥ $500, ≤3 micro-loans, ≤3 inquiries/30d, clean 2-year history, ≥6 months employment) exist only as prose.
**Pain:** A teller or analyst computes limits by hand and checks gates by reading CBC reports. Miscalculation = wrong credit exposure or wrongly rejected customer; inconsistency between branches; no proof the rule was applied.
**System fix:** Rule engine computes eligibility + limit from CBC data; result stored with inputs. Humans cannot get the math wrong because they never do the math.

### PP-03 — Approval routing depends on staff knowing the matrix 🔴🟠 · Fix: L1
**Evidence:** Five approval tiers across B5/B6/B8, different per security type — deposit vs loan vs unsecured have different tiers at the same amounts (the OQ-3 trap).
**Pain:** Requests sent to the wrong approver bounce back (delay) or worse, get approved outside authority (audit finding). The matrix's own ambiguities (OQ-1, OQ-3) show even the document is hard to read correctly.
**System fix:** `approverFor(security, segment, amount)` — routing is computed, never chosen. Wrong routing becomes impossible; approvers see only what is theirs to decide.

### PP-04 — Hard gates enforced by human memory 🔴 · Fix: L1
**Evidence:** Card with outstanding balance cannot close (B16.2.3); PIN re-issue only on ACTIVE cards (B21 Note 1); only CCD suspends/un-suspends (B15); joint-account signee checks (B2 Note 4).
**Pain:** Every gate held by memory will eventually be forgotten once. A card closed with balance = unrecoverable money; a PIN issued on a suspended card = fraud vector.
**System fix:** Gates become disabled buttons with reasons — physically un-bypassable, exactly as demonstrated in the prototype.

### PP-05 — Delinquency clock tracked by hand 🔴🟠 · Fix: L1
**Evidence:** B15 defines actions at Due−3, Due+1, Grace+1, +14, +30, +60, +90 — each with a specific actor (PAY notify, CCD suspend, Branch follow-up, CMD from +30, collateral/litigation at +90).
**Pain:** Someone at PAY must watch a calendar per delinquent card and send requests to branches manually. Missed days = aging debt, late collateral termination, inconsistent NBC-relevant collections behavior. Branch "results" return by email/letter with no consolidated view.
**System fix:** Scheduler fires stage tasks to the right actor's worklist on the right day; the collections board shows every card's stage at a glance; results are structured, not letters.

### PP-06 — Suspend/un-suspend by phone call 🟠🔴 · Fix: L1
**Evidence:** "Branch shall notify CCD to suspend the card upon received cardholder's request" (B16.1.2); "To un-suspend, PAY must send request to CCD" (B15 Note 2); CCD "suspends upon received a call from branches" (B16.3.1).
**Pain:** Card state changes ride on phone calls between three departments — no timestamp, no record of who requested, race conditions (customer pays but card stays suspended for days).
**System fix:** State transitions as system actions with actor + timestamp; un-suspend triggered automatically when balance clears (subject to PAY confirmation).

### PP-07 — No unified audit trail 🔴 · Fix: L1
**Evidence:** Approvals are signatures on forms filed at branches; IAD must "access and provide independent opinion" (B1.4.1) from paper.
**Pain:** "Who approved this $18k limit and on what basis?" requires physically retrieving a file from a branch. Waivers and B27 special cases are the highest-risk decisions and the least traceable.
**System fix:** Append-only audit event log: actor, role, action, inputs, before/after — every approval, waiver, gate override attempt. IAD audits from a screen, not an archive room.

### PP-08 — Card inventory timers on paper records 🟡🔴 · Fix: L1
**Evidence:** Card Capture Record + 15-working-day timer (B17); Card Control Report + 2-month pre-active timer (B18/B19); monthly PAY+IAD destroy batches.
**Pain:** Live plastic sits at branches governed by hand-tracked deadlines. Missed timers = uncontrolled cards (fraud/theft exposure) and messy monthly destroy reconciliation with IAD.
**System fix:** Inventory module with automatic timers, branch reminders, and a generated monthly destroy manifest for IAD sign-off.

### PP-09 — Notifications are manual batch work 🟠🟡 · Fix: L1
**Evidence:** Due−3/Due+1 notices (B14.6), renewal notice 1 month before expiry (B22), CCD activation calls (B12.3), pickup follow-ups (B18).
**Pain:** PAY/CCD staff time spent producing routine messages; missed notices directly create late payments and expired-card service gaps.
**System fix:** Automated SMS/app notifications on billing and expiry anchors; CCD worklist only for the calls that truly need a human.

### PP-10 — No customer digital channel for credit cards 🟠🟡 · Fix: **L2**
**Evidence:** Only virtual debit cards are self-service (B2); credit cards require branch visit with physical documents.
**Pain:** Customer acquisition friction; branch counter time consumed by data entry; same gap the NHFC MWL digital flow solved for loans.
**System fix (needs policy change):** Online credit card application with document upload + e-consent for CBC. Requires Guideline v6 (application/verification wording) — a proposal item, not a build item.

### PP-11 — Human approval of machine-checkable cases 🟠 · Fix: **L2**
**Evidence:** Deposit-secured cards ≤ 100% of deposit still need Branch Manager / PAY Manager approval (B5.1) although the bank carries zero credit risk.
**Pain:** Approver time spent on decisions with no judgment content; queue congestion delays the cases that DO need judgment.
**System fix (needs policy change):** Auto-approve configurable per matrix cell (start: deposit-secured ≤ collateral; candidate: unsecured ≤ $3k at K-Score grade 1–2 with sampling). Build as config flag now (L1), switch on after Executive Committee approves v6.

### PP-12 — Requirement ambiguities cause inconsistent practice 🔴 · Fix: process
**Evidence:** OQ-1…OQ-8 (BRD §10) — business-unsecured routing, merged fee cells, CRS tier differences, grace-period holiday behavior.
**Pain:** Where the document is ambiguous, branches interpret differently — the same customer can get different treatment at different branches.
**System fix:** Building the system forces one answer per ambiguity (the `approverFor` function cannot be vague). Resolving OQ-1…8 with PPCB is therefore a prerequisite AND a benefit.

---

## Priority View

| Priority | Pain Points | Why first |
|---|---|---|
| **P1 — Quick wins, no policy change** | PP-02 rule engine · PP-03 routing · PP-04 gates | Pure risk reduction, small build (the prototype already demonstrates all three), zero guideline conflict — strongest demo for go/no-go. |
| **P2 — Operational backbone** | PP-01 digital requests · PP-05 collections scheduler · PP-06 state transitions · PP-07 audit trail | The workflow engine. Biggest daily time savings; requires integration with CCD and branch operations. |
| **P3 — Housekeeping automation** | PP-08 inventory timers · PP-09 notifications | Valuable but lower risk; ride on the P2 platform. |
| **P4 — Policy proposals (v6)** | PP-10 online applications · PP-11 auto-approve band | Highest business upside, but blocked on Executive Committee approval — position as roadmap, not scope. |
| **P0 — Prerequisite** | PP-12 resolve OQ-1…8 | One workshop with PAY before any build commits — consistent with the KOSIGN scope-gate SOP. |

---

## The pitch line

> The system does not take decisions away from PPCBank's approvers — it takes the **paper, the math, the routing, the calendar, and the memory work** away from them, and makes the guideline impossible to violate. Humans keep exactly the decisions the guideline assigns them; the system does everything else.
