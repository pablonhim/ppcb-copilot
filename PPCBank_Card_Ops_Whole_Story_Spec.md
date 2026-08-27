# PPCBank Visa Card Operations System — Whole Story & Prototype Spec

| | |
|---|---|
| **Rule source** | PPCBank Visa Card Guideline v5 (effective 19/12/2025, owner: PAY) |
| **Prototype** | `PPCBank_Card_Ops_Prototype.jsx` — single-file React/Tailwind, in-memory state, role-switchable |
| **Companions** | Rules Matrix (xlsx) · Requirements Extraction (BRD md) · Process Board (html) |
| **Prepared by** | KOSIGN — internal analysis; do not distribute outside KOSIGN–PPCB engagement (B1.7.3) |
| **Status** | Prototype for concept validation. Open Questions OQ-1…OQ-8 (BRD §10) still pending PPCB confirmation. |

---

## 1. The Story (why this system exists)

PPCBank runs its entire Visa card operation on a 28-page policy document plus paper forms. Every meaningful event in a card's life — application, limit approval, activation, suspension, collection, closing, renewal, re-issue — is a **branch → PAY round-trip** carried by "official request with attached copies of supporting documents." The rules are precise (a credit-limit formula, K-Score bands, five-tier approval matrix, a day-by-day delinquency timeline), but they live in prose and in staff memory.

The story of this system is simple: **take every rule out of the document and put it into software**, so that:

1. A teller cannot submit an ineligible application — the eligibility gates and the B6.2 formula decide, not memory.
2. A limit approval can only land on the desk of exactly the role the matrix names — Branch Manager, CRS Manager, CRS Senior Manager, PAY Manager, or Credit Committee.
3. The delinquency clock runs itself — Grace+1/+14/+30/+60/+90 tasks appear for the right actor (PAY, Branch, CMD, CCD) at the right day, with card state changing automatically.
4. Hard gates are physically un-bypassable — a card with outstanding balance cannot be closed; a PIN cannot be re-issued on a suspended card; a transaction to a sanctioned country or blocked MCC never authorizes.
5. Everything leaves an **audit trail** — who approved what, when, under which authority.

The prototype demonstrates this end-to-end with role switching, so PPCB stakeholders can *feel* the process instead of reading it.

## 2. Actors & Permissions (RBAC)

| Role | Create | Approve | Execute | View |
|---|---|---|---|---|
| **Branch Teller** | Applications, servicing requests, payment records | — | Card delivery/activation (pickup), collection follow-up, collateral termination (secured, G+90) | Own-branch portfolio |
| **Chief Teller** | — | Online application form (pre-gate) | — | Branch queue |
| **Branch Manager** | — | Credit limits ≤ $3,000; credit application forms | — | Branch portfolio |
| **PAY Officer** | Card issuance orders | — | Issue card, close card (gate: balance = 0), execute servicing, renewals, send suspend request to CCD | All cards |
| **PAY Manager / Executive** | — | Deposit-secured > $3,000; daily-limit changes (debit & deposit-secured); fee waivers; Platinum below min; B27 special cases | — | All |
| **CRS Manager** | — | Loan-secured ≤ $20k; unsecured ≤ $5k; daily-limit changes (loan-secured/unsecured) | — | Credit queue |
| **CRS Senior Manager** | — | Loan-secured > $20k; unsecured ≤ $20k | — | Credit queue |
| **Credit Committee** | — | Unsecured personal > $20k; **all** business unsecured (OQ-1) | — | Committee queue |
| **CCD** | Lost/stolen blocks | — | Activate (agency delivery), suspend/un-suspend (on PAY request), renewal notifications | Card status |
| **CMD** | — | — | Collections from G+30; litigation handoff (unsecured, G+90) | Delinquent portfolio |
| **IAD** | — | — | Monthly close & destroy witness | Audit views |

Design principle: **no role approves and executes the same request** (maker–checker), and no approval can be actioned by a role outside the matrix — the routing function decides, the UI merely renders the queue.

## 3. Card Lifecycle State Machine

```
APPLIED ──ChiefTeller gate──▶ PENDING_APPROVAL ──matrix approver──▶ APPROVED
   │                              │
   │                              └─reject──▶ REJECTED
   ▼
APPROVED ──PAY issues──▶ ISSUED (INACTIVE)
ISSUED ──activation (App/ATM at pickup, or CCD call for agency delivery)──▶ ACTIVE
ACTIVE ──CCD suspend (PAY request: G+1 overdue | lost/stolen | closing request)──▶ SUSPENDED
SUSPENDED ──CCD un-suspend (PAY request, balance settled)──▶ ACTIVE
ACTIVE|SUSPENDED ──PAY close [GUARD: outstanding = 0]──▶ CLOSED
ISSUED ──uncollected > 2 months──▶ returned to PAY ──PAY+IAD monthly──▶ DESTROYED
ACTIVE ──expired > 3 months──▶ CLOSED (auto)
```

Guards implemented in the prototype: close blocked while outstanding > 0 (B16.2.3); suspend/un-suspend actions exist only on the CCD role (B15); PIN re-issue only on ACTIVE (B21 Note 1); supplementary cascade-close (spec — not in prototype seed data).

## 4. Workflows → Prototype Screens

| WF | Guideline | Prototype implementation |
|---|---|---|
| WF-01 Application & Issuance | B2, B12, B13 | **Applications tab + wizard**: eligibility gates (K-Score ≥ 750 hard block), live B6.2 limit engine with LV band, product cap check, documents checklist as Chief Teller gate, automatic approver routing chip. **Approvals tab**: queue filtered to acting role, approve/reject. **PAY** sees "Issue Card" on approved apps → card created as ISSUED. Activation button on Branch/CCD. |
| WF-02 Billing & Collection | B14, B15 | **Collections tab**: each delinquent card shows outstanding, Grace+N, current stage on a 5-stage bar (G+1/14/30/60/90) with the responsible actors. Role-gated actions: Branch records payment; Branch terminates collateral (secured, ≥ G+90); CMD litigation handoff (unsecured, ≥ G+90); PAY closes after CMD result. |
| WF-03 Closing | B16 | **Card Registry**: PAY "Close" button disabled with reason while outstanding > 0. |
| WF-06 Renewal | B22 | **Card Registry**: cards ≤ 1 month to expiry get "Renew" (PAY); log distinguishes auto-renew (activity ≤ 90 days) vs CCD-notify path. Expiry > 3 months auto-close is spec'd (§7 backlog). |
| WF-07 Lost/Stolen | B23 | **Card Registry**: CCD "Lost/Stolen" → immediate SUSPENDED + liability-cutoff log entry. |
| WF-08 Servicing | B20, B21, B8 | **Servicing tab**: request list with two-step flow — matrix approval (CRS for unsecured limit change) then PAY execution. PIN re-issue requires ACTIVE. |
| WF-04/05 Capture & Destroy | B17–B19 | Not in prototype UI (low interaction value); covered in spec §7 as registry sub-module with 15-working-day and 2-month timers + IAD monthly batch. |

Every state-changing action writes to the **Activity Log** on the Dashboard — the audit-trail concept in miniature.

## 5. Business Rules Implemented (verbatim from BRD)

- **BR-LIM-01…06**: `Limit = [(salary×12×0.8) − installments×12] / 12 × 2 × LV`; LV bands 100/90/80/70/60/50%; 80% for payroll/no-score; K-Score < 750 = hard-blocked in the wizard.
- **BR-LIM-07**: computed limit capped by product default (Classic $3k, Gold/Business $50k, Platinum uncapped pending OQ-6); requested > max blocks submission.
- **Approval matrix**: `approverFor(security, segment, amount)` — pure function, one place to change if OQ-1/OQ-3 answers differ.
- **Collection stages**: `stageOf(graceDays)` maps day offsets to stage + responsible actors.
- **Gates**: close/balance, PIN/active, suspend/CCD-only, docs/Chief-Teller.

## 6. Target Architecture (production direction)

**Stack (per KOSIGN standard):** Spring Boot (Java) + PostgreSQL backend, React frontend, JWT RS256 client-facing auth; integration adapters for CBC (K-Score, PLUS enquiry) and core banking (accounts, balances, collateral holds).

**Components**

```
[React SPA] ── REST ──▶ [card-ops-api (Spring Boot)]
                          ├─ rule-engine module   (limit calc, eligibility, matrix — config-driven)
                          ├─ workflow module      (state machine + approval tasks)
                          ├─ scheduler module     (billing anchors 25th/5th/10th; G+N jobs; renewal −1mo; expiry +3mo; capture 15wd; pre-active 2mo)
                          ├─ audit module         (immutable event log: actor, action, before/after)
                          └─ adapters: CBC · Core Banking · SMS/Email · CCD telephony
[PostgreSQL] cards · applications · approvals · service_requests · collection_events · audit_events · rule_config
```

**ERD sketch (core tables)**

- `application(id, customer_id, product, segment, security, requested_limit, salary, installments, k_score, payroll_flag, computed_limit, status, approver_role, created_by, branch_id)`
- `card(id, pan_masked, holder_id, product, credit_limit, security, state, outstanding, statement_day, expiry_date, principal_card_id NULL)` — self-reference for supplementary cascade-close
- `approval(id, subject_type, subject_id, required_role, decided_by, decision, decided_at)`
- `collection_event(id, card_id, stage, actor_role, action, result, created_at)`
- `service_request(id, card_id, type, status, required_role, executed_by)`
- `audit_event(id, actor, role, action, subject, payload_json, created_at)` — append-only

**API sketch**

```
POST /applications                 → validates gates, computes limit, routes approver
POST /applications/{id}/decision   → role-checked approve/reject
POST /cards/{id}/issue|activate|suspend|unsuspend|close|renew   → guard-checked transitions
GET  /collections?stage=G30        → actor worklists
POST /service-requests             → PIN/limit/account; two-step approve→execute
GET  /rules/limit-preview          → calculator endpoint (Copilot can call this too)
```

**Security:** RBAC enforced server-side per §2; maker–checker on all approvals; audit_event immutable; secrets via deploy-time injection (no .env editing on prod hosts — per earlier WELOAN-NH finding).

## 7. Backlog Beyond Prototype

1. Capture & destroy module (WF-04/05) with 15-working-day / 2-month timers and IAD batch sign-off.
2. Supplementary card management: max 4, shared limit, cascade close, age/document rules.
3. Sanctions/MCC decline simulation (authorization-side; likely core/switch responsibility — confirm boundary with PPCB).
4. Fee engine (B9 schedule) + waiver workflow (Manager of PAY).
5. Statement generation (25th, USD) and notification jobs (Due−3/Due+1).
6. Digitized forms replacing Cardholder Request Form / Capture Record / Pickup Record with e-signature.
7. Copilot integration: expose rule-engine + worklists as read APIs for the PPCB Banking Copilot ("what limit can this customer get", "who approves $12k loan-secured", "which cards hit G+30 today").

## 8. Demo Script (for a PPCB walkthrough)

1. **Branch** → Applications → New Application: enter K-Score 700 → hard block. Change to 980 → engine shows LV 80%, limit $1,440; request $4,800 → routed to **CRS Manager**.
2. Switch role to **CRS Manager** → Approvals → approve APP-1042.
3. Switch to **PAY** → Applications → Issue Card → card appears as ISSUED.
4. Switch to **CCD** → Card Registry → Activate.
5. Collections: see Kim Sophea at **G+14** and Lay Chanmony at **G+90**; as **Branch**, terminate collateral (deposit-secured) → balance clears; as **PAY**, close the card.
6. Card Registry as **PAY**: try to close Heng Ratanak ($640 outstanding) → button blocked with reason.
7. Servicing as **CRS**: approve the daily-limit change; as **PAY**, execute.
8. Dashboard: read the audit trail of everything just done.

## 9. Assumptions & Open Points

- Interpretations follow BRD §10 (OQ-1…OQ-8); the two that materially shape this system: business-unsecured always → Credit Committee (OQ-1) and CRS tiering difference between loan-secured and unsecured (OQ-3). Both are one-line changes in `approverFor` once PPCB confirms.
- Prototype mocks CBC data (K-Score, installments) as manual inputs; production pulls from CBC PLUS.
- Grace-day counters are seeded numbers; production derives them from statement/due/grace anchors per B14.
- Prototype is single-branch, single-currency (USD); KHR handling follows the established scale-normalization rule when reporting is added.
