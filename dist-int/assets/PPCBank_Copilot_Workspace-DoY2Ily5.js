import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, ArrowUp, ArrowUpRight, BadgeCheck, Ban, Cable, ChartColumn, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Circle, ClipboardList, Clock, Copy, CornerDownLeft, Cpu, Database, Download, Eye, FileCheck, FileText, FileType, Flag, Globe, Image, Info, Layers, LayoutGrid, Library, Link2, Loader2, Lock, MessageSquare, Mic, Moon, PanelLeftClose, Paperclip, Phone, Pin, Play, Plus, RotateCcw, ScrollText, Settings, Share2, ShieldAlert, ShieldCheck, Square, Sun, Table2, Tags, ThumbsDown, ThumbsUp, TriangleAlert, Upload, UploadCloud, X, Zap } from "lucide-react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
//#region PPCBank_Copilot_Workspace.jsx
var SCOPES = [
	{
		id: "all",
		label: "All Sources",
		hint: "Every manual, policy PDF and Groupware doc",
		count: 1047
	},
	{
		id: "visa",
		label: "Visa Guidelines v5",
		hint: "Payment Dept · effective 19/12/2025",
		count: 1
	},
	{
		id: "groupware",
		label: "Groupware HTML Docs",
		hint: "Intranet forms, SOPs & routing",
		count: 212
	},
	{
		id: "loan",
		label: "Loan Operations",
		hint: "Credit & collateral procedures",
		count: 186
	}
];
var MODELS = [
	{
		id: "auto",
		label: "Auto",
		tag: "Default",
		hint: "Routes each question to the best available backend"
	},
	{
		id: "claude",
		label: "Claude 3.5 Sonnet",
		tag: "External · Phase 1",
		hint: "Enterprise endpoint · receives the retrieved passages and the question"
	},
	{
		id: "r1",
		label: "DeepSeek-R1 (Reasoning)",
		tag: "External · Phase 1",
		hint: "Multi-step policy conflicts & edge cases",
		reasoning: true
	},
	{
		id: "llama",
		label: "On-Premise Llama-3-70B",
		tag: "Phase 2 option",
		hint: "Same adapter — a configuration change, nothing re-indexed"
	}
];
var ROLES = {
	BRANCH_SUPERVISOR: {
		id: "BRANCH_SUPERVISOR",
		user: "Vannak So",
		staffId: "Supervisor #1140",
		label: "Branch Supervisor",
		branch: "Toul Kork Branch",
		canEndorse: true,
		clearance: 3,
		scope: "Branch Operations - Level 3 (Approver)"
	},
	BRANCH_TELLER: {
		id: "BRANCH_TELLER",
		label: "Branch Teller",
		staffId: "Teller #4081",
		user: "Sokha Lim",
		branch: "Toul Kork Branch",
		canEndorse: false,
		clearance: 2,
		scope: "Branch Operations - Level 1"
	},
	CHIEF_TELLER: {
		id: "CHIEF_TELLER",
		label: "Chief Teller",
		staffId: "Chief Teller #2207",
		user: "Dara Kem",
		branch: "Toul Kork Branch",
		canEndorse: true,
		clearance: 2,
		scope: "Branch Operations - Level 2"
	}
};
var SENSITIVITY_RANK = {
	PUBLIC_INTERNAL: 1,
	DEPARTMENT: 2,
	RESTRICTED: 3,
	CONFIDENTIAL: 4
};
var ADMIN_SCOPE = "Knowledge Governance - All Departments";
var ADMIN_CLEARANCE = 4;
var SENSITIVE_PATTERNS = [
	{
		id: "card",
		label: "Card number",
		re: /(?:\d[ -]?){13,19}/
	},
	{
		id: "cvv",
		label: "CVV / CVC",
		re: /(?:\bcvv\b|\bcvc\b|\bcard ?verification\b|보안 ?코드)\D{0,12}\d{3,4}/i
	},
	{
		id: "otp",
		label: "OTP code",
		re: /(?:\botp\b|\bone[ -]?time (?:password|code|pin)\b|인증번호|일회용 ?비밀번호)\D{0,12}\d{4,8}/i
	},
	{
		id: "pin",
		label: "Card PIN",
		re: /(?:\bpin\b|핀번호)\D{0,12}\d{4,6}/i
	},
	{
		id: "password",
		label: "Password",
		re: /(?:\bpassword\b|\bpasswd\b|\bpwd\b|비밀번호|패스워드)\s*(?:is|:|=|은|는|이|가)?\s*(?=\S*\d)\S{4,}/i
	}
];
var scanSensitive = (text) => {
	const s = String(text || "");
	return SENSITIVE_PATTERNS.filter((p) => p.re.test(s)).map((p) => p.id);
};
var maskSensitive = (text) => String(text || "").replace(/\d/g, "•").slice(0, 90);
var patternLabel = (id) => {
	const p = SENSITIVE_PATTERNS.find((x) => x.id === id);
	return p ? p.label : id;
};
var ENV = typeof import.meta !== "undefined" && {
	"BASE_URL": "/",
	"DEV": false,
	"MODE": "production",
	"PROD": true,
	"SSR": true
} || {};
var API_BASE = String(ENV.VITE_API_BASE || "").replace(/\/+$/, "");
var API_ENABLED = String(ENV.VITE_API || "") !== "off";
async function apiCall(path, { method = "GET", body, timeoutMs = 8e3 } = {}) {
	if (!API_ENABLED || typeof fetch !== "function") return null;
	const ctrl = typeof AbortController === "function" ? new AbortController() : null;
	const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
	try {
		const res = await fetch(`${API_BASE}/api${path}`, {
			method,
			credentials: "include",
			headers: body ? { "Content-Type": "application/json" } : void 0,
			body: body ? JSON.stringify(body) : void 0,
			signal: ctrl ? ctrl.signal : void 0
		});
		const text = await res.text();
		let data = null;
		try {
			data = text ? JSON.parse(text) : null;
		} catch {
			data = null;
		}
		if (res.status === 400 && data && data.error === "SENSITIVE_DATA_BLOCKED") return data;
		return res.ok ? data : null;
	} catch {
		return null;
	} finally {
		if (timer) clearTimeout(timer);
	}
}
var api = {
	ask: (question, opts = {}) => apiCall("/ask", {
		method: "POST",
		body: {
			question,
			...opts
		},
		timeoutMs: 3e4
	}),
	documents: () => apiCall("/documents"),
	audit: (limit = 100) => apiCall(`/audit?limit=${limit}`),
	decideApproval: (id, decision, comment) => apiCall(`/approvals/${encodeURIComponent(id)}/decide`, {
		method: "POST",
		body: {
			decision,
			comment
		}
	})
};
var adaptBackendAnswer = (payload) => {
	if (!payload || typeof payload.answer !== "string" || !payload.answer.trim()) return null;
	const cites = Array.isArray(payload.citations) ? payload.citations : [];
	const paras = payload.answer.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
	const blocks = paras.map((para) => {
		const lines = para.split("\n").map((l) => l.trim()).filter(Boolean);
		const bullets = lines.filter((l) => /^[-*•]\s+/.test(l));
		return bullets.length > 1 && bullets.length === lines.length ? {
			type: "list",
			items: bullets.map((l) => l.replace(/^[-*•]\s+/, ""))
		} : {
			type: "text",
			text: para
		};
	});
	return {
		live: true,
		evidence: {
			status: payload.refused ? "insufficient" : cites.length ? "sufficient" : "partial",
			note: payload.refused ? "No passage above the confidence threshold" : `${cites.length} retrieved passage${cites.length === 1 ? "" : "s"}`
		},
		summary: paras[0] || "",
		blocks: blocks.length ? blocks : [{
			type: "text",
			text: payload.answer
		}],
		noMatch: !!payload.refused,
		sources: [],
		liveCitations: cites
	};
};
var ACCESS_GROUPS = [
	{
		id: "branch",
		label: "Branch Operations"
	},
	{
		id: "credit",
		label: "Credit and Loans"
	},
	{
		id: "compliance",
		label: "Compliance and AML"
	},
	{
		id: "digital",
		label: "Digital Channels"
	},
	{
		id: "hq",
		label: "Head Office"
	}
];
var POLICY_OWNERS = [
	"Retail Banking Department (RBD)",
	"Compliance Department (CMP)",
	"Credit Department (CRD)",
	"Digital Channels (DCH)"
];
var REPORTED_ANSWERS = [{
	id: "RPT-0031",
	at: "Today 10:12",
	question: "What is the minimum initial deposit for a savings account?",
	reporter: "Sokha Lim · Teller #4081",
	reason: "The campaign notice says USD 50 but the answer quoted USD 100. Customers are being told two different figures at the counter.",
	cite: "aop-4.1",
	owner: "Retail Banking Department (RBD)",
	state: "assigned"
}, {
	id: "RPT-0030",
	at: "Yesterday 15:40",
	question: "How long must a business have been trading to apply for a Merchant Loan?",
	reporter: "Dara Kem · Chief Teller #2207",
	reason: "The answer did not mention that the twelve month rule was relaxed for existing borrowers in the June circular.",
	cite: "ml-2.1",
	owner: "",
	state: "open"
}];
var SUPERSEDED_NOTE = {
	doc: "Account Opening Policy for Individual Customers",
	old: "v4.1",
	now: "v4.2",
	on: "15 Jan 2026"
};
var CITATIONS = {
	"visa-3.2": {
		doc: "visa-v5",
		section: "3.2",
		page: 34,
		label: "Visa Guideline v5 - Sec 3.2"
	},
	"visa-b12.3": {
		doc: "visa-v5",
		section: "B12.3",
		page: 41,
		label: "Visa Guideline v5 - B12.3"
	},
	"visa-b18": {
		doc: "visa-v5",
		section: "B18",
		page: 63,
		label: "Visa Guideline v5 - B18"
	},
	"visa-b6.1": {
		doc: "visa-v5",
		section: "B6.1",
		page: 19,
		label: "Visa Guideline v5 - B6.1"
	},
	"visa-b6.2": {
		doc: "visa-v5",
		section: "B6.2",
		page: 22,
		label: "Visa Guideline v5 - B6.2"
	},
	"visa-b5": {
		doc: "visa-v5",
		section: "B5",
		page: 26,
		label: "Visa Guideline v5 - B5"
	},
	"visa-b21": {
		doc: "visa-v5",
		section: "B21",
		page: 71,
		label: "Visa Guideline v5 - B21"
	},
	"gw-104": {
		doc: "gw-ops",
		section: "104",
		page: 9,
		label: "Groupware HTML #104"
	},
	"gw-106": {
		doc: "gw-ops",
		section: "106",
		page: 12,
		label: "Groupware HTML #106"
	},
	"gw-088": {
		doc: "gw-ops",
		section: "088",
		page: 7,
		label: "Groupware HTML #088"
	},
	"gw-092": {
		doc: "gw-ops",
		section: "092b",
		page: 5,
		label: "Groupware HTML #092"
	},
	"gw-118": {
		doc: "gw-ops",
		section: "118",
		page: 21,
		label: "Groupware HTML #118"
	},
	"gw-114": {
		doc: "gw-notice",
		section: "2026-114",
		page: 1,
		label: "Groupware Notice #2026-114"
	},
	"aop-3.2.1": {
		doc: "aop-policy",
		section: "3.2.1",
		page: 14,
		label: "Account Opening Policy - 3.2.1"
	},
	"aop-4.1": {
		doc: "aop-policy",
		section: "4.1",
		page: 18,
		label: "Account Opening Policy - 4.1"
	},
	"kyc-5.4": {
		doc: "kyc-sop",
		section: "5.4",
		page: 31,
		label: "KYC / CDD SOP - 5.4"
	},
	"ml-2.1": {
		doc: "merchant-loan",
		section: "2.1",
		page: 9,
		label: "Merchant Loan Policy - 2.1"
	},
	"app-4.2": {
		doc: "mobile-sop",
		section: "4.2",
		page: 27,
		label: "Mobile App Support SOP - 4.2"
	},
	"gw-014": {
		doc: "gw-014",
		section: "2026-014",
		page: 1,
		label: "Groupware Notice #2026-014"
	},
	"gw-027": {
		doc: "gw-027",
		section: "2026-027",
		page: 1,
		label: "Groupware Notice #2026-027"
	},
	"aml-3.1": {
		doc: "aml-policy",
		section: "3.1",
		page: 17,
		label: "AML Red Flag Indicators - 3.1"
	}
};
var DOCS = {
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
		sections: { "3.1": {
			crumb: ["Part 3 — Cash Transaction Indicators", "3.1 Structuring and threshold avoidance"],
			clauses: [
				{
					no: "3.1",
					hl: true,
					text: "Repeated cash deposits set immediately below the reporting threshold, made by or on behalf of the same customer within a rolling seven (7) day period, shall be treated as a structuring indicator and reported internally, whether or not any single deposit is itself reportable."
				},
				{
					no: "3.2",
					text: "Branch staff shall not inform the customer that an internal report has been raised, nor that their activity has been identified as an indicator."
				},
				{
					no: "3.3",
					text: "The internal report shall be submitted to the Compliance Department on the same business day, through the AML case channel and not by electronic mail."
				}
			]
		} }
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
					{
						no: "3.2.1",
						hl: true,
						text: "Foreign individuals holding a valid employment-category visa (E-Type) may open savings accounts as resident foreigners, provided the visa carries no less than six (6) months of remaining validity at the date of account opening. Where remaining validity is shorter, Branch Supervisor approval is required and the account tenor shall not exceed the visa expiry date."
					},
					{
						no: "3.2.2",
						text: "The visa category and remaining validity shall be verified against the original passport. Photocopies are not acceptable evidence for this check."
					},
					{
						no: "3.2.3",
						text: "Evidence of residential address in the Kingdom shall be dated within three (3) months and shall be a lease agreement or a utility invoice in the customer's name."
					},
					{
						no: "3.2.4",
						text: "Identity, address and employment evidence shall be certified as true copies by the receiving officer and retained in the account file."
					}
				]
			},
			"4.1": {
				crumb: ["Part 4 — Account Terms", "4.1 Minimum initial deposit"],
				clauses: [{
					no: "4.1.1",
					hl: true,
					text: "The minimum initial deposit for a savings account opened by an individual customer, resident or non-resident, is USD 100 or its equivalent in the account currency."
				}, {
					no: "4.1.2",
					text: "Any amendment to the minimum initial deposit takes effect only on publication of a revised version of this Policy approved by the Head of Retail Banking."
				}]
			}
		}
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
		sections: { "5.4": {
			crumb: ["Part 5 — Onboarding Controls", "5.4 Resident-foreigner customers"],
			clauses: [
				{
					no: "5.4.1",
					hl: true,
					text: "For non-resident and resident-foreigner onboarding, staff shall obtain evidence of employment or income source and complete sanctions and PEP screening prior to account activation."
				},
				{
					no: "5.4.2",
					text: "A source-of-funds declaration is required where the initial deposit exceeds USD 10,000 or its equivalent."
				},
				{
					no: "5.4.3",
					text: "The screening result reference shall be recorded in the account file before activation. An account shall not be activated against a pending screening result."
				}
			]
		} }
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
		sections: { "2.1": {
			crumb: ["Part 2 — Borrower Eligibility", "2.1 Business qualification"],
			clauses: [
				{
					no: "2.1.1",
					hl: true,
					text: "An applicant shall hold a valid business registration issued by the Ministry of Commerce or the competent local authority, and shall have operated at the registered premises for not less than twelve (12) months."
				},
				{
					no: "2.1.2",
					text: "Where the business has operated between six (6) and twelve (12) months, the application may proceed only with Credit Committee endorsement and at a reduced facility ceiling."
				},
				{
					no: "2.1.3",
					text: "A business operating for less than six (6) months, or without a registration, is not eligible under this facility. No branch-level exception is available."
				}
			]
		} }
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
		sections: { "4.2": {
			crumb: ["Part 4 — Authentication Issues", "4.2 OTP delivery and auto-fill"],
			clauses: [
				{
					no: "4.2.1",
					hl: true,
					text: "Where a one-time password is not filled in automatically, staff shall first establish whether the code was received at all. Auto-fill is a function of the customer's handset and its absence is not, by itself, a fault of the Bank's systems."
				},
				{
					no: "4.2.2",
					text: "Confirm that the mobile number registered against the CIF matches the SIM in the handset. A number changed at the counter takes effect on the following business day."
				},
				{
					no: "4.2.3",
					text: "Confirm that the application holds message-reading permission on the device. On iOS the operating system performs auto-fill and the application cannot enable it."
				},
				{
					no: "4.2.4",
					text: "The customer may enter the code by hand. Three consecutive incorrect entries suspend issuance for thirty (30) minutes."
				},
				{
					no: "4.2.5",
					text: "Where no code is received on any channel, escalate to Digital Channels Support on extension 4520 with the CIF and the handset model."
				}
			]
		} }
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
		sections: { "2026-014": {
			crumb: [
				"Groupware",
				"Notices 2026",
				"2026-014"
			],
			clauses: [{
				no: "1",
				hl: true,
				text: "Branches are reminded to verify visa category and remaining validity on the original passport, not on photocopies, following findings raised in the latest internal audit."
			}, {
				no: "2",
				text: "Where the receiving officer cannot sight the original, the account shall not be opened on the same day."
			}]
		} }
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
		sections: { "2026-027": {
			crumb: [
				"Groupware",
				"Notices 2026",
				"2026-027"
			],
			clauses: [{
				no: "1",
				hl: true,
				text: "For the duration of the Rainy Season Savings campaign, the initial deposit for a new savings account is USD 50. The campaign runs from 1 July 2026 to 30 September 2026 inclusive."
			}, {
				no: "2",
				text: "Branches should display the campaign leaflet at the counter for the duration of the period."
			}]
		} }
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
					{
						no: "3.2.1",
						text: "A card shall be activated only after delivery has been logged in the System and the Card Pickup Record has been signed by the cardholder. A card in PRE-ACTIVE state for which no delivery is logged cannot be activated through any channel."
					},
					{
						no: "3.2.2",
						hl: true,
						text: "The permitted activation channel is determined by the delivery method recorded at issuance. Cards collected at a branch may be activated by the cardholder through the Mobile Application or at any PPCBank ATM. Cards delivered by agency shall be activated only through a CCD activation call; Mobile Application activation is disabled for agency-delivered cards and will terminate with error ACT-04."
					},
					{
						no: "3.2.3",
						text: "Mobile Application activation requires the cardholder's device to be registered and bound to the cardholder's CIF. Where the registered device has changed within the preceding twenty-four (24) hours, activation is held until re-verification is completed by CCD."
					},
					{
						no: "3.2.4",
						text: "Three (3) consecutive failed activation attempts shall lock the activation function for thirty (30) minutes. The lock is released automatically and shall not be overridden at the branch."
					}
				]
			},
			"B12.3": {
				crumb: [
					"Part 3 — Card Servicing",
					"3.2 Activation",
					"B12.3 CCD activation call"
				],
				clauses: [{
					no: "B12.3",
					hl: true,
					text: "CCD shall place the activation call within one (1) business day of the delivery log being created. The cardholder's identity shall be verified against no fewer than three (3) data points held in the System before the card is set to ACTIVE. Cardholder hotline: 023 909 909 / 0963 909 909."
				}, {
					no: "B12.4",
					text: "Where the cardholder cannot be reached after three (3) documented attempts, CCD shall notify the originating branch for follow-up and record the outcome against the card."
				}]
			},
			"B18": {
				crumb: ["Part 3 — Card Servicing", "B18 Pre-active cards & destruction"],
				clauses: [
					{
						no: "B18.1",
						text: "The branch shall record every undelivered card on the Card Control Report and contact the cardholder for collection, with follow-up commencing no later than fifteen (15) days before the scheduled destruction date."
					},
					{
						no: "B18.2",
						hl: true,
						text: "A pre-active card which remains uncollected for more than two (2) months shall be returned to PAY for closure and destruction, and shall not be activated thereafter. The cardholder is required to submit a new card request; a replacement fee applies in accordance with the prevailing fee schedule."
					},
					{
						no: "B18.3",
						text: "PAY, together with IAD, shall close and destroy returned cards in a monthly batch against a generated destruction manifest."
					}
				]
			},
			"B6.1": {
				crumb: ["Part 2 — Credit Assessment", "B6.1 Eligibility gates"],
				clauses: [{
					no: "B6.1",
					hl: true,
					text: "An applicant for an unsecured personal credit card shall satisfy ALL of the following: monthly income not less than USD 500; K-Score not less than 750; no more than three (3) micro-loans each below USD 5,000; no more than three (3) CBC enquiries in the preceding thirty (30) days; no write-off or 90-day arrears in the preceding two (2) years; and continuous employment of not less than six (6) months."
				}, {
					no: "B6.1.3",
					text: "Failure of any single gate renders the applicant ineligible for an unsecured facility. The application may proceed only as a secured facility under B5."
				}]
			},
			"B6.2": {
				crumb: ["Part 2 — Credit Assessment", "B6.2 Credit limit engine"],
				clauses: [
					{
						no: "B6.2.1",
						hl: true,
						text: "Credit Limit = [(Total Annual Income × 80%) − Total Annual Installment] ÷ 12 × 2 × Limit Variable. Total Annual Income is monthly salary × 12. Total Annual Installment is the sum of monthly loan principal payments including PPCBank facilities, sourced from the CBC PLUS enquiry."
					},
					{
						no: "B6.2.4",
						text: "Limit Variable is determined by K-Score band: 1,201–1,400 → 100%; 1,021–1,200 → 90%; 951–1,020 → 80%; 851–950 → 70%; 801–850 → 60%; 750–800 → 50%. Where no K-Score is available, or the applicant is a PPCBank payroll customer, the Limit Variable shall be 80%."
					},
					{
						no: "B6.2.5",
						text: "The computed limit is capped by the default limit of the card type and remains subject to the approval authority matrix at B5."
					}
				]
			},
			"B5": {
				crumb: ["Part 2 — Credit Assessment", "B5 Approval authority matrix"],
				clauses: [
					{
						no: "B5.1",
						text: "Facilities secured by deposit shall be approved by the Branch Manager up to USD 3,000, and by the Manager of PAY or above above that threshold."
					},
					{
						no: "B5.3",
						hl: true,
						text: "Unsecured personal facilities shall be approved by the Branch Manager up to USD 3,000; by the Manager of CRS up to USD 5,000; by the Senior Manager of CRS up to USD 20,000; and by the Credit Committee above USD 20,000. All unsecured business facilities shall be approved by the Credit Committee irrespective of amount."
					},
					{
						no: "B5.4",
						text: "The branch shall officially request PAY with copies of supporting documents attached. PAY shall request CRS where CRS approval applies."
					}
				]
			},
			"B21": {
				crumb: ["Part 3 — Card Servicing", "B20/B21 Account changes & re-issue"],
				clauses: [{
					no: "B21.1",
					hl: true,
					text: "Amendments to cardholder particulars, PIN re-issue and card re-issue shall be initiated by the branch on the Cardholder Request Form. The branch shall retain the original hard copy and transmit the request to PAY through the System; no physical form is forwarded to PAY."
				}, {
					no: "B21.2",
					text: "PIN re-issue shall be processed only for cards in ACTIVE state. Where the card is inactive or suspended, CCD activation or un-suspension shall be completed first."
				}]
			}
		}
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
					{
						no: "106.1",
						text: "The Card Activation Exception Form (CAF-02) shall be raised in Groupware where an activation failure cannot be resolved at the counter on the first attempt."
					},
					{
						no: "106.2",
						hl: true,
						text: "The teller shall attach all of the following before submission: (a) a screenshot of the failed activation displaying the error code; (b) the signed Card Pickup Record; and (c) a copy of the cardholder's identification document. Submissions with incomplete attachments are rejected automatically by the workflow within one (1) business day."
					},
					{
						no: "106.3",
						text: "CAF-02 routes to CCD for channel reset. Where the card was delivered by agency, CCD performs the activation call directly and no further branch action is required."
					},
					{
						no: "106.4",
						text: "Chief Teller endorsement is required prior to submission in any case where the cardholder requests an activation channel override."
					}
				]
			},
			"104": {
				crumb: ["Chapter 5 — Cardholder Servicing", "#104 Card Information Change (branch template)"],
				clauses: [
					{
						no: "104.1",
						text: "This template governs any change to cardholder particulars captured at the branch counter: mobile number, address, email and employer. It does not cover credit limit changes, which follow the Limit Amendment Request."
					},
					{
						no: "104.2",
						hl: true,
						text: "The teller shall verify the cardholder's identity against the original identification document held on file before capturing any change, and shall confirm the card is in ACTIVE state. Where the card is inactive or suspended, the change is recorded but not transmitted until CCD completes activation or un-suspension."
					},
					{
						no: "104.3",
						text: "The completed Cardholder Request Form (CRF-01) is signed by the cardholder. The branch retains the signed original; only the digital record is transmitted to PAY through Groupware."
					},
					{
						no: "104.4",
						text: "Chief Teller verification is mandatory before submission. The requesting teller and the verifying Chief Teller are both recorded against the submission."
					},
					{
						no: "104.5",
						text: "Where the customer also requests a PIN re-issue in the same visit, raise it as a separate CRF-01 request; PIN re-issue is permitted only on ACTIVE cards."
					}
				]
			},
			"092b": {
				crumb: ["Chapter 5 — Cardholder Servicing", "#092 Customer Identification Verification"],
				clauses: [
					{
						no: "092.1",
						text: "Every counter transaction that affects a card or a cardholder record requires identity verification against the original identification document held on file."
					},
					{
						no: "092.2",
						hl: true,
						text: "The teller shall match no fewer than three data points — full name, date of birth and document number — and shall confirm the document has not expired. A photocopy presented by the customer is not acceptable where the original is held on file."
					},
					{
						no: "092.3",
						text: "For joint accounts, only the signee authorised on the account mandate may be verified for changes. A supplementary cardholder may not authorise any change to the principal cardholder's record."
					},
					{
						no: "092.4",
						text: "Where verification fails, the teller shall decline the request, explain the reason to the customer, and record the attempt against the cardholder record."
					}
				]
			},
			"118": {
				crumb: ["Chapter 8 — Branch Controls", "#118 End-of-Day Reconciliation"],
				clauses: [
					{
						no: "118.1",
						text: "At the close of business each branch reconciles physical card stock held at the counter against the Card Control Report."
					},
					{
						no: "118.2",
						hl: true,
						text: "Pre-active cards held beyond their control date shall be flagged for return to PAY, and captured cards shall be reconciled against the Card Capture Record with the fifteen (15) working-day return clock confirmed for each item."
					},
					{
						no: "118.3",
						text: "Any discrepancy is escalated to the Chief Teller the same day and recorded in Groupware before the branch closes. A discrepancy may not be carried to the following business day."
					},
					{
						no: "118.4",
						text: "The Chief Teller signs off the completed reconciliation. Unsigned reconciliations are reported automatically to Branch Operations."
					}
				]
			},
			"088": {
				crumb: ["Chapter 5 — Cardholder Servicing", "#088 Cardholder Request Form routing"],
				clauses: [{
					no: "088.2",
					hl: true,
					text: "Cardholder particulars updates are captured on the Cardholder Request Form and submitted to PAY through Groupware. The branch retains the signed original for its records. The requesting teller and the verifying Chief Teller shall both be recorded against the submission."
				}, {
					no: "088.4",
					text: "Requests submitted without Chief Teller verification are returned to the originating branch without processing."
				}]
			}
		}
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
		sections: { "2026-114": {
			crumb: [
				"Notices",
				"2026",
				"#2026-114 Branch Operations"
			],
			clauses: [
				{
					no: "1.",
					text: "Effective immediately, all card activation exceptions raised at branch counters shall be submitted through Groupware form CAF-02. Telephone requests to CCD for channel reset are discontinued and will not be actioned."
				},
				{
					no: "2.",
					hl: true,
					text: "Branches shall verify the delivery method recorded against the card before any activation attempt. Where the card was delivered by agency, the teller shall route directly to the CCD Channel Reset queue and shall not attempt Mobile Application activation. Repeated attempts trigger the thirty (30) minute activation lock and delay resolution for the cardholder."
				},
				{
					no: "3.",
					text: "The revised card fee schedule attached to this notice supersedes the schedule circulated on 14 February 2026 and applies to all replacement and re-issue requests received from the effective date."
				},
				{
					no: "4.",
					text: "Chief Tellers shall confirm that counter staff have read this notice. Queries to Branch Operations (COD) through the Groupware helpdesk."
				}
			]
		} }
	}
};
var GROUPWARE = {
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
			{
				id: "pan",
				label: "Card number",
				type: "text",
				value: "4642-30**-****-8817",
				locked: true
			},
			{
				id: "holder",
				label: "Cardholder",
				type: "text",
				value: "Kim Sophea",
				locked: true
			},
			{
				id: "err",
				label: "Error code",
				type: "select",
				value: "ACT-04",
				options: [
					"ACT-01",
					"ACT-04",
					"ACT-07"
				]
			},
			{
				id: "delivery",
				label: "Delivery method",
				type: "select",
				value: "Agency delivery",
				options: ["Agency delivery", "Branch pickup"]
			},
			{
				id: "override",
				label: "Channel override requested",
				type: "toggle",
				value: true
			},
			{
				id: "notes",
				label: "Teller notes",
				type: "textarea",
				value: "",
				placeholder: "What the customer reported and what you already tried"
			}
		],
		attachments: [
			{
				label: "Screenshot of failed activation showing error code",
				required: true
			},
			{
				label: "Signed Card Pickup Record",
				required: true
			},
			{
				label: "Cardholder identification document",
				required: true
			}
		]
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
			{
				id: "type",
				label: "Request type",
				type: "select",
				value: "Particulars update",
				options: [
					"Particulars update",
					"PIN re-issue",
					"Card re-issue"
				]
			},
			{
				id: "pan",
				label: "Card number",
				type: "text",
				value: "4642-30**-****-2210",
				locked: true
			},
			{
				id: "field",
				label: "Field to amend",
				type: "select",
				value: "Mobile number",
				options: [
					"Mobile number",
					"Address",
					"Email",
					"Employer"
				]
			},
			{
				id: "newval",
				label: "New value",
				type: "text",
				value: "",
				placeholder: "As shown on the customer's ID"
			}
		],
		attachments: [{
			label: "Signed Cardholder Request Form (original retained at branch)",
			required: true
		}, {
			label: "Cardholder identification document",
			required: true
		}]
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
			{
				id: "pan",
				label: "Card number",
				type: "text",
				value: "4642-30**-****-5531",
				locked: true
			},
			{
				id: "current",
				label: "Current limit",
				type: "text",
				value: "USD 3,000",
				locked: true
			},
			{
				id: "requested",
				label: "Requested limit",
				type: "text",
				value: "USD 8,000"
			},
			{
				id: "approver",
				label: "Computed approver",
				type: "text",
				value: "Senior Manager of CRS",
				locked: true
			},
			{
				id: "reason",
				label: "Customer justification",
				type: "textarea",
				value: "",
				placeholder: "Income change, usage pattern, upcoming expenditure"
			}
		],
		attachments: [{
			label: "Fresh CBC PLUS enquiry",
			required: true
		}, {
			label: "Income evidence (payslip or bank statement)",
			required: true
		}]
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
			{
				id: "holder",
				label: "Cardholder",
				type: "text",
				value: "Kim Sophea",
				locked: true
			},
			{
				id: "product",
				label: "Product",
				type: "select",
				value: "Credit Personal Gold",
				options: [
					"Debit Classic",
					"Credit Personal Classic",
					"Credit Personal Gold"
				]
			},
			{
				id: "reason",
				label: "Reason",
				type: "select",
				value: "Pre-active card destroyed (B18.2)",
				options: [
					"Pre-active card destroyed (B18.2)",
					"Lost or stolen",
					"Damaged"
				]
			},
			{
				id: "fee",
				label: "Replacement fee disclosed to customer",
				type: "toggle",
				value: false
			}
		],
		attachments: [{
			label: "Cardholder identification document",
			required: true
		}]
	}
};
var ATTACHMENTS = {
	"fee-schedule": {
		name: "Branch_Fee_Table_Rate_Schedule.xlsx",
		short: "Branch Fee Schedule .xlsx",
		type: "xlsx",
		size: "48 KB",
		updated: "12 Aug 2026",
		owner: "Payment Department",
		note: "Supersedes the 14 Feb 2026 schedule",
		preview: {
			kind: "sheet",
			sheet: "Fees 2026",
			headers: [
				"Fee type",
				"Classic",
				"Gold",
				"Platinum"
			],
			rows: [
				[
					"Issuing fee",
					"USD 5",
					"USD 15",
					"USD 50"
				],
				[
					"Annual fee",
					"USD 10",
					"USD 30",
					"USD 120"
				],
				[
					"Card replacement",
					"USD 5",
					"USD 5",
					"USD 10"
				],
				[
					"PIN re-issue",
					"USD 2",
					"USD 2",
					"Waived"
				],
				[
					"Late charge",
					"5% of minimum",
					"5% of minimum",
					"5% of minimum"
				],
				[
					"Cash advance",
					"1.7% / month",
					"1.7% / month",
					"1.7% / month"
				]
			]
		}
	},
	"policy-draft": {
		name: "Account_Information_Update_Request_Form.docx",
		short: "Account Update Form .docx",
		type: "docx",
		size: "126 KB",
		updated: "20 Aug 2026",
		owner: "Branch Operations (COD)",
		note: "Editable branch template",
		preview: {
			kind: "doc",
			heading: "Account Information Update Request Form (CRF-01)",
			paragraphs: [
				"Section A — Cardholder. Full name, CIF number, card number (masked), and contact number as currently held on file.",
				"Section B — Requested change. Tick one: mobile number · address · email · employer. State the new value exactly as it appears on the identification document presented.",
				"Section C — Verification. Teller confirms identity against the original ID on file and records the card state. Chief Teller countersigns before submission.",
				"Section D — Declaration. Cardholder signature and date. The branch retains this signed original; only the digital record is transmitted to PAY."
			]
		}
	},
	"signed-notice": {
		name: "Official_Signed_Policy_Announcement.pdf",
		short: "Policy Announcement .pdf",
		type: "pdf",
		size: "310 KB",
		updated: "22 Aug 2026",
		owner: "Operations Committee",
		note: "Executed copy with signatures",
		preview: {
			kind: "page",
			clauses: [
				{
					no: "",
					text: "PHNOM PENH COMMERCIAL BANK — INTERNAL NOTICE 2026-114"
				},
				{
					no: "",
					text: "Subject: New Branch Operational Process — Effective Immediately"
				},
				{
					no: "1.",
					text: "All card activation exceptions shall be submitted through Groupware form CAF-02 with effect from the date of this notice."
				},
				{
					no: "2.",
					text: "Telephone requests to CCD for channel reset are discontinued."
				},
				{
					no: "",
					text: "Approved by the Operations Committee · 22 August 2026 · Signed (COD Head, PAY Head)"
				}
			]
		}
	},
	"form-sample": {
		name: "CAF-02_Completed_Sample.png",
		short: "CAF-02 Sample .png",
		type: "png",
		size: "220 KB",
		updated: "22 Aug 2026",
		owner: "Branch Operations (COD)",
		note: "Reference for counter staff",
		preview: { kind: "formshot" }
	},
	"flow-diagram": {
		name: "Activation_Exception_Flow.jpg",
		short: "Activation Flow .jpg",
		type: "jpg",
		size: "184 KB",
		updated: "22 Aug 2026",
		owner: "Branch Operations (COD)",
		note: "Decision path from failed attempt to resolution",
		preview: { kind: "flow" }
	},
	"signature-sample": {
		name: "Approved_Customer_Signature_Sample.jpg",
		short: "Signature Sample .jpg",
		type: "jpg",
		size: "142 KB",
		updated: "18 Aug 2026",
		owner: "Branch Operations (COD)",
		note: "Reference for signature verification at the counter",
		preview: { kind: "signature" }
	}
};
var GW_LINKS = {
	ccr: {
		label: "Card Control Report",
		url: "https://groupware.ppcbank.local/reports/card-control",
		desc: "Pre-active card register and destruction timers"
	},
	cbc: {
		label: "CBC PLUS Enquiry",
		url: "https://cbc.ppcbank.local/plus",
		desc: "Credit bureau · K-Score and installments"
	},
	pickup: {
		label: "Card Pickup Records",
		url: "https://groupware.ppcbank.local/records/pickup",
		desc: "Delivery log and signature capture"
	},
	ccd: {
		label: "CCD Channel Reset Queue",
		url: "https://groupware.ppcbank.local/queues/ccd",
		desc: "Activation call and channel reset status"
	}
};
var SOURCE = (key, score) => ({
	key,
	score
});
var ANSWERS = {
	accountopen: {
		nine: true,
		superseded: true,
		evidence: {
			status: "sufficient",
			note: "3 current, approved sources"
		},
		summary: "Yes — a Korean national holding a valid **E-Type visa** can open a Savings Account as a **resident foreigner**, provided the visa has at least six months of remaining validity. Under six months, it is still possible but needs Branch Supervisor approval.",
		blocks: [
			{
				type: "label",
				n: 2,
				text: "Customer eligibility"
			},
			{
				type: "checks",
				items: [
					{
						mark: "ok",
						text: "**Eligible** — an E-Type (employment) visa is an accepted residency basis for an individual deposit account.",
						cites: ["aop-3.2.1"]
					},
					{
						mark: "warn",
						text: "**Check** — remaining visa validity must be six months or more on the day the account is opened.",
						note: "Under six months, see exceptions below.",
						cites: ["aop-3.2.1"]
					},
					{
						mark: "ask",
						text: "**Confirm with the customer** — residential address in Cambodia, and employer details."
					}
				]
			},
			{
				type: "label",
				n: 3,
				text: "Required documents"
			},
			{
				type: "checks",
				items: [
					{
						mark: "ok",
						text: "Passport — **the original**, not a copy.",
						cites: ["aop-3.2.1", "gw-014"]
					},
					{
						mark: "ok",
						text: "E-Type visa page showing six months or more remaining.",
						cites: ["aop-3.2.1"]
					},
					{
						mark: "ok",
						text: "Proof of address dated within three months — lease agreement or utility invoice in the customer's name.",
						cites: ["aop-3.2.1"]
					},
					{
						mark: "ok",
						text: "Employment letter or work permit from the Cambodian employer.",
						cites: ["kyc-5.4"]
					},
					{
						mark: "ok",
						text: "Completed account opening form and signature card.",
						cites: ["aop-3.2.1"]
					}
				]
			},
			{
				type: "label",
				n: 4,
				text: "Compliance checks"
			},
			{
				type: "checks",
				items: [{
					mark: "warn",
					text: "Source-of-funds declaration if the initial deposit is over **USD 10,000**.",
					cites: ["kyc-5.4"]
				}, {
					mark: "warn",
					text: "Sanctions and PEP screening must be **complete, not pending**, before the account is activated.",
					cites: ["kyc-5.4"]
				}]
			},
			{
				type: "interp",
				text: "For an E-Type holder the employer is normally the income source, so the employment letter usually satisfies the income evidence in 5.4. The SOP does not say this in so many words — treat it as guidance, and ask Compliance if the case is unusual."
			},
			{
				type: "label",
				n: 5,
				text: "How to process it"
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "Sight the original passport and visa page; take certified copies.",
						cites: ["gw-014"]
					},
					{
						text: "Run sanctions and PEP screening, and record the result reference in the file.",
						cites: ["kyc-5.4"]
					},
					{
						text: "Complete the account opening form and capture the specimen signature.",
						cites: ["aop-3.2.1"]
					},
					{ text: "Create the CIF and account as **Resident Foreigner — Individual**." },
					{ text: "Hand over the terms and conditions and obtain the customer's acknowledgement." }
				]
			},
			{
				type: "label",
				n: 6,
				text: "Exception"
			},
			{
				type: "callout",
				tone: "warn",
				title: "Visa validity under six months",
				text: "The account can still be opened with **Branch Supervisor approval**. The account tenor may not run past the visa expiry date, and the approval must be recorded in the account file.",
				cites: ["aop-3.2.1"]
			}
		],
		actions: [
			{
				id: "checklist",
				kind: "ghost",
				icon: ClipboardList,
				tag: "guide",
				label: "Copy document checklist",
				note: "For your case note or the customer"
			},
			{
				id: "screening",
				kind: "ghost",
				icon: ShieldCheck,
				tag: "required",
				label: "Run sanctions / PEP screening",
				note: "Required before activation — KYC SOP 5.4"
			},
			{
				id: "endorse",
				kind: "approval",
				tag: "ai",
				label: "Prepare Supervisor approval request",
				note: "Only needed if visa validity is under six months"
			}
		],
		checklist: [
			{
				text: "Sight the original passport — not a photocopy",
				cite: "gw-014"
			},
			{
				text: "Confirm visa remaining validity is six months or more",
				cite: "aop-3.2.1"
			},
			{
				text: "Collect proof of address dated within three months",
				cite: "aop-3.2.1"
			},
			{
				text: "Collect the employment letter or work permit",
				cite: "kyc-5.4"
			},
			{
				text: "Complete sanctions and PEP screening",
				cite: "kyc-5.4"
			},
			{
				text: "Record the screening reference before activation",
				cite: "kyc-5.4"
			},
			{
				text: "If deposit is over USD 10,000, take a source-of-funds declaration",
				cite: "kyc-5.4"
			},
			{
				text: "If validity is under six months, obtain Supervisor approval",
				cite: "aop-3.2.1"
			}
		],
		attachments: ["form-sample", "signature"],
		sources: [
			SOURCE("aop-3.2.1", .95),
			SOURCE("kyc-5.4", .9),
			SOURCE("gw-014", .71)
		]
	},
	merchantloan: {
		evidence: {
			status: "partial",
			note: "eligibility depends on two facts not yet known"
		},
		clarify: {
			intro: "Merchant Loan eligibility turns on the business profile. Two facts decide which rule applies, and I would rather ask than assume:",
			questions: [{
				q: "Does the customer hold a valid business registration?",
				hint: "Ministry of Commerce, or the competent local authority.",
				options: [
					"Yes, registered",
					"No / informal business",
					"Not sure"
				]
			}, {
				q: "How long has the business operated at its current premises?",
				hint: "This is what sets the approval path.",
				options: [
					"12 months or more",
					"6 to 12 months",
					"Under 6 months"
				]
			}],
			note: "The Copilot lays out eligibility and the approval path. **It does not make the credit decision** — that stays with the credit authority.",
			cites: ["ml-2.1"]
		},
		summary: "",
		blocks: [],
		actions: [],
		checklist: [],
		attachments: [],
		sources: [SOURCE("ml-2.1", .88)]
	},
	otp: {
		evidence: {
			status: "sufficient",
			note: "1 current, approved source"
		},
		summary: "Auto-fill is a **handset feature, not a bank system** — so start by finding out whether the code arrived at all. If it did, the customer can simply type it in; if it did not, work down the four checks below.",
		blocks: [
			{
				type: "label",
				n: 2,
				text: "Check in this order"
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "Ask whether the SMS **arrived**. If it did, the code can be entered by hand — this is not a fault.",
						cites: ["app-4.2"]
					},
					{
						text: "Confirm the mobile number on the CIF matches the SIM in the handset. A number changed at the counter only takes effect **the next business day**.",
						cites: ["app-4.2"]
					},
					{
						text: "Check that the app has message-reading permission. **On iPhone this cannot be switched on** — the operating system controls auto-fill.",
						cites: ["app-4.2"]
					},
					{
						text: "If nothing arrives on any channel, escalate to Digital Channels Support on **extension 4520** with the CIF and handset model.",
						cites: ["app-4.2"]
					}
				]
			},
			{
				type: "callout",
				tone: "warn",
				title: "Three wrong entries suspend the code for 30 minutes",
				text: "Tell the customer this before they start typing — otherwise a well-meant retry locks them out and the visit is wasted.",
				cites: ["app-4.2"]
			},
			{
				type: "interp",
				text: "In practice most of these turn out to be an iPhone with auto-fill unavailable, where the code did arrive. Confirming receipt first usually ends the call in under a minute. The SOP does not rank the causes — this is from support volumes, not policy."
			}
		],
		actions: [{
			id: "checklist",
			kind: "ghost",
			icon: ClipboardList,
			tag: "guide",
			label: "Copy troubleshooting steps"
		}, {
			id: "ccd",
			kind: "ghost",
			icon: Phone,
			tag: "ai",
			label: "Call Digital Channels Support",
			note: "Extension 4520 — only after the four checks"
		}],
		checklist: [
			{
				text: "Confirm whether the SMS arrived at all",
				cite: "app-4.2"
			},
			{
				text: "Check the CIF mobile number against the SIM",
				cite: "app-4.2"
			},
			{
				text: "Check message permission (not available on iPhone)",
				cite: "app-4.2"
			},
			{
				text: "Warn the customer about the three-attempt limit",
				cite: "app-4.2"
			},
			{
				text: "Escalate to extension 4520 if nothing arrives",
				cite: "app-4.2"
			}
		],
		attachments: [],
		sources: [SOURCE("app-4.2", .93)]
	},
	conflict: {
		evidence: {
			status: "conflict",
			note: "two documents in force disagree"
		},
		summary: "",
		conflict: {
			title: "Two documents currently in force give different amounts",
			body: "I will not choose between them. Please confirm with the document owner before you quote a figure to the customer.",
			items: [{
				cite: "aop-4.1",
				claim: "Minimum initial deposit is **USD 100**.",
				meta: "Policy · v4.2 · in force since 15 Jan 2026 · Retail Banking"
			}, {
				cite: "gw-027",
				claim: "Initial deposit is **USD 50** during the campaign.",
				meta: "Notice · issued 1 Jul 2026, valid to 30 Sep 2026 · Marketing"
			}],
			why: "The Policy states that the amount changes only when a revised Policy is published, and no revision has been issued. On its face the campaign notice cannot override it — but Marketing published it as current, so the discrepancy is real and needs an owner's decision.",
			whyCite: "aop-4.1"
		},
		blocks: [],
		actions: [{
			id: "confirm-owner",
			kind: "ghost",
			icon: Phone,
			tag: "required",
			label: "Confirm with Retail Banking",
			note: "Owner of the Account Opening Policy"
		}, {
			id: "report-conflict",
			kind: "ghost",
			icon: ShieldAlert,
			tag: "ai",
			label: "Report conflict to Knowledge Admin",
			note: "Flags both documents for reconciliation"
		}],
		checklist: [],
		attachments: [],
		sources: [SOURCE("aop-4.1", .94), SOURCE("gw-027", .92)]
	},
	nosource: {
		evidence: {
			status: "none",
			note: "no approved document covers this"
		},
		summary: "",
		nosource: {
			title: "No approved source covers this",
			body: "I searched the published policies, procedures and notices you can see, and found **nothing approved** on joint accounts with a minor. I will not guess at a rule that may not exist.",
			note: "This gap is recorded, so Knowledge Administrators can see which topics staff are asking about and have no answer for."
		},
		blocks: [],
		actions: [{
			id: "ask-dept",
			kind: "ghost",
			icon: Phone,
			tag: "required",
			label: "Ask Retail Product Department",
			note: "Owner of deposit product rules"
		}, {
			id: "request-doc",
			kind: "ghost",
			icon: UploadCloud,
			tag: "ai",
			label: "Request knowledge registration",
			note: "Asks an admin to add the missing procedure"
		}],
		checklist: [],
		attachments: [],
		sources: []
	},
	amlflag: {
		minClearance: 3,
		evidence: {
			status: "sufficient",
			note: "1 current, approved source"
		},
		summary: "Deposits placed **just under the reporting threshold** by the same customer inside a seven-day window are a structuring indicator, and must be reported internally even when no single deposit is itself reportable. **Do not tell the customer** that a report has been raised.",
		blocks: [
			{
				type: "label",
				n: 2,
				text: "What to do"
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "Complete the transaction normally. Refusing it, or delaying it visibly, tips the customer off.",
						cites: ["aml-3.1"]
					},
					{
						text: "Raise the internal report **the same business day**, through the AML case channel — not by email.",
						cites: ["aml-3.1"]
					},
					{
						text: "Record the deposit references and the seven-day pattern you observed in the case note.",
						cites: ["aml-3.1"]
					}
				]
			},
			{
				type: "callout",
				tone: "warn",
				title: "Do not disclose the report",
				text: "Telling the customer that an indicator was raised is itself a breach. Answer any question about the deposit at face value and route the rest to Compliance.",
				cites: ["aml-3.1"]
			}
		],
		actions: [{
			id: "ask-dept",
			kind: "ghost",
			icon: Phone,
			tag: "required",
			label: "Raise the internal AML report",
			note: "Same business day — Compliance case channel"
		}],
		checklist: [
			{
				text: "Complete the transaction without signalling anything to the customer",
				cite: "aml-3.1"
			},
			{
				text: "Raise the internal report the same business day",
				cite: "aml-3.1"
			},
			{
				text: "Record the deposit references and the pattern observed",
				cite: "aml-3.1"
			}
		],
		attachments: [],
		sources: [SOURCE("aml-3.1", .94)]
	},
	restricted: {
		evidence: {
			status: "restricted",
			note: "outside your access scope"
		},
		summary: "",
		restricted: {
			title: "This topic is outside your access scope",
			body: "I cannot answer this at your current permission level, and I cannot tell you whether a document on it exists — that would disclose the thing the restriction protects.",
			route: "Compliance Department (CMP)",
			note: "The request was recorded in the access audit trail. Nothing about the topic was returned."
		},
		blocks: [],
		actions: [{
			id: "ask-dept",
			kind: "ghost",
			icon: Phone,
			tag: "required",
			label: "Contact Compliance Department",
			note: "They can answer this, or grant access"
		}, {
			id: "endorse",
			kind: "approval",
			tag: "ai",
			label: "Ask a Supervisor to look it up",
			note: "A Branch Supervisor holds the clearance this needs"
		}],
		checklist: [],
		attachments: [],
		sources: []
	},
	activation: {
		summary: "A failed mobile activation resolves to one of four states. Check them in this order — the first three are fixable at the counter, the fourth is not.",
		blocks: [
			{
				type: "label",
				text: "Diagnose the cause"
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "**Delivery not logged.** The card is still PRE-ACTIVE and no channel will activate it.",
						cites: ["visa-3.2"]
					},
					{
						text: "**Agency-delivered card.** Mobile App activation is disabled by design and terminates with error **ACT-04**. This is the most common cause of the failure you are seeing.",
						cites: ["visa-3.2", "visa-b12.3"]
					},
					{
						text: "**Unregistered or recently changed device.** Activation is held for 24 hours until CCD re-verifies the device against the CIF.",
						cites: ["visa-3.2"]
					},
					{
						text: "**Activation locked.** Three consecutive failed attempts lock the function for 30 minutes, and the lock cannot be overridden at the branch.",
						cites: ["visa-3.2"]
					}
				]
			},
			{
				type: "label",
				text: "Resolve at the counter"
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "Confirm delivery is logged and the Card Pickup Record is signed.",
						cites: ["visa-3.2"]
					},
					{
						text: "Check the delivery method on the card record. If it is **agency-delivered, stop** — route to CCD for the activation call and do not retry the app.",
						cites: ["visa-b12.3"]
					},
					{
						text: "If branch-collected, confirm the customer's device is registered to their CIF, then re-attempt **once**.",
						cites: ["visa-3.2"]
					},
					{
						text: "If it still fails, raise **CAF-02** in Groupware with the error-code screenshot, the signed Pickup Record and the customer's ID.",
						cites: ["gw-106"]
					}
				]
			},
			{
				type: "callout",
				tone: "warn",
				title: "Attach all three items before you submit",
				text: "CAF-02 submissions with incomplete attachments are auto-rejected by the workflow within one business day — the customer would have to return.",
				cites: ["gw-106"]
			},
			{
				type: "links",
				title: "Operational links",
				items: ["pickup", "ccd"]
			}
		],
		actions: [
			{
				id: "gw-form",
				kind: "primary",
				icon: Link2,
				label: "Open CAF-02 Form",
				form: "CAF-02"
			},
			{
				id: "endorse",
				kind: "approval",
				label: "Request Chief Approval",
				note: "Required for a channel override (Manual #106.4)"
			},
			{
				id: "ccd",
				kind: "ghost",
				icon: Phone,
				label: "Call CCD Hotline",
				note: "023 909 909"
			}
		],
		checklist: [
			{
				text: "Verify delivery is logged and Pickup Record signed",
				cite: "visa-3.2"
			},
			{
				text: "Read the delivery method on the card record",
				cite: "visa-3.2"
			},
			{
				text: "If agency-delivered — hand off to CCD, do not retry",
				cite: "visa-b12.3"
			},
			{
				text: "Confirm device is registered to the customer's CIF",
				cite: "visa-3.2"
			},
			{
				text: "Re-attempt activation once only",
				cite: "visa-3.2"
			},
			{
				text: "Capture screenshot of the error code",
				cite: "gw-106"
			},
			{
				text: "Attach Pickup Record + customer ID to CAF-02",
				cite: "gw-106"
			},
			{
				text: "Submit CAF-02 and give the customer the reference number",
				cite: "gw-106"
			}
		],
		attachments: [
			"form-sample",
			"flow-diagram",
			"fee-schedule"
		],
		sources: [
			SOURCE("visa-3.2", .94),
			SOURCE("gw-106", .91),
			SOURCE("visa-b12.3", .86),
			SOURCE("visa-b18", .62)
		]
	},
	preactive: {
		summary: "That card is past the two-month pre-active limit. It cannot be activated at all — the resolution is a new card request, not a retry.",
		blocks: [
			{
				type: "callout",
				tone: "block",
				title: "Activation is not available for this card",
				text: "A pre-active card uncollected for more than two months is returned to PAY for closure and destruction, and cannot be activated thereafter.",
				cites: ["visa-b18"]
			},
			{
				type: "label",
				text: "What to do instead"
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "Confirm the pre-active date on the Card Control Report before you tell the customer anything.",
						cites: ["visa-b18"]
					},
					{
						text: "Explain that a new card request is required and that a **replacement fee applies** per the prevailing fee schedule.",
						cites: ["visa-b18"]
					},
					{
						text: "Complete a new card request; the existing plastic is returned to PAY in the monthly destruction batch.",
						cites: ["visa-b18"]
					}
				]
			}
		],
		actions: [
			{
				id: "blocked-retry",
				kind: "blocked",
				label: "Retry Activation",
				reason: "Card has been pre-active for over 2 months — cannot be activated",
				cite: "visa-b18"
			},
			{
				id: "new-request",
				kind: "primary",
				icon: Link2,
				label: "Open New Card Request",
				form: "NCR-01"
			},
			{
				id: "ccr",
				kind: "link",
				icon: ScrollText,
				label: "Card Control Report",
				link: "ccr"
			}
		],
		checklist: [
			{
				text: "Confirm pre-active date on the Card Control Report",
				cite: "visa-b18"
			},
			{
				text: "Inform customer a new request is required",
				cite: "visa-b18"
			},
			{
				text: "Disclose the replacement fee before proceeding",
				cite: "visa-b18"
			},
			{
				text: "Raise the new card request",
				cite: "visa-b18"
			},
			{
				text: "Flag the old plastic for return to PAY",
				cite: "visa-b18"
			}
		],
		attachments: [
			"fee-schedule",
			"signed-notice",
			"flow-diagram"
		],
		sources: [
			SOURCE("visa-b18", .96),
			SOURCE("visa-3.2", .71),
			SOURCE("gw-106", .55)
		]
	},
	eligibility: {
		summary: "Unsecured personal cards have six eligibility gates, and **all six must pass**. Any single failure means the application can only proceed as a secured facility.",
		blocks: [
			{
				type: "label",
				text: "The six gates"
			},
			{
				type: "list",
				ordered: false,
				items: [
					{
						text: "Monthly income **≥ USD 500**",
						cites: ["visa-b6.1"]
					},
					{
						text: "K-Score **≥ 750**",
						cites: ["visa-b6.1"]
					},
					{
						text: "No more than **3 micro-loans**, each below USD 5,000",
						cites: ["visa-b6.1"]
					},
					{
						text: "No more than **3 CBC enquiries** in the last 30 days",
						cites: ["visa-b6.1"]
					},
					{
						text: "**No write-off or 90-day arrears** in the last 2 years",
						cites: ["visa-b6.1"]
					},
					{
						text: "Continuous employment **≥ 6 months**",
						cites: ["visa-b6.1"]
					}
				]
			},
			{
				type: "callout",
				tone: "info",
				title: "If a gate fails",
				text: "The application is ineligible as unsecured. It may still proceed as a deposit-secured or loan-secured facility under B5 — do not simply reject the customer.",
				cites: ["visa-b6.1"]
			}
		],
		actions: [{
			id: "gw-form",
			kind: "primary",
			icon: Link2,
			label: "Open New Card Request",
			form: "NCR-01"
		}, {
			id: "cbc",
			kind: "link",
			icon: Database,
			label: "CBC PLUS Enquiry",
			link: "cbc"
		}],
		checklist: [
			{
				text: "Confirm monthly income ≥ USD 500",
				cite: "visa-b6.1"
			},
			{
				text: "Retrieve K-Score and confirm ≥ 750",
				cite: "visa-b6.1"
			},
			{
				text: "Count micro-loans below USD 5,000 (max 3)",
				cite: "visa-b6.1"
			},
			{
				text: "Count CBC enquiries in last 30 days (max 3)",
				cite: "visa-b6.1"
			},
			{
				text: "Check 2-year write-off / arrears history",
				cite: "visa-b6.1"
			},
			{
				text: "Verify employment ≥ 6 months",
				cite: "visa-b6.1"
			}
		],
		sources: [
			SOURCE("visa-b6.1", .97),
			SOURCE("visa-b6.2", .78),
			SOURCE("visa-b5", .64)
		]
	},
	limit: {
		summary: "A limit increase is a computation followed by a routing decision. The system computes both — never calculate the limit by hand.",
		blocks: [
			{
				type: "label",
				text: "The computation"
			},
			{
				type: "calc",
				formula: "[(Annual Income × 80%) − Annual Installment] ÷ 12 × 2 × Limit Variable",
				rows: [
					["Monthly salary", "USD 2,200"],
					["Monthly installments (CBC PLUS)", "USD 400"],
					["K-Score", "1,080 → band 1,021–1,200"],
					["Limit Variable", "90%"]
				],
				result: "USD 8,000",
				resultNote: "within the Personal Gold cap of USD 50,000",
				cites: ["visa-b6.2"]
			},
			{
				type: "label",
				text: "The routing"
			},
			{
				type: "callout",
				tone: "info",
				title: "USD 8,000 unsecured personal → Senior Manager of CRS",
				text: "Above USD 5,000 and up to USD 20,000, unsecured personal facilities are approved by the Senior Manager of CRS. This exceeds Branch Manager authority — do not route it to the branch.",
				cites: ["visa-b5"]
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "Collect the supporting documents and run a fresh CBC PLUS enquiry.",
						cites: ["visa-b6.2"]
					},
					{
						text: "Have the Chief Teller verify the request form before routing.",
						cites: ["gw-088"]
					},
					{
						text: "Submit to PAY with attached copies; PAY requests CRS where CRS approval applies.",
						cites: ["visa-b5"]
					}
				]
			}
		],
		actions: [{
			id: "gw-form",
			kind: "primary",
			icon: Link2,
			label: "Open LAR-01 Form",
			form: "LAR-01"
		}, {
			id: "endorse",
			kind: "approval",
			label: "Request Chief Approval",
			note: "Chief Teller verification before routing"
		}],
		checklist: [
			{
				text: "Run fresh CBC PLUS enquiry",
				cite: "visa-b6.2"
			},
			{
				text: "Confirm K-Score band and Limit Variable",
				cite: "visa-b6.2"
			},
			{
				text: "Collect income evidence",
				cite: "visa-b6.1"
			},
			{
				text: "Chief Teller verifies the request form",
				cite: "gw-088"
			},
			{
				text: "Route to PAY with attached copies",
				cite: "visa-b5"
			}
		],
		sources: [
			SOURCE("visa-b6.2", .95),
			SOURCE("visa-b5", .92),
			SOURCE("gw-088", .7)
		]
	},
	tellerinfo: {
		summary: "Cardholder particulars updates run on the Cardholder Request Form through Groupware. The branch keeps the signed original — no physical form goes to PAY.",
		blocks: [
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "Capture the change on the **Cardholder Request Form** and obtain the customer's signature.",
						cites: ["visa-b21"]
					},
					{
						text: "Retain the signed original at the branch; transmit the request to PAY through the System.",
						cites: ["visa-b21"]
					},
					{
						text: "Record both the requesting teller and the verifying **Chief Teller** against the submission.",
						cites: ["gw-088"]
					}
				]
			},
			{
				type: "callout",
				tone: "warn",
				title: "Unverified requests are returned unprocessed",
				text: "A submission without Chief Teller verification is sent back to the originating branch with no action taken.",
				cites: ["gw-088"]
			},
			{
				type: "callout",
				tone: "info",
				title: "PIN re-issue is ACTIVE-only",
				text: "If the same customer also asks for a PIN re-issue, the card must be ACTIVE. On an inactive or suspended card, CCD activation or un-suspension comes first.",
				cites: ["visa-b21"]
			}
		],
		actions: [{
			id: "gw-form",
			kind: "primary",
			icon: Link2,
			label: "Open CRF-01 Form",
			form: "CRF-01"
		}, {
			id: "endorse",
			kind: "approval",
			label: "Request Chief Approval",
			note: "Verification is mandatory (Manual #088.4)"
		}],
		checklist: [
			{
				text: "Complete the Cardholder Request Form",
				cite: "visa-b21"
			},
			{
				text: "Obtain the customer's signature",
				cite: "visa-b21"
			},
			{
				text: "File the signed original at the branch",
				cite: "visa-b21"
			},
			{
				text: "Chief Teller verifies and is recorded",
				cite: "gw-088"
			},
			{
				text: "Transmit to PAY through Groupware",
				cite: "visa-b21"
			}
		],
		sources: [SOURCE("visa-b21", .93), SOURCE("gw-088", .9)]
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
				cites: ["gw-114"]
			},
			{
				type: "label",
				text: "What changed for you at the counter"
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "**Stop calling CCD** for channel resets — those requests are no longer actioned.",
						cites: ["gw-114"]
					},
					{
						text: "**Check the delivery method first.** Agency-delivered cards route straight to the CCD Channel Reset queue; do not attempt Mobile App activation.",
						cites: ["gw-114", "visa-3.2"]
					},
					{
						text: "**Raise CAF-02** with all three required attachments for anything you cannot clear at the counter.",
						cites: ["gw-106"]
					},
					{
						text: "**Use the new fee schedule** — it supersedes the 14 February 2026 circulation for all replacement and re-issue requests.",
						cites: ["gw-114"]
					}
				]
			},
			{
				type: "callout",
				tone: "warn",
				title: "Repeated attempts now cost the customer time",
				text: "Three failed attempts trigger a 30-minute activation lock that cannot be overridden at the branch — check the delivery method before you try.",
				cites: ["visa-3.2"]
			},
			{
				type: "links",
				title: "Operational links",
				items: ["ccd", "pickup"]
			}
		],
		summary: "Branch Operations issued notice #2026-114 today, effective immediately. It changes how you handle activation exceptions at the counter.",
		actions: [
			{
				id: "gw-notice",
				kind: "primary",
				icon: ScrollText,
				label: "Open Groupware Notice",
				notice: "gw-114"
			},
			{
				id: "gw-attach",
				kind: "attachments",
				icon: Paperclip,
				label: "Inspect Notice Attachments"
			},
			{
				id: "gw-caf",
				kind: "ghost",
				icon: Link2,
				label: "Open CAF-02",
				form: "CAF-02"
			},
			{
				id: "xls",
				kind: "export",
				icon: Download,
				label: "Download Fee Schedule .xlsx",
				attachment: "fee-schedule"
			},
			{
				id: "doc",
				kind: "export",
				icon: Eye,
				label: "Preview Account Update Form .docx",
				attachment: "policy-draft"
			},
			{
				id: "pdf",
				kind: "export",
				icon: Eye,
				label: "Preview Policy Announcement .pdf",
				attachment: "signed-notice"
			}
		],
		attachments: [
			"fee-schedule",
			"policy-draft",
			"signed-notice",
			"signature-sample"
		],
		checklist: [
			{
				text: "Read notice #2026-114 in full",
				cite: "gw-114"
			},
			{
				text: "Confirm Chief Teller has briefed counter staff",
				cite: "gw-114"
			},
			{
				text: "Stop telephone channel-reset requests to CCD",
				cite: "gw-114"
			},
			{
				text: "Check delivery method before any activation attempt",
				cite: "visa-3.2"
			},
			{
				text: "Switch to the 2026 fee schedule for replacements",
				cite: "gw-114"
			}
		],
		sources: [
			SOURCE("gw-114", .97),
			SOURCE("visa-3.2", .82),
			SOURCE("gw-106", .79)
		]
	},
	cardinfo: {
		summary: "Card information changes run on the branch Groupware template. Five steps, and two of them are hard gates that will bounce the submission if you skip them.",
		blocks: [
			{
				type: "label",
				text: "Teller steps at the counter"
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "**Verify identity against the original ID held on file** — not the copy the customer is carrying — and confirm the card is in **ACTIVE** state.",
						cites: ["gw-104"]
					},
					{
						text: "Capture the change on the **Cardholder Request Form (CRF-01)** and have the cardholder sign it.",
						cites: ["gw-104", "visa-b21"]
					},
					{
						text: "**Retain the signed original at the branch.** Only the digital record is transmitted to PAY — no physical form is forwarded.",
						cites: ["gw-104", "gw-088"]
					},
					{
						text: "Obtain **Chief Teller verification** before submitting. Both your ID and the Chief Teller's are recorded against the submission.",
						cites: ["gw-104"]
					},
					{
						text: "If the customer also wants a PIN re-issue, raise it as a **separate CRF-01** — and only if the card is ACTIVE.",
						cites: ["gw-104", "visa-b21"]
					}
				]
			},
			{
				type: "callout",
				tone: "warn",
				title: "Two gates that bounce the submission",
				text: "A card that is not ACTIVE holds the change until CCD completes activation, and a submission without Chief Teller verification is returned to the branch unprocessed.",
				cites: ["gw-104", "gw-088"]
			},
			{
				type: "links",
				title: "Operational links",
				items: ["pickup", "ccd"]
			}
		],
		actions: [
			{
				id: "gw-html",
				kind: "primary",
				icon: Link2,
				label: "Open Groupware HTML Form",
				form: "CRF-01"
			},
			{
				id: "endorse",
				kind: "approval",
				label: "Request Chief Approval",
				note: "Mandatory before submission (HTML #104.4)"
			},
			{
				id: "gw-attach",
				kind: "attachments",
				icon: Paperclip,
				label: "View Form Template"
			},
			{
				id: "doc",
				kind: "export",
				icon: Eye,
				label: "Preview Account Update Form .docx",
				attachment: "policy-draft"
			}
		],
		attachments: [
			"policy-draft",
			"signature-sample",
			"fee-schedule"
		],
		checklist: [
			{
				text: "Verify identity against the original ID on file",
				cite: "gw-104"
			},
			{
				text: "Confirm the card is in ACTIVE state",
				cite: "gw-104"
			},
			{
				text: "Capture the change on CRF-01",
				cite: "gw-104"
			},
			{
				text: "Obtain the cardholder's signature",
				cite: "visa-b21"
			},
			{
				text: "File the signed original at the branch",
				cite: "gw-088"
			},
			{
				text: "Obtain Chief Teller verification",
				cite: "gw-104"
			},
			{
				text: "Transmit the digital record to PAY",
				cite: "gw-088"
			}
		],
		sources: [
			SOURCE("gw-104", .96),
			SOURCE("gw-088", .88),
			SOURCE("visa-b21", .84)
		]
	},
	visaverify: {
		summary: "Under Guideline v5 an unsecured limit increase is a verification sequence, then a computation, then a routing decision. Work the gates first — a single failure stops the request before any calculation matters.",
		blocks: [
			{
				type: "label",
				text: "Teller verification steps"
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "Confirm **monthly income ≥ USD 500** against current payslip or bank statement.",
						cites: ["visa-b6.1"]
					},
					{
						text: "Pull a fresh **CBC PLUS enquiry** and confirm **K-Score ≥ 750**. Below 750 the customer is ineligible for any unsecured facility.",
						cites: ["visa-b6.1"]
					},
					{
						text: "Count micro-loans below USD 5,000 — **maximum three** — and CBC enquiries in the last 30 days, also **maximum three**.",
						cites: ["visa-b6.1"]
					},
					{
						text: "Check for any **write-off or 90-day arrears in the last two years**, and confirm **employment ≥ 6 months**.",
						cites: ["visa-b6.1"]
					},
					{
						text: "Only once all six gates pass, let the system compute the limit — never calculate it by hand.",
						cites: ["visa-b6.2"]
					},
					{
						text: "Read the **computed approver** off the routing result and submit accordingly. The branch does not choose the approver.",
						cites: ["visa-b5"]
					}
				]
			},
			{
				type: "callout",
				tone: "info",
				title: "If a gate fails, do not simply reject",
				text: "The customer is ineligible as unsecured, but may still qualify for a deposit-secured or loan-secured facility under B5. Offer that before closing the conversation.",
				cites: ["visa-b6.1"]
			},
			{
				type: "callout",
				tone: "warn",
				title: "Above USD 5,000 leaves branch authority",
				text: "Branch Manager approval stops at USD 3,000. Between USD 5,000 and USD 20,000 the approver is the Senior Manager of CRS — routing it to the branch will bounce the request.",
				cites: ["visa-b5"]
			}
		],
		actions: [
			{
				id: "gw-form",
				kind: "primary",
				icon: Link2,
				label: "Open LAR-01 Form",
				form: "LAR-01"
			},
			{
				id: "cbc",
				kind: "link",
				icon: Database,
				label: "CBC PLUS Enquiry",
				link: "cbc"
			},
			{
				id: "endorse",
				kind: "approval",
				label: "Request Chief Approval",
				note: "Chief Teller verification before routing"
			},
			{
				id: "xls",
				kind: "export",
				icon: Download,
				label: "Download Fee Schedule .xlsx",
				attachment: "fee-schedule"
			}
		],
		attachments: ["fee-schedule", "policy-draft"],
		checklist: [
			{
				text: "Monthly income ≥ USD 500 evidenced",
				cite: "visa-b6.1"
			},
			{
				text: "Fresh CBC PLUS enquiry pulled",
				cite: "visa-b6.1"
			},
			{
				text: "K-Score ≥ 750 confirmed",
				cite: "visa-b6.1"
			},
			{
				text: "Micro-loans ≤ 3 and CBC enquiries ≤ 3",
				cite: "visa-b6.1"
			},
			{
				text: "No write-off / 90-day arrears in 2 years",
				cite: "visa-b6.1"
			},
			{
				text: "Employment ≥ 6 months verified",
				cite: "visa-b6.1"
			},
			{
				text: "Limit computed by the system, not by hand",
				cite: "visa-b6.2"
			},
			{
				text: "Submitted to the computed approver",
				cite: "visa-b5"
			}
		],
		sources: [
			SOURCE("visa-b6.1", .96),
			SOURCE("visa-b6.2", .9),
			SOURCE("visa-b5", .87),
			SOURCE("visa-b21", .52)
		]
	},
	custverify: {
		summary: "Identity verification is three data points against the original document on file — not the copy the customer hands you. Get this wrong and every downstream change is void.",
		blocks: [
			{
				type: "label",
				text: "At the counter"
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "Retrieve the **original identification document held on file**. A photocopy presented by the customer is not acceptable where the original is on file.",
						cites: ["gw-092"]
					},
					{
						text: "Match **at least three data points** — full name, date of birth and document number — and confirm the document has **not expired**.",
						cites: ["gw-092"]
					},
					{
						text: "For a joint account, verify only the **signee authorised on the mandate**. A supplementary cardholder cannot authorise changes to the principal record.",
						cites: ["gw-092"]
					},
					{
						text: "Confirm the card state before proceeding — changes on a non-ACTIVE card are held until CCD completes activation.",
						cites: ["gw-104"]
					}
				]
			},
			{
				type: "callout",
				tone: "block",
				title: "If verification fails, decline and record it",
				text: "Explain the reason to the customer, decline the request, and record the attempt against the cardholder record. Do not proceed on a partial match.",
				cites: ["gw-092"]
			}
		],
		actions: [{
			id: "gw-html",
			kind: "primary",
			icon: Link2,
			label: "Open Groupware HTML Form",
			form: "CRF-01"
		}, {
			id: "gw-attach",
			kind: "attachments",
			icon: Paperclip,
			label: "View Signature Sample"
		}],
		attachments: ["signature-sample", "policy-draft"],
		checklist: [
			{
				text: "Retrieve the original ID document on file",
				cite: "gw-092"
			},
			{
				text: "Match full name, date of birth, document number",
				cite: "gw-092"
			},
			{
				text: "Confirm the document has not expired",
				cite: "gw-092"
			},
			{
				text: "For joint accounts, confirm the authorised signee",
				cite: "gw-092"
			},
			{
				text: "Confirm the card is ACTIVE before proceeding",
				cite: "gw-104"
			}
		],
		sources: [
			SOURCE("gw-092", .96),
			SOURCE("gw-104", .83),
			SOURCE("visa-b21", .61)
		]
	},
	eodrecon: {
		summary: "End-of-day reconciliation is a card-stock count against the Card Control Report, and no discrepancy may cross into the next business day.",
		blocks: [
			{
				type: "label",
				text: "Close-of-business sequence"
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "Count physical card stock at the counter and reconcile it against the **Card Control Report**.",
						cites: ["gw-118"]
					},
					{
						text: "Flag any **pre-active card past its control date** for return to PAY.",
						cites: ["gw-118", "visa-b18"]
					},
					{
						text: "Reconcile captured cards against the **Card Capture Record** and confirm each item's **15 working-day** return clock.",
						cites: ["gw-118"]
					},
					{
						text: "Escalate any discrepancy to the **Chief Teller the same day** and record it in Groupware before the branch closes.",
						cites: ["gw-118"]
					},
					{
						text: "Obtain **Chief Teller sign-off**. Unsigned reconciliations report automatically to Branch Operations.",
						cites: ["gw-118"]
					}
				]
			},
			{
				type: "callout",
				tone: "warn",
				title: "A discrepancy cannot be carried overnight",
				text: "Unresolved differences must be recorded and escalated before close. Carrying one to the next business day is itself a control breach.",
				cites: ["gw-118"]
			},
			{
				type: "links",
				title: "Operational links",
				items: ["ccr", "pickup"]
			}
		],
		actions: [{
			id: "ccr",
			kind: "link",
			icon: ScrollText,
			label: "Card Control Report",
			link: "ccr"
		}, {
			id: "endorse",
			kind: "approval",
			label: "Request Chief Approval",
			note: "Chief Teller sign-off closes the reconciliation"
		}],
		attachments: ["fee-schedule", "signed-notice"],
		checklist: [
			{
				text: "Count counter card stock",
				cite: "gw-118"
			},
			{
				text: "Reconcile against the Card Control Report",
				cite: "gw-118"
			},
			{
				text: "Flag pre-active cards past control date",
				cite: "visa-b18"
			},
			{
				text: "Confirm 15 working-day clocks on captured cards",
				cite: "gw-118"
			},
			{
				text: "Escalate discrepancies to the Chief Teller",
				cite: "gw-118"
			},
			{
				text: "Obtain Chief Teller sign-off",
				cite: "gw-118"
			}
		],
		sources: [
			SOURCE("gw-118", .97),
			SOURCE("visa-b18", .74),
			SOURCE("gw-104", .5)
		]
	},
	gwform: {
		summary: "Three Groupware forms cover almost everything raised at the counter. Pick by what actually failed — the form determines the routing, and the routing is not yours to choose.",
		blocks: [
			{
				type: "label",
				text: "Which form to raise"
			},
			{
				type: "list",
				ordered: false,
				items: [
					{
						text: "**CAF-02 — Card Activation Exception.** Activation failed and you could not clear it at the counter. Routes to CCD for channel reset.",
						cites: ["gw-106"]
					},
					{
						text: "**CRF-01 — Cardholder Request Form.** Particulars update, PIN re-issue or card re-issue. Routes to PAY; the branch keeps the signed original.",
						cites: ["gw-088", "visa-b21"]
					},
					{
						text: "**LAR-01 — Limit Amendment Request.** Credit limit change. Routing is computed from the B5 approval matrix, never chosen by the branch.",
						cites: ["visa-b5"]
					}
				]
			},
			{
				type: "callout",
				tone: "warn",
				title: "Attachments are checked before any human sees the form",
				text: "Groupware auto-rejects incomplete submissions within one business day. Attach every required item before submitting, or the customer has to come back.",
				cites: ["gw-106"]
			},
			{
				type: "label",
				text: "Before you submit"
			},
			{
				type: "list",
				ordered: true,
				items: [
					{
						text: "Confirm the request type — the wrong form routes to the wrong queue and bounces back.",
						cites: ["gw-106"]
					},
					{
						text: "Attach every item marked required on the form itself.",
						cites: ["gw-106"]
					},
					{
						text: "Obtain Chief Teller verification where the form requires it.",
						cites: ["gw-088"]
					}
				]
			},
			{
				type: "links",
				title: "Operational links",
				items: [
					"ccr",
					"pickup",
					"ccd"
				]
			}
		],
		actions: [
			{
				id: "gw-caf",
				kind: "primary",
				icon: Link2,
				label: "Open CAF-02",
				form: "CAF-02"
			},
			{
				id: "gw-crf",
				kind: "ghost",
				icon: Link2,
				label: "Open CRF-01",
				form: "CRF-01"
			},
			{
				id: "gw-lar",
				kind: "ghost",
				icon: Link2,
				label: "Open LAR-01",
				form: "LAR-01"
			},
			{
				id: "endorse",
				kind: "approval",
				label: "Request Chief Approval",
				note: "Mandatory on CRF-01 (Manual #088.4)"
			}
		],
		checklist: [
			{
				text: "Identify the correct form for the request type",
				cite: "gw-106"
			},
			{
				text: "Open the form and confirm pre-filled card details",
				cite: "gw-106"
			},
			{
				text: "Attach every required document",
				cite: "gw-106"
			},
			{
				text: "Obtain Chief Teller verification where required",
				cite: "gw-088"
			},
			{
				text: "Submit and give the customer the reference number",
				cite: "gw-106"
			}
		],
		attachments: ["form-sample", "policy-draft"],
		sources: [
			SOURCE("gw-106", .94),
			SOURCE("gw-088", .9),
			SOURCE("visa-b5", .71),
			SOURCE("visa-b21", .66)
		]
	},
	nomatch: {
		noMatch: true,
		summary: "I could not find a confident answer to that in the selected scope. I will not guess at a rule — here is what I did find, and how to get an authoritative answer.",
		blocks: [{
			type: "callout",
			tone: "block",
			title: "No passage above the confidence threshold",
			text: "Widening the scope to All Manuals may help. If the question is genuinely not covered by a published manual, it belongs with the Payment Department as a policy query."
		}],
		actions: [{
			id: "escalate",
			kind: "primary",
			icon: CornerDownLeft,
			label: "Escalate to PAY",
			note: "Opens a policy query with your question attached"
		}, {
			id: "widen",
			kind: "ghost",
			icon: Layers,
			label: "Search All Manuals"
		}],
		checklist: [],
		sources: [SOURCE("visa-3.2", .34), SOURCE("gw-106", .29)]
	}
};
var routeQuery = (q) => {
	const s = q.toLowerCase();
	if (/aml|red ?flag|structur|money laundering|자금세탁|의심 거래|의심거래|보고 기준/.test(s + q)) return "amlflag";
	if (/joint account|minor|공동 명의|미성년/.test(s + q)) return "nosource";
	if (/minimum (initial )?deposit|initial deposit|최소 예치|초기 입금/.test(s + q)) return "conflict";
	if (/otp|auto-?fill|자동 입력|일회용 비밀번호/.test(s + q)) return "otp";
	if (/merchant loan|머천트|가맹점 대출/.test(s + q)) return "merchantloan";
	if (/savings account|e-?type|account opening|저축예금|계좌 개설|비자/.test(s + q)) return "accountopen";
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
var SHORTCUTS = [
	{
		domain: "Account Opening",
		q: "What documents are required for a Korean customer with an E-Type visa to open a Savings Account?"
	},
	{
		domain: "Loans",
		q: "A customer asked why they cannot apply for a Merchant Loan. What should I check?"
	},
	{
		domain: "Digital Support",
		q: "The OTP code is not auto-filling in the mobile app. How should I explain this to the customer?"
	}
];
var SEED_HISTORY = [
	{
		id: "h1",
		label: "Branch Card Info Update Process",
		q: "How do I process a customer card information update request in the branch?"
	},
	{
		id: "h2",
		label: "Visa Guideline v5 Limit Increase Rules",
		q: "What are the teller verification steps for an unsecured credit limit increase under Visa Guideline v5?"
	},
	{
		id: "h3",
		label: "Groupware Notice #104 Attachments",
		q: "Show me recent operational announcements and connected attachments."
	}
];
var PINNED = [{
	id: "p1",
	label: "End-of-Day Reconciliation Guide",
	q: "Walk me through the end-of-day reconciliation for card stock."
}, {
	id: "p2",
	label: "Customer Identification Verification",
	q: "What are the customer identification verification requirements at the counter?"
}];
var EMPTY_ANSWER = {};
var PERIODS = [
	{
		id: "7d",
		label: "Last 7 days",
		mult: .23,
		trendMult: 1.4
	},
	{
		id: "30d",
		label: "Last 30 days",
		mult: 1,
		trendMult: 1
	},
	{
		id: "90d",
		label: "Last 90 days",
		mult: 2.9,
		trendMult: .6
	}
];
var HEADLINE = [
	{
		key: "asked",
		label: "Questions answered",
		base: 7231,
		trend: 12,
		tipKey: "tipAsked"
	},
	{
		key: "solved",
		label: "Resolved without asking a senior",
		base: 86,
		suffix: "%",
		trend: 4,
		rate: true,
		tipKey: "tipSolved"
	},
	{
		key: "review",
		label: "Documents needing review",
		base: 23,
		trend: -6,
		rate: true,
		tone: "warn",
		tipKey: "tipReview"
	},
	{
		key: "coverage",
		label: "Questions with a source to cite",
		base: 91,
		suffix: "%",
		trend: 2,
		rate: true,
		tipKey: "tipCoverage"
	}
];
var TOP_SOPS = [
	{
		rank: 1,
		topic: "Card Limit Increase",
		queries: 1284,
		trend: 18,
		series: [
			58,
			62,
			71,
			66,
			79,
			88,
			92,
			100
		]
	},
	{
		rank: 2,
		topic: "Wire Transfer Verification",
		queries: 947,
		trend: 9,
		series: [
			70,
			66,
			74,
			69,
			78,
			81,
			76,
			84
		]
	},
	{
		rank: 3,
		topic: "Groupware Form 104",
		queries: 806,
		trend: 31,
		series: [
			32,
			38,
			44,
			51,
			63,
			72,
			85,
			96
		]
	},
	{
		rank: 4,
		topic: "Card Activation Exception",
		queries: 612,
		trend: -4,
		series: [
			82,
			78,
			75,
			71,
			74,
			68,
			66,
			64
		]
	},
	{
		rank: 5,
		topic: "End-of-Day Reconciliation",
		queries: 448,
		trend: 6,
		series: [
			54,
			57,
			55,
			60,
			58,
			63,
			61,
			66
		]
	}
];
var BRANCH_ACTIVITY = [
	{
		branch: "Phnom Penh Main",
		queries: 3120
	},
	{
		branch: "Toul Kork",
		queries: 1840
	},
	{
		branch: "Siem Reap",
		queries: 1105
	},
	{
		branch: "Battambang",
		queries: 764
	},
	{
		branch: "Sihanoukville",
		queries: 402
	}
];
var KNOWLEDGE_GAPS = [
	{
		query: "What is the staff parking policy at branch?",
		confidence: .21,
		hits: 37,
		owner: "HR"
	},
	{
		query: "How do I reverse a duplicate ATM withdrawal?",
		confidence: .34,
		hits: 92,
		owner: "Payment Department (PAY)"
	},
	{
		query: "Foreign currency cash limit per customer per day",
		confidence: .38,
		hits: 64,
		owner: "Branch Operations (COD)"
	},
	{
		query: "Dormant account reactivation checklist",
		confidence: .41,
		hits: 51,
		owner: "Branch Operations (COD)"
	}
];
var ADMIN_ID = "Admin #001";
var SUPERVISOR_ID = "Supervisor #1140";
var ESCALATIONS = [{
	id: "ESC-0142",
	title: "Account opening exception — visa validity under six months",
	from: "Sokha Lim · Teller #4081 · Toul Kork Branch",
	opened: "09:48",
	state: "open",
	question: "Korean customer, E-Type visa with 4 months remaining — can we open the Savings Account today?",
	finding: "The standard rule requires six months or more of remaining validity. An exception path exists with Branch Supervisor approval, with the account tenor capped at the visa expiry date. Every other document is complete and screening is clear.",
	cites: ["aop-3.2.1", "kyc-5.4"],
	why: "A policy exception needs a named approver. The Copilot prepared the request — it cannot approve one.",
	note: "Customer's employer confirms a contract renewal is in progress and the new visa application receipt is attached. Requesting the exception with a 4-month tenor only.",
	trail: [
		{
			at: "09:41",
			text: "Question asked by Sokha Lim (Teller)"
		},
		{
			at: "09:41",
			text: "Answer generated · 2 sources cited · evidence sufficient"
		},
		{
			at: "09:47",
			text: "Exception request drafted from the Copilot's suggestion"
		},
		{
			at: "09:48",
			text: "Escalated to Branch Supervisor"
		},
		{
			at: "—",
			text: "Awaiting decision"
		}
	]
}, {
	id: "ESC-0141",
	title: "Merchant Loan — business registered 8 months",
	from: "Dara Kem · Chief Teller #2207 · Toul Kork Branch",
	opened: "Yesterday",
	state: "open",
	question: "Business registered and trading 8 months. Can the Merchant Loan application proceed?",
	finding: "Between six and twelve months the application may proceed only with Credit Committee endorsement and at a reduced facility ceiling. Branch-level approval is not available at this tenure.",
	cites: ["ml-2.1"],
	why: "The policy names the Credit Committee, not the branch. This needs routing, not deciding here.",
	note: "Customer has banked with us for three years on the personal side. Requesting a view before I refuse it at the counter.",
	trail: [
		{
			at: "Yesterday 16:02",
			text: "Question asked by Dara Kem (Chief Teller)"
		},
		{
			at: "16:02",
			text: "Answer generated · 1 source cited"
		},
		{
			at: "16:10",
			text: "Escalated to Branch Supervisor"
		},
		{
			at: "—",
			text: "Awaiting decision"
		}
	]
}];
var ADMIN_METRICS = [
	{
		key: "manuals",
		label: "Total Indexed Docs",
		value: "1,047",
		unit: "Files",
		tone: "count"
	},
	{
		key: "vector",
		label: "Vector Engine Health",
		value: "Operational",
		unit: "Active",
		tone: "ok"
	},
	{
		key: "crawl",
		label: "Last Groupware Server Crawl",
		value: "12 mins ago",
		unit: "Automatic",
		tone: "neutral"
	}
];
var SETUP_STEPS = [
	{
		id: "connect",
		icon: Cable,
		title: "Connect where the documents live",
		body: "Show the Copilot where the bank keeps its manuals. It reads them where they are, so nothing is copied outside the bank.",
		cta: "Connect",
		done: "Reading from 4 places",
		rows: [
			{
				a: "Groupware server",
				b: "Notices and daily operating manuals",
				result: "412 documents found",
				log: "list /notices ......... 412 files"
			},
			{
				a: "Policy folder",
				b: "Card and branch procedures",
				result: "228 documents found",
				log: "list /policy .......... 228 files"
			},
			{
				a: "Loan archive",
				b: "Loan and credit files",
				result: "391 documents found",
				log: "list /loans ........... 391 files"
			},
			{
				a: "Signature store",
				b: "Customer signature samples",
				result: "16 documents found",
				log: "list /signatures ...... 16 files"
			}
		],
		confirm: {
			kind: "fields",
			title: "How the Copilot reaches your documents",
			body: "No new document system, and no copying files to another company. The Copilot reads what the bank already has, where it already sits.",
			explain: [
				{ text: "The Copilot server is installed inside the bank network, alongside the existing file servers." },
				{ text: "It signs in to Groupware and the shared folders the same way a staff member would — with its own account, limited to reading." },
				{ text: "It reads each document in place and keeps its searchable copy on that same in-house server." },
				{ text: "It re-checks the folders every 5 minutes, so a new notice or a revised manual shows up on its own." }
			],
			limit: "It cannot edit, move or delete anything, and no document is ever sent to an outside service.",
			fields: [
				{
					label: "Server address",
					value: "//gw.ppcbank.local"
				},
				{
					label: "Account",
					value: "svc_copilot"
				},
				{
					label: "Permission",
					value: "Read only"
				}
			],
			test: "Test connection",
			testing: "Testing",
			tested: "Reachable · 4 shared folders visible",
			cta: "Connect"
		},
		log: ["resolve gw.ppcbank.local -> 10.20.4.11", "auth svc_copilot · read-only bind ok"],
		logDone: "sources reachable · file list built"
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
				{
					name: "Mr_John_Card_Info_Change_SOP.html",
					value: "84 KB"
				},
				{
					name: "Account_Information_Update_Request_Form.docx",
					value: "126 KB"
				},
				{
					name: "Approved_Customer_Signature_Sample.jpg",
					value: "412 KB"
				}
			],
			cta: "Add documents"
		},
		log: [
			"stage {n} files -> /var/copilot/inbox",
			"sniff types · html, docx, jpeg",
			"split SOP by heading · clauses 1-14 preserved",
			"extract form fields · 11 labelled inputs",
			"ocr signature sample · 1 page, 300 dpi",
			"3 documents parsed · queued for reading"
		]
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
				{
					label: "Runs on",
					value: "ppcb-ai-01"
				},
				{
					label: "Documents",
					value: "1,047"
				},
				{
					label: "Roughly",
					value: "About 4 minutes"
				}
			],
			cta: "Start reading"
		},
		log: [
			"job#4417 start on ppcb-ai-01 · 1 worker",
			"read 1,047 documents · 18,402 sections",
			"search list ..... 6,120 / 18,402",
			"search list .... 13,940 / 18,402",
			"search list .... 18,402 / 18,402",
			"smoke test: 'card limit increase' -> 4 hits, top score 0.91",
			"job#4417 done · median answer 1.4s"
		]
	},
	{
		id: "policy",
		icon: ShieldCheck,
		title: "Choose who can see what",
		body: "Decide which teams can open which documents. If someone asks about a file they are not allowed to see, the Copilot tells them so instead of showing it.",
		cta: "Save access rules",
		done: "Access rules saved",
		rows: [
			{
				a: "All branch staff",
				b: "General manuals and notices",
				result: "184 staff",
				log: "apply branch_all -> manuals, notices"
			},
			{
				a: "Card operations",
				b: "Card issuing and limit rules",
				result: "23 staff",
				log: "apply card_ops -> card issuing, limits"
			},
			{
				a: "Credit and risk",
				b: "Loan files and assessments",
				result: "31 staff",
				log: "apply credit_risk -> loan files, assessments"
			},
			{
				a: "Branch managers",
				b: "Everything, plus approval overrides",
				result: "12 staff",
				log: "apply branch_mgr -> all + override"
			}
		],
		confirm: {
			kind: "rules",
			title: "Choose who can see what",
			body: "Tick the teams you want to grant now. Anyone outside a ticked group is told they do not have access — the Copilot never shows them the document. You can change this at any time.",
			cta: "Save access rules"
		},
		log: ["fetch staff groups from directory · 250 accounts"],
		logDone: "rules saved · checked before every answer"
	}
];
var DEPARTMENTS = [
	"Payment Department (PAY)",
	"Branch Operations (COD)",
	"Credit Risk (CRS)",
	"Call Center (CCD)",
	"Credit Management (CMD)"
];
var SENSITIVITY = [
	"PUBLIC_INTERNAL",
	"DEPARTMENT",
	"RESTRICTED",
	"CONFIDENTIAL"
];
var CATEGORIES = [
	"Card Operations",
	"Foreign Wire",
	"Branch SOPs",
	"Loan Operations",
	"Compliance",
	"Customer Service"
];
var ENGINE_MODELS = [{
	id: "external",
	label: "Enterprise Cloud LLM",
	note: "Phase 1 · synthesis only — the retrieved passages and the question leave the network"
}, {
	id: "llama-onprem",
	label: "On-Premise Llama 3.1 70B",
	note: "Phase 2 option · same adapter, nothing re-indexed"
}];
var ENGINE_DEFAULTS = {
	model: "external",
	chunk: 800,
	overlap: 120,
	threshold: .62
};
var TOP_SEARCHES = [
	{
		topic: "Card Information Change",
		n: 412
	},
	{
		topic: "Foreign Wire SOP",
		n: 318
	},
	{
		topic: "Credit Limit Increase",
		n: 264
	},
	{
		topic: "Groupware Form 104",
		n: 197
	},
	{
		topic: "Card Activation Exception",
		n: 143
	}
];
var PUBLISH_QUEUE = [{
	id: "pq1",
	doc: "Merchant Loan Policy v3.1",
	change: "New borrower eligibility thresholds in Part 2",
	maker: "Admin #002",
	submitted: "22 Aug 2026 14:10",
	checker: "Head of Digital Business"
}, {
	id: "pq2",
	doc: "Mobile App Support SOP v3.1",
	change: "OTP escalation extension corrected to 4520",
	maker: "Admin #001",
	submitted: "23 Aug 2026 09:02",
	checker: "Head of Digital Channels"
}];
var TEST_ANSWERS = {
	"aop-policy": {
		cite: "aop-3.2.1",
		note: "Answer found — cites 3.2.1, page 14."
	},
	"kyc-sop": {
		cite: "kyc-5.4",
		note: "Answer found — cites 5.4, page 31."
	},
	"merchant-loan": {
		cite: "ml-2.1",
		note: "Answer found — cites 2.1, page 9."
	},
	"mobile-sop": {
		cite: "app-4.2",
		note: "Answer found — cites 4.2, page 27."
	}
};
var LIB_STATS = [
	{
		key: "files",
		label: "Indexed manuals",
		unit: "Files",
		tone: "count",
		tipKey: "tipIndexed"
	},
	{
		key: "cats",
		label: "Active categories",
		value: "14",
		unit: "Departments",
		tipKey: "tipCategories"
	},
	{
		key: "health",
		label: "Vector database",
		value: "Operational",
		unit: "Healthy",
		tone: "ok",
		tipKey: "tipEngine"
	}
];
var INDEX_QUEUE = [
	{
		id: "q1",
		name: "Groupware_Notice_104.html",
		format: "html",
		category: "Card Operations",
		source: "Groupware · /notices/2026",
		date: "22 Aug 2026",
		chunks: 18,
		status: "live",
		version: "v1.0",
		publish: "published"
	},
	{
		id: "q2",
		name: "Fee_Schedule_2026.xlsx",
		format: "xlsx",
		category: "Branch SOPs",
		source: "Groupware · /notices/2026",
		date: "12 Aug 2026",
		chunks: 46,
		status: "live",
		version: "v2026.1",
		publish: "published"
	},
	{
		id: "q3",
		name: "Branch_SOP_Manual.pdf",
		format: "pdf",
		category: "Branch SOPs",
		source: "Server · /policy/branch",
		date: "19 Dec 2025",
		chunks: 1284,
		status: "live",
		version: "v3.4",
		publish: "published"
	},
	{
		id: "q4",
		name: "Visa_Card_Guidelines_v5.pdf",
		format: "pdf",
		category: "Card Operations",
		source: "Server · /policy/visa",
		date: "04 Jan 2026",
		chunks: 942,
		status: "live",
		version: "v5.0",
		publish: "published"
	},
	{
		id: "q5",
		name: "Wire_Transfer_Verification_SOP.html",
		format: "html",
		category: "Foreign Wire",
		source: "Groupware · /ops",
		date: "17 Jul 2026",
		chunks: 64,
		status: "live",
		version: "v1.2",
		publish: "published"
	},
	{
		id: "q6",
		name: "Correspondent_Bank_List.xlsx",
		format: "xlsx",
		category: "Foreign Wire",
		source: "Server · /policy/wire",
		date: "02 Jun 2026",
		chunks: 31,
		status: "live",
		version: "v8.1",
		publish: "pending"
	},
	{
		id: "q7",
		name: "Account_Update_Request_Form.docx",
		format: "docx",
		category: "Customer Service",
		source: "Groupware · /forms",
		date: "28 May 2026",
		chunks: 12,
		status: "live",
		version: "v2.0",
		publish: "published"
	},
	{
		id: "q8",
		name: "Loan_Restructure_Checklist.pdf",
		format: "pdf",
		category: "Loan Operations",
		source: "Server · /loans/policy",
		date: "11 Mar 2026",
		chunks: 208,
		status: "live",
		version: "v1.1",
		publish: "draft"
	},
	{
		id: "q9",
		name: "AML_Red_Flag_Indicators.pdf",
		format: "pdf",
		category: "Compliance",
		source: "Server · /policy/aml",
		date: "09 Feb 2026",
		chunks: 176,
		status: "live",
		version: "v2.0",
		publish: "published"
	},
	{
		id: "q10",
		name: "Signature_Specimen_Sample.jpg",
		format: "jpg",
		category: "Customer Service",
		source: "Groupware · /forms",
		date: "21 Aug 2026",
		chunks: 1,
		status: "vectorizing",
		version: "v1.0",
		publish: "draft"
	},
	{
		id: "q11",
		name: "Dormant_Account_Policy_2024.pdf",
		format: "pdf",
		category: "Branch SOPs",
		source: "Server · /policy/branch",
		date: "14 Nov 2024",
		chunks: 96,
		status: "failed",
		version: "v1.0",
		publish: "draft"
	},
	{
		id: "q12",
		name: "Account_Opening_Policy_Individuals_v4.1.pdf",
		format: "pdf",
		category: "Customer Service",
		source: "Server · /policy/retail",
		date: "03 Jul 2025",
		chunks: 812,
		status: "superseded",
		version: "v4.1",
		publish: "published"
	}
];
var PRESET_INGEST = [
	"Mr_John_Card_Info_Change_SOP.html",
	"Account_Information_Update_Request_Form.docx",
	"Approved_Customer_Signature_Sample.jpg"
];
var THEME = {
	dark: {
		"--ground": "#101112",
		"--page": "#191A1A",
		"--card": "#202222",
		"--card2": "#1D1F1F",
		"--sunken": "#2D2F2F",
		"--hover": "#3A3C3C",
		"--hover2": "#353737",
		"--hover3": "#252727",
		"--border": "#2E3030",
		"--border2": "#262828",
		"--border3": "#3D3F3F",
		"--tx1": "#F1F1F1",
		"--tx2": "#D8DADA",
		"--tx3": "#B4B7B7",
		"--tx4": "#9AA0A0",
		"--tx5": "#7E8585",
		"--tx6": "#5F6565",
		"--body": "#C4C7C7",
		"--sb": "#4A4D4D",
		"--sb-hi": "#626666",
		"--accent": "#13343B",
		"--focus": "#8A8D8D",
		"--link": "#F1F1F1",
		"--hl": "#14494F",
		"--hl-tx": "#D6F0F3",
		"--warn": "#C08A2E",
		"--warn-bg": "#2A2313",
		"--warn-tx": "#EBD9A8",
		"--ok": "#5FC08D",
		"--ok-bg": "#15291E"
	},
	light: {
		"--ground": "#FFFFFF",
		"--page": "#FBFAF4",
		"--card": "#FFFFFF",
		"--card2": "#FCFCF9",
		"--sunken": "#F0EFE8",
		"--hover": "#E5E3D9",
		"--hover2": "#F4F3EC",
		"--hover3": "#F7F6F0",
		"--border": "#E9E6DC",
		"--border2": "#F1EFE8",
		"--border3": "#D9D5C8",
		"--tx1": "#13343B",
		"--tx2": "#2C4F56",
		"--tx3": "#496A70",
		"--tx4": "#6B6B65",
		"--tx5": "#8E8E86",
		"--tx6": "#BEBDB4",
		"--body": "#3D5C63",
		"--sb": "#D5D2C5",
		"--sb-hi": "#B8B4A5",
		"--accent": "#13343B",
		"--focus": "#8A8D8D",
		"--link": "#13343B",
		"--hl": "#F7E9A8",
		"--hl-tx": "#13343B",
		"--warn": "#D9A03C",
		"--warn-bg": "#FDF6E3",
		"--warn-tx": "#6B4A12",
		"--ok": "#1D7A4D",
		"--ok-bg": "#E6F4EC"
	}
};
var LANGS = [
	{
		id: "en",
		label: "English",
		short: "EN"
	},
	{
		id: "km",
		label: "ភាសាខ្មែរ",
		short: "🇰🇭 KM"
	},
	{
		id: "ko",
		label: "한국어",
		short: "🇰🇷 KO"
	}
];
var UI = {
	en: {
		scope: "Scope:",
		resetDemo: "Reset Demo State",
		switchRole: "Switch role",
		voice: "Voice input",
		stopVoice: "Stop recording",
		listening: "Listening…",
		model: "Model",
		ask: "Ask",
		newSearch: "New Search",
		resetShort: "Reset",
		stepTellerShort: "AI Copilot",
		stepAdminShort: "Admin",
		resetPoc: "Reset",
		tabIngestion: "Document Ingestion & Pipeline",
		tabAnalytics: "Branch Query Analytics",
		topSops: "Top Queried SOPs",
		topSopsSub: "Most searched topics across all branches",
		branchActivity: "Branch Activity",
		branchActivitySub: "Query volume by branch, last 30 days",
		knowledgeGaps: "Knowledge Gap Alerts",
		knowledgeGapsSub: "Answered with low retrieval confidence — these SOPs need writing or updating",
		colTopic: "Topic",
		colQueries: "Queries",
		colTrend: "Trend",
		colQuery: "Query",
		colConfidence: "Confidence",
		colOwner: "Suggested owner",
		colHits: "Asked",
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
		setupDoneSub: "Your documents are searchable and the access rules are in place. This console now opens on the dashboard.",
		setupOpenDash: "Open dashboard",
		setupRerun: "Re-run setup",
		tabDocuments: "Documents",
		tabConnectors: "Connectors",
		stageConnect: "Stage 1 · 2 — Connect & crawl",
		stagePopulate: "Stage 4 — Populate content",
		stageLive: "Stage 3 — Go live",
		editPath: "Edit path",
		savePath: "Save",
		folderPath: "Server folder path",
		adminSub: "What the copilot can retrieve, and where it came from.",
		ingestTitle: "Document ingestion",
		ingestHint: "Drop HTML announcements, policy PDFs or attachments here",
		ingestFormats: "Supports .html · .pdf · .xlsx · .docx · .jpg",
		browseFiles: "Browse files",
		department: "Owning department",
		sensitivity: "Sensitivity",
		queueTitle: "Live indexing queue",
		recentlyIndexed: "Recently indexed",
		uploadedVia: "Uploaded via Admin Console",
		colDocument: "Document",
		colFormat: "Format",
		colSource: "Source",
		colUploaded: "Uploaded",
		colChunks: "Chunks",
		colStatus: "RAG status",
		colActions: "Actions",
		statusLive: "Live in index",
		statusVectorizing: "Vectorizing…",
		statusFailed: "Failed",
		reindex: "Re-index",
		previewInCopilot: "Preview in Copilot",
		archive: "Archive",
		archived: "Archived",
		connectorTitle: "Server connectors",
		connectorSub: "Automated polling of PPCBank internal directories",
		connectorActive: "Active",
		connectorPaused: "Paused",
		lastRun: "Last run",
		historyTitle: "PPCBank Copilot History",
		todaysQueries: "Today's Queries",
		pinnedProcedures: "Pinned Teller Procedures",
		collapseSidebar: "Collapse history",
		expandSidebar: "Show history",
		morning: "Good morning",
		afternoon: "Good afternoon",
		evening: "Good evening",
		searchPlaceholder: "Ask or search anything",
		searchingKnowledge: "Searching internal bank knowledge",
		sourcesCapsule: "Sources",
		sourcesAndAttachments: "Sources & Attachments",
		statusParsing: "Parsing",
		share: "Share",
		more: "More options",
		reasoning: "Reasoning through policy conflicts…",
		composing: "Composing answer…",
		sourcesFound: "Sources found across internal systems",
		searchedSources: "Searched {n} internal sources",
		clickExpand: "Click to expand",
		clickCollapse: "Click to collapse",
		tabDocumentArtifact: "Source Document",
		tabBrowse: "Library",
		openOriginal: "Open Original Document",
		downloadAttachment: "Download Attachment",
		seeDetails: "See details",
		browseDocuments: "Browse documents",
		manualsAndGuides: "Manuals & guides",
		signatureSpecimen: "Approved signature specimen",
		signedInAD: "Signed in via Active Directory",
		onPrem: "On-premise RAG engine",
		language: "Language",
		openDrawer: "Open reference drawer",
		close: "Close",
		scopeRetrieval: "Scope retrieval",
		emptyHeading: "PPCBank Operational Copilot",
		emptySub: "Search across 1,000+ branch guidelines, Groupware announcements, and operational templates.",
		runDemo: "Run demo",
		placeholder: "Ask anything about bank procedures…",
		composerNote: "Every answer is cited — open the source before advising a customer.",
		attach: "Attach",
		send: "Send",
		searching: "Searching manuals…",
		copy: "Copy",
		helpful: "Helpful",
		notHelpful: "Not helpful",
		regenerate: "Regenerate",
		sourcesCount: "sources",
		prevSource: "Previous source",
		nextSource: "Next source",
		requestApproval: "Request Chief Approval",
		endorseOverride: "Endorse Override",
		endorsed: "Endorsed by Chief Teller",
		declined: "Endorsement declined",
		pendingChief: "Pending Chief Teller",
		awaiting: "Awaiting your endorsement",
		approve: "Approve",
		decline: "Decline",
		tabDocument: "Source Document",
		tabForm: "Form",
		tabAttachments: "Linked Attachments",
		tabChecklist: "Checklist",
		tabSources: "Sources",
		notIndexed: "Passage not indexed",
		effective: "effective",
		page: "page",
		of: "of",
		sourceLang: "Source shown in its original language",
		docFooter: "PPCBank internal — not to be shared with unauthorized third parties (B1.7.3).",
		noticeFooter: "PPCBank Groupware · internal circulation only (B1.7.3).",
		noForm: "No form open",
		noFormSub: "Trigger one from an action button in the answer.",
		submitted: "submitted",
		routedTo: "Routed to",
		giveRef: "Give the customer reference",
		expectedWithin: "Expected response within",
		routesTo: "routes to",
		requiredAttachments: "Required attachments",
		attached: "Attached",
		required: "Required",
		optional: "Optional",
		incompleteWarn: "Incomplete submissions are auto-rejected within 1 business day.",
		saveDraft: "Save draft",
		submit: "Submit",
		sla: "SLA",
		prefilled: "Pre-filled from the card record",
		yes: "Yes",
		no: "No",
		noAttachments: "No attachments",
		noAttachmentsSub: "This answer has no linked Groupware files.",
		linkedFiles: "linked files",
		preview: "Preview",
		hide: "Hide",
		download: "Download",
		preparing: "Preparing",
		downloaded: "Downloaded",
		complianceChecklist: "Compliance checklist",
		noChecklist: "No checklist for this answer",
		noSources: "No sources retrieved",
		retrievedNote: "Retrieved passages — including any the answer did not cite",
		effectiveImmediately: "Effective immediately",
		notice: "Notice",
		quickActions: "Quick actions",
		openAttachments: "Open the attachment inspector",
		flowAria: "Activation exception decision flow",
		sourceFileLang: "File shown in its original language",
		canEndorse: "Can endorse overrides",
		cannotEndorse: "Endorsement via Chief Teller",
		demoTitle: "POC live demo flow",
		demoStepOf: "Task {n} of {total} ({pct}% complete)",
		demoAllDone: "All seven tasks complete",
		demoHide: "Hide the demo bar",
		demoToast: "Step {n} verified",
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
		revFoot: "Rows tick from what the application did, not from a claim. “By design” marks a property of the build rather than an action to perform.",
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
		setupSkip: "Skip to Dashboard",
		setupSkipHint: "For a repeat demo — completes setup and opens the console on the seeded library",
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
		reportAnswer: "Report",
		reportSent: "Reported"
	},
	ko: {
		scope: "범위:",
		resetDemo: "데모 상태 초기화",
		switchRole: "역할 전환",
		voice: "음성 입력",
		stopVoice: "녹음 중지",
		listening: "듣는 중…",
		model: "모델",
		ask: "질문",
		newSearch: "새 검색",
		resetShort: "초기화",
		stepTellerShort: "AI 코파일럿",
		stepAdminShort: "관리자",
		resetPoc: "초기화",
		tabIngestion: "문서 등록 및 파이프라인",
		tabAnalytics: "지점 질의 분석",
		topSops: "많이 조회된 업무절차",
		topSopsSub: "전 지점에서 가장 많이 검색된 주제",
		branchActivity: "지점별 활동",
		branchActivitySub: "최근 30일 지점별 질의량",
		knowledgeGaps: "지식 공백 알림",
		knowledgeGapsSub: "검색 신뢰도가 낮게 응답된 질의 — 해당 업무절차의 작성 또는 갱신이 필요합니다",
		colTopic: "주제",
		colQueries: "질의 수",
		colTrend: "추이",
		colQuery: "질의",
		colConfidence: "신뢰도",
		colOwner: "담당 제안",
		colHits: "질의 횟수",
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
		setupDoneSub: "문서를 검색할 수 있고 열람 권한도 적용되었습니다. 이제 이 화면은 대시보드로 시작합니다.",
		setupOpenDash: "대시보드 열기",
		setupRerun: "설정 다시 실행",
		tabDocuments: "문서",
		tabConnectors: "커넥터",
		stageConnect: "1 · 2 단계 — 연결 및 수집",
		stagePopulate: "4 단계 — 콘텐츠 등록",
		stageLive: "3 단계 — 서비스 반영",
		editPath: "경로 수정",
		savePath: "저장",
		folderPath: "서버 폴더 경로",
		adminSub: "코파일럿이 검색할 수 있는 자료와 그 출처를 관리합니다.",
		ingestTitle: "문서 등록",
		ingestHint: "HTML 공지, 정책 PDF 또는 첨부파일을 여기에 놓으세요",
		ingestFormats: "지원 형식 .html · .pdf · .xlsx · .docx · .jpg",
		browseFiles: "파일 선택",
		department: "담당 부서",
		sensitivity: "보안 등급",
		queueTitle: "실시간 색인 대기열",
		recentlyIndexed: "최근 색인됨",
		uploadedVia: "어드민 콘솔에서 등록됨",
		colDocument: "문서",
		colFormat: "형식",
		colSource: "출처",
		colUploaded: "등록일",
		colChunks: "청크",
		colStatus: "RAG 상태",
		colActions: "작업",
		statusLive: "색인 완료",
		statusVectorizing: "벡터화 중…",
		statusFailed: "실패",
		reindex: "재색인",
		previewInCopilot: "코파일럿에서 확인",
		archive: "보관",
		archived: "보관됨",
		connectorTitle: "서버 커넥터",
		connectorSub: "PPCBank 내부 디렉터리 자동 수집",
		connectorActive: "활성",
		connectorPaused: "일시중지",
		lastRun: "최근 실행",
		historyTitle: "PPCBank 코파일럿 검색 기록",
		todaysQueries: "오늘의 검색",
		pinnedProcedures: "고정된 창구 업무 절차",
		collapseSidebar: "기록 접기",
		expandSidebar: "기록 보기",
		morning: "좋은 아침입니다",
		afternoon: "안녕하세요",
		evening: "좋은 저녁입니다",
		searchPlaceholder: "무엇이든 질문하거나 검색하세요",
		searchingKnowledge: "사내 지식 검색 중",
		sourcesCapsule: "출처",
		sourcesAndAttachments: "출처 및 첨부파일",
		statusParsing: "구문 분석 중",
		share: "공유",
		more: "더보기",
		reasoning: "정책 충돌 검토 중…",
		composing: "답변 작성 중…",
		sourcesFound: "사내 시스템에서 검색된 출처",
		searchedSources: "사내 출처 {n}건 검색됨",
		clickExpand: "클릭하여 펼치기",
		clickCollapse: "클릭하여 접기",
		tabDocumentArtifact: "원문 문서",
		tabBrowse: "자료실",
		openOriginal: "원본 문서 열기",
		downloadAttachment: "첨부파일 다운로드",
		seeDetails: "자세히 보기",
		browseDocuments: "문서 찾아보기",
		manualsAndGuides: "매뉴얼 및 가이드",
		signatureSpecimen: "승인된 서명 견본",
		signedInAD: "Active Directory로 로그인됨",
		onPrem: "온프레미스 RAG 엔진",
		language: "언어",
		openDrawer: "참조 패널 열기",
		close: "닫기",
		scopeRetrieval: "검색 범위",
		emptyHeading: "PPCBank 업무 코파일럿",
		emptySub: "1,000건 이상의 지점 업무지침, 그룹웨어 공지 및 업무 템플릿을 통합 검색합니다.",
		runDemo: "데모 실행",
		placeholder: "은행 업무 절차에 대해 무엇이든 물어보세요…",
		composerNote: "모든 답변에는 출처가 표시됩니다 — 고객 안내 전 원문을 확인하세요.",
		attach: "첨부",
		send: "전송",
		searching: "매뉴얼 검색 중…",
		copy: "복사",
		helpful: "도움이 됨",
		notHelpful: "도움이 안 됨",
		regenerate: "다시 생성",
		sourcesCount: "개 출처",
		prevSource: "이전 출처",
		nextSource: "다음 출처",
		requestApproval: "수석 창구직원 승인 요청",
		endorseOverride: "채널 예외 승인",
		endorsed: "수석 창구직원 승인 완료",
		declined: "승인 거절됨",
		pendingChief: "수석 창구직원 승인 대기",
		awaiting: "승인 대기 중",
		approve: "승인",
		decline: "거절",
		tabDocument: "원문 문서",
		tabForm: "양식",
		tabAttachments: "연결된 첨부파일",
		tabChecklist: "체크리스트",
		tabSources: "출처",
		notIndexed: "색인되지 않은 원문입니다",
		effective: "시행일",
		page: "페이지",
		of: "/",
		sourceLang: "원문은 원본 언어로 표시됩니다",
		docFooter: "PPCBank 내부 자료 — 승인되지 않은 제3자와 공유 금지 (B1.7.3).",
		noticeFooter: "PPCBank 그룹웨어 · 내부 회람 전용 (B1.7.3).",
		noForm: "열린 양식이 없습니다",
		noFormSub: "답변의 실행 버튼에서 양식을 여세요.",
		submitted: "제출 완료",
		routedTo: "전달 대상",
		giveRef: "고객에게 안내할 접수번호",
		expectedWithin: "예상 회신 기한",
		routesTo: "전달 대상",
		requiredAttachments: "필수 첨부파일",
		attached: "첨부됨",
		required: "필수",
		optional: "선택",
		incompleteWarn: "첨부가 누락된 신청은 1영업일 이내 자동 반려됩니다.",
		saveDraft: "임시 저장",
		submit: "제출",
		sla: "처리 기한",
		prefilled: "카드 정보에서 자동 입력됨",
		yes: "예",
		no: "아니오",
		noAttachments: "첨부파일 없음",
		noAttachmentsSub: "이 답변에는 연결된 그룹웨어 파일이 없습니다.",
		linkedFiles: "개 연결 파일",
		preview: "미리보기",
		hide: "닫기",
		download: "다운로드",
		preparing: "준비 중",
		downloaded: "다운로드됨",
		complianceChecklist: "준수 체크리스트",
		noChecklist: "이 답변에는 체크리스트가 없습니다",
		noSources: "검색된 출처가 없습니다",
		retrievedNote: "검색된 원문 — 답변에 인용되지 않은 항목 포함",
		effectiveImmediately: "즉시 시행",
		notice: "공지",
		quickActions: "빠른 실행",
		openAttachments: "첨부파일 인스펙터 열기",
		flowAria: "활성화 예외 의사결정 흐름",
		sourceFileLang: "파일은 원본 언어로 표시됩니다",
		canEndorse: "채널 예외 승인 권한 있음",
		cannotEndorse: "수석 창구직원 승인 필요",
		demoTitle: "PoC 라이브 데모 흐름",
		demoStepOf: "{total}개 과제 중 {n}번째 ({pct}% 완료)",
		demoAllDone: "7개 과제 모두 완료",
		demoHide: "데모 바 숨기기",
		demoToast: "{n}단계 확인 완료",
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
		revFoot: "각 항목은 주장이 아니라 시스템이 실제로 수행한 결과로 표시됩니다. ‘설계 반영’은 수행할 동작이 아니라 구조적으로 보장되는 항목입니다.",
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
		setupSkip: "대시보드로 건너뛰기",
		setupSkipHint: "반복 시연용 — 설정을 완료 처리하고 기본 문서가 준비된 콘솔을 엽니다",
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
		reportAnswer: "신고",
		reportSent: "신고됨"
	}
};
UI.km = {
	...UI.en,
	scope: "វិសាលភាព៖",
	resetPoc: "កំណត់ឡើងវិញ",
	switchRole: "ប្តូរតួនាទី",
	signedInAD: "ចូលប្រើតាម Active Directory",
	onPrem: "ម៉ាស៊ីនបម្រើ RAG ក្នុងធនាគារ",
	historyTitle: "ប្រវត្តិស្វែងរក PPCBank",
	todaysQueries: "ការស្វែងរកថ្ងៃនេះ",
	pinnedProcedures: "នីតិវិធីដែលបានខ្ទាស់",
	browseDocuments: "រកមើលឯកសារ",
	newSearch: "ស្វែងរកថ្មី",
	ask: "សួរ",
	model: "ម៉ូដែល",
	morning: "អរុណសួស្តី",
	afternoon: "ទិវាសួស្តី",
	evening: "សាយណ្ហសួស្តី",
	searchPlaceholder: "សួរ ឬស្វែងរកអ្វីក៏បាន",
	composerNote: "រាល់ចម្លើយមានប្រភព — សូមបើកមើលឯកសារដើមមុនណែនាំអតិថិជន។",
	searchingKnowledge: "កំពុងស្វែងរកចំណេះដឹងក្នុងធនាគារ",
	sourcesCapsule: "ប្រភព",
	sourcesAndAttachments: "ប្រភព និងឯកសារភ្ជាប់",
	sourcesFound: "ប្រភពដែលរកឃើញក្នុងប្រព័ន្ធផ្ទៃក្នុង",
	searchedSources: "បានស្វែងរកប្រភពផ្ទៃក្នុង {n}",
	clickExpand: "ចុចដើម្បីបង្ហាញ",
	clickCollapse: "ចុចដើម្បីបិទ",
	tabDocumentArtifact: "ឯកសារប្រភព",
	tabAttachments: "ឯកសារភ្ជាប់",
	tabChecklist: "បញ្ជីត្រួតពិនិត្យ",
	tabSources: "ប្រភព",
	tabBrowse: "បណ្ណាល័យ",
	tabForm: "ទម្រង់",
	openOriginal: "បើកឯកសារដើម",
	downloadAttachment: "ទាញយកឯកសារភ្ជាប់",
	seeDetails: "មើលលម្អិត",
	preview: "មើលជាមុន",
	download: "ទាញយក",
	preparing: "កំពុងរៀបចំ",
	downloaded: "បានទាញយក",
	stepTellerShort: "AI Copilot",
	stepAdminShort: "អ្នកគ្រប់គ្រង",
	adminTitle: "កុងសូលគ្រប់គ្រងចំណេះដឹង",
	ingestTitle: "ការបញ្ចូលឯកសារ",
	ingestHint: "ទម្លាក់ការជូនដំណឹង HTML គោលការណ៍ PDF ឬឯកសារភ្ជាប់នៅទីនេះ",
	ingestFormats: "គាំទ្រ .html · .pdf · .xlsx · .docx · .jpg",
	browseFiles: "ជ្រើសរើសឯកសារ",
	department: "នាយកដ្ឋានទទួលបន្ទុក",
	sensitivity: "កម្រិតសុវត្ថិភាព",
	ingestPreset: "បញ្ចូល Groupware HTML និងឯកសារភ្ជាប់របស់លោក John",
	queueTitle: "ជួរសន្ទស្សន៍ផ្ទាល់",
	recentlyIndexed: "បានដាក់សន្ទស្សន៍ថ្មីៗ",
	colDocument: "ឯកសារ",
	colFormat: "ទម្រង់",
	colSource: "ប្រភព",
	colUploaded: "ថ្ងៃផ្ទុកឡើង",
	colChunks: "ចំណែក",
	colStatus: "ស្ថានភាព RAG",
	colActions: "សកម្មភាព",
	statusLive: "នៅក្នុងសន្ទស្សន៍",
	statusVectorizing: "កំពុងបម្លែង…",
	statusFailed: "បរាជ័យ",
	statusParsing: "កំពុងញែក",
	previewInCopilot: "មើលក្នុង Copilot",
	tabIngestion: "ការបញ្ចូលឯកសារ",
	tabAnalytics: "ការវិភាគសំណួរតាមសាខា",
	topSops: "នីតិវិធីដែលស្វែងរកច្រើនបំផុត",
	topSopsSub: "ប្រធានបទដែលស្វែងរកច្រើនបំផុតគ្រប់សាខា",
	branchActivity: "សកម្មភាពតាមសាខា",
	branchActivitySub: "បរិមាណសំណួរតាមសាខា ៣០ថ្ងៃចុងក្រោយ",
	knowledgeGaps: "ការជូនដំណឹងអំពីចន្លោះចំណេះដឹង",
	knowledgeGapsSub: "សំណួរដែលឆ្លើយដោយទំនុកចិត្តទាប — នីតិវិធីទាំងនេះត្រូវការធ្វើបច្ចុប្បន្នភាព",
	colTopic: "ប្រធានបទ",
	colQueries: "សំណួរ",
	colTrend: "និន្នាការ",
	colQuery: "សំណួរ",
	colConfidence: "ទំនុកចិត្ត",
	colOwner: "អ្នកទទួលបន្ទុក",
	colHits: "ចំនួនសួរ",
	share: "ចែករំលែក",
	more: "ជម្រើសបន្ថែម",
	copy: "ចម្លង",
	regenerate: "បង្កើតឡើងវិញ",
	helpful: "មានប្រយោជន៍",
	notHelpful: "គ្មានប្រយោជន៍",
	voice: "បញ្ចូលដោយសំឡេង",
	stopVoice: "បញ្ឈប់ការថត",
	listening: "កំពុងស្តាប់…",
	attach: "ភ្ជាប់",
	send: "ផ្ញើ",
	close: "បិទ",
	collapseSidebar: "បិទប្រវត្តិ",
	expandSidebar: "បង្ហាញប្រវត្តិ",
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
	setupOpenDash: "បើកផ្ទាំងគ្រប់គ្រង",
	setupRerun: "ដំឡើងឡើងវិញ",
	tabDocuments: "ឯកសារ",
	tabConnectors: "ឧបករណ៍ភ្ជាប់",
	language: "ភាសា",
	scopeRetrieval: "វិសាលភាពស្វែងរក"
};
var KM = {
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
	"12 mins ago": "១២ នាទីមុន"
};
var KO = {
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
	"Yes — a Korean national holding a valid **E-Type visa** can open a Savings Account as a **resident foreigner**, provided the visa has at least six months of remaining validity. Under six months, it is still possible but needs Branch Supervisor approval.": "네, 유효한 **E-Type 비자**를 소지한 한국 국적 고객은 **거주 외국인** 자격으로 저축예금 계좌를 개설할 수 있습니다. 단, 비자 잔여 유효기간이 6개월 이상이어야 합니다. 6개월 미만이어도 개설은 가능하지만 영업점 관리자 승인이 필요합니다.",
	"Customer eligibility": "고객 자격",
	"**Eligible** — an E-Type (employment) visa is an accepted residency basis for an individual deposit account.": "**자격 있음** — E-Type(취업) 비자는 개인 예금 계좌의 거주 요건으로 인정됩니다.",
	"**Check** — remaining visa validity must be six months or more on the day the account is opened.": "**확인 필요** — 계좌 개설일 기준으로 비자 잔여 유효기간이 6개월 이상이어야 합니다.",
	"**Confirm with the customer** — residential address in Cambodia, and employer details.": "**고객에게 확인** — 캄보디아 내 거주지 주소와 고용주 정보.",
	"Required documents": "필요 서류",
	"Passport — **the original**, not a copy.": "여권 — 사본이 아닌 **원본**.",
	"E-Type visa page showing six months or more remaining.": "잔여 기간 6개월 이상이 확인되는 E-Type 비자 페이지.",
	"Proof of address dated within three months — lease agreement or utility invoice in the customer's name.": "3개월 이내 발급된 주소 증빙 — 고객 명의의 임대차 계약서 또는 공과금 청구서.",
	"Employment letter or work permit from the Cambodian employer.": "캄보디아 고용주가 발급한 재직증명서 또는 노동허가서.",
	"Completed account opening form and signature card.": "작성 완료된 계좌 개설 신청서와 서명 카드.",
	"Compliance checks": "준법 확인 사항",
	"Source-of-funds declaration if the initial deposit is over **USD 10,000**.": "최초 예치금이 **USD 10,000**을 초과하는 경우 자금 출처 확인서.",
	"Sanctions and PEP screening must be **complete, not pending**, before the account is activated.": "계좌 활성화 전에 제재 대상 및 PEP 조회가 **대기 상태가 아닌 완료 상태**여야 합니다.",
	"For an E-Type holder the employer is normally the income source, so the employment letter usually satisfies the income evidence in 5.4. The SOP does not say this in so many words — treat it as guidance, and ask Compliance if the case is unusual.": "E-Type 소지자의 경우 통상 고용주가 소득원이므로, 재직증명서로 5.4 조항의 소득 증빙이 충족되는 것이 일반적입니다. 절차서에 명시된 내용은 아니므로 참고 사항으로 보시고, 특이 사례는 준법감시부에 문의하세요.",
	"How to process it": "처리 절차",
	"Sight the original passport and visa page; take certified copies.": "여권 원본과 비자 페이지를 직접 확인하고 사본을 인증합니다.",
	"Run sanctions and PEP screening, and record the result reference in the file.": "제재 대상 및 PEP 조회를 실시하고 결과 참조번호를 계좌 파일에 기록합니다.",
	"Complete the account opening form and capture the specimen signature.": "계좌 개설 신청서를 작성하고 서명 견본을 등록합니다.",
	"Create the CIF and account as **Resident Foreigner — Individual**.": "**거주 외국인 — 개인**으로 CIF와 계좌를 생성합니다.",
	"Hand over the terms and conditions and obtain the customer's acknowledgement.": "약관을 교부하고 고객 확인을 받습니다.",
	"Exception": "예외",
	"Visa validity under six months": "비자 잔여 기간 6개월 미만",
	"The account can still be opened with **Branch Supervisor approval**. The account tenor may not run past the visa expiry date, and the approval must be recorded in the account file.": "**영업점 관리자 승인**이 있으면 개설할 수 있습니다. 계좌 만기는 비자 만료일을 넘길 수 없으며, 승인 내역은 계좌 파일에 기록해야 합니다.",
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
	"eligibility depends on two facts not yet known": "확인되지 않은 두 가지 사실에 따라 자격이 달라집니다",
	"Merchant Loan eligibility turns on the business profile. Two facts decide which rule applies, and I would rather ask than assume:": "머천트 대출 자격은 사업체 정보에 따라 달라집니다. 어떤 규정이 적용되는지는 두 가지 사실로 결정되므로, 추정하지 않고 여쭙겠습니다:",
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
	"The Copilot lays out eligibility and the approval path. **It does not make the credit decision** — that stays with the credit authority.": "코파일럿은 자격 요건과 승인 경로를 정리해 드립니다. **여신 결정은 하지 않으며**, 그 권한은 여신 담당 부서에 있습니다.",
	"Auto-fill is a **handset feature, not a bank system** — so start by finding out whether the code arrived at all. If it did, the customer can simply type it in; if it did not, work down the four checks below.": "자동 입력은 **은행 시스템이 아니라 단말기 기능**입니다. 먼저 코드가 도착했는지부터 확인하세요. 도착했다면 직접 입력하면 되고, 도착하지 않았다면 아래 네 가지를 순서대로 확인하세요.",
	"1 current, approved source": "승인된 최신 출처 1건",
	"Check in this order": "확인 순서",
	"Ask whether the SMS **arrived**. If it did, the code can be entered by hand — this is not a fault.": "SMS가 **도착했는지** 물어보세요. 도착했다면 직접 입력하면 되며, 장애가 아닙니다.",
	"Confirm the mobile number on the CIF matches the SIM in the handset. A number changed at the counter only takes effect **the next business day**.": "CIF에 등록된 휴대폰 번호가 단말기의 SIM과 일치하는지 확인하세요. 창구에서 변경한 번호는 **다음 영업일**부터 적용됩니다.",
	"Check that the app has message-reading permission. **On iPhone this cannot be switched on** — the operating system controls auto-fill.": "앱에 메시지 읽기 권한이 있는지 확인하세요. **아이폰에서는 켤 수 없으며**, 자동 입력은 운영체제가 처리합니다.",
	"If nothing arrives on any channel, escalate to Digital Channels Support on **extension 4520** with the CIF and handset model.": "어떤 경로로도 코드가 오지 않으면 CIF와 단말기 기종을 확인하여 **내선 4520** 디지털채널 지원팀으로 이관하세요.",
	"Three wrong entries suspend the code for 30 minutes": "3회 오입력 시 30분간 발급 중지",
	"Tell the customer this before they start typing — otherwise a well-meant retry locks them out and the visit is wasted.": "입력을 시작하기 전에 고객에게 미리 안내하세요. 그렇지 않으면 선의의 재시도로 잠금이 걸려 방문이 헛수고가 됩니다.",
	"In practice most of these turn out to be an iPhone with auto-fill unavailable, where the code did arrive. Confirming receipt first usually ends the call in under a minute. The SOP does not rank the causes — this is from support volumes, not policy.": "실무상 대부분은 자동 입력이 지원되지 않는 아이폰이며 코드는 정상 도착한 경우입니다. 수신 여부를 먼저 확인하면 보통 1분 안에 마무리됩니다. 절차서에 원인별 우선순위는 없으며, 이는 지원 접수 건수에 근거한 참고 사항입니다.",
	"Confirm whether the SMS arrived at all": "SMS 도착 여부 확인",
	"Check the CIF mobile number against the SIM": "CIF 휴대폰 번호와 SIM 대조",
	"Check message permission (not available on iPhone)": "메시지 권한 확인(아이폰은 해당 없음)",
	"Warn the customer about the three-attempt limit": "3회 시도 제한을 고객에게 안내",
	"Escalate to extension 4520 if nothing arrives": "코드 미수신 시 내선 4520으로 이관",
	"Copy troubleshooting steps": "조치 절차 복사",
	"Call Digital Channels Support": "디지털채널 지원팀 연결",
	"Extension 4520 — only after the four checks": "내선 4520 — 네 가지 확인 후에만",
	"two documents in force disagree": "유효한 문서 두 건이 서로 다릅니다",
	"Two documents currently in force give different amounts": "현재 유효한 문서 두 건이 서로 다른 금액을 제시합니다",
	"I will not choose between them. Please confirm with the document owner before you quote a figure to the customer.": "둘 중 하나를 임의로 선택하지 않습니다. 고객에게 금액을 안내하기 전에 문서 소관 부서에 확인하세요.",
	"Minimum initial deposit is **USD 100**.": "최초 예치금 **USD 100**.",
	"Policy · v4.2 · in force since 15 Jan 2026 · Retail Banking": "정책 · v4.2 · 2026년 1월 15일부터 시행 · 리테일뱅킹",
	"Initial deposit is **USD 50** during the campaign.": "캠페인 기간 중 최초 예치금 **USD 50**.",
	"Notice · issued 1 Jul 2026, valid to 30 Sep 2026 · Marketing": "공지 · 2026년 7월 1일 발행, 9월 30일까지 유효 · 마케팅부",
	"The Policy states that the amount changes only when a revised Policy is published, and no revision has been issued. On its face the campaign notice cannot override it — but Marketing published it as current, so the discrepancy is real and needs an owner's decision.": "정책에는 개정된 정책이 공표되어야 금액이 변경된다고 명시되어 있으나 개정본은 발행되지 않았습니다. 문면상 캠페인 공지가 정책에 우선할 수 없으나, 마케팅부가 유효한 공지로 게시했으므로 실제 불일치가 존재하며 소관 부서의 판단이 필요합니다.",
	"Confirm with Retail Banking": "리테일뱅킹부에 확인",
	"Owner of the Account Opening Policy": "계좌 개설 정책 소관 부서",
	"Report conflict to Knowledge Admin": "지식 관리자에게 불일치 보고",
	"Flags both documents for reconciliation": "두 문서를 정합성 검토 대상으로 표시",
	"no approved document covers this": "해당 내용을 다루는 승인 문서가 없습니다",
	"No approved source covers this": "승인된 근거 자료가 없습니다",
	"I searched the published policies, procedures and notices you can see, and found **nothing approved** on joint accounts with a minor. I will not guess at a rule that may not exist.": "열람 가능한 공표 정책·절차·공지를 검색했으나, 미성년자 공동 명의 계좌에 관한 **승인된 자료를 찾지 못했습니다**. 존재하지 않을 수도 있는 규정을 추정하지 않습니다.",
	"This gap is recorded, so Knowledge Administrators can see which topics staff are asking about and have no answer for.": "이 공백은 기록되어, 지식 관리자가 직원들이 묻고 있으나 답이 없는 주제를 확인할 수 있습니다.",
	"Ask Retail Product Department": "리테일상품부에 문의",
	"Owner of deposit product rules": "예금 상품 규정 소관 부서",
	"Request knowledge registration": "지식 등록 요청",
	"Asks an admin to add the missing procedure": "관리자에게 누락된 절차 추가를 요청합니다",
	"Branch Supervisor": "영업점 관리자",
	"Sokha Lim · Teller #4081 · Toul Kork Branch": "Sokha Lim · 창구 직원 #4081 · 뚤꼭 지점",
	"Dara Kem · Chief Teller #2207 · Toul Kork Branch": "Dara Kem · 수석 창구 직원 #2207 · 뚤꼭 지점",
	"Korean customer, E-Type visa with 4 months remaining — can we open the Savings Account today?": "E-Type 비자 잔여 4개월인 한국인 고객 — 오늘 저축예금 계좌를 개설할 수 있습니까?",
	"The standard rule requires six months or more of remaining validity. An exception path exists with Branch Supervisor approval, with the account tenor capped at the visa expiry date. Every other document is complete and screening is clear.": "원칙은 잔여 유효기간 6개월 이상입니다. 영업점 관리자 승인 시 예외 처리가 가능하며, 계좌 만기는 비자 만료일로 제한됩니다. 그 외 서류는 모두 구비되었고 조회 결과도 이상 없습니다.",
	"A policy exception needs a named approver. The Copilot prepared the request — it cannot approve one.": "정책 예외는 지정된 승인권자가 필요합니다. 코파일럿은 요청서를 작성했을 뿐, 승인 권한은 없습니다.",
	"Business registered and trading 8 months. Can the Merchant Loan application proceed?": "사업자 등록 후 8개월 영업 중입니다. 머천트 대출 신청을 진행할 수 있습니까?",
	"Between six and twelve months the application may proceed only with Credit Committee endorsement and at a reduced facility ceiling. Branch-level approval is not available at this tenure.": "6~12개월 구간에서는 여신위원회 승인과 축소된 한도로만 진행할 수 있습니다. 이 기간에는 영업점 승인이 불가합니다.",
	"The policy names the Credit Committee, not the branch. This needs routing, not deciding here.": "정책은 영업점이 아니라 여신위원회를 승인 주체로 명시합니다. 이 건은 여기서 결정할 사안이 아니라 이관 대상입니다.",
	"Merchant Loan Policy v3.1": "머천트 대출 정책 v3.1",
	"New borrower eligibility thresholds in Part 2": "제2부 차주 자격 기준 신설",
	"Mobile App Support SOP v3.1": "모바일 앱 지원 절차서 v3.1",
	"OTP escalation extension corrected to 4520": "OTP 이관 내선번호 4520으로 정정",
	"Head of Digital Business": "디지털사업본부장",
	"Head of Digital Channels": "디지털채널부장",
	"22 Aug 2026 14:10": "2026년 8월 22일 14:10",
	"23 Aug 2026 09:02": "2026년 8월 23일 09:02",
	"Account opening exception — visa validity under six months": "계좌 개설 예외 — 비자 잔여 기간 6개월 미만",
	"Merchant Loan — business registered 8 months": "머천트 대출 — 사업자 등록 8개월",
	"Question asked by Sokha Lim (Teller)": "Sokha Lim(창구 직원) 질의",
	"Answer generated · 2 sources cited · evidence sufficient": "답변 생성 · 출처 2건 인용 · 근거 충분",
	"Exception request drafted from the Copilot's suggestion": "코파일럿 제안에 따라 예외 신청서 작성",
	"Escalated to Branch Supervisor": "영업점 관리자에게 상신",
	"Awaiting decision": "결정 대기",
	"Question asked by Dara Kem (Chief Teller)": "Dara Kem(수석 창구 직원) 질의",
	"Answer generated · 1 source cited": "답변 생성 · 출처 1건 인용",
	"Customer's employer confirms a contract renewal is in progress and the new visa application receipt is attached. Requesting the exception with a 4-month tenor only.": "고객의 고용주가 계약 갱신이 진행 중임을 확인했고, 신규 비자 신청 접수증을 첨부했습니다. 예치 기간을 4개월로만 제한하여 예외 승인을 요청합니다.",
	"Customer has banked with us for three years on the personal side. Requesting a view before I refuse it at the counter.": "고객은 개인 거래로 3년간 거래해 왔습니다. 창구에서 거절하기 전에 의견을 요청드립니다.",
	"Answer found — cites 3.2.1, page 14.": "답변 확인 — 3.2.1 조항, 14페이지 인용.",
	"Answer found — cites 5.4, page 31.": "답변 확인 — 5.4 조항, 31페이지 인용.",
	"Answer found — cites 2.1, page 9.": "답변 확인 — 2.1 조항, 9페이지 인용.",
	"Answer found — cites 4.2, page 27.": "답변 확인 — 4.2 조항, 27페이지 인용.",
	"Account Opening": "계좌 개설",
	"Loans": "여신",
	"Digital Support": "디지털 지원",
	"What documents are required for a Korean customer with an E-Type visa to open a Savings Account?": "E-Type 비자를 소지한 한국인 고객이 저축예금 계좌를 개설할 때 필요한 서류는 무엇인가요?",
	"A customer asked why they cannot apply for a Merchant Loan. What should I check?": "고객이 머천트 대출을 신청할 수 없는 이유를 물었습니다. 무엇을 확인해야 하나요?",
	"The OTP code is not auto-filling in the mobile app. How should I explain this to the customer?": "모바일 앱에서 OTP 코드가 자동 입력되지 않습니다. 고객에게 어떻게 안내해야 하나요?",
	"Last 7 days": "최근 7일",
	"Last 30 days": "최근 30일",
	"Last 90 days": "최근 90일",
	"Questions answered": "답변한 질문",
	"Resolved without asking a senior": "상급자 문의 없이 해결",
	"Documents needing review": "검토가 필요한 문서",
	"Questions with a source to cite": "근거 문서가 있는 질문",
	"Connect where the documents live": "문서가 있는 위치 연결",
	"Show the Copilot where the bank keeps its manuals. It reads them where they are, so nothing is copied outside the bank.": "은행이 매뉴얼을 보관하는 위치를 코파일럿에 알려 주세요. 원래 위치에서 그대로 읽기 때문에 문서가 은행 밖으로 복사되지 않습니다.",
	"Connect": "연결",
	"Reading from 4 places": "4개 위치에서 읽는 중",
	"How the Copilot reaches your documents": "코파일럿이 문서에 접근하는 방식",
	"No new document system, and no copying files to another company. The Copilot reads what the bank already has, where it already sits.": "새로운 문서 시스템을 도입하거나 파일을 외부 회사로 복사하지 않습니다. 코파일럿은 은행이 이미 보유한 문서를 원래 위치에서 읽습니다.",
	"The Copilot server is installed inside the bank network, alongside the existing file servers.": "코파일럿 서버는 기존 파일 서버와 함께 은행 내부망에 설치됩니다.",
	"It signs in to Groupware and the shared folders the same way a staff member would — with its own account, limited to reading.": "직원과 동일한 방식으로 그룹웨어와 공유 폴더에 접속합니다. 전용 계정을 사용하며 읽기 권한만 부여됩니다.",
	"It reads each document in place and keeps its searchable copy on that same in-house server.": "각 문서를 원래 위치에서 읽고, 검색용 사본은 동일한 내부 서버에 보관합니다.",
	"It re-checks the folders every 5 minutes, so a new notice or a revised manual shows up on its own.": "5분마다 폴더를 다시 확인하므로 새 공지나 개정된 매뉴얼이 자동으로 반영됩니다.",
	"It cannot edit, move or delete anything, and no document is ever sent to an outside service.": "문서를 수정·이동·삭제할 수 없으며, 어떤 문서도 외부 서비스로 전송되지 않습니다.",
	"Server address": "서버 주소",
	"Account": "계정",
	"Permission": "권한",
	"Read only": "읽기 전용",
	"Test connection": "연결 테스트",
	"Testing": "테스트 중",
	"Reachable · 4 shared folders visible": "연결 성공 · 공유 폴더 4개 확인",
	"Choose documents to add": "추가할 문서 선택",
	"These files are staged and ready. Untick anything you do not want, or add more of your own.": "아래 파일이 준비되었습니다. 원하지 않는 항목은 선택을 해제하거나, 파일을 추가하세요.",
	"{n} documents added": "문서 {n}개 추가됨",
	"Start the reading job": "읽기 작업 시작",
	"This runs on the bank's own server. Staff can keep using the Copilot while it works.": "이 작업은 은행 자체 서버에서 실행됩니다. 작업 중에도 직원은 코파일럿을 계속 사용할 수 있습니다.",
	"Runs on": "실행 서버",
	"Documents": "문서 수",
	"Roughly": "예상 시간",
	"About 4 minutes": "약 4분",
	"Tick the teams you want to grant now. Anyone outside a ticked group is told they do not have access — the Copilot never shows them the document. You can change this at any time.": "지금 권한을 부여할 팀을 선택하세요. 선택되지 않은 그룹의 직원에게는 권한이 없다고 안내하며, 코파일럿은 해당 문서를 보여 주지 않습니다. 이 설정은 언제든 변경할 수 있습니다.",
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
	"Start with three real files: an operating procedure, a request form and a signature sample. Page and clause numbers stay exactly as written.": "실제 파일 세 개로 시작합니다: 업무 절차서, 신청서, 서명 견본. 페이지와 조항 번호는 원문 그대로 유지됩니다.",
	"Add documents": "문서 추가",
	"Let the Copilot read everything": "코파일럿이 전체를 읽도록 하기",
	"The Copilot reads every page, so later it can point staff at the exact paragraph rather than a page that happens to share a word. This runs on the bank's own server.": "코파일럿이 모든 페이지를 읽어 두면, 단어만 겹치는 페이지가 아니라 정확한 문단을 직원에게 안내할 수 있습니다. 이 작업은 은행 자체 서버에서 실행됩니다.",
	"Start reading": "읽기 시작",
	"1,047 documents read and ready": "문서 1,047개 읽기 완료",
	"Choose who can see what": "열람 범위 지정",
	"Decide which teams can open which documents. If someone asks about a file they are not allowed to see, the Copilot tells them so instead of showing it.": "어느 팀이 어떤 문서를 열 수 있는지 정합니다. 열람 권한이 없는 문서를 물어보면 코파일럿은 문서를 보여 주지 않고 권한이 없다고 안내합니다.",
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
	"Card number": "카드번호",
	"Cardholder": "카드회원",
	"Error code": "오류 코드",
	"Delivery method": "배송 방식",
	"Channel override requested": "채널 예외 요청",
	"Teller notes": "창구직원 메모",
	"Request type": "신청 유형",
	"Field to amend": "변경 항목",
	"New value": "변경 후 값",
	"Current limit": "현재 한도",
	"Requested limit": "요청 한도",
	"Computed approver": "산출된 승인권자",
	"Customer justification": "고객 사유",
	"Product": "상품",
	"Reason": "사유",
	"Replacement fee disclosed to customer": "고객에게 대체 발급 수수료 안내 완료",
	"Agency delivery": "대행사 배송",
	"Branch pickup": "지점 수령",
	"Particulars update": "고객정보 변경",
	"PIN re-issue": "PIN 재발급",
	"Card re-issue": "카드 재발급",
	"Mobile number": "휴대전화번호",
	"Address": "주소",
	"Email": "이메일",
	"Employer": "직장",
	"Debit Classic": "체크카드 클래식",
	"Credit Personal Classic": "개인 신용카드 클래식",
	"Credit Personal Gold": "개인 신용카드 골드",
	"Pre-active card destroyed (B18.2)": "미개통 카드 폐기 (B18.2)",
	"Lost or stolen": "분실 또는 도난",
	"Damaged": "훼손",
	"What the customer reported and what you already tried": "고객이 알린 내용과 이미 시도한 조치",
	"As shown on the customer's ID": "고객 신분증에 기재된 대로",
	"Income change, usage pattern, upcoming expenditure": "소득 변동, 사용 패턴, 예정된 지출",
	"Screenshot of failed activation showing error code": "오류 코드가 표시된 활성화 실패 화면 캡처",
	"Signed Card Pickup Record": "서명된 카드 수령 확인서",
	"Cardholder identification document": "카드회원 신분증 사본",
	"Signed Cardholder Request Form (original retained at branch)": "서명된 카드회원 신청서 (원본은 지점 보관)",
	"Fresh CBC PLUS enquiry": "최신 CBC PLUS 조회 결과",
	"Income evidence (payslip or bank statement)": "소득 증빙 (급여명세서 또는 거래내역서)",
	"Card Control Report": "카드 관리 대장",
	"Pre-active card register and destruction timers": "미개통 카드 등록 및 폐기 기한 관리",
	"CBC PLUS Enquiry": "CBC PLUS 조회",
	"Credit bureau · K-Score and installments": "신용정보원 · K-Score 및 할부금",
	"Card Pickup Records": "카드 수령 기록",
	"Delivery log and signature capture": "배송 기록 및 서명 확인",
	"CCD Channel Reset Queue": "CCD 채널 초기화 대기열",
	"Activation call and channel reset status": "활성화 통화 및 채널 초기화 현황",
	"Operational links": "업무 링크",
	"Supersedes the 14 Feb 2026 schedule": "2026.02.14 자 수수료표를 대체함",
	"Draft — not yet in force": "초안 — 아직 시행 전",
	"Executed copy with signatures": "서명이 완료된 원본",
	"Reference for counter staff": "창구 직원 참고용",
	"Decision path from failed attempt to resolution": "실패 시점부터 해결까지의 의사결정 흐름",
	"A failed mobile activation resolves to one of four states. Check them in this order — the first three are fixable at the counter, the fourth is not.": "모바일 활성화 실패는 네 가지 상태 중 하나입니다. 아래 순서대로 확인하세요. 앞의 세 가지는 창구에서 해결할 수 있고, 네 번째는 불가능합니다.",
	"Diagnose the cause": "원인 진단",
	"**Delivery not logged.** The card is still PRE-ACTIVE and no channel will activate it.": "**배송 미등록.** 카드가 여전히 PRE-ACTIVE 상태이며 어떤 채널로도 활성화되지 않습니다.",
	"**Agency-delivered card.** Mobile App activation is disabled by design and terminates with error **ACT-04**. This is the most common cause of the failure you are seeing.": "**대행사 배송 카드.** 모바일 앱 활성화가 정책상 차단되어 있으며 **ACT-04** 오류로 종료됩니다. 지금 발생한 실패의 가장 흔한 원인입니다.",
	"**Unregistered or recently changed device.** Activation is held for 24 hours until CCD re-verifies the device against the CIF.": "**미등록 또는 최근 변경된 기기.** CCD가 CIF와 기기를 재확인할 때까지 24시간 동안 활성화가 보류됩니다.",
	"**Activation locked.** Three consecutive failed attempts lock the function for 30 minutes, and the lock cannot be overridden at the branch.": "**활성화 잠김.** 연속 3회 실패 시 30분간 기능이 잠기며, 지점에서는 해제할 수 없습니다.",
	"Resolve at the counter": "창구에서의 처리",
	"Confirm delivery is logged and the Card Pickup Record is signed.": "배송이 등록되었고 카드 수령 확인서에 서명이 되어 있는지 확인하세요.",
	"Check the delivery method on the card record. If it is **agency-delivered, stop** — route to CCD for the activation call and do not retry the app.": "카드 정보에서 배송 방식을 확인하세요. **대행사 배송이면 중단**하고 CCD 활성화 통화로 전달하며, 앱 재시도는 하지 마세요.",
	"If branch-collected, confirm the customer's device is registered to their CIF, then re-attempt **once**.": "지점 수령이라면 고객 기기가 CIF에 등록되어 있는지 확인한 뒤 **1회만** 재시도하세요.",
	"If it still fails, raise **CAF-02** in Groupware with the error-code screenshot, the signed Pickup Record and the customer's ID.": "그래도 실패하면 오류 코드 화면 캡처, 서명된 수령 확인서, 고객 신분증을 첨부해 그룹웨어에서 **CAF-02**를 신청하세요.",
	"Attach all three items before you submit": "제출 전 세 가지 서류를 모두 첨부하세요",
	"CAF-02 submissions with incomplete attachments are auto-rejected by the workflow within one business day — the customer would have to return.": "첨부가 누락된 CAF-02 신청은 1영업일 이내 자동 반려되며, 고객이 다시 방문해야 합니다.",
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
	"That card is past the two-month pre-active limit. It cannot be activated at all — the resolution is a new card request, not a retry.": "해당 카드는 2개월 미개통 기한을 초과했습니다. 활성화가 전혀 불가능하며, 재시도가 아니라 신규 카드 신청으로 처리해야 합니다.",
	"Activation is not available for this card": "이 카드는 활성화할 수 없습니다",
	"A pre-active card uncollected for more than two months is returned to PAY for closure and destruction, and cannot be activated thereafter.": "2개월을 초과해 미수령된 미개통 카드는 해지·폐기를 위해 결제부로 반납되며, 이후에는 활성화할 수 없습니다.",
	"What to do instead": "대신 처리할 사항",
	"Confirm the pre-active date on the Card Control Report before you tell the customer anything.": "고객에게 안내하기 전에 카드 관리 대장에서 미개통 일자를 먼저 확인하세요.",
	"Explain that a new card request is required and that a **replacement fee applies** per the prevailing fee schedule.": "신규 카드 신청이 필요하며 현행 수수료표에 따라 **대체 발급 수수료가 부과**됨을 안내하세요.",
	"Complete a new card request; the existing plastic is returned to PAY in the monthly destruction batch.": "신규 카드 신청을 완료하세요. 기존 실물 카드는 월별 폐기 건으로 결제부에 반납됩니다.",
	"Retry Activation": "활성화 재시도",
	"Card has been pre-active for over 2 months — cannot be activated": "2개월을 초과한 미개통 카드 — 활성화 불가",
	"Open New Card Request": "신규 카드 신청 열기",
	"Confirm pre-active date on the Card Control Report": "카드 관리 대장에서 미개통 일자 확인",
	"Inform customer a new request is required": "고객에게 신규 신청 필요 안내",
	"Disclose the replacement fee before proceeding": "진행 전 대체 발급 수수료 고지",
	"Raise the new card request": "신규 카드 신청 접수",
	"Flag the old plastic for return to PAY": "기존 실물 카드 결제부 반납 표시",
	"Branch Operations issued notice #2026-114 today, effective immediately. It changes how you handle activation exceptions at the counter.": "지점업무부가 오늘 #2026-114 공지를 발행했으며 즉시 시행됩니다. 창구에서의 활성화 예외 처리 방식이 변경됩니다.",
	"New Branch Operational Process — Effective Immediately": "신규 지점 업무 절차 — 즉시 시행",
	"Branch Operations (COD)": "지점업무부 (COD)",
	"Card activation exceptions must now be raised through Groupware form CAF-02. Telephone requests to CCD for channel reset are discontinued and will not be actioned.": "카드 활성화 예외는 이제 그룹웨어 양식 CAF-02로만 신청해야 합니다. CCD에 대한 전화 채널 초기화 요청은 폐지되어 처리되지 않습니다.",
	"What changed for you at the counter": "창구 업무에서 달라진 점",
	"**Stop calling CCD** for channel resets — those requests are no longer actioned.": "**CCD 전화 요청 중단** — 채널 초기화 전화 요청은 더 이상 처리되지 않습니다.",
	"**Check the delivery method first.** Agency-delivered cards route straight to the CCD Channel Reset queue; do not attempt Mobile App activation.": "**배송 방식을 먼저 확인하세요.** 대행사 배송 카드는 CCD 채널 초기화 대기열로 바로 전달하며, 모바일 앱 활성화를 시도하지 마세요.",
	"**Raise CAF-02** with all three required attachments for anything you cannot clear at the counter.": "창구에서 해결할 수 없는 건은 필수 첨부 3종을 갖추어 **CAF-02를 신청**하세요.",
	"**Use the new fee schedule** — it supersedes the 14 February 2026 circulation for all replacement and re-issue requests.": "**신규 수수료표를 적용하세요** — 모든 대체 발급 및 재발급 건에 대해 2026.02.14 자 회람을 대체합니다.",
	"Repeated attempts now cost the customer time": "반복 시도는 고객의 시간을 낭비시킵니다",
	"Three failed attempts trigger a 30-minute activation lock that cannot be overridden at the branch — check the delivery method before you try.": "3회 실패 시 지점에서 해제할 수 없는 30분 활성화 잠금이 걸립니다. 시도 전에 배송 방식을 확인하세요.",
	"Open Groupware Notice": "그룹웨어 공지 열기",
	"View Policy Attachment": "정책 첨부파일 보기",
	"Open CAF-02": "CAF-02 열기",
	"Read notice #2026-114 in full": "#2026-114 공지 전문 확인",
	"Confirm Chief Teller has briefed counter staff": "수석 창구직원의 직원 교육 완료 확인",
	"Stop telephone channel-reset requests to CCD": "CCD 전화 채널 초기화 요청 중단",
	"Check delivery method before any activation attempt": "활성화 시도 전 배송 방식 확인",
	"Switch to the 2026 fee schedule for replacements": "대체 발급 시 2026년 수수료표 적용",
	"Three Groupware forms cover almost everything raised at the counter. Pick by what actually failed — the form determines the routing, and the routing is not yours to choose.": "창구에서 접수되는 대부분의 건은 세 가지 그룹웨어 양식으로 처리됩니다. 실제로 무엇이 실패했는지에 따라 선택하세요. 양식이 전달 경로를 결정하며, 경로는 창구가 임의로 정할 수 없습니다.",
	"Which form to raise": "어떤 양식을 신청할지",
	"**CAF-02 — Card Activation Exception.** Activation failed and you could not clear it at the counter. Routes to CCD for channel reset.": "**CAF-02 — 카드 활성화 예외.** 활성화가 실패했고 창구에서 해결하지 못한 경우. CCD 채널 초기화로 전달됩니다.",
	"**CRF-01 — Cardholder Request Form.** Particulars update, PIN re-issue or card re-issue. Routes to PAY; the branch keeps the signed original.": "**CRF-01 — 카드회원 신청서.** 고객정보 변경, PIN 재발급 또는 카드 재발급. 결제부로 전달되며 서명 원본은 지점이 보관합니다.",
	"**LAR-01 — Limit Amendment Request.** Credit limit change. Routing is computed from the B5 approval matrix, never chosen by the branch.": "**LAR-01 — 한도 변경 신청.** 신용한도 변경. 전달 경로는 B5 승인 매트릭스로 산출되며 지점이 선택하지 않습니다.",
	"Attachments are checked before any human sees the form": "담당자 검토 전에 첨부파일이 먼저 검증됩니다",
	"Groupware auto-rejects incomplete submissions within one business day. Attach every required item before submitting, or the customer has to come back.": "그룹웨어는 첨부가 누락된 신청을 1영업일 이내 자동 반려합니다. 제출 전 필수 항목을 모두 첨부하지 않으면 고객이 재방문해야 합니다.",
	"Before you submit": "제출 전 확인사항",
	"Confirm the request type — the wrong form routes to the wrong queue and bounces back.": "신청 유형을 확인하세요. 잘못된 양식은 잘못된 대기열로 전달되어 반려됩니다.",
	"Attach every item marked required on the form itself.": "양식에 필수로 표시된 항목을 모두 첨부하세요.",
	"Obtain Chief Teller verification where the form requires it.": "양식이 요구하는 경우 수석 창구직원의 확인을 받으세요.",
	"Open CRF-01": "CRF-01 열기",
	"Open LAR-01": "LAR-01 열기",
	"Mandatory on CRF-01 (Manual #088.4)": "CRF-01 필수 (매뉴얼 #088.4)",
	"Identify the correct form for the request type": "신청 유형에 맞는 양식 확인",
	"Open the form and confirm pre-filled card details": "양식을 열고 자동 입력된 카드 정보 확인",
	"Attach every required document": "필수 서류 전부 첨부",
	"Obtain Chief Teller verification where required": "필요 시 수석 창구직원 확인 취득",
	"Submit and give the customer the reference number": "제출 후 고객에게 접수번호 안내",
	"Unsecured personal cards have six eligibility gates, and **all six must pass**. Any single failure means the application can only proceed as a secured facility.": "개인 무담보 카드에는 여섯 가지 자격 요건이 있으며 **여섯 가지 모두 충족**해야 합니다. 하나라도 불충족이면 담보부 상품으로만 진행할 수 있습니다.",
	"The six gates": "여섯 가지 자격 요건",
	"Monthly income **≥ USD 500**": "월 소득 **USD 500 이상**",
	"K-Score **≥ 750**": "K-Score **750 이상**",
	"No more than **3 micro-loans**, each below USD 5,000": "**소액대출 3건 이하**, 각 USD 5,000 미만",
	"No more than **3 CBC enquiries** in the last 30 days": "최근 30일 내 **CBC 조회 3회 이하**",
	"**No write-off or 90-day arrears** in the last 2 years": "최근 2년간 **상각 또는 90일 연체 이력 없음**",
	"Continuous employment **≥ 6 months**": "계속 근로 **6개월 이상**",
	"If a gate fails": "요건 불충족 시",
	"The application is ineligible as unsecured. It may still proceed as a deposit-secured or loan-secured facility under B5 — do not simply reject the customer.": "무담보로는 부적격입니다. 다만 B5에 따라 예금담보 또는 대출담보 상품으로는 진행할 수 있으니 고객을 단순 거절하지 마세요.",
	"Confirm monthly income ≥ USD 500": "월 소득 USD 500 이상 확인",
	"Retrieve K-Score and confirm ≥ 750": "K-Score 조회 후 750 이상 확인",
	"Count micro-loans below USD 5,000 (max 3)": "USD 5,000 미만 소액대출 건수 확인 (최대 3건)",
	"Count CBC enquiries in last 30 days (max 3)": "최근 30일 CBC 조회 횟수 확인 (최대 3회)",
	"Check 2-year write-off / arrears history": "2년간 상각·연체 이력 확인",
	"Verify employment ≥ 6 months": "근속 6개월 이상 확인",
	"A limit increase is a computation followed by a routing decision. The system computes both — never calculate the limit by hand.": "한도 상향은 산출 후 전달 경로를 결정하는 절차입니다. 시스템이 두 가지를 모두 계산하므로 한도를 수기로 계산하지 마세요.",
	"The computation": "한도 산출",
	"The routing": "전달 경로",
	"Monthly salary": "월 급여",
	"Monthly installments (CBC PLUS)": "월 할부금 (CBC PLUS)",
	"Limit Variable": "한도 변수",
	"within the Personal Gold cap of USD 50,000": "개인 골드 상한 USD 50,000 이내",
	"USD 8,000 unsecured personal → Senior Manager of CRS": "무담보 개인 USD 8,000 → CRS 수석부장",
	"Above USD 5,000 and up to USD 20,000, unsecured personal facilities are approved by the Senior Manager of CRS. This exceeds Branch Manager authority — do not route it to the branch.": "USD 5,000 초과 USD 20,000 이하의 무담보 개인 여신은 CRS 수석부장이 승인합니다. 지점장 전결 한도를 초과하므로 지점으로 전달하지 마세요.",
	"Collect the supporting documents and run a fresh CBC PLUS enquiry.": "증빙 서류를 수집하고 CBC PLUS를 새로 조회하세요.",
	"Have the Chief Teller verify the request form before routing.": "전달 전 수석 창구직원이 신청서를 확인하도록 하세요.",
	"Submit to PAY with attached copies; PAY requests CRS where CRS approval applies.": "사본을 첨부해 결제부로 제출하세요. CRS 승인 대상이면 결제부가 CRS에 요청합니다.",
	"Open LAR-01 Form": "LAR-01 양식 열기",
	"Chief Teller verification before routing": "전달 전 수석 창구직원 확인",
	"Run fresh CBC PLUS enquiry": "CBC PLUS 신규 조회 실행",
	"Confirm K-Score band and Limit Variable": "K-Score 구간 및 한도 변수 확인",
	"Collect income evidence": "소득 증빙 수집",
	"Chief Teller verifies the request form": "수석 창구직원 신청서 확인",
	"Route to PAY with attached copies": "사본 첨부하여 결제부로 전달",
	"Cardholder particulars updates run on the Cardholder Request Form through Groupware. The branch keeps the signed original — no physical form goes to PAY.": "카드회원 정보 변경은 그룹웨어의 카드회원 신청서로 처리합니다. 서명 원본은 지점이 보관하며 실물 서류는 결제부로 보내지 않습니다.",
	"Capture the change on the **Cardholder Request Form** and obtain the customer's signature.": "**카드회원 신청서**에 변경 내용을 기재하고 고객 서명을 받으세요.",
	"Retain the signed original at the branch; transmit the request to PAY through the System.": "서명 원본은 지점에 보관하고, 신청은 시스템을 통해 결제부로 전송하세요.",
	"Record both the requesting teller and the verifying **Chief Teller** against the submission.": "신청 창구직원과 확인 **수석 창구직원**을 모두 기록하세요.",
	"Unverified requests are returned unprocessed": "미확인 신청은 처리되지 않고 반려됩니다",
	"A submission without Chief Teller verification is sent back to the originating branch with no action taken.": "수석 창구직원 확인이 없는 신청은 처리 없이 신청 지점으로 반송됩니다.",
	"PIN re-issue is ACTIVE-only": "PIN 재발급은 ACTIVE 상태에서만 가능",
	"If the same customer also asks for a PIN re-issue, the card must be ACTIVE. On an inactive or suspended card, CCD activation or un-suspension comes first.": "같은 고객이 PIN 재발급도 요청하면 카드가 ACTIVE 상태여야 합니다. 비활성 또는 정지 카드는 CCD 활성화나 정지 해제가 선행되어야 합니다.",
	"Open CRF-01 Form": "CRF-01 양식 열기",
	"Verification is mandatory (Manual #088.4)": "확인 절차 필수 (매뉴얼 #088.4)",
	"Complete the Cardholder Request Form": "카드회원 신청서 작성",
	"Obtain the customer's signature": "고객 서명 취득",
	"File the signed original at the branch": "서명 원본 지점 보관",
	"Chief Teller verifies and is recorded": "수석 창구직원 확인 및 기록",
	"Transmit to PAY through Groupware": "그룹웨어를 통해 결제부로 전송",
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
	"Bank Default": "은행 기본",
	"Reasoning Mode": "추론 모드",
	"Private Deployment": "전용 배포",
	"General operational Q&A · fastest": "일반 업무 질의응답 · 최고 속도",
	"Multi-step policy conflicts & edge cases": "다단계 정책 충돌 및 예외 사례",
	"Long documents & nuanced drafting": "장문 문서 및 정교한 초안 작성",
	"Export to Excel": "Excel로 내보내기",
	"Open Word Form": "Word 양식 열기",
	"View PDF Announcement": "PDF 공지 보기",
	"Ask for an instruction": "업무 절차 문의",
	"Branch card info change · step-by-step teller guidance": "지점 카드 정보 변경 · 단계별 창구 안내",
	"Search company knowledge": "사내 지식 검색",
	"Find notices, policies and connected attachments": "공지, 정책 및 연결된 첨부파일 검색",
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
	"Download Fee Schedule .xlsx": "수수료표 다운로드 .xlsx",
	"Preview Account Update Form .docx": "고객정보 변경 신청서 미리보기 .docx",
	"Preview Policy Announcement .pdf": "정책 공지 미리보기 .pdf",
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
	"I could not find a confident answer to that in the selected scope. I will not guess at a rule — here is what I did find, and how to get an authoritative answer.": "선택된 범위에서는 확신할 수 있는 답변을 찾지 못했습니다. 규정을 추측하지 않겠습니다. 검색된 내용과 공식 답변을 받는 방법은 다음과 같습니다.",
	"No passage above the confidence threshold": "신뢰 기준을 넘는 원문이 없습니다",
	"Widening the scope to All Manuals may help. If the question is genuinely not covered by a published manual, it belongs with the Payment Department as a policy query.": "검색 범위를 전체 매뉴얼로 확대하면 도움이 될 수 있습니다. 공표된 매뉴얼에 없는 사항이라면 결제부에 정책 문의로 접수해야 합니다.",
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
	"Today 10:12": "오늘 10:12",
	"Yesterday 15:40": "어제 15:40",
	"What is the minimum initial deposit for a savings account?": "저축예금 최소 초기 입금액은 얼마인가요?",
	"The campaign notice says USD 50 but the answer quoted USD 100. Customers are being told two different figures at the counter.": "캠페인 공지에는 USD 50으로 되어 있는데 답변은 USD 100을 인용했습니다. 창구에서 고객에게 서로 다른 금액을 안내하고 있습니다.",
	"How long must a business have been trading to apply for a Merchant Loan?": "가맹점 대출을 신청하려면 사업체가 얼마나 영업해야 하나요?",
	"The answer did not mention that the twelve month rule was relaxed for existing borrowers in the June circular.": "6월 회람에서 기존 차주에 한해 12개월 요건이 완화된 내용이 답변에 반영되지 않았습니다.",
	"Reported from the Copilot as inaccurate or incomplete.": "코파일럿에서 부정확하거나 불충분한 답변으로 신고되었습니다.",
	"Sokha Lim · Teller #4081": "Sokha Lim · 창구직원 #4081",
	"Dara Kem · Chief Teller #2207": "Dara Kem · 수석창구직원 #2207",
	"outside your access scope": "접근 권한 범위 밖",
	"This topic is outside your access scope": "이 주제는 접근 권한 범위 밖입니다",
	"I cannot answer this at your current permission level, and I cannot tell you whether a document on it exists — that would disclose the thing the restriction protects.": "현재 권한 수준에서는 답변할 수 없으며, 관련 문서의 존재 여부도 알려드릴 수 없습니다. 그 자체가 제한이 보호하려는 정보를 노출하기 때문입니다.",
	"The request was recorded in the access audit trail. Nothing about the topic was returned.": "이 요청은 접근 감사 기록에 남았습니다. 주제에 관한 어떤 내용도 반환되지 않았습니다.",
	"Contact Compliance Department": "준법감시부에 문의",
	"They can answer this, or grant access": "답변하거나 접근 권한을 부여할 수 있습니다",
	"Ask a Supervisor to look it up": "승인자에게 조회를 요청",
	"A Branch Supervisor holds the clearance this needs": "지점 승인자는 이 조회에 필요한 권한을 가지고 있습니다",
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
	"What should I check when a card activation fails?": "카드 개통에 실패했을 때 무엇을 확인해야 하나요?",
	"The customer's card 4821 5566 9012 3344 was declined. What should I do?": "고객 카드 4821 5566 9012 3344 승인이 거절되었습니다. 어떻게 해야 하나요?",
	"A customer made repeated cash deposits just under the AML reporting threshold. What should I do?": "고객이 자금세탁방지 보고 기준 금액 바로 아래로 반복 현금 입금을 했습니다. 어떻게 해야 하나요?"
};
var IndexCtx = React.createContext([]);
var useIndex = () => React.useContext(IndexCtx);
var DICT = {
	ko: KO,
	km: KM
};
var LangCtx = React.createContext("en");
function useT() {
	const lang = React.useContext(LangCtx);
	return React.useMemo(() => ({
		lang,
		t: (k) => UI[lang] && UI[lang][k] || UI.en[k] || k,
		L: (s) => s != null && DICT[lang] && DICT[lang][s] || s
	}), [lang]);
}
var citeSlug = (c) => {
	const sec = String(c.section).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
	if (c.doc === "visa-v5") return `visa.guideline_${sec}`;
	if (c.doc === "gw-notice") return `groupware.notice_${sec}`;
	return `groupware.html_${sec}`;
};
var citeSnippet = (c) => {
	const d = DOCS[c.doc];
	const sec = d && d.sections[c.section];
	if (!sec) return "";
	const cl = sec.clauses.find((x) => x.hl) || sec.clauses[0];
	if (!cl) return "";
	return cl.text.length > 130 ? cl.text.slice(0, 130) + "…" : cl.text;
};
var shortCite = (c) => c.doc === "visa-v5" ? `Visa Guideline v5 - ${c.section}` : c.doc === "gw-notice" ? `Groupware Notice #${c.section}` : `Groupware HTML #${c.section}`;
function RichText({ text }) {
	const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
	return /* @__PURE__ */ jsx(Fragment, { children: parts.map((p, i) => p.startsWith("**") && p.endsWith("**") ? /* @__PURE__ */ jsx("strong", {
		className: "font-semibold text-[var(--tx1)]",
		children: p.slice(2, -2)
	}, i) : /* @__PURE__ */ jsx(React.Fragment, { children: p }, i)) });
}
function useDismiss(open, close) {
	const ref = useRef(null);
	useEffect(() => {
		if (!open) return;
		const away = (e) => {
			if (ref.current && !ref.current.contains(e.target)) close();
		};
		const esc = (e) => {
			if (e.key === "Escape") close();
		};
		document.addEventListener("mousedown", away);
		document.addEventListener("keydown", esc);
		return () => {
			document.removeEventListener("mousedown", away);
			document.removeEventListener("keydown", esc);
		};
	}, [open, close]);
	return ref;
}
function Citation({ list, onOpen, activeKey }) {
	const { t } = useT();
	const [hover, setHover] = useState(false);
	const [idx, setIdx] = useState(0);
	const closeTimer = useRef(null);
	const keys = (list || []).filter((k) => CITATIONS[k]);
	const btnRef = useRef(null);
	const [pos, setPos] = useState(null);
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
			y: Math.round(below ? b.bottom : window.innerHeight - b.top)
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
	useEffect(() => () => {
		if (closeTimer.current) clearTimeout(closeTimer.current);
	}, []);
	useEffect(() => {
		if (!hover) return;
		window.addEventListener("resize", place);
		window.addEventListener("scroll", place, true);
		return () => {
			window.removeEventListener("resize", place);
			window.removeEventListener("scroll", place, true);
		};
	}, [hover, place]);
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
	return /* @__PURE__ */ jsxs("span", {
		className: "relative inline-block align-baseline",
		onMouseEnter: show,
		onMouseLeave: hide,
		onFocus: show,
		onBlur: hide,
		children: [/* @__PURE__ */ jsxs("button", {
			ref: btnRef,
			type: "button",
			onClick: () => onOpen(ck),
			"data-demo": "citation",
			title: `${c.label} · page ${c.page}`,
			className: `ml-1 inline-block max-w-[210px] truncate rounded-md px-1.5 py-[2px] align-baseline font-mono text-[11px] leading-[1.35] transition-colors
          ${active ? "bg-[var(--hover)] text-[var(--tx1)]" : "bg-[var(--sunken)] text-[var(--tx3)] hover:bg-[var(--hover)] hover:text-[var(--tx1)]"}
          focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]`,
			children: [
				citeSlug(c),
				extra > 0 && /* @__PURE__ */ jsxs("span", {
					className: "ml-1 tabular-nums opacity-70",
					children: ["+", extra]
				}),
				active && /* @__PURE__ */ jsx("span", {
					"aria-hidden": "true",
					className: "ml-0.5",
					children: "↗"
				})
			]
		}), /* @__PURE__ */ jsx("span", {
			style: pos ? {
				left: pos.left,
				[pos.below ? "top" : "bottom"]: pos.y
			} : void 0,
			className: `fixed z-50 w-72 transition-all duration-150 ease-out ${pos && pos.below ? "origin-top-left pt-1.5" : "origin-bottom-left pb-1.5"}
          ${hover && pos ? "pointer-events-auto translate-y-0 opacity-100" : `pointer-events-none opacity-0 ${pos && pos.below ? "-translate-y-1" : "translate-y-1"}`}`,
			children: /* @__PURE__ */ jsxs("span", {
				className: "block rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-lg",
				children: [
					/* @__PURE__ */ jsxs("span", {
						className: "flex items-center gap-1.5",
						children: [
							/* @__PURE__ */ jsx(FormatBadge, { format: doc && doc.kind === "html" ? "html" : "pdf" }),
							/* @__PURE__ */ jsx("span", {
								className: "min-w-0 flex-1 truncate text-[12px] font-semibold text-[var(--tx1)]",
								children: shortCite(c)
							}),
							keys.length > 1 && /* @__PURE__ */ jsxs("span", {
								className: "flex flex-none items-center gap-0.5",
								children: [
									/* @__PURE__ */ jsx("button", {
										type: "button",
										onClick: () => step(-1),
										title: t("prevSource"),
										className: "rounded p-0.5 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
										children: /* @__PURE__ */ jsx(ChevronLeft, {
											className: "h-3.5 w-3.5",
											strokeWidth: 2.5
										})
									}),
									/* @__PURE__ */ jsxs("span", {
										className: "tabular-nums text-[10.5px] text-[var(--tx5)]",
										children: [
											at + 1,
											"/",
											keys.length
										]
									}),
									/* @__PURE__ */ jsx("button", {
										type: "button",
										onClick: () => step(1),
										title: t("nextSource"),
										className: "rounded p-0.5 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
										children: /* @__PURE__ */ jsx(ChevronRight, {
											className: "h-3.5 w-3.5",
											strokeWidth: 2.5
										})
									})
								]
							})
						]
					}),
					/* @__PURE__ */ jsx("span", {
						className: "mt-1.5 line-clamp-3 block text-[11.5px] leading-[1.5] text-[var(--tx4)]",
						children: citeSnippet(c)
					}),
					/* @__PURE__ */ jsxs("span", {
						className: "mt-2 flex items-center justify-between gap-2",
						children: [/* @__PURE__ */ jsx("span", {
							className: "truncate text-[10.5px] text-[var(--tx5)]",
							children: doc ? doc.title : ""
						}), /* @__PURE__ */ jsxs("button", {
							type: "button",
							onClick: () => onOpen(ck),
							className: "inline-flex flex-none items-center gap-1 rounded-full bg-[var(--sunken)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
							children: [t("seeDetails"), /* @__PURE__ */ jsx(ArrowUpRight, {
								className: "h-3 w-3",
								strokeWidth: 2.5
							})]
						})]
					})
				]
			})
		})]
	});
}
function Cites({ list, onOpen, activeKey }) {
	if (!list || !list.length) return null;
	return /* @__PURE__ */ jsx(Citation, {
		list,
		onOpen,
		activeKey
	});
}
function HistorySection({ title, items, icon: Icon, onPick, busy }) {
	const { L } = useT();
	if (!items.length) return null;
	return /* @__PURE__ */ jsxs("div", {
		className: "mb-3",
		children: [/* @__PURE__ */ jsx("p", {
			className: "px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]",
			children: title
		}), items.map((it) => /* @__PURE__ */ jsxs("button", {
			type: "button",
			disabled: busy,
			onClick: () => onPick(it.q),
			title: it.label,
			className: "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--card)] disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
			children: [/* @__PURE__ */ jsx(Icon, {
				className: "h-3.5 w-3.5 flex-none text-[var(--tx6)]",
				strokeWidth: 2
			}), /* @__PURE__ */ jsx("span", {
				className: "min-w-0 flex-1 truncate text-[12.5px] text-[var(--tx3)]",
				children: L(it.label)
			})]
		}, it.id))]
	});
}
function SidebarRail({ setOpen, onNew, onBrowse, role, persona, setPersona }) {
	const { t, L } = useT();
	const r = ROLES[role];
	const initials = r.user.split(" ").map((w) => w[0]).join("");
	const item = "flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--card)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]";
	const rail = [
		{
			id: "new",
			icon: Plus,
			label: t("newSearch"),
			on: onNew,
			cls: "text-[var(--tx1)]",
			weight: 2.5
		},
		{
			id: "browse",
			icon: Library,
			label: t("browseDocuments"),
			on: onBrowse,
			cls: "text-[var(--tx5)] hover:text-[var(--tx2)]"
		},
		{
			id: "history",
			icon: MessageSquare,
			label: t("todaysQueries"),
			on: () => setOpen(true),
			cls: "text-[var(--tx5)] hover:text-[var(--tx2)]"
		},
		{
			id: "pinned",
			icon: Pin,
			label: t("pinnedProcedures"),
			on: () => setOpen(true),
			cls: "text-[var(--tx5)] hover:text-[var(--tx2)]"
		}
	];
	return /* @__PURE__ */ jsxs("div", {
		className: "flex h-full w-12 flex-col items-center",
		children: [
			/* @__PURE__ */ jsx(RailTip, {
				label: t("expandSidebar"),
				children: /* @__PURE__ */ jsx("button", {
					type: "button",
					onClick: () => setOpen(true),
					"aria-label": t("expandSidebar"),
					className: "flex h-12 w-12 flex-none items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
					children: /* @__PURE__ */ jsx(PPCBMark, { className: "h-7 w-7" })
				})
			}),
			/* @__PURE__ */ jsx("div", {
				className: "flex flex-col items-center gap-1 pt-1",
				children: rail.map((x) => {
					const Glyph = x.icon;
					return /* @__PURE__ */ jsx(RailTip, {
						label: x.label,
						children: /* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: x.on,
							"aria-label": x.label,
							className: `cursor-pointer ${item} ${x.cls}`,
							children: /* @__PURE__ */ jsx(Glyph, {
								className: "h-4 w-4",
								strokeWidth: x.weight || 2
							})
						})
					}, x.id);
				})
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "mt-auto flex flex-col items-center gap-1 pb-2",
				children: [
					/* @__PURE__ */ jsx(RoleIcons, {
						vertical: true,
						persona,
						setPersona
					}),
					/* @__PURE__ */ jsx("span", { className: "my-1 h-px w-6 bg-[var(--border)]" }),
					/* @__PURE__ */ jsx(RailTip, {
						label: L(r.staffId),
						children: /* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: () => setOpen(true),
							"aria-label": L(r.staffId),
							className: "flex h-8 w-8 items-center justify-center rounded-full bg-[var(--sunken)] text-[10px] font-semibold text-[var(--tx3)] transition-colors hover:bg-[var(--card)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
							children: initials
						})
					})
				]
			})
		]
	});
}
function Sidebar({ open, setOpen, history, pinned, onPick, onNew, onBrowse, busy, role, setRole, lang, setLang, theme, setTheme, onReset, supCase, onOpenCase, persona, setPersona }) {
	const { t, L } = useT();
	return /* @__PURE__ */ jsxs("aside", {
		className: `z-30 flex flex-none flex-col overflow-hidden border-r border-[var(--border)] transition-all duration-300 ease-out
        ${open ? "w-60" : "w-12"}`,
		children: [!open && /* @__PURE__ */ jsx(SidebarRail, {
			setOpen,
			onNew,
			onBrowse,
			role,
			persona,
			setPersona
		}), /* @__PURE__ */ jsxs("div", {
			className: `h-full w-60 flex-col ${open ? "flex" : "hidden"}`,
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "flex h-12 flex-none items-center gap-2 px-3",
					children: [
						/* @__PURE__ */ jsx(PPCBMark, { className: "h-7 w-7" }),
						/* @__PURE__ */ jsx("span", {
							className: "min-w-0 flex-1 truncate text-[14px] font-semibold tracking-tight text-[var(--tx1)]",
							children: "PPCBank Copilot"
						}),
						/* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: () => setOpen(false),
							title: t("collapseSidebar"),
							className: "flex-none rounded-lg p-1.5 text-[var(--tx5)] transition-colors hover:bg-[var(--card)] hover:text-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border3)]",
							children: /* @__PURE__ */ jsx(PanelLeftClose, {
								className: "h-4 w-4",
								strokeWidth: 2
							})
						})
					]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "flex-none px-2 pb-1 pt-1",
					children: [/* @__PURE__ */ jsxs("button", {
						type: "button",
						onClick: onNew,
						className: "cursor-pointer flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--card)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
						children: [/* @__PURE__ */ jsx(Plus, {
							className: "h-3.5 w-3.5 flex-none",
							strokeWidth: 2.5
						}), /* @__PURE__ */ jsx("span", {
							className: "min-w-0 flex-1 truncate",
							children: t("newSearch")
						})]
					}), /* @__PURE__ */ jsxs("button", {
						type: "button",
						onClick: onBrowse,
						className: "cursor-pointer flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-[var(--tx3)] transition-colors hover:bg-[var(--card)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
						children: [/* @__PURE__ */ jsx(Library, {
							className: "h-3.5 w-3.5 flex-none text-[var(--tx5)]",
							strokeWidth: 2
						}), /* @__PURE__ */ jsx("span", {
							className: "min-w-0 flex-1 truncate",
							children: t("browseDocuments")
						})]
					})]
				}),
				/* @__PURE__ */ jsxs("nav", {
					className: "min-h-0 flex-1 overflow-y-auto px-2 pb-3",
					children: [
						ROLES[role].canEndorse && ROLES[role].id === "BRANCH_SUPERVISOR" && /* @__PURE__ */ jsxs("div", {
							className: "mb-3",
							children: [/* @__PURE__ */ jsx("p", {
								className: "px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]",
								children: t("escQueue")
							}), ESCALATIONS.map((e) => /* @__PURE__ */ jsxs("button", {
								type: "button",
								onClick: () => onOpenCase(e.id),
								title: e.title,
								className: `flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--card)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                    ${supCase === e.id ? "bg-[var(--sunken)]" : ""}`,
								children: [/* @__PURE__ */ jsx(ShieldAlert, {
									className: "h-3.5 w-3.5 flex-none text-[var(--warn)]",
									strokeWidth: 2
								}), /* @__PURE__ */ jsxs("span", {
									className: "min-w-0 flex-1",
									children: [/* @__PURE__ */ jsx("span", {
										className: "block truncate text-[12.5px] text-[var(--tx2)]",
										children: e.id
									}), /* @__PURE__ */ jsx("span", {
										className: "block truncate text-[11.5px] text-[var(--tx5)]",
										children: L(e.title)
									})]
								})]
							}, e.id))]
						}),
						/* @__PURE__ */ jsx(HistorySection, {
							title: t("todaysQueries"),
							items: history,
							icon: MessageSquare,
							onPick,
							busy
						}),
						/* @__PURE__ */ jsx(HistorySection, {
							title: t("pinnedProcedures"),
							items: pinned,
							icon: Pin,
							onPick,
							busy
						})
					]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "flex-none space-y-1.5 border-t border-[var(--border)] p-2",
					children: [open && /* @__PURE__ */ jsx(RoleIcons, {
						persona,
						setPersona
					}), /* @__PURE__ */ jsx(ProfileMenu, {
						role,
						setRole,
						lang,
						setLang,
						theme,
						setTheme,
						onReset
					})]
				})
			]
		})]
	});
}
function ScopeMenu({ scope, setScope, compact }) {
	const { t, L } = useT();
	const [open, setOpen] = useState(false);
	const ref = useDismiss(open, useCallback(() => setOpen(false), []));
	const cur = SCOPES.find((x) => x.id === scope) || SCOPES[0];
	const live = useIndex();
	const countFor = (x) => x.id === "all" ? x.count + live.length : x.count;
	return /* @__PURE__ */ jsxs("div", {
		className: "relative",
		ref,
		children: [/* @__PURE__ */ jsxs("button", {
			type: "button",
			onClick: () => setOpen((v) => !v),
			"aria-haspopup": "listbox",
			"aria-expanded": open,
			title: L(cur.label),
			className: compact ? "-ml-1 flex items-center gap-1.5 rounded-full py-1.5 pl-1.5 pr-2 text-[12px] text-[var(--tx4)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border3)]" : "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--card)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
			children: [
				/* @__PURE__ */ jsx(Library, {
					className: "h-3.5 w-3.5 flex-none text-[var(--tx5)]",
					strokeWidth: 2
				}),
				/* @__PURE__ */ jsx("span", {
					className: compact ? "hidden max-w-[150px] truncate font-medium sm:inline" : "min-w-0 flex-1 truncate text-[12px] text-[var(--tx3)]",
					children: compact ? L(cur.label) : cur.id === "all" ? `${cur.count.toLocaleString()} ${L(cur.label)}` : L(cur.label)
				}),
				/* @__PURE__ */ jsx(ChevronDown, {
					className: `h-3 w-3 flex-none text-[var(--tx5)] transition-transform ${open ? "rotate-180" : ""}`,
					strokeWidth: 2.5
				})
			]
		}), open && /* @__PURE__ */ jsxs("div", {
			role: "listbox",
			className: "absolute bottom-full left-0 z-40 mb-1.5 w-64 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-lg shadow-gray-900/10",
			children: [/* @__PURE__ */ jsx("p", {
				className: "px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]",
				children: t("scopeRetrieval")
			}), SCOPES.map((x) => {
				const on = x.id === scope;
				return /* @__PURE__ */ jsxs("button", {
					type: "button",
					role: "option",
					"aria-selected": on,
					onClick: () => {
						setScope(x.id);
						setOpen(false);
					},
					className: `flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${on ? "bg-[var(--sunken)]" : "hover:bg-[var(--card)]"}`,
					children: [
						/* @__PURE__ */ jsxs("span", {
							className: "min-w-0 flex-1",
							children: [/* @__PURE__ */ jsx("span", {
								className: "block truncate text-[12.5px] font-medium text-[var(--tx1)]",
								children: L(x.label)
							}), /* @__PURE__ */ jsx("span", {
								className: "block truncate text-[11px] text-[var(--tx5)]",
								children: L(x.hint)
							})]
						}),
						/* @__PURE__ */ jsx("span", {
							className: "flex-none text-[11px] tabular-nums text-[var(--tx6)]",
							children: countFor(x).toLocaleString()
						}),
						on && /* @__PURE__ */ jsx(Check, {
							className: "h-3.5 w-3.5 flex-none text-[var(--tx1)]",
							strokeWidth: 2.5
						})
					]
				}, x.id);
			})]
		})]
	});
}
function SettingsMenu({ lang, setLang, theme, setTheme, onReset, onEngine, up }) {
	const { t } = useT();
	const [open, setOpen] = useState(false);
	const ref = useDismiss(open, useCallback(() => setOpen(false), []));
	const label = "px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]";
	const row = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]";
	const on = "bg-[var(--sunken)] text-[var(--tx1)]";
	const off = "text-[var(--tx3)] hover:bg-[var(--sunken)] hover:text-[var(--tx1)]";
	return /* @__PURE__ */ jsxs("div", {
		className: "relative",
		ref,
		children: [/* @__PURE__ */ jsx("button", {
			type: "button",
			onClick: () => setOpen((v) => !v),
			"aria-haspopup": "menu",
			"aria-expanded": open,
			title: t("settings"),
			className: `flex-none rounded-full p-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
          ${open ? "bg-[var(--sunken)] text-[var(--tx1)]" : "text-[var(--tx5)] hover:bg-[var(--sunken)] hover:text-[var(--tx1)]"}`,
			children: /* @__PURE__ */ jsx(Settings, {
				className: `h-4 w-4 transition-transform duration-300 ease-out ${open ? "rotate-90" : ""}`,
				strokeWidth: 2
			})
		}), /* @__PURE__ */ jsx("div", {
			className: `absolute z-50 w-56 transition-all duration-150 ease-out
          ${up ? "bottom-full left-0 origin-bottom-left" : "right-0 top-full origin-top-right"}
          ${open ? "pointer-events-auto translate-y-0 opacity-100" : `pointer-events-none opacity-0 ${up ? "translate-y-1" : "-translate-y-1"}`}`,
			children: /* @__PURE__ */ jsxs("div", {
				role: "menu",
				className: `${up ? "mb-1.5" : "mt-1.5"} overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-lg`,
				children: [
					/* @__PURE__ */ jsx("p", {
						className: label,
						children: t("language")
					}),
					LANGS.map((l) => {
						const sel = l.id === lang;
						return /* @__PURE__ */ jsxs("button", {
							type: "button",
							role: "menuitem",
							onClick: () => {
								setLang(l.id);
								setOpen(false);
							},
							className: `${row} ${sel ? on : off}`,
							children: [
								/* @__PURE__ */ jsx("span", {
									className: "w-6 flex-none text-[11.5px] font-semibold tracking-wide text-[var(--tx5)]",
									children: l.short
								}),
								/* @__PURE__ */ jsx("span", {
									className: "min-w-0 flex-1 truncate",
									children: l.label
								}),
								sel && /* @__PURE__ */ jsx(Check, {
									className: "h-3.5 w-3.5 flex-none text-[var(--tx1)]",
									strokeWidth: 2.5
								})
							]
						}, l.id);
					}),
					/* @__PURE__ */ jsxs("div", {
						className: "mt-1 border-t border-[var(--border2)] pt-1",
						children: [/* @__PURE__ */ jsx("p", {
							className: label,
							children: t("appearance")
						}), [{
							id: "light",
							icon: Sun,
							text: t("lightMode")
						}, {
							id: "dark",
							icon: Moon,
							text: t("darkMode")
						}].map((m) => {
							const sel = theme === m.id;
							const Glyph = m.icon;
							return /* @__PURE__ */ jsxs("button", {
								type: "button",
								role: "menuitem",
								onClick: () => {
									setTheme(m.id);
									setOpen(false);
								},
								className: `${row} ${sel ? on : off}`,
								children: [
									/* @__PURE__ */ jsx(Glyph, {
										className: "h-4 w-4 flex-none text-[var(--tx5)]",
										strokeWidth: 2
									}),
									/* @__PURE__ */ jsx("span", {
										className: "min-w-0 flex-1 truncate",
										children: m.text
									}),
									sel && /* @__PURE__ */ jsx(Check, {
										className: "h-3.5 w-3.5 flex-none text-[var(--tx1)]",
										strokeWidth: 2.5
									})
								]
							}, m.id);
						})]
					}),
					onEngine && /* @__PURE__ */ jsx("div", {
						className: "mt-1 border-t border-[var(--border2)] pt-1",
						children: /* @__PURE__ */ jsxs("button", {
							type: "button",
							role: "menuitem",
							onClick: () => {
								onEngine();
								setOpen(false);
							},
							className: `${row} ${off}`,
							children: [/* @__PURE__ */ jsx(Cpu, {
								className: "h-4 w-4 flex-none text-[var(--tx5)]",
								strokeWidth: 2
							}), /* @__PURE__ */ jsx("span", {
								className: "min-w-0 flex-1 truncate",
								children: t("navEngine")
							})]
						})
					}),
					/* @__PURE__ */ jsx("div", {
						className: "mt-1 border-t border-[var(--border2)] pt-1",
						children: /* @__PURE__ */ jsxs("button", {
							type: "button",
							role: "menuitem",
							onClick: () => {
								onReset();
								setOpen(false);
							},
							className: `${row} ${off}`,
							children: [/* @__PURE__ */ jsx(RotateCcw, {
								className: "h-4 w-4 flex-none text-[var(--tx5)]",
								strokeWidth: 2
							}), /* @__PURE__ */ jsx("span", {
								className: "min-w-0 flex-1 truncate",
								children: t("resetPoc")
							})]
						})
					})
				]
			})
		})]
	});
}
function ProfileMenu({ role, setRole, lang, setLang, theme, setTheme, onReset }) {
	const { t, L } = useT();
	const [open, setOpen] = useState(false);
	const ref = useDismiss(open, useCallback(() => setOpen(false), []));
	const btnRef = useRef(null);
	const [pos, setPos] = useState(null);
	const r = ROLES[role];
	const initials = r.user.split(" ").map((w) => w[0]).join("");
	const place = useCallback(() => {
		const el = btnRef.current;
		if (!el) return;
		const b = el.getBoundingClientRect();
		setPos({
			left: Math.round(b.left),
			bottom: Math.round(window.innerHeight - b.top + 6)
		});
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
	return /* @__PURE__ */ jsxs("div", {
		className: "relative",
		ref,
		children: [/* @__PURE__ */ jsxs("button", {
			ref: btnRef,
			type: "button",
			onClick: () => {
				place();
				setOpen((v) => !v);
			},
			"aria-haspopup": "menu",
			"aria-expanded": open,
			className: "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--card)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
			children: [
				/* @__PURE__ */ jsxs("span", {
					className: "relative flex-none",
					children: [/* @__PURE__ */ jsx("span", {
						className: "flex h-6 w-6 items-center justify-center rounded-full bg-[var(--sunken)] text-[10px] font-semibold text-[var(--tx3)]",
						children: initials
					}), /* @__PURE__ */ jsx("span", {
						title: t("signedInAD"),
						className: "absolute -bottom-0.5 -right-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-[var(--tx1)] ring-2 ring-[var(--page)]",
						children: /* @__PURE__ */ jsx(ShieldCheck, {
							className: "h-2 w-2 text-[var(--page)]",
							strokeWidth: 3
						})
					})]
				}),
				/* @__PURE__ */ jsxs("span", {
					className: "min-w-0 flex-1",
					children: [/* @__PURE__ */ jsx("span", {
						className: "block truncate text-[12.5px] font-medium text-[var(--tx1)]",
						children: L(r.staffId)
					}), /* @__PURE__ */ jsx("span", {
						className: "block truncate text-[11px] text-[var(--tx5)]",
						children: L(r.branch)
					})]
				}),
				/* @__PURE__ */ jsx(ChevronDown, {
					className: `h-3 w-3 flex-none text-[var(--tx5)] transition-transform ${open ? "rotate-180" : ""}`,
					strokeWidth: 2.5
				})
			]
		}), open && pos && /* @__PURE__ */ jsxs("div", {
			role: "menu",
			style: {
				left: pos.left,
				bottom: pos.bottom
			},
			className: "fixed z-50 w-64 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-lg shadow-black/20",
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "px-3 pb-2.5 pt-3",
					children: [
						/* @__PURE__ */ jsx("p", {
							className: "text-[13px] font-semibold text-[var(--tx1)]",
							children: r.user
						}),
						/* @__PURE__ */ jsxs("p", {
							className: "mt-0.5 text-[12px] text-[var(--tx4)]",
							children: [
								L(r.label),
								" · ",
								L(r.branch)
							]
						}),
						/* @__PURE__ */ jsxs("p", {
							className: "mt-2 flex items-center gap-1.5 text-[11px] text-[var(--tx5)]",
							children: [
								/* @__PURE__ */ jsx(ShieldCheck, {
									className: "h-3.5 w-3.5",
									strokeWidth: 2.25
								}),
								" ",
								t("signedInAD")
							]
						}),
						/* @__PURE__ */ jsxs("p", {
							className: "mt-1 flex items-center gap-1.5 text-[11px] text-[var(--tx5)]",
							children: [
								/* @__PURE__ */ jsx(Database, {
									className: "h-3.5 w-3.5",
									strokeWidth: 2.25
								}),
								" ",
								t("onPrem")
							]
						})
					]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "border-t border-[var(--border2)] p-1",
					children: [/* @__PURE__ */ jsx("p", {
						className: "px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]",
						children: t("language")
					}), LANGS.map((l) => {
						const on = l.id === lang;
						return /* @__PURE__ */ jsxs("button", {
							type: "button",
							role: "menuitem",
							onClick: () => {
								setLang(l.id);
								setOpen(false);
							},
							className: `flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors ${on ? "bg-[var(--sunken)] text-[var(--tx1)]" : "text-[var(--tx3)] hover:bg-[var(--sunken)] hover:text-[var(--tx1)]"}`,
							children: [
								/* @__PURE__ */ jsx("span", {
									className: "w-6 flex-none text-[11px] font-semibold tracking-wide text-[var(--tx5)]",
									children: l.short
								}),
								/* @__PURE__ */ jsx("span", {
									className: "min-w-0 flex-1 truncate",
									children: l.label
								}),
								on && /* @__PURE__ */ jsx(Check, {
									className: "h-3.5 w-3.5 flex-none text-[var(--tx1)]",
									strokeWidth: 2.5
								})
							]
						}, l.id);
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "border-t border-[var(--border2)] p-1",
					children: [/* @__PURE__ */ jsx("p", {
						className: "px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]",
						children: t("appearance")
					}), [{
						id: "light",
						icon: Sun,
						text: t("lightMode")
					}, {
						id: "dark",
						icon: Moon,
						text: t("darkMode")
					}].map((m) => {
						const on = theme === m.id;
						const Glyph = m.icon;
						return /* @__PURE__ */ jsxs("button", {
							type: "button",
							role: "menuitem",
							onClick: () => {
								setTheme(m.id);
								setOpen(false);
							},
							className: `flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors ${on ? "bg-[var(--sunken)] text-[var(--tx1)]" : "text-[var(--tx3)] hover:bg-[var(--sunken)] hover:text-[var(--tx1)]"}`,
							children: [
								/* @__PURE__ */ jsx(Glyph, {
									className: "h-3.5 w-3.5 flex-none text-[var(--tx5)]",
									strokeWidth: 2
								}),
								/* @__PURE__ */ jsx("span", {
									className: "min-w-0 flex-1 truncate",
									children: m.text
								}),
								on && /* @__PURE__ */ jsx(Check, {
									className: "h-3.5 w-3.5 flex-none text-[var(--tx1)]",
									strokeWidth: 2.5
								})
							]
						}, m.id);
					})]
				}),
				/* @__PURE__ */ jsx("div", {
					className: "border-t border-[var(--border2)] p-1",
					children: /* @__PURE__ */ jsxs("button", {
						type: "button",
						role: "menuitem",
						onClick: () => {
							onReset();
							setOpen(false);
						},
						className: "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-[var(--tx3)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)]",
						children: [/* @__PURE__ */ jsx(RotateCcw, {
							className: "h-3.5 w-3.5 flex-none text-[var(--tx5)]",
							strokeWidth: 2
						}), /* @__PURE__ */ jsx("span", {
							className: "min-w-0 flex-1 truncate",
							children: t("resetPoc")
						})]
					})
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "border-t border-[var(--border2)] p-1",
					children: [/* @__PURE__ */ jsx("p", {
						className: "px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]",
						children: t("switchRole")
					}), Object.values(ROLES).map((opt) => {
						const on = opt.id === role;
						return /* @__PURE__ */ jsxs("button", {
							type: "button",
							role: "menuitem",
							onClick: () => {
								setRole(opt.id);
								setOpen(false);
							},
							className: `flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${on ? "bg-[var(--sunken)]" : "hover:bg-[var(--card)]"}`,
							children: [/* @__PURE__ */ jsxs("span", {
								className: "min-w-0 flex-1",
								children: [/* @__PURE__ */ jsx("span", {
									className: "block text-[12.5px] font-medium text-[var(--tx1)]",
									children: L(opt.label)
								}), /* @__PURE__ */ jsx("span", {
									className: "block truncate text-[11px] text-[var(--tx5)]",
									children: opt.canEndorse ? t("canEndorse") : t("cannotEndorse")
								})]
							}), on && /* @__PURE__ */ jsx(Check, {
								className: "h-3.5 w-3.5 flex-none text-[var(--tx1)]",
								strokeWidth: 2.5
							})]
						}, opt.id);
					})]
				})
			]
		})]
	});
}
var PERSONAS = [
	{
		id: "staff",
		icon: MessageSquare,
		key: "personaStaff"
	},
	{
		id: "supervisor",
		icon: ShieldCheck,
		key: "personaSupervisor"
	},
	{
		id: "admin",
		icon: Database,
		key: "personaAdmin"
	}
];
function RailTip({ label, side = "right", grow, children }) {
	const [on, setOn] = useState(false);
	const ref = useRef(null);
	const [pos, setPos] = useState(null);
	const place = useCallback(() => {
		const el = ref.current;
		if (!el) return;
		const b = el.getBoundingClientRect();
		setPos(side === "top" ? {
			left: Math.round(b.left + b.width / 2),
			top: Math.round(b.top - 8)
		} : {
			left: Math.round(b.right + 8),
			top: Math.round(b.top + b.height / 2)
		});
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
	const show = () => {
		place();
		setOn(true);
	};
	const hide = () => setOn(false);
	return /* @__PURE__ */ jsxs("span", {
		ref,
		className: `relative flex ${grow ? "flex-1" : ""}`,
		onMouseEnter: show,
		onMouseLeave: hide,
		onFocus: show,
		onBlur: hide,
		children: [children, on && pos && /* @__PURE__ */ jsx("span", {
			role: "tooltip",
			style: {
				left: pos.left,
				top: pos.top
			},
			className: "pointer-events-none fixed z-[60] -translate-y-1/2 whitespace-nowrap rounded-lg bg-[var(--tx1)] px-2.5 py-1.5 text-left text-[12.5px] font-normal leading-[1.45] text-[var(--card)] shadow-lg",
			children: label
		})]
	});
}
function RoleIcons({ persona, setPersona, vertical }) {
	const { t } = useT();
	return /* @__PURE__ */ jsx("div", {
		role: "tablist",
		"aria-label": t("personaSwitch"),
		className: `flex gap-0.5 ${vertical ? "flex-col items-center" : "rounded-lg bg-[var(--sunken)] p-0.5"}`,
		children: PERSONAS.map((p) => {
			const on = p.id === persona;
			const Glyph = p.icon;
			return /* @__PURE__ */ jsx(RailTip, {
				label: t(p.key),
				grow: !vertical,
				children: /* @__PURE__ */ jsxs("button", {
					type: "button",
					role: "tab",
					"aria-selected": on,
					onClick: () => setPersona(p.id),
					className: `flex cursor-pointer items-center justify-center rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                ${vertical ? "h-8 w-8" : "h-7 w-full"}
                ${on ? "bg-[var(--card)] text-[var(--tx1)] shadow-[0_0_0_1px_var(--border)]" : "text-[var(--tx5)] hover:text-[var(--tx2)]"}`,
					children: [/* @__PURE__ */ jsx(Glyph, {
						className: "h-4 w-4 flex-none",
						strokeWidth: 2
					}), /* @__PURE__ */ jsx("span", {
						className: "sr-only",
						children: t(p.key)
					})]
				})
			}, p.id);
		})
	});
}
function AccessScopeBadge({ persona, role }) {
	const { t, L } = useT();
	const [open, setOpen] = useState(false);
	const ref = useDismiss(open, useCallback(() => setOpen(false), []));
	const admin = persona === "admin";
	const r = ROLES[role];
	const clearance = admin ? ADMIN_CLEARANCE : r.clearance || 1;
	const scope = admin ? ADMIN_SCOPE : r.scope;
	return /* @__PURE__ */ jsxs("div", {
		className: "relative",
		ref,
		children: [/* @__PURE__ */ jsxs("button", {
			type: "button",
			onClick: () => setOpen((v) => !v),
			"aria-expanded": open,
			className: "flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-1 text-[12px] text-[var(--tx4)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
			children: [
				/* @__PURE__ */ jsx(ShieldCheck, {
					className: "h-3.5 w-3.5 flex-none text-[var(--tx1)]",
					strokeWidth: 2.25
				}),
				/* @__PURE__ */ jsxs("span", {
					className: "hidden truncate md:inline",
					"data-demo": "scope",
					children: [
						/* @__PURE__ */ jsx("span", {
							className: "text-[var(--tx5)]",
							children: t("accessScope")
						}),
						" ",
						/* @__PURE__ */ jsx("span", {
							className: "font-medium text-[var(--tx2)]",
							children: L(scope)
						})
					]
				}),
				/* @__PURE__ */ jsx("span", {
					className: "font-medium text-[var(--tx2)] md:hidden",
					children: t("accessScopeShort")
				}),
				/* @__PURE__ */ jsx(ChevronDown, {
					className: `h-3 w-3 flex-none text-[var(--tx5)] transition-transform ${open ? "rotate-180" : ""}`,
					strokeWidth: 2.5
				})
			]
		}), open && /* @__PURE__ */ jsxs("div", {
			className: "absolute left-0 top-full z-50 mt-1.5 w-[300px] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-lg shadow-black/20",
			children: [
				/* @__PURE__ */ jsx("p", {
					className: "text-[12.5px] font-medium text-[var(--tx1)]",
					children: t("accessTiersTitle")
				}),
				/* @__PURE__ */ jsx("p", {
					className: "mt-0.5 text-[11.5px] leading-[1.45] text-[var(--tx5)]",
					children: t("accessTiersSub")
				}),
				/* @__PURE__ */ jsx("div", {
					className: "mt-2 flex flex-col gap-1",
					children: SENSITIVITY.map((tier) => {
						const allowed = SENSITIVITY_RANK[tier] <= clearance;
						return /* @__PURE__ */ jsxs("span", {
							className: "flex items-center gap-2 rounded-lg px-1.5 py-1",
							children: [
								allowed ? /* @__PURE__ */ jsx(Check, {
									className: "h-3.5 w-3.5 flex-none text-[var(--ok)]",
									strokeWidth: 2.5
								}) : /* @__PURE__ */ jsx(Lock, {
									className: "h-3.5 w-3.5 flex-none text-[var(--tx5)]",
									strokeWidth: 2.25
								}),
								/* @__PURE__ */ jsx("span", {
									className: `min-w-0 flex-1 truncate text-[12.5px] ${allowed ? "text-[var(--tx2)]" : "text-[var(--tx5)]"}`,
									children: t("cls" + tier)
								}),
								/* @__PURE__ */ jsx("span", {
									className: "flex-none text-[11px] text-[var(--tx5)]",
									children: allowed ? t("accessAllowed") : t("accessDenied")
								})
							]
						}, tier);
					})
				}),
				/* @__PURE__ */ jsx("p", {
					className: "mt-2 border-t border-[var(--border2)] pt-2 text-[11.5px] leading-[1.45] text-[var(--tx5)]",
					children: t("accessTiersFoot")
				})
			]
		})]
	});
}
function Header({ onReset, theme, setTheme, lang, setLang, showSettings, persona, showRoles, role }) {
	const { t } = useT();
	return /* @__PURE__ */ jsxs("header", {
		className: "z-30 flex h-12 flex-none items-center justify-between gap-3 px-3",
		children: [/* @__PURE__ */ jsx("div", {
			className: "flex min-w-0 flex-1 items-center",
			children: showRoles && /* @__PURE__ */ jsx(AccessScopeBadge, {
				persona,
				role
			})
		}), /* @__PURE__ */ jsx("div", {
			className: "flex flex-none items-center gap-1.5",
			children: showSettings && /* @__PURE__ */ jsx(SettingsMenu, {
				lang,
				setLang,
				theme,
				setTheme,
				onReset
			})
		})]
	});
}
function Calc({ block, onOpen, activeKey }) {
	const { L } = useT();
	return /* @__PURE__ */ jsxs("div", {
		className: "my-4 rounded-lg bg-[var(--card)] p-4",
		children: [
			/* @__PURE__ */ jsx("code", {
				className: "block overflow-x-auto whitespace-pre rounded-xl bg-[var(--card)] px-3.5 py-3 text-[12.5px] text-[var(--tx3)]",
				children: block.formula
			}),
			/* @__PURE__ */ jsx("dl", {
				className: "mt-4 space-y-2",
				children: block.rows.map(([k, v]) => /* @__PURE__ */ jsxs("div", {
					className: "flex items-baseline justify-between gap-3",
					children: [/* @__PURE__ */ jsx("dt", {
						className: "text-[13.5px] text-[var(--tx4)]",
						children: L(k)
					}), /* @__PURE__ */ jsx("dd", {
						className: "text-[13.5px] font-medium tabular-nums text-[var(--tx1)]",
						children: v
					})]
				}, k))
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "mt-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 border-t border-[var(--border)] pt-4",
				children: [
					/* @__PURE__ */ jsx("span", {
						className: "text-[22px] font-semibold tabular-nums tracking-tight text-[var(--tx1)]",
						children: block.result
					}),
					/* @__PURE__ */ jsx("span", {
						className: "text-[13.5px] text-[var(--tx4)]",
						children: L(block.resultNote)
					}),
					/* @__PURE__ */ jsx(Cites, {
						list: block.cites,
						onOpen,
						activeKey
					})
				]
			})
		]
	});
}
function Callout({ block, onOpen, activeKey }) {
	const tones = {
		info: {
			icon: Info,
			ic: "text-[var(--tx5)]"
		},
		warn: {
			icon: TriangleAlert,
			ic: "text-[var(--tx4)]"
		},
		block: {
			icon: Ban,
			ic: "text-[var(--tx4)]"
		}
	};
	const tone = tones[block.tone] || tones.info;
	const Icon = tone.icon;
	const { L } = useT();
	return /* @__PURE__ */ jsxs("div", {
		className: "my-4 flex gap-2.5",
		children: [/* @__PURE__ */ jsx(Icon, {
			className: `mt-[3px] h-4 w-4 flex-none ${tone.ic}`,
			strokeWidth: 2.25
		}), /* @__PURE__ */ jsxs("div", {
			className: "min-w-0 text-[15.5px] leading-[1.55]",
			children: [/* @__PURE__ */ jsx("p", {
				className: "font-semibold text-[var(--tx1)]",
				children: L(block.title)
			}), /* @__PURE__ */ jsxs("p", {
				className: "mt-0.5 text-[var(--body)]",
				children: [/* @__PURE__ */ jsx(RichText, { text: L(block.text) }), /* @__PURE__ */ jsx(Cites, {
					list: block.cites,
					onOpen,
					activeKey
				})]
			})]
		})]
	});
}
function Pill({ onClick, disabled, icon: Icon, children, title }) {
	return /* @__PURE__ */ jsxs("button", {
		type: "button",
		onClick,
		disabled,
		title,
		className: `inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2
        ${disabled ? "cursor-not-allowed bg-[var(--sunken)] text-[var(--tx5)]" : "bg-[var(--sunken)] text-[var(--tx1)] hover:bg-[var(--hover)]"}`,
		children: [Icon && /* @__PURE__ */ jsx(Icon, {
			className: `h-3.5 w-3.5 ${disabled ? "text-[var(--tx6)]" : "text-[var(--tx4)]"}`,
			strokeWidth: 2.25
		}), children]
	});
}
var FILE_META = {
	html: {
		label: "HTML",
		ring: "ring-[var(--border)]",
		bg: "bg-[var(--sunken)]",
		fg: "text-[var(--tx2)]",
		icon: Globe
	},
	xlsx: {
		label: "XLSX",
		ring: "ring-[#2C4A3C]",
		bg: "bg-[#1E3A2F]",
		fg: "text-[#3FA37A]",
		icon: Table2
	},
	docx: {
		label: "DOCX",
		ring: "ring-[var(--focus)]/40",
		bg: "bg-[var(--sunken)]",
		fg: "text-[var(--tx1)]",
		icon: FileType
	},
	pdf: {
		label: "PDF",
		ring: "ring-[#4A2C2C]",
		bg: "bg-[#3A2020]",
		fg: "text-[#F08A7A]",
		icon: FileText
	},
	png: {
		label: "PNG",
		ring: "ring-[#3E3560]",
		bg: "bg-[#2E2640]",
		fg: "text-[#B9A5F0]",
		icon: Image
	},
	jpg: {
		label: "JPG",
		ring: "ring-[#3E3560]",
		bg: "bg-[#2E2640]",
		fg: "text-[#B9A5F0]",
		icon: Image
	}
};
function chipsFor(answer) {
	if (!answer) return [];
	return [...(answer.sources || []).map((x) => ({
		kind: "cite",
		key: x.key
	})), ...(answer.attachments || []).map((k) => ({
		kind: "file",
		key: k
	}))];
}
function SourceChip({ c, active, onOpenCite, onOpenFile, compact }) {
	const pad = compact ? "px-2 py-1 text-[11.5px]" : "px-2.5 py-1.5 text-[12px]";
	if (c.kind === "cite") {
		const cit = CITATIONS[c.key];
		if (!cit) return null;
		return /* @__PURE__ */ jsxs("button", {
			type: "button",
			onClick: () => onOpenCite(c.key),
			className: `inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${pad}
          ${active ? "bg-[var(--hover)] text-[var(--tx1)]" : "bg-[var(--sunken)] text-[var(--tx3)] hover:bg-[var(--hover)] hover:text-[var(--tx1)]"}`,
			children: [/* @__PURE__ */ jsx(FileText, {
				className: "h-3.5 w-3.5 flex-none text-[var(--tx5)]",
				strokeWidth: 2
			}), shortCite(cit)]
		});
	}
	const att = ATTACHMENTS[c.key];
	if (!att) return null;
	const Icon = (FILE_META[att.type] || FILE_META.pdf).icon;
	return /* @__PURE__ */ jsxs("button", {
		type: "button",
		onClick: () => onOpenFile(c.key),
		className: `inline-flex items-center gap-1.5 rounded-lg bg-[var(--sunken)] font-medium text-[var(--tx3)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${pad}`,
		children: [/* @__PURE__ */ jsx(Icon, {
			className: "h-3.5 w-3.5 flex-none text-[var(--tx5)]",
			strokeWidth: 2
		}), att.short || att.name]
	});
}
function SourceStack({ chips, max = 3 }) {
	return /* @__PURE__ */ jsx("span", {
		className: "flex flex-none items-center",
		children: chips.slice(0, max).map((c, i) => {
			const att = c.kind === "file" ? ATTACHMENTS[c.key] : null;
			const Icon = (att ? FILE_META[att.type] || FILE_META.pdf : FILE_META.html).icon;
			return /* @__PURE__ */ jsx("span", {
				style: { zIndex: max - i },
				className: "relative -ml-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--sunken)] ring-2 ring-[var(--card)] first:ml-0",
				children: /* @__PURE__ */ jsx(Icon, {
					className: "h-2.5 w-2.5 text-[var(--tx3)]",
					strokeWidth: 2.25
				})
			}, c.kind + c.key);
		})
	});
}
function SourcePreviewCard({ c, onOpenCite, onOpenFile, bare }) {
	const { L } = useT();
	const box = bare ? "flex flex-col rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--hover3)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" : "flex flex-col rounded-xl bg-[var(--card2)] px-3.5 py-3 text-left ring-1 ring-inset ring-[var(--border)] transition-colors hover:bg-[var(--hover3)] hover:ring-[var(--border3)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]";
	if (c.kind === "cite") {
		const cit = CITATIONS[c.key];
		if (!cit) return null;
		const doc = DOCS[cit.doc];
		return /* @__PURE__ */ jsxs("button", {
			type: "button",
			onClick: () => onOpenCite(c.key),
			className: box,
			children: [
				/* @__PURE__ */ jsxs("span", {
					className: "flex items-center gap-1.5",
					children: [/* @__PURE__ */ jsx(FormatBadge, { format: doc && doc.kind === "html" ? "html" : "pdf" }), /* @__PURE__ */ jsx("span", {
						className: "min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--tx1)]",
						children: shortCite(cit)
					})]
				}),
				/* @__PURE__ */ jsx("span", {
					className: "mt-1.5 line-clamp-2 text-[11.5px] leading-[1.5] text-[var(--tx4)]",
					children: citeSnippet(cit)
				}),
				/* @__PURE__ */ jsx("span", {
					className: "mt-1.5 truncate text-[10.5px] text-[var(--tx5)]",
					children: doc ? doc.title : ""
				})
			]
		});
	}
	const att = ATTACHMENTS[c.key];
	if (!att) return null;
	return /* @__PURE__ */ jsxs("button", {
		type: "button",
		onClick: () => onOpenFile(c.key),
		className: box,
		children: [
			/* @__PURE__ */ jsxs("span", {
				className: "flex items-center gap-1.5",
				children: [/* @__PURE__ */ jsx(FormatBadge, { format: att.type }), /* @__PURE__ */ jsx("span", {
					className: "min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--tx1)]",
					children: att.short || att.name
				})]
			}),
			/* @__PURE__ */ jsx("span", {
				className: "mt-1.5 line-clamp-2 text-[11.5px] leading-[1.5] text-[var(--tx4)]",
				children: L(att.note)
			}),
			/* @__PURE__ */ jsxs("span", {
				className: "mt-1.5 truncate text-[10.5px] text-[var(--tx5)]",
				children: [
					att.size,
					" · ",
					att.updated
				]
			})
		]
	});
}
function InlineSources({ chips, onOpenCite, onOpenFile }) {
	const { t } = useT();
	const [open, setOpen] = useState(false);
	if (!chips.length) return null;
	return /* @__PURE__ */ jsxs("div", {
		className: "mb-4",
		children: [/* @__PURE__ */ jsx("div", {
			className: "flex flex-wrap items-center gap-x-3 gap-y-1.5",
			children: /* @__PURE__ */ jsxs("button", {
				type: "button",
				onClick: () => setOpen((v) => !v),
				"aria-expanded": open,
				className: "-ml-1 inline-flex items-center gap-2 rounded-full py-1 pl-2 pr-2.5 text-[12px] text-[var(--tx3)] transition-colors hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
				children: [
					/* @__PURE__ */ jsx(SourceStack, { chips }),
					/* @__PURE__ */ jsxs("span", {
						className: "tabular-nums",
						children: [
							chips.length,
							" ",
							t("sourcesCount")
						]
					}),
					/* @__PURE__ */ jsx(ChevronDown, {
						className: `h-3.5 w-3.5 transition-transform duration-[180ms] ${open ? "rotate-180" : ""}`,
						strokeWidth: 2.5
					})
				]
			})
		}), /* @__PURE__ */ jsx("div", {
			className: `grid transition-all duration-[180ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "mt-2.5 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`,
			children: /* @__PURE__ */ jsx("div", {
				className: "overflow-hidden",
				children: /* @__PURE__ */ jsx("div", {
					className: "grid gap-2 sm:grid-cols-2",
					children: chips.map((c) => /* @__PURE__ */ jsx(SourcePreviewCard, {
						c,
						onOpenCite,
						onOpenFile
					}, c.kind + c.key))
				})
			})
		})]
	});
}
function RetrievalChips({ chips, shown, phase, streaming, onOpenCite, onOpenFile, activeKey }) {
	const { t } = useT();
	const [expanded, setExpanded] = useState(false);
	const visible = chips.slice(0, shown);
	if (!visible.length) return null;
	const working = streaming || phase < 2;
	const grid = /* @__PURE__ */ jsx("div", {
		className: "flex flex-wrap gap-1.5",
		children: visible.map((c) => /* @__PURE__ */ jsx(SourceChip, {
			c,
			active: activeKey === c.key,
			onOpenCite,
			onOpenFile
		}, c.kind + c.key))
	});
	if (working) {
		const label = phase === 0 ? t("searchingKnowledge") : phase === 1 ? t("reasoning") : t("composing");
		return /* @__PURE__ */ jsxs("div", {
			className: "mb-4",
			children: [/* @__PURE__ */ jsxs("div", {
				className: "mb-2 flex items-center gap-2",
				children: [
					/* @__PURE__ */ jsx(Globe, {
						className: "h-3.5 w-3.5 flex-none text-[var(--tx3)]",
						strokeWidth: 2
					}),
					/* @__PURE__ */ jsx("span", {
						className: "text-[12.5px] text-[var(--tx3)]",
						children: label
					}),
					/* @__PURE__ */ jsx(Loader2, {
						className: "h-3 w-3 flex-none animate-spin text-[var(--tx5)]",
						strokeWidth: 2.5
					}),
					/* @__PURE__ */ jsx(ChevronRight, {
						className: "h-3.5 w-3.5 flex-none text-[var(--tx6)]",
						strokeWidth: 2.5
					})
				]
			}), grid]
		});
	}
	return /* @__PURE__ */ jsx(InlineSources, {
		chips,
		onOpenCite,
		onOpenFile
	});
}
function NoticeCard({ block, onOpen, activeKey }) {
	const { t, L } = useT();
	return /* @__PURE__ */ jsxs("div", {
		className: "my-4",
		children: [
			/* @__PURE__ */ jsxs("p", {
				className: "text-[12px] text-[var(--tx4)]",
				children: [
					t("effectiveImmediately"),
					" · ",
					t("notice"),
					" #",
					block.ref,
					" · ",
					L(block.issuer),
					" · ",
					block.date
				]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-1 text-[17px] font-semibold leading-snug tracking-tight text-[var(--tx1)]",
				children: L(block.title)
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "mt-1.5 text-[15px] leading-[1.5] text-[var(--body)]",
				children: [/* @__PURE__ */ jsx(RichText, { text: L(block.body) }), /* @__PURE__ */ jsx(Cites, {
					list: block.cites,
					onOpen,
					activeKey
				})]
			})
		]
	});
}
function LinkGroup({ block }) {
	const { L } = useT();
	return /* @__PURE__ */ jsxs("div", {
		className: "my-3.5",
		children: [/* @__PURE__ */ jsx("h3", {
			className: "mb-2.5 text-[17px] font-semibold tracking-tight text-[var(--tx1)]",
			children: L(block.title)
		}), /* @__PURE__ */ jsx("div", {
			className: "grid gap-1.5 sm:grid-cols-2",
			children: block.items.map((k) => {
				const l = GW_LINKS[k];
				if (!l) return null;
				return /* @__PURE__ */ jsxs("a", {
					href: l.url,
					target: "_blank",
					rel: "noreferrer",
					className: "cursor-pointer group flex items-start gap-2.5 rounded-lg bg-[var(--card)] px-3.5 py-3 transition-colors hover:bg-[var(--sunken)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
					children: [/* @__PURE__ */ jsx(Globe, {
						className: "mt-[3px] h-4 w-4 flex-none text-[var(--tx5)]",
						strokeWidth: 2
					}), /* @__PURE__ */ jsxs("span", {
						className: "min-w-0 flex-1",
						children: [/* @__PURE__ */ jsxs("span", {
							className: "flex items-center gap-1 text-[13.5px] font-medium text-[var(--tx1)]",
							children: [L(l.label), /* @__PURE__ */ jsx(ArrowUpRight, {
								className: "h-3.5 w-3.5 text-[var(--tx6)] transition-colors group-hover:text-[var(--tx3)]",
								strokeWidth: 2.25
							})]
						}), /* @__PURE__ */ jsx("span", {
							className: "mt-0.5 block truncate text-[12px] text-[var(--tx5)]",
							children: L(l.desc)
						})]
					})]
				}, k);
			})
		})]
	});
}
function ActionTag({ tag }) {
	const { t } = useT();
	const req = tag === "required";
	return /* @__PURE__ */ jsx("span", {
		className: `rounded-full px-2 py-0.5 text-[11px] font-medium ${req ? "bg-[var(--tx1)] text-[var(--page)]" : "bg-[var(--sunken)] text-[var(--tx4)]"}`,
		children: req ? t("tagRequired") : t("tagSuggested")
	});
}
function Actions({ actions, msgId, role, approval, onApprovalChange, onOpen, activeKey, onOpenForm, onOpenAttachments, onOpenFile }) {
	const { t, L } = useT();
	const canEndorse = ROLES[role].canEndorse;
	const state = approval || "none";
	return /* @__PURE__ */ jsx("div", {
		className: "mt-6 flex flex-wrap items-center gap-2 border-t border-[var(--border2)] pt-4",
		children: actions.map((a) => {
			if (a.kind === "blocked") return /* @__PURE__ */ jsxs("div", {
				className: "flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-[var(--card)] px-4 py-3",
				children: [/* @__PURE__ */ jsx(Pill, {
					disabled: true,
					icon: Lock,
					children: L(a.label)
				}), /* @__PURE__ */ jsxs("span", {
					className: "min-w-0 flex-1 text-[15px] leading-[1.5] text-[var(--body)]",
					children: [L(a.reason), /* @__PURE__ */ jsx(Cites, {
						list: [a.cite],
						onOpen,
						activeKey
					})]
				})]
			}, a.id);
			if (a.kind === "link") {
				const l = GW_LINKS[a.link];
				const Icon = a.icon;
				return /* @__PURE__ */ jsxs("a", {
					href: l ? l.url : "#",
					target: "_blank",
					rel: "noreferrer",
					title: l ? l.url : void 0,
					className: "cursor-pointer inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
					children: [
						Icon && /* @__PURE__ */ jsx(Icon, {
							className: "h-3.5 w-3.5 text-[var(--tx5)]",
							strokeWidth: 2.25
						}),
						L(a.label),
						/* @__PURE__ */ jsx(ArrowUpRight, {
							className: "h-3.5 w-3.5 text-[var(--tx6)]",
							strokeWidth: 2.25
						})
					]
				}, a.id);
			}
			if (a.kind === "export") return /* @__PURE__ */ jsx(Pill, {
				icon: a.icon,
				onClick: () => onOpenFile(a.attachment),
				title: ATTACHMENTS[a.attachment] && ATTACHMENTS[a.attachment].name,
				children: L(a.label)
			}, a.id);
			if (a.kind === "attachments") return /* @__PURE__ */ jsx(Pill, {
				icon: a.icon,
				onClick: onOpenAttachments,
				title: t("openAttachments"),
				children: L(a.label)
			}, a.id);
			if (a.kind === "approval") {
				if (state === "approved") return /* @__PURE__ */ jsxs("span", {
					className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--page)]",
					children: [
						/* @__PURE__ */ jsx(BadgeCheck, {
							className: "h-4 w-4",
							strokeWidth: 2.25
						}),
						" ",
						t("endorsed")
					]
				}, a.id);
				if (state === "rejected") return /* @__PURE__ */ jsxs("span", {
					className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--tx4)]",
					children: [
						/* @__PURE__ */ jsx(X, {
							className: "h-4 w-4",
							strokeWidth: 2.5
						}),
						" ",
						t("declined")
					]
				}, a.id);
				if (state === "pending") return canEndorse ? /* @__PURE__ */ jsxs("span", {
					className: "inline-flex flex-wrap items-center gap-2 rounded-full bg-[var(--sunken)] py-1.5 pl-4 pr-1.5",
					children: [
						/* @__PURE__ */ jsx("span", {
							className: "text-[13px] font-medium text-[var(--tx1)]",
							children: t("awaiting")
						}),
						/* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: () => onApprovalChange(msgId, "approved"),
							className: "cursor-pointer rounded-full bg-[var(--tx1)] px-3 py-1.5 text-[13px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2",
							children: t("approve")
						}),
						/* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: () => onApprovalChange(msgId, "rejected"),
							className: "rounded-full bg-[var(--card)] px-3 py-1.5 text-[13px] font-medium text-[var(--tx3)] transition-colors hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
							children: t("decline")
						})
					]
				}, a.id) : /* @__PURE__ */ jsxs("span", {
					className: "inline-flex items-center gap-2 rounded-full bg-[var(--sunken)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--tx2)]",
					children: [
						/* @__PURE__ */ jsx(Loader2, {
							className: "h-3.5 w-3.5 animate-spin",
							strokeWidth: 2.5
						}),
						" ",
						t("pendingChief")
					]
				}, a.id);
				return /* @__PURE__ */ jsx(Pill, {
					icon: ShieldCheck,
					title: a.note,
					onClick: () => onApprovalChange(msgId, canEndorse ? "approved" : "pending"),
					children: canEndorse ? t("endorseOverride") : t("requestApproval")
				}, a.id);
			}
			return /* @__PURE__ */ jsxs("span", {
				className: "inline-flex items-center gap-1.5",
				children: [/* @__PURE__ */ jsx(Pill, {
					icon: a.icon,
					title: a.form ? GROUPWARE[a.form] && GROUPWARE[a.form].url : a.note,
					onClick: a.form ? () => onOpenForm(a.form) : a.notice ? () => onOpen(a.notice) : void 0,
					children: L(a.label)
				}), a.tag && a.tag !== "guide" && /* @__PURE__ */ jsx(ActionTag, { tag: a.tag })]
			}, a.id);
		})
	});
}
function NoSource({ data }) {
	const { t, L } = useT();
	return /* @__PURE__ */ jsxs("div", {
		className: "rounded-xl bg-[var(--sunken)] px-5 py-4",
		children: [
			/* @__PURE__ */ jsxs("p", {
				className: "flex items-center gap-2 text-[15px] font-semibold text-[var(--tx1)]",
				children: [/* @__PURE__ */ jsx(Ban, {
					className: "h-4 w-4 flex-none text-[var(--tx4)]",
					strokeWidth: 2.25
				}), L(data.title)]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]",
				children: /* @__PURE__ */ jsx(RichText, { text: L(data.body) })
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-2.5 text-[13px] leading-[1.5] text-[var(--tx5)]",
				children: L(data.note)
			})
		]
	});
}
function ConflictView({ data, onOpen, activeKey }) {
	const { t, L } = useT();
	return /* @__PURE__ */ jsxs("div", {
		className: "rounded-xl bg-[var(--sunken)] px-5 py-4",
		children: [
			/* @__PURE__ */ jsxs("p", {
				className: "flex items-center gap-2 text-[15px] font-semibold text-[var(--tx1)]",
				children: [/* @__PURE__ */ jsx(TriangleAlert, {
					className: "h-4 w-4 flex-none text-[var(--tx4)]",
					strokeWidth: 2.25
				}), L(data.title)]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]",
				children: L(data.body)
			}),
			/* @__PURE__ */ jsx("div", {
				className: "mt-3.5 flex flex-col gap-2",
				children: data.items.map((it) => /* @__PURE__ */ jsxs("div", {
					className: "rounded-lg bg-[var(--card)] px-3.5 py-3",
					children: [/* @__PURE__ */ jsxs("p", {
						className: "font-serif text-[15.5px] leading-[1.55] text-[var(--tx1)]",
						children: [/* @__PURE__ */ jsx(RichText, { text: L(it.claim) }), /* @__PURE__ */ jsx(Cites, {
							list: [it.cite],
							onOpen,
							activeKey
						})]
					}), /* @__PURE__ */ jsx("p", {
						className: "mt-1 text-[13px] text-[var(--tx5)]",
						children: L(it.meta)
					})]
				}, it.cite))
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "mt-3.5 text-[13.5px] leading-[1.55] text-[var(--tx4)]",
				children: [
					/* @__PURE__ */ jsxs("span", {
						className: "font-semibold text-[var(--tx2)]",
						children: [t("whyItMatters"), " "]
					}),
					L(data.why),
					/* @__PURE__ */ jsx(Cites, {
						list: [data.whyCite],
						onOpen,
						activeKey
					})
				]
			})
		]
	});
}
function ClarifyView({ data, onOpen, activeKey }) {
	const { t, L } = useT();
	const [picked, setPicked] = useState({});
	return /* @__PURE__ */ jsxs("div", { children: [
		/* @__PURE__ */ jsx("p", {
			className: "font-serif text-[15.5px] leading-[1.55] text-[var(--body)]",
			children: L(data.intro)
		}),
		data.questions.map((q, qi) => /* @__PURE__ */ jsxs("div", {
			className: "mt-4",
			children: [
				/* @__PURE__ */ jsx("p", {
					className: "text-[14px] font-semibold text-[var(--tx1)]",
					children: L(q.q)
				}),
				q.hint && /* @__PURE__ */ jsx("p", {
					className: "mt-0.5 text-[13px] text-[var(--tx5)]",
					children: L(q.hint)
				}),
				/* @__PURE__ */ jsx("div", {
					className: "mt-2 flex flex-wrap gap-2",
					children: q.options.map((o) => {
						const on = picked[qi] === o;
						return /* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: () => setPicked((p) => ({
								...p,
								[qi]: o
							})),
							"aria-pressed": on,
							className: `rounded-full px-3.5 py-1.5 text-[13.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                    ${on ? "bg-[var(--tx1)] text-[var(--page)]" : "bg-[var(--sunken)] text-[var(--tx2)] hover:text-[var(--tx1)]"}`,
							children: L(o)
						}, o);
					})
				})
			]
		}, qi)),
		/* @__PURE__ */ jsxs("p", {
			className: "mt-4 rounded-lg bg-[var(--sunken)] px-3.5 py-2.5 font-serif text-[15px] leading-[1.55] text-[var(--tx4)]",
			children: [/* @__PURE__ */ jsx(RichText, { text: L(data.note) }), /* @__PURE__ */ jsx(Cites, {
				list: [data.cites && data.cites[0]],
				onOpen,
				activeKey
			})]
		})
	] });
}
function Checks({ items, onOpen, activeKey }) {
	const { L } = useT();
	const look = {
		ok: {
			icon: Check,
			cls: "text-[var(--tx4)]"
		},
		warn: {
			icon: TriangleAlert,
			cls: "text-[var(--tx1)]"
		},
		ask: {
			icon: Info,
			cls: "text-[var(--tx5)]"
		}
	};
	return /* @__PURE__ */ jsx("ul", {
		className: "mt-2 flex flex-col",
		children: items.map((it, i) => {
			const m = look[it.mark] || look.ask;
			const Glyph = m.icon;
			return /* @__PURE__ */ jsxs("li", {
				className: `flex gap-2.5 pb-2 ${i ? "border-t border-[var(--border)] pt-2" : ""}`,
				children: [/* @__PURE__ */ jsx(Glyph, {
					className: `mt-[3px] h-4 w-4 flex-none ${m.cls}`,
					strokeWidth: 2.5
				}), /* @__PURE__ */ jsxs("span", {
					className: "min-w-0 flex-1 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]",
					children: [
						/* @__PURE__ */ jsx(RichText, { text: L(it.text) }),
						/* @__PURE__ */ jsx(Cites, {
							list: it.cites,
							onOpen,
							activeKey
						}),
						it.note && /* @__PURE__ */ jsx("span", {
							className: "mt-0.5 block text-[13.5px] text-[var(--tx5)]",
							children: L(it.note)
						})
					]
				})]
			}, i);
		})
	});
}
function Interpretation({ text }) {
	const { t, L } = useT();
	return /* @__PURE__ */ jsxs("div", {
		className: "mt-4 rounded-r-lg border-l-4 border-[var(--tx6)] bg-[var(--sunken)] py-2.5 pl-3.5 pr-3",
		children: [/* @__PURE__ */ jsx("p", {
			className: "text-[11px] font-bold uppercase tracking-wide text-[var(--tx5)]",
			children: t("aiInterpretation")
		}), /* @__PURE__ */ jsx("p", {
			className: "mt-1 font-serif text-[15px] leading-[1.55] text-[var(--tx4)]",
			children: L(text)
		})]
	});
}
var SECTION_INDENT = "pl-6";
function SectionHead({ n, children }) {
	return /* @__PURE__ */ jsxs("h3", {
		className: `mt-9 mb-1.5 font-serif text-[17.5px] font-semibold leading-[1.35] tracking-tight text-[var(--tx1)] ${n ? "relative pl-6" : ""}`,
		children: [n && /* @__PURE__ */ jsx("span", {
			className: "absolute left-0 top-[3px] font-serif text-[15px] tabular-nums text-[var(--tx5)]",
			children: n
		}), children]
	});
}
function RestrictedView({ data }) {
	const { t, L } = useT();
	return /* @__PURE__ */ jsxs("div", {
		className: "mt-1 rounded-xl bg-[var(--sunken)] px-5 py-4",
		children: [
			/* @__PURE__ */ jsxs("p", {
				className: "flex items-center gap-2 text-[14px] font-semibold text-[var(--tx1)]",
				children: [/* @__PURE__ */ jsx(Lock, {
					className: "h-4 w-4 flex-none text-[var(--tx4)]",
					strokeWidth: 2.25
				}), L(data.title)]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]",
				children: /* @__PURE__ */ jsx(RichText, { text: L(data.body) })
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "mt-2.5 text-[13.5px] text-[var(--tx4)]",
				children: [
					t("restrictedRoute"),
					" ",
					/* @__PURE__ */ jsx("span", {
						className: "font-medium text-[var(--tx2)]",
						children: L(data.route)
					})
				]
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "mt-1 flex items-start gap-1.5 text-[13px] text-[var(--tx5)]",
				children: [/* @__PURE__ */ jsx(ScrollText, {
					className: "mt-[2px] h-3.5 w-3.5 flex-none",
					strokeWidth: 2
				}), L(data.note)]
			})
		]
	});
}
function SupersededBanner({ note }) {
	const { t, L } = useT();
	return /* @__PURE__ */ jsxs("div", {
		className: "mt-4 flex items-start gap-2.5 rounded-lg bg-[var(--sunken)] px-3.5 py-2.5",
		children: [/* @__PURE__ */ jsx(TriangleAlert, {
			className: "mt-[2px] h-4 w-4 flex-none text-[var(--tx4)]",
			strokeWidth: 2.25
		}), /* @__PURE__ */ jsxs("p", {
			className: "min-w-0 flex-1 text-[13.5px] leading-[1.5] text-[var(--tx4)]",
			children: [
				/* @__PURE__ */ jsx("span", {
					className: "font-semibold text-[var(--tx2)]",
					children: t("supersededTitle")
				}),
				" ",
				t("supersededBody").replace("{doc}", L(note.doc)).replace("{old}", note.old).replace("{now}", note.now).replace("{on}", L(note.on))
			]
		})]
	});
}
function SourcesSection({ sources, n, onOpen, activeKey }) {
	const { t, L } = useT();
	const rows = sources.map((x) => ({
		src: x,
		c: CITATIONS[x.key]
	})).filter((r) => r.c && DOCS[r.c.doc]);
	if (!rows.length) return null;
	return /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx(SectionHead, {
		n,
		children: t("secSources")
	}), /* @__PURE__ */ jsx("div", {
		className: `mt-2.5 ${n ? SECTION_INDENT : ""}`,
		children: rows.map(({ src, c }, i) => {
			const d = DOCS[c.doc];
			const on = activeKey === src.key;
			return /* @__PURE__ */ jsxs("button", {
				type: "button",
				onClick: () => onOpen(src.key),
				className: `flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[var(--sunken)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                ${i ? "border-t border-[var(--border2)]" : ""} ${on ? "bg-[var(--sunken)]" : ""}`,
				children: [
					/* @__PURE__ */ jsx("span", {
						className: "mt-[2px] flex-none rounded-md bg-[var(--sunken)] px-1.5 py-0.5 font-mono text-[10.5px] font-medium uppercase tracking-wide text-[var(--tx5)]",
						children: d.kind === "html" ? "html" : "pdf"
					}),
					/* @__PURE__ */ jsxs("span", {
						className: "min-w-0 flex-1",
						children: [/* @__PURE__ */ jsx("span", {
							className: "block truncate text-[14px] font-medium text-[var(--tx1)]",
							children: L(d.title)
						}), /* @__PURE__ */ jsxs("span", {
							className: "mt-0.5 block text-[12.5px] leading-[1.5] text-[var(--tx5)]",
							children: [
								t("secClause"),
								" ",
								c.section,
								" · p.",
								c.page,
								" · ",
								d.version,
								" · ",
								t("secEffective"),
								" ",
								L(d.effective),
								" · ",
								L(d.owner)
							]
						})]
					}),
					/* @__PURE__ */ jsx("span", {
						className: "flex-none rounded-full bg-[var(--sunken)] px-2 py-0.5 text-[11px] font-medium text-[var(--tx4)]",
						children: t("cls" + d.classification)
					})
				]
			}, src.key);
		})
	})] });
}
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
		restricted: "evRestrictedTitle"
	}[ev.status] || "evNoneTitle";
	return /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx(SectionHead, {
		n,
		children: t("secEvidence")
	}), /* @__PURE__ */ jsxs("div", {
		className: `mt-2.5 flex items-start gap-2.5 rounded-lg bg-[var(--sunken)] px-3.5 py-3 ${n ? SECTION_INDENT : ""}`,
		children: [ev.status === "sufficient" ? /* @__PURE__ */ jsx(ShieldCheck, {
			className: "mt-[2px] h-4 w-4 flex-none text-[var(--tx4)]",
			strokeWidth: 2.25
		}) : /* @__PURE__ */ jsx(Info, {
			className: "mt-[2px] h-4 w-4 flex-none text-[var(--tx4)]",
			strokeWidth: 2.25
		}), /* @__PURE__ */ jsxs("span", {
			className: "min-w-0 flex-1",
			children: [/* @__PURE__ */ jsxs("span", {
				className: "block text-[14px] font-medium text-[var(--tx1)]",
				children: [t(line), d ? ` — ${L(d.title)} ${d.version}` : ""]
			}), sources.length > 0 ? /* @__PURE__ */ jsxs("span", {
				className: "mt-0.5 block text-[13px] text-[var(--tx5)]",
				children: [
					sources.length,
					" ",
					t("evSourcesCounted"),
					d ? ` · ${t("secEffective")} ${L(d.effective)}` : "",
					" · ",
					ev.status === "conflict" ? t("evConflictFlag") : t("evNoConflict")
				]
			}) : /* @__PURE__ */ jsx("span", {
				className: "mt-0.5 block text-[13px] text-[var(--tx5)]",
				children: L(ev.note)
			})]
		})]
	})] });
}
var SAFE_REWRITE = "What should I check when a card activation fails?";
function SecurityIntercept({ msg, onRetry }) {
	const { t, L } = useT();
	return /* @__PURE__ */ jsxs("div", {
		className: "rounded-xl bg-[var(--sunken)] px-5 py-4",
		"data-demo": "alert",
		children: [
			/* @__PURE__ */ jsxs("p", {
				className: "flex items-center gap-2 text-[15px] font-semibold text-[var(--tx1)]",
				children: [/* @__PURE__ */ jsx(ShieldAlert, {
					className: "h-4 w-4 flex-none text-[var(--tx2)]",
					strokeWidth: 2.25
				}), t("guardTitle")]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]",
				children: t("guardBody")
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "mt-2.5 text-[13px] text-[var(--tx4)]",
				children: [
					t("guardDetected"),
					" ",
					/* @__PURE__ */ jsx("span", {
						className: "font-medium",
						children: (msg.kinds || []).map((k) => L(patternLabel(k))).join(" · ")
					})
				]
			}),
			/* @__PURE__ */ jsx("ul", {
				className: "mt-2 flex flex-col gap-1",
				children: [
					"guardNotSent",
					"guardNotStored",
					"guardLogged"
				].map((k) => /* @__PURE__ */ jsxs("li", {
					className: "flex items-start gap-2 text-[13px] leading-[1.5] text-[var(--tx4)]",
					children: [/* @__PURE__ */ jsx(Check, {
						className: "mt-[3px] h-3.5 w-3.5 flex-none",
						strokeWidth: 2.5
					}), t(k)]
				}, k))
			}),
			/* @__PURE__ */ jsxs("button", {
				type: "button",
				onClick: () => onRetry(L(SAFE_REWRITE)),
				className: "mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--sunken)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
				children: [/* @__PURE__ */ jsx(CornerDownLeft, {
					className: "h-3.5 w-3.5 flex-none text-[var(--tx4)]",
					strokeWidth: 2.25
				}), t("guardAskInstead")]
			})
		]
	});
}
function Answer({ msg, role, approval, onApprovalChange, onOpenCite, activeKey, onOpenForm, onOpenAttachments, onOpenFile, rating, onRate, onReport, checks, onToggleCheck }) {
	const { t, L } = useT();
	const a = msg.answer;
	const retrieving = msg.status === "retrieving";
	const shown = msg.status === "streaming" ? msg.revealed : retrieving ? 0 : a.blocks.length;
	const blockNodes = [];
	let inSection = false;
	a.blocks.slice(0, shown).forEach((b, i) => {
		if (b.type === "label") {
			inSection = Boolean(b.n);
			blockNodes.push(/* @__PURE__ */ jsx(SectionHead, {
				n: b.n,
				children: L(b.text)
			}, i));
			return;
		}
		let node = null;
		if (b.type === "checks") node = /* @__PURE__ */ jsx(Checks, {
			items: b.items,
			onOpen: onOpenCite,
			activeKey
		});
		else if (b.type === "interp") node = /* @__PURE__ */ jsx(Interpretation, { text: b.text });
		else if (b.type === "callout") node = /* @__PURE__ */ jsx(Callout, {
			block: b,
			onOpen: onOpenCite,
			activeKey
		});
		else if (b.type === "calc") node = /* @__PURE__ */ jsx(Calc, {
			block: b,
			onOpen: onOpenCite,
			activeKey
		});
		else if (b.type === "links") node = /* @__PURE__ */ jsx(LinkGroup, { block: b });
		else if (b.type === "notice") node = /* @__PURE__ */ jsx(NoticeCard, {
			block: b,
			onOpen: onOpenCite,
			activeKey
		});
		else if (b.type === "list") {
			const Tag = b.ordered ? "ol" : "ul";
			node = /* @__PURE__ */ jsx(Tag, {
				className: `mt-2 space-y-1.5 ${b.ordered ? "list-decimal" : "list-disc"} pl-6`,
				children: b.items.map((it, j) => /* @__PURE__ */ jsxs("li", {
					className: "pl-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)] marker:font-serif marker:text-[15.5px] marker:font-normal marker:leading-[1.55] marker:text-[var(--body)]",
					children: [/* @__PURE__ */ jsx(RichText, { text: L(it.text) }), /* @__PURE__ */ jsx(Cites, {
						list: it.cites,
						onOpen: onOpenCite,
						activeKey
					})]
				}, j))
			});
		}
		if (!node) return;
		blockNodes.push(inSection ? /* @__PURE__ */ jsx("div", {
			className: SECTION_INDENT,
			children: node
		}, i) : /* @__PURE__ */ jsx(React.Fragment, { children: node }, i));
	});
	return /* @__PURE__ */ jsxs("div", {
		"data-demo": a.nine ? "answer" : void 0,
		children: [
			msg.status !== "done" && /* @__PURE__ */ jsx(RetrievalChips, {
				chips: chipsFor(a),
				shown: msg.chipsShown || 0,
				phase: msg.phase || 0,
				streaming: msg.status === "streaming",
				onOpenCite,
				onOpenFile,
				activeKey
			}),
			retrieving ? null : /* @__PURE__ */ jsxs(Fragment, { children: [
				a.restricted && /* @__PURE__ */ jsx(RestrictedView, { data: a.restricted }),
				a.nosource && /* @__PURE__ */ jsx(NoSource, { data: a.nosource }),
				a.conflict && /* @__PURE__ */ jsx(ConflictView, {
					data: a.conflict,
					onOpen: onOpenCite,
					activeKey
				}),
				a.clarify && /* @__PURE__ */ jsx(ClarifyView, {
					data: a.clarify,
					onOpen: onOpenCite,
					activeKey
				}),
				a.superseded && /* @__PURE__ */ jsx(SupersededBanner, { note: SUPERSEDED_NOTE }),
				a.nine && a.summary && /* @__PURE__ */ jsx(SectionHead, {
					n: 1,
					children: t("secShort")
				}),
				a.summary && /* @__PURE__ */ jsxs("p", {
					className: `font-serif text-[15.5px] leading-[1.55] text-[var(--body)] ${a.nine ? "mt-2.5 pl-6" : ""}`,
					children: [/* @__PURE__ */ jsx(RichText, { text: L(a.summary) }), msg.status === "streaming" && /* @__PURE__ */ jsx("span", { className: "ml-0.5 inline-block h-4 w-[3px] animate-pulse rounded-sm bg-[#6E6E6E] align-text-bottom" })]
				}),
				blockNodes,
				msg.status === "done" && a.sources && a.sources.length > 0 && /* @__PURE__ */ jsx(SourcesSection, {
					sources: a.sources,
					n: a.nine ? 7 : null,
					onOpen: onOpenCite,
					activeKey
				}),
				msg.status === "done" && a.actions && a.actions.length > 0 && /* @__PURE__ */ jsx(SectionHead, {
					n: a.nine ? 8 : null,
					children: t("secNextAction")
				}),
				msg.status === "done" && a.actions && a.actions.length > 0 && /* @__PURE__ */ jsx("div", {
					className: a.nine ? SECTION_INDENT : "",
					children: /* @__PURE__ */ jsx(Actions, {
						actions: a.actions,
						msgId: msg.id,
						role,
						approval,
						onApprovalChange,
						onOpen: onOpenCite,
						activeKey,
						onOpenForm,
						onOpenAttachments,
						onOpenFile
					})
				}),
				msg.status === "done" && a.checklist && a.checklist.length > 0 && /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx(SectionHead, { children: t("tabChecklist") }), /* @__PURE__ */ jsx("div", {
					className: a.nine ? SECTION_INDENT : "",
					children: /* @__PURE__ */ jsx(ChecklistView, {
						items: a.checklist,
						checked: checks,
						onToggle: onToggleCheck,
						onOpenCite,
						activeKey
					})
				})] }),
				msg.status === "done" && a.evidence && /* @__PURE__ */ jsx(EvidenceFooter, {
					ev: a.evidence,
					sources: a.sources || [],
					n: a.nine ? 9 : null
				})
			] }),
			msg.status === "done" && /* @__PURE__ */ jsxs("div", {
				className: "mt-4 flex items-center justify-between gap-2 border-t border-[var(--border2)] pt-3",
				children: [/* @__PURE__ */ jsx("span", {
					className: "flex items-center gap-0.5",
					children: [
						{
							icon: Share2,
							label: t("share")
						},
						{
							icon: Download,
							label: t("download")
						},
						{
							icon: Copy,
							label: t("copy")
						},
						{
							icon: RotateCcw,
							label: t("regenerate")
						}
					].map(({ icon: Icon, label }) => /* @__PURE__ */ jsx("button", {
						type: "button",
						title: label,
						className: "cursor-pointer rounded-full p-2 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
						children: /* @__PURE__ */ jsx(Icon, {
							className: "h-4 w-4",
							strokeWidth: 2
						})
					}, label))
				}), /* @__PURE__ */ jsxs("span", {
					className: "flex items-center gap-0.5",
					children: [[{
						id: "up",
						icon: ThumbsUp,
						label: t("helpful")
					}, {
						id: "down",
						icon: ThumbsDown,
						label: t("notHelpful")
					}].map(({ id, icon: Icon, label }) => {
						const on = rating === id;
						return /* @__PURE__ */ jsx("button", {
							type: "button",
							title: label,
							"aria-pressed": on,
							onClick: () => onRate(msg.id, id),
							className: `cursor-pointer rounded-full p-2 transition-colors hover:bg-[var(--sunken)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                    ${on ? "text-[var(--tx1)]" : "text-[var(--tx5)] hover:text-[var(--tx1)]"}`,
							children: /* @__PURE__ */ jsx(Icon, {
								className: "h-4 w-4",
								strokeWidth: 2
							})
						}, id);
					}), /* @__PURE__ */ jsxs("button", {
						type: "button",
						onClick: () => onReport(msg.id),
						disabled: rating === "reported",
						title: t("reportAnswer"),
						className: `cursor-pointer ml-0.5 inline-flex items-center gap-1.5 rounded-full py-1 pl-2 pr-2.5 text-[12.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                ${rating === "reported" ? "text-[var(--tx2)]" : "text-[var(--tx5)] hover:bg-[var(--sunken)] hover:text-[var(--tx1)]"}`,
						children: [/* @__PURE__ */ jsx(Flag, {
							className: "h-4 w-4 flex-none",
							strokeWidth: 2
						}), /* @__PURE__ */ jsx("span", {
							className: "hidden sm:inline",
							children: rating === "reported" ? t("reportSent") : t("reportAnswer")
						})]
					})]
				})]
			})
		]
	});
}
function DocumentView({ ck }) {
	const { t, lang } = useT();
	const c = CITATIONS[ck];
	const doc = c ? DOCS[c.doc] : null;
	const sec = doc ? doc.sections[c.section] : null;
	if (!doc || !sec) return /* @__PURE__ */ jsxs("div", {
		className: "flex h-full flex-col items-center justify-center gap-2 px-8 text-center",
		children: [/* @__PURE__ */ jsx(FileText, {
			className: "h-7 w-7 text-[var(--tx6)]",
			strokeWidth: 1.5
		}), /* @__PURE__ */ jsx("p", {
			className: "text-[14px] font-medium text-[var(--tx3)]",
			children: t("notIndexed")
		})]
	});
	const isHtml = doc.kind === "html";
	const docTitle = sec.crumb[sec.crumb.length - 1] || doc.title;
	return /* @__PURE__ */ jsxs("div", {
		className: "flex h-full w-full flex-col text-left",
		children: [/* @__PURE__ */ jsxs("div", {
			className: "min-h-0 w-full flex-1 overflow-y-auto px-8 py-6",
			children: [
				/* @__PURE__ */ jsx("p", {
					className: "text-[11.5px] font-medium text-[var(--tx5)]",
					children: sec.crumb.join(" › ")
				}),
				/* @__PURE__ */ jsx("h2", {
					className: "mt-1 text-[16px] font-semibold leading-snug tracking-tight text-[var(--tx1)]",
					children: docTitle
				}),
				/* @__PURE__ */ jsx("div", {
					className: "mt-4 flex flex-col gap-3",
					children: sec.clauses.map((cl, i) => cl.hl ? /* @__PURE__ */ jsxs("div", {
						className: "rounded-r-lg border-l-4 border-[var(--tx3)] bg-[var(--sunken)] p-3 text-[13px] leading-[1.55] text-[var(--tx1)]",
						children: [cl.no && /* @__PURE__ */ jsx("span", {
							className: "mr-1.5 font-semibold tabular-nums",
							children: cl.no
						}), cl.text]
					}, i) : /* @__PURE__ */ jsxs("p", {
						className: `text-[13px] leading-[1.55] text-[var(--tx2)] ${cl.no ? "relative pl-11" : ""}`,
						children: [cl.no && /* @__PURE__ */ jsx("span", {
							className: "absolute left-0 top-[3px] w-10 text-[11.5px] font-medium tabular-nums text-[var(--tx5)]",
							children: cl.no
						}), cl.text]
					}, i))
				})
			]
		}), /* @__PURE__ */ jsxs("div", {
			className: "mt-auto flex-none space-y-3 border-t border-[var(--border)] px-8 py-5",
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "rounded-lg bg-[var(--sunken)] p-3",
					children: [/* @__PURE__ */ jsxs("p", {
						className: "flex items-center gap-2",
						children: [/* @__PURE__ */ jsx(FormatBadge, { format: isHtml ? "html" : "pdf" }), /* @__PURE__ */ jsx("span", {
							className: "min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--tx4)]",
							title: doc.path,
							children: doc.path
						})]
					}), /* @__PURE__ */ jsxs("p", {
						className: "mt-1.5 text-[11.5px] leading-[1.6] text-[var(--tx5)]",
						children: [
							doc.version ? `${doc.version} · ` : "",
							doc.owner,
							" · ",
							t("effective"),
							" ",
							doc.effective,
							doc.classification ? ` · ${t("cls" + doc.classification)}` : "",
							isHtml ? "" : ` · ${t("page")} ${c.page} ${t("of")} ${doc.pages}`
						]
					})]
				}),
				/* @__PURE__ */ jsxs("a", {
					href: doc.url,
					target: "_blank",
					rel: "noreferrer",
					title: doc.url,
					className: "cursor-pointer flex w-full items-center justify-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-2.5 text-[12.5px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2",
					children: [/* @__PURE__ */ jsx(ArrowUpRight, {
						className: "h-3.5 w-3.5",
						strokeWidth: 2.5
					}), t("openOriginal")]
				}),
				lang !== "en" && /* @__PURE__ */ jsx("p", {
					className: "text-[11.5px] text-[var(--tx6)]",
					children: t("sourceLang")
				}),
				/* @__PURE__ */ jsx("p", {
					className: "text-[11px] leading-relaxed text-[var(--tx6)]",
					children: isHtml ? t("noticeFooter") : t("docFooter")
				})
			]
		})]
	});
}
function SupervisorReview({ esc, decision, onDecide, onOpenCite, activeCite }) {
	const { t, L } = useT();
	const [why, setWhy] = useState("");
	const settled = decision && decision.verdict;
	const act = (verdict) => {
		if (!why.trim()) return;
		onDecide(esc.id, verdict, why.trim());
	};
	return /* @__PURE__ */ jsx("div", {
		className: "h-full overflow-y-auto",
		children: /* @__PURE__ */ jsxs("div", {
			className: "mx-auto max-w-3xl px-6 py-7",
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "flex flex-wrap items-start justify-between gap-3",
					children: [/* @__PURE__ */ jsxs("div", {
						className: "min-w-0",
						children: [
							/* @__PURE__ */ jsx("p", {
								className: "font-mono text-[13px] text-[var(--tx5)]",
								children: esc.id
							}),
							/* @__PURE__ */ jsx("h1", {
								className: "mt-0.5 text-[20px] font-semibold tracking-tight text-[var(--tx1)]",
								children: L(esc.title)
							}),
							/* @__PURE__ */ jsx("p", {
								className: "mt-1 text-[14px] text-[var(--tx4)]",
								children: L(esc.from)
							})
						]
					}), /* @__PURE__ */ jsx("span", {
						className: `flex-none rounded-full px-2.5 py-1 text-[13px] font-medium
              ${settled ? "bg-[var(--ok-bg)] text-[var(--ok)]" : "bg-[var(--warn-bg)] text-[var(--warn-tx)]"}`,
						children: settled ? t("escSettled") : t("escAwaiting")
					})]
				}),
				/* @__PURE__ */ jsxs("section", {
					className: "mt-6",
					children: [/* @__PURE__ */ jsx("h2", {
						className: "text-[15px] font-semibold text-[var(--tx1)]",
						children: t("escQuestion")
					}), /* @__PURE__ */ jsx("p", {
						className: "mt-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]",
						children: L(esc.question)
					})]
				}),
				/* @__PURE__ */ jsxs("section", {
					className: "mt-6",
					children: [
						/* @__PURE__ */ jsx("h2", {
							className: "text-[15px] font-semibold text-[var(--tx1)]",
							children: t("escFinding")
						}),
						/* @__PURE__ */ jsxs("p", {
							className: "mt-1.5 font-serif text-[15.5px] leading-[1.55] text-[var(--body)]",
							children: [L(esc.finding), /* @__PURE__ */ jsx(Cites, {
								list: esc.cites,
								onOpen: onOpenCite,
								activeKey: activeCite
							})]
						}),
						/* @__PURE__ */ jsxs("p", {
							className: "mt-3 rounded-r-lg border-l-4 border-[var(--warn)] bg-[var(--warn-bg)] py-2.5 pl-3.5 pr-3 text-[14px] leading-[1.55] text-[var(--warn-tx)]",
							children: [/* @__PURE__ */ jsxs("span", {
								className: "font-semibold",
								children: [t("escWhy"), " "]
							}), L(esc.why)]
						})
					]
				}),
				/* @__PURE__ */ jsxs("section", {
					className: "mt-6",
					children: [/* @__PURE__ */ jsx("h2", {
						className: "text-[15px] font-semibold text-[var(--tx1)]",
						children: t("escNote")
					}), /* @__PURE__ */ jsxs("p", {
						className: "mt-1.5 rounded-lg bg-[var(--sunken)] px-4 py-3 font-serif text-[15.5px] leading-[1.55] text-[var(--tx3)]",
						children: [
							"“",
							L(esc.note),
							"”"
						]
					})]
				}),
				/* @__PURE__ */ jsxs("section", {
					className: "mt-6",
					children: [/* @__PURE__ */ jsx("h2", {
						className: "text-[15px] font-semibold text-[var(--tx1)]",
						children: t("escDecision")
					}), settled ? /* @__PURE__ */ jsxs("div", {
						className: "mt-2 rounded-lg bg-[var(--sunken)] px-4 py-3",
						children: [
							/* @__PURE__ */ jsxs("p", {
								className: "flex items-center gap-2 text-[14px] font-medium text-[var(--tx1)]",
								children: [/* @__PURE__ */ jsx(Check, {
									className: "h-4 w-4 flex-none text-[var(--ok)]",
									strokeWidth: 2.5
								}), t("esc" + decision.verdict)]
							}),
							/* @__PURE__ */ jsx("p", {
								className: "mt-1.5 font-serif text-[15px] leading-[1.55] text-[var(--tx4)]",
								children: decision.why
							}),
							/* @__PURE__ */ jsx("p", {
								className: "mt-2 text-[13px] text-[var(--tx5)]",
								children: t("escRecorded")
							})
						]
					}) : /* @__PURE__ */ jsxs(Fragment, { children: [
						/* @__PURE__ */ jsx("textarea", {
							value: why,
							onChange: (e) => setWhy(e.target.value),
							rows: 3,
							placeholder: t("escWhyPlaceholder"),
							className: "mt-2 w-full resize-y rounded-lg bg-[var(--card)] px-3.5 py-2.5 text-[14px] leading-[1.55] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border3)] focus:outline-none focus:ring-[var(--focus)]"
						}),
						/* @__PURE__ */ jsx("p", {
							className: "mt-1.5 text-[13px] text-[var(--tx5)]",
							children: t("escWhyRequired")
						}),
						/* @__PURE__ */ jsx("div", {
							className: "mt-3 flex flex-wrap items-center gap-2",
							children: [
								{
									v: "Approved",
									cls: "bg-[var(--tx1)] text-[var(--page)] hover:bg-[var(--tx2)]"
								},
								{
									v: "Declined",
									cls: "bg-[var(--sunken)] text-[var(--tx1)] hover:bg-[var(--hover)]"
								},
								{
									v: "Returned",
									cls: "bg-[var(--sunken)] text-[var(--tx1)] hover:bg-[var(--hover)]"
								}
							].map((b) => /* @__PURE__ */ jsx("button", {
								type: "button",
								onClick: () => act(b.v),
								disabled: !why.trim(),
								className: `rounded-full px-4 py-2 text-[14px] font-medium transition-colors disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${b.cls}`,
								children: t("esc" + b.v)
							}, b.v))
						})
					] })]
				}),
				/* @__PURE__ */ jsxs("section", {
					className: "mt-7 mb-10",
					children: [/* @__PURE__ */ jsx("h2", {
						className: "text-[15px] font-semibold text-[var(--tx1)]",
						children: t("escTrail")
					}), /* @__PURE__ */ jsxs("ol", {
						className: "mt-2.5",
						children: [esc.trail.map((x, i) => /* @__PURE__ */ jsxs("li", {
							className: "relative flex gap-3 pb-3.5 last:pb-0",
							children: [
								i < esc.trail.length - 1 && /* @__PURE__ */ jsx("span", {
									"aria-hidden": "true",
									className: "absolute left-[3px] top-3 h-full w-px bg-[var(--border)]"
								}),
								/* @__PURE__ */ jsx("span", { className: "relative z-10 mt-[7px] h-[7px] w-[7px] flex-none rounded-full bg-[var(--border3)]" }),
								/* @__PURE__ */ jsxs("span", {
									className: "min-w-0 flex-1",
									children: [/* @__PURE__ */ jsx("span", {
										className: "block font-mono text-[12px] text-[var(--tx5)]",
										children: L(x.at)
									}), /* @__PURE__ */ jsx("span", {
										className: "block text-[14px] text-[var(--tx3)]",
										children: L(x.text)
									})]
								})
							]
						}, i)), settled && /* @__PURE__ */ jsxs("li", {
							className: "relative flex gap-3",
							children: [/* @__PURE__ */ jsx("span", { className: "relative z-10 mt-[7px] h-[7px] w-[7px] flex-none rounded-full bg-[var(--tx1)]" }), /* @__PURE__ */ jsxs("span", {
								className: "min-w-0 flex-1",
								children: [/* @__PURE__ */ jsx("span", {
									className: "block font-mono text-[12px] text-[var(--tx5)]",
									children: t("nowViewing") && "—"
								}), /* @__PURE__ */ jsxs("span", {
									className: "block text-[14px] text-[var(--tx3)]",
									children: [
										t("esc" + decision.verdict),
										" · ",
										SUPERVISOR_ID
									]
								})]
							})]
						})]
					})]
				})
			]
		})
	});
}
function ArtifactView({ activeCite }) {
	return /* @__PURE__ */ jsx(DocumentView, { ck: activeCite });
}
function BrowseView({ onOpenCite, onOpenFile, activeCite }) {
	const { t, L } = useT();
	const live = useIndex();
	const byDoc = {};
	Object.entries(CITATIONS).forEach(([k, c]) => {
		(byDoc[c.doc] = byDoc[c.doc] || []).push([k, c]);
	});
	const row = "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--sunken)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]";
	return /* @__PURE__ */ jsxs("div", {
		className: "h-full overflow-y-auto px-3 pb-4",
		children: [
			live.length > 0 && /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx("p", {
				className: "px-1 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]",
				children: t("recentlyIndexed")
			}), /* @__PURE__ */ jsx("div", {
				className: "mb-3",
				children: live.map((d) => {
					const Icon = (FILE_META[d.format] || FILE_META.pdf).icon;
					return /* @__PURE__ */ jsxs("div", {
						className: "flex items-center gap-2 rounded-lg px-2 py-1.5",
						title: t("uploadedVia"),
						children: [
							/* @__PURE__ */ jsx(Icon, {
								className: "h-3.5 w-3.5 flex-none text-[var(--tx5)]",
								strokeWidth: 2
							}),
							/* @__PURE__ */ jsx("span", {
								className: "min-w-0 flex-1 truncate text-[12.5px] text-[var(--tx3)]",
								children: d.name
							}),
							/* @__PURE__ */ jsx("span", {
								className: "flex-none text-[11px] tabular-nums text-[var(--tx6)]",
								children: d.chunks.toLocaleString()
							})
						]
					}, d.id);
				})
			})] }),
			/* @__PURE__ */ jsx("p", {
				className: "px-1 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]",
				children: t("manualsAndGuides")
			}),
			Object.entries(byDoc).map(([docId, list]) => {
				const d = DOCS[docId];
				if (!d) return null;
				return /* @__PURE__ */ jsxs("div", {
					className: "mb-3",
					children: [/* @__PURE__ */ jsxs("p", {
						className: "truncate px-2 pb-1 text-[12px] font-medium text-[var(--tx1)]",
						children: [d.title, d.version && d.version !== "—" ? " " + d.version : ""]
					}), list.map(([k, c]) => /* @__PURE__ */ jsxs("button", {
						type: "button",
						onClick: () => onOpenCite(k),
						className: `${row} ${activeCite === k ? "bg-[var(--sunken)]" : ""}`,
						children: [
							/* @__PURE__ */ jsx(FileText, {
								className: "h-3.5 w-3.5 flex-none text-[var(--tx5)]",
								strokeWidth: 2
							}),
							/* @__PURE__ */ jsx("span", {
								className: "min-w-0 flex-1 truncate text-[12.5px] text-[var(--tx3)]",
								children: shortCite(c)
							}),
							/* @__PURE__ */ jsxs("span", {
								className: "flex-none text-[11px] text-[var(--tx6)]",
								children: ["p.", c.page]
							})
						]
					}, k))]
				}, docId);
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-1 px-1 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]",
				children: t("tabAttachments")
			}),
			Object.entries(ATTACHMENTS).map(([k, a]) => {
				const Icon = (FILE_META[a.type] || FILE_META.pdf).icon;
				return /* @__PURE__ */ jsxs("button", {
					type: "button",
					onClick: () => onOpenFile(k),
					className: row,
					children: [
						/* @__PURE__ */ jsx(Icon, {
							className: "h-3.5 w-3.5 flex-none text-[var(--tx5)]",
							strokeWidth: 2
						}),
						/* @__PURE__ */ jsx("span", {
							className: "min-w-0 flex-1 truncate text-[12.5px] text-[var(--tx3)]",
							children: L(a.short || a.name)
						}),
						/* @__PURE__ */ jsx("span", {
							className: "flex-none text-[11px] text-[var(--tx6)]",
							children: a.size
						})
					]
				}, k);
			})
		]
	});
}
function ChecklistView({ items, checked, onToggle, onOpenCite, activeKey }) {
	const { t, L } = useT();
	if (!items || !items.length) return null;
	const done = items.filter((_, i) => checked.includes(i)).length;
	return /* @__PURE__ */ jsxs("div", {
		className: "mt-2.5 rounded-xl border border-[var(--border)] px-4 py-3",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "flex items-baseline justify-between gap-2",
				children: [/* @__PURE__ */ jsx("p", {
					className: "text-[13px] text-[var(--tx4)]",
					children: t("checklistSub")
				}), /* @__PURE__ */ jsxs("p", {
					className: "flex-none text-[13px] tabular-nums text-[var(--tx5)]",
					children: [
						done,
						" / ",
						items.length
					]
				})]
			}),
			/* @__PURE__ */ jsx("div", {
				className: "mt-1.5 h-[3px] overflow-hidden rounded-full bg-[var(--sunken)]",
				children: /* @__PURE__ */ jsx("div", {
					className: "h-full rounded-full bg-[var(--tx2)] transition-all duration-300",
					style: { width: `${done / items.length * 100}%` }
				})
			}),
			/* @__PURE__ */ jsx("ol", {
				className: "mt-1",
				children: items.map((it, i) => {
					const on = checked.includes(i);
					return /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs("div", {
						className: "py-1.5",
						children: [/* @__PURE__ */ jsxs("button", {
							type: "button",
							onClick: () => onToggle(i),
							"aria-pressed": on,
							className: "flex w-full items-start gap-3 rounded-lg text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
							children: [on ? /* @__PURE__ */ jsx(CheckCircle2, {
								className: "mt-px h-[18px] w-[18px] flex-none text-[var(--tx3)]",
								strokeWidth: 2
							}) : /* @__PURE__ */ jsx(Circle, {
								className: "mt-px h-[18px] w-[18px] flex-none text-[var(--tx6)]",
								strokeWidth: 2
							}), /* @__PURE__ */ jsx("span", {
								className: `min-w-0 flex-1 font-serif text-[15px] leading-[1.55] ${on ? "text-[var(--tx6)] line-through" : "text-[var(--body)]"}`,
								children: L(it.text)
							})]
						}), it.cite && /* @__PURE__ */ jsx("div", {
							className: "mt-1.5 pl-[30px]",
							children: /* @__PURE__ */ jsx(Citation, {
								list: [it.cite],
								onOpen: onOpenCite,
								activeKey
							})
						})]
					}) }, i);
				})
			})
		]
	});
}
function FormView({ code, state, onAttach, onSubmit }) {
	const { t, L, lang } = useT();
	const f = GROUPWARE[code];
	if (!f) return /* @__PURE__ */ jsxs("div", {
		className: "flex h-full flex-col items-center justify-center gap-2 px-8 text-center",
		children: [
			/* @__PURE__ */ jsx(FileCheck, {
				className: "h-7 w-7 text-[var(--tx6)]",
				strokeWidth: 1.5
			}),
			/* @__PURE__ */ jsx("p", {
				className: "text-[14px] font-medium text-[var(--tx3)]",
				children: t("noForm")
			}),
			/* @__PURE__ */ jsx("p", {
				className: "text-[12.5px] text-[var(--tx5)]",
				children: t("noFormSub")
			})
		]
	});
	const attached = state.attached || [];
	const ready = f.attachments.map((a, i) => a.required ? i : -1).filter((i) => i >= 0).every((i) => attached.includes(i));
	if (state.ref) return /* @__PURE__ */ jsxs("div", {
		className: "flex h-full flex-col items-center justify-center gap-3 px-8 text-center",
		children: [
			/* @__PURE__ */ jsx("span", {
				className: "flex h-12 w-12 items-center justify-center rounded-full bg-[#1E3A2F]",
				children: /* @__PURE__ */ jsx(FileCheck, {
					className: "h-6 w-6 text-[#3FA37A]",
					strokeWidth: 2
				})
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "text-[15px] font-semibold text-[var(--tx1)]",
				children: [
					f.code,
					" ",
					t("submitted")
				]
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "text-[13.5px] leading-relaxed text-[var(--tx4)]",
				children: [
					t("routedTo"),
					": ",
					/* @__PURE__ */ jsx("span", {
						className: "font-medium text-[var(--tx2)]",
						children: L(f.routesTo)
					}),
					/* @__PURE__ */ jsx("br", {}),
					t("giveRef"),
					": ",
					/* @__PURE__ */ jsx("span", {
						className: "font-medium text-[var(--tx1)]",
						children: state.ref
					})
				]
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "text-[12px] text-[var(--tx5)]",
				children: [
					t("expectedWithin"),
					": ",
					f.sla
				]
			})
		]
	});
	return /* @__PURE__ */ jsxs("div", {
		className: "flex h-full flex-col overflow-hidden",
		children: [/* @__PURE__ */ jsxs("div", {
			className: "flex-none px-4 pb-2.5",
			children: [/* @__PURE__ */ jsxs("div", {
				className: "flex items-center gap-2",
				children: [/* @__PURE__ */ jsxs("span", {
					className: "inline-flex items-center gap-1 rounded-full bg-[var(--sunken)] px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--tx4)]",
					children: [
						/* @__PURE__ */ jsx(Globe, {
							className: "h-3 w-3",
							strokeWidth: 2.5
						}),
						" ",
						t("tabForm")
					]
				}), /* @__PURE__ */ jsxs("p", {
					className: "min-w-0 truncate text-[14px] font-semibold text-[var(--tx1)]",
					children: [
						f.code,
						" · ",
						L(f.title)
					]
				})]
			}), /* @__PURE__ */ jsxs("p", {
				className: "mt-1 text-[12.5px] text-[var(--tx5)]",
				children: [
					L(f.system),
					" · ",
					t("routesTo"),
					": ",
					L(f.routesTo)
				]
			})]
		}), /* @__PURE__ */ jsx("div", {
			className: "min-h-0 flex-1 overflow-y-auto bg-[var(--card)] px-3 py-3",
			children: /* @__PURE__ */ jsxs("div", {
				className: "mx-auto max-w-[560px] overflow-hidden rounded-xl bg-[var(--card)] shadow-sm ring-1 ring-[var(--border)]",
				children: [
					/* @__PURE__ */ jsx("div", {
						className: "flex items-center gap-2 border-b border-[var(--border2)] bg-[var(--card)] px-3 py-2",
						children: /* @__PURE__ */ jsx("span", {
							className: "min-w-0 flex-1 truncate rounded bg-[var(--card)] px-2 py-1 text-[10.5px] text-[var(--tx5)] ring-1 ring-[var(--border)]",
							children: f.url
						})
					}),
					/* @__PURE__ */ jsxs("div", {
						className: "px-5 py-4",
						children: [
							/* @__PURE__ */ jsx("p", {
								className: "text-[12.5px] leading-relaxed text-[var(--tx4)]",
								children: L(f.intro)
							}),
							/* @__PURE__ */ jsx("div", {
								className: "mt-4 space-y-3.5",
								children: f.fields.map((fd) => /* @__PURE__ */ jsxs("div", { children: [
									/* @__PURE__ */ jsx("label", {
										className: "mb-1 block text-[12px] font-medium text-[var(--tx3)]",
										children: L(fd.label)
									}),
									fd.type === "toggle" ? /* @__PURE__ */ jsxs("span", {
										className: `inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[12.5px] ${fd.value ? "bg-[#1E3A2F] text-[#3FA37A]" : "bg-[var(--sunken)] text-[var(--tx4)]"}`,
										children: [/* @__PURE__ */ jsx("span", { className: `h-1.5 w-1.5 rounded-full ${fd.value ? "bg-[#1E3A2F]0" : "bg-[#6E6E6E]"}` }), fd.value ? t("yes") : t("no")]
									}) : fd.type === "textarea" ? /* @__PURE__ */ jsx("textarea", {
										rows: 2,
										defaultValue: L(fd.value),
										placeholder: L(fd.placeholder),
										className: "block w-full resize-none rounded-lg bg-[var(--card)] px-3 py-2 text-[13px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] placeholder:text-[var(--tx5)] focus:bg-[var(--card)] focus:outline-none focus:ring-[var(--focus)]"
									}) : fd.type === "select" ? /* @__PURE__ */ jsx("select", {
										defaultValue: L(fd.value),
										className: "block w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[13px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] focus:bg-[var(--card)] focus:outline-none focus:ring-[var(--focus)]",
										children: fd.options.map((o) => /* @__PURE__ */ jsx("option", { children: L(o) }, o))
									}) : /* @__PURE__ */ jsx("input", {
										defaultValue: L(fd.value),
										placeholder: L(fd.placeholder),
										readOnly: fd.locked,
										className: `block w-full rounded-lg px-3 py-2 text-[13px] ring-1 ring-inset ring-[var(--border)] focus:outline-none ${fd.locked ? "bg-[var(--sunken)] text-[var(--tx4)]" : "bg-[var(--card)] text-[var(--tx1)] focus:bg-[var(--card)] focus:ring-[var(--focus)]"}`
									}),
									fd.locked && /* @__PURE__ */ jsx("p", {
										className: "mt-1 text-[11px] text-[var(--tx5)]",
										children: t("prefilled")
									})
								] }, fd.id + lang))
							}),
							/* @__PURE__ */ jsxs("div", {
								className: "mt-5 border-t border-[var(--border2)] pt-4",
								children: [
									/* @__PURE__ */ jsx("p", {
										className: "text-[12px] font-medium text-[var(--tx3)]",
										children: t("requiredAttachments")
									}),
									/* @__PURE__ */ jsx("div", {
										className: "mt-2 space-y-1.5",
										children: f.attachments.map((at, i) => {
											const on = attached.includes(i);
											return /* @__PURE__ */ jsxs("button", {
												type: "button",
												onClick: () => onAttach(code, i),
												className: `flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${on ? "bg-[#1E3A2F]" : "bg-[var(--card)] hover:bg-[var(--sunken)]"}`,
												children: [on ? /* @__PURE__ */ jsx(CheckCircle2, {
													className: "mt-px h-4 w-4 flex-none text-[#3FA37A]",
													strokeWidth: 2.25
												}) : /* @__PURE__ */ jsx(Upload, {
													className: "mt-px h-4 w-4 flex-none text-[var(--tx5)]",
													strokeWidth: 2
												}), /* @__PURE__ */ jsxs("span", {
													className: "min-w-0 flex-1",
													children: [/* @__PURE__ */ jsx("span", {
														className: `block text-[12.5px] leading-snug ${on ? "text-emerald-800" : "text-[var(--tx2)]"}`,
														children: L(at.label)
													}), /* @__PURE__ */ jsx("span", {
														className: "mt-0.5 block text-[11px] text-[var(--tx5)]",
														children: on ? t("attached") : at.required ? t("required") : t("optional")
													})]
												})]
											}, i);
										})
									}),
									!ready && /* @__PURE__ */ jsx("p", {
										className: "mt-2 text-[11.5px] text-amber-700",
										children: t("incompleteWarn")
									})
								]
							})
						]
					}),
					/* @__PURE__ */ jsxs("div", {
						className: "flex items-center justify-between gap-2 border-t border-[var(--border2)] bg-[var(--card)] px-5 py-3",
						children: [/* @__PURE__ */ jsxs("span", {
							className: "text-[11.5px] text-[var(--tx5)]",
							children: [
								t("sla"),
								" ",
								f.sla
							]
						}), /* @__PURE__ */ jsxs("span", {
							className: "flex gap-2",
							children: [/* @__PURE__ */ jsx("button", {
								type: "button",
								className: "rounded-full bg-[var(--card)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--tx3)] ring-1 ring-inset ring-[var(--border)] transition-colors hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
								children: t("saveDraft")
							}), /* @__PURE__ */ jsx("button", {
								type: "button",
								disabled: !ready,
								onClick: () => onSubmit(code),
								className: "rounded-full bg-[var(--tx1)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:bg-[var(--sunken)] disabled:text-[var(--tx5)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2",
								children: t("submit")
							})]
						})]
					})
				]
			})
		})]
	});
}
function AttachmentPreview({ a }) {
	const { t } = useT();
	const p = a.preview;
	if (p.kind === "sheet") return /* @__PURE__ */ jsxs("div", {
		className: "overflow-x-auto rounded-lg bg-[var(--card)] ring-1 ring-[var(--border)]",
		children: [/* @__PURE__ */ jsx("div", {
			className: "border-b border-[var(--border2)] bg-[var(--card)] px-2.5 py-1 text-[10.5px] text-[var(--tx5)]",
			children: p.sheet
		}), /* @__PURE__ */ jsxs("table", {
			className: "w-full border-collapse text-[11.5px]",
			children: [/* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsx("tr", { children: p.headers.map((h) => /* @__PURE__ */ jsx("th", {
				className: "border-b border-r border-[var(--border2)] bg-[var(--card)] px-2.5 py-1.5 text-left font-medium text-[var(--tx4)] last:border-r-0",
				children: h
			}, h)) }) }), /* @__PURE__ */ jsx("tbody", { children: p.rows.map((r, i) => /* @__PURE__ */ jsx("tr", { children: r.map((cell, j) => /* @__PURE__ */ jsx("td", {
				className: "border-b border-r border-[var(--border2)] px-2.5 py-1.5 text-[var(--tx2)] tabular-nums last:border-r-0",
				children: cell
			}, j)) }, i)) })]
		})]
	});
	if (p.kind === "doc") return /* @__PURE__ */ jsxs("div", {
		className: "rounded-lg bg-[var(--card)] px-4 py-3.5 ring-1 ring-[var(--border)]",
		children: [/* @__PURE__ */ jsx("p", {
			className: "text-[13px] font-semibold text-[var(--tx1)]",
			children: p.heading
		}), /* @__PURE__ */ jsx("div", {
			className: "mt-2 space-y-2",
			children: p.paragraphs.map((t, i) => /* @__PURE__ */ jsx("p", {
				className: "text-[12px] leading-[1.65] text-[var(--tx3)]",
				children: t
			}, i))
		})]
	});
	if (p.kind === "page") return /* @__PURE__ */ jsx("div", {
		className: "rounded-lg bg-[var(--card)] px-4 py-3.5 ring-1 ring-[var(--border)]",
		children: /* @__PURE__ */ jsx("div", {
			className: "space-y-2.5",
			children: p.clauses.map((cl, i) => /* @__PURE__ */ jsxs("p", {
				className: `text-[12px] leading-[1.65] ${cl.no ? "text-[var(--tx3)]" : "font-medium text-[var(--tx1)]"}`,
				children: [cl.no && /* @__PURE__ */ jsx("span", {
					className: "mr-1.5 text-[var(--tx5)]",
					children: cl.no
				}), cl.text]
			}, i))
		})
	});
	if (p.kind === "formshot") return /* @__PURE__ */ jsxs("div", {
		className: "rounded-lg bg-[var(--card)] p-3.5 ring-1 ring-[var(--border)]",
		children: [/* @__PURE__ */ jsx("p", {
			className: "mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--tx5)]",
			children: "CAF-02 — completed example"
		}), /* @__PURE__ */ jsx("div", {
			className: "space-y-2",
			children: [
				["Card number", "4642-30**-****-8817"],
				["Error code", "ACT-04"],
				["Delivery method", "Agency delivery"],
				["Channel override", "Yes"]
			].map(([k, v]) => /* @__PURE__ */ jsxs("div", {
				className: "flex items-center gap-2",
				children: [/* @__PURE__ */ jsx("span", {
					className: "w-28 flex-none text-[10.5px] text-[var(--tx5)]",
					children: k
				}), /* @__PURE__ */ jsx("span", {
					className: "min-w-0 flex-1 rounded bg-[var(--card)] px-2 py-1 text-[11.5px] text-[var(--tx2)] ring-1 ring-[var(--border)]",
					children: v
				})]
			}, k))
		})]
	});
	if (p.kind === "signature") return /* @__PURE__ */ jsxs("div", {
		className: "rounded-lg bg-[var(--card)] p-4 ring-1 ring-[var(--border)]",
		children: [
			/* @__PURE__ */ jsx("p", {
				className: "mb-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--tx5)]",
				children: t("signatureSpecimen")
			}),
			/* @__PURE__ */ jsx("div", {
				className: "rounded-md border border-dashed border-[var(--border3)] bg-[var(--card)] px-4 py-6",
				children: /* @__PURE__ */ jsxs("svg", {
					viewBox: "0 0 260 70",
					className: "w-full",
					role: "img",
					"aria-label": t("signatureSpecimen"),
					children: [/* @__PURE__ */ jsx("path", {
						d: "M12 48 C30 18, 44 60, 60 34 S88 8, 104 40 C114 58, 126 22, 140 38 C152 51, 164 20, 180 32 C196 44, 210 26, 246 30",
						fill: "none",
						stroke: "#1f2937",
						strokeWidth: "2.2",
						strokeLinecap: "round"
					}), /* @__PURE__ */ jsx("path", {
						d: "M150 54 L232 54",
						stroke: "#9ca3af",
						strokeWidth: "1",
						strokeDasharray: "3 3"
					})]
				})
			}),
			/* @__PURE__ */ jsx("dl", {
				className: "mt-3 space-y-1.5",
				children: [
					["Cardholder", "Kim Sophea"],
					["Specimen captured", "18 Aug 2026"],
					["Verified against", "National ID"]
				].map(([k, v]) => /* @__PURE__ */ jsxs("div", {
					className: "flex items-baseline justify-between gap-2",
					children: [/* @__PURE__ */ jsx("dt", {
						className: "text-[11.5px] text-[var(--tx5)]",
						children: k
					}), /* @__PURE__ */ jsx("dd", {
						className: "text-[11.5px] font-medium text-[var(--tx2)]",
						children: v
					})]
				}, k))
			})
		]
	});
	return /* @__PURE__ */ jsx("div", {
		className: "rounded-lg bg-[var(--card)] p-3 ring-1 ring-[var(--border)]",
		children: /* @__PURE__ */ jsxs("svg", {
			viewBox: "0 0 300 250",
			className: "w-full",
			role: "img",
			"aria-label": t("flowAria"),
			children: [
				[{
					y: 6,
					t: "Activation fails",
					fill: "#F3F4F6"
				}, {
					y: 62,
					t: "Check delivery method",
					fill: "#F3F4F6"
				}].map((b, i) => /* @__PURE__ */ jsxs("g", { children: [/* @__PURE__ */ jsx("rect", {
					x: "60",
					y: b.y,
					width: "180",
					height: "34",
					rx: "8",
					fill: b.fill,
					stroke: "#E5E7EB"
				}), /* @__PURE__ */ jsx("text", {
					x: "150",
					y: b.y + 21,
					textAnchor: "middle",
					fontSize: "11",
					fill: "#374151",
					children: b.t
				})] }, i)),
				/* @__PURE__ */ jsx("path", {
					d: "M150 40 L150 62",
					stroke: "#D1D5DB",
					strokeWidth: "1.5",
					markerEnd: "url(#ar)"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M150 96 L150 116 L70 116 L70 136",
					stroke: "#D1D5DB",
					strokeWidth: "1.5",
					fill: "none",
					markerEnd: "url(#ar)"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M150 96 L150 116 L230 116 L230 136",
					stroke: "#D1D5DB",
					strokeWidth: "1.5",
					fill: "none",
					markerEnd: "url(#ar)"
				}),
				/* @__PURE__ */ jsx("rect", {
					x: "8",
					y: "136",
					width: "124",
					height: "42",
					rx: "8",
					fill: "#EFF6FF",
					stroke: "#BFDBFE"
				}),
				/* @__PURE__ */ jsx("text", {
					x: "70",
					y: "153",
					textAnchor: "middle",
					fontSize: "10",
					fill: "#1D4ED8",
					children: "Agency delivery"
				}),
				/* @__PURE__ */ jsx("text", {
					x: "70",
					y: "167",
					textAnchor: "middle",
					fontSize: "10",
					fill: "#1D4ED8",
					children: "→ CCD queue"
				}),
				/* @__PURE__ */ jsx("rect", {
					x: "168",
					y: "136",
					width: "124",
					height: "42",
					rx: "8",
					fill: "#F0FDF4",
					stroke: "#BBF7D0"
				}),
				/* @__PURE__ */ jsx("text", {
					x: "230",
					y: "153",
					textAnchor: "middle",
					fontSize: "10",
					fill: "#15803D",
					children: "Branch pickup"
				}),
				/* @__PURE__ */ jsx("text", {
					x: "230",
					y: "167",
					textAnchor: "middle",
					fontSize: "10",
					fill: "#15803D",
					children: "→ retry once"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M230 178 L230 202",
					stroke: "#D1D5DB",
					strokeWidth: "1.5",
					markerEnd: "url(#ar)"
				}),
				/* @__PURE__ */ jsx("rect", {
					x: "150",
					y: "202",
					width: "142",
					height: "34",
					rx: "8",
					fill: "#FEF2F2",
					stroke: "#FECACA"
				}),
				/* @__PURE__ */ jsx("text", {
					x: "221",
					y: "223",
					textAnchor: "middle",
					fontSize: "10",
					fill: "#B91C1C",
					children: "Still fails → CAF-02"
				}),
				/* @__PURE__ */ jsx("defs", { children: /* @__PURE__ */ jsx("marker", {
					id: "ar",
					markerWidth: "7",
					markerHeight: "7",
					refX: "5",
					refY: "2.5",
					orient: "auto",
					children: /* @__PURE__ */ jsx("path", {
						d: "M0 0 L5 2.5 L0 5 z",
						fill: "#D1D5DB"
					})
				}) })
			]
		})
	});
}
function AttachmentsView({ items, openId, setOpenId }) {
	const { t, L, lang } = useT();
	const [dl, setDl] = useState({});
	const timers = useRef([]);
	useEffect(() => () => timers.current.forEach(clearTimeout), []);
	const download = (id) => {
		setDl((p) => ({
			...p,
			[id]: "working"
		}));
		timers.current.push(setTimeout(() => setDl((p) => ({
			...p,
			[id]: "done"
		})), 900));
		timers.current.push(setTimeout(() => setDl((p) => ({
			...p,
			[id]: void 0
		})), 3200));
	};
	if (!items || !items.length) return /* @__PURE__ */ jsxs("div", {
		className: "flex h-full flex-col items-center justify-center gap-2 px-8 text-center",
		children: [
			/* @__PURE__ */ jsx(Paperclip, {
				className: "h-7 w-7 text-[var(--tx6)]",
				strokeWidth: 1.5
			}),
			/* @__PURE__ */ jsx("p", {
				className: "text-[14px] font-medium text-[var(--tx3)]",
				children: t("noAttachments")
			}),
			/* @__PURE__ */ jsx("p", {
				className: "text-[12.5px] text-[var(--tx5)]",
				children: t("noAttachmentsSub")
			})
		]
	});
	return /* @__PURE__ */ jsxs("div", {
		className: "h-full overflow-y-auto px-8 pb-6 pt-5",
		children: [/* @__PURE__ */ jsxs("p", {
			className: "pb-3 text-[12px] text-[var(--tx5)]",
			children: [
				items.length,
				" ",
				t("linkedFiles")
			]
		}), /* @__PURE__ */ jsx("div", {
			className: "space-y-2",
			children: items.map((id) => {
				const a = ATTACHMENTS[id];
				if (!a) return null;
				const m = FILE_META[a.type] || FILE_META.pdf;
				const Icon = m.icon;
				const open = openId === id;
				return /* @__PURE__ */ jsxs("div", {
					className: "overflow-hidden rounded-xl bg-[var(--card2)]",
					children: [
						/* @__PURE__ */ jsxs("div", {
							className: "flex items-start gap-2.5 px-4 py-3",
							children: [/* @__PURE__ */ jsx("span", {
								className: `mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-lg ${m.bg} ring-1 ring-inset ${m.ring}`,
								children: /* @__PURE__ */ jsx(Icon, {
									className: `h-4 w-4 ${m.fg}`,
									strokeWidth: 2
								})
							}), /* @__PURE__ */ jsxs("div", {
								className: "min-w-0 flex-1",
								children: [
									/* @__PURE__ */ jsx("p", {
										className: "truncate text-[13px] font-medium text-[var(--tx1)]",
										title: a.name,
										children: a.name
									}),
									/* @__PURE__ */ jsxs("p", {
										className: "mt-0.5 text-[11.5px] text-[var(--tx5)]",
										children: [
											/* @__PURE__ */ jsx("span", {
												className: `font-medium ${m.fg}`,
												children: m.label
											}),
											" · ",
											a.size,
											" · ",
											a.updated
										]
									}),
									/* @__PURE__ */ jsxs("p", {
										className: "mt-0.5 truncate text-[11.5px] text-[var(--tx5)]",
										children: [a.owner, a.note ? ` · ${L(a.note)}` : ""]
									})
								]
							})]
						}),
						/* @__PURE__ */ jsxs("div", {
							className: "flex items-center gap-1.5 px-4 pb-3",
							children: [/* @__PURE__ */ jsxs("button", {
								type: "button",
								onClick: () => setOpenId(open ? null : id),
								className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-2.5 py-1 text-[12px] font-medium text-[var(--tx2)] transition-colors hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
								children: [/* @__PURE__ */ jsx(Eye, {
									className: "h-3.5 w-3.5 text-[var(--tx5)]",
									strokeWidth: 2.25
								}), open ? t("hide") : t("preview")]
							}), /* @__PURE__ */ jsxs("button", {
								type: "button",
								onClick: () => download(id),
								className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-2.5 py-1 text-[12px] font-medium text-[var(--tx2)] transition-colors hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
								children: [dl[id] === "working" ? /* @__PURE__ */ jsx(Loader2, {
									className: "h-3.5 w-3.5 animate-spin text-[var(--tx5)]",
									strokeWidth: 2.25
								}) : dl[id] === "done" ? /* @__PURE__ */ jsx(Check, {
									className: "h-3.5 w-3.5 text-[#3FA37A]",
									strokeWidth: 2.5
								}) : /* @__PURE__ */ jsx(Download, {
									className: "h-3.5 w-3.5 text-[var(--tx5)]",
									strokeWidth: 2.25
								}), dl[id] === "working" ? t("preparing") : dl[id] === "done" ? t("downloaded") : t("downloadAttachment")]
							})]
						}),
						open && /* @__PURE__ */ jsxs("div", {
							className: "border-t border-[var(--border2)] bg-[var(--card)] p-3",
							children: [/* @__PURE__ */ jsx(AttachmentPreview, { a }), lang !== "en" && /* @__PURE__ */ jsx("p", {
								className: "mt-2 text-[11px] text-[var(--tx5)]",
								children: t("sourceFileLang")
							})]
						})
					]
				}, id);
			})
		})]
	});
}
function ResizeHandle({ width, setWidth }) {
	const { t } = useT();
	const drag = useRef(null);
	const clamp = (n) => Math.round(Math.min(900, Math.max(380, n)));
	const onDown = (e) => {
		e.preventDefault();
		const col = e.currentTarget.closest("div").previousElementSibling;
		drag.current = {
			x: e.clientX,
			w: width == null && col ? col.getBoundingClientRect().width : width || 520
		};
		try {
			e.currentTarget.setPointerCapture(e.pointerId);
		} catch {}
		if (typeof document !== "undefined") document.body.style.userSelect = "none";
	};
	const onMove = (e) => {
		if (!drag.current) return;
		setWidth(clamp(drag.current.w + (e.clientX - drag.current.x)));
	};
	const stop = (e) => {
		if (!drag.current) return;
		drag.current = null;
		try {
			e.currentTarget.releasePointerCapture(e.pointerId);
		} catch {}
		if (typeof document !== "undefined") document.body.style.userSelect = "";
	};
	useEffect(() => () => {
		if (typeof document !== "undefined") document.body.style.userSelect = "";
	}, []);
	return /* @__PURE__ */ jsx("div", {
		className: "relative hidden w-px flex-none lg:block",
		children: /* @__PURE__ */ jsx("div", {
			role: "separator",
			"aria-orientation": "vertical",
			"aria-label": t("resizePanel"),
			title: t("resizePanel"),
			tabIndex: 0,
			onPointerDown: onDown,
			onPointerMove: onMove,
			onPointerUp: stop,
			onPointerCancel: stop,
			onDoubleClick: () => setWidth(null),
			onKeyDown: (e) => {
				const w = width == null ? 520 : width;
				if (e.key === "ArrowLeft") {
					e.preventDefault();
					setWidth(clamp(w - 24));
				}
				if (e.key === "ArrowRight") {
					e.preventDefault();
					setWidth(clamp(w + 24));
				}
			},
			className: "group absolute inset-y-0 -left-2 -right-2 z-30 flex cursor-col-resize touch-none items-center justify-center focus:outline-none",
			children: /* @__PURE__ */ jsxs("span", {
				className: "flex h-8 w-3.5 items-center justify-center gap-[2px] rounded-full border border-[var(--border)] bg-[var(--card)] transition-colors duration-150 group-hover:border-[var(--border3)]",
				children: [/* @__PURE__ */ jsx("span", { className: "h-3 w-px rounded-full bg-[var(--tx5)] transition-colors duration-150 group-hover:bg-[var(--tx3)] group-focus:bg-[var(--tx3)]" }), /* @__PURE__ */ jsx("span", { className: "h-3 w-px rounded-full bg-[var(--tx5)] transition-colors duration-150 group-hover:bg-[var(--tx3)] group-focus:bg-[var(--tx3)]" })]
			})
		})
	});
}
function Drawer({ open, onClose, tab, setTab, activeCite, checklist, checked, onToggle, sources, onOpenCite, activeForm, formState, onAttach, onSubmitForm, attachments, attOpen, setAttOpen, chips, onOpenFile, browsing }) {
	const { t, L } = useT();
	const cite = CITATIONS[activeCite];
	const citeDoc = cite ? DOCS[cite.doc] : null;
	const citeSec = citeDoc ? citeDoc.sections[cite.section] : null;
	const eyebrow = tab === "form" ? t("tabForm") : tab === "browse" ? t("tabBrowse") : tab === "attachments" ? t("tabAttachments") : t("tabDocumentArtifact");
	const heading = tab === "document" && citeSec ? L(citeSec.crumb[citeSec.crumb.length - 1] || citeDoc.title) : eyebrow;
	return /* @__PURE__ */ jsxs("aside", {
		"aria-hidden": !open,
		className: `fixed inset-y-0 right-0 z-40 m-0 flex w-[min(500px,100vw)] flex-col overflow-hidden border-[var(--border)] bg-[var(--card)] p-0 text-left
        transition-[transform,flex-grow,opacity] duration-[260ms] ease-[cubic-bezier(0.32,0.72,0,1)] will-change-[transform,flex-grow]
        lg:relative lg:inset-auto lg:z-auto lg:basis-0 lg:translate-x-0
        ${open ? "translate-x-0 border-l opacity-100 lg:w-auto lg:grow" : "translate-x-full opacity-0 lg:w-0 lg:grow-0"}`,
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "flex flex-none items-start justify-between gap-2 px-8 pt-5",
				"data-demo": "drawer",
				children: [/* @__PURE__ */ jsxs("div", {
					className: "min-w-0",
					children: [/* @__PURE__ */ jsx("p", {
						className: "text-[11px] font-medium uppercase tracking-wide text-[var(--tx5)]",
						children: eyebrow
					}), /* @__PURE__ */ jsx("p", {
						className: "mt-0.5 truncate text-[15px] font-semibold tracking-tight text-[var(--tx1)]",
						title: heading,
						children: heading
					})]
				}), /* @__PURE__ */ jsx("button", {
					type: "button",
					onClick: onClose,
					title: t("close"),
					className: "cursor-pointer -mr-1.5 flex-none rounded-full p-1.5 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
					children: /* @__PURE__ */ jsx(X, {
						className: "h-4 w-4",
						strokeWidth: 2.25
					})
				})]
			}),
			/* @__PURE__ */ jsx("div", { className: "mt-3.5 flex-none border-b border-[var(--border)]" }),
			/* @__PURE__ */ jsxs("div", {
				className: "min-h-0 w-full flex-1",
				children: [
					tab === "document" && /* @__PURE__ */ jsx(ArtifactView, { activeCite }),
					tab === "browse" && /* @__PURE__ */ jsx(BrowseView, {
						onOpenCite,
						onOpenFile,
						activeCite
					}),
					tab === "form" && /* @__PURE__ */ jsx(FormView, {
						code: activeForm,
						state: formState[activeForm] || {},
						onAttach,
						onSubmit: onSubmitForm
					}),
					tab === "attachments" && /* @__PURE__ */ jsx(AttachmentsView, {
						items: attachments,
						openId: attOpen,
						setOpenId: setAttOpen
					})
				]
			})
		]
	});
}
function greetKey() {
	const h = (/* @__PURE__ */ new Date()).getHours();
	return h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}
function EmptyState({ onPick, busy, staffId }) {
	const { t, L } = useT();
	return /* @__PURE__ */ jsx("div", { children: /* @__PURE__ */ jsxs("div", {
		className: "flex flex-col items-center text-center",
		children: [/* @__PURE__ */ jsx(PPCBMark, {
			className: "h-11 w-11",
			rounded: "rounded-2xl"
		}), /* @__PURE__ */ jsxs("h1", {
			className: "mt-4 text-[28px] font-medium leading-tight tracking-tight text-[var(--tx1)] sm:text-[32px]",
			children: [
				t(greetKey()),
				", ",
				L(staffId)
			]
		})]
	}) });
}
function Shortcuts({ onPick, onBrowse, busy }) {
	const { t, L } = useT();
	return /* @__PURE__ */ jsxs("div", {
		className: "mt-5",
		children: [
			/* @__PURE__ */ jsx("p", {
				className: "mb-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-[var(--tx5)]",
				children: t("suggestedForYou")
			}),
			/* @__PURE__ */ jsx("div", {
				className: "grid gap-2.5 sm:grid-cols-3",
				children: SHORTCUTS.map((sc) => /* @__PURE__ */ jsxs("button", {
					type: "button",
					disabled: busy,
					onClick: () => onPick(L(sc.q)),
					className: "flex flex-col gap-2 rounded-xl bg-[var(--sunken)] px-4 py-3.5 text-left transition-colors hover:bg-[var(--hover)] disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
					children: [/* @__PURE__ */ jsx("span", {
						className: "text-[10.5px] font-bold uppercase tracking-wide text-[var(--tx1)]",
						children: L(sc.domain)
					}), /* @__PURE__ */ jsx("span", {
						className: "text-[13px] leading-[1.55] text-[var(--tx2)]",
						children: L(sc.q)
					})]
				}, sc.domain))
			}),
			/* @__PURE__ */ jsx("div", {
				className: "mt-2.5 flex justify-center",
				children: /* @__PURE__ */ jsxs("button", {
					type: "button",
					onClick: onBrowse,
					className: "cursor-pointer inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--tx4)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
					children: [/* @__PURE__ */ jsx(Library, {
						className: "h-3.5 w-3.5",
						strokeWidth: 2
					}), t("tabBrowse")]
				})
			})
		]
	});
}
var VOICE_PHRASE = "What are the teller verification steps for an unsecured credit limit increase?";
function Composer({ value, setValue, onSend, busy, centered, model, setModel, wide, scope, setScope, inputRef }) {
	const { t, L } = useT();
	const ta = useRef(null);
	const [mOpen, setMOpen] = useState(false);
	const mRef = useDismiss(mOpen, useCallback(() => setMOpen(false), []));
	const mdl = MODELS.find((m) => m.id === model) || MODELS[0];
	const [listening, setListening] = useState(false);
	const stt = useRef(null);
	useEffect(() => () => clearInterval(stt.current), []);
	const toggleVoice = () => {
		if (listening) {
			clearInterval(stt.current);
			setListening(false);
			return;
		}
		if (busy) return;
		setListening(true);
		setValue("");
		let i = 0;
		stt.current = setInterval(() => {
			i += 1;
			setValue(VOICE_PHRASE.slice(0, i));
			if (i >= 78) {
				clearInterval(stt.current);
				setListening(false);
			}
		}, 26);
	};
	useEffect(() => {
		const el = ta.current;
		if (!el) return;
		el.style.height = "auto";
		el.style.height = Math.min(el.scrollHeight, 168) + "px";
	}, [value]);
	const hits = scanSensitive(value);
	const submit = (e) => {
		if (e) e.preventDefault();
		if (!value.trim() || busy) return;
		onSend(value.trim());
	};
	const bar = /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsxs("form", {
		onSubmit: submit,
		"data-demo": "composer",
		className: "rounded-2xl bg-[var(--card)] p-1.5 shadow-[0_0_0_1px_var(--border)] transition-shadow focus-within:shadow-[0_0_0_1px_var(--focus)]",
		children: [
			/* @__PURE__ */ jsx("textarea", {
				ref: (el) => {
					ta.current = el;
					if (inputRef) inputRef.current = el;
				},
				rows: 1,
				value,
				onChange: (e) => setValue(e.target.value),
				onKeyDown: (e) => {
					if (e.key === "Enter" && !e.shiftKey) submit(e);
				},
				placeholder: t("searchPlaceholder"),
				className: "block w-full resize-none bg-transparent px-4 pb-4 pt-3.5 text-[15px] leading-[1.5] text-[var(--tx1)] placeholder:text-[var(--tx5)] focus:outline-none"
			}),
			hits.length > 0 && /* @__PURE__ */ jsxs("div", {
				className: "mx-2 mb-1.5 flex items-start gap-2 rounded-lg bg-[var(--warn-bg)] px-3 py-2",
				children: [/* @__PURE__ */ jsx(ShieldAlert, {
					className: "mt-[2px] h-3.5 w-3.5 flex-none text-[var(--warn)]",
					strokeWidth: 2.25
				}), /* @__PURE__ */ jsxs("span", {
					className: "min-w-0 flex-1 text-[12.5px] leading-[1.45] text-[var(--warn-tx)]",
					children: [
						/* @__PURE__ */ jsx("span", {
							className: "font-medium",
							children: t("guardTyping")
						}),
						" ",
						hits.map((h) => L(patternLabel(h))).join(" · ")
					]
				})]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "flex items-center justify-between gap-2 px-2 pb-1",
				children: [/* @__PURE__ */ jsxs("span", {
					className: "flex items-center gap-0.5",
					children: [
						/* @__PURE__ */ jsx("button", {
							type: "button",
							title: t("attach"),
							className: "cursor-pointer rounded-full p-2 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border3)]",
							children: /* @__PURE__ */ jsx(Plus, {
								className: "h-4 w-4",
								strokeWidth: 2.25
							})
						}),
						/* @__PURE__ */ jsx(ScopeMenu, {
							scope,
							setScope,
							compact: true
						}),
						listening && /* @__PURE__ */ jsxs("span", {
							className: "flex items-center gap-1.5 pl-1 text-[12px] text-[#F08A7A]",
							children: [/* @__PURE__ */ jsx("span", { className: "h-1.5 w-1.5 animate-pulse rounded-full bg-[#3A2020]0" }), t("listening")]
						})
					]
				}), /* @__PURE__ */ jsxs("span", {
					className: "flex items-center gap-0.5",
					children: [
						/* @__PURE__ */ jsxs("div", {
							className: "relative",
							ref: mRef,
							children: [/* @__PURE__ */ jsxs("button", {
								type: "button",
								onClick: () => setMOpen((v) => !v),
								"aria-haspopup": "listbox",
								"aria-expanded": mOpen,
								title: L(mdl.label),
								className: "flex items-center gap-1 rounded-full px-2 py-1.5 text-[12px] text-[var(--tx4)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border3)]",
								children: [
									/* @__PURE__ */ jsx(Cpu, {
										className: "h-3.5 w-3.5 flex-none text-[var(--tx5)]",
										strokeWidth: 2
									}),
									/* @__PURE__ */ jsx("span", {
										className: "hidden max-w-[150px] truncate font-medium sm:inline",
										children: L(mdl.label)
									}),
									/* @__PURE__ */ jsx(ChevronDown, {
										className: `h-3 w-3 flex-none text-[var(--tx5)] transition-transform ${mOpen ? "rotate-180" : ""}`,
										strokeWidth: 2.5
									})
								]
							}), mOpen && /* @__PURE__ */ jsx("div", {
								role: "listbox",
								className: "absolute bottom-full right-0 z-40 mb-2 w-72 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-lg shadow-gray-900/10",
								children: MODELS.map((m) => {
									const on = m.id === model;
									return /* @__PURE__ */ jsxs("button", {
										type: "button",
										role: "option",
										"aria-selected": on,
										onClick: () => {
											setModel(m.id);
											setMOpen(false);
										},
										className: `flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${on ? "bg-[var(--sunken)]" : "hover:bg-[var(--card)]"}`,
										children: [/* @__PURE__ */ jsxs("span", {
											className: "min-w-0 flex-1",
											children: [/* @__PURE__ */ jsxs("span", {
												className: "flex flex-wrap items-center gap-1.5",
												children: [/* @__PURE__ */ jsx("span", {
													className: "text-[12.5px] font-medium text-[var(--tx1)]",
													children: L(m.label)
												}), /* @__PURE__ */ jsx("span", {
													className: "rounded-full bg-[var(--sunken)] px-1.5 py-px text-[10px] font-medium text-[var(--tx4)]",
													children: L(m.tag)
												})]
											}), /* @__PURE__ */ jsx("span", {
												className: "mt-0.5 block truncate text-[11.5px] text-[var(--tx5)]",
												children: L(m.hint)
											})]
										}), on && /* @__PURE__ */ jsx(Check, {
											className: "mt-0.5 h-3.5 w-3.5 flex-none text-[var(--tx1)]",
											strokeWidth: 2.5
										})]
									}, m.id);
								})
							})]
						}),
						/* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: toggleVoice,
							"aria-pressed": listening,
							title: listening ? t("stopVoice") : t("voice"),
							className: `cursor-pointer rounded-full p-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border3)]
                ${listening ? "bg-[#3A2020] text-[#F08A7A]" : "text-[var(--tx5)] hover:bg-[var(--sunken)] hover:text-[var(--tx2)]"}`,
							children: listening ? /* @__PURE__ */ jsx(Square, {
								className: "h-4 w-4 fill-current",
								strokeWidth: 2
							}) : /* @__PURE__ */ jsx(Mic, {
								className: "h-4 w-4",
								strokeWidth: 2
							})
						}),
						/* @__PURE__ */ jsx("span", { className: "w-1" }),
						/* @__PURE__ */ jsxs("button", {
							type: "submit",
							disabled: !value.trim() || busy,
							title: t("send"),
							className: `cursor-pointer inline-flex flex-none items-center justify-center gap-1.5 rounded-full bg-[var(--tx1)] font-medium text-[var(--page)] transition-all hover:bg-[var(--tx2)] disabled:bg-[var(--sunken)] disabled:text-[var(--tx5)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2
              ${value.trim() && !wide ? "px-3.5 py-1.5 text-[13px]" : "h-8 w-8"}`,
							children: [value.trim() && !wide && /* @__PURE__ */ jsx("span", { children: t("ask") }), busy ? /* @__PURE__ */ jsx(Loader2, {
								className: "h-3.5 w-3.5 animate-spin",
								strokeWidth: 2.5
							}) : /* @__PURE__ */ jsx(ArrowUp, {
								className: "h-3.5 w-3.5",
								strokeWidth: 2.5
							})]
						})
					]
				})]
			})
		]
	}), /* @__PURE__ */ jsx(ComposerNote, {})] });
	if (centered) return /* @__PURE__ */ jsx("div", {
		className: "mx-auto w-full max-w-3xl",
		children: bar
	});
	return /* @__PURE__ */ jsx("div", {
		className: "pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[var(--page)] via-[var(--page)] to-transparent pb-9 pt-6",
		children: /* @__PURE__ */ jsx("div", {
			className: `pointer-events-auto mx-auto w-full max-w-3xl ${wide ? "px-8" : "px-4"}`,
			children: bar
		})
	});
}
function SourcesCapsule({ chips, open, setOpen, onOpenCite, onOpenFile }) {
	const { t } = useT();
	const ref = useDismiss(open, useCallback(() => setOpen(false), [setOpen]));
	if (!chips.length) return null;
	return /* @__PURE__ */ jsxs("div", {
		ref,
		className: `absolute right-5 top-4 z-20 w-[300px] overflow-hidden rounded-xl border bg-[var(--card)] backdrop-blur transition-colors
        ${open ? "border-[var(--border3)]" : "border-[var(--border)] hover:border-[var(--border3)]"}`,
		children: [/* @__PURE__ */ jsxs("button", {
			type: "button",
			onClick: () => setOpen((v) => !v),
			"aria-expanded": open,
			className: `flex w-full items-center justify-between gap-3 px-4 py-3 text-[13px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]
          ${open ? "text-[var(--tx1)]" : "text-[var(--tx3)] hover:text-[var(--tx1)]"}`,
			children: [/* @__PURE__ */ jsx("span", {
				className: "truncate",
				children: t("sourcesCapsule")
			}), /* @__PURE__ */ jsxs("span", {
				className: "flex flex-none items-center gap-2",
				children: [
					/* @__PURE__ */ jsx(SourceStack, { chips }),
					/* @__PURE__ */ jsx("span", {
						className: "tabular-nums text-[var(--tx2)]",
						children: chips.length
					}),
					/* @__PURE__ */ jsx(ChevronRight, {
						className: `h-4 w-4 text-[var(--tx5)] transition-transform duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "rotate-90" : ""}`,
						strokeWidth: 2.25
					})
				]
			})]
		}), /* @__PURE__ */ jsx("div", {
			className: `grid transition-all duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)]
          ${open ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0"}`,
			children: /* @__PURE__ */ jsx("div", {
				className: "overflow-hidden",
				children: /* @__PURE__ */ jsx("div", {
					className: "max-h-[min(60vh,420px)] overflow-y-auto border-t border-[var(--border2)] p-1.5",
					children: /* @__PURE__ */ jsx("div", {
						className: "grid gap-0.5",
						children: chips.map((c) => /* @__PURE__ */ jsx(SourcePreviewCard, {
							c,
							bare: true,
							onOpenCite: (k) => {
								setOpen(false);
								onOpenCite(k);
							},
							onOpenFile: (k) => {
								setOpen(false);
								onOpenFile(k);
							}
						}, c.kind + c.key))
					})
				})
			})
		})]
	});
}
function MaskedNote() {
	const { t } = useT();
	return /* @__PURE__ */ jsxs("span", {
		className: "mt-1 flex items-center gap-1.5 pr-1 text-[11.5px] text-[var(--tx5)]",
		children: [/* @__PURE__ */ jsx(Lock, {
			className: "h-3 w-3 flex-none",
			strokeWidth: 2.25
		}), t("maskedNote")]
	});
}
function ComposerNote() {
	const { t } = useT();
	return /* @__PURE__ */ jsx("p", {
		className: "pointer-events-none mt-1.5 px-4 text-center text-[11px] text-[var(--tx5)]",
		children: t("composerNote")
	});
}
function PPCBMark({ className = "h-7 w-7", rounded = "rounded-lg" }) {
	return /* @__PURE__ */ jsx("span", {
		className: `inline-flex flex-none overflow-hidden ${rounded} ${className}`,
		children: /* @__PURE__ */ jsxs("svg", {
			viewBox: "0 0 16 16",
			className: "h-full w-full",
			"aria-hidden": "true",
			focusable: "false",
			children: [
				/* @__PURE__ */ jsx("path", {
					d: "M0 0H15.9666V16H0V0Z",
					fill: "#008CCE"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M0 0L4.01676 3.99161L8.00004 0H0Z",
					fill: "#008CCE"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M0 0V8.01677L4.01676 3.99161L0 0Z",
					fill: "#0098D6"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M8.00004 8.01869L4.01676 3.99353L0 8.01869H8.00004Z",
					fill: "#008CCE"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M8.00111 8.01677V0L4.01782 3.99161L8.00111 8.01677Z",
					fill: "#007AC5"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M7.99756 0V8.01677L11.9808 3.99161L7.99756 0Z",
					fill: "#0067B5"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M15.9976 8.01869L11.9808 3.99353L7.99756 8.01869H15.9976Z",
					fill: "#004293"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M0 8.01434L4.01676 12.006L8.00004 8.01434H0Z",
					fill: "#007AC5"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M0 8.01434V15.9976L4.01676 12.006L0 8.01434Z",
					fill: "#0067B5"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M8.00004 15.9995L4.01676 12.0079L0 15.9995H8.00004Z",
					fill: "#0055A6"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M8.00111 15.9976V8.01434L4.01782 12.006L8.00111 15.9976Z",
					fill: "#004898"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M7.99756 8.01434L11.9808 12.006L15.9976 8.01434H7.99756Z",
					fill: "#0B2C85"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M7.99756 8.01434V15.9976L11.9808 12.006L7.99756 8.01434Z",
					fill: "#004293"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M15.9976 15.9976L11.9808 12.006L7.99756 15.9976H15.9976ZM15.9976 15.9976V8.01434L11.9808 12.006L15.9976 15.9976Z",
					fill: "#0B2C85"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M7.99756 0L11.9808 3.99161L15.9976 0H7.99756Z",
					fill: "#0055A6"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M15.9997 8.01677V0L11.9829 3.99161L15.9997 8.01677Z",
					fill: "#004898"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M15.9999 9.99358L10.8785 5.12985L3.11279 12.9118L5.92452 15.763L10.8785 10.8992L15.9999 15.9978V9.99358Z",
					fill: "#FFFFFF"
				})
			]
		})
	});
}
function StageLabel({ children }) {
	return /* @__PURE__ */ jsx("p", {
		className: "text-[11px] font-semibold uppercase tracking-wide text-[var(--tx5)]",
		children
	});
}
function FormatBadge({ format }) {
	const m = FILE_META[format] || {
		label: format.toUpperCase(),
		icon: FileText
	};
	const Icon = m.icon;
	return /* @__PURE__ */ jsxs("span", {
		className: "inline-flex items-center gap-1 rounded bg-[var(--sunken)] px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--tx2)]",
		children: [/* @__PURE__ */ jsx(Icon, {
			className: "h-3 w-3",
			strokeWidth: 2.25
		}), m.label || format]
	});
}
function StatusPill({ status }) {
	const { t } = useT();
	if (status === "parsing") return /* @__PURE__ */ jsxs("span", {
		className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--tx3)]",
		children: [
			/* @__PURE__ */ jsx(Loader2, {
				className: "h-3 w-3 animate-spin",
				strokeWidth: 2.5
			}),
			" ",
			t("statusParsing")
		]
	});
	if (status === "vectorizing") return /* @__PURE__ */ jsxs("span", {
		className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--tx2)]",
		children: [
			/* @__PURE__ */ jsx(Loader2, {
				className: "h-3 w-3 animate-spin",
				strokeWidth: 2.5
			}),
			" ",
			t("statusVectorizing")
		]
	});
	if (status === "failed") return /* @__PURE__ */ jsxs("span", {
		className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--tx4)]",
		children: [
			/* @__PURE__ */ jsx(ShieldAlert, {
				className: "h-3 w-3",
				strokeWidth: 2.5
			}),
			" ",
			t("statusFailed")
		]
	});
	if (status === "superseded") return /* @__PURE__ */ jsxs("span", {
		className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--warn-bg)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--warn-tx)]",
		children: [
			/* @__PURE__ */ jsx(Archive, {
				className: "h-3 w-3",
				strokeWidth: 2.5
			}),
			" ",
			t("statusSuperseded")
		]
	});
	return /* @__PURE__ */ jsxs("span", {
		className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--page)]",
		children: [
			/* @__PURE__ */ jsx(Check, {
				className: "h-3 w-3",
				strokeWidth: 3
			}),
			" ",
			t("statusLive")
		]
	});
}
function PublishPill({ state }) {
	const { t } = useT();
	const look = {
		draft: {
			key: "pubDraft",
			cls: "bg-[var(--sunken)] text-[var(--tx4)]",
			icon: FileText
		},
		pending: {
			key: "pubPending",
			cls: "bg-[var(--warn-bg)] text-[var(--warn-tx)]",
			icon: Clock
		},
		published: {
			key: "pubPublished",
			cls: "bg-[var(--ok-bg)] text-[var(--ok)]",
			icon: Check
		}
	}[state || "draft"];
	const Glyph = look.icon;
	return /* @__PURE__ */ jsxs("span", {
		className: `inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${look.cls}`,
		children: [
			/* @__PURE__ */ jsx(Glyph, {
				className: "h-3 w-3",
				strokeWidth: 2.5
			}),
			" ",
			t(look.key)
		]
	});
}
function Tip({ text, align = "center", children }) {
	const [on, setOn] = useState(false);
	return /* @__PURE__ */ jsxs("span", {
		className: "relative inline-flex cursor-help",
		onMouseEnter: () => setOn(true),
		onMouseLeave: () => setOn(false),
		onFocus: () => setOn(true),
		onBlur: () => setOn(false),
		tabIndex: 0,
		children: [children, /* @__PURE__ */ jsx("span", {
			role: "tooltip",
			className: `pointer-events-none absolute bottom-full z-40 mb-2 w-max max-w-[240px] whitespace-normal rounded-lg bg-[var(--tx1)] px-2.5 py-1.5 text-left text-[12.5px] font-normal leading-[1.45] text-[var(--card)] shadow-lg transition-all duration-150 ease-out
          ${align === "right" ? "right-0" : align === "left" ? "left-0" : "left-1/2 -translate-x-1/2"} ${on ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"}`,
			children: text
		})]
	});
}
var periodOf = (id) => PERIODS.find((p) => p.id === id) || PERIODS[1];
var scaleBy = (n, id) => Math.round(n * periodOf(id).mult);
var trendOf = (t, id) => Math.round(t * periodOf(id).trendMult);
function Trend({ value, invert }) {
	const { t } = useT();
	if (!value) return null;
	const good = invert ? value < 0 : value > 0;
	return /* @__PURE__ */ jsx(Tip, {
		text: t("tipTrend"),
		children: /* @__PURE__ */ jsxs("span", {
			className: `inline-flex items-center gap-0.5 text-[13px] font-medium tabular-nums ${good ? "text-[#3FA37A]" : "text-[var(--tx4)]"}`,
			children: [
				value > 0 ? "+" : "−",
				Math.abs(value),
				"%"
			]
		})
	});
}
function Sparkline({ points, rising }) {
	const max = Math.max(...points);
	const min = Math.min(...points);
	const span = max - min || 1;
	const d = points.map((p, i) => `${i / (points.length - 1) * 60},${16 - (p - min) / span * 14}`).join(" ");
	return /* @__PURE__ */ jsx("svg", {
		viewBox: "0 0 60 18",
		className: "h-4 w-[60px] flex-none overflow-visible",
		"aria-hidden": "true",
		children: /* @__PURE__ */ jsx("polyline", {
			points: d,
			fill: "none",
			stroke: rising ? "#3FA37A" : "var(--tx5)",
			strokeWidth: "1.5",
			strokeLinecap: "round",
			strokeLinejoin: "round"
		})
	});
}
function PeriodPicker({ value, onChange }) {
	const { L } = useT();
	return /* @__PURE__ */ jsx("div", {
		className: "inline-flex flex-none items-center rounded-full border border-[var(--border)] bg-[var(--card)] p-0.5",
		children: PERIODS.map((p) => {
			const on = p.id === value;
			return /* @__PURE__ */ jsx("button", {
				type: "button",
				onClick: () => onChange(p.id),
				"aria-pressed": on,
				className: `rounded-full px-3 py-1 text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
              ${on ? "bg-[var(--sunken)] text-[var(--tx1)]" : "text-[var(--tx4)] hover:text-[var(--tx1)]"}`,
				children: L(p.label)
			}, p.id);
		})
	});
}
function HeadlineStrip({ period, busy }) {
	const { t, L } = useT();
	return /* @__PURE__ */ jsx("div", {
		className: `grid gap-2.5 transition-opacity duration-200 sm:grid-cols-2 lg:grid-cols-4 ${busy ? "opacity-40" : "opacity-100"}`,
		children: HEADLINE.map((h) => /* @__PURE__ */ jsxs("div", {
			className: "rounded-xl bg-[var(--card)] px-4 py-3.5 ring-1 ring-inset ring-[var(--border)]",
			children: [/* @__PURE__ */ jsx("p", {
				className: "truncate text-[13px] text-[var(--tx4)]",
				title: L(h.label),
				children: L(h.label)
			}), /* @__PURE__ */ jsxs("p", {
				className: "mt-1.5 flex items-baseline gap-2",
				children: [/* @__PURE__ */ jsx(Tip, {
					text: t(h.tipKey),
					align: "left",
					children: /* @__PURE__ */ jsxs("span", {
						className: "text-[22px] font-semibold tabular-nums tracking-tight text-[var(--tx1)]",
						children: [h.rate ? h.base : scaleBy(h.base, period).toLocaleString(), h.suffix || ""]
					})
				}), /* @__PURE__ */ jsx(Trend, {
					value: trendOf(h.trend, period),
					invert: h.tone === "warn"
				})]
			})]
		}, h.key))
	});
}
function SystemStatusLine() {
	const { t, L } = useT();
	const live = useIndex();
	return /* @__PURE__ */ jsxs("p", {
		className: "mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[var(--tx5)]",
		children: [/* @__PURE__ */ jsxs("span", {
			className: "inline-flex items-center gap-1.5",
			children: [/* @__PURE__ */ jsx("span", { className: "h-1.5 w-1.5 rounded-full bg-[#3FA37A]" }), t("systemStatus")]
		}), ADMIN_METRICS.map((m) => /* @__PURE__ */ jsxs("span", {
			className: "inline-flex items-center gap-1.5 before:text-[var(--tx6)] before:content-['·']",
			children: [L(m.label), /* @__PURE__ */ jsx("span", {
				className: "text-[var(--tx3)]",
				children: m.tone === "count" ? (1047 + live.length).toLocaleString() : L(m.value)
			})]
		}, m.key))]
	});
}
function IngestZone({ onAdd, onPreset, bare }) {
	const { t, L } = useT();
	const [over, setOver] = useState(false);
	const [dept, setDept] = useState(DEPARTMENTS[0]);
	const [sens, setSens] = useState(SENSITIVITY[1]);
	const [version, setVersion] = useState("v1.0");
	const [effective, setEffective] = useState("2026-09-01");
	const [expires, setExpires] = useState("");
	const [access, setAccess] = useState(() => /* @__PURE__ */ new Set(["branch"]));
	const fileRef = useRef(null);
	const meta = {
		dept,
		sens,
		version,
		effective,
		expires,
		access: [...access]
	};
	const toggleGroup = (id) => setAccess((prev) => {
		const next = new Set(prev);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		return next;
	});
	const accept = (files) => {
		const list = Array.from(files || []).slice(0, 6);
		if (!list.length) return;
		onAdd(list.map((f) => f.name), meta);
	};
	return /* @__PURE__ */ jsxs("section", {
		className: bare ? "" : "mt-6",
		children: [
			!bare && /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx(StageLabel, { children: t("stagePopulate") }), /* @__PURE__ */ jsx("h2", {
				className: "mt-0.5 text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
				children: t("ingestTitle")
			})] }),
			/* @__PURE__ */ jsxs("div", {
				onDragOver: (e) => {
					e.preventDefault();
					setOver(true);
				},
				onDragLeave: () => setOver(false),
				onDrop: (e) => {
					e.preventDefault();
					setOver(false);
					accept(e.dataTransfer.files);
				},
				className: `mt-2.5 flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors
          ${over ? "border-[var(--tx3)] bg-[var(--sunken)]" : "border-[var(--border3)] bg-[var(--card)]"}`,
				children: [
					/* @__PURE__ */ jsx(UploadCloud, {
						className: "h-6 w-6 text-[var(--tx5)]",
						strokeWidth: 1.75
					}),
					/* @__PURE__ */ jsx("p", {
						className: "mt-2.5 text-[14px] font-medium text-[var(--tx1)]",
						children: t("ingestHint")
					}),
					/* @__PURE__ */ jsx("p", {
						className: "mt-1 text-[13px] text-[var(--tx5)]",
						children: t("ingestFormats")
					}),
					/* @__PURE__ */ jsxs("span", {
						className: "mt-3 flex flex-wrap items-center justify-center gap-2",
						children: [/* @__PURE__ */ jsxs("button", {
							type: "button",
							onClick: () => onPreset(meta),
							className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2",
							children: [/* @__PURE__ */ jsx(Plus, {
								className: "h-3.5 w-3.5",
								strokeWidth: 2.5
							}), t("ingestPreset")]
						}), /* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: () => fileRef.current && fileRef.current.click(),
							className: "rounded-full bg-[var(--sunken)] px-3.5 py-2 text-[13.5px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
							children: t("browseFiles")
						})]
					}),
					/* @__PURE__ */ jsx("input", {
						ref: fileRef,
						type: "file",
						multiple: true,
						className: "hidden",
						accept: ".html,.pdf,.xlsx,.docx,.jpg,.jpeg,.png",
						onChange: (e) => {
							accept(e.target.files);
							e.target.value = "";
						}
					})
				]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "mt-2.5 grid gap-2.5 sm:grid-cols-2",
				children: [/* @__PURE__ */ jsxs("label", {
					className: "block",
					children: [/* @__PURE__ */ jsx("span", {
						className: "mb-1 block text-[13px] font-medium text-[var(--tx4)]",
						children: t("department")
					}), /* @__PURE__ */ jsx("select", {
						value: dept,
						onChange: (e) => setDept(e.target.value),
						className: "block w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] focus:outline-none focus:ring-[var(--focus)]",
						children: DEPARTMENTS.map((d) => /* @__PURE__ */ jsx("option", { children: L(d) }, d))
					})]
				}), /* @__PURE__ */ jsxs("label", {
					className: "block",
					children: [/* @__PURE__ */ jsx("span", {
						className: "mb-1 block text-[13px] font-medium text-[var(--tx4)]",
						children: t("sensitivity")
					}), /* @__PURE__ */ jsx("select", {
						value: sens,
						onChange: (e) => setSens(e.target.value),
						className: "block w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] focus:outline-none focus:ring-[var(--focus)]",
						children: SENSITIVITY.map((x) => /* @__PURE__ */ jsx("option", {
							value: x,
							children: t("cls" + x)
						}, x))
					})]
				})]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "mt-2.5 grid gap-2.5 sm:grid-cols-3",
				children: [
					/* @__PURE__ */ jsxs("label", {
						className: "block",
						children: [/* @__PURE__ */ jsx("span", {
							className: "mb-1 block text-[13px] font-medium text-[var(--tx4)]",
							children: t("fieldVersion")
						}), /* @__PURE__ */ jsx("input", {
							value: version,
							onChange: (e) => setVersion(e.target.value),
							className: "block w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] focus:outline-none focus:ring-[var(--focus)]"
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block",
						children: [/* @__PURE__ */ jsx("span", {
							className: "mb-1 block text-[13px] font-medium text-[var(--tx4)]",
							children: t("fieldEffective")
						}), /* @__PURE__ */ jsx("input", {
							type: "date",
							value: effective,
							onChange: (e) => setEffective(e.target.value),
							className: "block w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] focus:outline-none focus:ring-[var(--focus)]"
						})]
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "block",
						children: [/* @__PURE__ */ jsx("span", {
							className: "mb-1 block text-[13px] font-medium text-[var(--tx4)]",
							children: t("fieldExpires")
						}), /* @__PURE__ */ jsx("input", {
							type: "date",
							value: expires,
							onChange: (e) => setExpires(e.target.value),
							className: "block w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border)] focus:outline-none focus:ring-[var(--focus)]"
						})]
					})
				]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "mt-3",
				children: [
					/* @__PURE__ */ jsx("p", {
						className: "text-[13px] font-medium text-[var(--tx4)]",
						children: t("fieldAccess")
					}),
					/* @__PURE__ */ jsx("p", {
						className: "mt-0.5 text-[12.5px] text-[var(--tx5)]",
						children: t("fieldAccessHint")
					}),
					/* @__PURE__ */ jsx("div", {
						className: "mt-2 flex flex-wrap gap-1.5",
						children: ACCESS_GROUPS.map((g) => {
							const on = access.has(g.id);
							return /* @__PURE__ */ jsxs("button", {
								type: "button",
								onClick: () => toggleGroup(g.id),
								"aria-pressed": on,
								className: `inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                  ${on ? "bg-[var(--tx1)] text-[var(--page)]" : "bg-[var(--sunken)] text-[var(--tx3)] hover:text-[var(--tx1)]"}`,
								children: [on ? /* @__PURE__ */ jsx(Check, {
									className: "h-3.5 w-3.5 flex-none",
									strokeWidth: 2.75
								}) : /* @__PURE__ */ jsx(Plus, {
									className: "h-3.5 w-3.5 flex-none",
									strokeWidth: 2.25
								}), L(g.label)]
							}, g.id);
						})
					}),
					access.size === 0 && /* @__PURE__ */ jsx("p", {
						className: "mt-2 text-[12.5px] text-[var(--warn-tx)]",
						children: t("fieldAccessNone")
					})
				]
			})
		]
	});
}
function TopSopsPanel({ period, busy }) {
	const { t, L } = useT();
	const max = Math.max(...TOP_SOPS.map((x) => x.queries));
	return /* @__PURE__ */ jsxs("section", {
		className: "rounded-xl bg-[var(--card)] px-5 py-4 ring-1 ring-inset ring-[var(--border)]",
		children: [
			/* @__PURE__ */ jsx("h2", {
				className: "text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
				children: t("topSops")
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-0.5 text-[15px] text-[var(--tx4)]",
				children: t("topSopsSub")
			}),
			/* @__PURE__ */ jsx("div", {
				className: `mt-2 transition-opacity duration-200 ${busy ? "opacity-40" : "opacity-100"}`,
				children: TOP_SOPS.map((x, i) => /* @__PURE__ */ jsxs("div", {
					className: "flex items-center gap-3 py-2.5",
					children: [
						/* @__PURE__ */ jsxs("span", {
							className: "w-5 flex-none text-[13px] font-semibold tabular-nums text-[var(--tx5)]",
							children: ["#", x.rank]
						}),
						/* @__PURE__ */ jsxs("span", {
							className: "min-w-0 flex-1",
							children: [/* @__PURE__ */ jsx("span", {
								className: "block truncate text-[14px] font-medium text-[var(--tx1)]",
								children: L(x.topic)
							}), /* @__PURE__ */ jsx("span", {
								className: "mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--sunken)]",
								children: /* @__PURE__ */ jsx("span", {
									className: "block h-full rounded-full bg-[var(--focus)] transition-[width] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]",
									style: { width: `${x.queries / max * 100}%` }
								})
							})]
						}),
						/* @__PURE__ */ jsx(Sparkline, {
							points: x.series,
							rising: x.trend > 0
						}),
						/* @__PURE__ */ jsx("span", {
							className: "flex w-16 flex-none justify-end text-[14px] tabular-nums text-[var(--tx2)]",
							children: /* @__PURE__ */ jsx(Tip, {
								text: t("tipSopQueries"),
								align: "right",
								children: scaleBy(x.queries, period).toLocaleString()
							})
						}),
						/* @__PURE__ */ jsx("span", {
							className: "w-12 flex-none text-right",
							children: /* @__PURE__ */ jsx(Trend, { value: trendOf(x.trend, period) })
						})
					]
				}, x.rank))
			})
		]
	});
}
function BranchActivityPanel({ period, busy }) {
	const { t, L } = useT();
	const max = Math.max(...BRANCH_ACTIVITY.map((b) => b.queries));
	const total = BRANCH_ACTIVITY.reduce((n, b) => n + b.queries, 0);
	return /* @__PURE__ */ jsxs("section", {
		className: "rounded-xl bg-[var(--card)] px-5 py-4 ring-1 ring-inset ring-[var(--border)]",
		children: [
			/* @__PURE__ */ jsx("h2", {
				className: "text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
				children: t("branchActivity")
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-0.5 text-[15px] text-[var(--tx4)]",
				children: t("branchActivitySub")
			}),
			/* @__PURE__ */ jsx("div", {
				className: `mt-2 transition-opacity duration-200 ${busy ? "opacity-40" : "opacity-100"}`,
				children: BRANCH_ACTIVITY.map((b, i) => /* @__PURE__ */ jsxs("div", {
					className: "flex items-center gap-3 py-2.5",
					children: [
						/* @__PURE__ */ jsx("span", {
							className: "w-28 flex-none truncate text-[14px] font-medium text-[var(--tx1)] xl:w-36",
							children: L(b.branch)
						}),
						/* @__PURE__ */ jsx("span", {
							className: "h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--sunken)]",
							children: /* @__PURE__ */ jsx("span", {
								className: "block h-full rounded-full bg-[var(--focus)] transition-[width] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]",
								style: { width: `${b.queries / max * 100}%` }
							})
						}),
						/* @__PURE__ */ jsx("span", {
							className: "flex w-16 flex-none justify-end text-[14px] tabular-nums text-[var(--tx2)]",
							children: /* @__PURE__ */ jsx(Tip, {
								text: t("tipBranchQueries"),
								align: "right",
								children: scaleBy(b.queries, period).toLocaleString()
							})
						}),
						/* @__PURE__ */ jsx("span", {
							className: "flex w-12 flex-none justify-end text-[13px] tabular-nums text-[var(--tx5)]",
							children: /* @__PURE__ */ jsxs(Tip, {
								text: t("tipBranchShare"),
								align: "right",
								children: [Math.round(b.queries / total * 100), "%"]
							})
						})
					]
				}, b.branch))
			})
		]
	});
}
function KnowledgeGapPanel({ requests, onRequest }) {
	const { t, L } = useT();
	const head = "whitespace-nowrap py-1.5 pr-4 text-left text-[12px] font-medium uppercase tracking-wide text-[var(--tx5)]";
	const cell = "py-1.5 pr-4 text-[14px]";
	return /* @__PURE__ */ jsxs("section", {
		className: "mt-7 pb-10",
		children: [
			/* @__PURE__ */ jsx("h2", {
				className: "text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
				children: t("knowledgeGaps")
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-0.5 text-[15px] text-[var(--tx4)]",
				children: t("knowledgeGapsSub")
			}),
			/* @__PURE__ */ jsx("div", {
				className: "mt-2 overflow-x-auto",
				children: /* @__PURE__ */ jsxs("table", {
					className: "w-full border-collapse",
					children: [/* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsx("tr", {
						className: "border-b border-[var(--border)]",
						children: [
							t("colQuery"),
							t("colConfidence"),
							t("colHits"),
							t("colOwner"),
							t("colAction")
						].map((h) => /* @__PURE__ */ jsx("th", {
							className: head,
							children: h
						}, h))
					}) }), /* @__PURE__ */ jsx("tbody", { children: KNOWLEDGE_GAPS.map((g) => {
						const state = requests[g.query];
						return /* @__PURE__ */ jsxs("tr", {
							className: "border-b border-[var(--border)] last:border-0",
							children: [
								/* @__PURE__ */ jsx("td", {
									className: `${cell} text-[var(--tx1)]`,
									children: L(g.query)
								}),
								/* @__PURE__ */ jsx("td", {
									className: cell,
									children: /* @__PURE__ */ jsxs("span", {
										className: "flex items-center gap-2",
										children: [/* @__PURE__ */ jsx("span", {
											className: "h-1.5 w-16 overflow-hidden rounded-full bg-[var(--sunken)]",
											children: /* @__PURE__ */ jsx("span", {
												className: "block h-full rounded-full bg-[#C98A4F]",
												style: { width: `${g.confidence * 100}%` }
											})
										}), /* @__PURE__ */ jsx(Tip, {
											text: t("tipConfidence"),
											children: /* @__PURE__ */ jsxs("span", {
												className: "text-[13px] tabular-nums text-[var(--tx3)]",
												children: [Math.round(g.confidence * 100), "%"]
											})
										})]
									})
								}),
								/* @__PURE__ */ jsx("td", {
									className: `${cell} tabular-nums text-[var(--tx3)]`,
									children: /* @__PURE__ */ jsx(Tip, {
										text: t("tipHits"),
										children: g.hits
									})
								}),
								/* @__PURE__ */ jsx("td", {
									className: `whitespace-nowrap ${cell} text-[var(--tx3)]`,
									children: L(g.owner)
								}),
								/* @__PURE__ */ jsx("td", {
									className: `whitespace-nowrap ${cell}`,
									children: state === "sent" ? /* @__PURE__ */ jsxs("span", {
										className: "inline-flex items-center gap-1.5 text-[13px] text-[var(--tx4)]",
										children: [/* @__PURE__ */ jsx(Check, {
											className: "h-4 w-4 flex-none text-[var(--tx1)]",
											strokeWidth: 2.5
										}), t("requested")]
									}) : state === "sending" ? /* @__PURE__ */ jsxs("span", {
										className: "inline-flex items-center gap-1.5 text-[13px] text-[var(--tx4)]",
										children: [/* @__PURE__ */ jsx(Loader2, {
											className: "h-4 w-4 flex-none animate-spin",
											strokeWidth: 2.5
										}), t("requesting")]
									}) : /* @__PURE__ */ jsx("button", {
										type: "button",
										onClick: () => onRequest(g.query),
										title: `${t("routesTo")} ${L(g.owner)}`,
										className: "rounded-full bg-[var(--sunken)] px-3 py-1 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
										children: t("requestSop")
									})
								})
							]
						}, g.query);
					}) })]
				})
			})
		]
	});
}
function SetupDialog({ step, onClose, onConfirm }) {
	const { t, L } = useT();
	const ref = useDismiss(true, onClose);
	const c = step && step.confirm;
	const [extra, setExtra] = useState([]);
	const staged = c && c.files || [];
	const choosable = c && c.kind === "files" ? [...staged, ...extra] : c && c.kind === "rules" && step.rows || [];
	const keyOf = (x) => x.name || x.a;
	const [picked, setPicked] = useState(() => new Set(staged.map(keyOf)));
	const [over, setOver] = useState(false);
	const fileRef = useRef(null);
	const fmtSize = (bytes) => bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + " KB" : (bytes / 1048576).toFixed(1) + " MB";
	const accept = (list) => {
		const incoming = Array.from(list || []).slice(0, 12);
		if (!incoming.length) return;
		setExtra((prev) => {
			const seen = /* @__PURE__ */ new Set([...staged.map(keyOf), ...prev.map(keyOf)]);
			const fresh = [];
			for (const f of incoming) {
				if (seen.has(f.name)) continue;
				seen.add(f.name);
				fresh.push({
					name: f.name,
					value: fmtSize(f.size)
				});
			}
			if (fresh.length) setPicked((p) => {
				const next = new Set(p);
				fresh.forEach((f) => next.add(f.name));
				return next;
			});
			return [...prev, ...fresh];
		});
	};
	const [test, setTest] = useState("idle");
	const timer = useRef(null);
	useEffect(() => () => {
		if (timer.current) clearTimeout(timer.current);
	}, []);
	if (!c) return null;
	const runTest = () => {
		setTest("busy");
		timer.current = setTimeout(() => setTest("ok"), 900);
	};
	const toggle = (name) => setPicked((prev) => {
		const next = new Set(prev);
		if (next.has(name)) next.delete(name);
		else next.add(name);
		return next;
	});
	const blocked = choosable.length > 0 && picked.size === 0;
	return /* @__PURE__ */ jsxs("div", {
		className: "fixed inset-0 z-50 flex items-center justify-center p-4",
		children: [/* @__PURE__ */ jsx("div", {
			className: "absolute inset-0 bg-[#000000]/60",
			"aria-hidden": "true"
		}), /* @__PURE__ */ jsxs("div", {
			ref,
			role: "dialog",
			"aria-modal": "true",
			"aria-label": L(c.title),
			className: "relative max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--border3)] bg-[var(--card)] shadow-2xl",
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "px-5 pb-4 pt-4.5",
					children: [/* @__PURE__ */ jsx("p", {
						className: "text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
						children: L(c.title)
					}), /* @__PURE__ */ jsx("p", {
						className: "mt-1.5 text-[14px] leading-[1.55] text-[var(--tx4)]",
						children: L(c.body)
					})]
				}),
				c.explain && /* @__PURE__ */ jsxs("div", {
					className: "mx-5 mb-4",
					children: [
						/* @__PURE__ */ jsx("p", {
							className: "mb-2 text-[12.5px] font-semibold uppercase tracking-wide text-[var(--tx5)]",
							children: t("howItWorks")
						}),
						/* @__PURE__ */ jsx("ol", {
							className: "space-y-2",
							children: c.explain.map((e, i) => /* @__PURE__ */ jsxs("li", {
								className: "flex gap-2.5",
								children: [/* @__PURE__ */ jsx("span", {
									className: "mt-px flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[var(--sunken)] text-[12px] font-semibold tabular-nums text-[var(--tx3)]",
									children: i + 1
								}), /* @__PURE__ */ jsx("span", {
									className: "text-[13.5px] leading-[1.55] text-[var(--tx3)]",
									children: L(e.text)
								})]
							}, i))
						}),
						c.limit && /* @__PURE__ */ jsxs("p", {
							className: "mt-2.5 flex gap-2 rounded-lg bg-[var(--sunken)] px-3 py-2 text-[13px] leading-[1.5] text-[var(--tx4)]",
							children: [/* @__PURE__ */ jsx(Lock, {
								className: "mt-0.5 h-4 w-4 flex-none text-[var(--tx5)]",
								strokeWidth: 2.25
							}), L(c.limit)]
						})
					]
				}),
				c.kind === "fields" && /* @__PURE__ */ jsx("dl", {
					className: "mx-5 mb-4",
					children: c.fields.map((f, i) => /* @__PURE__ */ jsxs("div", {
						className: `flex items-baseline justify-between gap-3 py-2 ${i ? "border-t border-[var(--border3)]" : ""}`,
						children: [/* @__PURE__ */ jsx("dt", {
							className: "flex-none text-[13.5px] text-[var(--tx4)]",
							children: L(f.label)
						}), /* @__PURE__ */ jsx("dd", {
							className: "min-w-0 truncate text-right font-mono text-[13px] text-[var(--tx2)]",
							children: L(f.value)
						})]
					}, f.label))
				}),
				c.kind === "files" && /* @__PURE__ */ jsx("ul", {
					className: "mx-5 mb-3",
					children: choosable.map((f, i) => {
						const on = picked.has(f.name);
						return /* @__PURE__ */ jsx("li", {
							className: i ? "border-t border-[var(--border3)]" : "",
							children: /* @__PURE__ */ jsxs("button", {
								type: "button",
								onClick: () => toggle(f.name),
								"aria-pressed": on,
								className: "flex w-full items-center gap-2.5 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
								children: [
									/* @__PURE__ */ jsx("span", {
										className: `flex h-4.5 w-4.5 flex-none items-center justify-center rounded border transition-colors
                      ${on ? "border-[var(--tx1)] bg-[var(--tx1)]" : "border-[var(--border3)]"}`,
										children: on && /* @__PURE__ */ jsx(Check, {
											className: "h-3.5 w-3.5 text-[var(--page)]",
											strokeWidth: 3.5
										})
									}),
									/* @__PURE__ */ jsx("span", {
										className: "min-w-0 flex-1 truncate text-[13.5px] text-[var(--tx2)]",
										children: f.name
									}),
									/* @__PURE__ */ jsx("span", {
										className: "flex-none text-[12.5px] tabular-nums text-[var(--tx5)]",
										children: f.value
									})
								]
							})
						}, f.name);
					})
				}),
				c.kind === "files" && /* @__PURE__ */ jsxs("div", {
					onDragOver: (e) => {
						e.preventDefault();
						setOver(true);
					},
					onDragLeave: () => setOver(false),
					onDrop: (e) => {
						e.preventDefault();
						setOver(false);
						accept(e.dataTransfer.files);
					},
					className: `mx-5 mb-4 flex flex-col items-center rounded-lg border border-dashed px-4 py-4 text-center transition-colors
              ${over ? "border-[var(--tx4)] bg-[var(--sunken)]" : "border-[var(--border3)]"}`,
					children: [
						/* @__PURE__ */ jsx(UploadCloud, {
							className: "h-5 w-5 text-[var(--tx5)]",
							strokeWidth: 1.75
						}),
						/* @__PURE__ */ jsx("p", {
							className: "mt-1.5 text-[13px] leading-[1.5] text-[var(--tx4)]",
							children: t("setupDropHint")
						}),
						/* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: () => fileRef.current && fileRef.current.click(),
							className: "mt-2 rounded-full bg-[var(--sunken)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
							children: t("browseFiles")
						}),
						/* @__PURE__ */ jsx("input", {
							ref: fileRef,
							type: "file",
							multiple: true,
							className: "hidden",
							accept: ".html,.pdf,.xlsx,.docx,.jpg,.jpeg,.png",
							onChange: (e) => {
								accept(e.target.files);
								e.target.value = "";
							}
						})
					]
				}),
				c.kind === "rules" && /* @__PURE__ */ jsx("ul", {
					className: "mx-5 mb-4",
					children: step.rows.map((r, i) => {
						const on = picked.has(r.a);
						return /* @__PURE__ */ jsx("li", {
							className: i ? "border-t border-[var(--border3)]" : "",
							children: /* @__PURE__ */ jsxs("button", {
								type: "button",
								onClick: () => toggle(r.a),
								"aria-pressed": on,
								className: "flex w-full items-center gap-2.5 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
								children: [
									/* @__PURE__ */ jsx("span", {
										className: `flex h-4.5 w-4.5 flex-none items-center justify-center rounded border transition-colors
                      ${on ? "border-[var(--tx1)] bg-[var(--tx1)]" : "border-[var(--border3)]"}`,
										children: on && /* @__PURE__ */ jsx(Check, {
											className: "h-3.5 w-3.5 text-[var(--page)]",
											strokeWidth: 3.5
										})
									}),
									/* @__PURE__ */ jsx("span", {
										className: `flex-none text-[13.5px] font-medium transition-colors ${on ? "text-[var(--tx2)]" : "text-[var(--tx5)]"}`,
										children: L(r.a)
									}),
									/* @__PURE__ */ jsx("span", {
										className: "min-w-0 flex-1 truncate text-right text-[13px] text-[var(--tx5)]",
										children: L(r.b)
									})
								]
							})
						}, r.a);
					})
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "flex items-center justify-between gap-2 border-t border-[var(--border3)] px-5 py-3",
					children: [c.test ? /* @__PURE__ */ jsxs("button", {
						type: "button",
						onClick: runTest,
						disabled: test === "busy",
						className: "inline-flex items-center gap-1.5 text-[13.5px] text-[var(--tx4)] transition-colors hover:text-[var(--tx1)] disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
						children: [
							test === "busy" && /* @__PURE__ */ jsx(Loader2, {
								className: "h-4 w-4 animate-spin",
								strokeWidth: 2.5
							}),
							test === "ok" && /* @__PURE__ */ jsx(CheckCircle2, {
								className: "h-4 w-4 text-[var(--tx1)]",
								strokeWidth: 2.25
							}),
							/* @__PURE__ */ jsx("span", {
								className: test === "ok" ? "text-[var(--tx2)]" : "",
								children: test === "ok" ? L(c.tested) : test === "busy" ? L(c.testing) : L(c.test)
							})
						]
					}) : /* @__PURE__ */ jsx("span", {}), /* @__PURE__ */ jsxs("span", {
						className: "flex flex-none items-center gap-1.5",
						children: [/* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: onClose,
							className: "rounded-full px-3 py-1.5 text-[14px] text-[var(--tx4)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
							children: t("setupCancel")
						}), /* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: () => onConfirm(choosable.length > 0 ? [...picked] : null),
							disabled: blocked,
							className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-1.5 text-[14px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2",
							children: choosable.length > 0 ? `${L(c.cta)} (${picked.size})` : L(c.cta)
						})]
					})]
				})
			]
		})]
	});
}
function ActivityLog({ lines, running, pct }) {
	const { t } = useT();
	const [open, setOpen] = useState(false);
	const feed = useRef(null);
	useEffect(() => {
		const el = feed.current;
		if (el) el.scrollTop = el.scrollHeight;
	}, [lines.length]);
	return /* @__PURE__ */ jsxs("section", {
		className: "flex max-h-[320px] flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card2)]",
		children: [
			/* @__PURE__ */ jsxs("button", {
				type: "button",
				onClick: () => setOpen((v) => !v),
				"aria-expanded": open,
				className: "flex w-full flex-none items-center justify-between gap-3 px-4 py-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]",
				children: [/* @__PURE__ */ jsx("span", {
					className: "min-w-0 truncate text-[14px] font-medium text-[var(--tx2)]",
					children: t("activityTitle")
				}), /* @__PURE__ */ jsxs("span", {
					className: "flex flex-none items-center gap-2",
					children: [running && /* @__PURE__ */ jsx("span", {
						className: "text-[13px] tabular-nums text-[var(--tx5)]",
						children: `${t("activityWorking")} · ${pct}%`
					}), /* @__PURE__ */ jsx(ChevronRight, {
						className: `h-4 w-4 text-[var(--tx5)] transition-transform duration-[180ms] ${open ? "rotate-90" : ""}`,
						strokeWidth: 2.5
					})]
				})]
			}),
			running && /* @__PURE__ */ jsx("div", {
				className: "h-0.5 flex-none bg-[var(--sunken)]",
				children: /* @__PURE__ */ jsx("div", {
					className: "h-full bg-[var(--focus)] transition-[width] duration-300 ease-out",
					style: { width: pct + "%" }
				})
			}),
			/* @__PURE__ */ jsx("div", {
				className: `grid min-h-0 transition-all duration-[180ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`,
				children: /* @__PURE__ */ jsx("div", {
					className: "min-h-0 overflow-hidden",
					children: /* @__PURE__ */ jsx("div", {
						ref: feed,
						className: "max-h-[264px] overflow-y-auto px-4 pb-3",
						children: lines.length === 0 ? /* @__PURE__ */ jsx("p", {
							className: "text-[13px] text-[var(--tx6)]",
							children: t("activityEmpty")
						}) : lines.map((l) => /* @__PURE__ */ jsxs("p", {
							className: "flex gap-2.5 font-mono text-[12.5px] leading-[1.75]",
							children: [/* @__PURE__ */ jsx("span", {
								className: "flex-none tabular-nums text-[var(--tx6)]",
								children: l.time
							}), /* @__PURE__ */ jsx("span", {
								className: l.kind === "ok" ? "text-[var(--tx1)]" : "text-[var(--tx4)]",
								children: l.text
							})]
						}, l.id))
					})
				})
			})
		]
	});
}
function SetupStep({ step, n, state, busy, rowsDone, latest, choice, last, onRun }) {
	const { t, L } = useT();
	const Icon = step.icon;
	const isDone = state === "done";
	const isNow = state === "current";
	const active = (step.rows || []).filter((r) => !choice || choice.includes(r.a));
	return /* @__PURE__ */ jsxs("li", {
		className: `relative flex items-start gap-3 transition-opacity duration-300 ease-out
        ${last ? "" : isNow ? "pb-7" : "pb-5"} ${state === "todo" ? "opacity-55" : "opacity-100"}`,
		children: [
			!last && /* @__PURE__ */ jsx("span", {
				"aria-hidden": "true",
				className: `absolute left-3.5 top-8 -ml-px h-[calc(100%-2rem)] w-0.5 rounded-full transition-colors duration-300
            ${isDone ? "bg-[var(--tx1)]" : "bg-[var(--border3)]"}`
			}),
			/* @__PURE__ */ jsx("span", {
				className: `relative z-10 flex h-7 w-7 flex-none items-center justify-center rounded-full transition-all duration-300 ease-out
          ${isDone ? "bg-[var(--tx1)] text-[var(--page)]" : isNow ? "bg-[var(--card)] text-[var(--tx1)] ring-2 ring-[var(--tx1)]" : "bg-[var(--sunken)] text-[var(--tx5)]"}`,
				children: isDone ? /* @__PURE__ */ jsx(Check, {
					className: "h-4 w-4",
					strokeWidth: 3
				}) : /* @__PURE__ */ jsx(Icon, {
					className: "h-4 w-4",
					strokeWidth: 2
				})
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "min-w-0 flex-1",
				children: [
					/* @__PURE__ */ jsxs("p", {
						className: "flex items-baseline gap-1.5 text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
						children: [/* @__PURE__ */ jsx("span", {
							className: `flex-none tabular-nums transition-colors duration-300 ${isDone || isNow ? "text-[var(--tx1)]" : "text-[var(--tx5)]"}`,
							children: `${n}.`
						}), L(step.title)]
					}),
					/* @__PURE__ */ jsx("div", {
						className: `grid transition-all duration-[340ms] ease-[cubic-bezier(0.32,0.72,0,1)]
            ${isDone ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`,
						children: /* @__PURE__ */ jsx("div", {
							className: "overflow-hidden",
							children: /* @__PURE__ */ jsxs("p", {
								className: "mt-1 text-[15px] text-[var(--tx4)]",
								children: [L(step.done).replace("{n}", String(choice ? choice.length : (step.rows || []).length)), choice && step.rows && choice.length !== step.rows.length && /* @__PURE__ */ jsx("span", {
									className: "text-[var(--tx5)]",
									children: ` · ${choice.length} ${t("of")} ${step.rows.length} ${t("setupEnabled")}`
								})]
							})
						})
					}),
					/* @__PURE__ */ jsx("div", {
						className: `grid transition-all duration-[340ms] ease-[cubic-bezier(0.32,0.72,0,1)]
            ${isNow ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`,
						children: /* @__PURE__ */ jsxs("div", {
							className: "overflow-hidden",
							children: [
								/* @__PURE__ */ jsx("p", {
									className: "mt-1 text-[15px] leading-[1.55] text-[var(--tx4)]",
									children: L(step.body)
								}),
								step.rows && /* @__PURE__ */ jsx("ul", {
									className: "mt-3",
									children: step.rows.map((r, i) => {
										const skipped = !!choice && !choice.includes(r.a);
										const pos = active.indexOf(r);
										const ok = !skipped && pos > -1 && pos < rowsDone;
										return /* @__PURE__ */ jsxs("li", {
											className: `flex items-center justify-between gap-3 py-2 transition-colors duration-300 ${i ? "border-t border-[var(--border)]" : ""}`,
											children: [/* @__PURE__ */ jsxs("span", {
												className: `flex min-w-0 items-center gap-2 ${skipped ? "opacity-45" : ""}`,
												children: [skipped ? /* @__PURE__ */ jsx(Ban, {
													className: "h-4 w-4 flex-none text-[var(--tx6)]",
													strokeWidth: 2
												}) : ok ? /* @__PURE__ */ jsx(Check, {
													className: "h-4 w-4 flex-none text-[var(--tx1)]",
													strokeWidth: 3
												}) : !skipped && busy && pos === rowsDone ? /* @__PURE__ */ jsx(Loader2, {
													className: "h-4 w-4 flex-none animate-spin text-[var(--tx3)]",
													strokeWidth: 2.5
												}) : /* @__PURE__ */ jsx(Circle, {
													className: "h-4 w-4 flex-none text-[var(--tx6)]",
													strokeWidth: 2
												}), /* @__PURE__ */ jsx("span", {
													className: "truncate text-[14px] font-medium text-[var(--tx2)]",
													children: L(r.a)
												})]
											}), /* @__PURE__ */ jsx("span", {
												className: `min-w-0 truncate text-right text-[13.5px] ${skipped ? "text-[var(--tx6)]" : ok ? "text-[var(--tx3)]" : "text-[var(--tx5)]"}`,
												children: skipped ? t("setupNotEnabled") : ok ? L(r.result) : L(r.b)
											})]
										}, r.a);
									})
								}),
								/* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx("button", {
									type: "button",
									onClick: onRun,
									disabled: busy,
									className: "mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-2 text-[15px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2",
									children: busy ? /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx(Loader2, {
										className: "h-4 w-4 animate-spin",
										strokeWidth: 2.5
									}), t("setupRunning")] }) : /* @__PURE__ */ jsx(Fragment, { children: L(step.cta) })
								}), busy && latest && /* @__PURE__ */ jsx("p", {
									className: "mt-2 truncate font-mono text-[12.5px] text-[var(--tx5)]",
									children: latest
								})] })
							]
						})
					})
				]
			})
		]
	});
}
function AdminSetup({ at, busy, rowsDone, log, pct, dialog, choice, onAsk, onCloseDialog, onRun, onFinish }) {
	const { t } = useT();
	const latest = log.length ? log[log.length - 1].text : null;
	const complete = at >= SETUP_STEPS.length;
	return /* @__PURE__ */ jsx("div", {
		className: "h-full overflow-y-auto",
		children: /* @__PURE__ */ jsxs("div", {
			className: "mx-auto max-w-[1032px] px-6 py-7",
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "mb-5 flex items-center gap-2.5",
					children: [/* @__PURE__ */ jsx(PPCBMark, {
						className: "h-10 w-10",
						rounded: "rounded-xl"
					}), /* @__PURE__ */ jsx("span", {
						className: "text-[17px] font-semibold tracking-tight text-[var(--tx1)]",
						children: "PPCBank Copilot"
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "flex flex-wrap items-start justify-between gap-3 lg:max-w-[calc(100%-348px)]",
					children: [/* @__PURE__ */ jsxs("div", {
						className: "min-w-0",
						children: [/* @__PURE__ */ jsx("h1", {
							className: "text-[20px] font-semibold tracking-tight text-[var(--tx1)]",
							children: t("setupTitle")
						}), /* @__PURE__ */ jsx("p", {
							className: "mt-1 text-[15px] leading-[1.5] text-[var(--tx4)]",
							children: t("setupSub")
						})]
					}), !complete && /* @__PURE__ */ jsxs("button", {
						type: "button",
						onClick: onFinish,
						"data-demo": "skip-setup",
						title: t("setupSkipHint"),
						className: "mt-0.5 inline-flex flex-none cursor-pointer items-center gap-2 rounded-full bg-[var(--tx1)] px-4 py-2 text-[13.5px] font-medium text-[var(--page)] shadow-sm transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2",
						children: [/* @__PURE__ */ jsx(Zap, {
							className: "h-3.5 w-3.5 flex-none",
							strokeWidth: 2.25
						}), t("setupSkip")]
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "mt-5 flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-7",
					children: [/* @__PURE__ */ jsxs("div", {
						className: "min-w-0 flex-1",
						children: [
							/* @__PURE__ */ jsx("ol", {
								className: "rounded-xl bg-[var(--card)] px-5 py-5 ring-1 ring-inset ring-[var(--border)]",
								children: SETUP_STEPS.map((step, i) => /* @__PURE__ */ jsx(SetupStep, {
									step,
									n: i + 1,
									state: i < at ? "done" : i === at ? "current" : "todo",
									busy: busy && i === at,
									rowsDone: i === at ? rowsDone : 0,
									latest,
									choice: choice[step.id] || null,
									last: i === SETUP_STEPS.length - 1,
									onRun: () => onAsk(step.id)
								}, step.id))
							}),
							dialog && /* @__PURE__ */ jsx(SetupDialog, {
								step: SETUP_STEPS.find((x) => x.id === dialog),
								onClose: onCloseDialog,
								onConfirm: (picked) => onRun(dialog, picked)
							}),
							complete && /* @__PURE__ */ jsxs("div", {
								className: "mt-5 mb-10 rounded-xl bg-[var(--card)] px-5 py-4 ring-1 ring-inset ring-[var(--border3)]",
								children: [
									/* @__PURE__ */ jsxs("p", {
										className: "flex items-center gap-2 text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
										children: [/* @__PURE__ */ jsx(CheckCircle2, {
											className: "h-4.5 w-4.5 flex-none text-[var(--tx1)]",
											strokeWidth: 2.25
										}), t("setupDoneTitle")]
									}),
									/* @__PURE__ */ jsx("p", {
										className: "mt-1 text-[14px] leading-[1.55] text-[var(--tx4)]",
										children: t("setupDoneSub")
									}),
									/* @__PURE__ */ jsxs("button", {
										type: "button",
										onClick: onFinish,
										className: "mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-4 py-2.5 text-[14.5px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2",
										children: [t("setupOpenDash"), /* @__PURE__ */ jsx(ArrowUpRight, {
											className: "h-4.5 w-4.5",
											strokeWidth: 2.5
										})]
									})
								]
							})
						]
					}), /* @__PURE__ */ jsx("aside", {
						className: "w-full flex-none lg:sticky lg:top-0 lg:w-[320px]",
						children: /* @__PURE__ */ jsx(ActivityLog, {
							lines: log,
							running: busy,
							pct
						})
					})]
				})
			]
		})
	});
}
function Modal({ title, sub, onClose, wide, children }) {
	const { t } = useT();
	const ref = useDismiss(true, onClose);
	return /* @__PURE__ */ jsxs("div", {
		className: "fixed inset-0 z-50 flex items-center justify-center p-4",
		children: [/* @__PURE__ */ jsx("div", {
			className: "absolute inset-0 bg-[#000000]/60",
			"aria-hidden": "true"
		}), /* @__PURE__ */ jsxs("div", {
			ref,
			role: "dialog",
			"aria-modal": "true",
			"aria-label": title,
			className: `relative max-h-[88vh] w-full overflow-y-auto rounded-2xl border border-[var(--border3)] bg-[var(--card)] shadow-2xl ${wide ? "max-w-3xl" : "max-w-md"}`,
			children: [/* @__PURE__ */ jsxs("div", {
				className: "flex items-start justify-between gap-3 px-5 pt-4",
				children: [/* @__PURE__ */ jsxs("div", {
					className: "min-w-0",
					children: [/* @__PURE__ */ jsx("p", {
						className: "text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
						children: title
					}), sub && /* @__PURE__ */ jsx("p", {
						className: "mt-1 text-[14px] leading-[1.5] text-[var(--tx4)]",
						children: sub
					})]
				}), /* @__PURE__ */ jsx("button", {
					type: "button",
					onClick: onClose,
					title: t("close"),
					className: "-mr-1 flex-none rounded-full p-1.5 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
					children: /* @__PURE__ */ jsx(X, {
						className: "h-4 w-4",
						strokeWidth: 2.25
					})
				})]
			}), /* @__PURE__ */ jsx("div", {
				className: "px-5 pb-5",
				children
			})]
		})]
	});
}
function OvPanel({ title, action, onAction, children }) {
	return /* @__PURE__ */ jsxs("section", {
		className: "rounded-xl bg-[var(--card)] px-5 py-4 ring-1 ring-inset ring-[var(--border)]",
		children: [/* @__PURE__ */ jsxs("div", {
			className: "flex items-baseline justify-between gap-3",
			children: [/* @__PURE__ */ jsx("h2", {
				className: "min-w-0 truncate text-[15px] font-semibold tracking-tight text-[var(--tx1)]",
				children: title
			}), action && /* @__PURE__ */ jsx("button", {
				type: "button",
				onClick: onAction,
				className: "flex-none rounded-full px-2 py-0.5 text-[13px] text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
				children: action
			})]
		}), /* @__PURE__ */ jsx("div", {
			className: "mt-3",
			children
		})]
	});
}
function KpiCard({ label, value, unit, trend, dot, tip }) {
	return /* @__PURE__ */ jsxs("div", {
		className: "rounded-xl bg-[var(--card)] px-4 py-3.5 ring-1 ring-inset ring-[var(--border)]",
		children: [
			/* @__PURE__ */ jsx("p", {
				className: "truncate text-[13px] text-[var(--tx4)]",
				title: label,
				children: label
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "mt-1.5 flex items-baseline gap-2",
				children: [/* @__PURE__ */ jsx(Tip, {
					text: tip,
					align: "left",
					children: /* @__PURE__ */ jsx("span", {
						className: "text-[22px] font-semibold tabular-nums tracking-tight text-[var(--tx1)]",
						children: value
					})
				}), trend != null && /* @__PURE__ */ jsx(Trend, { value: trend })]
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "mt-1 flex items-center gap-1.5 truncate text-[13px] text-[var(--tx5)]",
				children: [dot && /* @__PURE__ */ jsx("span", { className: "h-1.5 w-1.5 flex-none rounded-full bg-[#3FA37A]" }), unit]
			})
		]
	});
}
function OverviewDashboard({ rows, go }) {
	const { t, L } = useT();
	const max = Math.max(...TOP_SEARCHES.map((x) => x.n));
	const branchMax = Math.max(...BRANCH_ACTIVITY.map((b) => b.queries));
	const recent = rows.slice(0, 4);
	const formats = [...new Set(rows.map((r) => r.format))].slice(0, 4).map((f) => "." + f).join(", ");
	return /* @__PURE__ */ jsxs(Fragment, { children: [
		/* @__PURE__ */ jsxs("div", {
			className: "mt-5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4",
			children: [
				/* @__PURE__ */ jsx(KpiCard, {
					label: t("kpiIndexed"),
					value: (1047 + rows.length - 11).toLocaleString(),
					unit: formats,
					tip: t("tipIndexed")
				}),
				/* @__PURE__ */ jsx(KpiCard, {
					label: t("kpiQueries"),
					value: "1,284",
					trend: 14,
					unit: t("kpiVsYesterday"),
					tip: t("tipToday")
				}),
				/* @__PURE__ */ jsx(KpiCard, {
					label: t("kpiEngine"),
					value: t("kpiOperational"),
					unit: t("connectorActive"),
					dot: true,
					tip: t("tipEngine")
				}),
				/* @__PURE__ */ jsx(KpiCard, {
					label: t("kpiSync"),
					value: L("12 minutes ago"),
					unit: t("kpiAutoPolling"),
					dot: true,
					tip: t("tipSync")
				})
			]
		}),
		/* @__PURE__ */ jsxs("div", {
			className: "mt-4 grid gap-3 lg:grid-cols-2",
			children: [/* @__PURE__ */ jsxs("div", {
				className: "flex flex-col gap-3",
				children: [/* @__PURE__ */ jsx(OvPanel, {
					title: t("ovTopSearches"),
					action: t("ovSeeMore"),
					onAction: () => go("analytics"),
					children: /* @__PURE__ */ jsx("div", { children: TOP_SEARCHES.map((x, i) => /* @__PURE__ */ jsxs("div", {
						className: "flex items-center gap-3 py-1.5",
						children: [
							/* @__PURE__ */ jsxs("span", {
								className: "w-5 flex-none text-[13px] font-semibold tabular-nums text-[var(--tx5)]",
								children: ["#", i + 1]
							}),
							/* @__PURE__ */ jsxs("span", {
								className: "min-w-0 flex-1",
								children: [/* @__PURE__ */ jsx("span", {
									className: "block truncate text-[14px] text-[var(--tx1)]",
									children: L(x.topic)
								}), /* @__PURE__ */ jsx("span", {
									className: "mt-1 block h-1.5 overflow-hidden rounded-full bg-[var(--sunken)]",
									children: /* @__PURE__ */ jsx("span", {
										className: "block h-full rounded-full bg-[var(--focus)]",
										style: { width: `${x.n / max * 100}%` }
									})
								})]
							}),
							/* @__PURE__ */ jsx("span", {
								className: "flex w-12 flex-none justify-end text-[13px] tabular-nums text-[var(--tx3)]",
								children: /* @__PURE__ */ jsx(Tip, {
									text: t("tipSearchCount"),
									align: "right",
									children: x.n
								})
							})
						]
					}, x.topic)) })
				}), /* @__PURE__ */ jsx(OvPanel, {
					title: t("ovRecentDocs"),
					action: t("ovSeeMore"),
					onAction: () => go("library"),
					children: /* @__PURE__ */ jsx("div", { children: recent.map((r, i) => /* @__PURE__ */ jsxs("div", {
						className: `flex items-center gap-3 py-2 ${i ? "border-t border-[var(--border)]" : ""}`,
						children: [
							/* @__PURE__ */ jsx(FormatBadge, { format: r.format }),
							/* @__PURE__ */ jsx("span", {
								className: "min-w-0 flex-1 truncate text-[14px] text-[var(--tx1)]",
								children: r.name
							}),
							/* @__PURE__ */ jsx("span", {
								className: "hidden flex-none text-[13px] text-[var(--tx5)] sm:inline",
								children: L(r.date)
							}),
							/* @__PURE__ */ jsx(StatusPill, { status: r.status })
						]
					}, r.id)) })
				})]
			}), /* @__PURE__ */ jsxs("div", {
				className: "flex flex-col gap-3",
				children: [
					/* @__PURE__ */ jsx(OvPanel, {
						title: t("ovTopBranches"),
						action: t("ovSeeMore"),
						onAction: () => go("analytics"),
						children: /* @__PURE__ */ jsx("div", { children: BRANCH_ACTIVITY.slice(0, 3).map((b, i) => /* @__PURE__ */ jsxs("div", {
							className: "flex items-center gap-3 py-2",
							children: [
								/* @__PURE__ */ jsx("span", {
									className: "w-32 flex-none truncate text-[14px] text-[var(--tx1)]",
									children: L(b.branch)
								}),
								/* @__PURE__ */ jsx("span", {
									className: "h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--sunken)]",
									children: /* @__PURE__ */ jsx("span", {
										className: "block h-full rounded-full bg-[var(--focus)]",
										style: { width: `${b.queries / branchMax * 100}%` }
									})
								}),
								/* @__PURE__ */ jsx("span", {
									className: "flex w-14 flex-none justify-end text-[13px] tabular-nums text-[var(--tx3)]",
									children: /* @__PURE__ */ jsx(Tip, {
										text: t("tipBranchQueries"),
										align: "right",
										children: b.queries.toLocaleString()
									})
								})
							]
						}, b.branch)) })
					}),
					/* @__PURE__ */ jsx(OvPanel, {
						title: t("ovGaps"),
						action: t("ovSeeMore"),
						onAction: () => go("analytics"),
						children: /* @__PURE__ */ jsx("div", { children: KNOWLEDGE_GAPS.slice(0, 3).map((g, i) => /* @__PURE__ */ jsxs("div", {
							className: `flex items-start gap-3 py-2 ${i ? "border-t border-[var(--border)]" : ""}`,
							children: [
								/* @__PURE__ */ jsx(ShieldAlert, {
									className: "mt-0.5 h-4 w-4 flex-none text-[#C98A4F]",
									strokeWidth: 2
								}),
								/* @__PURE__ */ jsxs("span", {
									className: "min-w-0 flex-1",
									children: [/* @__PURE__ */ jsx("span", {
										className: "block truncate text-[14px] text-[var(--tx1)]",
										children: L(g.query)
									}), /* @__PURE__ */ jsx("span", {
										className: "block truncate text-[13px] text-[var(--tx5)]",
										children: L(g.owner)
									})]
								}),
								/* @__PURE__ */ jsx("span", {
									className: "flex flex-none text-[13px] tabular-nums text-[var(--tx4)]",
									children: /* @__PURE__ */ jsxs(Tip, {
										text: t("tipConfidence"),
										align: "right",
										children: [Math.round(g.confidence * 100), "%"]
									})
								})
							]
						}, g.query)) })
					}),
					/* @__PURE__ */ jsx(OvPanel, {
						title: t("ovConnectors"),
						children: /* @__PURE__ */ jsx("div", { children: [{
							label: t("ovGroupwareServer"),
							ok: true
						}, {
							label: t("ovLocalStorage"),
							ok: true
						}].map((c, i) => /* @__PURE__ */ jsxs("div", {
							className: `flex items-center justify-between gap-3 py-2 ${i ? "border-t border-[var(--border)]" : ""}`,
							children: [/* @__PURE__ */ jsx("span", {
								className: "min-w-0 truncate text-[14px] text-[var(--tx1)]",
								children: c.label
							}), /* @__PURE__ */ jsxs("span", {
								className: "inline-flex flex-none items-center gap-1.5 text-[13px] text-[var(--tx4)]",
								children: [/* @__PURE__ */ jsx("span", { className: "h-1.5 w-1.5 rounded-full bg-[#3FA37A]" }), t("ovConnected")]
							})]
						}, c.label)) })
					})
				]
			})]
		}),
		/* @__PURE__ */ jsx("div", { className: "mb-10" })
	] });
}
var FIELD = "w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border3)] transition-colors focus:outline-none focus:ring-[var(--focus)]";
function Field({ label, children }) {
	return /* @__PURE__ */ jsxs("label", {
		className: "block min-w-0",
		children: [/* @__PURE__ */ jsx("span", {
			className: "mb-1 block text-[13px] font-medium text-[var(--tx4)]",
			children: label
		}), children]
	});
}
function StatTile({ label, value, unit, dot, tip }) {
	return /* @__PURE__ */ jsxs("div", {
		className: "rounded-xl bg-[var(--card)] px-4 py-3.5 ring-1 ring-inset ring-[var(--border)]",
		children: [/* @__PURE__ */ jsx("p", {
			className: "truncate text-[13px] text-[var(--tx4)]",
			children: label
		}), /* @__PURE__ */ jsxs("p", {
			className: "mt-1.5 flex items-baseline gap-2",
			children: [/* @__PURE__ */ jsx(Tip, {
				text: tip,
				align: "left",
				children: /* @__PURE__ */ jsx("span", {
					className: "text-[22px] font-semibold tabular-nums tracking-tight text-[var(--tx1)]",
					children: value
				})
			}), /* @__PURE__ */ jsxs("span", {
				className: "inline-flex items-center gap-1.5 text-[13px] text-[var(--tx5)]",
				children: [dot && /* @__PURE__ */ jsx("span", { className: "h-1.5 w-1.5 rounded-full bg-[#3FA37A]" }), unit]
			})]
		})]
	});
}
function TestBeforePublish() {
	const { t, L } = useT();
	const [doc, setDoc] = useState("aop-policy");
	const [q, setQ] = useState("What is the minimum visa validity to open a savings account?");
	const [state, setState] = useState("idle");
	const timer = useRef(null);
	useEffect(() => () => {
		if (timer.current) clearTimeout(timer.current);
	}, []);
	const run = () => {
		if (!q.trim()) return;
		setState("running");
		timer.current = setTimeout(() => setState("done"), 900);
	};
	const res = TEST_ANSWERS[doc];
	const cit = res && CITATIONS[res.cite];
	return /* @__PURE__ */ jsxs("section", {
		className: "mt-7",
		children: [
			/* @__PURE__ */ jsx("h2", {
				className: "text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
				children: t("testTitle")
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-0.5 text-[15px] text-[var(--tx4)]",
				children: t("testSub")
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "mt-3 grid gap-2.5 sm:grid-cols-[220px_1fr]",
				children: [/* @__PURE__ */ jsx("select", {
					value: doc,
					onChange: (e) => {
						setDoc(e.target.value);
						setState("idle");
					},
					className: "w-full rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border3)] focus:outline-none focus:ring-[var(--focus)]",
					children: Object.keys(TEST_ANSWERS).map((k) => /* @__PURE__ */ jsx("option", {
						value: k,
						children: L(DOCS[k].title)
					}, k))
				}), /* @__PURE__ */ jsxs("span", {
					className: "flex gap-2",
					children: [/* @__PURE__ */ jsx("input", {
						value: q,
						onChange: (e) => {
							setQ(e.target.value);
							setState("idle");
						},
						placeholder: t("testPlaceholder"),
						className: "min-w-0 flex-1 rounded-lg bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border3)] focus:outline-none focus:ring-[var(--focus)]"
					}), /* @__PURE__ */ jsxs("button", {
						type: "button",
						onClick: run,
						disabled: state === "running" || !q.trim(),
						className: "inline-flex flex-none items-center gap-1.5 rounded-full bg-[var(--tx1)] px-4 py-2 text-[14px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
						children: [state === "running" && /* @__PURE__ */ jsx(Loader2, {
							className: "h-4 w-4 animate-spin",
							strokeWidth: 2.5
						}), state === "running" ? t("testRunning") : t("testRun")]
					})]
				})]
			}),
			state === "done" && res && /* @__PURE__ */ jsxs("div", {
				className: "mt-3 rounded-lg border-l-4 border-[var(--ok)] bg-[var(--ok-bg)] px-4 py-3",
				children: [/* @__PURE__ */ jsxs("p", {
					className: "flex items-center gap-2 text-[14px] font-medium text-[var(--ok)]",
					children: [/* @__PURE__ */ jsx(Check, {
						className: "h-4 w-4 flex-none",
						strokeWidth: 2.5
					}), L(res.note)]
				}), cit && /* @__PURE__ */ jsx("p", {
					className: "mt-1.5 font-mono text-[12.5px] text-[var(--tx4)]",
					children: cit.label
				})]
			})
		]
	});
}
function PublishQueue({ approved, onApprove }) {
	const { t, L } = useT();
	return /* @__PURE__ */ jsxs("section", {
		className: "mt-7",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "flex flex-wrap items-baseline justify-between gap-2",
				children: [/* @__PURE__ */ jsx("h2", {
					className: "text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
					children: t("queueMC")
				}), /* @__PURE__ */ jsxs("span", {
					className: "text-[13px] text-[var(--tx5)]",
					children: [
						PUBLISH_QUEUE.filter((p) => !approved[p.id]).length,
						" ",
						t("queuePending")
					]
				})]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-0.5 text-[15px] text-[var(--tx4)]",
				children: t("queueMCSub")
			}),
			/* @__PURE__ */ jsx("div", {
				className: "mt-2",
				children: PUBLISH_QUEUE.map((p, i) => {
					const ok = approved[p.id];
					const own = p.maker === ADMIN_ID;
					return /* @__PURE__ */ jsxs("div", {
						className: `flex flex-wrap items-start gap-3 py-3.5 ${i ? "border-t border-[var(--border)]" : ""}`,
						children: [/* @__PURE__ */ jsxs("span", {
							className: "min-w-0 flex-1",
							children: [
								/* @__PURE__ */ jsx("span", {
									className: "block text-[14px] font-medium text-[var(--tx1)]",
									children: L(p.doc)
								}),
								/* @__PURE__ */ jsx("span", {
									className: "mt-0.5 block text-[13.5px] text-[var(--tx4)]",
									children: L(p.change)
								}),
								/* @__PURE__ */ jsxs("span", {
									className: "mt-1 block text-[13px] text-[var(--tx5)]",
									children: [
										t("queueMaker"),
										" ",
										p.maker,
										" · ",
										L(p.submitted),
										" · ",
										t("queueChecker"),
										" ",
										L(p.checker)
									]
								})
							]
						}), ok ? /* @__PURE__ */ jsxs("span", {
							className: "inline-flex flex-none items-center gap-1.5 text-[13.5px] text-[var(--tx4)]",
							children: [/* @__PURE__ */ jsx(Check, {
								className: "h-4 w-4 flex-none text-[var(--ok)]",
								strokeWidth: 2.5
							}), t("queueSent")]
						}) : /* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: () => onApprove(p.id),
							disabled: own,
							title: own ? t("queueSelf") : void 0,
							className: "flex-none rounded-full bg-[var(--sunken)] px-3.5 py-1.5 text-[13.5px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
							children: own ? t("queueSelfShort") : t("queueSendChecker")
						})]
					}, p.id);
				})
			})
		]
	});
}
function IngestedStrip({ rows, onTag, onPublish }) {
	const { t, L } = useT();
	const fresh = rows.filter((r) => r.uploaded && !r.archived);
	if (!fresh.length) return null;
	const untagged = fresh.filter((r) => !r.tagged);
	const pending = fresh.filter((r) => r.tagged && r.publish !== "published");
	const live = fresh.filter((r) => r.publish === "published");
	return /* @__PURE__ */ jsxs("section", {
		"data-demo": "publish",
		className: "mt-4 rounded-xl bg-[var(--sunken)] px-4 py-3.5",
		children: [/* @__PURE__ */ jsxs("div", {
			className: "flex flex-wrap items-start justify-between gap-3",
			children: [/* @__PURE__ */ jsxs("span", {
				className: "min-w-0",
				children: [/* @__PURE__ */ jsx("span", {
					className: "block text-[14px] font-semibold tracking-tight text-[var(--tx1)]",
					children: t("tagTitle")
				}), /* @__PURE__ */ jsx("span", {
					className: "mt-0.5 block text-[13px] leading-[1.5] text-[var(--tx4)]",
					children: t("tagSub").replace("{n}", String(fresh.length)).replace("{untagged}", String(untagged.length)).replace("{pending}", String(pending.length)).replace("{live}", String(live.length))
				})]
			}), /* @__PURE__ */ jsxs("span", {
				className: "flex flex-none flex-wrap items-center gap-2",
				children: [/* @__PURE__ */ jsxs("button", {
					type: "button",
					onClick: () => onTag(untagged.map((r) => r.id)),
					disabled: !untagged.length,
					"data-demo": "tag-btn",
					className: "inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--card)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover2)] disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
					children: [/* @__PURE__ */ jsx(Tags, {
						className: "h-3.5 w-3.5 flex-none text-[var(--tx4)]",
						strokeWidth: 2
					}), t("tagApply")]
				}), /* @__PURE__ */ jsxs("button", {
					type: "button",
					onClick: () => onPublish(pending.map((r) => r.id)),
					disabled: !pending.length,
					"data-demo": "publish-btn",
					className: "inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2",
					children: [/* @__PURE__ */ jsx(BadgeCheck, {
						className: "h-3.5 w-3.5 flex-none",
						strokeWidth: 2
					}), t("tagPublish")]
				})]
			})]
		}), /* @__PURE__ */ jsx("div", {
			className: "mt-2.5 flex flex-col",
			children: fresh.map((r, i) => /* @__PURE__ */ jsxs("span", {
				className: `flex flex-wrap items-center gap-2 py-1.5 ${i ? "border-t border-[var(--border)]" : ""}`,
				children: [
					/* @__PURE__ */ jsx("span", {
						className: "min-w-0 flex-1 truncate text-[13px] text-[var(--tx2)]",
						children: r.name
					}),
					r.tagged && /* @__PURE__ */ jsxs("span", {
						className: "flex-none text-[11.5px] text-[var(--tx5)]",
						children: [
							L(r.owner),
							" · ",
							t("secEffective"),
							" ",
							L(r.effective),
							" · ",
							L(r.scope)
						]
					}),
					/* @__PURE__ */ jsx(PublishPill, { state: r.publish })
				]
			}, r.id))
		})]
	});
}
function KnowledgeLibrary({ rows, onPreview, onReindex, onArchive, onDelete, onBatchReindex, onBatchArchive, onRetag, onUpload, onTag, onPublish }) {
	const { t, L } = useT();
	const [q, setQ] = useState("");
	const [status, setStatus] = useState("all");
	const [cat, setCat] = useState("all");
	const [fmt, setFmt] = useState("all");
	const [picked, setPicked] = useState(() => /* @__PURE__ */ new Set());
	const shown = rows.filter((r) => {
		if (q && !r.name.toLowerCase().includes(q.toLowerCase())) return false;
		if (status !== "all" && r.status !== status) return false;
		if (cat !== "all" && r.category !== cat) return false;
		if (fmt !== "all" && r.format !== fmt) return false;
		return true;
	});
	const visible = new Set(shown.map((r) => r.id));
	const chosen = [...picked].filter((id) => visible.has(id));
	const allOn = shown.length > 0 && chosen.length === shown.length;
	const toggle = (id) => setPicked((prev) => {
		const next = new Set(prev);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		return next;
	});
	const toggleAll = () => setPicked(allOn ? /* @__PURE__ */ new Set() : new Set(shown.map((r) => r.id)));
	const after = (fn) => {
		fn(chosen);
		setPicked(/* @__PURE__ */ new Set());
	};
	const head = "whitespace-nowrap py-1.5 pr-4 text-left text-[12px] font-medium uppercase tracking-wide text-[var(--tx5)]";
	const cell = "py-2 pr-4 text-[14px] align-middle";
	const box = (on) => `flex h-4 w-4 flex-none items-center justify-center rounded border transition-colors ${on ? "border-[var(--tx1)] bg-[var(--tx1)]" : "border-[var(--border3)]"}`;
	const act = "rounded-md px-2 py-0.5 text-[13px] text-[var(--tx4)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]";
	return /* @__PURE__ */ jsxs(Fragment, { children: [
		/* @__PURE__ */ jsx("div", {
			className: "mt-5 flex flex-wrap items-center justify-end gap-2",
			children: /* @__PURE__ */ jsxs("button", {
				type: "button",
				onClick: onUpload,
				"data-demo": "ingest",
				className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-4 py-2 text-[14px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2",
				children: [/* @__PURE__ */ jsx(UploadCloud, {
					className: "h-4 w-4",
					strokeWidth: 2.25
				}), t("uploadDocs")]
			})
		}),
		/* @__PURE__ */ jsx(IngestedStrip, {
			rows,
			onTag,
			onPublish
		}),
		/* @__PURE__ */ jsx("div", {
			className: "mt-3 grid gap-2.5 sm:grid-cols-3",
			children: LIB_STATS.map((m, i) => /* @__PURE__ */ jsx(StatTile, {
				label: L(m.label),
				value: i === 0 ? rows.length.toLocaleString() : L(m.value),
				unit: L(m.unit),
				dot: m.tone === "ok",
				tip: t(m.tipKey)
			}, m.key))
		}),
		/* @__PURE__ */ jsxs("div", {
			className: "mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4",
			children: [
				/* @__PURE__ */ jsx(Field, {
					label: t("searchDocs"),
					children: /* @__PURE__ */ jsxs("span", {
						className: "relative block",
						children: [/* @__PURE__ */ jsx(Globe, {
							className: "pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--tx5)]",
							strokeWidth: 2
						}), /* @__PURE__ */ jsx("input", {
							value: q,
							onChange: (e) => setQ(e.target.value),
							placeholder: t("searchDocsPlaceholder"),
							className: `${FIELD} pl-9`
						})]
					})
				}),
				/* @__PURE__ */ jsx(Field, {
					label: t("colStatus"),
					children: /* @__PURE__ */ jsxs("select", {
						value: status,
						onChange: (e) => setStatus(e.target.value),
						className: FIELD,
						children: [
							/* @__PURE__ */ jsx("option", {
								value: "all",
								children: t("filterAll")
							}),
							/* @__PURE__ */ jsx("option", {
								value: "live",
								children: t("statusLive")
							}),
							/* @__PURE__ */ jsx("option", {
								value: "vectorizing",
								children: t("statusVectorizing")
							}),
							/* @__PURE__ */ jsx("option", {
								value: "failed",
								children: t("statusFailed")
							}),
							/* @__PURE__ */ jsx("option", {
								value: "superseded",
								children: t("statusSuperseded")
							})
						]
					})
				}),
				/* @__PURE__ */ jsx(Field, {
					label: t("department"),
					children: /* @__PURE__ */ jsxs("select", {
						value: cat,
						onChange: (e) => setCat(e.target.value),
						className: FIELD,
						children: [/* @__PURE__ */ jsx("option", {
							value: "all",
							children: t("filterAll")
						}), CATEGORIES.map((c) => /* @__PURE__ */ jsx("option", {
							value: c,
							children: L(c)
						}, c))]
					})
				}),
				/* @__PURE__ */ jsx(Field, {
					label: t("colFormat"),
					children: /* @__PURE__ */ jsxs("select", {
						value: fmt,
						onChange: (e) => setFmt(e.target.value),
						className: FIELD,
						children: [/* @__PURE__ */ jsx("option", {
							value: "all",
							children: t("filterAll")
						}), [
							"html",
							"pdf",
							"xlsx",
							"docx",
							"jpg"
						].map((f) => /* @__PURE__ */ jsxs("option", {
							value: f,
							children: [".", f]
						}, f))]
					})
				})
			]
		}),
		/* @__PURE__ */ jsx("div", {
			className: `grid transition-all duration-200 ease-out ${chosen.length ? "mt-3 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`,
			children: /* @__PURE__ */ jsx("div", {
				className: "overflow-hidden",
				children: /* @__PURE__ */ jsxs("div", {
					className: "flex flex-wrap items-center gap-2 rounded-xl bg-[var(--sunken)] px-3.5 py-2.5",
					children: [/* @__PURE__ */ jsx("span", {
						className: "text-[14px] font-medium text-[var(--tx1)]",
						children: `${chosen.length} ${t("selected")}`
					}), /* @__PURE__ */ jsxs("span", {
						className: "flex flex-wrap items-center gap-1.5",
						children: [
							/* @__PURE__ */ jsx("button", {
								type: "button",
								onClick: () => after(onBatchReindex),
								className: "rounded-full bg-[var(--card)] px-3 py-1.5 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
								children: t("batchReindex")
							}),
							/* @__PURE__ */ jsx("button", {
								type: "button",
								onClick: () => after(onBatchArchive),
								className: "rounded-full bg-[var(--card)] px-3 py-1.5 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
								children: t("batchArchive")
							}),
							/* @__PURE__ */ jsxs("select", {
								value: "",
								onChange: (e) => {
									if (e.target.value) {
										onRetag(chosen, e.target.value);
										setPicked(/* @__PURE__ */ new Set());
									}
								},
								className: "rounded-full bg-[var(--card)] px-3 py-1.5 text-[13px] font-medium text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
								children: [/* @__PURE__ */ jsx("option", {
									value: "",
									children: t("batchRetag")
								}), CATEGORIES.map((c) => /* @__PURE__ */ jsx("option", {
									value: c,
									children: L(c)
								}, c))]
							})
						]
					})]
				})
			})
		}),
		/* @__PURE__ */ jsx("div", {
			className: "mt-2 overflow-x-auto",
			"data-demo": "queue",
			children: /* @__PURE__ */ jsxs("table", {
				className: "w-full border-collapse",
				children: [/* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsxs("tr", {
					className: "border-b border-[var(--border)]",
					children: [/* @__PURE__ */ jsx("th", {
						className: "w-8 py-1.5 pr-3 text-left",
						children: /* @__PURE__ */ jsx("button", {
							type: "button",
							onClick: toggleAll,
							"aria-label": t("selectAll"),
							className: box(allOn),
							children: allOn && /* @__PURE__ */ jsx(Check, {
								className: "h-3 w-3 text-[var(--page)]",
								strokeWidth: 3.5
							})
						})
					}), [
						t("colDocument"),
						t("colFormat"),
						t("department"),
						t("colSource"),
						t("colVersion"),
						t("colUploaded"),
						t("colChunks"),
						t("colStatus"),
						t("colPublish"),
						t("colActions")
					].map((h) => /* @__PURE__ */ jsx("th", {
						className: head,
						children: h
					}, h))]
				}) }), /* @__PURE__ */ jsxs("tbody", { children: [shown.map((r) => {
					const on = picked.has(r.id);
					return /* @__PURE__ */ jsxs("tr", {
						className: `border-b border-[var(--border)] last:border-0 transition-colors ${on ? "bg-[var(--hover3)]" : ""} ${r.archived ? "opacity-45" : ""}`,
						children: [
							/* @__PURE__ */ jsx("td", {
								className: "py-2 pr-3",
								children: /* @__PURE__ */ jsx("button", {
									type: "button",
									onClick: () => toggle(r.id),
									"aria-label": r.name,
									className: box(on),
									children: on && /* @__PURE__ */ jsx(Check, {
										className: "h-3 w-3 text-[var(--page)]",
										strokeWidth: 3.5
									})
								})
							}),
							/* @__PURE__ */ jsx("td", {
								className: `${cell} text-[var(--tx1)]`,
								children: r.name
							}),
							/* @__PURE__ */ jsx("td", {
								className: cell,
								children: /* @__PURE__ */ jsx(FormatBadge, { format: r.format })
							}),
							/* @__PURE__ */ jsx("td", {
								className: `whitespace-nowrap ${cell} text-[var(--tx3)]`,
								children: L(r.category)
							}),
							/* @__PURE__ */ jsx("td", {
								className: `whitespace-nowrap ${cell} text-[var(--tx4)]`,
								children: r.source
							}),
							/* @__PURE__ */ jsx("td", {
								className: `whitespace-nowrap ${cell} tabular-nums text-[var(--tx3)]`,
								children: r.version || "—"
							}),
							/* @__PURE__ */ jsx("td", {
								className: `whitespace-nowrap ${cell} text-[var(--tx4)]`,
								children: L(r.date)
							}),
							/* @__PURE__ */ jsx("td", {
								className: `${cell} tabular-nums text-[var(--tx3)]`,
								children: r.chunks ? r.chunks.toLocaleString() : "—"
							}),
							/* @__PURE__ */ jsx("td", {
								className: cell,
								children: /* @__PURE__ */ jsx(StatusPill, { status: r.status })
							}),
							/* @__PURE__ */ jsx("td", {
								className: cell,
								children: /* @__PURE__ */ jsx(PublishPill, { state: r.publish })
							}),
							/* @__PURE__ */ jsx("td", {
								className: `whitespace-nowrap ${cell}`,
								children: /* @__PURE__ */ jsxs("span", {
									className: "flex items-center gap-0.5",
									children: [
										/* @__PURE__ */ jsx("button", {
											type: "button",
											onClick: () => onPreview(r),
											className: act,
											children: t("preview")
										}),
										/* @__PURE__ */ jsx("button", {
											type: "button",
											onClick: () => onReindex(r.id),
											className: act,
											children: t("reindex")
										}),
										/* @__PURE__ */ jsx("button", {
											type: "button",
											onClick: () => onArchive(r.id),
											className: act,
											children: r.archived ? t("archived") : t("archive")
										}),
										/* @__PURE__ */ jsx("button", {
											type: "button",
											onClick: () => onDelete([r.id]),
											className: `${act} hover:text-[#D07272]`,
											children: t("deleteDoc")
										})
									]
								})
							})
						]
					}, r.id);
				}), shown.length === 0 && /* @__PURE__ */ jsx("tr", { children: /* @__PURE__ */ jsx("td", {
					colSpan: 11,
					className: "py-10 text-center text-[14px] text-[var(--tx5)]",
					children: t("noMatches")
				}) })] })]
			})
		})
	] });
}
function EngineSettings({ value, onSave, bare }) {
	const { t, L } = useT();
	const [draft, setDraft] = useState(value);
	const [saved, setSaved] = useState(false);
	const timer = useRef(null);
	useEffect(() => () => {
		if (timer.current) clearTimeout(timer.current);
	}, []);
	const dirty = JSON.stringify(draft) !== JSON.stringify(value);
	const set = (k, v) => {
		setDraft((d) => ({
			...d,
			[k]: v
		}));
		setSaved(false);
	};
	const save = () => {
		onSave(draft);
		setSaved(true);
		timer.current = setTimeout(() => setSaved(false), 2400);
	};
	return /* @__PURE__ */ jsxs("div", {
		className: bare ? "mt-3" : "mt-5 max-w-2xl",
		children: [
			/* @__PURE__ */ jsx("h2", {
				className: "text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
				children: t("engineModel")
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-0.5 text-[15px] text-[var(--tx4)]",
				children: t("engineModelSub")
			}),
			/* @__PURE__ */ jsx("div", {
				className: "mt-3 space-y-1.5",
				children: ENGINE_MODELS.map((m) => {
					const on = draft.model === m.id;
					return /* @__PURE__ */ jsxs("button", {
						type: "button",
						onClick: () => set("model", m.id),
						"aria-pressed": on,
						className: `flex w-full items-start gap-3 rounded-xl px-4 py-3 text-left ring-1 ring-inset transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                ${on ? "bg-[var(--card)] ring-[var(--border3)]" : "ring-[var(--border)] hover:bg-[var(--card)]"}`,
						children: [/* @__PURE__ */ jsx("span", {
							className: `mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full border-2 transition-colors ${on ? "border-[var(--tx1)]" : "border-[var(--border3)]"}`,
							children: on && /* @__PURE__ */ jsx("span", { className: "h-2 w-2 rounded-full bg-[var(--tx1)]" })
						}), /* @__PURE__ */ jsxs("span", {
							className: "min-w-0 flex-1",
							children: [/* @__PURE__ */ jsx("span", {
								className: "block text-[14px] font-medium text-[var(--tx1)]",
								children: m.label
							}), /* @__PURE__ */ jsx("span", {
								className: "mt-0.5 block text-[13px] text-[var(--tx4)]",
								children: L(m.note)
							})]
						})]
					}, m.id);
				})
			}),
			/* @__PURE__ */ jsx("h2", {
				className: "mt-7 text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
				children: t("engineRetrieval")
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-0.5 text-[15px] text-[var(--tx4)]",
				children: t("engineRetrievalSub")
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "mt-3 space-y-4",
				children: [[{
					k: "chunk",
					label: t("engineChunk"),
					min: 300,
					max: 1600,
					step: 50,
					suffix: t("engineTokens")
				}, {
					k: "overlap",
					label: t("engineOverlap"),
					min: 0,
					max: 300,
					step: 20,
					suffix: t("engineTokens")
				}].map((f) => /* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsxs("div", {
					className: "flex items-baseline justify-between gap-3",
					children: [/* @__PURE__ */ jsx("span", {
						className: "text-[14px] font-medium text-[var(--tx2)]",
						children: f.label
					}), /* @__PURE__ */ jsxs("span", {
						className: "text-[14px] tabular-nums text-[var(--tx3)]",
						children: [
							draft[f.k],
							" ",
							f.suffix
						]
					})]
				}), /* @__PURE__ */ jsx("input", {
					type: "range",
					min: f.min,
					max: f.max,
					step: f.step,
					value: draft[f.k],
					onChange: (e) => set(f.k, Number(e.target.value)),
					className: "mt-2 w-full accent-[var(--tx1)]"
				})] }, f.k)), /* @__PURE__ */ jsxs("div", { children: [
					/* @__PURE__ */ jsxs("div", {
						className: "flex items-baseline justify-between gap-3",
						children: [/* @__PURE__ */ jsx("span", {
							className: "text-[14px] font-medium text-[var(--tx2)]",
							children: t("engineThreshold")
						}), /* @__PURE__ */ jsxs("span", {
							className: "text-[14px] tabular-nums text-[var(--tx3)]",
							children: [Math.round(draft.threshold * 100), "%"]
						})]
					}),
					/* @__PURE__ */ jsx("input", {
						type: "range",
						min: 30,
						max: 95,
						step: 1,
						value: Math.round(draft.threshold * 100),
						onChange: (e) => set("threshold", Number(e.target.value) / 100),
						className: "mt-2 w-full accent-[var(--tx1)]"
					}),
					/* @__PURE__ */ jsx("p", {
						className: "mt-1.5 text-[13px] leading-[1.5] text-[var(--tx5)]",
						children: t("engineThresholdSub")
					})
				] })]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: `mt-6 flex items-center gap-3 ${bare ? "" : "mb-10"}`,
				children: [/* @__PURE__ */ jsx("button", {
					type: "button",
					onClick: save,
					disabled: !dirty,
					className: "rounded-full bg-[var(--tx1)] px-4 py-2 text-[14px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2",
					children: t("engineSave")
				}), saved && /* @__PURE__ */ jsxs("span", {
					className: "inline-flex items-center gap-1.5 text-[14px] text-[var(--tx4)]",
					children: [/* @__PURE__ */ jsx(Check, {
						className: "h-4 w-4 text-[var(--tx1)]",
						strokeWidth: 2.5
					}), t("engineSaved")]
				})]
			})
		]
	});
}
var ADMIN_SECTIONS = [
	{
		id: "overview",
		icon: LayoutGrid,
		key: "navOverview"
	},
	{
		id: "library",
		icon: Library,
		key: "navLibrary"
	},
	{
		id: "analytics",
		icon: ChartColumn,
		key: "navAnalytics"
	},
	{
		id: "governance",
		icon: Flag,
		key: "navGovernance"
	}
];
function ReportRow({ r, owners, onAssign, onResolve }) {
	const { t, L } = useT();
	const c = CITATIONS[r.cite];
	const d = c && DOCS[c.doc];
	return /* @__PURE__ */ jsx("div", {
		className: "border-t border-[var(--border)] py-3.5 first:border-t-0",
		children: /* @__PURE__ */ jsxs("div", {
			className: "flex flex-wrap items-start justify-between gap-3",
			children: [/* @__PURE__ */ jsxs("span", {
				className: "min-w-0 flex-1",
				children: [
					/* @__PURE__ */ jsxs("span", {
						className: "flex flex-wrap items-center gap-2",
						children: [
							/* @__PURE__ */ jsx("span", {
								className: "font-mono text-[12px] text-[var(--tx5)]",
								children: r.id
							}),
							/* @__PURE__ */ jsx("span", {
								className: "text-[12.5px] text-[var(--tx5)]",
								children: L(r.at)
							}),
							r.state === "resolved" && /* @__PURE__ */ jsxs("span", {
								className: "inline-flex items-center gap-1 rounded-full bg-[var(--ok-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--ok)]",
								children: [
									/* @__PURE__ */ jsx(Check, {
										className: "h-3 w-3",
										strokeWidth: 3
									}),
									" ",
									t("rptResolved")
								]
							})
						]
					}),
					/* @__PURE__ */ jsx("span", {
						className: "mt-1 block text-[14px] font-medium text-[var(--tx1)]",
						children: L(r.question)
					}),
					/* @__PURE__ */ jsx("span", {
						className: "mt-1 block text-[13.5px] leading-[1.5] text-[var(--tx4)]",
						children: L(r.reason)
					}),
					/* @__PURE__ */ jsxs("span", {
						className: "mt-1.5 block text-[13px] text-[var(--tx5)]",
						children: [
							t("rptFrom"),
							" ",
							L(r.reporter),
							d ? ` · ${L(d.title)} ${d.version}` : ""
						]
					})
				]
			}), /* @__PURE__ */ jsxs("span", {
				className: "flex flex-none flex-wrap items-center gap-2",
				children: [/* @__PURE__ */ jsxs("select", {
					value: r.owner,
					onChange: (e) => onAssign(r.id, e.target.value),
					disabled: r.state === "resolved",
					className: "rounded-lg bg-[var(--card)] px-3 py-1.5 text-[13px] text-[var(--tx1)] ring-1 ring-inset ring-[var(--border3)] disabled:opacity-50 focus:outline-none focus:ring-[var(--focus)]",
					children: [/* @__PURE__ */ jsx("option", {
						value: "",
						children: t("rptUnassigned")
					}), owners.map((o) => /* @__PURE__ */ jsx("option", {
						value: o,
						children: L(o)
					}, o))]
				}), /* @__PURE__ */ jsx("button", {
					type: "button",
					onClick: () => onResolve(r.id),
					disabled: !r.owner || r.state === "resolved",
					title: !r.owner ? t("rptNeedOwner") : void 0,
					className: "rounded-full bg-[var(--sunken)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
					children: t("rptResolve")
				})]
			})]
		})
	});
}
function GovernanceView({ reports, audit, onAssign, onResolve }) {
	const { t, L } = useT();
	const open = reports.filter((r) => r.state !== "resolved").length;
	return /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsxs("section", {
		className: "mt-6",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "flex flex-wrap items-baseline justify-between gap-2",
				children: [/* @__PURE__ */ jsx("h2", {
					className: "text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
					children: t("rptTitle")
				}), /* @__PURE__ */ jsxs("span", {
					className: "text-[13px] text-[var(--tx5)]",
					children: [
						open,
						" ",
						t("rptOpen")
					]
				})]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-0.5 text-[15px] text-[var(--tx4)]",
				children: t("rptSub")
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "mt-2",
				children: [reports.map((r) => /* @__PURE__ */ jsx(ReportRow, {
					r,
					owners: POLICY_OWNERS,
					onAssign,
					onResolve
				}, r.id)), reports.length === 0 && /* @__PURE__ */ jsx("p", {
					className: "py-10 text-center text-[14px] text-[var(--tx5)]",
					children: t("rptNone")
				})]
			})
		]
	}), /* @__PURE__ */ jsxs("section", {
		className: "mt-8 pb-10",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "flex flex-wrap items-baseline justify-between gap-2",
				children: [/* @__PURE__ */ jsx("h2", {
					className: "text-[16px] font-semibold tracking-tight text-[var(--tx1)]",
					children: t("audTitle")
				}), /* @__PURE__ */ jsxs("span", {
					className: "text-[13px] text-[var(--tx5)]",
					children: [
						audit.length,
						" ",
						t("audEvents")
					]
				})]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "mt-0.5 text-[15px] text-[var(--tx4)]",
				children: t("audSub")
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "mt-2 flex items-start gap-1.5 text-[12.5px] leading-[1.5] text-[var(--tx5)]",
				children: [/* @__PURE__ */ jsx(Info, {
					className: "mt-[2px] h-3.5 w-3.5 flex-none",
					strokeWidth: 2
				}), t("audFoot")]
			}),
			audit.length === 0 ? /* @__PURE__ */ jsx("p", {
				className: "mt-3 rounded-xl bg-[var(--sunken)] px-4 py-8 text-center text-[14px] text-[var(--tx5)]",
				children: t("audNone")
			}) : /* @__PURE__ */ jsx("div", {
				className: "mt-2 overflow-x-auto",
				children: /* @__PURE__ */ jsxs("table", {
					className: "w-full border-collapse",
					children: [/* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsx("tr", {
						className: "border-b border-[var(--border)]",
						children: [
							t("audCol1"),
							t("audCol2"),
							t("audCol3"),
							t("audCol4"),
							t("audCol5")
						].map((h) => /* @__PURE__ */ jsx("th", {
							className: "whitespace-nowrap py-1.5 pr-4 text-left text-[12px] font-medium uppercase tracking-wide text-[var(--tx5)]",
							children: h
						}, h))
					}) }), /* @__PURE__ */ jsx("tbody", { children: audit.map((a) => /* @__PURE__ */ jsxs("tr", {
						className: "border-b border-[var(--border)] last:border-0",
						children: [
							/* @__PURE__ */ jsx("td", {
								className: "whitespace-nowrap py-2 pr-4 font-mono text-[12.5px] text-[var(--tx5)]",
								children: a.id
							}),
							/* @__PURE__ */ jsx("td", {
								className: "whitespace-nowrap py-2 pr-4 text-[13.5px] text-[var(--tx4)]",
								children: a.at
							}),
							/* @__PURE__ */ jsx("td", {
								className: "py-2 pr-4",
								children: /* @__PURE__ */ jsxs("span", {
									className: `inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${a.kind === "credential" ? "bg-[var(--warn-bg)] text-[var(--warn-tx)]" : "bg-[var(--sunken)] text-[var(--tx4)]"}`,
									children: [a.kind === "credential" ? /* @__PURE__ */ jsx(ShieldAlert, {
										className: "h-3 w-3",
										strokeWidth: 2.5
									}) : /* @__PURE__ */ jsx(Lock, {
										className: "h-3 w-3",
										strokeWidth: 2.5
									}), a.kind === "credential" ? t("audKindCred") : t("audKindAccess")]
								})
							}),
							/* @__PURE__ */ jsxs("td", {
								className: "whitespace-nowrap py-2 pr-4 text-[13.5px] text-[var(--tx3)]",
								children: [
									L(a.who),
									" · ",
									L(a.branch)
								]
							}),
							/* @__PURE__ */ jsxs("td", {
								className: "py-2 pr-4 text-[13.5px] text-[var(--tx4)]",
								children: [/* @__PURE__ */ jsx("span", {
									className: "block max-w-[420px] truncate font-mono text-[12.5px]",
									title: a.detail,
									children: a.detail
								}), a.kinds && a.kinds.length > 0 && /* @__PURE__ */ jsx("span", {
									className: "mt-0.5 block text-[12px] text-[var(--tx5)]",
									children: a.kinds.map((k) => L(patternLabel(k))).join(" · ")
								})]
							})
						]
					}, a.id)) })]
				})
			})
		]
	})] });
}
function IngestDialog({ onAdd, onPreset, onClose }) {
	const { t } = useT();
	return /* @__PURE__ */ jsx(Modal, {
		wide: true,
		title: t("uploadDocs"),
		sub: t("navIngestionSub"),
		onClose,
		children: /* @__PURE__ */ jsx(IngestZone, {
			bare: true,
			onAdd,
			onPreset
		})
	});
}
function EngineDialog({ value, onSave, onClose }) {
	const { t } = useT();
	return /* @__PURE__ */ jsx(Modal, {
		wide: true,
		title: t("navEngine"),
		sub: t("navEngineSub"),
		onClose,
		children: /* @__PURE__ */ jsx(EngineSettings, {
			bare: true,
			value,
			onSave
		})
	});
}
function AdminNav({ tab, setTab, onRerun, lang, setLang, theme, setTheme, onReset, onEngine, persona, setPersona }) {
	const { t } = useT();
	const items = ADMIN_SECTIONS.map((x) => ({
		...x,
		label: t(x.key)
	}));
	return /* @__PURE__ */ jsxs("aside", {
		className: "hidden w-60 flex-none flex-col border-r border-[var(--border)] pb-3 md:flex",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "flex h-12 flex-none items-center gap-2.5 px-4",
				children: [/* @__PURE__ */ jsx(PPCBMark, {
					className: "h-8 w-8",
					rounded: "rounded-lg"
				}), /* @__PURE__ */ jsx("span", {
					className: "min-w-0 truncate text-[15px] font-semibold tracking-tight text-[var(--tx1)]",
					children: t("adminConsole")
				})]
			}),
			/* @__PURE__ */ jsx("nav", {
				className: "flex flex-col gap-0.5 px-2 pt-3",
				children: items.map((x) => {
					const on = tab === x.id;
					const Glyph = x.icon;
					return /* @__PURE__ */ jsxs("button", {
						type: "button",
						onClick: () => setTab(x.id),
						"aria-current": on ? "page" : void 0,
						className: `flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[14px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]
                ${on ? "bg-[var(--sunken)] text-[var(--tx1)]" : "text-[var(--tx4)] hover:bg-[var(--card)] hover:text-[var(--tx1)]"}`,
						children: [/* @__PURE__ */ jsx(Glyph, {
							className: `h-4 w-4 flex-none ${on ? "text-[var(--tx2)]" : "text-[var(--tx5)]"}`,
							strokeWidth: 2
						}), /* @__PURE__ */ jsx("span", {
							className: "min-w-0 flex-1 truncate",
							children: x.label
						})]
					}, x.id);
				})
			}),
			/* @__PURE__ */ jsxs("a", {
				href: "?view=teller",
				target: "_blank",
				rel: "noopener noreferrer",
				className: "mx-2 mt-2 flex items-center gap-2.5 rounded-lg border-t border-[var(--border)] px-2.5 pb-1.5 pt-3 text-left text-[14px] font-medium text-[var(--tx4)] transition-colors hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
				children: [
					/* @__PURE__ */ jsx(MessageSquare, {
						className: "h-4 w-4 flex-none text-[var(--tx5)]",
						strokeWidth: 2
					}),
					/* @__PURE__ */ jsx("span", {
						className: "min-w-0 flex-1 truncate",
						children: t("openCopilot")
					}),
					/* @__PURE__ */ jsx(ArrowUpRight, {
						className: "h-4 w-4 flex-none text-[var(--tx5)]",
						strokeWidth: 2
					})
				]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "mt-auto px-2",
				children: [
					/* @__PURE__ */ jsxs("button", {
						type: "button",
						onClick: onRerun,
						className: "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-[var(--tx5)] transition-colors hover:bg-[var(--card)] hover:text-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
						children: [/* @__PURE__ */ jsx(RotateCcw, {
							className: "h-3.5 w-3.5 flex-none",
							strokeWidth: 2
						}), /* @__PURE__ */ jsx("span", {
							className: "min-w-0 flex-1 truncate",
							children: t("setupRerun")
						})]
					}),
					/* @__PURE__ */ jsx("div", {
						className: "mt-1 px-1",
						children: /* @__PURE__ */ jsx(RoleIcons, {
							persona,
							setPersona
						})
					}),
					/* @__PURE__ */ jsxs("div", {
						className: "mt-1.5 flex items-center gap-2 border-t border-[var(--border)] px-1 pt-2",
						children: [
							/* @__PURE__ */ jsxs("span", {
								className: "relative flex-none",
								children: [/* @__PURE__ */ jsx("span", {
									className: "flex h-6 w-6 items-center justify-center rounded-full bg-[var(--sunken)] text-[11px] font-semibold text-[var(--tx3)]",
									children: "A"
								}), /* @__PURE__ */ jsx("span", {
									title: t("signedInAD"),
									className: "absolute -bottom-0.5 -right-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-[var(--tx1)] ring-2 ring-[var(--page)]",
									children: /* @__PURE__ */ jsx(ShieldCheck, {
										className: "h-2 w-2 text-[var(--page)]",
										strokeWidth: 3
									})
								})]
							}),
							/* @__PURE__ */ jsxs("span", {
								className: "min-w-0 flex-1",
								children: [/* @__PURE__ */ jsx("span", {
									className: "block truncate text-[13px] font-medium text-[var(--tx1)]",
									children: ADMIN_ID
								}), /* @__PURE__ */ jsx("span", {
									className: "block truncate text-[11.5px] text-[var(--tx5)]",
									children: t("signedInAD")
								})]
							}),
							/* @__PURE__ */ jsx(SettingsMenu, {
								up: true,
								lang,
								setLang,
								theme,
								setTheme,
								onReset,
								onEngine
							})
						]
					})
				]
			})
		]
	});
}
function AdminConsole({ onTag, onPublish, reports, audit, onAssignReport, onResolveReport, rows, onAdd, onPreset, onPreview, tab, setTab, onReindexRow, onArchiveRow, onDeleteRows, onReindexRows, onArchiveRows, onRetagRows, onIngestOpen, publishOk, onApprovePublish, setupAt, setupBusy, setupRowsDone, setupLog, setupPct, setupDialog, setupChoice, setupDone, period, onPeriod, statBusy, gapRequests, onRequestGap, onAskStep, onCloseDialog, onRunStep, onFinishSetup, onRerunSetup }) {
	const { t } = useT();
	if (!setupDone) return /* @__PURE__ */ jsx(AdminSetup, {
		at: setupAt,
		busy: setupBusy,
		rowsDone: setupRowsDone,
		log: setupLog,
		pct: setupPct,
		dialog: setupDialog,
		choice: setupChoice,
		onAsk: onAskStep,
		onCloseDialog,
		onRun: onRunStep,
		onFinish: onFinishSetup
	});
	const section = ADMIN_SECTIONS.find((x) => x.id === tab) || ADMIN_SECTIONS[0];
	const heading = t(section.key);
	const standfirst = t(section.key + "Sub");
	return /* @__PURE__ */ jsx("div", {
		className: "h-full overflow-y-auto",
		children: /* @__PURE__ */ jsxs("div", {
			className: "w-full px-6 py-7 lg:px-10 xl:px-14",
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "flex flex-wrap items-start justify-between gap-3",
					children: [
						/* @__PURE__ */ jsxs("div", {
							className: "min-w-0",
							children: [/* @__PURE__ */ jsx("h1", {
								className: "text-[20px] font-semibold tracking-tight text-[var(--tx1)]",
								children: heading
							}), /* @__PURE__ */ jsx("p", {
								className: "mt-1 text-[15px] leading-[1.5] text-[var(--tx4)]",
								children: standfirst
							})]
						}),
						tab === "overview" && /* @__PURE__ */ jsxs("span", {
							className: "flex flex-wrap items-center gap-2",
							children: [/* @__PURE__ */ jsxs("button", {
								type: "button",
								onClick: onIngestOpen,
								className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--tx1)] px-3.5 py-1.5 text-[14px] font-medium text-[var(--page)] transition-colors hover:bg-[var(--tx2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2",
								children: [/* @__PURE__ */ jsx(Plus, {
									className: "h-4 w-4",
									strokeWidth: 2.5
								}), t("ovAddDoc")]
							}), [{
								id: "analytics",
								label: t("ovSeeAnalytics")
							}, {
								id: "library",
								label: t("ovSeeLibrary")
							}].map((x) => /* @__PURE__ */ jsxs("button", {
								type: "button",
								onClick: () => setTab(x.id),
								className: "inline-flex items-center gap-1.5 rounded-full bg-[var(--sunken)] px-3.5 py-1.5 text-[14px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
								children: [x.label, /* @__PURE__ */ jsx(ArrowUpRight, {
									className: "h-4 w-4",
									strokeWidth: 2.5
								})]
							}, x.id))]
						}),
						tab === "analytics" && /* @__PURE__ */ jsxs("span", {
							className: "flex flex-none items-center gap-2.5",
							children: [/* @__PURE__ */ jsx("span", {
								className: "hidden text-[13px] text-[var(--tx5)] sm:inline",
								children: t("vsPrev")
							}), /* @__PURE__ */ jsx(PeriodPicker, {
								value: period,
								onChange: onPeriod
							})]
						})
					]
				}),
				tab === "analytics" && /* @__PURE__ */ jsxs("div", {
					className: "mt-5",
					children: [/* @__PURE__ */ jsx(HeadlineStrip, {
						period,
						busy: statBusy
					}), /* @__PURE__ */ jsx(SystemStatusLine, {})]
				}),
				tab === "overview" && /* @__PURE__ */ jsx(OverviewDashboard, {
					rows,
					go: setTab
				}),
				tab === "library" && /* @__PURE__ */ jsx(KnowledgeLibrary, {
					rows,
					onPreview,
					onReindex: onReindexRow,
					onArchive: onArchiveRow,
					onDelete: onDeleteRows,
					onBatchReindex: onReindexRows,
					onBatchArchive: onArchiveRows,
					onRetag: onRetagRows,
					onTag,
					onPublish,
					onUpload: onIngestOpen
				}),
				tab === "governance" && /* @__PURE__ */ jsx(GovernanceView, {
					reports,
					audit,
					onAssign: onAssignReport,
					onResolve: onResolveReport
				}),
				tab === "library" && /* @__PURE__ */ jsx(TestBeforePublish, {}),
				tab === "library" && /* @__PURE__ */ jsx(PublishQueue, {
					approved: publishOk,
					onApprove: onApprovePublish
				}),
				tab === "analytics" && /* @__PURE__ */ jsxs("div", {
					className: "mt-6",
					children: [/* @__PURE__ */ jsxs("div", {
						className: "grid gap-2.5 lg:grid-cols-2",
						children: [/* @__PURE__ */ jsx(TopSopsPanel, {
							period,
							busy: statBusy
						}), /* @__PURE__ */ jsx(BranchActivityPanel, {
							period,
							busy: statBusy
						})]
					}), /* @__PURE__ */ jsx(KnowledgeGapPanel, {
						requests: gapRequests,
						onRequest: onRequestGap
					})]
				})
			]
		})
	});
}
[
	{
		id: "ux",
		rows: [
			{
				id: "ux1",
				by: "state"
			},
			{
				id: "ux2",
				by: "state"
			},
			{
				id: "ux3",
				by: "state"
			},
			{
				id: "ux4",
				by: "state"
			},
			{
				id: "ux5",
				by: "state"
			},
			{
				id: "ux6",
				by: "state"
			},
			{
				id: "ux7",
				by: "state"
			},
			{
				id: "ux8",
				by: "state"
			}
		]
	},
	{
		id: "trust",
		rows: [
			{
				id: "tr1",
				by: "state"
			},
			{
				id: "tr2",
				by: "state"
			},
			{
				id: "tr3",
				by: "state"
			},
			{
				id: "tr4",
				by: "state"
			},
			{
				id: "tr5",
				by: "state"
			},
			{
				id: "tr6",
				by: "state"
			},
			{
				id: "tr7",
				by: "design"
			}
		]
	},
	{
		id: "admin",
		rows: [
			{
				id: "ad1",
				by: "state"
			},
			{
				id: "ad2",
				by: "state"
			},
			{
				id: "ad3",
				by: "state"
			},
			{
				id: "ad4",
				by: "state"
			},
			{
				id: "ad5",
				by: "state"
			},
			{
				id: "ad6",
				by: "design"
			}
		]
	},
	{
		id: "sec",
		rows: [
			{
				id: "se1",
				by: "state"
			},
			{
				id: "se2",
				by: "state"
			},
			{
				id: "se3",
				by: "state"
			},
			{
				id: "se4",
				by: "design"
			},
			{
				id: "se5",
				by: "design"
			}
		]
	}
].reduce((n, g) => n + g.rows.length, 0);
var DEMO_STEPS = [
	{
		id: "ingest",
		anchor: "queue",
		persona: "admin",
		adminView: "library",
		copy: "demo1Prompt"
	},
	{
		id: "tag",
		anchor: "queue",
		persona: "admin",
		adminView: "library",
		copy: "demo2Prompt"
	},
	{
		id: "publish",
		anchor: "publish",
		persona: "admin",
		adminView: "library",
		copy: "demo3Prompt"
	},
	{
		id: "guard",
		anchor: "alert",
		persona: "staff",
		copy: "demo4Prompt",
		prompt: true
	},
	{
		id: "answer",
		anchor: "answer",
		persona: "staff",
		copy: "demo5Prompt",
		prompt: true
	},
	{
		id: "cite",
		anchor: "drawer",
		persona: "staff",
		copy: "demo6Prompt"
	},
	{
		id: "rbac",
		anchor: "scope",
		persona: "staff",
		copy: "demo7Prompt"
	}
];
var TAG_SCOPE = {
	owner: "Branch Operations (COD)",
	effective: "Aug 2026",
	scope: "Branch Operations - Level 1"
};
function DemoTasksDock({ tasks, active, running, open, setOpen, onRun, onResetTasks }) {
	const { t } = useT();
	const done = DEMO_STEPS.filter((x) => tasks[x.id]).length;
	const all = done === DEMO_STEPS.length;
	return /* @__PURE__ */ jsxs("aside", {
		"data-demo": "review",
		className: "fixed bottom-4 right-4 z-[46] flex w-[min(360px,92vw)] flex-col overflow-hidden rounded-xl bg-[var(--card)] shadow-[0_6px_24px_rgba(0,0,0,0.16),0_0_0_1px_var(--border)]",
		children: [/* @__PURE__ */ jsxs("div", {
			className: "flex flex-none items-center gap-1.5 pr-1.5",
			children: [
				/* @__PURE__ */ jsxs("button", {
					type: "button",
					onClick: () => setOpen((v) => !v),
					"aria-expanded": open,
					className: "flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-2.5 pl-3.5 pr-1 text-left transition-colors hover:bg-[var(--sunken)] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]",
					children: [
						/* @__PURE__ */ jsx(ClipboardList, {
							className: "h-3.5 w-3.5 flex-none text-[var(--tx5)]",
							strokeWidth: 2
						}),
						/* @__PURE__ */ jsx("span", {
							className: "min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--tx1)]",
							children: t("tasksTitle")
						}),
						/* @__PURE__ */ jsx("span", {
							className: `flex-none rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums ${all ? "bg-[var(--ok-bg)] text-[var(--ok)]" : "bg-[var(--sunken)] text-[var(--tx4)]"}`,
							children: t("tasksCount").replace("{n}", String(done)).replace("{total}", String(DEMO_STEPS.length))
						})
					]
				}),
				/* @__PURE__ */ jsx("button", {
					type: "button",
					onClick: onResetTasks,
					"data-demo": "reset-tasks",
					title: t("tasksReset"),
					"aria-label": t("tasksReset"),
					className: "flex-none cursor-pointer rounded-lg p-1.5 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
					children: /* @__PURE__ */ jsx(RotateCcw, {
						className: "h-3.5 w-3.5",
						strokeWidth: 2
					})
				}),
				/* @__PURE__ */ jsx("button", {
					type: "button",
					onClick: () => setOpen((v) => !v),
					"aria-label": t("tasksTitle"),
					className: "flex-none cursor-pointer rounded-lg p-1.5 text-[var(--tx5)] transition-colors hover:bg-[var(--sunken)] hover:text-[var(--tx1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
					children: /* @__PURE__ */ jsx(ChevronDown, {
						className: `h-3.5 w-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`,
						strokeWidth: 2.25
					})
				})
			]
		}), /* @__PURE__ */ jsx("div", {
			className: `grid transition-all duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`,
			children: /* @__PURE__ */ jsx("div", {
				className: "overflow-hidden",
				children: /* @__PURE__ */ jsx("div", {
					className: "max-h-[min(62vh,520px)] overflow-y-auto border-t border-[var(--border)] px-3.5 pb-3 pt-1",
					children: DEMO_STEPS.map((x, i) => {
						const on = tasks[x.id];
						const current = i === active;
						const locked = i > active;
						return /* @__PURE__ */ jsxs("div", {
							"data-task-row": i + 1,
							"data-task-done": on ? "1" : "0",
							"data-task-locked": locked ? "1" : "0",
							className: `flex gap-2.5 py-2.5 ${i ? "border-t border-[var(--border2)]" : ""} ${locked ? "opacity-45" : ""}`,
							children: [on ? /* @__PURE__ */ jsx(CheckCircle2, {
								className: "mt-[2px] h-4 w-4 flex-none text-[var(--ok)]",
								strokeWidth: 2.25
							}) : /* @__PURE__ */ jsx("span", {
								className: `mt-[2px] flex h-4 w-4 flex-none items-center justify-center rounded-full text-[10px] font-semibold tabular-nums ${current ? "bg-[var(--tx1)] text-[var(--page)]" : "bg-[var(--sunken)] text-[var(--tx5)]"}`,
								children: i + 1
							}), /* @__PURE__ */ jsxs("div", {
								className: "min-w-0 flex-1",
								children: [
									/* @__PURE__ */ jsx("p", {
										className: `text-[12.5px] leading-[1.4] ${on ? "font-medium text-[var(--ok)]" : current ? "font-medium text-[var(--tx1)]" : "text-[var(--tx2)]"}`,
										children: t("demo" + (i + 1) + "Task")
									}),
									/* @__PURE__ */ jsx("p", {
										className: "mt-px text-[11px] leading-[1.4] text-[var(--tx5)]",
										children: t("demo" + (i + 1) + "Where")
									}),
									/* @__PURE__ */ jsxs("p", {
										className: `mt-1.5 rounded-lg bg-[var(--sunken)] px-2.5 py-1.5 text-[11.5px] leading-[1.45] ${x.prompt ? "font-serif text-[var(--tx2)]" : "text-[var(--tx4)]"}`,
										children: [
											x.prompt ? "“" : "",
											t("demo" + (i + 1) + "Prompt"),
											x.prompt ? "”" : ""
										]
									}),
									!on && !locked && /* @__PURE__ */ jsxs("button", {
										type: "button",
										onClick: () => onRun(i),
										disabled: running,
										"data-demo": "run-step",
										className: "mt-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--sunken)] px-3 py-1 text-[11.5px] font-medium text-[var(--tx1)] transition-colors hover:bg-[var(--hover)] disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]",
										children: [running ? /* @__PURE__ */ jsx(Loader2, {
											className: "h-3 w-3 flex-none animate-spin",
											strokeWidth: 2.5
										}) : /* @__PURE__ */ jsx(Play, {
											className: "h-3 w-3 flex-none text-[var(--tx4)]",
											strokeWidth: 2.5
										}), running ? t("stepRunning") : t("stepRun")]
									})
								]
							})]
						}, x.id);
					})
				})
			})
		})]
	});
}
function DemoToast({ n }) {
	const { t } = useT();
	return /* @__PURE__ */ jsx("div", {
		role: "status",
		className: "pointer-events-none fixed left-1/2 top-14 z-[80] -translate-x-1/2 animate-[fadeIn_200ms_ease-out]",
		children: /* @__PURE__ */ jsxs("span", {
			className: "flex items-center gap-2 rounded-full bg-[var(--tx1)] px-4 py-2 text-[13px] font-medium text-[var(--page)] shadow-lg",
			children: [/* @__PURE__ */ jsx("span", {
				className: "flex h-4 w-4 flex-none items-center justify-center rounded-full bg-[var(--ok)]",
				children: /* @__PURE__ */ jsx(Check, {
					className: "h-2.5 w-2.5 text-white",
					strokeWidth: 4
				})
			}), t("demoToast").replace("{n}", String(n))]
		})
	});
}
var uid = 5;
var nextId = () => `m${uid++}`;
var stamp = () => {
	try {
		return (/* @__PURE__ */ new Date()).toLocaleTimeString([], {
			hour: "2-digit",
			minute: "2-digit"
		});
	} catch {
		return "--:--";
	}
};
var readView = (fallback) => {
	try {
		if (typeof window === "undefined") return fallback;
		const v = new URLSearchParams(window.location.search).get("view");
		return v === "teller" || v === "admin" ? v : fallback;
	} catch {
		return fallback;
	}
};
var SETUP_KEY = "ppcb-copilot.setup-done";
var readSetupDone = () => {
	try {
		return typeof window !== "undefined" && window.localStorage.getItem(SETUP_KEY) === "1";
	} catch {
		return false;
	}
};
var writeSetupDone = (v) => {
	try {
		if (typeof window !== "undefined") window.localStorage.setItem(SETUP_KEY, v ? "1" : "0");
	} catch {}
};
function PPCBankCopilotWorkspace({ defaultLang = "ko", defaultView = "admin", defaultTheme = "light", defaultSetupDone = false, defaultAdminView = "overview" }) {
	const [lang, setLangRaw] = useState(defaultLang);
	const [view, setView] = useState(() => readView(defaultView));
	const [theme, setTheme] = useState(defaultTheme);
	const [indexRows, setIndexRows] = useState(INDEX_QUEUE);
	const [setupAt, setSetupAt] = useState(() => defaultSetupDone || readSetupDone() ? SETUP_STEPS.length : 0);
	const [setupBusy, setSetupBusy] = useState(false);
	const [setupRowsDone, setSetupRowsDone] = useState(0);
	const [setupLog, setSetupLog] = useState([]);
	const [setupPct, setSetupPct] = useState(0);
	const [setupDialog, setSetupDialog] = useState(null);
	const [setupChoice, setSetupChoice] = useState({});
	const [period, setPeriod] = useState("30d");
	const [statBusy, setStatBusy] = useState(false);
	const [gapRequests, setGapRequests] = useState({});
	const [adminView, setAdminView] = useState(defaultAdminView);
	const libSeenRef = useRef(defaultAdminView === "library");
	useEffect(() => {
		if (adminView === "library") libSeenRef.current = true;
	}, [adminView]);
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
	const [dockOpen, setDockOpen] = useState(false);
	const [convW, setConvW] = useState(null);
	const [audit, setAudit] = useState([]);
	const [liveData, setLiveData] = useState({
		documents: false,
		audit: false
	});
	useEffect(() => {
		if (!API_ENABLED) return void 0;
		let live = true;
		api.documents().then((rows) => {
			if (!live || !Array.isArray(rows) || !rows.length) return;
			setIndexRows(rows.map((d, i) => ({
				id: String(d.id ?? `srv-${i}`),
				name: d.doc_code ? `${d.doc_code} ${d.title || ""}`.trim() : d.title || "Untitled",
				format: String(d.doc_type_name || "doc").toLowerCase(),
				category: d.dept_name || "Unassigned",
				source: "PPCBank server",
				date: (d.effective_from || d.created_at || "").slice(0, 10),
				chunks: Number(d.chunk_count ?? 0),
				status: "live",
				version: d.revision ? `v${d.revision}` : "v1.0",
				publish: d.status === "PUBLISHED" || d.status == null ? "published" : "pending",
				tagged: true
			})));
			setLiveData((s) => ({
				...s,
				documents: true
			}));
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
				detail: [r.action, r.target].filter(Boolean).join(" · ")
			})));
			setLiveData((s) => ({
				...s,
				audit: true
			}));
		});
		return () => {
			live = false;
		};
	}, []);
	const auditUid = useRef(1);
	const [demoRunning, setDemoRunning] = useState(false);
	const [demoCopied, setDemoCopied] = useState(null);
	const [revOpen, setRevOpen] = useState(false);
	const [seenAnswers, setSeenAnswers] = useState(() => /* @__PURE__ */ new Set());
	const [attSeen, setAttSeen] = useState(false);
	const [demoToast, setDemoToast] = useState(null);
	const [citeSeen, setCiteSeen] = useState(false);
	const [seenLangs, setSeenLangs] = useState(() => /* @__PURE__ */ new Set([defaultLang]));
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
	const [messages, setMessages] = useState([]);
	const timers = useRef([]);
	useEffect(() => () => timers.current.forEach(clearTimeout), []);
	const later = (fn, ms) => {
		timers.current.push(setTimeout(fn, ms));
	};
	useEffect(() => {
		const pending = /* @__PURE__ */ new Map();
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
		if (el) el.scrollTo({
			top: el.scrollHeight,
			behavior: "smooth"
		});
	}, [messages]);
	const openCite = useCallback((ck) => {
		setCiteSeen(true);
		if (drawerOpen && tab === "document" && activeCite === ck) {
			setDrawerOpen(false);
			return;
		}
		setActiveCite(ck);
		setTab("document");
		setDrawerOpen(true);
	}, [
		drawerOpen,
		tab,
		activeCite
	]);
	const newChat = useCallback(() => {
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
		setConvW(null);
		setSupCase(null);
		setTab("document");
		setDraft("");
		setBusy(false);
		setView("teller");
		later(() => {
			if (composerRef.current) composerRef.current.focus();
		}, 40);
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
		setConvW(null);
		setSupCase(null);
		setSupDecisions({});
		setTab("document");
		setDraft("");
		setBusy(false);
		setScope("all");
		setModel("auto");
		setView("admin");
		setAudit([]);
		setSeenPersonas(/* @__PURE__ */ new Set(["staff"]));
		setTheme("light");
		setLang("ko");
		setSeenLangs(/* @__PURE__ */ new Set(["ko"]));
		setCiteSeen(false);
		setDemoToast(null);
		demoPrev.current = null;
		setRevOpen(false);
		setSeenAnswers(/* @__PURE__ */ new Set());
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
	const approvePublish = useCallback((id) => {
		setPublishOk((prev) => ({
			...prev,
			[id]: true
		}));
	}, []);
	const changePeriod = useCallback((id) => {
		setPeriod((prev) => {
			if (prev === id) return prev;
			setStatBusy(true);
			later(() => setStatBusy(false), 420);
			return id;
		});
	}, []);
	const requestGap = useCallback((q) => {
		setGapRequests((prev) => prev[q] ? prev : {
			...prev,
			[q]: "sending"
		});
		later(() => setGapRequests((prev) => ({
			...prev,
			[q]: "sent"
		})), 700);
	}, []);
	const decideCase = useCallback((id, verdict, why) => {
		setSupDecisions((prev) => ({
			...prev,
			[id]: {
				verdict,
				why
			}
		}));
	}, []);
	const openForm = useCallback((code) => {
		setActiveForm(code);
		setTab("form");
		setDrawerOpen(true);
	}, []);
	const setRowStatus = useCallback((id, status, chunks) => {
		setIndexRows((prev) => prev.map((r) => r.id === id ? {
			...r,
			status,
			...chunks == null ? {} : { chunks }
		} : r));
	}, []);
	const addUploads = useCallback((names, meta) => {
		const m = meta || {};
		const dept = m.dept || DEPARTMENTS[0];
		const added = names.map((name) => {
			const ext = (name.split(".").pop() || "pdf").toLowerCase();
			return {
				id: "u" + uploadUid.current++,
				name,
				format: [
					"html",
					"pdf",
					"xlsx",
					"docx",
					"jpg",
					"png"
				].includes(ext) ? ext : "pdf",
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
				publish: "draft",
				tagged: false,
				uploaded: true
			};
		});
		setIndexRows((prev) => [...added, ...prev]);
		added.forEach((r, i) => {
			later(() => setRowStatus(r.id, "vectorizing"), 900 + i * 400);
			later(() => setRowStatus(r.id, "live", 12 + r.name.length * 7 % 240), 2200 + i * 500);
		});
	}, [setRowStatus]);
	const ingestPreset = useCallback((meta) => addUploads(PRESET_INGEST, meta), [addUploads]);
	const askSetupStep = useCallback((id) => {
		if (!setupBusy) setSetupDialog(id);
	}, [setupBusy]);
	const closeSetupDialog = useCallback(() => setSetupDialog(null), []);
	const runSetupStep = useCallback((id, picked) => {
		if (setupBusy) return;
		if (id === "ingest") addUploads(picked && picked.length ? picked : PRESET_INGEST, {
			dept: DEPARTMENTS[0],
			sens: SENSITIVITY[1]
		});
		const step = SETUP_STEPS.find((x) => x.id === id);
		const all = step && step.rows || [];
		const rows = picked && all.length ? all.filter((r) => picked.includes(r.a)) : all;
		const count = picked ? picked.length : rows.length;
		const lines = [
			...step && step.log || [],
			...rows.map((r) => r.log).filter(Boolean),
			...step && step.logDone ? [step.logDone] : []
		].map((line) => line.replace("{n}", String(count)));
		if (picked) setSetupChoice((prev) => ({
			...prev,
			[id]: picked
		}));
		else if (all.length) setSetupChoice((prev) => ({
			...prev,
			[id]: all.map((r) => r.a)
		}));
		setSetupDialog(null);
		setSetupBusy(true);
		setSetupRowsDone(0);
		setSetupPct(0);
		const GAP = 340;
		lines.forEach((text, i) => later(() => {
			const d = /* @__PURE__ */ new Date();
			const time = [
				d.getHours(),
				d.getMinutes(),
				d.getSeconds()
			].map((x) => String(x).padStart(2, "0")).join(":");
			setSetupLog((prev) => [...prev, {
				id: id + "-" + i,
				time,
				text,
				kind: i === lines.length - 1 ? "ok" : "info"
			}]);
			setSetupPct(Math.round((i + 1) / lines.length * 100));
		}, 240 + i * GAP));
		rows.forEach((_, i) => later(() => setSetupRowsDone(i + 1), 420 + i * 420));
		const settle = Math.max(lines.length ? 240 + lines.length * GAP : 0, rows.length ? 420 + rows.length * 420 : 0, 800);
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
	const tagRows = useCallback((ids) => {
		const hit = new Set(ids);
		setIndexRows((prev) => prev.map((r) => hit.has(r.id) ? {
			...r,
			tagged: true,
			owner: TAG_SCOPE.owner,
			effective: TAG_SCOPE.effective,
			scope: TAG_SCOPE.scope,
			publish: "pending"
		} : r));
	}, []);
	const publishRows = useCallback((ids) => {
		const hit = new Set(ids);
		setIndexRows((prev) => prev.map((r) => hit.has(r.id) && r.tagged ? {
			...r,
			publish: "published"
		} : r));
		if (API_ENABLED) ids.forEach((id) => {
			api.decideApproval(id, "APPROVE");
		});
	}, []);
	const retagRows = useCallback((ids, category) => {
		const hit = new Set(ids);
		setIndexRows((prev) => prev.map((r) => hit.has(r.id) ? {
			...r,
			category
		} : r));
	}, []);
	const archiveRows = useCallback((ids) => {
		const hit = new Set(ids);
		setIndexRows((prev) => prev.map((r) => hit.has(r.id) ? {
			...r,
			archived: true
		} : r));
	}, []);
	useCallback(() => {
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
		setIndexRows((prev) => prev.map((r) => r.id === id ? {
			...r,
			archived: !r.archived
		} : r));
	}, []);
	const openBrowse = useCallback(() => {
		setBrowsing(true);
		setTab("browse");
		setDrawerOpen(true);
	}, []);
	const openFile = useCallback((key) => {
		setAttSeen(true);
		if (drawerOpen && tab === "attachments" && attOpen === key) {
			setDrawerOpen(false);
			return;
		}
		setAttOpen(key);
		setTab("attachments");
		setDrawerOpen(true);
	}, [
		drawerOpen,
		tab,
		attOpen
	]);
	const openAttachments = useCallback(() => {
		setAttSeen(true);
		setTab("attachments");
		setDrawerOpen(true);
	}, []);
	const attachFile = useCallback((code, i) => {
		setFormState((prev) => {
			const cur = prev[code] || { attached: [] };
			const at = cur.attached || [];
			return {
				...prev,
				[code]: {
					...cur,
					attached: at.includes(i) ? at.filter((x) => x !== i) : [...at, i]
				}
			};
		});
	}, []);
	const submitForm = useCallback((code) => {
		setFormState((prev) => ({
			...prev,
			[code]: {
				...prev[code] || {},
				ref: FORM_REF[code] || "GW-2026-0000"
			}
		}));
	}, []);
	const patch = (id, fields) => setMessages((prev) => prev.map((m) => m.id === id ? {
		...m,
		...fields
	} : m));
	const persona = view === "admin" ? "admin" : role === "BRANCH_SUPERVISOR" ? "supervisor" : "staff";
	const [seenPersonas, setSeenPersonas] = useState(() => /* @__PURE__ */ new Set(["staff"]));
	const setPersona = useCallback((p) => {
		setSeenPersonas((prev) => prev.has(p) ? prev : /* @__PURE__ */ new Set([...prev, p]));
		if (p === "admin") {
			setView("admin");
			return;
		}
		setView("teller");
		if (p === "supervisor") {
			setRole("BRANCH_SUPERVISOR");
			setSidebarOpen(true);
			return;
		}
		setRole("BRANCH_TELLER");
		setSupCase(null);
	}, []);
	const assignReport = useCallback((id, owner) => {
		setReports((prev) => prev.map((r) => r.id === id ? {
			...r,
			owner,
			state: owner ? "assigned" : "open"
		} : r));
	}, []);
	const resolveReport = useCallback((id) => {
		setReports((prev) => prev.map((r) => r.id === id ? {
			...r,
			state: "resolved"
		} : r));
	}, []);
	const rateAnswer = useCallback((msgId, kind) => {
		setFeedback((prev) => ({
			...prev,
			[msgId]: prev[msgId] === kind ? null : kind
		}));
	}, []);
	const reportAnswer = useCallback((msgId, question) => {
		setFeedback((prev) => ({
			...prev,
			[msgId]: "reported"
		}));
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
				state: "open"
			}, ...prev];
		});
	}, [role]);
	const setLang = useCallback((l) => {
		setSeenLangs((prev) => prev.has(l) ? prev : /* @__PURE__ */ new Set([...prev, l]));
		setLangRaw(l);
	}, []);
	const logAudit = useCallback((entry) => {
		setAudit((prev) => [{
			id: "SEC-" + String(auditUid.current++).padStart(4, "0"),
			at: stamp(),
			...entry
		}, ...prev].slice(0, 40));
	}, []);
	const send = useCallback((text) => {
		if (busy) return;
		const flagged = scanSensitive(text);
		if (flagged.length) {
			const masked = maskSensitive(text);
			const qid = nextId();
			const sid = nextId();
			setDraft("");
			setDockOpen(false);
			setMessages((prev) => [
				...prev,
				{
					id: qid,
					role: "user",
					text: masked,
					masked: true
				},
				{
					id: sid,
					role: "assistant",
					status: "security",
					kinds: flagged
				}
			]);
			logAudit({
				kind: "credential",
				who: ROLES[role].staffId,
				branch: ROLES[role].branch,
				kinds: flagged,
				detail: masked
			});
			return;
		}
		setBusy(true);
		setDraft("");
		setDockOpen(false);
		const routed = ANSWERS[routeQuery(text)];
		const clearance = ROLES[role].clearance || 1;
		const blocked = routed.minClearance && clearance < routed.minClearance;
		if (blocked) logAudit({
			kind: "access",
			who: ROLES[role].staffId,
			branch: ROLES[role].branch,
			kinds: [],
			detail: text.length > 80 ? text.slice(0, 80) + "…" : text
		});
		const answer = blocked ? ANSWERS.restricted : routed;
		setSeenAnswers((prev) => {
			const key = blocked ? "restricted" : routeQuery(text);
			return prev.has(key) ? prev : /* @__PURE__ */ new Set([...prev, key]);
		});
		const uid1 = nextId();
		const aid = nextId();
		const chips = chipsFor(answer);
		const reasons = (MODELS.find((m) => m.id === model) || MODELS[0]).reasoning;
		setMessages((prev) => [
			...prev,
			{
				id: uid1,
				role: "user",
				text
			},
			{
				id: aid,
				role: "assistant",
				status: "retrieving",
				phase: 0,
				chipsShown: 0,
				answer
			}
		]);
		setHistory((prev) => [{
			id: uid1,
			label: text.length > 40 ? text.slice(0, 40) + "…" : text,
			q: text
		}, ...prev].slice(0, 12));
		setActiveMsg(aid);
		if (API_ENABLED) api.ask(text).then((payload) => {
			if (!payload) return;
			if (payload.error === "SENSITIVE_DATA_BLOCKED") {
				patch(aid, {
					status: "security",
					kinds: (payload.classes || []).map((c) => c.id)
				});
				setBusy(false);
				return;
			}
			const adapted = adaptBackendAnswer(payload);
			if (adapted) patch(aid, { answer: adapted });
		});
		chips.forEach((_, i) => later(() => patch(aid, { chipsShown: i + 1 }), 280 + i * 150));
		const searchEnd = 280 + chips.length * 150 + 260;
		const composeAt = reasons ? searchEnd + 950 : searchEnd;
		if (reasons) later(() => patch(aid, { phase: 1 }), searchEnd);
		later(() => patch(aid, { phase: 2 }), composeAt);
		later(() => {
			patch(aid, {
				status: "streaming",
				revealed: 0
			});
			if (answer.sources && answer.sources.length && !answer.noMatch) setActiveCite(answer.sources[0].key);
			answer.blocks.forEach((_, i) => later(() => patch(aid, { revealed: i + 1 }), 150 * (i + 1)));
			later(() => {
				patch(aid, { status: "done" });
				setBusy(false);
			}, 150 * (answer.blocks.length + 1) + 150);
		}, composeAt + 380);
	}, [
		busy,
		model,
		role,
		logAudit
	]);
	const runDemo = useCallback((q) => {
		if (busy) return;
		setDraft(q);
		timers.current.push(setTimeout(() => send(q), 420));
	}, [busy, send]);
	const fillPrompt = useCallback((q) => {
		if (busy) return;
		setDraft(q);
		if (composerRef.current) composerRef.current.focus();
	}, [busy]);
	const liveUploads = useMemo(() => indexRows.filter((r) => r.uploaded && r.status === "live" && !r.archived), [indexRows]);
	const shownCite = drawerOpen && tab === "document" ? activeCite : null;
	const active = useMemo(() => messages.find((m) => m.id === activeMsg && m.role === "assistant"), [messages, activeMsg]);
	const activeAnswer = active && active.answer ? active.answer : EMPTY_ANSWER;
	const activeChecks = checks[activeMsg] || [];
	const toggleCheck = (i) => setChecks((prev) => {
		const cur = prev[activeMsg] || [];
		return {
			...prev,
			[activeMsg]: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]
		};
	});
	const demoState = useMemo(() => {
		const evidence = {
			ingest: indexRows.some((r) => r.uploaded && r.status === "live"),
			tag: indexRows.some((r) => r.uploaded && r.tagged),
			publish: indexRows.some((r) => r.uploaded && r.publish === "published"),
			guard: audit.some((a) => a.kind === "credential"),
			answer: messages.some((m) => m.answer && m.answer.nine && m.status === "done"),
			cite: citeSeen,
			rbac: seenPersonas.has("supervisor")
		};
		const out = {};
		let openSoFar = true;
		for (const step of DEMO_STEPS) {
			out[step.id] = openSoFar && evidence[step.id];
			if (!out[step.id]) openSoFar = false;
		}
		return out;
	}, [
		indexRows,
		audit,
		messages,
		citeSeen,
		seenPersonas
	]);
	const demoActive = useMemo(() => {
		const i = DEMO_STEPS.findIndex((x) => !demoState[x.id]);
		return i < 0 ? DEMO_STEPS.length : i;
	}, [demoState]);
	useCallback((i) => {
		const step = DEMO_STEPS[i];
		if (!step) return;
		setPersona(step.persona);
		if (step.adminView) setAdminView(step.adminView);
	}, [setPersona]);
	useMemo(() => {
		const asked = messages.some((m) => m.role === "user" && !m.masked);
		messages.some((m) => m.answer && m.status === "done");
		const nine = messages.some((m) => m.answer && m.answer.nine && m.status === "done");
		return {
			ux1: asked,
			ux2: messages.some((m) => m.role === "user" && SHORTCUTS.some((c) => DICT[lang] && DICT[lang][c.q] === m.text)) || asked,
			ux3: nine,
			ux4: seenAnswers.has("accountopen"),
			ux5: seenAnswers.has("accountopen"),
			ux6: citeSeen,
			ux7: audit.length > 0 || seenAnswers.has("nosource") || seenAnswers.has("restricted"),
			ux8: seenLangs.size >= 2,
			tr1: nine,
			tr2: nine,
			tr3: nine,
			tr4: seenAnswers.has("merchantloan"),
			tr5: seenAnswers.has("nosource"),
			tr6: seenAnswers.has("conflict") || nine,
			tr7: true,
			ad1: indexRows.some((r) => r.uploaded),
			ad2: indexRows.some((r) => r.uploaded),
			ad3: Object.keys(publishOk).length > 0 || libSeenRef.current,
			ad4: libSeenRef.current,
			ad5: reports.some((r) => r.state !== "open"),
			ad6: true,
			se1: seenPersonas.size >= 2,
			se2: audit.some((a) => a.kind === "access"),
			se3: audit.length > 0,
			se4: true,
			se5: true
		};
	}, [
		messages,
		seenAnswers,
		citeSeen,
		audit,
		seenLangs,
		indexRows,
		publishOk,
		reports,
		seenPersonas,
		lang,
		attSeen
	]);
	const stepText = useCallback((i) => {
		const step = DEMO_STEPS[i];
		if (!step) return "";
		const en = UI.en[step.copy] || "";
		return UI[lang] && UI[lang][step.copy] || en;
	}, [lang]);
	useCallback((i) => {
		const text = stepText(i);
		const mark = () => {
			setDemoCopied(i);
			later(() => setDemoCopied((cur) => cur === i ? null : cur), 1800);
		};
		try {
			if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
				navigator.clipboard.writeText(text).then(mark, mark);
				return;
			}
		} catch {}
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
		} catch {}
		mark();
	}, [stepText]);
	const autoRunStep = useCallback((i) => {
		const step = DEMO_STEPS[i];
		if (!step || demoRunning) return;
		setDemoRunning(true);
		setPersona(step.persona);
		if (step.adminView) setAdminView(step.adminView);
		const finish = (ms) => later(() => setDemoRunning(false), ms);
		if (step.id === "ingest") {
			later(() => ingestPreset({
				dept: DEPARTMENTS[0],
				sens: SENSITIVITY[1]
			}), 260);
			finish(3400);
			return;
		}
		if (step.id === "tag") {
			later(() => setIndexRows((prev) => {
				const ids = prev.filter((r) => r.uploaded && !r.tagged).map((r) => r.id);
				const hit = new Set(ids);
				return prev.map((r) => hit.has(r.id) ? {
					...r,
					tagged: true,
					owner: TAG_SCOPE.owner,
					effective: TAG_SCOPE.effective,
					scope: TAG_SCOPE.scope,
					publish: "pending"
				} : r);
			}), 320);
			finish(700);
			return;
		}
		if (step.id === "publish") {
			later(() => setIndexRows((prev) => prev.map((r) => r.uploaded && r.tagged && r.publish !== "published" ? {
				...r,
				publish: "published"
			} : r)), 320);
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
		const text = stepText(i);
		later(() => send(text), 320);
		finish(step.id === "answer" ? 5400 : 1400);
	}, [
		demoRunning,
		setPersona,
		stepText,
		send,
		openCite,
		ingestPreset
	]);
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
		setSeenAnswers(/* @__PURE__ */ new Set());
		setAttSeen(false);
		setCiteSeen(false);
		setIndexRows(INDEX_QUEUE);
		setSeenPersonas(/* @__PURE__ */ new Set([persona]));
		setDemoToast(null);
		demoPrev.current = null;
		libSeenRef.current = false;
		setBusy(false);
		setDraft("");
		setDemoRunning(false);
		setDemoCopied(null);
	}, [persona]);
	const demoPrev = useRef(null);
	useEffect(() => {
		if (!demoPrev.current) {
			demoPrev.current = { ...demoState };
			return;
		}
		const justDone = DEMO_STEPS.findIndex((x) => demoState[x.id] && !demoPrev.current[x.id]);
		demoPrev.current = { ...demoState };
		if (justDone < 0) return;
		setDemoToast(justDone);
		later(() => setDemoToast((cur) => cur === justDone ? null : cur), 3600);
	}, [demoState]);
	const turns = useMemo(() => {
		const out = [];
		messages.forEach((m) => {
			if (m.role === "user") out.push({
				q: m,
				a: null
			});
			else if (out.length) out[out.length - 1].a = m;
			else out.push({
				q: null,
				a: m
			});
		});
		return out;
	}, [messages]);
	return /* @__PURE__ */ jsx(LangCtx.Provider, {
		value: lang,
		children: /* @__PURE__ */ jsx(IndexCtx.Provider, {
			value: liveUploads,
			children: /* @__PURE__ */ jsxs("div", {
				style: THEME[theme],
				className: "ppcb flex h-screen w-full flex-col overflow-hidden bg-[var(--page)] font-sans text-[var(--tx1)] antialiased",
				children: [
					/* @__PURE__ */ jsx("style", { children: `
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
      ` }),
					/* @__PURE__ */ jsxs("div", {
						className: "flex min-h-0 w-full flex-1 overflow-hidden",
						children: [
							view === "admin" && setupDone && /* @__PURE__ */ jsx(AdminNav, {
								tab: adminView,
								setTab: setAdminView,
								onRerun: rerunSetup,
								lang,
								setLang,
								theme,
								setTheme,
								onReset: resetDemo,
								onEngine: () => setEngineOpen(true),
								persona,
								setPersona
							}),
							view === "admin" && setupDone && ingestOpen && /* @__PURE__ */ jsx(IngestDialog, {
								onAdd: (names, meta) => {
									addUploads(names, meta);
									setIngestOpen(false);
								},
								onPreset: (meta) => {
									ingestPreset(meta);
									setIngestOpen(false);
								},
								onClose: () => setIngestOpen(false)
							}),
							view === "admin" && setupDone && engineOpen && /* @__PURE__ */ jsx(EngineDialog, {
								value: engine,
								onSave: setEngine,
								onClose: () => setEngineOpen(false)
							}),
							view === "teller" && /* @__PURE__ */ jsx(Sidebar, {
								open: sidebarOpen,
								setOpen: setSidebarOpen,
								history,
								pinned: PINNED,
								onPick: runDemo,
								onNew: newChat,
								onBrowse: openBrowse,
								busy,
								role,
								setRole: (r) => {
									setRole(r);
									if (r !== "BRANCH_SUPERVISOR") setSupCase(null);
								},
								lang,
								setLang,
								theme,
								setTheme,
								onReset: resetDemo,
								supCase,
								onOpenCase: setSupCase,
								persona,
								setPersona
							}),
							/* @__PURE__ */ jsxs("div", {
								style: view === "teller" && drawerOpen && convW != null ? { "--conv": convW + "px" } : void 0,
								"data-demo": "conv",
								className: `flex min-w-0 flex-1 flex-col overflow-hidden ${view === "teller" && drawerOpen && convW != null ? "lg:w-[var(--conv)] lg:flex-none" : ""}`,
								children: [/* @__PURE__ */ jsx(Header, {
									theme,
									setTheme,
									lang,
									setLang,
									showSettings: view === "admin" && !setupDone,
									onReset: resetDemo,
									persona,
									role,
									showRoles: setupDone
								}), view === "admin" ? /* @__PURE__ */ jsx(AdminConsole, {
									onTag: tagRows,
									onPublish: publishRows,
									reports,
									audit,
									onAssignReport: assignReport,
									onResolveReport: resolveReport,
									rows: indexRows,
									onAdd: addUploads,
									onPreset: ingestPreset,
									onPreview: () => {
										setView("teller");
										openBrowse();
									},
									setupAt,
									setupBusy,
									setupRowsDone,
									setupLog,
									setupPct,
									setupDialog,
									setupChoice,
									setupDone,
									tab: adminView,
									setTab: setAdminView,
									onReindexRow: reindexRow,
									onArchiveRow: archiveRow,
									onDeleteRows: deleteRows,
									onReindexRows: reindexRows,
									onArchiveRows: archiveRows,
									onRetagRows: retagRows,
									onIngestOpen: () => setIngestOpen(true),
									publishOk,
									onApprovePublish: approvePublish,
									period,
									onPeriod: changePeriod,
									statBusy,
									gapRequests,
									onRequestGap: requestGap,
									onAskStep: askSetupStep,
									onCloseDialog: closeSetupDialog,
									onRunStep: runSetupStep,
									onFinishSetup: finishSetup,
									onRerunSetup: rerunSetup
								}) : supCase && ROLES[role].id === "BRANCH_SUPERVISOR" ? /* @__PURE__ */ jsx(SupervisorReview, {
									esc: ESCALATIONS.find((e) => e.id === supCase),
									decision: supDecisions[supCase],
									onDecide: decideCase,
									onOpenCite: openCite,
									activeCite: shownCite
								}) : /* @__PURE__ */ jsxs("div", {
									className: "relative min-h-0 flex-1",
									"data-demo": "stream",
									children: [messages.length === 0 ? /* @__PURE__ */ jsx("div", {
										className: "h-full overflow-y-auto",
										children: /* @__PURE__ */ jsxs("div", {
											className: "mx-auto flex min-h-full max-w-3xl flex-col justify-center px-4 py-8",
											children: [/* @__PURE__ */ jsx(EmptyState, {
												onPick: runDemo,
												busy,
												staffId: ROLES[role].staffId
											}), /* @__PURE__ */ jsxs("div", {
												className: "mt-6",
												children: [/* @__PURE__ */ jsx(Composer, {
													centered: true,
													value: draft,
													setValue: setDraft,
													onSend: send,
													busy,
													model,
													setModel,
													scope,
													setScope,
													inputRef: composerRef
												}), /* @__PURE__ */ jsx(Shortcuts, {
													onPick: fillPrompt,
													onBrowse: openBrowse,
													busy
												})]
											})]
										})
									}) : /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx("div", {
										ref: streamRef,
										className: "h-full overflow-y-auto",
										children: /* @__PURE__ */ jsx("div", {
											className: `mx-auto pb-44 pt-6 ${drawerOpen ? "max-w-full px-8" : "max-w-3xl px-4"}`,
											children: turns.map((t, i) => /* @__PURE__ */ jsxs("section", {
												className: i > 0 ? "mt-8" : "",
												children: [
													t.q && /* @__PURE__ */ jsxs("div", {
														className: "flex flex-col items-end",
														children: [/* @__PURE__ */ jsx("div", {
															className: "max-w-[85%] rounded-2xl bg-[var(--sunken)] px-4 py-2.5 text-[15px] leading-[1.5] text-[var(--tx1)]",
															children: t.q.text
														}), t.q.masked && /* @__PURE__ */ jsx(MaskedNote, {})]
													}),
													t.a && t.a.status === "security" && /* @__PURE__ */ jsx("div", {
														className: "mt-5",
														children: /* @__PURE__ */ jsx(SecurityIntercept, {
															msg: t.a,
															onRetry: fillPrompt
														})
													}),
													t.a && t.a.status !== "security" && /* @__PURE__ */ jsx("div", {
														className: "mt-5",
														onClick: () => {
															if (t.a.answer) setActiveMsg(t.a.id);
														},
														children: /* @__PURE__ */ jsx(Answer, {
															msg: t.a,
															checks: checks[t.a.id] || [],
															onToggleCheck: (i) => setChecks((p) => {
																const cur = p[t.a.id] || [];
																return {
																	...p,
																	[t.a.id]: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]
																};
															}),
															rating: feedback[t.a.id],
															onRate: rateAnswer,
															onReport: (id) => reportAnswer(id, t.q ? t.q.text : ""),
															role,
															approval: approvals[t.a.id],
															onApprovalChange: (id, v) => setApprovals((p) => ({
																...p,
																[id]: v
															})),
															onOpenCite: openCite,
															activeKey: shownCite,
															onOpenForm: openForm,
															onOpenAttachments: () => {
																setActiveMsg(t.a.id);
																openAttachments();
															},
															onOpenFile: (k) => {
																setActiveMsg(t.a.id);
																openFile(k);
															}
														})
													})
												]
											}, t.q ? t.q.id : t.a.id))
										})
									}), /* @__PURE__ */ jsx(Composer, {
										value: draft,
										setValue: setDraft,
										onSend: send,
										busy,
										model,
										setModel,
										scope,
										setScope,
										wide: drawerOpen,
										inputRef: composerRef
									})] }), /* @__PURE__ */ jsx(SourcesCapsule, {
										chips: chipsFor(activeAnswer),
										open: dockOpen,
										setOpen: setDockOpen,
										onOpenCite: openCite,
										onOpenFile: openFile
									})]
								})]
							}),
							view === "teller" && drawerOpen && /* @__PURE__ */ jsx(ResizeHandle, {
								width: convW,
								setWidth: setConvW
							}),
							view === "teller" && drawerOpen && /* @__PURE__ */ jsx("div", {
								onClick: () => setDrawerOpen(false),
								className: "fixed inset-0 z-30 bg-[#000000]/60 lg:hidden",
								"aria-hidden": "true"
							}),
							view === "teller" && /* @__PURE__ */ jsx(Drawer, {
								open: drawerOpen,
								onClose: () => setDrawerOpen(false),
								tab,
								setTab,
								activeCite,
								checklist: activeAnswer.checklist,
								checked: activeChecks,
								onToggle: toggleCheck,
								sources: activeAnswer.sources,
								onOpenCite: openCite,
								activeForm,
								formState,
								onAttach: attachFile,
								onSubmitForm: submitForm,
								attachments: activeAnswer.attachments,
								attOpen,
								setAttOpen,
								browsing,
								chips: chipsFor(activeAnswer),
								onOpenFile: openFile
							})
						]
					}),
					setupDone && /* @__PURE__ */ jsx(DemoTasksDock, {
						tasks: demoState,
						active: demoActive,
						running: demoRunning,
						onRun: autoRunStep,
						open: revOpen,
						setOpen: setRevOpen,
						onResetTasks: resetTasks
					}),
					setupDone && demoToast !== null && /* @__PURE__ */ jsx(DemoToast, { n: demoToast + 1 })
				]
			})
		})
	});
}
//#endregion
export { PPCBankCopilotWorkspace as default };
