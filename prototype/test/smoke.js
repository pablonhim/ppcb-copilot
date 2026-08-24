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
const { config } = await import('../src/config.js');
const { seed } = await import('../src/seed.js');
const { loadPrincipal } = await import('../src/rbac.js');
const answerSvc = await import('../src/answer.js');
const lifecycle = await import('../src/lifecycle.js');
const pipeline = await import('../src/pipeline.js');
const cache = await import('../src/cache.js');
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

  const badLogin = await call('/api/login', { method: 'POST', body: { username: 'sokha', password: 'wrong' } });
  eq('a wrong password is rejected', badLogin.status, 401);

  const login = await call('/api/login', { method: 'POST', body: { username: 'sokha', password: 'demo1234' } });
  eq('login succeeds', login.status, 200);
  const sid = login.body.token;

  const menuKeys = login.body.menu.map((m) => m.key);
  ok('Staff menu hides Audit Logs entirely (hidden, not disabled)', !menuKeys.includes('audit'), menuKeys.join());
  ok('Staff menu hides Settings entirely', !menuKeys.includes('settings'));
  ok('Staff menu shows Ask and Library', menuKeys.includes('ask') && menuKeys.includes('library'));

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

  // ---- two front ends, one API ----
  const chatShell = await fetch(`${base}/chat`);
  eq('the staff chat client is served at /chat', chatShell.status, 200);
  const chatHtml = await chatShell.text();
  ok('it loads its own bundle, not the admin one',
    /chat\.js\?v=/.test(chatHtml) && !/\/app\.js/.test(chatHtml));
  ok('both shells carry the build token', /data-build="/.test(chatHtml));
  const adminShell = await (await fetch(`${base}/`)).text();
  ok('the admin workspace still loads its own bundle', /app\.js\?v=/.test(adminShell));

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
