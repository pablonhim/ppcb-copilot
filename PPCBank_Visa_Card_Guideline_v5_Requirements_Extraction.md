# PPCBank Visa Card Guideline v5 — Requirements Extraction (BRD)

| | |
|---|---|
| **Source** | PPCBank "Visa Card Guideline" Version 5, Effective 19/12/2025, approved by Executive Committee |
| **Owner (bank side)** | Payment Department (PAY) |
| **Prepared by** | KOSIGN — analysis for system design / Banking Copilot alignment |
| **Companion file** | `PPCBank_Visa_Card_Rules_Matrix_v5.xlsx` (rules matrices + working limit calculator) |
| **Status** | Draft for internal review — Open Questions in §10 must be confirmed with PPCB before use as CRS input |

---

## 1. Objective

Convert PPCBank's Visa Card Guideline v5 into structured, system-ready requirements covering: product catalog, eligibility rules, credit-limit computation, approval workflows, daily transaction limits, fee schedule, billing/collection state machine, card lifecycle operations, and risk controls — so that any card-related system feature (core system config, Banking Copilot knowledge domain, workflow digitization) can be built and validated against a single source of truth.

## 2. Problem Statement

The guideline is a 28-page narrative policy document. Its rules are enforceable only through staff knowledge and paper forms routed Branch → PAY → CRS/CCD/CMD. This causes:

1. **Manual routing overhead** — every limit change, closing, re-issue, and account change is an "official request to PAY with attached copies of supporting documents."
2. **Rule-application risk** — the credit-limit formula, K-Score bands, and approval thresholds live in prose and can be misapplied at branch level.
3. **Untracked timelines** — the delinquency process (B15) defines precise day-offsets (+1, +14, +30, +60, +90 after grace) with actor-specific actions, tracked manually.
4. **No machine-readable rulebook** — the Copilot pilot and any workflow system need these rules as structured data, not a Word file.

## 3. User Roles (Actors)

| Role | Type | Key Authority |
|---|---|---|
| Cardholder (General Customer / Staff) | External / Internal user | Apply, activate, self-adjust daily limit in app (within max), request close/re-issue/dispute |
| Supplementary Cardholder | External user | Own-card usage only; managed by principal |
| Branch Teller / Chief Teller | Staff | Receive & verify applications; Chief Teller approves online application form before processing |
| Branch Manager | Approver | Credit card application form approval; credit limits up to $3,000 |
| Branch (as unit) | Operator | Delivery (min. 2 staff), capture handling, closing front-office, delinquency follow-up, collateral termination (secured, +90d) |
| PAY — Officer / Manager / Executive in charge | Owner + Approver | Card issuance from System data; central routing hub; Manager: deposit-secured > $3,000, daily-limit changes, fee waivers; Executive: Platinum below minimum, special cases (B27) |
| CRS — Manager / Senior Manager | Approver | Unsecured & loan-secured limits per matrix; evaluates other-bank-payroll applicants |
| Credit Committee | Approver | Unsecured personal > $20,000; unsecured business (all) |
| CCD (Call Center) | Operator | Activation calls, suspend/un-suspend, renewal notifications, lost/stolen hotline |
| CMD (Credit Management) | Operator | Collections from Grace+30d; Debt Collection & Litigation handoff |
| IAD (Internal Audit) | Control | Monthly card close & destroy with PAY; independent audit |
| RMD / COM | Control | Risk/compliance review; internal sanctions list; Groupware publication |

## 4. Product Catalog Requirements

**PRD-01 Debit Card** (Classic / Classic Hansarang / Virtual)
- Eligibility: 18+, Cambodian or foreigner. Hansarang: Korean nationals only.
- Requires ≥ 1 current/savings account (personal or joint). Virtual card registered via Mobile App; max **5 virtual cards** per customer.
- Plastic debit links up to **4 accounts** (KHR/USD); one primary account defaults for ATM/POS. Virtual card created from any current/savings account.
- Virtual card: **no cash withdrawal, no fund transfer, default limit fixed**.

**PRD-02 Secured Credit Card Personal** (Classic / Gold / Platinum)
- Collateral: current/savings/fixed/installment account, PPCBank loan, or other property.
- Deposit-secured: limit ≤ **100% of deposit**. Loan-secured: **LVR ≤ 70%**, limit from total loan principal + income.

**PRD-03 Unsecured Credit Card Personal**
- Eligibility gates (ALL must pass): income ≥ $500/month; K-Score ≥ 750; ≤ 3 micro-loans (< $5,000 each); ≤ 3 CBC inquiries in last 30 days; no write-off / 90-day arrears in last 2 years; employment ≥ 6 months.
- Limit by formula (§5).

**PRD-04 Secured Credit Card Business (Gold)** — Corporate Guarantee Letter mandatory (card type, limit, settlement account named); company account with PPCBank; personal collateral only for single-member private Ltd.

**PRD-05 Unsecured Credit Card Business (Gold)** — K-Score ≥ 750; non-PPCBank customers add 3-month bank statement; all limits → Credit Committee.

**Supplementary cards:** family only, 16+, max **4**, shared limit set by principal, auto-close with principal, none for business/debit cards.

**Default card-type limits:** Personal Classic ≤ $3,000 · Personal Gold ≤ $50,000 · Personal Platinum ≥ $3,000 (below min → Executive PAY approval) · Business Gold ≤ $50,000.

## 5. Business Rules — Credit Limit Engine (B6.2)

```
BR-LIM-01  Credit Limit = [(Total Annual Income × 80%) − Total Annual Installment] / 12 × 2 × Limit Variable
BR-LIM-02  Total Annual Income = Monthly Salary × 12
BR-LIM-03  Total Annual Installment = Σ monthly loan principal payments incl. PPCBank (source: CBC PLUS enquiry)
BR-LIM-04  Limit Variable by K-Score band:
           1,201–1,400 → 100% | 1,021–1,200 → 90% | 951–1,020 → 80%
           851–950 → 70%      | 801–850 → 60%     | 750–800 → 50%
BR-LIM-05  No K-Score OR PPCBank payroll customer → Limit Variable = 80%
BR-LIM-06  K-Score < 750 → ineligible for unsecured card
BR-LIM-07  Result capped by card-type default limit (§4) and subject to approval matrix (§6)
BR-LIM-08  Limit may be re-reviewed if deemed necessary
```

Worked example: salary $1,500, installments $300/mo, K-Score 980 → variable 80% → [(18,000 × 0.8) − 3,600] / 12 × 2 × 0.8 = **$1,440**. (Live calculator in companion xlsx.)

## 6. Approval Authority Matrix (RBAC + Workflow)

### 6.1 Credit limit approval

| Product / Security | ≤ $3,000 | ≤ $5,000 | ≤ $20,000 | > $20,000 |
|---|---|---|---|---|
| Secured by Deposit | Branch Manager | Manager of PAY+ | Manager of PAY+ | Manager of PAY+ |
| Secured by Loan | Branch Manager | Manager of CRS | Manager of CRS | Senior Manager of CRS |
| Unsecured Personal | Branch Manager | Manager of CRS | Senior Manager of CRS | Credit Committee |
| Unsecured Business | Credit Committee | Credit Committee | Credit Committee | Credit Committee |

Routing rules: Branch officially requests PAY with supporting documents; PAY requests CRS where CRS approval applies. PPCBank-payroll unsecured applicants are evaluated/approved by **branch**; other-bank payroll by **CRS**.

### 6.2 Daily limit adjustments (B8)
- Debit & deposit-secured credit: purchase amount, frequency > 20/day, withdrawal → **Manager of PAY or above**.
- Loan-secured & unsecured credit: purchase over $3,000, frequency, withdrawal → **CRS approves, PAY executes**.

### 6.3 Other approvals
- Fee waiver (issuing/annual): Manager of PAY+ · Platinum below minimum: Executive PAY · Special/uncovered cases (B27): Executive PAY · Waiver/write-off (B26.5): per delegated authority, requested by PAY with justification.

## 7. Key Workflows (Actor → Action → System Process → Result)

### WF-01 Card Application & Issuance (B2, B12, B13)
1. Customer → submits application + documents at branch (or Mobile App for virtual) → System records application → pending verification.
2. Chief Teller → approves online application form → System marks verified → routed per approval matrix.
3. Branch Manager / CRS / Credit Committee → approve limit per §6 → System stores approved limit → card order created.
4. PAY → reviews System info, issues card → card status = **INACTIVE**.
5. Branch/Agency → delivers card (ID check, signed Card Pickup Record; agency delivery mandatory in Phnom Penh unless customer requests branch pickup; 2 staff for direct delivery) → delivery logged.
6. Cardholder → activates via Mobile App/ATM (branch pickup) or CCD activation call (agency delivery) → status = **ACTIVE** → transactions enabled immediately.

### WF-02 Billing & Collection State Machine (B14, B15)
```
Statement (25th) → Due Date (5th, next biz day if holiday) → Grace end (10th)
     │  Due−3d: notify all cardholders          (PAY)
     │  Due+1d: notify unsettled only           (PAY)
Grace+1d:  CCD suspends card; branch follow-up; overdue notice     → SUSPENDED
Grace+14d: branch follow-up, report to PAY
Grace+30d: branch follow-up + CMD attention
Grace+60d: branch + CMD follow-up
Grace+90d: Secured → branch terminates collateral to pay bill
           Unsecured → Debt Collection & Litigation Guideline
           PAY closes card after CMD result                        → CLOSED
```
- Minimum payment: 20% of outstanding (min $25). Partial payment → 1.5%/mo purchase interest on outstanding. Cash advance: 1.7%/mo from transaction date. Late charge: 5% of monthly minimum (min $10). Billing posts in USD. Un-suspend requires PAY → CCD request.

### WF-03 Card Closing (B16)
Cardholder → requests at branch → Branch asks PAY to confirm outstanding/frozen balance → Branch notifies CCD to suspend → Branch informs fees, completes Cardholder Request Form (+ optional Survey Form) → sends to PAY → PAY closes card. **Blocker: card with outstanding balance cannot be closed.** Branch does NOT physically collect the card.

### WF-04 Card Capture at ATM (B17, B19)
Branch fills Card Capture Record → calls cardholder (conditions: keeping period, replacement fee) → cardholder collects with ID + signature. PPCBank card: return to PAY after 15 working days → PAY + IAD destroy monthly. Other bank's card: destroy at branch after 15 working days with remark on record.

### WF-05 Pre-Active Card & Destroy (B18, B19)
Branch logs cards on Card Control Report → contacts cardholder → follow-up ≥ 15 days before destroy → uncollected > 2 months → return to PAY → PAY + IAD close & destroy monthly. Re-request possible with replacement fee.

### WF-06 Renewal (B22)
- Active card (≥ 1 purchase in last 3 months): PAY auto-renews 1 month before expiry; CCD calls for pickup.
- Inactive card, account normal: CCD notifies 1 month prior + informs fees.
- Expired > 3 months: PAY auto-closes; customer must apply as new.

### WF-07 Lost/Stolen (B23)
Cardholder → calls CCD hotline (023 909 909 / 0963 909 909) immediately → card blocked → **liability transfers to bank only from notification time**; replacement optional, fee applies (free if bank-issued fraud notice).

### WF-08 PIN/Card Re-Issue & Account Changes (B20, B21)
Branch assists Cardholder Request Form → sends request to PAY (branch keeps hard copy; no physical form to PAY) → PAY processes. PIN re-issue only for ACTIVE cards; inactive/suspended → CCD activation first.

## 8. Risk & Compliance Rules

| Rule | Requirement |
|---|---|
| BR-RSK-01 | Auto-decline transactions in Cuba, Iran, Sudan, Syria, North Korea + internal sanctions list (RMD/COM) |
| BR-RSK-02 | Auto-decline MCCs: 5962, 5966, 5967, 7995, 5912, 5122 |
| BR-RSK-03 | Fraud loss borne by bank only if bank error proven; otherwise cardholder liable |
| BR-RSK-04 | Disputes follow card scheme rules; scheme fees passed to cardholder; signed sales slip = conclusive evidence |
| BR-RSK-05 | Refund credit missing > 30 days → cardholder notifies bank with merchant credit note |
| BR-RSK-06 | Waiver/write-off: formal PAY request with justification, amount, impact; delegated-authority approval |
| BR-RSK-07 | Card remains bank property; non-transferable; T&C binding whether signed or not |
| BR-RSK-08 | Guidelines must not be shared with unauthorized third parties (B1.7.3 — relevant to KOSIGN handling of this document) |

## 9. System Design Implications (KOSIGN view)

1. **Rule engine candidate:** BR-LIM-01…08 + §6 matrix are fully deterministic — implementable as a config-driven decision service (inputs: income, CBC PLUS installments, K-Score, payroll flag, product, security type → outputs: eligibility, limit, approver role).
2. **Timed workflow engine:** WF-02 maps to scheduled jobs keyed on statement/due/grace anchors with day-offsets; each step has an actor, notification, and state transition — ideal for automation with an audit trail.
3. **Card state machine:** `APPLIED → VERIFIED → APPROVED → ISSUED(INACTIVE) → ACTIVE ⇄ SUSPENDED → CLOSED/DESTROYED` with guard conditions (outstanding balance blocks CLOSE; PIN re-issue requires ACTIVE).
4. **Digitizable forms:** Cardholder Request Form, Card Capture Record, Card Pickup Record, Card Control Report — all are branch→PAY routing artifacts; two already waive physical copies (B20/B21), signaling openness to digital routing.
5. **Copilot knowledge domain:** fee lookups, eligibility Q&A, limit pre-calculation, and process "who approves what" are high-frequency branch questions answerable directly from this rulebook — a strong scoped domain for the PPCB Banking Copilot pilot.

## 10. Open Questions / Ambiguities (confirm with PPCB before CRS use)

| # | Section | Issue |
|---|---|---|
| OQ-1 | B6.1.3 | Business unsecured column shows only "Credit Committee" — confirm ALL business unsecured limits go to Credit Committee regardless of amount (vs. table-merge artifact). |
| OQ-2 | B9 | Fee table uses merged cells; Gold/Platinum values for cash withdrawal, interest rates, and late charge are inherited from the Classic column — confirm identical across tiers. |
| OQ-3 | B5.2 vs B6.1.3 | Loan-secured shows "Up to $20,000 → Manager of CRS" while unsecured shows "$5,000 → Manager of CRS / $20,000 → Senior Manager" — confirm the intentional difference. |
| OQ-4 | B14.5 | Grace period "counted after Settlement Date, ends on 10th" — confirm behavior when due date shifts past the 10th due to holidays. |
| OQ-5 | B6.2.5 | K-Score gap: bands skip 1,020→1,021 etc. but 950→951 and 800→801 leave integer coverage complete; confirm scores above 1,400 (if possible) map to 100%. |
| OQ-6 | B4 | Personal Platinum has "From $3,000" but no stated maximum — confirm upper bound (or unbounded subject to Credit Committee). |
| OQ-7 | B7 | Credit Personal cash withdrawal "30% of limit" daily but "up to limit" per transaction — per-transaction cannot exceed daily cap; confirm intended reading. |
| OQ-8 | B22.1 | Renewal trigger "≥ 1 purchase transaction in last 3 months" — confirm whether cash advance/withdrawal counts as activity. |

## 11. Acceptance Criteria (for any system implementing these rules)

- AC-1: Limit engine reproduces worked example (§5) exactly; rejects K-Score < 750; applies 80% for payroll/no-score.
- AC-2: Every limit approval is routed to exactly the role in §6.1 for the given product + amount; no self-approval outside authority.
- AC-3: Collection jobs fire at Due−3, Due+1, Grace+1/14/30/60/90 with correct actor tasks and card-state transitions; suspension only via CCD on PAY request.
- AC-4: Card close is blocked while outstanding balance > 0.
- AC-5: Transactions to BR-RSK-01/02 destinations/MCCs are declined with auditable reason codes.
- AC-6: Supplementary cards: max 4, cascade-close with principal, blocked for business/debit products.
- AC-7: Virtual cards: max 5 per customer, purchase-only, immutable default limit.
- AC-8: All fee applications match §B9 schedule; waivers logged with approver (Manager of PAY+).
