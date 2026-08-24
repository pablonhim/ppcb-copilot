// Generates a realistic bank policy corpus (~120 documents) so the prototype
// demonstrates the architecture at a believable scale — LV1 narrowing over a
// hundred-plus documents, a flat per-answer cost, and a permission model with
// real variety — instead of over eight hand-written files.
//
// Everything here is DETERMINISTIC: a seeded PRNG keyed off each doc_code means
// re-running the generator reproduces byte-identical documents, so the golden
// evaluation set stays meaningful across re-seeds.
//
// The nine hand-written documents in samples/ are the "hero" documents used by
// the golden set and the acceptance tests; this generator surrounds them with a
// plausible bank-wide library. Content is synthetic but structurally and
// linguistically realistic: real clause patterns, real thresholds, real
// deadlines, real approval hierarchies.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

const OUT_DIR = path.join(config.samplesDir, 'generated');

// ---------------------------------------------------------------- PRNG
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hashStr = (s) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
};

// ---------------------------------------------------------------- vocabulary
const ROLES = ['Branch Manager', 'Head of Compliance', 'Chief Risk Officer', 'Head of Operations',
  'Chief Financial Officer', 'Head of Human Resources', 'Chief Information Security Officer',
  'Head of Credit', 'Head of Treasury', 'Managing Director', 'Credit Committee',
  'Asset and Liability Committee', 'Board Risk Committee', 'Internal Audit Division'];
const COMMITTEES = ['Credit Committee', 'Risk Management Committee', 'Asset and Liability Committee',
  'Board Audit Committee', 'Executive Committee', 'IT Steering Committee'];
const CHANNELS = ['branch counter', 'internet banking', 'the mobile application', 'the call centre', 'an agent outlet'];

const money = (r, lo, hi, step = 1000) => {
  const n = Math.round((lo + r() * (hi - lo)) / step) * step;
  return `USD ${n.toLocaleString('en-US')}`;
};
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const days = (r, lo, hi) => {
  const n = Math.floor(lo + r() * (hi - lo + 1));
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
    'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen'];
  return n <= 15 ? words[n] : String(n);
};
const pctOf = (r, lo, hi) => {
  const n = Math.floor(lo + r() * (hi - lo + 1));
  const words = { 1: 'one', 2: 'two', 3: 'three', 5: 'five', 10: 'ten', 15: 'fifteen', 20: 'twenty',
    25: 'twenty-five', 30: 'thirty', 50: 'fifty', 60: 'sixty', 70: 'seventy', 75: 'seventy-five', 80: 'eighty' };
  return `${words[n] || n} percent`;
};

// ---------------------------------------------------------------- clause bank
// Every entry: [heading, body(rng)]. Bodies must read like real policy prose and
// carry at least one number, deadline or named authority, because that is what
// staff actually ask about.
const GENERIC_OPEN = [
  ['Purpose', (r, c) => `This ${c.kind} establishes the minimum standards and control requirements for ${c.subject} across all business units, branches and subsidiaries of Phnom Penh Commercial Bank Plc. It gives effect to the applicable regulations of the National Bank of Cambodia and to the Bank internal control framework.`],
  ['Scope of Application', (r, c) => `This ${c.kind} applies to every employee, officer, director, contractor and agent acting on behalf of the Bank in relation to ${c.subject}. A business unit may adopt stricter internal procedures but shall never adopt weaker ones.`],
  // A real policy defines its own terms, so "the Bank" is defined once here
  // rather than the client name being pasted through every sentence.
  ['Definitions', (r, c) => `For the purposes of this ${c.kind}, "the Bank" and "PPCBank" mean Phnom Penh Commercial Bank Plc, licensed by the National Bank of Cambodia. "Business day" means a day on which the Bank is open for general business, and "working day" excludes public holidays. "Senior management" means staff at the level of ${pick(r, ROLES)} and above.`],
  ['Ownership and Review', (r, c) => `The ${c.owner} owns this ${c.kind} and shall review it at least once every ${days(r, 12, 24)} months, or sooner where regulation or the risk profile of the Bank changes materially. Amendments require the approval of the ${pick(r, COMMITTEES)}.`],
];
const GENERIC_CLOSE = [
  ['Record Retention', (r) => `All records created under this policy, including approvals, exception registers and supporting documentation, shall be retained for a minimum of ${days(r, 5, 10)} years from the date of the transaction or decision, and shall be produced to the regulator or to Internal Audit on request.`],
  ['Training and Awareness', (r) => `Staff performing functions covered by this policy shall complete role-specific training within ${days(r, 15, 60)} days of appointment and refresher training at least annually. The training register shall be maintained by Human Resources and reviewed by Internal Audit.`],
  ['Exceptions and Waivers', (r) => `Any deviation from this policy requires prior written approval from the ${pick(r, ROLES)} and shall be recorded in the exception register with a stated expiry date not exceeding ${days(r, 3, 12)} months. Exceptions are reported quarterly to the ${pick(r, COMMITTEES)}.`],
  ['Non-Compliance', (r) => `Failure to comply with this policy may result in disciplinary action up to and including dismissal and, where the conduct is unlawful, referral to the competent authorities. Suspected breaches shall be reported to the ${pick(r, ROLES)} within ${days(r, 1, 3)} business days.`],
  ['Management Reporting', (r) => `A summary of key indicators, breaches and exceptions under this policy shall be reported to the ${pick(r, COMMITTEES)} at least quarterly, and immediately where a breach may have a material financial or reputational impact.`],
];

const SUBJECTS = {
  aml: [
    ['Customer Risk Rating', (r) => `Every customer shall be assigned a risk rating of low, medium or high at onboarding and re-rated at least every ${days(r, 6, 24)} months. A high-risk rating requires approval by the Head of Compliance before the relationship is established.`],
    ['Transaction Monitoring Thresholds', (r) => `Automated monitoring shall flag any single transaction of ${money(r, 8000, 20000)} or more, any aggregate of ${money(r, 20000, 60000)} within a rolling thirty-day period, and any pattern of transactions that appears structured to avoid a reporting threshold.`],
    ['Suspicious Transaction Escalation', (r) => `An employee forming a suspicion shall file an internal report with the Compliance Division within ${days(r, 1, 3)} business days and shall not inform the customer. Compliance shall decide on external reporting within ${days(r, 3, 7)} business days.`],
    ['Sanctions Screening', (r) => `Customers, beneficial owners and all cross-border transfers shall be screened against the applicable sanctions lists before execution. A positive match shall block the transaction and be escalated to the Head of Compliance immediately.`],
    ['Politically Exposed Persons', (r) => `A relationship with a politically exposed person requires enhanced due diligence, senior management approval, and annual review. Source of wealth and source of funds shall be documented and independently corroborated.`],
    ['Correspondent Relationships', (r) => `A correspondent banking relationship shall not be established without a completed questionnaire, evidence of the respondent AML programme, and approval by the ${pick(r, COMMITTEES)}. Shell bank relationships are prohibited.`],
  ],
  kyc: [
    ['Identification Requirements', (r) => `A customer shall be identified using a valid government-issued photographic document before any account is opened. A copy shall be certified against the original by the receiving officer and retained in the customer file.`],
    ['Beneficial Ownership', (r) => `For a legal person, the Bank shall identify every natural person holding ${pctOf(r, 10, 25)} or more of the ownership or voting rights, and shall record the ownership structure in the customer file.`],
    ['Simplified Due Diligence', (r) => `Simplified due diligence may be applied only where the expected monthly turnover does not exceed ${money(r, 1000, 3000, 500)} and no high-risk factor is present. It shall never be applied to a politically exposed person.`],
    ['Periodic Review Cycle', (r) => `Customer files shall be refreshed every ${days(r, 12, 36)} months for standard risk and every ${days(r, 6, 12)} months for high risk. An overdue review of more than ${days(r, 30, 90)} days shall trigger a transaction restriction.`],
    ['Non-Face-to-Face Onboarding', (r) => `Remote onboarding requires liveness detection, document authenticity checks and a first credit from an account in the same name. The initial balance shall not exceed ${money(r, 2000, 10000)} until identity is fully verified at a branch.`],
    ['Rejected Applications', (r) => `Where identification cannot be completed, the application shall be declined and the reason recorded. A declined applicant record shall be retained for ${days(r, 5, 7)} years and screened against future applications.`],
  ],
  credit: [
    ['Delegated Approval Authority', (r) => `A credit facility up to ${money(r, 50000, 150000, 10000)} may be approved by the Head of Credit. A facility above that amount and up to ${money(r, 500000, 1500000, 50000)} requires the Credit Committee. Facilities above that limit require Board approval.`],
    ['Debt Service Coverage', (r) => `The debt service coverage ratio shall not be below ${(1.1 + Math.random() * 0).toFixed(2)} at approval. For a retail borrower, total monthly debt service shall not exceed ${pctOf(r, 30, 50)} of verified net monthly income.`],
    ['Loan-to-Value Limits', (r) => `The loan-to-value ratio shall not exceed ${pctOf(r, 60, 80)} for residential property, and ${pctOf(r, 50, 70)} for commercial property. A higher ratio requires Credit Committee approval and additional collateral.`],
    ['Credit Bureau Enquiry', (r) => `A credit bureau enquiry is mandatory for every application. An applicant with an outstanding classified exposure, or with more than ${days(r, 2, 3)} instances of arrears exceeding sixty days in the last twelve months, shall be declined.`],
    ['Related Party Lending', (r) => `A facility to a related party requires Board approval, arm-length pricing, and disclosure in the annual financial statements. The aggregate of related party exposure shall not exceed ${pctOf(r, 5, 15)} of regulatory capital.`],
    ['Disbursement Conditions', (r) => `Disbursement shall occur only after all conditions precedent are satisfied and evidenced in writing. Partial disbursement requires the same authority as the original approval.`],
    ['Annual Review of Facilities', (r) => `Every facility shall be reviewed at least annually. A review not completed within ${days(r, 30, 90)} days of its due date shall be escalated to the ${pick(r, COMMITTEES)}.`],
  ],
  collateral: [
    ['Acceptable Collateral', (r) => `Acceptable collateral comprises cash deposits, listed securities, residential and commercial property, and, subject to Credit Committee approval, plant and machinery. Personal guarantees alone are not collateral.`],
    ['Valuation Frequency', (r) => `Property collateral shall be revalued at least every ${days(r, 12, 36)} months, and immediately where the market shows a decline exceeding ${pctOf(r, 10, 20)}. Valuations shall be performed by a valuer on the Bank approved panel.`],
    ['Valuer Independence', (r) => `A valuer shall not value a property in which they, or a related party, hold an interest. The same valuer shall not perform more than ${days(r, 2, 3)} consecutive valuations of the same property.`],
    ['Insurance of Collateral', (r) => `Collateral shall be insured for not less than its assessed replacement value, with the Bank named as loss payee. Lapsed insurance shall be remedied within ${days(r, 7, 21)} days or the facility becomes repayable on demand.`],
    ['Release of Collateral', (r) => `Collateral shall be released only after full settlement, verified by the Operations Division, and shall be recorded in the collateral register within ${days(r, 1, 5)} business days of release.`],
  ],
  npl: [
    ['Classification Criteria', (r) => `Exposures shall be classified as normal, special mention, substandard, doubtful or loss. An exposure with principal or interest overdue by more than ${days(r, 30, 90)} days shall be classified no better than special mention.`],
    ['Provisioning Rates', (r) => `Minimum provisions are ${pctOf(r, 1, 3)} for normal, ${pctOf(r, 3, 10)} for special mention, ${pctOf(r, 20, 30)} for substandard, ${pctOf(r, 50, 60)} for doubtful and one hundred percent for loss exposures, net of eligible collateral.`],
    ['Restructuring Conditions', (r) => `A restructuring requires evidence of borrower viability, approval one level above the original approval authority, and a probation period of at least ${days(r, 6, 12)} months before upgrade is considered.`],
    ['Write-Off Authority', (r) => `A write-off up to ${money(r, 20000, 80000, 5000)} requires the approval of the ${pick(r, ROLES)}; above that amount, Board approval is required. Write-off does not extinguish the legal claim against the borrower.`],
    ['Recovery Actions', (r) => `Legal recovery shall be initiated within ${days(r, 60, 180)} days of classification as doubtful unless a documented restructuring is in progress. Recovery costs shall be tracked per exposure.`],
  ],
  treasury: [
    ['Liquidity Coverage', (r) => `The Bank shall maintain a liquidity coverage ratio of not less than ${pctOf(r, 100, 130)} at all times, measured daily. A breach shall be reported to the Asset and Liability Committee on the same business day.`],
    ['Dealing Limits', (r) => `An individual dealer limit shall not exceed ${money(r, 500000, 2000000, 100000)} per transaction. A transaction above the dealer limit requires the counter-signature of the Head of Treasury.`],
    ['Counterparty Limits', (r) => `Exposure to a single counterparty shall not exceed ${pctOf(r, 10, 25)} of regulatory capital. Limits shall be reviewed at least every ${days(r, 6, 12)} months and immediately on a counterparty downgrade.`],
    ['Interest Rate Risk', (r) => `The impact of a two hundred basis point rate shock on net interest income shall not exceed ${pctOf(r, 10, 20)} of projected annual net interest income. Results are reported monthly.`],
    ['Investment Eligibility', (r) => `Investments are limited to government securities, National Bank instruments, and instruments rated investment grade by a recognised agency. Any other instrument requires Board approval.`],
    ['Deal Confirmation', (r) => `Every deal shall be confirmed independently of the dealer within ${days(r, 1, 2)} business days. Unconfirmed deals beyond that period shall be escalated to the Head of Operations.`],
  ],
  fx: [
    ['Documentation Thresholds', (r) => `An outward transfer below ${money(r, 3000, 10000, 1000)} per transaction may be processed on a signed instruction and a declared purpose. At or above that amount, documentary evidence of the underlying purpose is required.`],
    ['Daily Customer Limits', (r) => `The aggregate outward transfer limit for a retail customer is ${money(r, 30000, 80000, 10000)} per business day. A higher amount requires the prior written approval of the Head of Treasury.`],
    ['Rate Application', (r) => `The exchange rate applied is the Bank published rate at the time of execution, not at the time of receipt. A firm rate quoted in advance is valid for a maximum of ${days(r, 15, 60)} minutes.`],
    ['Cut-off and Value Dating', (r) => `Instructions received before ${14 + Math.floor(r() * 3)}:00 local time are processed the same business day; later instructions carry the next business day value date.`],
    ['Returned Transfers', (r) => `Funds returned by a beneficiary bank shall be credited to the customer within ${days(r, 1, 3)} business days at the prevailing rate on the date of return. Charges already incurred are not refundable.`],
  ],
  cards: [
    ['Eligibility Criteria', (r) => `An applicant shall be at least ${18 + Math.floor(r() * 4)} years of age with verified monthly income of not less than ${money(r, 300, 800, 100)}. Income shall be evidenced by payroll credits, an employer letter, or a tax assessment.`],
    ['Limit Assignment', (r) => `The assigned limit shall not exceed ${days(r, 2, 5)} times verified monthly income for a standard product. Any limit above ${money(r, 20000, 50000, 5000)} requires Credit Committee approval.`],
    ['Cash Advance Terms', (r) => `Cash advance is capped at ${pctOf(r, 20, 50)} of the assigned limit with a daily ceiling of ${money(r, 500, 2000, 100)}. A fee of ${pctOf(r, 1, 5)} of the advanced amount applies, subject to a minimum fee.`],
    ['Dispute Handling', (r) => `A cardholder dispute shall be acknowledged within ${days(r, 1, 3)} business days and provisionally credited within ${days(r, 5, 10)} business days where the claim is prima facie valid. Chargeback deadlines set by the scheme shall be observed.`],
    ['Delinquency Management', (r) => `An account more than ${days(r, 30, 60)} days past due shall be blocked for new transactions. An account more than one hundred and eighty days past due shall be written off and referred to Recovery.`],
    ['Merchant Onboarding', (r) => `A merchant shall be underwritten before activation, including site verification for high-risk categories. Settlement shall be withheld where monthly turnover exceeds the approved projection by more than ${pctOf(r, 20, 50)}.`],
  ],
  ops: [
    ['Teller Holding Limits', (r) => `A teller shall not hold more than ${money(r, 10000, 30000, 5000)} equivalent in the drawer at any time. Excess cash shall be transferred to the vault under dual control and recorded in the transfer register.`],
    ['Vault Dual Control', (r) => `Vault access requires two custodians holding separate combinations. No individual shall be able to open the vault alone under any circumstances, including outside business hours.`],
    ['End of Day Reconciliation', (r) => `All suspense and clearing accounts shall be reconciled daily. An item unreconciled for more than ${days(r, 2, 7)} business days shall be escalated to the Head of Operations.`],
    ['Cash Difference Handling', (r) => `A difference of ${money(r, 10, 50, 10)} or less shall be recorded in the difference account and reported monthly. A larger difference shall be reported to Internal Audit within one business day.`],
    ['Dormant Account Treatment', (r) => `An account with no customer-initiated activity for ${days(r, 12, 24)} months shall be flagged dormant. Reactivation requires identity re-verification and supervisory approval.`],
    ['Cheque Clearing', (r) => `Cheques presented before the clearing cut-off shall be value dated the same business day. A returned cheque shall be advised to the customer within ${days(r, 1, 2)} business days with the reason for return.`],
  ],
  it: [
    ['Access Provisioning', (r) => `System access shall be granted on the principle of least privilege, approved by the data owner, and provisioned within ${days(r, 1, 5)} business days. Access shall be revoked on the last working day of employment.`],
    ['Privileged Account Control', (r) => `Privileged accounts shall be individually named, vaulted, and reviewed every ${days(r, 30, 90)} days. Shared administrator credentials are prohibited. Sessions shall be recorded.`],
    ['Password and Authentication', (r) => `Passwords shall be at least ${days(r, 8, 14)} characters and multi-factor authentication is mandatory for remote access, privileged access and all payment systems.`],
    ['Change Management', (r) => `A production change requires a documented change request, test evidence, rollback plan and approval by the IT Steering Committee delegate. Emergency changes shall be ratified within ${days(r, 1, 5)} business days.`],
    ['Backup and Restoration', (r) => `Critical systems shall be backed up daily with an off-site copy retained for ${days(r, 3, 12)} months. A restoration test shall be performed at least every ${days(r, 3, 6)} months and the result documented.`],
    ['User Access Review', (r) => `Business owners shall certify user access for their systems at least every ${days(r, 3, 6)} months. Uncertified access shall be suspended.`],
  ],
  sec: [
    ['Incident Classification', (r) => `Security incidents shall be classified as low, medium, high or critical. A critical incident shall be reported to the Chief Information Security Officer within ${days(r, 1, 2)} hours of detection.`],
    ['Regulatory Notification', (r) => `A material information security incident shall be notified to the National Bank of Cambodia within ${days(r, 1, 3)} business days, and to affected customers without undue delay.`],
    ['Business Continuity Testing', (r) => `The business continuity plan shall be tested at least every ${days(r, 6, 12)} months, including a failover of critical systems to the alternate site. Test results and gaps shall be reported to the Board.`],
    ['Recovery Objectives', (r) => `The recovery time objective for critical banking systems is ${days(r, 2, 8)} hours and the recovery point objective is ${days(r, 1, 4)} hours. Deviations require Board Risk Committee acceptance.`],
    ['Phishing and Awareness', (r) => `Simulated phishing exercises shall be conducted at least every ${days(r, 3, 6)} months. Staff failing two consecutive exercises shall complete mandatory remedial training.`],
    ['Third Party Security', (r) => `A vendor with access to Bank data shall complete a security assessment before contracting and at least every ${days(r, 12, 24)} months thereafter. The right to audit shall be contractual.`],
  ],
  hr: [
    ['Recruitment Screening', (r) => `Every candidate shall undergo identity verification, employment reference checks and, for positions handling cash or credentials, a criminal record check completed before the start date.`],
    ['Probation and Confirmation', (r) => `The probation period is ${days(r, 3, 6)} months and may be extended once by up to ${days(r, 1, 3)} months. Confirmation requires a documented performance assessment.`],
    ['Leave Entitlement', (r) => `A full-time employee is entitled to ${days(r, 15, 21)} working days of paid annual leave per calendar year, accruing monthly. A maximum of ${days(r, 3, 7)} days may be carried forward.`],
    ['Overtime Authorisation', (r) => `Overtime requires prior written approval from the line manager and shall not exceed ${days(r, 10, 20)} hours per week. Unapproved overtime is not payable.`],
    ['Performance Management', (r) => `Objectives shall be agreed within ${days(r, 30, 60)} days of the start of the performance year, with a documented mid-year review and a year-end appraisal.`],
    ['Disciplinary Procedure', (r) => `A disciplinary matter shall be investigated within ${days(r, 10, 30)} working days. The employee has the right to be heard and to be accompanied. Outcomes shall be recorded in the personnel file.`],
    ['Grievance Handling', (r) => `A grievance shall be acknowledged within ${days(r, 2, 5)} working days and resolved within ${days(r, 15, 30)} working days. Escalation lies to the Head of Human Resources.`],
  ],
  fin: [
    ['Expense Authorisation', (r) => `Expenditure up to ${money(r, 1000, 5000, 500)} may be approved by a department head; up to ${money(r, 20000, 60000, 5000)} by the Chief Financial Officer; above that amount, by the Executive Committee.`],
    ['Procurement Thresholds', (r) => `A purchase above ${money(r, 5000, 20000, 1000)} requires at least three competitive quotations. A purchase above ${money(r, 50000, 200000, 10000)} requires a formal tender and Procurement Committee approval.`],
    ['Fixed Asset Capitalisation', (r) => `An item with a useful life exceeding one year and a cost of ${money(r, 300, 1500, 100)} or more shall be capitalised. Below that threshold, it shall be expensed in the period incurred.`],
    ['Month End Close', (r) => `The general ledger shall be closed within ${days(r, 3, 8)} business days of month end. Late adjustments require the approval of the Chief Financial Officer.`],
    ['Tax Compliance', (r) => `Tax returns shall be filed by the statutory deadline and reviewed independently before submission. Any assessed penalty shall be reported to the Board Audit Committee.`],
    ['Petty Cash', (r) => `A petty cash float shall not exceed ${money(r, 500, 2000, 100)} and shall be reconciled at least every ${days(r, 7, 30)} days by an officer independent of the custodian.`],
  ],
  legal: [
    ['Contract Review', (r) => `Every contract shall be reviewed by the Legal Division before execution. A contract with a value above ${money(r, 50000, 200000, 10000)} or a term exceeding ${days(r, 2, 5)} years additionally requires Executive Committee approval.`],
    ['Signing Authority', (r) => `Documents binding the Bank shall be signed by two authorised signatories in accordance with the signing mandate. A single signature is valid only up to ${money(r, 5000, 20000, 1000)}.`],
    ['Litigation Reporting', (r) => `Any claim served on the Bank shall be reported to the Legal Division within ${days(r, 1, 3)} business days. A claim above ${money(r, 50000, 300000, 10000)} shall be reported to the Board.`],
    ['Data Protection', (r) => `Personal data shall be collected only for a stated lawful purpose, retained no longer than necessary, and disclosed to a third party only under a written agreement containing confidentiality obligations.`],
    ['Regulatory Correspondence', (r) => `Correspondence from a regulator shall be acknowledged within ${days(r, 1, 3)} business days and answered within the stated deadline. Copies shall be filed centrally by the Compliance Division.`],
  ],
  audit: [
    ['Audit Universe and Planning', (r) => `The audit universe shall be refreshed annually and each auditable entity assessed for risk. High-risk entities shall be audited at least every ${days(r, 12, 24)} months.`],
    ['Reporting of Findings', (r) => `A draft report shall be issued within ${days(r, 10, 20)} working days of fieldwork completion, and management responses obtained within ${days(r, 10, 15)} working days.`],
    ['Follow-Up of Actions', (r) => `Agreed actions shall be tracked to closure. An overdue high-rated action shall be escalated to the Board Audit Committee at its next meeting.`],
    ['Independence', (r) => `Internal Audit shall not perform operational duties or design controls it will later audit. Audit staff shall not audit an area in which they worked in the preceding ${days(r, 12, 24)} months.`],
  ],
  digital: [
    ['Enrolment and Activation', (r) => `Digital banking enrolment requires identity verification and activation through a one-time code delivered to the registered mobile number. An unactivated enrolment shall lapse after ${days(r, 7, 30)} days.`],
    ['Transaction Limits', (r) => `The default daily transfer limit is ${money(r, 2000, 10000, 500)} per customer. A higher limit requires branch verification and shall not exceed ${money(r, 20000, 60000, 5000)} per day.`],
    ['Device Binding', (r) => `A customer may bind up to ${days(r, 2, 5)} devices. Binding a new device requires re-authentication and shall trigger a notification to the registered contact details.`],
    ['Session Controls', (r) => `A session shall time out after ${days(r, 3, 15)} minutes of inactivity. ${days(r, 3, 5)} consecutive failed authentication attempts shall lock the profile pending verification.`],
    ['Service Availability', (r) => `Digital channels shall be available not less than ${pctOf(r, 98, 100)} of the time each calendar month, excluding notified maintenance windows announced at least ${days(r, 2, 7)} days in advance.`],
    ['Fraud Monitoring', (r) => `Transactions shall be scored in real time. A transaction breaching the fraud threshold shall be held for verification and released or rejected within ${days(r, 1, 2)} hours.`],
  ],
  risk: [
    ['Risk Appetite Statement', (r) => `The Board shall approve the risk appetite annually, expressed as quantitative limits for credit, market, liquidity and operational risk. Utilisation shall be reported monthly.`],
    ['Loss Event Reporting', (r) => `An operational risk loss event of ${money(r, 1000, 10000, 500)} or more shall be recorded in the loss database within ${days(r, 3, 10)} business days, including root cause and remediation.`],
    ['Key Risk Indicators', (r) => `Each division shall maintain key risk indicators with defined thresholds. A red indicator shall be escalated to the Risk Management Committee at its next meeting and remediated within ${days(r, 30, 90)} days.`],
    ['Risk and Control Assessment', (r) => `Each business unit shall perform a risk and control self-assessment at least every ${days(r, 6, 12)} months, validated independently by the Risk Division.`],
    ['New Product Approval', (r) => `A new product or material change shall not launch without risk, compliance, legal, finance and operations sign-off, and a post-implementation review within ${days(r, 3, 6)} months.`],
    ['Outsourcing Risk', (r) => `A material outsourcing arrangement requires Board notification, a documented exit plan, and annual performance review against agreed service levels.`],
  ],
  customer: [
    ['Complaint Acknowledgement', (r) => `A complaint shall be acknowledged within ${days(r, 1, 3)} business days and resolved within ${days(r, 7, 21)} business days. Where more time is needed, the customer shall be informed of the reason and expected date.`],
    ['Escalation Path', (r) => `An unresolved complaint shall be escalated to the ${pick(r, ROLES)} after ${days(r, 10, 20)} business days, and the customer informed of their right to approach the regulator.`],
    ['Service Standards', (r) => `Counter waiting time shall not exceed ${days(r, 10, 20)} minutes at ${pctOf(r, 80, 95)} of measured intervals. Account opening shall be completed within ${days(r, 1, 3)} business days of complete documentation.`],
    ['Fee Transparency', (r) => `All fees and charges shall be disclosed before a service is provided and displayed at every branch and on the Bank website. A fee increase requires ${days(r, 15, 30)} days prior notice to customers.`],
    ['Vulnerable Customers', (r) => `Staff shall provide assistance to customers with disability, limited literacy or advanced age, including reading documents aloud and permitting a witnessed thumbprint in place of a signature.`],
  ],
  branch: [
    ['Branch Opening Hours', (r) => `Branches shall open to the public for not less than ${days(r, 6, 8)} hours on each business day. Any temporary closure requires the approval of the Head of Operations and public notice.`],
    ['Physical Security', (r) => `Each branch shall maintain functioning alarms, closed circuit television with ${days(r, 30, 90)} days of retained footage, and a duress facility at every teller position, tested monthly.`],
    ['Key Management', (r) => `Branch keys shall be held under dual control with a documented register. Loss of a key shall be reported immediately and the affected lock replaced within ${days(r, 1, 3)} business days.`],
    ['Robbery Response', (r) => `Staff shall comply with the demands of a perpetrator and shall not resist. The silent alarm shall be activated where safe. Security and the Police shall be notified within ${days(r, 15, 30)} minutes.`],
    ['Branch Cash Ordering', (r) => `Cash orders shall be placed at least ${days(r, 1, 3)} business days in advance and shall not cause the branch holding to exceed its insured limit.`],
  ],

  /* ==================================================================== *
   * PPCBank product families.
   *
   * Everything above is generic banking subject matter. These families name
   * the ACTUAL products published on ppcbank.com.kh — Heng Heng, Piggy Bank,
   * Buddy Bank, Songkhoem, Annatean Rohas, SME 100/300/700/1000, smartBiz,
   * PPCBank KHQR, Global Easy Transfer, Visa Prestige Plus, CSS Card,
   * PPCBank Pay, the Korea/Japan/China desks.
   *
   * This matters for retrieval, not just for looks. Staff ask questions in the
   * bank's own vocabulary ("what is the minimum for Heng Heng?", "can SME 700
   * be topped up?"). A corpus of generically-titled documents gives those
   * questions nothing distinctive to match on, and the retriever falls back to
   * whichever document is vaguely about deposits. Product names are the
   * highest-signal terms a policy library has.
   * ==================================================================== */
  ppcsavings: [
    ['Heng Heng Account Terms', (r) => `The Heng Heng Account requires a minimum opening deposit of ${money(r, 100, 500, 50)} and pays interest monthly on the average daily balance. The account is available in Khmer Riel and United States Dollar, and no monthly maintenance fee is charged while the balance remains above ${money(r, 100, 300, 50)}.`],
    ['VIP Savings Account Eligibility', (r) => `The VIP Savings Account is offered to customers maintaining a relationship balance of not less than ${money(r, 50000, 200000, 10000)}. Eligibility shall be reviewed every ${days(r, 6, 12)} months and the account converted to a standard Savings Account where the qualifying balance is not maintained for ${days(r, 2, 3)} consecutive quarters.`],
    ['Junior Savings Account Guardianship', (r) => `A Junior Savings Account shall be opened in the name of a minor under the age of ${15 + Math.floor(r() * 4)} with a parent or legal guardian as signatory. Withdrawals require the guardian signature until the account holder reaches the age of majority, when the account converts automatically to a Savings Account.`],
    ['Buddy Bank Shared Account', (r) => `A Buddy Bank shared account may be opened by between two and ${days(r, 5, 10)} named members, each of whom sees every transaction. A withdrawal exceeding ${money(r, 500, 3000, 100)} requires confirmation by the account creator, and any member may leave the account after settlement of their share.`],
    ['Piggy Bank Deposit Terms', (r) => `The Piggy Bank Account accepts any deposit amount with no fixed monthly commitment and pays a tiered rate rising with the balance held. A withdrawal within the first ${days(r, 3, 6)} months of opening forfeits accrued interest for the current period but never reduces the principal.`],
    ['SongKhoem Installment Deposit', (r) => `A SongKhoem Installment plan commits the customer to a fixed monthly deposit of not less than ${money(r, 50, 200, 25)} for a term of between ${days(r, 12, 24)} and ${days(r, 36, 60)} months. Two consecutive missed installments suspend the contractual rate and the plan reverts to the prevailing Savings Account rate.`],
    ['Fixed Deposit Early Withdrawal', (r) => `A Fixed Deposit broken before maturity is paid at the Savings Account rate for the period actually held, less an administrative charge of ${money(r, 5, 25, 5)}. Partial withdrawal is not permitted; the deposit shall be broken in full and a new deposit placed for any remaining balance.`],
  ],
  ppcloan: [
    ['Songkhoem Loan Eligibility', (r) => `A Songkhoem Loan is available to salaried applicants with not less than ${days(r, 6, 12)} months of continuous employment and salary credited to a PPCBank account. The maximum facility is ${money(r, 5000, 25000, 1000)} over a term not exceeding ${days(r, 24, 60)} months, unsecured.`],
    ['Annatean Rohas Terms', (r) => `Annatean Rohas provides emergency financing of up to ${money(r, 1000, 5000, 500)} disbursed within ${days(r, 1, 3)} business days of complete application. Only one Annatean Rohas facility may be outstanding per customer at any time, and settlement in full is required before a further facility is considered.`],
    ['Car for Cash Refinancing', (r) => `Car for Cash advances against a vehicle already owned by the applicant, up to ${pctOf(r, 50, 70)} of the assessed market value of a vehicle not older than ${days(r, 5, 10)} years. The Bank shall hold the original registration certificate for the duration of the facility.`],
    ['Home Improvement Loan Limits', (r) => `A Home Improvement Loan is capped at ${money(r, 20000, 60000, 5000)} or ${pctOf(r, 20, 40)} of the current valuation of the property, whichever is lower. Disbursement is made in stages against contractor invoices, with the final ${pctOf(r, 10, 20)} released only on completion.`],
    ['Loan Against Deposit Margin', (r) => `A Loan Against Deposit may be granted up to ${pctOf(r, 80, 95)} of the pledged deposit value. The pledged deposit shall be blocked for the full term and the facility rate shall be not less than the deposit rate plus ${pctOf(r, 1, 3)}.`],
    ['Home Loan Tenor and Age', (r) => `A Home Loan term shall not exceed ${days(r, 15, 25)} years and shall not extend beyond the applicant reaching the age of ${60 + Math.floor(r() * 6)}. Where the term would extend beyond that age, a co-borrower meeting the income criteria in their own right is required.`],
  ],
  // The four tiers live in two documents (100/300 and 700/1000), so this bank is
  // shared by exactly two titles and each wins the two tiers it is named after.
  ppcsmetier: [
    ['SME 100 Facility', (r) => `The SME 100 facility provides up to USD 100,000 to a business trading for not less than ${days(r, 12, 24)} months, secured by a business guarantee and, where the facility exceeds ${money(r, 50000, 80000, 10000)}, by tangible collateral. Approval authority rests with the Head of SME Banking.`],
    ['SME 300 Facility', (r) => `The SME 300 facility provides above USD 100,000 and up to USD 300,000. Audited or management accounts for the last ${days(r, 2, 3)} financial years are required, and the debt service coverage ratio shall not be below one point two five at approval.`],
    ['SME 700 Facility', (r) => `The SME 700 facility provides above USD 300,000 and up to USD 700,000, and requires Credit Committee approval, a site visit recorded in the file, and collateral coverage of not less than ${pctOf(r, 100, 130)} of the facility amount.`],
    ['SME 1000 Facility', (r) => `The SME 1000 facility provides above USD 700,000 and up to USD 1,000,000. It requires Credit Committee approval, an independent valuation not older than ${days(r, 3, 12)} months, and annual review with interim financial reporting every ${days(r, 3, 6)} months.`],
  ],
  ppcsmegov: [
    ['Programme Eligibility', (r) => `The SME Banking programme is open to a registered business with annual turnover between ${money(r, 50000, 150000, 10000)} and USD 5,000,000, holding a current account with the Bank. A start-up trading for less than ${days(r, 6, 12)} months is outside the programme.`],
    ['Portfolio Concentration', (r) => `Exposure to any single economic sector within the SME portfolio shall not exceed ${pctOf(r, 20, 35)} of the total SME book. Utilisation is reported to the Credit Committee monthly.`],
    ['Programme Pricing', (r) => `Pricing shall not fall below the internal funding cost plus the risk premium for the assigned rating. Any exception requires the written approval of the Head of SME Banking and is reported quarterly.`],
    ['Annual Programme Review', (r) => `The programme, including tier limits and eligibility, shall be reviewed at least every ${days(r, 12, 18)} months against portfolio performance, and amendments approved by the Credit Committee.`],
  ],
  ppcsmedigital: [
    ['smartBiz Enrolment', (r) => `smartBiz enrolment requires a company resolution naming authorised users and their transaction limits. A maker-checker workflow is mandatory for any payment above ${money(r, 2000, 20000, 1000)}, and the primary administrator shall not also hold approver rights.`],
    ['smartBiz User Administration', (r) => `A smartBiz user leaving the company shall be disabled within ${days(r, 1, 2)} business days of written notice. The company administrator shall recertify the user list at least every ${days(r, 6, 12)} months.`],
    ['smartPay Merchant Settlement', (r) => `smartPay collections are settled to the merchant account within ${days(r, 1, 2)} business days of the transaction date. Settlement may be withheld where the merchant chargeback ratio exceeds ${pctOf(r, 1, 3)} of monthly volume.`],
    ['smartPay Refund Handling', (r) => `A merchant refund shall be initiated through smartPay and not by direct transfer, so the original transaction is matched. A refund exceeding the original amount shall be rejected by the platform.`],
    ['Payroll Service Onboarding', (r) => `A Payroll mandate shall be received not less than ${days(r, 2, 5)} business days before the intended credit date. Salary files failing validation shall be returned to the employer the same business day with the rejected records identified.`],
    ['Payroll Off-Cycle Runs', (r) => `An off-cycle payroll run requires written instruction from an authorised officer of the employer and shall be funded in full before processing. Off-cycle runs are not netted against the next scheduled cycle.`],
  ],
  ppcqr: [
    ['PPCBank KHQR Merchant Registration', (r) => `A merchant accepting PPCBank KHQR shall be registered with a verified business address and a settlement account held with the Bank. The static QR code issued is unique to the merchant outlet and shall not be reproduced or transferred to another outlet.`],
    ['KHQR Transaction Limits', (r) => `A KHQR payment initiated by a personal customer is limited to ${money(r, 1000, 5000, 500)} per transaction and ${money(r, 5000, 20000, 1000)} per day. A merchant may request a higher receiving limit subject to enhanced due diligence.`],
    ['KHQR Payment Notification', (r) => `A merchant subscribing to KHQR Payment Notification shall receive confirmation of each credit in real time through the mobile application and, where subscribed, a sound-box announcement. Failure of a notification does not invalidate a settled payment.`],
    ['International Cross Border QR Payment', (r) => `Cross-border QR payments are available only in the corridors published by the Bank and are subject to the daily limit of the receiving scheme. The rate applied is the Bank published cross-border rate at the time of authorisation, disclosed to the customer before confirmation.`],
    ['Fast Account e-KYC Limits', (r) => `An account opened through Fast Account e-KYC is subject to a balance ceiling of ${money(r, 2000, 8000, 500)} and an aggregate monthly turnover ceiling of ${money(r, 5000, 20000, 1000)} until identity is verified in person at a branch. Cross-border transfers are not permitted before branch verification.`],
  ],
  ppctransfer: [
    ['Global Easy Transfer Limits', (r) => `Global Easy Transfer supports outward transfers to the published list of destination countries with a per-transaction limit of ${money(r, 3000, 10000, 500)} and a daily limit of ${money(r, 10000, 30000, 1000)}. The fee and the applied rate shall be shown to the customer before confirmation.`],
    ['Korea Corridor Transfers', (r) => `Transfers between Cambodia and South Korea are processed through the Bank Korean partner arrangements with same-day value where instructions are received before the corridor cut-off. Beneficiary name and account number shall match exactly; a mismatch shall be returned rather than amended by the Bank.`],
    ['Western Union Payout', (r) => `A Western Union payout requires the money transfer control number, valid photographic identification and a signed receipt. A payout of ${money(r, 3000, 10000, 500)} or more requires supervisory authorisation recorded in the branch register.`],
    ['UPI Money Express', (r) => `UPI Money Express transfers are subject to the corridor limits of the originating operator. Where a transfer is unclaimed for ${days(r, 30, 90)} days, the funds shall be returned to the sending operator and the customer notified.`],
    ['SWIFT International Transfer', (r) => `An outward SWIFT transfer requires the beneficiary bank identifier code, full beneficiary address and a stated purpose of payment. Charges may be borne by the sender, the beneficiary or shared, and the election shall be recorded on the instruction.`],
  ],
  ppccard: [
    ['Visa Prestige Plus Privileges', (r) => `Visa Prestige Plus is issued to customers maintaining a qualifying relationship balance of not less than ${money(r, 20000, 100000, 5000)}. It carries airport lounge access, travel insurance and concierge privileges, which lapse if the qualifying balance is not maintained for ${days(r, 2, 3)} consecutive quarters.`],
    ['CSS Card Usage', (r) => `The CSS Card may be used for payment at any point-of-sale terminal and for cash withdrawal at automated teller machines throughout Cambodia. A withdrawal at a machine not operated by the Bank attracts a fee of ${money(r, 1, 5, 1)} per transaction in addition to any charge levied by the machine operator.`],
    ['Visa Virtual Debit Issuance', (r) => `A Visa Virtual Debit card is issued instantly through the mobile application for online use only and carries no physical form. The card may be frozen and the number regenerated by the customer at any time; a regenerated number invalidates all standing online authorisations.`],
    ['Visa Business Gold Credit Card', (r) => `A Visa Business Gold Credit Card is issued against a corporate facility with per-cardholder limits set by the company authorised officer. The company remains jointly liable for all cardholder spending, and a cardholder leaving the company shall have the card cancelled within ${days(r, 1, 3)} business days.`],
    ['POS Merchant Service Settlement', (r) => `Point-of-sale settlement is credited to the merchant account within ${days(r, 1, 3)} business days net of the agreed merchant discount rate. A terminal recording no transaction for ${days(r, 90, 180)} days may be recovered by the Bank after written notice.`],
  ],
  ppctrade: [
    ['Letter of Credit Issuance', (r) => `A documentary credit shall be issued only against an approved trade facility and a completed application specifying the documents required. The applicant shall provide margin of not less than ${pctOf(r, 10, 30)} in cash or an equivalent lien on deposit, unless the facility expressly waives margin.`],
    ['Document Examination Period', (r) => `Documents presented under a documentary credit shall be examined within five banking days following the day of presentation. A discrepancy shall be notified to the presenter in a single notice stating every discrepancy relied upon, and the documents held at the presenter disposal.`],
    ['Document Collection Handling', (r) => `Under a documentary collection the Bank acts as agent only and assumes no undertaking to pay. Documents shall be released against payment or against acceptance strictly in accordance with the collection instruction, and any deviation requires written amendment from the remitting bank.`],
    ['Bank Guarantee Issuance', (r) => `A bank guarantee shall state a definite expiry date and a maximum amount, and shall not be issued on an open-ended basis. Counter-indemnity from the applicant is mandatory, and a guarantee exceeding ${money(r, 200000, 800000, 50000)} requires Credit Committee approval.`],
    ['Escrow Service Terms', (r) => `An escrow arrangement requires a tripartite agreement reviewed by the Legal Division, specifying the release conditions and the evidence required to establish them. The Bank shall release funds only on the stated conditions and shall not arbitrate a dispute between the parties.`],
    ['Trade Sanctions Screening', (r) => `Every trade transaction shall be screened for vessel, port, goods and counterparty sanctions exposure before issuance or payment. A dual-use goods indication shall be escalated to the Head of Compliance and shall not be processed on the authority of the trade unit alone.`],
  ],
  ppcfintech: [
    ['PPCBank Pay Gateway Onboarding', (r) => `A merchant integrating PPCBank Pay shall complete technical certification in the sandbox environment before production credentials are issued. Production access requires a signed merchant agreement, a verified callback endpoint served over transport layer security, and a named technical contact.`],
    ['PPCBank API Suites Access', (r) => `Access to PPCBank API Suites is granted per client application with a scoped credential. Credentials shall be rotated at least every ${days(r, 6, 12)} months, and a credential suspected of exposure shall be revoked immediately without notice to the client.`],
    ['API Rate Limits', (r) => `A production client is limited to ${days(r, 30, 120)} requests per minute per endpoint unless a higher limit is agreed in writing. Sustained breach of the limit may result in throttling, and repeated breach in suspension of the credential.`],
    ['Webhook Delivery and Retry', (r) => `Payment notifications are delivered by webhook and retried with increasing intervals for up to ${days(r, 6, 24)} hours. The merchant remains responsible for reconciling by query where a webhook is not received, and a settled payment is not reversed by a failed notification.`],
    ['Merchant Settlement Cycle', (r) => `Gateway collections are settled on the next business day for domestic card and KHQR transactions, and within ${days(r, 2, 4)} business days for cross-border card transactions. A settlement held for review shall be released or explained within ${days(r, 2, 5)} business days.`],
  ],
  ppcdesk: [
    ['Korea Desk Service Standard', (r) => `The Korea Desk provides Korean-language service to Korean corporate and individual customers. A written enquiry received in Korean shall be answered in Korean within ${days(r, 1, 3)} business days, and any document requiring signature shall be provided with a Korean translation alongside the Khmer or English original.`],
    ['Japan Desk Service Standard', (r) => `The Japan Desk provides Japanese-language service and shall maintain at least one Japanese-speaking officer available during branch hours. Account opening documentation for Japanese corporate customers shall be prepared in both Japanese and English.`],
    ['China Desk Service Standard', (r) => `The China Desk provides Chinese-language service to Chinese corporate and individual customers, including support for cross-border payment enquiries. Enquiries requiring credit or compliance decisions shall be referred to the responsible division and not decided by the desk.`],
    ['Governing Language of Documents', (r) => `Where a customer document is issued in more than one language, the Khmer text governs in the event of inconsistency unless the agreement expressly provides otherwise. A translation shall be certified by the translator and retained with the original for ${days(r, 5, 10)} years.`],
    ['Translation of Internal Policy', (r) => `An internal policy issued in Korean or English shall be translated before it takes effect where staff required to apply it do not read the language of issue. The translated version shall carry the same revision number as the original and shall be superseded at the same time.`],
  ],
};

// ---------------------------------------------------------------- catalogue
// dept, type, title, subject keys. Titles are the kind a real bank actually has.
const CATALOG = [
  // Compliance
  ['CMP', 'POL', 'Sanctions Compliance Policy', ['aml']],
  ['CMP', 'POL', 'Anti-Bribery and Corruption Policy', ['legal', 'risk']],
  ['CMP', 'GDL', 'Customer Due Diligence Guideline', ['kyc']],
  ['CMP', 'GDL', 'Enhanced Due Diligence Guideline', ['kyc', 'aml']],
  ['CMP', 'SOP', 'Suspicious Transaction Reporting SOP', ['aml']],
  ['CMP', 'SOP', 'Regulatory Reporting SOP', ['legal', 'risk']],
  ['CMP', 'GDL', 'Politically Exposed Persons Guideline', ['aml', 'kyc']],
  ['CMP', 'MAN', 'Compliance Monitoring Manual', ['aml', 'risk']],
  ['CMP', 'POL', 'Whistleblower Protection Policy', ['legal', 'hr']],
  ['CMP', 'GDL', 'Correspondent Banking Guideline', ['aml']],
  ['CMP', 'SOP', 'Account Freezing and Unfreezing SOP', ['aml', 'ops']],
  ['CMP', 'POL', 'Conflict of Interest Policy', ['legal', 'hr']],
  // Credit
  ['CRE', 'POL', 'Credit Risk Management Policy', ['credit', 'risk']],
  ['CRE', 'POL', 'Loan Classification and Provisioning Policy', ['npl']],
  ['CRE', 'GDL', 'Retail Lending Guideline', ['credit']],
  ['CRE', 'GDL', 'Corporate Lending Guideline', ['credit']],
  ['CRE', 'POL', 'Collateral Management Policy', ['collateral']],
  ['CRE', 'GDL', 'Property Valuation Guideline', ['collateral']],
  ['CRE', 'SOP', 'Credit Application Processing SOP', ['credit']],
  ['CRE', 'SOP', 'Loan Restructuring SOP', ['npl', 'credit']],
  ['CRE', 'MAN', 'Credit Administration Manual', ['credit', 'collateral']],
  ['CRE', 'GDL', 'Recovery and Write-Off Guideline', ['npl']],
  ['CRE', 'POL', 'Related Party Lending Policy', ['credit', 'legal']],
  // Operations
  ['OPS', 'POL', 'Cash Management Policy', ['ops']],
  ['OPS', 'SOP', 'Account Opening SOP', ['kyc', 'ops']],
  ['OPS', 'SOP', 'Account Closure SOP', ['ops', 'customer']],
  ['OPS', 'SOP', 'Cheque Processing SOP', ['ops']],
  ['OPS', 'SOP', 'Standing Instruction Processing SOP', ['ops']],
  ['OPS', 'GDL', 'Dormant Account Management Guideline', ['ops']],
  ['OPS', 'MAN', 'Teller Operations Manual', ['ops', 'branch']],
  ['OPS', 'SOP', 'Daily Reconciliation SOP', ['ops', 'fin']],
  ['OPS', 'GDL', 'Signature Verification Guideline', ['ops']],
  ['OPS', 'POL', 'Transaction Authorisation Policy', ['ops', 'risk']],
  ['OPS', 'SOP', 'Inward Remittance Processing SOP', ['fx', 'ops']],
  ['OPS', 'GDL', 'Suspense Account Guideline', ['ops', 'fin']],
  // Human Resources
  ['HRM', 'POL', 'Recruitment and Selection Policy', ['hr']],
  ['HRM', 'POL', 'Performance Management Policy', ['hr']],
  ['HRM', 'POL', 'Disciplinary and Grievance Policy', ['hr']],
  ['HRM', 'GDL', 'Remuneration and Benefits Guideline', ['hr', 'fin']],
  ['HRM', 'POL', 'Anti-Harassment Policy', ['hr', 'legal']],
  ['HRM', 'SOP', 'Onboarding and Exit SOP', ['hr', 'it']],
  ['HRM', 'GDL', 'Training and Development Guideline', ['hr']],
  ['HRM', 'POL', 'Working Hours and Overtime Policy', ['hr']],
  ['HRM', 'GDL', 'Secondment and Transfer Guideline', ['hr']],
  ['HRM', 'POL', 'Occupational Health and Safety Policy', ['hr', 'branch']],
  // IT & Security
  ['ITS', 'POL', 'Information Security Policy', ['sec', 'it']],
  ['ITS', 'POL', 'Access Control Policy', ['it']],
  ['ITS', 'POL', 'Acceptable Use Policy', ['it', 'hr']],
  ['ITS', 'SOP', 'Change Management SOP', ['it']],
  ['ITS', 'SOP', 'Incident Response SOP', ['sec']],
  ['ITS', 'POL', 'Business Continuity Policy', ['sec', 'risk']],
  ['ITS', 'GDL', 'Backup and Recovery Guideline', ['it']],
  ['ITS', 'GDL', 'Cryptography and Key Management Guideline', ['sec', 'it']],
  ['ITS', 'POL', 'Third Party and Cloud Security Policy', ['sec', 'risk']],
  ['ITS', 'MAN', 'IT Operations Manual', ['it']],
  // Risk
  ['RSK', 'POL', 'Enterprise Risk Management Policy', ['risk']],
  ['RSK', 'POL', 'Operational Risk Management Policy', ['risk']],
  ['RSK', 'GDL', 'Risk and Control Self-Assessment Guideline', ['risk']],
  ['RSK', 'GDL', 'Key Risk Indicator Guideline', ['risk']],
  ['RSK', 'POL', 'New Product Approval Policy', ['risk', 'legal']],
  ['RSK', 'POL', 'Outsourcing and Vendor Risk Policy', ['risk', 'sec']],
  ['RSK', 'GDL', 'Loss Event Reporting Guideline', ['risk']],
  ['RSK', 'POL', 'Stress Testing Policy', ['risk', 'treasury']],
  ['RSK', 'GDL', 'Fraud Risk Management Guideline', ['risk', 'digital']],
  ['RSK', 'MAN', 'Risk Appetite Framework Manual', ['risk']],
  // Finance
  ['FIN', 'POL', 'Expense and Authorisation Policy', ['fin']],
  ['FIN', 'POL', 'Fixed Asset Management Policy', ['fin']],
  ['FIN', 'SOP', 'Month End Closing SOP', ['fin']],
  ['FIN', 'GDL', 'Budgeting and Forecasting Guideline', ['fin']],
  ['FIN', 'POL', 'Taxation Policy', ['fin', 'legal']],
  ['FIN', 'GDL', 'Petty Cash Guideline', ['fin', 'ops']],
  ['FIN', 'MAN', 'Chart of Accounts Manual', ['fin']],
  ['FIN', 'POL', 'Capital Management Policy', ['fin', 'treasury']],
  // Treasury
  ['TRE', 'POL', 'Liquidity Risk Management Policy', ['treasury']],
  ['TRE', 'POL', 'Investment Policy', ['treasury']],
  ['TRE', 'GDL', 'Dealing Room Guideline', ['treasury']],
  ['TRE', 'POL', 'Interest Rate Risk Policy', ['treasury', 'risk']],
  ['TRE', 'SOP', 'Deal Confirmation and Settlement SOP', ['treasury', 'ops']],
  ['TRE', 'GDL', 'Counterparty Limit Guideline', ['treasury', 'risk']],
  ['TRE', 'POL', 'Asset and Liability Management Policy', ['treasury']],
  ['TRE', 'GDL', 'Funds Transfer Pricing Guideline', ['treasury', 'fin']],
  // FX Business — trade finance moved to its own division (see below), which is
  // how ppcbank.com.kh presents it.
  ['FXB', 'POL', 'Foreign Exchange Policy', ['fx', 'treasury']],
  ['FXB', 'SOP', 'Outward Remittance SOP', ['fx']],
  ['FXB', 'SOP', 'Currency Exchange Counter SOP', ['fx', 'branch']],
  ['FXB', 'POL', 'Cross-Border Transaction Policy', ['fx', 'aml']],
  // Card Business
  ['CRD', 'POL', 'Card Operations Policy', ['cards']],
  ['CRD', 'SOP', 'Card Dispute and Chargeback SOP', ['cards', 'customer']],
  ['CRD', 'GDL', 'Merchant Acquiring Guideline', ['cards']],
  ['CRD', 'GDL', 'Debit Card Issuance Guideline', ['cards']],
  ['CRD', 'POL', 'Card Fraud Prevention Policy', ['cards', 'risk']],
  ['CRD', 'SOP', 'ATM Operations SOP', ['cards', 'ops']],
  // Branch Banking
  ['BRN', 'POL', 'Branch Operations Policy', ['branch', 'ops']],
  ['BRN', 'SOP', 'Branch Opening and Closing SOP', ['branch']],
  ['BRN', 'POL', 'Physical Security Policy', ['branch', 'sec']],
  ['BRN', 'GDL', 'Branch Service Standards Guideline', ['customer', 'branch']],
  ['BRN', 'SOP', 'Cash in Transit SOP', ['branch', 'ops']],
  ['BRN', 'GDL', 'Branch Marketing Display Guideline', ['customer', 'branch']],
  ['BRN', 'MAN', 'Branch Manager Manual', ['branch', 'ops']],
  ['BRN', 'SOP', 'Safe Deposit Box SOP', ['branch', 'ops']],
  // Digital Banking
  ['DIG', 'POL', 'Digital Channels Policy', ['digital']],
  ['DIG', 'GDL', 'Mobile Banking Guideline', ['digital']],
  ['DIG', 'GDL', 'Internet Banking Guideline', ['digital']],
  ['DIG', 'SOP', 'Digital Onboarding SOP', ['digital', 'kyc']],
  ['DIG', 'POL', 'Electronic Payment Policy', ['digital', 'ops']],
  ['DIG', 'GDL', 'QR Payment Guideline', ['digital']],
  ['DIG', 'SOP', 'Digital Fraud Monitoring SOP', ['digital', 'risk']],
  ['DIG', 'GDL', 'Customer Digital Support Guideline', ['digital', 'customer']],
  // Legal
  ['LEG', 'POL', 'Contract Management Policy', ['legal']],
  ['LEG', 'POL', 'Data Protection and Privacy Policy', ['legal', 'sec']],
  ['LEG', 'GDL', 'Signing Authority Guideline', ['legal', 'fin']],
  ['LEG', 'SOP', 'Litigation Management SOP', ['legal']],
  ['LEG', 'GDL', 'Regulatory Correspondence Guideline', ['legal']],
  // Procurement
  ['PRC', 'POL', 'Procurement Policy', ['fin']],
  ['PRC', 'GDL', 'Vendor Selection Guideline', ['fin', 'risk']],
  ['PRC', 'SOP', 'Tender Evaluation SOP', ['fin']],
  ['PRC', 'GDL', 'Vendor Performance Review Guideline', ['risk', 'fin']],
  // Internal Audit
  ['AUD', 'POL', 'Internal Audit Charter', ['audit']],
  ['AUD', 'MAN', 'Internal Audit Manual', ['audit']],
  ['AUD', 'GDL', 'Audit Finding Rating Guideline', ['audit', 'risk']],
  ['AUD', 'SOP', 'Audit Follow-Up SOP', ['audit']],
  // Customer Service
  ['OPS', 'POL', 'Complaint Handling Policy', ['customer']],
  ['OPS', 'GDL', 'Customer Communication Guideline', ['customer']],

  /* ==================================================================== *
   * PPCBank named products — titles taken from ppcbank.com.kh so a staff
   * question in the bank's own vocabulary lands on the right document.
   * ==================================================================== */
  // Each product document wins its OWN defining clause (pass 1 awards them
  // exclusively) and fills out its body from generic secondary subjects, whose
  // clauses are peripheral by construction. That is how a real library reads: one
  // authoritative rule per product, surrounded by the standard operating text.
  //
  // Deposit products
  ['OPS', 'GDL', 'Heng Heng Account Guideline', ['ppcsavings', 'ops', 'customer']],
  ['OPS', 'GDL', 'Piggy Bank Account Guideline', ['ppcsavings', 'ops', 'customer']],
  ['OPS', 'GDL', 'Buddy Bank Shared Account Guideline', ['ppcsavings', 'kyc', 'ops']],
  ['OPS', 'GDL', 'Junior Savings Account Guideline', ['ppcsavings', 'kyc', 'customer']],
  ['OPS', 'GDL', 'VIP Savings Account Guideline', ['ppcsavings', 'customer', 'ops']],
  ['OPS', 'SOP', 'SongKhoem Installment Deposit SOP', ['ppcsavings', 'ops', 'fin']],
  ['OPS', 'GDL', 'Fixed Deposit Guideline', ['ppcsavings', 'treasury', 'ops']],
  // Personal loan products
  ['CRE', 'GDL', 'Songkhoem Loan Guideline', ['ppcloan', 'credit', 'npl']],
  ['CRE', 'GDL', 'Annatean Rohas Loan Guideline', ['ppcloan', 'credit', 'customer']],
  ['CRE', 'GDL', 'Car for Cash Guideline', ['ppcloan', 'collateral', 'credit']],
  ['CRE', 'GDL', 'Home Improvement Loan Guideline', ['ppcloan', 'credit', 'collateral']],
  ['CRE', 'GDL', 'Loan Against Deposit Guideline', ['ppcloan', 'collateral', 'ops']],
  ['CRE', 'GDL', 'Home Loan Guideline', ['ppcloan', 'collateral', 'credit']],
  // SME Banking
  ['SME', 'POL', 'SME Banking Programme Policy', ['ppcsmegov', 'credit', 'risk']],
  ['SME', 'GDL', 'SME 100 and SME 300 Facility Guideline', ['ppcsmetier', 'credit', 'collateral']],
  ['SME', 'GDL', 'SME 700 and SME 1000 Facility Guideline', ['ppcsmetier', 'collateral', 'credit']],
  ['SME', 'SOP', 'smartBiz Enrolment SOP', ['ppcsmedigital', 'digital', 'ops']],
  ['SME', 'GDL', 'smartPay Merchant Guideline', ['ppcsmedigital', 'ppcfintech', 'ops']],
  ['SME', 'GDL', 'Payroll Service Guideline', ['ppcsmedigital', 'ops', 'hr']],
  // Digital / QR
  ['DIG', 'GDL', 'PPCBank KHQR Guideline', ['ppcqr', 'digital', 'ops']],
  ['DIG', 'SOP', 'Fast Account e-KYC SOP', ['ppcqr', 'kyc', 'digital']],
  ['DIG', 'GDL', 'Cross Border QR Payment Guideline', ['ppcqr', 'fx', 'digital']],
  ['DIG', 'GDL', 'Goodie Market Rewards Guideline', ['ppcqr', 'customer', 'digital']],
  // Transfers
  ['FXB', 'GDL', 'Global Easy Transfer Guideline', ['ppctransfer', 'fx', 'digital']],
  ['FXB', 'SOP', 'Korea Corridor Remittance SOP', ['ppctransfer', 'fx', 'ops']],
  ['FXB', 'GDL', 'Western Union Service Guideline', ['ppctransfer', 'ops', 'branch']],
  ['FXB', 'GDL', 'UPI Money Express Guideline', ['ppctransfer', 'fx', 'customer']],
  // Cards
  ['CRD', 'GDL', 'Visa Prestige Plus Guideline', ['ppccard', 'customer', 'cards']],
  ['CRD', 'GDL', 'CSS Card Guideline', ['ppccard', 'cards', 'ops']],
  ['CRD', 'GDL', 'Visa Virtual Debit Guideline', ['ppccard', 'digital', 'cards']],
  ['CRD', 'GDL', 'Visa Business Gold Credit Card Guideline', ['ppccard', 'cards', 'credit']],
  ['CRD', 'SOP', 'POS Merchant Service SOP', ['ppccard', 'ppcfintech', 'ops']],
  // Trade Finance
  ['TRF', 'POL', 'Trade Finance Policy', ['ppctrade', 'fx', 'credit']],
  ['TRF', 'GDL', 'Letter of Credit Guideline', ['ppctrade', 'fx', 'ops']],
  ['TRF', 'SOP', 'Document Collection SOP', ['ppctrade', 'ops', 'fx']],
  ['TRF', 'GDL', 'Bank Guarantee Guideline', ['ppctrade', 'credit', 'legal']],
  ['TRF', 'GDL', 'Escrow Service Guideline', ['ppctrade', 'legal', 'ops']],
  ['TRF', 'MAN', 'Trade Operations Manual', ['ppctrade', 'ops', 'aml']],
  // FinTech
  ['FTC', 'POL', 'PPCBank Pay Payment Gateway Policy', ['ppcfintech', 'digital', 'risk']],
  ['FTC', 'GDL', 'PPCBank API Suites Guideline', ['ppcfintech', 'it', 'digital']],
  ['FTC', 'SOP', 'Gateway Merchant Settlement SOP', ['ppcfintech', 'ops', 'fin']],
  ['FTC', 'GDL', 'API Security and Credential Guideline', ['ppcfintech', 'sec', 'it']],
  // Foreign Desk
  ['FRD', 'GDL', 'Korea Desk Service Guideline', ['ppcdesk', 'customer', 'kyc']],
  ['FRD', 'GDL', 'Japan and China Desk Service Guideline', ['ppcdesk', 'customer', 'branch']],
  ['FRD', 'POL', 'Document Language and Translation Policy', ['ppcdesk', 'legal', 'ops']],
];

const KIND = { POL: 'Policy', GDL: 'Guideline', SOP: 'Standard Operating Procedure', MAN: 'Manual' };
const DEPT_NAME = {
  CMP: 'Compliance', CRE: 'Credit', OPS: 'Operations', HRM: 'Human Resources',
  ITS: 'IT and Security', RSK: 'Risk Management', FIN: 'Finance', TRE: 'Treasury',
  FXB: 'FX Business', CRD: 'Card Business', BRN: 'Branch Banking', DIG: 'Digital Banking',
  LEG: 'Legal', PRC: 'Procurement', AUD: 'Internal Audit',
  // PPCBank presents these as distinct businesses on its own site.
  TRF: 'Trade Finance', FTC: 'FinTech', SME: 'SME Banking', FRD: 'Foreign Desk',
};

/**
 * A closing sentence that anchors a clause to ITS OWN document.
 *
 * Without this, drawing clauses from a shared bank produced byte-identical
 * clause text in as many as 19 different documents — which is not how a real
 * policy library looks, and which actively defeats retrieval: an identical
 * clause in 19 documents matches every one of them equally well, so document
 * selection has nothing to discriminate on. Real policies do state their own
 * scope and owner, so anchoring is both more realistic and more useful.
 */
const ANCHORS = [
  (c) => `Within the scope of ${c.subject}, responsibility for this requirement rests with the ${c.owner}.`,
  (c) => `This requirement applies to ${c.subject} across all branches and subsidiaries, and is monitored by the ${c.owner}.`,
  (c) => `Evidence of compliance with this Article in relation to ${c.subject} shall be retained by the ${c.owner}.`,
  (c) => `Questions on the application of this Article to ${c.subject} shall be referred to the ${c.owner} before any action is taken.`,
  (c) => `The ${c.owner} shall verify adherence to this Article as part of its ${c.subject} control programme.`,
  (c) => `Any exception to this Article arising in ${c.subject} shall be escalated to the ${c.owner} and recorded.`,
];

// Per-subject dealing cursor, so clauses are distributed across the documents
// that share a subject instead of being duplicated among them.
const DEAL = new Map();
// subject -> set of bank indices claimed by some document as a primary-title
// match. Filled by a first pass before any document is built (see generateCorpus).
const PRIMARY_CLAIMED = new Map();

/** Which clauses of a subject bank does this title claim as its own? */
function primaryPicks(bank, title, want) {
  const titleWords = new Set(title.toLowerCase().match(/[a-z0-9]{3,}/g) || []);
  return bank.map((c, idx) => {
    const hw = c[0].toLowerCase().match(/[a-z0-9]{3,}/g) || [];
    return { idx, hits: hw.filter((w) => titleWords.has(w)).length };
  }).sort((a, b) => (b.hits - a.hits) || (a.idx - b.idx)).slice(0, want);
}

// key -> Map(clauseIndex -> owning document title). A primary clause belongs to
// exactly ONE document.
const PRIMARY_OWNER = new Map();

/**
 * Pass 1: award each primary clause to exactly one document.
 *
 * The earlier version let every document pick its own five best title matches
 * independently, which was fine while each subject bank had one or two documents
 * and wrong as soon as a family had several. Seven SME documents sharing one
 * clause bank each picked the "SME 700 Facility" clause, so the corpus contained
 * seven SME 700 rules with seven different collateral percentages — and an answer
 * quoted three of them side by side, contradicting itself. A real bank has one
 * authoritative rule per subject, in one document.
 *
 * So clauses are AWARDED: every document bids on every clause in its primary
 * bank, strongest title-to-heading match first, and a clause already awarded is
 * closed. A document that wins nothing falls back to dealing from whatever is
 * still unowned, and its remaining body comes from its secondary subjects (which
 * already take peripheral clauses only).
 */
function claimPrimaries() {
  PRIMARY_CLAIMED.clear();
  PRIMARY_OWNER.clear();
  DEAL.clear();

  const byKey = new Map();
  for (const [, , title, subjects] of CATALOG) {
    const key = subjects[0];
    if (!SUBJECTS[key]?.length) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(title);
  }

  for (const [key, titles] of byKey) {
    const bank = SUBJECTS[key];
    const owner = new Map();                       // clauseIdx -> title
    const held = new Map(titles.map((t) => [t, []]));
    // Share the bank rather than letting the first documents take everything:
    // with 7 clauses and 5 documents, 5 each is impossible and 1–2 each is right.
    const cap = Math.max(1, Math.min(5, Math.floor(bank.length / titles.length) || 1));

    const bids = [];
    for (const t of titles) {
      const tw = new Set(t.toLowerCase().match(/[a-z0-9]{3,}/g) || []);
      bank.forEach((c, idx) => {
        const hw = c[0].toLowerCase().match(/[a-z0-9]{3,}/g) || [];
        const hits = hw.filter((w) => tw.has(w)).length;
        // A short heading matching wholly is a stronger claim than a long one
        // matching partly: "SME 700 Facility" beats "SME Relationship Manual".
        if (hits > 0) bids.push({ t, idx, hits, ratio: hits / hw.length });
      });
    }
    bids.sort((a, b) => (b.hits - a.hits) || (b.ratio - a.ratio) || (a.idx - b.idx));
    for (const b of bids) {
      if (owner.has(b.idx) || held.get(b.t).length >= cap) continue;
      owner.set(b.idx, b.t);
      held.get(b.t).push(b.idx);
    }

    // Anything still unowned is dealt out so no document ends up empty.
    const free = bank.map((_, i) => i).filter((i) => !owner.has(i));
    let c = 0;
    for (const t of titles) {
      while (held.get(t).length < cap && c < free.length) {
        owner.set(free[c], t);
        held.get(t).push(free[c]);
        c++;
      }
    }

    PRIMARY_OWNER.set(key, owner);
    // Every awarded clause is off limits to secondary subjects, as before.
    PRIMARY_CLAIMED.set(key, new Set(owner.keys()));
    HELD_BY_TITLE.set(key, held);
  }
}

// key -> Map(title -> [clauseIndex]) — what each document was awarded.
const HELD_BY_TITLE = new Map();

/* A document's own subject reads inside sentences ("...requirements for X..."),
 * so it is lowercased — which is right for "credit risk management" and wrong
 * for a product name. These are proper nouns and keep their capitalisation. */
const PROPER_NOUNS = ['PPCBank Pay', 'PPCBank KHQR', 'PPCBank', 'KHQR', 'Heng Heng', 'Piggy Bank',
  'Buddy Bank', 'Junior Savings', 'VIP Savings', 'SongKhoem', 'Songkhoem', 'Annatean Rohas',
  'Car for Cash', 'SME 1000', 'SME 700', 'SME 300', 'SME 100', 'SME', 'smartBiz', 'smartPay',
  'Global Easy Transfer', 'Western Union', 'UPI Money Express', 'Visa Prestige Plus', 'Visa Business Gold',
  'Visa Virtual Debit', 'Visa', 'CSS Card', 'Fast Account', 'e-KYC', 'Goodie Market',
  'Letter of Credit', 'Bank Guarantee', 'Escrow Service', 'API Suites', 'Korea Desk', 'Korea',
  'Japan', 'China', 'POS'];

function subjectOf(title) {
  let s = title.replace(/ (Policy|Guideline|Standard Operating Procedure|Manual|SOP|Charter)$/i, '').toLowerCase();
  for (const p of PROPER_NOUNS) {
    s = s.replace(new RegExp(p.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), p);
  }
  return s;
}

/** Build one document: chapters of clauses, deterministic from its identity. */
function buildDocument(entry, seq) {
  const [dept, type, title, subjects] = entry;
  const docCode = `${type}-${dept}-${String(seq).padStart(4, '0')}`;
  const r = mulberry32(hashStr(docCode + title));
  const ctx = {
    kind: KIND[type], subject: subjectOf(title),
    owner: `${DEPT_NAME[dept]} Division`,
  };

  // Every clause body is anchored to this document, so no two documents in the
  // corpus share identical clause text.
  const anchor = () => ANCHORS[Math.floor(r() * ANCHORS.length)](ctx);
  // Generic openers/closers are the document's own — each policy sets its own
  // review cycle and retention period, so these stay document-scoped.
  const body = (f) => `${f(r, ctx)} ${anchor()}`;
  /**
   * A subject clause states a RULE, and a rule has one set of numbers.
   *
   * Seeding the numbers on the document meant a clause carried by three
   * documents stated three different thresholds — so a question could be
   * answered with three citations that contradicted each other. Seeding them on
   * (subject, clause) instead makes the rule consistent wherever it appears,
   * while the document-scoped anchor sentence still keeps the text distinct so
   * retrieval has something to discriminate on.
   */
  const ruleBody = (f, key, idx) => `${f(mulberry32(hashStr(`rule:${key}:${idx}`)), ctx)} ${anchor()}`;

  // Chapter 1: general provisions (3 of the 4 generic openers).
  const opens = [...GENERIC_OPEN].sort(() => r() - 0.5).slice(0, 3);
  const chapters = [{ title: 'CHAPTER 1 — General Provisions', clauses: opens.map(([h, f]) => [h, body(f)]) }];

  // Chapters 2..n: subject matter, one chapter per subject key.
  //
  // Clauses are DEALT round-robin from each subject bank rather than sampled
  // randomly. Random sampling gave several documents sharing a subject the same
  // clauses — so a "Procurement Thresholds" clause turned up in a Funds Transfer
  // Pricing guideline as well as in the Procurement Policy, and the retriever
  // then had two equally good homes for one question. Dealing spreads a bank
  // across the documents that use it, and the PRIMARY subject supplies most of
  // the content so each document has a distinct centre of gravity.
  subjects.forEach((key, i) => {
    const bank = SUBJECTS[key] || [];
    if (!bank.length) return;
    const primary = i === 0;
    const want = primary ? Math.min(bank.length, 5) : 2;
    let take;
    if (primary) {
      // The PRIMARY subject uses the clauses AWARDED to this document in pass 1 —
      // exclusively, so no two documents state the same rule differently.
      const held = HELD_BY_TITLE.get(key)?.get(title);
      take = held?.length
        ? held.map((idx) => ({ idx, c: bank[idx] }))
        : primaryPicks(bank, title, want).map((p) => ({ idx: p.idx, c: bank[p.idx] }));
    } else {
      // Secondary subjects take PERIPHERAL clauses only: anything claimed by some
      // document as a primary-title match is off limits. Otherwise a Funds
      // Transfer Pricing guideline could carry the "Procurement Thresholds"
      // clause — content a real bank would never write, and which gives the
      // retriever a spurious second home for a procurement question.
      const claimed = PRIMARY_CLAIMED.get(key) || new Set();
      const pool = bank.map((c, idx) => ({ c, idx })).filter(({ idx }) => !claimed.has(idx));
      const usable = pool.length ? pool : bank.map((c, idx) => ({ c, idx }));
      const offset = DEAL.get(key) || 0;
      take = Array.from({ length: Math.min(want, usable.length) },
        (_, k) => usable[(offset + k) % usable.length]);
      DEAL.set(key, (offset + want) % usable.length);
    }
    if (!take.length) return;
    const names = { aml: 'Anti-Money Laundering Controls', kyc: 'Customer Identification', credit: 'Credit Assessment and Approval',
      collateral: 'Collateral and Security', npl: 'Asset Classification and Recovery', treasury: 'Treasury and Market Risk',
      fx: 'Foreign Currency Transactions', cards: 'Card Products', ops: 'Processing Controls', it: 'Technology Controls',
      sec: 'Security and Resilience', hr: 'People Management', fin: 'Financial Controls', legal: 'Legal and Regulatory',
      audit: 'Audit Process', digital: 'Digital Channel Controls', risk: 'Risk Governance', customer: 'Customer Treatment',
      branch: 'Branch Controls' };
    chapters.push({
      title: `CHAPTER ${i + 2} — ${names[key] || 'Requirements'}`,
      clauses: take.map(({ idx, c: [h, f] }) => [h, ruleBody(f, key, idx)]),
    });
  });

  // Final chapter: governance (3 of the 5 generic closers).
  const closes = [...GENERIC_CLOSE].sort(() => r() - 0.5).slice(0, 3);
  chapters.push({ title: `CHAPTER ${chapters.length + 1} — Governance and Compliance`, clauses: closes.map(([h, f]) => [h, body(f)]) });

  return { docCode, dept, type, title, chapters, rng: r };
}

/**
 * Front matter of the kind a poor scan produces: a cover page and a mangled
 * contents list, none of which maps to an "Article N" structure. It sits BEFORE
 * the first clause, which is what actually counts as unstructured text and so
 * genuinely trips the CLAUSE_COVERAGE_LOW gate. (Unstructured lines placed after
 * a clause has opened are absorbed into that clause, so they prove nothing.)
 */
function scannedFrontMatter(doc, r) {
  return [
    'INTERNAL USE ONLY — UNCONTROLLED COPY WHEN PRINTED',
    `${doc.title}   ·   ${DEPT_NAME[doc.dept]} Division   ·   Document ${doc.docCode}`,
    'Approved by the Executive Committee. Superseding all previous editions and circulars',
    'issued on this subject. Distribution is limited to staff whose duties require it.',
    '',
    'TABLE OF CONTENTS',
    'Chapter 1 General Provisions ..................................... 1',
    'Chapter 2 Requirements ........................................... 3',
    'Chapter 3 Governance and Compliance .............................. 7',
    'Annex A Forms and templates ...................................... 9',
    'Annex B Related documents and cross references ................... 11',
    '',
    'AMENDMENT RECORD',
    'Edition   Date        Prepared by        Reviewed by        Approved by',
    '1         see cover   Division Officer   Division Head      Executive Committee',
    '',
    'This document is issued subject to the Bank document control standard. The holder',
    'is responsible for ensuring that this copy remains the current edition. Queries on',
    'interpretation should be directed to the owning division before any action is taken',
    'in reliance on the contents. Where this document conflicts with a regulation issued',
    'by the National Bank of Cambodia, the regulation prevails and the owning division',
    'shall arrange an amendment without delay.',
    '',
    'DISTRIBUTION LIST',
    'Head Office divisions, all branch managers, all department heads, Internal Audit,',
    'and such other persons as the owning division may authorise in writing. This copy',
    'is numbered and shall not be reproduced, photographed or transmitted outside the',
    'Bank network without the written consent of the owning division.',
    '',
    'RELATED DOCUMENTS AND CROSS REFERENCES',
    'The reader should consult the Bank Code of Conduct, the Enterprise Risk Management',
    'framework, the delegation of authority schedule then in force, and any circular',
    'issued after the date of this edition. Where a form is referred to in the text, the',
    'current version of that form prevails over any specimen reproduced in the annexes.',
    '',
    'INTERPRETATION AND GENERAL NOTES',
    'Words in the singular include the plural and words importing one gender include',
    'every gender. A reference to a position includes the person acting in that position',
    'and any properly appointed delegate. A reference to a period of days means calendar',
    'days unless the text states business days or working days. Headings are inserted for',
    'convenience only and do not affect interpretation. Monetary amounts are expressed in',
    'United States dollars unless otherwise stated, and where an amount is expressed in',
    'another currency the equivalent shall be computed at the Bank published rate on the',
    'relevant date.',
    '',
  ].join('\n');
}

/** Render to the same markdown shape the hand-written samples use. */
/**
 * Every generated document says so, in its own text.
 *
 * The corpus deliberately uses PPCBank's real product names, which is what makes
 * the demonstration convincing — and is exactly why each file has to declare
 * that it is not the bank's policy. A screenshot of this system quoting
 * "Heng Heng Account Guideline Article 3" must never be mistakable for a
 * statement of what PPCBank actually requires.
 *
 * It sits above the first `## CHAPTER`, so the clause chunker never sees it and
 * it can never be retrieved or cited as an answer.
 */
const SPECIMEN_NOTICE =
  'SPECIMEN — GENERATED DEMONSTRATION DOCUMENT. This text was produced to '
  + 'exercise the Policy & Guideline Search System against PPCBank product '
  + 'names. It is NOT PPCBank policy and states nothing about what PPCBank '
  + 'requires. The live system is loaded from PPCBank’s own approved documents.';

function renderMarkdown(doc, { degrade = false } = {}) {
  const r = mulberry32(hashStr(doc.docCode + 'render'));
  const lines = [`# ${doc.title}`, '', `> ${SPECIMEN_NOTICE}`, ''];
  if (degrade) lines.push(scannedFrontMatter(doc, r), '');
  let n = 1;
  for (const ch of doc.chapters) {
    lines.push(`## ${ch.title}`, '');
    for (const [heading, body] of ch.clauses) {
      lines.push(`Article ${n}. ${heading}`, body, '');
      n++;
    }
  }
  return lines.join('\n');
}

/** A minor-revision variant: two clauses reworded, one appended. */
function renderRevision(doc) {
  const r = mulberry32(hashStr(doc.docCode + 'rev2'));
  const clone = {
    ...doc,
    chapters: doc.chapters.map((ch, ci) => ({
      ...ch,
      clauses: ch.clauses.map(([h, b], i) => (ci === 1 && i < 2
        ? [h, `${b.replace(/\b(\d[\d,]*)\b/, (m) => {
          const v = Number(m.replace(/,/g, ''));
          return Number.isFinite(v) ? Math.round(v * 1.25).toLocaleString('en-US') : m;
        })} This requirement was tightened in the current revision.`]
        : [h, b])),
    })),
  };
  const md = renderMarkdown(clone);
  return `${md}\nArticle ${999}. Transitional Provision\nRequirements introduced by this revision apply to transactions executed on or after the effective date. Arrangements approved under the previous revision remain valid until their next scheduled review, and in any event no later than ${days(r, 6, 18)} months after the effective date.\n`;
}

export function generateCorpus() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const f of fs.readdirSync(OUT_DIR)) fs.rmSync(path.join(OUT_DIR, f));

  claimPrimaries();
  const seqByPrefix = new Map();
  const out = [];
  for (const entry of CATALOG) {
    const [dept, type] = entry;
    const key = `${type}-${dept}`;
    const seq = (seqByPrefix.get(key) || 100) + 1;   // 0101+ so hero docs keep 0001
    seqByPrefix.set(key, seq);
    const doc = buildDocument(entry, seq);

    // ~4% of the corpus is a poor scan-like document that will legitimately fail
    // the clause-coverage gate and land in NEEDS REVIEW.
    const degrade = doc.rng() < 0.045;
    const file = `${doc.docCode}_${doc.title.replace(/[^A-Za-z0-9]+/g, '-')}.md`;
    fs.writeFileSync(path.join(OUT_DIR, file), renderMarkdown(doc, { degrade }), 'utf8');

    // ~6% get a second revision so the archive index and "older versions" have
    // real content across the corpus, not just in one hero document.
    let revFile = null;
    if (!degrade && doc.rng() < 0.06) {
      revFile = `${doc.docCode}_${doc.title.replace(/[^A-Za-z0-9]+/g, '-')}_rev2.md`;
      fs.writeFileSync(path.join(OUT_DIR, revFile), renderRevision(doc), 'utf8');
    }

    const clauseCount = doc.chapters.reduce((s, c) => s + c.clauses.length, 0);
    out.push({
      dept, type, title: doc.title, file: `generated/${file}`,
      revFile: revFile ? `generated/${revFile}` : null,
      degrade, clauseCount, chapters: doc.chapters.length,
    });
  }
  return out;
}

// CLI: node src/make-corpus.js
if (process.argv[1]?.endsWith('make-corpus.js')) {
  const docs = generateCorpus();
  const clauses = docs.reduce((s, d) => s + d.clauseCount, 0);
  console.log(`generated ${docs.length} documents · ${clauses} clauses · ${docs.filter((d) => d.revFile).length} with a second revision · ${docs.filter((d) => d.degrade).length} deliberately poorly structured`);
  console.log(`into ${OUT_DIR}`);
}
