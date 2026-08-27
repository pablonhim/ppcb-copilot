// Answer service — BR-01, BR-04b, BR-05, BR-12, AC-01..AC-07, EC-05/10/16.
//
// The pipeline for one question:
//   permission pre-filter -> cache check -> LV1/LV2/LV3 retrieve -> LLM
//   -> CITATION ENFORCEMENT -> log (always) -> cache store -> return
//
// Citation enforcement lives HERE, not in the prompt, because BR-01 is a system
// guarantee: "Answers without a retrievable source must return the 'no relevant
// clause' response." A model cannot talk its way past this function.
import fs from 'node:fs';
import path from 'node:path';
import { all, one, run } from './db.js';
import { config, REFUSAL_TEXT, resolveRef } from './config.js';
import { retrieve, permittedDocumentIds } from './retrieval.js';
import * as cache from './cache.js';

/**
 * The scope filter as a stable cache key.
 *
 * The semantic cache keys on the question MEANING, and for a long time that was
 * the whole key besides include_old — so a question first asked bank-wide was
 * replayed for the same question asked while narrowed to one department, and the
 * §8.3 scope chips appeared to do nothing to anyone who asked a popular question
 * twice. Scope belongs in the key for the same reason include_old does: it
 * changes which clauses could have been retrieved.
 *
 * Sorted, so chips picked in a different order are the same key and still hit.
 */
function scopeKeyOf(scope = {}) {
  const nums = (v) => (Array.isArray(v) && v.length ? [...v].map(Number).sort((a, b) => a - b) : null);
  const d = nums(scope.deptIds);
  const t = nums(scope.docTypeIds);
  const f = scope.effectiveFrom || null;
  if (!d && !t && !f) return '';   // unnarrowed — the common case
  return JSON.stringify({ d, t, f });
}
/**
 * The scope a question was asked under, resolved to names. Returns null when
 * nothing was narrowed.
 *
 * The ids in qa_logs.scope_json mean nothing to a reader, and a refusal that
 * cannot name the filter that produced it is actively misleading: asked with
 * only Compliance selected, "visa" refuses, while the same question with no
 * scope cites an all-staff Card Business guideline. Both answers are correct;
 * the screen said "NO RELEVANT CLAUSE FOUND" without ever saying it had been
 * looking in one department. Reopening it from history made that worse, because
 * the chip bar still showed whatever is selected NOW.
 */
export function scopeSummary(scope) {
  let s = scope;
  if (typeof s === 'string') { try { s = JSON.parse(s || '{}'); } catch { s = {}; } }
  s = s || {};
  const ids = (v) => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isFinite(n)) : []);
  const deptIds = ids(s.deptIds);
  const typeIds = ids(s.docTypeIds);
  const effectiveFrom = s.effectiveFrom || null;
  if (!deptIds.length && !typeIds.length && !effectiveFrom) return null;

  const names = (table, list) => (list.length
    ? all(`SELECT name FROM ${table} WHERE id IN (${list.map(() => '?').join(',')}) ORDER BY name`, ...list)
      .map((r) => r.name)
    : []);
  const deptNames = names('departments', deptIds);
  const typeNames = names('doc_types', typeIds);

  const parts = [];
  if (deptNames.length) parts.push(deptNames.join(', '));
  if (typeNames.length) parts.push(typeNames.join(', '));
  if (effectiveFrom) parts.push(`effective from ${effectiveFrom}`);
  return { deptNames, typeNames, effectiveFrom, label: parts.join(' · ') };
}

import { generateAnswer, priceOf, providerName } from './llm.js';
import { audit } from './audit.js';

const nowIso = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

function citationOf(c) {
  return {
    chunkId: c.chunkId, revisionId: c.revisionId, documentId: c.documentId,
    docCode: c.docCode, docTitle: c.docTitle, revision: c.revision,
    clauseNo: c.clauseNo, heading: c.heading || null,
    isOld: !!c.isOld, supersededDate: c.supersededDate || null,
    replacedBy: c.replacedByLabel || null,
    score: c.rerankScore,
    excerpt: c.text.length > 420 ? `${c.text.slice(0, 420)}…` : c.text,
  };
}

const KB = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/**
 * B2: "click a cited clause to view the original source text (and open the
 * source file)". Resolves the attached file behind a revision, so an answer can
 * list its reference documents the way a report lists its bibliography.
 *
 * Download is gated three ways, per §9.0: the DOC.DOWNLOAD key, the asker's
 * document access, and the per-document `downloadable` switch that lets a
 * sensitive policy be view-in-app-only.
 */
export function referenceFor(revisionId, principal) {
  const rev = one(
    `SELECT r.id AS revision_id, r.revision, r.status, r.effective_date, r.file_ref,
            d.id AS document_id, d.doc_code, d.title, d.downloadable,
            dep.name AS dept_name, dt.name AS doc_type_name,
            (SELECT COUNT(*) FROM chunks c WHERE c.revision_id = r.id AND c.level = 3) AS clause_count
       FROM revisions r JOIN documents d ON d.id = r.document_id
       JOIN departments dep ON dep.id = d.dept_id
       JOIN doc_types dt ON dt.id = d.doc_type_id
      WHERE r.id = ?`, revisionId);
  if (!rev) return null;

  let file = null;
  if (rev.file_ref) {
    const abs = resolveRef(rev.file_ref);
    const ext = path.extname(abs).toLowerCase().replace('.', '') || 'file';
    let bytes = null;
    try { bytes = fs.statSync(abs).size; } catch { bytes = null; }
    file = {
      name: path.basename(abs),
      kind: ext.toUpperCase(),
      size: bytes === null ? null : KB(bytes),
      missing: bytes === null,
    };
  }
  const mayDownload = !!principal?.perms?.includes('DOC.DOWNLOAD') && !!rev.downloadable && !file?.missing;
  return {
    documentId: rev.document_id, revisionId: rev.revision_id,
    docCode: rev.doc_code, title: rev.title, revision: rev.revision, status: rev.status,
    deptName: rev.dept_name, docTypeName: rev.doc_type_name,
    effectiveDate: rev.effective_date, clauseCount: rev.clause_count,
    file,
    canDownload: mayDownload,
    // Explains the button state instead of just disabling it silently.
    downloadNote: file?.missing ? 'source file not available on this server'
      : !rev.downloadable ? 'download disabled for this document — view in app only'
        : !principal?.perms?.includes('DOC.DOWNLOAD')
          ? 'your role cannot download source files — ask an administrator if you need it'
          : null,
  };
}

/** One reference entry per distinct cited document, in citation order. */
function buildReferences(citations, principal) {
  const seen = new Set();
  const out = [];
  for (const c of citations) {
    if (seen.has(c.revisionId)) continue;
    seen.add(c.revisionId);
    const ref = referenceFor(c.revisionId, principal);
    if (ref) out.push({ ...ref, citedClauses: citations.filter((x) => x.revisionId === c.revisionId).map((x) => x.clauseNo) });
  }
  return out;
}

/**
 * Documents that the retriever ranked but did not end up citing. Useful on a
 * broad query ("loan"), where the answer quotes one clause but several other
 * permitted documents are plainly relevant. All of these already passed the
 * permission pre-filter, so listing them leaks nothing.
 */
function buildRelated(ranked, citedRevisionIds, principal, limit = 5) {
  const seen = new Set(citedRevisionIds);
  const out = [];
  // Only list documents that actually matched: a floor below the refusal
  // threshold, so a broad query surfaces genuinely related files without
  // padding the list with noise.
  const floor = config.retrieval.refusalThreshold * 0.55;
  for (const c of ranked || []) {
    if (seen.has(c.revisionId)) continue;
    if ((c.rerankScore ?? 0) < floor) continue;
    seen.add(c.revisionId);
    const ref = referenceFor(c.revisionId, principal);
    if (!ref) continue;
    out.push({ ...ref, matchedClause: c.clauseNo, matchedHeading: c.heading || null,
      score: Number((c.rerankScore ?? 0).toFixed(4)), isOld: !!c.isOld });
    if (out.length >= limit) break;
  }
  return out;
}

// ---------------------------------------------------------------- conversations
const titleFrom = (q) => {
  const t = String(q).replace(/\s+/g, ' ').trim();
  return t.length <= 58 ? t : `${t.slice(0, 55)}…`;
};

export function listConversations(principal, limit = 60) {
  return all(
    `SELECT c.id, c.title, c.created_at, c.updated_at,
            (SELECT COUNT(*) FROM qa_logs q WHERE q.conversation_id = c.id) AS turns
       FROM conversations c
      WHERE c.user_id = ? ORDER BY c.updated_at DESC LIMIT ?`, principal.id, limit);
}

/** Full transcript of one conversation — own conversations only (BR-12). */
export function conversationMessages(principal, conversationId) {
  const conv = one('SELECT * FROM conversations WHERE id = ? AND user_id = ?', conversationId, principal.id);
  if (!conv) throw Object.assign(new Error('conversation not found'), { status: 404 });
  const rows = all(
    `SELECT id, question, answer, citations_json, cited_revision_ids, cache_hit, refused,
            cost, tokens_in, tokens_out, latency_ms, trace_json, created_at
       FROM qa_logs WHERE conversation_id = ? AND user_id = ? ORDER BY id`, conversationId, principal.id);
  return {
    conversation: conv,
    messages: rows.map((r) => {
      const citations = JSON.parse(r.citations_json || '[]');
      return {
        qaLogId: r.id, question: r.question, answer: r.answer, citations,
        references: buildReferences(citations, principal),
        related: [],
        refused: !!r.refused, cacheHit: !!r.cache_hit,
        cost: r.cost, tokensIn: r.tokens_in, tokensOut: r.tokens_out,
        latencyMs: r.latency_ms, createdAt: r.created_at,
        trace: JSON.parse(r.trace_json || '{}'),
        revisedSince: revisedSince(JSON.parse(r.cited_revision_ids || '[]')),
      };
    }),
  };
}

const FOLLOWUP_OPENERS = /^(and|also|what about|how about|what if|why|why not|then|ok|okay|so|but|does that|is that|can it|does it|what else|anything else|more|and for|for)\b/i;

/**
 * A chat UI invites elliptical follow-ups ("what about premium cards?"), which a
 * stateless retriever cannot answer — the words that matter are in the PREVIOUS
 * turn. When a message looks like a follow-up, retrieval runs against the
 * previous question plus the new one. The answer still cites only real clauses,
 * and the expansion is reported in the trace so it is never invisible.
 */
export function expandFollowUp(message, priorQuestions) {
  const prior = (priorQuestions || []).filter(Boolean);
  if (!prior.length) return { query: message, followUp: null };
  const words = String(message).trim().split(/\s+/).filter(Boolean);
  const looksElliptical = FOLLOWUP_OPENERS.test(message.trim()) || words.length <= 5;
  if (!looksElliptical) return { query: message, followUp: null };
  const context = prior[prior.length - 1];
  return {
    query: `${context} ${message}`,
    followUp: { expandedWith: context, reason: FOLLOWUP_OPENERS.test(message.trim()) ? 'follow-up phrasing' : 'very short message' },
  };
}

function logQa(principal, payload) {
  const info = run(
    `INSERT INTO qa_logs (user_id, question, answer, cited_chunk_ids, cited_revision_ids,
        citations_json, tokens_in, tokens_out, cost, cache_hit, refused, include_old,
        scope_json, latency_ms, trace_json, provider, conversation_id)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    principal.id, payload.question, payload.answer,
    JSON.stringify(payload.citations.map((c) => c.chunkId)),
    JSON.stringify([...new Set(payload.citations.map((c) => c.revisionId))]),
    JSON.stringify(payload.citations),
    payload.tokensIn, payload.tokensOut, payload.cost,
    payload.cacheHit ? 1 : 0, payload.refused ? 1 : 0, payload.includeOld ? 1 : 0,
    JSON.stringify(payload.scope || {}), payload.latencyMs,
    JSON.stringify(payload.trace || {}), payload.provider, payload.conversationId ?? null);
  const id = Number(info.lastInsertRowid);
  // BR-05: every Q&A event is audited with user, question, sources and cost.
  audit(principal, 'QA', payload.refused ? 'ANSWER_REFUSED' : (payload.cacheHit ? 'ANSWER_CACHED' : 'ANSWER_GENERATED'),
    `qa:${id}`, {
      question: payload.question,
      citedChunkIds: payload.citations.map((c) => c.chunkId),
      citations: payload.citations.map((c) => `${c.docCode} ${c.clauseNo}`),
      cost: payload.cost, tokensIn: payload.tokensIn, tokensOut: payload.tokensOut,
      cacheHit: !!payload.cacheHit, refused: !!payload.refused,
    });
  return id;
}

/**
 * Answer one question as one user.
 * @returns {{qaLogId, answer, citations, olderVersions, refused, cacheHit, trace, cost}}
 */
export async function ask(principal, question, {
  includeOld = false, scope = {}, bypassCache = false, conversationId = null, newConversation = false,
} = {}) {
  const t0 = Date.now();
  const message = (question || '').trim();
  if (!message) throw Object.assign(new Error('question is required'), { status: 400 });

  // ---- conversation (chat UI); the admin UI simply omits it ----------------
  let convId = null;
  let priorQuestions = [];
  if (conversationId && !newConversation) {
    const conv = one('SELECT id FROM conversations WHERE id = ? AND user_id = ?', conversationId, principal.id);
    if (!conv) throw Object.assign(new Error('conversation not found'), { status: 404 });
    convId = conv.id;
    priorQuestions = all(
      `SELECT question FROM qa_logs WHERE conversation_id = ? AND user_id = ? ORDER BY id DESC LIMIT 2`,
      convId, principal.id).map((r) => r.question).reverse();
  } else if (conversationId === 'new' || newConversation || conversationId === null) {
    // Only the chat client passes a conversation; a null id from the admin UI
    // must not silently create one, so it is created lazily below only when the
    // caller asked for chat behaviour.
  }
  const wantsConversation = newConversation || (conversationId !== null && conversationId !== undefined);
  if (wantsConversation && !convId) {
    convId = Number(run('INSERT INTO conversations (user_id, title) VALUES (?,?)',
      principal.id, titleFrom(message)).lastInsertRowid);
  }

  // ---- follow-up expansion -------------------------------------------------
  const { query: q, followUp } = expandFollowUp(message, priorQuestions);

  const permitted = permittedDocumentIds(principal);

  // ---- cache check (before any retrieval or model call) -------------------
  // bypassCache is used by the evaluation runner only: an accuracy exam has to
  // measure the retrieval + answer path, and a cached paraphrase would measure
  // the cache instead. It is not reachable from the HTTP API.
  const scopeKey = scopeKeyOf(scope);
  const hit = bypassCache
    ? { hit: false, reason: 'BYPASSED' }
    : cache.lookup(q, permitted, { includeOld, scopeKey });
  if (hit.hit) {
    // The related-documents list is recomputed rather than cached. Retrieval is
    // local and costs no tokens (~10ms), so the same question keeps showing the
    // same related files on a replay instead of losing the section — and the
    // list stays correct for THIS asker's permitted set rather than the original
    // asker's. The expensive part a cache exists to avoid, the model call, is
    // still skipped.
    let related = [];
    try {
      const r = retrieve(principal, q, { includeOld, scope });
      related = buildRelated(r.allRanked, hit.entry.citedRevisionIds || [], principal);
    } catch { related = []; }
    const latencyMs = Date.now() - t0;
    const qaLogId = logQa(principal, {
      question: message, conversationId: convId, answer: hit.entry.answer, citations: hit.entry.citations,
      tokensIn: 0, tokensOut: 0, cost: 0, cacheHit: true, refused: false,
      includeOld, scope, latencyMs,
      trace: { followUp, cache: { hit: true, similarity: hit.similarity, entryId: hit.entry.id,
        originalQuestion: hit.entry.originalQuestion } },
      provider: 'cache',
    });
    return {
      qaLogId, answer: hit.entry.answer, citations: hit.entry.citations,
      olderVersions: hit.entry.olderVersions || [],
      // Rebuilt per asker, never cached: the file/download decision depends on
      // WHO is asking (DOC.DOWNLOAD, their access, the per-document switch).
      references: buildReferences(hit.entry.citations, principal),
      related,
      refused: false, cacheHit: true, cacheSimilarity: hit.similarity,
      originalQuestion: hit.entry.originalQuestion,
      cost: 0, tokensIn: 0, tokensOut: 0, latencyMs,
      conversationId: convId, followUp,
      trace: { followUp, cache: { hit: true, similarity: hit.similarity } },
    };
  }

  // ---- retrieval ----------------------------------------------------------
  const { clauses, olderVersions, trace, allRanked } = retrieve(principal, q, { includeOld, scope });
  trace.cache = { hit: false, reason: hit.reason, similarity: hit.similarity ?? null };
  trace.followUp = followUp;

  // EC-05 / EC-10 / AC-05: nothing retrievable -> refuse. We do NOT reveal that
  // a restricted document exists, and we do not call the model at all.
  if (!clauses.length) {
    const latencyMs = Date.now() - t0;
    const scoped = scopeSummary(scope);
    const answer = [
      REFUSAL_TEXT,
      olderVersions.length && !includeOld
        ? 'An older, superseded version of a related document exists — enable "Include old versions" to see it.'
        : null,
      // Without this the screen says the policy does not exist when what really
      // happened is that the search was pointed at one department.
      scoped
        ? `The search was narrowed to ${scoped.label} — clear the scope filter to search`
          + ' everything you are permitted to see.'
        : null,
    ].filter(Boolean).join(' ');
    const qaLogId = logQa(principal, {
      question: message, conversationId: convId, answer, citations: [], tokensIn: 0, tokensOut: 0, cost: 0,
      cacheHit: false, refused: true, includeOld, scope, latencyMs, trace, provider: providerName(),
    });
    return { qaLogId, conversationId: convId, followUp, answer, citations: [],
      olderVersions: olderVersions.map(citationOf), references: [], related: [],
      refused: true, cacheHit: false, cost: 0, tokensIn: 0, tokensOut: 0, latencyMs, trace,
      scope: scoped };
  }

  // ---- generation ---------------------------------------------------------
  const gen = await generateAnswer(q, clauses, { includeOld });

  // ---- CITATION ENFORCEMENT (BR-01) --------------------------------------
  // Only references that point at a clause we actually retrieved may become
  // citations. Anything else is dropped, which is how AC-05 "zero fabricated
  // citations" is guaranteed rather than hoped for.
  const validRefs = (gen.usedRefs || [])
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= clauses.length);
  let citations = [...new Set(validRefs)].map((n) => citationOf(clauses[n - 1]));
  let refused = gen.refused;
  let answerText = gen.answer;

  if (!refused && !citations.length) {
    // The model produced prose but named no usable clause. BR-01 leaves one
    // legal outcome, and it is not "publish it anyway".
    refused = true;
    answerText = REFUSAL_TEXT;
    audit(principal, 'QA', 'CITATION_ENFORCEMENT_REFUSAL', 'br-01',
      { question: message, retrievalQuery: q === message ? undefined : q,
        modelRefs: gen.usedRefs || [], retrieved: clauses.length });
  }
  if (refused) { answerText = answerText || REFUSAL_TEXT; citations = []; }

  const tokensIn = gen.tokensIn || 0;
  const tokensOut = gen.tokensOut || 0;
  const cost = Number(priceOf(tokensIn, tokensOut).toFixed(6));
  const latencyMs = Date.now() - t0;

  const qaLogId = logQa(principal, {
    question: message, conversationId: convId, answer: answerText, citations, tokensIn, tokensOut, cost,
    cacheHit: false, refused, includeOld, scope, latencyMs, trace, provider: gen.provider,
  });

  // ---- cache store (refusals are never cached; see cache.js) --------------
  const olderList = olderVersions.map(citationOf);
  const cacheId = cache.store({
    question: q, answer: answerText, citations,
    citedChunkIds: citations.map((c) => c.chunkId),
    citedRevisionIds: [...new Set(citations.map((c) => c.revisionId))],
    citedDocumentIds: [...new Set(citations.map((c) => c.documentId))],
    olderVersions: olderList,
    includeOld, scopeKey, refused, tokensIn, tokensOut, cost,
  });

  if (convId) run("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?", convId);
  return {
    qaLogId, conversationId: convId, followUp,
    answer: answerText, citations,
    olderVersions: olderList,
    // B2 / §8.1 "Open / download source file": the documents behind the answer,
    // with their attached files, plus other relevant permitted documents.
    references: buildReferences(citations, principal),
    related: buildRelated(allRanked, citations.map((c) => c.revisionId), principal),
    refused, cacheHit: false, cost, tokensIn, tokensOut, latencyMs,
    provider: gen.provider, model: gen.model || null, cached: !!cacheId, trace,
  };
}

// ---------------------------------------------------------------- history (BR-12)
/**
 * A user-scoped view over qa_logs. Users see ONLY their own (B8), cannot delete
 * (audit integrity), and every item is checked for "source revised since".
 */
export function history(principal, { q = null, limit = 100 } = {}) {
  const params = [principal.id];
  let sql = `SELECT id, question, answer, citations_json, cited_revision_ids, cache_hit, refused,
                    cost, created_at, latency_ms
               FROM qa_logs WHERE user_id = ?`;
  if (q) { sql += ' AND (question LIKE ? OR answer LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }
  sql += ' ORDER BY id DESC LIMIT ?'; params.push(limit);
  const rows = all(sql, ...params);

  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);

  return rows.map((r) => {
    const revIds = JSON.parse(r.cited_revision_ids || '[]');
    const stale = revisedSince(revIds);
    const day = (r.created_at || '').slice(0, 10);
    const group = day === today ? 'Today' : day === yesterday ? 'Yesterday' : day >= weekAgo ? 'This week' : 'Earlier';
    const badges = [];
    if (r.refused) badges.push('NO_CLAUSE');
    else if (r.cache_hit) badges.push('CACHED');
    else badges.push('ANSWERED');
    if (stale.length) badges.push('SOURCE_REVISED_SINCE');
    return {
      id: r.id, question: r.question, createdAt: r.created_at, group, badges,
      citationCount: JSON.parse(r.citations_json || '[]').length,
      cost: r.cost, latencyMs: r.latency_ms, revisedSince: stale,
    };
  });
}

/** EC-16: has any cited revision been superseded since the answer was given? */
export function revisedSince(revisionIds) {
  if (!revisionIds?.length) return [];
  const out = [];
  for (const id of revisionIds) {
    const rev = one(
      `SELECT r.id, r.revision, r.status, r.document_id, d.doc_code, d.title
         FROM revisions r JOIN documents d ON d.id = r.document_id WHERE r.id = ?`, id);
    if (!rev) continue;
    if (rev.status === 'SUPERSEDED' || rev.status === 'RETIRED') {
      const current = one(
        `SELECT revision FROM revisions WHERE document_id = ? AND status = 'ACTIVE'`, rev.document_id);
      out.push({ docCode: rev.doc_code, title: rev.title, citedRevision: rev.revision,
        currentRevision: current ? current.revision : null, citedStatus: rev.status });
    }
  }
  return out;
}

/** Reopen one history item — shown exactly as answered then (immutable). */
export function reopen(principal, qaLogId) {
  const row = one('SELECT * FROM qa_logs WHERE id = ? AND user_id = ?', qaLogId, principal.id);
  if (!row) throw Object.assign(new Error('not found in your history'), { status: 404 });
  const revIds = JSON.parse(row.cited_revision_ids || '[]');
  const stale = revisedSince(revIds);
  const citations = JSON.parse(row.citations_json || '[]');
  return {
    id: row.id, question: row.question, answer: row.answer,
    citations,
    // Re-resolved now, so a reopened answer reflects today's download rights and
    // today's file availability rather than what was true when it was answered.
    references: buildReferences(citations, principal),
    related: [],
    refused: !!row.refused, cacheHit: !!row.cache_hit, createdAt: row.created_at,
    // The original measurements, so a reopened answer shows what it actually
    // cost and how long it actually took — not zeros.
    cost: row.cost, tokensIn: row.tokens_in, tokensOut: row.tokens_out,
    latencyMs: row.latency_ms, provider: row.provider,
    trace: JSON.parse(row.trace_json || '{}'),
    revisedSince: stale,
    scope: scopeSummary(row.scope_json),
    banner: stale.length
      ? `Policy revised since this answer (${stale.map((s) => `${s.docCode} Rev ${s.citedRevision} → ${s.currentRevision ?? 'retired'}`).join('; ')}) — re-ask for the current rule.`
      : null,
  };
}

// ---------------------------------------------------------------- feedback (§10.5.5)
export function recordFeedback(principal, qaLogId, vote, comment) {
  const qa = one('SELECT * FROM qa_logs WHERE id = ? AND user_id = ?', qaLogId, principal.id);
  if (!qa) throw Object.assign(new Error('answer not found in your history'), { status: 404 });
  run('INSERT INTO feedback (qa_log_id, user_id, vote, comment) VALUES (?,?,?,?)',
    qaLogId, principal.id, vote === 'UP' ? 'UP' : 'DOWN', comment || null);
  audit(principal, 'FEEDBACK', vote === 'UP' ? 'THUMBS_UP' : 'THUMBS_DOWN', `qa:${qaLogId}`, { comment: comment || null });
  return vote === 'DOWN' ? checkEscalation(qa) : { escalated: [] };
}

/**
 * Escalation rule: 3 x thumbs-down on answers citing the same clause within
 * 7 days -> auto-flag that clause for the owning Doc Manager.
 */
function checkEscalation(qa) {
  const clauseIds = JSON.parse(qa.cited_chunk_ids || '[]');
  const since = new Date(Date.now() - config.feedback.windowDays * 86400000)
    .toISOString().replace('T', ' ').slice(0, 19);
  const escalated = [];
  for (const chunkId of clauseIds) {
    const n = one(
      `SELECT COUNT(*) c FROM feedback f JOIN qa_logs q ON q.id = f.qa_log_id
        WHERE f.vote = 'DOWN' AND f.created_at >= ? AND q.cited_chunk_ids LIKE ?`,
      since, `%${chunkId}%`).c;
    if (n >= config.feedback.downvoteThreshold) {
      const info = one(
        `SELECT c.clause_no, d.doc_code, d.title, d.owner_user_id, u.full_name AS owner
           FROM chunks c JOIN revisions r ON r.id = c.revision_id
           JOIN documents d ON d.id = r.document_id
           LEFT JOIN users u ON u.id = d.owner_user_id
          WHERE c.id = ?`, chunkId);
      if (info) {
        escalated.push({ ...info, downvotes: n, windowDays: config.feedback.windowDays });
        audit(null, 'FEEDBACK', 'CLAUSE_ESCALATED', `${info.doc_code} ${info.clause_no}`,
          { downvotes: n, windowDays: config.feedback.windowDays, notified: info.owner });
      }
    }
  }
  return { escalated };
}

export const escalations = () => all(
  `SELECT target, detail_json, created_at FROM audit_log
    WHERE category='FEEDBACK' AND action='CLAUSE_ESCALATED' ORDER BY id DESC LIMIT 50`);

// ---------------------------------------------------------------- dashboard
export function usageStats() {
  const totals = one(
    `SELECT COUNT(*) questions, COALESCE(SUM(cost),0) cost,
            COALESCE(SUM(tokens_in),0) tin, COALESCE(SUM(tokens_out),0) tout,
            COALESCE(SUM(cache_hit),0) hits, COALESCE(SUM(refused),0) refused,
            COALESCE(AVG(latency_ms),0) avg_latency
       FROM qa_logs`);
  const byDept = all(
    `SELECT dep.name AS dept, COUNT(*) questions, COALESCE(SUM(q.cost),0) cost
       FROM qa_logs q JOIN user_departments ud ON ud.user_id = q.user_id
       JOIN departments dep ON dep.id = ud.dept_id
      GROUP BY dep.id ORDER BY questions DESC`);
  /* By MONTH, not by day. A bank reads cost per month, and a two-week window
   * cannot show the thing this panel exists to evidence: whether the
   * hierarchical index keeps cost flat as the corpus grows. Tokens travel with
   * the cost because the price is derived from them — showing one without the
   * other leaves nobody able to check the arithmetic. */
  const byMonth = all(
    `SELECT substr(created_at,1,7) month, COUNT(*) questions,
            COALESCE(SUM(cost),0) cost, COALESCE(SUM(cache_hit),0) hits,
            COALESCE(SUM(tokens_in),0) tokensIn, COALESCE(SUM(tokens_out),0) tokensOut
       FROM qa_logs GROUP BY month ORDER BY month DESC LIMIT 12`);
  const avgChunks = one(
    `SELECT COALESCE(AVG(n),0) a FROM (
        SELECT json_array_length(citations_json) n FROM qa_logs WHERE refused = 0 AND cache_hit = 0)`);
  return {
    questions: totals.questions,
    cost: Number(totals.cost.toFixed(6)),
    tokensIn: totals.tin, tokensOut: totals.tout,
    cacheHits: totals.hits,
    cacheHitRate: totals.questions ? Number((totals.hits / totals.questions).toFixed(4)) : 0,
    refusals: totals.refused,
    avgLatencyMs: Math.round(totals.avg_latency),
    avgChunksPerAnswer: Number(avgChunks.a.toFixed(2)),
    costPerAnswer: totals.questions ? Number((totals.cost / totals.questions).toFixed(6)) : 0,
    byDept, byMonth,
  };
}
