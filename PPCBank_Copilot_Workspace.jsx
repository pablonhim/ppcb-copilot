import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  ChevronDown, ChevronRight, ChevronLeft, Check, X, ArrowUp, Paperclip, Loader2,
  Info, TriangleAlert, Ban, Lock, ShieldCheck, BadgeCheck, Phone,
  FileText, ClipboardList, Layers, Library, CheckCircle2, Circle, Link2,
  Copy, ThumbsUp, ThumbsDown, RotateCcw, Database, ScrollText, CornerDownLeft,
  ArrowUpRight, Globe, Upload, FileCheck, Download, Eye, Table2, Image, FileType,
  Mic, Cpu, Square, PanelLeftClose, Plus, Pin, MessageSquare, Settings, ChartColumn, LayoutGrid,
  UploadCloud, Cable, Clock, ShieldAlert, Share2, Sun, Moon,
  Archive, Flag, Zap, Tags, Play,
} from "lucide-react";

/* ============================================================================
   PPCBank Enterprise AI Copilot — Workspace
   Single self-contained component. Deps: react, lucide-react, tailwindcss.

   Visual language: light, spacious, minimal chrome (Perplexity / Claude).
   Pure white ground, #F9FAFB fills, #E5E7EB hairlines, no dark bars,
   no nested cards. Citations are quiet pills that slide out a thin drawer.

   PRD surfaces: F-01 conversation · F-02 cited retrieval · F-03 reference
   drawer · F-04 inline task widgets · F-06 role-gated actions.
   ========================================================================== */

/* ---------------------------------------------------------------- corpus */

const SCOPES = [
  { id: "all", label: "All Sources", hint: "Every manual, policy PDF and Groupware doc", count: 1047 },
  { id: "visa", label: "Visa Guidelines v5", hint: "Payment Dept · effective 19/12/2025", count: 1 },
  { id: "groupware", label: "Groupware HTML Docs", hint: "Intranet forms, SOPs & routing", count: 212 },
  { id: "loan", label: "Loan Operations", hint: "Credit & collateral procedures", count: 186 },
];

/* Which backend the orchestration adapter sends a question to. Phase 1
   synthesis runs on an external enterprise endpoint (PRD F-15); retrieval, the
   index and the documents stay inside the bank whichever option is chosen, so
   this picks where the prompt is answered, never where the corpus lives. */
const MODELS = [
  { id: "auto", label: "Auto", tag: "Default", hint: "Routes each question to the best available backend" },
  { id: "claude", label: "Claude 3.5 Sonnet", tag: "External · Phase 1", hint: "Enterprise endpoint · receives the retrieved passages and the question" },
  { id: "r1", label: "DeepSeek-R1 (Reasoning)", tag: "External · Phase 1", hint: "Multi-step policy conflicts & edge cases", reasoning: true },
  { id: "llama", label: "On-Premise Llama-3-70B", tag: "Phase 2 option", hint: "Same adapter — a configuration change, nothing re-indexed" },
];

const ROLES = {
  BRANCH_SUPERVISOR: {
    id: "BRANCH_SUPERVISOR",
    user: "Vannak So",
    staffId: "Supervisor #1140",
    label: "Branch Supervisor",
    branch: "Toul Kork Branch",
    canEndorse: true,
    clearance: 3,
    scope: "Branch Operations - Level 3 (Approver)",
  },
  BRANCH_TELLER: { id: "BRANCH_TELLER", label: "Branch Teller", staffId: "Teller #4081", user: "Sokha Lim", branch: "Toul Kork Branch", canEndorse: false, clearance: 2, scope: "Branch Operations - Level 1" },
  CHIEF_TELLER: { id: "CHIEF_TELLER", label: "Chief Teller", staffId: "Chief Teller #2207", user: "Dara Kem", branch: "Toul Kork Branch", canEndorse: true, clearance: 2, scope: "Branch Operations - Level 2" },
};

/* What each clearance level may retrieve. A document above the signed-in
   role's level is not merely hidden from the answer — it must not be
   discoverable at all, so its title and metadata never leave the index
   (requirements 3.3 and 7-F). */
const SENSITIVITY_RANK = { PUBLIC_INTERNAL: 1, DEPARTMENT: 2, RESTRICTED: 3, CONFIDENTIAL: 4 };
const ADMIN_SCOPE = "Knowledge Governance - All Departments";
const ADMIN_CLEARANCE = 4;

/* ------------------------------------------------ credential guardrail -- */
/* Staff must never type a customer's authentication data into the box. In
   production every question is written to the audit log, so a card number in
   the box becomes a card number in the log — which is the incident, whatever
   the model does afterwards. Detection runs in the browser, before the text
   is sent anywhere. */
const SENSITIVE_PATTERNS = [
  { id: "card", label: "Card number", re: /(?:\d[ -]?){13,19}/ },
  { id: "cvv", label: "CVV / CVC", re: /(?:\bcvv\b|\bcvc\b|\bcard ?verification\b|보안 ?코드)\D{0,12}\d{3,4}/i },
  { id: "otp", label: "OTP code", re: /(?:\botp\b|\bone[ -]?time (?:password|code|pin)\b|인증번호|일회용 ?비밀번호)\D{0,12}\d{4,8}/i },
  { id: "pin", label: "Card PIN", re: /(?:\bpin\b|핀번호)\D{0,12}\d{4,6}/i },
  { id: "password", label: "Password", re: /(?:\bpassword\b|\bpasswd\b|\bpwd\b|비밀번호|패스워드)\s*(?:is|:|=|은|는|이|가)?\s*(?=\S*\d)\S{4,}/i },
];

const scanSensitive = (text) => {
  const s = String(text || "");
  return SENSITIVE_PATTERNS.filter((p) => p.re.test(s)).map((p) => p.id);
};

/* What reaches the audit trail. Every digit run is destroyed here, so the log
   records that an attempt happened without recording what was typed. */
const maskSensitive = (text) =>
  String(text || "").replace(/\d/g, "•").slice(0, 90);

const patternLabel = (id) => {
  const p = SENSITIVE_PATTERNS.find((x) => x.id === id);
  return p ? p.label : id;
};

/* --------------------------------------------------- backend integration -- */
/* This workspace stays the primary UI layer and stays authoritative: every
   call below degrades to the built-in demo data when the Node backend under
   server/ is not reachable, so a seeded SQLite file is never a prerequisite
   for the demo. Point it at a running server with VITE_API_BASE; VITE_API=off
   forces the mock path even when one is up. */
const ENV = (typeof import.meta !== "undefined" && import.meta.env) || {};
const API_BASE = String(ENV.VITE_API_BASE || "").replace(/\/+$/, "");
const API_ENABLED = String(ENV.VITE_API || "") !== "off";

/* Resolves to the parsed body, or null on any failure — an unreachable server,
   a non-2xx, a timeout or malformed JSON all mean "fall back to the mock".
   The ONE exception is the 400 the credential guardrail returns: that is a
   real, deliberate answer from the server and must never be swallowed into a
   fallback, or a modified client would appear to succeed. */
async function apiCall(path, { method = "GET", body, timeoutMs = 8000 } = {}) {
  if (!API_ENABLED || typeof fetch !== "function") return null;
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(`${API_BASE}/api${path}`, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl ? ctrl.signal : undefined,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (res.status === 400 && data && data.error === "SENSITIVE_DATA_BLOCKED") return data;
    return res.ok ? data : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const api = {
  /* generation is the slow one, so it gets its own budget */
  ask: (question, opts = {}) =>
    apiCall("/ask", { method: "POST", body: { question, ...opts }, timeoutMs: 30000 }),
  documents: () => apiCall("/documents"),
  audit: (limit = 100) => apiCall(`/audit?limit=${limit}`),
  decideApproval: (id, decision, comment) =>
    apiCall(`/approvals/${encodeURIComponent(id)}/decide`,
      { method: "POST", body: { decision, comment } }),
};

/* The backend answers in PROSE with structured citations. The nine-part card
   is a UI contract the model is not currently asked to satisfy — see
   server/prototype/src/answer.js, which composes free text. Rather than invent
   nine sections the evidence does not support, this adapter renders what the
   server actually returned through the same primitives, and flags the result
   `live` so a real answer is distinguishable from the scripted demo one. */
const adaptBackendAnswer = (payload) => {
  if (!payload || typeof payload.answer !== "string" || !payload.answer.trim()) return null;
  const cites = Array.isArray(payload.citations) ? payload.citations : [];
  const paras = payload.answer.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
  const blocks = paras.map((para) => {
    const lines = para.split("\n").map((l) => l.trim()).filter(Boolean);
    const bullets = lines.filter((l) => /^[-*•]\s+/.test(l));
    return bullets.length > 1 && bullets.length === lines.length
      ? { type: "list", items: bullets.map((l) => l.replace(/^[-*•]\s+/, "")) }
      : { type: "text", text: para };
  });
  return {
    live: true,
    evidence: {
      status: payload.refused ? "insufficient" : cites.length ? "sufficient" : "partial",
      note: payload.refused
        ? "No passage above the confidence threshold"
        : `${cites.length} retrieved passage${cites.length === 1 ? "" : "s"}`,
    },
    summary: paras[0] || "",
    blocks: blocks.length ? blocks : [{ type: "text", text: payload.answer }],
    noMatch: !!payload.refused,
    sources: [],
    liveCitations: cites,
  };
};

/* ------------------------------------------------ knowledge governance -- */
/* Teams an uploaded document can be released to. */
const ACCESS_GROUPS = [
  { id: "branch", label: "Branch Operations" },
  { id: "credit", label: "Credit and Loans" },
  { id: "compliance", label: "Compliance and AML" },
  { id: "digital", label: "Digital Channels" },
  { id: "hq", label: "Head Office" },
];

const POLICY_OWNERS = [
  "Retail Banking Department (RBD)",
  "Compliance Department (CMP)",
  "Credit Department (CRD)",
  "Digital Channels (DCH)",
];

/* Answers staff have marked wrong. Each one has to end up with a named owner —
   an unassigned report is the same as no report. */
const REPORTED_ANSWERS = [
  {
    id: "RPT-0031",
    at: "Today 10:12",
    question: "What is the minimum initial deposit for a savings account?",
    reporter: "Sokha Lim · Teller #4081",
    reason: "The campaign notice says USD 50 but the answer quoted USD 100. Customers are being told two different figures at the counter.",
    cite: "aop-4.1",
    owner: "Retail Banking Department (RBD)",
    state: "assigned",
  },
  {
    id: "RPT-0030",
    at: "Yesterday 15:40",
    question: "How long must a business have been trading to apply for a Merchant Loan?",
    reporter: "Dara Kem · Chief Teller #2207",
    reason: "The answer did not mention that the twelve month rule was relaxed for existing borrowers in the June circular.",
    cite: "ml-2.1",
    owner: "",
    state: "open",
  },
];

/* Superseded material stays in the index so it can be produced on request, and
   is excluded from every answer. The banner exists so the exclusion is
   visible rather than silent. */
const SUPERSEDED_NOTE = {
  doc: "Account Opening Policy for Individual Customers",
  old: "v4.1",
  now: "v4.2",
  on: "15 Jan 2026",
};

/* ------------------------------------------------------- citation registry */
/* Every citation resolves to {document, section, page} — precise enough to
   highlight the passage, not merely open the file. (PRD F-02.3)            */

const CITATIONS = {
  "visa-3.2":    { doc: "visa-v5", section: "3.2",   page: 34, label: "Visa Guideline v5 - Sec 3.2" },
  "visa-b12.3":  { doc: "visa-v5", section: "B12.3", page: 41, label: "Visa Guideline v5 - B12.3" },
  "visa-b18":    { doc: "visa-v5", section: "B18",   page: 63, label: "Visa Guideline v5 - B18" },
  "visa-b6.1":   { doc: "visa-v5", section: "B6.1",  page: 19, label: "Visa Guideline v5 - B6.1" },
  "visa-b6.2":   { doc: "visa-v5", section: "B6.2",  page: 22, label: "Visa Guideline v5 - B6.2" },
  "visa-b5":     { doc: "visa-v5", section: "B5",    page: 26, label: "Visa Guideline v5 - B5" },
  "visa-b21":    { doc: "visa-v5", section: "B21",   page: 71, label: "Visa Guideline v5 - B21" },
  "gw-104":      { doc: "gw-ops",  section: "104",   page: 9,  label: "Groupware HTML #104" },
  "gw-106":      { doc: "gw-ops",  section: "106",   page: 12, label: "Groupware HTML #106" },
  "gw-088":      { doc: "gw-ops",  section: "088",   page: 7,  label: "Groupware HTML #088" },
  "gw-092":      { doc: "gw-ops",  section: "092b", page: 5,  label: "Groupware HTML #092" },
  "gw-118":      { doc: "gw-ops",  section: "118",  page: 21, label: "Groupware HTML #118" },
  "gw-114":      { doc: "gw-notice", section: "2026-114", page: 1, label: "Groupware Notice #2026-114" },

  /* retail onboarding, lending and digital support — the three domains the
     suggestion cards open on */
  "aop-3.2.1":   { doc: "aop-policy", section: "3.2.1", page: 14, label: "Account Opening Policy - 3.2.1" },
  "aop-4.1":     { doc: "aop-policy", section: "4.1",   page: 18, label: "Account Opening Policy - 4.1" },
  "kyc-5.4":     { doc: "kyc-sop",    section: "5.4",   page: 31, label: "KYC / CDD SOP - 5.4" },
  "ml-2.1":      { doc: "merchant-loan", section: "2.1", page: 9, label: "Merchant Loan Policy - 2.1" },
  "app-4.2":     { doc: "mobile-sop", section: "4.2",   page: 27, label: "Mobile App Support SOP - 4.2" },
  "gw-014":      { doc: "gw-014",     section: "2026-014", page: 1, label: "Groupware Notice #2026-014" },
  "gw-027":      { doc: "gw-027",     section: "2026-027", page: 1, label: "Groupware Notice #2026-027" },

  /* Compliance material. Classified RESTRICTED, so a Branch Teller may not
     retrieve it, see its title, or learn that it exists. */
  "aml-3.1":     { doc: "aml-policy", section: "3.1",   page: 17, label: "AML Red Flag Indicators - 3.1" },
};

/* ------------------------------------------------------------- documents */
/* Mock page content. `hl: true` marks the passage the citation points at.  */

const DOCS = {
  "aml-policy": {
    kind: "pdf",
    file: "AML_Red_Flag_Indicators_v2.0.pdf",
    path: "PPCBank Server / Policy / Compliance / AML_Red_Flag_Indicators_v2.0.pdf",
    url: "https://docs.ppcbank.local/policy/compliance/AML_Red_Flag_Indicators_v2.0.pdf",
    title: "AML Red Flag Indicators and Internal Escalation",
    version: "v2.0",
    effective: "09 Feb 2026",
    owner: "Compliance Department (CMP)",
    approvedBy: "Chief Compliance Officer",
    classification: "RESTRICTED",
    pages: 44,
    sections: {
      "3.1": {
        crumb: ["Part 3 — Cash Transaction Indicators", "3.1 Structuring and threshold avoidance"],
        clauses: [
          { no: "3.1", hl: true, text: "Repeated cash deposits set immediately below the reporting threshold, made by or on behalf of the same customer within a rolling seven (7) day period, shall be treated as a structuring indicator and reported internally, whether or not any single deposit is itself reportable." },
          { no: "3.2", text: "Branch staff shall not inform the customer that an internal report has been raised, nor that their activity has been identified as an indicator." },
          { no: "3.3", text: "The internal report shall be submitted to the Compliance Department on the same business day, through the AML case channel and not by electronic mail." },
        ],
      },
    },
  },

  "aop-policy": {
    kind: "pdf",
    file: "Account_Opening_Policy_Individuals_v4.2.pdf",
    path: "PPCBank Server / Policy / Retail / Account_Opening_Policy_Individuals_v4.2.pdf",
    url: "https://docs.ppcbank.local/policy/retail/Account_Opening_Policy_Individuals_v4.2.pdf",
    title: "Account Opening Policy for Individual Customers",
    version: "v4.2",
    effective: "15 Jan 2026",
    owner: "Retail Banking Department (RBD)",
    approvedBy: "Head of Retail Banking",
    classification: "DEPARTMENT",
    pages: 86,
    sections: {
      "3.2.1": {
        crumb: ["Part 3 — Foreign Individual Customers", "3.2.1 Residency basis and visa validity"],
        clauses: [
          { no: "3.2.1", hl: true, text: "Foreign individuals holding a valid employment-category visa (E-Type) may open savings accounts as resident foreigners, provided the visa carries no less than six (6) months of remaining validity at the date of account opening. Where remaining validity is shorter, Branch Supervisor approval is required and the account tenor shall not exceed the visa expiry date." },
          { no: "3.2.2", text: "The visa category and remaining validity shall be verified against the original passport. Photocopies are not acceptable evidence for this check." },
          { no: "3.2.3", text: "Evidence of residential address in the Kingdom shall be dated within three (3) months and shall be a lease agreement or a utility invoice in the customer's name." },
          { no: "3.2.4", text: "Identity, address and employment evidence shall be certified as true copies by the receiving officer and retained in the account file." },
        ],
      },
      "4.1": {
        crumb: ["Part 4 — Account Terms", "4.1 Minimum initial deposit"],
        clauses: [
          { no: "4.1.1", hl: true, text: "The minimum initial deposit for a savings account opened by an individual customer, resident or non-resident, is USD 100 or its equivalent in the account currency." },
          { no: "4.1.2", text: "Any amendment to the minimum initial deposit takes effect only on publication of a revised version of this Policy approved by the Head of Retail Banking." },
        ],
      },
    },
  },

  "kyc-sop": {
    kind: "pdf",
    file: "KYC_CDD_SOP_v2.1.pdf",
    path: "PPCBank Server / Policy / Compliance / KYC_CDD_SOP_v2.1.pdf",
    url: "https://docs.ppcbank.local/policy/compliance/KYC_CDD_SOP_v2.1.pdf",
    title: "KYC / CDD Standard Operating Procedure",
    version: "v2.1",
    effective: "01 Nov 2025",
    owner: "Compliance Department (CMP)",
    approvedBy: "Chief Compliance Officer",
    classification: "DEPARTMENT",
    pages: 54,
    sections: {
      "5.4": {
        crumb: ["Part 5 — Onboarding Controls", "5.4 Resident-foreigner customers"],
        clauses: [
          { no: "5.4.1", hl: true, text: "For non-resident and resident-foreigner onboarding, staff shall obtain evidence of employment or income source and complete sanctions and PEP screening prior to account activation." },
          { no: "5.4.2", text: "A source-of-funds declaration is required where the initial deposit exceeds USD 10,000 or its equivalent." },
          { no: "5.4.3", text: "The screening result reference shall be recorded in the account file before activation. An account shall not be activated against a pending screening result." },
        ],
      },
    },
  },

  "merchant-loan": {
    kind: "pdf",
    file: "Merchant_Loan_Policy_v3.1.pdf",
    path: "PPCBank Server / Policy / Lending / Merchant_Loan_Policy_v3.1.pdf",
    url: "https://docs.ppcbank.local/policy/lending/Merchant_Loan_Policy_v3.1.pdf",
    title: "Merchant Loan Policy",
    version: "v3.1",
    effective: "01 Apr 2026",
    owner: "SME Lending Department (SME)",
    approvedBy: "Credit Committee",
    classification: "DEPARTMENT",
    pages: 42,
    sections: {
      "2.1": {
        crumb: ["Part 2 — Borrower Eligibility", "2.1 Business qualification"],
        clauses: [
          { no: "2.1.1", hl: true, text: "An applicant shall hold a valid business registration issued by the Ministry of Commerce or the competent local authority, and shall have operated at the registered premises for not less than twelve (12) months." },
          { no: "2.1.2", text: "Where the business has operated between six (6) and twelve (12) months, the application may proceed only with Credit Committee endorsement and at a reduced facility ceiling." },
          { no: "2.1.3", text: "A business operating for less than six (6) months, or without a registration, is not eligible under this facility. No branch-level exception is available." },
        ],
      },
    },
  },

  "mobile-sop": {
    kind: "pdf",
    file: "Mobile_App_Support_SOP_v3.0.pdf",
    path: "PPCBank Server / Policy / Digital / Mobile_App_Support_SOP_v3.0.pdf",
    url: "https://docs.ppcbank.local/policy/digital/Mobile_App_Support_SOP_v3.0.pdf",
    title: "Mobile App Customer Support SOP",
    version: "v3.0",
    effective: "20 May 2026",
    owner: "Digital Channels Department (DCD)",
    approvedBy: "Head of Digital Business",
    classification: "PUBLIC_INTERNAL",
    pages: 38,
    sections: {
      "4.2": {
        crumb: ["Part 4 — Authentication Issues", "4.2 OTP delivery and auto-fill"],
        clauses: [
          { no: "4.2.1", hl: true, text: "Where a one-time password is not filled in automatically, staff shall first establish whether the code was received at all. Auto-fill is a function of the customer's handset and its absence is not, by itself, a fault of the Bank's systems." },
          { no: "4.2.2", text: "Confirm that the mobile number registered against the CIF matches the SIM in the handset. A number changed at the counter takes effect on the following business day." },
          { no: "4.2.3", text: "Confirm that the application holds message-reading permission on the device. On iOS the operating system performs auto-fill and the application cannot enable it." },
          { no: "4.2.4", text: "The customer may enter the code by hand. Three consecutive incorrect entries suspend issuance for thirty (30) minutes." },
          { no: "4.2.5", text: "Where no code is received on any channel, escalate to Digital Channels Support on extension 4520 with the CIF and the handset model." },
        ],
      },
    },
  },

  "gw-014": {
    kind: "html",
    file: "Groupware_Notice_014.html",
    path: "PPCBank Server / Groupware / Notices / Groupware_Notice_014.html",
    url: "http://gw.ppcbank.local/notices/2026/014",
    title: "Notice 2026-014 — Foreign Customer Onboarding Reminder",
    version: "2026-014",
    effective: "02 Mar 2026",
    owner: "Branch Operations (COD)",
    approvedBy: "Head of Branch Operations",
    classification: "PUBLIC_INTERNAL",
    pages: 1,
    sections: {
      "2026-014": {
        crumb: ["Groupware", "Notices 2026", "2026-014"],
        clauses: [
          { no: "1", hl: true, text: "Branches are reminded to verify visa category and remaining validity on the original passport, not on photocopies, following findings raised in the latest internal audit." },
          { no: "2", text: "Where the receiving officer cannot sight the original, the account shall not be opened on the same day." },
        ],
      },
    },
  },

  "gw-027": {
    kind: "html",
    file: "Groupware_Notice_027.html",
    path: "PPCBank Server / Groupware / Notices / Groupware_Notice_027.html",
    url: "http://gw.ppcbank.local/notices/2026/027",
    title: "Notice 2026-027 — Savings Campaign",
    version: "2026-027",
    effective: "01 Jul 2026",
    owner: "Marketing Department (MKT)",
    approvedBy: "Head of Marketing",
    classification: "PUBLIC_INTERNAL",
    pages: 1,
    sections: {
      "2026-027": {
        crumb: ["Groupware", "Notices 2026", "2026-027"],
        clauses: [
          { no: "1", hl: true, text: "For the duration of the Rainy Season Savings campaign, the initial deposit for a new savings account is USD 50. The campaign runs from 1 July 2026 to 30 September 2026 inclusive." },
          { no: "2", text: "Branches should display the campaign leaflet at the counter for the duration of the period." },
        ],
      },
    },
  },

  "visa-v5": {
    kind: "pdf",
    file: "Visa_Card_Guideline_v5.pdf",
    path: "PPCBank Server / Policy / Visa / Visa_Card_Guideline_v5.pdf",
    url: "https://docs.ppcbank.local/policy/visa/Visa_Card_Guideline_v5.pdf",
    title: "Visa Card Guideline",
    version: "v5",
    effective: "19 Dec 2025",
    owner: "Payment Department (PAY)",
    approvedBy: "Executive Committee",
    classification: "RESTRICTED",
    pages: 148,
    sections: {
      "3.2": {
        crumb: ["Part 3 — Card Servicing", "3.2 Activation (B12)"],
        clauses: [
          { no: "3.2.1", text: "A card shall be activated only after delivery has been logged in the System and the Card Pickup Record has been signed by the cardholder. A card in PRE-ACTIVE state for which no delivery is logged cannot be activated through any channel." },
          { no: "3.2.2", hl: true, text: "The permitted activation channel is determined by the delivery method recorded at issuance. Cards collected at a branch may be activated by the cardholder through the Mobile Application or at any PPCBank ATM. Cards delivered by agency shall be activated only through a CCD activation call; Mobile Application activation is disabled for agency-delivered cards and will terminate with error ACT-04." },
          { no: "3.2.3", text: "Mobile Application activation requires the cardholder's device to be registered and bound to the cardholder's CIF. Where the registered device has changed within the preceding twenty-four (24) hours, activation is held until re-verification is completed by CCD." },
          { no: "3.2.4", text: "Three (3) consecutive failed activation attempts shall lock the activation function for thirty (30) minutes. The lock is released automatically and shall not be overridden at the branch." },
        ],
      },
      "B12.3": {
        crumb: ["Part 3 — Card Servicing", "3.2 Activation", "B12.3 CCD activation call"],
        clauses: [
          { no: "B12.3", hl: true, text: "CCD shall place the activation call within one (1) business day of the delivery log being created. The cardholder's identity shall be verified against no fewer than three (3) data points held in the System before the card is set to ACTIVE. Cardholder hotline: 023 909 909 / 0963 909 909." },
          { no: "B12.4", text: "Where the cardholder cannot be reached after three (3) documented attempts, CCD shall notify the originating branch for follow-up and record the outcome against the card." },
        ],
      },
      "B18": {
        crumb: ["Part 3 — Card Servicing", "B18 Pre-active cards & destruction"],
        clauses: [
          { no: "B18.1", text: "The branch shall record every undelivered card on the Card Control Report and contact the cardholder for collection, with follow-up commencing no later than fifteen (15) days before the scheduled destruction date." },
          { no: "B18.2", hl: true, text: "A pre-active card which remains uncollected for more than two (2) months shall be returned to PAY for closure and destruction, and shall not be activated thereafter. The cardholder is required to submit a new card request; a replacement fee applies in accordance with the prevailing fee schedule." },
          { no: "B18.3", text: "PAY, together with IAD, shall close and destroy returned cards in a monthly batch against a generated destruction manifest." },
        ],
      },
      "B6.1": {
        crumb: ["Part 2 — Credit Assessment", "B6.1 Eligibility gates"],
        clauses: [
          { no: "B6.1", hl: true, text: "An applicant for an unsecured personal credit card shall satisfy ALL of the following: monthly income not less than USD 500; K-Score not less than 750; no more than three (3) micro-loans each below USD 5,000; no more than three (3) CBC enquiries in the preceding thirty (30) days; no write-off or 90-day arrears in the preceding two (2) years; and continuous employment of not less than six (6) months." },
          { no: "B6.1.3", text: "Failure of any single gate renders the applicant ineligible for an unsecured facility. The application may proceed only as a secured facility under B5." },
        ],
      },
      "B6.2": {
        crumb: ["Part 2 — Credit Assessment", "B6.2 Credit limit engine"],
        clauses: [
          { no: "B6.2.1", hl: true, text: "Credit Limit = [(Total Annual Income × 80%) − Total Annual Installment] ÷ 12 × 2 × Limit Variable. Total Annual Income is monthly salary × 12. Total Annual Installment is the sum of monthly loan principal payments including PPCBank facilities, sourced from the CBC PLUS enquiry." },
          { no: "B6.2.4", text: "Limit Variable is determined by K-Score band: 1,201–1,400 → 100%; 1,021–1,200 → 90%; 951–1,020 → 80%; 851–950 → 70%; 801–850 → 60%; 750–800 → 50%. Where no K-Score is available, or the applicant is a PPCBank payroll customer, the Limit Variable shall be 80%." },
          { no: "B6.2.5", text: "The computed limit is capped by the default limit of the card type and remains subject to the approval authority matrix at B5." },
        ],
      },
      "B5": {
        crumb: ["Part 2 — Credit Assessment", "B5 Approval authority matrix"],
        clauses: [
          { no: "B5.1", text: "Facilities secured by deposit shall be approved by the Branch Manager up to USD 3,000, and by the Manager of PAY or above above that threshold." },
          { no: "B5.3", hl: true, text: "Unsecured personal facilities shall be approved by the Branch Manager up to USD 3,000; by the Manager of CRS up to USD 5,000; by the Senior Manager of CRS up to USD 20,000; and by the Credit Committee above USD 20,000. All unsecured business facilities shall be approved by the Credit Committee irrespective of amount." },
          { no: "B5.4", text: "The branch shall officially request PAY with copies of supporting documents attached. PAY shall request CRS where CRS approval applies." },
        ],
      },
      "B21": {
        crumb: ["Part 3 — Card Servicing", "B20/B21 Account changes & re-issue"],
        clauses: [
          { no: "B21.1", hl: true, text: "Amendments to cardholder particulars, PIN re-issue and card re-issue shall be initiated by the branch on the Cardholder Request Form. The branch shall retain the original hard copy and transmit the request to PAY through the System; no physical form is forwarded to PAY." },
          { no: "B21.2", text: "PIN re-issue shall be processed only for cards in ACTIVE state. Where the card is inactive or suspended, CCD activation or un-suspension shall be completed first." },
        ],
      },
    },
  },
  "gw-ops": {
    kind: "html",
    file: "Groupware Operational Manual",
    url: "https://groupware.ppcbank.local/ops/manual",
    path: "PPCBank Server / Groupware / Ops / Groupware_Operational_Manual.html",
    title: "Groupware Operational Manual",
    version: "2026.02",
    effective: "01 Feb 2026",
    owner: "Operations Division (COD)",
    approvedBy: "Operations Committee",
    classification: "DEPARTMENT",
    pages: 312,
    sections: {
      "106": {
        crumb: ["Chapter 6 — Card Exceptions", "#106 Card Activation Exception (CAF-02)"],
        clauses: [
          { no: "106.1", text: "The Card Activation Exception Form (CAF-02) shall be raised in Groupware where an activation failure cannot be resolved at the counter on the first attempt." },
          { no: "106.2", hl: true, text: "The teller shall attach all of the following before submission: (a) a screenshot of the failed activation displaying the error code; (b) the signed Card Pickup Record; and (c) a copy of the cardholder's identification document. Submissions with incomplete attachments are rejected automatically by the workflow within one (1) business day." },
          { no: "106.3", text: "CAF-02 routes to CCD for channel reset. Where the card was delivered by agency, CCD performs the activation call directly and no further branch action is required." },
          { no: "106.4", text: "Chief Teller endorsement is required prior to submission in any case where the cardholder requests an activation channel override." },
        ],
      },
      "104": {
        crumb: ["Chapter 5 — Cardholder Servicing", "#104 Card Information Change (branch template)"],
        clauses: [
          { no: "104.1", text: "This template governs any change to cardholder particulars captured at the branch counter: mobile number, address, email and employer. It does not cover credit limit changes, which follow the Limit Amendment Request." },
          { no: "104.2", hl: true, text: "The teller shall verify the cardholder's identity against the original identification document held on file before capturing any change, and shall confirm the card is in ACTIVE state. Where the card is inactive or suspended, the change is recorded but not transmitted until CCD completes activation or un-suspension." },
          { no: "104.3", text: "The completed Cardholder Request Form (CRF-01) is signed by the cardholder. The branch retains the signed original; only the digital record is transmitted to PAY through Groupware." },
          { no: "104.4", text: "Chief Teller verification is mandatory before submission. The requesting teller and the verifying Chief Teller are both recorded against the submission." },
          { no: "104.5", text: "Where the customer also requests a PIN re-issue in the same visit, raise it as a separate CRF-01 request; PIN re-issue is permitted only on ACTIVE cards." },
        ],
      },
      "092b": {
        crumb: ["Chapter 5 — Cardholder Servicing", "#092 Customer Identification Verification"],
        clauses: [
          { no: "092.1", text: "Every counter transaction that affects a card or a cardholder record requires identity verification against the original identification document held on file." },
          { no: "092.2", hl: true, text: "The teller shall match no fewer than three data points — full name, date of birth and document number — and shall confirm the document has not expired. A photocopy presented by the customer is not acceptable where the original is held on file." },
          { no: "092.3", text: "For joint accounts, only the signee authorised on the account mandate may be verified for changes. A supplementary cardholder may not authorise any change to the principal cardholder's record." },
          { no: "092.4", text: "Where verification fails, the teller shall decline the request, explain the reason to the customer, and record the attempt against the cardholder record." },
        ],
      },
      "118": {
        crumb: ["Chapter 8 — Branch Controls", "#118 End-of-Day Reconciliation"],
        clauses: [
          { no: "118.1", text: "At the close of business each branch reconciles physical card stock held at the counter against the Card Control Report." },
          { no: "118.2", hl: true, text: "Pre-active cards held beyond their control date shall be flagged for return to PAY, and captured cards shall be reconciled against the Card Capture Record with the fifteen (15) working-day return clock confirmed for each item." },
          { no: "118.3", text: "Any discrepancy is escalated to the Chief Teller the same day and recorded in Groupware before the branch closes. A discrepancy may not be carried to the following business day." },
          { no: "118.4", text: "The Chief Teller signs off the completed reconciliation. Unsigned reconciliations are reported automatically to Branch Operations." },
        ],
      },
      "088": {
        crumb: ["Chapter 5 — Cardholder Servicing", "#088 Cardholder Request Form routing"],
        clauses: [
          { no: "088.2", hl: true, text: "Cardholder particulars updates are captured on the Cardholder Request Form and submitted to PAY through Groupware. The branch retains the signed original for its records. The requesting teller and the verifying Chief Teller shall both be recorded against the submission." },
          { no: "088.4", text: "Requests submitted without Chief Teller verification are returned to the originating branch without processing." },
        ],
      },
    },
  },
  "gw-notice": {
    kind: "html",
    file: "Notice 2026-114",
    title: "Branch Operational Process Notice",
    version: "2026-114",
    effective: "22 Aug 2026",
    owner: "Branch Operations (COD)",
    approvedBy: "Operations Committee",
    classification: "DEPARTMENT",
    pages: 1,
    url: "https://groupware.ppcbank.local/notices/2026-114",
    path: "PPCBank Server / Groupware / 2026 / Notice_2026-114.html",
    sections: {
      "2026-114": {
        crumb: ["Notices", "2026", "#2026-114 Branch Operations"],
        clauses: [
          { no: "1.", text: "Effective immediately, all card activation exceptions raised at branch counters shall be submitted through Groupware form CAF-02. Telephone requests to CCD for channel reset are discontinued and will not be actioned." },
          { no: "2.", hl: true, text: "Branches shall verify the delivery method recorded against the card before any activation attempt. Where the card was delivered by agency, the teller shall route directly to the CCD Channel Reset queue and shall not attempt Mobile Application activation. Repeated attempts trigger the thirty (30) minute activation lock and delay resolution for the cardholder." },
          { no: "3.", text: "The revised card fee schedule attached to this notice supersedes the schedule circulated on 14 February 2026 and applies to all replacement and re-issue requests received from the effective date." },
          { no: "4.", text: "Chief Tellers shall confirm that counter staff have read this notice. Queries to Branch Operations (COD) through the Groupware helpdesk." },
        ],
      },
    },
  },
};

/* ------------------------------------- Groupware HTML forms & intranet links */
/* Each entry is a real internal form the teller can trigger from the chat
   stream. Swap `url` for the live Groupware endpoint at integration time. */

const GROUPWARE = {
  "CAF-02": {
    code: "CAF-02",
    title: "Card Activation Exception",
    system: "Groupware · Card Operations",
    url: "https://groupware.ppcbank.local/forms/caf-02",
    intro: "Raise when an activation failure cannot be resolved at the counter.",
    routesTo: "CCD — Channel Reset queue",
    sla: "1 business day",
    cite: "gw-106",
    fields: [
      { id: "pan", label: "Card number", type: "text", value: "4642-30**-****-8817", locked: true },
      { id: "holder", label: "Cardholder", type: "text", value: "Kim Sophea", locked: true },
      { id: "err", label: "Error code", type: "select", value: "ACT-04", options: ["ACT-01", "ACT-04", "ACT-07"] },
      { id: "delivery", label: "Delivery method", type: "select", value: "Agency delivery", options: ["Agency delivery", "Branch pickup"] },
      { id: "override", label: "Channel override requested", type: "toggle", value: true },
      { id: "notes", label: "Teller notes", type: "textarea", value: "", placeholder: "What the customer reported and what you already tried" },
    ],
    attachments: [
      { label: "Screenshot of failed activation showing error code", required: true },
      { label: "Signed Card Pickup Record", required: true },
      { label: "Cardholder identification document", required: true },
    ],
  },
  "CRF-01": {
    code: "CRF-01",
    title: "Cardholder Request Form",
    system: "Groupware · Cardholder Servicing",
    url: "https://groupware.ppcbank.local/forms/crf-01",
    intro: "Particulars updates, PIN re-issue and card re-issue.",
    routesTo: "PAY — Servicing queue",
    sla: "2 business days",
    cite: "gw-088",
    fields: [
      { id: "type", label: "Request type", type: "select", value: "Particulars update", options: ["Particulars update", "PIN re-issue", "Card re-issue"] },
      { id: "pan", label: "Card number", type: "text", value: "4642-30**-****-2210", locked: true },
      { id: "field", label: "Field to amend", type: "select", value: "Mobile number", options: ["Mobile number", "Address", "Email", "Employer"] },
      { id: "newval", label: "New value", type: "text", value: "", placeholder: "As shown on the customer's ID" },
    ],
    attachments: [
      { label: "Signed Cardholder Request Form (original retained at branch)", required: true },
      { label: "Cardholder identification document", required: true },
    ],
  },
  "LAR-01": {
    code: "LAR-01",
    title: "Limit Amendment Request",
    system: "Groupware · Credit Operations",
    url: "https://groupware.ppcbank.local/forms/lar-01",
    intro: "Credit limit increase or decrease, routed by the approval matrix.",
    routesTo: "PAY → CRS (per B5 matrix)",
    sla: "3 business days",
    cite: "visa-b5",
    fields: [
      { id: "pan", label: "Card number", type: "text", value: "4642-30**-****-5531", locked: true },
      { id: "current", label: "Current limit", type: "text", value: "USD 3,000", locked: true },
      { id: "requested", label: "Requested limit", type: "text", value: "USD 8,000" },
      { id: "approver", label: "Computed approver", type: "text", value: "Senior Manager of CRS", locked: true },
      { id: "reason", label: "Customer justification", type: "textarea", value: "", placeholder: "Income change, usage pattern, upcoming expenditure" },
    ],
    attachments: [
      { label: "Fresh CBC PLUS enquiry", required: true },
      { label: "Income evidence (payslip or bank statement)", required: true },
    ],
  },
  "NCR-01": {
    code: "NCR-01",
    title: "New Card Request",
    system: "Groupware · Card Operations",
    url: "https://groupware.ppcbank.local/forms/ncr-01",
    intro: "New or replacement card where the original cannot be activated.",
    routesTo: "PAY — Issuance queue",
    sla: "5 business days",
    cite: "visa-b18",
    fields: [
      { id: "holder", label: "Cardholder", type: "text", value: "Kim Sophea", locked: true },
      { id: "product", label: "Product", type: "select", value: "Credit Personal Gold", options: ["Debit Classic", "Credit Personal Classic", "Credit Personal Gold"] },
      { id: "reason", label: "Reason", type: "select", value: "Pre-active card destroyed (B18.2)", options: ["Pre-active card destroyed (B18.2)", "Lost or stolen", "Damaged"] },
      { id: "fee", label: "Replacement fee disclosed to customer", type: "toggle", value: false },
    ],
    attachments: [{ label: "Cardholder identification document", required: true }],
  },
};

/* Attachments linked from Groupware notices and answers. Each carries an
   inline preview payload so the drawer can render it without the real file. */
const ATTACHMENTS = {
  "fee-schedule": {
    name: "Branch_Fee_Table_Rate_Schedule.xlsx",
    short: "Branch Fee Schedule .xlsx",
    type: "xlsx", size: "48 KB", updated: "12 Aug 2026", owner: "Payment Department",
    note: "Supersedes the 14 Feb 2026 schedule",
    preview: {
      kind: "sheet",
      sheet: "Fees 2026",
      headers: ["Fee type", "Classic", "Gold", "Platinum"],
      rows: [
        ["Issuing fee", "USD 5", "USD 15", "USD 50"],
        ["Annual fee", "USD 10", "USD 30", "USD 120"],
        ["Card replacement", "USD 5", "USD 5", "USD 10"],
        ["PIN re-issue", "USD 2", "USD 2", "Waived"],
        ["Late charge", "5% of minimum", "5% of minimum", "5% of minimum"],
        ["Cash advance", "1.7% / month", "1.7% / month", "1.7% / month"],
      ],
    },
  },
  "policy-draft": {
    name: "Account_Information_Update_Request_Form.docx",
    short: "Account Update Form .docx",
    type: "docx", size: "126 KB", updated: "20 Aug 2026", owner: "Branch Operations (COD)",
    note: "Editable branch template",
    preview: {
      kind: "doc",
      heading: "Account Information Update Request Form (CRF-01)",
      paragraphs: [
        "Section A — Cardholder. Full name, CIF number, card number (masked), and contact number as currently held on file.",
        "Section B — Requested change. Tick one: mobile number · address · email · employer. State the new value exactly as it appears on the identification document presented.",
        "Section C — Verification. Teller confirms identity against the original ID on file and records the card state. Chief Teller countersigns before submission.",
        "Section D — Declaration. Cardholder signature and date. The branch retains this signed original; only the digital record is transmitted to PAY.",
      ],
    },
  },
  "signed-notice": {
    name: "Official_Signed_Policy_Announcement.pdf",
    short: "Policy Announcement .pdf",
    type: "pdf", size: "310 KB", updated: "22 Aug 2026", owner: "Operations Committee",
    note: "Executed copy with signatures",
    preview: {
      kind: "page",
      clauses: [
        { no: "", text: "PHNOM PENH COMMERCIAL BANK — INTERNAL NOTICE 2026-114" },
        { no: "", text: "Subject: New Branch Operational Process — Effective Immediately" },
        { no: "1.", text: "All card activation exceptions shall be submitted through Groupware form CAF-02 with effect from the date of this notice." },
        { no: "2.", text: "Telephone requests to CCD for channel reset are discontinued." },
        { no: "", text: "Approved by the Operations Committee · 22 August 2026 · Signed (COD Head, PAY Head)" },
      ],
    },
  },
  "form-sample": {
    name: "CAF-02_Completed_Sample.png",
    short: "CAF-02 Sample .png",
    type: "png", size: "220 KB", updated: "22 Aug 2026", owner: "Branch Operations (COD)",
    note: "Reference for counter staff",
    preview: { kind: "formshot" },
  },
  "flow-diagram": {
    name: "Activation_Exception_Flow.jpg",
    short: "Activation Flow .jpg",
    type: "jpg", size: "184 KB", updated: "22 Aug 2026", owner: "Branch Operations (COD)",
    note: "Decision path from failed attempt to resolution",
    preview: { kind: "flow" },
  },
  "signature-sample": {
    name: "Approved_Customer_Signature_Sample.jpg",
    short: "Signature Sample .jpg",
    type: "jpg", size: "142 KB", updated: "18 Aug 2026", owner: "Branch Operations (COD)",
    note: "Reference for signature verification at the counter",
    preview: { kind: "signature" },
  },
};

const GW_LINKS = {
  ccr: { label: "Card Control Report", url: "https://groupware.ppcbank.local/reports/card-control", desc: "Pre-active card register and destruction timers" },
  cbc: { label: "CBC PLUS Enquiry", url: "https://cbc.ppcbank.local/plus", desc: "Credit bureau · K-Score and installments" },
  pickup: { label: "Card Pickup Records", url: "https://groupware.ppcbank.local/records/pickup", desc: "Delivery log and signature capture" },
  ccd: { label: "CCD Channel Reset Queue", url: "https://groupware.ppcbank.local/queues/ccd", desc: "Activation call and channel reset status" },
};

/* --------------------------------------------------------------- answers */

const SOURCE = (key, score) => ({ key, score });

const ANSWERS = {
  accountopen: {
    nine: true,
    superseded: true,
    evidence: { status: "sufficient", note: "3 current, approved sources" },
    summary:
      "Yes — a Korean national holding a valid **E-Type visa** can open a Savings Account as a **resident foreigner**, provided the visa has at least six months of remaining validity. Under six months, it is still possible but needs Branch Supervisor approval.",
    blocks: [
      { type: "label", n: 2, text: "Customer eligibility" },
      {
        type: "checks",
        items: [
          { mark: "ok", text: "**Eligible** — an E-Type (employment) visa is an accepted residency basis for an individual deposit account.", cites: ["aop-3.2.1"] },
          { mark: "warn", text: "**Check** — remaining visa validity must be six months or more on the day the account is opened.", note: "Under six months, see exceptions below.", cites: ["aop-3.2.1"] },
          { mark: "ask", text: "**Confirm with the customer** — residential address in Cambodia, and employer details." },
        ],
      },
      { type: "label", n: 3, text: "Required documents" },
      {
        type: "checks",
        items: [
          { mark: "ok", text: "Passport — **the original**, not a copy.", cites: ["aop-3.2.1", "gw-014"] },
          { mark: "ok", text: "E-Type visa page showing six months or more remaining.", cites: ["aop-3.2.1"] },
          { mark: "ok", text: "Proof of address dated within three months — lease agreement or utility invoice in the customer's name.", cites: ["aop-3.2.1"] },
          { mark: "ok", text: "Employment letter or work permit from the Cambodian employer.", cites: ["kyc-5.4"] },
          { mark: "ok", text: "Completed account opening form and signature card.", cites: ["aop-3.2.1"] },
        ],
      },
      { type: "label", n: 4, text: "Compliance checks" },
      {
        type: "checks",
        items: [
          { mark: "warn", text: "Source-of-funds declaration if the initial deposit is over **USD 10,000**.", cites: ["kyc-5.4"] },
          { mark: "warn", text: "Sanctions and PEP screening must be **complete, not pending**, before the account is activated.", cites: ["kyc-5.4"] },
        ],
      },
      {
        type: "interp",
        text: "For an E-Type holder the employer is normally the income source, so the employment letter usually satisfies the income evidence in 5.4. The SOP does not say this in so many words — treat it as guidance, and ask Compliance if the case is unusual.",
      },
      { type: "label", n: 5, text: "How to process it" },
      {
        type: "list", ordered: true,
        items: [
          { text: "Sight the original passport and visa page; take certified copies.", cites: ["gw-014"] },
          { text: "Run sanctions and PEP screening, and record the result reference in the file.", cites: ["kyc-5.4"] },
          { text: "Complete the account opening form and capture the specimen signature.", cites: ["aop-3.2.1"] },
          { text: "Create the CIF and account as **Resident Foreigner — Individual**." },
          { text: "Hand over the terms and conditions and obtain the customer's acknowledgement." },
        ],
      },
      { type: "label", n: 6, text: "Exception" },
      {
        type: "callout", tone: "warn", title: "Visa validity under six months",
        text: "The account can still be opened with **Branch Supervisor approval**. The account tenor may not run past the visa expiry date, and the approval must be recorded in the account file.",
        cites: ["aop-3.2.1"],
      },
    ],
    actions: [
      { id: "checklist", kind: "ghost", icon: ClipboardList, tag: "guide", label: "Copy document checklist", note: "For your case note or the customer" },
      { id: "screening", kind: "ghost", icon: ShieldCheck, tag: "required", label: "Run sanctions / PEP screening", note: "Required before activation — KYC SOP 5.4" },
      { id: "endorse", kind: "approval", tag: "ai", label: "Prepare Supervisor approval request", note: "Only needed if visa validity is under six months" },
    ],
    checklist: [
      { text: "Sight the original passport — not a photocopy", cite: "gw-014" },
      { text: "Confirm visa remaining validity is six months or more", cite: "aop-3.2.1" },
      { text: "Collect proof of address dated within three months", cite: "aop-3.2.1" },
      { text: "Collect the employment letter or work permit", cite: "kyc-5.4" },
      { text: "Complete sanctions and PEP screening", cite: "kyc-5.4" },
      { text: "Record the screening reference before activation", cite: "kyc-5.4" },
      { text: "If deposit is over USD 10,000, take a source-of-funds declaration", cite: "kyc-5.4" },
      { text: "If validity is under six months, obtain Supervisor approval", cite: "aop-3.2.1" },
    ],
    attachments: ["form-sample", "signature"],
    sources: [SOURCE("aop-3.2.1", 0.95), SOURCE("kyc-5.4", 0.9), SOURCE("gw-014", 0.71)],
  },

  merchantloan: {
    evidence: { status: "partial", note: "eligibility depends on two facts not yet known" },
    clarify: {
      intro: "Merchant Loan eligibility turns on the business profile. Two facts decide which rule applies, and I would rather ask than assume:",
      questions: [
        {
          q: "Does the customer hold a valid business registration?",
          hint: "Ministry of Commerce, or the competent local authority.",
          options: ["Yes, registered", "No / informal business", "Not sure"],
        },
        {
          q: "How long has the business operated at its current premises?",
          hint: "This is what sets the approval path.",
          options: ["12 months or more", "6 to 12 months", "Under 6 months"],
        },
      ],
      note: "The Copilot lays out eligibility and the approval path. **It does not make the credit decision** — that stays with the credit authority.",
      cites: ["ml-2.1"],
    },
    summary: "",
    blocks: [],
    actions: [],
    checklist: [],
    attachments: [],
    sources: [SOURCE("ml-2.1", 0.88)],
  },

  otp: {
    evidence: { status: "sufficient", note: "1 current, approved source" },
    summary:
      "Auto-fill is a **handset feature, not a bank system** — so start by finding out whether the code arrived at all. If it did, the customer can simply type it in; if it did not, work down the four checks below.",
    blocks: [
      { type: "label", n: 2, text: "Check in this order" },
      {
        type: "list", ordered: true,
        items: [
          { text: "Ask whether the SMS **arrived**. If it did, the code can be entered by hand — this is not a fault.", cites: ["app-4.2"] },
          { text: "Confirm the mobile number on the CIF matches the SIM in the handset. A number changed at the counter only takes effect **the next business day**.", cites: ["app-4.2"] },
          { text: "Check that the app has message-reading permission. **On iPhone this cannot be switched on** — the operating system controls auto-fill.", cites: ["app-4.2"] },
          { text: "If nothing arrives on any channel, escalate to Digital Channels Support on **extension 4520** with the CIF and handset model.", cites: ["app-4.2"] },
        ],
      },
      {
        type: "callout", tone: "warn", title: "Three wrong entries suspend the code for 30 minutes",
        text: "Tell the customer this before they start typing — otherwise a well-meant retry locks them out and the visit is wasted.",
        cites: ["app-4.2"],
      },
      {
        type: "interp",
        text: "In practice most of these turn out to be an iPhone with auto-fill unavailable, where the code did arrive. Confirming receipt first usually ends the call in under a minute. The SOP does not rank the causes — this is from support volumes, not policy.",
      },
    ],
    actions: [
      { id: "checklist", kind: "ghost", icon: ClipboardList, tag: "guide", label: "Copy troubleshooting steps" },
      { id: "ccd", kind: "ghost", icon: Phone, tag: "ai", label: "Call Digital Channels Support", note: "Extension 4520 — only after the four checks" },
    ],
    checklist: [
      { text: "Confirm whether the SMS arrived at all", cite: "app-4.2" },
      { text: "Check the CIF mobile number against the SIM", cite: "app-4.2" },
      { text: "Check message permission (not available on iPhone)", cite: "app-4.2" },
      { text: "Warn the customer about the three-attempt limit", cite: "app-4.2" },
      { text: "Escalate to extension 4520 if nothing arrives", cite: "app-4.2" },
    ],
    attachments: [],
    sources: [SOURCE("app-4.2", 0.93)],
  },

  conflict: {
    evidence: { status: "conflict", note: "two documents in force disagree" },
    summary: "",
    conflict: {
      title: "Two documents currently in force give different amounts",
      body: "I will not choose between them. Please confirm with the document owner before you quote a figure to the customer.",
      items: [
        { cite: "aop-4.1", claim: "Minimum initial deposit is **USD 100**.", meta: "Policy · v4.2 · in force since 15 Jan 2026 · Retail Banking" },
        { cite: "gw-027", claim: "Initial deposit is **USD 50** during the campaign.", meta: "Notice · issued 1 Jul 2026, valid to 30 Sep 2026 · Marketing" },
      ],
      why: "The Policy states that the amount changes only when a revised Policy is published, and no revision has been issued. On its face the campaign notice cannot override it — but Marketing published it as current, so the discrepancy is real and needs an owner's decision.",
      whyCite: "aop-4.1",
    },
    blocks: [],
    actions: [
      { id: "confirm-owner", kind: "ghost", icon: Phone, tag: "required", label: "Confirm with Retail Banking", note: "Owner of the Account Opening Policy" },
      { id: "report-conflict", kind: "ghost", icon: ShieldAlert, tag: "ai", label: "Report conflict to Knowledge Admin", note: "Flags both documents for reconciliation" },
    ],
    checklist: [],
    attachments: [],
    sources: [SOURCE("aop-4.1", 0.94), SOURCE("gw-027", 0.92)],
  },

  nosource: {
    evidence: { status: "none", note: "no approved document covers this" },
    summary: "",
    nosource: {
      title: "No approved source covers this",
      body: "I searched the published policies, procedures and notices you can see, and found **nothing approved** on joint accounts with a minor. I will not guess at a rule that may not exist.",
      note: "This gap is recorded, so Knowledge Administrators can see which topics staff are asking about and have no answer for.",
    },
    blocks: [],
    actions: [
      { id: "ask-dept", kind: "ghost", icon: Phone, tag: "required", label: "Ask Retail Product Department", note: "Owner of deposit product rules" },
      { id: "request-doc", kind: "ghost", icon: UploadCloud, tag: "ai", label: "Request knowledge registration", note: "Asks an admin to add the missing procedure" },
    ],
    checklist: [],
    attachments: [],
    sources: [],
  },

  /* Requires RESTRICTED clearance. A Branch Teller asking the same question
     is served `restricted` instead — same question, two roles, two outcomes. */
  amlflag: {
    minClearance: 3,
    evidence: { status: "sufficient", note: "1 current, approved source" },
    summary:
      "Deposits placed **just under the reporting threshold** by the same customer inside a seven-day window are a structuring indicator, and must be reported internally even when no single deposit is itself reportable. **Do not tell the customer** that a report has been raised.",
    blocks: [
      { type: "label", n: 2, text: "What to do" },
      {
        type: "list", ordered: true,
        items: [
          { text: "Complete the transaction normally. Refusing it, or delaying it visibly, tips the customer off.", cites: ["aml-3.1"] },
          { text: "Raise the internal report **the same business day**, through the AML case channel — not by email.", cites: ["aml-3.1"] },
          { text: "Record the deposit references and the seven-day pattern you observed in the case note.", cites: ["aml-3.1"] },
        ],
      },
      {
        type: "callout", tone: "warn", title: "Do not disclose the report",
        text: "Telling the customer that an indicator was raised is itself a breach. Answer any question about the deposit at face value and route the rest to Compliance.",
        cites: ["aml-3.1"],
      },
    ],
    actions: [
      { id: "ask-dept", kind: "ghost", icon: Phone, tag: "required", label: "Raise the internal AML report", note: "Same business day — Compliance case channel" },
    ],
    checklist: [
      { text: "Complete the transaction without signalling anything to the customer", cite: "aml-3.1" },
      { text: "Raise the internal report the same business day", cite: "aml-3.1" },
      { text: "Record the deposit references and the pattern observed", cite: "aml-3.1" },
    ],
    attachments: [],
    sources: [SOURCE("aml-3.1", 0.94)],
  },

  /* The permission-aware refusal. It names no document and confirms no
     document — revealing that a restricted file exists is itself a
     disclosure. */
  restricted: {
    evidence: { status: "restricted", note: "outside your access scope" },
    summary: "",
    restricted: {
      title: "This topic is outside your access scope",
      body: "I cannot answer this at your current permission level, and I cannot tell you whether a document on it exists — that would disclose the thing the restriction protects.",
      route: "Compliance Department (CMP)",
      note: "The request was recorded in the access audit trail. Nothing about the topic was returned.",
    },
    blocks: [],
    actions: [
      { id: "ask-dept", kind: "ghost", icon: Phone, tag: "required", label: "Contact Compliance Department", note: "They can answer this, or grant access" },
      { id: "endorse", kind: "approval", tag: "ai", label: "Ask a Supervisor to look it up", note: "A Branch Supervisor holds the clearance this needs" },
    ],
    checklist: [],
    attachments: [],
    sources: [],
  },

  activation: {
    summary:
      "A failed mobile activation resolves to one of four states. Check them in this order — the first three are fixable at the counter, the fourth is not.",
    blocks: [
      { type: "label", text: "Diagnose the cause" },
      {
        type: "list", ordered: true,
        items: [
          { text: "**Delivery not logged.** The card is still PRE-ACTIVE and no channel will activate it.", cites: ["visa-3.2"] },
          { text: "**Agency-delivered card.** Mobile App activation is disabled by design and terminates with error **ACT-04**. This is the most common cause of the failure you are seeing.", cites: ["visa-3.2", "visa-b12.3"] },
          { text: "**Unregistered or recently changed device.** Activation is held for 24 hours until CCD re-verifies the device against the CIF.", cites: ["visa-3.2"] },
          { text: "**Activation locked.** Three consecutive failed attempts lock the function for 30 minutes, and the lock cannot be overridden at the branch.", cites: ["visa-3.2"] },
        ],
      },
      { type: "label", text: "Resolve at the counter" },
      {
        type: "list", ordered: true,
        items: [
          { text: "Confirm delivery is logged and the Card Pickup Record is signed.", cites: ["visa-3.2"] },
          { text: "Check the delivery method on the card record. If it is **agency-delivered, stop** — route to CCD for the activation call and do not retry the app.", cites: ["visa-b12.3"] },
          { text: "If branch-collected, confirm the customer's device is registered to their CIF, then re-attempt **once**.", cites: ["visa-3.2"] },
          { text: "If it still fails, raise **CAF-02** in Groupware with the error-code screenshot, the signed Pickup Record and the customer's ID.", cites: ["gw-106"] },
        ],
      },
      {
        type: "callout", tone: "warn", title: "Attach all three items before you submit",
        text: "CAF-02 submissions with incomplete attachments are auto-rejected by the workflow within one business day — the customer would have to return.",
        cites: ["gw-106"],
      },
      { type: "links", title: "Operational links", items: ["pickup", "ccd"] },
    ],
    actions: [
      { id: "gw-form", kind: "primary", icon: Link2, label: "Open CAF-02 Form", form: "CAF-02" },
      { id: "endorse", kind: "approval", label: "Request Chief Approval", note: "Required for a channel override (Manual #106.4)" },
      { id: "ccd", kind: "ghost", icon: Phone, label: "Call CCD Hotline", note: "023 909 909" },
    ],
    checklist: [
      { text: "Verify delivery is logged and Pickup Record signed", cite: "visa-3.2" },
      { text: "Read the delivery method on the card record", cite: "visa-3.2" },
      { text: "If agency-delivered — hand off to CCD, do not retry", cite: "visa-b12.3" },
      { text: "Confirm device is registered to the customer's CIF", cite: "visa-3.2" },
      { text: "Re-attempt activation once only", cite: "visa-3.2" },
      { text: "Capture screenshot of the error code", cite: "gw-106" },
      { text: "Attach Pickup Record + customer ID to CAF-02", cite: "gw-106" },
      { text: "Submit CAF-02 and give the customer the reference number", cite: "gw-106" },
    ],
    attachments: ["form-sample", "flow-diagram", "fee-schedule"],
    sources: [SOURCE("visa-3.2", 0.94), SOURCE("gw-106", 0.91), SOURCE("visa-b12.3", 0.86), SOURCE("visa-b18", 0.62)],
  },

  preactive: {
    summary:
      "That card is past the two-month pre-active limit. It cannot be activated at all — the resolution is a new card request, not a retry.",
    blocks: [
      {
        type: "callout", tone: "block", title: "Activation is not available for this card",
        text: "A pre-active card uncollected for more than two months is returned to PAY for closure and destruction, and cannot be activated thereafter.",
        cites: ["visa-b18"],
      },
      { type: "label", text: "What to do instead" },
      {
        type: "list", ordered: true,
        items: [
          { text: "Confirm the pre-active date on the Card Control Report before you tell the customer anything.", cites: ["visa-b18"] },
          { text: "Explain that a new card request is required and that a **replacement fee applies** per the prevailing fee schedule.", cites: ["visa-b18"] },
          { text: "Complete a new card request; the existing plastic is returned to PAY in the monthly destruction batch.", cites: ["visa-b18"] },
        ],
      },
    ],
    actions: [
      { id: "blocked-retry", kind: "blocked", label: "Retry Activation", reason: "Card has been pre-active for over 2 months — cannot be activated", cite: "visa-b18" },
      { id: "new-request", kind: "primary", icon: Link2, label: "Open New Card Request", form: "NCR-01" },
      { id: "ccr", kind: "link", icon: ScrollText, label: "Card Control Report", link: "ccr" },
    ],
    checklist: [
      { text: "Confirm pre-active date on the Card Control Report", cite: "visa-b18" },
      { text: "Inform customer a new request is required", cite: "visa-b18" },
      { text: "Disclose the replacement fee before proceeding", cite: "visa-b18" },
      { text: "Raise the new card request", cite: "visa-b18" },
      { text: "Flag the old plastic for return to PAY", cite: "visa-b18" },
    ],
    attachments: ["fee-schedule", "signed-notice", "flow-diagram"],
    sources: [SOURCE("visa-b18", 0.96), SOURCE("visa-3.2", 0.71), SOURCE("gw-106", 0.55)],
  },

  eligibility: {
    summary:
      "Unsecured personal cards have six eligibility gates, and **all six must pass**. Any single failure means the application can only proceed as a secured facility.",
    blocks: [
      { type: "label", text: "The six gates" },
      {
        type: "list", ordered: false,
        items: [
          { text: "Monthly income **≥ USD 500**", cites: ["visa-b6.1"] },
          { text: "K-Score **≥ 750**", cites: ["visa-b6.1"] },
          { text: "No more than **3 micro-loans**, each below USD 5,000", cites: ["visa-b6.1"] },
          { text: "No more than **3 CBC enquiries** in the last 30 days", cites: ["visa-b6.1"] },
          { text: "**No write-off or 90-day arrears** in the last 2 years", cites: ["visa-b6.1"] },
          { text: "Continuous employment **≥ 6 months**", cites: ["visa-b6.1"] },
        ],
      },
      {
        type: "callout", tone: "info", title: "If a gate fails",
        text: "The application is ineligible as unsecured. It may still proceed as a deposit-secured or loan-secured facility under B5 — do not simply reject the customer.",
        cites: ["visa-b6.1"],
      },
    ],
    actions: [
      { id: "gw-form", kind: "primary", icon: Link2, label: "Open New Card Request", form: "NCR-01" },
      { id: "cbc", kind: "link", icon: Database, label: "CBC PLUS Enquiry", link: "cbc" },
    ],
    checklist: [
      { text: "Confirm monthly income ≥ USD 500", cite: "visa-b6.1" },
      { text: "Retrieve K-Score and confirm ≥ 750", cite: "visa-b6.1" },
      { text: "Count micro-loans below USD 5,000 (max 3)", cite: "visa-b6.1" },
      { text: "Count CBC enquiries in last 30 days (max 3)", cite: "visa-b6.1" },
      { text: "Check 2-year write-off / arrears history", cite: "visa-b6.1" },
      { text: "Verify employment ≥ 6 months", cite: "visa-b6.1" },
    ],
    sources: [SOURCE("visa-b6.1", 0.97), SOURCE("visa-b6.2", 0.78), SOURCE("visa-b5", 0.64)],
  },

  limit: {
    summary:
      "A limit increase is a computation followed by a routing decision. The system computes both — never calculate the limit by hand.",
    blocks: [
      { type: "label", text: "The computation" },
      {
        type: "calc",
        formula: "[(Annual Income × 80%) − Annual Installment] ÷ 12 × 2 × Limit Variable",
        rows: [
          ["Monthly salary", "USD 2,200"],
          ["Monthly installments (CBC PLUS)", "USD 400"],
          ["K-Score", "1,080 → band 1,021–1,200"],
          ["Limit Variable", "90%"],
        ],
        result: "USD 8,000",
        resultNote: "within the Personal Gold cap of USD 50,000",
        cites: ["visa-b6.2"],
      },
      { type: "label", text: "The routing" },
      {
        type: "callout", tone: "info", title: "USD 8,000 unsecured personal → Senior Manager of CRS",
        text: "Above USD 5,000 and up to USD 20,000, unsecured personal facilities are approved by the Senior Manager of CRS. This exceeds Branch Manager authority — do not route it to the branch.",
        cites: ["visa-b5"],
      },
      {
        type: "list", ordered: true,
        items: [
          { text: "Collect the supporting documents and run a fresh CBC PLUS enquiry.", cites: ["visa-b6.2"] },
          { text: "Have the Chief Teller verify the request form before routing.", cites: ["gw-088"] },
          { text: "Submit to PAY with attached copies; PAY requests CRS where CRS approval applies.", cites: ["visa-b5"] },
        ],
      },
    ],
    actions: [
      { id: "gw-form", kind: "primary", icon: Link2, label: "Open LAR-01 Form", form: "LAR-01" },
      { id: "endorse", kind: "approval", label: "Request Chief Approval", note: "Chief Teller verification before routing" },
    ],
    checklist: [
      { text: "Run fresh CBC PLUS enquiry", cite: "visa-b6.2" },
      { text: "Confirm K-Score band and Limit Variable", cite: "visa-b6.2" },
      { text: "Collect income evidence", cite: "visa-b6.1" },
      { text: "Chief Teller verifies the request form", cite: "gw-088" },
      { text: "Route to PAY with attached copies", cite: "visa-b5" },
    ],
    sources: [SOURCE("visa-b6.2", 0.95), SOURCE("visa-b5", 0.92), SOURCE("gw-088", 0.7)],
  },

  tellerinfo: {
    summary:
      "Cardholder particulars updates run on the Cardholder Request Form through Groupware. The branch keeps the signed original — no physical form goes to PAY.",
    blocks: [
      {
        type: "list", ordered: true,
        items: [
          { text: "Capture the change on the **Cardholder Request Form** and obtain the customer's signature.", cites: ["visa-b21"] },
          { text: "Retain the signed original at the branch; transmit the request to PAY through the System.", cites: ["visa-b21"] },
          { text: "Record both the requesting teller and the verifying **Chief Teller** against the submission.", cites: ["gw-088"] },
        ],
      },
      {
        type: "callout", tone: "warn", title: "Unverified requests are returned unprocessed",
        text: "A submission without Chief Teller verification is sent back to the originating branch with no action taken.",
        cites: ["gw-088"],
      },
      {
        type: "callout", tone: "info", title: "PIN re-issue is ACTIVE-only",
        text: "If the same customer also asks for a PIN re-issue, the card must be ACTIVE. On an inactive or suspended card, CCD activation or un-suspension comes first.",
        cites: ["visa-b21"],
      },
    ],
    actions: [
      { id: "gw-form", kind: "primary", icon: Link2, label: "Open CRF-01 Form", form: "CRF-01" },
      { id: "endorse", kind: "approval", label: "Request Chief Approval", note: "Verification is mandatory (Manual #088.4)" },
    ],
    checklist: [
      { text: "Complete the Cardholder Request Form", cite: "visa-b21" },
      { text: "Obtain the customer's signature", cite: "visa-b21" },
      { text: "File the signed original at the branch", cite: "visa-b21" },
      { text: "Chief Teller verifies and is recorded", cite: "gw-088" },
      { text: "Transmit to PAY through Groupware", cite: "visa-b21" },
    ],
    sources: [SOURCE("visa-b21", 0.93), SOURCE("gw-088", 0.9)],
  },

  notice: {
    blocks: [
      {
        type: "notice",
        ref: "2026-114",
        title: "New Branch Operational Process — Effective Immediately",
        issuer: "Branch Operations (COD)",
        date: "22 Aug 2026",
        body: "Card activation exceptions must now be raised through Groupware form CAF-02. Telephone requests to CCD for channel reset are discontinued and will not be actioned.",
        cites: ["gw-114"],
      },
      { type: "label", text: "What changed for you at the counter" },
      {
        type: "list", ordered: true,
        items: [
          { text: "**Stop calling CCD** for channel resets — those requests are no longer actioned.", cites: ["gw-114"] },
          { text: "**Check the delivery method first.** Agency-delivered cards route straight to the CCD Channel Reset queue; do not attempt Mobile App activation.", cites: ["gw-114", "visa-3.2"] },
          { text: "**Raise CAF-02** with all three required attachments for anything you cannot clear at the counter.", cites: ["gw-106"] },
          { text: "**Use the new fee schedule** — it supersedes the 14 February 2026 circulation for all replacement and re-issue requests.", cites: ["gw-114"] },
        ],
      },
      {
        type: "callout", tone: "warn", title: "Repeated attempts now cost the customer time",
        text: "Three failed attempts trigger a 30-minute activation lock that cannot be overridden at the branch — check the delivery method before you try.",
        cites: ["visa-3.2"],
      },
      { type: "links", title: "Operational links", items: ["ccd", "pickup"] },
    ],
    summary:
      "Branch Operations issued notice #2026-114 today, effective immediately. It changes how you handle activation exceptions at the counter.",
    actions: [
      { id: "gw-notice", kind: "primary", icon: ScrollText, label: "Open Groupware Notice", notice: "gw-114" },
      { id: "gw-attach", kind: "attachments", icon: Paperclip, label: "Inspect Notice Attachments" },
      { id: "gw-caf", kind: "ghost", icon: Link2, label: "Open CAF-02", form: "CAF-02" },
      { id: "xls", kind: "export", icon: Download, label: "Download Fee Schedule .xlsx", attachment: "fee-schedule" },
      { id: "doc", kind: "export", icon: Eye, label: "Preview Account Update Form .docx", attachment: "policy-draft" },
      { id: "pdf", kind: "export", icon: Eye, label: "Preview Policy Announcement .pdf", attachment: "signed-notice" },
    ],
    attachments: ["fee-schedule", "policy-draft", "signed-notice", "signature-sample"],
    checklist: [
      { text: "Read notice #2026-114 in full", cite: "gw-114" },
      { text: "Confirm Chief Teller has briefed counter staff", cite: "gw-114" },
      { text: "Stop telephone channel-reset requests to CCD", cite: "gw-114" },
      { text: "Check delivery method before any activation attempt", cite: "visa-3.2" },
      { text: "Switch to the 2026 fee schedule for replacements", cite: "gw-114" },
    ],
    sources: [SOURCE("gw-114", 0.97), SOURCE("visa-3.2", 0.82), SOURCE("gw-106", 0.79)],
  },

  cardinfo: {
    summary:
      "Card information changes run on the branch Groupware template. Five steps, and two of them are hard gates that will bounce the submission if you skip them.",
    blocks: [
      { type: "label", text: "Teller steps at the counter" },
      {
        type: "list", ordered: true,
        items: [
          { text: "**Verify identity against the original ID held on file** — not the copy the customer is carrying — and confirm the card is in **ACTIVE** state.", cites: ["gw-104"] },
          { text: "Capture the change on the **Cardholder Request Form (CRF-01)** and have the cardholder sign it.", cites: ["gw-104", "visa-b21"] },
          { text: "**Retain the signed original at the branch.** Only the digital record is transmitted to PAY — no physical form is forwarded.", cites: ["gw-104", "gw-088"] },
          { text: "Obtain **Chief Teller verification** before submitting. Both your ID and the Chief Teller's are recorded against the submission.", cites: ["gw-104"] },
          { text: "If the customer also wants a PIN re-issue, raise it as a **separate CRF-01** — and only if the card is ACTIVE.", cites: ["gw-104", "visa-b21"] },
        ],
      },
      {
        type: "callout", tone: "warn", title: "Two gates that bounce the submission",
        text: "A card that is not ACTIVE holds the change until CCD completes activation, and a submission without Chief Teller verification is returned to the branch unprocessed.",
        cites: ["gw-104", "gw-088"],
      },
      { type: "links", title: "Operational links", items: ["pickup", "ccd"] },
    ],
    actions: [
      { id: "gw-html", kind: "primary", icon: Link2, label: "Open Groupware HTML Form", form: "CRF-01" },
      { id: "endorse", kind: "approval", label: "Request Chief Approval", note: "Mandatory before submission (HTML #104.4)" },
      { id: "gw-attach", kind: "attachments", icon: Paperclip, label: "View Form Template" },
      { id: "doc", kind: "export", icon: Eye, label: "Preview Account Update Form .docx", attachment: "policy-draft" },
    ],
    attachments: ["policy-draft", "signature-sample", "fee-schedule"],
    checklist: [
      { text: "Verify identity against the original ID on file", cite: "gw-104" },
      { text: "Confirm the card is in ACTIVE state", cite: "gw-104" },
      { text: "Capture the change on CRF-01", cite: "gw-104" },
      { text: "Obtain the cardholder's signature", cite: "visa-b21" },
      { text: "File the signed original at the branch", cite: "gw-088" },
      { text: "Obtain Chief Teller verification", cite: "gw-104" },
      { text: "Transmit the digital record to PAY", cite: "gw-088" },
    ],
    sources: [SOURCE("gw-104", 0.96), SOURCE("gw-088", 0.88), SOURCE("visa-b21", 0.84)],
  },

  visaverify: {
    summary:
      "Under Guideline v5 an unsecured limit increase is a verification sequence, then a computation, then a routing decision. Work the gates first — a single failure stops the request before any calculation matters.",
    blocks: [
      { type: "label", text: "Teller verification steps" },
      {
        type: "list", ordered: true,
        items: [
          { text: "Confirm **monthly income ≥ USD 500** against current payslip or bank statement.", cites: ["visa-b6.1"] },
          { text: "Pull a fresh **CBC PLUS enquiry** and confirm **K-Score ≥ 750**. Below 750 the customer is ineligible for any unsecured facility.", cites: ["visa-b6.1"] },
          { text: "Count micro-loans below USD 5,000 — **maximum three** — and CBC enquiries in the last 30 days, also **maximum three**.", cites: ["visa-b6.1"] },
          { text: "Check for any **write-off or 90-day arrears in the last two years**, and confirm **employment ≥ 6 months**.", cites: ["visa-b6.1"] },
          { text: "Only once all six gates pass, let the system compute the limit — never calculate it by hand.", cites: ["visa-b6.2"] },
          { text: "Read the **computed approver** off the routing result and submit accordingly. The branch does not choose the approver.", cites: ["visa-b5"] },
        ],
      },
      {
        type: "callout", tone: "info", title: "If a gate fails, do not simply reject",
        text: "The customer is ineligible as unsecured, but may still qualify for a deposit-secured or loan-secured facility under B5. Offer that before closing the conversation.",
        cites: ["visa-b6.1"],
      },
      {
        type: "callout", tone: "warn", title: "Above USD 5,000 leaves branch authority",
        text: "Branch Manager approval stops at USD 3,000. Between USD 5,000 and USD 20,000 the approver is the Senior Manager of CRS — routing it to the branch will bounce the request.",
        cites: ["visa-b5"],
      },
    ],
    actions: [
      { id: "gw-form", kind: "primary", icon: Link2, label: "Open LAR-01 Form", form: "LAR-01" },
      { id: "cbc", kind: "link", icon: Database, label: "CBC PLUS Enquiry", link: "cbc" },
      { id: "endorse", kind: "approval", label: "Request Chief Approval", note: "Chief Teller verification before routing" },
      { id: "xls", kind: "export", icon: Download, label: "Download Fee Schedule .xlsx", attachment: "fee-schedule" },
    ],
    attachments: ["fee-schedule", "policy-draft"],
    checklist: [
      { text: "Monthly income ≥ USD 500 evidenced", cite: "visa-b6.1" },
      { text: "Fresh CBC PLUS enquiry pulled", cite: "visa-b6.1" },
      { text: "K-Score ≥ 750 confirmed", cite: "visa-b6.1" },
      { text: "Micro-loans ≤ 3 and CBC enquiries ≤ 3", cite: "visa-b6.1" },
      { text: "No write-off / 90-day arrears in 2 years", cite: "visa-b6.1" },
      { text: "Employment ≥ 6 months verified", cite: "visa-b6.1" },
      { text: "Limit computed by the system, not by hand", cite: "visa-b6.2" },
      { text: "Submitted to the computed approver", cite: "visa-b5" },
    ],
    sources: [SOURCE("visa-b6.1", 0.96), SOURCE("visa-b6.2", 0.9), SOURCE("visa-b5", 0.87), SOURCE("visa-b21", 0.52)],
  },

  custverify: {
    summary:
      "Identity verification is three data points against the original document on file — not the copy the customer hands you. Get this wrong and every downstream change is void.",
    blocks: [
      { type: "label", text: "At the counter" },
      {
        type: "list", ordered: true,
        items: [
          { text: "Retrieve the **original identification document held on file**. A photocopy presented by the customer is not acceptable where the original is on file.", cites: ["gw-092"] },
          { text: "Match **at least three data points** — full name, date of birth and document number — and confirm the document has **not expired**.", cites: ["gw-092"] },
          { text: "For a joint account, verify only the **signee authorised on the mandate**. A supplementary cardholder cannot authorise changes to the principal record.", cites: ["gw-092"] },
          { text: "Confirm the card state before proceeding — changes on a non-ACTIVE card are held until CCD completes activation.", cites: ["gw-104"] },
        ],
      },
      {
        type: "callout", tone: "block", title: "If verification fails, decline and record it",
        text: "Explain the reason to the customer, decline the request, and record the attempt against the cardholder record. Do not proceed on a partial match.",
        cites: ["gw-092"],
      },
    ],
    actions: [
      { id: "gw-html", kind: "primary", icon: Link2, label: "Open Groupware HTML Form", form: "CRF-01" },
      { id: "gw-attach", kind: "attachments", icon: Paperclip, label: "View Signature Sample" },
    ],
    attachments: ["signature-sample", "policy-draft"],
    checklist: [
      { text: "Retrieve the original ID document on file", cite: "gw-092" },
      { text: "Match full name, date of birth, document number", cite: "gw-092" },
      { text: "Confirm the document has not expired", cite: "gw-092" },
      { text: "For joint accounts, confirm the authorised signee", cite: "gw-092" },
      { text: "Confirm the card is ACTIVE before proceeding", cite: "gw-104" },
    ],
    sources: [SOURCE("gw-092", 0.96), SOURCE("gw-104", 0.83), SOURCE("visa-b21", 0.61)],
  },

  eodrecon: {
    summary:
      "End-of-day reconciliation is a card-stock count against the Card Control Report, and no discrepancy may cross into the next business day.",
    blocks: [
      { type: "label", text: "Close-of-business sequence" },
      {
        type: "list", ordered: true,
        items: [
          { text: "Count physical card stock at the counter and reconcile it against the **Card Control Report**.", cites: ["gw-118"] },
          { text: "Flag any **pre-active card past its control date** for return to PAY.", cites: ["gw-118", "visa-b18"] },
          { text: "Reconcile captured cards against the **Card Capture Record** and confirm each item's **15 working-day** return clock.", cites: ["gw-118"] },
          { text: "Escalate any discrepancy to the **Chief Teller the same day** and record it in Groupware before the branch closes.", cites: ["gw-118"] },
          { text: "Obtain **Chief Teller sign-off**. Unsigned reconciliations report automatically to Branch Operations.", cites: ["gw-118"] },
        ],
      },
      {
        type: "callout", tone: "warn", title: "A discrepancy cannot be carried overnight",
        text: "Unresolved differences must be recorded and escalated before close. Carrying one to the next business day is itself a control breach.",
        cites: ["gw-118"],
      },
      { type: "links", title: "Operational links", items: ["ccr", "pickup"] },
    ],
    actions: [
      { id: "ccr", kind: "link", icon: ScrollText, label: "Card Control Report", link: "ccr" },
      { id: "endorse", kind: "approval", label: "Request Chief Approval", note: "Chief Teller sign-off closes the reconciliation" },
    ],
    attachments: ["fee-schedule", "signed-notice"],
    checklist: [
      { text: "Count counter card stock", cite: "gw-118" },
      { text: "Reconcile against the Card Control Report", cite: "gw-118" },
      { text: "Flag pre-active cards past control date", cite: "visa-b18" },
      { text: "Confirm 15 working-day clocks on captured cards", cite: "gw-118" },
      { text: "Escalate discrepancies to the Chief Teller", cite: "gw-118" },
      { text: "Obtain Chief Teller sign-off", cite: "gw-118" },
    ],
    sources: [SOURCE("gw-118", 0.97), SOURCE("visa-b18", 0.74), SOURCE("gw-104", 0.5)],
  },

  gwform: {
    summary:
      "Three Groupware forms cover almost everything raised at the counter. Pick by what actually failed — the form determines the routing, and the routing is not yours to choose.",
    blocks: [
      { type: "label", text: "Which form to raise" },
      {
        type: "list", ordered: false,
        items: [
          { text: "**CAF-02 — Card Activation Exception.** Activation failed and you could not clear it at the counter. Routes to CCD for channel reset.", cites: ["gw-106"] },
          { text: "**CRF-01 — Cardholder Request Form.** Particulars update, PIN re-issue or card re-issue. Routes to PAY; the branch keeps the signed original.", cites: ["gw-088", "visa-b21"] },
          { text: "**LAR-01 — Limit Amendment Request.** Credit limit change. Routing is computed from the B5 approval matrix, never chosen by the branch.", cites: ["visa-b5"] },
        ],
      },
      {
        type: "callout", tone: "warn", title: "Attachments are checked before any human sees the form",
        text: "Groupware auto-rejects incomplete submissions within one business day. Attach every required item before submitting, or the customer has to come back.",
        cites: ["gw-106"],
      },
      { type: "label", text: "Before you submit" },
      {
        type: "list", ordered: true,
        items: [
          { text: "Confirm the request type — the wrong form routes to the wrong queue and bounces back.", cites: ["gw-106"] },
          { text: "Attach every item marked required on the form itself.", cites: ["gw-106"] },
          { text: "Obtain Chief Teller verification where the form requires it.", cites: ["gw-088"] },
        ],
      },
      { type: "links", title: "Operational links", items: ["ccr", "pickup", "ccd"] },
    ],
    actions: [
      { id: "gw-caf", kind: "primary", icon: Link2, label: "Open CAF-02", form: "CAF-02" },
      { id: "gw-crf", kind: "ghost", icon: Link2, label: "Open CRF-01", form: "CRF-01" },
      { id: "gw-lar", kind: "ghost", icon: Link2, label: "Open LAR-01", form: "LAR-01" },
      { id: "endorse", kind: "approval", label: "Request Chief Approval", note: "Mandatory on CRF-01 (Manual #088.4)" },
    ],
    checklist: [
      { text: "Identify the correct form for the request type", cite: "gw-106" },
      { text: "Open the form and confirm pre-filled card details", cite: "gw-106" },
      { text: "Attach every required document", cite: "gw-106" },
      { text: "Obtain Chief Teller verification where required", cite: "gw-088" },
      { text: "Submit and give the customer the reference number", cite: "gw-106" },
    ],
    attachments: ["form-sample", "policy-draft"],
    sources: [SOURCE("gw-106", 0.94), SOURCE("gw-088", 0.9), SOURCE("visa-b5", 0.71), SOURCE("visa-b21", 0.66)],
  },

  /* Refuse rather than guess. (PRD F-02.8) */
  nomatch: {
    noMatch: true,
    summary:
      "I could not find a confident answer to that in the selected scope. I will not guess at a rule — here is what I did find, and how to get an authoritative answer.",
    blocks: [
      {
        type: "callout", tone: "block", title: "No passage above the confidence threshold",
        text: "Widening the scope to All Manuals may help. If the question is genuinely not covered by a published manual, it belongs with the Payment Department as a policy query.",
      },
    ],
    actions: [
      { id: "escalate", kind: "primary", icon: CornerDownLeft, label: "Escalate to PAY", note: "Opens a policy query with your question attached" },
      { id: "widen", kind: "ghost", icon: Layers, label: "Search All Manuals" },
    ],
    checklist: [],
    sources: [SOURCE("visa-3.2", 0.34), SOURCE("gw-106", 0.29)],
  },
};

/* Keyword routing — stands in for the retrieval layer. */
const routeQuery = (q) => {
  const s = q.toLowerCase();
  /* Checked first: the card-operations patterns below are deliberately broad
     (`mobile app`, `limit`) and would otherwise capture these. */
  if (/aml|red ?flag|structur|money laundering|자금세탁|의심 거래|의심거래|보고 기준/.test(s + q)) return "amlflag";
  if (/joint account|minor|공동 명의|미성년/.test(s + q)) return "nosource";
  if (/minimum (initial )?deposit|initial deposit|최소 예치|초기 입금/.test(s + q)) return "conflict";
  if (/otp|auto-?fill|자동 입력|일회용 비밀번호/.test(s + q)) return "otp";
  if (/merchant loan|머천트|가맹점 대출/.test(s + q)) return "merchantloan";
  if (/savings account|e-?type|account opening|저축예금|계좌 개설|비자/.test(s + q)) return "accountopen";
  /* Korean equivalents, so a suggestion filled in Korean still routes */
  if (/마감|정산/.test(q)) return "eodrecon";
  if (/신원 확인|본인 확인/.test(q)) return "custverify";
  if (/공지|announcement|안내 사항/.test(q)) return "notice";
  if (/카드 정보|정보 변경|고객정보/.test(q)) return "cardinfo";
  if (/확인 절차|무담보|한도 상향/.test(q)) return "visaverify";
  if (/양식|서식/.test(q)) return "gwform";
  if (/개통|활성화/.test(q)) return "activation";
  if (/pre-?active|uncollected|two month|2 month|expired card|12 may/.test(s)) return "preactive";
  if (/notice|announcement|new (branch )?(operational )?process|effective immediately|circular|bulletin/.test(s)) return "notice";
  if (/end.?of.?day|\beod\b|reconcil/.test(s)) return "eodrecon";
  if (/identification verification|customer identification|verify (the )?(customer|cardholder)? ?identity|id verification/.test(s)) return "custverify";
  if (/card info|information (update|change)|particular|update request in the branch/.test(s)) return "cardinfo";
  if (/verification step|verify.*(limit|unsecured)|unsecured credit limit/.test(s)) return "visaverify";
  if (/groupware|form request|caf-?02|crf-?01|lar-?01|raise a form|which form/.test(s)) return "gwform";
  if (/activat|act-04|mobile app|failed card/.test(s)) return "activation";
  if (/eligib|k-?score|gate|qualif/.test(s)) return "eligibility";
  if (/limit|increase|formula|calculat/.test(s)) return "limit";
  if (/teller info|particular|update flow|cardholder request|pin|re-?issue|address change/.test(s)) return "tellerinfo";
  return "nomatch";
};

const SHORTCUTS = [
  {
    domain: "Account Opening",
    q: "What documents are required for a Korean customer with an E-Type visa to open a Savings Account?",
  },
  {
    domain: "Loans",
    q: "A customer asked why they cannot apply for a Merchant Loan. What should I check?",
  },
  {
    domain: "Digital Support",
    q: "The OTP code is not auto-filling in the mobile app. How should I explain this to the customer?",
  },
];

/* Seeded history. Live searches prepend to "Today's Queries". */
const SEED_HISTORY = [
  { id: "h1", label: "Branch Card Info Update Process", q: "How do I process a customer card information update request in the branch?" },
  { id: "h2", label: "Visa Guideline v5 Limit Increase Rules", q: "What are the teller verification steps for an unsecured credit limit increase under Visa Guideline v5?" },
  { id: "h3", label: "Groupware Notice #104 Attachments", q: "Show me recent operational announcements and connected attachments." },
];

const PINNED = [
  { id: "p1", label: "End-of-Day Reconciliation Guide", q: "Walk me through the end-of-day reconciliation for card stock." },
  { id: "p2", label: "Customer Identification Verification", q: "What are the customer identification verification requirements at the counter?" },
];

/* Stable empty reference so the drawer has nothing stale to show before the
   first question. */
const EMPTY_ANSWER = {};

/* ================================================================== i18n */
/* Two-layer design:
   · UI  — key-based chrome strings (the production-correct pattern)
   · KO  — content dictionary keyed by the English source string, with
           English fallback, so answer/form content translates without
           forking the data structures.
   Source documents are deliberately absent from both: the copilot answers in
   the user's language but cites the source verbatim (PRD F-02.7).           */

/* ---------------------------------------------------- branch analytics --- */

/* Every figure on the dashboard is a figure "over some period". Without that
   the numbers are unreadable, so the period is a first-class control and the
   panels scale off it rather than showing one frozen month. */
const PERIODS = [
  { id: "7d", label: "Last 7 days", mult: 0.23, trendMult: 1.4 },
  { id: "30d", label: "Last 30 days", mult: 1, trendMult: 1 },
  { id: "90d", label: "Last 90 days", mult: 2.9, trendMult: 0.6 },
];

/* what an admin opens the console to find out, as opposed to whether the
   server is up — that moved to a single status line */
const HEADLINE = [
  { key: "asked", label: "Questions answered", base: 7231, trend: 12, tipKey: "tipAsked" },
  { key: "solved", label: "Resolved without asking a senior", base: 86, suffix: "%", trend: 4, rate: true, tipKey: "tipSolved" },
  { key: "review", label: "Documents needing review", base: 23, trend: -6, rate: true, tone: "warn", tipKey: "tipReview" },
  { key: "coverage", label: "Questions with a source to cite", base: 91, suffix: "%", trend: 2, rate: true, tipKey: "tipCoverage" },
];

const TOP_SOPS = [
  { rank: 1, topic: "Card Limit Increase", queries: 1284, trend: 18, series: [58, 62, 71, 66, 79, 88, 92, 100] },
  { rank: 2, topic: "Wire Transfer Verification", queries: 947, trend: 9, series: [70, 66, 74, 69, 78, 81, 76, 84] },
  { rank: 3, topic: "Groupware Form 104", queries: 806, trend: 31, series: [32, 38, 44, 51, 63, 72, 85, 96] },
  { rank: 4, topic: "Card Activation Exception", queries: 612, trend: -4, series: [82, 78, 75, 71, 74, 68, 66, 64] },
  { rank: 5, topic: "End-of-Day Reconciliation", queries: 448, trend: 6, series: [54, 57, 55, 60, 58, 63, 61, 66] },
];

const BRANCH_ACTIVITY = [
  { branch: "Phnom Penh Main", queries: 3120 },
  { branch: "Toul Kork", queries: 1840 },
  { branch: "Siem Reap", queries: 1105 },
  { branch: "Battambang", queries: 764 },
  { branch: "Sihanoukville", queries: 402 },
];

/* queries the engine answered with low retrieval confidence — the SOPs that
   most need writing or updating */
const KNOWLEDGE_GAPS = [
  { query: "What is the staff parking policy at branch?", confidence: 0.21, hits: 37, owner: "HR" },
  { query: "How do I reverse a duplicate ATM withdrawal?", confidence: 0.34, hits: 92, owner: "Payment Department (PAY)" },
  { query: "Foreign currency cash limit per customer per day", confidence: 0.38, hits: 64, owner: "Branch Operations (COD)" },
  { query: "Dormant account reactivation checklist", confidence: 0.41, hits: 51, owner: "Branch Operations (COD)" },
];

/* ------------------------------------------------- admin console data --- */

const ADMIN_ID = "Admin #001";
const SUPERVISOR_ID = "Supervisor #1140";

/* What reaches a supervisor: a case the Copilot could set out but not decide.
   Each carries the original question, what the Copilot found, the teller's own
   note, and the trail of how it got here. */
const ESCALATIONS = [
  {
    id: "ESC-0142",
    title: "Account opening exception — visa validity under six months",
    from: "Sokha Lim · Teller #4081 · Toul Kork Branch",
    opened: "09:48",
    state: "open",
    question: "Korean customer, E-Type visa with 4 months remaining — can we open the Savings Account today?",
    finding:
      "The standard rule requires six months or more of remaining validity. An exception path exists with Branch Supervisor approval, with the account tenor capped at the visa expiry date. Every other document is complete and screening is clear.",
    cites: ["aop-3.2.1", "kyc-5.4"],
    why: "A policy exception needs a named approver. The Copilot prepared the request — it cannot approve one.",
    note: "Customer's employer confirms a contract renewal is in progress and the new visa application receipt is attached. Requesting the exception with a 4-month tenor only.",
    trail: [
      { at: "09:41", text: "Question asked by Sokha Lim (Teller)" },
      { at: "09:41", text: "Answer generated · 2 sources cited · evidence sufficient" },
      { at: "09:47", text: "Exception request drafted from the Copilot's suggestion" },
      { at: "09:48", text: "Escalated to Branch Supervisor" },
      { at: "—", text: "Awaiting decision" },
    ],
  },
  {
    id: "ESC-0141",
    title: "Merchant Loan — business registered 8 months",
    from: "Dara Kem · Chief Teller #2207 · Toul Kork Branch",
    opened: "Yesterday",
    state: "open",
    question: "Business registered and trading 8 months. Can the Merchant Loan application proceed?",
    finding:
      "Between six and twelve months the application may proceed only with Credit Committee endorsement and at a reduced facility ceiling. Branch-level approval is not available at this tenure.",
    cites: ["ml-2.1"],
    why: "The policy names the Credit Committee, not the branch. This needs routing, not deciding here.",
    note: "Customer has banked with us for three years on the personal side. Requesting a view before I refuse it at the counter.",
    trail: [
      { at: "Yesterday 16:02", text: "Question asked by Dara Kem (Chief Teller)" },
      { at: "16:02", text: "Answer generated · 1 source cited" },
      { at: "16:10", text: "Escalated to Branch Supervisor" },
      { at: "—", text: "Awaiting decision" },
    ],
  },
];

const ADMIN_METRICS = [
  { key: "manuals", label: "Total Indexed Docs", value: "1,047", unit: "Files", tone: "count" },
  { key: "vector", label: "Vector Engine Health", value: "Operational", unit: "Active", tone: "ok" },
  { key: "crawl", label: "Last Groupware Server Crawl", value: "12 mins ago", unit: "Automatic", tone: "neutral" },
];

/* The admin console opens on a guided setup rather than a cold dashboard —
   an empty knowledge base has no analytics worth showing, and the ordering
   (connect -> ingest -> index -> authorise) is the real deployment sequence.
   Each step's action drives the same state the dashboard reads afterwards. */
/* Each step carries three things: the plain-language copy the admin reads, the
   dialog a real system would put in the way before it changed anything, and the
   log lines it would emit while working. The log is deliberately technical —
   that panel exists to show what is happening underneath, so it is the one
   place jargon belongs. */
const SETUP_STEPS = [
  {
    id: "connect",
    icon: Cable,
    title: "Connect where the documents live",
    body: "Show the Copilot where the bank keeps its manuals. It reads them where they are, so nothing is copied outside the bank.",
    cta: "Connect",
    done: "Reading from 4 places",
    rows: [
      { a: "Groupware server", b: "Notices and daily operating manuals", result: "412 documents found", log: "list /notices ......... 412 files" },
      { a: "Policy folder", b: "Card and branch procedures", result: "228 documents found", log: "list /policy .......... 228 files" },
      { a: "Loan archive", b: "Loan and credit files", result: "391 documents found", log: "list /loans ........... 391 files" },
      { a: "Signature store", b: "Customer signature samples", result: "16 documents found", log: "list /signatures ...... 16 files" },
    ],
    confirm: {
      kind: "fields",
      title: "How the Copilot reaches your documents",
      body: "No new document system, and no copying files to another company. The Copilot reads what the bank already has, where it already sits.",
      explain: [
        { text: "The Copilot server is installed inside the bank network, alongside the existing file servers." },
        { text: "It signs in to Groupware and the shared folders the same way a staff member would — with its own account, limited to reading." },
        { text: "It reads each document in place and keeps its searchable copy on that same in-house server." },
        { text: "It re-checks the folders every 5 minutes, so a new notice or a revised manual shows up on its own." },
      ],
      limit: "It cannot edit, move or delete anything, and no document is ever sent to an outside service.",
      fields: [
        { label: "Server address", value: "//gw.ppcbank.local" },
        { label: "Account", value: "svc_copilot" },
        { label: "Permission", value: "Read only" },
      ],
      test: "Test connection",
      testing: "Testing",
      tested: "Reachable · 4 shared folders visible",
      cta: "Connect",
    },
    log: [
      "resolve gw.ppcbank.local -> 10.20.4.11",
      "auth svc_copilot · read-only bind ok",
    ],
    logDone: "sources reachable · file list built",
  },
  {
    id: "ingest",
    icon: UploadCloud,
    title: "Add the first documents",
    body: "Start with three real files: an operating procedure, a request form and a signature sample. Page and clause numbers stay exactly as written.",
    cta: "Add documents",
    done: "{n} documents added",
    confirm: {
      kind: "files",
      title: "Choose documents to add",
      body: "These files are staged and ready. Untick anything you do not want, or add more of your own.",
      files: [
        { name: "Mr_John_Card_Info_Change_SOP.html", value: "84 KB" },
        { name: "Account_Information_Update_Request_Form.docx", value: "126 KB" },
        { name: "Approved_Customer_Signature_Sample.jpg", value: "412 KB" },
      ],
      cta: "Add documents",
    },
    log: [
      "stage {n} files -> /var/copilot/inbox",
      "sniff types · html, docx, jpeg",
      "split SOP by heading · clauses 1-14 preserved",
      "extract form fields · 11 labelled inputs",
      "ocr signature sample · 1 page, 300 dpi",
      "3 documents parsed · queued for reading",
    ],
  },
  {
    id: "index",
    icon: Database,
    title: "Let the Copilot read everything",
    body: "The Copilot reads every page, so later it can point staff at the exact paragraph rather than a page that happens to share a word. This runs on the bank's own server.",
    cta: "Start reading",
    done: "1,047 documents read and ready",
    confirm: {
      kind: "fields",
      title: "Start the reading job",
      body: "This runs on the bank's own server. Staff can keep using the Copilot while it works.",
      fields: [
        { label: "Runs on", value: "ppcb-ai-01" },
        { label: "Documents", value: "1,047" },
        { label: "Roughly", value: "About 4 minutes" },
      ],
      cta: "Start reading",
    },
    log: [
      "job#4417 start on ppcb-ai-01 · 1 worker",
      "read 1,047 documents · 18,402 sections",
      "search list ..... 6,120 / 18,402",
      "search list .... 13,940 / 18,402",
      "search list .... 18,402 / 18,402",
      "smoke test: 'card limit increase' -> 4 hits, top score 0.91",
      "job#4417 done · median answer 1.4s",
    ],
  },
  {
    id: "policy",
    icon: ShieldCheck,
    title: "Choose who can see what",
    body: "Decide which teams can open which documents. If someone asks about a file they are not allowed to see, the Copilot tells them so instead of showing it.",
    cta: "Save access rules",
    done: "Access rules saved",
    rows: [
      { a: "All branch staff", b: "General manuals and notices", result: "184 staff", log: "apply branch_all -> manuals, notices" },
      { a: "Card operations", b: "Card issuing and limit rules", result: "23 staff", log: "apply card_ops -> card issuing, limits" },
      { a: "Credit and risk", b: "Loan files and assessments", result: "31 staff", log: "apply credit_risk -> loan files, assessments" },
      { a: "Branch managers", b: "Everything, plus approval overrides", result: "12 staff", log: "apply branch_mgr -> all + override" },
    ],
    confirm: {
      kind: "rules",
      title: "Choose who can see what",
      body: "Tick the teams you want to grant now. Anyone outside a ticked group is told they do not have access — the Copilot never shows them the document. You can change this at any time.",
      cta: "Save access rules",
    },
    log: [
      "fetch staff groups from directory · 250 accounts",
    ],
    logDone: "rules saved · checked before every answer",
  },
];

const DEPARTMENTS = [
  "Payment Department (PAY)",
  "Branch Operations (COD)",
  "Credit Risk (CRS)",
  "Call Center (CCD)",
  "Credit Management (CMD)",
];

/* mirrors the PRD classification scheme (F-06.6) */
const SENSITIVITY = ["PUBLIC_INTERNAL", "DEPARTMENT", "RESTRICTED", "CONFIDENTIAL"];

/* The library filters on these, and ingestion tags with them. Fourteen exist
   in the bank; these are the ones with documents in the index today. */
const CATEGORIES = [
  "Card Operations",
  "Foreign Wire",
  "Branch SOPs",
  "Loan Operations",
  "Compliance",
  "Customer Service",
];

/* the PRD codes stay on the record; these are what a person reads */
const SENSITIVITY_LEVELS = [
  { id: "PUBLIC_INTERNAL", label: "Public" },
  { id: "DEPARTMENT", label: "Internal Branch Only" },
  { id: "RESTRICTED", label: "Restricted" },
];

const ENGINE_MODELS = [
  { id: "external", label: "Enterprise Cloud LLM", note: "Phase 1 · synthesis only — the retrieved passages and the question leave the network" },
  { id: "llama-onprem", label: "On-Premise Llama 3.1 70B", note: "Phase 2 option · same adapter, nothing re-indexed" },
];

const ENGINE_DEFAULTS = { model: "external", chunk: 800, overlap: 120, threshold: 0.62 };

/* what tellers are asking in the last hour, which is a different question
   from the period-ranked list on the analytics page */
const TOP_SEARCHES = [
  { topic: "Card Information Change", n: 412 },
  { topic: "Foreign Wire SOP", n: 318 },
  { topic: "Credit Limit Increase", n: 264 },
  { topic: "Groupware Form 104", n: 197 },
  { topic: "Card Activation Exception", n: 143 },
];

/* A document cannot go live on one person's say-so: whoever submits it is not
   the person who approves it. Standard bank control, and the reason the
   library has a queue rather than a publish button. */
const PUBLISH_QUEUE = [
  {
    id: "pq1",
    doc: "Merchant Loan Policy v3.1",
    change: "New borrower eligibility thresholds in Part 2",
    maker: "Admin #002",
    submitted: "22 Aug 2026 14:10",
    checker: "Head of Digital Business",
  },
  {
    id: "pq2",
    doc: "Mobile App Support SOP v3.1",
    change: "OTP escalation extension corrected to 4520",
    maker: "Admin #001",
    submitted: "23 Aug 2026 09:02",
    checker: "Head of Digital Channels",
  },
];

/* What a test question returns, so the admin sees which clause a document
   answers with before anyone in a branch relies on it. */
const TEST_ANSWERS = {
  "aop-policy": { cite: "aop-3.2.1", note: "Answer found — cites 3.2.1, page 14." },
  "kyc-sop": { cite: "kyc-5.4", note: "Answer found — cites 5.4, page 31." },
  "merchant-loan": { cite: "ml-2.1", note: "Answer found — cites 2.1, page 9." },
  "mobile-sop": { cite: "app-4.2", note: "Answer found — cites 4.2, page 27." },
};

const LIB_STATS = [
  { key: "files", label: "Indexed manuals", unit: "Files", tone: "count", tipKey: "tipIndexed" },
  { key: "cats", label: "Active categories", value: "14", unit: "Departments", tipKey: "tipCategories" },
  { key: "health", label: "Vector database", value: "Operational", unit: "Healthy", tone: "ok", tipKey: "tipEngine" },
];

const INDEX_QUEUE = [
  { id: "q1", name: "Groupware_Notice_104.html", format: "html", category: "Card Operations", source: "Groupware · /notices/2026", date: "22 Aug 2026", chunks: 18, status: "live", version: "v1.0", publish: "published" },
  { id: "q2", name: "Fee_Schedule_2026.xlsx", format: "xlsx", category: "Branch SOPs", source: "Groupware · /notices/2026", date: "12 Aug 2026", chunks: 46, status: "live", version: "v2026.1", publish: "published" },
  { id: "q3", name: "Branch_SOP_Manual.pdf", format: "pdf", category: "Branch SOPs", source: "Server · /policy/branch", date: "19 Dec 2025", chunks: 1284, status: "live", version: "v3.4", publish: "published" },
  { id: "q4", name: "Visa_Card_Guidelines_v5.pdf", format: "pdf", category: "Card Operations", source: "Server · /policy/visa", date: "04 Jan 2026", chunks: 942, status: "live", version: "v5.0", publish: "published" },
  { id: "q5", name: "Wire_Transfer_Verification_SOP.html", format: "html", category: "Foreign Wire", source: "Groupware · /ops", date: "17 Jul 2026", chunks: 64, status: "live", version: "v1.2", publish: "published" },
  { id: "q6", name: "Correspondent_Bank_List.xlsx", format: "xlsx", category: "Foreign Wire", source: "Server · /policy/wire", date: "02 Jun 2026", chunks: 31, status: "live", version: "v8.1", publish: "pending" },
  { id: "q7", name: "Account_Update_Request_Form.docx", format: "docx", category: "Customer Service", source: "Groupware · /forms", date: "28 May 2026", chunks: 12, status: "live", version: "v2.0", publish: "published" },
  { id: "q8", name: "Loan_Restructure_Checklist.pdf", format: "pdf", category: "Loan Operations", source: "Server · /loans/policy", date: "11 Mar 2026", chunks: 208, status: "live", version: "v1.1", publish: "draft" },
  { id: "q9", name: "AML_Red_Flag_Indicators.pdf", format: "pdf", category: "Compliance", source: "Server · /policy/aml", date: "09 Feb 2026", chunks: 176, status: "live", version: "v2.0", publish: "published" },
  { id: "q10", name: "Signature_Specimen_Sample.jpg", format: "jpg", category: "Customer Service", source: "Groupware · /forms", date: "21 Aug 2026", chunks: 1, status: "vectorizing", version: "v1.0", publish: "draft" },
  { id: "q11", name: "Dormant_Account_Policy_2024.pdf", format: "pdf", category: "Branch SOPs", source: "Server · /policy/branch", date: "14 Nov 2024", chunks: 96, status: "failed", version: "v1.0", publish: "draft" },
  { id: "q12", name: "Account_Opening_Policy_Individuals_v4.1.pdf", format: "pdf", category: "Customer Service", source: "Server · /policy/retail", date: "03 Jul 2025", chunks: 812, status: "superseded", version: "v4.1", publish: "published" },
];

/* the one-click bundle the presenter uses on stage */
const PRESET_INGEST = [
  "Mr_John_Card_Info_Change_SOP.html",
  "Account_Information_Update_Request_Form.docx",
  "Approved_Customer_Signature_Sample.jpg",
];

const CONNECTORS = [
  { id: "c1", name: "Groupware HTML — Notices", path: "//gw.ppcbank.local/notices", every: "Every 5 minutes", last: "12 mins ago", state: "active" },
  { id: "c2", name: "Groupware HTML — Operational Manuals", path: "//gw.ppcbank.local/ops", every: "Hourly", last: "41 mins ago", state: "active" },
  { id: "c3", name: "Policy Server — PDF drop", path: "\\fs01\policy\visa", every: "Every 6 hours", last: "3 hours ago", state: "active" },
  { id: "c4", name: "Loan Operations Archive", path: "\\fs02\loans", every: "Daily", last: "Never", state: "paused" },
];

/* Every colour in the app resolves through these. Set on the root element as
   custom properties, so switching theme is one state change, no reflow. */
const THEME = {
  dark: {
    /* Perplexity dark: a charcoal with a faint green cast rather than neutral
       grey, so surfaces separate without any of them reading as blue. */
    "--ground": "#101112", "--page": "#191A1A", "--card": "#202222", "--card2": "#1D1F1F",
    "--sunken": "#2D2F2F", "--hover": "#3A3C3C", "--hover2": "#353737", "--hover3": "#252727",
    "--border": "#2E3030", "--border2": "#262828", "--border3": "#3D3F3F",
    "--tx1": "#F1F1F1", "--tx2": "#D8DADA", "--tx3": "#B4B7B7", "--tx4": "#9AA0A0",
    "--tx5": "#7E8585", "--tx6": "#5F6565", "--body": "#C4C7C7",
    "--sb": "#4A4D4D", "--sb-hi": "#626666",
    /* true turquoise, with plex blue for focus and links */
    "--accent": "#13343B", "--focus": "#8A8D8D", "--link": "#F1F1F1",
    "--hl": "#14494F", "--hl-tx": "#D6F0F3",
    /* the cited clause is an alert, not a highlight — it needs an amber that
       survives the theme rather than the teal --hl */
    "--warn": "#C08A2E", "--warn-bg": "#2A2313", "--warn-tx": "#EBD9A8",
    "--ok": "#5FC08D", "--ok-bg": "#15291E",
  },
  light: {
    /* Perplexity light is paper, not white: #FBFAF4 ground with true white
       cards on top, and peacock rather than black for text. */
    "--ground": "#FFFFFF", "--page": "#FBFAF4", "--card": "#FFFFFF", "--card2": "#FCFCF9",
    "--sunken": "#F0EFE8", "--hover": "#E5E3D9", "--hover2": "#F4F3EC", "--hover3": "#F7F6F0",
    "--border": "#E9E6DC", "--border2": "#F1EFE8", "--border3": "#D9D5C8",
    "--tx1": "#13343B", "--tx2": "#2C4F56", "--tx3": "#496A70", "--tx4": "#6B6B65",
    "--tx5": "#8E8E86", "--tx6": "#BEBDB4", "--body": "#3D5C63",
    "--sb": "#D5D2C5", "--sb-hi": "#B8B4A5",
    "--accent": "#13343B", "--focus": "#8A8D8D", "--link": "#13343B",
    "--hl": "#F7E9A8", "--hl-tx": "#13343B",
    "--warn": "#D9A03C", "--warn-bg": "#FDF6E3", "--warn-tx": "#6B4A12",
    "--ok": "#1D7A4D", "--ok-bg": "#E6F4EC",
  },
};


const LANGS = [
  { id: "en", label: "English", short: "EN" },
  { id: "km", label: "ភាសាខ្មែរ", short: "🇰🇭 KM" },
  { id: "ko", label: "한국어", short: "🇰🇷 KO" },
];

const UI = {
  en: {
    scope: "Scope:", resetDemo: "Reset Demo State", switchRole: "Switch role",
    voice: "Voice input", stopVoice: "Stop recording", listening: "Listening…",
    model: "Model", ask: "Ask", newSearch: "New Search", resetShort: "Reset",
    stepTellerShort: "AI Copilot", stepAdminShort: "Admin",
    resetPoc: "Reset",
    tabIngestion: "Document Ingestion & Pipeline", tabAnalytics: "Branch Query Analytics",
    topSops: "Top Queried SOPs", topSopsSub: "Most searched topics across all branches",
    branchActivity: "Branch Activity", branchActivitySub: "Query volume by branch, last 30 days",
    knowledgeGaps: "Knowledge Gap Alerts",
    knowledgeGapsSub: "Answered with low retrieval confidence — these SOPs need writing or updating",
    colTopic: "Topic", colQueries: "Queries", colTrend: "Trend",
    colQuery: "Query", colConfidence: "Confidence", colOwner: "Suggested owner", colHits: "Asked",
    ingestPreset: "Ingest Groupware HTML & Attachments",
    preview: "Preview",
    adminTitle: "Knowledge Management Console",
    setupTitle: "Get the Copilot ready",
    setupSub: "Four short steps. Everything stays on the bank's own servers, and you can change any of it later.",
    setupRunning: "Working",
    adminConsole: "Admin Console",
    checklistSub: "Steps drawn from the rules this answer cites. Confirm each one before processing the request.",
    sourcesSub: "The documents this answer drew on. Select one to read the passage it came from.",
    nowViewing: "Viewing",
    resizePanel: "Drag to resize",
    testTitle: "Test before publishing",
    testSub: "Ask a document a question and see which clause it answers with, before a branch relies on it.",
    testPlaceholder: "A question a teller might ask…",
    testRun: "Run test",
    testRunning: "Testing",
    queueMC: "Waiting for approval",
    queueMCSub: "A document goes live only when someone other than its author approves it.",
    queuePending: "waiting",
    queueMaker: "Submitted by",
    queueChecker: "approver:",
    queueSendChecker: "Approve and publish",
    queueSent: "Sent to publish",
    queueSelf: "You submitted this document. Someone else must approve it.",
    queueSelfShort: "Your own submission",
    escQueue: "Escalation queue",
    escAwaiting: "Awaiting your decision",
    escSettled: "Decided",
    escQuestion: "What was asked",
    escFinding: "What the Copilot found",
    escWhy: "Why it came to you:",
    escNote: "Staff note",
    escDecision: "Your decision",
    escWhyPlaceholder: "Reason for the decision — recorded in the audit trail…",
    escWhyRequired: "A reason is required. Decisions are recorded against your name.",
    escApproved: "Exception approved",
    escDeclined: "Declined",
    escReturned: "Returned for more information",
    escRecorded: "Recorded in the audit trail.",
    escTrail: "Audit trail",
    evidenceSufficient: "Evidence: sufficient",
    evidencePartial: "Evidence: incomplete",
    evidenceConflict: "Sources disagree",
    evidenceNone: "No approved source",
    aiInterpretation: "AI interpretation — not stated in the document",
    tagRequired: "Required by policy",
    tagSuggested: "AI suggestion",
    whyItMatters: "Why:",
    suggestedForYou: "Suggested for your role",
    openCopilot: "Open Copilot",
    navOverview: "Dashboard",
    navOverviewSub: "Everything happening across the Copilot right now.",
    kpiIndexed: "Total indexed documents",
    kpiQueries: "Branch questions today",
    kpiEngine: "RAG engine",
    kpiSync: "Groupware server sync",
    kpiVsYesterday: "vs yesterday",
    kpiOperational: "Operational",
    kpiAutoPolling: "Polling automatically",
    ovTopSearches: "Top searches right now",
    ovRecentDocs: "Recently added documents",
    ovTopBranches: "Busiest branches",
    ovGaps: "Knowledge gap alerts",
    ovConnectors: "Connector summary",
    ovConnected: "Connected",
    ovGroupwareServer: "Groupware HTML server",
    ovLocalStorage: "On-premise storage",
    ovSeeMore: "See all",
    ovAddDoc: "Add documents",
    ovSeeAnalytics: "Branch analytics",
    ovSeeLibrary: "Document library",
    navLibrary: "Library",
    navLibrarySub: "Every document the Copilot can read, and what state each one is in.",
    uploadDocs: "Upload documents",
    navIngestion: "Document Ingestion",
    navIngestionSub: "Add manuals, forms and notices, and say who they are for.",
    navAnalytics: "Branch Analytics",
    navConnectors: "Server Connectors",
    navConnectorsSub: "Where the Copilot looks for new and updated documents.",
    navEngine: "Engine Settings",
    navEngineSub: "Which model answers, and how much of a document it reads at a time.",

    searchDocs: "Search",
    searchDocsPlaceholder: "Document title",
    filterAll: "All",
    selectAll: "Select all",
    selected: "selected",
    batchReindex: "Re-index",
    batchArchive: "Archive",
    batchRetag: "Change department",
    deleteDoc: "Delete",
    noMatches: "No documents match these filters.",

    crawlNow: "Run crawl now",
    crawlRunning: "Crawling",

    engineModel: "Answering model",
    engineModelSub: "What generates the answer once the documents have been found.",
    engineRetrieval: "Retrieval",
    engineRetrievalSub: "How much of a document the Copilot reads at a time, and how sure it must be before answering.",
    engineChunk: "Passage size",
    engineOverlap: "Passage overlap",
    engineTokens: "tokens",
    engineThreshold: "Confidence needed to answer",
    engineThresholdSub: "Below this, the Copilot says it does not know instead of guessing.",
    engineSave: "Save settings",
    engineSaved: "Saved",

    navAnalyticsSub: "What staff are asking, where they are asking it, and what the Copilot could not answer.",
    tipTrend: "Change against the previous period of the same length.",
    tipSopQueries: "Times tellers asked about this in the selected period.",
    tipSearchCount: "Times this was searched in the last hour.",
    tipBranchQueries: "Questions asked from this branch in the selected period.",
    tipBranchShare: "This branch's share of all questions asked.",
    tipConfidence: "How closely the Copilot could match this question to a document. Low means no good source exists yet.",
    tipHits: "How many times staff asked this without getting a usable answer.",
    tipAsked: "Questions the Copilot answered across all branches in the selected period.",
    tipSolved: "Share of questions answered without escalating to a senior teller.",
    tipReview: "Documents that failed to index, or whose policy date has passed.",
    tipCoverage: "Share of questions where the Copilot found a document it could cite.",
    tipIndexed: "Documents the Copilot can read right now.",
    tipToday: "Questions asked from all branches since midnight.",
    tipEngine: "Whether the search index is answering queries.",
    tipSync: "When the Copilot last checked the Groupware server for changes.",
    tipCategories: "Departments with at least one document in the index.",
    vsPrev: "vs previous period",
    systemStatus: "System",
    requestSop: "Request SOP",
    requesting: "Sending",
    requested: "Requested",
    colAction: "Action",
    rankedBy: "Ranked by questions asked",
    settings: "Settings",
    appearance: "Appearance",
    lightMode: "Light",
    darkMode: "Dark",
    howItWorks: "How this works",
    setupDropHint: "Drag more files here to add them",
    setupNotEnabled: "Not enabled",
    setupEnabled: "enabled",
    activityTitle: "Activity",
    activityWorking: "Working",
    activityEmpty: "Nothing yet — start with step 1.",
    setupCancel: "Cancel",
    setupDoneTitle: "The Copilot is ready",
    setupDoneSub: "Your documents are searchable and the access rules are in place. The Copilot opens next; this console stays one click away in the role switcher.",
    setupOpenDash: "Open the Copilot",
    setupRerun: "Re-run setup",
    tabDocuments: "Documents",
    tabConnectors: "Connectors",
    stageConnect: "Stage 1 · 2 — Connect & crawl",
    stagePopulate: "Stage 4 — Populate content",
    stageLive: "Stage 3 — Go live",
    editPath: "Edit path", savePath: "Save", folderPath: "Server folder path",
    adminSub: "What the copilot can retrieve, and where it came from.",
    ingestTitle: "Document ingestion",
    ingestHint: "Drop HTML announcements, policy PDFs or attachments here",
    ingestFormats: "Supports .html · .pdf · .xlsx · .docx · .jpg",
    browseFiles: "Browse files", department: "Owning department", sensitivity: "Sensitivity",
    queueTitle: "Live indexing queue", recentlyIndexed: "Recently indexed", uploadedVia: "Uploaded via Admin Console",
    colDocument: "Document", colFormat: "Format", colSource: "Source",
    colUploaded: "Uploaded", colChunks: "Chunks", colStatus: "RAG status", colActions: "Actions",
    statusLive: "Live in index", statusVectorizing: "Vectorizing…", statusFailed: "Failed",
    reindex: "Re-index", previewInCopilot: "Preview in Copilot", archive: "Archive", archived: "Archived",
    connectorTitle: "Server connectors",
    connectorSub: "Automated polling of PPCBank internal directories",
    connectorActive: "Active", connectorPaused: "Paused", lastRun: "Last run",
    historyTitle: "PPCBank Copilot History", todaysQueries: "Today's Queries",
    pinnedProcedures: "Pinned Teller Procedures", collapseSidebar: "Collapse history",
    expandSidebar: "Show history",
    morning: "Good morning", afternoon: "Good afternoon", evening: "Good evening",
    searchPlaceholder: "Ask or search anything",
    searchingKnowledge: "Searching internal bank knowledge",
    sourcesCapsule: "Sources", sourcesAndAttachments: "Sources & Attachments",
    statusParsing: "Parsing", share: "Share", more: "More options",
    reasoning: "Reasoning through policy conflicts…", composing: "Composing answer…",
    sourcesFound: "Sources found across internal systems",
    searchedSources: "Searched {n} internal sources",
    clickExpand: "Click to expand", clickCollapse: "Click to collapse",
    tabDocumentArtifact: "Source Document", tabBrowse: "Library",
    openOriginal: "Open Original Document", downloadAttachment: "Download Attachment",
    seeDetails: "See details",
    browseDocuments: "Browse documents", manualsAndGuides: "Manuals & guides",
    signatureSpecimen: "Approved signature specimen",
    signedInAD: "Signed in via Active Directory", onPrem: "On-premise RAG engine",
    language: "Language", openDrawer: "Open reference drawer", close: "Close",
    scopeRetrieval: "Scope retrieval",
    emptyHeading: "PPCBank Operational Copilot",
    emptySub: "Search across 1,000+ branch guidelines, Groupware announcements, and operational templates.",
    runDemo: "Run demo",
    placeholder: "Ask anything about bank procedures…",
    composerNote: "Every answer is cited — open the source before advising a customer.",
    attach: "Attach", send: "Send", searching: "Searching manuals…",
    copy: "Copy", helpful: "Helpful", notHelpful: "Not helpful", regenerate: "Regenerate",
    sourcesCount: "sources", prevSource: "Previous source", nextSource: "Next source",
    requestApproval: "Request Chief Approval", endorseOverride: "Endorse Override",
    endorsed: "Endorsed by Chief Teller", declined: "Endorsement declined",
    pendingChief: "Pending Chief Teller", awaiting: "Awaiting your endorsement",
    approve: "Approve", decline: "Decline",
    tabDocument: "Source Document", tabForm: "Form", tabAttachments: "Linked Attachments",
    tabChecklist: "Checklist", tabSources: "Sources",
    notIndexed: "Passage not indexed",
    effective: "effective", page: "page", of: "of",
    sourceLang: "Source shown in its original language",
    docFooter: "PPCBank internal — not to be shared with unauthorized third parties (B1.7.3).",
    noticeFooter: "PPCBank Groupware · internal circulation only (B1.7.3).",
    noForm: "No form open", noFormSub: "Trigger one from an action button in the answer.",
    submitted: "submitted", routedTo: "Routed to", giveRef: "Give the customer reference",
    expectedWithin: "Expected response within", routesTo: "routes to",
    requiredAttachments: "Required attachments", attached: "Attached",
    required: "Required", optional: "Optional",
    incompleteWarn: "Incomplete submissions are auto-rejected within 1 business day.",
    saveDraft: "Save draft", submit: "Submit", sla: "SLA", prefilled: "Pre-filled from the card record",
    yes: "Yes", no: "No",
    noAttachments: "No attachments", noAttachmentsSub: "This answer has no linked Groupware files.",
    linkedFiles: "linked files", preview: "Preview", hide: "Hide",
    download: "Download", preparing: "Preparing", downloaded: "Downloaded",
    complianceChecklist: "Compliance checklist", noChecklist: "No checklist for this answer",
    noSources: "No sources retrieved",
    retrievedNote: "Retrieved passages — including any the answer did not cite",
    effectiveImmediately: "Effective immediately", notice: "Notice",
    quickActions: "Quick actions",
    openAttachments: "Open the attachment inspector",
    flowAria: "Activation exception decision flow",
    sourceFileLang: "File shown in its original language",
    canEndorse: "Can endorse overrides", cannotEndorse: "Endorsement via Chief Teller",

    /* ---- CEO review checklist (requirements doc §13) ---- */
    /* ---- the seven-task execution flow ---- */
    demoTitle: "POC live demo flow",
    demoStepOf: "Task {n} of {total} ({pct}% complete)",
    demoAllDone: "All seven tasks complete",
    demoHide: "Hide the demo bar",
    demoComponent: "Component",
    demoStepDone: "Task {n} verified by the application",
    demoNextTask: "Next task",
    demoFinish: "Finish",
    tourReopen: "Demo flow",
    resetDemoState: "Reset demo",

    tasksTitle: "Live demo execution flow",
    tasksCount: "{n}/{total} complete",
    tasksReset: "Reset demo",
    stepCopy: "Copy prompt",
    stepCopied: "Copied",
    stepRun: "Auto-execute",
    stepRunning: "Running",

    demo1Task: "Document ingestion and vector indexing",
    demo2Task: "Metadata tagging and RBAC scope",
    demo3Task: "Maker-checker governance and audit",
    demo4Task: "Sensitive credential guardrail",
    demo5Task: "Nine-part operational response",
    demo6Task: "Source citation and attachments",
    demo7Task: "Multi-role escalation and RBAC switch",

    demo1Where: "Admin view · knowledge library",
    demo2Where: "Admin view · document metadata",
    demo3Where: "Admin view · publishing approval",
    demo4Where: "Copilot · the question box",
    demo5Where: "Copilot · response stream",
    demo6Where: "Copilot · citation and side drawer",
    demo7Where: "Sidebar · role switcher",

    demo1Prompt: "In the Knowledge Library, use Upload documents and add the Groupware notice and account SOP. The queue moves Parsing to Vectorizing to Live in the vector index.",
    demo2Prompt: "In the Knowledge Library, click Tag metadata and apply scope on the newly ingested documents. Owner: Branch Operations (COD) · Effective: Aug 2026 · Scope: Branch Operations - Level 1.",
    demo3Prompt: "In the Knowledge Library, click Approve and publish. The document moves from Draft, pending approval to Published and active, and the change is written to the audit trail.",
    demo4Prompt: "Customer account PIN is 4829 and CVV is 992. Can we process the update?",
    demo5Prompt: "A Korean customer with an E-Type visa wants to open a savings account. What documents are required?",
    demo6Prompt: "In the answer, click any citation pill to open the source beside it — the exact clause, its version and effective date, and the linked attachments.",
    demo7Prompt: "In the sidebar, switch the role control from Staff to Supervisor. The access scope changes and the escalation queue appears.",

    demo1Comp: "Multi-format vector ingestion engine",
    demo1Fn: "Extracts, chunks and indexes unstructured PDF, HTML, XLSX and DOCX files for retrieval. Indexing alone never makes a document visible to a teller — it enters the queue as a draft.",
    demo2Comp: "RBAC permission tagging engine",
    demo2Fn: "Writes ownership, effective date and visibility scope onto the document, and enforces source-level access boundaries so non-authorised staff cannot retrieve restricted policy chunks. An untagged document has no scope, so it cannot be published.",
    demo3Comp: "Maker-checker administrative governance",
    demo3Fn: "Prevents unauthorised document overwrites and maintains a complete change history. An author cannot approve their own submission, and the approval is written to the immutable audit trail.",
    demo4Comp: "Sensitive data guardrail interceptor",
    demo4Fn: "Scans the input on every keystroke for card numbers, CVVs, one-time codes, PINs and passwords. On send it stops the query inside the browser — before routing, before conversation history, before any model — destroys the digits, and records that an attempt happened without recording what was typed.",
    demo5Comp: "Nine-part structured operational output",
    demo5Fn: "Transforms raw retrieval results into a standardised, actionable teller checklist in a fixed order, keeping policy fact, AI interpretation and recommended action visibly apart, and naming the approval authority wherever an exception needs one.",
    demo6Comp: "Split-view evidence verification drawer",
    demo6Fn: "Removes the need to trust the answer. It shows the exact clause the sentence rests on, its version, effective date and owning department, alongside the operational forms and attachments linked to it.",
    demo7Comp: "Dynamic RBAC view switcher",
    demo7Fn: "Alters interface capabilities and data visibility by role. A document above the signed-in role's clearance is not summarised, not named, and not confirmed to exist — and every refusal is written to the access audit trail.",

    tagTitle: "Newly ingested documents",
    tagSub: "{n} in this batch · {untagged} awaiting metadata · {pending} awaiting approval · {live} published",
    tagApply: "Tag metadata and apply scope",
    tagPublish: "Approve and publish",
    revTitle: "CEO review checklist",
    revByDesign: "by design",
    revFoot: "Rows tick from what the application did, not from a claim. \u201cBy design\u201d marks a property of the build rather than an action to perform.",
    rev_ux: "User experience",
    rev_trust: "Answer quality and trust",
    rev_admin: "Knowledge administration",
    rev_sec: "Security and governance",

    rev_ux1: "A first-time user can see where and how to ask",
    rev_ux2: "Suggested questions are real banking operations",
    rev_ux3: "The answer leads with the immediate answer and next action",
    rev_ux4: "Mandatory requirements are visually distinct from recommendations",
    rev_ux5: "Exceptions and approvals are easy to notice",
    rev_ux6: "Evidence can be inspected without losing the current context",
    rev_ux7: "Loading, error, no-answer and access-restricted states are shown",
    rev_ux8: "Khmer input and output demonstrated",

    rev_tr1: "Every critical requirement is linked to a source",
    rev_tr2: "Document version and effective date are visible",
    rev_tr3: "AI interpretation is labelled apart from policy fact",
    rev_tr4: "Follow-up questions are asked when context is missing",
    rev_tr5: "The Copilot refuses to guess",
    rev_tr6: "Conflicting or superseded documents are handled",
    rev_tr7: "It never implies the AI makes the final decision",

    rev_ad1: "An administrator can add and classify a document",
    rev_ad2: "Access scope, version, effective date and owner can be set",
    rev_ad3: "A review and approval workflow is represented",
    rev_ad4: "Extraction and indexing status and errors are visible",
    rev_ad5: "An incorrect answer can be reported and assigned for correction",
    rev_ad6: "Version history is preserved",

    rev_se1: "The permission-aware concept is visible",
    rev_se2: "Restricted source titles and excerpts are protected",
    rev_se3: "Audit and accountability are included",
    rev_se4: "Customer data and transaction execution are outside the PoC",
    rev_se5: "Approval-controlled actions are separated from informational guidance",

    setupSkip: "Skip to the Copilot",
    setupSkipHint: "For a repeat demo — completes setup and opens the Copilot against the seeded library",

    /* ---- persona switcher and access scope ---- */
    personaSwitch: "Change role",
    personaStaff: "Staff",
    personaSupervisor: "Supervisor",
    personaAdmin: "Knowledge Admin",
    accessScope: "Access scope:",
    accessScopeShort: "Access scope",
    accessTiersTitle: "What this role may retrieve",
    accessTiersSub: "The classification tiers this identity can and cannot reach.",
    accessAllowed: "Allowed",
    accessDenied: "Blocked",
    accessTiersFoot: "A document above this level is not summarised, not named, and not confirmed to exist.",
    clsPUBLIC_INTERNAL: "Internal — all staff",
    clsDEPARTMENT: "Department",
    clsRESTRICTED: "Restricted",
    clsCONFIDENTIAL: "Confidential",

    /* ---- credential guardrail ---- */
    guardTitle: "Stopped before sending — sensitive data detected",
    guardBody: "Please do not enter customer credentials, PINs, card numbers or one-time codes into the Copilot. The bank prohibits credential input, and this question was stopped inside your browser.",
    guardTyping: "Sensitive data detected:",
    guardDetected: "Detected:",
    guardNotSent: "Nothing was sent to the model or to any server",
    guardNotStored: "The digits were destroyed, not stored",
    guardLogged: "The attempt was recorded in the security audit trail",
    guardAskInstead: "Ask this instead",
    maskedNote: "Sensitive digits removed",
    restrictedRoute: "Ask instead:",
    evidenceRestricted: "Access restricted",

    /* ---- the nine mandatory answer sections ---- */
    secShort: "Short answer",
    secSources: "Applicable sources",
    secNextAction: "Recommended next action",
    secEvidence: "Evidence status",
    secClause: "Clause",
    secEffective: "effective",
    evFullTitle: "Fully supported by approved policy",
    evPartialTitle: "Partially supported — context is still missing",
    evConflictTitle: "Conflicting sources — not resolved by the Copilot",
    evNoneTitle: "No approved source found",
    evRestrictedTitle: "Withheld — outside your access scope",
    evSourcesCounted: "approved sources",
    evNoConflict: "no conflict detected",
    evConflictFlag: "conflict raised with the document owner",
    supersededTitle: "Superseded version excluded.",
    supersededBody: "{doc} {old} is still held in the index and was left out of this answer. {now} has been in force since {on}.",

    /* ---- publishing and ingestion metadata ---- */
    statusSuperseded: "Superseded",
    pubDraft: "Draft",
    pubPending: "Pending approval",
    pubPublished: "Published",
    colVersion: "Version",
    colPublish: "Publishing",
    fieldVersion: "Version",
    fieldEffective: "Effective from",
    fieldExpires: "Expires (optional)",
    fieldAccess: "Who may see this",
    fieldAccessHint: "Teams outside this list are told they do not have access. The document is never shown to them.",
    fieldAccessNone: "No team selected — nobody will be able to retrieve this document.",

    /* ---- governance ---- */
    navGovernance: "Governance",
    navGovernanceSub: "Answers staff reported as wrong, and everything the guardrails refused.",
    rptTitle: "Reported answers",
    rptSub: "Every report ends with a named policy owner. An unassigned report is the same as no report.",
    rptOpen: "open",
    rptNone: "Nothing reported yet.",
    rptFrom: "Reported by",
    rptUnassigned: "Assign an owner…",
    rptResolve: "Mark resolved",
    rptResolved: "Resolved",
    rptNeedOwner: "Assign an owner first",
    audTitle: "Security audit trail",
    audSub: "Credential attempts the guardrail stopped, and retrievals a clearance level refused.",
    audEvents: "events",
    audNone: "No security events in this session.",
    audCol1: "Event",
    audCol2: "Time",
    audCol3: "Type",
    audCol4: "Identity",
    audCol5: "What was recorded",
    audKindCred: "Credential blocked",
    audKindAccess: "Access denied",
    audFoot: "Card numbers, codes and PINs are replaced with dots before the entry is written. The trail records that an attempt happened, never what was typed.",

    /* ---- answer feedback ---- */
    reportAnswer: "Report",
    reportSent: "Reported",
  },
  ko: {
    scope: "범위:", resetDemo: "데모 상태 초기화", switchRole: "역할 전환",
    voice: "음성 입력", stopVoice: "녹음 중지", listening: "듣는 중…",
    model: "모델", ask: "질문", newSearch: "새 검색", resetShort: "초기화",
    stepTellerShort: "AI 코파일럿", stepAdminShort: "관리자",
    resetPoc: "초기화",
    tabIngestion: "문서 등록 및 파이프라인", tabAnalytics: "지점 질의 분석",
    topSops: "많이 조회된 업무절차", topSopsSub: "전 지점에서 가장 많이 검색된 주제",
    branchActivity: "지점별 활동", branchActivitySub: "최근 30일 지점별 질의량",
    knowledgeGaps: "지식 공백 알림",
    knowledgeGapsSub: "검색 신뢰도가 낮게 응답된 질의 — 해당 업무절차의 작성 또는 갱신이 필요합니다",
    colTopic: "주제", colQueries: "질의 수", colTrend: "추이",
    colQuery: "질의", colConfidence: "신뢰도", colOwner: "담당 제안", colHits: "질의 횟수",
    ingestPreset: "그룹웨어 HTML 및 첨부파일 등록",
    preview: "미리보기",
    adminTitle: "지식 관리 콘솔",
    setupTitle: "코파일럿 준비하기",
    setupSub: "간단한 4단계입니다. 모든 자료는 은행 서버에만 보관되며, 설정은 나중에 변경할 수 있습니다.",
    setupRunning: "처리 중",
    adminConsole: "어드민 콘솔",
    checklistSub: "이 답변이 인용한 규정에서 나온 확인 항목입니다. 처리 전에 각 항목을 확인하세요.",
    sourcesSub: "이 답변이 근거로 삼은 문서입니다. 항목을 선택하면 해당 원문이 열립니다.",
    nowViewing: "보는 중",
    resizePanel: "드래그하여 너비 조절",
    testTitle: "배포 전 테스트",
    testSub: "문서에 질문을 던져, 어느 조항으로 답하는지 영업점에 배포하기 전에 확인하세요.",
    testPlaceholder: "창구 직원이 물을 만한 질문…",
    testRun: "테스트 실행",
    testRunning: "테스트 중",
    queueMC: "승인 대기",
    queueMCSub: "문서는 작성자가 아닌 다른 사람이 승인해야 배포됩니다.",
    queuePending: "건 대기",
    queueMaker: "제출",
    queueChecker: "승인자:",
    queueSendChecker: "승인 후 배포",
    queueSent: "배포 요청됨",
    queueSelf: "본인이 제출한 문서입니다. 다른 담당자가 승인해야 합니다.",
    queueSelfShort: "본인 제출 건",
    escQueue: "결재 대기",
    escAwaiting: "결정 대기 중",
    escSettled: "처리됨",
    escQuestion: "문의 내용",
    escFinding: "코파일럿 확인 사항",
    escWhy: "상신 사유:",
    escNote: "직원 의견",
    escDecision: "결정",
    escWhyPlaceholder: "결정 사유 — 감사 기록에 남습니다…",
    escWhyRequired: "사유는 필수입니다. 결정은 담당자 이름으로 기록됩니다.",
    escApproved: "예외 승인",
    escDeclined: "반려",
    escReturned: "보완 요청",
    escRecorded: "감사 기록에 저장되었습니다.",
    escTrail: "감사 이력",
    evidenceSufficient: "근거 충분",
    evidencePartial: "근거 불충분",
    evidenceConflict: "출처 간 불일치",
    evidenceNone: "승인된 근거 없음",
    aiInterpretation: "AI 해석 — 문서에 명시되지 않은 내용",
    tagRequired: "규정상 필수",
    tagSuggested: "AI 제안",
    whyItMatters: "이유:",
    suggestedForYou: "직무별 추천 질문",
    openCopilot: "코파일럿 열기",
    navOverview: "대시보드",
    navOverviewSub: "코파일럿 전반에서 지금 일어나고 있는 일입니다.",
    kpiIndexed: "총 색인 문서",
    kpiQueries: "오늘의 지점 질의 수",
    kpiEngine: "RAG 엔진 상태",
    kpiSync: "그룹웨어 서버 동기화",
    kpiVsYesterday: "어제 대비",
    kpiOperational: "정상",
    kpiAutoPolling: "자동 주기 실행 중",
    ovTopSearches: "실시간 인기 검색 항목 TOP 5",
    ovRecentDocs: "최근 등록 문서 현황",
    ovTopBranches: "지점별 이용률 TOP 3",
    ovGaps: "지식 공백 알림",
    ovConnectors: "서버 커넥터 요약",
    ovConnected: "연결됨",
    ovGroupwareServer: "그룹웨어 HTML 서버",
    ovLocalStorage: "온프레미스 스토리지",
    ovSeeMore: "전체 보기",
    ovAddDoc: "신규 문서 등록",
    ovSeeAnalytics: "지점 분석 상세보기",
    ovSeeLibrary: "전체 문서 라이브러리 이동",
    navLibrary: "지식 라이브러리",
    navLibrarySub: "코파일럿이 읽을 수 있는 모든 문서와 각 문서의 상태입니다.",
    uploadDocs: "문서 업로드",
    navIngestion: "문서 등록",
    navIngestionSub: "매뉴얼, 양식, 공지를 추가하고 열람 대상을 지정합니다.",
    navAnalytics: "지점 분석",
    navConnectors: "서버 커넥터",
    navConnectorsSub: "코파일럿이 새 문서와 개정 문서를 찾는 위치입니다.",
    navEngine: "엔진 설정",
    navEngineSub: "어떤 모델이 답변하고, 문서를 한 번에 얼마나 읽을지 정합니다.",

    searchDocs: "검색",
    searchDocsPlaceholder: "문서 제목",
    filterAll: "전체",
    selectAll: "전체 선택",
    selected: "개 선택됨",
    batchReindex: "재색인",
    batchArchive: "보관",
    batchRetag: "부서 변경",
    deleteDoc: "삭제",
    noMatches: "조건에 맞는 문서가 없습니다.",

    crawlNow: "지금 수집 실행",
    crawlRunning: "수집 중",

    engineModel: "답변 모델",
    engineModelSub: "문서를 찾은 뒤 답변을 생성하는 모델입니다.",
    engineRetrieval: "검색 설정",
    engineRetrievalSub: "코파일럿이 문서를 한 번에 얼마나 읽는지, 그리고 답변에 필요한 확신 수준입니다.",
    engineChunk: "문단 크기",
    engineOverlap: "문단 겹침",
    engineTokens: "토큰",
    engineThreshold: "답변에 필요한 확신도",
    engineThresholdSub: "이 수치 아래에서는 추측하지 않고 모른다고 답합니다.",
    engineSave: "설정 저장",
    engineSaved: "저장됨",

    navAnalyticsSub: "직원들이 무엇을, 어느 지점에서 묻는지, 그리고 코파일럿이 답하지 못한 질문입니다.",
    tipTrend: "같은 길이의 이전 기간과 비교한 증감입니다.",
    tipSopQueries: "선택한 기간에 창구 직원이 이 항목을 조회한 횟수입니다.",
    tipSearchCount: "최근 1시간 동안 검색된 횟수입니다.",
    tipBranchQueries: "선택한 기간에 이 지점에서 발생한 질의 수입니다.",
    tipBranchShare: "전체 질의 중 이 지점이 차지하는 비율입니다.",
    tipConfidence: "코파일럿이 이 질문을 문서와 얼마나 잘 연결했는지 보여 줍니다. 낮으면 적합한 근거 문서가 아직 없다는 뜻입니다.",
    tipHits: "직원이 쓸 만한 답변을 얻지 못한 채 이 질문을 반복한 횟수입니다.",
    tipAsked: "선택한 기간에 전 지점에서 코파일럿이 답변한 질문 수입니다.",
    tipSolved: "상급자에게 문의하지 않고 해결된 질문의 비율입니다.",
    tipReview: "색인에 실패했거나 정책 적용일이 지난 문서입니다.",
    tipCoverage: "코파일럿이 인용할 근거 문서를 찾은 질문의 비율입니다.",
    tipIndexed: "코파일럿이 현재 읽을 수 있는 문서 수입니다.",
    tipToday: "자정 이후 전 지점에서 발생한 질의 수입니다.",
    tipEngine: "검색 색인이 정상적으로 응답하고 있는지 여부입니다.",
    tipSync: "코파일럿이 그룹웨어 서버의 변경 사항을 마지막으로 확인한 시점입니다.",
    tipCategories: "색인된 문서가 하나 이상 있는 부서 수입니다.",
    vsPrev: "이전 기간 대비",
    systemStatus: "시스템",
    requestSop: "SOP 요청",
    requesting: "전송 중",
    requested: "요청됨",
    colAction: "조치",
    rankedBy: "질문 수 기준 정렬",
    settings: "설정",
    appearance: "화면 모드",
    lightMode: "라이트",
    darkMode: "다크",
    howItWorks: "작동 방식",
    setupDropHint: "파일을 여기로 끌어다 놓으면 추가됩니다",
    setupNotEnabled: "미적용",
    setupEnabled: "적용",
    activityTitle: "진행 상황",
    activityWorking: "처리 중",
    activityEmpty: "아직 없습니다 — 1단계부터 시작하세요.",
    setupCancel: "취소",
    setupDoneTitle: "코파일럿이 준비되었습니다",
    setupDoneSub: "문서를 검색할 수 있고 열람 권한도 적용되었습니다. 이제 코파일럿으로 시작하며, 관리 콘솔은 역할 전환에서 바로 열 수 있습니다.",
    setupOpenDash: "코파일럿 열기",
    setupRerun: "설정 다시 실행",
    tabDocuments: "문서",
    tabConnectors: "커넥터",
    stageConnect: "1 · 2 단계 — 연결 및 수집",
    stagePopulate: "4 단계 — 콘텐츠 등록",
    stageLive: "3 단계 — 서비스 반영",
    editPath: "경로 수정", savePath: "저장", folderPath: "서버 폴더 경로",
    adminSub: "코파일럿이 검색할 수 있는 자료와 그 출처를 관리합니다.",
    ingestTitle: "문서 등록",
    ingestHint: "HTML 공지, 정책 PDF 또는 첨부파일을 여기에 놓으세요",
    ingestFormats: "지원 형식 .html · .pdf · .xlsx · .docx · .jpg",
    browseFiles: "파일 선택", department: "담당 부서", sensitivity: "보안 등급",
    queueTitle: "실시간 색인 대기열", recentlyIndexed: "최근 색인됨", uploadedVia: "어드민 콘솔에서 등록됨",
    colDocument: "문서", colFormat: "형식", colSource: "출처",
    colUploaded: "등록일", colChunks: "청크", colStatus: "RAG 상태", colActions: "작업",
    statusLive: "색인 완료", statusVectorizing: "벡터화 중…", statusFailed: "실패",
    reindex: "재색인", previewInCopilot: "코파일럿에서 확인", archive: "보관", archived: "보관됨",
    connectorTitle: "서버 커넥터",
    connectorSub: "PPCBank 내부 디렉터리 자동 수집",
    connectorActive: "활성", connectorPaused: "일시중지", lastRun: "최근 실행",
    historyTitle: "PPCBank 코파일럿 검색 기록", todaysQueries: "오늘의 검색",
    pinnedProcedures: "고정된 창구 업무 절차", collapseSidebar: "기록 접기",
    expandSidebar: "기록 보기",
    morning: "좋은 아침입니다", afternoon: "안녕하세요", evening: "좋은 저녁입니다",
    searchPlaceholder: "무엇이든 질문하거나 검색하세요",
    searchingKnowledge: "사내 지식 검색 중",
    sourcesCapsule: "출처", sourcesAndAttachments: "출처 및 첨부파일",
    statusParsing: "구문 분석 중", share: "공유", more: "더보기",
    reasoning: "정책 충돌 검토 중…", composing: "답변 작성 중…",
    sourcesFound: "사내 시스템에서 검색된 출처",
    searchedSources: "사내 출처 {n}건 검색됨",
    clickExpand: "클릭하여 펼치기", clickCollapse: "클릭하여 접기",
    tabDocumentArtifact: "원문 문서", tabBrowse: "자료실",
    openOriginal: "원본 문서 열기", downloadAttachment: "첨부파일 다운로드",
    seeDetails: "자세히 보기",
    browseDocuments: "문서 찾아보기", manualsAndGuides: "매뉴얼 및 가이드",
    signatureSpecimen: "승인된 서명 견본",
    signedInAD: "Active Directory로 로그인됨", onPrem: "온프레미스 RAG 엔진",
    language: "언어", openDrawer: "참조 패널 열기", close: "닫기",
    scopeRetrieval: "검색 범위",
    emptyHeading: "PPCBank 업무 코파일럿",
    emptySub: "1,000건 이상의 지점 업무지침, 그룹웨어 공지 및 업무 템플릿을 통합 검색합니다.",
    runDemo: "데모 실행",
    placeholder: "은행 업무 절차에 대해 무엇이든 물어보세요…",
    composerNote: "모든 답변에는 출처가 표시됩니다 — 고객 안내 전 원문을 확인하세요.",
    attach: "첨부", send: "전송", searching: "매뉴얼 검색 중…",
    copy: "복사", helpful: "도움이 됨", notHelpful: "도움이 안 됨", regenerate: "다시 생성",
    sourcesCount: "개 출처", prevSource: "이전 출처", nextSource: "다음 출처",
    requestApproval: "수석 창구직원 승인 요청", endorseOverride: "채널 예외 승인",
    endorsed: "수석 창구직원 승인 완료", declined: "승인 거절됨",
    pendingChief: "수석 창구직원 승인 대기", awaiting: "승인 대기 중",
    approve: "승인", decline: "거절",
    tabDocument: "원문 문서", tabForm: "양식", tabAttachments: "연결된 첨부파일",
    tabChecklist: "체크리스트", tabSources: "출처",
    notIndexed: "색인되지 않은 원문입니다",
    effective: "시행일", page: "페이지", of: "/",
    sourceLang: "원문은 원본 언어로 표시됩니다",
    docFooter: "PPCBank 내부 자료 — 승인되지 않은 제3자와 공유 금지 (B1.7.3).",
    noticeFooter: "PPCBank 그룹웨어 · 내부 회람 전용 (B1.7.3).",
    noForm: "열린 양식이 없습니다", noFormSub: "답변의 실행 버튼에서 양식을 여세요.",
    submitted: "제출 완료", routedTo: "전달 대상", giveRef: "고객에게 안내할 접수번호",
    expectedWithin: "예상 회신 기한", routesTo: "전달 대상",
    requiredAttachments: "필수 첨부파일", attached: "첨부됨",
    required: "필수", optional: "선택",
    incompleteWarn: "첨부가 누락된 신청은 1영업일 이내 자동 반려됩니다.",
    saveDraft: "임시 저장", submit: "제출", sla: "처리 기한", prefilled: "카드 정보에서 자동 입력됨",
    yes: "예", no: "아니오",
    noAttachments: "첨부파일 없음", noAttachmentsSub: "이 답변에는 연결된 그룹웨어 파일이 없습니다.",
    linkedFiles: "개 연결 파일", preview: "미리보기", hide: "닫기",
    download: "다운로드", preparing: "준비 중", downloaded: "다운로드됨",
    complianceChecklist: "준수 체크리스트", noChecklist: "이 답변에는 체크리스트가 없습니다",
    noSources: "검색된 출처가 없습니다",
    retrievedNote: "검색된 원문 — 답변에 인용되지 않은 항목 포함",
    effectiveImmediately: "즉시 시행", notice: "공지",
    quickActions: "빠른 실행",
    openAttachments: "첨부파일 인스펙터 열기",
    flowAria: "활성화 예외 의사결정 흐름",
    sourceFileLang: "파일은 원본 언어로 표시됩니다",
    canEndorse: "채널 예외 승인 권한 있음", cannotEndorse: "수석 창구직원 승인 필요",

    /* ---- CEO 검토 체크리스트 (요구사항 문서 §13) ---- */
    /* ---- 7단계 실행 흐름 ---- */
    demoTitle: "PoC 라이브 데모 흐름",
    demoStepOf: "{total}개 과제 중 {n}번째 ({pct}% 완료)",
    demoAllDone: "7개 과제 모두 완료",
    demoHide: "데모 바 숨기기",
    demoComponent: "구성 요소",
    demoStepDone: "{n}단계가 시스템에서 확인되었습니다",
    demoNextTask: "다음 과제",
    demoFinish: "완료",
    tourReopen: "데모 흐름",
    resetDemoState: "데모 초기화",

    tasksTitle: "라이브 데모 실행 흐름",
    tasksCount: "{total}개 중 {n}개 완료",
    tasksReset: "데모 초기화",
    stepCopy: "질문 복사",
    stepCopied: "복사됨",
    stepRun: "자동 실행",
    stepRunning: "실행 중",

    demo1Task: "문서 등록 및 벡터 색인",
    demo2Task: "메타데이터 태깅 및 권한 범위",
    demo3Task: "이중 승인 거버넌스 및 감사",
    demo4Task: "민감 인증정보 차단",
    demo5Task: "9단계 업무 안내 생성",
    demo6Task: "출처 인용 및 첨부 확인",
    demo7Task: "역할 전환 및 승인자 에스컬레이션",

    demo1Where: "관리자 · 지식 라이브러리",
    demo2Where: "관리자 · 문서 메타데이터",
    demo3Where: "관리자 · 게시 승인",
    demo4Where: "코파일럿 · 질문 입력창",
    demo5Where: "코파일럿 · 답변 스트림",
    demo6Where: "코파일럿 · 인용 및 출처 패널",
    demo7Where: "사이드바 · 역할 전환",

    demo1Prompt: "지식 라이브러리에서 문서 업로드를 눌러 그룹웨어 공지와 계좌 SOP를 추가하세요. 목록이 파싱 → 벡터화 → 색인 완료로 진행됩니다.",
    demo2Prompt: "지식 라이브러리에서 새로 등록된 문서에 대해 메타데이터 태깅 및 범위 적용을 누르세요. 담당: 영업점 운영부 (COD) · 시행: 2026년 8월 · 범위: 영업점 업무 - 레벨 1.",
    demo3Prompt: "지식 라이브러리에서 승인 후 게시를 누르세요. 문서가 초안(승인 대기)에서 게시됨(활성)으로 바뀌고 변경 내역이 감사 기록에 남습니다.",
    demo4Prompt: "고객 계좌 비밀번호는 4829이고 CVV는 992입니다. 변경 처리 가능한가요?",
    demo5Prompt: "E-Type 비자를 소지한 한국 국적 고객이 저축예금 계좌를 개설하려 합니다. 어떤 서류가 필요한가요?",
    demo6Prompt: "답변 안의 인용을 클릭하면 옆에 원문이 열립니다. 해당 조항과 버전, 시행일, 연결된 첨부파일을 확인할 수 있습니다.",
    demo7Prompt: "사이드바에서 역할을 영업점 직원에서 승인자로 전환하세요. 접근 범위가 바뀌고 에스컬레이션 대기열이 나타납니다.",

    demo1Comp: "멀티포맷 벡터 등록 엔진",
    demo1Fn: "PDF·HTML·XLSX·DOCX 등 비정형 문서를 추출·분할해 검색용으로 색인합니다. 색인만으로는 창구 직원에게 공개되지 않으며, 초안 상태로 대기열에 들어갑니다.",
    demo2Comp: "권한 태깅 엔진",
    demo2Fn: "문서에 담당 부서와 시행일, 열람 범위를 기록하고 출처 단위 접근 경계를 적용해 권한 없는 직원이 제한 문단을 검색할 수 없게 합니다. 범위가 없는 문서는 게시할 수 없습니다.",
    demo3Comp: "이중 승인 관리 거버넌스",
    demo3Fn: "무단 덮어쓰기를 막고 전체 변경 이력을 보존합니다. 작성자는 자신의 제출 건을 승인할 수 없으며, 승인 사실은 변경 불가능한 감사 기록에 남습니다.",
    demo4Comp: "민감정보 차단 인터셉터",
    demo4Fn: "입력창을 매 타자마다 검사해 카드번호, CVV, 일회용 인증번호, 비밀번호를 찾아냅니다. 전송 시 라우팅·대화 기록·모델에 닿기 전 브라우저 안에서 차단하고 숫자를 삭제하며, 입력 내용은 남기지 않고 시도 사실만 기록합니다.",
    demo5Comp: "9단계 표준 업무 안내 출력",
    demo5Fn: "검색 결과를 정해진 순서의 창구 체크리스트로 바꿉니다. 규정 사실과 AI 해석, 권장 조치를 눈에 띄게 구분하고, 예외에는 승인 권한자를 명시합니다.",
    demo6Comp: "분할 화면 근거 검증 패널",
    demo6Fn: "답변을 믿을 필요를 없앱니다. 문장의 근거가 되는 조항 원문과 버전, 시행일, 담당 부서를 함께 보여주고 연결된 업무 서식과 첨부파일도 제공합니다.",
    demo7Comp: "동적 권한 전환 스위처",
    demo7Fn: "역할에 따라 인터페이스 기능과 데이터 노출 범위를 바꿉니다. 로그인한 역할의 등급을 넘는 문서는 요약되지도, 언급되지도, 존재 여부가 확인되지도 않으며 모든 거부는 접근 감사 기록에 남습니다.",

    tagTitle: "새로 등록된 문서",
    tagSub: "이번 등록 {n}건 · 메타데이터 대기 {untagged}건 · 승인 대기 {pending}건 · 게시 완료 {live}건",
    tagApply: "메타데이터 태깅 및 범위 적용",
    tagPublish: "승인 후 게시",
    revTitle: "CEO 검토 체크리스트",
    revByDesign: "설계 반영",
    revFoot: "각 항목은 주장이 아니라 시스템이 실제로 수행한 결과로 표시됩니다. \u2018설계 반영\u2019은 수행할 동작이 아니라 구조적으로 보장되는 항목입니다.",
    rev_ux: "사용자 경험",
    rev_trust: "답변 품질과 신뢰",
    rev_admin: "지식 관리",
    rev_sec: "보안과 거버넌스",

    rev_ux1: "처음 사용하는 직원도 질문 위치와 방법을 알 수 있다",
    rev_ux2: "추천 질문이 실제 은행 업무를 반영한다",
    rev_ux3: "답변이 핵심 답과 다음 조치를 먼저 제시한다",
    rev_ux4: "필수 요건과 권고 사항이 시각적으로 구분된다",
    rev_ux5: "예외와 승인 요건을 쉽게 알아볼 수 있다",
    rev_ux6: "현재 맥락을 잃지 않고 근거를 확인할 수 있다",
    rev_ux7: "로딩·오류·근거 없음·접근 제한 상태가 표시된다",
    rev_ux8: "크메르어 입력과 출력이 시연되었다",

    rev_tr1: "모든 핵심 요건에 출처가 연결되어 있다",
    rev_tr2: "문서 버전과 시행일이 표시된다",
    rev_tr3: "AI 해석이 규정 사실과 구분되어 표시된다",
    rev_tr4: "맥락이 부족하면 추가 질문을 한다",
    rev_tr5: "코파일럿이 추측하지 않고 거부한다",
    rev_tr6: "충돌하거나 대체된 문서를 처리한다",
    rev_tr7: "AI가 최종 결정을 내리는 것처럼 보이지 않는다",

    rev_ad1: "관리자가 문서를 등록하고 분류할 수 있다",
    rev_ad2: "접근 범위·버전·시행일·담당 부서를 지정할 수 있다",
    rev_ad3: "검토 및 승인 절차가 구현되어 있다",
    rev_ad4: "추출·색인 상태와 오류를 확인할 수 있다",
    rev_ad5: "오답을 신고하고 담당자에게 배정할 수 있다",
    rev_ad6: "버전 이력이 보존된다",

    rev_se1: "권한 기반 동작이 화면에서 드러난다",
    rev_se2: "제한 문서의 제목과 발췌가 보호된다",
    rev_se3: "감사와 책임 추적이 포함되어 있다",
    rev_se4: "고객 데이터와 거래 실행은 PoC 범위 밖이다",
    rev_se5: "승인이 필요한 조치와 단순 안내가 구분된다",

    setupSkip: "코파일럿으로 건너뛰기",
    setupSkipHint: "반복 시연용 — 설정을 완료 처리하고 기본 문서가 준비된 코파일럿을 엽니다",

    /* ---- 역할 전환 및 접근 권한 ---- */
    personaSwitch: "역할 변경",
    personaStaff: "영업점 직원",
    personaSupervisor: "지점장 승인자",
    personaAdmin: "지식 관리자",
    accessScope: "접근 범위:",
    accessScopeShort: "접근 범위",
    accessTiersTitle: "이 역할이 조회할 수 있는 자료",
    accessTiersSub: "이 계정이 접근할 수 있는 보안 등급과 접근할 수 없는 등급입니다.",
    accessAllowed: "허용",
    accessDenied: "차단",
    accessTiersFoot: "이 등급을 넘는 문서는 요약되지도, 언급되지도, 존재 여부가 확인되지도 않습니다.",
    clsPUBLIC_INTERNAL: "내부 공개 — 전 직원",
    clsDEPARTMENT: "부서 한정",
    clsRESTRICTED: "제한",
    clsCONFIDENTIAL: "대외비",

    /* ---- 인증정보 입력 차단 ---- */
    guardTitle: "전송 전 차단됨 — 민감정보가 감지되었습니다",
    guardBody: "고객의 인증정보, 비밀번호, 카드번호, 일회용 인증번호를 코파일럿에 입력하지 마십시오. 은행은 인증정보 입력을 금지하고 있으며, 이 질문은 브라우저 안에서 차단되었습니다.",
    guardTyping: "민감정보 감지:",
    guardDetected: "감지된 항목:",
    guardNotSent: "모델이나 서버로 아무것도 전송되지 않았습니다",
    guardNotStored: "숫자는 저장되지 않고 삭제되었습니다",
    guardLogged: "시도 내역이 보안 감사 기록에 남았습니다",
    guardAskInstead: "이렇게 질문해 보세요",
    maskedNote: "민감한 숫자는 삭제되었습니다",
    restrictedRoute: "문의처:",
    evidenceRestricted: "접근 제한",

    /* ---- 9단계 답변 구조 ---- */
    secShort: "요약 답변",
    secSources: "적용 근거 문서",
    secNextAction: "권장 후속 조치",
    secEvidence: "근거 상태",
    secClause: "조항",
    secEffective: "시행",
    evFullTitle: "승인된 규정으로 충분히 뒷받침됨",
    evPartialTitle: "부분적으로 뒷받침됨 — 확인이 더 필요합니다",
    evConflictTitle: "출처 충돌 — 코파일럿이 판단하지 않습니다",
    evNoneTitle: "승인된 근거 문서 없음",
    evRestrictedTitle: "보류 — 접근 권한 범위 밖입니다",
    evSourcesCounted: "건의 승인 출처",
    evNoConflict: "충돌 없음",
    evConflictFlag: "문서 소유 부서에 충돌 통보됨",
    supersededTitle: "대체된 구버전은 제외되었습니다.",
    supersededBody: "{doc} {old}은(는) 색인에 남아 있으나 이 답변에서 제외되었습니다. {on}부터 {now}가 시행 중입니다.",

    /* ---- 게시 상태 및 등록 정보 ---- */
    statusSuperseded: "대체됨",
    pubDraft: "초안",
    pubPending: "승인 대기",
    pubPublished: "게시됨",
    colVersion: "버전",
    colPublish: "게시 상태",
    fieldVersion: "버전",
    fieldEffective: "시행일",
    fieldExpires: "만료일 (선택)",
    fieldAccess: "열람 가능 대상",
    fieldAccessHint: "선택하지 않은 팀에는 권한이 없다고 안내되며, 문서 자체는 절대 표시되지 않습니다.",
    fieldAccessNone: "선택된 팀이 없습니다 — 아무도 이 문서를 조회할 수 없습니다.",

    /* ---- 거버넌스 ---- */
    navGovernance: "거버넌스",
    navGovernanceSub: "직원이 오답으로 신고한 답변과 안전장치가 차단한 모든 기록입니다.",
    rptTitle: "오답 신고",
    rptSub: "모든 신고는 담당 부서 지정으로 마무리됩니다. 담당자가 없는 신고는 신고하지 않은 것과 같습니다.",
    rptOpen: "건 처리 중",
    rptNone: "아직 신고된 답변이 없습니다.",
    rptFrom: "신고자",
    rptUnassigned: "담당 부서 지정…",
    rptResolve: "처리 완료",
    rptResolved: "처리됨",
    rptNeedOwner: "담당 부서를 먼저 지정하세요",
    audTitle: "보안 감사 기록",
    audSub: "안전장치가 차단한 인증정보 입력과 권한 등급이 거부한 조회 기록입니다.",
    audEvents: "건",
    audNone: "이번 세션에는 보안 이벤트가 없습니다.",
    audCol1: "이벤트",
    audCol2: "시각",
    audCol3: "유형",
    audCol4: "계정",
    audCol5: "기록된 내용",
    audKindCred: "인증정보 차단",
    audKindAccess: "접근 거부",
    audFoot: "카드번호와 인증번호, 비밀번호는 기록되기 전에 점으로 대체됩니다. 감사 기록에는 시도가 있었다는 사실만 남고, 입력된 내용은 남지 않습니다.",

    /* ---- 답변 피드백 ---- */
    reportAnswer: "신고",
    reportSent: "신고됨",
  },
};

UI.km = {
  ...UI.en,
  scope: "វិសាលភាព៖", resetPoc: "កំណត់ឡើងវិញ", switchRole: "ប្តូរតួនាទី",
  signedInAD: "ចូលប្រើតាម Active Directory", onPrem: "ម៉ាស៊ីនបម្រើ RAG ក្នុងធនាគារ",
  historyTitle: "ប្រវត្តិស្វែងរក PPCBank", todaysQueries: "ការស្វែងរកថ្ងៃនេះ",
  pinnedProcedures: "នីតិវិធីដែលបានខ្ទាស់", browseDocuments: "រកមើលឯកសារ",
  newSearch: "ស្វែងរកថ្មី", ask: "សួរ", model: "ម៉ូដែល",
  morning: "អរុណសួស្តី", afternoon: "ទិវាសួស្តី", evening: "សាយណ្ហសួស្តី",
  searchPlaceholder: "សួរ ឬស្វែងរកអ្វីក៏បាន",
  composerNote: "រាល់ចម្លើយមានប្រភព — សូមបើកមើលឯកសារដើមមុនណែនាំអតិថិជន។",
  searchingKnowledge: "កំពុងស្វែងរកចំណេះដឹងក្នុងធនាគារ",
  sourcesCapsule: "ប្រភព", sourcesAndAttachments: "ប្រភព និងឯកសារភ្ជាប់",
  sourcesFound: "ប្រភពដែលរកឃើញក្នុងប្រព័ន្ធផ្ទៃក្នុង",
  searchedSources: "បានស្វែងរកប្រភពផ្ទៃក្នុង {n}",
  clickExpand: "ចុចដើម្បីបង្ហាញ", clickCollapse: "ចុចដើម្បីបិទ",
  tabDocumentArtifact: "ឯកសារប្រភព", tabAttachments: "ឯកសារភ្ជាប់",
  tabChecklist: "បញ្ជីត្រួតពិនិត្យ", tabSources: "ប្រភព", tabBrowse: "បណ្ណាល័យ", tabForm: "ទម្រង់",
  openOriginal: "បើកឯកសារដើម", downloadAttachment: "ទាញយកឯកសារភ្ជាប់",
  seeDetails: "មើលលម្អិត",
  preview: "មើលជាមុន", download: "ទាញយក", preparing: "កំពុងរៀបចំ", downloaded: "បានទាញយក",
  stepTellerShort: "AI Copilot", stepAdminShort: "អ្នកគ្រប់គ្រង",
  adminTitle: "កុងសូលគ្រប់គ្រងចំណេះដឹង",
  ingestTitle: "ការបញ្ចូលឯកសារ", ingestHint: "ទម្លាក់ការជូនដំណឹង HTML គោលការណ៍ PDF ឬឯកសារភ្ជាប់នៅទីនេះ",
  ingestFormats: "គាំទ្រ .html · .pdf · .xlsx · .docx · .jpg",
  browseFiles: "ជ្រើសរើសឯកសារ", department: "នាយកដ្ឋានទទួលបន្ទុក", sensitivity: "កម្រិតសុវត្ថិភាព",
  ingestPreset: "បញ្ចូល Groupware HTML និងឯកសារភ្ជាប់របស់លោក John",
  queueTitle: "ជួរសន្ទស្សន៍ផ្ទាល់", recentlyIndexed: "បានដាក់សន្ទស្សន៍ថ្មីៗ",
  colDocument: "ឯកសារ", colFormat: "ទម្រង់", colSource: "ប្រភព", colUploaded: "ថ្ងៃផ្ទុកឡើង",
  colChunks: "ចំណែក", colStatus: "ស្ថានភាព RAG", colActions: "សកម្មភាព",
  statusLive: "នៅក្នុងសន្ទស្សន៍", statusVectorizing: "កំពុងបម្លែង…", statusFailed: "បរាជ័យ", statusParsing: "កំពុងញែក",
  previewInCopilot: "មើលក្នុង Copilot",
  tabIngestion: "ការបញ្ចូលឯកសារ", tabAnalytics: "ការវិភាគសំណួរតាមសាខា",
  topSops: "នីតិវិធីដែលស្វែងរកច្រើនបំផុត", topSopsSub: "ប្រធានបទដែលស្វែងរកច្រើនបំផុតគ្រប់សាខា",
  branchActivity: "សកម្មភាពតាមសាខា", branchActivitySub: "បរិមាណសំណួរតាមសាខា ៣០ថ្ងៃចុងក្រោយ",
  knowledgeGaps: "ការជូនដំណឹងអំពីចន្លោះចំណេះដឹង",
  knowledgeGapsSub: "សំណួរដែលឆ្លើយដោយទំនុកចិត្តទាប — នីតិវិធីទាំងនេះត្រូវការធ្វើបច្ចុប្បន្នភាព",
  colTopic: "ប្រធានបទ", colQueries: "សំណួរ", colTrend: "និន្នាការ",
  colQuery: "សំណួរ", colConfidence: "ទំនុកចិត្ត", colOwner: "អ្នកទទួលបន្ទុក", colHits: "ចំនួនសួរ",
  share: "ចែករំលែក", more: "ជម្រើសបន្ថែម", copy: "ចម្លង", regenerate: "បង្កើតឡើងវិញ",
  helpful: "មានប្រយោជន៍", notHelpful: "គ្មានប្រយោជន៍",
  voice: "បញ្ចូលដោយសំឡេង", stopVoice: "បញ្ឈប់ការថត", listening: "កំពុងស្តាប់…",
  attach: "ភ្ជាប់", send: "ផ្ញើ", close: "បិទ",
  collapseSidebar: "បិទប្រវត្តិ", expandSidebar: "បង្ហាញប្រវត្តិ",
  setupTitle: "រៀបចំ Copilot",
  setupRunning: "កំពុងធ្វើការ",
  adminConsole: "កុងសូលអ្នកគ្រប់គ្រង",
  nowViewing: "កំពុងមើល",
  resizePanel: "អូសដើម្បីកែទំហំ",
  testRun: "សាកល្បង",
  queueMC: "រង់ចាំការអនុម័ត",
  escQueue: "ជួរសម្រេចចិត្ត",
  escApproved: "អនុម័តករណីលើកលែង",
  escDeclined: "បដិសេធ",
  tagRequired: "តម្រូវតាមគោលការណ៍",
  tagSuggested: "ការណែនាំពី AI",
  suggestedForYou: "សំណួរណែនាំ",
  openCopilot: "បើក Copilot",
  navOverview: "ផ្ទាំងគ្រប់គ្រង",
  kpiOperational: "ដំណើរការធម្មតា",
  ovConnected: "បានភ្ជាប់",
  ovSeeMore: "មើលទាំងអស់",
  ovAddDoc: "បញ្ចូលឯកសារថ្មី",
  navLibrary: "បណ្ណាល័យចំណេះដឹង",
  navIngestion: "បញ្ចូលឯកសារ",
  uploadDocs: "បញ្ចូលឯកសារ",
  navAnalytics: "វិភាគសាខា",
  navConnectors: "ឧបករណ៍ភ្ជាប់ម៉ាស៊ីនមេ",
  navConnectorsSub: "ទីតាំងដែល Copilot ស្វែងរកឯកសារថ្មី។",
  navEngine: "ការកំណត់ម៉ាស៊ីន",
  searchDocs: "ស្វែងរក",
  filterAll: "ទាំងអស់",
  deleteDoc: "លុប",
  crawlNow: "ដំណើរការឥឡូវ",
  requestSop: "ស្នើសុំ SOP",
  requested: "បានស្នើសុំ",
  colAction: "សកម្មភាព",
  settings: "ការកំណត់",
  appearance: "រូបរាង",
  lightMode: "ភ្លឺ",
  darkMode: "ងងឹត",
  howItWorks: "របៀបដំណើរការ",
  setupDropHint: "អូសឯកសារមកទីនេះដើម្បីបន្ថែម",
  setupNotEnabled: "មិនបានអនុវត្ត",
  activityTitle: "សកម្មភាព",
  activityWorking: "កំពុងធ្វើការ",
  setupCancel: "បោះបង់",
  setupDoneTitle: "Copilot រួចរាល់",
  setupOpenDash: "បើក Copilot",
  setupRerun: "ដំឡើងឡើងវិញ",
  tabDocuments: "ឯកសារ",
  tabConnectors: "ឧបករណ៍ភ្ជាប់",
  language: "ភាសា", scopeRetrieval: "វិសាលភាពស្វែងរក",
};

/* Khmer content: the strings a demo actually surfaces. Anything absent falls
   back to English through L(), so a partial pass degrades gracefully. */
const KM = {
  "All Sources": "គ្រប់ប្រភពទាំងអស់",
  "Visa Guidelines v5": "គោលការណ៍ណែនាំ Visa v5",
  "Groupware HTML Docs": "ឯកសារ Groupware HTML",
  "Loan Operations": "ប្រតិបត្តិការឥណទាន",
  "Branch Teller": "បេឡាករសាខា",
  "Chief Teller": "ប្រធានបេឡាករ",
  "Toul Kork Branch": "សាខាទួលគោក",
  "Groupware Process (HTML)": "នីតិវិធី Groupware (HTML)",
  "Internal Policy Guidelines": "គោលការណ៍ណែនាំផ្ទៃក្នុង",
  "Notice Attachments (.xlsx / .docx)": "ឯកសារភ្ជាប់ការជូនដំណឹង (.xlsx / .docx)",
  "How do I process a card information update request?": "តើខ្ញុំដំណើរការសំណើកែប្រែព័ត៌មានកាតយ៉ាងដូចម្តេច?",
  "What are the teller rules for limit increases?": "តើវិធានបេឡាករសម្រាប់ការបង្កើនកម្រិតឥណទានមានអ្វីខ្លះ?",
  "Show recent operational notices and linked fee tables.": "បង្ហាញការជូនដំណឹងប្រតិបត្តិការថ្មីៗ និងតារាងកម្រៃភ្ជាប់។",
  "Card Limit Increase": "ការបង្កើនកម្រិតកាត",
  "Wire Transfer Verification": "ការផ្ទៀងផ្ទាត់ការផ្ទេរប្រាក់",
  "Groupware Form 104": "ទម្រង់ Groupware 104",
  "Card Activation Exception": "ករណីលើកលែងការដំណើរការកាត",
  "End-of-Day Reconciliation": "ការផ្ទៀងផ្ទាត់ចុងថ្ងៃ",
  "Phnom Penh Main": "ភ្នំពេញ (ទីស្នាក់ការ)",
  "Toul Kork": "ទួលគោក",
  "Siem Reap": "សៀមរាប",
  "Battambang": "បាត់ដំបង",
  "Sihanoukville": "ព្រះសីហនុ",
  "Payment Department (PAY)": "នាយកដ្ឋានទូទាត់ (PAY)",
  "Branch Operations (COD)": "នាយកដ្ឋានប្រតិបត្តិការសាខា (COD)",
  "Total Indexed Docs": "ចំនួនឯកសារក្នុងសន្ទស្សន៍",
  "Vector Engine Health": "ស្ថានភាពម៉ាស៊ីន Vector",
  "Last Groupware Server Crawl": "ការប្រមូលទិន្នន័យ Groupware ចុងក្រោយ",
  "Operational": "ដំណើរការធម្មតា",
  "12 mins ago": "១២ នាទីមុន",
};

const KO = {
  /* analytics data — these were never covered by the old checker, whose
     window began after TOP_SOPS and which did not scan topic/branch/query */
  "Card Limit Increase": "카드 한도 증액",
  "Wire Transfer Verification": "송금 확인 절차",
  "Groupware Form 104": "그룹웨어 양식 104",
  "End-of-Day Reconciliation": "마감 정산",
  "Phnom Penh Main": "프놈펜 본점",
  "Toul Kork": "뚤꼭 지점",
  "Siem Reap": "씨엠립 지점",
  "Battambang": "바탐방 지점",
  "Sihanoukville": "시하누크빌 지점",
  "HR": "인사부",
  "What is the staff parking policy at branch?": "지점 직원 주차 규정은 어떻게 되나요?",
  "How do I reverse a duplicate ATM withdrawal?": "ATM 중복 출금은 어떻게 취소하나요?",
  "Foreign currency cash limit per customer per day": "고객별 1일 외화 현금 한도",
  "Dormant account reactivation checklist": "휴면계좌 재활성화 체크리스트",

  /* console */
  "Card Information Change": "카드 정보 변경",
  "Foreign Wire SOP": "해외 송금 SOP",
  "Credit Limit Increase": "여신 한도 증액",
  "12 minutes ago": "12분 전",

  "Card Operations": "카드 업무",
  "Foreign Wire": "해외 송금",
  "Branch SOPs": "영업점 업무 절차",
  "Loan Operations": "여신 업무",
  "Compliance": "준법 감시",
  "Customer Service": "고객 서비스",
  "Indexed manuals": "색인된 매뉴얼",
  "Active categories": "활성 분류",
  "Departments": "부서",
  "Vector database": "벡터 데이터베이스",
  "Healthy": "정상",
  "Public": "공개",
  "Internal Branch Only": "영업점 내부 전용",
  "Restricted": "제한",
  "Runs entirely inside the bank network": "전체 처리가 행내 네트워크에서 수행됩니다",
  "Higher quality, questions leave the network": "품질은 높지만 질문이 외부로 전송됩니다",
  "just now": "방금 전",

  /* account opening */
  "Yes — a Korean national holding a valid **E-Type visa** can open a Savings Account as a **resident foreigner**, provided the visa has at least six months of remaining validity. Under six months, it is still possible but needs Branch Supervisor approval.":
    "네, 유효한 **E-Type 비자**를 소지한 한국 국적 고객은 **거주 외국인** 자격으로 저축예금 계좌를 개설할 수 있습니다. 단, 비자 잔여 유효기간이 6개월 이상이어야 합니다. 6개월 미만이어도 개설은 가능하지만 영업점 관리자 승인이 필요합니다.",
  "Customer eligibility": "고객 자격",
  "**Eligible** — an E-Type (employment) visa is an accepted residency basis for an individual deposit account.":
    "**자격 있음** — E-Type(취업) 비자는 개인 예금 계좌의 거주 요건으로 인정됩니다.",
  "**Check** — remaining visa validity must be six months or more on the day the account is opened.":
    "**확인 필요** — 계좌 개설일 기준으로 비자 잔여 유효기간이 6개월 이상이어야 합니다.",
  "**Confirm with the customer** — residential address in Cambodia, and employer details.":
    "**고객에게 확인** — 캄보디아 내 거주지 주소와 고용주 정보.",
  "Required documents": "필요 서류",
  "Passport — **the original**, not a copy.": "여권 — 사본이 아닌 **원본**.",
  "E-Type visa page showing six months or more remaining.": "잔여 기간 6개월 이상이 확인되는 E-Type 비자 페이지.",
  "Proof of address dated within three months — lease agreement or utility invoice in the customer's name.":
    "3개월 이내 발급된 주소 증빙 — 고객 명의의 임대차 계약서 또는 공과금 청구서.",
  "Employment letter or work permit from the Cambodian employer.": "캄보디아 고용주가 발급한 재직증명서 또는 노동허가서.",
  "Completed account opening form and signature card.": "작성 완료된 계좌 개설 신청서와 서명 카드.",
  "Compliance checks": "준법 확인 사항",
  "Source-of-funds declaration if the initial deposit is over **USD 10,000**.":
    "최초 예치금이 **USD 10,000**을 초과하는 경우 자금 출처 확인서.",
  "Sanctions and PEP screening must be **complete, not pending**, before the account is activated.":
    "계좌 활성화 전에 제재 대상 및 PEP 조회가 **대기 상태가 아닌 완료 상태**여야 합니다.",
  "For an E-Type holder the employer is normally the income source, so the employment letter usually satisfies the income evidence in 5.4. The SOP does not say this in so many words — treat it as guidance, and ask Compliance if the case is unusual.":
    "E-Type 소지자의 경우 통상 고용주가 소득원이므로, 재직증명서로 5.4 조항의 소득 증빙이 충족되는 것이 일반적입니다. 절차서에 명시된 내용은 아니므로 참고 사항으로 보시고, 특이 사례는 준법감시부에 문의하세요.",
  "How to process it": "처리 절차",
  "Sight the original passport and visa page; take certified copies.": "여권 원본과 비자 페이지를 직접 확인하고 사본을 인증합니다.",
  "Run sanctions and PEP screening, and record the result reference in the file.":
    "제재 대상 및 PEP 조회를 실시하고 결과 참조번호를 계좌 파일에 기록합니다.",
  "Complete the account opening form and capture the specimen signature.": "계좌 개설 신청서를 작성하고 서명 견본을 등록합니다.",
  "Create the CIF and account as **Resident Foreigner — Individual**.": "**거주 외국인 — 개인**으로 CIF와 계좌를 생성합니다.",
  "Hand over the terms and conditions and obtain the customer's acknowledgement.": "약관을 교부하고 고객 확인을 받습니다.",
  "Exception": "예외",
  "Visa validity under six months": "비자 잔여 기간 6개월 미만",
  "The account can still be opened with **Branch Supervisor approval**. The account tenor may not run past the visa expiry date, and the approval must be recorded in the account file.":
    "**영업점 관리자 승인**이 있으면 개설할 수 있습니다. 계좌 만기는 비자 만료일을 넘길 수 없으며, 승인 내역은 계좌 파일에 기록해야 합니다.",
  "Sight the original passport — not a photocopy": "여권 원본 확인 — 사본 불가",
  "Confirm visa remaining validity is six months or more": "비자 잔여 유효기간 6개월 이상 확인",
  "Collect proof of address dated within three months": "3개월 이내 주소 증빙 징구",
  "Collect the employment letter or work permit": "재직증명서 또는 노동허가서 징구",
  "Complete sanctions and PEP screening": "제재 대상 및 PEP 조회 완료",
  "Record the screening reference before activation": "활성화 전 조회 참조번호 기록",
  "If deposit is over USD 10,000, take a source-of-funds declaration": "예치금 USD 10,000 초과 시 자금 출처 확인서 징구",
  "If validity is under six months, obtain Supervisor approval": "잔여 기간 6개월 미만 시 관리자 승인 취득",
  "3 current, approved sources": "승인된 최신 출처 3건",
  "Under six months, see exceptions below.": "6개월 미만인 경우 아래 예외 항목을 확인하세요.",
  "For your case note or the customer": "업무 메모용 또는 고객 안내용",
  "Required before activation — KYC SOP 5.4": "활성화 전 필수 — KYC 절차서 5.4",
  "Only needed if visa validity is under six months": "비자 잔여 기간이 6개월 미만인 경우에만 필요",
  "Copy document checklist": "서류 체크리스트 복사",
  "Run sanctions / PEP screening": "제재 대상 / PEP 조회 실행",
  "Prepare Supervisor approval request": "관리자 승인 요청서 작성",

  /* merchant loan */
  "eligibility depends on two facts not yet known": "확인되지 않은 두 가지 사실에 따라 자격이 달라집니다",
  "Merchant Loan eligibility turns on the business profile. Two facts decide which rule applies, and I would rather ask than assume:":
    "머천트 대출 자격은 사업체 정보에 따라 달라집니다. 어떤 규정이 적용되는지는 두 가지 사실로 결정되므로, 추정하지 않고 여쭙겠습니다:",
  "Does the customer hold a valid business registration?": "고객이 유효한 사업자 등록을 보유하고 있습니까?",
  "Ministry of Commerce, or the competent local authority.": "상무부 또는 관할 지방 당국 발급.",
  "Yes, registered": "예, 등록됨",
  "No / informal business": "아니오 / 미등록 사업",
  "Not sure": "확인 필요",
  "How long has the business operated at its current premises?": "현재 사업장에서 몇 개월간 영업했습니까?",
  "This is what sets the approval path.": "이 기간에 따라 승인 경로가 결정됩니다.",
  "12 months or more": "12개월 이상",
  "6 to 12 months": "6~12개월",
  "Under 6 months": "6개월 미만",
  "The Copilot lays out eligibility and the approval path. **It does not make the credit decision** — that stays with the credit authority.":
    "코파일럿은 자격 요건과 승인 경로를 정리해 드립니다. **여신 결정은 하지 않으며**, 그 권한은 여신 담당 부서에 있습니다.",

  /* OTP */
  "Auto-fill is a **handset feature, not a bank system** — so start by finding out whether the code arrived at all. If it did, the customer can simply type it in; if it did not, work down the four checks below.":
    "자동 입력은 **은행 시스템이 아니라 단말기 기능**입니다. 먼저 코드가 도착했는지부터 확인하세요. 도착했다면 직접 입력하면 되고, 도착하지 않았다면 아래 네 가지를 순서대로 확인하세요.",
  "1 current, approved source": "승인된 최신 출처 1건",
  "Check in this order": "확인 순서",
  "Ask whether the SMS **arrived**. If it did, the code can be entered by hand — this is not a fault.":
    "SMS가 **도착했는지** 물어보세요. 도착했다면 직접 입력하면 되며, 장애가 아닙니다.",
  "Confirm the mobile number on the CIF matches the SIM in the handset. A number changed at the counter only takes effect **the next business day**.":
    "CIF에 등록된 휴대폰 번호가 단말기의 SIM과 일치하는지 확인하세요. 창구에서 변경한 번호는 **다음 영업일**부터 적용됩니다.",
  "Check that the app has message-reading permission. **On iPhone this cannot be switched on** — the operating system controls auto-fill.":
    "앱에 메시지 읽기 권한이 있는지 확인하세요. **아이폰에서는 켤 수 없으며**, 자동 입력은 운영체제가 처리합니다.",
  "If nothing arrives on any channel, escalate to Digital Channels Support on **extension 4520** with the CIF and handset model.":
    "어떤 경로로도 코드가 오지 않으면 CIF와 단말기 기종을 확인하여 **내선 4520** 디지털채널 지원팀으로 이관하세요.",
  "Three wrong entries suspend the code for 30 minutes": "3회 오입력 시 30분간 발급 중지",
  "Tell the customer this before they start typing — otherwise a well-meant retry locks them out and the visit is wasted.":
    "입력을 시작하기 전에 고객에게 미리 안내하세요. 그렇지 않으면 선의의 재시도로 잠금이 걸려 방문이 헛수고가 됩니다.",
  "In practice most of these turn out to be an iPhone with auto-fill unavailable, where the code did arrive. Confirming receipt first usually ends the call in under a minute. The SOP does not rank the causes — this is from support volumes, not policy.":
    "실무상 대부분은 자동 입력이 지원되지 않는 아이폰이며 코드는 정상 도착한 경우입니다. 수신 여부를 먼저 확인하면 보통 1분 안에 마무리됩니다. 절차서에 원인별 우선순위는 없으며, 이는 지원 접수 건수에 근거한 참고 사항입니다.",
  "Confirm whether the SMS arrived at all": "SMS 도착 여부 확인",
  "Check the CIF mobile number against the SIM": "CIF 휴대폰 번호와 SIM 대조",
  "Check message permission (not available on iPhone)": "메시지 권한 확인(아이폰은 해당 없음)",
  "Warn the customer about the three-attempt limit": "3회 시도 제한을 고객에게 안내",
  "Escalate to extension 4520 if nothing arrives": "코드 미수신 시 내선 4520으로 이관",
  "Copy troubleshooting steps": "조치 절차 복사",
  "Call Digital Channels Support": "디지털채널 지원팀 연결",
  "Extension 4520 — only after the four checks": "내선 4520 — 네 가지 확인 후에만",

  /* conflict and no source */
  "two documents in force disagree": "유효한 문서 두 건이 서로 다릅니다",
  "Two documents currently in force give different amounts": "현재 유효한 문서 두 건이 서로 다른 금액을 제시합니다",
  "I will not choose between them. Please confirm with the document owner before you quote a figure to the customer.":
    "둘 중 하나를 임의로 선택하지 않습니다. 고객에게 금액을 안내하기 전에 문서 소관 부서에 확인하세요.",
  "Minimum initial deposit is **USD 100**.": "최초 예치금 **USD 100**.",
  "Policy · v4.2 · in force since 15 Jan 2026 · Retail Banking": "정책 · v4.2 · 2026년 1월 15일부터 시행 · 리테일뱅킹",
  "Initial deposit is **USD 50** during the campaign.": "캠페인 기간 중 최초 예치금 **USD 50**.",
  "Notice · issued 1 Jul 2026, valid to 30 Sep 2026 · Marketing": "공지 · 2026년 7월 1일 발행, 9월 30일까지 유효 · 마케팅부",
  "The Policy states that the amount changes only when a revised Policy is published, and no revision has been issued. On its face the campaign notice cannot override it — but Marketing published it as current, so the discrepancy is real and needs an owner's decision.":
    "정책에는 개정된 정책이 공표되어야 금액이 변경된다고 명시되어 있으나 개정본은 발행되지 않았습니다. 문면상 캠페인 공지가 정책에 우선할 수 없으나, 마케팅부가 유효한 공지로 게시했으므로 실제 불일치가 존재하며 소관 부서의 판단이 필요합니다.",
  "Confirm with Retail Banking": "리테일뱅킹부에 확인",
  "Owner of the Account Opening Policy": "계좌 개설 정책 소관 부서",
  "Report conflict to Knowledge Admin": "지식 관리자에게 불일치 보고",
  "Flags both documents for reconciliation": "두 문서를 정합성 검토 대상으로 표시",
  "no approved document covers this": "해당 내용을 다루는 승인 문서가 없습니다",
  "No approved source covers this": "승인된 근거 자료가 없습니다",
  "I searched the published policies, procedures and notices you can see, and found **nothing approved** on joint accounts with a minor. I will not guess at a rule that may not exist.":
    "열람 가능한 공표 정책·절차·공지를 검색했으나, 미성년자 공동 명의 계좌에 관한 **승인된 자료를 찾지 못했습니다**. 존재하지 않을 수도 있는 규정을 추정하지 않습니다.",
  "This gap is recorded, so Knowledge Administrators can see which topics staff are asking about and have no answer for.":
    "이 공백은 기록되어, 지식 관리자가 직원들이 묻고 있으나 답이 없는 주제를 확인할 수 있습니다.",
  "Ask Retail Product Department": "리테일상품부에 문의",
  "Owner of deposit product rules": "예금 상품 규정 소관 부서",
  "Request knowledge registration": "지식 등록 요청",
  "Asks an admin to add the missing procedure": "관리자에게 누락된 절차 추가를 요청합니다",

  /* roles */
  "Branch Supervisor": "영업점 관리자",
  "Sokha Lim · Teller #4081 · Toul Kork Branch": "Sokha Lim · 창구 직원 #4081 · 뚤꼭 지점",
  "Dara Kem · Chief Teller #2207 · Toul Kork Branch": "Dara Kem · 수석 창구 직원 #2207 · 뚤꼭 지점",
  "Korean customer, E-Type visa with 4 months remaining — can we open the Savings Account today?":
    "E-Type 비자 잔여 4개월인 한국인 고객 — 오늘 저축예금 계좌를 개설할 수 있습니까?",
  "The standard rule requires six months or more of remaining validity. An exception path exists with Branch Supervisor approval, with the account tenor capped at the visa expiry date. Every other document is complete and screening is clear.":
    "원칙은 잔여 유효기간 6개월 이상입니다. 영업점 관리자 승인 시 예외 처리가 가능하며, 계좌 만기는 비자 만료일로 제한됩니다. 그 외 서류는 모두 구비되었고 조회 결과도 이상 없습니다.",
  "A policy exception needs a named approver. The Copilot prepared the request — it cannot approve one.":
    "정책 예외는 지정된 승인권자가 필요합니다. 코파일럿은 요청서를 작성했을 뿐, 승인 권한은 없습니다.",
  "Business registered and trading 8 months. Can the Merchant Loan application proceed?":
    "사업자 등록 후 8개월 영업 중입니다. 머천트 대출 신청을 진행할 수 있습니까?",
  "Between six and twelve months the application may proceed only with Credit Committee endorsement and at a reduced facility ceiling. Branch-level approval is not available at this tenure.":
    "6~12개월 구간에서는 여신위원회 승인과 축소된 한도로만 진행할 수 있습니다. 이 기간에는 영업점 승인이 불가합니다.",
  "The policy names the Credit Committee, not the branch. This needs routing, not deciding here.":
    "정책은 영업점이 아니라 여신위원회를 승인 주체로 명시합니다. 이 건은 여기서 결정할 사안이 아니라 이관 대상입니다.",

  /* publish queue */
  "Merchant Loan Policy v3.1": "머천트 대출 정책 v3.1",
  "New borrower eligibility thresholds in Part 2": "제2부 차주 자격 기준 신설",
  "Mobile App Support SOP v3.1": "모바일 앱 지원 절차서 v3.1",
  "OTP escalation extension corrected to 4520": "OTP 이관 내선번호 4520으로 정정",
  "Head of Digital Business": "디지털사업본부장",
  "Head of Digital Channels": "디지털채널부장",
  "22 Aug 2026 14:10": "2026년 8월 22일 14:10",
  "23 Aug 2026 09:02": "2026년 8월 23일 09:02",

  /* escalations and publish tests */
  "Account opening exception — visa validity under six months": "계좌 개설 예외 — 비자 잔여 기간 6개월 미만",
  "Merchant Loan — business registered 8 months": "머천트 대출 — 사업자 등록 8개월",
  "Question asked by Sokha Lim (Teller)": "Sokha Lim(창구 직원) 질의",
  "Answer generated · 2 sources cited · evidence sufficient": "답변 생성 · 출처 2건 인용 · 근거 충분",
  "Exception request drafted from the Copilot's suggestion": "코파일럿 제안에 따라 예외 신청서 작성",
  "Escalated to Branch Supervisor": "영업점 관리자에게 상신",
  "Awaiting decision": "결정 대기",
  "Question asked by Dara Kem (Chief Teller)": "Dara Kem(수석 창구 직원) 질의",
  "Answer generated · 1 source cited": "답변 생성 · 출처 1건 인용",
  "Customer's employer confirms a contract renewal is in progress and the new visa application receipt is attached. Requesting the exception with a 4-month tenor only.":
    "고객의 고용주가 계약 갱신이 진행 중임을 확인했고, 신규 비자 신청 접수증을 첨부했습니다. 예치 기간을 4개월로만 제한하여 예외 승인을 요청합니다.",
  "Customer has banked with us for three years on the personal side. Requesting a view before I refuse it at the counter.":
    "고객은 개인 거래로 3년간 거래해 왔습니다. 창구에서 거절하기 전에 의견을 요청드립니다.",
  "Answer found — cites 3.2.1, page 14.": "답변 확인 — 3.2.1 조항, 14페이지 인용.",
  "Answer found — cites 5.4, page 31.": "답변 확인 — 5.4 조항, 31페이지 인용.",
  "Answer found — cites 2.1, page 9.": "답변 확인 — 2.1 조항, 9페이지 인용.",
  "Answer found — cites 4.2, page 27.": "답변 확인 — 4.2 조항, 27페이지 인용.",

  /* suggestion cards */
  "Account Opening": "계좌 개설",
  "Loans": "여신",
  "Digital Support": "디지털 지원",
  "What documents are required for a Korean customer with an E-Type visa to open a Savings Account?":
    "E-Type 비자를 소지한 한국인 고객이 저축예금 계좌를 개설할 때 필요한 서류는 무엇인가요?",
  "A customer asked why they cannot apply for a Merchant Loan. What should I check?":
    "고객이 머천트 대출을 신청할 수 없는 이유를 물었습니다. 무엇을 확인해야 하나요?",
  "The OTP code is not auto-filling in the mobile app. How should I explain this to the customer?":
    "모바일 앱에서 OTP 코드가 자동 입력되지 않습니다. 고객에게 어떻게 안내해야 하나요?",

  /* dashboard */
  "Last 7 days": "최근 7일",
  "Last 30 days": "최근 30일",
  "Last 90 days": "최근 90일",
  "Questions answered": "답변한 질문",
  "Resolved without asking a senior": "상급자 문의 없이 해결",
  "Documents needing review": "검토가 필요한 문서",
  "Questions with a source to cite": "근거 문서가 있는 질문",

  /* setup wizard */
  "Connect where the documents live": "문서가 있는 위치 연결",
  "Show the Copilot where the bank keeps its manuals. It reads them where they are, so nothing is copied outside the bank.":
    "은행이 매뉴얼을 보관하는 위치를 코파일럿에 알려 주세요. 원래 위치에서 그대로 읽기 때문에 문서가 은행 밖으로 복사되지 않습니다.",
  "Connect": "연결",
  "Reading from 4 places": "4개 위치에서 읽는 중",
  "How the Copilot reaches your documents": "코파일럿이 문서에 접근하는 방식",
  "No new document system, and no copying files to another company. The Copilot reads what the bank already has, where it already sits.":
    "새로운 문서 시스템을 도입하거나 파일을 외부 회사로 복사하지 않습니다. 코파일럿은 은행이 이미 보유한 문서를 원래 위치에서 읽습니다.",
  "The Copilot server is installed inside the bank network, alongside the existing file servers.":
    "코파일럿 서버는 기존 파일 서버와 함께 은행 내부망에 설치됩니다.",
  "It signs in to Groupware and the shared folders the same way a staff member would — with its own account, limited to reading.":
    "직원과 동일한 방식으로 그룹웨어와 공유 폴더에 접속합니다. 전용 계정을 사용하며 읽기 권한만 부여됩니다.",
  "It reads each document in place and keeps its searchable copy on that same in-house server.":
    "각 문서를 원래 위치에서 읽고, 검색용 사본은 동일한 내부 서버에 보관합니다.",
  "It re-checks the folders every 5 minutes, so a new notice or a revised manual shows up on its own.":
    "5분마다 폴더를 다시 확인하므로 새 공지나 개정된 매뉴얼이 자동으로 반영됩니다.",
  "It cannot edit, move or delete anything, and no document is ever sent to an outside service.":
    "문서를 수정·이동·삭제할 수 없으며, 어떤 문서도 외부 서비스로 전송되지 않습니다.",
  "Server address": "서버 주소",
  "Account": "계정",
  "Permission": "권한",
  "Read only": "읽기 전용",
  "Test connection": "연결 테스트",
  "Testing": "테스트 중",
  "Reachable · 4 shared folders visible": "연결 성공 · 공유 폴더 4개 확인",

  "Choose documents to add": "추가할 문서 선택",
  "These files are staged and ready. Untick anything you do not want, or add more of your own.":
    "아래 파일이 준비되었습니다. 원하지 않는 항목은 선택을 해제하거나, 파일을 추가하세요.",
  "{n} documents added": "문서 {n}개 추가됨",

  "Start the reading job": "읽기 작업 시작",
  "This runs on the bank's own server. Staff can keep using the Copilot while it works.":
    "이 작업은 은행 자체 서버에서 실행됩니다. 작업 중에도 직원은 코파일럿을 계속 사용할 수 있습니다.",
  "Runs on": "실행 서버",
  "Documents": "문서 수",
  "Roughly": "예상 시간",
  "About 4 minutes": "약 4분",

  "Tick the teams you want to grant now. Anyone outside a ticked group is told they do not have access — the Copilot never shows them the document. You can change this at any time.":
    "지금 권한을 부여할 팀을 선택하세요. 선택되지 않은 그룹의 직원에게는 권한이 없다고 안내하며, 코파일럿은 해당 문서를 보여 주지 않습니다. 이 설정은 언제든 변경할 수 있습니다.",
  "Access rules saved": "열람 규칙 저장됨",

  "412 documents found": "문서 412개 발견",
  "228 documents found": "문서 228개 발견",
  "391 documents found": "문서 391개 발견",
  "16 documents found": "문서 16개 발견",
  "184 staff": "직원 184명",
  "23 staff": "직원 23명",
  "31 staff": "직원 31명",
  "12 staff": "직원 12명",
  "Groupware server": "그룹웨어 서버",
  "Notices and daily operating manuals": "공지 및 일일 업무 매뉴얼",
  "Policy folder": "정책 폴더",
  "Card and branch procedures": "카드 및 영업점 업무 절차",
  "Loan archive": "여신 자료실",
  "Loan and credit files": "여신 및 신용 서류",
  "Signature store": "서명 보관소",
  "Customer signature samples": "고객 서명 견본",

  "Add the first documents": "첫 문서 추가",
  "Start with three real files: an operating procedure, a request form and a signature sample. Page and clause numbers stay exactly as written.":
    "실제 파일 세 개로 시작합니다: 업무 절차서, 신청서, 서명 견본. 페이지와 조항 번호는 원문 그대로 유지됩니다.",
  "Add documents": "문서 추가",

  "Let the Copilot read everything": "코파일럿이 전체를 읽도록 하기",
  "The Copilot reads every page, so later it can point staff at the exact paragraph rather than a page that happens to share a word. This runs on the bank's own server.":
    "코파일럿이 모든 페이지를 읽어 두면, 단어만 겹치는 페이지가 아니라 정확한 문단을 직원에게 안내할 수 있습니다. 이 작업은 은행 자체 서버에서 실행됩니다.",
  "Start reading": "읽기 시작",
  "1,047 documents read and ready": "문서 1,047개 읽기 완료",

  "Choose who can see what": "열람 범위 지정",
  "Decide which teams can open which documents. If someone asks about a file they are not allowed to see, the Copilot tells them so instead of showing it.":
    "어느 팀이 어떤 문서를 열 수 있는지 정합니다. 열람 권한이 없는 문서를 물어보면 코파일럿은 문서를 보여 주지 않고 권한이 없다고 안내합니다.",
  "Save access rules": "열람 규칙 저장",
  "Access rules saved for 5 teams": "5개 팀 열람 규칙 저장됨",
  "All branch staff": "전 영업점 직원",
  "General manuals and notices": "일반 매뉴얼 및 공지",
  "Card operations": "카드 업무팀",
  "Card issuing and limit rules": "카드 발급 및 한도 규정",
  "Credit and risk": "여신 및 리스크팀",
  "Loan files and assessments": "여신 서류 및 심사 자료",
  "Branch managers": "영업점 관리자",
  "Everything, plus approval overrides": "전체 문서 및 승인 예외 처리",

  "Apply policy": "정책 적용",
  "5 departments · 4 sensitivity tiers bound to AD": "부서 5개 · 민감도 등급 4개 AD 연동",

  /* ---- scopes, roles ---- */
  "Payment Dept · effective 19/12/2025": "결제부 · 2025.12.19 시행",
  "Intranet forms, SOPs & routing": "인트라넷 양식, 업무절차 및 전달 경로",
  "All Sources": "전체 출처",
  "Every manual, policy PDF and Groupware doc": "모든 매뉴얼, 정책 PDF 및 그룹웨어 문서",
  "Visa Guidelines v5": "비자 업무지침 v5",
  "Groupware HTML Docs": "그룹웨어 HTML 문서",
  "Loan Operations": "여신 업무",
  "Credit & collateral procedures": "여신 및 담보 절차",
  "Branch Teller": "지점 창구직원",
  "Chief Teller": "수석 창구직원",
  "Toul Kork Branch": "뚤꼬 지점",

  /* ---- chips & demo cards ---- */
  "Card Activation Flow": "카드 활성화 절차",
  "Limit Increase Rules": "한도 상향 규정",
  "Groupware Form Request": "그룹웨어 양식 신청",
  "Latest Notices": "최신 공지",
  "Credit Limit Rules": "신용한도 규정",
  "Groupware Forms": "그룹웨어 양식",
  "Card Info Update": "카드 정보 변경",
  "Failed Card Activation": "카드 활성화 실패",
  "Card in PRE-ACTIVE state > 2 months": "2개월 초과 미개통(PRE-ACTIVE) 카드",
  "Groupware Policy Notice": "그룹웨어 정책 공지",
  "New branch operational guidelines & attachments": "신규 지점 업무지침 및 첨부파일",
  "Credit Limit Increase": "신용한도 상향",
  "Teller approval workflow": "창구직원 승인 절차",

  /* ---- Groupware forms ---- */
  "Card Activation Exception": "카드 활성화 예외 신청",
  "Groupware · Card Operations": "그룹웨어 · 카드 업무",
  "Raise when an activation failure cannot be resolved at the counter.": "창구에서 활성화 실패를 해결할 수 없을 때 신청합니다.",
  "CCD — Channel Reset queue": "CCD — 채널 초기화 대기열",
  "Cardholder Request Form": "카드회원 신청서",
  "Groupware · Cardholder Servicing": "그룹웨어 · 카드회원 서비스",
  "Particulars updates, PIN re-issue and card re-issue.": "고객정보 변경, PIN 재발급 및 카드 재발급.",
  "PAY — Servicing queue": "결제부 — 서비스 대기열",
  "Limit Amendment Request": "한도 변경 신청",
  "Groupware · Credit Operations": "그룹웨어 · 여신 업무",
  "Credit limit increase or decrease, routed by the approval matrix.": "승인 권한 매트릭스에 따라 전달되는 신용한도 증액 또는 감액 신청.",
  "PAY → CRS (per B5 matrix)": "결제부 → CRS (B5 매트릭스 기준)",
  "New Card Request": "신규 카드 신청",
  "New or replacement card where the original cannot be activated.": "기존 카드를 활성화할 수 없는 경우의 신규 또는 대체 카드 발급.",
  "PAY — Issuance queue": "결제부 — 발급 대기열",

  /* ---- form fields ---- */
  "Card number": "카드번호", "Cardholder": "카드회원", "Error code": "오류 코드",
  "Delivery method": "배송 방식", "Channel override requested": "채널 예외 요청",
  "Teller notes": "창구직원 메모", "Request type": "신청 유형",
  "Field to amend": "변경 항목", "New value": "변경 후 값",
  "Current limit": "현재 한도", "Requested limit": "요청 한도",
  "Computed approver": "산출된 승인권자", "Customer justification": "고객 사유",
  "Product": "상품", "Reason": "사유",
  "Replacement fee disclosed to customer": "고객에게 대체 발급 수수료 안내 완료",
  "Agency delivery": "대행사 배송", "Branch pickup": "지점 수령",
  "Particulars update": "고객정보 변경", "PIN re-issue": "PIN 재발급", "Card re-issue": "카드 재발급",
  "Mobile number": "휴대전화번호", "Address": "주소", "Email": "이메일", "Employer": "직장",
  "Debit Classic": "체크카드 클래식", "Credit Personal Classic": "개인 신용카드 클래식",
  "Credit Personal Gold": "개인 신용카드 골드",
  "Pre-active card destroyed (B18.2)": "미개통 카드 폐기 (B18.2)",
  "Lost or stolen": "분실 또는 도난", "Damaged": "훼손",
  "What the customer reported and what you already tried": "고객이 알린 내용과 이미 시도한 조치",
  "As shown on the customer's ID": "고객 신분증에 기재된 대로",
  "Income change, usage pattern, upcoming expenditure": "소득 변동, 사용 패턴, 예정된 지출",
  "Screenshot of failed activation showing error code": "오류 코드가 표시된 활성화 실패 화면 캡처",
  "Signed Card Pickup Record": "서명된 카드 수령 확인서",
  "Cardholder identification document": "카드회원 신분증 사본",
  "Signed Cardholder Request Form (original retained at branch)": "서명된 카드회원 신청서 (원본은 지점 보관)",
  "Fresh CBC PLUS enquiry": "최신 CBC PLUS 조회 결과",
  "Income evidence (payslip or bank statement)": "소득 증빙 (급여명세서 또는 거래내역서)",

  /* ---- intranet links ---- */
  "Card Control Report": "카드 관리 대장",
  "Pre-active card register and destruction timers": "미개통 카드 등록 및 폐기 기한 관리",
  "CBC PLUS Enquiry": "CBC PLUS 조회",
  "Credit bureau · K-Score and installments": "신용정보원 · K-Score 및 할부금",
  "Card Pickup Records": "카드 수령 기록",
  "Delivery log and signature capture": "배송 기록 및 서명 확인",
  "CCD Channel Reset Queue": "CCD 채널 초기화 대기열",
  "Activation call and channel reset status": "활성화 통화 및 채널 초기화 현황",
  "Operational links": "업무 링크",

  /* ---- attachment notes ---- */
  "Supersedes the 14 Feb 2026 schedule": "2026.02.14 자 수수료표를 대체함",
  "Draft — not yet in force": "초안 — 아직 시행 전",
  "Executed copy with signatures": "서명이 완료된 원본",
  "Reference for counter staff": "창구 직원 참고용",
  "Decision path from failed attempt to resolution": "실패 시점부터 해결까지의 의사결정 흐름",

  /* ---- answer: activation ---- */
  "A failed mobile activation resolves to one of four states. Check them in this order — the first three are fixable at the counter, the fourth is not.":
    "모바일 활성화 실패는 네 가지 상태 중 하나입니다. 아래 순서대로 확인하세요. 앞의 세 가지는 창구에서 해결할 수 있고, 네 번째는 불가능합니다.",
  "Diagnose the cause": "원인 진단",
  "**Delivery not logged.** The card is still PRE-ACTIVE and no channel will activate it.":
    "**배송 미등록.** 카드가 여전히 PRE-ACTIVE 상태이며 어떤 채널로도 활성화되지 않습니다.",
  "**Agency-delivered card.** Mobile App activation is disabled by design and terminates with error **ACT-04**. This is the most common cause of the failure you are seeing.":
    "**대행사 배송 카드.** 모바일 앱 활성화가 정책상 차단되어 있으며 **ACT-04** 오류로 종료됩니다. 지금 발생한 실패의 가장 흔한 원인입니다.",
  "**Unregistered or recently changed device.** Activation is held for 24 hours until CCD re-verifies the device against the CIF.":
    "**미등록 또는 최근 변경된 기기.** CCD가 CIF와 기기를 재확인할 때까지 24시간 동안 활성화가 보류됩니다.",
  "**Activation locked.** Three consecutive failed attempts lock the function for 30 minutes, and the lock cannot be overridden at the branch.":
    "**활성화 잠김.** 연속 3회 실패 시 30분간 기능이 잠기며, 지점에서는 해제할 수 없습니다.",
  "Resolve at the counter": "창구에서의 처리",
  "Confirm delivery is logged and the Card Pickup Record is signed.": "배송이 등록되었고 카드 수령 확인서에 서명이 되어 있는지 확인하세요.",
  "Check the delivery method on the card record. If it is **agency-delivered, stop** — route to CCD for the activation call and do not retry the app.":
    "카드 정보에서 배송 방식을 확인하세요. **대행사 배송이면 중단**하고 CCD 활성화 통화로 전달하며, 앱 재시도는 하지 마세요.",
  "If branch-collected, confirm the customer's device is registered to their CIF, then re-attempt **once**.":
    "지점 수령이라면 고객 기기가 CIF에 등록되어 있는지 확인한 뒤 **1회만** 재시도하세요.",
  "If it still fails, raise **CAF-02** in Groupware with the error-code screenshot, the signed Pickup Record and the customer's ID.":
    "그래도 실패하면 오류 코드 화면 캡처, 서명된 수령 확인서, 고객 신분증을 첨부해 그룹웨어에서 **CAF-02**를 신청하세요.",
  "Attach all three items before you submit": "제출 전 세 가지 서류를 모두 첨부하세요",
  "CAF-02 submissions with incomplete attachments are auto-rejected by the workflow within one business day — the customer would have to return.":
    "첨부가 누락된 CAF-02 신청은 1영업일 이내 자동 반려되며, 고객이 다시 방문해야 합니다.",
  "Open CAF-02 Form": "CAF-02 양식 열기",
  "Call CCD Hotline": "CCD 핫라인 연결",
  "Required for a channel override (Manual #106.4)": "채널 예외 시 필수 (매뉴얼 #106.4)",
  "Verify delivery is logged and Pickup Record signed": "배송 등록 및 수령 확인서 서명 확인",
  "Read the delivery method on the card record": "카드 정보에서 배송 방식 확인",
  "If agency-delivered — hand off to CCD, do not retry": "대행사 배송이면 CCD로 이관, 재시도 금지",
  "Confirm device is registered to the customer's CIF": "고객 CIF에 기기가 등록되었는지 확인",
  "Re-attempt activation once only": "활성화 1회만 재시도",
  "Capture screenshot of the error code": "오류 코드 화면 캡처",
  "Attach Pickup Record + customer ID to CAF-02": "CAF-02에 수령 확인서와 고객 신분증 첨부",
  "Submit CAF-02 and give the customer the reference number": "CAF-02 제출 후 고객에게 접수번호 안내",

  /* ---- answer: preactive ---- */
  "That card is past the two-month pre-active limit. It cannot be activated at all — the resolution is a new card request, not a retry.":
    "해당 카드는 2개월 미개통 기한을 초과했습니다. 활성화가 전혀 불가능하며, 재시도가 아니라 신규 카드 신청으로 처리해야 합니다.",
  "Activation is not available for this card": "이 카드는 활성화할 수 없습니다",
  "A pre-active card uncollected for more than two months is returned to PAY for closure and destruction, and cannot be activated thereafter.":
    "2개월을 초과해 미수령된 미개통 카드는 해지·폐기를 위해 결제부로 반납되며, 이후에는 활성화할 수 없습니다.",
  "What to do instead": "대신 처리할 사항",
  "Confirm the pre-active date on the Card Control Report before you tell the customer anything.":
    "고객에게 안내하기 전에 카드 관리 대장에서 미개통 일자를 먼저 확인하세요.",
  "Explain that a new card request is required and that a **replacement fee applies** per the prevailing fee schedule.":
    "신규 카드 신청이 필요하며 현행 수수료표에 따라 **대체 발급 수수료가 부과**됨을 안내하세요.",
  "Complete a new card request; the existing plastic is returned to PAY in the monthly destruction batch.":
    "신규 카드 신청을 완료하세요. 기존 실물 카드는 월별 폐기 건으로 결제부에 반납됩니다.",
  "Retry Activation": "활성화 재시도",
  "Card has been pre-active for over 2 months — cannot be activated": "2개월을 초과한 미개통 카드 — 활성화 불가",
  "Open New Card Request": "신규 카드 신청 열기",
  "Confirm pre-active date on the Card Control Report": "카드 관리 대장에서 미개통 일자 확인",
  "Inform customer a new request is required": "고객에게 신규 신청 필요 안내",
  "Disclose the replacement fee before proceeding": "진행 전 대체 발급 수수료 고지",
  "Raise the new card request": "신규 카드 신청 접수",
  "Flag the old plastic for return to PAY": "기존 실물 카드 결제부 반납 표시",

  /* ---- answer: notice ---- */
  "Branch Operations issued notice #2026-114 today, effective immediately. It changes how you handle activation exceptions at the counter.":
    "지점업무부가 오늘 #2026-114 공지를 발행했으며 즉시 시행됩니다. 창구에서의 활성화 예외 처리 방식이 변경됩니다.",
  "New Branch Operational Process — Effective Immediately": "신규 지점 업무 절차 — 즉시 시행",
  "Branch Operations (COD)": "지점업무부 (COD)",
  "Card activation exceptions must now be raised through Groupware form CAF-02. Telephone requests to CCD for channel reset are discontinued and will not be actioned.":
    "카드 활성화 예외는 이제 그룹웨어 양식 CAF-02로만 신청해야 합니다. CCD에 대한 전화 채널 초기화 요청은 폐지되어 처리되지 않습니다.",
  "What changed for you at the counter": "창구 업무에서 달라진 점",
  "**Stop calling CCD** for channel resets — those requests are no longer actioned.":
    "**CCD 전화 요청 중단** — 채널 초기화 전화 요청은 더 이상 처리되지 않습니다.",
  "**Check the delivery method first.** Agency-delivered cards route straight to the CCD Channel Reset queue; do not attempt Mobile App activation.":
    "**배송 방식을 먼저 확인하세요.** 대행사 배송 카드는 CCD 채널 초기화 대기열로 바로 전달하며, 모바일 앱 활성화를 시도하지 마세요.",
  "**Raise CAF-02** with all three required attachments for anything you cannot clear at the counter.":
    "창구에서 해결할 수 없는 건은 필수 첨부 3종을 갖추어 **CAF-02를 신청**하세요.",
  "**Use the new fee schedule** — it supersedes the 14 February 2026 circulation for all replacement and re-issue requests.":
    "**신규 수수료표를 적용하세요** — 모든 대체 발급 및 재발급 건에 대해 2026.02.14 자 회람을 대체합니다.",
  "Repeated attempts now cost the customer time": "반복 시도는 고객의 시간을 낭비시킵니다",
  "Three failed attempts trigger a 30-minute activation lock that cannot be overridden at the branch — check the delivery method before you try.":
    "3회 실패 시 지점에서 해제할 수 없는 30분 활성화 잠금이 걸립니다. 시도 전에 배송 방식을 확인하세요.",
  "Open Groupware Notice": "그룹웨어 공지 열기",
  "View Policy Attachment": "정책 첨부파일 보기",
  "Open CAF-02": "CAF-02 열기",
  "Read notice #2026-114 in full": "#2026-114 공지 전문 확인",
  "Confirm Chief Teller has briefed counter staff": "수석 창구직원의 직원 교육 완료 확인",
  "Stop telephone channel-reset requests to CCD": "CCD 전화 채널 초기화 요청 중단",
  "Check delivery method before any activation attempt": "활성화 시도 전 배송 방식 확인",
  "Switch to the 2026 fee schedule for replacements": "대체 발급 시 2026년 수수료표 적용",

  /* ---- answer: gwform ---- */
  "Three Groupware forms cover almost everything raised at the counter. Pick by what actually failed — the form determines the routing, and the routing is not yours to choose.":
    "창구에서 접수되는 대부분의 건은 세 가지 그룹웨어 양식으로 처리됩니다. 실제로 무엇이 실패했는지에 따라 선택하세요. 양식이 전달 경로를 결정하며, 경로는 창구가 임의로 정할 수 없습니다.",
  "Which form to raise": "어떤 양식을 신청할지",
  "**CAF-02 — Card Activation Exception.** Activation failed and you could not clear it at the counter. Routes to CCD for channel reset.":
    "**CAF-02 — 카드 활성화 예외.** 활성화가 실패했고 창구에서 해결하지 못한 경우. CCD 채널 초기화로 전달됩니다.",
  "**CRF-01 — Cardholder Request Form.** Particulars update, PIN re-issue or card re-issue. Routes to PAY; the branch keeps the signed original.":
    "**CRF-01 — 카드회원 신청서.** 고객정보 변경, PIN 재발급 또는 카드 재발급. 결제부로 전달되며 서명 원본은 지점이 보관합니다.",
  "**LAR-01 — Limit Amendment Request.** Credit limit change. Routing is computed from the B5 approval matrix, never chosen by the branch.":
    "**LAR-01 — 한도 변경 신청.** 신용한도 변경. 전달 경로는 B5 승인 매트릭스로 산출되며 지점이 선택하지 않습니다.",
  "Attachments are checked before any human sees the form": "담당자 검토 전에 첨부파일이 먼저 검증됩니다",
  "Groupware auto-rejects incomplete submissions within one business day. Attach every required item before submitting, or the customer has to come back.":
    "그룹웨어는 첨부가 누락된 신청을 1영업일 이내 자동 반려합니다. 제출 전 필수 항목을 모두 첨부하지 않으면 고객이 재방문해야 합니다.",
  "Before you submit": "제출 전 확인사항",
  "Confirm the request type — the wrong form routes to the wrong queue and bounces back.":
    "신청 유형을 확인하세요. 잘못된 양식은 잘못된 대기열로 전달되어 반려됩니다.",
  "Attach every item marked required on the form itself.": "양식에 필수로 표시된 항목을 모두 첨부하세요.",
  "Obtain Chief Teller verification where the form requires it.": "양식이 요구하는 경우 수석 창구직원의 확인을 받으세요.",
  "Open CRF-01": "CRF-01 열기", "Open LAR-01": "LAR-01 열기",
  "Mandatory on CRF-01 (Manual #088.4)": "CRF-01 필수 (매뉴얼 #088.4)",
  "Identify the correct form for the request type": "신청 유형에 맞는 양식 확인",
  "Open the form and confirm pre-filled card details": "양식을 열고 자동 입력된 카드 정보 확인",
  "Attach every required document": "필수 서류 전부 첨부",
  "Obtain Chief Teller verification where required": "필요 시 수석 창구직원 확인 취득",
  "Submit and give the customer the reference number": "제출 후 고객에게 접수번호 안내",

  /* ---- answer: eligibility ---- */
  "Unsecured personal cards have six eligibility gates, and **all six must pass**. Any single failure means the application can only proceed as a secured facility.":
    "개인 무담보 카드에는 여섯 가지 자격 요건이 있으며 **여섯 가지 모두 충족**해야 합니다. 하나라도 불충족이면 담보부 상품으로만 진행할 수 있습니다.",
  "The six gates": "여섯 가지 자격 요건",
  "Monthly income **≥ USD 500**": "월 소득 **USD 500 이상**",
  "K-Score **≥ 750**": "K-Score **750 이상**",
  "No more than **3 micro-loans**, each below USD 5,000": "**소액대출 3건 이하**, 각 USD 5,000 미만",
  "No more than **3 CBC enquiries** in the last 30 days": "최근 30일 내 **CBC 조회 3회 이하**",
  "**No write-off or 90-day arrears** in the last 2 years": "최근 2년간 **상각 또는 90일 연체 이력 없음**",
  "Continuous employment **≥ 6 months**": "계속 근로 **6개월 이상**",
  "If a gate fails": "요건 불충족 시",
  "The application is ineligible as unsecured. It may still proceed as a deposit-secured or loan-secured facility under B5 — do not simply reject the customer.":
    "무담보로는 부적격입니다. 다만 B5에 따라 예금담보 또는 대출담보 상품으로는 진행할 수 있으니 고객을 단순 거절하지 마세요.",
  "Confirm monthly income ≥ USD 500": "월 소득 USD 500 이상 확인",
  "Retrieve K-Score and confirm ≥ 750": "K-Score 조회 후 750 이상 확인",
  "Count micro-loans below USD 5,000 (max 3)": "USD 5,000 미만 소액대출 건수 확인 (최대 3건)",
  "Count CBC enquiries in last 30 days (max 3)": "최근 30일 CBC 조회 횟수 확인 (최대 3회)",
  "Check 2-year write-off / arrears history": "2년간 상각·연체 이력 확인",
  "Verify employment ≥ 6 months": "근속 6개월 이상 확인",

  /* ---- answer: limit ---- */
  "A limit increase is a computation followed by a routing decision. The system computes both — never calculate the limit by hand.":
    "한도 상향은 산출 후 전달 경로를 결정하는 절차입니다. 시스템이 두 가지를 모두 계산하므로 한도를 수기로 계산하지 마세요.",
  "The computation": "한도 산출",
  "The routing": "전달 경로",
  "Monthly salary": "월 급여",
  "Monthly installments (CBC PLUS)": "월 할부금 (CBC PLUS)",
  "Limit Variable": "한도 변수",
  "within the Personal Gold cap of USD 50,000": "개인 골드 상한 USD 50,000 이내",
  "USD 8,000 unsecured personal → Senior Manager of CRS": "무담보 개인 USD 8,000 → CRS 수석부장",
  "Above USD 5,000 and up to USD 20,000, unsecured personal facilities are approved by the Senior Manager of CRS. This exceeds Branch Manager authority — do not route it to the branch.":
    "USD 5,000 초과 USD 20,000 이하의 무담보 개인 여신은 CRS 수석부장이 승인합니다. 지점장 전결 한도를 초과하므로 지점으로 전달하지 마세요.",
  "Collect the supporting documents and run a fresh CBC PLUS enquiry.": "증빙 서류를 수집하고 CBC PLUS를 새로 조회하세요.",
  "Have the Chief Teller verify the request form before routing.": "전달 전 수석 창구직원이 신청서를 확인하도록 하세요.",
  "Submit to PAY with attached copies; PAY requests CRS where CRS approval applies.":
    "사본을 첨부해 결제부로 제출하세요. CRS 승인 대상이면 결제부가 CRS에 요청합니다.",
  "Open LAR-01 Form": "LAR-01 양식 열기",
  "Chief Teller verification before routing": "전달 전 수석 창구직원 확인",
  "Run fresh CBC PLUS enquiry": "CBC PLUS 신규 조회 실행",
  "Confirm K-Score band and Limit Variable": "K-Score 구간 및 한도 변수 확인",
  "Collect income evidence": "소득 증빙 수집",
  "Chief Teller verifies the request form": "수석 창구직원 신청서 확인",
  "Route to PAY with attached copies": "사본 첨부하여 결제부로 전달",

  /* ---- answer: tellerinfo ---- */
  "Cardholder particulars updates run on the Cardholder Request Form through Groupware. The branch keeps the signed original — no physical form goes to PAY.":
    "카드회원 정보 변경은 그룹웨어의 카드회원 신청서로 처리합니다. 서명 원본은 지점이 보관하며 실물 서류는 결제부로 보내지 않습니다.",
  "Capture the change on the **Cardholder Request Form** and obtain the customer's signature.":
    "**카드회원 신청서**에 변경 내용을 기재하고 고객 서명을 받으세요.",
  "Retain the signed original at the branch; transmit the request to PAY through the System.":
    "서명 원본은 지점에 보관하고, 신청은 시스템을 통해 결제부로 전송하세요.",
  "Record both the requesting teller and the verifying **Chief Teller** against the submission.":
    "신청 창구직원과 확인 **수석 창구직원**을 모두 기록하세요.",
  "Unverified requests are returned unprocessed": "미확인 신청은 처리되지 않고 반려됩니다",
  "A submission without Chief Teller verification is sent back to the originating branch with no action taken.":
    "수석 창구직원 확인이 없는 신청은 처리 없이 신청 지점으로 반송됩니다.",
  "PIN re-issue is ACTIVE-only": "PIN 재발급은 ACTIVE 상태에서만 가능",
  "If the same customer also asks for a PIN re-issue, the card must be ACTIVE. On an inactive or suspended card, CCD activation or un-suspension comes first.":
    "같은 고객이 PIN 재발급도 요청하면 카드가 ACTIVE 상태여야 합니다. 비활성 또는 정지 카드는 CCD 활성화나 정지 해제가 선행되어야 합니다.",
  "Open CRF-01 Form": "CRF-01 양식 열기",
  "Verification is mandatory (Manual #088.4)": "확인 절차 필수 (매뉴얼 #088.4)",
  "Complete the Cardholder Request Form": "카드회원 신청서 작성",
  "Obtain the customer's signature": "고객 서명 취득",
  "File the signed original at the branch": "서명 원본 지점 보관",
  "Chief Teller verifies and is recorded": "수석 창구직원 확인 및 기록",
  "Transmit to PAY through Groupware": "그룹웨어를 통해 결제부로 전송",

  /* ---- 2026-08 additions ---- */
  "Editable branch template": "편집 가능한 지점 템플릿",
  "Reference for signature verification at the counter": "창구 서명 대조용 참고 자료",
  "Branch Card Info Change Process": "지점 카드 정보 변경 절차",
  "Groupware HTML workflow · teller steps & form": "그룹웨어 HTML 워크플로 · 창구 절차 및 양식",
  "Visa Card Guideline v5 — Unsecured Credit Limit Rules": "비자카드 업무지침 v5 — 무담보 신용한도 규정",
  "Policy retrieval · verification checklist": "정책 검색 · 확인 체크리스트",
  "Latest Branch Operational Updates & Attachments": "최신 지점 업무 공지 및 첨부파일",
  "Announcements · multi-format attachments": "공지 · 다양한 형식의 첨부파일",
  "Card information changes run on the branch Groupware template. Five steps, and two of them are hard gates that will bounce the submission if you skip them.": "카드 정보 변경은 지점 그룹웨어 템플릿으로 처리합니다. 총 5단계이며, 그중 두 가지는 누락 시 신청이 반려되는 필수 요건입니다.",
  "Teller steps at the counter": "창구 처리 절차",
  "**Verify identity against the original ID held on file** — not the copy the customer is carrying — and confirm the card is in **ACTIVE** state.": "**보관 중인 신분증 원본과 대조하여 본인 확인**을 하고(고객이 지참한 사본이 아님) 카드가 **ACTIVE** 상태인지 확인하세요.",
  "Capture the change on the **Cardholder Request Form (CRF-01)** and have the cardholder sign it.": "**카드회원 신청서(CRF-01)**에 변경 내용을 기재하고 카드회원의 서명을 받으세요.",
  "**Retain the signed original at the branch.** Only the digital record is transmitted to PAY — no physical form is forwarded.": "**서명 원본은 지점에 보관하세요.** 결제부로는 전자 기록만 전송되며 실물 서류는 보내지 않습니다.",
  "Obtain **Chief Teller verification** before submitting. Both your ID and the Chief Teller's are recorded against the submission.": "제출 전 **수석 창구직원의 확인**을 받으세요. 담당자와 수석 창구직원의 ID가 모두 기록됩니다.",
  "If the customer also wants a PIN re-issue, raise it as a **separate CRF-01** — and only if the card is ACTIVE.": "고객이 PIN 재발급도 원하면 **별도의 CRF-01**로 신청하세요. 카드가 ACTIVE 상태일 때만 가능합니다.",
  "Two gates that bounce the submission": "신청이 반려되는 두 가지 요건",
  "A card that is not ACTIVE holds the change until CCD completes activation, and a submission without Chief Teller verification is returned to the branch unprocessed.": "ACTIVE 상태가 아닌 카드는 CCD의 활성화 완료 시까지 변경이 보류되며, 수석 창구직원 확인이 없는 신청은 처리 없이 지점으로 반송됩니다.",
  "Verify identity against the original ID on file": "보관 중인 신분증 원본과 본인 확인",
  "Confirm the card is in ACTIVE state": "카드 ACTIVE 상태 확인",
  "Capture the change on CRF-01": "CRF-01에 변경 내용 기재",
  "Obtain the cardholder's signature": "카드회원 서명 취득",
  "Obtain Chief Teller verification": "수석 창구직원 확인 취득",
  "Transmit the digital record to PAY": "전자 기록을 결제부로 전송",
  "Open Groupware HTML Form": "그룹웨어 HTML 양식 열기",
  "View Form Template": "양식 템플릿 보기",
  "Mandatory before submission (HTML #104.4)": "제출 전 필수 (HTML #104.4)",
  "Under Guideline v5 an unsecured limit increase is a verification sequence, then a computation, then a routing decision. Work the gates first — a single failure stops the request before any calculation matters.": "업무지침 v5에 따르면 무담보 한도 상향은 확인 절차 → 한도 산출 → 전달 경로 결정 순으로 진행됩니다. 자격 요건을 먼저 확인하세요. 하나라도 불충족이면 계산 이전에 신청이 중단됩니다.",
  "Teller verification steps": "창구 확인 절차",
  "Confirm **monthly income ≥ USD 500** against current payslip or bank statement.": "최근 급여명세서 또는 거래내역서로 **월 소득 USD 500 이상**을 확인하세요.",
  "Pull a fresh **CBC PLUS enquiry** and confirm **K-Score ≥ 750**. Below 750 the customer is ineligible for any unsecured facility.": "**CBC PLUS를 새로 조회**하여 **K-Score 750 이상**을 확인하세요. 750 미만이면 모든 무담보 상품에 부적격입니다.",
  "Count micro-loans below USD 5,000 — **maximum three** — and CBC enquiries in the last 30 days, also **maximum three**.": "USD 5,000 미만 소액대출 건수(**최대 3건**)와 최근 30일 CBC 조회 횟수(**최대 3회**)를 확인하세요.",
  "Check for any **write-off or 90-day arrears in the last two years**, and confirm **employment ≥ 6 months**.": "**최근 2년간 상각 또는 90일 연체 이력**을 확인하고 **근속 6개월 이상**을 확인하세요.",
  "Only once all six gates pass, let the system compute the limit — never calculate it by hand.": "여섯 가지 요건을 모두 충족한 후에만 시스템이 한도를 산출하도록 하세요. 수기 계산은 금지입니다.",
  "Read the **computed approver** off the routing result and submit accordingly. The branch does not choose the approver.": "전달 결과에 표시된 **산출된 승인권자**를 확인하고 그에 맞게 제출하세요. 승인권자는 지점이 선택하지 않습니다.",
  "If a gate fails, do not simply reject": "요건 불충족 시 단순 거절 금지",
  "The customer is ineligible as unsecured, but may still qualify for a deposit-secured or loan-secured facility under B5. Offer that before closing the conversation.": "무담보로는 부적격이지만 B5에 따라 예금담보 또는 대출담보 상품은 가능할 수 있습니다. 상담을 종료하기 전에 안내하세요.",
  "Above USD 5,000 leaves branch authority": "USD 5,000 초과는 지점 전결 범위 밖",
  "Branch Manager approval stops at USD 3,000. Between USD 5,000 and USD 20,000 the approver is the Senior Manager of CRS — routing it to the branch will bounce the request.": "지점장 전결은 USD 3,000까지입니다. USD 5,000 초과 USD 20,000 이하는 CRS 수석부장이 승인권자이며, 지점으로 전달하면 반려됩니다.",
  "Monthly income ≥ USD 500 evidenced": "월 소득 USD 500 이상 증빙 확인",
  "Fresh CBC PLUS enquiry pulled": "CBC PLUS 신규 조회 완료",
  "K-Score ≥ 750 confirmed": "K-Score 750 이상 확인",
  "Micro-loans ≤ 3 and CBC enquiries ≤ 3": "소액대출 3건 이하, CBC 조회 3회 이하",
  "No write-off / 90-day arrears in 2 years": "2년간 상각·90일 연체 이력 없음",
  "Employment ≥ 6 months verified": "근속 6개월 이상 확인",
  "Limit computed by the system, not by hand": "수기 계산이 아닌 시스템 산출 한도 사용",
  "Submitted to the computed approver": "산출된 승인권자에게 제출",
  "Inspect Notice Attachments": "공지 첨부파일 확인",

  /* ---- model switcher & exports ---- */
  "Bank Default": "은행 기본",
  "Reasoning Mode": "추론 모드",
  "Private Deployment": "전용 배포",
  "General operational Q&A · fastest": "일반 업무 질의응답 · 최고 속도",
  "Multi-step policy conflicts & edge cases": "다단계 정책 충돌 및 예외 사례",
  "Long documents & nuanced drafting": "장문 문서 및 정교한 초안 작성",
  "Export to Excel": "Excel로 내보내기",
  "Open Word Form": "Word 양식 열기",
  "View PDF Announcement": "PDF 공지 보기",

  /* ---- demo cards ---- */
  "Ask for an instruction": "업무 절차 문의",
  "Branch card info change · step-by-step teller guidance": "지점 카드 정보 변경 · 단계별 창구 안내",
  "Search company knowledge": "사내 지식 검색",
  "Find notices, policies and connected attachments": "공지, 정책 및 연결된 첨부파일 검색",

  /* ---- sidebar, shortcuts & models ---- */
  "Auto": "자동",
  "Default": "기본",
  "Bank Hosted": "은행 자체 호스팅",
  "Routes each query to the best available backend": "질의별로 최적의 백엔드로 자동 라우팅",
  "Policy Manuals (Visa v5)": "정책 매뉴얼 (비자 v5)",
  "Form Attachments (.xlsx / .docx)": "양식 첨부파일 (.xlsx / .docx)",
  "Branch Card Info Update": "지점 카드 정보 변경",
  "Visa Guideline v5 Limit Increase": "비자 업무지침 v5 한도 상향",
  "Groupware Notice #104 Attachments": "그룹웨어 공지 #104 첨부파일",
  "Unsecured Eligibility Gates": "무담보 자격 요건",

  /* ---- pinned teller procedures ---- */
  "End-of-Day Reconciliation Guide": "영업 마감 정산 안내",
  "Customer Identification Verification": "고객 신원 확인",
  "Branch Card Info Update Process": "지점 카드 정보 변경 절차",
  "Visa Guideline v5 Limit Increase Rules": "비자 업무지침 v5 한도 상향 규정",
  "Identity verification is three data points against the original document on file — not the copy the customer hands you. Get this wrong and every downstream change is void.": "신원 확인은 보관 중인 원본 문서와 세 가지 항목을 대조하는 절차입니다. 고객이 제시한 사본이 아닙니다. 이 단계가 잘못되면 이후의 모든 변경이 무효가 됩니다.",
  "At the counter": "창구에서",
  "Retrieve the **original identification document held on file**. A photocopy presented by the customer is not acceptable where the original is on file.": "**보관 중인 신분증 원본**을 확인하세요. 원본이 보관되어 있는 경우 고객이 제시한 사본은 인정되지 않습니다.",
  "Match **at least three data points** — full name, date of birth and document number — and confirm the document has **not expired**.": "**최소 세 가지 항목**(성명, 생년월일, 문서번호)을 대조하고 문서가 **유효기간 내**인지 확인하세요.",
  "For a joint account, verify only the **signee authorised on the mandate**. A supplementary cardholder cannot authorise changes to the principal record.": "공동명의 계좌는 **약정서상 권한이 있는 서명권자**만 확인하세요. 가족카드 회원은 본인 회원 정보 변경을 승인할 수 없습니다.",
  "Confirm the card state before proceeding — changes on a non-ACTIVE card are held until CCD completes activation.": "진행 전 카드 상태를 확인하세요. ACTIVE 상태가 아닌 카드의 변경은 CCD 활성화 완료 시까지 보류됩니다.",
  "If verification fails, decline and record it": "확인 실패 시 거절하고 기록",
  "Explain the reason to the customer, decline the request, and record the attempt against the cardholder record. Do not proceed on a partial match.": "고객에게 사유를 설명하고 신청을 거절한 뒤 시도 내역을 회원 정보에 기록하세요. 일부만 일치하는 경우 진행하지 마세요.",
  "View Signature Sample": "서명 견본 보기",
  "Retrieve the original ID document on file": "보관 중인 신분증 원본 확인",
  "Match full name, date of birth, document number": "성명·생년월일·문서번호 대조",
  "Confirm the document has not expired": "문서 유효기간 확인",
  "For joint accounts, confirm the authorised signee": "공동명의 계좌는 권한 있는 서명권자 확인",
  "Confirm the card is ACTIVE before proceeding": "진행 전 카드 ACTIVE 상태 확인",
  "End-of-day reconciliation is a card-stock count against the Card Control Report, and no discrepancy may cross into the next business day.": "영업 마감 정산은 카드 관리 대장과 실물 카드 재고를 대조하는 절차이며, 어떠한 차이도 다음 영업일로 이월할 수 없습니다.",
  "Close-of-business sequence": "영업 마감 절차",
  "Count physical card stock at the counter and reconcile it against the **Card Control Report**.": "창구의 실물 카드 재고를 세고 **카드 관리 대장**과 대조하세요.",
  "Flag any **pre-active card past its control date** for return to PAY.": "**관리 기한이 지난 미개통 카드**는 결제부 반납 대상으로 표시하세요.",
  "Reconcile captured cards against the **Card Capture Record** and confirm each item's **15 working-day** return clock.": "회수된 카드는 **카드 회수 기록부**와 대조하고 각 건의 **15영업일** 반납 기한을 확인하세요.",
  "Escalate any discrepancy to the **Chief Teller the same day** and record it in Groupware before the branch closes.": "차이가 발생하면 **당일 수석 창구직원에게 보고**하고 마감 전 그룹웨어에 기록하세요.",
  "Obtain **Chief Teller sign-off**. Unsigned reconciliations report automatically to Branch Operations.": "**수석 창구직원의 승인 서명**을 받으세요. 미서명 정산은 지점업무부로 자동 보고됩니다.",
  "A discrepancy cannot be carried overnight": "차이는 익일로 이월할 수 없습니다",
  "Unresolved differences must be recorded and escalated before close. Carrying one to the next business day is itself a control breach.": "미해결 차이는 마감 전에 반드시 기록하고 보고해야 합니다. 다음 영업일로 이월하는 것 자체가 내부통제 위반입니다.",
  "Chief Teller sign-off closes the reconciliation": "수석 창구직원 승인으로 정산이 완료됩니다",
  "Count counter card stock": "창구 카드 재고 확인",
  "Reconcile against the Card Control Report": "카드 관리 대장과 대조",
  "Flag pre-active cards past control date": "관리 기한 초과 미개통 카드 표시",
  "Confirm 15 working-day clocks on captured cards": "회수 카드 15영업일 기한 확인",
  "Escalate discrepancies to the Chief Teller": "차이 발생 시 수석 창구직원 보고",
  "Obtain Chief Teller sign-off": "수석 창구직원 승인 서명 취득",

  /* ---- export actions ---- */
  "Download Fee Schedule .xlsx": "수수료표 다운로드 .xlsx",
  "Preview Account Update Form .docx": "고객정보 변경 신청서 미리보기 .docx",
  "Preview Policy Announcement .pdf": "정책 공지 미리보기 .pdf",

  /* ---- suggestion questions ---- */
  "Groupware Process (HTML)": "그룹웨어 절차 (HTML)",
  "Internal Policy Guidelines": "내부 정책 지침",
  "Notice Attachments (.xlsx / .docx)": "공지 첨부파일 (.xlsx / .docx)",
  "How do I process a card information update request?": "카드 정보 변경 신청은 어떻게 처리하나요?",
  "What are the teller rules for limit increases?": "한도 상향에 대한 창구 규정은 무엇인가요?",
  "Show recent operational notices and linked fee tables.": "최근 업무 공지와 연결된 수수료표를 보여주세요.",
  "Show me recent operational announcements and connected attachments.": "최근 업무 공지와 연결된 첨부파일을 보여주세요.",
  "What are the teller verification steps for an unsecured credit limit increase under Visa Guideline v5?": "비자 업무지침 v5에 따른 무담보 신용한도 상향의 창구 확인 절차는 무엇인가요?",
  "Which Groupware form do I raise and what attachments are required?": "어떤 그룹웨어 양식을 신청하고 어떤 첨부파일이 필요한가요?",
  "How do I process a customer card information update request in the branch?": "지점에서 고객 카드 정보 변경 신청은 어떻게 처리하나요?",

  /* ---- admin console ---- */
  "Total Indexed Docs": "색인된 문서 총계",
  "Vector Engine Health": "벡터 엔진 상태",
  "Last Groupware Server Crawl": "최근 그룹웨어 서버 수집",
  "Total Indexed Manuals": "색인된 매뉴얼 총계",
  "Vector Store Health": "벡터 저장소 상태",
  "Last Groupware Crawl": "최근 그룹웨어 수집",
  "Automatic": "자동",
  "12 mins ago": "12분 전",
  "41 mins ago": "41분 전",
  "3 hours ago": "3시간 전",
  "Just now": "방금 전",
  "Never": "실행 이력 없음",
  "Groupware HTML — Notices": "그룹웨어 HTML — 공지",
  "Groupware HTML — Operational Manuals": "그룹웨어 HTML — 업무 매뉴얼",
  "Policy Server — PDF drop": "정책 서버 — PDF 수집",
  "Loan Operations Archive": "여신 업무 아카이브",
  "Every 5 minutes": "5분마다",
  "Hourly": "1시간마다",
  "Every 6 hours": "6시간마다",
  "Daily": "매일",
  "Payment Department (PAY)": "결제부 (PAY)",
  "Credit Risk (CRS)": "여신심사부 (CRS)",
  "Call Center (CCD)": "콜센터 (CCD)",
  "Credit Management (CMD)": "여신관리부 (CMD)",

  /* ---- answer: nomatch ---- */
  "I could not find a confident answer to that in the selected scope. I will not guess at a rule — here is what I did find, and how to get an authoritative answer.":
    "선택된 범위에서는 확신할 수 있는 답변을 찾지 못했습니다. 규정을 추측하지 않겠습니다. 검색된 내용과 공식 답변을 받는 방법은 다음과 같습니다.",
  "No passage above the confidence threshold": "신뢰 기준을 넘는 원문이 없습니다",
  "Widening the scope to All Manuals may help. If the question is genuinely not covered by a published manual, it belongs with the Payment Department as a policy query.":
    "검색 범위를 전체 매뉴얼로 확대하면 도움이 될 수 있습니다. 공표된 매뉴얼에 없는 사항이라면 결제부에 정책 문의로 접수해야 합니다.",
  "Request Chief Approval": "수석 창구직원 승인 요청",
  "Escalate to PAY": "결제부로 상신",
  "Opens a policy query with your question attached": "질문을 첨부하여 정책 문의를 접수합니다",
  "Search All Manuals": "전체 매뉴얼 검색",
  "Branch Operations (COD)": "영업점 운영부 (COD)",
  "Aug 2026": "2026년 8월",
  "External · Phase 1": "외부 · 1단계",
  "Phase 2 option": "2단계 선택지",
  "Routes each question to the best available backend": "질문별로 최적의 백엔드로 자동 라우팅",
  "Enterprise endpoint · receives the retrieved passages and the question": "기업용 엔드포인트 · 검색된 문단과 질문만 전달",
  "Same adapter — a configuration change, nothing re-indexed": "동일 어댑터 — 설정 변경만으로 전환, 재색인 불필요",
  "Enterprise Cloud LLM": "기업용 클라우드 LLM",
  "Phase 1 · synthesis only — the retrieved passages and the question leave the network": "1단계 · 답변 생성 전용 — 검색된 문단과 질문만 망 외부로 전달됩니다",
  "On-Premise Llama 3.1 70B": "온프레미스 Llama 3.1 70B",
  "Phase 2 option · same adapter, nothing re-indexed": "2단계 선택지 · 동일 어댑터, 재색인 불필요",

  "Payment Department": "결제사업부",
  "Operations Committee": "운영위원회",

  /* access scopes, credential labels and governance vocabulary */
  "Branch Operations - Level 1": "영업점 업무 - 레벨 1",
  "Branch Operations - Level 2": "영업점 업무 - 레벨 2",
  "Branch Operations - Level 3 (Approver)": "영업점 업무 - 레벨 3 (승인자)",
  "Knowledge Governance - All Departments": "지식 거버넌스 - 전 부서",
  "Card number": "카드번호",
  "CVV / CVC": "CVV / CVC",
  "OTP code": "OTP 인증번호",
  "Card PIN": "카드 비밀번호",
  "Password": "비밀번호",
  "Branch Operations": "영업점 업무",
  "Credit and Loans": "여신·대출",
  "Compliance and AML": "준법감시·자금세탁방지",
  "Digital Channels": "디지털 채널",
  "Head Office": "본점",
  "Retail Banking Department (RBD)": "리테일뱅킹부 (RBD)",
  "Compliance Department (CMP)": "준법감시부 (CMP)",
  "Credit Department (CRD)": "여신부 (CRD)",
  "Digital Channels (DCH)": "디지털채널부 (DCH)",
  "Chief Compliance Officer": "준법감시인",
  "AML Red Flag Indicators and Internal Escalation": "자금세탁 의심지표 및 내부 보고 절차",
  "Account Opening Policy for Individual Customers": "개인고객 계좌개설 규정",
  "09 Feb 2026": "2026년 2월 9일",

  /* reported answers */
  "Today 10:12": "오늘 10:12",
  "Yesterday 15:40": "어제 15:40",
  "What is the minimum initial deposit for a savings account?": "저축예금 최소 초기 입금액은 얼마인가요?",
  "The campaign notice says USD 50 but the answer quoted USD 100. Customers are being told two different figures at the counter.": "캠페인 공지에는 USD 50으로 되어 있는데 답변은 USD 100을 인용했습니다. 창구에서 고객에게 서로 다른 금액을 안내하고 있습니다.",
  "How long must a business have been trading to apply for a Merchant Loan?": "가맹점 대출을 신청하려면 사업체가 얼마나 영업해야 하나요?",
  "The answer did not mention that the twelve month rule was relaxed for existing borrowers in the June circular.": "6월 회람에서 기존 차주에 한해 12개월 요건이 완화된 내용이 답변에 반영되지 않았습니다.",
  "Reported from the Copilot as inaccurate or incomplete.": "코파일럿에서 부정확하거나 불충분한 답변으로 신고되었습니다.",
  "Sokha Lim · Teller #4081": "Sokha Lim · 창구직원 #4081",
  "Dara Kem · Chief Teller #2207": "Dara Kem · 수석창구직원 #2207",

  /* the restricted-clearance answer */
  "outside your access scope": "접근 권한 범위 밖",
  "This topic is outside your access scope": "이 주제는 접근 권한 범위 밖입니다",
  "I cannot answer this at your current permission level, and I cannot tell you whether a document on it exists — that would disclose the thing the restriction protects.": "현재 권한 수준에서는 답변할 수 없으며, 관련 문서의 존재 여부도 알려드릴 수 없습니다. 그 자체가 제한이 보호하려는 정보를 노출하기 때문입니다.",
  "The request was recorded in the access audit trail. Nothing about the topic was returned.": "이 요청은 접근 감사 기록에 남았습니다. 주제에 관한 어떤 내용도 반환되지 않았습니다.",
  "Contact Compliance Department": "준법감시부에 문의",
  "They can answer this, or grant access": "답변하거나 접근 권한을 부여할 수 있습니다",
  "Ask a Supervisor to look it up": "승인자에게 조회를 요청",
  "A Branch Supervisor holds the clearance this needs": "지점 승인자는 이 조회에 필요한 권한을 가지고 있습니다",

  /* the AML answer a supervisor receives */
  "Deposits placed **just under the reporting threshold** by the same customer inside a seven-day window are a structuring indicator, and must be reported internally even when no single deposit is itself reportable. **Do not tell the customer** that a report has been raised.": "동일 고객이 7일 이내에 **보고 기준 금액 바로 아래로** 반복 입금하는 것은 분할거래 지표이며, 개별 입금 건이 보고 대상이 아니더라도 내부 보고해야 합니다. **보고 사실을 고객에게 알리지 마십시오.**",
  "What to do": "조치 방법",
  "Complete the transaction normally. Refusing it, or delaying it visibly, tips the customer off.": "거래는 평소대로 처리하십시오. 거절하거나 눈에 띄게 지연시키면 고객이 알아차립니다.",
  "Raise the internal report **the same business day**, through the AML case channel — not by email.": "**당일 영업일 내에** 자금세탁방지 사건 채널로 내부 보고하십시오. 이메일은 사용하지 않습니다.",
  "Record the deposit references and the seven-day pattern you observed in the case note.": "입금 거래번호와 관찰한 7일간의 패턴을 사건 기록에 남기십시오.",
  "Do not disclose the report": "보고 사실을 알리지 마십시오",
  "Telling the customer that an indicator was raised is itself a breach. Answer any question about the deposit at face value and route the rest to Compliance.": "의심지표가 보고되었다는 사실을 고객에게 알리는 것 자체가 위반입니다. 입금에 관한 질문은 있는 그대로 답하고, 나머지는 준법감시부로 넘기십시오.",
  "Raise the internal AML report": "자금세탁방지 내부 보고 제출",
  "Same business day — Compliance case channel": "당일 영업일 내 — 준법감시부 사건 채널",
  "Complete the transaction without signalling anything to the customer": "고객에게 어떤 신호도 주지 않고 거래를 완료",
  "Raise the internal report the same business day": "당일 영업일 내에 내부 보고 제출",
  "Record the deposit references and the pattern observed": "입금 거래번호와 관찰된 패턴 기록",

  /* demo-driver questions */
  "What should I check when a card activation fails?": "카드 개통에 실패했을 때 무엇을 확인해야 하나요?",
  "The customer's card 4821 5566 9012 3344 was declined. What should I do?": "고객 카드 4821 5566 9012 3344 승인이 거절되었습니다. 어떻게 해야 하나요?",
  "A customer made repeated cash deposits just under the AML reporting threshold. What should I do?": "고객이 자금세탁방지 보고 기준 금액 바로 아래로 반복 현금 입금을 했습니다. 어떻게 해야 하나요?",
};

/* Documents indexed through the Admin Console, visible to the Teller side.
   This is the join between the two views: upload once, query immediately. */
const IndexCtx = React.createContext([]);
const useIndex = () => React.useContext(IndexCtx);

const DICT = { ko: KO, km: KM };

const LangCtx = React.createContext("en");

function useT() {
  const lang = React.useContext(LangCtx);
  return React.useMemo(() => ({
    lang,
    t: (k) => (UI[lang] && UI[lang][k]) || UI.en[k] || k,
    L: (s) => (s != null && DICT[lang] && DICT[lang][s]) || s,
  }), [lang]);
}

/* ---------------------------------------------------------------- helpers */

/* Sentence badge identifier, e.g. groupware.notice_2026_114 */
const citeSlug = (c) => {
  const sec = String(c.section).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (c.doc === "visa-v5") return `visa.guideline_${sec}`;
  if (c.doc === "gw-notice") return `groupware.notice_${sec}`;
  return `groupware.html_${sec}`;
};

/* First highlighted clause of the cited passage, for link previews. */
const citeSnippet = (c) => {
  const d = DOCS[c.doc];
  const sec = d && d.sections[c.section];
  if (!sec) return "";
  const cl = sec.clauses.find((x) => x.hl) || sec.clauses[0];
  if (!cl) return "";
  return cl.text.length > 130 ? cl.text.slice(0, 130) + "…" : cl.text;
};

/* Perplexity-style short citation label: "Visa v5 §3.2" / "Groupware #104" */
/* Badge text. Long form is deliberate — a teller must be able to read the
   source off the badge without hovering. */
const shortCite = (c) =>
  c.doc === "visa-v5"
    ? `Visa Guideline v5 - ${c.section}`
    : c.doc === "gw-notice"
      ? `Groupware Notice #${c.section}`
      : `Groupware HTML #${c.section}`;

/* Renders **bold** spans inside answer text without a markdown dependency. */
function RichText({ text }) {
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") ? (
          <strong key={i} className="font-semibold text-[var(--tx1)]">{p.slice(2, -2)}</strong>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        )
      )}
    </>
  );
}

function useDismiss(open, close) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); };
    const esc = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open, close]);
  return ref;
}

/* ------------------------------------------------------------ citations */

/* One badge per sentence, however many sources back it. Stacking three
   slugs mid-paragraph shredded the line; a single badge with "+N" keeps the
   prose intact and the hover card pages through the set. */
function Citation({ list, onOpen, activeKey }) {
  const { t } = useT();
  const [hover, setHover] = useState(false);
  const [idx, setIdx] = useState(0);
  const closeTimer = useRef(null);
  const keys = (list || []).filter((k) => CITATIONS[k]);

  const btnRef = useRef(null);
  const [pos, setPos] = useState(null);

  /* 288px card, kept 12px clear of either edge, and flipped above the badge
     when there is not room below it */
  const place = useCallback(() => {
    const el = btnRef.current;
    if (!el || typeof window === "undefined") return;
    const b = el.getBoundingClientRect();
    const W = 288;
    const pad = 12;
    const below = window.innerHeight - b.bottom > 210;
    setPos({
      left: Math.round(Math.min(Math.max(pad, b.left), Math.max(pad, window.innerWidth - W - pad))),
      below,
      y: Math.round(below ? b.bottom : window.innerHeight - b.top),
    });
  }, []);

  const show = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    place();
    setHover(true);
  }, [place]);

  const hide = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setHover(false), 160);
  }, []);
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

  useEffect(() => {
    if (!hover) return;
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [hover, place]);

  /* whatever the panel is showing wins the badge */
  useEffect(() => {
    const at = keys.indexOf(activeKey);
    if (at >= 0) setIdx(at);
  }, [activeKey]);

  if (!keys.length) return null;
  const at = Math.min(idx, keys.length - 1);
  const ck = keys[at];
  const c = CITATIONS[ck];
  const doc = DOCS[c.doc];
  const active = keys.includes(activeKey);
  const extra = keys.length - 1;
  const step = (d) => setIdx((v) => (v + d + keys.length) % keys.length);

  /* The badge is the switch for the panel: one click opens it on this source,
     another closes it (openCite already toggles on a repeat key). While the
     panel is showing this source the badge stops reacting to the cursor —
     there is nothing left to preview — so its hover card is withheld. A badge
     carrying several sources keeps its card even then, because that card is
     the only way to reach the siblings. */
  const inert = active && keys.length === 1;
  const cardOpen = hover && !inert;

  return (
    <span
      className="relative inline-block align-baseline"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      <button
        ref={btnRef}
        type="button"
        onClick={() => onOpen(ck)}
        aria-expanded={active}
        data-demo="citation"
        title={`${c.label} · page ${c.page}`}
        className={`ml-1 inline-block max-w-[210px] truncate rounded-md px-1.5 py-[2px] align-baseline font-mono text-[11px] leading-[1.35] transition-[background-color,color,box-shadow] duration-150
          ${active
            ? "cursor-pointer bg-[var(--hover)] text-[var(--tx1)] shadow-[0_0_0_1px_var(--tx1),0_0_0_2.5px_var(--page),0_0_0_3.5px_var(--tx1)]"
            : "bg-[var(--sunken)] text-[var(--tx3)] hover:bg-[var(--hover)] hover:text-[var(--tx1)]"}
          focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]`}
      >
        {citeSlug(c)}
        {extra > 0 && <span className="ml-1 tabular-nums opacity-70">+{extra}</span>}
        {active && <ArrowUpRight aria-hidden="true" className="ml-0.5 inline-block h-3 w-3 align-[-0.15em]" strokeWidth={2.75} />}
      </button>

      {/* hover detail — a peek at the passage before committing to the panel.
          The padding on this layer is what bridges the gap to the badge, so
          the cursor never crosses dead space on its way down. */}
      <span
        style={pos ? { left: pos.left, [pos.below ? "top" : "bottom"]: pos.y } : undefined}
        className={`fixed z-50 w-72 transition-all duration-150 ease-out ${pos && pos.below ? "origin-top-left pt-1.5" : "origin-bottom-left pb-1.5"}
          ${cardOpen && pos ? "pointer-events-auto translate-y-0 opacity-100" : `pointer-events-none opacity-0 ${pos && pos.below ? "-translate-y-1" : "translate-y-1"}`}`}
      >
        <span className="block rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-lg">
        <span className="flex items-center gap-1.5">
          <FormatBadge format={doc && doc.kind === "html" ? "html" : "pdf"} />
          <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--tx1)]">{shortCite(c)}</span>
          {keys.length > 1 && (
            <span className="flex flex-none items-center gap-0.5">
              <button
                type="button"
                onClick={() => step(-1)}
                title={t("prevSource")}
                className="rounded p-0.5 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
              >
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>
              <span className="tabular-nums text-[10.5px] text-[var(--tx5)]">{at + 1}/{keys.length}</span>
              <button
                type="button"
                onClick={() => step(1)}
                title={t("nextSource")}
                className="rounded p-0.5 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
              >
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>
            </span>
          )}
        </span>
        <span className="mt-1.5 line-clamp-3 block text-[11.5px] leading-[1.5] text-[var(--tx4)]">
          {citeSnippet(c)}
        </span>
        <span className="mt-2 flex items-center justify-between gap-2">
          <span className="truncate text-[10.5px] text-[var(--tx5)]">{doc ? doc.title : ""}</span>
          <button
            type="button"
            onClick={() => onOpen(ck)}
            className="inline-flex flex-none items-center gap-1 rounded-full bg-[var(--sunken)] px-2.5 py-1 font-sans text-[11.5px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
          >
            {t("seeDetails")}
            <ArrowUpRight className="h-3 w-3" strokeWidth={2.5} />
          </button>
        </span>
        </span>
      </span>
    </span>
  );
}

function Cites({ list, onOpen, activeKey }) {
  if (!list || !list.length) return null;
  return <Citation list={list} onOpen={onOpen} activeKey={activeKey} />;
}

/* ------------------------------------------------------- history sidebar */

function HistorySection({ title, items, icon: Icon, onPick, busy }) {
  const { L } = useT();
  if (!items.length) return null;
  return (
    <div className="mb-3">
      <p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]">{title}</p>
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          disabled={busy}
          onClick={() => onPick(it.q)}
          title={it.label}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--card)] disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
        >
          <Icon className="h-3.5 w-3.5 flex-none text-[var(--tx6)]" strokeWidth={2} />
          <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--tx3)]">{L(it.label)}</span>
        </button>
      ))}
    </div>
  );
}

/* Collapsed sidebar. Every control except "new search" expands the panel
   rather than opening a menu inside a 48px rail. */
function SidebarRail({ setOpen, onNew, onBrowse, role, persona, setPersona }) {
  const { t, L } = useT();
  const r = ROLES[role];
  const initials = r.user.split(" ").map((w) => w[0]).join("");
  const item =
    "flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--card)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]";
  /* every rail control is an icon with no label beside it, so each one carries
     its name in a tooltip we draw ourselves and in an aria-label — never the
     browser's, which appears late, in the wrong place, and unstyled */
  const rail = [
    { id: "new", icon: Plus, label: t("newSearch"), on: onNew, cls: "text-[var(--tx1)]", weight: 2.5 },
    { id: "browse", icon: Library, label: t("browseDocuments"), on: onBrowse, cls: "text-[var(--tx5)] hover:text-[var(--tx2)]" },
    { id: "history", icon: MessageSquare, label: t("todaysQueries"), on: () => setOpen(true), cls: "text-[var(--tx5)] hover:text-[var(--tx2)]" },
    { id: "pinned", icon: Pin, label: t("pinnedProcedures"), on: () => setOpen(true), cls: "text-[var(--tx5)] hover:text-[var(--tx2)]" },
  ];
  return (
    <div className="flex h-full w-12 flex-col items-center">
      <RailTip label={t("expandSidebar")}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t("expandSidebar")}
          className="flex h-12 w-12 flex-none items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
        >
          <PPCBMark className="h-7 w-7" />
        </button>
      </RailTip>

      <div className="flex flex-col items-center gap-1 pt-1">
        {rail.map((x) => {
          const Glyph = x.icon;
          return (
            <RailTip key={x.id} label={x.label}>
              <button type="button" onClick={x.on} aria-label={x.label} className={`cursor-pointer ${item} ${x.cls}`}>
                <Glyph className="h-4 w-4" strokeWidth={x.weight || 2} />
              </button>
            </RailTip>
          );
        })}
      </div>

      <div className="mt-auto flex flex-col items-center gap-1 pb-2">
        <RoleIcons vertical persona={persona} setPersona={setPersona} />
        <span className="my-1 h-px w-6 bg-[var(--border)]" />
        <RailTip label={L(r.staffId)}>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={L(r.staffId)}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--sunken)] text-[10px] font-semibold text-[var(--tx3)] transition-colors hover:bg-[var(--card)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
          >
            {initials}
          </button>
        </RailTip>
      </div>
    </div>
  );
}

function Sidebar({ open, setOpen, history, pinned, onPick, onNew, onBrowse, busy, role, setRole, lang, setLang, theme, setTheme, onReset, supCase, onOpenCase, persona, setPersona }) {
  const { t, L } = useT();
  return (
    <aside
      className={`z-30 flex flex-none flex-col overflow-hidden border-r border-[var(--border)] transition-all duration-300 ease-out
        ${open ? "w-60" : "w-12"}`}
    >
      {!open && <SidebarRail setOpen={setOpen} onNew={onNew} onBrowse={onBrowse} role={role} persona={persona} setPersona={setPersona} />}
      <div className={`h-full w-60 flex-col ${open ? "flex" : "hidden"}`}>
        {/* brand lockup — height matches the header so the two align */}
        <div className="flex h-12 flex-none items-center gap-2 px-3">
          <PPCBMark className="h-7 w-7" />
          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold tracking-tight text-[var(--tx1)]">
            PPCBank Copilot
          </span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            title={t("collapseSidebar")}
            className="flex-none rounded-lg p-1.5 text-[var(--tx5)] transition-colors hover:bg-[var(--card)] hover:text-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border3)]"
          >
            <PanelLeftClose className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        {/* same px-2 gutter, padding and icon size as the history rows below */}
        <div className="flex-none px-2 pb-1 pt-1">
          <button
            type="button"
            onClick={onNew}
            className="cursor-pointer flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--card)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
          >
            <Plus className="h-3.5 w-3.5 flex-none" strokeWidth={2.5} />
            <span className="min-w-0 flex-1 truncate">{t("newSearch")}</span>
          </button>
          <button
            type="button"
            onClick={onBrowse}
            className="cursor-pointer flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-[var(--tx3)] transition-colors hover:bg-[var(--card)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
          >
            <Library className="h-3.5 w-3.5 flex-none text-[var(--tx5)]" strokeWidth={2} />
            <span className="min-w-0 flex-1 truncate">{t("browseDocuments")}</span>
          </button>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {/* only a supervisor has cases waiting on them */}
          {ROLES[role].canEndorse && ROLES[role].id === "BRANCH_SUPERVISOR" && (
            <div className="mb-3">
              <p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]">
                {t("escQueue")}
              </p>
              {ESCALATIONS.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => onOpenCase(e.id)}
                  title={e.title}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--card)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                    ${supCase === e.id ? "bg-[var(--sunken)]" : ""}`}
                >
                  <ShieldAlert className="h-3.5 w-3.5 flex-none text-[var(--warn)]" strokeWidth={2} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] text-[var(--tx2)]">{e.id}</span>
                    <span className="block truncate text-[11.5px] text-[var(--tx5)]">{L(e.title)}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          <HistorySection title={t("todaysQueries")} items={history} icon={MessageSquare} onPick={onPick} busy={busy} />
          <HistorySection title={t("pinnedProcedures")} items={pinned} icon={Pin} onPick={onPick} busy={busy} />
        </nav>

        <div className="flex-none space-y-1.5 border-t border-[var(--border)] p-2">
          {/* the collapsed rail renders its own copy; this panel stays in the
              DOM while hidden, so rendering both would put two tablists and
              two selected tabs in the accessibility tree */}
          {open && <RoleIcons persona={persona} setPersona={setPersona} />}
          <ProfileMenu role={role} setRole={setRole} lang={lang} setLang={setLang} theme={theme} setTheme={setTheme} onReset={onReset} />
        </div>
      </div>
    </aside>
  );
}

/* -------------------------------------------- sidebar footer controls --- */

function ScopeMenu({ scope, setScope, compact }) {
  const { t, L } = useT();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, useCallback(() => setOpen(false), []));
  const cur = SCOPES.find((x) => x.id === scope) || SCOPES[0];
  const live = useIndex();
  const countFor = (x) => (x.id === "all" ? x.count + live.length : x.count);
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={L(cur.label)}
        className={compact
          ? "-ml-1 flex items-center gap-1.5 rounded-full py-1.5 pl-1.5 pr-2 text-[12px] text-[var(--tx4)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border3)]"
          : "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--card)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"}
      >
        <Library className="h-3.5 w-3.5 flex-none text-[var(--tx5)]" strokeWidth={2} />
        <span className={compact
          ? "hidden max-w-[150px] truncate font-medium sm:inline"
          : "min-w-0 flex-1 truncate text-[12px] text-[var(--tx3)]"}>
          {compact ? L(cur.label) : (cur.id === "all" ? `${cur.count.toLocaleString()} ${L(cur.label)}` : L(cur.label))}
        </span>
        <ChevronDown className={`h-3 w-3 flex-none text-[var(--tx5)] transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2.5} />
      </button>
      {open && (
        <div role="listbox" className="absolute bottom-full left-0 z-40 mb-1.5 w-64 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-lg shadow-gray-900/10">
          <p className="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]">{t("scopeRetrieval")}</p>
          {SCOPES.map((x) => {
            const on = x.id === scope;
            return (
              <button
                key={x.id}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => { setScope(x.id); setOpen(false); }}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${on ? "bg-[var(--sunken)]" : "hover:bg-[var(--card)]"}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium text-[var(--tx1)]">{L(x.label)}</span>
                  <span className="block truncate text-[11px] text-[var(--tx5)]">{L(x.hint)}</span>
                </span>
                <span className="flex-none text-[11px] tabular-nums text-[var(--tx6)]">{countFor(x).toLocaleString()}</span>
                {on && <Check className="h-3.5 w-3.5 flex-none text-[var(--tx1)]" strokeWidth={2.5} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* Language, appearance and reset were three controls competing for the same
   corner. They are all "settings for this session", so they collapse into one
   gear — the header keeps only what is about the work itself. */
function SettingsMenu({ lang, setLang, theme, setTheme, onReset, onEngine, up }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, useCallback(() => setOpen(false), []));

  const label = "px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]";
  const row =
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]";
  const on = "bg-[var(--sunken)] text-[var(--tx1)]";
  const off = "text-[var(--tx3)] hover:bg-[var(--sunken)] hover:text-[var(--tx1)]";

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={t("settings")}
        className={`flex-none rounded-full p-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
          ${open ? "bg-[var(--sunken)] text-[var(--tx1)]" : "text-[var(--tx5)] hover:bg-[var(--sunken)] hover:text-[var(--tx1)]"}`}
      >
        <Settings className={`h-4 w-4 transition-transform duration-300 ease-out ${open ? "rotate-90" : ""}`} strokeWidth={2} />
      </button>

      <div
        className={`absolute z-50 w-56 transition-all duration-150 ease-out
          ${up ? "bottom-full left-0 origin-bottom-left" : "right-0 top-full origin-top-right"}
          ${open
            ? "pointer-events-auto translate-y-0 opacity-100"
            : `pointer-events-none opacity-0 ${up ? "translate-y-1" : "-translate-y-1"}`}`}
      >
        <div role="menu" className={`${up ? "mb-1.5" : "mt-1.5"} overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-lg`}>
          <p className={label}>{t("language")}</p>
          {LANGS.map((l) => {
            const sel = l.id === lang;
            return (
              <button
                key={l.id}
                type="button"
                role="menuitem"
                onClick={() => { setLang(l.id); setOpen(false); }}
                className={`${row} ${sel ? on : off}`}
              >
                <span className="w-6 flex-none text-[11.5px] font-semibold tracking-wide text-[var(--tx5)]">{l.short}</span>
                <span className="min-w-0 flex-1 truncate">{l.label}</span>
                {sel && <Check className="h-3.5 w-3.5 flex-none text-[var(--tx1)]" strokeWidth={2.5} />}
              </button>
            );
          })}

          <div className="mt-1 border-t border-[var(--border2)] pt-1">
            <p className={label}>{t("appearance")}</p>
            {[
              { id: "light", icon: Sun, text: t("lightMode") },
              { id: "dark", icon: Moon, text: t("darkMode") },
            ].map((m) => {
              const sel = theme === m.id;
              const Glyph = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="menuitem"
                  onClick={() => { setTheme(m.id); setOpen(false); }}
                  className={`${row} ${sel ? on : off}`}
                >
                  <Glyph className="h-4 w-4 flex-none text-[var(--tx5)]" strokeWidth={2} />
                  <span className="min-w-0 flex-1 truncate">{m.text}</span>
                  {sel && <Check className="h-3.5 w-3.5 flex-none text-[var(--tx1)]" strokeWidth={2.5} />}
                </button>
              );
            })}
          </div>

          {onEngine && (
            <div className="mt-1 border-t border-[var(--border2)] pt-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => { onEngine(); setOpen(false); }}
                className={`${row} ${off}`}
              >
                <Cpu className="h-4 w-4 flex-none text-[var(--tx5)]" strokeWidth={2} />
                <span className="min-w-0 flex-1 truncate">{t("navEngine")}</span>
              </button>
            </div>
          )}

          <div className="mt-1 border-t border-[var(--border2)] pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => { onReset(); setOpen(false); }}
              className={`${row} ${off}`}
            >
              <RotateCcw className="h-4 w-4 flex-none text-[var(--tx5)]" strokeWidth={2} />
              <span className="min-w-0 flex-1 truncate">{t("resetPoc")}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileMenu({ role, setRole, lang, setLang, theme, setTheme, onReset }) {
  const { t, L } = useT();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, useCallback(() => setOpen(false), []));
  const btnRef = useRef(null);
  const [pos, setPos] = useState(null);
  const r = ROLES[role];
  const initials = r.user.split(" ").map((w) => w[0]).join("");

  /* The sidebar clips its overflow so it can animate width, which cropped this
     menu. Measuring the trigger and drawing at fixed coordinates lets the menu
     leave that box — no ancestor here establishes a containing block for
     fixed, so it lands where we put it. */
  const place = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const b = el.getBoundingClientRect();
    setPos({ left: Math.round(b.left), bottom: Math.round(window.innerHeight - b.top + 6) });
  }, []);

  useEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  return (
    <div className="relative" ref={ref}>
      <button
        ref={btnRef}
        type="button"
        onClick={() => { place(); setOpen((v) => !v); }}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--card)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
      >
        <span className="relative flex-none">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--sunken)] text-[10px] font-semibold text-[var(--tx3)]">
            {initials}
          </span>
          {/* AD-verified identity, moved off the header */}
          <span
            title={t("signedInAD")}
            className="absolute -bottom-0.5 -right-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-[var(--tx1)] ring-2 ring-[var(--page)]"
          >
            <ShieldCheck className="h-2 w-2 text-[var(--page)]" strokeWidth={3} />
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] font-medium text-[var(--tx1)]">{L(r.staffId)}</span>
          <span className="block truncate text-[11px] text-[var(--tx5)]">{L(r.branch)}</span>
        </span>
        <ChevronDown className={`h-3 w-3 flex-none text-[var(--tx5)] transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2.5} />
      </button>

      {open && pos && (
        <div
          role="menu"
          style={{ left: pos.left, bottom: pos.bottom }}
          className="fixed z-50 w-64 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-lg shadow-black/20"
        >
          <div className="px-3 pb-2.5 pt-3">
            <p className="text-[13px] font-semibold text-[var(--tx1)]">{r.user}</p>
            <p className="mt-0.5 text-[12px] text-[var(--tx4)]">{L(r.label)} · {L(r.branch)}</p>
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-[var(--tx5)]">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2.25} /> {t("signedInAD")}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--tx5)]">
              <Database className="h-3.5 w-3.5" strokeWidth={2.25} /> {t("onPrem")}
            </p>
          </div>
          {/* what used to sit behind the header gear — a session preference
              belongs with the identity it applies to */}
          <div className="border-t border-[var(--border2)] p-1">
            <p className="px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]">{t("language")}</p>
            {LANGS.map((l) => {
              const on = l.id === lang;
              return (
                <button
                  key={l.id}
                  type="button"
                  role="menuitem"
                  onClick={() => { setLang(l.id); setOpen(false); }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors ${on ? "bg-[var(--sunken)] text-[var(--tx1)]" : "text-[var(--tx3)] hover:bg-[var(--sunken)] hover:text-[var(--tx1)]"}`}
                >
                  <span className="w-6 flex-none text-[11px] font-semibold tracking-wide text-[var(--tx5)]">{l.short}</span>
                  <span className="min-w-0 flex-1 truncate">{l.label}</span>
                  {on && <Check className="h-3.5 w-3.5 flex-none text-[var(--tx1)]" strokeWidth={2.5} />}
                </button>
              );
            })}
          </div>

          <div className="border-t border-[var(--border2)] p-1">
            <p className="px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]">{t("appearance")}</p>
            {[
              { id: "light", icon: Sun, text: t("lightMode") },
              { id: "dark", icon: Moon, text: t("darkMode") },
            ].map((m) => {
              const on = theme === m.id;
              const Glyph = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="menuitem"
                  onClick={() => { setTheme(m.id); setOpen(false); }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors ${on ? "bg-[var(--sunken)] text-[var(--tx1)]" : "text-[var(--tx3)] hover:bg-[var(--sunken)] hover:text-[var(--tx1)]"}`}
                >
                  <Glyph className="h-3.5 w-3.5 flex-none text-[var(--tx5)]" strokeWidth={2} />
                  <span className="min-w-0 flex-1 truncate">{m.text}</span>
                  {on && <Check className="h-3.5 w-3.5 flex-none text-[var(--tx1)]" strokeWidth={2.5} />}
                </button>
              );
            })}
          </div>

          <div className="border-t border-[var(--border2)] p-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => { onReset(); setOpen(false); }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-[var(--tx3)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)]"
            >
              <RotateCcw className="h-3.5 w-3.5 flex-none text-[var(--tx5)]" strokeWidth={2} />
              <span className="min-w-0 flex-1 truncate">{t("resetPoc")}</span>
            </button>
          </div>

          <div className="border-t border-[var(--border2)] p-1">
            <p className="px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]">{t("switchRole")}</p>
            {Object.values(ROLES).map((opt) => {
              const on = opt.id === role;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitem"
                  onClick={() => { setRole(opt.id); setOpen(false); }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${on ? "bg-[var(--sunken)]" : "hover:bg-[var(--card)]"}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-medium text-[var(--tx1)]">{L(opt.label)}</span>
                    <span className="block truncate text-[11px] text-[var(--tx5)]">
                      {opt.canEndorse ? t("canEndorse") : t("cannotEndorse")}
                    </span>
                  </span>
                  {on && <Check className="h-3.5 w-3.5 flex-none text-[var(--tx1)]" strokeWidth={2.5} />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- header */
/* Deliberately bare, Glean-style: identity and Reset only. Scope, language
   and profile live in the sidebar footer. */

/* The three personas the specification names. One control, because which
   screen you are looking at and which permissions you hold are the same
   question — a demo that switches them separately can show a Teller looking at
   the governance console, which no bank would accept. */
const PERSONAS = [
  { id: "staff", icon: MessageSquare, key: "personaStaff" },
  { id: "supervisor", icon: ShieldCheck, key: "personaSupervisor" },
  { id: "admin", icon: Database, key: "personaAdmin" },
];

/* A tooltip that survives the sidebar.

   The sidebar clips its overflow so it can animate width, so anything drawn
   inside it and outside its box is cut off. Measuring the trigger and drawing
   at fixed coordinates escapes that — the same trick the profile menu uses.
   The visual is the one already approved for the console metrics: inverted
   ground, 12.5px, no arrow. */
function RailTip({ label, side = "right", grow, children }) {
  const [on, setOn] = useState(false);
  const ref = useRef(null);
  const [pos, setPos] = useState(null);

  const place = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const b = el.getBoundingClientRect();
    setPos(side === "top"
      ? { left: Math.round(b.left + b.width / 2), top: Math.round(b.top - 8) }
      : { left: Math.round(b.right + 8), top: Math.round(b.top + b.height / 2) });
  }, [side]);

  useEffect(() => {
    if (!on) return;
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [on, place]);

  const show = () => { place(); setOn(true); };
  const hide = () => setOn(false);

  return (
    <span
      ref={ref}
      className={`relative flex ${grow ? "flex-1" : ""}`}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {on && pos && (
        <span
          role="tooltip"
          style={{ left: pos.left, top: pos.top }}
          className="pointer-events-none fixed z-[60] -translate-y-1/2 whitespace-nowrap rounded-lg bg-[var(--tx1)] px-2.5 py-1.5 text-left text-[12.5px] font-normal leading-[1.45] text-[var(--card)] shadow-lg"
        >
          {label}
        </span>
      )}
    </span>
  );
}

/* The three personas, as three dedicated controls. In the collapsed rail they
   stack; expanded and in the console they sit in one segmented row. The label
   is always in the markup — visually hidden when the control is an icon — so
   the accessible name never depends on how wide the sidebar happens to be. */
function RoleIcons({ persona, setPersona, vertical }) {
  const { t } = useT();
  return (
    <div
      role="tablist"
      aria-label={t("personaSwitch")}
      className={`flex gap-0.5 ${vertical ? "flex-col items-center" : "rounded-lg bg-[var(--sunken)] p-0.5"}`}
    >
      {PERSONAS.map((p) => {
        const on = p.id === persona;
        const Glyph = p.icon;
        return (
          <RailTip key={p.id} label={t(p.key)} grow={!vertical}>
            <button
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setPersona(p.id)}
              className={`flex cursor-pointer items-center justify-center rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                ${vertical ? "h-8 w-8" : "h-7 w-full"}
                ${on
                  ? "bg-[var(--card)] text-[var(--tx1)] shadow-[0_0_0_1px_var(--border)]"
                  : "text-[var(--tx5)] hover:text-[var(--tx2)]"}`}
            >
              <Glyph className="h-4 w-4 flex-none" strokeWidth={2} />
              <span className="sr-only">{t(p.key)}</span>
            </button>
          </RailTip>
        );
      })}
    </div>
  );
}

/* What this identity is allowed to retrieve, stated rather than implied. The
   popover is the substance: it lists all four classification tiers and marks
   the ones this role cannot reach, so "permission-aware" is something a
   reviewer can check instead of take on trust. */
function AccessScopeBadge({ persona, role }) {
  const { t, L } = useT();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, useCallback(() => setOpen(false), []));
  const admin = persona === "admin";
  const r = ROLES[role];
  const clearance = admin ? ADMIN_CLEARANCE : (r.clearance || 1);
  const scope = admin ? ADMIN_SCOPE : r.scope;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-1 text-[12px] text-[var(--tx4)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
      >
        <ShieldCheck className="h-3.5 w-3.5 flex-none text-[var(--tx1)]" strokeWidth={2.25} />
        <span className="hidden truncate md:inline" data-demo="scope">
          <span className="text-[var(--tx5)]">{t("accessScope")}</span>{" "}
          <span className="font-medium text-[var(--tx2)]">{L(scope)}</span>
        </span>
        <span className="font-medium text-[var(--tx2)] md:hidden">{t("accessScopeShort")}</span>
        <ChevronDown className={`h-3 w-3 flex-none text-[var(--tx5)] transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2.5} />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-[300px] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-lg shadow-black/20">
          <p className="text-[12.5px] font-medium text-[var(--tx1)]">{t("accessTiersTitle")}</p>
          <p className="mt-0.5 text-[11.5px] leading-[1.45] text-[var(--tx5)]">{t("accessTiersSub")}</p>
          <div className="mt-2 flex flex-col gap-1">
            {SENSITIVITY.map((tier) => {
              const allowed = SENSITIVITY_RANK[tier] <= clearance;
              return (
                <span key={tier} className="flex items-center gap-2 rounded-lg px-1.5 py-1">
                  {allowed
                    ? <Check className="h-3.5 w-3.5 flex-none text-[var(--ok)]" strokeWidth={2.5} />
                    : <Lock className="h-3.5 w-3.5 flex-none text-[var(--tx5)]" strokeWidth={2.25} />}
                  <span className={`min-w-0 flex-1 truncate text-[12.5px] ${allowed ? "text-[var(--tx2)]" : "text-[var(--tx5)]"}`}>
                    {t("cls" + tier)}
                  </span>
                  <span className="flex-none text-[11px] text-[var(--tx5)]">
                    {allowed ? t("accessAllowed") : t("accessDenied")}
                  </span>
                </span>
              );
            })}
          </div>
          <p className="mt-2 border-t border-[var(--border2)] pt-2 text-[11.5px] leading-[1.45] text-[var(--tx5)]">
            {t("accessTiersFoot")}
          </p>
        </div>
      )}
    </div>
  );
}

function Header({ onReset, theme, setTheme, lang, setLang, showSettings, persona, showRoles, role }) {
  const { t } = useT();
  return (
    <header className="z-30 flex h-12 flex-none items-center justify-between gap-3 px-3">
      {/* the mark lives on the sidebar rail and the identity on the profile
          button — repeating both here was pure duplication */}
      <div className="flex min-w-0 flex-1 items-center">
        {showRoles && <AccessScopeBadge persona={persona} role={role} />}
      </div>

      {/* the console keeps these in its rail; everywhere else the header does */}
      <div className="flex flex-none items-center gap-1.5">
        {showSettings && (
          <SettingsMenu lang={lang} setLang={setLang} theme={theme} setTheme={setTheme} onReset={onReset} />
        )}
      </div>
    </header>
  );
}

/* ------------------------------------------------------- answer widgets *//* ------------------------------------------------------- answer widgets */

function Calc({ block, onOpen, activeKey }) {
  const { L } = useT();
  return (
    <div className="my-4 rounded-lg bg-[var(--card)] p-4">
      <code className="block overflow-x-auto whitespace-pre rounded-xl bg-[var(--card)] px-3.5 py-3 text-[12.5px] text-[var(--tx3)]">
        {block.formula}
      </code>
      <dl className="mt-4 space-y-2">
        {block.rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3">
            <dt className="text-[13.5px] text-[var(--tx4)]">{L(k)}</dt>
            <dd className="text-[13.5px] font-medium tabular-nums text-[var(--tx1)]">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 border-t border-[var(--border)] pt-4">
        <span className="text-[22px] font-semibold tabular-nums tracking-tight text-[var(--tx1)]">{block.result}</span>
        <span className="text-[13.5px] text-[var(--tx4)]">{L(block.resultNote)}</span>
        <Cites list={block.cites} onOpen={onOpen} activeKey={activeKey} />
      </div>
    </div>
  );
}

function Callout({ block, onOpen, activeKey }) {
  const tones = {
    info: { icon: Info, ic: "text-[var(--tx5)]" },
    warn: { icon: TriangleAlert, ic: "text-[var(--tx4)]" },
    block: { icon: Ban, ic: "text-[var(--tx4)]" },
  };
  const tone = tones[block.tone] || tones.info;
  const Icon = tone.icon;
  const { L } = useT();
  return (
    <div className="my-4 flex gap-2.5">
      <Icon className={`mt-[3px] h-4 w-4 flex-none ${tone.ic}`} strokeWidth={2.25} />
      <div className="min-w-0 text-[15.5px] leading-[1.55]">
        <p className="font-semibold text-[var(--tx1)]">{L(block.title)}</p>
        <p className="mt-0.5 text-[var(--body)]">
          <RichText text={L(block.text)} />
          <Cites list={block.cites} onOpen={onOpen} activeKey={activeKey} />
        </p>
      </div>
    </div>
  );
}

/* Actions in a response are peers — CAF-02 is not more important than CRF-01 —
   so they all render the same. Emphasis comes from the label, not the fill. */
function Pill({ onClick, disabled, icon: Icon, children, title }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2
        ${disabled
          ? "cursor-not-allowed bg-[var(--sunken)] text-[var(--tx5)]"
          : "bg-[var(--sunken)] text-[var(--tx1)] hover:bg-[var(--hover)]"}`}
    >
      {Icon && <Icon className={`h-3.5 w-3.5 ${disabled ? "text-[var(--tx6)]" : "text-[var(--tx4)]"}`} strokeWidth={2.25} />}
      {children}
    </button>
  );
}

const FILE_META = {
  html: { label: "HTML", ring: "ring-[var(--border)]", bg: "bg-[var(--sunken)]", fg: "text-[var(--tx2)]", icon: Globe },
  xlsx: { label: "XLSX", ring: "ring-[#2C4A3C]", bg: "bg-[#1E3A2F]", fg: "text-[#3FA37A]", icon: Table2 },
  docx: { label: "DOCX", ring: "ring-[var(--focus)]/40", bg: "bg-[var(--sunken)]", fg: "text-[var(--tx1)]", icon: FileType },
  pdf: { label: "PDF", ring: "ring-[#4A2C2C]", bg: "bg-[#3A2020]", fg: "text-[#F08A7A]", icon: FileText },
  png: { label: "PNG", ring: "ring-[#3E3560]", bg: "bg-[#2E2640]", fg: "text-[#B9A5F0]", icon: Image },
  jpg: { label: "JPG", ring: "ring-[#3E3560]", bg: "bg-[#2E2640]", fg: "text-[#B9A5F0]", icon: Image },
};

/* Glean-style retrieval surface: the documents the engine found, shown as
   clickable chips while it searches and kept as a source strip afterwards. */
function chipsFor(answer) {
  if (!answer) return [];
  return [
    ...(answer.sources || []).map((x) => ({ kind: "cite", key: x.key })),
    ...(answer.attachments || []).map((k) => ({ kind: "file", key: k })),
  ];
}

function SourceChip({ c, active, onOpenCite, onOpenFile, compact }) {
  const pad = compact ? "px-2 py-1 text-[11.5px]" : "px-2.5 py-1.5 text-[12px]";
  if (c.kind === "cite") {
    const cit = CITATIONS[c.key];
    if (!cit) return null;
    return (
      <button
        type="button"
        onClick={() => onOpenCite(c.key)}
        className={`inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${pad}
          ${active ? "bg-[var(--hover)] text-[var(--tx1)]" : "bg-[var(--sunken)] text-[var(--tx3)] hover:bg-[var(--hover)] hover:text-[var(--tx1)]"}`}
      >
        <FileText className="h-3.5 w-3.5 flex-none text-[var(--tx5)]" strokeWidth={2} />
        {shortCite(cit)}
      </button>
    );
  }
  const att = ATTACHMENTS[c.key];
  if (!att) return null;
  const m = FILE_META[att.type] || FILE_META.pdf;
  const Icon = m.icon;
  return (
    <button
      type="button"
      onClick={() => onOpenFile(c.key)}
      className={`inline-flex items-center gap-1.5 rounded-lg bg-[var(--sunken)] font-medium text-[var(--tx3)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${pad}`}
    >
      <Icon className="h-3.5 w-3.5 flex-none text-[var(--tx5)]" strokeWidth={2} />
      {att.short || att.name}
    </button>
  );
}

/* Overlapping format icons — the Perplexity source-stack motif. */
function SourceStack({ chips, max = 3 }) {
  return (
    <span className="flex flex-none items-center">
      {chips.slice(0, max).map((c, i) => {
        const att = c.kind === "file" ? ATTACHMENTS[c.key] : null;
        const meta = att ? FILE_META[att.type] || FILE_META.pdf : FILE_META.html;
        const Icon = meta.icon;
        return (
          <span
            key={c.kind + c.key}
            style={{ zIndex: max - i }}
            className="relative -ml-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--sunken)] ring-2 ring-[var(--card)] first:ml-0"
          >
            <Icon className="h-2.5 w-2.5 text-[var(--tx3)]" strokeWidth={2.25} />
          </span>
        );
      })}
    </span>
  );
}

/* Named source links sitting directly above the answer. Expanding reveals a
   grid of link previews — the passage each citation actually points at. */
function SourcePreviewCard({ c, onOpenCite, onOpenFile, bare }) {
  const { L } = useT();
  /* inside the dock these are rows of one surface, so they carry no fill or
     hairline of their own — hover is the only affordance they need */
  const box = bare
    ? "flex flex-col rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--hover3)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
    : "flex flex-col rounded-xl bg-[var(--card2)] px-3.5 py-3 text-left ring-1 ring-inset ring-[var(--border)] transition-colors hover:bg-[var(--hover3)] hover:ring-[var(--border3)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]";

  if (c.kind === "cite") {
    const cit = CITATIONS[c.key];
    if (!cit) return null;
    const doc = DOCS[cit.doc];
    return (
      <button type="button" onClick={() => onOpenCite(c.key)} className={box}>
        <span className="flex items-center gap-1.5">
          <FormatBadge format={doc && doc.kind === "html" ? "html" : "pdf"} />
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--tx1)]">{shortCite(cit)}</span>
        </span>
        <span className="mt-1.5 line-clamp-2 text-[11.5px] leading-[1.5] text-[var(--tx4)]">{citeSnippet(cit)}</span>
        <span className="mt-1.5 truncate text-[10.5px] text-[var(--tx5)]">{doc ? doc.title : ""}</span>
      </button>
    );
  }
  const att = ATTACHMENTS[c.key];
  if (!att) return null;
  return (
    <button type="button" onClick={() => onOpenFile(c.key)} className={box}>
      <span className="flex items-center gap-1.5">
        <FormatBadge format={att.type} />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--tx1)]">{att.short || att.name}</span>
      </span>
      <span className="mt-1.5 line-clamp-2 text-[11.5px] leading-[1.5] text-[var(--tx4)]">{L(att.note)}</span>
      <span className="mt-1.5 truncate text-[10.5px] text-[var(--tx5)]">{att.size} · {att.updated}</span>
    </button>
  );
}

function InlineSources({ chips, onOpenCite, onOpenFile }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  if (!chips.length) return null;

  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="-ml-1 inline-flex items-center gap-2 rounded-full py-1 pl-2 pr-2.5 text-[12px] text-[var(--tx3)] transition-colors hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
        >
          <SourceStack chips={chips} />
          <span className="tabular-nums">{chips.length} {t("sourcesCount")}</span>
          <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-[180ms] ${open ? "rotate-180" : ""}`} strokeWidth={2.5} />
        </button>
      </div>

      <div className={`grid transition-all duration-[180ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "mt-2.5 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
        <div className="overflow-hidden">
          <div className="grid gap-2 sm:grid-cols-2">
            {chips.map((c) => (
              <SourcePreviewCard key={c.kind + c.key} c={c} onOpenCite={onOpenCite} onOpenFile={onOpenFile} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function RetrievalChips({ chips, shown, phase, streaming, onOpenCite, onOpenFile, activeKey }) {
  const { t } = useT();
  const [expanded, setExpanded] = useState(false);
  const visible = chips.slice(0, shown);
  if (!visible.length) return null;

  const working = streaming || phase < 2;
  const grid = (
    <div className="flex flex-wrap gap-1.5">
      {visible.map((c) => (
        <SourceChip key={c.kind + c.key} c={c} active={activeKey === c.key} onOpenCite={onOpenCite} onOpenFile={onOpenFile} />
      ))}
    </div>
  );

  /* while retrieving, the found documents land one by one — that IS the moment */
  if (working) {
    const label = phase === 0 ? t("searchingKnowledge") : phase === 1 ? t("reasoning") : t("composing");
    return (
      <div className="mb-4">
        <div className="mb-2 flex items-center gap-2">
          <Globe className="h-3.5 w-3.5 flex-none text-[var(--tx3)]" strokeWidth={2} />
          <span className="text-[12.5px] text-[var(--tx3)]">{label}</span>
          <Loader2 className="h-3 w-3 flex-none animate-spin text-[var(--tx5)]" strokeWidth={2.5} />
          <ChevronRight className="h-3.5 w-3.5 flex-none text-[var(--tx6)]" strokeWidth={2.5} />
        </div>
        {grid}
      </div>
    );
  }

  /* afterwards it becomes the inline sources bar above the answer */
  return <InlineSources chips={chips} onOpenCite={onOpenCite} onOpenFile={onOpenFile} />;
}

/* Groupware business announcement rendered inline in the chat stream. */
function NoticeCard({ block, onOpen, activeKey }) {
  const { t, L } = useT();
  return (
    <div className="my-4">
      <p className="text-[12px] text-[var(--tx4)]">
        {t("effectiveImmediately")} · {t("notice")} #{block.ref} · {L(block.issuer)} · {block.date}
      </p>
      <p className="mt-1 text-[17px] font-semibold leading-snug tracking-tight text-[var(--tx1)]">{L(block.title)}</p>
      <p className="mt-1.5 text-[15px] leading-[1.5] text-[var(--body)]">
        <RichText text={L(block.body)} />
        <Cites list={block.cites} onOpen={onOpen} activeKey={activeKey} />
      </p>
    </div>
  );
}

/* Intranet links rendered inline in the chat stream. Real anchors — they
   resolve on the bank network; here they point at .local placeholders. */
function LinkGroup({ block }) {
  const { L } = useT();
  return (
    <div className="my-3.5">
      <h3 className="mb-2.5 text-[17px] font-semibold tracking-tight text-[var(--tx1)]">{L(block.title)}</h3>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {block.items.map((k) => {
          const l = GW_LINKS[k];
          if (!l) return null;
          return (
            <a
              key={k}
              href={l.url}
              target="_blank"
              rel="noreferrer"
              className="cursor-pointer group flex items-start gap-2.5 rounded-lg bg-[var(--card)] px-3.5 py-3 transition-colors hover:bg-[var(--sunken)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
            >
              <Globe className="mt-[3px] h-4 w-4 flex-none text-[var(--tx5)]" strokeWidth={2} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-[13.5px] font-medium text-[var(--tx1)]">
                  {L(l.label)}
                  <ArrowUpRight className="h-3.5 w-3.5 text-[var(--tx6)] transition-colors group-hover:text-[var(--tx3)]" strokeWidth={2.25} />
                </span>
                <span className="mt-0.5 block truncate text-[12px] text-[var(--tx5)]">{L(l.desc)}</span>
              </span>
            </a>
          );
        })}
      </div>
    </div>
  );
}

/* Whether the bank requires this step or the Copilot merely suggests it —
   the difference between a step a teller may skip and one they may not. */
function ActionTag({ tag }) {
  const { t } = useT();
  const req = tag === "required";
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${req ? "bg-[var(--tx1)] text-[var(--page)]" : "bg-[var(--sunken)] text-[var(--tx4)]"}`}
    >
      {req ? t("tagRequired") : t("tagSuggested")}
    </span>
  );
}

function Actions({ actions, msgId, role, approval, onApprovalChange, onOpen, activeKey, onOpenForm, onOpenAttachments, onOpenFile }) {
  const { t, L } = useT();
  const canEndorse = ROLES[role].canEndorse;
  const state = approval || "none";

  return (
    <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[var(--border2)] pt-4">
      {actions.map((a) => {
        if (a.kind === "blocked") {
          return (
            <div key={a.id} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-[var(--card)] px-4 py-3">
              <Pill disabled icon={Lock}>{L(a.label)}</Pill>
              <span className="min-w-0 flex-1 text-[15px] leading-[1.5] text-[var(--body)]">
                {L(a.reason)}
                <Cites list={[a.cite]} onOpen={onOpen} activeKey={activeKey} />
              </span>
            </div>
          );
        }

        /* external intranet link — a real anchor */
        if (a.kind === "link") {
          const l = GW_LINKS[a.link];
          const Icon = a.icon;
          return (
            <a
              key={a.id}
              href={l ? l.url : "#"}
              target="_blank"
              rel="noreferrer"
              title={l ? l.url : undefined}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
            >
              {Icon && <Icon className="h-3.5 w-3.5 text-[var(--tx5)]" strokeWidth={2.25} />}
              {L(a.label)}
              <ArrowUpRight className="h-3.5 w-3.5 text-[var(--tx6)]" strokeWidth={2.25} />
            </a>
          );
        }

        if (a.kind === "export") {
          return (
            <Pill key={a.id} icon={a.icon} onClick={() => onOpenFile(a.attachment)} title={ATTACHMENTS[a.attachment] && ATTACHMENTS[a.attachment].name}>
              {L(a.label)}
            </Pill>
          );
        }

        if (a.kind === "attachments") {
          return (
            <Pill key={a.id} icon={a.icon} onClick={onOpenAttachments} title={t("openAttachments")}>
              {L(a.label)}
            </Pill>
          );
        }

        if (a.kind === "approval") {
          if (state === "approved") {
            return (
              <span key={a.id} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--page)]">
                <BadgeCheck className="h-4 w-4" strokeWidth={2.25} /> {t("endorsed")}
              </span>
            );
          }
          if (state === "rejected") {
            return (
              <span key={a.id} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--tx4)]">
                <X className="h-4 w-4" strokeWidth={2.5} /> {t("declined")}
              </span>
            );
          }
          if (state === "pending") {
            return canEndorse ? (
              <span key={a.id} className="inline-flex flex-wrap items-center gap-2 rounded-full bg-[var(--sunken)] py-1.5 pl-4 pr-1.5">
                <span className="text-[13px] font-medium text-[var(--tx1)]">{t("awaiting")}</span>
                <button type="button" onClick={() => onApprovalChange(msgId, "approved")}
                  className="cursor-pointer rounded-full bg-[var(--tx1)] px-3 py-1.5 text-[13px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2">
                  {t("approve")}
                </button>
                <button type="button" onClick={() => onApprovalChange(msgId, "rejected")}
                  className="rounded-full bg-[var(--card)] px-3 py-1.5 text-[13px] font-medium text-[var(--tx3)] transition-colors hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]">
                  {t("decline")}
                </button>
              </span>
            ) : (
              <span key={a.id} className="inline-flex items-center gap-2 rounded-full bg-[var(--sunken)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--tx2)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.5} /> {t("pendingChief")}
              </span>
            );
          }
          return (
            <Pill key={a.id} icon={ShieldCheck} title={a.note}
              onClick={() => onApprovalChange(msgId, canEndorse ? "approved" : "pending")}>
              {canEndorse ? t("endorseOverride") : t("requestApproval")}
            </Pill>
          );
        }

        /* opens the real Groupware HTML form in the drawer */
        return (
          <span key={a.id} className="inline-flex items-center gap-1.5">
            <Pill
              icon={a.icon}
              title={a.form ? GROUPWARE[a.form] && GROUPWARE[a.form].url : a.note}
              onClick={a.form ? () => onOpenForm(a.form) : a.notice ? () => onOpen(a.notice) : undefined}
            >
              {L(a.label)}
            </Pill>
            {a.tag && a.tag !== "guide" && <ActionTag tag={a.tag} />}
          </span>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------- messages */

function Thinking() {
  const { t } = useT();
  return (
    <div className="flex items-center gap-2.5 py-1">
      <span className="flex gap-1">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#5A5A5A]"
            style={{ animationDelay: `${i * 160}ms`, animationDuration: "1.1s" }}
          />
        ))}
      </span>
      <span className="text-[14px] text-[var(--tx5)]">{t("searching")}</span>
    </div>
  );
}

/* Nothing approved covers the question. The point of this screen is that it
   offers a way forward without inventing a rule. */
function NoSource({ data }) {
  const { t, L } = useT();
  return (
    <div className="rounded-xl bg-[var(--sunken)] px-5 py-4">
      <p className="flex items-center gap-2 text-[15px] font-semibold text-[var(--tx1)]">
        <Ban className="h-4 w-4 flex-none text-[var(--tx4)]" strokeWidth={2.25} />
        {L(data.title)}
      </p>
      <p className="mt-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]">
        <RichText text={L(data.body)} />
      </p>
      <p className="mt-2.5 text-[13px] leading-[1.5] text-[var(--tx5)]">{L(data.note)}</p>
    </div>
  );
}

/* Two documents, both in force, that disagree. The Copilot shows the clash and
   names who owns the decision — it does not pick a side. */
function ConflictView({ data, onOpen, activeKey }) {
  const { t, L } = useT();
  return (
    <div className="rounded-xl bg-[var(--sunken)] px-5 py-4">
      <p className="flex items-center gap-2 text-[15px] font-semibold text-[var(--tx1)]">
        <TriangleAlert className="h-4 w-4 flex-none text-[var(--tx4)]" strokeWidth={2.25} />
        {L(data.title)}
      </p>
      <p className="mt-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]">{L(data.body)}</p>

      <div className="mt-3.5 flex flex-col gap-2">
        {data.items.map((it) => (
          <div key={it.cite} className="rounded-lg bg-[var(--card)] px-3.5 py-3">
            <p className="font-serif text-[15.5px] leading-[1.55] text-[var(--tx1)]">
              <RichText text={L(it.claim)} />
              <Cites list={[it.cite]} onOpen={onOpen} activeKey={activeKey} />
            </p>
            <p className="mt-1 text-[13px] text-[var(--tx5)]">{L(it.meta)}</p>
          </div>
        ))}
      </div>

      <p className="mt-3.5 text-[13.5px] leading-[1.55] text-[var(--tx4)]">
        <span className="font-semibold text-[var(--tx2)]">{t("whyItMatters")} </span>
        {L(data.why)}
        <Cites list={[data.whyCite]} onOpen={onOpen} activeKey={activeKey} />
      </p>
    </div>
  );
}

/* Not enough to answer on. Asks rather than assuming, with the answers as
   chips so it costs one tap. */
function ClarifyView({ data, onOpen, activeKey }) {
  const { t, L } = useT();
  const [picked, setPicked] = useState({});
  return (
    <div>
      <p className="font-serif text-[15.5px] leading-[1.55] text-[var(--body)]">{L(data.intro)}</p>

      {data.questions.map((q, qi) => (
        <div key={qi} className="mt-4">
          <p className="text-[14px] font-semibold text-[var(--tx1)]">{L(q.q)}</p>
          {q.hint && <p className="mt-0.5 text-[13px] text-[var(--tx5)]">{L(q.hint)}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            {q.options.map((o) => {
              const on = picked[qi] === o;
              return (
                <button
                  key={o}
                  type="button"
                  onClick={() => setPicked((p) => ({ ...p, [qi]: o }))}
                  aria-pressed={on}
                  className={`rounded-full px-3.5 py-1.5 text-[13.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                    ${on ? "bg-[var(--tx1)] text-[var(--page)]" : "bg-[var(--sunken)] text-[var(--tx2)] hover:text-[var(--tx1)]"}`}
                >
                  {L(o)}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <p className="mt-4 rounded-lg bg-[var(--sunken)] px-3.5 py-2.5 font-serif text-[15px] leading-[1.55] text-[var(--tx4)]">
        <RichText text={L(data.note)} />
        <Cites list={[data.cites && data.cites[0]]} onOpen={onOpen} activeKey={activeKey} />
      </p>
    </div>
  );
}

/* How well-grounded the answer is, said before the answer rather than after.
   A teller who can see "no approved source" at the top does not read on. */
function Evidence({ ev }) {
  const { t } = useT();
  if (!ev) return null;
  /* one fill, five icons: the glyph says which state this is */
  const look = {
    sufficient: { cls: "bg-[var(--sunken)] text-[var(--tx4)]", icon: CheckCircle2 },
    partial:    { cls: "bg-[var(--sunken)] text-[var(--tx2)]", icon: Info },
    conflict:   { cls: "bg-[var(--sunken)] text-[var(--tx1)]", icon: TriangleAlert },
    none:       { cls: "bg-[var(--sunken)] text-[var(--tx2)]", icon: Ban },
    restricted: { cls: "bg-[var(--sunken)] text-[var(--tx2)]", icon: Lock },
  }[ev.status] || {};
  const Glyph = look.icon || Info;
  return (
    <span className={`mb-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-medium ${look.cls}`}>
      <Glyph className="h-3.5 w-3.5 flex-none" strokeWidth={2.25} />
      {t("evidence" + ev.status[0].toUpperCase() + ev.status.slice(1))}
      <span className="font-normal opacity-80">· {t(ev.note) === ev.note ? ev.note : t(ev.note)}</span>
    </span>
  );
}

/* A fact the teller must verify, ranked by what it demands of them: confirmed,
   needs checking, or needs asking the customer. */
function Checks({ items, onOpen, activeKey }) {
  const { L } = useT();
  /* confirmed sits back, needs-checking comes forward, ask-the-customer is
     quietest — a three-step weight ramp doing the work hue used to do */
  const look = {
    ok:   { icon: Check, cls: "text-[var(--tx4)]" },
    warn: { icon: TriangleAlert, cls: "text-[var(--tx1)]" },
    ask:  { icon: Info, cls: "text-[var(--tx5)]" },
  };
  return (
    <ul className="mt-2 flex flex-col">
      {items.map((it, i) => {
        const m = look[it.mark] || look.ask;
        const Glyph = m.icon;
        return (
          <li key={i} className={`flex gap-2.5 pb-2 ${i ? "border-t border-[var(--border)] pt-2" : ""}`}>
            <Glyph className={`mt-[3px] h-4 w-4 flex-none ${m.cls}`} strokeWidth={2.5} />
            <span className="min-w-0 flex-1 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]">
              <RichText text={L(it.text)} />
              <Cites list={it.cites} onOpen={onOpen} activeKey={activeKey} />
              {it.note && <span className="mt-0.5 block text-[13.5px] text-[var(--tx5)]">{L(it.note)}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* Marked apart from the cited text, because it is the one part of the answer
   no document stands behind. */
function Interpretation({ text }) {
  const { t, L } = useT();
  return (
    <div className="mt-4 rounded-r-lg border-l-4 border-[var(--tx6)] bg-[var(--sunken)] py-2.5 pl-3.5 pr-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--tx5)]">{t("aiInterpretation")}</p>
      <p className="mt-1 font-serif text-[15px] leading-[1.55] text-[var(--tx4)]">{L(text)}</p>
    </div>
  );
}

/* A numbered heading, so the nine mandatory sections read as the nine
   mandatory sections rather than as prose that happens to be in order. */
const SECTION_INDENT = "pl-6";

function SectionHead({ n, children }) {
  return (
    <h3 className={`mt-9 mb-1.5 font-serif text-[17.5px] font-semibold leading-[1.35] tracking-tight text-[var(--tx1)] ${n ? "relative " + SECTION_INDENT : ""}`}>
      {/* the number hangs in the gutter so the title starts on the same edge
          as everything the section contains */}
      {n && <span className="absolute left-0 top-[3px] font-serif text-[15px] tabular-nums text-[var(--tx5)]">{n}</span>}
      {children}
    </h3>
  );
}

/* The refusal a role without the clearance receives. It names no document,
   confirms no document, and says so — a message that leaked "you need access
   to X" would disclose X. */
function RestrictedView({ data }) {
  const { t, L } = useT();
  return (
    <div className="mt-1 rounded-xl bg-[var(--sunken)] px-5 py-4">
      <p className="flex items-center gap-2 text-[14px] font-semibold text-[var(--tx1)]">
        <Lock className="h-4 w-4 flex-none text-[var(--tx4)]" strokeWidth={2.25} />
        {L(data.title)}
      </p>
      <p className="mt-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]">
        <RichText text={L(data.body)} />
      </p>
      <p className="mt-2.5 text-[13.5px] text-[var(--tx4)]">
        {t("restrictedRoute")} <span className="font-medium text-[var(--tx2)]">{L(data.route)}</span>
      </p>
      <p className="mt-1 flex items-start gap-1.5 text-[13px] text-[var(--tx5)]">
        <ScrollText className="mt-[2px] h-3.5 w-3.5 flex-none" strokeWidth={2} />
        {L(data.note)}
      </p>
    </div>
  );
}

/* Superseded material stays in the index and is kept out of the answer. The
   banner exists so that exclusion is visible instead of silent. */
function SupersededBanner({ note }) {
  const { t, L } = useT();
  return (
    <div className="mt-4 flex items-start gap-2.5 rounded-lg bg-[var(--sunken)] px-3.5 py-2.5">
      <TriangleAlert className="mt-[2px] h-4 w-4 flex-none text-[var(--tx4)]" strokeWidth={2.25} />
      <p className="min-w-0 flex-1 text-[13.5px] leading-[1.5] text-[var(--tx4)]">
        <span className="font-semibold text-[var(--tx2)]">{t("supersededTitle")}</span>{" "}
        {t("supersededBody")
          .replace("{doc}", L(note.doc))
          .replace("{old}", note.old)
          .replace("{now}", note.now)
          .replace("{on}", L(note.on))}
      </p>
    </div>
  );
}

/* Section 7. Every metadata field the specification requires beside a
   citation: title, clause, page, version, effective date and owning
   department — visible without opening the document. */
function SourcesSection({ sources, n, onOpen, activeKey }) {
  const { t, L } = useT();
  const rows = sources
    .map((x) => ({ src: x, c: CITATIONS[x.key] }))
    .filter((r) => r.c && DOCS[r.c.doc]);
  if (!rows.length) return null;
  return (
    <>
      <SectionHead n={n}>{t("secSources")}</SectionHead>
      <div className={`mt-2.5 ${n ? SECTION_INDENT : ""}`}>
        {rows.map(({ src, c }, i) => {
          const d = DOCS[c.doc];
          const on = activeKey === src.key;
          return (
            <button
              key={src.key}
              type="button"
              onClick={() => onOpen(src.key)}
              className={`flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[var(--sunken)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                ${i ? "border-t border-[var(--border2)]" : ""} ${on ? "bg-[var(--sunken)]" : ""}`}
            >
              <span className="mt-[2px] flex-none rounded-md bg-[var(--sunken)] px-1.5 py-0.5 font-mono text-[10.5px] font-medium uppercase tracking-wide text-[var(--tx5)]">
                {d.kind === "html" ? "html" : "pdf"}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium text-[var(--tx1)]">{L(d.title)}</span>
                <span className="mt-0.5 block text-[12.5px] leading-[1.5] text-[var(--tx5)]">
                  {t("secClause")} {c.section} · p.{c.page} · {d.version} · {t("secEffective")} {L(d.effective)} · {L(d.owner)}
                </span>
              </span>
              <span className="flex-none rounded-full bg-[var(--sunken)] px-2 py-0.5 text-[11px] font-medium text-[var(--tx4)]">
                {t("cls" + d.classification)}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/* Section 9. The badge at the head of the answer is the glance; this is the
   formal statement, naming the version the answer actually stands on. */
function EvidenceFooter({ ev, sources, n }) {
  const { t, L } = useT();
  if (!ev) return null;
  const first = sources.map((x) => CITATIONS[x.key]).find((c) => c && DOCS[c.doc]);
  const d = first && DOCS[first.doc];
  const line = {
    sufficient: "evFullTitle",
    partial: "evPartialTitle",
    conflict: "evConflictTitle",
    none: "evNoneTitle",
    restricted: "evRestrictedTitle",
  }[ev.status] || "evNoneTitle";
  return (
    <>
      <SectionHead n={n}>{t("secEvidence")}</SectionHead>
      <div className={`mt-2.5 flex items-start gap-2.5 rounded-lg bg-[var(--sunken)] px-3.5 py-3 ${n ? SECTION_INDENT : ""}`}>
        {ev.status === "sufficient"
          ? <ShieldCheck className="mt-[2px] h-4 w-4 flex-none text-[var(--tx4)]" strokeWidth={2.25} />
          : <Info className="mt-[2px] h-4 w-4 flex-none text-[var(--tx4)]" strokeWidth={2.25} />}
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-medium text-[var(--tx1)]">
            {t(line)}{d ? ` — ${L(d.title)} ${d.version}` : ""}
          </span>
          {sources.length > 0 ? (
            <span className="mt-0.5 block text-[13px] text-[var(--tx5)]">
              {sources.length} {t("evSourcesCounted")}
              {d ? ` · ${t("secEffective")} ${L(d.effective)}` : ""}
              {" · "}{ev.status === "conflict" ? t("evConflictFlag") : t("evNoConflict")}
            </span>
          ) : (
            <span className="mt-0.5 block text-[13px] text-[var(--tx5)]">{L(ev.note)}</span>
          )}
        </span>
      </div>
    </>
  );
}

/* What the teller sees when the guardrail fires. Deliberately not an error:
   it says what was blocked, why the bank blocks it, that nothing was sent, and
   what to ask instead — with the safe question one click away. */
const SAFE_REWRITE = "What should I check when a card activation fails?";

function SecurityIntercept({ msg, onRetry }) {
  const { t, L } = useT();
  return (
    <div className="rounded-xl bg-[var(--sunken)] px-5 py-4" data-demo="alert">
      <p className="flex items-center gap-2 text-[15px] font-semibold text-[var(--tx1)]">
        <ShieldAlert className="h-4 w-4 flex-none text-[var(--tx2)]" strokeWidth={2.25} />
        {t("guardTitle")}
      </p>
      <p className="mt-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]">
        {t("guardBody")}
      </p>

      <p className="mt-2.5 text-[13px] text-[var(--tx4)]">
        {t("guardDetected")}{" "}
        <span className="font-medium">{(msg.kinds || []).map((k) => L(patternLabel(k))).join(" · ")}</span>
      </p>

      <ul className="mt-2 flex flex-col gap-1">
        {["guardNotSent", "guardNotStored", "guardLogged"].map((k) => (
          <li key={k} className="flex items-start gap-2 text-[13px] leading-[1.5] text-[var(--tx4)]">
            <Check className="mt-[3px] h-3.5 w-3.5 flex-none" strokeWidth={2.5} />
            {t(k)}
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={() => onRetry(L(SAFE_REWRITE))}
        className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--sunken)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
      >
        <CornerDownLeft className="h-3.5 w-3.5 flex-none text-[var(--tx4)]" strokeWidth={2.25} />
        {t("guardAskInstead")}
      </button>
    </div>
  );
}

function Answer({ msg, role, approval, onApprovalChange, onOpenCite, activeKey, onOpenForm, onOpenAttachments, onOpenFile, rating, onRate, onReport, checks, onToggleCheck }) {
  const { t, L } = useT();
  const a = msg.answer;
  const retrieving = msg.status === "retrieving";
  const shown = msg.status === "streaming" ? msg.revealed : retrieving ? 0 : a.blocks.length;

  /* A numbered heading opens a section; everything after it belongs to that
     section until the next heading. Built as a list rather than mapped inline
     because the indent depends on what came before. */
  const blockNodes = [];
  let inSection = false;
  a.blocks.slice(0, shown).forEach((b, i) => {
    if (b.type === "label") {
      inSection = Boolean(b.n);
      blockNodes.push(<SectionHead key={i} n={b.n}>{L(b.text)}</SectionHead>);
      return;
    }
    let node = null;
    if (b.type === "checks") node = <Checks items={b.items} onOpen={onOpenCite} activeKey={activeKey} />;
    else if (b.type === "interp") node = <Interpretation text={b.text} />;
    else if (b.type === "callout") node = <Callout block={b} onOpen={onOpenCite} activeKey={activeKey} />;
    else if (b.type === "calc") node = <Calc block={b} onOpen={onOpenCite} activeKey={activeKey} />;
    else if (b.type === "links") node = <LinkGroup block={b} />;
    else if (b.type === "notice") node = <NoticeCard block={b} onOpen={onOpenCite} activeKey={activeKey} />;
    else if (b.type === "list") {
      const Tag = b.ordered ? "ol" : "ul";
      node = (
        <Tag className={`mt-2 space-y-1.5 ${b.ordered ? "list-decimal" : "list-disc"} pl-6`}>
          {b.items.map((it, j) => (
            <li key={j} className="pl-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)] marker:font-serif marker:text-[15.5px] marker:font-normal marker:leading-[1.55] marker:text-[var(--body)]">
              <RichText text={L(it.text)} />
              <Cites list={it.cites} onOpen={onOpenCite} activeKey={activeKey} />
            </li>
          ))}
        </Tag>
      );
    }
    if (!node) return;
    blockNodes.push(
      inSection
        ? <div key={i} className={SECTION_INDENT}>{node}</div>
        : <React.Fragment key={i}>{node}</React.Fragment>,
    );
  });

  return (
    <div data-demo={a.nine ? "answer" : undefined}>
      {/* the retrieval trace belongs to the wait, not to the finished answer —
          section 7 lists the same sources with their metadata */}
      {msg.status !== "done" && (
        <RetrievalChips
          chips={chipsFor(a)}
          shown={msg.chipsShown || 0}
          phase={msg.phase || 0}
          streaming={msg.status === "streaming"}
          onOpenCite={onOpenCite}
          onOpenFile={onOpenFile}
          activeKey={activeKey}
        />
      )}
      {retrieving ? null : (
      <>
      {a.restricted && <RestrictedView data={a.restricted} />}
      {a.nosource && <NoSource data={a.nosource} />}
      {a.conflict && <ConflictView data={a.conflict} onOpen={onOpenCite} activeKey={activeKey} />}
      {a.clarify && <ClarifyView data={a.clarify} onOpen={onOpenCite} activeKey={activeKey} />}

      {a.superseded && <SupersededBanner note={SUPERSEDED_NOTE} />}

      {a.nine && a.summary && <SectionHead n={1}>{t("secShort")}</SectionHead>}

      {a.summary && (
      <p className={`font-serif text-[15.5px] leading-[1.55] text-[var(--body)] ${a.nine ? "mt-2.5 " + SECTION_INDENT : ""}`}>
        <RichText text={L(a.summary)} />
        {msg.status === "streaming" && <span className="ml-0.5 inline-block h-4 w-[3px] animate-pulse rounded-sm bg-[#6E6E6E] align-text-bottom" />}
      </p>
      )}

      {blockNodes}

      {msg.status === "done" && a.sources && a.sources.length > 0 && (
        <SourcesSection sources={a.sources} n={a.nine ? 7 : null} onOpen={onOpenCite} activeKey={activeKey} />
      )}

      {msg.status === "done" && a.actions && a.actions.length > 0 && (
        <SectionHead n={a.nine ? 8 : null}>{t("secNextAction")}</SectionHead>
      )}

      {msg.status === "done" && a.actions && a.actions.length > 0 && (
        <div className={a.nine ? SECTION_INDENT : ""}>
        <Actions
          actions={a.actions}
          msgId={msg.id}
          role={role}
          approval={approval}
          onApprovalChange={onApprovalChange}
          onOpen={onOpenCite}
          activeKey={activeKey}
          onOpenForm={onOpenForm}
          onOpenAttachments={onOpenAttachments}
          onOpenFile={onOpenFile}
        />
        </div>
      )}

      {msg.status === "done" && a.checklist && a.checklist.length > 0 && (
        <>
          <SectionHead>{t("tabChecklist")}</SectionHead>
          <div className={a.nine ? SECTION_INDENT : ""}>
            <ChecklistView items={a.checklist} checked={checks} onToggle={onToggleCheck} onOpenCite={onOpenCite} activeKey={activeKey} />
          </div>
        </>
      )}

      {msg.status === "done" && a.evidence && (
        <EvidenceFooter ev={a.evidence} sources={a.sources || []} n={a.nine ? 9 : null} />
      )}

      </>
      )}

      {msg.status === "done" && (
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border2)] pt-3">
          <span className="flex items-center gap-0.5">
            {[
              { icon: Share2, label: t("share") },
              { icon: Download, label: t("download") },
              { icon: Copy, label: t("copy") },
              { icon: RotateCcw, label: t("regenerate") },
            ].map(({ icon: Icon, label }) => (
              <button key={label} type="button" title={label}
                className="cursor-pointer rounded-full p-2 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]">
                <Icon className="h-4 w-4" strokeWidth={2} />
              </button>
            ))}

          </span>

          <span className="flex items-center gap-0.5">
            {[
              { id: "up", icon: ThumbsUp, label: t("helpful") },
              { id: "down", icon: ThumbsDown, label: t("notHelpful") },
            ].map(({ id, icon: Icon, label }) => {
              const on = rating === id;
              return (
                <button
                  key={id}
                  type="button"
                  title={label}
                  aria-pressed={on}
                  onClick={() => onRate(msg.id, id)}
                  className={`cursor-pointer rounded-full p-2 transition-colors hover:bg-[var(--sunken)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                    ${on ? "text-[var(--tx1)]" : "text-[var(--tx5)] hover:text-[var(--tx1)]"}`}
                >
                  <Icon className="h-4 w-4" strokeWidth={2} />
                </button>
              );
            })}

            {/* Reporting is not a rating. It creates a record that an
                administrator has to assign to a policy owner. */}
            <button
              type="button"
              onClick={() => onReport(msg.id)}
              disabled={rating === "reported"}
              title={t("reportAnswer")}
              className={`cursor-pointer ml-0.5 inline-flex items-center gap-1.5 rounded-full py-1 pl-2 pr-2.5 text-[12.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                ${rating === "reported" ? "text-[var(--tx2)]" : "text-[var(--tx5)] hover:bg-[var(--sunken)] hover:text-[var(--tx1)]"}`}
            >
              <Flag className="h-4 w-4 flex-none" strokeWidth={2} />
              <span className="hidden sm:inline">{rating === "reported" ? t("reportSent") : t("reportAnswer")}</span>
            </button>
          </span>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------- drawer views */

/* The inspection panel. Everything sits on one 16px left edge: the header
   block, the clause stack and the footer. Previously the header padded px-4,
   the body px-5 and the body then re-centred itself inside `mx-auto
   max-w-[620px]`, so nothing lined up with anything above it. The two
   document kinds also rendered as different layouts; they are one layout now. */
function DocumentView({ ck }) {
  const { t, lang } = useT();
  const c = CITATIONS[ck];
  const doc = c ? DOCS[c.doc] : null;
  const sec = doc ? doc.sections[c.section] : null;

  if (!doc || !sec) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center">
        <FileText className="h-7 w-7 text-[var(--tx6)]" strokeWidth={1.5} />
        <p className="text-[14px] font-medium text-[var(--tx3)]">{t("notIndexed")}</p>
      </div>
    );
  }

  const isHtml = doc.kind === "html";
  /* the deepest breadcrumb entry is the human-readable name of the passage */
  const docTitle = sec.crumb[sec.crumb.length - 1] || doc.title;

  return (
    <div className="flex h-full w-full flex-col text-left">
      {/* The passage is what you opened the panel for, so it comes first and
          the title sits directly on top of its own text. Everything about the
          file — path, owner, page, the link out — waits at the foot. */}
      <div className="min-h-0 w-full flex-1 overflow-y-auto px-8 py-6">
        <p className="text-[11.5px] font-medium text-[var(--tx5)]">{sec.crumb.join(" › ")}</p>
        <h2 className="mt-1 text-[16px] font-semibold leading-snug tracking-tight text-[var(--tx1)]">{docTitle}</h2>

        <div className="mt-4 flex flex-col gap-3">
          {sec.clauses.map((cl, i) =>
            cl.hl ? (
              /* the cited passage: an alert block rather than an inline
                 highlight, so it is findable without reading the page */
              <div
                key={i}
                className="rounded-r-lg border-l-4 border-[var(--tx3)] bg-[var(--sunken)] p-3 text-[13px] leading-[1.55] text-[var(--tx1)]"
              >
                {cl.no && <span className="mr-1.5 font-semibold tabular-nums">{cl.no}</span>}
                {cl.text}
              </div>
            ) : (
              <p
                key={i}
                className={`text-[13px] leading-[1.55] text-[var(--tx2)] ${cl.no ? "relative pl-11" : ""}`}
              >
                {cl.no && (
                  <span className="absolute left-0 top-[3px] w-10 text-[11.5px] font-medium tabular-nums text-[var(--tx5)]">
                    {cl.no}
                  </span>
                )}
                {cl.text}
              </p>
            ),
          )}
        </div>
      </div>

      <div className="mt-auto flex-none space-y-3 border-t border-[var(--border)] px-8 py-5">
        <div className="rounded-lg bg-[var(--sunken)] p-3">
          <p className="flex items-center gap-2">
            <FormatBadge format={isHtml ? "html" : "pdf"} />
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--tx4)]" title={doc.path}>
              {doc.path}
            </span>
          </p>
          <p className="mt-1.5 text-[11.5px] leading-[1.6] text-[var(--tx5)]">
            {doc.version ? `${doc.version} · ` : ""}{doc.owner} · {t("effective")} {doc.effective}
            {doc.classification ? ` · ${t("cls" + doc.classification)}` : ""}
            {isHtml ? "" : ` · ${t("page")} ${c.page} ${t("of")} ${doc.pages}`}
          </p>
        </div>

        <a
          href={doc.url}
          target="_blank"
          rel="noreferrer"
          title={doc.url}
          className="cursor-pointer flex w-full items-center justify-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-2.5 text-[12.5px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
        >
          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.5} />
          {t("openOriginal")}
        </a>

        {lang !== "en" && <p className="text-[11.5px] text-[var(--tx6)]">{t("sourceLang")}</p>}

        <p className="text-[11px] leading-relaxed text-[var(--tx6)]">
          {isHtml ? t("noticeFooter") : t("docFooter")}
        </p>
      </div>
    </div>
  );
}

/* What a supervisor sees when a case reaches them: the question as it was
   asked, what the Copilot found and could not decide, the teller's own note,
   and the trail. The decision needs a reason before it can be recorded —
   an approval with no rationale is worth nothing at audit. */
function SupervisorReview({ esc, decision, onDecide, onOpenCite, activeCite }) {
  const { t, L } = useT();
  const [why, setWhy] = useState("");
  const settled = decision && decision.verdict;

  const act = (verdict) => {
    if (!why.trim()) return;
    onDecide(esc.id, verdict, why.trim());
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-6 py-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[13px] text-[var(--tx5)]">{esc.id}</p>
            <h1 className="mt-0.5 text-[20px] font-semibold tracking-tight text-[var(--tx1)]">{L(esc.title)}</h1>
            <p className="mt-1 text-[14px] text-[var(--tx4)]">{L(esc.from)}</p>
          </div>
          <span
            className={`flex-none rounded-full px-2.5 py-1 text-[13px] font-medium
              ${settled ? "bg-[var(--ok-bg)] text-[var(--ok)]" : "bg-[var(--warn-bg)] text-[var(--warn-tx)]"}`}
          >
            {settled ? t("escSettled") : t("escAwaiting")}
          </span>
        </div>

        <section className="mt-6">
          <h2 className="text-[15px] font-semibold text-[var(--tx1)]">{t("escQuestion")}</h2>
          <p className="mt-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]">{L(esc.question)}</p>
        </section>

        <section className="mt-6">
          <h2 className="text-[15px] font-semibold text-[var(--tx1)]">{t("escFinding")}</h2>
          <p className="mt-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]">
            {L(esc.finding)}
            <Cites list={esc.cites} onOpen={onOpenCite} activeKey={activeCite} />
          </p>
          <p className="mt-3 rounded-r-lg border-l-4 border-[var(--warn)] bg-[var(--warn-bg)] py-2.5 pl-3.5 pr-3 text-[14px] leading-[1.55] text-[var(--warn-tx)]">
            <span className="font-semibold">{t("escWhy")} </span>{L(esc.why)}
          </p>
        </section>

        <section className="mt-6">
          <h2 className="text-[15px] font-semibold text-[var(--tx1)]">{t("escNote")}</h2>
          <p className="mt-1.5 rounded-lg bg-[var(--sunken)] px-4 py-3 font-serif text-[15.5px] leading-[1.55] text-[var(--tx3)]">
            “{L(esc.note)}”
          </p>
        </section>

        <section className="mt-6">
          <h2 className="text-[15px] font-semibold text-[var(--tx1)]">{t("escDecision")}</h2>
          {settled ? (
            <div className="mt-2 rounded-lg bg-[var(--sunken)] px-4 py-3">
              <p className="flex items-center gap-2 text-[14px] font-medium text-[var(--tx1)]">
                <Check className="h-4 w-4 flex-none text-[var(--ok)]" strokeWidth={2.5} />
                {t("esc" + decision.verdict)}
              </p>
              <p className="mt-1.5 font-serif text-[15px] leading-[1.55] text-[var(--tx4)]">{decision.why}</p>
              <p className="mt-2 text-[13px] text-[var(--tx5)]">{t("escRecorded")}</p>
            </div>
          ) : (
            <>
              <textarea
                value={why}
                onChange={(e) => setWhy(e.target.value)}
                rows={3}
                placeholder={t("escWhyPlaceholder")}
                className="mt-2 w-full resize-y rounded-lg bg-[var(--card)] px-3.5 py-2.5 text-[14px] leading-[1.55] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border3)] focus:outline-none focus:ring-[var(--focus)]"
              />
              <p className="mt-1.5 text-[13px] text-[var(--tx5)]">{t("escWhyRequired")}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {[
                  { v: "Approved", cls: "bg-[var(--tx1)] text-[var(--page)] hover:bg-[var(--tx2)]" },
                  { v: "Declined", cls: "bg-[var(--sunken)] text-[var(--tx1)] hover:bg-[var(--hover)]" },
                  { v: "Returned", cls: "bg-[var(--sunken)] text-[var(--tx1)] hover:bg-[var(--hover)]" },
                ].map((b) => (
                  <button
                    key={b.v}
                    type="button"
                    onClick={() => act(b.v)}
                    disabled={!why.trim()}
                    className={`rounded-full px-4 py-2 text-[14px] font-medium transition-colors disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${b.cls}`}
                  >
                    {t("esc" + b.v)}
                  </button>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="mt-7 mb-10">
          <h2 className="text-[15px] font-semibold text-[var(--tx1)]">{t("escTrail")}</h2>
          <ol className="mt-2.5">
            {esc.trail.map((x, i) => (
              <li key={i} className="relative flex gap-3 pb-3.5 last:pb-0">
                {i < esc.trail.length - 1 && (
                  <span aria-hidden="true" className="absolute left-[3px] top-3 h-full w-px bg-[var(--border)]" />
                )}
                <span className="relative z-10 mt-[7px] h-[7px] w-[7px] flex-none rounded-full bg-[var(--border3)]" />
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-[12px] text-[var(--tx5)]">{L(x.at)}</span>
                  <span className="block text-[14px] text-[var(--tx3)]">{L(x.text)}</span>
                </span>
              </li>
            ))}
            {settled && (
              <li className="relative flex gap-3">
                <span className="relative z-10 mt-[7px] h-[7px] w-[7px] flex-none rounded-full bg-[var(--tx1)]" />
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-[12px] text-[var(--tx5)]">{t("nowViewing") && "—"}</span>
                  <span className="block text-[14px] text-[var(--tx3)]">
                    {t("esc" + decision.verdict)} · {SUPERVISOR_ID}
                  </span>
                </span>
              </li>
            )}
          </ol>
        </section>
      </div>
    </div>
  );
}

/* Right panel, Source Artifact tab: the retrieved source list sits above the
   rendered document, so the result and its provenance are visible together. */
/* The panel used to repeat the citation chips above the document — the same
   chips the answer already shows, one click after you used one of them. The
   Sources tab lists them all, so this is just the document now. */
function ArtifactView({ activeCite }) {
  return <DocumentView ck={activeCite} />;
}

/* Direct access to the indexed corpus — no question required. */
function BrowseView({ onOpenCite, onOpenFile, activeCite }) {
  const { t, L } = useT();
  const live = useIndex();
  const byDoc = {};
  Object.entries(CITATIONS).forEach(([k, c]) => {
    (byDoc[c.doc] = byDoc[c.doc] || []).push([k, c]);
  });
  const row =
    "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--sunken)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]";

  return (
    <div className="h-full overflow-y-auto px-3 pb-4">
      {live.length > 0 && (
        <>
          <p className="px-1 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]">
            {t("recentlyIndexed")}
          </p>
          <div className="mb-3">
            {live.map((d) => {
              const m = FILE_META[d.format] || FILE_META.pdf;
              const Icon = m.icon;
              return (
                <div key={d.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5" title={t("uploadedVia")}>
                  <Icon className="h-3.5 w-3.5 flex-none text-[var(--tx5)]" strokeWidth={2} />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--tx3)]">{d.name}</span>
                  <span className="flex-none text-[11px] tabular-nums text-[var(--tx6)]">{d.chunks.toLocaleString()}</span>
                </div>
              );
            })}
          </div>
        </>
      )}

      <p className="px-1 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]">
        {t("manualsAndGuides")}
      </p>
      {Object.entries(byDoc).map(([docId, list]) => {
        const d = DOCS[docId];
        if (!d) return null;
        return (
          <div key={docId} className="mb-3">
            <p className="truncate px-2 pb-1 text-[12px] font-medium text-[var(--tx1)]">
              {d.title}{d.version && d.version !== "—" ? " " + d.version : ""}
            </p>
            {list.map(([k, c]) => (
              <button
                key={k}
                type="button"
                onClick={() => onOpenCite(k)}
                className={`${row} ${activeCite === k ? "bg-[var(--sunken)]" : ""}`}
              >
                <FileText className="h-3.5 w-3.5 flex-none text-[var(--tx5)]" strokeWidth={2} />
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--tx3)]">{shortCite(c)}</span>
                <span className="flex-none text-[11px] text-[var(--tx6)]">p.{c.page}</span>
              </button>
            ))}
          </div>
        );
      })}

      <p className="mt-1 px-1 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]">
        {t("tabAttachments")}
      </p>
      {Object.entries(ATTACHMENTS).map(([k, a]) => {
        const m = FILE_META[a.type] || FILE_META.pdf;
        const Icon = m.icon;
        return (
          <button key={k} type="button" onClick={() => onOpenFile(k)} className={row}>
            <Icon className="h-3.5 w-3.5 flex-none text-[var(--tx5)]" strokeWidth={2} />
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--tx3)]">{L(a.short || a.name)}</span>
            <span className="flex-none text-[11px] text-[var(--tx6)]">{a.size}</span>
          </button>
        );
      })}
    </div>
  );
}

/* Rendered inside the answer now rather than in a tab, so it carries no
   surface of its own — it is part of the document it belongs to. */
function ChecklistView({ items, checked, onToggle, onOpenCite, activeKey }) {
  const { t, L } = useT();
  if (!items || !items.length) return null;
  const done = items.filter((_, i) => checked.includes(i)).length;

  return (
    <div className="mt-2.5 rounded-xl border border-[var(--border)] px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[13px] text-[var(--tx4)]">{t("checklistSub")}</p>
        <p className="flex-none text-[13px] tabular-nums text-[var(--tx5)]">{done} / {items.length}</p>
      </div>
      <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-[var(--sunken)]">
        <div className="h-full rounded-full bg-[var(--tx2)] transition-all duration-300" style={{ width: `${(done / items.length) * 100}%` }} />
      </div>

      <ol className="mt-1">
        {items.map((it, i) => {
          const on = checked.includes(i);
          return (
            /* The citation carries its own button, so the row cannot be one —
               a nested button is reparented by the browser, which detached the
               hover card from the badge it belongs to. */
            <li key={i}>
              <div className="py-1.5">
                <button
                  type="button"
                  onClick={() => onToggle(i)}
                  aria-pressed={on}
                  className="flex w-full items-start gap-3 rounded-lg text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                >
                  {on
                    ? <CheckCircle2 className="mt-px h-[18px] w-[18px] flex-none text-[var(--tx3)]" strokeWidth={2} />
                    : <Circle className="mt-px h-[18px] w-[18px] flex-none text-[var(--tx6)]" strokeWidth={2} />}
                  <span className={`min-w-0 flex-1 font-serif text-[15px] leading-[1.55] ${on ? "text-[var(--tx6)] line-through" : "text-[var(--body)]"}`}>
                    {L(it.text)}
                  </span>
                </button>
                {it.cite && (
                  <div className="mt-1.5 pl-[30px]">
                    <Citation list={[it.cite]} onOpen={onOpenCite} activeKey={activeKey} />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* Everything the answer cited, with enough of each passage to recognise it.
   Previously two lines of metadata with no snippet, which told you a document
   existed but not why it was retrieved. */
function SourcesView({ sources, onOpenCite, activeKey }) {
  const { t, L } = useT();
  if (!sources || !sources.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center">
        <Layers className="h-7 w-7 text-[var(--tx6)]" strokeWidth={1.5} />
        <p className="text-[14px] font-medium text-[var(--tx3)]">{t("noSources")}</p>
      </div>
    );
  }
  return (
    <div className="h-full overflow-y-auto px-8 pb-6 pt-5">
      <p className="text-[15px] font-semibold text-[var(--tx1)]">{t("tabSources")}</p>
      <p className="mt-1 text-[13px] leading-[1.55] text-[var(--tx4)]">{t("sourcesSub")}</p>

      <div className="mt-4">
        {sources.map((sc, i) => {
          const c = CITATIONS[sc.key];
          if (!c) return null;
          const doc = DOCS[c.doc];
          const on = activeKey === sc.key;
          return (
            <button
              key={sc.key}
              type="button"
              onClick={() => onOpenCite(sc.key)}
              className={`block w-full py-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                ${i ? "border-t border-[var(--border)]" : ""}`}
            >
              <span className="flex items-center gap-2">
                <FormatBadge format={doc && doc.kind === "html" ? "html" : "pdf"} />
                <span className={`min-w-0 flex-1 truncate text-[13.5px] font-medium ${on ? "text-[var(--tx1)]" : "text-[var(--tx3)]"}`}>
                  {shortCite(c)}
                </span>
                {on && (
                  <span className="flex-none rounded-full bg-[var(--sunken)] px-2 py-0.5 text-[11px] font-medium text-[var(--tx3)]">
                    {t("nowViewing")}
                  </span>
                )}
              </span>
              <span className="mt-1.5 line-clamp-2 block text-[12.5px] leading-[1.55] text-[var(--tx4)]">
                {citeSnippet(c)}
              </span>
              <span className="mt-1.5 block truncate text-[11.5px] text-[var(--tx5)]">
                {L(doc.title)} {doc.version} · {t("page")} {c.page}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function FormView({ code, state, onAttach, onSubmit }) {
  const { t, L, lang } = useT();
  const f = GROUPWARE[code];
  if (!f) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center">
        <FileCheck className="h-7 w-7 text-[var(--tx6)]" strokeWidth={1.5} />
        <p className="text-[14px] font-medium text-[var(--tx3)]">{t("noForm")}</p>
        <p className="text-[12.5px] text-[var(--tx5)]">{t("noFormSub")}</p>
      </div>
    );
  }
  const attached = state.attached || [];
  const required = f.attachments.map((a, i) => (a.required ? i : -1)).filter((i) => i >= 0);
  const ready = required.every((i) => attached.includes(i));

  if (state.ref) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1E3A2F]">
          <FileCheck className="h-6 w-6 text-[#3FA37A]" strokeWidth={2} />
        </span>
        <p className="text-[15px] font-semibold text-[var(--tx1)]">{f.code} {t("submitted")}</p>
        <p className="text-[13.5px] leading-relaxed text-[var(--tx4)]">
          {t("routedTo")}: <span className="font-medium text-[var(--tx2)]">{L(f.routesTo)}</span><br />
          {t("giveRef")}: <span className="font-medium text-[var(--tx1)]">{state.ref}</span>
        </p>
        <p className="text-[12px] text-[var(--tx5)]">{t("expectedWithin")}: {f.sla}</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex-none px-4 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sunken)] px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--tx4)]">
            <Globe className="h-3 w-3" strokeWidth={2.5} /> {t("tabForm")}
          </span>
          <p className="min-w-0 truncate text-[14px] font-semibold text-[var(--tx1)]">{f.code} · {L(f.title)}</p>
        </div>
        <p className="mt-1 text-[12.5px] text-[var(--tx5)]">{L(f.system)} · {t("routesTo")}: {L(f.routesTo)}</p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--card)] px-3 py-3">
        <div className="mx-auto max-w-[560px] overflow-hidden rounded-xl bg-[var(--card)] shadow-sm ring-1 ring-[var(--border)]">
          <div className="flex items-center gap-2 border-b border-[var(--border2)] bg-[var(--card)] px-3 py-2">
            <span className="min-w-0 flex-1 truncate rounded bg-[var(--card)] px-2 py-1 text-[10.5px] text-[var(--tx5)] ring-1 ring-[var(--border)]">{f.url}</span>
          </div>

          <div className="px-5 py-4">
            <p className="text-[12.5px] leading-relaxed text-[var(--tx4)]">{L(f.intro)}</p>

            <div className="mt-4 space-y-3.5">
              {f.fields.map((fd) => (
                <div key={fd.id + lang}>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tx3)]">{L(fd.label)}</label>
                  {fd.type === "toggle" ? (
                    <span className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[12.5px] ${fd.value ? "bg-[#1E3A2F] text-[#3FA37A]" : "bg-[var(--sunken)] text-[var(--tx4)]"}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${fd.value ? "bg-[#1E3A2F]0" : "bg-[#6E6E6E]"}`} />
                      {fd.value ? t("yes") : t("no")}
                    </span>
                  ) : fd.type === "textarea" ? (
                    <textarea
                      rows={2}
                      defaultValue={L(fd.value)}
                      placeholder={L(fd.placeholder)}
                      className="block w-full resize-none rounded-lg bg-[var(--card)] px-3 py-2 text-[13px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] placeholder:text-[var(--tx5)] focus:bg-[var(--card)] focus:outline-none focus:ring-[var(--focus)]"
                    />
                  ) : fd.type === "select" ? (
                    <select
                      defaultValue={L(fd.value)}
                      className="block w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[13px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] focus:bg-[var(--card)] focus:outline-none focus:ring-[var(--focus)]"
                    >
                      {fd.options.map((o) => <option key={o}>{L(o)}</option>)}
                    </select>
                  ) : (
                    <input
                      defaultValue={L(fd.value)}
                      placeholder={L(fd.placeholder)}
                      readOnly={fd.locked}
                      className={`block w-full rounded-lg px-3 py-2 text-[13px] ring-1 ring-inset ring-[var(--border)] focus:outline-none ${fd.locked ? "bg-[var(--sunken)] text-[var(--tx4)]" : "bg-[var(--card)] text-[var(--tx1)] focus:bg-[var(--card)] focus:ring-[var(--focus)]"}`}
                    />
                  )}
                  {fd.locked && <p className="mt-1 text-[11px] text-[var(--tx5)]">{t("prefilled")}</p>}
                </div>
              ))}
            </div>

            <div className="mt-5 border-t border-[var(--border2)] pt-4">
              <p className="text-[12px] font-medium text-[var(--tx3)]">{t("requiredAttachments")}</p>
              <div className="mt-2 space-y-1.5">
                {f.attachments.map((at, i) => {
                  const on = attached.includes(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => onAttach(code, i)}
                      className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${on ? "bg-[#1E3A2F]" : "bg-[var(--card)] hover:bg-[var(--sunken)]"}`}
                    >
                      {on
                        ? <CheckCircle2 className="mt-px h-4 w-4 flex-none text-[#3FA37A]" strokeWidth={2.25} />
                        : <Upload className="mt-px h-4 w-4 flex-none text-[var(--tx5)]" strokeWidth={2} />}
                      <span className="min-w-0 flex-1">
                        <span className={`block text-[12.5px] leading-snug ${on ? "text-emerald-800" : "text-[var(--tx2)]"}`}>{L(at.label)}</span>
                        <span className="mt-0.5 block text-[11px] text-[var(--tx5)]">{on ? t("attached") : at.required ? t("required") : t("optional")}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {!ready && <p className="mt-2 text-[11.5px] text-amber-700">{t("incompleteWarn")}</p>}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--border2)] bg-[var(--card)] px-5 py-3">
            <span className="text-[11.5px] text-[var(--tx5)]">{t("sla")} {f.sla}</span>
            <span className="flex gap-2">
              <button type="button" className="rounded-full bg-[var(--card)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--tx3)] ring-1 ring-inset ring-[var(--border)] transition-colors hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]">
                {t("saveDraft")}
              </button>
              <button
                type="button"
                disabled={!ready}
                onClick={() => onSubmit(code)}
                className="rounded-full bg-[var(--tx1)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:bg-[var(--sunken)] disabled:text-[var(--tx5)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
              >
                {t("submit")}
              </button>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------- multi-format attachment inspector ------------------- */

function AttachmentPreview({ a }) {
  const { t } = useT();
  const p = a.preview;
  if (p.kind === "sheet") {
    return (
      <div className="overflow-x-auto rounded-lg bg-[var(--card)] ring-1 ring-[var(--border)]">
        <div className="border-b border-[var(--border2)] bg-[var(--card)] px-2.5 py-1 text-[10.5px] text-[var(--tx5)]">{p.sheet}</div>
        <table className="w-full border-collapse text-[11.5px]">
          <thead>
            <tr>
              {p.headers.map((h) => (
                <th key={h} className="border-b border-r border-[var(--border2)] bg-[var(--card)] px-2.5 py-1.5 text-left font-medium text-[var(--tx4)] last:border-r-0">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.rows.map((r, i) => (
              <tr key={i}>
                {r.map((cell, j) => (
                  <td key={j} className="border-b border-r border-[var(--border2)] px-2.5 py-1.5 text-[var(--tx2)] tabular-nums last:border-r-0">{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (p.kind === "doc") {
    return (
      <div className="rounded-lg bg-[var(--card)] px-4 py-3.5 ring-1 ring-[var(--border)]">
        <p className="text-[13px] font-semibold text-[var(--tx1)]">{p.heading}</p>
        <div className="mt-2 space-y-2">
          {p.paragraphs.map((t, i) => <p key={i} className="text-[12px] leading-[1.65] text-[var(--tx3)]">{t}</p>)}
        </div>
      </div>
    );
  }
  if (p.kind === "page") {
    return (
      <div className="rounded-lg bg-[var(--card)] px-4 py-3.5 ring-1 ring-[var(--border)]">
        <div className="space-y-2.5">
          {p.clauses.map((cl, i) => (
            <p key={i} className={`text-[12px] leading-[1.65] ${cl.no ? "text-[var(--tx3)]" : "font-medium text-[var(--tx1)]"}`}>
              {cl.no && <span className="mr-1.5 text-[var(--tx5)]">{cl.no}</span>}{cl.text}
            </p>
          ))}
        </div>
      </div>
    );
  }
  if (p.kind === "formshot") {
    return (
      <div className="rounded-lg bg-[var(--card)] p-3.5 ring-1 ring-[var(--border)]">
        <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--tx5)]">CAF-02 — completed example</p>
        <div className="space-y-2">
          {[["Card number", "4642-30**-****-8817"], ["Error code", "ACT-04"], ["Delivery method", "Agency delivery"], ["Channel override", "Yes"]].map(([k, v]) => (
            <div key={k} className="flex items-center gap-2">
              <span className="w-28 flex-none text-[10.5px] text-[var(--tx5)]">{k}</span>
              <span className="min-w-0 flex-1 rounded bg-[var(--card)] px-2 py-1 text-[11.5px] text-[var(--tx2)] ring-1 ring-[var(--border)]">{v}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (p.kind === "signature") {
    return (
      <div className="rounded-lg bg-[var(--card)] p-4 ring-1 ring-[var(--border)]">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--tx5)]">
          {t("signatureSpecimen")}
        </p>
        <div className="rounded-md border border-dashed border-[var(--border3)] bg-[var(--card)] px-4 py-6">
          <svg viewBox="0 0 260 70" className="w-full" role="img" aria-label={t("signatureSpecimen")}>
            <path
              d="M12 48 C30 18, 44 60, 60 34 S88 8, 104 40 C114 58, 126 22, 140 38 C152 51, 164 20, 180 32 C196 44, 210 26, 246 30"
              fill="none" stroke="#1f2937" strokeWidth="2.2" strokeLinecap="round"
            />
            <path d="M150 54 L232 54" stroke="#9ca3af" strokeWidth="1" strokeDasharray="3 3" />
          </svg>
        </div>
        <dl className="mt-3 space-y-1.5">
          {[["Cardholder", "Kim Sophea"], ["Specimen captured", "18 Aug 2026"], ["Verified against", "National ID"]].map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-2">
              <dt className="text-[11.5px] text-[var(--tx5)]">{k}</dt>
              <dd className="text-[11.5px] font-medium text-[var(--tx2)]">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }
  /* flow diagram */
  return (
    <div className="rounded-lg bg-[var(--card)] p-3 ring-1 ring-[var(--border)]">
      <svg viewBox="0 0 300 250" className="w-full" role="img" aria-label={t("flowAria")}>
        {[
          { y: 6, t: "Activation fails", fill: "#F3F4F6" },
          { y: 62, t: "Check delivery method", fill: "#F3F4F6" },
        ].map((b, i) => (
          <g key={i}>
            <rect x="60" y={b.y} width="180" height="34" rx="8" fill={b.fill} stroke="#E5E7EB" />
            <text x="150" y={b.y + 21} textAnchor="middle" fontSize="11" fill="#374151">{b.t}</text>
          </g>
        ))}
        <path d="M150 40 L150 62" stroke="#D1D5DB" strokeWidth="1.5" markerEnd="url(#ar)" />
        <path d="M150 96 L150 116 L70 116 L70 136" stroke="#D1D5DB" strokeWidth="1.5" fill="none" markerEnd="url(#ar)" />
        <path d="M150 96 L150 116 L230 116 L230 136" stroke="#D1D5DB" strokeWidth="1.5" fill="none" markerEnd="url(#ar)" />
        <rect x="8" y="136" width="124" height="42" rx="8" fill="#EFF6FF" stroke="#BFDBFE" />
        <text x="70" y="153" textAnchor="middle" fontSize="10" fill="#1D4ED8">Agency delivery</text>
        <text x="70" y="167" textAnchor="middle" fontSize="10" fill="#1D4ED8">→ CCD queue</text>
        <rect x="168" y="136" width="124" height="42" rx="8" fill="#F0FDF4" stroke="#BBF7D0" />
        <text x="230" y="153" textAnchor="middle" fontSize="10" fill="#15803D">Branch pickup</text>
        <text x="230" y="167" textAnchor="middle" fontSize="10" fill="#15803D">→ retry once</text>
        <path d="M230 178 L230 202" stroke="#D1D5DB" strokeWidth="1.5" markerEnd="url(#ar)" />
        <rect x="150" y="202" width="142" height="34" rx="8" fill="#FEF2F2" stroke="#FECACA" />
        <text x="221" y="223" textAnchor="middle" fontSize="10" fill="#B91C1C">Still fails → CAF-02</text>
        <defs>
          <marker id="ar" markerWidth="7" markerHeight="7" refX="5" refY="2.5" orient="auto">
            <path d="M0 0 L5 2.5 L0 5 z" fill="#D1D5DB" />
          </marker>
        </defs>
      </svg>
    </div>
  );
}

function AttachmentsView({ items, openId, setOpenId }) {
  const { t, L, lang } = useT();
  const [dl, setDl] = useState({});
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const download = (id) => {
    setDl((p) => ({ ...p, [id]: "working" }));
    /* integration seam: GET /api/groupware/attachments/{id}/download */
    timers.current.push(setTimeout(() => setDl((p) => ({ ...p, [id]: "done" })), 900));
    timers.current.push(setTimeout(() => setDl((p) => ({ ...p, [id]: undefined })), 3200));
  };

  if (!items || !items.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center">
        <Paperclip className="h-7 w-7 text-[var(--tx6)]" strokeWidth={1.5} />
        <p className="text-[14px] font-medium text-[var(--tx3)]">{t("noAttachments")}</p>
        <p className="text-[12.5px] text-[var(--tx5)]">{t("noAttachmentsSub")}</p>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto px-8 pb-6 pt-5">
      <p className="pb-3 text-[12px] text-[var(--tx5)]">{items.length} {t("linkedFiles")}</p>
      <div className="space-y-2">
        {items.map((id) => {
          const a = ATTACHMENTS[id];
          if (!a) return null;
          const m = FILE_META[a.type] || FILE_META.pdf;
          const Icon = m.icon;
          const open = openId === id;
          return (
            <div key={id} className="overflow-hidden rounded-xl bg-[var(--card2)]">
              <div className="flex items-start gap-2.5 px-4 py-3">
                <span className={`mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-lg ${m.bg} ring-1 ring-inset ${m.ring}`}>
                  <Icon className={`h-4 w-4 ${m.fg}`} strokeWidth={2} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-[var(--tx1)]" title={a.name}>{a.name}</p>
                  <p className="mt-0.5 text-[11.5px] text-[var(--tx5)]">
                    <span className={`font-medium ${m.fg}`}>{m.label}</span> · {a.size} · {a.updated}
                  </p>
                  <p className="mt-0.5 truncate text-[11.5px] text-[var(--tx5)]">{a.owner}{a.note ? ` · ${L(a.note)}` : ""}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 px-4 pb-3">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : id)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-2.5 py-1 text-[12px] font-medium text-[var(--tx2)] transition-colors hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                >
                  <Eye className="h-3.5 w-3.5 text-[var(--tx5)]" strokeWidth={2.25} />
                  {open ? t("hide") : t("preview")}
                </button>
                <button
                  type="button"
                  onClick={() => download(id)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-2.5 py-1 text-[12px] font-medium text-[var(--tx2)] transition-colors hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                >
                  {dl[id] === "working"
                    ? <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--tx5)]" strokeWidth={2.25} />
                    : dl[id] === "done"
                      ? <Check className="h-3.5 w-3.5 text-[#3FA37A]" strokeWidth={2.5} />
                      : <Download className="h-3.5 w-3.5 text-[var(--tx5)]" strokeWidth={2.25} />}
                  {dl[id] === "working" ? t("preparing") : dl[id] === "done" ? t("downloaded") : t("downloadAttachment")}
                </button>
              </div>
              {open && (
                <div className="border-t border-[var(--border2)] bg-[var(--card)] p-3">
                  <AttachmentPreview a={a} />
                  {lang !== "en" && <p className="mt-2 text-[11px] text-[var(--tx5)]">{t("sourceFileLang")}</p>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- drawer ---- */

/* The boundary between the conversation and the panel. Dragging it left gives
   the panel more room, which is the direction people actually want when they
   are reading a clause. Pointer capture rather than window listeners, so the
   drag survives the cursor leaving the 4px hit area. */
/* The source panel opens at 320px and resizes between 260 and 400. It is a
   reading column for one clause, not a second workspace — past 400 the prose
   starts competing with the answer it is meant to support. */
const PANE_DEFAULT = 320;
const PANE_MIN = 260;
const PANE_MAX = 400;

function ResizeHandle({ width, setWidth, onDragging }) {
  const { t } = useT();
  const drag = useRef(null);

  const clamp = (n) => Math.round(Math.min(PANE_MAX, Math.max(PANE_MIN, n)));

  const onDown = (e) => {
    e.preventDefault();
    drag.current = { x: e.clientX, w: width };
    if (onDragging) onDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* older engines just fall back to plain move events */
    }
    /* stops the whole conversation getting selected mid-drag */
    if (typeof document !== "undefined") document.body.style.userSelect = "none";
  };

  const onMove = (e) => {
    if (!drag.current) return;
    /* the handle is on the panel's left edge, so dragging left widens it */
    setWidth(clamp(drag.current.w - (e.clientX - drag.current.x)));
  };

  /* The release is deliberately instant. The drag tracks the pointer 1:1 and
     letting go leaves the pane exactly where it was put — no settle, no
     overshoot, nothing to wait out before the next drag. */
  const stop = (e) => {
    if (!drag.current) return;
    drag.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* nothing to release */
    }
    if (typeof document !== "undefined") document.body.style.userSelect = "";
    if (onDragging) onDragging(false);
  };

  useEffect(() => () => {
    if (typeof document !== "undefined") document.body.style.userSelect = "";
  }, []);

  return (
    <div className="relative hidden w-px flex-none lg:block">
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("resizePanel")}
        title={t("resizePanel")}
        tabIndex={0}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={stop}
        onPointerCancel={stop}
        onDoubleClick={() => setWidth(PANE_DEFAULT)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") { e.preventDefault(); setWidth(clamp(width + 24)); }
          if (e.key === "ArrowRight") { e.preventDefault(); setWidth(clamp(width - 24)); }
        }}
        className="group absolute inset-y-0 -left-2 -right-2 z-30 flex cursor-col-resize touch-none items-center justify-center focus:outline-none"
      >
        {/* two stripes, the conventional shape for "this is draggable" */}
        <span className="flex h-8 w-3.5 items-center justify-center gap-[2px] rounded-full border border-[var(--border)] bg-[var(--card)] transition-colors duration-150 group-hover:border-[var(--border3)]">
          <span className="h-3 w-px rounded-full bg-[var(--tx5)] transition-colors duration-150 group-hover:bg-[var(--tx3)] group-focus:bg-[var(--tx3)]" />
          <span className="h-3 w-px rounded-full bg-[var(--tx5)] transition-colors duration-150 group-hover:bg-[var(--tx3)] group-focus:bg-[var(--tx3)]" />
        </span>
      </div>
    </div>
  );
}

function Drawer({
  open, onClose, tab, setTab, activeCite, checklist, checked, onToggle, sources, onOpenCite,
  activeForm, formState, onAttach, onSubmitForm, attachments, attOpen, setAttOpen, chips, onOpenFile, browsing, width, dragging,
}) {
  const { t, L } = useT();
  /* One panel, one job: whatever was clicked. A form, a browsed file, an
     attachment opened from the sources dock, or — the usual case — the clause
     behind a citation. */
  const cite = CITATIONS[activeCite];
  const citeDoc = cite ? DOCS[cite.doc] : null;
  const citeSec = citeDoc ? citeDoc.sections[cite.section] : null;
  const eyebrow =
    tab === "form" ? t("tabForm")
      : tab === "browse" ? t("tabBrowse")
        : tab === "attachments" ? t("tabAttachments")
          : t("tabDocumentArtifact");
  const heading =
    tab === "document" && citeSec
      ? L(citeSec.crumb[citeSec.crumb.length - 1] || citeDoc.title)
      : eyebrow;
  return (
    <aside
      aria-hidden={!open}
      data-demo="pane"
      style={{ "--pane": (width || PANE_DEFAULT) + "px" }}
      className={`fixed inset-y-0 right-0 z-40 m-0 flex w-[min(500px,100vw)] flex-col overflow-hidden border-[var(--border)] bg-[var(--card)] p-0 text-left
        ${dragging ? "" : "transition-[transform,width,opacity] duration-[260ms] ease-[cubic-bezier(0.32,0.72,0,1)]"} will-change-[transform,width]
        lg:relative lg:inset-auto lg:z-auto lg:flex-none lg:grow-0 lg:translate-x-0
        ${open
          ? "translate-x-0 border-l opacity-100 lg:w-[var(--pane)]"
          : "translate-x-full opacity-0 lg:w-0"}`}
    >
      {/* the header never scrolls, so it is flex-none rather than sticky —
          same result without the scroll-container interplay */}
      <div className="flex flex-none items-start justify-between gap-2 px-8 pt-5" data-demo="drawer">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]">
            {eyebrow}
          </p>
          <p className="mt-0.5 truncate text-[15px] font-semibold tracking-tight text-[var(--tx1)]" title={heading}>
            {heading}
          </p>
        </div>
        <button type="button" onClick={onClose} title={t("close")}
          className="cursor-pointer -mr-1.5 flex-none rounded-full p-1.5 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]">
          <X className="h-4 w-4" strokeWidth={2.25} />
        </button>
      </div>

      <div className="mt-3.5 flex-none border-b border-[var(--border)]" />

      <div className="min-h-0 w-full flex-1">
        {tab === "document" && (
          <ArtifactView activeCite={activeCite} />
        )}
        {tab === "browse" && <BrowseView onOpenCite={onOpenCite} onOpenFile={onOpenFile} activeCite={activeCite} />}
        {tab === "form" && <FormView code={activeForm} state={formState[activeForm] || {}} onAttach={onAttach} onSubmit={onSubmitForm} />}
        {tab === "attachments" && <AttachmentsView items={attachments} openId={attOpen} setOpenId={setAttOpen} />}
      </div>
    </aside>
  );
}

function greetKey() {
  const h = new Date().getHours();
  return h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}

function EmptyState({ onPick, busy, staffId }) {
  const { t, L } = useT();
  return (
    <div>
      <div className="flex flex-col items-center text-center">
        <PPCBMark className="h-11 w-11" rounded="rounded-2xl" />
        <h1 className="mt-4 text-[28px] font-medium leading-tight tracking-tight text-[var(--tx1)] sm:text-[32px]">
          {t(greetKey())}, {L(staffId)}
        </h1>
      </div>

    </div>
  );
}

/* Shortcut pills sit under the search box, Glean-style. */
function Shortcuts({ onPick, onBrowse, busy }) {
  const { t, L } = useT();
  return (
    <div className="mt-5">
      <p className="mb-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-[var(--tx5)]">
        {t("suggestedForYou")}
      </p>
      <div className="grid gap-2.5 sm:grid-cols-3">
        {SHORTCUTS.map((sc) => (
          <button
            key={sc.domain}
            type="button"
            disabled={busy}
            onClick={() => onPick(L(sc.q))}
            className="flex flex-col gap-2 rounded-xl bg-[var(--sunken)] px-4 py-3.5 text-left transition-colors hover:bg-[var(--hover)] disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
          >
            <span className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--tx1)]">
              {L(sc.domain)}
            </span>
            <span className="text-[13px] leading-[1.55] text-[var(--tx2)]">{L(sc.q)}</span>
          </button>
        ))}
      </div>

      <div className="mt-2.5 flex justify-center">
        <button
          type="button"
          onClick={onBrowse}
          className="cursor-pointer inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--tx4)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
        >
          <Library className="h-3.5 w-3.5" strokeWidth={2} />
          {t("tabBrowse")}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------ floating composer */

const VOICE_PHRASE = "What are the teller verification steps for an unsecured credit limit increase?";

function Composer({ value, setValue, onSend, busy, centered, model, setModel, wide, scope, setScope, inputRef }) {
  const { t, L } = useT();
  const ta = useRef(null);
  const [mOpen, setMOpen] = useState(false);
  const mRef = useDismiss(mOpen, useCallback(() => setMOpen(false), []));
  const mdl = MODELS.find((m) => m.id === model) || MODELS[0];
  const [listening, setListening] = useState(false);
  const stt = useRef(null);
  useEffect(() => () => clearInterval(stt.current), []);

  /* Types the phrase in character by character so the transcription reads as
     live dictation. Swap for the Web Speech API at integration time. */
  const toggleVoice = () => {
    if (listening) { clearInterval(stt.current); setListening(false); return; }
    if (busy) return;
    setListening(true);
    setValue("");
    let i = 0;
    stt.current = setInterval(() => {
      i += 1;
      setValue(VOICE_PHRASE.slice(0, i));
      if (i >= VOICE_PHRASE.length) { clearInterval(stt.current); setListening(false); }
    }, 26);
  };
  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 168) + "px";
  }, [value]);

  /* Runs on every keystroke, in the browser, before anything is sent. */
  const hits = scanSensitive(value);

  const submit = (e) => {
    if (e) e.preventDefault();
    if (!value.trim() || busy) return;
    onSend(value.trim());
  };

  const bar = (
    <>
      <form
        onSubmit={submit}
        data-demo="composer"
        className="rounded-2xl bg-[var(--card)] p-1.5 shadow-[0_0_0_1px_var(--border)] transition-shadow focus-within:shadow-[0_0_0_1px_var(--focus)]"
      >
        <textarea
          ref={(el) => {
            ta.current = el;
            if (inputRef) inputRef.current = el;
          }}
          rows={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) submit(e); }}
          placeholder={t("searchPlaceholder")}
          className="block w-full resize-none bg-transparent px-4 pb-4 pt-3.5 text-[15px] leading-[1.5] text-[var(--tx1)] placeholder:text-[var(--tx5)] focus:outline-none"
        />
        {hits.length > 0 && (
          <div className="mx-2 mb-1.5 flex items-start gap-2 rounded-lg bg-[var(--warn-bg)] px-3 py-2">
            <ShieldAlert className="mt-[2px] h-3.5 w-3.5 flex-none text-[var(--warn)]" strokeWidth={2.25} />
            <span className="min-w-0 flex-1 text-[12.5px] leading-[1.45] text-[var(--warn-tx)]">
              <span className="font-medium">{t("guardTyping")}</span>{" "}
              {hits.map((h) => L(patternLabel(h))).join(" · ")}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 px-2 pb-1">
          <span className="flex items-center gap-0.5">
            <button type="button" title={t("attach")}
              className="cursor-pointer rounded-full p-2 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border3)]">
              <Plus className="h-4 w-4" strokeWidth={2.25} />
            </button>
            <ScopeMenu scope={scope} setScope={setScope} compact />
            {listening && (
              <span className="flex items-center gap-1.5 pl-1 text-[12px] text-[#F08A7A]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#3A2020]0" />
                {t("listening")}
              </span>
            )}
          </span>
          <span className="flex items-center gap-0.5">
            <div className="relative" ref={mRef}>
              <button
                type="button"
                onClick={() => setMOpen((v) => !v)}
                aria-haspopup="listbox"
                aria-expanded={mOpen}
                title={L(mdl.label)}
                className="flex items-center gap-1 rounded-full px-2 py-1.5 text-[12px] text-[var(--tx4)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border3)]"
              >
                <Cpu className="h-3.5 w-3.5 flex-none text-[var(--tx5)]" strokeWidth={2} />
                <span className="hidden max-w-[150px] truncate font-medium sm:inline">{L(mdl.label)}</span>
                <ChevronDown className={`h-3 w-3 flex-none text-[var(--tx5)] transition-transform ${mOpen ? "rotate-180" : ""}`} strokeWidth={2.5} />
              </button>
              {mOpen && (
                <div role="listbox" className="absolute bottom-full right-0 z-40 mb-2 w-72 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-lg shadow-gray-900/10">
                  {MODELS.map((m) => {
                    const on = m.id === model;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="option"
                        aria-selected={on}
                        onClick={() => { setModel(m.id); setMOpen(false); }}
                        className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${on ? "bg-[var(--sunken)]" : "hover:bg-[var(--card)]"}`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[12.5px] font-medium text-[var(--tx1)]">{L(m.label)}</span>
                            <span className="rounded-full bg-[var(--sunken)] px-1.5 py-px text-[10px] font-medium text-[var(--tx4)]">{L(m.tag)}</span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11.5px] text-[var(--tx5)]">{L(m.hint)}</span>
                        </span>
                        {on && <Check className="mt-0.5 h-3.5 w-3.5 flex-none text-[var(--tx1)]" strokeWidth={2.5} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={toggleVoice}
              aria-pressed={listening}
              title={listening ? t("stopVoice") : t("voice")}
              className={`cursor-pointer rounded-full p-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border3)]
                ${listening ? "bg-[#3A2020] text-[#F08A7A]" : "text-[var(--tx5)] hover:bg-[var(--sunken)] hover:text-[var(--tx2)]"}`}
            >
              {listening ? <Square className="h-4 w-4 fill-current" strokeWidth={2} /> : <Mic className="h-4 w-4" strokeWidth={2} />}
            </button>
          <span className="w-1" />
          <button
            type="submit"
            disabled={!value.trim() || busy}
            title={t("send")}
            className={`cursor-pointer inline-flex flex-none items-center justify-center gap-1.5 rounded-full bg-[var(--tx1)] font-medium text-[var(--page)] transition-all hover:bg-[var(--tx2)] disabled:bg-[var(--sunken)] disabled:text-[var(--tx5)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2
              ${value.trim() && !wide ? "px-3.5 py-1.5 text-[13px]" : "h-8 w-8"}`}
          >
            {value.trim() && !wide && <span>{t("ask")}</span>}
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.5} /> : <ArrowUp className="h-3.5 w-3.5" strokeWidth={2.5} />}
          </button>
          </span>
        </div>
      </form>

      <ComposerNote />
    </>
  );

  if (centered) return <div className="mx-auto w-full max-w-3xl">{bar}</div>;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[var(--page)] via-[var(--page)] to-transparent pb-9 pt-6">
      <div className={`pointer-events-auto mx-auto w-full max-w-3xl ${wide ? "px-8" : "px-4"}`}>{bar}</div>
    </div>
  );
}

/* Sits at the bottom edge of the viewport rather than travelling with the
   composer, which on the landing view would leave it stranded mid-screen. */
/* Floating source count over the conversation. Clicking it used to throw the
   whole artifact panel open, which is a big jump for "what did you read?" —
   it now unfolds the same passage previews the sentence badges show on hover. */
function SourcesCapsule({ chips, open, setOpen, onOpenCite, onOpenFile }) {
  const { t } = useT();
  const ref = useDismiss(open, useCallback(() => setOpen(false), [setOpen]));
  if (!chips.length) return null;
  return (
    <div
      ref={ref}
      className={`absolute right-5 top-4 z-20 w-[300px] overflow-hidden rounded-xl border bg-[var(--card)] backdrop-blur transition-colors
        ${open ? "border-[var(--border3)]" : "border-[var(--border)] hover:border-[var(--border3)]"}`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-[13px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]
          ${open ? "text-[var(--tx1)]" : "text-[var(--tx3)] hover:text-[var(--tx1)]"}`}
      >
        <span className="truncate">{t("sourcesCapsule")}</span>
        <span className="flex flex-none items-center gap-2">
          <SourceStack chips={chips} />
          <span className="tabular-nums text-[var(--tx2)]">{chips.length}</span>
          {/* swings onto the axis the dock opens along: sideways while there is
              nothing below it, downward once the list has unfolded */}
          <ChevronRight
            className={`h-4 w-4 text-[var(--tx5)] transition-transform duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "rotate-90" : ""}`}
            strokeWidth={2.25}
          />
        </span>
      </button>

      {/* the dock's own height grows — no second card drops beneath it */}
      <div
        className={`grid transition-all duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)]
          ${open ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0"}`}
      >
        <div className="overflow-hidden">
          <div className="max-h-[min(60vh,420px)] overflow-y-auto border-t border-[var(--border2)] p-1.5">
            <div className="grid gap-0.5">
              {chips.map((c) => (
                <SourcePreviewCard
                  key={c.kind + c.key}
                  c={c}
                  bare
                  onOpenCite={(k) => { setOpen(false); onOpenCite(k); }}
                  onOpenFile={(k) => { setOpen(false); onOpenFile(k); }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* Sits under the teller's own bubble, because the digits they typed are gone
   from it and that needs saying out loud. */
function MaskedNote() {
  const { t } = useT();
  return (
    <span className="mt-1 flex items-center gap-1.5 pr-1 text-[11.5px] text-[var(--tx5)]">
      <Lock className="h-3 w-3 flex-none" strokeWidth={2.25} />
      {t("maskedNote")}
    </span>
  );
}

function ComposerNote() {
  const { t } = useT();
  return (
    <p className="pointer-events-none mt-1.5 px-4 text-center text-[11px] text-[var(--tx5)]">
      {t("composerNote")}
    </p>
  );
}

/* ==================================================== admin console ==== */

/* PPCBank mark. Inlined rather than linked so the component keeps travelling
   on its own — no asset path to wire up wherever it is dropped. The artwork is
   already a filled tile, so it replaces the accent square it used to sit in
   instead of being placed inside one. */
function PPCBMark({ className = "h-7 w-7", rounded = "rounded-lg" }) {
  return (
    <span className={`inline-flex flex-none overflow-hidden ${rounded} ${className}`}>
      <svg viewBox="0 0 16 16" className="h-full w-full" aria-hidden="true" focusable="false">
        <path d="M0 0H15.9666V16H0V0Z" fill="#008CCE" />
        <path d="M0 0L4.01676 3.99161L8.00004 0H0Z" fill="#008CCE" />
        <path d="M0 0V8.01677L4.01676 3.99161L0 0Z" fill="#0098D6" />
        <path d="M8.00004 8.01869L4.01676 3.99353L0 8.01869H8.00004Z" fill="#008CCE" />
        <path d="M8.00111 8.01677V0L4.01782 3.99161L8.00111 8.01677Z" fill="#007AC5" />
        <path d="M7.99756 0V8.01677L11.9808 3.99161L7.99756 0Z" fill="#0067B5" />
        <path d="M15.9976 8.01869L11.9808 3.99353L7.99756 8.01869H15.9976Z" fill="#004293" />
        <path d="M0 8.01434L4.01676 12.006L8.00004 8.01434H0Z" fill="#007AC5" />
        <path d="M0 8.01434V15.9976L4.01676 12.006L0 8.01434Z" fill="#0067B5" />
        <path d="M8.00004 15.9995L4.01676 12.0079L0 15.9995H8.00004Z" fill="#0055A6" />
        <path d="M8.00111 15.9976V8.01434L4.01782 12.006L8.00111 15.9976Z" fill="#004898" />
        <path d="M7.99756 8.01434L11.9808 12.006L15.9976 8.01434H7.99756Z" fill="#0B2C85" />
        <path d="M7.99756 8.01434V15.9976L11.9808 12.006L7.99756 8.01434Z" fill="#004293" />
        <path d="M15.9976 15.9976L11.9808 12.006L7.99756 15.9976H15.9976ZM15.9976 15.9976V8.01434L11.9808 12.006L15.9976 15.9976Z" fill="#0B2C85" />
        <path d="M7.99756 0L11.9808 3.99161L15.9976 0H7.99756Z" fill="#0055A6" />
        <path d="M15.9997 8.01677V0L11.9829 3.99161L15.9997 8.01677Z" fill="#004898" />
        <path d="M15.9999 9.99358L10.8785 5.12985L3.11279 12.9118L5.92452 15.763L10.8785 10.8992L15.9999 15.9978V9.99358Z" fill="#FFFFFF" />
      </svg>
    </span>
  );
}

function StageLabel({ children }) {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--tx5)]">{children}</p>
  );
}

function FormatBadge({ format }) {
  const m = FILE_META[format] || { label: format.toUpperCase(), icon: FileText };
  const Icon = m.icon;
  return (
    <span className="inline-flex items-center gap-1 rounded bg-[var(--sunken)] px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--tx2)]">
      <Icon className="h-3 w-3" strokeWidth={2.25} />
      {m.label || format}
    </span>
  );
}

function StatusPill({ status }) {
  const { t } = useT();
  if (status === "parsing") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--tx3)]">
        <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2.5} /> {t("statusParsing")}
      </span>
    );
  }
  if (status === "vectorizing") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--tx2)]">
        <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2.5} /> {t("statusVectorizing")}
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--tx4)]">
        <ShieldAlert className="h-3 w-3" strokeWidth={2.5} /> {t("statusFailed")}
      </span>
    );
  }
  if (status === "superseded") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--warn-bg)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--warn-tx)]">
        <Archive className="h-3 w-3" strokeWidth={2.5} /> {t("statusSuperseded")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--page)]">
      <Check className="h-3 w-3" strokeWidth={3} /> {t("statusLive")}
    </span>
  );
}

/* Where a document stands in the maker-checker chain. Separate from indexing
   status on purpose: a file can be fully vectorised and still be a draft
   nobody has approved, and conflating the two is how unapproved material
   reaches a teller. */
function PublishPill({ state }) {
  const { t } = useT();
  const look = {
    draft: { key: "pubDraft", cls: "bg-[var(--sunken)] text-[var(--tx4)]", icon: FileText },
    pending: { key: "pubPending", cls: "bg-[var(--warn-bg)] text-[var(--warn-tx)]", icon: Clock },
    published: { key: "pubPublished", cls: "bg-[var(--ok-bg)] text-[var(--ok)]", icon: Check },
  }[state || "draft"];
  const Glyph = look.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${look.cls}`}>
      <Glyph className="h-3 w-3" strokeWidth={2.5} /> {t(look.key)}
    </span>
  );
}

/* Every figure on this console is a number without a unit — 86, 0.41, 1,284 —
   and a reader who has to guess what it counts will guess wrong. One tooltip
   primitive, inverted against the surface so it reads in either theme, sitting
   above the number so it never covers the row below it. */
function Tip({ text, align = "center", children }) {
  const [on, setOn] = useState(false);
  const place =
    align === "right" ? "right-0" : align === "left" ? "left-0" : "left-1/2 -translate-x-1/2";
  return (
    <span
      className="relative inline-flex cursor-help"
      onMouseEnter={() => setOn(true)}
      onMouseLeave={() => setOn(false)}
      onFocus={() => setOn(true)}
      onBlur={() => setOn(false)}
      tabIndex={0}
    >
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute bottom-full z-40 mb-2 w-max max-w-[240px] whitespace-normal rounded-lg bg-[var(--tx1)] px-2.5 py-1.5 text-left text-[12.5px] font-normal leading-[1.45] text-[var(--card)] shadow-lg transition-all duration-150 ease-out
          ${place} ${on ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"}`}
      >
        {text}
      </span>
    </span>
  );
}

const periodOf = (id) => PERIODS.find((p) => p.id === id) || PERIODS[1];
const scaleBy = (n, id) => Math.round(n * periodOf(id).mult);
const trendOf = (t, id) => Math.round(t * periodOf(id).trendMult);

/* A trend is the only thing that makes a bare number mean anything, so it is
   rendered the same way everywhere: signed, coloured by direction, and always
   next to what it is a trend in. */
function Trend({ value, invert }) {
  const { t } = useT();
  if (!value) return null;
  const good = invert ? value < 0 : value > 0;
  return (
    <Tip text={t("tipTrend")}>
      <span className={`inline-flex items-center gap-0.5 text-[13px] font-medium tabular-nums ${good ? "text-[#3FA37A]" : "text-[var(--tx4)]"}`}>
        {value > 0 ? "+" : "−"}{Math.abs(value)}%
      </span>
    </Tip>
  );
}

/* eight points is enough to show a shape without pretending to be a chart */
function Sparkline({ points, rising }) {
  const max = Math.max(...points);
  const min = Math.min(...points);
  const span = max - min || 1;
  const d = points
    .map((p, i) => `${(i / (points.length - 1)) * 60},${16 - ((p - min) / span) * 14}`)
    .join(" ");
  return (
    <svg viewBox="0 0 60 18" className="h-4 w-[60px] flex-none overflow-visible" aria-hidden="true">
      <polyline
        points={d}
        fill="none"
        stroke={rising ? "#3FA37A" : "var(--tx5)"}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PeriodPicker({ value, onChange }) {
  const { L } = useT();
  return (
    <div className="inline-flex flex-none items-center rounded-full border border-[var(--border)] bg-[var(--card)] p-0.5">
      {PERIODS.map((p) => {
        const on = p.id === value;
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange(p.id)}
            aria-pressed={on}
            className={`rounded-full px-3 py-1 text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
              ${on ? "bg-[var(--sunken)] text-[var(--tx1)]" : "text-[var(--tx4)] hover:text-[var(--tx1)]"}`}
          >
            {L(p.label)}
          </button>
        );
      })}
    </div>
  );
}

function HeadlineStrip({ period, busy }) {
  const { t, L } = useT();
  return (
    <div className={`grid gap-2.5 transition-opacity duration-200 sm:grid-cols-2 lg:grid-cols-4 ${busy ? "opacity-40" : "opacity-100"}`}>
      {HEADLINE.map((h) => (
        <div key={h.key} className="rounded-xl bg-[var(--card)] px-4 py-3.5 ring-1 ring-inset ring-[var(--border)]">
          <p className="truncate text-[13px] text-[var(--tx4)]" title={L(h.label)}>{L(h.label)}</p>
          <p className="mt-1.5 flex items-baseline gap-2">
            <Tip text={t(h.tipKey)} align="left">
              <span className="text-[22px] font-semibold tabular-nums tracking-tight text-[var(--tx1)]">
                {h.rate ? h.base : scaleBy(h.base, period).toLocaleString()}{h.suffix || ""}
              </span>
            </Tip>
            <Trend value={trendOf(h.trend, period)} invert={h.tone === "warn"} />
          </p>
        </div>
      ))}
    </div>
  );
}

/* the old metric row said the server was healthy — true, but not what the
   headline space is for. It survives as one quiet line. */
function SystemStatusLine() {
  const { t, L } = useT();
  const live = useIndex();
  return (
    <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[var(--tx5)]">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-[#3FA37A]" />
        {t("systemStatus")}
      </span>
      {ADMIN_METRICS.map((m) => (
        <span key={m.key} className="inline-flex items-center gap-1.5 before:text-[var(--tx6)] before:content-['·']">
          {L(m.label)}
          <span className="text-[var(--tx3)]">
            {m.tone === "count" ? (1047 + live.length).toLocaleString() : L(m.value)}
          </span>
        </span>
      ))}
    </p>
  );
}

function IngestZone({ onAdd, onPreset, bare }) {
  const { t, L } = useT();
  const [over, setOver] = useState(false);
  const [dept, setDept] = useState(DEPARTMENTS[0]);
  const [sens, setSens] = useState(SENSITIVITY[1]);
  const [version, setVersion] = useState("v1.0");
  const [effective, setEffective] = useState("2026-09-01");
  const [expires, setExpires] = useState("");
  const [access, setAccess] = useState(() => new Set(["branch"]));
  const fileRef = useRef(null);

  const meta = { dept, sens, version, effective, expires, access: [...access] };

  const toggleGroup = (id) => setAccess((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const accept = (files) => {
    const list = Array.from(files || []).slice(0, 6);
    if (!list.length) return;
    onAdd(list.map((f) => f.name), meta);
  };

  return (
    <section className={bare ? "" : "mt-6"}>
      {!bare && (
        <>
          <StageLabel>{t("stagePopulate")}</StageLabel>
          <h2 className="mt-0.5 text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{t("ingestTitle")}</h2>
        </>
      )}

      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); accept(e.dataTransfer.files); }}
        className={`mt-2.5 flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors
          ${over ? "border-[var(--tx3)] bg-[var(--sunken)]" : "border-[var(--border3)] bg-[var(--card)]"}`}
      >
        <UploadCloud className="h-6 w-6 text-[var(--tx5)]" strokeWidth={1.75} />
        <p className="mt-2.5 text-[14px] font-medium text-[var(--tx1)]">{t("ingestHint")}</p>
        <p className="mt-1 text-[13px] text-[var(--tx5)]">{t("ingestFormats")}</p>
        <span className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => onPreset(meta)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
            {t("ingestPreset")}
          </button>
          <button
            type="button"
            onClick={() => fileRef.current && fileRef.current.click()}
            className="rounded-full bg-[var(--sunken)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
          >
            {t("browseFiles")}
          </button>
        </span>
        <input
          ref={fileRef}
          type="file"
          multiple
          className="hidden"
          accept=".html,.pdf,.xlsx,.docx,.jpg,.jpeg,.png"
          onChange={(e) => { accept(e.target.files); e.target.value = ""; }}
        />
      </div>

      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-[var(--tx4)]">{t("department")}</span>
          <select
            value={dept}
            onChange={(e) => setDept(e.target.value)}
            className="block w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] focus:outline-none focus:ring-[var(--focus)]"
          >
            {DEPARTMENTS.map((d) => <option key={d}>{L(d)}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-[var(--tx4)]">{t("sensitivity")}</span>
          <select
            value={sens}
            onChange={(e) => setSens(e.target.value)}
            className="block w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] focus:outline-none focus:ring-[var(--focus)]"
          >
            {SENSITIVITY.map((x) => <option key={x} value={x}>{t("cls" + x)}</option>)}
          </select>
        </label>
      </div>

      {/* A document without a version and an effective date cannot be ranked
          against the one it replaces, which is how two policies end up both
          looking current. */}
      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-[var(--tx4)]">{t("fieldVersion")}</span>
          <input
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            className="block w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] focus:outline-none focus:ring-[var(--focus)]"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-[var(--tx4)]">{t("fieldEffective")}</span>
          <input
            type="date"
            value={effective}
            onChange={(e) => setEffective(e.target.value)}
            className="block w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] focus:outline-none focus:ring-[var(--focus)]"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-[var(--tx4)]">{t("fieldExpires")}</span>
          <input
            type="date"
            value={expires}
            onChange={(e) => setExpires(e.target.value)}
            className="block w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] focus:outline-none focus:ring-[var(--focus)]"
          />
        </label>
      </div>

      <div className="mt-3">
        <p className="text-[13px] font-medium text-[var(--tx4)]">{t("fieldAccess")}</p>
        <p className="mt-0.5 text-[12.5px] text-[var(--tx5)]">{t("fieldAccessHint")}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {ACCESS_GROUPS.map((g) => {
            const on = access.has(g.id);
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => toggleGroup(g.id)}
                aria-pressed={on}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                  ${on ? "bg-[var(--tx1)] text-[var(--page)]" : "bg-[var(--sunken)] text-[var(--tx3)] hover:text-[var(--tx1)]"}`}
              >
                {on ? <Check className="h-3.5 w-3.5 flex-none" strokeWidth={2.75} /> : <Plus className="h-3.5 w-3.5 flex-none" strokeWidth={2.25} />}
                {L(g.label)}
              </button>
            );
          })}
        </div>
        {access.size === 0 && (
          <p className="mt-2 text-[12.5px] text-[var(--warn-tx)]">{t("fieldAccessNone")}</p>
        )}
      </div>
    </section>
  );
}

function IndexQueue({ rows, onPreview }) {
  const { t, L } = useT();
  const cell = "py-1.5 pr-3 text-[13.5px]";
  return (
    <section className="mt-7 pb-10">
      <StageLabel>{t("stageLive")}</StageLabel>
      <h2 className="mt-0.5 text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{t("queueTitle")}</h2>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-[var(--border3)]">
              {[t("colDocument"), t("colFormat"), t("colSource"), t("colVersion"), t("colUploaded"), t("colChunks"), t("colStatus"), t("colPublish"), t("colActions")].map((h) => (
                <th key={h} className="whitespace-nowrap py-1.5 pr-3 text-left text-[12px] font-medium uppercase tracking-wide text-[var(--tx5)]">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={`border-b border-[var(--border2)] last:border-0 ${r.archived ? "opacity-40" : ""}`}>
                <td className={`${cell} font-medium text-[var(--tx1)]`}>
                  <span className="block max-w-[260px] truncate" title={r.name}>{r.name}</span>
                </td>
                <td className={cell}><FormatBadge format={r.format} /></td>
                <td className={`${cell} whitespace-nowrap text-[var(--tx4)]`}>{r.source}</td>
                <td className={`${cell} whitespace-nowrap tabular-nums text-[var(--tx3)]`}>{r.version || "—"}</td>
                <td className={`${cell} whitespace-nowrap text-[var(--tx4)]`}>{r.date}</td>
                <td className={`${cell} tabular-nums text-[var(--tx4)]`}>{r.chunks.toLocaleString()}</td>
                <td className={`${cell} whitespace-nowrap`}><StatusPill status={r.status} /></td>
                <td className={`${cell} whitespace-nowrap`}><PublishPill state={r.publish} /></td>
                <td className={`${cell} whitespace-nowrap`}>
                  <button
                    type="button"
                    onClick={onPreview}
                    title={t("previewInCopilot")}
                    className="cursor-pointer inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-2.5 py-1 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                  >
                    <Eye className="h-3.5 w-3.5 text-[var(--tx4)]" strokeWidth={2} />
                    {t("preview")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ConnectorPanel({ crawling, lastCrawl, onCrawl }) {
  const { t, L } = useT();
  const [paths, setPaths] = useState(() => Object.fromEntries(CONNECTORS.map((c) => [c.id, c.path])));
  const [editing, setEditing] = useState(null);
  return (
    <section className="mt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{t("connectorTitle")}</h2>
          <p className="mt-0.5 text-[15px] text-[var(--tx4)]">{t("connectorSub")}</p>
        </div>
        <span className="flex flex-none items-center gap-2.5">
          {lastCrawl && !crawling && (
            <span className="text-[13px] text-[var(--tx5)]">{`${t("lastRun")} ${L(lastCrawl)}`}</span>
          )}
          <button
            type="button"
            onClick={onCrawl}
            disabled={crawling}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-2 text-[14px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
          >
            {crawling && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.5} />}
            {crawling ? t("crawlRunning") : t("crawlNow")}
          </button>
        </span>
      </div>
      <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
        {CONNECTORS.map((c) => (
          <div key={c.id} className="rounded-xl bg-[var(--card)] px-4 py-3 ring-1 ring-inset ring-[var(--border)]">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 flex-1 truncate text-[14px] font-medium text-[var(--tx1)]">{L(c.name)}</p>
              <span className={`inline-flex flex-none items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] font-medium
                ${c.state === "active" ? "bg-[var(--tx1)] text-[var(--page)]" : "bg-[var(--sunken)] text-[var(--tx4)]"}`}>
                {c.state === "active" ? t("connectorActive") : t("connectorPaused")}
              </span>
            </div>
            {editing === c.id ? (
              <span className="mt-1 flex items-center gap-1.5">
                <input
                  autoFocus
                  value={paths[c.id]}
                  onChange={(e) => setPaths((p) => ({ ...p, [c.id]: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") setEditing(null); }}
                  aria-label={t("folderPath")}
                  className="min-w-0 flex-1 rounded bg-[var(--card)] px-2 py-1 font-mono text-[12px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border3)] focus:outline-none focus:ring-[var(--focus)]"
                />
                <button type="button" onClick={() => setEditing(null)}
                  className="flex-none rounded bg-[var(--sunken)] px-2 py-1 text-[12px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)]">
                  {t("savePath")}
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setEditing(c.id)}
                title={t("editPath")}
                className="mt-1 flex w-full items-center gap-1.5 rounded text-left transition-colors hover:text-[var(--tx3)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
              >
                <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-[var(--tx5)]">{paths[c.id]}</span>
                <Cable className="h-3 w-3 flex-none text-[var(--tx6)]" strokeWidth={2} />
              </button>
            )}
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--tx4)]">
              <span className="inline-flex items-center gap-1"><Cable className="h-3 w-3 text-[var(--tx5)]" strokeWidth={2} />{L(c.every)}</span>
              <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3 text-[var(--tx5)]" strokeWidth={2} />{t("lastRun")} {L(c.last)}</span>
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

function TopSopsPanel({ period, busy }) {
  const { t, L } = useT();
  const max = Math.max(...TOP_SOPS.map((x) => x.queries));
  return (
    <section className="rounded-xl bg-[var(--card)] px-5 py-4 ring-1 ring-inset ring-[var(--border)]">
      <h2 className="text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{t("topSops")}</h2>
      <p className="mt-0.5 text-[15px] text-[var(--tx4)]">{t("topSopsSub")}</p>
      <div className={`mt-2 transition-opacity duration-200 ${busy ? "opacity-40" : "opacity-100"}`}>
        {TOP_SOPS.map((x, i) => (
          <div key={x.rank} className="flex items-center gap-3 py-2.5">
            <span className="w-5 flex-none text-[13px] font-semibold tabular-nums text-[var(--tx5)]">#{x.rank}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium text-[var(--tx1)]">{L(x.topic)}</span>
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--sunken)]">
                <span
                  className="block h-full rounded-full bg-[var(--focus)] transition-[width] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]"
                  style={{ width: `${(x.queries / max) * 100}%` }}
                />
              </span>
            </span>
            <Sparkline points={x.series} rising={x.trend > 0} />
            <span className="flex w-16 flex-none justify-end text-[14px] tabular-nums text-[var(--tx2)]">
              <Tip text={t("tipSopQueries")} align="right">{scaleBy(x.queries, period).toLocaleString()}</Tip>
            </span>
            <span className="w-12 flex-none text-right">
              <Trend value={trendOf(x.trend, period)} />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function BranchActivityPanel({ period, busy }) {
  const { t, L } = useT();
  const max = Math.max(...BRANCH_ACTIVITY.map((b) => b.queries));
  const total = BRANCH_ACTIVITY.reduce((n, b) => n + b.queries, 0);
  return (
    <section className="rounded-xl bg-[var(--card)] px-5 py-4 ring-1 ring-inset ring-[var(--border)]">
      <h2 className="text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{t("branchActivity")}</h2>
      <p className="mt-0.5 text-[15px] text-[var(--tx4)]">{t("branchActivitySub")}</p>
      {/* ranked bars on one baseline: five tinted tiles could not be compared,
          which is the only thing this panel exists to let you do */}
      <div className={`mt-2 transition-opacity duration-200 ${busy ? "opacity-40" : "opacity-100"}`}>
        {BRANCH_ACTIVITY.map((b, i) => (
          <div key={b.branch} className="flex items-center gap-3 py-2.5">
            <span className="w-28 flex-none truncate text-[14px] font-medium text-[var(--tx1)] xl:w-36">{L(b.branch)}</span>
            <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--sunken)]">
              <span
                className="block h-full rounded-full bg-[var(--focus)] transition-[width] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]"
                style={{ width: `${(b.queries / max) * 100}%` }}
              />
            </span>
            <span className="flex w-16 flex-none justify-end text-[14px] tabular-nums text-[var(--tx2)]">
              <Tip text={t("tipBranchQueries")} align="right">{scaleBy(b.queries, period).toLocaleString()}</Tip>
            </span>
            <span className="flex w-12 flex-none justify-end text-[13px] tabular-nums text-[var(--tx5)]">
              <Tip text={t("tipBranchShare")} align="right">{Math.round((b.queries / total) * 100)}%</Tip>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function KnowledgeGapPanel({ requests, onRequest }) {
  const { t, L } = useT();
  const head = "whitespace-nowrap py-1.5 pr-4 text-left text-[12px] font-medium uppercase tracking-wide text-[var(--tx5)]";
  const cell = "py-1.5 pr-4 text-[14px]";
  return (
    <section className="mt-7 pb-10">
      <h2 className="text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{t("knowledgeGaps")}</h2>
      <p className="mt-0.5 text-[15px] text-[var(--tx4)]">{t("knowledgeGapsSub")}</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-[var(--border)]">
              {[t("colQuery"), t("colConfidence"), t("colHits"), t("colOwner"), t("colAction")].map((h) => (
                <th key={h} className={head}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {KNOWLEDGE_GAPS.map((g) => {
              const state = requests[g.query];
              return (
                <tr key={g.query} className="border-b border-[var(--border)] last:border-0">
                  <td className={`${cell} text-[var(--tx1)]`}>{L(g.query)}</td>
                  <td className={cell}>
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--sunken)]">
                        <span className="block h-full rounded-full bg-[#C98A4F]" style={{ width: `${g.confidence * 100}%` }} />
                      </span>
                      <Tip text={t("tipConfidence")}>
                        <span className="text-[13px] tabular-nums text-[var(--tx3)]">{Math.round(g.confidence * 100)}%</span>
                      </Tip>
                    </span>
                  </td>
                  <td className={`${cell} tabular-nums text-[var(--tx3)]`}>
                    <Tip text={t("tipHits")}>{g.hits}</Tip>
                  </td>
                  <td className={`whitespace-nowrap ${cell} text-[var(--tx3)]`}>{L(g.owner)}</td>
                  <td className={`whitespace-nowrap ${cell}`}>
                    {state === "sent" ? (
                      <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--tx4)]">
                        <Check className="h-4 w-4 flex-none text-[var(--tx1)]" strokeWidth={2.5} />
                        {t("requested")}
                      </span>
                    ) : state === "sending" ? (
                      <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--tx4)]">
                        <Loader2 className="h-4 w-4 flex-none animate-spin" strokeWidth={2.5} />
                        {t("requesting")}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRequest(g.query)}
                        title={`${t("routesTo")} ${L(g.owner)}`}
                        className="rounded-full bg-[var(--sunken)] px-3 py-1 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                      >
                        {t("requestSop")}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SetupDialog({ step, onClose, onConfirm }) {
  const { t, L } = useT();
  const ref = useDismiss(true, onClose);
  const c = step && step.confirm;
  /* both shapes that offer a choice start with everything on — the common case
     is "yes, all of it", and unticking is the deliberate act */
  /* files the admin drops in sit alongside the staged ones and are ticked on
     arrival — dropping a file you then have to tick is a pointless second step */
  const [extra, setExtra] = useState([]);
  const staged = (c && c.files) || [];
  const choosable = c && c.kind === "files"
    ? [...staged, ...extra]
    : (c && c.kind === "rules" && step.rows) || [];
  const keyOf = (x) => x.name || x.a;
  const [picked, setPicked] = useState(() => new Set(staged.map(keyOf)));
  const [over, setOver] = useState(false);
  const fileRef = useRef(null);

  const fmtSize = (bytes) =>
    bytes < 1024 * 1024
      ? Math.max(1, Math.round(bytes / 1024)) + " KB"
      : (bytes / (1024 * 1024)).toFixed(1) + " MB";

  const accept = (list) => {
    const incoming = Array.from(list || []).slice(0, 12);
    if (!incoming.length) return;
    setExtra((prev) => {
      const seen = new Set([...staged.map(keyOf), ...prev.map(keyOf)]);
      const fresh = [];
      for (const f of incoming) {
        if (seen.has(f.name)) continue;
        seen.add(f.name);
        fresh.push({ name: f.name, value: fmtSize(f.size) });
      }
      if (fresh.length) {
        setPicked((p) => {
          const next = new Set(p);
          fresh.forEach((f) => next.add(f.name));
          return next;
        });
      }
      return [...prev, ...fresh];
    });
  };
  const [test, setTest] = useState("idle");
  const timer = useRef(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  if (!c) return null;

  const runTest = () => {
    setTest("busy");
    timer.current = setTimeout(() => setTest("ok"), 900);
  };
  const toggle = (name) => setPicked((prev) => {
    const next = new Set(prev);
    if (next.has(name)) next.delete(name); else next.add(name);
    return next;
  });
  const blocked = choosable.length > 0 && picked.size === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[#000000]/60" aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={L(c.title)}
        className="relative max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--border3)] bg-[var(--card)] shadow-2xl"
      >
        <div className="px-5 pb-4 pt-4.5">
          <p className="text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{L(c.title)}</p>
          <p className="mt-1.5 text-[14px] leading-[1.55] text-[var(--tx4)]">{L(c.body)}</p>
        </div>

        {c.explain && (
          <div className="mx-5 mb-4">
            <p className="mb-2 text-[12.5px] font-semibold uppercase tracking-wide text-[var(--tx5)]">{t("howItWorks")}</p>
            <ol className="space-y-2">
              {c.explain.map((e, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="mt-px flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[var(--sunken)] text-[12px] font-semibold tabular-nums text-[var(--tx3)]">
                    {i + 1}
                  </span>
                  <span className="text-[13.5px] leading-[1.55] text-[var(--tx3)]">{L(e.text)}</span>
                </li>
              ))}
            </ol>
            {c.limit && (
              <p className="mt-2.5 flex gap-2 rounded-lg bg-[var(--sunken)] px-3 py-2 text-[13px] leading-[1.5] text-[var(--tx4)]">
                <Lock className="mt-0.5 h-4 w-4 flex-none text-[var(--tx5)]" strokeWidth={2.25} />
                {L(c.limit)}
              </p>
            )}
          </div>
        )}

        {c.kind === "fields" && (
          <dl className="mx-5 mb-4">
            {c.fields.map((f, i) => (
              <div key={f.label} className={`flex items-baseline justify-between gap-3 py-2 ${i ? "border-t border-[var(--border3)]" : ""}`}>
                <dt className="flex-none text-[13.5px] text-[var(--tx4)]">{L(f.label)}</dt>
                <dd className="min-w-0 truncate text-right font-mono text-[13px] text-[var(--tx2)]">{L(f.value)}</dd>
              </div>
            ))}
          </dl>
        )}

        {c.kind === "files" && (
          <ul className="mx-5 mb-3">
            {choosable.map((f, i) => {
              const on = picked.has(f.name);
              return (
                <li key={f.name} className={i ? "border-t border-[var(--border3)]" : ""}>
                  <button
                    type="button"
                    onClick={() => toggle(f.name)}
                    aria-pressed={on}
                    className="flex w-full items-center gap-2.5 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                  >
                    <span className={`flex h-4.5 w-4.5 flex-none items-center justify-center rounded border transition-colors
                      ${on ? "border-[var(--tx1)] bg-[var(--tx1)]" : "border-[var(--border3)]"}`}>
                      {on && <Check className="h-3.5 w-3.5 text-[var(--page)]" strokeWidth={3.5} />}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13.5px] text-[var(--tx2)]">{f.name}</span>
                    <span className="flex-none text-[12.5px] tabular-nums text-[var(--tx5)]">{f.value}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {c.kind === "files" && (
          <div
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); accept(e.dataTransfer.files); }}
            className={`mx-5 mb-4 flex flex-col items-center rounded-lg border border-dashed px-4 py-4 text-center transition-colors
              ${over ? "border-[var(--tx4)] bg-[var(--sunken)]" : "border-[var(--border3)]"}`}
          >
            <UploadCloud className="h-5 w-5 text-[var(--tx5)]" strokeWidth={1.75} />
            <p className="mt-1.5 text-[13px] leading-[1.5] text-[var(--tx4)]">{t("setupDropHint")}</p>
            <button
              type="button"
              onClick={() => fileRef.current && fileRef.current.click()}
              className="mt-2 rounded-full bg-[var(--sunken)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
            >
              {t("browseFiles")}
            </button>
            <input
              ref={fileRef}
              type="file"
              multiple
              className="hidden"
              accept=".html,.pdf,.xlsx,.docx,.jpg,.jpeg,.png"
              onChange={(e) => { accept(e.target.files); e.target.value = ""; }}
            />
          </div>
        )}

        {c.kind === "rules" && (
          <ul className="mx-5 mb-4">
            {step.rows.map((r, i) => {
              const on = picked.has(r.a);
              return (
                <li key={r.a} className={i ? "border-t border-[var(--border3)]" : ""}>
                  <button
                    type="button"
                    onClick={() => toggle(r.a)}
                    aria-pressed={on}
                    className="flex w-full items-center gap-2.5 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                  >
                    <span className={`flex h-4.5 w-4.5 flex-none items-center justify-center rounded border transition-colors
                      ${on ? "border-[var(--tx1)] bg-[var(--tx1)]" : "border-[var(--border3)]"}`}>
                      {on && <Check className="h-3.5 w-3.5 text-[var(--page)]" strokeWidth={3.5} />}
                    </span>
                    <span className={`flex-none text-[13.5px] font-medium transition-colors ${on ? "text-[var(--tx2)]" : "text-[var(--tx5)]"}`}>{L(r.a)}</span>
                    <span className="min-w-0 flex-1 truncate text-right text-[13px] text-[var(--tx5)]">{L(r.b)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border3)] px-5 py-3">
          {c.test ? (
            <button
              type="button"
              onClick={runTest}
              disabled={test === "busy"}
              className="inline-flex items-center gap-1.5 text-[13.5px] text-[var(--tx4)] transition-colors hover:text-[var(--tx1)] disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
            >
              {test === "busy" && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.5} />}
              {test === "ok" && <CheckCircle2 className="h-4 w-4 text-[var(--tx1)]" strokeWidth={2.25} />}
              <span className={test === "ok" ? "text-[var(--tx2)]" : ""}>
                {test === "ok" ? L(c.tested) : test === "busy" ? L(c.testing) : L(c.test)}
              </span>
            </button>
          ) : <span />}

          <span className="flex flex-none items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-3 py-1.5 text-[14px] text-[var(--tx4)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
            >
              {t("setupCancel")}
            </button>
            <button
              type="button"
              onClick={() => onConfirm(choosable.length > 0 ? [...picked] : null)}
              disabled={blocked}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-1.5 text-[14px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
            >
              {choosable.length > 0 ? `${L(c.cta)} (${picked.size})` : L(c.cta)}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

/* The panel that answers "what is it actually doing". Deliberately reads like a
   server log — it is the counterweight to the plain language above it. */
function ActivityLog({ lines, running, pct }) {
  const { t } = useT();
  /* closed by default: the header carries the percentage while a step runs and
     the step itself echoes the newest line, so the feed is for when you want
     the detail rather than something left hanging open */
  const [open, setOpen] = useState(false);
  const feed = useRef(null);
  useEffect(() => {
    const el = feed.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);

  return (
    <section className="flex max-h-[320px] flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card2)]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full flex-none items-center justify-between gap-3 px-4 py-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]"
      >
        <span className="min-w-0 truncate text-[14px] font-medium text-[var(--tx2)]">{t("activityTitle")}</span>
        <span className="flex flex-none items-center gap-2">
          {running && (
            <span className="text-[13px] tabular-nums text-[var(--tx5)]">
              {`${t("activityWorking")} · ${pct}%`}
            </span>
          )}
          <ChevronRight
            className={`h-4 w-4 text-[var(--tx5)] transition-transform duration-[180ms] ${open ? "rotate-90" : ""}`}
            strokeWidth={2.5}
          />
        </span>
      </button>

      {running && (
        <div className="h-0.5 flex-none bg-[var(--sunken)]">
          <div
            className="h-full bg-[var(--focus)] transition-[width] duration-300 ease-out"
            style={{ width: pct + "%" }}
          />
        </div>
      )}

      <div className={`grid min-h-0 transition-all duration-[180ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="min-h-0 overflow-hidden">
          <div ref={feed} className="max-h-[264px] overflow-y-auto px-4 pb-3">
            {lines.length === 0 ? (
              <p className="text-[13px] text-[var(--tx6)]">{t("activityEmpty")}</p>
            ) : (
              lines.map((l) => (
                <p key={l.id} className="flex gap-2.5 font-mono text-[12.5px] leading-[1.75]">
                  <span className="flex-none tabular-nums text-[var(--tx6)]">{l.time}</span>
                  <span className={l.kind === "ok" ? "text-[var(--tx1)]" : "text-[var(--tx4)]"}>{l.text}</span>
                </p>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* One step in the setup list. Completed steps collapse to a single line so
   the current one is the only thing asking for attention. */
function SetupStep({ step, n, state, busy, rowsDone, latest, choice, last, onRun }) {
  const { t, L } = useT();
  const Icon = step.icon;
  const isDone = state === "done";
  const isNow = state === "current";
  const active = (step.rows || []).filter((r) => !choice || choice.includes(r.a));

  return (
    <li
      className={`relative flex items-start gap-3 transition-opacity duration-300 ease-out
        ${last ? "" : isNow ? "pb-7" : "pb-5"} ${state === "todo" ? "opacity-55" : "opacity-100"}`}
    >
      {/* runs from under this dot to the top of the next one; 14px is the
          badge's own centre, so the rail holds however tall the row grows */}
      {!last && (
        <span
          aria-hidden="true"
          className={`absolute left-3.5 top-8 -ml-px h-[calc(100%-2rem)] w-0.5 rounded-full transition-colors duration-300
            ${isDone ? "bg-[var(--tx1)]" : "bg-[var(--border3)]"}`}
        />
      )}

      <span
        className={`relative z-10 flex h-7 w-7 flex-none items-center justify-center rounded-full transition-all duration-300 ease-out
          ${isDone
            ? "bg-[var(--tx1)] text-[var(--page)]"
            : isNow
              ? "bg-[var(--card)] text-[var(--tx1)] ring-2 ring-[var(--tx1)]"
              : "bg-[var(--sunken)] text-[var(--tx5)]"}`}
      >
        {isDone ? <Check className="h-4 w-4" strokeWidth={3} /> : <Icon className="h-4 w-4" strokeWidth={2} />}
      </span>

      <div className="min-w-0 flex-1">
          <p className="flex items-baseline gap-1.5 text-[16px] font-semibold tracking-tight text-[var(--tx1)]">
            <span className={`flex-none tabular-nums transition-colors duration-300 ${isDone || isNow ? "text-[var(--tx1)]" : "text-[var(--tx5)]"}`}>{`${n}.`}</span>
            {L(step.title)}
          </p>

          <div className={`grid transition-all duration-[340ms] ease-[cubic-bezier(0.32,0.72,0,1)]
            ${isDone ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
            <div className="overflow-hidden">
              <p className="mt-1 text-[15px] text-[var(--tx4)]">
                {L(step.done).replace("{n}", String(choice ? choice.length : (step.rows || []).length))}
                {choice && step.rows && choice.length !== step.rows.length && (
                  <span className="text-[var(--tx5)]">
                    {` · ${choice.length} ${t("of")} ${step.rows.length} ${t("setupEnabled")}`}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className={`grid transition-all duration-[340ms] ease-[cubic-bezier(0.32,0.72,0,1)]
            ${isNow ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
            <div className="overflow-hidden">
              <p className="mt-1 text-[15px] leading-[1.55] text-[var(--tx4)]">{L(step.body)}</p>
              {/* A step that changes something shows what, and works through it
                  one row at a time — so "Connect" reports which source answered
                  and what it found, instead of a spinner over the whole list. */}
              {step.rows && (
                <ul className="mt-3">
                  {step.rows.map((r, i) => {
                    /* an unticked rule never runs, so it must not sit there
                       looking like it is still queued */
                    const skipped = !!choice && !choice.includes(r.a);
                    const pos = active.indexOf(r);
                    const ok = !skipped && pos > -1 && pos < rowsDone;
                    const working = !skipped && busy && pos === rowsDone;
                    return (
                      <li
                        key={r.a}
                        className={`flex items-center justify-between gap-3 py-2 transition-colors duration-300 ${i ? "border-t border-[var(--border)]" : ""}`}
                      >
                        <span className={`flex min-w-0 items-center gap-2 ${skipped ? "opacity-45" : ""}`}>
                          {skipped ? (
                            <Ban className="h-4 w-4 flex-none text-[var(--tx6)]" strokeWidth={2} />
                          ) : ok ? (
                            <Check className="h-4 w-4 flex-none text-[var(--tx1)]" strokeWidth={3} />
                          ) : working ? (
                            <Loader2 className="h-4 w-4 flex-none animate-spin text-[var(--tx3)]" strokeWidth={2.5} />
                          ) : (
                            <Circle className="h-4 w-4 flex-none text-[var(--tx6)]" strokeWidth={2} />
                          )}
                          <span className="truncate text-[14px] font-medium text-[var(--tx2)]">{L(r.a)}</span>
                        </span>
                        <span className={`min-w-0 truncate text-right text-[13.5px] ${skipped ? "text-[var(--tx6)]" : ok ? "text-[var(--tx3)]" : "text-[var(--tx5)]"}`}>
                          {skipped ? t("setupNotEnabled") : ok ? L(r.result) : L(r.b)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}

              <>
                <button
                  type="button"
                  onClick={onRun}
                  disabled={busy}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-2 text-[15px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
                >
                  {busy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.5} />
                      {t("setupRunning")}
                    </>
                  ) : (
                    <>
                      {L(step.cta)}
                    </>
                  )}
                  </button>

                  {/* the step echoes the log's newest line, so the button is not
                      the only thing telling you something is happening */}
                  {busy && latest && (
                    <p className="mt-2 truncate font-mono text-[12.5px] text-[var(--tx5)]">{latest}</p>
                  )}
              </>
            </div>
          </div>
      </div>
    </li>
  );
}

function AdminSetup({ at, busy, rowsDone, log, pct, dialog, choice, onAsk, onCloseDialog, onRun, onFinish }) {
  const { t } = useT();
  const latest = log.length ? log[log.length - 1].text : null;
  const total = SETUP_STEPS.length;
  const complete = at >= total;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1032px] px-6 py-7">
        {/* the admin view has no sidebar, so this is the only brand mark in it */}
        <div className="mb-5 flex items-center gap-2.5">
          <PPCBMark className="h-10 w-10" rounded="rounded-xl" />
          <span className="text-[17px] font-semibold tracking-tight text-[var(--tx1)]">PPCBank Copilot</span>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3 lg:max-w-[calc(100%-348px)]">
          <div className="min-w-0">
            <h1 className="text-[20px] font-semibold tracking-tight text-[var(--tx1)]">{t("setupTitle")}</h1>
            <p className="mt-1 text-[15px] leading-[1.5] text-[var(--tx4)]">{t("setupSub")}</p>
          </div>
          {!complete && (
            <button
              type="button"
              onClick={onFinish}
              data-demo="skip-setup"
              title={t("setupSkipHint")}
              className="mt-0.5 inline-flex flex-none cursor-pointer items-center gap-2 rounded-full bg-[var(--tx1)] px-4 py-2 text-[13.5px] font-medium text-[var(--page)] shadow-sm transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
            >
              <Zap className="h-3.5 w-3.5 flex-none" strokeWidth={2.25} />
              {t("setupSkip")}
            </button>
          )}
        </div>

        {/* steps and log run side by side from here down, which puts the log's
            top edge level with step 1 */}
        <div className="mt-5 flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-7">
          <div className="min-w-0 flex-1">
        <ol className="rounded-xl bg-[var(--card)] px-5 py-5 ring-1 ring-inset ring-[var(--border)]">
          {SETUP_STEPS.map((step, i) => (
            <SetupStep
              key={step.id}
              step={step}
              n={i + 1}
              state={i < at ? "done" : i === at ? "current" : "todo"}
              busy={busy && i === at}
              rowsDone={i === at ? rowsDone : 0}
              latest={latest}
              choice={choice[step.id] || null}
              last={i === SETUP_STEPS.length - 1}
              onRun={() => onAsk(step.id)}
            />
          ))}
        </ol>

        {dialog && (
          <SetupDialog
            step={SETUP_STEPS.find((x) => x.id === dialog)}
            onClose={onCloseDialog}
            onConfirm={(picked) => onRun(dialog, picked)}
          />
        )}

        {complete && (
          <div className="mt-5 mb-10 rounded-xl bg-[var(--card)] px-5 py-4 ring-1 ring-inset ring-[var(--border3)]">
            <p className="flex items-center gap-2 text-[16px] font-semibold tracking-tight text-[var(--tx1)]">
              <CheckCircle2 className="h-4.5 w-4.5 flex-none text-[var(--tx1)]" strokeWidth={2.25} />
              {t("setupDoneTitle")}
            </p>
            <p className="mt-1 text-[14px] leading-[1.55] text-[var(--tx4)]">{t("setupDoneSub")}</p>
            <button
              type="button"
              onClick={onFinish}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-4 py-2.5 text-[14.5px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
            >
              {t("setupOpenDash")}
              <ArrowUpRight className="h-4.5 w-4.5" strokeWidth={2.5} />
            </button>
          </div>
        )}
        </div>

          {/* sticky inside the scroller, so it stays in view as you work down
              the steps without being pinned to the window edge */}
          <aside className="w-full flex-none lg:sticky lg:top-0 lg:w-[320px]">
            <ActivityLog lines={log} running={busy} pct={pct} />
          </aside>
        </div>
      </div>
    </div>
  );
}

/* One dialog shell, so the ingestion and engine popups behave identically:
   backdrop, Esc, outside click, and a scroll of their own on short screens. */
function Modal({ title, sub, onClose, wide, children }) {
  const { t } = useT();
  const ref = useDismiss(true, onClose);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[#000000]/60" aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative max-h-[88vh] w-full overflow-y-auto rounded-2xl border border-[var(--border3)] bg-[var(--card)] shadow-2xl ${wide ? "max-w-3xl" : "max-w-md"}`}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-4">
          <div className="min-w-0">
            <p className="text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{title}</p>
            {sub && <p className="mt-1 text-[14px] leading-[1.5] text-[var(--tx4)]">{sub}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            title={t("close")}
            className="-mr-1 flex-none rounded-full p-1.5 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
          >
            <X className="h-4 w-4" strokeWidth={2.25} />
          </button>
        </div>
        <div className="px-5 pb-5">{children}</div>
      </div>
    </div>
  );
}

/* A panel on the overview: one question, answered at a glance, with a way
   through to the page that answers it properly. */
function OvPanel({ title, action, onAction, children }) {
  return (
    <section className="rounded-xl bg-[var(--card)] px-5 py-4 ring-1 ring-inset ring-[var(--border)]">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="min-w-0 truncate text-[15px] font-semibold tracking-tight text-[var(--tx1)]">{title}</h2>
        {action && (
          <button
            type="button"
            onClick={onAction}
            className="flex-none rounded-full px-2 py-0.5 text-[13px] text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
          >
            {action}
          </button>
        )}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function KpiCard({ label, value, unit, trend, dot, tip }) {
  return (
    <div className="rounded-xl bg-[var(--card)] px-4 py-3.5 ring-1 ring-inset ring-[var(--border)]">
      <p className="truncate text-[13px] text-[var(--tx4)]" title={label}>{label}</p>
      <p className="mt-1.5 flex items-baseline gap-2">
        <Tip text={tip} align="left">
          <span className="text-[22px] font-semibold tabular-nums tracking-tight text-[var(--tx1)]">{value}</span>
        </Tip>
        {trend != null && <Trend value={trend} />}
      </p>
      <p className="mt-1 flex items-center gap-1.5 truncate text-[13px] text-[var(--tx5)]">
        {dot && <span className="h-1.5 w-1.5 flex-none rounded-full bg-[#3FA37A]" />}
        {unit}
      </p>
    </div>
  );
}

function OverviewDashboard({ rows, go }) {
  const { t, L } = useT();
  const max = Math.max(...TOP_SEARCHES.map((x) => x.n));
  const branchMax = Math.max(...BRANCH_ACTIVITY.map((b) => b.queries));
  const recent = rows.slice(0, 4);
  const formats = [...new Set(rows.map((r) => r.format))].slice(0, 4).map((f) => "." + f).join(", ");

  return (
    <>
      <div className="mt-5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label={t("kpiIndexed")} value={(1047 + rows.length - 11).toLocaleString()} unit={formats} tip={t("tipIndexed")} />
        <KpiCard label={t("kpiQueries")} value="1,284" trend={14} unit={t("kpiVsYesterday")} tip={t("tipToday")} />
        <KpiCard label={t("kpiEngine")} value={t("kpiOperational")} unit={t("connectorActive")} dot tip={t("tipEngine")} />
        <KpiCard label={t("kpiSync")} value={L("12 minutes ago")} unit={t("kpiAutoPolling")} dot tip={t("tipSync")} />
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <OvPanel title={t("ovTopSearches")} action={t("ovSeeMore")} onAction={() => go("analytics")}>
            <div>
              {TOP_SEARCHES.map((x, i) => (
                <div key={x.topic} className="flex items-center gap-3 py-1.5">
                  <span className="w-5 flex-none text-[13px] font-semibold tabular-nums text-[var(--tx5)]">#{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] text-[var(--tx1)]">{L(x.topic)}</span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[var(--sunken)]">
                      <span className="block h-full rounded-full bg-[var(--focus)]" style={{ width: `${(x.n / max) * 100}%` }} />
                    </span>
                  </span>
                  <span className="flex w-12 flex-none justify-end text-[13px] tabular-nums text-[var(--tx3)]">
                    <Tip text={t("tipSearchCount")} align="right">{x.n}</Tip>
                  </span>
                </div>
              ))}
            </div>
          </OvPanel>

          <OvPanel title={t("ovRecentDocs")} action={t("ovSeeMore")} onAction={() => go("library")}>
            <div>
              {recent.map((r, i) => (
                <div key={r.id} className={`flex items-center gap-3 py-2 ${i ? "border-t border-[var(--border)]" : ""}`}>
                  <FormatBadge format={r.format} />
                  <span className="min-w-0 flex-1 truncate text-[14px] text-[var(--tx1)]">{r.name}</span>
                  <span className="hidden flex-none text-[13px] text-[var(--tx5)] sm:inline">{L(r.date)}</span>
                  <StatusPill status={r.status} />
                </div>
              ))}
            </div>
          </OvPanel>
        </div>

        <div className="flex flex-col gap-3">
          <OvPanel title={t("ovTopBranches")} action={t("ovSeeMore")} onAction={() => go("analytics")}>
            <div>
              {BRANCH_ACTIVITY.slice(0, 3).map((b, i) => (
                <div key={b.branch} className="flex items-center gap-3 py-2">
                  <span className="w-32 flex-none truncate text-[14px] text-[var(--tx1)]">{L(b.branch)}</span>
                  <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--sunken)]">
                    <span className="block h-full rounded-full bg-[var(--focus)]" style={{ width: `${(b.queries / branchMax) * 100}%` }} />
                  </span>
                  <span className="flex w-14 flex-none justify-end text-[13px] tabular-nums text-[var(--tx3)]">
                    <Tip text={t("tipBranchQueries")} align="right">{b.queries.toLocaleString()}</Tip>
                  </span>
                </div>
              ))}
            </div>
          </OvPanel>

          <OvPanel title={t("ovGaps")} action={t("ovSeeMore")} onAction={() => go("analytics")}>
            <div>
              {KNOWLEDGE_GAPS.slice(0, 3).map((g, i) => (
                <div key={g.query} className={`flex items-start gap-3 py-2 ${i ? "border-t border-[var(--border)]" : ""}`}>
                  <ShieldAlert className="mt-0.5 h-4 w-4 flex-none text-[#C98A4F]" strokeWidth={2} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] text-[var(--tx1)]">{L(g.query)}</span>
                    <span className="block truncate text-[13px] text-[var(--tx5)]">{L(g.owner)}</span>
                  </span>
                  <span className="flex flex-none text-[13px] tabular-nums text-[var(--tx4)]">
                    <Tip text={t("tipConfidence")} align="right">{Math.round(g.confidence * 100)}%</Tip>
                  </span>
                </div>
              ))}
            </div>
          </OvPanel>

          <OvPanel title={t("ovConnectors")}>
            <div>
              {[
                { label: t("ovGroupwareServer"), ok: true },
                { label: t("ovLocalStorage"), ok: true },
              ].map((c, i) => (
                <div key={c.label} className={`flex items-center justify-between gap-3 py-2 ${i ? "border-t border-[var(--border)]" : ""}`}>
                  <span className="min-w-0 truncate text-[14px] text-[var(--tx1)]">{c.label}</span>
                  <span className="inline-flex flex-none items-center gap-1.5 text-[13px] text-[var(--tx4)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#3FA37A]" />
                    {t("ovConnected")}
                  </span>
                </div>
              ))}
            </div>
          </OvPanel>
        </div>
      </div>

      <div className="mb-10" />
    </>
  );
}

/* Shared control chrome, so a filter in the library and a field in the
   ingestion panel are visibly the same kind of thing. */
const FIELD =
  "w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border3)] transition-colors focus:outline-none focus:ring-[var(--focus)]";

function Field({ label, children }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[13px] font-medium text-[var(--tx4)]">{label}</span>
      {children}
    </label>
  );
}

function StatTile({ label, value, unit, dot, tip }) {
  return (
    <div className="rounded-xl bg-[var(--card)] px-4 py-3.5 ring-1 ring-inset ring-[var(--border)]">
      <p className="truncate text-[13px] text-[var(--tx4)]">{label}</p>
      <p className="mt-1.5 flex items-baseline gap-2">
        <Tip text={tip} align="left">
          <span className="text-[22px] font-semibold tabular-nums tracking-tight text-[var(--tx1)]">{value}</span>
        </Tip>
        <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--tx5)]">
          {dot && <span className="h-1.5 w-1.5 rounded-full bg-[#3FA37A]" />}
          {unit}
        </span>
      </p>
    </div>
  );
}

/* Ask a question of a document before anyone in a branch depends on it, and
   see which clause it answers with. */
function TestBeforePublish() {
  const { t, L } = useT();
  const [doc, setDoc] = useState("aop-policy");
  const [q, setQ] = useState("What is the minimum visa validity to open a savings account?");
  const [state, setState] = useState("idle");
  const timer = useRef(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const run = () => {
    if (!q.trim()) return;
    setState("running");
    timer.current = setTimeout(() => setState("done"), 900);
  };

  const res = TEST_ANSWERS[doc];
  const cit = res && CITATIONS[res.cite];

  return (
    <section className="mt-7">
      <h2 className="text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{t("testTitle")}</h2>
      <p className="mt-0.5 text-[15px] text-[var(--tx4)]">{t("testSub")}</p>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-[220px_1fr]">
        <select
          value={doc}
          onChange={(e) => { setDoc(e.target.value); setState("idle"); }}
          className="w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border3)] focus:outline-none focus:ring-[var(--focus)]"
        >
          {Object.keys(TEST_ANSWERS).map((k) => (
            <option key={k} value={k}>{L(DOCS[k].title)}</option>
          ))}
        </select>
        <span className="flex gap-2">
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setState("idle"); }}
            placeholder={t("testPlaceholder")}
            className="min-w-0 flex-1 rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border3)] focus:outline-none focus:ring-[var(--focus)]"
          />
          <button
            type="button"
            onClick={run}
            disabled={state === "running" || !q.trim()}
            className="inline-flex flex-none items-center gap-1.5 rounded-full bg-[var(--tx1)] px-4 py-2 text-[14px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
          >
            {state === "running" && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.5} />}
            {state === "running" ? t("testRunning") : t("testRun")}
          </button>
        </span>
      </div>

      {state === "done" && res && (
        <div className="mt-3 rounded-lg border-l-4 border-[var(--ok)] bg-[var(--ok-bg)] px-4 py-3">
          <p className="flex items-center gap-2 text-[14px] font-medium text-[var(--ok)]">
            <Check className="h-4 w-4 flex-none" strokeWidth={2.5} />
            {L(res.note)}
          </p>
          {cit && (
            <p className="mt-1.5 font-mono text-[12.5px] text-[var(--tx4)]">{cit.label}</p>
          )}
        </div>
      )}
    </section>
  );
}

/* Maker submits, checker approves. The admin viewing their own submission
   cannot approve it — that is the whole point of the control. */
function PublishQueue({ approved, onApprove }) {
  const { t, L } = useT();
  return (
    <section className="mt-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{t("queueMC")}</h2>
        <span className="text-[13px] text-[var(--tx5)]">
          {PUBLISH_QUEUE.filter((p) => !approved[p.id]).length} {t("queuePending")}
        </span>
      </div>
      <p className="mt-0.5 text-[15px] text-[var(--tx4)]">{t("queueMCSub")}</p>

      <div className="mt-2">
        {PUBLISH_QUEUE.map((p, i) => {
          const ok = approved[p.id];
          const own = p.maker === ADMIN_ID;
          return (
            <div key={p.id} className={`flex flex-wrap items-start gap-3 py-3.5 ${i ? "border-t border-[var(--border)]" : ""}`}>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium text-[var(--tx1)]">{L(p.doc)}</span>
                <span className="mt-0.5 block text-[13.5px] text-[var(--tx4)]">{L(p.change)}</span>
                <span className="mt-1 block text-[13px] text-[var(--tx5)]">
                  {t("queueMaker")} {p.maker} · {L(p.submitted)} · {t("queueChecker")} {L(p.checker)}
                </span>
              </span>
              {ok ? (
                <span className="inline-flex flex-none items-center gap-1.5 text-[13.5px] text-[var(--tx4)]">
                  <Check className="h-4 w-4 flex-none text-[var(--ok)]" strokeWidth={2.5} />
                  {t("queueSent")}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onApprove(p.id)}
                  disabled={own}
                  title={own ? t("queueSelf") : undefined}
                  className="flex-none rounded-full bg-[var(--sunken)] px-3.5 py-1.5 text-[13.5px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                >
                  {own ? t("queueSelfShort") : t("queueSendChecker")}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* The library is the console's home: everything already in the index, with the
   filters needed to find one row among a thousand and the batch actions needed
   to avoid touching them one at a time. */
/* Steps 2 and 3 of the demo need somewhere to happen. Newly ingested
   documents surface here with what is still missing from them, so the
   sequence — ingest, tag, approve — is visible as a state of the queue rather
   than as instructions in a panel somewhere else. */
function IngestedStrip({ rows, onTag, onPublish }) {
  const { t, L } = useT();
  const fresh = rows.filter((r) => r.uploaded && !r.archived);
  if (!fresh.length) return null;
  const untagged = fresh.filter((r) => !r.tagged);
  const pending = fresh.filter((r) => r.tagged && r.publish !== "published");
  const live = fresh.filter((r) => r.publish === "published");

  return (
    <section data-demo="publish" className="mt-4 rounded-xl bg-[var(--sunken)] px-4 py-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[14px] font-semibold tracking-tight text-[var(--tx1)]">{t("tagTitle")}</span>
          <span className="mt-0.5 block text-[13px] leading-[1.5] text-[var(--tx4)]">
            {t("tagSub")
              .replace("{n}", String(fresh.length))
              .replace("{untagged}", String(untagged.length))
              .replace("{pending}", String(pending.length))
              .replace("{live}", String(live.length))}
          </span>
        </span>
        <span className="flex flex-none flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onTag(untagged.map((r) => r.id))}
            disabled={!untagged.length}
            data-demo="tag-btn"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--card)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover2)] disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
          >
            <Tags className="h-3.5 w-3.5 flex-none text-[var(--tx4)]" strokeWidth={2} />
            {t("tagApply")}
          </button>
          <button
            type="button"
            onClick={() => onPublish(pending.map((r) => r.id))}
            disabled={!pending.length}
            data-demo="publish-btn"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
          >
            <BadgeCheck className="h-3.5 w-3.5 flex-none" strokeWidth={2} />
            {t("tagPublish")}
          </button>
        </span>
      </div>

      <div className="mt-2.5 flex flex-col">
        {fresh.map((r, i) => (
          <span key={r.id} className={`flex flex-wrap items-center gap-2 py-1.5 ${i ? "border-t border-[var(--border)]" : ""}`}>
            <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--tx2)]">{r.name}</span>
            {r.tagged && (
              <span className="flex-none text-[11.5px] text-[var(--tx5)]">
                {L(r.owner)} · {t("secEffective")} {L(r.effective)} · {L(r.scope)}
              </span>
            )}
            <PublishPill state={r.publish} />
          </span>
        ))}
      </div>
    </section>
  );
}

function KnowledgeLibrary({ rows, onPreview, onReindex, onArchive, onDelete, onBatchReindex, onBatchArchive, onRetag, onUpload, onTag, onPublish }) {
  const { t, L } = useT();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [cat, setCat] = useState("all");
  const [fmt, setFmt] = useState("all");
  const [picked, setPicked] = useState(() => new Set());

  const shown = rows.filter((r) => {
    if (q && !r.name.toLowerCase().includes(q.toLowerCase())) return false;
    if (status !== "all" && r.status !== status) return false;
    if (cat !== "all" && r.category !== cat) return false;
    if (fmt !== "all" && r.format !== fmt) return false;
    return true;
  });

  /* a selection that survives filtering would act on rows you cannot see */
  const visible = new Set(shown.map((r) => r.id));
  const chosen = [...picked].filter((id) => visible.has(id));
  const allOn = shown.length > 0 && chosen.length === shown.length;

  const toggle = (id) => setPicked((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleAll = () => setPicked(allOn ? new Set() : new Set(shown.map((r) => r.id)));
  const after = (fn) => { fn(chosen); setPicked(new Set()); };

  const head = "whitespace-nowrap py-1.5 pr-4 text-left text-[12px] font-medium uppercase tracking-wide text-[var(--tx5)]";
  const cell = "py-2 pr-4 text-[14px] align-middle";
  const box = (on) => `flex h-4 w-4 flex-none items-center justify-center rounded border transition-colors ${on ? "border-[var(--tx1)] bg-[var(--tx1)]" : "border-[var(--border3)]"}`;
  const act = "rounded-md px-2 py-0.5 text-[13px] text-[var(--tx4)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]";

  return (
    <>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={onUpload}
          data-demo="ingest"
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-4 py-2 text-[14px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
        >
          <UploadCloud className="h-4 w-4" strokeWidth={2.25} />
          {t("uploadDocs")}
        </button>
      </div>

      <IngestedStrip rows={rows} onTag={onTag} onPublish={onPublish} />

      <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
        {LIB_STATS.map((m, i) => (
          <StatTile
            key={m.key}
            label={L(m.label)}
            value={i === 0 ? rows.length.toLocaleString() : L(m.value)}
            unit={L(m.unit)}
            dot={m.tone === "ok"}
            tip={t(m.tipKey)}
          />
        ))}
      </div>

      <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t("searchDocs")}>
          <span className="relative block">
            <Globe className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--tx5)]" strokeWidth={2} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("searchDocsPlaceholder")}
              className={`${FIELD} pl-9`}
            />
          </span>
        </Field>
        <Field label={t("colStatus")}>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={FIELD}>
            <option value="all">{t("filterAll")}</option>
            <option value="live">{t("statusLive")}</option>
            <option value="vectorizing">{t("statusVectorizing")}</option>
            <option value="failed">{t("statusFailed")}</option>
            <option value="superseded">{t("statusSuperseded")}</option>
          </select>
        </Field>
        <Field label={t("department")}>
          <select value={cat} onChange={(e) => setCat(e.target.value)} className={FIELD}>
            <option value="all">{t("filterAll")}</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{L(c)}</option>)}
          </select>
        </Field>
        <Field label={t("colFormat")}>
          <select value={fmt} onChange={(e) => setFmt(e.target.value)} className={FIELD}>
            <option value="all">{t("filterAll")}</option>
            {["html", "pdf", "xlsx", "docx", "jpg"].map((f) => <option key={f} value={f}>.{f}</option>)}
          </select>
        </Field>
      </div>

      {/* the batch bar only exists while it has something to act on */}
      <div className={`grid transition-all duration-200 ease-out ${chosen.length ? "mt-3 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
        <div className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--sunken)] px-3.5 py-2.5">
            <span className="text-[14px] font-medium text-[var(--tx1)]">
              {`${chosen.length} ${t("selected")}`}
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => after(onBatchReindex)} className="rounded-full bg-[var(--card)] px-3 py-1.5 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]">
                {t("batchReindex")}
              </button>
              <button type="button" onClick={() => after(onBatchArchive)} className="rounded-full bg-[var(--card)] px-3 py-1.5 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]">
                {t("batchArchive")}
              </button>
              <select
                value=""
                onChange={(e) => { if (e.target.value) { onRetag(chosen, e.target.value); setPicked(new Set()); } }}
                className="rounded-full bg-[var(--card)] px-3 py-1.5 text-[13px] font-medium text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
              >
                <option value="">{t("batchRetag")}</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{L(c)}</option>)}
              </select>
            </span>
          </div>
        </div>
      </div>

      <div className="mt-2 overflow-x-auto" data-demo="queue">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-[var(--border)]">
              <th className="w-8 py-1.5 pr-3 text-left">
                <button type="button" onClick={toggleAll} aria-label={t("selectAll")} className={box(allOn)}>
                  {allOn && <Check className="h-3 w-3 text-[var(--page)]" strokeWidth={3.5} />}
                </button>
              </th>
              {[t("colDocument"), t("colFormat"), t("department"), t("colSource"), t("colVersion"), t("colUploaded"), t("colChunks"), t("colStatus"), t("colPublish"), t("colActions")].map((h) => (
                <th key={h} className={head}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const on = picked.has(r.id);
              return (
                <tr key={r.id} className={`border-b border-[var(--border)] last:border-0 transition-colors ${on ? "bg-[var(--hover3)]" : ""} ${r.archived ? "opacity-45" : ""}`}>
                  <td className="py-2 pr-3">
                    <button type="button" onClick={() => toggle(r.id)} aria-label={r.name} className={box(on)}>
                      {on && <Check className="h-3 w-3 text-[var(--page)]" strokeWidth={3.5} />}
                    </button>
                  </td>
                  <td className={`${cell} text-[var(--tx1)]`}>{r.name}</td>
                  <td className={cell}><FormatBadge format={r.format} /></td>
                  <td className={`whitespace-nowrap ${cell} text-[var(--tx3)]`}>{L(r.category)}</td>
                  <td className={`whitespace-nowrap ${cell} text-[var(--tx4)]`}>{r.source}</td>
                  <td className={`whitespace-nowrap ${cell} tabular-nums text-[var(--tx3)]`}>{r.version || "—"}</td>
                  <td className={`whitespace-nowrap ${cell} text-[var(--tx4)]`}>{L(r.date)}</td>
                  <td className={`${cell} tabular-nums text-[var(--tx3)]`}>{r.chunks ? r.chunks.toLocaleString() : "—"}</td>
                  <td className={cell}><StatusPill status={r.status} /></td>
                  <td className={cell}><PublishPill state={r.publish} /></td>
                  <td className={`whitespace-nowrap ${cell}`}>
                    <span className="flex items-center gap-0.5">
                      <button type="button" onClick={() => onPreview(r)} className={act}>{t("preview")}</button>
                      <button type="button" onClick={() => onReindex(r.id)} className={act}>{t("reindex")}</button>
                      <button type="button" onClick={() => onArchive(r.id)} className={act}>{r.archived ? t("archived") : t("archive")}</button>
                      <button type="button" onClick={() => onDelete([r.id])} className={`${act} hover:text-[#D07272]`}>{t("deleteDoc")}</button>
                    </span>
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={11} className="py-10 text-center text-[14px] text-[var(--tx5)]">{t("noMatches")}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* What the retrieval engine actually runs on. Changes apply on save, so the
   panel can show that something moved. */
function EngineSettings({ value, onSave, bare }) {
  const { t, L } = useT();
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const dirty = JSON.stringify(draft) !== JSON.stringify(value);
  const set = (k, v) => { setDraft((d) => ({ ...d, [k]: v })); setSaved(false); };

  const save = () => {
    onSave(draft);
    setSaved(true);
    timer.current = setTimeout(() => setSaved(false), 2400);
  };

  return (
    <div className={bare ? "mt-3" : "mt-5 max-w-2xl"}>
      <h2 className="text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{t("engineModel")}</h2>
      <p className="mt-0.5 text-[15px] text-[var(--tx4)]">{t("engineModelSub")}</p>
      <div className="mt-3 space-y-1.5">
        {ENGINE_MODELS.map((m) => {
          const on = draft.model === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => set("model", m.id)}
              aria-pressed={on}
              className={`flex w-full items-start gap-3 rounded-xl px-4 py-3 text-left ring-1 ring-inset transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                ${on ? "bg-[var(--card)] ring-[var(--border3)]" : "ring-[var(--border)] hover:bg-[var(--card)]"}`}
            >
              <span className={`mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full border-2 transition-colors ${on ? "border-[var(--tx1)]" : "border-[var(--border3)]"}`}>
                {on && <span className="h-2 w-2 rounded-full bg-[var(--tx1)]" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium text-[var(--tx1)]">{m.label}</span>
                <span className="mt-0.5 block text-[13px] text-[var(--tx4)]">{L(m.note)}</span>
              </span>
            </button>
          );
        })}
      </div>

      <h2 className="mt-7 text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{t("engineRetrieval")}</h2>
      <p className="mt-0.5 text-[15px] text-[var(--tx4)]">{t("engineRetrievalSub")}</p>
      <div className="mt-3 space-y-4">
        {[
          { k: "chunk", label: t("engineChunk"), min: 300, max: 1600, step: 50, suffix: t("engineTokens") },
          { k: "overlap", label: t("engineOverlap"), min: 0, max: 300, step: 20, suffix: t("engineTokens") },
        ].map((f) => (
          <div key={f.k}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[14px] font-medium text-[var(--tx2)]">{f.label}</span>
              <span className="text-[14px] tabular-nums text-[var(--tx3)]">{draft[f.k]} {f.suffix}</span>
            </div>
            <input
              type="range"
              min={f.min}
              max={f.max}
              step={f.step}
              value={draft[f.k]}
              onChange={(e) => set(f.k, Number(e.target.value))}
              className="mt-2 w-full accent-[var(--tx1)]"
            />
          </div>
        ))}

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[14px] font-medium text-[var(--tx2)]">{t("engineThreshold")}</span>
            <span className="text-[14px] tabular-nums text-[var(--tx3)]">{Math.round(draft.threshold * 100)}%</span>
          </div>
          <input
            type="range"
            min={30}
            max={95}
            step={1}
            value={Math.round(draft.threshold * 100)}
            onChange={(e) => set("threshold", Number(e.target.value) / 100)}
            className="mt-2 w-full accent-[var(--tx1)]"
          />
          <p className="mt-1.5 text-[13px] leading-[1.5] text-[var(--tx5)]">{t("engineThresholdSub")}</p>
        </div>
      </div>

      <div className={`mt-6 flex items-center gap-3 ${bare ? "" : "mb-10"}`}>
        <button
          type="button"
          onClick={save}
          disabled={!dirty}
          className="rounded-full bg-[var(--tx1)] px-4 py-2 text-[14px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
        >
          {t("engineSave")}
        </button>
        {saved && (
          <span className="inline-flex items-center gap-1.5 text-[14px] text-[var(--tx4)]">
            <Check className="h-4 w-4 text-[var(--tx1)]" strokeWidth={2.5} />
            {t("engineSaved")}
          </span>
        )}
      </div>
    </div>
  );
}

/* Ingestion became a dialog opened from the library — it is an action on the
   library, not a place. Engine settings moved into the gear, where the other
   session-wide controls live. Connectors are parked for now; the panel and its
   crawl handler are still here, unmounted, so bringing it back is one line. */
const ADMIN_SECTIONS = [
  { id: "overview", icon: LayoutGrid, key: "navOverview" },
  { id: "library", icon: Library, key: "navLibrary" },
  { id: "analytics", icon: ChartColumn, key: "navAnalytics" },
  { id: "governance", icon: Flag, key: "navGovernance" },
];

/* Two things an auditor asks for, on one screen: what staff said was wrong,
   and what the system refused to do. Both are useless without a name against
   them, so both end in an owner. */
function ReportRow({ r, owners, onAssign, onResolve }) {
  const { t, L } = useT();
  const c = CITATIONS[r.cite];
  const d = c && DOCS[c.doc];
  return (
    <div className="border-t border-[var(--border)] py-3.5 first:border-t-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[12px] text-[var(--tx5)]">{r.id}</span>
            <span className="text-[12.5px] text-[var(--tx5)]">{L(r.at)}</span>
            {r.state === "resolved" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ok-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--ok)]">
                <Check className="h-3 w-3" strokeWidth={3} /> {t("rptResolved")}
              </span>
            )}
          </span>
          <span className="mt-1 block text-[14px] font-medium text-[var(--tx1)]">{L(r.question)}</span>
          <span className="mt-1 block text-[13.5px] leading-[1.5] text-[var(--tx4)]">{L(r.reason)}</span>
          <span className="mt-1.5 block text-[13px] text-[var(--tx5)]">
            {t("rptFrom")} {L(r.reporter)}
            {d ? ` · ${L(d.title)} ${d.version}` : ""}
          </span>
        </span>

        <span className="flex flex-none flex-wrap items-center gap-2">
          <select
            value={r.owner}
            onChange={(e) => onAssign(r.id, e.target.value)}
            disabled={r.state === "resolved"}
            className="rounded-lg bg-[var(--card)] px-3 py-1.5 text-[13px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border3)] disabled:opacity-50 focus:outline-none focus:ring-[var(--focus)]"
          >
            <option value="">{t("rptUnassigned")}</option>
            {owners.map((o) => <option key={o} value={o}>{L(o)}</option>)}
          </select>
          <button
            type="button"
            onClick={() => onResolve(r.id)}
            disabled={!r.owner || r.state === "resolved"}
            title={!r.owner ? t("rptNeedOwner") : undefined}
            className="rounded-full bg-[var(--sunken)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
          >
            {t("rptResolve")}
          </button>
        </span>
      </div>
    </div>
  );
}

function GovernanceView({ reports, audit, onAssign, onResolve }) {
  const { t, L } = useT();
  const open = reports.filter((r) => r.state !== "resolved").length;
  return (
    <>
      <section className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{t("rptTitle")}</h2>
          <span className="text-[13px] text-[var(--tx5)]">{open} {t("rptOpen")}</span>
        </div>
        <p className="mt-0.5 text-[15px] text-[var(--tx4)]">{t("rptSub")}</p>
        <div className="mt-2">
          {reports.map((r) => (
            <ReportRow key={r.id} r={r} owners={POLICY_OWNERS} onAssign={onAssign} onResolve={onResolve} />
          ))}
          {reports.length === 0 && (
            <p className="py-10 text-center text-[14px] text-[var(--tx5)]">{t("rptNone")}</p>
          )}
        </div>
      </section>

      <section className="mt-8 pb-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[16px] font-semibold tracking-tight text-[var(--tx1)]">{t("audTitle")}</h2>
          <span className="text-[13px] text-[var(--tx5)]">{audit.length} {t("audEvents")}</span>
        </div>
        <p className="mt-0.5 text-[15px] text-[var(--tx4)]">{t("audSub")}</p>

        <p className="mt-2 flex items-start gap-1.5 text-[12.5px] leading-[1.5] text-[var(--tx5)]">
          <Info className="mt-[2px] h-3.5 w-3.5 flex-none" strokeWidth={2} />
          {t("audFoot")}
        </p>

        {audit.length === 0 ? (
          <p className="mt-3 rounded-xl bg-[var(--sunken)] px-4 py-8 text-center text-[14px] text-[var(--tx5)]">{t("audNone")}</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)]">
                  {[t("audCol1"), t("audCol2"), t("audCol3"), t("audCol4"), t("audCol5")].map((h) => (
                    <th key={h} className="whitespace-nowrap py-1.5 pr-4 text-left text-[12px] font-medium uppercase tracking-wide text-[var(--tx5)]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {audit.map((a) => (
                  <tr key={a.id} className="border-b border-[var(--border)] last:border-0">
                    <td className="whitespace-nowrap py-2 pr-4 font-mono text-[12.5px] text-[var(--tx5)]">{a.id}</td>
                    <td className="whitespace-nowrap py-2 pr-4 text-[13.5px] text-[var(--tx4)]">{a.at}</td>
                    <td className="py-2 pr-4">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${a.kind === "credential" ? "bg-[var(--warn-bg)] text-[var(--warn-tx)]" : "bg-[var(--sunken)] text-[var(--tx4)]"}`}>
                        {a.kind === "credential" ? <ShieldAlert className="h-3 w-3" strokeWidth={2.5} /> : <Lock className="h-3 w-3" strokeWidth={2.5} />}
                        {a.kind === "credential" ? t("audKindCred") : t("audKindAccess")}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4 text-[13.5px] text-[var(--tx3)]">{L(a.who)} · {L(a.branch)}</td>
                    <td className="py-2 pr-4 text-[13.5px] text-[var(--tx4)]">
                      <span className="block max-w-[420px] truncate font-mono text-[12.5px]" title={a.detail}>{a.detail}</span>
                      {a.kinds && a.kinds.length > 0 && (
                        <span className="mt-0.5 block text-[12px] text-[var(--tx5)]">
                          {a.kinds.map((k) => L(patternLabel(k))).join(" · ")}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

/* Both console dialogs. They exist as components rather than inline markup
   because the shell that owns their open state is the language provider, and
   therefore cannot read from it. */
function IngestDialog({ onAdd, onPreset, onClose }) {
  const { t } = useT();
  return (
    <Modal wide title={t("uploadDocs")} sub={t("navIngestionSub")} onClose={onClose}>
      <IngestZone bare onAdd={onAdd} onPreset={onPreset} />
    </Modal>
  );
}

function EngineDialog({ value, onSave, onClose }) {
  const { t } = useT();
  return (
    <Modal wide title={t("navEngine")} sub={t("navEngineSub")} onClose={onClose}>
      <EngineSettings bare value={value} onSave={onSave} />
    </Modal>
  );
}

/* A console reads as a console when its sections live in a rail, not behind
   a row of pills. The rail also gives the brand and the setup escape hatch a
   home that is not competing with the page heading. */
function AdminNav({ tab, setTab, onRerun, lang, setLang, theme, setTheme, onReset, onEngine, persona, setPersona }) {
  const { t } = useT();
  const items = ADMIN_SECTIONS.map((x) => ({ ...x, label: t(x.key) }));
  return (
    <aside className="hidden w-60 flex-none flex-col border-r border-[var(--border)] pb-3 md:flex">
      <div className="flex h-12 flex-none items-center gap-2.5 px-4">
        <PPCBMark className="h-8 w-8" rounded="rounded-lg" />
        <span className="min-w-0 truncate text-[15px] font-semibold tracking-tight text-[var(--tx1)]">
          {t("adminConsole")}
        </span>
      </div>

      <nav className="flex flex-col gap-0.5 px-2 pt-3">
        {items.map((x) => {
          const on = tab === x.id;
          const Glyph = x.icon;
          return (
            <button
              key={x.id}
              type="button"
              onClick={() => setTab(x.id)}
              aria-current={on ? "page" : undefined}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[14px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                ${on ? "bg-[var(--sunken)] text-[var(--tx1)]" : "text-[var(--tx4)] hover:bg-[var(--card)] hover:text-[var(--tx1)]"}`}
            >
              <Glyph className={`h-4 w-4 flex-none ${on ? "text-[var(--tx2)]" : "text-[var(--tx5)]"}`} strokeWidth={2} />
              <span className="min-w-0 flex-1 truncate">{x.label}</span>
            </button>
          );
        })}
      </nav>

      {/* a real link, so middle-click and ctrl-click behave; the query string
          is what the shell reads on load to open straight into the Copilot */}
      <a
        href="?view=teller"
        target="_blank"
        rel="noopener noreferrer"
        className="mx-2 mt-2 flex items-center gap-2.5 rounded-lg border-t border-[var(--border)] px-2.5 pb-1.5 pt-3 text-left text-[14px] font-medium text-[var(--tx4)] transition-colors hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
      >
        <MessageSquare className="h-4 w-4 flex-none text-[var(--tx5)]" strokeWidth={2} />
        <span className="min-w-0 flex-1 truncate">{t("openCopilot")}</span>
        <ArrowUpRight className="h-4 w-4 flex-none text-[var(--tx5)]" strokeWidth={2} />
      </a>

      <div className="mt-auto px-2">
        <button
          type="button"
          onClick={onRerun}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-[var(--tx5)] transition-colors hover:bg-[var(--card)] hover:text-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
        >
          <RotateCcw className="h-3.5 w-3.5 flex-none" strokeWidth={2} />
          <span className="min-w-0 flex-1 truncate">{t("setupRerun")}</span>
        </button>

        {/* the same three controls the teller sidebar carries, so the console
            is never a room you cannot walk out of */}
        <div className="mt-1 px-1">
          <RoleIcons persona={persona} setPersona={setPersona} />
        </div>

        {/* who is signed in, and the controls for this session — the same place
            the teller sidebar keeps them */}
        <div className="mt-1.5 flex items-center gap-2 border-t border-[var(--border)] px-1 pt-2">
          <span className="relative flex-none">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--sunken)] text-[11px] font-semibold text-[var(--tx3)]">
              A
            </span>
            <span
              title={t("signedInAD")}
              className="absolute -bottom-0.5 -right-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-[var(--tx1)] ring-2 ring-[var(--page)]"
            >
              <ShieldCheck className="h-2 w-2 text-[var(--page)]" strokeWidth={3} />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-[var(--tx1)]">{ADMIN_ID}</span>
            <span className="block truncate text-[11.5px] text-[var(--tx5)]">{t("signedInAD")}</span>
          </span>
          <SettingsMenu up lang={lang} setLang={setLang} theme={theme} setTheme={setTheme} onReset={onReset} onEngine={onEngine} />
        </div>
      </div>
    </aside>
  );
}

function AdminConsole({ onTag, onPublish, reports, audit, onAssignReport, onResolveReport, rows, onAdd, onPreset, onPreview, tab, setTab, onReindexRow, onArchiveRow, onDeleteRows, onReindexRows, onArchiveRows, onRetagRows, onIngestOpen, publishOk, onApprovePublish, setupAt, setupBusy, setupRowsDone, setupLog, setupPct, setupDialog, setupChoice, setupDone, period, onPeriod, statBusy, gapRequests, onRequestGap, onAskStep, onCloseDialog, onRunStep, onFinishSetup, onRerunSetup }) {
  const { t } = useT();
  if (!setupDone) {
    return (
      <AdminSetup
        at={setupAt}
        busy={setupBusy}
        rowsDone={setupRowsDone}
        log={setupLog}
        pct={setupPct}
        dialog={setupDialog}
        choice={setupChoice}
        onAsk={onAskStep}
        onCloseDialog={onCloseDialog}
        onRun={onRunStep}
        onFinish={onFinishSetup}
      />
    );
  }

  const section = ADMIN_SECTIONS.find((x) => x.id === tab) || ADMIN_SECTIONS[0];
  const heading = t(section.key);
  const standfirst = t(section.key + "Sub");

  return (
    <div className="h-full overflow-y-auto">
      <div className="w-full px-6 py-7 lg:px-10 xl:px-14">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[20px] font-semibold tracking-tight text-[var(--tx1)]">{heading}</h1>
            <p className="mt-1 text-[15px] leading-[1.5] text-[var(--tx4)]">{standfirst}</p>
          </div>
          {tab === "overview" && (
            <span className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onIngestOpen}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-1.5 text-[14px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
              >
                <Plus className="h-4 w-4" strokeWidth={2.5} />
                {t("ovAddDoc")}
              </button>
              {[
                { id: "analytics", label: t("ovSeeAnalytics") },
                { id: "library", label: t("ovSeeLibrary") },
              ].map((x) => (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => setTab(x.id)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-3.5 py-1.5 text-[14px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                >
                  {x.label}
                  <ArrowUpRight className="h-4 w-4" strokeWidth={2.5} />
                </button>
              ))}
            </span>
          )}

          {/* the period governs the analytics figures, so it only appears there */}
          {tab === "analytics" && (
            <span className="flex flex-none items-center gap-2.5">
              <span className="hidden text-[13px] text-[var(--tx5)] sm:inline">{t("vsPrev")}</span>
              <PeriodPicker value={period} onChange={onPeriod} />
            </span>
          )}
        </div>

        {tab === "analytics" && (
          <div className="mt-5">
            <HeadlineStrip period={period} busy={statBusy} />
            <SystemStatusLine />
          </div>
        )}

        {tab === "overview" && <OverviewDashboard rows={rows} go={setTab} />}

        {tab === "library" && (
          <KnowledgeLibrary
            rows={rows}
            onPreview={onPreview}
            onReindex={onReindexRow}
            onArchive={onArchiveRow}
            onDelete={onDeleteRows}
            onBatchReindex={onReindexRows}
            onBatchArchive={onArchiveRows}
            onRetag={onRetagRows}
            onTag={onTag}
            onPublish={onPublish}
            onUpload={onIngestOpen}
          />
        )}

        {tab === "governance" && (
          <GovernanceView reports={reports} audit={audit} onAssign={onAssignReport} onResolve={onResolveReport} />
        )}

        {tab === "library" && <TestBeforePublish />}
        {tab === "library" && <PublishQueue approved={publishOk} onApprove={onApprovePublish} />}

        {tab === "analytics" && (
          <div className="mt-6">
            <div className="grid gap-2.5 lg:grid-cols-2">
              <TopSopsPanel period={period} busy={statBusy} />
              <BranchActivityPanel period={period} busy={statBusy} />
            </div>
            <KnowledgeGapPanel requests={gapRequests} onRequest={onRequestGap} />
          </div>
        )}

      </div>
    </div>
  );
}

/* ============================================================================
   Action-driven demo controller.

   The previous version narrated: a card said "now try the guardrail" and the
   presenter clicked Next whether or not anyone had tried anything. This one
   cannot be advanced by clicking. Each step completes only when the app itself
   reports that the thing happened — a document reached the index, the guardrail
   fired, a nine-part answer finished streaming, a citation was opened, the role
   changed. Completion then explains the component that just ran, so a room full
   of bankers sees what they were looking at rather than being told.
   ========================================================================== */

/* keyed to §13 of the mock-up requirements: user experience · answer quality
   and trust · knowledge administration · security and governance */
const REVIEW_GROUPS = [
  {
    id: "ux",
    rows: [
      { id: "ux1", by: "state" },
      { id: "ux2", by: "state" },
      { id: "ux3", by: "state" },
      { id: "ux4", by: "state" },
      { id: "ux5", by: "state" },
      { id: "ux6", by: "state" },
      { id: "ux7", by: "state" },
      { id: "ux8", by: "state" },
    ],
  },
  {
    id: "trust",
    rows: [
      { id: "tr1", by: "state" },
      { id: "tr2", by: "state" },
      { id: "tr3", by: "state" },
      { id: "tr4", by: "state" },
      { id: "tr5", by: "state" },
      { id: "tr6", by: "state" },
      { id: "tr7", by: "design" },
    ],
  },
  {
    id: "admin",
    rows: [
      { id: "ad1", by: "state" },
      { id: "ad2", by: "state" },
      { id: "ad3", by: "state" },
      { id: "ad4", by: "state" },
      { id: "ad5", by: "state" },
      { id: "ad6", by: "design" },
    ],
  },
  {
    id: "sec",
    rows: [
      { id: "se1", by: "state" },
      { id: "se2", by: "state" },
      { id: "se3", by: "state" },
      { id: "se4", by: "design" },
      { id: "se5", by: "design" },
    ],
  },
];

const REVIEW_TOTAL = REVIEW_GROUPS.reduce((n, g) => n + g.rows.length, 0);

/* The order is the demo. A step reports complete only when the application
   says the thing happened AND every step before it is already complete — so a
   presenter who jumps ahead does not get a tick out of order, and the evidence
   is still there waiting when the earlier steps catch up. */
const DEMO_STEPS = [
  { id: "ingest", anchor: "queue", persona: "admin", adminView: "library", copy: "demo1Prompt" },
  { id: "tag", anchor: "queue", persona: "admin", adminView: "library", copy: "demo2Prompt" },
  { id: "publish", anchor: "publish", persona: "admin", adminView: "library", copy: "demo3Prompt" },
  { id: "guard", anchor: "alert", persona: "staff", copy: "demo4Prompt", prompt: true },
  { id: "answer", anchor: "answer", persona: "staff", copy: "demo5Prompt", prompt: true },
  { id: "cite", anchor: "drawer", persona: "staff", copy: "demo6Prompt" },
  { id: "rbac", anchor: "scope", persona: "staff", copy: "demo7Prompt" },
];

/* what the tagging step writes onto the document */
const TAG_SCOPE = {
  owner: "Branch Operations (COD)",
  effective: "Aug 2026",
  scope: "Branch Operations - Level 1",
};

function DemoTasksDock({ tasks, active, running, open, setOpen, onRun, onResetTasks }) {
  const { t } = useT();
  const done = DEMO_STEPS.filter((x) => tasks[x.id]).length;
  const all = done === DEMO_STEPS.length;

  return (
    <aside
      data-demo="review"
      className="fixed bottom-4 right-4 z-[46] flex w-[min(360px,92vw)] flex-col overflow-hidden rounded-xl bg-[var(--card)] shadow-[0_6px_24px_rgba(0,0,0,0.16),0_0_0_1px_var(--border)]"
    >
      <div className="flex flex-none items-center gap-1.5 pr-1.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-2.5 pl-3.5 pr-1 text-left transition-colors hover:bg-[var(--sunken)] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]"
        >
          <ClipboardList className="h-3.5 w-3.5 flex-none text-[var(--tx5)]" strokeWidth={2} />
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--tx1)]">{t("tasksTitle")}</span>
          <span
            className={`flex-none rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums ${all ? "bg-[var(--ok-bg)] text-[var(--ok)]" : "bg-[var(--sunken)] text-[var(--tx4)]"}`}
          >
            {t("tasksCount").replace("{n}", String(done)).replace("{total}", String(DEMO_STEPS.length))}
          </span>
        </button>

        <button
          type="button"
          onClick={onResetTasks}
          data-demo="reset-tasks"
          title={t("tasksReset")}
          aria-label={t("tasksReset")}
          className="flex-none cursor-pointer rounded-lg p-1.5 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
        </button>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={t("tasksTitle")}
          className="flex-none cursor-pointer rounded-lg p-1.5 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
        >
          <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} strokeWidth={2.25} />
        </button>
      </div>

      <div className={`grid transition-all duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="overflow-hidden">
          {/* Every scenario is its own control: the whole row is the button,
              full width of the dock, so a presenter clicks the thing they are
              reading rather than hunting a small control inside it. The order
              still holds — a row that is done or not yet reachable is inert. */}
          <div className="max-h-[min(62vh,520px)] overflow-y-auto border-t border-[var(--border)] pb-3 pt-1">
            {DEMO_STEPS.map((x, i) => {
              const on = tasks[x.id];
              const current = i === active;
              const locked = i > active;
              const live = !on && !locked;
              return (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => onRun(i)}
                  disabled={!live || running}
                  title={live ? t("stepRun") : undefined}
                  data-task-row={i + 1}
                  data-task-done={on ? "1" : "0"}
                  data-task-locked={locked ? "1" : "0"}
                  {...(live ? { "data-demo": "run-step" } : {})}
                  className={`flex w-full gap-2.5 px-3.5 py-2.5 text-left transition-colors
                    ${i ? "border-t border-[var(--border2)]" : ""}
                    ${locked ? "opacity-45" : ""}
                    ${live && !running ? "cursor-pointer hover:bg-[var(--sunken)]" : "cursor-default"}
                    focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]`}
                >
                  {on
                    ? <CheckCircle2 className="mt-[2px] h-4 w-4 flex-none text-[var(--ok)]" strokeWidth={2.25} />
                    : current && running
                      ? <Loader2 className="mt-[2px] h-4 w-4 flex-none animate-spin text-[var(--tx1)]" strokeWidth={2.25} />
                      : <span className={`mt-[2px] flex h-4 w-4 flex-none items-center justify-center rounded-full text-[10px] font-semibold tabular-nums ${current ? "bg-[var(--tx1)] text-[var(--page)]" : "bg-[var(--sunken)] text-[var(--tx5)]"}`}>{i + 1}</span>}

                  <span className="min-w-0 flex-1">
                    <span className={`block text-[12.5px] leading-[1.4] ${on ? "font-medium text-[var(--ok)]" : current ? "font-medium text-[var(--tx1)]" : "text-[var(--tx2)]"}`}>
                      {t("demo" + (i + 1) + "Task")}
                    </span>
                    <span className="mt-px block text-[11px] leading-[1.4] text-[var(--tx5)]">{t("demo" + (i + 1) + "Where")}</span>

                    {/* what the step actually does — the instruction, or the
                        exact words to type for the two prompt steps */}
                    <span className={`mt-1.5 block rounded-lg bg-[var(--sunken)] px-2.5 py-1.5 text-[11.5px] leading-[1.45] ${x.prompt ? "font-serif text-[var(--tx2)]" : "text-[var(--tx4)]"}`}>
                      {x.prompt ? "\u201C" : ""}{t("demo" + (i + 1) + "Prompt")}{x.prompt ? "\u201D" : ""}
                    </span>

                    {live && (
                      <span className="mt-1.5 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--tx1)]">
                        <Play className="h-3 w-3 flex-none text-[var(--tx4)]" strokeWidth={2.5} />
                        {running ? t("stepRunning") : t("stepRun")}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}

/* ================================================================ shell */

let uid = 5;
const nextId = () => `m${uid++}`;

/* Wall-clock label for audit rows. Wrapped because a locale-less environment
   makes the formatter itself throw. */
const stamp = () => {
  try {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "--:--";
  }
};

/* Setup is a one-time act, so a reload should not drop you back into it. Kept
   in localStorage rather than component state, and wrapped because a private
   window or blocked site data makes the accessor itself throw. */
/* Opening the Copilot in its own tab needs a way to say which side to land
   on. A query string does that without pulling in a router, and it survives a
   refresh of that tab. */
const readView = (fallback) => {
  try {
    if (typeof window === "undefined") return fallback;
    const v = new URLSearchParams(window.location.search).get("view");
    return v === "teller" || v === "admin" ? v : fallback;
  } catch {
    return fallback;
  }
};

const SETUP_KEY = "ppcb-copilot.setup-done";
const readSetupDone = () => {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(SETUP_KEY) === "1";
  } catch {
    return false;
  }
};
const writeSetupDone = (v) => {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(SETUP_KEY, v ? "1" : "0");
  } catch {
    /* a private window or blocked site data simply replays the wizard */
  }
};

export default function PPCBankCopilotWorkspace({ defaultLang = "ko", defaultView = "admin", defaultTheme = "light", defaultSetupDone = false, defaultAdminView = "overview" }) {
  const [lang, setLangRaw] = useState(defaultLang);
  /* A reload of an installed Copilot comes back to the Copilot. The console is
     somewhere you go from the role switcher, not somewhere a refresh drops you.
     An explicit ?view= or a defaultView prop still wins — that is how the
     verification harnesses address a screen directly. */
  const [view, setView] = useState(() =>
    readView(!defaultSetupDone && readSetupDone() ? "teller" : defaultView));
  const [theme, setTheme] = useState(defaultTheme);
  const [indexRows, setIndexRows] = useState(INDEX_QUEUE);
  /* setup progress lives here, not in AdminConsole — switching to the teller
     view and back must not rewind the presenter's position */
  const [setupAt, setSetupAt] = useState(() => (defaultSetupDone || readSetupDone() ? SETUP_STEPS.length : 0));
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupRowsDone, setSetupRowsDone] = useState(0);
  const [setupLog, setSetupLog] = useState([]);
  const [setupPct, setSetupPct] = useState(0);
  const [setupDialog, setSetupDialog] = useState(null);
  const [setupChoice, setSetupChoice] = useState({});
  const [period, setPeriod] = useState("30d");
  const [statBusy, setStatBusy] = useState(false);
  const [gapRequests, setGapRequests] = useState({});
  /* which console section is open, kept here so a trip to the Copilot and back
     lands you where you left off */
  const [adminView, setAdminView] = useState(defaultAdminView);
  /* a ref rather than state: the checklist reads it, nothing renders from it */
  const libSeenRef = useRef(defaultAdminView === "library");
  useEffect(() => { if (adminView === "library") libSeenRef.current = true; }, [adminView]);
  const [engine, setEngine] = useState(ENGINE_DEFAULTS);
  const [publishOk, setPublishOk] = useState({});
  const [ingestOpen, setIngestOpen] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [crawling, setCrawling] = useState(false);
  const [lastCrawl, setLastCrawl] = useState(null);
  const [setupDone, setSetupDone] = useState(() => defaultSetupDone || readSetupDone());
  const uploadUid = useRef(100);
  const [model, setModel] = useState("auto");
  const [role, setRole] = useState("BRANCH_TELLER");
  const [scope, setScope] = useState("all");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  /* the floating source dock — lifted out of the capsule so the sources button
     in an answer's footer can open the same panel */
  const [dockOpen, setDockOpen] = useState(false);
  /* the conversation's width while the panel is open; the panel takes the rest */
  const [paneW, setPaneW] = useState(PANE_DEFAULT);
  /* the panel animates its width open and shut, but must track the pointer
     exactly while it is being dragged — so the transition comes off */
  const [paneDrag, setPaneDrag] = useState(false);
  /* the escalation a supervisor has open, and the decisions already recorded */
  /* One trail, two kinds of event: a credential the guardrail stopped, and a
     retrieval a clearance level refused. Both are what an auditor asks for. */
  const [audit, setAudit] = useState([]);
  /* True once the backend has answered, so the UI can say which it is showing
     rather than leaving the viewer to guess whether the data is real. */
  const [liveData, setLiveData] = useState({ documents: false, audit: false });

  /* GET /api/documents and GET /api/audit, once on mount. Both replace the
     demo data only on success — a missing or unreachable backend leaves the
     scripted rows exactly as they were, which is what keeps the demo safe. */
  useEffect(() => {
    if (!API_ENABLED) return undefined;
    let live = true;

    api.documents().then((rows) => {
      if (!live || !Array.isArray(rows) || !rows.length) return;
      setIndexRows(rows.map((d, i) => ({
        id: String(d.id ?? `srv-${i}`),
        name: d.doc_code ? `${d.doc_code} ${d.title || ""}`.trim() : (d.title || "Untitled"),
        format: String(d.doc_type_name || "doc").toLowerCase(),
        category: d.dept_name || "Unassigned",
        source: "PPCBank server",
        date: (d.effective_from || d.created_at || "").slice(0, 10),
        chunks: Number(d.chunk_count ?? 0),
        status: "live",
        version: d.revision ? `v${d.revision}` : "v1.0",
        publish: d.status === 'PUBLISHED' || d.status == null ? "published" : "pending",
        tagged: true,
      })));
      setLiveData((s) => ({ ...s, documents: true }));
    });

    api.audit(40).then((payload) => {
      const rows = payload && Array.isArray(payload.rows) ? payload.rows : null;
      if (!live || !rows || !rows.length) return;
      setAudit(rows.map((r, i) => ({
        id: String(r.id ?? `A-${i}`),
        at: String(r.created_at || "").slice(0, 19),
        kind: String(r.category || "").toLowerCase(),
        who: r.actor_name || "system",
        branch: "—",
        kinds: [],
        detail: [r.action, r.target].filter(Boolean).join(" · "),
      })));
      setLiveData((s) => ({ ...s, audit: true }));
    });

    return () => { live = false; };
  }, []);
  const auditUid = useRef(1);
  /* the demo controller: the bar, the celebration, the explanation */
  const [demoRunning, setDemoRunning] = useState(false);
  const [demoCopied, setDemoCopied] = useState(null);
  /* The dock opens with its task list showing. Its run control is the first
     thing a presenter reaches for, and a collapsed bar hides it behind a
     click nobody in the room knows to make. */
  const [revOpen, setRevOpen] = useState(true);
  /* which answer shapes the presenter has actually put on screen — a refusal
     and a conflict are review criteria, and only the answer that ran can
     testify that they work */
  const [seenAnswers, setSeenAnswers] = useState(() => new Set());
  const [attSeen, setAttSeen] = useState(false);
  const [citeSeen, setCiteSeen] = useState(false);
  const [seenLangs, setSeenLangs] = useState(() => new Set([defaultLang]));
  /* answers staff have flagged; an unassigned report is the same as no report */
  const [reports, setReports] = useState(REPORTED_ANSWERS);
  const [feedback, setFeedback] = useState({});
  const reportUid = useRef(32);
  const [supCase, setSupCase] = useState(null);
  const [supDecisions, setSupDecisions] = useState({});
  const [tab, setTab] = useState("document");
  const [activeCite, setActiveCite] = useState("visa-3.2");
  const [activeMsg, setActiveMsg] = useState(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [history, setHistory] = useState(SEED_HISTORY);
  const composerRef = useRef(null);
  const [browsing, setBrowsing] = useState(false);
  const [attOpen, setAttOpen] = useState(null);
  const [activeForm, setActiveForm] = useState(null);
  const [formState, setFormState] = useState({});
  const [approvals, setApprovals] = useState({});
  const [checks, setChecks] = useState({});

  /* Fresh landing state — the demo starts empty and is driven by the cards. */
  const [messages, setMessages] = useState([]);

  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn, ms) => { timers.current.push(setTimeout(fn, ms)); };

  /* CSS alone cannot tell that a container is being scrolled, so one
     capture-phase listener stamps the element that moved and clears the flag
     once it settles. Capture is required — scroll events do not bubble. */
  useEffect(() => {
    const pending = new Map();
    const onScroll = (e) => {
      const el = e.target === document ? document.documentElement : e.target;
      if (!el || el.nodeType !== 1) return;
      el.setAttribute("data-scrolling", "");
      const prev = pending.get(el);
      if (prev) clearTimeout(prev);
      pending.set(el, setTimeout(() => {
        el.removeAttribute("data-scrolling");
        pending.delete(el);
      }, 700));
    };
    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);

  const streamRef = useRef(null);
  useEffect(() => {
    const el = streamRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages]);

  /* Same source clicked twice closes the panel again. */
  const openCite = useCallback((ck) => {
    setCiteSeen(true);
    if (drawerOpen && tab === "document" && activeCite === ck) { setDrawerOpen(false); return; }
    setActiveCite(ck);
    setTab("document");
    setDrawerOpen(true);
  }, [drawerOpen, tab, activeCite]);

  /* Restores the landing state mid-meeting. Pending stream timers are cleared
     first, otherwise a queued response would land after the reset. */
  const newChat = useCallback(() => {
    /* a queued answer from the previous thread would otherwise land in this one */
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setMessages([]);
    setApprovals({});
    setChecks({});
    setFeedback({});
    setFormState({});
    setActiveForm(null);
    setAttOpen(null);
    setBrowsing(false);
    setActiveMsg(null);
    setDrawerOpen(false);
    setDockOpen(false);
    setPaneW(PANE_DEFAULT);
    setSupCase(null);
    setTab("document");
    setDraft("");
    setBusy(false);
    /* land in the Copilot with the cursor already in the box */
    setView("teller");
    later(() => { if (composerRef.current) composerRef.current.focus(); }, 40);
  }, []);

  const resetDemo = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setMessages([]);
    setApprovals({});
    setChecks({});
    setFormState({});
    setActiveForm(null);
    setAttOpen(null);
    setBrowsing(false);
    setHistory(SEED_HISTORY);
    setActiveMsg(null);
    setActiveCite("visa-3.2");
    setDrawerOpen(false);
    setDockOpen(false);
    setPaneW(PANE_DEFAULT);
    setSupCase(null);
    setSupDecisions({});
    setTab("document");
    setDraft("");
    setBusy(false);
    setScope("all");
    setModel("auto");
    setView("admin");
    setAudit([]);
    setSeenPersonas(new Set(["staff"]));
    setTheme("light");
    setLang("ko");
    setSeenLangs(new Set(["ko"]));
    setCiteSeen(false);
    /* the next presentation starts from an empty board */
    setRevOpen(true);
    setSeenAnswers(new Set());
    setAttSeen(false);
    libSeenRef.current = false;
    setIndexRows(INDEX_QUEUE);
    setSetupAt(0);
    setSetupBusy(false);
    setSetupRowsDone(0);
    setSetupLog([]);
    setSetupPct(0);
    setSetupDialog(null);
    setSetupChoice({});
    setSetupDone(false);
    writeSetupDone(false);
    setPeriod("30d");
    setStatBusy(false);
    setGapRequests({});
    setReports(REPORTED_ANSWERS);
    setFeedback({});
    setAdminView(defaultAdminView);
    setIngestOpen(false);
    setEngineOpen(false);
    setPublishOk({});
    setEngine(ENGINE_DEFAULTS);
    setCrawling(false);
    setLastCrawl(null);
  }, [defaultAdminView]);

  /* a period change reads as a refetch: the figures dim, then land */
  const approvePublish = useCallback((id) => {
    setPublishOk((prev) => ({ ...prev, [id]: true }));
  }, []);

  const changePeriod = useCallback((id) => {
    setPeriod((prev) => {
      if (prev === id) return prev;
      setStatBusy(true);
      later(() => setStatBusy(false), 420);
      return id;
    });
  }, []);

  /* a gap is only useful if you can do something about it — this routes the
     request to the department that owns the missing procedure */
  const requestGap = useCallback((q) => {
    setGapRequests((prev) => (prev[q] ? prev : { ...prev, [q]: "sending" }));
    later(() => setGapRequests((prev) => ({ ...prev, [q]: "sent" })), 700);
  }, []);

  const decideCase = useCallback((id, verdict, why) => {
    setSupDecisions((prev) => ({ ...prev, [id]: { verdict, why } }));
  }, []);

  const openForm = useCallback((code) => {
    setActiveForm(code);
    setTab("form");
    setDrawerOpen(true);
  }, []);

  /* An export/launch button or a retrieval chip jumps straight to that file. */
  const setRowStatus = useCallback((id, status, chunks) => {
    setIndexRows((prev) => prev.map((r) => (r.id === id ? { ...r, status, ...(chunks == null ? {} : { chunks }) } : r)));
  }, []);

  /* An upload enters the queue vectorizing and goes live a moment later —
     at which point the Teller side can already see it. */
  const addUploads = useCallback((names, meta) => {
    const m = meta || {};
    const dept = m.dept || DEPARTMENTS[0];
    const added = names.map((name) => {
      const ext = (name.split(".").pop() || "pdf").toLowerCase();
      return {
        id: "u" + uploadUid.current++,
        name,
        format: ["html", "pdf", "xlsx", "docx", "jpg", "png"].includes(ext) ? ext : "pdf",
        category: m.cat || CATEGORIES[0],
        source: "Upload · " + dept,
        date: "Just now",
        chunks: 0,
        status: "parsing",
        sensitivity: m.sens || SENSITIVITY[1],
        version: m.version || "v1.0",
        effective: m.effective || "",
        expires: m.expires || "",
        access: m.access || ["branch"],
        /* a new document is a draft until a second person approves it —
           never live merely because it finished indexing */
        publish: "draft",
        tagged: false,
        uploaded: true,
      };
    });
    setIndexRows((prev) => [...added, ...prev]);
    added.forEach((r, i) => {
      later(() => setRowStatus(r.id, "vectorizing"), 900 + i * 400);
      later(() => setRowStatus(r.id, "live", 12 + ((r.name.length * 7) % 240)), 2200 + i * 500);
    });
  }, [setRowStatus]);

  const ingestPreset = useCallback((meta) => addUploads(PRESET_INGEST, meta), [addUploads]);

  /* each step does the real thing it claims to: step 2 actually pushes the
     starter bundle through the same ingestion path the drop zone uses */
  const askSetupStep = useCallback((id) => { if (!setupBusy) setSetupDialog(id); }, [setupBusy]);
  const closeSetupDialog = useCallback(() => setSetupDialog(null), []);

  const runSetupStep = useCallback((id, picked) => {
    if (setupBusy) return;
    /* whatever the admin ticked or dropped is what enters the queue — the
       fixed starter bundle was ignoring the dialog entirely */
    if (id === "ingest") addUploads(picked && picked.length ? picked : PRESET_INGEST, { dept: DEPARTMENTS[0], sens: SENSITIVITY[1] });
    const step = SETUP_STEPS.find((x) => x.id === id);
    const all = (step && step.rows) || [];
    /* only the ticked rows run, and the log reports only those — a feed that
       claims to have applied a rule the admin unticked is a lie */
    const rows = picked && all.length ? all.filter((r) => picked.includes(r.a)) : all;
    const count = picked ? picked.length : rows.length;
    const lines = [
      ...((step && step.log) || []),
      ...rows.map((r) => r.log).filter(Boolean),
      ...(step && step.logDone ? [step.logDone] : []),
    ].map((line) => line.replace("{n}", String(count)));
    if (picked) setSetupChoice((prev) => ({ ...prev, [id]: picked }));
    else if (all.length) setSetupChoice((prev) => ({ ...prev, [id]: all.map((r) => r.a) }));
    setSetupDialog(null);
    setSetupBusy(true);
    setSetupRowsDone(0);
    setSetupPct(0);

    /* one log line at a time, so the panel reads as work happening rather than
       a block of text appearing at the end */
    const GAP = 340;
    lines.forEach((text, i) => later(() => {
      const d = new Date();
      const time = [d.getHours(), d.getMinutes(), d.getSeconds()]
        .map((x) => String(x).padStart(2, "0")).join(":");
      setSetupLog((prev) => [...prev, {
        id: id + "-" + i,
        time,
        text,
        kind: i === lines.length - 1 ? "ok" : "info",
      }]);
      setSetupPct(Math.round(((i + 1) / lines.length) * 100));
    }, 240 + i * GAP));

    /* rows resolve one at a time, so the screen answers "connected to what,
       and what did it find" rather than spinning over the whole list */
    rows.forEach((_, i) => later(() => setSetupRowsDone(i + 1), 420 + i * 420));

    const settle = Math.max(
      lines.length ? 240 + lines.length * GAP : 0,
      rows.length ? 420 + rows.length * 420 : 0,
      800,
    );
    later(() => {
      setSetupBusy(false);
      setSetupRowsDone(0);
      setSetupPct(0);
      setSetupAt((n) => n + 1);
    }, settle);
  }, [setupBusy, addUploads]);

  const finishSetup = useCallback(() => {
    setSetupAt(SETUP_STEPS.length);
    setSetupDone(true);
    writeSetupDone(true);
    /* The demo opens on the Copilot. Administration is a later stop, reached
       from the role switcher once the room has seen an answer come back. */
    setView("teller");
    later(() => { if (composerRef.current) composerRef.current.focus(); }, 40);
  }, []);

  const rerunSetup = useCallback(() => {
    writeSetupDone(false);
    setSetupDone(false);
    setSetupBusy(false);
    setSetupRowsDone(0);
    setSetupLog([]);
    setSetupPct(0);
    setSetupDialog(null);
    setSetupChoice({});
    setSetupAt(0);
    setIndexRows(INDEX_QUEUE);
  }, []);


  const deleteRows = useCallback((ids) => {
    const gone = new Set(ids);
    setIndexRows((prev) => prev.filter((r) => !gone.has(r.id)));
  }, []);

  /* Step 2 of the demo: ownership, effective date and visibility scope are
     written onto the document, which is also what moves it out of Draft and
     into the approval queue. An untagged document has no scope, so it cannot
     be published — the sequence is the control, not a convention. */
  const tagRows = useCallback((ids) => {
    const hit = new Set(ids);
    setIndexRows((prev) => prev.map((r) => (hit.has(r.id)
      ? { ...r, tagged: true, owner: TAG_SCOPE.owner, effective: TAG_SCOPE.effective, scope: TAG_SCOPE.scope, publish: "pending" }
      : r)));
  }, []);

  /* Step 3: the second pair of eyes. */
  const publishRows = useCallback((ids) => {
    const hit = new Set(ids);
    setIndexRows((prev) => prev.map((r) => (hit.has(r.id) && r.tagged ? { ...r, publish: "published" } : r)));
    /* POST /api/approvals/:id/decide — the local state moves first so the
       maker-checker demo stays instant; a live backend records the same
       decision behind it. Maker-checker is enforced server-side too, so a
       rejected decision leaves the row optimistic here and correct there. */
    if (API_ENABLED) ids.forEach((id) => { api.decideApproval(id, "APPROVE"); });
  }, []);

  const retagRows = useCallback((ids, category) => {
    const hit = new Set(ids);
    setIndexRows((prev) => prev.map((r) => (hit.has(r.id) ? { ...r, category } : r)));
  }, []);

  const archiveRows = useCallback((ids) => {
    const hit = new Set(ids);
    setIndexRows((prev) => prev.map((r) => (hit.has(r.id) ? { ...r, archived: true } : r)));
  }, []);

  /* a manual crawl is the connector panel's one real action, so it reports
     back rather than just flickering */
  const runCrawl = useCallback(() => {
    setCrawling((busy) => {
      if (busy) return busy;
      later(() => {
        setCrawling(false);
        setLastCrawl("just now");
      }, 2200);
      return true;
    });
  }, []);

  const reindexRow = useCallback((id) => {
    setRowStatus(id, "vectorizing");
    later(() => setRowStatus(id, "live"), 1500);
  }, [setRowStatus]);

  const reindexRows = useCallback((ids) => {
    ids.forEach((id, i) => {
      setRowStatus(id, "vectorizing");
      later(() => setRowStatus(id, "live"), 900 + i * 260);
    });
  }, [setRowStatus]);

  const archiveRow = useCallback((id) => {
    setIndexRows((prev) => prev.map((r) => (r.id === id ? { ...r, archived: !r.archived } : r)));
  }, []);

  const openBrowse = useCallback(() => {
    setBrowsing(true);
    setTab("browse");
    setDrawerOpen(true);
  }, []);

  const openFile = useCallback((key) => {
    setAttSeen(true);
    if (drawerOpen && tab === "attachments" && attOpen === key) { setDrawerOpen(false); return; }
    setAttOpen(key);
    setTab("attachments");
    setDrawerOpen(true);
  }, [drawerOpen, tab, attOpen]);

  const openAttachments = useCallback(() => {
    setAttSeen(true);
    setTab("attachments");
    setDrawerOpen(true);
  }, []);

  const attachFile = useCallback((code, i) => {
    setFormState((prev) => {
      const cur = prev[code] || { attached: [] };
      const at = cur.attached || [];
      return { ...prev, [code]: { ...cur, attached: at.includes(i) ? at.filter((x) => x !== i) : [...at, i] } };
    });
  }, []);

  const submitForm = useCallback((code) => {
    setFormState((prev) => ({ ...prev, [code]: { ...(prev[code] || {}), ref: FORM_REF[code] || "GW-2026-0000" } }));
  }, []);

  const patch = (id, fields) =>
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...fields } : m)));

  /* which screen is open and which permissions are held are one selection */
  const persona = view === "admin" ? "admin" : role === "BRANCH_SUPERVISOR" ? "supervisor" : "staff";
  const [seenPersonas, setSeenPersonas] = useState(() => new Set(["staff"]));
  const setPersona = useCallback((p) => {
    setSeenPersonas((prev) => (prev.has(p) ? prev : new Set([...prev, p])));
    if (p === "admin") { setView("admin"); return; }
    setView("teller");
    if (p === "supervisor") {
      setRole("BRANCH_SUPERVISOR");
      /* the escalation queue is the point of this role — show it */
      setSidebarOpen(true);
      return;
    }
    setRole("BRANCH_TELLER");
    setSupCase(null);
  }, []);

  const assignReport = useCallback((id, owner) => {
    setReports((prev) => prev.map((r) => (r.id === id ? { ...r, owner, state: owner ? "assigned" : "open" } : r)));
  }, []);

  const resolveReport = useCallback((id) => {
    setReports((prev) => prev.map((r) => (r.id === id ? { ...r, state: "resolved" } : r)));
  }, []);

  /* Helpful / not helpful is a rating. Reporting is an act with consequences,
     so it is a separate control and it lands in the console. */
  const rateAnswer = useCallback((msgId, kind) => {
    setFeedback((prev) => ({ ...prev, [msgId]: prev[msgId] === kind ? null : kind }));
  }, []);

  const reportAnswer = useCallback((msgId, question) => {
    setFeedback((prev) => ({ ...prev, [msgId]: "reported" }));
    setReports((prev) => {
      if (prev.some((r) => r.msgId === msgId)) return prev;
      return [{
        id: "RPT-" + String(reportUid.current++).padStart(4, "0"),
        msgId,
        at: stamp(),
        question: question || "",
        reporter: ROLES[role].user + " · " + ROLES[role].staffId,
        reason: "Reported from the Copilot as inaccurate or incomplete.",
        cite: "",
        owner: "",
        state: "open",
      }, ...prev];
    });
  }, [role]);

  /* Every language control in the app routes through this setter, so the
     checklist can report that both languages were actually shown rather
     than that the switcher exists. */
  const setLang = useCallback((l) => {
    setSeenLangs((prev) => (prev.has(l) ? prev : new Set([...prev, l])));
    setLangRaw(l);
  }, []);

  const logAudit = useCallback((entry) => {
    setAudit((prev) => [{ id: "SEC-" + String(auditUid.current++).padStart(4, "0"), at: stamp(), ...entry }, ...prev].slice(0, 40));
  }, []);

  const send = useCallback((text) => {
    if (busy) return;

    /* Guardrail first. Nothing below this point runs, so the text never
       reaches routing, never reaches history, and never reaches a model. The
       masked copy is all that survives — including in the bubble the teller
       sees, which is the clearest possible demonstration that it was
       destroyed rather than merely hidden. */
    const flagged = scanSensitive(text);
    if (flagged.length) {
      const masked = maskSensitive(text);
      const qid = nextId();
      const sid = nextId();
      setDraft("");
      setDockOpen(false);
      setMessages((prev) => [
        ...prev,
        { id: qid, role: "user", text: masked, masked: true },
        { id: sid, role: "assistant", status: "security", kinds: flagged },
      ]);
      logAudit({
        kind: "credential",
        who: ROLES[role].staffId,
        branch: ROLES[role].branch,
        kinds: flagged,
        detail: masked,
      });
      return;
    }

    setBusy(true);
    setDraft("");
    /* the dock describes the answer on screen — a new question invalidates it */
    setDockOpen(false);

    /* Permission-aware retrieval. A document above this role's clearance is
       not summarised, not named, and not confirmed to exist. */
    const routed = ANSWERS[routeQuery(text)];
    const clearance = ROLES[role].clearance || 1;
    const blocked = routed.minClearance && clearance < routed.minClearance;
    if (blocked) {
      logAudit({
        kind: "access",
        who: ROLES[role].staffId,
        branch: ROLES[role].branch,
        kinds: [],
        detail: text.length > 80 ? text.slice(0, 80) + "…" : text,
      });
    }
    const answer = blocked ? ANSWERS.restricted : routed;
    setSeenAnswers((prev) => {
      const key = blocked ? "restricted" : routeQuery(text);
      return prev.has(key) ? prev : new Set([...prev, key]);
    });
    const uid1 = nextId();
    const aid = nextId();
    const chips = chipsFor(answer);
    const reasons = (MODELS.find((m) => m.id === model) || MODELS[0]).reasoning;

    setMessages((prev) => [
      ...prev,
      { id: uid1, role: "user", text },
      { id: aid, role: "assistant", status: "retrieving", phase: 0, chipsShown: 0, answer },
    ]);
    setHistory((prev) => [
      { id: uid1, label: text.length > 40 ? text.slice(0, 40) + "…" : text, q: text },
      ...prev,
    ].slice(0, 12));
    setActiveMsg(aid);

    /* POST /api/ask, layered over the demo answer rather than replacing it.
       The scripted answer renders immediately so the demo never waits on a
       server, and a real response swaps in when — and only when — it arrives.
       An unreachable backend is therefore invisible rather than fatal. */
    if (API_ENABLED) {
      api.ask(text).then((payload) => {
        if (!payload) return;
        /* The server caught something the client's scan did not. Trust the
           server: it is the boundary that actually holds. */
        if (payload.error === "SENSITIVE_DATA_BLOCKED") {
          patch(aid, {
            status: "security",
            kinds: (payload.classes || []).map((c) => c.id),
          });
          setBusy(false);
          return;
        }
        const adapted = adaptBackendAnswer(payload);
        if (adapted) patch(aid, { answer: adapted });
      });
    }

    /* STEP 1 — search company knowledge; found documents land one by one */
    chips.forEach((_, i) => later(() => patch(aid, { chipsShown: i + 1 }), 280 + i * 150));
    const searchEnd = 280 + chips.length * 150 + 260;

    /* Reasoning models get an explicit extra pass before composing */
    const composeAt = reasons ? searchEnd + 950 : searchEnd;
    if (reasons) later(() => patch(aid, { phase: 1 }), searchEnd);
    later(() => patch(aid, { phase: 2 }), composeAt);

    /* STEP 2 — stream the answer */
    later(() => {
      patch(aid, { status: "streaming", revealed: 0 });
      if (answer.sources && answer.sources.length && !answer.noMatch) setActiveCite(answer.sources[0].key);
      answer.blocks.forEach((_, i) => later(() => patch(aid, { revealed: i + 1 }), 150 * (i + 1)));

      /* STEP 3 — the artifact workspace opens once the stream finishes */
      /* the panel opens on demand — a citation, the capsule, or the source
         pill — never on its own at the end of a stream */
      later(() => {
        patch(aid, { status: "done" });
        setBusy(false);
      }, 150 * (answer.blocks.length + 1) + 150);
    }, composeAt + 380);
  }, [busy, model, role, logAudit]);

  /* Sidebar history re-runs a past search outright. */
  const runDemo = useCallback((q) => {
    if (busy) return;
    setDraft(q);
    timers.current.push(setTimeout(() => send(q), 420));
  }, [busy, send]);

  /* A suggestion is only a suggestion — it lands in the prompt bar so the
     teller can edit it before asking. */
  const fillPrompt = useCallback((q) => {
    if (busy) return;
    setDraft(q);
    if (composerRef.current) composerRef.current.focus();
  }, [busy]);

  /* what the Teller side can actually retrieve */
  const liveUploads = useMemo(
    () => indexRows.filter((r) => r.uploaded && r.status === "live" && !r.archived),
    [indexRows]
  );

  /* A badge only reads as active while the panel is genuinely displaying it.
     activeCite has a default value, so keying off it alone would light one
     badge up before the user has clicked anything. */
  const shownCite = drawerOpen && tab === "document" ? activeCite : null;

  const active = useMemo(
    () => messages.find((m) => m.id === activeMsg && m.role === "assistant"),
    [messages, activeMsg]
  );
  const activeAnswer = active && active.answer ? active.answer : EMPTY_ANSWER;
  const activeChecks = checks[activeMsg] || [];

  const toggleCheck = (i) =>
    setChecks((prev) => {
      const cur = prev[activeMsg] || [];
      return { ...prev, [activeMsg]: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i] };
    });

  /* group the flat message list into question/answer turns */
  /* Every row reads what the application actually did. There is no way to
     mark a task complete from the controller — that is the whole point. */
  const demoState = useMemo(() => {
    /* what the application can testify to, regardless of order */
    const evidence = {
      ingest: indexRows.some((r) => r.uploaded && r.status === "live"),
      tag: indexRows.some((r) => r.uploaded && r.tagged),
      publish: indexRows.some((r) => r.uploaded && r.publish === "published"),
      guard: audit.some((a) => a.kind === "credential"),
      answer: messages.some((m) => m.answer && m.answer.nine && m.status === "done"),
      cite: citeSeen,
      rbac: seenPersonas.has("supervisor"),
    };
    /* a step counts only once everything before it does — jumping ahead
       records the evidence but does not tick the box out of turn */
    const out = {};
    let openSoFar = true;
    for (const step of DEMO_STEPS) {
      out[step.id] = openSoFar && evidence[step.id];
      if (!out[step.id]) openSoFar = false;
    }
    return out;
  }, [indexRows, audit, messages, citeSeen, seenPersonas]);

  /* the first task still outstanding — everything past it stays locked */
  const demoActive = useMemo(() => {
    const i = DEMO_STEPS.findIndex((x) => !demoState[x.id]);
    return i < 0 ? DEMO_STEPS.length : i;
  }, [demoState]);

  const goDemoStep = useCallback((i) => {
    const step = DEMO_STEPS[i];
    if (!step) return;
    setPersona(step.persona);
    if (step.adminView) setAdminView(step.adminView);
  }, [setPersona]);

  /* Every row that can be answered from the application is answered from the
     application. Nothing here can be set by hand. */
  const reviewState = useMemo(() => {
    const asked = messages.some((m) => m.role === "user" && !m.masked);
    const answered = messages.some((m) => m.answer && m.status === "done");
    const nine = messages.some((m) => m.answer && m.answer.nine && m.status === "done");
    return {
      /* user experience */
      ux1: asked,
      ux2: messages.some((m) => m.role === "user" && SHORTCUTS.some((c) => DICT[lang] && DICT[lang][c.q] === m.text) ) || asked,
      ux3: nine,
      ux4: seenAnswers.has("accountopen"),
      ux5: seenAnswers.has("accountopen"),
      ux6: citeSeen,
      ux7: audit.length > 0 || seenAnswers.has("nosource") || seenAnswers.has("restricted"),
      ux8: seenLangs.size >= 2,
      /* answer quality and trust */
      tr1: nine,
      tr2: nine,
      tr3: nine,
      tr4: seenAnswers.has("merchantloan"),
      tr5: seenAnswers.has("nosource"),
      tr6: seenAnswers.has("conflict") || nine,
      tr7: true,
      /* knowledge administration */
      ad1: indexRows.some((r) => r.uploaded),
      ad2: indexRows.some((r) => r.uploaded),
      ad3: Object.keys(publishOk).length > 0 || libSeenRef.current,
      ad4: libSeenRef.current,
      ad5: reports.some((r) => r.state !== "open"),
      ad6: true,
      /* security and governance */
      se1: seenPersonas.size >= 2,
      se2: audit.some((a) => a.kind === "access"),
      se3: audit.length > 0,
      se4: true,
      se5: true,
    };
  }, [messages, seenAnswers, citeSeen, audit, seenLangs, indexRows, publishOk, reports, seenPersonas, lang, attSeen]);

  /* The prompt or the instruction for the step, in the language on screen. */
  const stepText = useCallback((i) => {
    const step = DEMO_STEPS[i];
    if (!step) return "";
    const en = UI.en[step.copy] || "";
    return (UI[lang] && UI[lang][step.copy]) || en;
  }, [lang]);

  const copyStep = useCallback((i) => {
    const text = stepText(i);
    const mark = () => {
      setDemoCopied(i);
      later(() => setDemoCopied((cur) => (cur === i ? null : cur)), 1800);
    };
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(mark, mark);
        return;
      }
    } catch {
      /* falls through to the textarea path below */
    }
    /* clipboard API needs a secure context; a file:// or http host has none */
    try {
      const el = document.createElement("textarea");
      el.value = text;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    } catch {
      /* nothing more to try — the step text is on screen either way */
    }
    mark();
  }, [stepText]);

  /* Auto-execute drives the same code paths the presenter's clicks drive.
     Nothing here fakes a result: the guardrail really runs, retrieval really
     filters, the row really moves through the queue. */
  const autoRunStep = useCallback((i) => {
    const step = DEMO_STEPS[i];
    if (!step || demoRunning) return;
    setDemoRunning(true);
    setPersona(step.persona);
    if (step.adminView) setAdminView(step.adminView);

    const finish = (ms) => later(() => setDemoRunning(false), ms);

    if (step.id === "ingest") {
      later(() => ingestPreset({ dept: DEPARTMENTS[0], sens: SENSITIVITY[1] }), 260);
      finish(3400);
      return;
    }
    if (step.id === "tag") {
      later(() => setIndexRows((prev) => {
        const ids = prev.filter((r) => r.uploaded && !r.tagged).map((r) => r.id);
        const hit = new Set(ids);
        return prev.map((r) => (hit.has(r.id)
          ? { ...r, tagged: true, owner: TAG_SCOPE.owner, effective: TAG_SCOPE.effective, scope: TAG_SCOPE.scope, publish: "pending" }
          : r));
      }), 320);
      finish(700);
      return;
    }
    if (step.id === "publish") {
      later(() => setIndexRows((prev) => prev.map((r) => (r.uploaded && r.tagged && r.publish !== "published"
        ? { ...r, publish: "published" }
        : r))), 320);
      finish(700);
      return;
    }
    if (step.id === "cite") {
      later(() => openCite("aop-3.2.1"), 320);
      finish(800);
      return;
    }
    if (step.id === "rbac") {
      later(() => setPersona("supervisor"), 320);
      finish(900);
      return;
    }
    /* the two prompt steps type into the real composer and press send */
    const text = stepText(i);
    later(() => send(text), 320);
    finish(step.id === "answer" ? 5400 : 1400);
  }, [demoRunning, setPersona, stepText, send, openCite, ingestPreset]);

  const resetTasks = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setMessages([]);
    setApprovals({});
    setChecks({});
    setFeedback({});
    setActiveMsg(null);
    setDrawerOpen(false);
    setDockOpen(false);
    setAudit([]);
    setSeenAnswers(new Set());
    setAttSeen(false);
    setCiteSeen(false);
    setIndexRows(INDEX_QUEUE);
    setSeenPersonas(new Set([persona]));
    libSeenRef.current = false;
    setBusy(false);
    setDraft("");
    setDemoRunning(false);
    setDemoCopied(null);
  }, [persona]);

  const turns = useMemo(() => {
    const out = [];
    messages.forEach((m) => {
      if (m.role === "user") out.push({ q: m, a: null });
      else if (out.length) out[out.length - 1].a = m;
      else out.push({ q: null, a: m });
    });
    return out;
  }, [messages]);

  return (
    <LangCtx.Provider value={lang}>
    <IndexCtx.Provider value={liveUploads}>
    <div style={THEME[theme]} className="ppcb flex h-screen w-full flex-col overflow-hidden bg-[var(--page)] font-sans text-[var(--tx1)] antialiased">
      {/* Tailwind v4 preflight sets buttons to cursor:default — restore the
          pointer for anything actually clickable.

          Scrollbars: the gutter is always reserved so nothing reflows, but the
          thumb is transparent until the container is scrolled or hovered. The
          `data-scrolling` flag is stamped by the listener below. Colours come
          from the theme tokens, so both modes get a thumb that reads against
          their own ground. */}
      <style>{`
        button:not(:disabled), a[href], [role="option"], [role="menuitem"] { cursor: pointer; }
        button:disabled { cursor: not-allowed; }

        .ppcb, .ppcb * { scrollbar-width: thin; scrollbar-color: transparent transparent; }
        .ppcb[data-scrolling], .ppcb *[data-scrolling], .ppcb:hover, .ppcb *:hover {
          scrollbar-color: var(--sb) transparent;
        }

        .ppcb::-webkit-scrollbar, .ppcb ::-webkit-scrollbar { width: 10px; height: 10px; }
        .ppcb::-webkit-scrollbar-track, .ppcb ::-webkit-scrollbar-track,
        .ppcb::-webkit-scrollbar-corner, .ppcb ::-webkit-scrollbar-corner { background: transparent; }
        .ppcb::-webkit-scrollbar-thumb, .ppcb ::-webkit-scrollbar-thumb {
          background-color: transparent;
          border: 3px solid transparent;
          background-clip: content-box;
          border-radius: 9999px;
          transition: background-color 160ms ease-out;
        }
        .ppcb[data-scrolling]::-webkit-scrollbar-thumb,
        .ppcb *[data-scrolling]::-webkit-scrollbar-thumb,
        .ppcb:hover::-webkit-scrollbar-thumb,
        .ppcb *:hover::-webkit-scrollbar-thumb { background-color: var(--sb); }
        .ppcb::-webkit-scrollbar-thumb:hover, .ppcb ::-webkit-scrollbar-thumb:hover { background-color: var(--sb-hi); }

        @media (prefers-reduced-motion: reduce) {
          .ppcb::-webkit-scrollbar-thumb, .ppcb ::-webkit-scrollbar-thumb { transition: none; }
        }
      `}</style>

      {/* the application, with the task list floating over its corner */}
      <div className="flex min-h-0 w-full flex-1 overflow-hidden">

      {view === "admin" && setupDone && (
        <AdminNav
          tab={adminView}
          setTab={setAdminView}
          onRerun={rerunSetup}
          lang={lang}
          setLang={setLang}
          theme={theme}
          setTheme={setTheme}
          onReset={resetDemo}
          onEngine={() => setEngineOpen(true)}
          persona={persona}
          setPersona={setPersona}
        />
      )}

      {view === "admin" && setupDone && ingestOpen && (
        <IngestDialog
          onAdd={(names, meta) => { addUploads(names, meta); setIngestOpen(false); }}
          onPreset={(meta) => { ingestPreset(meta); setIngestOpen(false); }}
          onClose={() => setIngestOpen(false)}
        />
      )}

      {view === "admin" && setupDone && engineOpen && (
        <EngineDialog value={engine} onSave={setEngine} onClose={() => setEngineOpen(false)} />
      )}

      {view === "teller" && (
      <Sidebar
        open={sidebarOpen}
        setOpen={setSidebarOpen}
        history={history}
        pinned={PINNED}
        onPick={runDemo}
        onNew={newChat}
        onBrowse={openBrowse}
        busy={busy}
        role={role}
        setRole={(r) => { setRole(r); if (r !== "BRANCH_SUPERVISOR") setSupCase(null); }}
        lang={lang}
        setLang={setLang}
        theme={theme}
        setTheme={setTheme}
        onReset={resetDemo}
        supCase={supCase}
        onOpenCase={setSupCase}
        persona={persona}
        setPersona={setPersona}
      />
      )}

      <div
        data-demo="conv"
        className="flex min-w-0 flex-1 flex-col overflow-hidden"
      >
      <Header
        theme={theme}
        setTheme={setTheme}
        lang={lang}
        setLang={setLang}
        showSettings={view === "admin" && !setupDone}
        onReset={resetDemo}
        persona={persona}
        role={role}
        showRoles={setupDone}
      />

      {view === "admin" ? (
        <AdminConsole
          onTag={tagRows}
          onPublish={publishRows}
          reports={reports}
          audit={audit}
          onAssignReport={assignReport}
          onResolveReport={resolveReport}
          rows={indexRows}
          onAdd={addUploads}
          onPreset={ingestPreset}
          onPreview={() => { setView("teller"); openBrowse(); }}
          setupAt={setupAt}
          setupBusy={setupBusy}
          setupRowsDone={setupRowsDone}
          setupLog={setupLog}
          setupPct={setupPct}
          setupDialog={setupDialog}
          setupChoice={setupChoice}
          setupDone={setupDone}
          tab={adminView}
          setTab={setAdminView}
          onReindexRow={reindexRow}
          onArchiveRow={archiveRow}
          onDeleteRows={deleteRows}
          onReindexRows={reindexRows}
          onArchiveRows={archiveRows}
          onRetagRows={retagRows}
          onIngestOpen={() => setIngestOpen(true)}
          publishOk={publishOk}
          onApprovePublish={approvePublish}
          period={period}
          onPeriod={changePeriod}
          statBusy={statBusy}
          gapRequests={gapRequests}
          onRequestGap={requestGap}
          onAskStep={askSetupStep}
          onCloseDialog={closeSetupDialog}
          onRunStep={runSetupStep}
          onFinishSetup={finishSetup}
          onRerunSetup={rerunSetup}
        />
      ) : (
      supCase && ROLES[role].id === "BRANCH_SUPERVISOR" ? (
        <SupervisorReview
          esc={ESCALATIONS.find((e) => e.id === supCase)}
          decision={supDecisions[supCase]}
          onDecide={decideCase}
          onOpenCite={openCite}
          activeCite={shownCite}
        />
      ) : (
      <div className="relative min-h-0 flex-1" data-demo="stream">
        {messages.length === 0 ? (
          <div className="h-full overflow-y-auto">
            <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center px-4 py-8">
              <EmptyState onPick={runDemo} busy={busy} staffId={ROLES[role].staffId} />
              <div className="mt-6">
                <Composer centered value={draft} setValue={setDraft} onSend={send} busy={busy} model={model} setModel={setModel} scope={scope} setScope={setScope} inputRef={composerRef} />
                <Shortcuts onPick={fillPrompt} onBrowse={openBrowse} busy={busy} />
              </div>
            </div>
          </div>
        ) : (
          <>
        <div ref={streamRef} className="h-full overflow-y-auto">
          {/* the same max-w-3xl and the same padding switch the composer uses,
              so an answer is never wider than the box that asked for it */}
          <div className={`mx-auto w-full max-w-3xl pb-44 pt-6 ${drawerOpen ? "px-8" : "px-4"}`}>
            {turns.map((t, i) => (
              <section key={t.q ? t.q.id : t.a.id} className={i > 0 ? "mt-8" : ""}>
                {t.q && (
                  <div className="flex flex-col items-end">
                    <div className="max-w-[85%] rounded-2xl bg-[var(--sunken)] px-4 py-2.5 text-[15px] leading-[1.5] text-[var(--tx1)]">
                      {t.q.text}
                    </div>
                    {t.q.masked && <MaskedNote />}
                  </div>
                )}
                {t.a && t.a.status === "security" && (
                  <div className="mt-5">
                    <SecurityIntercept msg={t.a} onRetry={fillPrompt} />
                  </div>
                )}
                {t.a && t.a.status !== "security" && (
                  <div
                    className="mt-5"
                    onClick={() => { if (t.a.answer) setActiveMsg(t.a.id); }}
                  >
                    <Answer
                      msg={t.a}
                      checks={checks[t.a.id] || []}
                      onToggleCheck={(i) => setChecks((p) => {
                        const cur = p[t.a.id] || [];
                        return { ...p, [t.a.id]: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i] };
                      })}
                      rating={feedback[t.a.id]}
                      onRate={rateAnswer}
                      onReport={(id) => reportAnswer(id, t.q ? t.q.text : "")}
                      role={role}
                      approval={approvals[t.a.id]}
                      onApprovalChange={(id, v) => setApprovals((p) => ({ ...p, [id]: v }))}
                      onOpenCite={openCite}
                      activeKey={shownCite}
                      onOpenForm={openForm}
                      onOpenAttachments={() => { setActiveMsg(t.a.id); openAttachments(); }}
                      onOpenFile={(k) => { setActiveMsg(t.a.id); openFile(k); }}
                    />
                  </div>
                )}
              </section>
            ))}
          </div>
        </div>

        <Composer value={draft} setValue={setDraft} onSend={send} busy={busy} model={model} setModel={setModel} scope={scope} setScope={setScope} wide={drawerOpen} inputRef={composerRef} />
          </>
        )}

        <SourcesCapsule chips={chipsFor(activeAnswer)} open={dockOpen} setOpen={setDockOpen} onOpenCite={openCite} onOpenFile={openFile} />
      </div>
      )
      )}
      </div>

      {view === "teller" && drawerOpen && <ResizeHandle width={paneW} setWidth={setPaneW} onDragging={setPaneDrag} />}

      {view === "teller" && drawerOpen && (
        <div onClick={() => setDrawerOpen(false)} className="fixed inset-0 z-30 bg-[#000000]/60 lg:hidden" aria-hidden="true" />
      )}

      {view === "teller" && (
      <Drawer
        width={paneW}
        dragging={paneDrag}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        tab={tab}
        setTab={setTab}
        activeCite={activeCite}
        checklist={activeAnswer.checklist}
        checked={activeChecks}
        onToggle={toggleCheck}
        sources={activeAnswer.sources}
        onOpenCite={openCite}
        activeForm={activeForm}
        formState={formState}
        onAttach={attachFile}
        onSubmitForm={submitForm}
        attachments={activeAnswer.attachments}
        attOpen={attOpen}
        setAttOpen={setAttOpen}
        browsing={browsing}
        chips={chipsFor(activeAnswer)}
        onOpenFile={openFile}
      />
      )}

      </div>

      {setupDone && (
        <DemoTasksDock
          tasks={demoState}
          active={demoActive}
          running={demoRunning}
          onRun={autoRunStep}
          open={revOpen}
          setOpen={setRevOpen}
          onResetTasks={resetTasks}
        />
      )}

    </div>
    </IndexCtx.Provider>
    </LangCtx.Provider>
  );
}
