// ---------------------------------------------------------------------------
// EMBEDDING LAYER — HONEST LABEL
// ---------------------------------------------------------------------------
// This is a LOCAL, DETERMINISTIC, ZERO-DEPENDENCY STAND-IN for a real
// multilingual embedding model. It is NOT a neural embedding model.
//
// It works by normalising text, dropping stopwords, folding domain synonyms and
// phrases onto canonical concept tokens, then hashing that concept bag into a
// fixed-width L2-normalised vector. That is enough to demonstrate the two
// behaviours the spec depends on:
//   * different wording, same meaning -> high cosine (semantic cache, §10.6)
//   * LV1/LV2/LV3 narrowing on vector similarity (Epic C)
//
// What it CANNOT do: genuine paraphrase understanding beyond the lexicon, or
// cross-language matching beyond the pairs listed below. Spec Q2 (languages)
// decides the real model. Swap this file for a call to a real embedding service
// and nothing else in the codebase changes — everything goes through embed().
// ---------------------------------------------------------------------------
import { config } from './config.js';

const DIMS = config.embedDims;

const STOPWORDS = new Set(`a an the and or of for to in on at by with from as is are was were be been
being do does did doing have has had having i we you he she it they them my our your this that these
those what which who whom when where why how can could should would shall will may might must if then
than there here about into over under again further once no not only own same so too very s t just
don now please tell me give show know need want get got any some all each about
take takes taking took bring bringing carry carrying use using used make makes making ask asks
find finds go goes put puts allowed able many much per`.split(/\s+/));

// Domain lexicon: surface form -> canonical concept token. This is the piece a
// real embedding model replaces. Grouped for readability.
const SYNONYMS = new Map(Object.entries({
  // limits / amounts
  max: 'LIMIT', maximum: 'LIMIT', limit: 'LIMIT', limits: 'LIMIT', cap: 'LIMIT', ceiling: 'LIMIT',
  threshold: 'LIMIT', allowance: 'LIMIT', quota: 'LIMIT', amount: 'LIMIT',
  // money
  cash: 'CASH', money: 'CASH', funds: 'CASH', usd: 'CURRENCY', khr: 'CURRENCY', dollar: 'CURRENCY',
  dollars: 'CURRENCY', riel: 'CURRENCY',
  // cards
  card: 'CARD', cards: 'CARD', credit: 'CREDIT', debit: 'DEBIT',
  advance: 'ADVANCE', withdraw: 'WITHDRAW', withdrawal: 'WITHDRAW', atm: 'ATM',
  // remittance / transfer
  remittance: 'REMITTANCE', remit: 'REMITTANCE', transfer: 'TRANSFER', transfers: 'TRANSFER',
  wire: 'TRANSFER', overseas: 'OVERSEAS', abroad: 'OVERSEAS', foreign: 'OVERSEAS',
  international: 'OVERSEAS', outward: 'OVERSEAS', fx: 'FX', exchange: 'FX',
  // aml
  aml: 'AML', cft: 'AML', laundering: 'AML', kyc: 'KYC', cdd: 'KYC', diligence: 'KYC',
  suspicious: 'SUSPICIOUS', str: 'SUSPICIOUS', pep: 'PEP', sanctions: 'SANCTIONS',
  // travel / hr
  travel: 'TRAVEL', trip: 'TRAVEL', perdiem: 'PERDIEM', diem: 'PERDIEM', allowancetravel: 'PERDIEM',
  hotel: 'LODGING', lodging: 'LODGING', accommodation: 'LODGING', flight: 'FLIGHT', airfare: 'FLIGHT',
  leave: 'LEAVE', annual: 'ANNUAL', sick: 'SICK', overtime: 'OVERTIME',
  // credit
  loan: 'LOAN', loans: 'LOAN', borrower: 'BORROWER', collateral: 'COLLATERAL',
  approval: 'APPROVAL', approve: 'APPROVAL', authority: 'APPROVAL', delegated: 'APPROVAL',
  restructure: 'RESTRUCTURE', restructuring: 'RESTRUCTURE', npl: 'NPL', provisioning: 'PROVISION',
  // ops / branch
  branch: 'BRANCH', teller: 'TELLER', vault: 'VAULT', reconciliation: 'RECONCILE',
  reconcile: 'RECONCILE', cutoff: 'CUTOFF', eod: 'CUTOFF',
  // security / it
  password: 'PASSWORD', passwords: 'PASSWORD', mfa: 'MFA', '2fa': 'MFA', encryption: 'ENCRYPTION',
  incident: 'INCIDENT', breach: 'INCIDENT', phishing: 'PHISHING',
  // conduct
  // NOTE: entertainment is deliberately NOT folded into GIFT. Conflating them
  // made the "Entertainment" clause outrank "Gifts Received" on a gift question.
  gift: 'GIFT', gifts: 'GIFT', entertainment: 'ENTERTAINMENT', conflict: 'CONFLICT', bribery: 'BRIBERY',
  whistleblower: 'WHISTLEBLOWER', harassment: 'HARASSMENT',
  // generic policy words
  policy: 'POLICY', guideline: 'POLICY', procedure: 'PROCEDURE', sop: 'PROCEDURE',
  require: 'REQUIRE', required: 'REQUIRE', requirement: 'REQUIRE', must: 'REQUIRE',
  document: 'DOCUMENT', documents: 'DOCUMENT', documentation: 'DOCUMENT',
  supporting: 'DOCUMENT', report: 'REPORT', reporting: 'REPORT',
  file: 'REPORT', filed: 'REPORT', filing: 'REPORT', submit: 'REPORT', submitted: 'REPORT',
  // qualifiers that carry real meaning in a policy question
  premium: 'PREMIUM', standard: 'STANDARD', income: 'INCOME', salary: 'INCOME',
  times: 'MULTIPLE', multiple: 'MULTIPLE', holding: 'HOLDING', drawer: 'DRAWER',
  soon: 'DEADLINE', deadline: 'DEADLINE', within: 'DEADLINE', hours: 'DEADLINE',
  eligibility: 'ELIGIBILITY', eligible: 'ELIGIBILITY', activate: 'ACTIVATION',
  activation: 'ACTIVATION', closure: 'CLOSURE', close: 'CLOSURE',
  retention: 'RETENTION', retain: 'RETENTION', retained: 'RETENTION',
  // a couple of km/ko tokens, to show the multilingual seam (Q2)
  'ដែនកំណត់': 'LIMIT', 'សាច់ប្រាក់': 'CASH', 'ការផ្ទេរប្រាក់': 'REMITTANCE',
  '한도': 'LIMIT', '현금': 'CASH', '송금': 'REMITTANCE', '승인': 'APPROVAL',
}));

// Multi-word phrases collapsed BEFORE tokenisation, so "cash advance" becomes one
// concept rather than two loose words.
const PHRASES = [
  [/\bcash\s+advances?\b/g, ' CASH_ADVANCE '],
  [/\bcredit\s+cards?\b/g, ' CREDIT_CARD '],
  [/\bdebit\s+cards?\b/g, ' DEBIT_CARD '],
  [/\bper\s+diem\b/g, ' PERDIEM '],
  [/\bdue\s+diligence\b/g, ' KYC '],
  [/\bmoney\s+laundering\b/g, ' AML '],
  [/\bsuspicious\s+transaction(s)?\b/g, ' SUSPICIOUS '],
  [/\bhow\s+much\b/g, ' LIMIT '],
  [/\bhow\s+many\b/g, ' LIMIT '],
  [/\bup\s+to\b/g, ' LIMIT '],
  [/\bat\s+most\b/g, ' LIMIT '],
  [/\bno\s+more\s+than\b/g, ' LIMIT '],
  // Threshold DIRECTION is decisive in policy text: "below USD 5,000" and
  // "USD 5,000 or more" are opposite rules that share every other word.
  [/\bor\s+more\b/g, ' THRESHOLD_ABOVE '],
  [/\bor\s+above\b/g, ' THRESHOLD_ABOVE '],
  [/\bmore\s+than\b/g, ' THRESHOLD_ABOVE '],
  [/\bat\s+least\b/g, ' THRESHOLD_ABOVE '],
  [/\bin\s+excess\s+of\b/g, ' THRESHOLD_ABOVE '],
  [/\bexceeds?\b/g, ' THRESHOLD_ABOVE '],
  [/\bexceeding\b/g, ' THRESHOLD_ABOVE '],
  [/\bless\s+than\b/g, ' THRESHOLD_BELOW '],
  [/\bbelow\b/g, ' THRESHOLD_BELOW '],
  [/\bdoes\s+not\s+exceed\b/g, ' THRESHOLD_BELOW '],
  [/\bsingle\s+day\b/g, ' DAILY '],
  [/\bper\s+day\b/g, ' DAILY '],
  [/\bworking\s+days?\b/g, ' WORKING_DAY '],
  [/\bbusiness\s+days?\b/g, ' WORKING_DAY '],
];

// Contextual rules: fire after tokenising, to bridge paraphrases the flat
// lexicon misses (e.g. "take cash from a card" == "card cash advance").
function contextRules(tokens) {
  const s = new Set(tokens);
  const out = [...tokens];
  const hasCard = s.has('CREDIT_CARD') || s.has('CARD') || s.has('CREDIT');
  if (s.has('CASH') && hasCard) out.push('CASH_ADVANCE');
  if ((s.has('WITHDRAW') || s.has('ATM')) && hasCard) out.push('CASH_ADVANCE');
  if (s.has('CASH_ADVANCE')) { out.push('CASH'); out.push('CREDIT_CARD'); }
  if (s.has('REMITTANCE') || s.has('TRANSFER')) { if (s.has('OVERSEAS')) out.push('OVERSEAS_REMITTANCE'); }
  return out;
}

export function normalize(text) {
  let t = (text || '').toLowerCase();
  // Fold thousands separators so "usd 50,000" yields one number token, not two.
  let prev;
  do { prev = t; t = t.replace(/(\d),(\d{3})\b/g, '$1$2'); } while (t !== prev);
  for (const [re, rep] of PHRASES) t = t.replace(re, rep);
  return t;
}

/** Tokenise to canonical concept tokens. Also used as the BM25 analyzer. */
export function tokenize(text) {
  const norm = normalize(text);
  // Keep letters (incl. Khmer/Hangul ranges), digits, and % so amounts survive.
  // A-Z must be in the class: the PHRASES pass injects UPPERCASE concept tokens
  // into otherwise-lowercased text, and dropping them would silently discard
  // every multi-word concept.
  const raw = norm.match(/[A-Za-z0-9_%ក-៿가-힯]+/g) || [];
  const toks = [];
  for (const w of raw) {
    if (!w) continue;
    if (/^[0-9]+$/.test(w)) { toks.push(`NUM_${w}`); continue; }   // amounts matter in policy
    if (w === w.toUpperCase() && /^[A-Z_]+$/.test(w)) { toks.push(w); continue; } // phrase token
    const up = w.toUpperCase();
    if (SYNONYMS.has(w)) { toks.push(SYNONYMS.get(w)); continue; }
    if (STOPWORDS.has(w)) continue;
    toks.push(up.length > 3 && up.endsWith('S') ? up.slice(0, -1) : up); // crude singularise
  }
  return contextRules(toks);
}

function hash32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}

/**
 * Hashed bag-of-concepts, L2-normalised. Deterministic across runs.
 *
 * Weighting is BINARY (presence, not frequency) on purpose. Synonym folding
 * means one idea can arrive several times ("max" and "limit" both -> LIMIT), and
 * term-frequency weighting would then make two paraphrases of the same question
 * look different purely because of word choice. Frequency information is not
 * lost overall — BM25 (bm25.js) still uses it, over the same analyzer.
 *
 * Consequence worth knowing: with this stub a cache HIT effectively requires the
 * same canonical concept SET. A real embedding model gives smoother similarity.
 */
export function embed(text) {
  const v = new Float32Array(DIMS);
  const toks = tokenize(text);
  if (!toks.length) return v;
  for (const t of new Set(toks)) {
    const h = hash32(t);
    const idx = h % DIMS;
    const sign = (h >>> 31) & 1 ? -1 : 1;     // signed hashing reduces collisions
    v[idx] += sign;
  }
  let norm = 0;
  for (let i = 0; i < DIMS; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < DIMS; i++) v[i] /= norm;
  return v;
}

export function cosine(a, b) {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}

export const toBlob = (vec) => Buffer.from(new Float32Array(vec).buffer);
export const fromBlob = (buf) => {
  if (!buf) return new Float32Array(DIMS);
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.byteLength / 4));
};

/** Rough token estimate (~0.75 words/token per the methodology doc §1.0). */
export const estimateTokens = (text) =>
  Math.max(1, Math.ceil(((text || '').trim().split(/\s+/).filter(Boolean).length) / 0.75));
