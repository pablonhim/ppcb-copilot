import React, { useState, useMemo } from "react";

/* =====================================================================
   PPCBank Visa Card Operations — Prototype v2 (KOSIGN)
   v2 adds: CARDHOLDER role (customer mobile-app view) + SETTINGS tab
   (PAY-owned rule configuration incl. per-tier auto-approve = Level 2 flag)
   Rules source: PPCBank Visa Card Guideline v5 (19/12/2025)
   ===================================================================== */

// ---------- Business rules engine (B6.2) ----------
const limitVariable = (kScore, payroll) => {
  if (payroll || !kScore) return 0.8;
  if (kScore < 750) return 0;
  if (kScore >= 1201) return 1.0;
  if (kScore >= 1021) return 0.9;
  if (kScore >= 951) return 0.8;
  if (kScore >= 851) return 0.7;
  if (kScore >= 801) return 0.6;
  return 0.5;
};
const calcLimit = (salary, installments, kScore, payroll) => {
  const lv = limitVariable(kScore, payroll);
  if (lv === 0) return { lv, limit: 0, eligible: false };
  const limit = Math.max(0, ((salary * 12 * 0.8) - installments * 12) / 12 * 2 * lv);
  return { lv, limit: Math.round(limit), eligible: true };
};

// ---------- Approval matrix (B5, B6) — thresholds now configurable ----------
const approverFor = (security, segment, amount, th) => {
  if (segment === "Business" && security === "Unsecured") return "CREDIT_COMMITTEE";
  if (security === "Deposit") return amount <= th.t1 ? "BRANCH_MGR" : "PAY";
  if (security === "Loan") {
    if (amount <= th.t1) return "BRANCH_MGR";
    if (amount <= th.t3) return "CRS";
    return "CRS_SENIOR";
  }
  if (amount <= th.t1) return "BRANCH_MGR";
  if (amount <= th.t2) return "CRS";
  if (amount <= th.t3) return "CRS_SENIOR";
  return "CREDIT_COMMITTEE";
};

const ROLE_LABEL = {
  CARDHOLDER: "Cardholder (Customer App)",
  BRANCH: "Branch Teller", BRANCH_MGR: "Branch Manager", PAY: "PAY (Payment Dept)",
  CRS: "CRS Manager", CRS_SENIOR: "CRS Senior Manager", CREDIT_COMMITTEE: "Credit Committee",
  CCD: "Call Center (CCD)", CMD: "Credit Mgmt (CMD)",
};
const APPROVER_ROLES = ["BRANCH_MGR", "PAY", "CRS", "CRS_SENIOR", "CREDIT_COMMITTEE"];

// ---------- RBAC: permissions are DATA, not code ----------
// Every action button in the app checks can(permission). PAY administers this
// matrix in Settings; changing a toggle immediately changes what each role can do.
const PERMS = [
  ["app_create", "Create card applications (WF-01)"],
  ["app_approve", "Approve applications — own tier only (B5/B6)"],
  ["card_issue", "Issue cards (B2 Note 2)"],
  ["card_activate", "Activate cards (B12)"],
  ["card_suspend", "Suspend / un-suspend cards (B15)"],
  ["card_close", "Close cards (B16)"],
  ["coll_payment", "Record collection payments (B15)"],
  ["coll_collateral", "Terminate collateral at G+90 (B15)"],
  ["coll_litigation", "Litigation handoff at G+90 (B15)"],
  ["settings_manage", "Manage settings, roles & permissions (A7)"],
];
const STAFF_ROLES = ["BRANCH", "BRANCH_MGR", "PAY", "CRS", "CRS_SENIOR", "CREDIT_COMMITTEE", "CCD", "CMD"];
const DEFAULT_PERMS = {
  CARDHOLDER: {},
  BRANCH: { app_create: true, card_activate: true, coll_payment: true, coll_collateral: true },
  BRANCH_MGR: { app_approve: true },
  PAY: { app_approve: true, card_issue: true, card_close: true, settings_manage: true },
  CRS: { app_approve: true },
  CRS_SENIOR: { app_approve: true },
  CREDIT_COMMITTEE: { app_approve: true },
  CCD: { card_activate: true, card_suspend: true },
  CMD: { coll_litigation: true },
};
const seedUsers = [
  { name: "Sokha Lim", role: "BRANCH" },
  { name: "Dara Kem", role: "BRANCH_MGR" },
  { name: "Vanna Chea", role: "PAY" },
  { name: "Rithy Noun", role: "CRS" },
  { name: "Sreymom Pov", role: "CCD" },
];

// ---------- Seed data ----------
const seedApps = [
  { id: "APP-1042", name: "Sok Dara", product: "Credit Personal Gold", segment: "Personal", security: "Unsecured", salary: 2200, installments: 400, kScore: 1080, payroll: false, requested: 4800, docs: true, status: "PENDING_APPROVAL", approver: "CRS", note: "" },
  { id: "APP-1043", name: "Chan Vibol", product: "Credit Personal Classic", segment: "Personal", security: "Deposit", salary: 900, installments: 0, kScore: 0, payroll: true, requested: 2500, docs: true, status: "PENDING_APPROVAL", approver: "BRANCH_MGR", note: "Secured by $2,500 fixed deposit" },
];
const seedCards = [
  { id: "4642-11**-****-2210", holder: "Heng Ratanak", product: "Debit Classic", virtual: false, limit: 0, dailyMax: 10000, daily: 10000, state: "ACTIVE", outstanding: 0, graceDays: 0, security: "-", expiryMonths: 18 },
  { id: "4642-30**-****-8817", holder: "Heng Ratanak", product: "Credit Personal Classic", virtual: false, limit: 3000, dailyMax: 3000, daily: 3000, state: "ACTIVE", outstanding: 640, graceDays: 0, security: "Unsecured", expiryMonths: 42 },
  { id: "4642-77**-****-0031", holder: "Heng Ratanak", product: "Debit Virtual", virtual: true, limit: 0, dailyMax: 10000, daily: 2000, state: "ISSUED", outstanding: 0, graceDays: 0, security: "-", expiryMonths: 60 },
  { id: "4642-30**-****-5531", holder: "Kim Sophea", product: "Credit Personal Gold", virtual: false, limit: 8000, dailyMax: 8000, daily: 8000, state: "SUSPENDED", reason: "OVERDUE", outstanding: 2140, graceDays: 16, security: "Unsecured", expiryMonths: 30 },
  { id: "4642-30**-****-9902", holder: "Lay Chanmony", product: "Credit Personal Gold", virtual: false, limit: 12000, dailyMax: 12000, daily: 12000, state: "SUSPENDED", reason: "OVERDUE", outstanding: 5320, graceDays: 92, security: "Deposit", expiryMonths: 12 },
];

const stageOf = (g) => g <= 0 ? null : g < 14 ? { key: "G+1", who: "CCD suspend · Branch follow-up" } : g < 30 ? { key: "G+14", who: "Branch follow-up" } : g < 60 ? { key: "G+30", who: "Branch + CMD" } : g < 90 ? { key: "G+60", who: "Branch + CMD" } : { key: "G+90", who: "Collateral / Litigation → PAY close" };

// ---------- UI atoms ----------
const Badge = ({ tone = "slate", children }) => {
  const map = { slate: "bg-slate-100 text-slate-700", green: "bg-emerald-100 text-emerald-800", red: "bg-red-100 text-red-700", amber: "bg-amber-100 text-amber-800", blue: "bg-blue-100 text-blue-800", navy: "bg-slate-800 text-white" };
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
const Btn = ({ onClick, tone = "navy", disabled, children, small, full }) => {
  const map = { navy: "bg-slate-800 hover:bg-slate-700 text-white", ghost: "bg-white border border-slate-300 hover:bg-slate-50 text-slate-700", green: "bg-emerald-600 hover:bg-emerald-500 text-white", red: "bg-red-600 hover:bg-red-500 text-white", amber: "bg-amber-500 hover:bg-amber-400 text-white" };
  return <button onClick={onClick} disabled={disabled} className={`${map[tone]} ${small ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm"} ${full ? "w-full" : ""} rounded font-semibold disabled:opacity-40 disabled:cursor-not-allowed`}>{children}</button>;
};
const Field = ({ label, children }) => (
  <label className="block text-xs font-semibold text-slate-600 mb-2">{label}<div className="mt-1">{children}</div></label>
);
const inputCls = "w-full border border-slate-300 rounded px-2 py-1.5 text-sm font-normal";
const Toggle = ({ on, onChange }) => (
  <button onClick={() => onChange(!on)} className={`w-10 h-5 rounded-full relative transition ${on ? "bg-emerald-500" : "bg-slate-300"}`}>
    <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition ${on ? "left-5" : "left-0.5"}`} />
  </button>
);

// ---------- Application wizard (WF-01) ----------
function NewApplication({ th, onSubmit, onClose }) {
  const [f, setF] = useState({ name: "", segment: "Personal", security: "Unsecured", product: "Credit Personal Classic", salary: 1500, installments: 300, kScore: 980, payroll: false, requested: 2000, docs: false });
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const calc = calcLimit(+f.salary, +f.installments, +f.kScore, f.payroll);
  const gateFail = f.security === "Unsecured" && !calc.eligible;
  const capMap = { "Credit Personal Classic": 3000, "Credit Personal Gold": 50000, "Credit Personal Platinum": Infinity, "Credit Business Gold": 50000 };
  const cap = capMap[f.product] ?? 3000;
  const maxAllowed = f.security === "Unsecured" ? Math.min(calc.limit, cap) : cap;
  const overMax = +f.requested > maxAllowed;
  const approver = approverFor(f.security, f.segment, +f.requested, th);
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
            <Field label="PPCBank Payroll Customer"><select className={inputCls} value={f.payroll ? "Y" : "N"} onChange={(e) => set("payroll", e.target.value === "Y")}><option value="N">No</option><option value="Y">Yes</option></select></Field>
          </>)}
          <Field label="Requested Credit Limit (USD)"><input type="number" className={inputCls} value={f.requested} onChange={(e) => set("requested", e.target.value)} /></Field>
          <Field label="Documents Checklist"><select className={inputCls} value={f.docs ? "Y" : "N"} onChange={(e) => set("docs", e.target.value === "Y")}><option value="N">Incomplete</option><option value="Y">Complete — Chief Teller verified</option></select></Field>
        </div>
        <div className="mx-5 mb-4 rounded border border-slate-200 bg-slate-50 p-3 text-sm">
          {f.security === "Unsecured" ? (
            gateFail
              ? <div className="text-red-700 font-semibold">✕ Ineligible — K-Score below 750 (B6 gate). Application blocked.</div>
              : <div className="text-slate-700">B6.2 engine: LV <b>{Math.round(calc.lv * 100)}%</b> → limit <b>${calc.limit.toLocaleString()}</b> · cap ${cap === Infinity ? "—" : cap.toLocaleString()} · <b>max ${maxAllowed.toLocaleString()}</b></div>
          ) : <div className="text-slate-700">Secured by <b>{f.security}</b> — {f.security === "Deposit" ? "limit ≤ 100% of deposit (B5.1)" : "LVR ≤ 70% (B5.2)"}</div>}
          {overMax && <div className="text-red-700 font-semibold mt-1">✕ Requested exceeds max allowed.</div>}
          <div className="mt-1 text-slate-600">Routing: approver = <Badge tone="amber">{ROLE_LABEL[approver] || approver}</Badge></div>
        </div>
        <div className="px-5 pb-5 flex justify-end gap-2">
          <Btn tone="ghost" onClick={onClose}>Cancel</Btn>
          <Btn tone="green" disabled={!canSubmit} onClick={() => onSubmit({ ...f, salary: +f.salary, installments: +f.installments, kScore: +f.kScore, requested: +f.requested, approver })}>Submit for Approval</Btn>
        </div>
      </div>
    </div>
  );
}

// ---------- Customer App (CARDHOLDER role) ----------
// Every element is reason-aware and matches both the guideline and real-world card apps:
//  · Virtual cards: NO daily-limit slider (B7 Note 2 — default limit only), no "lost/stolen"
//    (nothing physical to lose) — instead Block (compromised) + Delete; replacement = new card, free.
//  · Plastic cards: daily-limit slider within max (B7 Note 3), Report Lost/Stolen (B23).
//  · Credit bill stays payable even while SUSPENDED — the suspended customer is exactly
//    the one who must pay (B15); clearing the bill queues PAY→CCD un-suspend.
//  · Suspension message depends on the REASON, never a generic text.
function CustomerApp({ cards, setCards, addLog }) {
  const holders = [...new Set(cards.map((c) => c.holder))];
  const [me, setMe] = useState(holders[0]);
  const mine = cards.filter((c) => c.holder === me && c.state !== "CLOSED");
  const myVirtual = mine.filter((c) => c.virtual).length;
  const minPay = (o) => Math.max(25, Math.round(o * 0.2));
  const upd = (id, patch) => setCards((cs) => cs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const pay = (card, amount) => {
    const rest = Math.max(0, card.outstanding - amount);
    upd(card.id, { outstanding: rest, graceDays: rest === 0 ? 0 : card.graceDays });
    addLog("Customer App", `${me} paid $${amount.toLocaleString()} on ${card.id}.` +
      (rest === 0
        ? (card.state === "SUSPENDED" && card.reason === "OVERDUE" ? " Balance cleared — PAY will request CCD to un-suspend (B15 Note 2)." : " Balance cleared.")
        : " Partial payment — 1.5%/mo interest applies on the remainder (B11.2)."));
  };
  const replacementFee = (c) => (c.virtual ? "free (new virtual card)" : c.limit > 0 ? "$10 (B9)" : "$5 (B9)");
  return (
    <div className="max-w-sm mx-auto">
      <div className="bg-slate-900 rounded-3xl p-2 shadow-xl">
        <div className="bg-slate-50 rounded-2xl overflow-hidden">
          <div className="bg-slate-800 text-white px-4 py-3">
            <div className="text-xs text-slate-300">PPCBank Mobile App (mockup)</div>
            <div className="flex items-center justify-between mt-1">
              <div className="font-bold">My Cards</div>
              <select className="text-slate-900 text-xs rounded px-1.5 py-0.5" value={me} onChange={(e) => setMe(e.target.value)}>
                {holders.map((h) => <option key={h}>{h}</option>)}
              </select>
            </div>
          </div>
          <div className="p-3 space-y-3">
            {mine.map((c) => {
              const isCredit = c.limit > 0;
              const suspended = c.state === "SUSPENDED";
              return (
                <div key={c.id} className="bg-white rounded-xl border border-slate-200 p-3">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="font-bold text-sm">{c.product}</div>
                      <div className="font-mono text-[10px] text-slate-400">{c.id}</div>
                    </div>
                    <Badge tone={stateTone(c.state)}>{suspended && c.reason === "LOST" ? "BLOCKED" : c.state}</Badge>
                  </div>

                  {/* ISSUED → activation (B12.2) */}
                  {c.state === "ISSUED" && (
                    <div className="mt-2"><Btn small full tone="green" onClick={() => { upd(c.id, { state: "ACTIVE" }); addLog("Customer App", `${me} activated ${c.id} via Mobile App (B12.2)`); }}>Activate Card</Btn></div>
                  )}

                  {/* ACTIVE controls */}
                  {c.state === "ACTIVE" && (<>
                    {c.virtual ? (
                      <div className="mt-2 text-xs text-slate-600 bg-slate-50 rounded p-2">
                        Daily limit: <b>${c.daily.toLocaleString()}</b> (fixed default — virtual card limits cannot be changed, B7 Note 2). Purchase only: no cash withdrawal, no transfers.
                      </div>
                    ) : (<>
                      <div className="mt-2 text-xs text-slate-600">Daily purchase limit: <b>${c.daily.toLocaleString()}</b> / max ${c.dailyMax.toLocaleString()} <span className="text-slate-400">(self-service, B7 Note 3)</span></div>
                      <input type="range" min={100} max={c.dailyMax} step={100} value={c.daily} className="w-full"
                        onChange={(e) => upd(c.id, { daily: +e.target.value })}
                        onMouseUp={(e) => addLog("Customer App", `${me} set daily limit $${(+e.target.value).toLocaleString()} on ${c.id} (within max, B7 Note 3)`)} />
                    </>)}
                    <div className="mt-2 flex gap-2">
                      {c.virtual ? (<>
                        <Btn small tone="amber" full onClick={() => { upd(c.id, { state: "SUSPENDED", reason: "LOST" }); addLog("Customer App", `${me} BLOCKED virtual card ${c.id} (compromised credentials) — replacement is a new virtual card, free`); }}>Block (Compromised)</Btn>
                        <Btn small tone="red" full onClick={() => { upd(c.id, { state: "CLOSED" }); addLog("Customer App", `${me} deleted virtual card ${c.id} (B16 — no outstanding possible on debit)`); }}>Delete Card</Btn>
                      </>) : (
                        <Btn small full tone="red" onClick={() => { upd(c.id, { state: "SUSPENDED", reason: "LOST" }); addLog("Customer App", `${me} reported ${c.id} LOST/STOLEN — CCD blocked, liability cutoff timestamped (B23.1)`); }}>Report Lost / Stolen</Btn>
                      )}
                    </div>
                  </>)}

                  {/* Credit bill — visible while ACTIVE *and* SUSPENDED (must be able to pay) */}
                  {isCredit && c.outstanding > 0 && c.state !== "ISSUED" && (
                    <div className="mt-2 bg-red-50 border border-red-100 rounded p-2 text-xs">
                      <div>Current bill: <b className="text-red-700">${c.outstanding.toLocaleString()}</b> · minimum ${minPay(c.outstanding)} (20%, min $25 — B14.8)</div>
                      <div className="flex gap-2 mt-2">
                        <Btn small tone="green" onClick={() => pay(c, c.outstanding)}>Pay Full</Btn>
                        <Btn small tone="amber" onClick={() => pay(c, minPay(c.outstanding))}>Pay Minimum</Btn>
                      </div>
                      {suspended && c.reason === "OVERDUE" && <div className="text-emerald-700 mt-1 font-semibold">Paying the full bill restores your card (PAY → CCD un-suspend).</div>}
                    </div>
                  )}
                  {isCredit && c.outstanding === 0 && c.state === "ACTIVE" && (
                    <div className="mt-2 text-[11px] text-emerald-700">No outstanding bill. Next statement: 25th · due: 5th.</div>
                  )}

                  {/* Reason-aware suspension messages */}
                  {suspended && (
                    <div className="mt-2 text-xs font-semibold rounded p-2 border">
                      {c.reason === "LOST" ? (
                        c.virtual
                          ? <span className="text-amber-700">Blocked as compromised. Create a new virtual card below — {replacementFee(c)}. This card will not be re-enabled.</span>
                          : <span className="text-amber-700">Blocked — reported lost/stolen (B23). You are not liable for charges after your report. Request a replacement at any branch — fee {replacementFee(c)}.</span>
                      ) : c.reason === "OVERDUE" && isCredit ? (
                        <span className="text-red-700">Suspended for overdue bill (B15). Settle the bill above to restore the card.</span>
                      ) : (
                        <span className="text-amber-700">Suspended by the bank. Contact CCD 023 909 909 / 0963 909 909 for the reason and next steps.</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <Btn small full tone="ghost" disabled={myVirtual >= 5} onClick={() => {
              setCards((cs) => [{ id: `4642-77**-****-${Math.floor(1000 + Math.random() * 9000)}`, holder: me, product: "Debit Virtual", virtual: true, limit: 0, dailyMax: 2000, daily: 2000, state: "ACTIVE", outstanding: 0, graceDays: 0, security: "-", expiryMonths: 60 }, ...cs]);
              addLog("Customer App", `${me} created virtual debit card via App (${myVirtual + 1}/5, B2/B10.2) — instant, no credit check`);
            }}>{myVirtual >= 5 ? "Virtual card limit reached (5/5 — B2)" : `+ Create Virtual Debit Card (${myVirtual}/5)`}</Btn>
            <div className="text-[11px] text-slate-500 text-center">Need a credit card? Visit a branch with your ID and income documents — online credit application is not yet available (roadmap PP-10).</div>
          </div>
        </div>
      </div>
      <div className="text-xs text-slate-500 mt-3 text-center">Guideline v5 mapping: activation B12.2 · virtual cards ≤5 B2/B10.2 · plastic daily-limit B7 Note 3 · virtual fixed limit B7 Note 2 · lost/stolen B23 · bill &amp; minimum B14 · pay-to-restore B15.</div>
    </div>
  );
}

// ---------- Settings (PAY-owned rule configuration) ----------
function Settings({ config, setConfig, perms, setPerms, users, setUsers, addLog, readOnly }) {
  const set = (path, v) => { setConfig((c) => ({ ...c, [path]: v })); };
  const setAuto = (role, v) => {
    setConfig((c) => ({ ...c, autoApprove: { ...c.autoApprove, [role]: v } }));
    addLog("Settings", `${v ? "ENABLED" : "Disabled"} auto-approve for tier "${ROLE_LABEL[role]}" ${v ? "— requires Guideline v6 approval before production (PP-11)" : ""}`);
  };
  const togglePerm = (r, p) => {
    if (readOnly) return;
    const next = !perms[r]?.[p];
    // Lockout guard: at least one role must always keep settings_manage,
    // otherwise nobody can administer the system (real-world admin safety rule).
    if (p === "settings_manage" && !next) {
      const holders = STAFF_ROLES.filter((x) => perms[x]?.settings_manage && x !== r);
      if (holders.length === 0) { addLog("Settings", `BLOCKED: removing "settings_manage" from ${ROLE_LABEL[r]} would lock everyone out of administration`); return; }
    }
    setPerms((ps) => ({ ...ps, [r]: { ...ps[r], [p]: next } }));
    addLog("Settings", `Permission "${p}" ${next ? "GRANTED to" : "REVOKED from"} ${ROLE_LABEL[r]} — takes effect immediately, fully audited`);
  };
  const Num = ({ k, label }) => (
    <Field label={label}><input type="number" disabled={readOnly} className={inputCls} value={config[k]} onChange={(e) => set(k, +e.target.value)} /></Field>
  );
  return (
    <div className="space-y-5">
      {readOnly && <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded p-3 font-semibold">Settings are administered by roles holding "Manage settings" permission (guideline owner PAY, A7). Your role is read-only here.</div>}

      <Card title="User Roles & Permissions — this matrix drives every button in the app">
        <div className="overflow-x-auto">
          <table className="text-xs w-full">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="text-left py-2 pr-2 font-semibold text-slate-600">Permission</th>
                {STAFF_ROLES.map((r) => <th key={r} className="px-1.5 py-2 text-center font-semibold text-slate-600 whitespace-nowrap">{ROLE_LABEL[r].split(" ")[0]}<div className="text-[9px] font-normal text-slate-400">{ROLE_LABEL[r].split(" ").slice(1).join(" ")}</div></th>)}
              </tr>
            </thead>
            <tbody>
              {PERMS.map(([p, label]) => (
                <tr key={p} className="border-b border-slate-100">
                  <td className="py-1.5 pr-2 text-slate-700">{label}</td>
                  {STAFF_ROLES.map((r) => {
                    const on = !!perms[r]?.[p];
                    return (
                      <td key={r} className="text-center">
                        <button onClick={() => togglePerm(r, p)} disabled={readOnly}
                          className={`w-6 h-6 rounded text-[11px] font-bold ${on ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-300 hover:bg-slate-200"} disabled:cursor-not-allowed`}>
                          {on ? "✓" : "–"}
                        </button>
                      </td>);
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="text-xs text-slate-500 mt-2">Rules built in: approval amounts still route by the B5/B6 matrix — "Approve" permission only lets a role act on items routed to it (no self-escalation). Removing the last "Manage settings" holder is blocked (admin lockout guard). Every change is written to the audit trail.</div>
      </Card>

      <Card title="Users — assign each staff account to one role">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-200"><th className="py-2">User</th><th>Role</th><th className="text-right">Effective permissions</th></tr></thead>
          <tbody>
            {users.map((u, i) => (
              <tr key={u.name} className="border-b border-slate-100">
                <td className="py-2 font-semibold">{u.name}</td>
                <td>
                  <select disabled={readOnly} className="border border-slate-300 rounded px-2 py-1 text-sm" value={u.role}
                    onChange={(e) => { const nr = e.target.value; setUsers((us) => us.map((x, j) => j === i ? { ...x, role: nr } : x)); addLog("Settings", `Reassigned ${u.name}: ${ROLE_LABEL[u.role]} → ${ROLE_LABEL[nr]}`); }}>
                    {STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>
                </td>
                <td className="text-right text-xs text-slate-500">{PERMS.filter(([p]) => perms[u.role]?.[p]).length} of {PERMS.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="text-xs text-slate-500 mt-2">One user = one role (per Delegated Authority Guideline). Permission changes apply to the role, so they apply to every user holding it — consistent by design.</div>
      </Card>

      <div className="grid md:grid-cols-2 gap-5">
        <Card title="Approval Matrix Thresholds (B5/B6) — one place to change when OQ-1/OQ-3 are answered">
          <div className="grid grid-cols-3 gap-3">
            <Num k="t1" label="Tier 1 — Branch Manager up to ($)" />
            <Num k="t2" label="Tier 2 — CRS Manager up to ($)" />
            <Num k="t3" label="Tier 3 — CRS Senior up to ($)" />
          </div>
          <div className="text-xs text-slate-500">Above Tier 3 → Credit Committee. Business unsecured → always Credit Committee (OQ-1 interpretation).</div>
        </Card>
        <Card title="Auto-Approve per Tier — Level 2 config flag (default OFF)">
          <div className="space-y-2">
            {APPROVER_ROLES.map((r) => (
              <div key={r} className="flex items-center justify-between border border-slate-100 rounded px-3 py-2">
                <div>
                  <div className="text-sm font-semibold">{ROLE_LABEL[r]}</div>
                  <div className="text-[11px] text-slate-500">{r === "BRANCH_MGR" ? "Candidate: deposit-secured ≤ 100% collateral (zero credit risk)" : r === "CRS" ? "Candidate: K-Score grade 1–2 with human sampling" : "Keep human — judgment decisions"}</div>
                </div>
                <Toggle on={config.autoApprove[r]} onChange={(v) => !readOnly && setAuto(r, v)} />
              </div>
            ))}
          </div>
          <div className="text-xs text-amber-700 mt-2 font-semibold">Turning a toggle ON = system approves that tier automatically with full audit log. In production this requires Executive Committee approval (Guideline v6).</div>
        </Card>
        <Card title="Billing Anchors (B14)">
          <div className="grid grid-cols-3 gap-3">
            <Num k="statementDay" label="Statement day" />
            <Num k="dueDay" label="Due day" />
            <Num k="graceEndDay" label="Grace ends" />
            <Num k="minPct" label="Min payment %" />
            <Num k="minPay" label="Min payment floor ($)" />
          </div>
        </Card>
        <Card title="Automatic Notifications (B14.6 / B22)">
          {[["due3", "Due −3 days: bill reminder to all cardholders"], ["due1", "Due +1 day: overdue notice to unsettled"], ["renew", "Renewal notice 1 month before expiry"]].map(([k, l]) => (
            <div key={k} className="flex items-center justify-between border border-slate-100 rounded px-3 py-2 mb-2">
              <div className="text-sm">{l}</div>
              <Toggle on={config.notif[k]} onChange={(v) => !readOnly && setConfig((c) => ({ ...c, notif: { ...c.notif, [k]: v } }))} />
            </div>
          ))}
        </Card>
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
  const [showWizard, setShowWizard] = useState(false);
  const [perms, setPerms] = useState(DEFAULT_PERMS);
  const [users, setUsers] = useState(seedUsers);
  const can = (p) => !!perms[role]?.[p];
  const [config, setConfig] = useState({
    t1: 3000, t2: 5000, t3: 20000,
    statementDay: 25, dueDay: 5, graceEndDay: 10, minPct: 20, minPay: 25,
    notif: { due3: true, due1: true, renew: true },
    autoApprove: { BRANCH_MGR: false, PAY: false, CRS: false, CRS_SENIOR: false, CREDIT_COMMITTEE: false },
  });
  const [log, setLog] = useState([{ t: "09:02", who: "Scheduler", what: "Due −3 days notifications sent (config: ON)" }]);
  const addLog = (who, what) => setLog((l) => [{ t: new Date().toLocaleTimeString().slice(0, 5), who, what }, ...l].slice(0, 40));
  const th = config;

  const decideApp = (id, ok) => {
    setApps((a) => a.map((x) => x.id === id ? { ...x, status: ok ? "APPROVED" : "REJECTED" } : x));
    addLog(ROLE_LABEL[role], `${ok ? "Approved" : "Rejected"} application ${id}`);
  };
  const issueCard = (app) => {
    setCards((c) => [{ id: `4642-30**-****-${Math.floor(1000 + Math.random() * 9000)}`, holder: app.name, product: app.product, virtual: false, limit: app.requested, dailyMax: app.requested, daily: app.requested, state: "ISSUED", outstanding: 0, graceDays: 0, security: app.security, expiryMonths: 60 }, ...c]);
    setApps((a) => a.map((x) => x.id === app.id ? { ...x, status: "ISSUED" } : x));
    addLog("PAY", `Issued card for ${app.name} ($${app.requested.toLocaleString()}) → INACTIVE`);
  };
  const setCardState = (id, state, who, what) => { setCards((c) => c.map((x) => x.id === id ? { ...x, state } : x)); addLog(who, what); };
  const closeCard = (card) => {
    if (card.outstanding > 0) { addLog("PAY", `Close BLOCKED for ${card.holder}: outstanding $${card.outstanding} (B16.2.3)`); return; }
    setCardState(card.id, "CLOSED", "PAY", `Closed card of ${card.holder} (B16)`);
  };

  const collections = cards.filter((c) => c.outstanding > 0 && c.graceDays > 0);
  const myApprovals = apps.filter((a) => a.status === "PENDING_APPROVAL" && a.approver === role);
  const counts = useMemo(() => ({
    approvals: apps.filter((a) => a.status === "PENDING_APPROVAL").length,
    toIssue: apps.filter((a) => a.status === "APPROVED").length,
    collections: collections.length,
    suspended: cards.filter((c) => c.state === "SUSPENDED").length,
  }), [apps, cards]);

  const staffTabs = [
    ["dashboard", "Dashboard"], ["applications", "Applications"], ["approvals", `Approvals${myApprovals.length ? ` (${myApprovals.length})` : ""}`],
    ["cards", "Card Registry"], ["collections", `Collections (${counts.collections})`], ["settings", "Settings ⚙"],
  ];
  const isCustomer = role === "CARDHOLDER";

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800" style={{ fontFamily: "Segoe UI, Arial, sans-serif" }}>
      <div className="bg-slate-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-bold text-base">PPCBank Visa Card Operations — Prototype v2</div>
          <div className="text-xs text-slate-300">Now with Customer App view + PAY Settings (rule configuration)</div>
        </div>
        <label className="text-xs font-semibold flex items-center gap-2">Acting as
          <select className="text-slate-900 rounded px-2 py-1 text-sm" value={role} onChange={(e) => { setRole(e.target.value); setTab("dashboard"); }}>
            {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>

      {isCustomer ? (
        <div className="p-5"><CustomerApp cards={cards} setCards={setCards} addLog={addLog} /></div>
      ) : (<>
        <div className="bg-white border-b border-slate-200 px-5 flex gap-1 overflow-x-auto">
          {staffTabs.map(([k, v]) => (
            <button key={k} onClick={() => setTab(k)} className={`px-3 py-2.5 text-sm font-semibold whitespace-nowrap border-b-2 ${tab === k ? "border-slate-800 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{v}</button>
          ))}
        </div>
        <div className="p-5 max-w-6xl mx-auto space-y-5">
          {tab === "dashboard" && (<>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[["Pending Approvals", counts.approvals], ["Approved → Issue", counts.toIssue], ["In Collections", counts.collections], ["Suspended", counts.suspended]].map(([l, n]) => (
                <div key={l} className="bg-white rounded-lg border border-slate-200 p-3">
                  <div className="text-2xl font-bold text-slate-900">{n}</div>
                  <div className="text-xs font-semibold text-slate-500 mt-1">{l}</div>
                </div>))}
            </div>
            <Card title="Activity Log (audit trail — includes Customer App and Settings events)">
              <ul className="text-sm space-y-1.5">
                {log.map((e, i) => <li key={i} className="flex gap-2"><span className="text-slate-400 text-xs w-10 shrink-0 pt-0.5">{e.t}</span><span><b className="text-slate-700">{e.who}:</b> {e.what}</span></li>)}
              </ul>
            </Card>
          </>)}

          {tab === "applications" && (
            <Card title="Applications (WF-01)" right={can("app_create") ? <Btn tone="green" small onClick={() => setShowWizard(true)}>+ New Application</Btn> : <span className="text-xs text-slate-400">Your role has no "create application" permission</span>}>
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-200"><th className="py-2">ID</th><th>Applicant</th><th>Product</th><th className="text-right">Requested</th><th>Approver</th><th>Status</th><th></th></tr></thead>
                <tbody>{apps.map((a) => (
                  <tr key={a.id} className="border-b border-slate-100">
                    <td className="py-2 font-mono text-xs">{a.id}</td><td className="font-semibold">{a.name}</td><td>{a.product}</td>
                    <td className="text-right">${a.requested.toLocaleString()}</td>
                    <td><Badge tone="amber">{a.status === "AUTO_APPROVED" ? "SYSTEM" : (ROLE_LABEL[a.approver] || a.approver)}</Badge></td>
                    <td><Badge tone={a.status.includes("APPROVED") ? "green" : a.status === "REJECTED" ? "red" : a.status === "ISSUED" ? "navy" : "blue"}>{a.status}</Badge></td>
                    <td className="text-right">{(a.status === "APPROVED" || a.status === "AUTO_APPROVED") && can("card_issue") && <Btn small onClick={() => issueCard(a)}>Issue Card</Btn>}</td>
                  </tr>))}
                </tbody>
              </table>
            </Card>
          )}

          {tab === "approvals" && (
            <Card title={`Approval Queue — ${ROLE_LABEL[role]}`}>
              {!can("app_approve") && <div className="text-sm text-slate-500">This role has no "approve applications" permission (see Settings &gt; Roles & Permissions).</div>}
              {can("app_approve") && myApprovals.length === 0 && <div className="text-sm text-slate-500">No items routed to this role.</div>}
              {can("app_approve") && myApprovals.map((a) => (
                <div key={a.id} className="border border-slate-200 rounded p-3 mb-3 flex flex-wrap justify-between gap-2">
                  <div>
                    <div className="font-bold">{a.name} · {a.product}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{a.security} · ${a.requested.toLocaleString()} {a.security === "Unsecured" && `· K-Score ${a.kScore || "—"} · engine $${calcLimit(a.salary, a.installments, a.kScore, a.payroll).limit.toLocaleString()}`}</div>
                    {a.note && <div className="text-xs text-slate-500">{a.note}</div>}
                  </div>
                  <div className="flex gap-2 items-start">
                    <Btn tone="green" small onClick={() => decideApp(a.id, true)}>Approve</Btn>
                    <Btn tone="red" small onClick={() => decideApp(a.id, false)}>Reject</Btn>
                  </div>
                </div>))}
            </Card>
          )}

          {tab === "cards" && (
            <Card title="Card Registry">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-200"><th className="py-2">Card</th><th>Holder</th><th>Product</th><th className="text-right">Outstanding</th><th>State</th><th className="text-right">Actions</th></tr></thead>
                <tbody>{cards.map((c) => (
                  <tr key={c.id} className="border-b border-slate-100">
                    <td className="py-2 font-mono text-xs">{c.id}</td><td className="font-semibold">{c.holder}</td><td>{c.product}</td>
                    <td className={`text-right ${c.outstanding > 0 ? "text-red-600 font-semibold" : ""}`}>{c.outstanding ? `$${c.outstanding.toLocaleString()}` : "—"}</td>
                    <td><Badge tone={stateTone(c.state)}>{c.state}</Badge></td>
                    <td className="text-right space-x-1">
                      {c.state === "ISSUED" && can("card_activate") && <Btn small tone="green" onClick={() => setCardState(c.id, "ACTIVE", ROLE_LABEL[role], `Activated ${c.holder}'s card (B12)`)}>Activate</Btn>}
                      {c.state === "ACTIVE" && can("card_suspend") && <Btn small tone="amber" onClick={() => { setCards((cs) => cs.map((x) => x.id === c.id ? { ...x, state: "SUSPENDED", reason: c.outstanding > 0 ? "OVERDUE" : "OPS" } : x)); addLog("CCD", `Suspended ${c.holder}'s card — reason: ${c.outstanding > 0 ? "overdue bill (B15)" : "operational / PAY request"}`); }}>Suspend</Btn>}
                      {c.state === "SUSPENDED" && can("card_suspend") && <Btn small tone="green" onClick={() => { setCards((cs) => cs.map((x) => x.id === c.id ? { ...x, state: "ACTIVE", reason: null } : x)); addLog("CCD", `Un-suspended ${c.holder}'s card on PAY request`); }}>Un-suspend</Btn>}
                      {c.state !== "CLOSED" && can("card_close") && <Btn small tone="red" disabled={c.outstanding > 0} onClick={() => closeCard(c)}>{c.outstanding > 0 ? "Close ✕ balance" : "Close"}</Btn>}
                    </td>
                  </tr>))}
                </tbody>
              </table>
            </Card>
          )}

          {tab === "collections" && (
            <Card title="Collections Board — B15 timeline">
              {collections.length === 0 && <div className="text-sm text-slate-500">No cards in collections.</div>}
              {collections.map((c) => {
                const st = stageOf(c.graceDays);
                return (
                  <div key={c.id} className="border border-slate-200 rounded p-3 mb-3">
                    <div className="flex flex-wrap justify-between gap-2">
                      <div>
                        <div className="font-bold">{c.holder} <span className="font-mono text-xs text-slate-400">{c.id}</span></div>
                        <div className="text-xs text-slate-500 mt-0.5">Outstanding <b className="text-red-600">${c.outstanding.toLocaleString()}</b> · Grace +{c.graceDays}d · {c.security}</div>
                        <div className="mt-1"><Badge tone="red">{st.key}</Badge> <span className="text-xs text-slate-600">{st.who}</span></div>
                      </div>
                      <div className="flex gap-2 items-start flex-wrap">
                        {can("coll_payment") && <Btn small tone="green" onClick={() => { setCards((cs) => cs.map((x) => x.id === c.id ? { ...x, outstanding: 0, graceDays: 0 } : x)); addLog(ROLE_LABEL[role], `Payment collected from ${c.holder}`); }}>Record Payment</Btn>}
                        {can("coll_collateral") && c.graceDays >= 90 && c.security === "Deposit" && <Btn small tone="amber" onClick={() => { setCards((cs) => cs.map((x) => x.id === c.id ? { ...x, outstanding: 0, graceDays: 0 } : x)); addLog("Branch", `Terminated ${c.holder}'s collateral to pay bill (B15 G+90)`); }}>Terminate Collateral</Btn>}
                        {can("coll_litigation") && c.graceDays >= 90 && c.security === "Unsecured" && <Btn small tone="red" onClick={() => addLog("CMD", `${c.holder} → Debt Collection & Litigation (G+90)`)}>Litigation Handoff</Btn>}
                        {can("card_close") && c.graceDays >= 90 && <Btn small tone="red" onClick={() => setCardState(c.id, "CLOSED", "PAY", `Closed ${c.holder}'s card (G+90)`)}>Close Card</Btn>}
                      </div>
                    </div>
                    <div className="flex gap-1 mt-3">
                      {["G+1", "G+14", "G+30", "G+60", "G+90"].map((s, i, arr) => (
                        <div key={s} className={`flex-1 text-center text-[10px] font-bold py-1 rounded ${st.key === s ? "bg-red-600 text-white" : arr.indexOf(s) < arr.indexOf(st.key) ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-400"}`}>{s}</div>
                      ))}
                    </div>
                  </div>);
              })}
            </Card>
          )}

          {tab === "settings" && <Settings config={config} setConfig={setConfig} perms={perms} setPerms={setPerms} users={users} setUsers={setUsers} addLog={addLog} readOnly={!can("settings_manage")} />}
        </div>
      </>)}

      {showWizard && <NewApplication th={th} onClose={() => setShowWizard(false)} onSubmit={(f) => {
        const auto = config.autoApprove[f.approver];
        setApps((a) => [{ id: `APP-${1044 + a.length}`, ...f, status: auto ? "AUTO_APPROVED" : "PENDING_APPROVAL", note: auto ? "Auto-approved by system per Settings config (audited)" : "" }, ...a]);
        addLog(auto ? "System" : "Branch", auto
          ? `AUTO-APPROVED ${f.name} ($${f.requested.toLocaleString()}) — tier "${ROLE_LABEL[f.approver]}" has auto-approve ON (full audit record)`
          : `Submitted ${f.name} → routed to ${ROLE_LABEL[f.approver] || f.approver}`);
        setShowWizard(false); setTab("applications");
      }} />}
    </div>
  );
}
