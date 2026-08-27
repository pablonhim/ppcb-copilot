import React, { useState, useMemo } from "react";

/* =====================================================================
   PPCBank Visa Card Operations — Prototype (KOSIGN)
   Source of rules: PPCBank Visa Card Guideline v5 (19/12/2025)
   Implements: WF-01 Application & Issuance, WF-02 Billing & Collection,
   WF-03 Closing, WF-06 Renewal, WF-07 Lost/Stolen, WF-08 Servicing
   Roles: BRANCH, BRANCH_MGR, PAY, CRS, CREDIT_COMMITTEE, CCD, CMD
   All data in-memory (prototype). No backend.
   ===================================================================== */

// ---------- Business rules engine (B6.2) ----------
const limitVariable = (kScore, payroll) => {
  if (payroll || !kScore) return 0.8; // Note(1) B6.2
  if (kScore < 750) return 0; // ineligible
  if (kScore >= 1201) return 1.0;
  if (kScore >= 1021) return 0.9;
  if (kScore >= 951) return 0.8;
  if (kScore >= 851) return 0.7;
  if (kScore >= 801) return 0.6;
  return 0.5; // 750–800
};
const calcLimit = (salary, installments, kScore, payroll) => {
  const lv = limitVariable(kScore, payroll);
  if (lv === 0) return { lv, limit: 0, eligible: false };
  const limit = Math.max(0, ((salary * 12 * 0.8) - installments * 12) / 12 * 2 * lv);
  return { lv, limit: Math.round(limit), eligible: true };
};

// ---------- Approval matrix (B5, B6) ----------
const approverFor = (security, segment, amount) => {
  if (segment === "Business" && security === "Unsecured") return "CREDIT_COMMITTEE";
  if (security === "Deposit") return amount <= 3000 ? "BRANCH_MGR" : "PAY";
  if (security === "Loan") {
    if (amount <= 3000) return "BRANCH_MGR";
    if (amount <= 20000) return "CRS";
    return "CRS_SENIOR";
  }
  // Unsecured personal
  if (amount <= 3000) return "BRANCH_MGR";
  if (amount <= 5000) return "CRS";
  if (amount <= 20000) return "CRS_SENIOR";
  return "CREDIT_COMMITTEE";
};

const ROLE_LABEL = {
  BRANCH: "Branch Teller", BRANCH_MGR: "Branch Manager", PAY: "PAY (Payment Dept)",
  CRS: "CRS Manager", CRS_SENIOR: "CRS Senior Manager", CREDIT_COMMITTEE: "Credit Committee",
  CCD: "Call Center (CCD)", CMD: "Credit Mgmt (CMD)",
};
const APPROVER_ROLES = ["BRANCH_MGR", "PAY", "CRS", "CRS_SENIOR", "CREDIT_COMMITTEE"];

// ---------- Seed data ----------
const seedApps = [
  { id: "APP-1042", name: "Sok Dara", product: "Credit Personal Gold", segment: "Personal", security: "Unsecured", salary: 2200, installments: 400, kScore: 1080, payroll: false, requested: 4800, docs: true, status: "PENDING_APPROVAL", approver: "CRS", note: "" },
  { id: "APP-1043", name: "Chan Vibol", product: "Credit Personal Classic", segment: "Personal", security: "Deposit", salary: 900, installments: 0, kScore: 0, payroll: true, requested: 2500, docs: true, status: "PENDING_APPROVAL", approver: "BRANCH_MGR", note: "Secured by $2,500 fixed deposit" },
  { id: "APP-1044", name: "Mekong Trading Co.", product: "Credit Business Gold", segment: "Business", security: "Unsecured", salary: 0, installments: 0, kScore: 890, payroll: false, requested: 15000, docs: false, status: "DRAFT", approver: "CREDIT_COMMITTEE", note: "Awaiting Corporate Guarantee Letter" },
];
const seedCards = [
  { id: "4642-11**-****-2210", holder: "Pich Sreyleak", product: "Debit Classic", limit: 0, state: "ACTIVE", outstanding: 0, graceDays: 0, security: "-", expiryMonths: 18, lastPurchaseDays: 4 },
  { id: "4642-30**-****-8817", holder: "Heng Ratanak", product: "Credit Personal Classic", limit: 3000, state: "ACTIVE", outstanding: 640, graceDays: 0, security: "Unsecured", expiryMonths: 42, lastPurchaseDays: 2 },
  { id: "4642-30**-****-5531", holder: "Kim Sophea", product: "Credit Personal Gold", limit: 8000, state: "SUSPENDED", outstanding: 2140, graceDays: 16, security: "Unsecured", expiryMonths: 30, lastPurchaseDays: 45 },
  { id: "4642-30**-****-9902", holder: "Lay Chanmony", product: "Credit Personal Gold", limit: 12000, state: "SUSPENDED", outstanding: 5320, graceDays: 92, security: "Deposit", expiryMonths: 12, lastPurchaseDays: 120 },
  { id: "4642-11**-****-7345", holder: "Ouk Piseth", product: "Debit Classic", limit: 0, state: "ISSUED", outstanding: 0, graceDays: 0, security: "-", expiryMonths: 60, lastPurchaseDays: null },
  { id: "4642-30**-****-1188", holder: "Nov Kunthea", product: "Credit Personal Classic", limit: 2000, state: "ACTIVE", outstanding: 0, graceDays: 0, security: "Unsecured", expiryMonths: 1, lastPurchaseDays: 10 },
];
const seedReq = [
  { id: "SR-201", type: "PIN Re-Issue", card: "4642-30**-****-8817", holder: "Heng Ratanak", status: "PENDING_PAY", approver: null },
  { id: "SR-202", type: "Daily Limit Change (Unsecured)", card: "4642-30**-****-8817", holder: "Heng Ratanak", status: "PENDING_APPROVAL", approver: "CRS" },
];

// ---------- Collection stage logic (B15) ----------
const stageOf = (g) => g <= 0 ? null : g < 14 ? { key: "G+1", who: "CCD suspend · Branch follow-up" } : g < 30 ? { key: "G+14", who: "Branch follow-up" } : g < 60 ? { key: "G+30", who: "Branch + CMD attention" } : g < 90 ? { key: "G+60", who: "Branch + CMD follow-up" } : { key: "G+90", who: "Collateral / Litigation → PAY close" };

// ---------- Small UI atoms ----------
const Badge = ({ tone = "slate", children }) => {
  const map = {
    slate: "bg-slate-100 text-slate-700", green: "bg-emerald-100 text-emerald-800",
    red: "bg-red-100 text-red-700", amber: "bg-amber-100 text-amber-800",
    blue: "bg-blue-100 text-blue-800", navy: "bg-slate-800 text-white",
  };
  return <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${map[tone]}`}>{children}</span>;
};
const stateTone = (s) => s === "ACTIVE" ? "green" : s === "SUSPENDED" ? "amber" : s === "CLOSED" ? "red" : "blue";
const Card = ({ title, children, right }) => (
  <div className="bg-white rounded-lg border border-slate-200 shadow-sm">
    <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100">
      <h3 className="text-sm font-bold text-slate-800">{title}</h3>{right}
    </div>
    <div className="p-4">{children}</div>
  </div>
);
const Btn = ({ onClick, tone = "navy", disabled, children, small }) => {
  const map = {
    navy: "bg-slate-800 hover:bg-slate-700 text-white", ghost: "bg-white border border-slate-300 hover:bg-slate-50 text-slate-700",
    green: "bg-emerald-600 hover:bg-emerald-500 text-white", red: "bg-red-600 hover:bg-red-500 text-white",
    amber: "bg-amber-500 hover:bg-amber-400 text-white",
  };
  return <button onClick={onClick} disabled={disabled} className={`${map[tone]} ${small ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm"} rounded font-semibold disabled:opacity-40 disabled:cursor-not-allowed`}>{children}</button>;
};
const Field = ({ label, children }) => (
  <label className="block text-xs font-semibold text-slate-600 mb-2">{label}<div className="mt-1">{children}</div></label>
);
const inputCls = "w-full border border-slate-300 rounded px-2 py-1.5 text-sm font-normal";

// ---------- Application wizard (WF-01) ----------
function NewApplication({ onSubmit, onClose }) {
  const [f, setF] = useState({ name: "", segment: "Personal", security: "Unsecured", product: "Credit Personal Classic", salary: 1500, installments: 300, kScore: 980, payroll: false, requested: 2000, docs: false });
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const calc = calcLimit(+f.salary, +f.installments, +f.kScore, f.payroll);
  const gateFail = f.security === "Unsecured" && !calc.eligible;
  const capMap = { "Credit Personal Classic": 3000, "Credit Personal Gold": 50000, "Credit Personal Platinum": Infinity, "Credit Business Gold": 50000 };
  const cap = capMap[f.product] ?? 3000;
  const maxAllowed = f.security === "Unsecured" ? Math.min(calc.limit, cap) : cap;
  const overMax = +f.requested > maxAllowed;
  const approver = approverFor(f.security, f.segment, +f.requested);
  const canSubmit = f.name && f.docs && !gateFail && !overMax && +f.requested > 0;
  return (
    <div className="fixed inset-0 bg-black/40 flex items-start justify-center overflow-auto p-4 z-50">
      <div className="bg-white rounded-lg w-full max-w-2xl shadow-xl">
        <div className="px-5 py-3 border-b border-slate-200 flex justify-between items-center">
          <h3 className="font-bold text-slate-800">New Card Application (WF-01 · B2)</h3>
          <Btn tone="ghost" small onClick={onClose}>Close</Btn>
        </div>
        <div className="p-5 grid grid-cols-2 gap-4">
          <Field label="Applicant Name"><input className={inputCls} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Full name / Company" /></Field>
          <Field label="Segment"><select className={inputCls} value={f.segment} onChange={(e) => set("segment", e.target.value)}><option>Personal</option><option>Business</option></select></Field>
          <Field label="Security Type"><select className={inputCls} value={f.security} onChange={(e) => set("security", e.target.value)}><option>Unsecured</option><option>Deposit</option><option>Loan</option></select></Field>
          <Field label="Product"><select className={inputCls} value={f.product} onChange={(e) => set("product", e.target.value)}>
            <option>Credit Personal Classic</option><option>Credit Personal Gold</option><option>Credit Personal Platinum</option><option>Credit Business Gold</option>
          </select></Field>
          {f.security === "Unsecured" && (<>
            <Field label="Monthly Salary / Income (USD)"><input type="number" className={inputCls} value={f.salary} onChange={(e) => set("salary", e.target.value)} /></Field>
            <Field label="Monthly Installments — CBC PLUS (USD)"><input type="number" className={inputCls} value={f.installments} onChange={(e) => set("installments", e.target.value)} /></Field>
            <Field label="K-Score (0 = none)"><input type="number" className={inputCls} value={f.kScore} onChange={(e) => set("kScore", e.target.value)} /></Field>
            <Field label="PPCBank Payroll Customer">
              <select className={inputCls} value={f.payroll ? "Y" : "N"} onChange={(e) => set("payroll", e.target.value === "Y")}><option value="N">No</option><option value="Y">Yes</option></select>
            </Field>
          </>)}
          <Field label="Requested Credit Limit (USD)"><input type="number" className={inputCls} value={f.requested} onChange={(e) => set("requested", e.target.value)} /></Field>
          <Field label="Documents Checklist (ID, CBC, Consent, Income/Collateral)">
            <select className={inputCls} value={f.docs ? "Y" : "N"} onChange={(e) => set("docs", e.target.value === "Y")}><option value="N">Incomplete</option><option value="Y">Complete — Chief Teller verified</option></select>
          </Field>
        </div>
        <div className="mx-5 mb-4 rounded border border-slate-200 bg-slate-50 p-3 text-sm">
          {f.security === "Unsecured" ? (
            gateFail
              ? <div className="text-red-700 font-semibold">✕ Ineligible — K-Score below 750 (B6 gate). Application blocked.</div>
              : <div className="text-slate-700">B6.2 engine: Limit Variable <b>{Math.round(calc.lv * 100)}%</b> → computed limit <b>${calc.limit.toLocaleString()}</b> · product cap ${cap === Infinity ? "—" : cap.toLocaleString()} · <b>max allowed ${maxAllowed.toLocaleString()}</b></div>
          ) : <div className="text-slate-700">Secured by <b>{f.security}</b> — {f.security === "Deposit" ? "limit ≤ 100% of deposit (B5.1)" : "LVR ≤ 70% of loan principal + income (B5.2)"}</div>}
          {overMax && <div className="text-red-700 font-semibold mt-1">✕ Requested exceeds max allowed.</div>}
          <div className="mt-1 text-slate-600">Routing (B5/B6 matrix): approver = <Badge tone="amber">{ROLE_LABEL[approver] || approver}</Badge></div>
        </div>
        <div className="px-5 pb-5 flex justify-end gap-2">
          <Btn tone="ghost" onClick={onClose}>Cancel</Btn>
          <Btn tone="green" disabled={!canSubmit} onClick={() => onSubmit({ ...f, salary: +f.salary, installments: +f.installments, kScore: +f.kScore, requested: +f.requested, approver })}>Submit for Approval</Btn>
        </div>
      </div>
    </div>
  );
}

// ---------- Main App ----------
export default function App() {
  const [role, setRole] = useState("BRANCH");
  const [tab, setTab] = useState("dashboard");
  const [apps, setApps] = useState(seedApps);
  const [cards, setCards] = useState(seedCards);
  const [reqs, setReqs] = useState(seedReq);
  const [showWizard, setShowWizard] = useState(false);
  const [log, setLog] = useState([{ t: "09:02", who: "PAY", what: "Batch notification sent: Due −3 days (all cardholders)" }]);
  const addLog = (who, what) => setLog((l) => [{ t: new Date().toLocaleTimeString().slice(0, 5), who, what }, ...l].slice(0, 30));

  // ----- actions -----
  const decideApp = (id, ok) => {
    setApps((a) => a.map((x) => x.id === id ? { ...x, status: ok ? "APPROVED" : "REJECTED" } : x));
    addLog(ROLE_LABEL[role], `${ok ? "Approved" : "Rejected"} application ${id}`);
  };
  const issueCard = (app) => {
    setCards((c) => [{ id: `4642-30**-****-${Math.floor(1000 + Math.random() * 9000)}`, holder: app.name, product: app.product, limit: app.requested, state: "ISSUED", outstanding: 0, graceDays: 0, security: app.security, expiryMonths: 60, lastPurchaseDays: null }, ...c]);
    setApps((a) => a.map((x) => x.id === app.id ? { ...x, status: "ISSUED" } : x));
    addLog("PAY", `Issued card for ${app.name} (limit $${app.requested.toLocaleString()}) → INACTIVE`);
  };
  const setCardState = (id, state, who, what) => {
    setCards((c) => c.map((x) => x.id === id ? { ...x, state } : x));
    addLog(who, what);
  };
  const closeCard = (card) => {
    if (card.outstanding > 0) { addLog("PAY", `Close BLOCKED for ${card.holder}: outstanding $${card.outstanding} (B16.2.3)`); return; }
    setCardState(card.id, "CLOSED", "PAY", `Closed card of ${card.holder} (B16)`);
  };
  const payBill = (card) => {
    setCards((c) => c.map((x) => x.id === card.id ? { ...x, outstanding: 0, graceDays: 0, state: x.state === "SUSPENDED" ? "SUSPENDED" : x.state } : x));
    addLog("Branch", `Payment collected from ${card.holder}; balance cleared. PAY→CCD may un-suspend.`);
  };
  const decideReq = (id, ok) => {
    setReqs((r) => r.map((x) => x.id === id ? { ...x, status: ok ? "PENDING_PAY" : "REJECTED", approver: null } : x));
    addLog(ROLE_LABEL[role], `${ok ? "Approved" : "Rejected"} servicing request ${id}`);
  };
  const execReq = (id) => {
    setReqs((r) => r.map((x) => x.id === id ? { ...x, status: "DONE" } : x));
    addLog("PAY", `Executed servicing request ${id}`);
  };

  // ----- derived -----
  const myApprovals = apps.filter((a) => a.status === "PENDING_APPROVAL" && a.approver === role);
  const collections = cards.filter((c) => c.outstanding > 0 && c.graceDays > 0);
  const counts = useMemo(() => ({
    approvals: apps.filter((a) => a.status === "PENDING_APPROVAL").length,
    toIssue: apps.filter((a) => a.status === "APPROVED").length,
    collections: collections.length,
    suspended: cards.filter((c) => c.state === "SUSPENDED").length,
    renewals: cards.filter((c) => c.expiryMonths <= 1 && c.state !== "CLOSED").length,
  }), [apps, cards]);

  const tabs = [
    ["dashboard", "Dashboard"], ["applications", "Applications"], ["approvals", `Approvals${myApprovals.length ? ` (${myApprovals.length})` : ""}`],
    ["cards", "Card Registry"], ["collections", `Collections (${counts.collections})`], ["servicing", "Servicing"],
  ];

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800" style={{ fontFamily: "Segoe UI, Arial, sans-serif" }}>
      {/* Header */}
      <div className="bg-slate-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-bold text-base">PPCBank Visa Card Operations — Prototype</div>
          <div className="text-xs text-slate-300">KOSIGN · rules from Visa Card Guideline v5 (19/12/2025) · in-memory demo</div>
        </div>
        <label className="text-xs font-semibold flex items-center gap-2">Acting as
          <select className="text-slate-900 rounded px-2 py-1 text-sm" value={role} onChange={(e) => setRole(e.target.value)}>
            {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>
      {/* Tabs */}
      <div className="bg-white border-b border-slate-200 px-5 flex gap-1 overflow-x-auto">
        {tabs.map(([k, v]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-3 py-2.5 text-sm font-semibold whitespace-nowrap border-b-2 ${tab === k ? "border-slate-800 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{v}</button>
        ))}
      </div>

      <div className="p-5 max-w-6xl mx-auto space-y-5">
        {/* ===== Dashboard ===== */}
        {tab === "dashboard" && (<>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[["Pending Approvals", counts.approvals, "amber"], ["Approved → Issue", counts.toIssue, "blue"], ["In Collections", counts.collections, "red"], ["Suspended Cards", counts.suspended, "amber"], ["Renewals ≤ 1 mo", counts.renewals, "blue"]].map(([l, n, t]) => (
              <div key={l} className="bg-white rounded-lg border border-slate-200 p-3">
                <div className="text-2xl font-bold text-slate-900">{n}</div>
                <div className="text-xs font-semibold text-slate-500 mt-1">{l}</div>
              </div>
            ))}
          </div>
          <Card title="Activity Log (audit trail)">
            <ul className="text-sm space-y-1.5">
              {log.map((e, i) => <li key={i} className="flex gap-2"><span className="text-slate-400 text-xs w-10 shrink-0 pt-0.5">{e.t}</span><span><b className="text-slate-700">{e.who}:</b> {e.what}</span></li>)}
            </ul>
          </Card>
        </>)}

        {/* ===== Applications (Branch creates) ===== */}
        {tab === "applications" && (
          <Card title="Applications (WF-01)" right={role === "BRANCH" ? <Btn tone="green" small onClick={() => setShowWizard(true)}>+ New Application</Btn> : <span className="text-xs text-slate-400">Branch role creates applications</span>}>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                <th className="py-2">ID</th><th>Applicant</th><th>Product</th><th>Security</th><th className="text-right">Requested</th><th>Approver</th><th>Status</th><th></th></tr></thead>
              <tbody>{apps.map((a) => (
                <tr key={a.id} className="border-b border-slate-100">
                  <td className="py-2 font-mono text-xs">{a.id}</td><td className="font-semibold">{a.name}</td><td>{a.product}</td><td>{a.security}</td>
                  <td className="text-right">${a.requested.toLocaleString()}</td>
                  <td><Badge tone="amber">{ROLE_LABEL[a.approver] || a.approver}</Badge></td>
                  <td><Badge tone={a.status === "APPROVED" ? "green" : a.status === "REJECTED" ? "red" : a.status === "ISSUED" ? "navy" : "blue"}>{a.status}</Badge></td>
                  <td className="text-right">{a.status === "APPROVED" && role === "PAY" && <Btn small onClick={() => issueCard(a)}>Issue Card</Btn>}</td>
                </tr>))}
              </tbody>
            </table>
          </Card>
        )}

        {/* ===== Approvals queue ===== */}
        {tab === "approvals" && (
          <Card title={`Approval Queue — ${ROLE_LABEL[role]}`}>
            {!APPROVER_ROLES.includes(role) && <div className="text-sm text-slate-500">This role has no approval authority in the B5/B6 matrix.</div>}
            {APPROVER_ROLES.includes(role) && myApprovals.length === 0 && <div className="text-sm text-slate-500">No items routed to this role. (Routing is automatic per product, security type and amount.)</div>}
            {myApprovals.map((a) => (
              <div key={a.id} className="border border-slate-200 rounded p-3 mb-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <div className="font-bold">{a.name} · {a.product}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{a.security} · requested ${a.requested.toLocaleString()} {a.security === "Unsecured" && `· K-Score ${a.kScore || "—"} · LV ${Math.round(limitVariable(a.kScore, a.payroll) * 100)}% · engine limit $${calcLimit(a.salary, a.installments, a.kScore, a.payroll).limit.toLocaleString()}`}</div>
                    {a.note && <div className="text-xs text-slate-500">{a.note}</div>}
                  </div>
                  <div className="flex gap-2 items-start">
                    <Btn tone="green" small onClick={() => decideApp(a.id, true)}>Approve</Btn>
                    <Btn tone="red" small onClick={() => decideApp(a.id, false)}>Reject</Btn>
                  </div>
                </div>
              </div>
            ))}
          </Card>
        )}

        {/* ===== Card Registry (lifecycle) ===== */}
        {tab === "cards" && (
          <Card title="Card Registry — lifecycle actions are role-gated">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                <th className="py-2">Card</th><th>Holder</th><th>Product</th><th className="text-right">Limit</th><th className="text-right">Outstanding</th><th>Expiry</th><th>State</th><th className="text-right">Actions</th></tr></thead>
              <tbody>{cards.map((c) => (
                <tr key={c.id} className="border-b border-slate-100 align-top">
                  <td className="py-2 font-mono text-xs">{c.id}</td><td className="font-semibold">{c.holder}</td><td>{c.product}</td>
                  <td className="text-right">{c.limit ? `$${c.limit.toLocaleString()}` : "—"}</td>
                  <td className={`text-right ${c.outstanding > 0 ? "text-red-600 font-semibold" : ""}`}>{c.outstanding ? `$${c.outstanding.toLocaleString()}` : "—"}</td>
                  <td className="text-xs">{c.expiryMonths} mo</td>
                  <td><Badge tone={stateTone(c.state)}>{c.state}</Badge></td>
                  <td className="text-right space-x-1">
                    {c.state === "ISSUED" && (role === "CCD" || role === "BRANCH") && <Btn small tone="green" onClick={() => setCardState(c.id, "ACTIVE", ROLE_LABEL[role], `Activated ${c.holder}'s card (B12)`)}>Activate</Btn>}
                    {c.state === "ACTIVE" && role === "CCD" && <Btn small tone="amber" onClick={() => setCardState(c.id, "SUSPENDED", "CCD", `Suspended ${c.holder}'s card (PAY request / B15)`)}>Suspend</Btn>}
                    {c.state === "ACTIVE" && role === "CCD" && <Btn small tone="red" onClick={() => setCardState(c.id, "SUSPENDED", "CCD", `Lost/Stolen block for ${c.holder} (B23) — liability cutoff logged`)}>Lost/Stolen</Btn>}
                    {c.state === "SUSPENDED" && role === "CCD" && <Btn small tone="green" onClick={() => setCardState(c.id, "ACTIVE", "CCD", `Un-suspended ${c.holder}'s card (PAY request)`)}>Un-suspend</Btn>}
                    {c.state !== "CLOSED" && role === "PAY" && <Btn small tone="red" disabled={c.outstanding > 0} onClick={() => closeCard(c)}>{c.outstanding > 0 ? "Close ✕ balance" : "Close"}</Btn>}
                    {c.expiryMonths <= 1 && c.state === "ACTIVE" && role === "PAY" && <Btn small onClick={() => { setCards(cs => cs.map(x => x.id === c.id ? { ...x, expiryMonths: 60 } : x)); addLog("PAY", `Renewed ${c.holder}'s card — ${c.lastPurchaseDays !== null && c.lastPurchaseDays <= 90 ? "active, auto-renew (B22.1)" : "CCD to notify (B22.2)"}`); }}>Renew</Btn>}
                  </td>
                </tr>))}
              </tbody>
            </table>
            <div className="text-xs text-slate-500 mt-3">Gates enforced: close blocked while outstanding &gt; 0 (B16.2.3) · suspend/un-suspend only by CCD (B15) · activation by CCD call or branch pickup (B12).</div>
          </Card>
        )}

        {/* ===== Collections (WF-02) ===== */}
        {tab === "collections" && (
          <Card title="Collections Board — B15 delinquency timeline">
            {collections.length === 0 && <div className="text-sm text-slate-500">No cards in collections.</div>}
            {collections.map((c) => {
              const st = stageOf(c.graceDays);
              return (
                <div key={c.id} className="border border-slate-200 rounded p-3 mb-3">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div>
                      <div className="font-bold">{c.holder} <span className="font-mono text-xs text-slate-400">{c.id}</span></div>
                      <div className="text-xs text-slate-500 mt-0.5">Outstanding <b className="text-red-600">${c.outstanding.toLocaleString()}</b> · Grace +{c.graceDays}d · security: {c.security}</div>
                      <div className="mt-1"><Badge tone="red">{st.key}</Badge> <span className="text-xs text-slate-600">{st.who}</span></div>
                    </div>
                    <div className="flex gap-2 items-start flex-wrap">
                      {role === "BRANCH" && <Btn small tone="green" onClick={() => payBill(c)}>Record Payment</Btn>}
                      {role === "BRANCH" && c.graceDays >= 90 && c.security === "Deposit" && <Btn small tone="amber" onClick={() => payBill(c)}>Terminate Collateral → Pay Bill</Btn>}
                      {role === "CMD" && c.graceDays >= 90 && c.security === "Unsecured" && <Btn small tone="red" onClick={() => addLog("CMD", `Handed ${c.holder} to Debt Collection & Litigation (B15 G+90)`)}>Litigation Handoff</Btn>}
                      {role === "PAY" && c.graceDays >= 90 && <Btn small tone="red" onClick={() => setCardState(c.id, "CLOSED", "PAY", `Closed ${c.holder}'s card after CMD result (B15 G+90)`)}>Close Card</Btn>}
                    </div>
                  </div>
                  {/* stage bar */}
                  <div className="flex gap-1 mt-3">
                    {["G+1", "G+14", "G+30", "G+60", "G+90"].map((s) => (
                      <div key={s} className={`flex-1 text-center text-[10px] font-bold py-1 rounded ${st.key === s ? "bg-red-600 text-white" : ["G+1", "G+14", "G+30", "G+60", "G+90"].indexOf(s) < ["G+1", "G+14", "G+30", "G+60", "G+90"].indexOf(st.key) ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-400"}`}>{s}</div>
                    ))}
                  </div>
                </div>);
            })}
            <div className="text-xs text-slate-500">Billing anchors: statement 25th · due 5th · grace ends 10th · min payment 20% (min $25) · interest 1.5%/1.7% per month · late 5% of min (min $10).</div>
          </Card>
        )}

        {/* ===== Servicing (WF-08) ===== */}
        {tab === "servicing" && (
          <Card title="Servicing Requests — PIN, re-issue, limit & account changes" right={role === "BRANCH" ? <Btn small tone="green" onClick={() => { const c = cards.find(x => x.state === "ACTIVE"); if (!c) return; setReqs(r => [{ id: `SR-${200 + r.length + 1}`, type: "PIN Re-Issue", card: c.id, holder: c.holder, status: "PENDING_PAY", approver: null }, ...r]); addLog("Branch", `Submitted PIN re-issue for ${c.holder} (Cardholder Request Form kept at branch)`); }}>+ PIN Re-Issue (demo)</Btn> : null}>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-200"><th className="py-2">ID</th><th>Type</th><th>Holder</th><th>Status</th><th className="text-right">Action</th></tr></thead>
              <tbody>{reqs.map((r) => (
                <tr key={r.id} className="border-b border-slate-100">
                  <td className="py-2 font-mono text-xs">{r.id}</td><td>{r.type}</td><td className="font-semibold">{r.holder}</td>
                  <td><Badge tone={r.status === "DONE" ? "green" : r.status === "REJECTED" ? "red" : "amber"}>{r.status}</Badge>{r.approver && <span className="text-xs text-slate-500 ml-1">→ {ROLE_LABEL[r.approver]}</span>}</td>
                  <td className="text-right space-x-1">
                    {r.status === "PENDING_APPROVAL" && r.approver === role && (<>
                      <Btn small tone="green" onClick={() => decideReq(r.id, true)}>Approve</Btn>
                      <Btn small tone="red" onClick={() => decideReq(r.id, false)}>Reject</Btn></>)}
                    {r.status === "PENDING_PAY" && role === "PAY" && <Btn small onClick={() => execReq(r.id)}>Execute</Btn>}
                  </td>
                </tr>))}
              </tbody>
            </table>
            <div className="text-xs text-slate-500 mt-3">Rules: PIN re-issue requires ACTIVE card (B21) · daily-limit changes on loan-secured/unsecured route to CRS (B8.3); debit/deposit-secured to Manager of PAY (B8.1–8.2) · branch keeps forms, no hard copy to PAY (B20/B21).</div>
          </Card>
        )}
      </div>

      {showWizard && <NewApplication onClose={() => setShowWizard(false)} onSubmit={(f) => {
        setApps((a) => [{ id: `APP-${1044 + a.length}`, ...f, status: "PENDING_APPROVAL", note: "" }, ...a]);
        addLog("Branch", `Submitted application for ${f.name} → routed to ${ROLE_LABEL[f.approver] || f.approver}`);
        setShowWizard(false); setTab("applications");
      }} />}
    </div>
  );
}
