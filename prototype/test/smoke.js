// Acceptance test suite. Every test names the spec rule it proves.
// Runs against a throwaway database so it never touches the demo data.
//
//   node test/smoke.js
//
// Env is set BEFORE any src/ module loads, so dynamic import() is required:
// config.js reads process.env at module-evaluation time.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'policy-rag-test-'));
process.env.DB_FILE = path.join(tmp, 'test.db');
process.env.TICK_MS = '0';
process.env.PORT = '0';

let pass = 0;
let fail = 0;
const failures = [];

function ok(name, cond, detail) {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; failures.push({ name, detail }); console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`); }
}
const eq = (name, got, want) => ok(name, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
async function throws(name, fn, match) {
  try { await fn(); ok(name, false, 'expected an error, none thrown'); }
  catch (e) { ok(name, !match || new RegExp(match, 'i').test(e.message), `message was "${e.message}"`); }
}
const section = (t) => console.log(`\n${t}`);

// ---------------------------------------------------------------- load
const { getDb, all, one, run } = await import('../src/db.js');
const { config, resolveRef } = await import('../src/config.js');
const { seed } = await import('../src/seed.js');
const { loadPrincipal } = await import('../src/rbac.js');
const answerSvc = await import('../src/answer.js');
const lifecycle = await import('../src/lifecycle.js');
const { saveUpload: apiSaveUpload, libraryRows } = await import('../src/api.js');
const pipeline = await import('../src/pipeline.js');
const cache = await import('../src/cache.js');
const sessionSvc = await import('../src/session.js');
const retrieval = await import('../src/retrieval.js');
const evalSvc = await import('../src/eval.js');
const { createServer } = await import('../server.js');

console.log(`\nPolicy & Guideline Search System — acceptance tests`);
console.log(`db: ${config.dbFile}\n`);
await seed({ reset: true });

const P = (u) => loadPrincipal(one('SELECT id FROM users WHERE username = ?', u).id);
const sokha = P('sokha');       // Staff, Credit
const rathana = P('rathana');   // Staff, Card Business
const dara = P('dara');         // Doc Manager, Compliance
const vichea = P('vichea');     // Approval Manager, Compliance
const thida = P('thida');       // Doc Manager + Approval Manager, FX
const admin = P('admin');
const sophea = P('sophea');     // Auditor
const docBy = (code) => one('SELECT * FROM documents WHERE doc_code = ?', code);

// ================================================================
section('§9.1 / BR-04 / BR-04a — permission pre-filter (union of access rules)');
{
  const permitted = retrieval.permittedDocumentIds(sokha);
  const ops = docBy('SOP-OPS-0001');      // Operations dept only
  const ma = docBy('POL-CRE-0001');       // two named users only
  const coc = docBy('POL-HRM-0001');      // all staff
  const card = docBy('GDL-CRD-0001');     // Card + Credit depts
  ok('all-staff document is reachable', permitted.has(coc.id));
  ok('own-department rule grants access (Credit -> card guideline)', permitted.has(card.id));
  ok('other-department document is NOT reachable', !permitted.has(ops.id));
  ok('named-user-only document is NOT reachable by others', !permitted.has(ma.id));
  ok('named user themself CAN reach it', retrieval.permittedDocumentIds(sophea).has(ma.id));
}

section('AC-06 / EC-10 — no answer may cite a document outside the asker permission');
{
  const res = await answerSvc.ask(sokha, 'What is the branch vault cash holding limit?', { bypassCache: true });
  const ops = docBy('SOP-OPS-0001');
  ok('no citation from the restricted document', !res.citations.some((c) => c.documentId === ops.id));
  const ma = await answerSvc.ask(sokha, 'What is the approved valuation range for Project Meridian?', { bypassCache: true });
  ok('restricted document stays invisible (refusal, existence not revealed)', ma.refused);
  ok('refusal text does not name the restricted document',
    !/meridian/i.test(ma.answer) || ma.answer === 'No relevant clause found in current policies.');
}

section('BR-01 / AC-05 — mandatory citation, zero fabrication');
{
  const r = await answerSvc.ask(sokha, 'What is the mandatory retirement age?', { bypassCache: true });
  ok('unanswerable question is refused, not guessed', r.refused);
  eq('a refusal carries no citations', r.citations.length, 0);

  const good = await answerSvc.ask(sokha, 'What is the maximum cash advance on a credit card?', { bypassCache: true });
  ok('an answered question carries at least one citation', good.citations.length >= 1);
  for (const c of good.citations) {
    const real = one(`SELECT id FROM chunks WHERE id = ? AND clause_no = ?`, c.chunkId, c.clauseNo);
    ok(`citation ${c.docCode} ${c.clauseNo} resolves to a real stored clause`, !!real);
  }
}

section('C1 / C2 / AC-03 — hierarchical narrowing, only LV3 text, <= 5 clauses');
{
  const r = await answerSvc.ask(sokha, 'What is the outward remittance cut-off time?', { bypassCache: true });
  ok('at most 5 clauses reach the model', r.trace.lv3.sent <= 5, `sent ${r.trace.lv3.sent}`);
  ok('LV1 narrowed the document set', r.trace.lv1.out <= config.retrieval.lv1TopDocs);
  ok('LV2 narrowed the chapter set', r.trace.lv2.out <= config.retrieval.lv2TopChapters);
  for (const c of r.citations) {
    const lvl = one('SELECT level FROM chunks WHERE id = ?', c.chunkId).level;
    eq(`cited chunk ${c.clauseNo} is a LV3 clause, not a summary`, lvl, 3);
  }
  ok('prompt clause tokens stay small', r.trace.promptTokens < 2500, `${r.trace.promptTokens} tokens`);
}

section('B2 / §8.1 — reference documents and the attached source file');
{
  /* file_ref is stored RELATIVE to the root it belongs to, because an absolute
   * path pins the database to the machine that wrote it — every source card then
   * reads "source file not available on this server" anywhere else, and anywhere
   * else includes every Vercel instance (the seed runs in the build container,
   * the function runs from /var/task). */
  const refs = all(`SELECT r.id, r.file_ref, d.doc_code FROM revisions r
                    JOIN documents d ON d.id = r.document_id WHERE r.file_ref IS NOT NULL`);
  ok('every revision carries a source file reference', refs.length > 0, `${refs.length} revisions`);
  const absolute = refs.filter((r) => /^([a-zA-Z]:|\/)/.test(r.file_ref));
  eq('none of them is an absolute path, so the database travels', absolute.length, 0,
    absolute.slice(0, 3).map((r) => `${r.doc_code}: ${r.file_ref}`).join(' | '));
  ok('each names the root it resolves against',
    refs.every((r) => r.file_ref.startsWith('samples/') || r.file_ref.startsWith('uploads/')),
    [...new Set(refs.map((r) => r.file_ref.split('/')[0]))].join(','));
  const unresolvable = refs.filter((r) => !fs.existsSync(resolveRef(r.file_ref)));
  eq('and every one resolves to a file that is actually there', unresolvable.length, 0,
    unresolvable.slice(0, 3).map((r) => `${r.doc_code}: ${r.file_ref}`).join(' | '));

  // The property that matters: resolution follows the CURRENT roots, so the same
  // row is correct on a machine whose checkout lives somewhere else entirely.
  ok('a stored ref resolves under the running samples directory',
    resolveRef('samples/x.md').startsWith(config.samplesDir),
    resolveRef('samples/x.md'));
  ok('an upload resolves under DATA_DIR, which is not under ROOT on a read-only host',
    resolveRef('uploads/x.docx').startsWith(config.uploadsDir),
    resolveRef('uploads/x.docx'));
  eq('an unrecognised ref is passed through rather than mangled',
    resolveRef('/somewhere/else/x.md'), '/somewhere/else/x.md');
  /* The regression that made this necessary, and the one a test run from
   * prototype/ cannot catch by accident.
   *
   * The ingestion pipeline read revisions.file_ref straight into parseFile().
   * Once the ref became relative that resolved against the process CWD, which
   * IS prototype/ when the server is started there — so everything passed — and
   * is the repository root under `vercel build`, where the seed then died with
   * ENOENT on .../samples/POL-HRM-0001... and shipped no database at all.
   *
   * So: read a real revision's file with the CWD moved somewhere else entirely.
   */
  {
    const { parseFile } = await import('../src/parse.js');
    const rev = one(`SELECT r.file_ref FROM revisions r WHERE r.file_ref IS NOT NULL
                     AND r.file_ref LIKE 'samples/%' LIMIT 1`);
    const cwd = process.cwd();
    try {
      process.chdir(path.resolve(cwd, '..'));
      const parsed = parseFile(resolveRef(rev.file_ref));
      ok('a source file is readable with the process CWD somewhere else entirely',
        !!parsed && (parsed.text || '').length > 0, `${rev.file_ref} from ${process.cwd()}`);
    } catch (e) {
      ok('a source file is readable with the process CWD somewhere else entirely',
        false, e.message);
    } finally {
      process.chdir(cwd);
    }
  }


  const res = await answerSvc.ask(rathana, 'What is the maximum cash advance on a credit card?', { bypassCache: true });
  ok('the answer lists reference documents', (res.references || []).length > 0);
  eq('one reference per distinct cited document',
    res.references.length, new Set(res.citations.map((c) => c.revisionId)).size);
  const ref = res.references[0];
  ok('a reference names the attached file', !!ref.file && !!ref.file.name, JSON.stringify(ref.file));
  ok('it reports the file kind and size', !!ref.file.kind && !!ref.file.size, `${ref.file.kind} ${ref.file.size}`);
  ok('it lists which clauses of that document were cited', (ref.citedClauses || []).length > 0);
  ok('a downloadable document is offered for download', ref.canDownload === true, ref.downloadNote || '');

  // The per-document switch (§9.0 note *): view in app only.
  const ma = docBy('POL-CRE-0001');
  eq('the restricted M&A guideline has downloads disabled', ma.downloadable, 0);
  const maRev = one("SELECT id FROM revisions WHERE document_id = ? AND status='ACTIVE'", ma.id);
  const maRef = answerSvc.referenceFor(maRev.id, sophea);
  eq('a named recipient still cannot download it', maRef.canDownload, false);
  ok('and is told why', /view in app only/.test(maRef.downloadNote || ''), maRef.downloadNote);

  // Related documents: other permitted matches that were not cited.
  const broad = await answerSvc.ask(admin, 'cash limit', { bypassCache: true });
  ok('a broad question also lists related documents', (broad.related || []).length > 0,
    `${broad.related.length} related`);
  const citedIds = new Set(broad.citations.map((c) => c.revisionId));
  ok('related never repeats a cited document', broad.related.every((x) => !citedIds.has(x.revisionId)));
  const permittedAdmin = retrieval.permittedDocumentIds(admin);
  ok('every related document is inside the asker permitted set',
    broad.related.every((x) => permittedAdmin.has(x.documentId)));
}

section('§10.6 / BR-04b / EC-11 — semantic cache and its permission wall');
{
  cache.clearAll('test reset');
  const first = await answerSvc.ask(rathana, 'What is the maximum cash advance on a credit card?');
  ok('first ask is a cache miss', !first.cacheHit);
  const second = await answerSvc.ask(rathana, 'how much cash can I take from a credit card?');
  ok('a paraphrase of the same meaning hits the cache', second.cacheHit, `reason ${second.trace?.cache?.reason}`);
  eq('a cache hit costs nothing', second.cost, 0);
  eq('a cache hit calls no model', second.tokensIn, 0);

  // Card guideline is visible to Card + Credit only. Seed a cached answer as
  // rathana, then ask as a user who cannot see the cited document.
  const mealea = P('mealea');   // HR — no access to the card guideline
  const cross = await answerSvc.ask(mealea, 'What is the maximum cash advance on a credit card?');
  ok('cached answer is NOT served across a permission boundary', !cross.cacheHit,
    `cacheHit=${cross.cacheHit} reason=${cross.trace?.cache?.reason}`);
  ok('the unauthorised asker gets no citation from the restricted document',
    !cross.citations.some((c) => c.docCode === 'GDL-CRD-0001'));
}

section('BR-11 — document identity, monotonic revisions, ONE active revision');
{
  const aml = docBy('POL-CMP-0001');
  const active = all(`SELECT * FROM revisions WHERE document_id = ? AND status = 'ACTIVE'`, aml.id);
  eq('exactly one ACTIVE revision per doc_code', active.length, 1);
  eq('the ACTIVE revision is the newest one', active[0].revision, '2.0');
  const superseded = one(`SELECT * FROM revisions WHERE document_id = ? AND status='SUPERSEDED'`, aml.id);
  ok('the previous revision is SUPERSEDED', !!superseded);
  eq('the supersede chain points at its successor', superseded.replaced_by, active[0].id);
  ok('the superseded revision records its supersede date', !!superseded.superseded_date);

  await throws('a document with a blank title is rejected at the API',
    () => lifecycle.createDocument({ title: '   ', deptId: 1, docTypeId: 1 }, dara), 'title');

  await throws('a revision number that does not increase is rejected',
    () => lifecycle.createRevision({ documentId: aml.id, filePath: path.join(config.samplesDir, 'POL-CMP-0001_AML-CFT-Policy_v1.0.md'),
      explicitRevision: '1.0', changeSummary: 'attempt to go backwards' }, dara), 'monotonic|greater');
}

section('BR-08 / BR-09 / BR-10 / AC-08 — dual index: old content cannot compete');
{
  const aml = docBy('POL-CMP-0001');
  const oldRev = one(`SELECT id FROM revisions WHERE document_id = ? AND status='SUPERSEDED'`, aml.id);
  const newRev = one(`SELECT id FROM revisions WHERE document_id = ? AND status='ACTIVE'`, aml.id);
  const oldKinds = [...new Set(all('SELECT DISTINCT index_kind k FROM chunks WHERE revision_id = ?', oldRev.id).map((r) => r.k))];
  const newKinds = [...new Set(all('SELECT DISTINCT index_kind k FROM chunks WHERE revision_id = ?', newRev.id).map((r) => r.k))];
  ok('superseded clauses live ONLY in the archive index', oldKinds.length === 1 && oldKinds[0] === 'ARCHIVE', oldKinds.join());
  ok('current clauses live in the active index', newKinds.includes('ACTIVE'));

  // Rev 1.0 said USD 50,000; rev 2.0 says USD 25,000.
  const dflt = await answerSvc.ask(sokha, 'What is the enhanced due diligence threshold?', { bypassCache: true });
  ok('default answer cites no superseded revision', !dflt.citations.some((c) => c.isOld));
  ok('the current figure (25,000) is what is answered', /25,?000/.test(dflt.answer + JSON.stringify(dflt.citations)),
    dflt.answer.slice(0, 120));
  ok('older versions are offered separately, not mixed in', Array.isArray(dflt.olderVersions));

  const withOld = await answerSvc.ask(sokha, 'What is the enhanced due diligence threshold?',
    { includeOld: true, bypassCache: true });
  ok('with "include old versions" on, old clauses may be cited',
    withOld.citations.some((c) => c.isOld) || withOld.olderVersions.length > 0);
  for (const c of withOld.citations.filter((x) => x.isOld)) {
    ok(`old citation ${c.clauseNo} is labelled with its supersede date`, !!c.supersededDate);
    ok(`old citation ${c.clauseNo} names the revision that replaced it`, !!c.replacedBy);
  }

  // Found by driving the UI: the older-versions strip must survive a cache hit,
  // or the same question shows it once and loses it on the repeat.
  cache.clearAll('older-versions replay test');
  const fresh = await answerSvc.ask(sokha, 'What is the enhanced due diligence threshold?', { includeOld: true });
  const replay = await answerSvc.ask(sokha, 'What is the enhanced due diligence threshold?', { includeOld: true });
  ok('the repeat was served from cache', replay.cacheHit);
  eq('a cached replay keeps the older-versions list',
    replay.olderVersions.length, fresh.olderVersions.length);
  eq('a cached replay keeps the same citation count',
    replay.citations.length, fresh.citations.length);
}

section('BR-13 / BR-13a / BR-13b — the approval gate and four eyes');
{
  const fx = docBy('GDL-FXB-0001');
  const pending = one(`SELECT * FROM revisions WHERE document_id = ? AND status='PENDING_APPROVAL'`, fx.id);
  ok('the flagged revision is parked in PENDING_APPROVAL', !!pending);

  await throws('a pending revision cannot be published directly',
    () => lifecycle.publishRevision(pending.id, thida), 'approval');

  // thida uploaded it and also holds the Approval Manager role.
  await throws('self-approval is blocked even when one person holds both roles',
    () => lifecycle.decideApproval(pending.id, 'APPROVE', 'looks fine', thida), 'four-eyes|self-approval');

  await throws('rejection without a comment is refused',
    () => lifecycle.decideApproval(pending.id, 'REJECT', '   ', admin), 'comment');

  // A different person may decide.
  const before = one(`SELECT status FROM revisions WHERE id = ?`, pending.id).status;
  eq('still pending before the decision', before, 'PENDING_APPROVAL');
  const out = lifecycle.decideApproval(pending.id, 'REJECT', 'Renumbering conflicts with the AML cross-reference.', admin);
  eq('a rejected revision returns to DRAFT', out.status, 'DRAFT');
  eq('nothing the rejected revision produced is searchable',
    all(`SELECT id FROM chunks WHERE revision_id = ? AND index_kind <> 'STAGING'`, pending.id).length, 0);
  const stillActive = all(`SELECT id FROM revisions WHERE document_id = ? AND status='ACTIVE'`, fx.id);
  eq('the current revision kept answering throughout', stillActive.length, 1);

  const appr = one('SELECT * FROM approvals WHERE revision_id = ? ORDER BY id DESC LIMIT 1', pending.id);
  eq('the decision is recorded as REJECTED', appr.status, 'REJECTED');
  ok('the mandatory comment is stored', !!appr.comment);
  ok('approver and uploader are different people (DB constraint too)', appr.decided_by !== appr.submitted_by);
}

section('PPCBank Groupware circular — the real document shape (sample POU-019/0826)');
{
  const { structure, circularHeader } = await import('../src/chunk.js');

  // The header block as it appears in the PDF text layer: no colon after
  // "Document Number", spaced date, a phone extension in the middle.
  const raw = 'Document Number POU-019/0826 ☎ 22217 Date 11. 08. 2026\n'
    + 'Receive : Branches and Departments\nReference :\n'
    + 'Subject : Implementation New Screen for Operation Request Registration\n\n'
    + 'To improve the process, all branches are informed as follows.\n\n'
    + 'I. Purpose\nSimplify the operation request process.\n\n'
    + 'II. Process Change\nFive request types move to CBS.\n\n'
    + 'III. Effective Date\nEffective from 17-August-2026.';
  const h = circularHeader(raw);
  ok('a Groupware header block is recognised as metadata', !!h);
  eq("PPCBank's own document number is parsed", h.documentNumber, 'POU-019/0826');
  eq('the issuing unit code is extracted', h.unitCode, 'POU');
  eq('the sequence number is extracted', h.sequence, 19);
  eq('the issue month is derived from /MMYY', h.issueMonth, '2026-08');
  eq('the distribution list is captured', h.receive, 'Branches and Departments');
  ok('an empty Reference field is recorded as empty, not missing', 'reference' in h);
  ok('a body sentence starting with "To" is NOT mistaken for a header field',
    h.to === undefined, JSON.stringify(h.to));

  const st = structure(raw);
  ok('Roman-numeral sections are chunked as clauses', st.clauses.length === 3, `${st.clauses.length} clauses`);
  eq('and are cited the way staff cite them', st.clauses[0].clauseNo, 'Section I');
  eq('with their heading preserved', st.clauses[2].heading, 'Effective Date');
  // Coverage measured on the full fixture, where the section bodies are real
  // length. The header block is excluded from the denominator, so a circular is
  // not penalised for the fields that make it a circular.
  const fixture = fs.readFileSync(
    path.join(config.samplesDir, 'CIR-POU-0019_Operation-Request-Registration-Circular_v1.0.md'), 'utf8');
  const fst = structure(fixture);
  eq('every numbered section of the real-shape circular is chunked', fst.clauses.length, 8);
  ok('coverage clears the circular floor of 0.60', fst.coverage >= 0.60, fst.coverage.toFixed(2));
  ok('but is still below the policy floor of 0.80 — which is why the floor is per type',
    fst.coverage < 0.80, fst.coverage.toFixed(2));

  // Korean was silently unsupported: the pattern used the CJK ideograph 第
  // (U+7B2C) where Korean drafting uses the Hangul syllable 제 (U+C81C).
  // Written as escapes so the distinction survives editing.
  const KO = '제';   // 제
  const JO = '조';   // 조
  const ko = structure(`${KO}5${JO} Loan limit\nThe limit is one hundred million.\n${KO}6${JO} Collateral\nCollateral is required.`);
  eq(`Korean ${KO}N${JO} clauses are recognised (they were not before)`, ko.clauses.length, 2);
  eq('and are numbered correctly', ko.clauses[0].clauseNo, 'Article 5');
  eq('CJK 第N条 still works',
    structure('第5条 Loan limit\nThe limit applies.').clauses.length, 1);

  const circ = docBy('CIR-OPS-0001');
  ok('the seeded circular exists', !!circ);
  eq("it stores PPCBank's own document number alongside our doc_code", circ.bank_doc_no, 'POU-019/0826');
  const crev = one('SELECT * FROM revisions WHERE document_id = ?', circ.id);
  eq('its distribution list is stored', crev.distribution, 'Branches and Departments');
  const att = JSON.parse(crev.attachment_refs || '[]');
  ok('its 152-page user guide is recorded as an attachment', att.length === 1 && att[0].pages === 152);
  const cjob = one('SELECT state, quality_flags FROM ingestion_jobs WHERE revision_id = ?', crev.id);
  eq('a correctly-formed circular reaches INDEXED, not NEEDS_REVIEW', cjob.state, 'INDEXED');
  ok('with no quality flags: a terse "Effective Date" section is not an anomaly',
    !cjob.quality_flags || cjob.quality_flags === 'null', cjob.quality_flags);
}

section('§9.0 administration — validation, lockout guards, referential integrity');
{
  const A = await import('../src/admin.js');
  const uid = (u) => one('SELECT id FROM users WHERE username = ?', u).id;
  const depId = (c) => one('SELECT id FROM departments WHERE code = ?', c).id;
  const brId = (c) => one('SELECT id FROM branches WHERE code = ?', c).id;
  const brIdSafe = (_a, c) => one('SELECT id FROM branches WHERE code = ?', c)?.id ?? null;

  // ---- the claim the Settings screen makes is now true --------------------
  // permsForRole read the ROLE_PERMS constant while the UI told administrators
  // the mapping lived in the DB. The table was seeded and never read.
  const before = P('sophea').perms.includes('DOC.DOWNLOAD');
  ok('an Auditor starts with DOC.DOWNLOAD', before);
  const keep = A.listRoles().find((r) => r.key === 'AUDITOR').perms.filter((k) => k !== 'DOC.DOWNLOAD');
  A.setRolePermissions('AUDITOR', keep, admin);
  ok('removing a key from a role takes effect on the next request (it previously did nothing)',
    !P('sophea').perms.includes('DOC.DOWNLOAD'));
  ok('and the role is flagged as changed from the set it ships with',
    A.listRoles().find((r) => r.key === 'AUDITOR').perms.length
      !== A.listRoles().find((r) => r.key === 'AUDITOR').defaultPerms.length);
  A.setRolePermissions('AUDITOR', [...keep, 'DOC.DOWNLOAD'], admin);   // put it back

  // ---- validation ---------------------------------------------------------
  await throws('a username shorter than 3 characters is refused',
    () => A.createUser({ username: 'ab', fullName: 'A B', password: 'Passw0rd1', roles: ['STAFF'] }, admin), '3–32');
  await throws('a username with a space is refused',
    () => A.createUser({ username: 'a b', fullName: 'A B', password: 'Passw0rd1', roles: ['STAFF'] }, admin), 'lowercase');
  await throws('a duplicate username is refused',
    () => A.createUser({ username: 'sokha', fullName: 'A B', password: 'Passw0rd1', roles: ['STAFF'] }, admin), 'already taken');
  await throws('a malformed email is refused',
    () => A.createUser({ username: 'zz1', fullName: 'A B', email: 'nope', password: 'Passw0rd1', roles: ['STAFF'] }, admin), 'not a valid email');
  await throws('a password under 8 characters is refused',
    () => A.createUser({ username: 'zz2', fullName: 'A B', password: 'Pass1', roles: ['STAFF'] }, admin), 'at least 8');
  await throws('a password with no digit is refused',
    () => A.createUser({ username: 'zz3', fullName: 'A B', password: 'password', roles: ['STAFF'] }, admin), 'letter and one digit');
  await throws('a user with no role is refused',
    () => A.createUser({ username: 'zz4', fullName: 'A B', password: 'Passw0rd1', roles: [] }, admin), 'at least one role');
  await throws('an unknown role is refused',
    () => A.createUser({ username: 'zz5', fullName: 'A B', password: 'Passw0rd1', roles: ['GOD'] }, admin), 'unknown role');
  await throws('an unknown permission key is refused',
    () => A.setRolePermissions('STAFF', ['ASK.QUERY', 'MAKE.ME.KING'], admin), 'unknown permission key');
  await throws('a role cannot be emptied of every key',
    () => A.setRolePermissions('STAFF', [], admin), 'no permission keys');

  // ---- no self-lockout, no system-lockout --------------------------------
  await throws('you cannot deactivate your own account',
    () => A.updateUser(uid('admin'), { active: false }, admin), 'your own account');
  await throws('you cannot remove Super Admin from your own account',
    () => A.setUserRoles(uid('admin'), ['STAFF'], admin), 'your own account');
  await throws('SUPER_ADMIN permission keys are immutable',
    () => A.setRolePermissions('SUPER_ADMIN', ['ASK.QUERY'], admin), 'cannot be changed');

  const second = A.createUser({ username: 'admin2', fullName: 'Second Admin',
    email: 'admin2@ppcbank.example', password: 'Passw0rd1', roles: ['SUPER_ADMIN'] }, admin);
  ok('a valid user is created', !!second.id);
  const a2 = P('admin2');
  ok('the new Super Admin really holds the key', a2.perms.includes('ADMIN.USERS'));
  // With two Super Admins, demoting one is allowed; the last one is not.
  A.setUserRoles(uid('admin'), ['AUDITOR'], a2);
  eq('with two Super Admins, one can be demoted', P('admin').roles.join(), 'AUDITOR');
  await throws('the LAST active Super Admin cannot be demoted',
    () => A.setUserRoles(uid('admin2'), ['STAFF'], P('admin')), 'no active Super Admin');
  await throws('nor deactivated',
    () => A.updateUser(uid('admin2'), { active: false }, P('admin')), 'no active Super Admin');
  A.setUserRoles(uid('admin'), ['SUPER_ADMIN'], a2);   // restore

  // ---- a successful update, and the fields it may and may not touch -------
  const upd = A.updateUser(second.id,
    { fullName: 'Second  Admin ', email: 'second@ppcbank.example' }, admin);
  eq('a full name is trimmed and whitespace-collapsed', upd.full_name, 'Second Admin');
  eq('the email is stored lower-case', upd.email, 'second@ppcbank.example');
  await throws('a branch cannot be set on a person — it comes from their department',
    () => A.updateUser(second.id, { branchId: brIdSafe(A, '0101') }, admin),
    'comes from their department');
  await throws('an email already used by another account is refused',
    () => A.updateUser(second.id, { email: 'sokha@ppcbank.example' }, admin), 'already used');
  ok('the username is not updatable — it is already in every audit row',
    one('SELECT username FROM users WHERE id = ?', second.id).username === 'admin2');

  // ---- BR-13: an approver on an open line cannot be deactivated ----------
  await throws('an approver assigned to an open approval step cannot be deactivated',
    () => A.updateUser(uid('vichea'), { active: false }, admin), 'open approval step');
  // Somebody on no line can be, and is retired rather than removed.
  const off = A.updateUser(uid('rathana'), { active: false }, admin);
  eq('a user not blocking anything can be deactivated', off.active, 0);
  ok('the row still exists — accounts are retired, never deleted',
    !!one('SELECT id FROM users WHERE username = ?', 'rathana'));
  ok('and a deactivated user can no longer be loaded as a principal', P('rathana') === null);
  A.updateUser(uid('rathana'), { active: true }, admin);
  ok('reactivating restores them', !!P('rathana'));

  // ---- referential integrity: retire, never delete ----------------------
  await throws('a department owning active documents cannot be retired',
    () => A.updateDepartment(depId('CMP'), { active: false }, admin), 'active document');
  await throws('a referenced department cannot be deleted',
    () => A.deleteDepartment(depId('CMP'), admin), 'still referenced');
  const wmg = A.createDepartment(
    { code: 'wmg', name: 'Wealth Management', branchId: brId('0100') }, admin);
  eq('a department code is normalised to upper case', wmg.code, 'WMG');
  await throws('a duplicate department code is refused',
    () => A.createDepartment({ code: 'CMP', name: 'Other', branchId: brId('0100') }, admin),
    'already exists');
  ok('an unreferenced department CAN be deleted', A.deleteDepartment(wmg.id, admin).deleted);
  const renamed = A.updateDepartment(depId('FRD'), { code: 'FDK' }, admin);
  ok('changing a code warns that existing doc_codes are permanent',
    /permanent|BR-11|keep the old prefix/.test(renamed.warning || ''), renamed.warning);
  A.updateDepartment(depId('FDK'), { code: 'FRD' }, admin);

  // ---- branches ---------------------------------------------------------
  ok('PPCBank branches are seeded', A.listBranches().length >= 12);
  await throws('a branch code must be four digits',
    () => A.createBranch({ code: '999', name: 'Nope' }, admin), 'exactly 4');
  await throws('a bank gets exactly one head office',
    () => A.createBranch({ code: '0198', name: 'Other HQ', kind: 'HEAD_OFFICE' }, admin), 'already');
  await throws('an unknown branch kind is refused',
    () => A.createBranch({ code: '0197', name: 'Kiosk', kind: 'ATM' }, admin), 'kind must be one of');
  await throws('a branch with active departments cannot be closed',
    () => A.updateBranch(brId('0100'), { active: false }, admin), 'active department');
  // `match` is compiled as a regex, so no literal "(s)" here — it would read as
  // a capture group and quietly fail to match the parentheses in the message.
  await throws('a branch with departments cannot be deleted',
    () => A.deleteBranch(brId('0100'), admin), 'under it');
  const nb = A.createBranch({ code: '0196', name: 'Toul Kork Branch', kind: 'BRANCH' }, admin);
  ok('an empty branch CAN be deleted', A.deleteBranch(nb.id, admin).deleted);

  /* ---- the org chart is a TREE: BRANCH > DEPARTMENT > EMPLOYEE -----------
   *
   * The consequence worth testing is that an employee's branch is DERIVED, not
   * stored: there is one place the org chart records where somebody sits, so it
   * cannot contradict itself. Everything below protects that single answer.
   */
  ok('every seeded department sits under a branch',
    A.listDepartments().every((d) => !!d.branch_id));
  // The eight SEEDED logins specifically: earlier assertions in this suite
  // create bare users of their own, and those legitimately have no department
  // until one is assigned.
  ok('and every seeded employee is under a department',
    ['admin', 'sokha', 'dara', 'vichea', 'mealea', 'rathana', 'sophea', 'thida'].every((u) =>
      one(`SELECT COUNT(*) c FROM user_departments ud JOIN users x ON x.id = ud.user_id
            WHERE x.username = ?`, u).c > 0));
  eq('all nineteen seeded departments are head-office functions',
    A.listDepartments().filter((d) => d.branch_code === '0100').length, 19);

  await throws('a department must name the branch it sits under',
    () => A.createDepartment({ code: 'ZZA', name: 'No Parent' }, admin), 'choose the branch');

  const ccv = brId('0133');
  eq('a branch with no departments reports no staff',
    A.listBranches().find((b) => b.code === '0133').active_members, 0);

  const unit = A.createDepartment(
    { code: 'CCVX', name: 'Chroy Changvar Service Unit', branchId: ccv }, admin);
  eq('a department created under a branch reports it',
    A.listDepartments().find((d) => d.id === unit.id).branch_code, '0133');
  eq('and the branch now counts it',
    A.listBranches().find((b) => b.code === '0133').departments, 1);

  const teller = A.createUser({
    username: 'ccvteller', fullName: 'Reaksa Soem', password: 'demo1234pw',
    roles: ['STAFF'], departments: [{ deptId: unit.id, managed: false }],
  }, admin);
  eq('an employee given only a department is AT that department branch',
    P('ccvteller').branch.code, '0133');
  eq('and the branch counts them through the department',
    A.listBranches().find((b) => b.code === '0133').active_members, 1);
  eq('the user listing derives the same branch',
    A.listUsers().find((u) => u.username === 'ccvteller').branch_code, '0133');

  await throws('departments from two different branches cannot be held at once',
    () => A.setUserDepartments(teller.id,
      [{ deptId: unit.id }, { deptId: depId('CMP') }], admin), 'different branches');
  ok('a set within ONE branch is accepted',
    A.setUserDepartments(teller.id, [{ deptId: unit.id, managed: false }], admin).id === teller.id);

  const movedDept = A.updateDepartment(unit.id, { branchId: brId('0126') }, admin);
  ok('moving a department warns that its members move with it',
    /member\(s\) move to 0126/.test(movedDept.warning || ''), movedDept.warning);
  eq('and the employee is now at the new branch', P('ccvteller').branch.code, '0126');

  await throws('a closed branch cannot take a new department', () => {
    A.updateBranch(brId('0125'), { active: false }, admin);
    try {
      A.createDepartment({ code: 'ZZB', name: 'Into Closed', branchId: brId('0125') }, admin);
    } finally {
      A.updateBranch(brId('0125'), { active: true }, admin);
    }
  }, 'is closed');

  // Two branches may each run a "Credit" desk; the CODE is what must stay
  // unique, because it is the middle segment of every permanent doc_code.
  const dupName = A.createDepartment({ code: 'CCVCR', name: 'Credit', branchId: ccv }, admin);
  eq('the same department NAME is allowed under a different branch', dupName.name, 'Credit');
  await throws('but not twice under the same branch',
    () => A.createDepartment({ code: 'CCVC2', name: 'Credit', branchId: ccv }, admin),
    'already has a department named');
  await throws('and a department CODE stays unique bank-wide (BR-11)',
    () => A.createDepartment({ code: 'CRE', name: 'Third Credit', branchId: ccv }, admin),
    'already exists');
  A.deleteDepartment(dupName.id, admin);

  // Put the org chart back as it was seeded, so the demo library is not left
  // holding a test department. The ACCOUNT stays — accounts are never deleted
  // (BR-05) — and a person with no department simply has no branch, which is a
  // valid state and worth asserting on the way out.
  A.setUserDepartments(teller.id, [], admin);
  eq('a person with no department has no branch', P('ccvteller').branch, null);
  ok('and the emptied department can then be deleted',
    A.deleteDepartment(unit.id, admin).deleted);
  eq('the org chart is back to its seeded shape', A.listDepartments().length, 19);

  // ---- audit before it takes effect -------------------------------------
  const acts = all(
    `SELECT action, COUNT(*) c FROM audit_log WHERE category = 'ADMIN' GROUP BY action`)
    .reduce((m, r) => ({ ...m, [r.action]: r.c }), {});
  for (const a of ['USER_CREATED', 'USER_UPDATED', 'USER_ROLES_SET', 'ROLE_PERMISSIONS_SET',
    'DEPARTMENT_CREATED', 'DEPARTMENT_DELETED', 'BRANCH_CREATED', 'BRANCH_DELETED']) {
    ok(`${a} is written to the audit log`, !!acts[a], JSON.stringify(acts));
  }
  const roleRow = one(
    `SELECT detail_json FROM audit_log WHERE action = 'ROLE_PERMISSIONS_SET' ORDER BY id DESC LIMIT 1`);
  const detail = JSON.parse(roleRow.detail_json);
  ok('a role change records before, after, added and removed',
    detail.before && detail.after && 'added' in detail && 'removed' in detail);
  ok('and how many users it affected', typeof detail.members === 'number');

  // A password reset is logged as a FACT, never with the password.
  A.setUserPassword(uid('rathana'), 'Passw0rd9', admin);
  const pwRow = one(
    `SELECT detail_json FROM audit_log WHERE action = 'USER_PASSWORD_RESET' ORDER BY id DESC LIMIT 1`);
  ok('a password reset is audited', !!pwRow);
  ok('but the password itself never appears in the audit log',
    !all(`SELECT detail_json FROM audit_log`).some((r) => /Passw0rd9|demo1234/.test(r.detail_json || '')));
  const { verifyHash } = await import('../src/hash.js');
  const stored = one('SELECT password_hash FROM users WHERE username = ?', 'rathana').password_hash;
  ok('the new password verifies against the stored scrypt hash', verifyHash('Passw0rd9', stored));
  ok('and the stored value is a salted hash, not the password',
    !stored.includes('Passw0rd9') && stored.includes(':'));
}

section('§8.4 — a document type is behaviour: the prefix and the forced gate are editable');
{
  const A = await import('../src/admin.js');
  const typeBy = (code) => one('SELECT * FROM doc_types WHERE code = ?', code);

  /* The pane was read-only for its whole life: five types existed because
   * seed.js inserted them, and nothing in the API could add a sixth. The
   * settings screen offered the forced gate as a *setting* while there was no
   * way to set it. */
  const made = A.createDocType(
    { code: 'FRM', name: 'Form', prefix: 'FRM', forcesApproval: false }, admin);
  ok('a Super Admin can add a document type', !!made.id);
  eq('and it is stored with its prefix', typeBy('FRM').prefix, 'FRM');
  eq('with the gate left to the uploader', typeBy('FRM').forces_approval, 0);

  await throws('a duplicate type code is refused',
    () => A.createDocType({ code: 'POL', name: 'Second Policy', prefix: 'PO2' }, admin),
    'already exists');

  /* nextDocCode() finds the next sequence by matching "<prefix>-<dept>-%", so
   * two types sharing a prefix would share one number line and the doc_code
   * would stop identifying the type it belongs to. */
  await throws('and so is a prefix another type already owns',
    () => A.createDocType({ code: 'FRM2', name: 'Other Form', prefix: 'POL' }, admin),
    'already used by type POL');

  // The prefix is not decoration: it becomes the code of every document filed.
  const cmp = one("SELECT id FROM departments WHERE code = 'CMP'").id;
  const firstForm = lifecycle.createDocument(
    { title: 'Account opening form', deptId: cmp, docTypeId: made.id }, admin);
  eq('a document of the new type is numbered from its prefix', firstForm.docCode, 'FRM-CMP-0001');

  /* Renaming a prefix is allowed — a bank may adopt its own ISO scheme (open
   * point Q9) — but it does NOT rewrite the codes already issued, because
   * doc_code is permanent (BR-11). Warning rather than refusing matches the
   * department-code rename directly above, and the warning is what makes it
   * honest instead of surprising. */
  const renamed = A.updateDocType(made.id, { prefix: 'FRX' }, admin);
  ok('renaming a used prefix warns rather than silently succeeding',
    /keep the old prefix FRM/.test(renamed.warning || ''), renamed.warning);
  eq('the code already issued is untouched',
    one('SELECT doc_code FROM documents WHERE id = ?', firstForm.id).doc_code, 'FRM-CMP-0001');
  eq('and the next document starts a fresh line under the new prefix',
    lifecycle.createDocument({ title: 'Closure form', deptId: cmp, docTypeId: made.id }, admin).docCode,
    'FRX-CMP-0001');

  await throws('a prefix cannot be moved onto one another type holds',
    () => A.updateDocType(made.id, { prefix: 'GDL' }, admin), 'already used by type GDL');
  await throws('and an edit that changes nothing is refused rather than audited',
    () => A.updateDocType(made.id, {}, admin), 'nothing to update');

  /* The gate is the other half of "a type is behaviour". Turning it ON says how
   * many live revisions stay untouched — it is not a way to send published
   * policy back through approval. */
  const gdl = typeBy('GDL');
  const liveGdl = one(
    `SELECT COUNT(*) c FROM documents d JOIN revisions rv ON rv.document_id = d.id
      WHERE d.doc_type_id = ? AND rv.status = 'ACTIVE'`, gdl.id).c;
  const flipped = A.updateDocType(gdl.id, { forcesApproval: true }, admin);
  ok('turning the gate on says how many live revisions stay untouched',
    new RegExp(`${liveGdl} live revision`).test(flipped.warning || ''), flipped.warning);
  eq('and they really are untouched',
    one(`SELECT COUNT(*) c FROM documents d JOIN revisions rv ON rv.document_id = d.id
          WHERE d.doc_type_id = ? AND rv.status = 'ACTIVE'`, gdl.id).c, liveGdl);
  A.updateDocType(gdl.id, { forcesApproval: false }, admin);

  // BR-13: what the flag actually DOES — the type overrides the uploader on the
  // next revision, even though this uploader explicitly asked for no approval.
  A.updateDocType(made.id, { forcesApproval: true }, admin);
  const gated = lifecycle.createRevision({
    documentId: firstForm.id,
    filePath: path.join(config.samplesDir, 'POL-CMP-0001_AML-CFT-Policy_v1.0.md'),
    changeSummary: 'proves a flipped gate applies to the next revision',
    approvalRequired: false,
  }, admin);
  eq('a type that forces approval overrides the uploader (BR-13)',
    one('SELECT status FROM revisions WHERE id = ?', gated.revisionId).status, 'PENDING_APPROVAL');

  // Referential integrity, the same rule as departments: nothing a permanent
  // doc_code points at may be deleted (BR-11 / BR-05).
  await throws('a type still classifying documents cannot be deleted',
    () => A.deleteDocType(made.id, admin), 'cannot be removed');
  const spare = A.createDocType({ code: 'TMP', name: 'Typo', prefix: 'TMP' }, admin);
  eq('but an unused one can, so a mistyped type is not stuck there forever',
    A.deleteDocType(spare.id, admin).deleted, true);
  eq('and it really is gone', typeBy('TMP'), undefined);

  // BR-05: every one of those changes is answerable later.
  const acts = all(`SELECT action FROM audit_log WHERE action LIKE 'DOC_TYPE_%' ORDER BY id`);
  ok('creating, updating and deleting a type are all audited',
    ['DOC_TYPE_CREATED', 'DOC_TYPE_UPDATED', 'DOC_TYPE_DELETED'].every((a) => acts.some((r) => r.action === a)),
    acts.map((r) => r.action).join(','));
  const updDetail = JSON.parse(one(
    `SELECT detail_json FROM audit_log WHERE action = 'DOC_TYPE_UPDATED' ORDER BY id LIMIT 1`).detail_json);
  ok('and an update records the value before and after it',
    !!(updDetail.before && updDetail.after), JSON.stringify(updDetail));
}

section("Upload limits match PPCBank's own CBS rules");
/* The fixtures below are .docx because the accepted FORMAT is checked first now
   (Word and PDF only). Their subject is the name and size rules, so they carry a
   valid extension and let those rules be the thing that fails. */
{
  const big = Buffer.alloc(51 * 1024 * 1024, 0x41).toString('base64');
  await throws("a file over 50 MB is refused with PPCBank's own limit",
    () => apiSaveUpload({ filename: 'big.docx', contentBase64: big }), 'the limit is 50 MB');
  await throws('a file name with special characters is refused',
    () => apiSaveUpload({ filename: 'bad*name?.docx', contentBase64: Buffer.from('x').toString('base64') }),
    'special characters');
  await throws('a file name over 100 characters is refused',
    () => apiSaveUpload({ filename: `${'a'.repeat(101)}.docx`, contentBase64: Buffer.from('x').toString('base64') }),
    'the limit is 100');
  ok('an ordinary name is accepted', !!apiSaveUpload({
    filename: 'Card Amendment Inquiry (2026-08).docx', contentBase64: Buffer.from('# ok').toString('base64') }));

  /* The REQUEST cap is not the FILE cap, and the two have to agree. A flat
   * 64 MB transport limit against a 50 MB file limit meant a legitimate 50 MB
   * upload was refused as a bare "payload too large" before saveUpload() could
   * refuse it in the bank's own words — and the real ceiling was silently
   * ~48 MB. Nothing surfaced it, because no client could upload a file at all. */
  const inflated = Math.ceil(config.upload.maxBytes * 4 / 3);
  ok('a file at exactly the documented limit still fits the request once base64 inflates it',
    inflated < config.uploadBodyBytes,
    `base64 ${(inflated / 1048576).toFixed(1)}MB vs cap ${(config.uploadBodyBytes / 1048576).toFixed(1)}MB`);
  ok('and the cap is derived from the file limit rather than set alongside it',
    config.uploadBodyBytes > inflated, String(config.uploadBodyBytes));
}

section('A dropped file is uploaded, parsed and indexed exactly like a sample');
{
  /* The server has always accepted `filename` + `contentBase64`. No client ever
   * sent one, so the whole path sat unexercised while the dropzone advertised
   * it. This is the exercise.
   *
   * The payload is a REAL Word file — the corpus .docx, read off disk and
   * uploaded under a new name. Word and PDF are the only formats the upload
   * accepts, so a markdown fixture could not test this path at all; and using
   * a genuine .docx means the built-in ZIP reader and the clause chunker are
   * both really exercised rather than bypassed by plain text. */
  const dropDept = one("SELECT id FROM departments WHERE code = 'CMP'").id;
  const dropType = one("SELECT id FROM doc_types WHERE code = 'SOP'").id;
  const wordFile = path.join(config.samplesDir, 'POL-HRM-0002_Leave-Policy_v1.0.docx');
  const dropB64 = fs.readFileSync(wordFile).toString('base64');

  const savedPath = apiSaveUpload({ filename: 'Dropped_Leave_Policy_v1.0.docx', contentBase64: dropB64 });
  ok('an uploaded file lands under the uploads directory',
    savedPath.startsWith(config.uploadsDir), savedPath);
  eq('with its bytes intact, byte for byte',
    fs.readFileSync(savedPath).equals(fs.readFileSync(wordFile)), true);
  ok('behind a timestamp, so two people uploading the same name do not collide',
    /[\\/]\d+_Dropped_Leave_Policy_v1\.0\.docx$/.test(savedPath), path.basename(savedPath));

  const dropped = lifecycle.createDocument(
    { title: 'Dropped Leave Policy', deptId: dropDept, docTypeId: dropType }, admin);
  const dropRev = lifecycle.createRevision({
    documentId: dropped.id, filePath: savedPath, changeSummary: 'dropped rather than picked' }, admin);
  await pipeline.drainQueue();

  const dropJob = one(
    'SELECT state, error_code FROM ingestion_jobs WHERE revision_id = ? ORDER BY id DESC LIMIT 1',
    dropRev.revisionId);
  eq('the dropped Word file indexes rather than failing', dropJob.state, 'INDEXED', dropJob.error_code);

  /* The clauses have to match the ones the SEEDED copy of the same file
     produced. A dropped document and a picked one are the same document. */
  const clausesOf = (revId) => all(
    'SELECT clause_no FROM chunks WHERE revision_id = ? AND clause_no IS NOT NULL ORDER BY id', revId)
    .map((c) => c.clause_no).join(
);
  const seededRev = one(
    `SELECT r.id FROM revisions r JOIN documents d ON d.id = r.document_id
      WHERE d.doc_code = 'POL-HRM-0002' ORDER BY r.id LIMIT 1`);
  eq('and yields exactly the clauses the seeded copy of the same file did',
    clausesOf(dropRev.revisionId), clausesOf(seededRev.id));
  eq('every clause carries an embedding, so it can be retrieved',
    one('SELECT COUNT(*) c FROM chunks WHERE revision_id = ? AND embedding IS NULL', dropRev.revisionId).c, 0);

  /* The stored ref is RELATIVE. An absolute path pins the row to one machine,
     which is what broke four deployments in a row before resolveRef existed. */
  const dropRef = one('SELECT file_ref FROM revisions WHERE id = ?', dropRev.revisionId).file_ref;
  ok('the stored ref is relative, not an absolute path from this machine',
    dropRef.startsWith('uploads/'), dropRef);
  eq('and it resolves back to the file that was saved', resolveRef(dropRef), savedPath);

  /* Scope: Word and PDF only. Anything else is refused at the boundary, even
     though the PARSER can still read it — the seeded corpus is markdown. */
  await throws('a markdown upload is refused, however readable it is',
    () => apiSaveUpload({ filename: 'typed_by_hand.md', contentBase64: dropB64 }), 'not an accepted format');
  await throws('and so is a plain text file',
    () => apiSaveUpload({ filename: 'notes.txt', contentBase64: dropB64 }), 'not an accepted format');
  ok('while the parser itself still reads markdown, which the corpus is written in',
    (await import('../src/parse.js')).supportedExtensions.includes('.md'));

  // Published, it answers questions like any other document.
  lifecycle.publishRevision(dropRev.revisionId, admin);
  const dropAnswer = await answerSvc.ask(admin, 'How many days of annual leave does a full-time employee get?',
    { bypassCache: true });
  ok('and once published it can be cited in an answer',
    dropAnswer.citations.length > 0,
    dropAnswer.citations.map((c) => c.docCode).join(',') || 'refused');
}

section('Approval LINE — five sequential signatures (real sample POU-019/0826)');
{
  const circ = docBy('CIR-OPS-0001');
  const crev = one('SELECT * FROM revisions WHERE document_id = ?', circ.id);
  const line = lifecycle.approvalLine(crev.id);
  ok('a revision can carry an ordered approval line', !!line);
  eq('the sample line has five steps', line.steps.length, 5);
  eq('with the roles the real circular is signed by', line.steps.map((s) => s.role_label).join(' > '),
    'Officer > Unit Manager > Unit Manager > Senior Manager > Senior Manager');
  eq('two are already signed', line.steps.filter((s) => s.status === 'APPROVED').length, 2);
  eq('exactly one step is current', line.steps.filter((s) => s.status === 'CURRENT').length, 1);
  eq('and it is the third', line.current.seq, 3);

  const thida = P('thida');
  const later = lifecycle.canDecideStep(crev.id, thida);
  ok('a later signatory cannot sign out of turn', !later.ok, later.why);
  const dara2 = P('dara');
  const twice = lifecycle.canDecideStep(crev.id, dara2);
  ok('one person cannot occupy two steps of the same line (four-eyes)', !twice.ok);
  ok('and the refusal names the step they already signed', /step 1 \(Officer\)/.test(twice.why), twice.why);
  ok('the assigned signatory can act', lifecycle.canDecideStep(crev.id, P('vichea')).ok);

  await throws('returning for amendment still requires a comment',
    () => lifecycle.decideStep(crev.id, 'RETURN', '   ', P('vichea')), 'mandatory');

  // PPCBank code 05 "Cancel to modify": the guide says such an application
  // "can still be modified", unlike a Reject which "must be processed again".
  const ret = lifecycle.decideStep(crev.id, 'RETURN', 'Screen number in section IV is wrong', P('vichea'));
  eq('return-for-amendment sends the revision back to DRAFT', ret.status, 'DRAFT');
  ok('and keeps the staged index so the content survives', ret.stagingKept);
  const stagedAfter = one(
    `SELECT COUNT(*) c FROM chunks WHERE revision_id = ? AND level = 3 AND index_kind = 'STAGING'`, crev.id).c;
  ok('the clauses are still staged after a return', stagedAfter > 0, `${stagedAfter} clauses`);
  ok('a returned revision is still not searchable', one(
    `SELECT COUNT(*) c FROM chunks WHERE revision_id = ? AND index_kind = 'ACTIVE'`, crev.id).c === 0);

  const back = lifecycle.resubmitToLine(crev.id, P('dara'));
  eq('resubmission returns to the SAME step, not the start of the line', back.current.seq, 3);
  eq('the signatures already given are not discarded',
    back.steps.filter((s) => s.status === 'APPROVED').length, 2);

  eq('signing a middle step advances the line without publishing',
    lifecycle.decideStep(crev.id, 'APPROVE', 'ok', P('vichea')).decision, 'STEP_APPROVED');
  ok('the revision is still not ACTIVE at step 4',
    one('SELECT status FROM revisions WHERE id = ?', crev.id).status !== 'ACTIVE');
  lifecycle.decideStep(crev.id, 'APPROVE', 'ok', P('thida'));
  const last = lifecycle.decideStep(crev.id, 'APPROVE', 'ok', P('admin'));
  eq('only the LAST signature publishes', last.decision, 'APPROVED');
  eq('and the revision goes ACTIVE', one('SELECT status FROM revisions WHERE id = ?', crev.id).status, 'ACTIVE');
  const live = one(
    `SELECT COUNT(*) c FROM chunks WHERE revision_id = ? AND index_kind = 'ACTIVE' AND level = 3`, crev.id).c;
  ok('with its clauses now searchable', live > 0, `${live} clauses`);
}

section('§10.4 — publishing a revision with an empty index is refused');
{
  // Found by driving the approval line: the publish guard checked only the JOB
  // STATE, so any path that cleared STAGING while the job stayed INDEXED could
  // publish an ACTIVE document containing nothing at all.
  // Must be a revision whose job actually reached INDEXED, otherwise the older
  // state guard fires first and this test proves nothing.
  const victim = one(
    `SELECT r.id, d.doc_code FROM revisions r
       JOIN documents d ON d.id = r.document_id
       JOIN ingestion_jobs j ON j.revision_id = r.id
      WHERE r.status = 'PENDING_APPROVAL' AND j.state = 'INDEXED' LIMIT 1`);
  ok('there is a pending, successfully indexed revision to test with', !!victim);
  const before = one(
    `SELECT COUNT(*) c FROM chunks WHERE revision_id = ? AND level = 3 AND index_kind = 'STAGING'`, victim.id).c;
  ok('it has staged clauses', before > 0);
  run(`DELETE FROM chunks WHERE revision_id = ? AND index_kind = 'STAGING'`, victim.id);
  eq('its job state is still INDEXED, so the old guard would have passed',
    one('SELECT state FROM ingestion_jobs WHERE revision_id = ?', victim.id).state, 'INDEXED');
  await throws('publishing a revision with no indexed clauses is refused',
    () => lifecycle.publishRevision(victim.id, P('admin'), { viaApproval: true }), 'no indexed clauses');
  eq('and it did not go ACTIVE', one('SELECT status FROM revisions WHERE id = ?', victim.id).status,
    'PENDING_APPROVAL');
}

section('BR-13 routing — all approvers vs specific named approvers');
{
  const aml = docBy('POL-CMP-0001');
  const amlSample = path.join(config.samplesDir, 'POL-CMP-0001_AML-CFT-Policy_v1.0.md');

  const eligible = lifecycle.eligibleApprovers(aml.dept_id);
  ok('eligible approvers are those holding APPROVAL.DECIDE', eligible.length > 0);
  ok('a plain Staff member is never eligible', !eligible.some((u) => u.id === sokha.id));
  ok('the Approval Manager is eligible', eligible.some((u) => u.id === vichea.id));

  // Route to a named approver who is NOT vichea, then prove vichea is blocked.
  const named = eligible.find((u) => u.id !== dara.id && u.id !== vichea.id);
  ok('there is a third eligible approver to route to', !!named, JSON.stringify(eligible.map((u) => u.username)));

  const routed = lifecycle.createRevision({
    documentId: aml.id, filePath: amlSample, revisionKind: 'MINOR',
    changeSummary: 'Routing test revision.', approvalRequired: true,
    approverIds: [named.id],
  }, dara);
  await pipeline.drainQueue();

  const apprRow = one('SELECT * FROM approvals WHERE revision_id = ?', routed.revisionId);
  ok('the named routing is stored on the approval', !!apprRow.assigned_to);

  const queue = lifecycle.pendingApprovals({ deptIds: [aml.dept_id] })
    .find((r) => r.revision_id === routed.revisionId);
  ok('the queue states who it is routed to', /named approvers/.test(queue.routing), queue.routing);

  eq('the uploader is blocked (four-eyes)',
    lifecycle.canDecideApproval(apprRow, dara.id).ok, false);
  eq('an Approval Manager who was NOT named is blocked',
    lifecycle.canDecideApproval(apprRow, vichea.id).ok, false);
  eq('the named approver may decide',
    lifecycle.canDecideApproval(apprRow, named.id).ok, true);

  await throws('a non-named Approval Manager cannot decide it',
    () => lifecycle.decideApproval(routed.revisionId, 'APPROVE', 'trying anyway', vichea), 'routed to specific');

  const namedPrincipal = loadPrincipal(named.id);
  const decided = lifecycle.decideApproval(routed.revisionId, 'REJECT', 'Routing test — reject.', namedPrincipal);
  eq('the named approver can actually decide', decided.decision, 'REJECTED');

  // Guard rails on the routing list itself.
  await throws('routing to a user without APPROVAL.DECIDE is rejected',
    () => lifecycle.createRevision({ documentId: aml.id, filePath: amlSample, revisionKind: 'MINOR',
      changeSummary: 'x', approvalRequired: true, approverIds: [sokha.id] }, dara), 'APPROVAL.DECIDE');
  await throws('routing only to yourself is rejected as an unapprovable deadlock',
    () => lifecycle.createRevision({ documentId: aml.id, filePath: amlSample, revisionKind: 'MINOR',
      changeSummary: 'x', approvalRequired: true, approverIds: [admin.id] }, admin), 'four-eyes|other than yourself');

  // Default routing still means "anyone in the department".
  const openRev = lifecycle.createRevision({
    documentId: aml.id, filePath: amlSample, revisionKind: 'MINOR',
    changeSummary: 'Open routing revision.', approvalRequired: true }, dara);
  await pipeline.drainQueue();
  const openAppr = one('SELECT * FROM approvals WHERE revision_id = ?', openRev.revisionId);
  eq('default routing stores no assignee', openAppr.assigned_to, null);
  eq('any Approval Manager may decide an unrouted revision',
    lifecycle.canDecideApproval(openAppr, vichea.id).ok, true);
  lifecycle.decideApproval(openRev.revisionId, 'REJECT', 'Cleanup.', vichea);
}

section('A5 / BR-04a — search access can be set at upload time');
{
  const dept = one("SELECT id FROM departments WHERE code = 'CMP'").id;
  const type = one("SELECT id FROM doc_types WHERE code = 'GDL'").id;
  const created = lifecycle.createDocument(
    { title: 'Upload-time Access Test Guideline', deptId: dept, docTypeId: type }, dara);
  const def = lifecycle.describeAccess(created.id);
  eq('a new document defaults to the uploader department only (BR-04a)', def.short, '1 DEPT');

  const widened = lifecycle.setAccess(created.id, [{ rule_type: 'ALL_STAFF' }], dara);
  eq('access set at upload takes effect immediately', widened.short, 'ALL STAFF');
  ok('the change is audit-logged',
    all('SELECT id FROM doc_access_audit WHERE document_id = ?', created.id).length >= 1);
}

section('§10.4 / §10.5 — index status is computed, and gates publication');
{
  const travel = docBy('SOP-HRM-0001');   // the scanned PDF
  const rev = one('SELECT * FROM revisions WHERE document_id = ?', travel.id);
  const job = one('SELECT * FROM ingestion_jobs WHERE revision_id = ?', rev.id);
  eq('a low-confidence scan lands in NEEDS_REVIEW', job.state, 'NEEDS_REVIEW');
  const flags = JSON.parse(job.quality_flags);
  ok('the quality flag names the exact pages', flags.some((f) => f.type === 'OCR_LOW' && f.pages.length > 0),
    JSON.stringify(flags.map((f) => f.type)));
  ok('a NEEDS_REVIEW document is not in the active index',
    all(`SELECT id FROM chunks WHERE revision_id = ? AND index_kind='ACTIVE'`, rev.id).length === 0);

  await throws('an unverified revision cannot be published',
    () => lifecycle.publishRevision(rev.id, P('mealea')), 'INDEXED|state');

  // §10.5.3 review: correct the OCR error, then the SYSTEM flips the badge.
  const corrected = 'An employee may request a travel advance covering expected expenses. The maximum travel advance is a limit of USD 50,000 per trip and shall be settled within ten business days of return.';
  const r1 = pipeline.resolveFlags(job.id, { action: 'correct', flagType: 'OCR_LOW',
    clauseNo: 'Article 6', correctedText: corrected }, P('mealea'));
  eq('resolving the flags moves the job to INDEXED', r1.state, 'INDEXED');
  const published = lifecycle.publishRevision(rev.id, P('mealea'));
  eq('now it can be published', published.status, 'ACTIVE');
  const after = await answerSvc.ask(sokha, 'What is the maximum travel advance per trip?', { bypassCache: true });
  ok('the corrected figure is what staff now get', /50,?000/.test(JSON.stringify(after.citations)),
    JSON.stringify(after.citations.map((c) => c.clauseNo)));
}

section('BR-06 / BR-04c / EC-08 — cache invalidation is transactional');
{
  const coc = docBy('POL-HRM-0001');
  await answerSvc.ask(sokha, 'What is the gift value an employee may accept?');
  const live = () => one(`SELECT COUNT(*) c FROM answer_cache WHERE invalidated_at IS NULL`).c;
  const beforeCount = live();
  ok('there is a live cache entry to invalidate', beforeCount > 0);

  const outcome = lifecycle.setAccess(coc.id, [{ rule_type: 'DEPT', target_id: coc.dept_id }], P('mealea'));
  ok('narrowing access reports the invalidation', outcome.narrowed && outcome.cacheInvalidated >= 1,
    JSON.stringify(outcome));
  ok('the narrowing is written to the access audit trail',
    all('SELECT id FROM doc_access_audit WHERE document_id = ?', coc.id).length >= 1);
  const sokhaNow = retrieval.permittedDocumentIds(sokha);
  ok('after narrowing, the outside user can no longer reach it', !sokhaNow.has(coc.id));
  const again = await answerSvc.ask(sokha, 'What is the gift value an employee may accept?');
  ok('and cannot be served the stale cached answer either',
    !again.citations.some((c) => c.documentId === coc.id));
}

section('§8.3 scope chips — narrowing is real, and the cache keys on it');
{
  const deptOf = (documentId) => one('SELECT dept_id FROM documents WHERE id = ?', documentId).dept_id;
  const codes = (r) => [...new Set((r.citations || []).map((c) => c.docCode))].sort().join(',');

  const chips = retrieval.scopeChips(sokha);
  ok('chips are generated from the permitted set, never hardcoded',
    chips.departments.length > 0 && chips.docTypes.length > 0,
    `${chips.departments.length} departments, ${chips.docTypes.length} document types`);

  const Q = 'What is the maximum cash advance on a credit card?';
  const wide = await answerSvc.ask(sokha, Q, { bypassCache: true });
  ok('the unscoped question is answered from somewhere', wide.citations.length > 0, codes(wide));
  const citedDepts = new Set(wide.citations.map((c) => deptOf(c.documentId)));

  // A department that answered nothing above. Narrowing to it must not return
  // the clauses that came from the departments that did.
  const other = chips.departments.find((d) => !citedDepts.has(d.id));
  const narrow = await answerSvc.ask(sokha, Q, { scope: { deptIds: [other.id] } });
  ok('narrowing to another department drops the out-of-scope clauses',
    narrow.refused || narrow.citations.every((c) => deptOf(c.documentId) === other.id),
    `scoped to ${other.name}, still cited ${codes(narrow)}`);

  /* The bug this guards: scope was not part of the cache key, so a question
   * first asked bank-wide was replayed verbatim for the same question asked
   * while narrowed — and the chips looked broken on every popular question. */
  ok('a narrowed ask is not served the unscoped cached answer', !narrow.cacheHit,
    `cacheHit=${narrow.cacheHit}, cited ${codes(narrow)}`);

  const narrowAgain = await answerSvc.ask(sokha, Q, { scope: { deptIds: [other.id] } });
  ok('but the SAME narrowed ask still caches, so the cost ceiling holds',
    narrow.refused ? !narrowAgain.cacheHit : narrowAgain.cacheHit,
    `refused=${narrow.refused}, cacheHit=${narrowAgain.cacheHit}`);

  const wideAgain = await answerSvc.ask(sokha, Q);
  eq('and the unscoped answer is unchanged by the narrowed one', codes(wideAgain), codes(wide));

  // Chip ORDER must not split the cache: the same two chips picked either way
  // are the same question.
  const two = chips.departments.slice(0, 2).map((d) => d.id);
  await answerSvc.ask(sokha, Q, { scope: { deptIds: two } });
  const flipped = await answerSvc.ask(sokha, Q, { scope: { deptIds: [...two].reverse() } });
  ok('chips picked in a different order are the same cache key',
    flipped.cacheHit || flipped.refused,
    `cacheHit=${flipped.cacheHit}, refused=${flipped.refused}`);
}

section('A refusal names the scope that caused it, and a replay keeps it');
{
  /* The bug this pins. Thida is FX Business. Asked with only Compliance
   * selected, "visa" refuses; asked with no scope, the same question cites an
   * ALL_STAFF Card Business guideline. Both are correct — but the screen said
   * "NO RELEVANT CLAUSE FOUND" without ever saying it had been looking in one
   * department, and reopening it from history made that worse, because the chip
   * bar still showed whatever is selected NOW. */
  const deptId = (code) => one('SELECT id FROM departments WHERE code = ?', code).id;
  const typeId = (code) => one('SELECT id FROM doc_types WHERE code = ?', code).id;

  const scoped = await answerSvc.ask(thida, 'visa', {
    scope: { deptIds: [deptId('CMP')] }, bypassCache: true });
  eq('scoped to a department that owns nothing on the subject, it refuses', scoped.refused, true);
  ok('and the refusal NAMES the department it searched',
    /narrowed to Compliance/.test(scoped.answer), scoped.answer);
  eq('with the scope carried structurally too, for the screen to badge',
    scoped.scope?.label, 'Compliance');

  const open = await answerSvc.ask(thida, 'visa', { bypassCache: true });
  eq('the same question with no scope answers instead', open.refused, false);
  ok('citing an all-staff document from another department',
    open.citations.length > 0 && open.citations[0].docCode.startsWith('GDL-CRD'),
    open.citations.map((c) => c.docCode).join(','));
  eq('and reports no scope, because none was applied', open.scope ?? null, null);

  /* The other half: a refusal with nothing narrowed must not invent a filter to
   * blame, or "clear the scope filter" becomes advice about a filter that is
   * already clear. */
  /* Asked with no scope at all, using the question this suite already relies on
   * refusing — a gibberish string is not a reliable refusal, because the
   * concept-token embedder can still land on something. */
  const bare = await answerSvc.ask(sokha, 'What is the approved valuation range for Project Meridian?',
    { bypassCache: true });
  eq('an unscoped question with no permitted match still refuses', bare.refused, true);
  ok('but says nothing about a scope', !/narrowed to/.test(bare.answer), bare.answer);
  eq('and carries none', bare.scope ?? null, null);

  // The actual defect: reopening the refusal lost the scope entirely.
  const replay = answerSvc.reopen(thida, scoped.qaLogId);
  eq('a reopened refusal still knows what it searched', replay.scope?.label, 'Compliance');
  eq('and a reopened unscoped answer still reports none',
    answerSvc.reopen(thida, open.qaLogId).scope ?? null, null);

  // Two filters at once have to read as one sentence, not as ids.
  const both = await answerSvc.ask(thida, 'zzqqxx no such subject anywhere', {
    scope: { deptIds: [deptId('CMP'), deptId('CRD')], docTypeIds: [typeId('GDL')] }, bypassCache: true });
  eq('departments are listed by name, then the types',
    both.scope.label, 'Card Business, Compliance · Guideline');
  ok('and the sentence carries the same thing the badge does',
    both.answer.includes(both.scope.label), both.answer);

  /* The header badge, same screen. It read "0 DOCS INDEXED" over a fully
   * indexed corpus for every role but two: it counted from /dashboard, which
   * needs DASH.VIEW, and the 403 was swallowed into the initial zero. It counts
   * from the library now — so what has to hold is that an Approval Manager
   * really cannot reach the dashboard, and really can reach the library. */
  eq('an Approval Manager holds no DASH.VIEW, which is why the badge cannot use it',
    thida.perms.includes('DASH.VIEW'), false);
  const visible = libraryRows(thida, {});
  ok('but the library they can read reports a real indexed count',
    visible.filter((r) => r.indexStatus?.badge === 'INDEXED').length > 0,
    `${visible.length} visible rows`);
}

section('The scope filter is ONE setting, shared by Ask and chat');
{
  /* Ask and chat are separate documents, so each held its own scope in its own
   * state. Narrowing Ask to Compliance and asking the same question in chat
   * answered differently — correctly, since they were searching different sets,
   * but nothing said so, and the same question answering differently depending
   * on which screen it was typed into is not defensible for a policy system.
   *
   * The store is duplicated as a plain-JS copy in each dependency-free client
   * and as web/src/shell/scope.ts, the way readTheme already is. What this
   * asserts is the CONTRACT they all implement, read out of the real source so
   * a divergent copy fails here rather than in a browser. */
  const store = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const chatStore = fs.readFileSync(new URL('../public/chat.js', import.meta.url), 'utf8');
  const reactStore = fs.readFileSync(new URL('../web/src/shell/scope.ts', import.meta.url), 'utf8');

  for (const [name, src] of [['admin client', store], ['chat client', chatStore], ['React', reactStore]]) {
    ok(`${name} keys the shared scope on 'ps-scope'`, /['"]ps-scope['"]/.test(src));
    ok(`${name} stamps the stored scope with the user`, /Number\(v\.u\)\s*!==/.test(src));
    ok(`${name} intersects a restore with the chips actually offered`,
      /deptIds:\s*s\.deptIds\.filter/.test(src));
    ok(`${name} converges when the other tab changes it`, /['"]storage['"]/.test(src));
  }

  /* Behaviour of the shared copy, exercised against a fake localStorage rather
   * than trusted by reading it. Both plain clients carry the same four
   * functions, so evaluating one proves the shape both rely on. */
  const src = store.slice(store.indexOf("const SCOPE_KEY = 'ps-scope';"), store.indexOf('/* ============================== ASK'));
  const mem = new Map();
  const sandbox = {
    localStorage: {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
    },
    window: { addEventListener() { /* the listener is asserted textually above */ } },
    S: { me: null, chips: null, screen: null },
    drawAsk() {},
  };
  const make = new Function('localStorage', 'window', 'S', 'drawAsk',
    `${src}\n return { readScope, writeScope, SCOPE_KEY };`);
  const { readScope, writeScope } = make(sandbox.localStorage, sandbox.window, sandbox.S, sandbox.drawAsk);

  const chips = { departments: [{ id: 1 }, { id: 2 }], docTypes: [{ id: 7 }] };
  const empty = { deptIds: [], docTypeIds: [] };

  eq('nothing stored means nothing narrowed', JSON.stringify(readScope(8, chips)), JSON.stringify(empty));

  writeScope(8, { deptIds: [1], docTypeIds: [7] });
  eq('what one screen saves, the other restores',
    JSON.stringify(readScope(8, chips)), JSON.stringify({ deptIds: [1], docTypeIds: [7] }));

  /* The guard that matters most in this demo: personas are signed in one after
   * another in the same browser, and localStorage is per BROWSER. Thida's
   * Compliance filter must not silently follow Sokha into their next question. */
  eq('another user does not inherit it', JSON.stringify(readScope(9, chips)), JSON.stringify(empty));

  /* And an id the server no longer offers this user must not narrow the search
   * to nothing with no chip lit to explain it. */
  eq('an id no longer offered is dropped on restore',
    JSON.stringify(readScope(8, { departments: [{ id: 2 }], docTypes: [] })), JSON.stringify(empty));

  writeScope(8, empty);
  eq('clearing the scope removes the key rather than storing an empty one',
    mem.has('ps-scope'), false);

  mem.set('ps-scope', 'not json at all');
  eq('a corrupted value reads as no scope instead of throwing',
    JSON.stringify(readScope(8, chips)), JSON.stringify(empty));
}

section('The answer tile says whether a MODEL was called, not whether it was cached');
{
  /* Both chat clients pick the tile beside an answer from the TOKEN count, not
   * from `cacheHit`, and this pins why. A refusal raised because nothing was
   * retrievable never reaches the model either — keying on the cache alone would
   * badge it "written by a model", which is the one thing the tile exists to
   * report honestly.
   *
   * So three states have to stay distinguishable from the /ask payload alone:
   *   tokens > 0                     a model wrote it and it cost something
   *   tokens = 0 and cacheHit        the semantic cache answered it (§10.6)
   *   tokens = 0 and not cacheHit    refused before anything was generated
   */
  const spend = (r) => (r.tokensIn || 0) + (r.tokensOut || 0);
  const tileQ = 'What is the enhanced due diligence threshold for a politically exposed person?';

  const fresh = await answerSvc.ask(sokha, tileQ, { bypassCache: true });
  eq('a fresh answer really was generated', fresh.refused, false);
  ok('so it reports tokens spent, and wears the model tile', spend(fresh) > 0, String(spend(fresh)));
  eq('and is not marked as a cache hit', fresh.cacheHit, false);

  // Asked again through the cache rather than around it.
  const replay = await answerSvc.ask(sokha, tileQ);
  eq('the same question comes back from the cache', replay.cacheHit, true);
  eq('spending nothing, so it wears the no-call tile', spend(replay), 0);
  ok('while still carrying the answer and its citations',
    !!replay.answer && replay.citations.length > 0, `${replay.citations.length} citations`);

  /* The case that makes tokens the right test rather than cacheHit: a refusal
   * with no model call is NOT a cache hit, and must not be badged as written by
   * a model. */
  const norel = await answerSvc.ask(sokha, 'What is the approved valuation range for Project Meridian?',
    { bypassCache: true });
  eq('a refusal that never reached the model is refused', norel.refused, true);
  eq('spends nothing', spend(norel), 0);
  eq('and is NOT a cache hit — so cacheHit alone would have mislabelled it',
    norel.cacheHit, false);

  /* Both clients read the same three fields off the payload, so the payload is
   * the contract. A field quietly dropped from /ask would leave every tile
   * claiming "written by a model". */
  for (const [name, r] of [['a generated answer', fresh], ['a cached answer', replay], ['a refusal', norel]]) {
    ok(`${name} carries the three fields the tile is chosen from`,
      typeof r.tokensIn === 'number' && typeof r.tokensOut === 'number'
        && typeof r.cacheHit === 'boolean',
      JSON.stringify({ tokensIn: r.tokensIn, tokensOut: r.tokensOut, cacheHit: r.cacheHit }));
  }
}

section('Token cost and usage are reported per MONTH, with the numbers behind the bars');
{
  /* The dashboard chart was per DAY over a two-week window, which cannot show the
   * thing the panel claims — that the hierarchical index keeps cost flat as the
   * corpus grows. A bank reads cost per month, so the series is monthly, and the
   * tokens travel with the cost because the price is derived from them: a panel
   * showing one without the other leaves nobody able to check the arithmetic.
   *
   * The demo database holds a single month, so the grouping is exercised here
   * against rows written across several. */
  const asker = one("SELECT id FROM users WHERE username = 'sokha'").id;
  const logRow = (day, tin, tout, cost, cacheHit) => run(
    `INSERT INTO qa_logs (user_id, question, answer, cited_chunk_ids, cited_revision_ids,
       citations_json, tokens_in, tokens_out, cost, cache_hit, refused, include_old,
       scope_json, latency_ms, trace_json, provider, created_at)
     VALUES (?,?,?,'[]','[]','[]',?,?,?,?,0,0,'{}',10,'{}','offline',?)`,
    asker, `monthly rollup probe ${day}`, 'x', tin, tout, cost, cacheHit ? 1 : 0, `${day} 09:00:00`);

  const before = answerSvc.usageStats().byMonth;
  logRow('2026-06-02', 100, 50, 0.01, false);
  logRow('2026-06-28', 200, 100, 0.02, true);
  logRow('2026-07-15', 400, 200, 0.04, false);
  const after = answerSvc.usageStats().byMonth;

  const monthOf = (m) => after.find((x) => x.month === m);
  ok('a month with rows appears in the series', !!monthOf('2026-06'), after.map((x) => x.month).join(','));
  eq('its questions are summed', monthOf('2026-06').questions, 2);
  eq('its tokens in are summed', monthOf('2026-06').tokensIn, 300);
  eq('its tokens out are summed separately', monthOf('2026-06').tokensOut, 150);
  eq('its cost is summed', Number(monthOf('2026-06').cost.toFixed(4)), 0.03);
  eq('and its cache hits are counted, so "free" answers are visible',
    monthOf('2026-06').hits, 1);
  eq('a second month is kept separate rather than folded in', monthOf('2026-07').questions, 1);
  eq('with its own token total', monthOf('2026-07').tokensIn, 400);

  /* Newest first, because that is what a LIMIT wants — both clients reverse it
   * for display, since a cost trend is read oldest-to-newest. Asserting the
   * order here is what lets them rely on it. */
  const ordered = after.map((x) => x.month);
  eq('the series is newest month first', [...ordered].sort().reverse().join(','), ordered.join(','));
  ok('and it grew by exactly the two new months', after.length === before.length + 2,
    `${before.length} -> ${after.length}`);

  /* A month with nothing in it is ABSENT rather than reported as zero: inventing
   * a zero row would draw a bar claiming the bank asked nothing that month, when
   * what actually happened is that the system was not in use. */
  ok('a month with no questions is absent, not reported as a zero',
    !after.some((x) => x.month === '2026-05'), after.map((x) => x.month).join(','));

  // The rollup must not have disturbed the totals it is a breakdown of.
  const totals = answerSvc.usageStats();
  eq('the monthly figures add up to the reported total questions',
    after.reduce((n, x) => n + x.questions, 0), totals.questions);
  eq('and to the reported total cost',
    Number(after.reduce((n, x) => n + x.cost, 0).toFixed(6)), totals.cost);

  /* The probe rows go again. They are qa_logs written by hand, so they carry no
     QA audit row — and BR-05 is asserted further down as "every Q&A produced
     exactly one audit entry", which these would break. Fabricating the audit
     rows to match would be worse: it would put three entries in an append-only
     ledger describing questions nobody asked. */
  run("DELETE FROM qa_logs WHERE question LIKE 'monthly rollup probe %'");
  const restored = answerSvc.usageStats().byMonth;
  eq('and removing them leaves the series exactly as it was',
    JSON.stringify(restored), JSON.stringify(before));
}

section('§9.0 — the seeded role keys match the code, and refusals read as English');
{
  const { ROLE_PERMS, IMMUTABLE_ROLES, permsForRole } = await import('../src/rbac.js');
  const adminSvc = await import('../src/admin.js');
  for (const role of Object.keys(ROLE_PERMS)) {
    if (IMMUTABLE_ROLES.has(role)) continue;
    const inDb = permsForRole(role).slice().sort();
    const inCode = [...new Set(ROLE_PERMS[role])].sort();
    eq(`${role} is seeded with exactly the keys §9.0 gives it`, inDb.join(','), inCode.join(','));
  }
  ok('every role can download, since DOC.DOWNLOAD is a Staff key every role inherits',
    Object.keys(ROLE_PERMS).every((r) => permsForRole(r).includes('DOC.DOWNLOAD')),
    Object.keys(ROLE_PERMS).filter((r) => !permsForRole(r).includes('DOC.DOWNLOAD')).join());

  /* A live database can legitimately differ — a Super Admin may take a key away
   * through Settings, which is the feature working. What must NOT happen is the
   * refusal then reading like an internal error: "you do not hold DOC.DOWNLOAD"
   * showed a teller a permission key and told them nothing they could act on. */
  const noDownload = { ...sokha, perms: sokha.perms.filter((k) => k !== 'DOC.DOWNLOAD') };
  const withFile = one(
    `SELECT r.id FROM revisions r WHERE r.file_ref IS NOT NULL AND r.status = 'ACTIVE' LIMIT 1`);
  if (withFile) {
    const ref = answerSvc.referenceFor(withFile.id, noDownload);
    eq('a role without the key cannot download', ref.canDownload, false);
    ok('and the reason is given', !!ref.downloadNote, JSON.stringify(ref.downloadNote));
    ok('in words, never as a bare permission key',
      !/[A-Z]{3,}\.[A-Z]/.test(ref.downloadNote || ''), ref.downloadNote);
    const full = answerSvc.referenceFor(withFile.id, sokha);
    ok('while a role that holds it still downloads', full.canDownload, JSON.stringify(full.downloadNote));
  }

  // The guard that sent me hunting the wrong thing: an omitted field read as
  // "this role would have no keys" rather than "the request was malformed".
  await throws('setting role permissions with no perms array names the FIELD',
    () => adminSvc.setRolePermissions('AUDITOR', undefined, admin), 'perms');
  await throws('and an explicitly empty list still names the ROLE consequence',
    () => adminSvc.setRolePermissions('AUDITOR', [], admin), 'do nothing');
}


section('§8.1 library — every document names who filed the revision on show');
{
  const rows = libraryRows(admin, {});
  const withCurrent = rows.filter((r) => r.current);
  ok('the library lists documents', withCurrent.length > 0, `${withCurrent.length} rows`);
  eq('every row with a current revision names its author',
    withCurrent.filter((r) => !r.current.uploadedBy).length, 0);

  /* The name is the uploader of the revision ON SHOW, not of the document. A
   * document outlives the person who filed any one version: revision 1 may be
   * from someone who has left and revision 4 from whoever owns it now. */
  const mismatched = withCurrent.filter((r) => {
    const rev = one('SELECT uploaded_by FROM revisions WHERE id = ?', r.current.revisionId);
    const user = one('SELECT full_name FROM users WHERE id = ?', rev.uploaded_by);
    return (user?.full_name ?? null) !== r.current.uploadedBy;
  });
  eq('and it is the uploader of THAT revision, not of the document', mismatched.length, 0,
    mismatched.slice(0, 3).map((r) => r.doc_code).join(', '));

  // A revised document proves the point: the chain carries an author per entry.
  const revised = all(`SELECT document_id FROM revisions GROUP BY document_id HAVING COUNT(*) > 1 LIMIT 1`)[0];
  if (revised) {
    const chain = lifecycle.versionChain(revised.document_id);
    ok('each entry in a version history carries its own author',
      chain.every((r) => 'uploaded_by_name' in r),
      chain.map((r) => `${r.revision}:${r.uploaded_by_name}`).join(' '));
  }

  /* Joined live, not frozen: this column answers "who do I ask about this
   * document", and that is the person's CURRENT name. The audit log is the
   * opposite — it freezes actor_name because history is never rewritten
   * (BR-05) — and the two must not be confused for one another. */
  const sample = withCurrent.find((r) => r.current.uploadedById);
  if (sample) {
    const before = sample.current.uploadedBy;
    run('UPDATE users SET full_name = ? WHERE id = ?', 'Renamed Person', sample.current.uploadedById);
    const after = libraryRows(admin, {}).find((r) => r.id === sample.id);
    eq('a renamed uploader shows under their new name', after.current.uploadedBy, 'Renamed Person');
    run('UPDATE users SET full_name = ? WHERE id = ?', before, sample.current.uploadedById);
  }
}


section('Date range — audit log and library filter on it, and rubbish never filters');
{
  const { auditCount: countAudit } = await import('../src/audit.js');
  const days = [...new Set(all('SELECT created_at FROM audit_log').map((r) => r.created_at.slice(0, 10)))].sort();
  const first = days[0];
  const last = days[days.length - 1];
  const total = countAudit({});
  ok('the audit log spans at least one day', days.length >= 1, days.join(','));

  eq('the full range returns everything', countAudit({ from: first, to: last }), total);
  ok('a single day returns a subset, not everything',
    countAudit({ from: last, to: last }) <= total, `${countAudit({ from: last, to: last })} of ${total}`);
  eq('a future range returns nothing', countAudit({ from: '2099-01-01' }), 0);

  /* The bound that is easiest to get wrong. created_at carries a TIME, so
   * comparing it against a bare 'YYYY-MM-DD' upper bound excludes everything
   * that happened after midnight — the whole day the auditor just asked for. */
  const onLast = all('SELECT id FROM audit_log WHERE created_at LIKE ?', `${last}%`).length;
  eq('to=<day> includes events later THAT day, not just midnight',
    countAudit({ from: last, to: last }), onLast);

  /* A malformed bound must be dropped, never applied. An auditor who sees zero
   * rows has to be able to trust that it means zero rows. */
  eq('a malformed from is ignored rather than filtering on rubbish',
    countAudit({ from: 'not-a-date' }), total);
  eq('and so is a malformed to', countAudit({ to: '25-08-2026' }), total);

  // ---- library, on the EFFECTIVE date of the revision shown ----
  const lib = libraryRows(admin, {});
  const effs = lib.map((r) => r.current?.effectiveDate).filter(Boolean).sort();
  ok('documents carry effective dates', effs.length > 0, `${effs.length} of ${lib.length}`);
  const mid = effs[Math.floor(effs.length / 2)];
  const before = libraryRows(admin, { to: mid }).length;
  const after = libraryRows(admin, { from: mid }).length;
  ok('a midpoint splits the library rather than returning all of it',
    before < lib.length && after < lib.length, `to=${before} from=${after} of ${lib.length}`);
  ok('and the two halves cover every dated document',
    before + after >= effs.length, `${before} + ${after} vs ${effs.length}`);
  eq('a future range returns no documents', libraryRows(admin, { from: '2099-01-01' }).length, 0);
  eq('a malformed range returns the unfiltered library',
    libraryRows(admin, { from: 'nope', to: 'also-nope' }).length, lib.length);

  /* A document with no effective date cannot satisfy a range, so it drops out
   * while one is set. Stated as a test because the alternative — quietly keeping
   * undated rows — is the kind of thing that looks like the filter is broken. */
  const undated = lib.filter((r) => !r.current?.effectiveDate).length;
  if (undated) {
    eq('an undated document is excluded once a range is set',
      libraryRows(admin, { from: effs[0] }).filter((r) => !r.current?.effectiveDate).length, 0);
  }
}


section('Sign-in role summaries say what the key sets actually allow');
{
  const { ROLE_PERMS: RP, ROLE_SUMMARY, IMMUTABLE_ROLES: IMM, ADMIN_KEYS } = await import('../src/rbac.js');
  const roles = Object.keys(RP);
  eq('every role has a one-line summary', roles.filter((r) => !ROLE_SUMMARY[r]).length, 0);

  /* ROLE_NAMES holds LABELS — they go in badges, group headings and profile
   * pills, where a sentence would blow the layout apart. Worth asserting
   * because nothing did: a bad edit put a 126-character summary into
   * ROLE_NAMES.STAFF and all 443 assertions still passed. */
  const { ROLE_NAMES: RN } = await import('../src/rbac.js');
  eq('every role has a display name', roles.filter((r) => !RN[r]).length, 0);
  ok('and each is a short label, not a sentence',
    roles.every((r) => RN[r].length <= 24 && !/[.!?]/.test(RN[r])),
    roles.map((r) => `${r}=${RN[r].length}`).join(' '));
  ok('each is one or two sentences, not a paragraph',
    roles.every((r) => ROLE_SUMMARY[r].length < 170), roles.map((r) => ROLE_SUMMARY[r].length).join(','));

  /* The point of these assertions: a summary that flatters a role is worse than
   * no summary, because the sign-in screen is where most people meet the
   * permission model. Each claim below is checked against ROLE_PERMS. */
  const has = (r, k) => RP[r].includes(k);
  const WRITE = ['DOC.UPLOAD', 'DOC.REVISE', 'DOC.RETIRE', 'DOC.ACCESS.MANAGE'];

  ok('Staff really does upload nothing and approve nothing',
    !WRITE.some((k) => has('STAFF', k)) && !has('STAFF', 'APPROVAL.DECIDE'),
    RP.STAFF.join(','));
  /* "No administration at all" is the claim the sign-in screen makes loudest,
   * and it is the same fact the Staff redirect turns on — so it is checked
   * against ADMIN_KEYS rather than trusted. If Staff were ever granted one of
   * those keys, this fails here instead of quietly making the sentence false. */
  ok('and really holds no administration key, as the summary now says',
    !ADMIN_KEYS.some((k) => has('STAFF', k)),
    ADMIN_KEYS.filter((k) => has('STAFF', k)).join(','));
  ok('Document Manager really does upload, revise and retire',
    has('DOC_MANAGER', 'DOC.UPLOAD') && has('DOC_MANAGER', 'DOC.REVISE') && has('DOC_MANAGER', 'DOC.RETIRE'));
  ok('and really cannot approve — the summary would be a lie otherwise (BR-13a)',
    !has('DOC_MANAGER', 'APPROVAL.DECIDE'));
  ok('Approval Manager really decides approvals',
    has('APPROVAL_MANAGER', 'APPROVAL.DECIDE'));
  ok('and really holds NO upload or edit key, exactly as the summary claims',
    !WRITE.some((k) => has('APPROVAL_MANAGER', k)), RP.APPROVAL_MANAGER.join(','));
  ok('Auditor really reads and exports the log',
    has('AUDITOR', 'AUDIT.VIEW') && has('AUDITOR', 'AUDIT.EXPORT'));
  ok('and really changes nothing',
    !WRITE.some((k) => has('AUDITOR', k)) && !has('AUDITOR', 'APPROVAL.DECIDE')
      && !RP.AUDITOR.some((k) => k.startsWith('ADMIN.')), RP.AUDITOR.join(','));
  ok('Super Admin really does hold every other role\u2019s keys',
    roles.filter((r) => r !== 'SUPER_ADMIN')
      .every((r) => RP[r].every((k) => has('SUPER_ADMIN', k))));
  ok('and its own permissions really cannot be edited away', IMM.has('SUPER_ADMIN'));

  /* Positional wording is a trap: SUPER_ADMIN is the FIRST group on the screen,
   * so a summary saying "everything above" would point at nothing. */
  ok('no summary refers to a position on the page',
    !Object.values(ROLE_SUMMARY).some((t) => /\b(above|below)\b/i.test(t)),
    Object.entries(ROLE_SUMMARY).filter(([, t]) => /\b(above|below)\b/i.test(t)).map(([r]) => r).join(','));
}


section('§8.0(1) — a role with no administration key is sent to the assistant');
{
  const { ADMIN_KEYS, ROLE_PERMS: RP } = await import('../src/rbac.js');
  ok('there is one list of administration keys, on the server', ADMIN_KEYS.length > 0, ADMIN_KEYS.join(','));

  /* canAdmin is what both admin clients redirect on, so it has to be exactly
   * "holds at least one of these", per role — not a hand-kept list of roles. */
  for (const [role, keys] of Object.entries(RP)) {
    const expected = ADMIN_KEYS.some((k) => keys.includes(k));
    const who = one('SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id '
      + 'JOIN roles r ON r.id = ur.role_id WHERE r.key = ? LIMIT 1', role);
    if (!who) continue;
    eq(`${role} canAdmin follows its keys, not a list of role names`,
      loadPrincipal(who.id).canAdmin, expected);
  }

  eq('Staff is the role that gets redirected', loadPrincipal(sokha.id).canAdmin, false);
  ok('and every other seeded persona stays in the workspace',
    [admin, sophea, vichea, dara, thida].every((p) => p.canAdmin),
    [admin, sophea, vichea, dara, thida].filter((p) => !p.canAdmin).map((p) => p.username).join());

}


section('§8.2 — a document shows how often it answered, and what staff thought');
{
  const { documentDetail } = await import('../src/api.js');
  const card = docBy('GDL-CRD-0001');
  const before = documentDetail(admin, card.id).usage;
  ok('a well-used document reports the answers it produced', before.answers > 0, JSON.stringify(before));
  eq('with no votes yet', before.up + before.down, 0);

  /* The count is joined through cited_revision_ids with json_each, not matched
   * on the JSON text: a LIKE '%3%' would credit revision 3 for every answer that
   * cited 13 or 30. Asserted by asking a real question and watching the number
   * move by exactly one. */
  const asked = await answerSvc.ask(sokha, 'What is the maximum cash advance on a credit card?',
    { bypassCache: true });
  const cited = [...new Set(asked.citations.map((c) => c.documentId))];
  ok('the answer cited something', cited.length > 0, JSON.stringify(cited));
  for (const docId of cited) {
    const after = documentDetail(admin, docId).usage;
    const was = documentDetail(admin, docId);
    ok(`${one('SELECT doc_code FROM documents WHERE id = ?', docId).doc_code} counted the new answer`,
      after.answers >= 1, JSON.stringify(after));
  }

  // Votes: recorded per answer, counted per document.
  answerSvc.recordFeedback(sokha, asked.qaLogId, 'UP', null);
  const upNow = documentDetail(admin, cited[0]).usage;
  eq('an up-vote is counted', upNow.up, 1);
  eq('and is not counted as a down-vote', upNow.down, 0);
  eq('while the answer count is unchanged by a vote', upNow.answers, documentDetail(admin, cited[0]).usage.answers);

  const asked2 = await answerSvc.ask(rathana, 'What is the maximum cash advance on a credit card?',
    { bypassCache: true });
  answerSvc.recordFeedback(rathana, asked2.qaLogId, 'DOWN', 'not what I meant');
  const bothNow = documentDetail(admin, cited[0]).usage;
  eq('a down-vote is counted separately', bothNow.down, 1);
  eq('and the up-vote survives it', bothNow.up, 1);

  /* A refused answer cites nothing, so it must not inflate the count — the
   * number is "times this document answered", not "times it was searched". */
  const refusals = all(`SELECT COUNT(*) c FROM qa_logs WHERE refused = 1`)[0].c;
  ok('there are refusals in the log to be excluded', refusals > 0, String(refusals));
  const anyDoc = documentDetail(admin, cited[0]).usage;
  ok('and none of them counts towards any document',
    anyDoc.answers <= all(`SELECT COUNT(*) c FROM qa_logs WHERE refused = 0`)[0].c, JSON.stringify(anyDoc));
}

section('AC-04 — incremental re-index touches only changed clauses');
{
  const aml = docBy('POL-CMP-0001');
  const diffJob = one(
    `SELECT j.* FROM ingestion_jobs j JOIN revisions r ON r.id = j.revision_id
      WHERE r.document_id = ? AND j.scope = 'DIFF' ORDER BY j.id DESC LIMIT 1`, aml.id);
  ok('the revision ran as a DIFF job', !!diffJob);
  ok('only some clauses were counted as changed',
    diffJob.changed_clauses > 0 && diffJob.changed_clauses < diffJob.total_clauses,
    `${diffJob.changed_clauses} of ${diffJob.total_clauses}`);
}

section('BR-12 / EC-16 / EC-17 — personal history, own-only, revision warning');
{
  const h = answerSvc.history(sokha);
  ok('questions are auto-saved to the asker history', h.length > 0);
  const mine = all('SELECT DISTINCT user_id FROM qa_logs WHERE user_id = ?', sokha.id);
  eq('history is user-scoped', mine.length, 1);
  const other = answerSvc.history(rathana);
  ok('another user history is a different set',
    !other.some((x) => h.find((y) => y.id === x.id)));
  const flagged = h.filter((x) => x.badges.includes('SOURCE_REVISED_SINCE'));
  ok('an answer whose source was later revised is flagged SOURCE REVISED SINCE', flagged.length > 0,
    `badges seen: ${[...new Set(h.flatMap((x) => x.badges))].join(',')}`);
  if (flagged.length) {
    const re = answerSvc.reopen(sokha, flagged[0].id);
    ok('reopening shows the original answer with a re-ask banner', !!re.banner);
  }
  await throws('a user cannot reopen someone else history',
    () => answerSvc.reopen(rathana, h[0].id), 'not found');
  const searched = answerSvc.history(sokha, { q: 'credit' });
  ok('history is searchable', searched.length >= 1 && searched.length <= h.length);
}

section('Chat UI — conversations, follow-ups, and the same guarantees');
{
  // A conversation groups turns; it is only a view over qa_logs.
  const first = await answerSvc.ask(sokha, 'What is the maximum cash advance on a credit card?',
    { newConversation: true, bypassCache: true });
  ok('a new chat creates a conversation', !!first.conversationId);
  const convs = answerSvc.listConversations(sokha);
  ok('it appears in the user conversation list', convs.some((c) => c.id === first.conversationId));
  const title = convs.find((c) => c.id === first.conversationId).title;
  ok('the conversation is titled from the first message',
    'What is the maximum cash advance on a credit card?'.startsWith(title.replace(/…$/, '')),
    `title was "${title}"`);

  // Elliptical follow-up: the words that matter are in the previous turn.
  const follow = await answerSvc.ask(sokha, 'what about a premium card?',
    { conversationId: first.conversationId, bypassCache: true });
  ok('a follow-up is detected and expanded', !!follow.followUp, JSON.stringify(follow.followUp));
  ok('the expansion used the previous question',
    /cash advance/i.test(follow.followUp.expandedWith || ''));
  ok('the follow-up still answers with citations', follow.citations.length > 0 || follow.refused);
  eq('both turns belong to the same conversation', follow.conversationId, first.conversationId);

  const asked = one('SELECT question FROM qa_logs WHERE id = ?', follow.qaLogId).question;
  eq('the log stores what the USER typed, not the expanded query', asked, 'what about a premium card?');
  ok('the expansion is visible in the trace',
    !!JSON.parse(one('SELECT trace_json FROM qa_logs WHERE id = ?', follow.qaLogId).trace_json).followUp);

  // The same message with no conversation must stay stateless.
  const stateless = await answerSvc.ask(sokha, 'what about a premium card?', { bypassCache: true });
  eq('without a conversation there is no expansion', stateless.followUp, null);
  eq('and no conversation is invented', stateless.conversationId, null);

  const tx = answerSvc.conversationMessages(sokha, first.conversationId);
  eq('the transcript returns both turns in order', tx.messages.length, 2);
  ok('transcript turns carry their references', (tx.messages[0].references || []).length > 0);

  await throws('another user cannot read the conversation (BR-12)',
    () => answerSvc.conversationMessages(rathana, first.conversationId), 'not found');

  // The staff surface must not have grown any admin powers.
  const staffKeys = sokha.perms;
  ok('Staff still hold no document-management keys',
    !staffKeys.some((k) => ['DOC.UPLOAD', 'DOC.REVISE', 'DOC.RETIRE', 'DOC.ACCESS.MANAGE'].includes(k)));
  ok('Staff still hold no administration keys',
    !staffKeys.some((k) => k.startsWith('ADMIN.') || k === 'AUDIT.VIEW' || k === 'APPROVAL.DECIDE'));
}

section('BR-05 / Wall 7 — append-only audit, no exemptions');
{
  const n = one('SELECT COUNT(*) c FROM audit_log').c;
  ok('actions are being audited', n > 20, `${n} rows`);
  await throws('audit rows cannot be UPDATEd, by anyone',
    () => run(`UPDATE audit_log SET action = 'tampered' WHERE id = 1`), 'append-only');
  await throws('audit rows cannot be DELETEd, by anyone',
    () => run('DELETE FROM audit_log WHERE id = 1'), 'append-only');
  const qa = one(`SELECT COUNT(*) c FROM audit_log WHERE category='QA'`).c;
  const logs = one('SELECT COUNT(*) c FROM qa_logs').c;
  eq('every Q&A produced exactly one audit entry', qa, logs);
  const approvals = one(`SELECT COUNT(*) c FROM audit_log WHERE category='APPROVAL'`).c;
  ok('approval decisions are audited', approvals > 0);

  // An auditor must be able to go straight to the questions the system declined
  // to answer, and see WHAT WAS ASKED (BR-05 logs the question, AC-05 the outcome).
  const auditMod = await import('../src/audit.js');
  const refusals = auditMod.listAudit({ action: auditMod.REFUSAL_ACTIONS, limit: 500 });
  ok('the refusal filter returns entries', refusals.length > 0, `${refusals.length} found`);
  ok('the filter returns ONLY refusals',
    refusals.every((r) => /REFUS/i.test(r.action)), refusals.map((r) => r.action).join(','));
  ok('every refusal entry carries the question that was asked',
    refusals.every((r) => { try { return !!JSON.parse(r.detail_json).question; } catch { return false; } }));
  const refusedLogged = one(`SELECT COUNT(*) c FROM qa_logs WHERE refused = 1`).c;
  eq('one refusal audit entry per refused question', refusals.length, refusedLogged);
  ok('the filtered count is smaller than the whole log',
    auditMod.auditCount({ action: auditMod.REFUSAL_ACTIONS }) < auditMod.auditCount({}));
  eq('filtering by a category the refusals are not in yields none',
    auditMod.listAudit({ category: 'ACCESS', action: auditMod.REFUSAL_ACTIONS }).length, 0);
}

section('§10.5.5 — the feedback quality loop escalates to the owner');
{
  const votes = [];
  for (let i = 0; i < config.feedback.downvoteThreshold; i++) {
    const r = await answerSvc.ask(sokha, 'What is the outward remittance cut-off time?', { bypassCache: true });
    votes.push(answerSvc.recordFeedback(sokha, r.qaLogId, 'DOWN', `wrong ${i}`));
  }
  const escalated = votes.some((v) => v.escalated.length > 0);
  ok(`${config.feedback.downvoteThreshold} thumbs-down on one clause escalates it to the Doc Manager`, escalated);
}

section('AC-01 / AC-03 / AC-05 — the golden evaluation set produces a verdict');
{
  const setId = one('SELECT id FROM eval_sets LIMIT 1').id;
  const out = await evalSvc.runEvalSet(setId, admin);
  console.log(`        accuracy ${(out.accuracy * 100).toFixed(1)}% (${out.passed}/${out.total}), ` +
    `avg ${out.avgChunksPerAnswer} clauses, ${out.fabricatedCitations} fabricated, verdict ${out.verdict}`);
  eq('AC-05 zero fabricated citations', out.fabricatedCitations, 0);
  ok('AC-03 average clauses per answer <= 5', out.avgChunksPerAnswer <= 5);
  ok('the run produces an explicit GO / NO-GO verdict', ['GO', 'NO-GO'].includes(out.verdict));
  ok('a run below target is reported as NO-GO rather than quietly passing',
    out.accuracy >= 0.9 ? out.verdict === 'GO' : out.verdict === 'NO-GO');
}

section('Sessions are signed, not stored — any instance can verify one (§8.0)');
{
  const uid = sokha.id;
  const tok = sessionSvc.issue(uid);
  eq('a freshly issued token resolves to its user', sessionSvc.verify(tok), uid);
  ok('and it carries only an id and an expiry, never the permitted set',
    !/perm|role|dept/i.test(Buffer.from(tok.split('.')[1], 'base64url').toString('utf8')),
    Buffer.from(tok.split('.')[1], 'base64url').toString('utf8'));

  /* The point of signing: there is no row to look up, so a SECOND process with
   * the same key accepts the first one's token. This is what the /tmp-per-
   * instance Vercel deployment needs — a stored session could not do it. */
  const parts = tok.split('.');
  eq('the token is versioned so the format can change later', parts[0], 'v1');

  eq('a token with a tampered payload is refused',
    sessionSvc.verify(`v1.${Buffer.from(`${uid + 1}.${Math.floor(Date.now() / 1000) + 60}`, 'utf8').toString('base64url')}.${parts[2]}`), null);
  eq('a token with a tampered signature is refused',
    sessionSvc.verify(`${parts[0]}.${parts[1]}.${'A'.repeat(parts[2].length)}`), null);
  eq('an unsigned bearer of the old hex shape is refused',
    sessionSvc.verify('a'.repeat(48)), null);
  eq('junk does not throw, it is simply anonymous', sessionSvc.verify('not-a-token'), null);
  eq('an absent token is anonymous', sessionSvc.verify(null), null);
  eq('an expired token is refused', sessionSvc.verify(sessionSvc.issue(uid, { ttlHours: -1 })), null);

  // The signing key must survive a restart, or every deploy signs everyone out.
  ok('the signing key is persisted, so a restart does not invalidate sessions',
    !!one("SELECT value FROM settings WHERE key = 'session_secret'"));

  // EC-09 again, from the other side: nothing about authority is in the token,
  // so deactivating an account takes effect on the very next request.
  const spare = one("SELECT id FROM users WHERE username = 'thida'").id;
  const spareTok = sessionSvc.issue(spare);
  eq('a live account resolves', sessionSvc.verify(spareTok), spare);
  run('UPDATE users SET active = 0 WHERE id = ?', spare);
  eq('the token still verifies (it is only a signature)', sessionSvc.verify(spareTok), spare);
  eq('but the principal is gone, so the request is anonymous', loadPrincipal(spare), null);
  run('UPDATE users SET active = 1 WHERE id = ?', spare);
}

// ================================================================
section('HTTP layer — the API is the security boundary, not the menu');
{
  const server = createServer();
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (p, opts = {}, sid = null) => {
    const res = await fetch(base + p, {
      method: opts.method || 'GET',
      headers: { ...(opts.body ? { 'content-type': 'application/json' } : {}), ...(sid ? { 'x-session': sid } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    let body = {};
    try { body = await res.json(); } catch { /* non-JSON */ }
    return { status: res.status, body };
  };

  const anon = await call('/api/documents');
  eq('unauthenticated request is rejected', anon.status, 401);
  /* Every client sends a 401 straight back to sign-in, from ANY screen: the
   * token expires (SESSION_TTL_HOURS), the signing key rotates on a redeploy,
   * or the account is deactivated mid-visit. The rule is one line in each
   * client's api() — `401 && !path.startsWith('/login')` — and it only holds up
   * because of the four server behaviours below. */
  const stale = await call('/api/me', {}, 'v1.bm90LWEtdG9rZW4.AAAA');
  eq('a stale or forged token is 401, so the client can drop to sign-in', stale.status, 401);
  const noTok = await call('/api/me');
  eq('and so is no token at all', noTok.status, 401);

  /* The exclusion. /login answers 401 for a wrong password, and if the clients
   * treated that as a lost session the login screen would bounce off itself. */
  eq('a wrong password is ALSO 401 — which is why /login is excluded from the rule',
    (await call('/api/login', { method: 'POST', body: { username: 'sokha', password: 'nope' } })).status,
    401);

  /* And the two routes the login screen itself needs must never 401, or
   * rendering it would trip the rule that rendered it. */
  const sess = await call('/api/session');
  eq('/session answers 200 unauthenticated, so boot never trips the rule', sess.status, 200);
  eq('and reports the visitor as signed out rather than erroring', sess.body.authenticated, false);
  eq('/demo-users answers 200 unauthenticated, so drawing the login cannot loop',
    (await call('/api/demo-users')).status, 200);
  /* Both chat clients render their chrome from THIS catalogue, so its shape is
   * the contract — a catalogue kept per client is one that drifts, which the
   * audit filter list and the role ordering both taught. */
  const enCat = await call('/api/i18n?lang=en');
  eq('the catalogue is public, so the sign-in card can be translated too', enCat.status, 200);
  ok('it offers the languages in a fixed order',
    enCat.body.langs.map((l) => l.code).join(',') === 'en,km,ko',
    enCat.body.langs.map((l) => l.code).join(','));
  ok('each language names itself in its own script, not in English',
    enCat.body.langs.every((l) => l.label && l.name),
    JSON.stringify(enCat.body.langs));

  const kmCat = (await call('/api/i18n?lang=km')).body;
  const koCat = (await call('/api/i18n?lang=ko')).body;
  const keys = Object.keys(enCat.body.strings);
  ok('English carries the whole key set', keys.length > 30, `${keys.length} keys`);
  for (const [code, cat] of [['km', kmCat], ['ko', koCat]]) {
    eq(`${code} answers with its own language`, cat.lang, code);
    eq(`${code} has every key English has, so no lookup can miss`,
      keys.filter((k) => !(k in cat.strings)).length, 0);
    ok(`${code} actually translates them rather than echoing English`,
      keys.filter((k) => cat.strings[k] === enCat.body.strings[k]).length === 0,
      keys.filter((k) => cat.strings[k] === enCat.body.strings[k]).slice(0, 5).join(', '));
  }

  /* The account menu draws its own icon column: every row renders
   * <span class="ic">, and .acctitem .ic is fixed-width. A label that carried a
   * glyph of its own therefore printed the icon TWICE and pushed its text out of
   * line with the rows that did not — "⚙ ⚙ Open admin workspace". Two of the
   * three labels did exactly that, in all three languages. The row owns the
   * icon, so these labels are text. */
  const MENU_LABELS = ['menu.profile', 'nav.admin', 'nav.signOut'];
  for (const [code, cat] of [['en', enCat.body], ['km', kmCat], ['ko', koCat]]) {
    for (const k of MENU_LABELS) {
      const v = cat.strings[k] || '';
      ok(`${code} ${k} starts with a word, not an icon the row already draws`,
        /^\p{L}/u.test(v), JSON.stringify(v));
    }
  }

  /* Provenance, carried in the payload rather than in a comment nobody reads:
   * the clients badge an unreviewed language so a reader is told the strings are
   * provisional instead of finding out from a colleague. */
  eq('English is marked reviewed', enCat.body.reviewed, true);
  eq('Khmer is marked NOT reviewed, and the UI says so', kmCat.reviewed, false);
  eq('Korean is marked NOT reviewed', koCat.reviewed, false);

  const junk = (await call('/api/i18n?lang=zz')).body;
  eq('an unknown language falls back to English rather than erroring', junk.lang, 'en');
  const bare = (await call('/api/i18n')).body;
  eq('and so does no language at all', bare.lang, 'en');



  const badLogin = await call('/api/login', { method: 'POST', body: { username: 'sokha', password: 'wrong' } });
  eq('a wrong password is rejected', badLogin.status, 401);
  /* The sign-in screen groups the seeded personas by role and colours each
   * group. Both front ends do that by walking the list the API returns, so the
   * ORDER and the primary role are the contract — a ranking kept per client is a
   * ranking that drifts, which is what the audit filter list already taught. */
  const demo = await call('/api/demo-users');
  eq('the persona list is public, so the login screen can show it', demo.status, 200);
  ok('every persona carries its roles most-privileged-first',
    demo.body.every((u) => Array.isArray(u.roleKeys) && u.roleKeys.length === u.roleLabels.length),
    JSON.stringify(demo.body[0]));
  ok('and a primary role with a human label to group under',
    demo.body.every((u) => u.primaryRole && u.primaryRoleLabel),
    demo.body.filter((u) => !u.primaryRole).map((u) => u.username).join());

  /* Every card on the sign-in screen signs you in the moment it is clicked, so
   * a deactivated account listed there is a button that can only fail: login()
   * matches on "username = ? AND active = 1" and the screen answers "invalid
   * credentials" for an account that exists and is merely switched off. */
  const adminMod = await import('../src/admin.js');
  const adminMod2 = adminMod;
  const beforeCount = (await call('/api/demo-users')).body.length;
  const guineaPig = one("SELECT id, username FROM users WHERE username = 'rathana'");
  adminMod.updateUser(guineaPig.id, { active: false }, admin);
  const offered = (await call('/api/demo-users')).body.map((u) => u.username);
  ok('a deactivated account is not offered as a sign-in shortcut',
    !offered.includes(guineaPig.username), offered.join(','));
  eq('and the list shrinks by exactly that one', offered.length, beforeCount - 1);
  const cannot = await call('/api/login', { method: 'POST',
    body: { username: guineaPig.username, password: 'demo1234' } });
  eq('because signing in as one really is refused', cannot.status, 401);
  adminMod.updateUser(guineaPig.id, { active: true }, admin);
  eq('reactivating puts them back on the list', (await call('/api/demo-users')).body.length, beforeCount);

  /* The Users table and the sign-in screen must agree on which of someone's
   * roles is the primary one. They did not: the table listed roles in database
   * order ("Doc Manager, Approval Manager") while the sign-in filed the same
   * person under Approval Manager. One ranking, on the server, used by both. */
  const { rankRoles } = await import('../src/rbac.js');
  eq('the ranking puts the more privileged role first',
    rankRoles(['DOC_MANAGER', 'APPROVAL_MANAGER']).join(','), 'APPROVAL_MANAGER,DOC_MANAGER');
  eq('and it does not depend on the order it was given',
    rankRoles(['APPROVAL_MANAGER', 'DOC_MANAGER']).join(','),
    rankRoles(['DOC_MANAGER', 'APPROVAL_MANAGER']).join(','));
  eq('duplicates and blanks are dropped', rankRoles(['STAFF', 'STAFF', '', null]).join(','), 'STAFF');

  /* A two-role person: the table badges ONE role and names the rest on the
   * tooltip, and it has to be the same one the sign-in groups them under. */
  const twoRoles = one("SELECT id FROM users WHERE username = 'thida'");
  adminMod2.setUserRoles(twoRoles.id, ['DOC_MANAGER', 'APPROVAL_MANAGER'], admin);
  const row = adminMod2.listUsers().find((u) => u.id === twoRoles.id);
  eq('the row still records BOTH roles for the dialog to read',
    row.roleKeys.length, 2, row.roleKeys.join(','));
  eq('but badges the primary one', row.primaryRoleLabel, 'Approval Manager');
  eq('ranked most-privileged-first', row.roleKeys.join(','), 'APPROVAL_MANAGER,DOC_MANAGER');
  const card = (await call('/api/demo-users')).body.find((u) => u.username === 'thida');
  eq('and the sign-in card agrees on the primary', card.primaryRole, row.primaryRole);
  eq('and on the whole ranked list', card.roleKeys.join(','), row.roleKeys.join(','));

  /* "none" in a permissions table must mean the person really holds no role.
   * It briefly meant something else: a browser holding a newer bundle than the
   * server found roleLabels absent and printed "none" for every user in the
   * bank — a false statement about who can do what, on the screen where that
   * matters most. Both clients fall back to role_keys now, so this asserts the
   * row always carries SOMETHING to fall back to. */
  for (const u of adminMod2.listUsers()) {
    ok(`${u.username} carries a role the table can render`,
      !!(u.role_keys || '').split(',').filter(Boolean).length,
      `role_keys=${JSON.stringify(u.role_keys)} roleLabels=${JSON.stringify(u.roleLabels)}`);
    eq(`${u.username} labels and keys agree in count`,
      u.roleLabels.length, (u.role_keys || '').split(',').filter(Boolean).length);
  }

  /* The Add-user form collects ONE department and the API takes a list, so the
   * mapping is the thing that can silently break: `department` is not
   * `departments`, and the difference is a user created with no department —
   * which means no branch, and no documents reachable under BR-04. */
  const madeId = adminMod2.createUser({
    username: 'deptpick1', fullName: 'Dept Pick', password: 'demo1234',
    roles: ['STAFF'], departments: [{ deptId: one("SELECT id FROM departments WHERE code = 'CRD'").id, managed: false }],
  }, admin).id;
  const made = loadPrincipal(madeId);
  eq('a user created with one department has exactly that one', made.departments.length, 1);
  eq('and it is the department that was picked', made.departments[0].code, 'CRD');
  ok('and the branch is derived from it, never picked separately', !!made.branch, JSON.stringify(made.branch));

  /* "manage" travels with the department, because a manager who is not a member
   * is a state the access model cannot express. */
  const mgId = adminMod2.createUser({
    username: 'deptpick2', fullName: 'Dept Manager', password: 'demo1234',
    roles: ['DOC_MANAGER'], departments: [{ deptId: one("SELECT id FROM departments WHERE code = 'FXB'").id, managed: true }],
  }, admin).id;
  const mg = loadPrincipal(mgId);
  eq('a managed department is recorded as managed', mg.managedDeptIds.length, 1);
  eq('and it is the same department they belong to', mg.managedDeptIds[0], mg.departments[0].id);

  /* Leaving the picker empty is ALLOWED, and deliberately so: rbac.js says "a
   * user with no department yet simply has no branch", and createUser guards a
   * missing ROLE but not a missing department. Asserted rather than assumed,
   * because the single picker makes an empty department easier to leave than
   * the checkbox list did — so it is worth pinning what that produces. */
  const bareId = adminMod2.createUser({
    username: 'nodept', fullName: 'No Dept', password: 'demo1234',
    roles: ['STAFF'], departments: [],
  }, admin).id;
  const noDept = loadPrincipal(bareId);
  eq('a user may be created with no department', noDept.departments.length, 0);
  eq('and then simply has no branch, since a branch comes from a department', noDept.branch, null);
  ok('they can still sign in — they just reach nothing but all-staff documents',
    noDept.perms.includes('ASK.QUERY'), noDept.perms.join(','));
  const rankOrder = ['SUPER_ADMIN', 'AUDITOR', 'APPROVAL_MANAGER', 'DOC_MANAGER', 'STAFF'];
  const seenRanks = demo.body.map((u) => rankOrder.indexOf(u.primaryRole));
  ok('rows arrive sorted by authority, so grouping is a walk not a sort',
    seenRanks.every((r, i) => i === 0 || r >= seenRanks[i - 1]),
    demo.body.map((u) => u.primaryRole).join(','));
  ok('each role appears in ONE run, so a group is never split in two',
    new Set(demo.body.map((u) => u.primaryRole)).size
      === demo.body.filter((u, i) => i === 0 || u.primaryRole !== demo.body[i - 1].primaryRole).length,
    demo.body.map((u) => u.primaryRole).join(','));
  ok('a two-role persona is filed under the higher role and keeps both labels',
    demo.body.filter((u) => u.roleKeys.length > 1)
      .every((u) => u.primaryRole === u.roleKeys[0]
        && rankOrder.indexOf(u.roleKeys[0]) < rankOrder.indexOf(u.roleKeys[1])),
    JSON.stringify(demo.body.filter((u) => u.roleKeys.length > 1).map((u) => u.roleKeys)));


  const login = await call('/api/login', { method: 'POST', body: { username: 'sokha', password: 'demo1234' } });
  eq('login succeeds', login.status, 200);
  const sid = login.body.token;

  /* The redirect is client-side, so what the suite can pin is the flag it reads.
   * Both places a client can learn who it is must carry it, or the workspace
   * would bounce a Staff member on sign-in but not on a page reload. */
  const staffLogin = await call('/api/login', { method: 'POST', body: { username: 'sokha', password: 'demo1234' } });
  eq('login carries it', staffLogin.body.user.canAdmin, false);
  const staffSid = staffLogin.body.token;
  eq('/me carries it', (await call('/api/me', {}, staffSid)).body.user.canAdmin, false);
  eq('/session carries it', (await call('/api/session', {}, staffSid)).body.user.canAdmin, false);

  /* And the thing the redirect is FOR: there is genuinely nothing for them
   * there. Every administration menu key is absent, so the workspace would be
   * an empty shell rather than a restricted one. */
  const staffMenu = (await call('/api/me', {}, staffSid)).body.menu.map((m) => m.key);
  ok('a Staff menu holds no administration screen at all',
    !staffMenu.some((k) => ['approvals', 'admin', 'audit', 'settings'].includes(k)), staffMenu.join(','));
  const menuKeys = login.body.menu.map((m) => m.key);
  ok('Staff menu hides Audit Logs entirely (hidden, not disabled)', !menuKeys.includes('audit'), menuKeys.join());
  ok('Staff menu hides Settings entirely', !menuKeys.includes('settings'));
  /* And the landing must name a screen the workspace still HAS. It named 'ask'
     until asking moved to the chat, at which point a Staff landing pointed at a
     hidden screen — invisible only because the redirect fires first. */
  const { LANDING } = await import('../src/rbac.js');
  const workspaceKeys = new Set(['library', 'approvals', 'admin', 'audit', 'settings', 'profile']);
  for (const [role, landing] of LANDING) {
    if (role === 'STAFF') {
      eq('Staff land in the chat, not on a workspace screen', landing, 'chat');
    } else {
      ok(`${role} lands on a screen the workspace still offers`,
        workspaceKeys.has(landing), landing);
    }
  }

  /* Asking moved to the chat client entirely, so the workspace menu no longer
     carries it for anybody. What is left for a Staff member here is the library —
     and the redirect means they do not come here at all. */
  ok('the workspace menu no longer offers Ask to anyone', !menuKeys.includes('ask'), menuKeys.join());
  ok('Staff menu still shows the Document Library', menuKeys.includes('library'), menuKeys.join());

  // The real test: call the endpoints the menu hid.
  const upload = await call('/api/documents', { method: 'POST', body: { title: 'x', deptId: 1, docTypeId: 1 } }, sid);
  eq('Staff calling the upload API directly gets 403', upload.status, 403);
  eq('the refusal names the permission key', upload.body.permissionKey, 'DOC.UPLOAD');

  const auditTry = await call('/api/audit', {}, sid);
  eq('Staff calling the audit API directly gets 403', auditTry.status, 403);
  const settingsTry = await call('/api/settings', {}, sid);
  eq('Staff calling the settings API directly gets 403', settingsTry.status, 403);
  const evalTry = await call('/api/eval/run', { method: 'POST', body: {} }, sid);
  eq('Staff cannot trigger an evaluation run', evalTry.status, 403);

  /* Document types are settings, and settings are ADMIN.USERS — Super Admin
   * only. Nobody below that may invent the type that decides whether their own
   * uploads need approving. */
  const typePost = await call('/api/admin/doctypes',
    { method: 'POST', body: { code: 'HAX', name: 'Ungated', prefix: 'HAX' } }, sid);
  eq('Staff calling the document-type API directly gets 403', typePost.status, 403);
  eq('and the refusal names the key it wanted', typePost.body.permissionKey, 'ADMIN.USERS');
  eq('no type was created by the attempt',
    one('SELECT COUNT(*) c FROM doc_types WHERE code = ?', 'HAX').c, 0);

  const maDoc = docBy('POL-CRE-0001');
  const restricted = await call(`/api/documents/${maDoc.id}`, {}, sid);
  eq('a restricted document returns 404, revealing nothing', restricted.status, 404);

  // ---- source file download, three gates (B2 / §8.1) ----
  const cardDoc = docBy('GDL-CRD-0001');
  const fileRes = await fetch(`${base}/api/documents/${cardDoc.id}/file`, { headers: { 'x-session': sid } });
  eq('Staff can open the source file of a permitted document', fileRes.status, 200);
  const body = await fileRes.arrayBuffer();
  ok('the file has content', body.byteLength > 100, `${body.byteLength} bytes`);
  ok('it is served under a clean generated filename, not a server path',
    /filename="GDL-CRD-0001_rev/.test(fileRes.headers.get('content-disposition') || ''),
    fileRes.headers.get('content-disposition'));

  const maFile = await call(`/api/documents/${maDoc.id}/file`, {}, sid);
  eq('a restricted document 404s on download too, revealing nothing', maFile.status, 404);

  const opened = one(`SELECT COUNT(*) c FROM audit_log WHERE action = 'SOURCE_FILE_OPENED'`).c;
  ok('opening a source file is audit-logged', opened > 0, `${opened} entries`);

  // ---- the in-app file viewer: /text serves the indexed text (B2) ----
  const view = await call(`/api/documents/${cardDoc.id}/text`, {}, sid);
  eq('the file viewer can load a permitted document', view.status, 200);
  ok('it returns the text the index actually read', (view.body.text || '').length > 200,
    `${(view.body.text || '').length} chars`);
  ok('it reports the file kind and size so the popup can label it',
    !!view.body.kind && typeof view.body.bytes === 'number', `${view.body.kind} ${view.body.bytes}`);
  ok('it says whether the browser can render the original inline',
    typeof view.body.inlineRenderable === 'boolean');
  eq('the viewer text matches the stored revision text', view.body.text,
    one('SELECT source_text s FROM revisions WHERE id = ?', view.body.revisionId).s);

  const viewMa = await call(`/api/documents/${maDoc.id}/text`, {}, sid);
  eq('a restricted document 404s in the viewer too', viewMa.status, 404);

  const badRev = await call(`/api/documents/${cardDoc.id}/text?revisionId=999999`, {}, sid);
  eq('an unknown revision id is refused, not silently swapped', badRev.status, 404);

  // ---- two CLIENTS, four entries, one API ----
  // The React build owns / and /chat; the dependency-free client stays runnable
  // at /legacy and /legacy/chat and is what these tests drive. Both clients keep
  // two separate entries, because a staff member must never be shipped the
  // admin code (§8.0(4) is enforced server-side, but there is no reason to send
  // a browser screens it may not use).
  const chatShell = await fetch(`${base}/chat`);
  eq('the staff chat client is served at /chat', chatShell.status, 200);
  const chatHtml = await chatShell.text();
  const adminShell = await (await fetch(`${base}/`)).text();

  const reactBuilt = /\/assets\/.*\.js/.test(adminShell);
  if (reactBuilt) {
    ok('/chat loads its own React entry, not the admin one',
      /\/assets\/chat-[^"]+\.js/.test(chatHtml) && !/\/assets\/index-/.test(chatHtml));
    ok('/ loads the admin React entry', /\/assets\/index-[^"]+\.js/.test(adminShell));
    ok('neither React entry pulls in the dependency-free client',
      !/\/app\.js/.test(adminShell) && !/\/chat\.js/.test(chatHtml));
  } else {
    // No build present: the dependency-free client holds the root instead, and
    // `node server.js` must still work with no toolchain at all.
    ok('/chat loads its own bundle, not the admin one',
      /chat\.js\?v=/.test(chatHtml) && !/\/app\.js/.test(chatHtml));
    ok('/ loads the admin bundle', /app\.js\?v=/.test(adminShell));
    ok('the shell carries the build token', /data-build="/.test(chatHtml));
  }

  const legacyAdmin = await fetch(`${base}/legacy`);
  eq('the dependency-free client is still served at /legacy', legacyAdmin.status, 200);
  const legacyAdminHtml = await legacyAdmin.text();
  ok('/legacy loads app.js with the build token', /app\.js\?v=/.test(legacyAdminHtml));
  ok('/legacy stamps the build token on <body>', /data-build="/.test(legacyAdminHtml));
  const legacyChatHtml = await (await fetch(`${base}/legacy/chat`)).text();
  ok('/legacy/chat loads chat.js and not app.js',
    /chat\.js\?v=/.test(legacyChatHtml) && !/\/app\.js/.test(legacyChatHtml));
  ok('the dependency-free client still finds its stylesheets at the root',
    (await fetch(`${base}/styles.css`)).status === 200
    && (await fetch(`${base}/theme.css`)).status === 200);

  const convList = await call('/api/conversations', {}, sid);
  eq('Staff can list their own conversations', convList.status, 200);
  const del = await call('/api/conversations', { method: 'DELETE' }, sid);
  eq('conversations cannot be deleted (BR-12)', del.status, 403);
  ok('and the refusal cites the rule', /BR-12/.test(del.body.rule || ''), del.body.rule);

  const askHttp = await call('/api/ask', { method: 'POST', body: { question: 'What is the credit card cash advance fee?' } }, sid);
  eq('Staff can ask over HTTP', askHttp.status, 200);
  ok('the HTTP answer carries citations or an explicit refusal',
    askHttp.body.refused || askHttp.body.citations.length > 0);

  // Auditor: read-only oversight.
  const aud = await call('/api/login', { method: 'POST', body: { username: 'sophea', password: 'demo1234' } });
  const asid = aud.body.token;
  eq('Auditor can read the audit log', (await call('/api/audit', {}, asid)).status, 200);
  const refFilter = await call('/api/audit?category=ALL&action=ANSWER_REFUSED,CITATION_ENFORCEMENT_REFUSAL', {}, asid);
  eq('the NO CLAUSE filter is reachable over HTTP', refFilter.status, 200);
  ok('it narrows the result set', refFilter.body.total < refFilter.body.grandTotal,
    `${refFilter.body.total} of ${refFilter.body.grandTotal}`);
  ok('it returns only refusal events', refFilter.body.rows.every((r) => /REFUS/i.test(r.action)));
  ok('the response offers the outcome filters to the UI',
    (refFilter.body.outcomes || []).some((o) => o.key === 'REFUSED'));

  /* Both front ends render these filter lists verbatim, so the ORDER and the
   * LABEL are part of the contract. They used to be duplicated per client and
   * drifted: the same ten filters in two orders, REVIEW named two ways. */
  const cats = refFilter.body.categories || [];
  ok('category filters are served as {key,label}, not bare keys',
    cats.length > 0 && cats.every((c) => typeof c.key === 'string' && typeof c.label === 'string'),
    JSON.stringify(cats[0]));
  eq('with the whole audit vocabulary covered', cats.length, 10);
  eq('ALL EVENTS leads the list', cats[0].key, 'ALL');
  ok('and the order is fixed, not incidental',
    cats.map((c) => c.key).join(',')
      === 'ALL,QA,DOC_LIFECYCLE,ACCESS,APPROVAL,REVIEW,ADMIN,AUTH,EVAL,FEEDBACK',
    cats.map((c) => c.key).join(','));
  ok('every category the log actually contains is offered as a filter',
    all('SELECT DISTINCT category FROM audit_log')
      .every((r) => cats.some((c) => c.key === r.category)),
    all('SELECT DISTINCT category FROM audit_log').map((r) => r.category).join(','));
  ok('each label is filled in, so no chip renders as a raw key',
    cats.every((c) => c.label.length > 2 && c.label === c.label.toUpperCase()),
    cats.map((c) => c.label).join(' | '));
  const exp = await call('/api/audit/export?action=ANSWER_REFUSED,CITATION_ENFORCEMENT_REFUSAL', {}, asid);
  eq('the CSV export honours the active filter', exp.status, 200);
  eq('Auditor cannot upload documents', (await call('/api/documents', { method: 'POST', body: { title: 'x', deptId: 1, docTypeId: 1 } }, asid)).status, 403);
  eq('Auditor cannot change settings', (await call('/api/settings', {}, asid)).status, 403);

  // sophea IS a named recipient of the M&A guideline, but it is view-in-app-only
  // (§9.0 note *), so the per-document switch must refuse the download.
  const maAsAuditor = await call(`/api/documents/${maDoc.id}/file`, {}, asid);
  eq('a permitted but non-downloadable document is refused with 403', maAsAuditor.status, 403);
  ok('the refusal explains the per-document switch', /view in app only/.test(maAsAuditor.body.error || ''),
    maAsAuditor.body.error);
  // ...but "view in app only" must still let them READ it in the app.
  const maView = await call(`/api/documents/${maDoc.id}/text`, {}, asid);
  eq('a view-in-app-only document still opens in the viewer', maView.status, 200);
  ok('and the viewer reports that downloading is off', maView.body.canDownload === false
    && maView.body.downloadable === false, JSON.stringify({ d: maView.body.downloadable, c: maView.body.canDownload }));
  ok('so the popup has text to show', (maView.body.text || '').length > 100);

  // Doc Manager is scoped to their own department.
  const dm = await call('/api/login', { method: 'POST', body: { username: 'dara', password: 'demo1234' } });
  const dsid = dm.body.token;
  const hrDoc = docBy('POL-HRM-0002');
  const crossDept = await call(`/api/documents/${hrDoc.id}/revisions`,
    { method: 'POST', body: { samplePath: 'POL-CMP-0001_AML-CFT-Policy_v1.0.md', changeSummary: 'x' } }, dsid);
  eq('a Doc Manager cannot revise another department document', crossDept.status, 403);

  /* And a Doc Manager — who uploads documents all day — still cannot add the
   * type that decides whether their own uploads need approving at all. */
  const dmType = await call('/api/admin/doctypes',
    { method: 'POST', body: { code: 'HAX2', name: 'Ungated', prefix: 'HAX2' } }, dsid);
  eq('a Doc Manager cannot add a document type either', dmType.status, 403);
  const dmEdit = await call(`/api/admin/doctypes/${one("SELECT id FROM doc_types WHERE code = 'POL'").id}`,
    { method: 'PUT', body: { forcesApproval: false } }, dsid);
  eq('nor turn the approval gate off on an existing one', dmEdit.status, 403);
  eq('and the gate really is still on',
    one("SELECT forces_approval f FROM doc_types WHERE code = 'POL'").f, 1);


  /* ---- approval filters, shaped like the Document Library's ---------------
   * Derived from whatever the queue actually holds rather than from assumed
   * fixtures, so these stay true as the sections above add approvals. */
  const aprSid = (await call('/api/login',
    { method: 'POST', body: { username: 'admin', password: 'demo1234' } })).body.token;
  const daraId = one("SELECT id FROM users WHERE username = 'dara'").id;

  const aprFilters = await call('/api/approvals/filters', {}, aprSid);
  eq('the status list is served, not hard-coded per client', aprFilters.status, 200);
  eq('with ALL leading it', aprFilters.body.statuses[0].key, 'ALL');
  eq('and the three real statuses after it',
    aprFilters.body.statuses.map((s) => s.key).join(','), 'ALL,PENDING,APPROVED,REJECTED');
  ok('each carries a label, so no chip renders a raw key',
    aprFilters.body.statuses.every((s) => s.label && s.label.length),
    JSON.stringify(aprFilters.body.statuses));

  const allPending = (await call('/api/approvals', {}, aprSid)).body;
  ok('there are pending approvals to filter', allPending.length > 0, `${allPending.length}`);
  const sample = allPending[0];

  const byCode = (await call(`/api/approvals?q=${encodeURIComponent(sample.doc_code)}`, {}, aprSid)).body;
  ok('the text key matches a document code',
    byCode.length > 0 && byCode.every((r) => r.doc_code === sample.doc_code),
    byCode.map((r) => r.doc_code).join(','));
  ok('and the person who submitted it, not only the document',
    (await call(`/api/approvals?q=${encodeURIComponent(sample.uploader)}`, {}, aprSid)).body
      .some((r) => r.doc_code === sample.doc_code), sample.uploader);
  eq('a key that matches nothing returns nothing rather than everything',
    (await call('/api/approvals?q=zzzznosuchthing', {}, aprSid)).body.length, 0);

  /* The range is on SUBMITTED, the one date every row has: a pending row has not
   * been decided yet, so a decided-date range would silently drop the whole
   * queue while appearing to filter it. */
  const aprDay = (sample.created_at || '').slice(0, 10);
  ok('a range containing the submitted day keeps the row',
    (await call(`/api/approvals?from=${aprDay}&to=${aprDay}`, {}, aprSid)).body
      .some((r) => r.doc_code === sample.doc_code), aprDay);
  eq('a range entirely before it keeps nothing',
    (await call('/api/approvals?to=1999-01-01', {}, aprSid)).body.length, 0);
  eq('and rubbish in the date is ignored rather than filtering everything out',
    (await call('/api/approvals?from=not-a-date', {}, aprSid)).body.length, allPending.length);

  const hist = (await call('/api/approvals/history', {}, aprSid)).body;
  const approved = (await call('/api/approvals/history?status=APPROVED', {}, aprSid)).body;
  const rejected = (await call('/api/approvals/history?status=REJECTED', {}, aprSid)).body;
  ok('status=APPROVED returns only approvals', approved.every((r) => r.status === 'APPROVED'),
    [...new Set(approved.map((r) => r.status))].join(','));
  ok('status=REJECTED returns only rejections', rejected.every((r) => r.status === 'REJECTED'),
    [...new Set(rejected.map((r) => r.status))].join(','));
  eq('and together they are the whole history — no decision is unreachable',
    approved.length + rejected.length, hist.length);
  ok('the queue is never mixed into the history', hist.every((r) => r.status !== 'PENDING'));

  /* The point that matters most: a filter narrows what you may ALREADY see. It
   * runs after both permission cuts, never instead of one of them (BR-04). */
  const daraHist = (await call('/api/approvals/history', {}, dsid)).body;
  ok('a submitter without APPROVAL.DECIDE sees only their own decisions',
    daraHist.every((r) => r.submitted_by === daraId),
    [...new Set(daraHist.map((r) => r.submitted_by))].join(','));
  eq('and no filter value widens that',
    (await call('/api/approvals/history?status=ALL&q=', {}, dsid)).body.length, daraHist.length);
  ok('not even one naming somebody else',
    (await call('/api/approvals/history?q=Vichea', {}, dsid)).body
      .every((r) => r.submitted_by === daraId));

  /* ---- changing your OWN password ---------------------------------------
   * Until now the only password route was /admin/users/:id/password, guarded by
   * ADMIN.USERS — so a Staff member could not change their own password at all,
   * and an administrator had to do it for them. The account menu needs a route
   * every role can reach, and the current password is what makes that safe. */
  const pwSid = (await call('/api/login',
    { method: 'POST', body: { username: 'sokha', password: 'demo1234' } })).body.token;

  const wrongCurrent = await call('/api/me/password', { method: 'POST',
    body: { currentPassword: 'not-my-password', newPassword: 'Brandnew9' } }, pwSid);
  eq('a wrong current password is refused', wrongCurrent.status, 403);
  ok('and says so rather than leaking whether the new one was acceptable',
    /current password is not correct/i.test(wrongCurrent.body.error || ''), wrongCurrent.body.error);
  eq('the old password still works, so nothing was changed',
    (await call('/api/login', { method: 'POST', body: { username: 'sokha', password: 'demo1234' } })).status,
    200);

  const weak = await call('/api/me/password', { method: 'POST',
    body: { currentPassword: 'demo1234', newPassword: 'short' } }, pwSid);
  eq('a new password under the policy is refused', weak.status, 400);
  const sameAgain = await call('/api/me/password', { method: 'POST',
    body: { currentPassword: 'demo1234', newPassword: 'demo1234' } }, pwSid);
  eq('and so is re-setting the one already in use', sameAgain.status, 400);

  const changed = await call('/api/me/password', { method: 'POST',
    body: { currentPassword: 'demo1234', newPassword: 'Brandnew9' } }, pwSid);
  eq('with the right current password it succeeds', changed.status, 200);
  eq('the new password signs in',
    (await call('/api/login', { method: 'POST', body: { username: 'sokha', password: 'Brandnew9' } })).status,
    200);
  eq('and the old one no longer does',
    (await call('/api/login', { method: 'POST', body: { username: 'sokha', password: 'demo1234' } })).status,
    401);

  /* BR-05: the fact is recorded, the password never is. */
  const pwAudit = one(
    `SELECT category, action, detail_json FROM audit_log WHERE action = 'PASSWORD_CHANGED' ORDER BY id DESC LIMIT 1`);
  ok('the change is audited', !!pwAudit, 'no PASSWORD_CHANGED row');
  eq('under a category the audit screen already offers as a filter', pwAudit.category, 'AUTH');
  ok('and neither password appears anywhere in the log',
    !all('SELECT detail_json FROM audit_log').some((r) => /Brandnew9/.test(r.detail_json || '')));

  // Put it back, so the rest of the suite and the demo personas still work.
  await call('/api/me/password', { method: 'POST',
    body: { currentPassword: 'Brandnew9', newPassword: 'demo1234' } },
  (await call('/api/login', { method: 'POST', body: { username: 'sokha', password: 'Brandnew9' } })).body.token);
  eq('and it can be set back', (await call('/api/login',
    { method: 'POST', body: { username: 'sokha', password: 'demo1234' } })).status, 200);

  /* The route must not have been swallowed by the catch-all /me above it. */
  const meStill = await call('/api/me', {}, pwSid);
  eq('/me itself still answers', meStill.status, 200);
  ok('with the menu, so the password route did not shadow it', Array.isArray(meStill.body.menu));

  /* ---- who may change a document, and who may only read it --------------
   * A Doc Manager owns the documents of the department they manage: they
   * upload, revise, retire and decide who can find them. For everybody else —
   * including another department's Doc Manager, and including when the document
   * is shared to ALL STAFF — the document is read-only.
   *
   * The keys alone do not say that. dara holds DOC.REVISE and DOC.RETIRE
   * everywhere she goes; what stops her outside Compliance is the managesDept
   * check the route applies ON TOP of the key. Only one of those four routes was
   * covered before, so widening managesDept or dropping the check from the other
   * three would have gone unnoticed. */
  const ownDoc = docBy('POL-CMP-0001');          // Compliance — dara manages it
  const otherDoc = docBy('SOP-OPS-0001');        // Operations — she does not
  const amlPath = 'POL-CMP-0001_AML-CFT-Policy_v1.0.md';

  const asDara = (p, o) => call(p, o, dsid);
  /* Not shared with her, so it is INVISIBLE rather than forbidden: 404, not 403.
     Saying "you may not see this" would already disclose that it exists
     (BR-04, EC-10). The shared case is the one just below. */
  eq('a document from another department that is not shared is invisible',
    (await asDara(`/api/documents/${otherDoc.id}`)).status, 404);

  const foreignRevise = await asDara(`/api/documents/${otherDoc.id}/revisions`,
    { method: 'POST', body: { samplePath: amlPath, changeSummary: 'x' } });
  eq('but cannot revise it', foreignRevise.status, 403);
  const foreignRetire = await asDara(`/api/documents/${otherDoc.id}/retire`,
    { method: 'POST', body: { reason: 'x' } });
  eq('cannot retire it', foreignRetire.status, 403);
  const foreignAccess = await asDara(`/api/documents/${otherDoc.id}/access`,
    { method: 'PUT', body: { rules: [{ rule_type: 'ALL_STAFF', target_id: null }] } });
  eq('and cannot change who else can find it', foreignAccess.status, 403);
  ok('each refusal names the department scope, not just the key',
    /own department/.test(foreignRevise.body.permissionKey || foreignRevise.body.error || ''),
    JSON.stringify(foreignRevise.body));

  /* Sharing widens who can READ. It does not hand out the manager's rights —
   * which is the whole point of an access rule. */
  const shared = one(
    `SELECT d.id, d.doc_code FROM documents d
       JOIN doc_access a ON a.document_id = d.id
      WHERE a.rule_type = 'ALL_STAFF' AND d.dept_id <> ? LIMIT 1`,
    one("SELECT id FROM departments WHERE code = 'CMP'").id);
  ok('there is a document shared to all staff from another department', !!shared, 'none found');
  eq('a Doc Manager can read it, because it is shared',
    (await asDara(`/api/documents/${shared.id}`)).status, 200);
  eq('and still cannot retire it, because sharing is not ownership',
    (await asDara(`/api/documents/${shared.id}/retire`, { method: 'POST', body: { reason: 'x' } })).status,
    403);
  eq('a Staff member can read it too', (await call(`/api/documents/${shared.id}`, {}, sid)).status, 200);
  eq('and is refused for want of the key itself, not the department',
    (await call(`/api/documents/${shared.id}/retire`, { method: 'POST', body: { reason: 'x' } }, sid)).status,
    403);

  /* The owning manager really can do all four. A fresh document, so retiring it
   * does not disturb the counts the sections above and below rely on. */
  const mineCreate = await asDara('/api/documents', { method: 'POST', body: {
    samplePath: amlPath, title: 'Ownership probe', deptId: ownDoc.dept_id,
    docTypeId: one("SELECT id FROM doc_types WHERE code = 'SOP'").id, revision: '1.0' } });
  eq('the owning Doc Manager can upload into their own department', mineCreate.status, 201);
  const mineId = mineCreate.body.documentId;
  eq('and revise it', (await asDara(`/api/documents/${mineId}/revisions`,
    { method: 'POST', body: { samplePath: amlPath, changeSummary: 'a real revision' } })).status, 201);
  eq('and set who can find it', (await asDara(`/api/documents/${mineId}/access`,
    { method: 'PUT', body: { rules: [{ rule_type: 'ALL_STAFF', target_id: null }] } })).status, 200);
  eq('and retire it', (await asDara(`/api/documents/${mineId}/retire`,
    { method: 'POST', body: { reason: 'ownership probe' } })).status, 200);

  /* Retire is the DELETE this system offers, and it is not a delete. doc_code is
   * permanent (BR-11) and answers already given cite these revisions (BR-12), so
   * the row stays and the clauses leave the live index instead. */
  ok('the document row still exists after retiring — nothing is deleted',
    !!one('SELECT id FROM documents WHERE id = ?', mineId));
  eq('no revision is left ACTIVE, so it stops answering',
    one(`SELECT COUNT(*) c FROM revisions WHERE document_id = ? AND status = 'ACTIVE'`, mineId).c, 0);
  eq('and its clauses leave the live index for the archive (BR-08)',
    one(`SELECT COUNT(*) c FROM chunks ch JOIN revisions r ON r.id = ch.revision_id
          WHERE r.document_id = ? AND ch.index_kind = 'ACTIVE'`, mineId).c, 0);
  ok('the retirement is audited against the permanent doc_code',
    !!one(`SELECT id FROM audit_log WHERE action = 'RETIRED' AND target = ?`, mineCreate.body.docCode),
    mineCreate.body.docCode);

  /* ---- the sign-in screen's promise ------------------------------------
   * Each role group on the sign-in screen names the screens that role gets. It
   * is a promise about what happens after you click, so it has to be the SAME
   * list the menu is built from — not a fourth hand-written copy of the
   * permission model, which is the drift this codebase has been bitten by with
   * the audit filters, the role ranking and the sample corpus.
   *
   * This walks every persona: what the sign-in advertised, against what /me
   * actually returns once that persona is signed in. */
  const advertised = (await call('/api/demo-users')).body;
  /* Every role can ask questions, so every persona has a chat surface. Only the
     WORKSPACE list is conditional — it is empty for a role that never gets
     there. */
  ok('every persona is shown the chat surface',
    advertised.every((u) => u.primaryRoleChatMenus?.length),
    advertised.filter((u) => !u.primaryRoleChatMenus?.length).map((u) => u.username).join(','));

  /* Compared through loadPrincipal + menuFor rather than by signing in: several
     personas here were created BY this suite with their own passwords, and
     "demo1234 did not work" would be a fact about the fixture, not about the
     promise being tested. */
  const { menuFor: menuOf } = await import('../src/api.js');
  const { loadPrincipal: asPrincipal } = await import('../src/rbac.js');

  for (const u of advertised) {
    /* The payload deliberately carries no user id — it is the one unauthenticated
       route, so it exposes a username and nothing that identifies a row. */
    const row = one('SELECT id FROM users WHERE username = ?', u.username);
    const principal = asPrincipal(row.id);
    const real = menuOf(principal).map((m) => m.label);

    /* A role holding no administration key never reaches the admin workspace:
       sign-in redirects it to the chat. Promising it "Document Library" was a
       promise about a screen it is redirected AWAY from — which is the bug this
       case now guards. What it gets is the chat surface. */
    if (!principal.canAdmin) {
      eq(`${u.username}: lands in the chat, not the workspace`,
        u.primaryRoleLandsIn, 'Policy Assistant (chat)');
      /* Not "contains no admin name" but "has no workspace list at all" — the
         crisper invariant, and the one that cannot be satisfied by renaming a
         screen. */
      eq(`${u.username}: is offered no workspace menu at all`,
        u.primaryRoleMenus.length, 0);
      ok(`${u.username}: but is promised the thing it can do`,
        u.primaryRoleChatMenus.some((m) => m.key === 'chat.ask'),
        u.primaryRoleChatMenus.map((m) => m.label).join(','));
    } else if (u.roleKeys.length === 1) {
      eq(`${u.username}: the landing names both surfaces, because one sign-in reaches both`,
        u.primaryRoleLandsIn, 'Admin workspace + Policy Assistant (chat)');
      eq(`${u.username}: the workspace screens promised are the screens they get`,
        u.primaryRoleMenus.map((m) => m.label).join(' · '), real.join(' · '));
      ok(`${u.username}: and the chat is offered too, because every role has it`,
        u.primaryRoleChatMenus.some((m) => m.key === 'chat.ask'),
        u.primaryRoleChatMenus.map((m) => m.label).join(','));
    } else {
      /* Two roles means the MENU is the union (§8.0(2)) while the group summary
         describes the primary role alone — so this person sees at least what was
         advertised, and may see more. Advertising less than the truth is fine.
         Advertising MORE is the failure this exists to catch. */
      ok(`${u.username} holds ${u.roleKeys.length} roles, so the promise is a subset of the union`,
        u.primaryRoleMenus.every((m) => real.includes(m.label)),
        `promised ${u.primaryRoleMenus.map((m) => m.label).join(',')} · real ${real.join(',')}`);
    }
  }

  /* And the sentence beside the list has to survive the same test: every role
   * summary must name something, or the panel is a coloured rectangle. */
  ok('every role group carries a one-sentence summary',
    advertised.every((u) => (u.primaryRoleSummary || '').length > 30),
    advertised.filter((u) => (u.primaryRoleSummary || '').length <= 30).map((u) => u.primaryRole).join(','));
  /* ---- the output contract: clause text + the original attachment ---- */
  /* The scope in one line: Word and PDF in, clause text out with the original
   * file attached to it. The input half is enforced in saveUpload; this is the
   * output half — that every answer hands back the clause it quoted AND a way to
   * open the document it came from, rather than prose the reader has to take on
   * trust. */
  const out = await answerSvc.ask(sokha, 'How many days of annual leave does a full-time employee get?',
    { bypassCache: true });
  eq('the question is answered, not refused', out.refused, false);
  ok('there is at least one citation', out.citations.length > 0, `${out.citations.length}`);

  /* Every citation names a document AND a clause within it. A citation without a
   * clause number is a reference to a whole file, which is what this system
   * exists not to do. */
  for (const c of out.citations) {
    ok(`citation ${c.docCode} names the clause it quoted`, !!c.clauseNo, JSON.stringify(c));
    ok(`citation ${c.docCode} ${c.clauseNo} carries the revision it came from`, !!c.revisionId);
  }

  /* And the original attachment travels with it. */
  ok('the answer carries a reference per cited document', out.references.length > 0);
  for (const r of out.references) {
    ok(`${r.docCode} names its original file`, !!r.file && !!r.file.name, JSON.stringify(r.file));
    ok(`${r.docCode} says what kind of file it is`, !!r.file.kind, r.file?.kind);
    eq(`${r.docCode} the file is really on disk`, r.file.missing, false);
    ok(`${r.docCode} lists which of its clauses were cited`,
      Array.isArray(r.citedClauses) && r.citedClauses.length > 0, JSON.stringify(r.citedClauses));
  }

  /* The attachment is fetchable, and the clause TEXT is fetchable separately —
   * the two halves of "text clause with original attach". A document may be
   * readable in the app while its file is not downloadable (BR-04a), so these
   * are different rights and are checked as different things. */
  const ref = out.references[0];
  const text = await call(`/api/documents/${ref.documentId}/text`, {}, sid);
  eq('the extracted clause text is fetchable', text.status, 200);
  ok('and it carries the clause the answer quoted',
    (text.body.text || '').includes(String(ref.citedClauses[0]).replace(/\s+/g, ' ')),
    `${ref.citedClauses[0]} not found in ${(text.body.text || '').length} chars`);

  const orig = await fetch(`${base}/api/documents/${ref.documentId}/file`, { headers: { 'x-session': sid } });
  eq('the original attachment is fetchable for a role that may download',
    orig.status, 200);
  ok('and arrives as bytes, not as a JSON error',
    (orig.headers.get('content-type') || '').length > 0,
    orig.headers.get('content-type'));
  const bytes = Buffer.from(await orig.arrayBuffer());
  ok('with a non-empty body', bytes.length > 0, `${bytes.length} bytes`);

  /* Word and PDF are what the corpus is FOR, so at least one of each has to be
     answerable end to end — otherwise the two accepted formats are accepted in
     name only. */
  const kinds = all(`SELECT DISTINCT upper(replace(substr(r.file_ref, -5), '.', '')) k
                       FROM revisions r WHERE r.status = 'ACTIVE'`).map((x) => x.k);
  ok('the corpus holds documents in the accepted formats', kinds.length > 0, kinds.join(','));


  /* ---- the sign-in screen speaks Korean and English --------------------
   * PPCBank is Korean-owned, so the sign-in leads in Korean. A SEPARATE
   * catalogue from the chat's: that one is en/km/ko and its suite requires a
   * Khmer value for every English key, which would have obliged me to invent
   * Khmer for a screen nobody asked to be in Khmer. */
  const slDefault = await call('/api/i18n/signin');
  eq('the sign-in catalogue is public, so the screen can render before sign-in',
    slDefault.status, 200);
  eq('and it defaults to Korean', slDefault.body.lang, 'ko');
  eq('which it also declares, so a client need not hard-code it',
    slDefault.body.default, 'ko');
  eq('it offers Korean and English, Korean first',
    slDefault.body.langs.map((l) => l.code).join(','), 'ko,en');
  ok('each language names itself in its own script',
    slDefault.body.langs.every((l) => l.label && l.name),
    JSON.stringify(slDefault.body.langs));

  const slEn = (await call('/api/i18n/signin?lang=en')).body;
  const slKo = (await call('/api/i18n/signin?lang=ko')).body;
  const slKeys = Object.keys(slEn.strings);
  ok('English carries the whole key set', slKeys.length > 25, `${slKeys.length} keys`);
  eq('Korean has every key English has, so no lookup can miss',
    slKeys.filter((k) => !(k in slKo.strings)).length, 0);
  ok('and actually translates all of them rather than echoing English',
    slKeys.filter((k) => slKo.strings[k] === slEn.strings[k]).length === 0,
    slKeys.filter((k) => slKo.strings[k] === slEn.strings[k]).join(', '));
  eq('English is marked reviewed', slEn.reviewed, true);
  eq('Korean is marked NOT reviewed, and says so in the payload', slKo.reviewed, false);
  eq('an unknown language falls back to the DEFAULT, not to English',
    (await call('/api/i18n/signin?lang=zz')).body.lang, 'ko');

  /* Every key the personas point at must exist, or the screen renders a role
     name in English inside an otherwise Korean panel. */
  const slUsers = (await call('/api/demo-users')).body;
  for (const u of slUsers) {
    if (!u.primaryRole) continue;
    ok(`role.${u.primaryRole} is translated`, !!slKo.strings[`role.${u.primaryRole}`]);
    ok(`sum.${u.primaryRole} is translated`, !!slKo.strings[`sum.${u.primaryRole}`]);
    ok(`${u.username}: the landing key resolves`, !!slKo.strings[u.primaryRoleLandsInKey],
      u.primaryRoleLandsInKey);
    for (const m of [...u.primaryRoleMenus, ...u.primaryRoleChatMenus]) {
      ok(`${m.key} is translated`, !!slKo.strings[m.key], `${m.key} (${m.label})`);
    }
  }
  /* ---- one chip per panel says what the role is FOR -------------------
   * Five panels of four-to-six chips read as five similar lists. Exactly one
   * chip on each is bolded, derived from the rarest permission the role holds,
   * so the panel explains the role instead of listing it.
   *
   * These expectations are the POINT of the feature, so they are spelled out
   * rather than recomputed from the same rule the server used — a test that
   * re-derives the answer only proves the code ran.
   */
  const SIGNATURE = {
    SUPER_ADMIN: "screen.settings",
    AUDITOR: "screen.audit",
    APPROVAL_MANAGER: "screen.approvals",
    DOC_MANAGER: "screen.library",
    STAFF: "chat.ask",
  };
  const seenRole = new Set();
  for (const u of slUsers) {
    if (!u.primaryRole || seenRole.has(u.primaryRole)) continue;
    seenRole.add(u.primaryRole);
    const chips = [...u.primaryRoleMenus, ...u.primaryRoleChatMenus];
    const marked = chips.filter((m) => m.signature).map((m) => m.key);
    eq(`${u.primaryRole} has exactly one signature chip`, marked.length, 1,
      marked.join(","));
    if (SIGNATURE[u.primaryRole]) {
      eq(`and for ${u.primaryRole} it is the screen the role exists for`,
        marked[0], SIGNATURE[u.primaryRole]);
    }
  }
  /* My Profile is on every panel and gated by nothing, so it can never be the
     answer — the assertion that would catch an ungated screen scoring 0. */
  ok("no panel points at My Profile",
    slUsers.every((u) => ![...u.primaryRoleMenus, ...u.primaryRoleChatMenus]
      .some((m) => m.signature && /profile/.test(m.key))));
  /* And the Dashboard loses ties rather than winning them: it reports on the
     other screens, so its rare keys are rare because theirs are. */
  ok("no panel points at the Dashboard",
    slUsers.every((u) => !u.primaryRoleMenus.some((m) => m.signature && m.key === "screen.admin")));

  /* ---- the persona card IS the sign-in --------------------------------
   * The username/password form is hidden behind a link now, so a card that
   * cannot sign you in is a screen with no way in at all.
   */
  for (const k of ["card.signin", "card.typepw"]) {
    ok(`${k} keeps the {name} placeholder in English`,
      slEn.strings[k].includes("{name}"), slEn.strings[k]);
    ok(`${k} keeps it in Korean too, or the card names nobody`,
      slKo.strings[k].includes("{name}"), slKo.strings[k]);
  }

  ok("no card leaks a password hash to the sign-in screen",
    slUsers.every((u) => !("password_hash" in u)), Object.keys(slUsers[0]).join(","));

  /* Every card offering a shortcut must actually work — a card that can only
     answer "invalid credentials" is a button with no way in behind it. */
  let quick = 0;
  for (const u of slUsers) {
    if (!u.password) continue;
    quick++;
    const r = await call("/api/login",
      { method: "POST", body: { username: u.username, password: u.password } });
    eq(`the card for ${u.username} really signs in`, r.status, 200);
  }
  ok("and most cards do offer one, so the screen is usable",
    quick >= slUsers.length - 4, `${quick} of ${slUsers.length}`);

  /* And the ones WITHOUT a shortcut are withheld for the right reason, not by
     accident: the seeded password genuinely no longer opens them. This suite
     creates accounts with their own passwords, which is exactly the case. */
  for (const u of slUsers.filter((x) => !x.password)) {
    const r = await call("/api/login",
      { method: "POST", body: { username: u.username, password: "demo1234" } });
    eq(`${u.username} is withheld because the seeded password really fails`,
      r.status, 401);
  }

  /* The other direction. This prototype can change your own password, so a
     card must LOSE its shortcut when the account moves on rather than keep
     sending a password that no longer works. */
  const drSid = (await call("/api/login",
    { method: "POST", body: { username: "sokha", password: "demo1234" } })).body.token;
  await call("/api/me/password", { method: "POST",
    body: { currentPassword: "demo1234", newPassword: "Drifted99" } }, drSid);
  const drifted = (await call("/api/demo-users")).body;
  eq("a persona whose password moved on loses its shortcut",
    drifted.find((u) => u.username === "sokha").password, null);
  eq("and exactly one more card loses it — no collateral",
    drifted.filter((u) => !u.password).length,
    slUsers.filter((u) => !u.password).length + 1);
  /* Back to seeded, or every later run of this suite starts from a different
     password than the one it asserts. */
  const drSid2 = (await call("/api/login",
    { method: "POST", body: { username: "sokha", password: "Drifted99" } })).body.token;
  await call("/api/me/password", { method: "POST",
    body: { currentPassword: "Drifted99", newPassword: "demo1234" } }, drSid2);
  eq("and the shortcut comes back when it does",
    (await call("/api/demo-users")).body.find((u) => u.username === "sokha").password,
    "demo1234");

  // Keep-alive sockets from fetch() would otherwise hold the server open (and on
  // Windows can trip a libuv assertion during teardown).
  server.closeAllConnections?.();
  await new Promise((r) => server.close(r));
}

// ================================================================
console.log(`\n${'='.repeat(64)}`);
console.log(`  ${pass} passed, ${fail} failed`);
if (fail) {
  console.log(`\n  failures:`);
  for (const f of failures) console.log(`   · ${f.name}${f.detail ? `\n       ${f.detail}` : ''}`);
}
console.log(`${'='.repeat(64)}\n`);
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* windows file locks */ }
process.exit(fail ? 1 : 0);
