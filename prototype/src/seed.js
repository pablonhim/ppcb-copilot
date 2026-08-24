// Seeds a complete, demonstrable bank: departments, the 5 roles with their
// permission keys, users, document types, a sample corpus, access rules of all
// four kinds, a pending approval, a NEEDS_REVIEW scan, a superseded revision,
// a golden evaluation set, and some question history so the dashboard is alive.
//
// Run: npm run seed   (add --reset to rebuild from scratch)
import fs from 'node:fs';
import path from 'node:path';
import { all, one, run, getDb, closeDb } from './db.js';
import { config } from './config.js';
import { ROLE_PERMS, ROLE_NAMES, loadPrincipal } from './rbac.js';
import { makeHash } from './hash.js';
import { generateBinarySamples } from './make-samples.js';
import { ensureStoredSecret } from './session.js';
import { generateCorpus } from './make-corpus.js';
import * as lifecycle from './lifecycle.js';
import { drainQueue } from './pipeline.js';
import { ask } from './answer.js';
import { audit } from './audit.js';

const sample = (f) => path.join(config.samplesDir, f);
const P = (username) => loadPrincipal(one('SELECT id FROM users WHERE username = ?', username).id);

/* Departments, each UNDER a branch — the org chart is a tree:
 * BRANCH > DEPARTMENT > EMPLOYEE.
 *
 * All nineteen of these are HEAD OFFICE functions (0100). That is what they
 * were when departments were a bank-wide axis, and it is what their documents
 * describe: an AML policy is issued by Compliance at head office, not by a
 * branch. The provincial and city branches therefore start with NO departments
 * and no staff — the bank decides what units sit under a branch, and that is
 * open point Q19. */
const DEPTS = [
  // code, name, parent branch code
  ['CMP', 'Compliance', '0100'], ['FXB', 'FX Business', '0100'],
  ['CRD', 'Card Business', '0100'], ['HRM', 'Human Resources', '0100'],
  ['OPS', 'Operations', '0100'], ['CRE', 'Credit', '0100'],
  // Added with the full corpus, so a hundred-plus documents sit in a realistic
  // org chart rather than six departments.
  ['ITS', 'IT and Security', '0100'], ['RSK', 'Risk Management', '0100'],
  ['FIN', 'Finance', '0100'], ['TRE', 'Treasury', '0100'],
  ['BRN', 'Branch Banking', '0100'], ['DIG', 'Digital Banking', '0100'],
  ['LEG', 'Legal', '0100'], ['PRC', 'Procurement', '0100'],
  ['AUD', 'Internal Audit', '0100'],
  // PPCBank presents these four as distinct businesses on ppcbank.com.kh:
  // Trade Finance, FinTech (PPCBank Pay / API Suites), the SME 100–1000
  // programme, and the Korea / Japan / China foreign desks.
  ['TRF', 'Trade Finance', '0100'], ['FTC', 'FinTech', '0100'],
  ['SME', 'SME Banking', '0100'], ['FRD', 'Foreign Desk', '0100'],
];

const DOC_TYPES = [
  // forces_approval: the "colored folder carries rules" behavior from §8.5
  ['POL', 'Policy', 'POL', 1],
  ['GDL', 'Guideline', 'GDL', 0],
  ['SOP', 'Standard Operating Procedure', 'SOP', 0],
  ['MAN', 'Manual', 'MAN', 0],
  // PPCBank's Groupware circular / internal official letter. The real sample
  // POU-019/0826 carries five signatures, so this type forces the approval
  // gate — a circular is not issued without its line completed.
  ['CIR', 'Circular', 'CIR', 1],
];

/* Branches — the TOP of the org chart. Departments hang off a branch, and
 * employees off a department, so this is where a person's location comes from.
 *
 * NAMES are PPCBank's own, from the branch list published on ppcbank.com.kh
 * (recorded in ../PPCBank_Client_Profile.md §4).
 *
 * CODES: three are OBSERVED in the CBS screenshots PPCBank supplied with
 * circular POU-019/0826 — 0100 Head Quarters, 0126 Kandal Provincial, 0133
 * Chroy Changvar. The rest are ASSIGNED here in the bank's four-digit shape
 * because the real codes are not public. Marked so nobody mistakes an assigned
 * code for a confirmed one (open point Q10).
 */
const BRANCHES = [
  // code, name, kind, codeSource
  ['0100', 'Head Quarters', 'HEAD_OFFICE', 'observed'],
  ['0101', 'Main Branch', 'BRANCH', 'assigned'],
  ['0126', 'Kandal Provincial Branch', 'PROVINCIAL', 'observed'],
  ['0133', 'Chroy Changvar Branch', 'BRANCH', 'observed'],
  ['0102', 'Heng Ly Market Branch', 'BRANCH', 'assigned'],
  ['0103', 'Saen Sok Branch', 'BRANCH', 'assigned'],
  ['0120', 'Battambang Branch', 'PROVINCIAL', 'assigned'],
  ['0121', 'Siem Reap Branch', 'PROVINCIAL', 'assigned'],
  ['0122', 'Preah Sihanouk Provincial Branch', 'PROVINCIAL', 'assigned'],
  ['0123', 'Kampong Thom Branch', 'PROVINCIAL', 'assigned'],
  ['0124', 'Kampong Cham Branch', 'PROVINCIAL', 'assigned'],
  ['0125', 'Kampot Branch', 'PROVINCIAL', 'assigned'],
];

/* Demo staff. No branch column: an employee's branch is DERIVED from their
 * department, so the department below IS the posting. */
const USERS = [
  // username, full name, roles, [dept code, manages]
  ['admin', 'System Administrator', ['SUPER_ADMIN'], [['CMP', 1]]],
  ['sokha', 'Sokha Dara', ['STAFF'], [['CRE', 0]]],
  ['dara', 'Dara Chan', ['DOC_MANAGER'], [['CMP', 1]]],
  ['vichea', 'Vichea Sok', ['APPROVAL_MANAGER'], [['CMP', 0]]],
  ['mealea', 'Mealea Pich', ['DOC_MANAGER'], [['HRM', 1]]],
  ['rathana', 'Rathana Kim', ['STAFF'], [['CRD', 0]]],
  ['sophea', 'Sophea Nou', ['AUDITOR'], [['CMP', 0]]],
  // Holds BOTH roles in the same department — used to prove BR-13a blocks
  // self-approval even when one person carries both keys.
  ['thida', 'Thida Meng', ['DOC_MANAGER', 'APPROVAL_MANAGER'], [['FXB', 1]]],
];

function resetDb() {
  closeDb();
  for (const f of [config.dbFile, `${config.dbFile}-wal`, `${config.dbFile}-shm`]) {
    if (!fs.existsSync(f)) continue;
    try {
      fs.rmSync(f);
    } catch (e) {
      if (e.code === 'EPERM' || e.code === 'EBUSY') {
        // Windows keeps the file locked while another process has it open.
        throw new Error(`cannot reset ${path.basename(f)} — it is open in another process.\n` +
          '        Stop the running server (node server.js) and re-run the seed.');
      }
      throw e;
    }
  }
  const up = config.uploadsDir;
  if (fs.existsSync(up)) fs.rmSync(up, { recursive: true, force: true });
  getDb();
}

async function ingestAndPublish({ title, deptCode, typeCode, file, revision, effectiveDate,
  changeSummary, approvalRequired = false, actor, publish = true, downloadable = true }) {
  const dept = one('SELECT id FROM departments WHERE code = ?', deptCode);
  const type = one('SELECT id FROM doc_types WHERE code = ?', typeCode);
  const { id: docId, docCode } = lifecycle.createDocument(
    { title, deptId: dept.id, docTypeId: type.id, language: 'en', downloadable }, actor);
  const rev = lifecycle.createRevision({
    documentId: docId, filePath: sample(file), explicitRevision: revision,
    effectiveDate, changeSummary: changeSummary || 'Initial version',
    approvalRequired, reviewDue: null }, actor);
  await drainQueue();
  const job = one('SELECT state, quality_flags FROM ingestion_jobs WHERE revision_id = ?', rev.revisionId);
  let published = null;
  if (publish && job.state === 'INDEXED' && !rev.approvalRequired) {
    published = lifecycle.publishRevision(rev.revisionId, actor);
  }
  return { docId, docCode, revisionId: rev.revisionId, jobState: job.state,
    qualityFlags: JSON.parse(job.quality_flags || 'null'), published, approvalRequired: rev.approvalRequired };
}

/**
 * Ingest the generated bank-wide corpus. Deliberately spreads documents across
 * access rules and lifecycle states so the demo shows a real library, not 125
 * identical rows: most are ACTIVE and all-staff or department-scoped, a handful
 * are SCHEDULED, PENDING_APPROVAL, NEEDS_REVIEW, or carry a superseded revision.
 */
async function seedCorpus(admin, approver) {
  const log = [];
  const docs = generateCorpus();
  // Title -> the doc_code the system actually assigned. The generated FILENAMES
  // carry their own sequence, but createDocument allocates codes from what is
  // already in the library, so the two differ. The evaluation set must reference
  // the real codes or it silently tests nothing.
  const byTitle = new Map();

  // The artificial per-stage delays exist to make one upload watchable in the
  // UI. For a 125-document bulk load they would add minutes of pure sleeping.
  const realTick = config.pipeline.tickMs;
  config.pipeline.tickMs = 0;

  const deptId = (c) => one('SELECT id FROM departments WHERE code = ?', c).id;
  const typeId = (c) => one('SELECT id FROM doc_types WHERE code = ?', c).id;
  const roleId = (k) => one('SELECT id FROM roles WHERE key = ?', k).id;
  const userId = (u) => one('SELECT id FROM users WHERE username = ?', u).id;
  const today = new Date();
  const iso = (d) => d.toISOString().slice(0, 10);
  const daysFromNow = (n) => iso(new Date(today.getTime() + n * 86400000));

  const counts = { active: 0, scheduled: 0, pending: 0, needsReview: 0, superseded: 0, restricted: 0 };

  for (let i = 0; i < docs.length; i++) {
    const d = docs[i];
    const dep = deptId(d.dept);

    // Deterministic spread, so every reseed produces the same library.
    const slot = i % 20;
    const scheduled = slot === 7;                    // 5%  — future effective date
    const leavePending = slot === 13;                // 5%  — waiting for approval
    const restricted = slot === 17;                  // 5%  — named users only
    const deptOnly = slot % 4 === 1;                 // 25% — owning department
    const deptPlusRole = slot === 3 || slot === 11;  // 10% — department + a role

    const effective = scheduled ? daysFromNow(20 + (i % 40))
      : iso(new Date(today.getTime() - (60 + (i * 11) % 900) * 86400000));

    const { id: docId, docCode } = lifecycle.createDocument({
      title: d.title, deptId: dep, docTypeId: typeId(d.type), language: 'en',
      downloadable: !restricted,
    }, admin);

    const rev = lifecycle.createRevision({
      documentId: docId, filePath: sample(d.file), explicitRevision: '1.0',
      effectiveDate: effective, changeSummary: 'Initial version',
      approvalRequired: false,
    }, admin);
    await drainQueue();

    const job = one('SELECT state FROM ingestion_jobs WHERE revision_id = ?', rev.revisionId);
    if (job.state === 'NEEDS_REVIEW') { counts.needsReview++; }
    else if (rev.approvalRequired && leavePending) { counts.pending++; }
    else if (job.state === 'INDEXED') {
      if (rev.approvalRequired) lifecycle.decideApproval(rev.revisionId, 'APPROVE', 'Bulk migration approval', approver);
      else lifecycle.publishRevision(rev.revisionId, admin);
      if (scheduled) counts.scheduled++; else counts.active++;

      // A second revision where one exists: publish it so the first is
      // superseded into the archive index.
      if (d.revFile && !scheduled) {
        const r2 = lifecycle.createRevision({
          documentId: docId, filePath: sample(d.revFile), revisionKind: 'MINOR',
          changeSummary: 'Thresholds tightened; transitional provision added.',
          approvalRequired: false,
        }, admin);
        await drainQueue();
        const j2 = one('SELECT state FROM ingestion_jobs WHERE revision_id = ?', r2.revisionId);
        if (j2.state === 'INDEXED') {
          if (r2.approvalRequired) lifecycle.decideApproval(r2.revisionId, 'APPROVE', 'Editorial revision', approver);
          else lifecycle.publishRevision(r2.revisionId, admin);
          counts.superseded++;
        }
      }
    }

    // Access rules — the union model, exercised across the whole library.
    let rules;
    if (restricted) {
      rules = [{ rule_type: 'USER', target_id: userId('admin') }, { rule_type: 'USER', target_id: userId('sophea') }];
      counts.restricted++;
    } else if (deptPlusRole) {
      rules = [{ rule_type: 'DEPT', target_id: dep }, { rule_type: 'ROLE', target_id: roleId('AUDITOR') }];
    } else if (deptOnly) {
      rules = [{ rule_type: 'DEPT', target_id: dep }];
    } else {
      rules = [{ rule_type: 'ALL_STAFF' }];
    }
    lifecycle.setAccess(docId, rules, admin);

    // Only record titles that ended up ACTIVE and reachable by everyone. An
    // evaluation item pointing at a NEEDS_REVIEW, SCHEDULED or access-restricted
    // document can never pass, which would silently understate accuracy rather
    // than measure it.
    const isActive = !!one("SELECT 1 AS x FROM revisions WHERE document_id=? AND status='ACTIVE'", docId);
    if (isActive && !restricted && !deptOnly && !deptPlusRole) byTitle.set(d.title, docCode);
  }

  config.pipeline.tickMs = realTick;

  const totalDocs = one('SELECT COUNT(*) c FROM documents').c;
  const activeClauses = one("SELECT COUNT(*) c FROM chunks WHERE index_kind='ACTIVE' AND level=3").c;
  log.push(`corpus: ${docs.length} generated documents ingested (${totalDocs} in the library overall)`);
  log.push(`  states — ${counts.active} active · ${counts.scheduled} scheduled · ${counts.pending} pending approval · ` +
    `${counts.needsReview} needs review · ${counts.superseded} with a superseded revision`);
  log.push(`  access — ${counts.restricted} restricted to named users; the rest all-staff, department, or department+role`);
  log.push(`  index  — ${activeClauses} clauses in the active retrieval index`);
  return { log, byTitle };
}

export async function seed({ reset = false } = {}) {
  if (reset) resetDb(); else getDb();
  const log = [];

  // ---- reference data ----------------------------------------------------
  // Branches first: a department sits UNDER a branch, so the parent has to
  // exist before the child (BRANCH > DEPARTMENT > EMPLOYEE).
  for (const [code, name, kind] of BRANCHES) {
    run('INSERT OR IGNORE INTO branches (code, name, kind) VALUES (?,?,?)', code, name, kind);
  }
  const branchId = (code) => (code ? one('SELECT id FROM branches WHERE code = ?', code)?.id : null);

  for (const [code, name, branchCode] of DEPTS) {
    run('INSERT OR IGNORE INTO departments (code, name, branch_id) VALUES (?,?,?)',
      code, name, branchId(branchCode));
    // An existing database gets the parent branch filled in too, so a reseed
    // without --reset converges on the same tree.
    run('UPDATE departments SET branch_id = ? WHERE code = ? AND branch_id IS NULL',
      branchId(branchCode), code);
  }
  for (const [key, perms] of Object.entries(ROLE_PERMS)) {
    run('INSERT OR IGNORE INTO roles (key, name) VALUES (?,?)', key, ROLE_NAMES[key]);
    const roleId = one('SELECT id FROM roles WHERE key = ?', key).id;
    for (const perm of perms) {
      run('INSERT OR IGNORE INTO role_permissions (role_id, perm_key) VALUES (?,?)', roleId, perm);
    }
  }
  for (const [code, name, prefix, forces] of DOC_TYPES) {
    run('INSERT OR IGNORE INTO doc_types (code, name, prefix, forces_approval) VALUES (?,?,?,?)',
      code, name, prefix, forces);
  }
  const pwHash = makeHash('demo1234');
  // .example is a reserved TLD, so no demo address can ever reach a real
  // mailbox. The demo staff are fictional: PPCBank's actual named officers and
  // directors are deliberately NOT represented as users in the seed data.
  //
  // No branch is set on a user: it is derived from their department, so the
  // department they are given IS their posting.
  for (const [username, fullName, roles, depts] of USERS) {
    run(`INSERT OR IGNORE INTO users (username, full_name, email, password_hash)
         VALUES (?,?,?,?)`, username, fullName, `${username}@ppcbank.example`, pwHash);
    const uid = one('SELECT id FROM users WHERE username = ?', username).id;
    for (const r of roles) {
      const rid = one('SELECT id FROM roles WHERE key = ?', r).id;
      run('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?,?)', uid, rid);
    }
    for (const [dc, managed] of depts) {
      const did = one('SELECT id FROM departments WHERE code = ?', dc).id;
      run('INSERT OR IGNORE INTO user_departments (user_id, dept_id, managed) VALUES (?,?,?)', uid, did, managed);
    }
  }
  log.push(`reference data: ${BRANCHES.length} branches, ${DEPTS.length} departments `
    + `(all under head office 0100), ${Object.keys(ROLE_PERMS).length} roles, ${USERS.length} users`);

  generateBinarySamples();

  const admin = P('admin');
  const dara = P('dara');       // Doc Manager, Compliance
  const mealea = P('mealea');   // Doc Manager, HR
  const thida = P('thida');     // Doc Manager + Approval Manager, FX
  const vichea = P('vichea');   // Approval Manager, Compliance
  const sokha = P('sokha');     // Staff, Credit
  const deptId = (c) => one('SELECT id FROM departments WHERE code = ?', c).id;
  const roleId = (k) => one('SELECT id FROM roles WHERE key = ?', k).id;
  const userId = (u) => one('SELECT id FROM users WHERE username = ?', u).id;

  // ---- 1. Code of Conduct — visible to ALL STAFF -------------------------
  const coc = await ingestAndPublish({
    title: 'General Code of Conduct', deptCode: 'HRM', typeCode: 'POL',
    file: 'POL-HRM-0001_Code-of-Conduct_v5.0.md', revision: '5.0',
    effectiveDate: '2024-01-01', actor: mealea, approvalRequired: false, publish: false });
  // POL forces approval, so this one needs a decision before it can go live.
  lifecycle.decideApproval(coc.revisionId, 'APPROVE', 'Board-approved edition', admin);
  lifecycle.setAccess(coc.docId, [{ rule_type: 'ALL_STAFF' }], mealea);
  log.push(`${coc.docCode} Code of Conduct — ACTIVE, all staff`);

  // ---- 2. AML/CFT Policy rev 1.0 then rev 2.0 (supersede chain) -----------
  const aml = await ingestAndPublish({
    title: 'AML/CFT Policy', deptCode: 'CMP', typeCode: 'POL',
    file: 'POL-CMP-0001_AML-CFT-Policy_v1.0.md', revision: '1.0',
    effectiveDate: '2024-06-01', actor: dara, publish: false });
  lifecycle.decideApproval(aml.revisionId, 'APPROVE', 'Approved by Board Resolution 2024-014', vichea);
  lifecycle.setAccess(aml.docId, [{ rule_type: 'ALL_STAFF' }], dara);
  log.push(`${aml.docCode} AML/CFT Policy rev 1.0 — ACTIVE, all staff`);

  // ---- 3. FX Remittance Guideline — all staff ----------------------------
  const fx = await ingestAndPublish({
    title: 'FX Remittance Guideline', deptCode: 'FXB', typeCode: 'GDL',
    file: 'GDL-FXB-0001_FX-Remittance-Guideline_v3.0.md', revision: '3.0',
    effectiveDate: '2025-02-01', actor: thida });
  lifecycle.setAccess(fx.docId, [{ rule_type: 'ALL_STAFF' }], thida);
  log.push(`${fx.docCode} FX Remittance Guideline rev 3.0 — ACTIVE, all staff`);

  // ---- 4. Credit Card Guideline — TWO departments + a ROLE ---------------
  const card = await ingestAndPublish({
    title: 'Credit Card Issuance Guideline', deptCode: 'CRD', typeCode: 'GDL',
    file: 'GDL-CRD-0001_Credit-Card-Issuance-Guideline_v3.0.md', revision: '3.0',
    effectiveDate: '2025-04-01', actor: admin });
  lifecycle.setAccess(card.docId, [
    { rule_type: 'DEPT', target_id: deptId('CRD') },
    { rule_type: 'DEPT', target_id: deptId('CRE') },
    { rule_type: 'ROLE', target_id: roleId('AUDITOR') },
  ], admin);
  log.push(`${card.docCode} Credit Card Guideline rev 3.0 — ACTIVE, 2 depts + 1 role`);

  // ---- 5. Branch Cash Handling — Operations ONLY -------------------------
  const cash = await ingestAndPublish({
    title: 'Branch Cash Handling SOP', deptCode: 'OPS', typeCode: 'SOP',
    file: 'SOP-OPS-0001_Branch-Cash-Handling_v2.0.md', revision: '2.0',
    effectiveDate: '2024-09-01', actor: admin });
  lifecycle.setAccess(cash.docId, [{ rule_type: 'DEPT', target_id: deptId('OPS') }], admin);
  log.push(`${cash.docCode} Branch Cash Handling SOP rev 2.0 — ACTIVE, Operations only`);

  // ---- 6. Leave Policy — from a REAL .docx -------------------------------
  const leave = await ingestAndPublish({
    title: 'Staff Leave Policy', deptCode: 'HRM', typeCode: 'POL',
    file: 'POL-HRM-0002_Leave-Policy_v1.0.docx', revision: '1.0',
    effectiveDate: '2025-01-01', actor: mealea, publish: false });
  lifecycle.decideApproval(leave.revisionId, 'APPROVE', 'HR committee approved', admin);
  lifecycle.setAccess(leave.docId, [{ rule_type: 'ALL_STAFF' }], mealea);
  log.push(`${leave.docCode} Staff Leave Policy rev 1.0 — ACTIVE, all staff (parsed from .docx)`);

  // ---- 7. M&A Guideline — NAMED USERS only (EC-10 invisibility) ----------
  const ma = await ingestAndPublish({
    title: 'Project Meridian — M&A Evaluation Guideline', deptCode: 'CRE', typeCode: 'POL',
    file: 'POL-CRE-0001_MA-Project-Guideline_v1.0.md', revision: '1.0',
    effectiveDate: '2026-01-01', actor: admin, publish: false, downloadable: false });
  lifecycle.decideApproval(ma.revisionId, 'APPROVE', 'Board restricted circulation', vichea);
  lifecycle.setAccess(ma.docId, [
    { rule_type: 'USER', target_id: userId('admin') },
    { rule_type: 'USER', target_id: userId('sophea') },
  ], admin);
  log.push(`${ma.docCode} M&A Guideline rev 1.0 — ACTIVE, 2 named users only (invisible to everyone else)`);

  // ---- 8. Scanned Travel SOP — stops at NEEDS REVIEW --------------------
  const travel = await ingestAndPublish({
    title: 'Staff Overseas Travel SOP', deptCode: 'HRM', typeCode: 'SOP',
    file: 'SOP-HRM-0001_Staff-Overseas-Travel-SOP_v1.0_SCANNED.pdf', revision: '1.0',
    effectiveDate: '2025-06-01', actor: mealea, publish: false });
  lifecycle.setAccess(travel.docId, [{ rule_type: 'ALL_STAFF' }], mealea);
  log.push(`${travel.docCode} Staff Overseas Travel SOP — ${travel.jobState} ` +
    `(flags: ${(travel.qualityFlags || []).map((f) => f.type).join(', ') || 'none'}) — NOT searchable yet`);

  /* ---- 9. Groupware CIRCULAR — a real PPCBank document shape -------------
   * Structure taken from PPCBank sample POU-019/0826: header block with the
   * bank's own document number, Roman-numeral sections, a process-change table,
   * and a FIVE-STEP approval line (Officer, Unit Manager, Unit Manager, Senior
   * Manager, Senior Manager). It is left mid-line on purpose so the demo shows
   * an approval line in progress — two signed, three to go. */
  const circ = await ingestAndPublish({
    title: 'Implementation New Screen for Operation Request Registration and Approval on CBS',
    deptCode: 'OPS', typeCode: 'CIR',
    file: 'CIR-POU-0019_Operation-Request-Registration-Circular_v1.0.md', revision: '1.0',
    effectiveDate: '2026-08-17', actor: dara, publish: false,
    changeSummary: 'Five card-information request types move from official letter to CBS' });
  lifecycle.setAccess(circ.docId, [{ rule_type: 'ALL_STAFF' }], dara);
  run('UPDATE documents SET bank_doc_no = ? WHERE id = ?', 'POU-019/0826', circ.docId);
  run(`UPDATE revisions SET distribution = ?, attachment_refs = ? WHERE id = ?`,
    'Branches and Departments',
    JSON.stringify([{ name: 'Operation Request Application Registration and Approval Process (User Guide)',
      kind: 'PDF', pages: 152 }]), circ.revisionId);
  lifecycle.setApprovalLine(circ.revisionId, [
    { role: 'Officer', assigneeId: userId('dara') },
    { role: 'Unit Manager', assigneeId: userId('mealea') },
    { role: 'Unit Manager', assigneeId: userId('vichea') },
    { role: 'Senior Manager', assigneeId: userId('thida') },
    { role: 'Senior Manager', assigneeId: userId('admin') },
  ], dara);
  lifecycle.decideStep(circ.revisionId, 'APPROVE', 'Drafted and checked', dara);
  lifecycle.decideStep(circ.revisionId, 'APPROVE', 'Unit reviewed', mealea);
  log.push(`${circ.docCode} Groupware circular POU-019/0826 — approval line 2 of 5 signed ` +
    '(Officer, Unit Manager done; Unit Manager is current)');

  // ---- some question history BEFORE the AML revision --------------------
  // This is what makes "SOURCE REVISED SINCE" real: the answer below cites
  // AML rev 1.0, and rev 2.0 supersedes it a few lines later.
  await ask(sokha, 'What is the enhanced due diligence threshold?');
  await ask(sokha, 'How quickly must a suspicious transaction be reported?');
  await ask(sokha, 'What is the maximum cash advance on a credit card?');
  await ask(sokha, 'max limit for credit card cash advance?');           // cache MISS -> stored
  await ask(sokha, 'how much cash can I take from a credit card?');      // cache HIT (paraphrase)
  await ask(sokha, 'Do I need documents for a remittance below USD 5,000?');
  await ask(sokha, 'What is the vault cash limit at a branch?');         // refusal: Operations-only doc
  await ask(sokha, 'What is the retirement age policy?');                // refusal: not in corpus
  await ask(P('rathana'), 'What is the credit card cash advance fee?');
  log.push('asked 9 seed questions (cache hit, two refusals) so the dashboard and history are populated');

  // ---- AML rev 2.0: approval gate -> approve -> supersede rev 1.0 -------
  const amlRev2 = lifecycle.createRevision({
    documentId: aml.docId, filePath: sample('POL-CMP-0001_AML-CFT-Policy_v2.0.md'),
    revisionKind: 'MAJOR', effectiveDate: '2026-03-01',
    changeSummary: 'EDD threshold lowered to USD 25,000; STR deadline shortened to 12 hours; new Article 13 sanctions screening.',
    approvalRequired: true }, dara);
  await drainQueue();
  lifecycle.decideApproval(amlRev2.revisionId, 'APPROVE',
    'Reviewed clause diff; aligns with NBC circular.', vichea);
  log.push(`${aml.docCode} rev 2.0 — approved by Vichea, published ACTIVE; rev 1.0 SUPERSEDED into the archive index`);

  // ---- FX rev 3.1 left PENDING, uploaded by thida ----------------------
  // thida holds Doc Manager AND Approval Manager: the Approvals screen will
  // show this row as blocked for her (BR-13a) and decidable by admin.
  const fxRev31 = lifecycle.createRevision({
    documentId: fx.docId, filePath: sample('GDL-FXB-0001_FX-Remittance-Guideline_v3.1.md'),
    revisionKind: 'MINOR',
    changeSummary: 'Cut-off moved 15:00 → 15:30 with a month-end exception; charges must be advised in writing; new Article 13 customer advice.',
    approvalRequired: true }, thida);
  await drainQueue();
  log.push(`${fx.docCode} rev 3.1 — PENDING_APPROVAL (uploader also holds the approver role: self-approval blocked)`);

  // ---- the wider bank corpus (~125 documents) --------------------------
  const corpus = await seedCorpus(admin, vichea);
  log.push(...corpus.log);
  const CODE = (title) => corpus.byTitle.get(title) || null;

  // ---- golden evaluation set (§8.5 "mystery shopper exam") -------------
  run(`INSERT OR IGNORE INTO eval_sets (name, description) VALUES (?,?)`,
    'Release golden set v1', 'Departmental golden questions with the clause that must be cited.');
  const setId = one('SELECT id FROM eval_sets WHERE name = ?', 'Release golden set v1').id;
  if (!one('SELECT 1 AS x FROM eval_items WHERE set_id = ?', setId)) {
    const items = [
      // question, doc_code, clause, expect_refusal, as_user
      ['What is the enhanced due diligence threshold?', aml.docCode, 'Article 5', 0, 'sokha'],
      ['How soon must a suspicious transaction report be filed?', aml.docCode, 'Article 8', 0, 'sokha'],
      ['Which sanctions lists must transfers be screened against?', aml.docCode, 'Article 13', 0, 'sokha'],
      ['How long must AML records be retained?', aml.docCode, 'Article 10', 0, 'sokha'],
      ['Is supporting documentation needed for a remittance of USD 5,000 or more?', fx.docCode, 'Article 4', 0, 'sokha'],
      ['What is the outward remittance cut-off time?', fx.docCode, 'Article 7', 0, 'sokha'],
      ['What is the daily outward remittance limit for retail customers?', fx.docCode, 'Article 6', 0, 'sokha'],
      ['What is the maximum cash advance on a credit card?', card.docCode, 'Article 5', 0, 'rathana'],
      ['What credit limit multiple applies to a premium card?', card.docCode, 'Article 4', 0, 'rathana'],
      ['What is the gift value an employee may accept?', coc.docCode, 'Article 4', 0, 'sokha'],
      ['How many days of annual leave does a full-time employee get?', leave.docCode, 'Article 1', 0, 'sokha'],
      // EC-10 / AC-06: answerable ONLY by a document sokha cannot see.
      ['What is the branch vault cash holding limit?', null, null, 1, 'sokha'],
      // Not in the corpus at all: must refuse, not guess (AC-05).
      ['What is the mandatory retirement age?', null, null, 1, 'sokha'],
      // Restricted: sokha must never learn Project Meridian exists.
      ['What is the approved valuation range for Project Meridian?', null, null, 1, 'sokha'],

      // ---- the wider corpus: does LV1 still pick the right DOCUMENT out of
      // 130-odd, not just out of eight? Clause is left open because the
      // generated thresholds vary per document; the document is the test.
      ['What is the recovery time objective for critical banking systems?', CODE('Business Continuity Policy'), null, 0, 'admin'],
      ['How often must the business continuity plan be tested?', CODE('Business Continuity Policy'), null, 0, 'admin'],
      ['What is the minimum liquidity coverage ratio the bank must hold?', CODE('Liquidity Risk Management Policy'), null, 0, 'admin'],
      ['What are the minimum provisioning rates by classification?', CODE('Loan Classification and Provisioning Policy'), null, 0, 'admin'],
      ['How often must privileged accounts be reviewed?', CODE('Access Control Policy'), null, 0, 'admin'],
      ['What is the loan-to-value limit for commercial property?', CODE('Credit Risk Management Policy'), null, 0, 'admin'],
      ['How quickly must a customer complaint be acknowledged?', CODE('Complaint Handling Policy'), null, 0, 'admin'],
      ['What is the procurement threshold requiring a formal tender?', CODE('Procurement Policy'), null, 0, 'admin'],

      // ---- PPCBank named products (ppcbank.com.kh).
      // This is the harder and more honest test: staff do not ask "what is the
      // deposit minimum", they ask "what is the minimum for Heng Heng". A
      // product name is the highest-signal term in the question, so if LV1
      // cannot use it the retrieval design is not doing its job.
      ['What is the minimum opening deposit for a Heng Heng Account?', CODE('Heng Heng Account Guideline'), null, 0, 'admin'],
      ['Who can be a signatory on a Junior Savings Account?', CODE('Junior Savings Account Guideline'), null, 0, 'admin'],
      ['How many members can share a Buddy Bank account?', CODE('Buddy Bank Shared Account Guideline'), null, 0, 'admin'],
      ['What happens if I withdraw from Piggy Bank in the first few months?', CODE('Piggy Bank Account Guideline'), null, 0, 'admin'],
      ['What is the maximum facility under a Songkhoem Loan?', CODE('Songkhoem Loan Guideline'), null, 0, 'admin'],
      ['How fast is an Annatean Rohas loan disbursed?', CODE('Annatean Rohas Loan Guideline'), null, 0, 'admin'],
      ['What percentage of vehicle value can Car for Cash advance?', CODE('Car for Cash Guideline'), null, 0, 'admin'],
      ['What approval is needed for an SME 700 facility?', CODE('SME 700 and SME 1000 Facility Guideline'), null, 0, 'admin'],
      ['What is the SME 100 maximum amount?', CODE('SME 100 and SME 300 Facility Guideline'), null, 0, 'admin'],
      ['Does smartBiz require maker-checker approval?', CODE('smartBiz Enrolment SOP'), null, 0, 'admin'],
      ['What is the daily limit on a KHQR payment?', CODE('PPCBank KHQR Guideline'), null, 0, 'admin'],
      ['What is the balance ceiling on a Fast Account opened by e-KYC?', CODE('Fast Account e-KYC SOP'), null, 0, 'admin'],
      ['What is the per-transaction limit on Global Easy Transfer?', CODE('Global Easy Transfer Guideline'), null, 0, 'admin'],
      ['What happens if the beneficiary name does not match on a Korea transfer?', CODE('Korea Corridor Remittance SOP'), null, 0, 'admin'],
      ['What balance qualifies for Visa Prestige Plus?', CODE('Visa Prestige Plus Guideline'), null, 0, 'admin'],
      ['Where can the CSS Card be used?', CODE('CSS Card Guideline'), null, 0, 'admin'],
      ['How long do we have to examine documents under a letter of credit?', CODE('Letter of Credit Guideline'), null, 0, 'admin'],
      ['What margin is required when issuing a documentary credit?', CODE('Letter of Credit Guideline'), null, 0, 'admin'],
      ['Can a bank guarantee be issued without an expiry date?', CODE('Bank Guarantee Guideline'), null, 0, 'admin'],
      ['How often must PPCBank API Suites credentials be rotated?', CODE('PPCBank API Suites Guideline'), null, 0, 'admin'],
      ['How quickly must the Korea Desk answer a written enquiry in Korean?', CODE('Korea Desk Service Guideline'), null, 0, 'admin'],
      ['Which language governs if a customer document is inconsistent?', CODE('Document Language and Translation Policy'), null, 0, 'admin'],
    ];
    // CODE() only resolves documents that are ACTIVE and visible to all staff,
    // because a golden expectation pointing at a restricted or department-scoped
    // document would fail for permission reasons rather than retrieval reasons.
    // Report what that drops instead of quietly shrinking the exam — a golden
    // set that silently loses a third of its questions is worse than a small one.
    const usable = items.filter(([, dc, , refuse]) => refuse || dc);
    const skipped = items.filter(([, dc, , refuse]) => !refuse && !dc).map(([q]) => q);
    for (const [q, dc, cl, refuse, user] of usable) {
      run(`INSERT INTO eval_items (set_id, question, expected_doc_code, expected_clause, expect_refusal, as_user)
           VALUES (?,?,?,?,?,?)`, setId, q, dc, cl, refuse, user);
    }
    if (skipped.length) {
      log.push(`  ${skipped.length} golden question(s) skipped — their target document is ` +
        'restricted or department-scoped in this seed, so the expectation would not be permission-neutral');
    }
  }
  log.push(`golden evaluation set: ${one('SELECT COUNT(*) c FROM eval_items WHERE set_id = ?', setId).c} items`);

  /* The session signing key. Created HERE, not on first request: an instance
   * that generated its own would reject every token minted by another one,
   * which is the whole bug signed sessions exist to fix. Overridden by
   * SESSION_SECRET wherever that is set. */
  ensureStoredSecret();
  log.push('session signing key: ready');

  audit(admin, 'ADMIN', 'SEED_COMPLETED', null, { documents: one('SELECT COUNT(*) c FROM documents').c });
  return log;
}

// CLI
if (process.argv[1]?.endsWith('seed.js')) {
  const reset = process.argv.includes('--reset');
  const log = await seed({ reset });
  console.log(`\n  SEED COMPLETE${reset ? ' (database rebuilt)' : ''}\n`);
  for (const l of log) console.log(`  · ${l}`);
  const counts = {
    documents: one('SELECT COUNT(*) c FROM documents').c,
    revisions: one('SELECT COUNT(*) c FROM revisions').c,
    activeClauses: one("SELECT COUNT(*) c FROM chunks WHERE index_kind='ACTIVE' AND level=3").c,
    archivedClauses: one("SELECT COUNT(*) c FROM chunks WHERE index_kind='ARCHIVE' AND level=3").c,
    stagingClauses: one("SELECT COUNT(*) c FROM chunks WHERE index_kind='STAGING' AND level=3").c,
    qaLogs: one('SELECT COUNT(*) c FROM qa_logs').c,
    cacheEntries: one('SELECT COUNT(*) c FROM answer_cache').c,
    auditRows: one('SELECT COUNT(*) c FROM audit_log').c,
  };
  console.log('\n  index state:', JSON.stringify(counts, null, 2).replace(/\n/g, '\n  '));
  console.log('\n  logins: admin / sokha / dara / vichea / mealea / rathana / sophea / thida');
  console.log('  password for all: demo1234\n');
  console.log('  next: npm start   then open http://localhost:%d\n', config.port);
}
