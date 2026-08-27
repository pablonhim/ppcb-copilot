# PPCBank — Client Profile

Facts used to ground this proposal and the prototype demonstration corpus.
**Every item below is taken from PPCBank's own public website**, so it can be
shown to the bank without qualification. Retrieved 24 August 2026 from
`https://www.ppcbank.com.kh`.

> Where this proposal states a number about PPCBank — headcount, capital,
> branch names, product names — it comes from this page. Nothing here is
> estimated or inferred. Anything the site does not state is marked as an
> assumption at the point it is used.

---

## 1. Identity and regulation

| | |
|---|---|
| Legal name | **Phnom Penh Commercial Bank Plc** |
| Brand | **PPCBank** |
| Established | 1 September 2008 |
| Register No. | 00015794 |
| Paid-up capital | **US$ 114 million** (114,000 shares) |
| Employees | **567** (as of November 2024) |
| Head office / licensed premises | No. 217, Norodom Blvd (Street 41), Sangkat Tonle Basak, Khan Chamkar Morn, Phnom Penh |
| Regulator | **National Bank of Cambodia (NBC)** |
| External auditor | PwC Kingdom of Cambodia |
| Slogan | "We make banking easy." |
| Vision | "Creating a success story in Southeast Asia in the financial industry." |

The site states the licence condition verbatim:

> "Phnom Penh Commercial Bank Plc shall abide by the law on Banking and
> Financial Institutions and all rules, regulations, circulars, and conditions
> issued by the National Bank of Cambodia."

**Why this matters to this project.** That sentence is the business case. A
bank under a standing obligation to comply with *all* NBC rules, regulations and
circulars has to be able to answer "what does our current policy say?" quickly
and provably — which is exactly what this system does, and why every answer in
it must cite the clause it came from (BR-01) and leave an immutable audit trail
(BR-05).

## 2. Ownership — and why the system is trilingual

| Shareholder | Shares | % | Group |
|---|---|---|---|
| Jeonbuk Bank Co., Ltd. | 57,000 | **50%** | JB Financial Group (Korea) |
| OK Next Co., Ltd. | 45,600 | **40%** | J&K Capital Co., Ltd., under OK Financial Group |
| JB Woori Capital Co., Ltd. | 11,400 | **10%** | JB Financial Group (Korea) |
| **Total** | **114,000** | **100%** | |

Chairman of the Board is **Mr. PARK, CHOON WON**, CEO of Jeonbuk Bank Co., Ltd.

**PPCBank is 60% Korean-owned**, and it runs dedicated foreign desks —
**PPCBank 코리아데스크 (Korea Desk)**, **PPCBank ジャパンデスク (Japan Desk)** and
**PPCBank 中文服务台 (China Desk)**. Its website publishes in English, Khmer,
Korean, Japanese and Chinese.

This is the justification for a requirement that would otherwise look
speculative: the spec's clause parser recognises `Article N`, `មាត្រា` **and**
`제N조` because PPCBank genuinely operates across Khmer, English and Korean —
Korean-language governance material flows from a Korean parent and is read by a
Korean desk. It is not a hypothetical nice-to-have.

## 3. Scale — FY2025 (IFRS, consolidated, as of 31 Dec 2025)

| | 2025 | 2024 |
|---|---|---|
| Loans to customers | **US$ 1,060,883,093** | 946,442,394 |
| Net interest income | 65,891,840 | 57,053,795 |
| Net fee and commission income | 2,526,049 | 2,683,057 |
| Profit before income tax | 43,233,896 | 35,639,201 |
| **Net profit for the year** | **34,346,147** | 28,156,086 |
| Balance with the NBC | 96,818,636 | 93,853,754 |

A bank with a **US$1.06 billion** loan book and 567 staff is squarely in the
range this system is sized for: the document library is large enough that
staff cannot hold it in their heads, and small enough that the whole thing fits
on modest on-premise hardware.

## 4. Branch network

Named on the site: **Main Branch**, **Heng Ly Market Branch**, **Preah Sihanouk
Provincial Branch**, **Battambang**, **Siem Reap**, **Kandal**, **Kampong
Thom**, **Kampong Cham**, **Kampot**, plus other Phnom Penh branches.

Hours differ *by branch* — Main, Heng Ly Market and Preah Sihanouk Provincial
run 8:00–18:00 Mon–Fri where other branches close at 16:00, and Saturday
opening varies by province. Customer support is 24/7 on 0963 909 909 /
023 909 909.

**Why this matters.** "What time does my branch close on Saturday?" is a real
question with a *different correct answer per branch*. It is a clean example of
why an answer must cite the clause it came from rather than paraphrase a general
rule — and of why the access model has to be able to scope a document to a
branch or department.

## 5. Product taxonomy — the demo corpus is built on this

Taken from the site's own navigation, so the demonstration library uses the
product names PPCBank staff actually use.

**Personal — Deposit**: Savings Account · Current Account · **Heng Heng
Account** · **VIP Savings Account** · **Junior Savings Account** · **Buddy
Bank** · **Piggy Bank** · Fixed Deposit · **SongKhoem Installment** ·
Installment Deposit

**Personal — Loan**: Home Loan · Car Loan · **Car for Cash** · Home Improvement
Loan · Loan Against Deposit · **Songkhoem Loan** · **Annatean Rohas**

**Cards**: **Visa Prestige Plus** · Visa Debit Card · Visa Virtual Debit · Visa
Credit Card · **CSS Card** · Visa Business Gold Credit Card

**E-Banking**: **Fast Account (e-KYC)** · Mobile Banking · **Goodie Market** ·
**PPCBank KHQR** · KHQR Payment Notification · International Cross Border QR
Payment · Bill Payments

**Transfer**: Local Transfer · **Global Easy Transfer** · International Transfer
(SWIFT) · **Cambodia ↔ South Korea** · Western Union Service · **UPI Money
Express**

**Business Banking**: **smartBiz** · **smartPay** · Virtual Account · Payroll ·
Fixed Deposit Account · **SME 100 / SME 300 / SME 700 / SME 1000** · Business
Loan · Credit Line · POS Merchant Service

**Trade Finance**: Letter of Credit · Document Collection · Bank Guarantee ·
**Escrow Service**

**FinTech**: **PPCBank Pay** (Payment Gateway) · **PPCBank API Suites**

**Payment**: Bill Collection · Cash In / Out Machine · ATM Transaction Limit &
Fee · Discount Partners

## 6. Departments the corpus is organised into

Mapped from the site's own product structure. The four marked ★ are PPCBank
specific and were added because the site shows them as distinct businesses.

`Compliance` · `Credit` · `Operations` · `Human Resources` · `IT and Security` ·
`Risk Management` · `Finance` · `Treasury` · `FX Business` · `Card Business` ·
`Branch Banking` · `Digital Banking` · `Legal` · `Procurement` ·
`Internal Audit` · ★`Trade Finance` · ★`FinTech` · ★`SME Banking` ·
★`Foreign Desk`

---

## 7. Standing caution on the demonstration corpus

The prototype's library is **generated specimen text under real PPCBank product
names**. It reads like PPCBank policy and it is not. Every generated document
therefore carries a `SPECIMEN` marker in its own text and a badge in the UI, so
no screenshot of the demo can be mistaken for a statement of PPCBank policy.

The real corpus is loaded by PPCBank from PPCBank's own documents. Nothing in
the prototype's library should ever be quoted as the bank's position.

## 8. What the site does not tell us

Open points that remain for the bank to answer (registered as Q1–Q9 in
`Policy_Search_System_Requirement_Spec.md` §13):

- The actual internal division names and reporting lines — §6 above is inferred
  from the *customer-facing* product structure, not from an org chart.
- How many internal policy documents exist today, in what formats, and where
  they are held.
- The document approval chain in force today, and who holds approval authority.
- Whether Korean-language governance material must be searchable in Korean, or
  only translated into English before publication.
