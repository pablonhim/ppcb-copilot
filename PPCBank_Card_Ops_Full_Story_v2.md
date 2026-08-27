# PPCBank Visa Card Operations — Full Story, Workflows & Deliverables Index (v2)

| | |
|---|---|
| **Rule source** | PPCBank "Visa Card Guideline" v5, effective 19/12/2025, owner: Payment Department (PAY) |
| **Prepared by** | KOSIGN — internal analysis & concept prototype |
| **Version** | v2 — adds Customer App view, Settings (rule configuration), and Roles & Permissions administration |
| **Confidentiality** | Do not distribute outside the KOSIGN–PPCB engagement (Guideline B1.7.3) |
| **Status** | Concept validated in prototype. Open Questions OQ-1…OQ-8 pending PPCB confirmation before CRS use. |

---

# PART 1 — THE FULL STORY

## 1.1 What the bank sells

PPCBank issues **Visa payment cards** — not loans. Two product families:

- **Debit cards** (Classic, Hansarang for Koreans, Virtual): the customer spends their **own account money**. No credit assessment. Plastic applies at branch; virtual cards are self-service in the Mobile App (max 5 per customer, purchase-only, fixed default limit).
- **Credit cards** (Personal Classic/Gold/Platinum, Business Gold): the bank grants a **revolving spending limit of borrowed money**. Statement on the 25th, pay by the 5th, grace to the 10th, minimum 20% (min $25). This is a credit product — CBC report, K-Score, income proof, tiered approval — but it is *not* a loan: no disbursement, no fixed term, the limit refreshes as the customer repays.

Secured credit cards take collateral (limit ≤ 100% of deposit, or LVR ≤ 70% for loan customers). Unsecured cards pass hard gates (K-Score ≥ 750, income ≥ $500/mo, ≤3 micro-loans, ≤3 CBC inquiries/30d, clean 2-year history, ≥6 months employment) and get a formula-computed limit.

## 1.2 The problem

Every rule in the guideline is precise, but every execution is manual. Requests travel as paper "official requests with attached copies" from Branch to PAY; the limit formula and K-Score bands are applied from memory; the delinquency calendar (Grace +1/+14/+30/+60/+90) is watched by hand; card suspensions ride on phone calls between Branch, PAY, and CCD; approvals are signatures in branch filing cabinets. Twelve pain points are catalogued with guideline evidence in the Pain Points document (PP-01…PP-12).

## 1.3 The answer: system decides facts, humans decide risk

The system's job is **not** to replace approvers. It is to take away the paper, the math, the routing, the calendar, and the memory work — and make the guideline impossible to violate.

| Decision | Nature | Who decides |
|---|---|---|
| Eligibility gates, limit formula (B6.2), approval routing (B5/B6) | Facts, math, rule lookup | **System** |
| Hard gates: close needs zero balance, PIN needs ACTIVE, sanctions/MCC declines | Enforcement | **System** (un-bypassable) |
| The approval itself; collateral valuation; waivers; B27 special cases | Risk & accountability | **Human**, under Delegated Authority |
| Auto-approve of zero-risk tiers (deposit-secured ≤ collateral; top K-Score grades) | Policy choice | **Config flag, owned by PAY** — off by default, requires Guideline v6 to enable in production |

Maturity path: **L0** manual (today) → **L1** system prepares/enforces + human approves (the build; no policy change needed) → **L2** per-tier auto-approve via Settings toggle (needs Executive Committee approval) → L3 full auto-decisioning (not near-term under NBC oversight).

## 1.4 The four surfaces of the system (Prototype v2)

1. **Staff back-office** — role-based tabs: Applications (wizard with live rule engine), Approvals (queue per matrix role), Card Registry (lifecycle actions with guards), Collections (B15 stage board), Dashboard (KPIs + audit trail).
2. **Customer App** (Cardholder role) — only what Guideline v5 permits: activation (B12.2), virtual card creation ≤5 (B2/B10.2), daily-limit slider **on plastic only** within max (B7 Note 3 — virtual limits fixed per Note 2), bill view with Pay Full / Pay Minimum (B14.8), and Report Lost/Stolen on plastic (B23) vs Block/Delete on virtual. **The bill stays payable while suspended** — paying restores the card.
3. **Settings** — PAY-owned rule configuration: approval-matrix thresholds (one field to change when OQ answers arrive), auto-approve toggles per tier (the L2 flag, audited), billing anchors, notification switches.
4. **Roles & Permissions administration** — a 10-permission × 8-role toggle matrix that **actually drives every button** in the app, plus user-to-role assignment. Safety rules: admin lockout guard (last "Manage settings" holder cannot be revoked), no self-escalation ("approve" permission only acts on items the amount-matrix routes to that role), every change audited.

## 1.5 Design principles proven in the prototype

- **State + reason is the unit of meaning.** "SUSPENDED" tells the system what to block; the *reason* (overdue / lost-stolen / operational) tells the customer what to do next. Message matrix per (state × reason × product type).
- **Permissions are data, not code.** RBAC lives in a matrix PAY administers; deployment is never needed to change who can do what.
- **Rules live in one function each.** `calcLimit`, `approverFor`, `stageOf` — when PPCB answers an Open Question, one line changes.
- **Every state change writes an audit event** — actor, role, action, subject, timestamp.
- **Every screen element must survive the real-world test** — no control may appear on a card type where it has no meaning (e.g., no lost/stolen on virtual cards, no "settle bill" on debit).

---

# PART 2 — ROLES & PERMISSIONS (RBAC)

## 2.1 Roles

| Role | Summary of authority |
|---|---|
| Cardholder | Self-service in Mobile App: activate, virtual cards, plastic daily-limit within max, pay bill, report lost/stolen |
| Branch Teller | Create applications, deliver/activate cards, record collection payments, terminate collateral (secured, G+90) |
| Chief Teller | Pre-gate: approves the internal online application form before processing (B2 Note 1) |
| Branch Manager | Approves credit applications and limits ≤ $3,000 |
| PAY Officer | Issues cards from System data, closes cards (guard: zero balance), executes servicing, runs renewals |
| PAY Manager / Executive | Deposit-secured > $3,000; daily-limit changes (debit/deposit); fee waivers; Platinum below min; B27 special cases |
| CRS Manager / Senior Manager | Loan-secured & unsecured limits per tier; evaluates other-bank-payroll applicants |
| Credit Committee | Unsecured personal > $20,000; all business unsecured (OQ-1) |
| CCD | Activation calls, suspend/un-suspend on PAY request, renewal notices, lost/stolen hotline (023 909 909) |
| CMD | Collections support from G+30; litigation handoff (unsecured, G+90) |
| IAD | Monthly card close & destroy witness; independent audit |
| RMD/COM | Internal sanctions list; compliance review; Groupware publication |

## 2.2 Permission matrix (default, administered in Settings)

| Permission (guideline ref) | BRANCH | BR.MGR | PAY | CRS | CRS SR | CR.COMM | CCD | CMD |
|---|---|---|---|---|---|---|---|---|
| Create applications (B2) | ✓ | – | – | – | – | – | – | – |
| Approve — own tier only (B5/B6) | – | ✓ | ✓ | ✓ | ✓ | ✓ | – | – |
| Issue cards (B2) | – | – | ✓ | – | – | – | – | – |
| Activate cards (B12) | ✓ | – | – | – | – | – | ✓ | – |
| Suspend / un-suspend (B15) | – | – | – | – | – | – | ✓ | – |
| Close cards (B16) | – | – | ✓ | – | – | – | – | – |
| Record collection payments (B15) | ✓ | – | – | – | – | – | – | – |
| Terminate collateral G+90 (B15) | ✓ | – | – | – | – | – | – | – |
| Litigation handoff G+90 (B15) | – | – | – | – | – | – | – | ✓ |
| Manage settings & permissions (A7) | – | – | ✓ | – | – | – | – | – |

Safety rules: maker–checker (no role approves and executes the same request) · admin lockout guard · approve-permission ≠ routing (no self-escalation) · full audit on every grant/revoke/reassignment.

---

# PART 3 — WORKFLOWS (Actor → Action → System → Result)

## WF-01 Card Application & Issuance (B2, B12, B13)
1. **Customer** → submits application: branch with documents (all cards) or Mobile App (virtual debit only).
2. **System** → runs eligibility gates; unsecured: K-Score < 750 hard-blocks; computes B6.2 limit `[(Income×80%) − Installments]/12 × 2 × LV`, capped by product default; secured: 100%-of-deposit or LVR ≤ 70% rule shown.
3. **Chief Teller** → approves internal form [gate]; **Branch** verifies ID and joint-account signees.
4. **System** → routes to exactly one approver: ≤$3k Branch Manager · ≤$5k CRS Manager (unsecured) · ≤$20k CRS Senior · >$20k or Business-unsecured Credit Committee · deposit-secured >$3k PAY Manager. *(If auto-approve is ON for that tier: system approves with audit record.)*
5. **Approver** → approves/rejects in own queue [gate].
6. **PAY** → issues card from System data → **ISSUED (inactive)**.
7. **Branch/Agency** → delivers with ID check + signed Pickup Record (agency mandatory in Phnom Penh unless customer opts for pickup; 2 staff for direct delivery).
8. **Cardholder** → activates via App/ATM (pickup) or **CCD** activation call (agency) → **ACTIVE**.

## WF-02 Billing & Collection (B14, B15, B11)
Statement 25th (USD) → **System** notifies Due−3 (all) → Due 5th (next business day if holiday) → Due+1 notice (unsettled) → Grace ends 10th. Then the delinquency clock:
- **G+1**: CCD suspends (reason: OVERDUE) → **SUSPENDED**; Branch follows up; overdue notice.
- **G+14**: Branch follow-up, result to PAY. **G+30**: + CMD attention. **G+60**: Branch + CMD joint.
- **G+90**: Secured → Branch terminates collateral to pay bill; Unsecured → CMD executes Debt Collection & Litigation; PAY closes card after CMD result → **CLOSED**.
- **Any stage**: payment received → balance cleared → PAY requests CCD un-suspend → **ACTIVE**. Minimum 20% (min $25); partial → 1.5%/mo on remainder; cash advance 1.7%/mo from txn date; late 5% of min (min $10).

## WF-03 Card Closing (B16)
Cardholder → requests at branch → Branch asks PAY to confirm outstanding/frozen [**gate: outstanding > 0 blocks close**] → Branch notifies CCD to suspend, informs fees, completes Cardholder Request Form (+optional survey) → PAY closes. Branch never physically collects the card.

## WF-04 Card Capture at ATM (B17, B19.2–19.3)
Branch logs Card Capture Record → calls cardholder (keeping period, replacement fee) → release only with ID + signature [gate]. No pickup in 15 working days: PPCBank card → returned to PAY → PAY+IAD destroy monthly; other bank's card → destroyed at branch with remark.

## WF-05 Pre-Active Card & Destroy (B18, B19.1)
Branch logs arrivals on Card Control Report → contacts cardholder → final follow-up ≥15 days before destroy → uncollected >2 months → returned to PAY → PAY+IAD monthly close & destroy. Re-request possible with replacement fee.

## WF-06 Renewal (B22)
Active (≥1 purchase in 3 months): PAY auto-renews 1 month before expiry, CCD calls for pickup. Inactive, account normal: CCD notifies 1 month prior + fees. Expired >3 months: **auto-CLOSED**; customer reapplies as new.

## WF-07 Lost / Stolen (B23)
Cardholder → calls CCD hotline or taps Report Lost/Stolen in App → card **BLOCKED (reason: LOST)** immediately → liability shifts to bank **only from notification timestamp** [gate]. Replacement optional: $5 debit / $10 credit; free on bank fraud notice; virtual = create new card, free.

## WF-08 Servicing: PIN / Re-Issue / Account & Limit Changes (B20, B21, B8)
Branch assists Cardholder Request Form (kept at branch, no hard copy to PAY) → **System** routes: debit & deposit-secured daily-limit changes → PAY Manager; loan-secured & unsecured → CRS approves, PAY executes [gate]. PIN re-issue [**gate: card must be ACTIVE**; if suspended → CCD activation first].

## Card Lifecycle State Machine
```
APPLIED → PENDING_APPROVAL → APPROVED → ISSUED(inactive) → ACTIVE ⇄ SUSPENDED(reason) → CLOSED
guards: close requires outstanding = 0 · suspend/un-suspend only by CCD · PIN re-issue only ACTIVE
auto: expired >3mo → CLOSED · uncollected >2mo → PAY+IAD DESTROYED · supplementary cascade-close with principal
```

---

# PART 4 — TARGET ARCHITECTURE (production direction)

**Stack:** Spring Boot (Java) + PostgreSQL · React SPA · JWT RS256 · adapters for CBC (K-Score, PLUS), core banking (accounts/collateral holds), SMS/email, CCD telephony.

**Modules:** rule-engine (limit, gates, routing — config-driven) · workflow (state machine + approval tasks) · scheduler (billing anchors, G+N jobs, renewal −1mo, expiry +3mo, capture 15wd, pre-active 2mo) · **rbac (permission matrix + users, admin-guarded)** · **config (thresholds, auto-approve flags, anchors, notifications)** · audit (append-only events) · customer-api (Mobile App backend).

**Core tables:** application · card (with `state`, `reason`, `principal_card_id` for supplementary cascade) · approval · service_request · collection_event · **role_permission** · **user_account(role)** · **config_item(versioned)** · audit_event (append-only).

**Key APIs:** `POST /applications` (gates + limit + routing) · `POST /applications/{id}/decision` (role-checked) · `POST /cards/{id}/(issue|activate|suspend|unsuspend|close|renew)` (guard-checked) · `GET /collections?stage=` · `POST /service-requests` · `GET /rules/limit-preview` (also consumable by the PPCB Banking Copilot) · `PUT /admin/permissions` + `PUT /admin/config` (settings_manage only, versioned, audited).

**Backlog:** capture/destroy module · supplementary card management · fee engine + waiver workflow · statement generation · digitized forms with e-signature · sanctions/MCC boundary confirmation with core/switch · online credit application (PP-10, Guideline v6) · Copilot read-APIs.

---

# PART 5 — DEMO SCRIPT (PPCB walkthrough)

1. **Branch** → New Application, K-Score 700 → hard block. Change to 980 → LV 80%, limit $1,440; request $4,800 → auto-routed to CRS Manager. *(Message: rules in software, not memory.)*
2. **CRS Manager** → Approvals → approve. **PAY** → Issue Card. **CCD** → Activate.
3. **Cardholder** → phone view: activate the virtual card, slide the plastic daily limit, pay the minimum on the bill, report plastic card lost — watch the reason-aware messages.
4. **Collections** → Kim Sophea at G+14, Lay Chanmony at G+90; Branch terminates collateral; PAY closes. Try closing Heng Ratanak ($640 outstanding) → blocked with reason.
5. **Settings** as PAY → flip auto-approve ON for Branch Manager tier → submit a $2,500 deposit-secured application → **AUTO_APPROVED by System, audited**. *(Message: L2 is their policy switch, not our code.)*
6. **Roles & Permissions** → revoke "Suspend" from CCD, switch to CCD → button gone. Try revoking PAY's "Manage settings" → blocked by lockout guard. *(Message: access is administered, audited, and safe.)*
7. **Dashboard** → read the audit trail of everything just done.

---

# PART 6 — DELIVERABLES INDEX (all files)

| # | File | Type | Content |
|---|---|---|---|
| 1 | `PPCBank_Visa_Card_Rules_Matrix_v5.xlsx` | Excel, 9 sheets | Product catalog, approval matrices, **working B6.2 limit calculator**, daily limits, fees, billing/collection timeline, risk controls, roles & forms |
| 2 | `PPCBank_Visa_Card_Guideline_v5_Requirements_Extraction.md` | BRD | Objective, actors, BR-LIM rules, approval matrix, 8 workflows, risk rules, **Open Questions OQ-1…OQ-8**, acceptance criteria AC-1…AC-8 |
| 3 | `PPCBank_Visa_Card_Process_Board_v5.html` | One-page board | All 8 workflows on one board: Problem → Roles → Input → Workflow → Output (prints to landscape PDF) |
| 4 | `PPCBank_Card_Ops_Prototype.jsx` | React prototype v1 | Staff back-office: applications, approvals, registry, collections, servicing |
| 5 | `PPCBank_Card_Ops_Whole_Story_Spec.md` | Spec v1 | Original system story, RBAC, state machine, architecture, demo script |
| 6 | `PPCBank_Card_Ops_Pain_Points.md` | Analysis | PP-01…PP-12 with guideline evidence, priority view P0–P4, pitch line |
| 7 | `PPCBank_Card_Ops_Prototype_v2.jsx` | React prototype v2 ★ | v1 + **Customer App view** (reason-aware, real-world-checked) + **Settings** (thresholds, auto-approve flags, anchors, notifications) + **Roles & Permissions matrix + Users** driving every button |
| 8 | `PPCBank_Card_Ops_Full_Story_v2.md` | **This document** ★ | Consolidated story, RBAC, all workflows, architecture, demo script, file index |
| — | FigJam diagrams (4, in Figma) | Diagrams | WF-01 flow · Card lifecycle state machine · WF-02 collection timeline · Debit-vs-Credit clarification flow |

★ = current versions to use for the PPCB session. Items 4–5 are superseded by 7–8 but kept for history.
