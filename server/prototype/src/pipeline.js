// Ingestion pipeline — the §10.4 state machine, verbatim:
//   QUEUED -> PROCESSING(PARSING->CHUNKING->SUMMARIZING->EMBEDDING->COMMIT)
//          -> VERIFYING -> INDEXED | NEEDS_REVIEW | FAILED(retry <=3)
//
// Two invariants from the spec that this file exists to enforce:
//  * "Upload API only creates the job (QUEUED) and returns immediately — never
//     index synchronously."
//  * Nothing a job produces is searchable until it is INDEXED **and** published:
//    chunks are written with index_kind='STAGING' and only the atomic publish in
//    lifecycle.js flips them to ACTIVE (§10.4 "Atomic visibility").
//
// Status is COMPUTED here and never settable by a human (§10.5.1) — there is no
// API in this codebase that writes ingestion_jobs.state from user input.
import fs from 'node:fs';
import path from 'node:path';
import { all, one, run, tx } from './db.js';
import { config, toStoredRef, resolveRef } from './config.js';
import { parseFile } from './parse.js';
import {
  structure, buildLv3, extractiveChapterSummary, extractiveDocSummary,
  anomalousChunks, diffClauses, lv1IndexKey, lv2IndexKey,
} from './chunk.js';
import { embed, toBlob, estimateTokens } from './embed.js';
import { generateSummary } from './llm.js';
import { audit } from './audit.js';

const STAGES = ['PARSING', 'CHUNKING', 'SUMMARIZING', 'EMBEDDING', 'COMMIT'];
const nowIso = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Honest weighted progress (§10.4 "Progress %"). */
export function computeProgress(job) {
  if (job.state === 'INDEXED' || job.state === 'NEEDS_REVIEW') return 100;
  if (job.state === 'QUEUED') return 0;
  let sp = {};
  try { sp = JSON.parse(job.stage_progress || '{}'); } catch { sp = {}; }
  let pct = 0;
  for (const st of STAGES) {
    const w = config.pipeline.stageWeights[st];
    const s = sp[st];
    if (!s || !s.total) continue;
    pct += w * Math.min(1, s.done / s.total);
  }
  return Math.min(99, Math.round(pct * 100));
}

function setStage(jobId, stage, done, total) {
  const job = one('SELECT stage_progress FROM ingestion_jobs WHERE id = ?', jobId);
  let sp = {};
  try { sp = JSON.parse(job.stage_progress || '{}'); } catch { sp = {}; }
  sp[stage] = { done, total };
  run(`UPDATE ingestion_jobs SET stage = ?, stage_progress = ?, done_units = ?, total_units = ?,
       heartbeat_at = ? WHERE id = ?`,
    stage, JSON.stringify(sp), done, total, nowIso(), jobId);
}

/**
 * Create a revision + its ingestion job. Does NOT index (see invariant above).
 * @returns {{revisionId:number, jobId:number}}
 */
export function enqueueIngestion({ revisionId, scope = 'FULL' }) {
  const info = run(
    `INSERT INTO ingestion_jobs (revision_id, scope, state, stage, stage_progress, created_at)
     VALUES (?,?,'QUEUED',NULL,'{}',?)`, revisionId, scope, nowIso());
  return { revisionId, jobId: Number(info.lastInsertRowid) };
}

// ---------------------------------------------------------------- the worker
async function processJob(jobId) {
  const job = one('SELECT * FROM ingestion_jobs WHERE id = ?', jobId);
  if (!job) return;
  const rev = one(
    `SELECT r.*, d.doc_code, d.title, d.language AS declared_language, d.dept_id, d.doc_type_id,
            dep.name AS dept_name, dt.name AS doc_type_name, dt.code AS doc_type_code
       FROM revisions r JOIN documents d ON d.id = r.document_id
       JOIN departments dep ON dep.id = d.dept_id JOIN doc_types dt ON dt.id = d.doc_type_id
      WHERE r.id = ?`, job.revision_id);

  run(`UPDATE ingestion_jobs SET state='PROCESSING', attempts = attempts + 1, started_at = COALESCE(started_at, ?),
       heartbeat_at = ?, error_code = NULL, error_detail = NULL WHERE id = ?`, nowIso(), nowIso(), jobId);

  const flags = [];

  // ---- PARSING -----------------------------------------------------------
  setStage(jobId, 'PARSING', 0, 1);
  let parsed;
  try {
    /* resolveRef, not the raw column: a stored ref is relative to its root, and
     * a bare relative path here would resolve against the process CWD instead —
     * which happens to work when the server is started from prototype/ and fails
     * everywhere else, the build container included. */
    parsed = parseFile(resolveRef(rev.file_ref));
  } catch (e) {
    return failJob(jobId, e.code || 'PARSE_FAILED', e.message);
  }
  await sleep(config.pipeline.tickMs);
  setStage(jobId, 'PARSING', parsed.pages, parsed.pages);

  // quality flag (a): OCR confidence
  if (parsed.ocr && parsed.meanConfidence !== null && parsed.meanConfidence < config.pipeline.ocrConfidenceFloor) {
    const lowPages = (parsed.ocrPages || []).filter((p) => p.confidence < config.pipeline.ocrConfidenceFloor);
    flags.push({
      type: 'OCR_LOW',
      pages: lowPages.map((p) => p.page),
      conf: Number(parsed.meanConfidence.toFixed(2)),
      detail: lowPages.map((p) => ({ page: p.page, conf: p.confidence, text: p.text })),
    });
  }

  // ---- CHUNKING ----------------------------------------------------------
  const struct = structure(parsed.text);
  const lv3 = buildLv3(struct);
  setStage(jobId, 'CHUNKING', lv3.length, lv3.length || 1);
  await sleep(config.pipeline.tickMs);

  /* quality flag (b): clause-pattern coverage.
   *
   * The floor is PER DOCUMENT TYPE. 0.80 is right for a policy, where almost
   * every sentence sits inside an Article. It is wrong for a circular: the real
   * PPCBank sample POU-019/0826 opens with a salutation and two paragraphs of
   * preamble and closes with a signature block, all of it legitimately outside
   * any numbered section. It scores 0.71 — correctly structured, and it would
   * have been sent to the review queue on every issue. */
  const docTypeCode = rev.doc_type_code;
  const floor = config.pipeline.coverageFloorByType[docTypeCode] ?? config.pipeline.clauseCoverageFloor;
  if (struct.coverage < floor) {
    flags.push({ type: 'CLAUSE_COVERAGE_LOW', coverage: Number(struct.coverage.toFixed(2)),
      floor,
      detail: `Text could not be mapped to a clause structure (${docTypeCode || 'unknown'} floor ${floor}); check the source formatting.` });
  }
  // quality flag (c): anomalous chunks
  const anomalies = anomalousChunks(lv3, { docTypeCode });
  if (anomalies.length) flags.push({ type: 'ANOMALOUS_CHUNKS', count: anomalies.length, detail: anomalies.slice(0, 25) });
  // quality flag (d): declared vs detected language
  const declared = (rev.declared_language || 'en').split(',').map((s) => s.trim());
  const detected = struct.languages.langs;
  if (!detected.some((l) => declared.includes(l))) {
    flags.push({ type: 'LANGUAGE_MISMATCH', declared, detected, detail: struct.languages.ratios });
  }

  if (!lv3.length) return failJob(jobId, 'NO_CLAUSES', 'No Article/clause structure found in the document.');

  // ---- incremental scope (A2 / AC-04) ------------------------------------
  let diff = null;
  let previousRev = null;
  if (job.scope === 'DIFF') {
    previousRev = one(
      `SELECT * FROM revisions WHERE document_id = ? AND id <> ? AND status IN ('ACTIVE','SCHEDULED','SUPERSEDED')
        ORDER BY rev_major DESC, rev_minor DESC LIMIT 1`, rev.document_id, rev.id);
    if (previousRev) {
      const prevLv3 = all(
        `SELECT clause_no, text FROM chunks WHERE revision_id = ? AND level = 3 ORDER BY ordinal`,
        previousRev.id).map((c) => ({ clauseNo: c.clause_no, text: c.text, partLabel: '' }));
      diff = diffClauses(prevLv3, lv3.map((c) => ({ ...c, partLabel: '' })));
      run('UPDATE ingestion_jobs SET changed_clauses = ?, total_clauses = ? WHERE id = ?',
        diff.changedCount, diff.totalCount, jobId);
    }
  }
  if (!diff) run('UPDATE ingestion_jobs SET changed_clauses = ?, total_clauses = ? WHERE id = ?',
    lv3.length, lv3.length, jobId);

  // ---- SUMMARIZING (LV2 chapter, LV1 document) ---------------------------
  const chapters = struct.chapters.length ? struct.chapters
    : [{ ordinal: 1, title: rev.title, clauseIdx: lv3.map((_, i) => i) }];
  const lv2 = [];
  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    const chapterClauses = lv3.filter((c) => c.chapterOrdinal === ch.ordinal);
    const src = chapterClauses.map((c) => `${c.clauseNo} ${c.text}`).join('\n');
    const modelSummary = src ? await generateSummary('chapter', src, { title: ch.title }) : null;
    lv2.push({
      ordinal: ch.ordinal,
      heading: ch.title,
      text: modelSummary || extractiveChapterSummary(ch.title, chapterClauses),
    });
    setStage(jobId, 'SUMMARIZING', i + 1, chapters.length + 1);
    await sleep(config.pipeline.tickMs / 2);
  }
  const docMeta = {
    title: rev.title, docCode: rev.doc_code, revision: rev.revision,
    docTypeName: rev.doc_type_name, deptName: rev.dept_name, effectiveDate: rev.effective_date,
  };
  const lv1Model = await generateSummary('doc',
    lv2.map((c) => c.text).join('\n'), { title: rev.title });
  const lv1Text = lv1Model
    ? `${extractiveDocSummary(docMeta, chapters, lv3)} ${lv1Model}`
    : extractiveDocSummary(docMeta, chapters, lv3);
  setStage(jobId, 'SUMMARIZING', chapters.length + 1, chapters.length + 1);

  // ---- EMBEDDING (the dominant stage, 45%) -------------------------------
  // Incremental: unchanged clauses reuse the previous revision embedding, so
  // revision cost is proportional to the size of the change, not the document.
  const changedKeys = diff ? new Set([...diff.added, ...diff.changed].map((c) => c.clauseNo)) : null;
  const reusable = new Map();
  if (previousRev) {
    for (const c of all('SELECT clause_no, embedding, text FROM chunks WHERE revision_id = ? AND level = 3', previousRev.id)) {
      reusable.set(c.clause_no, c.embedding);
    }
  }
  let embedded = 0;
  let reused = 0;
  const totalEmbedUnits = (changedKeys ? changedKeys.size : lv3.length) + lv2.length + 1;
  const lv3Vecs = [];
  for (const c of lv3) {
    const mustEmbed = !changedKeys || changedKeys.has(c.clauseNo) || !reusable.has(c.clauseNo);
    if (mustEmbed) {
      lv3Vecs.push(toBlob(embed(`${c.clauseNo} ${c.heading || ''} ${c.text}`)));
      embedded++;
      if (embedded % 5 === 0) { setStage(jobId, 'EMBEDDING', embedded, totalEmbedUnits); await sleep(config.pipeline.tickMs / 4); }
    } else {
      lv3Vecs.push(reusable.get(c.clauseNo));
      reused++;
    }
  }
  // Embed the concentrated index key, not the readable summary (see chunk.js).
  const lv2Vecs = lv2.map((c) => toBlob(embed(
    lv2IndexKey(c.heading, lv3.filter((x) => x.chapterOrdinal === c.ordinal)))));
  const lv1Vec = toBlob(embed(lv1IndexKey(docMeta, chapters, lv3)));
  setStage(jobId, 'EMBEDDING', totalEmbedUnits, totalEmbedUnits);

  // ---- COMMIT (into STAGING, one transaction) ----------------------------
  setStage(jobId, 'COMMIT', 0, 1);
  const committed = tx(() => {
    run('DELETE FROM chunks WHERE revision_id = ?', rev.id);   // idempotent re-run
    const lv1Id = Number(run(
      `INSERT INTO chunks (revision_id, level, clause_no, heading, ordinal, text, token_count, embedding, index_kind)
       VALUES (?,1,NULL,?,0,?,?,?,'STAGING')`,
      rev.id, rev.title, lv1Text, estimateTokens(lv1Text), lv1Vec).lastInsertRowid);
    const lv2Ids = new Map();
    lv2.forEach((c, i) => {
      const id = Number(run(
        `INSERT INTO chunks (revision_id, level, clause_no, heading, ordinal, parent_id, text, token_count, embedding, index_kind)
         VALUES (?,2,NULL,?,?,?,?,?,?,'STAGING')`,
        rev.id, c.heading, c.ordinal, lv1Id, c.text, estimateTokens(c.text), lv2Vecs[i]).lastInsertRowid);
      lv2Ids.set(c.ordinal, id);
    });
    lv3.forEach((c, i) => {
      run(`INSERT INTO chunks (revision_id, level, clause_no, heading, ordinal, parent_id, text, token_count, embedding, index_kind)
           VALUES (?,3,?,?,?,?,?,?,?,'STAGING')`,
        rev.id, c.partLabel ? `${c.clauseNo} (${c.partLabel})` : c.clauseNo,
        c.heading || null, c.ordinal, lv2Ids.get(c.chapterOrdinal) ?? null,
        c.text, c.tokenCount, lv3Vecs[i]);
    });
    run('UPDATE revisions SET content_hash = ?, source_text = ? WHERE id = ?',
      parsed.contentHash, parsed.text, rev.id);
    return { lv1: 1, lv2: lv2.length, lv3: lv3.length };
  });
  setStage(jobId, 'COMMIT', 1, 1);

  // ---- VERIFYING ---------------------------------------------------------
  // "Green = verified, not just finished": counts must match AND a smoke
  // retrieval query must succeed (§10.4).
  run('UPDATE ingestion_jobs SET state = ?, heartbeat_at = ? WHERE id = ?', 'VERIFYING', nowIso(), jobId);
  const counted = one(
    `SELECT SUM(level=1) l1, SUM(level=2) l2, SUM(level=3) l3
       FROM chunks WHERE revision_id = ? AND index_kind = 'STAGING'`, rev.id);
  const countsMatch = counted.l1 === committed.lv1 && counted.l2 === committed.lv2 && counted.l3 === committed.lv3;
  const smoke = smokeQuery(rev.id, `${rev.title} ${lv3[0]?.clauseNo || ''}`);
  if (!countsMatch || !smoke.ok) {
    return failJob(jobId, 'VERIFY_FAILED',
      `counts_match=${countsMatch} smoke_hits=${smoke.hits} (expected >=1)`);
  }

  const finalState = flags.length ? 'NEEDS_REVIEW' : 'INDEXED';
  run(`UPDATE ingestion_jobs SET state = ?, stage = NULL, quality_flags = ?, finished_at = ?, heartbeat_at = ?
       WHERE id = ?`, finalState, flags.length ? JSON.stringify(flags) : null, nowIso(), nowIso(), jobId);
  audit(null, 'DOC_LIFECYCLE', `INGEST_${finalState}`, `${rev.doc_code} rev ${rev.revision}`,
    { jobId, scope: job.scope, chunks: committed, embedded, reused, flags: flags.map((f) => f.type) });
  return finalState;
}

/** The VERIFY smoke retrieval: can we actually find this revision content? */
function smokeQuery(revisionId, queryText) {
  const q = embed(queryText);
  const rows = all(
    `SELECT id, embedding FROM chunks WHERE revision_id = ? AND index_kind = 'STAGING' AND level = 3`,
    revisionId);
  let hits = 0;
  for (const r of rows) {
    const v = new Float32Array(Buffer.from(r.embedding).buffer,
      Buffer.from(r.embedding).byteOffset, config.embedDims);
    let s = 0;
    for (let i = 0; i < config.embedDims; i++) s += q[i] * v[i];
    if (s > 0.02) hits++;
  }
  return { ok: hits >= 1, hits };
}

function failJob(jobId, code, detail) {
  const job = one('SELECT attempts, revision_id FROM ingestion_jobs WHERE id = ?', jobId);
  const retryable = job.attempts < config.pipeline.maxAttempts;
  run(`UPDATE ingestion_jobs SET state = ?, stage = NULL, error_code = ?, error_detail = ?,
       finished_at = ?, heartbeat_at = ? WHERE id = ?`,
    retryable ? 'QUEUED' : 'FAILED', code, detail, nowIso(), nowIso(), jobId);
  audit(null, 'DOC_LIFECYCLE', retryable ? 'INGEST_RETRY' : 'INGEST_FAILED',
    `job ${jobId}`, { code, detail, attempts: job.attempts });
  return retryable ? 'QUEUED' : 'FAILED';
}

// ---------------------------------------------------------------- runner
let running = false;
let timer = null;

export async function drainQueue() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      // Stale-heartbeat monitor (§10.4): a dead worker must not leave a job stuck.
      const staleCutoff = new Date(Date.now() - config.pipeline.staleHeartbeatMs)
        .toISOString().replace('T', ' ').slice(0, 19);
      for (const s of all(
        `SELECT id FROM ingestion_jobs WHERE state IN ('PROCESSING','VERIFYING') AND heartbeat_at < ?`,
        staleCutoff)) {
        failJob(s.id, 'STALE_HEARTBEAT', `no heartbeat for over ${config.pipeline.staleHeartbeatMs} ms`);
      }
      const next = one(
        `SELECT id FROM ingestion_jobs WHERE state = 'QUEUED' AND attempts < ? ORDER BY id LIMIT 1`,
        config.pipeline.maxAttempts);
      if (!next) break;
      await processJob(next.id);
    }
  } finally { running = false; }
}

export function startWorker(intervalMs = 400) {
  if (timer) return;
  timer = setInterval(() => { drainQueue().catch((e) => console.error('[worker]', e)); }, intervalMs);
  if (timer.unref) timer.unref();
}
export function stopWorker() { if (timer) { clearInterval(timer); timer = null; } }

// ---------------------------------------------------------------- review (§10.5.3)
/**
 * Resolve one quality flag. Three actions, matching the review screen:
 *   confirm  -> "Text is correct"   (flag cleared)
 *   correct  -> "Correct the text"  (clause text fixed + re-embedded)
 *   replace  -> "Replace file"      (pipeline re-runs from scratch)
 * The Doc Manager never types a status: we clear causes, then the pipeline
 * re-verifies and the SYSTEM flips the badge (§10.5.1).
 */
export function resolveFlags(jobId, { action, flagType, clauseNo, correctedText, newFilePath }, actor) {
  const job = one('SELECT * FROM ingestion_jobs WHERE id = ?', jobId);
  if (!job) throw Object.assign(new Error('job not found'), { status: 404 });
  const rev = one('SELECT r.*, d.doc_code FROM revisions r JOIN documents d ON d.id = r.document_id WHERE r.id = ?', job.revision_id);
  let flags = [];
  try { flags = JSON.parse(job.quality_flags || '[]'); } catch { flags = []; }

  if (action === 'replace') {
    if (!newFilePath || !fs.existsSync(newFilePath)) throw Object.assign(new Error('replacement file not found'), { status: 400 });
    run('UPDATE revisions SET file_ref = ? WHERE id = ?', toStoredRef(newFilePath), rev.id);
    run(`UPDATE ingestion_jobs SET state='QUEUED', attempts=0, quality_flags=NULL, stage_progress='{}',
         error_code=NULL, error_detail=NULL WHERE id = ?`, jobId);
    audit(actor, 'REVIEW', 'REPLACE_FILE', `${rev.doc_code} rev ${rev.revision}`, { jobId, newFilePath: path.basename(newFilePath) });
    return { state: 'QUEUED', flags: [] };
  }

  if (action === 'correct') {
    if (!clauseNo || !correctedText) throw Object.assign(new Error('clauseNo and correctedText are required'), { status: 400 });
    const chunk = one(
      `SELECT id, text FROM chunks WHERE revision_id = ? AND level = 3 AND clause_no = ?`, rev.id, clauseNo);
    if (!chunk) throw Object.assign(new Error(`clause ${clauseNo} not found in this revision`), { status: 404 });
    run('UPDATE chunks SET text = ?, token_count = ?, embedding = ? WHERE id = ?',
      correctedText, estimateTokens(correctedText),
      toBlob(embed(`${clauseNo} ${correctedText}`)), chunk.id);
    audit(actor, 'REVIEW', 'CORRECT_CLAUSE', `${rev.doc_code} rev ${rev.revision} ${clauseNo}`,
      { before: chunk.text, after: correctedText });
  } else if (action === 'confirm') {
    audit(actor, 'REVIEW', 'CONFIRM_FLAG', `${rev.doc_code} rev ${rev.revision}`, { flagType, clauseNo: clauseNo || null });
  } else {
    throw Object.assign(new Error('action must be confirm | correct | replace'), { status: 400 });
  }

  const remaining = flagType ? flags.filter((f) => f.type !== flagType) : [];
  if (remaining.length) {
    run('UPDATE ingestion_jobs SET quality_flags = ? WHERE id = ?', JSON.stringify(remaining), jobId);
    return { state: 'NEEDS_REVIEW', flags: remaining };
  }
  // All flags resolved -> re-verify -> the system sets INDEXED.
  const smoke = smokeQuery(rev.id, rev.doc_code);
  if (!smoke.ok) { failJob(jobId, 'VERIFY_FAILED', 'post-review smoke query found nothing'); return { state: 'FAILED', flags: [] }; }
  run(`UPDATE ingestion_jobs SET state='INDEXED', quality_flags=NULL, finished_at=? WHERE id = ?`, nowIso(), jobId);
  audit(actor, 'REVIEW', 'FLAGS_RESOLVED_INDEXED', `${rev.doc_code} rev ${rev.revision}`, { jobId });
  return { state: 'INDEXED', flags: [] };
}

/** §10.4 badge precedence: first match wins. */
export function badgeFor(rev, job) {
  if (rev.status === 'SUPERSEDED') return { badge: 'SUPERSEDED', label: '■ SUPERSEDED' };
  if (rev.status === 'RETIRED') return { badge: 'RETIRED', label: '■ RETIRED' };
  if (!job) return { badge: 'NONE', label: '—' };
  if (job.state === 'FAILED') return { badge: 'FAILED', label: '✖ FAILED', error: job.error_code };
  if (job.state === 'NEEDS_REVIEW') return { badge: 'NEEDS_REVIEW', label: '▲ NEEDS REVIEW' };
  const pct = computeProgress(job);
  if (job.state === 'PROCESSING' || job.state === 'VERIFYING') {
    return job.scope === 'DIFF'
      ? { badge: 'REINDEXING', label: `◐ RE-INDEXING ${pct}%`, progress: pct, stage: job.stage }
      : { badge: 'PROCESSING', label: `◐ PROCESSING ${pct}%`, progress: pct, stage: job.stage };
  }
  if (job.state === 'QUEUED') return { badge: 'QUEUED', label: '○ QUEUED', progress: 0 };
  if (job.state === 'INDEXED') {
    if (rev.status === 'SCHEDULED') return { badge: 'SCHEDULED', label: `◔ SCHEDULED — effective ${rev.effective_date}` };
    if (rev.status === 'ACTIVE') return { badge: 'INDEXED', label: '● INDEXED (ACTIVE)' };
    return { badge: 'INDEXED', label: '● INDEXED' };
  }
  return { badge: job.state, label: job.state };
}
