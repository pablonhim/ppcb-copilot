// Semantic cache — §10.6, and Wall 4 of the security methodology.
// "Pay the expert once per question-meaning; every repeat of the same meaning is
//  served from the notebook for free."
//
// The four safety principles are implemented as four independent gates in
// lookup(). None of them is a setting — per §8.5, permission scoping "is not a
// setting: a built-in seatbelt, cannot be switched off".
import { all, one, run } from './db.js';
import { config } from './config.js';
import { embed, cosine, toBlob, fromBlob, normalize } from './embed.js';

const nowIso = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const plusDays = (d) => new Date(Date.now() + d * 86400000).toISOString().replace('T', ' ').slice(0, 19);

/**
 * @param {string} question
 * @param {Set<number>|number[]} permittedDocIds  documents this asker may see
 * @returns {{hit:boolean, reason?:string, similarity?:number, entry?:object}}
 */
export function lookup(question, permittedDocIds, { includeOld = false, scopeKey = '' } = {}) {
  if (!config.cache.enabled) return { hit: false, reason: 'DISABLED' };
  const permitted = permittedDocIds instanceof Set ? permittedDocIds : new Set(permittedDocIds);
  const qv = embed(question);

  const rows = all(
    `SELECT * FROM answer_cache
      WHERE invalidated_at IS NULL          -- gate 2: freshness wall (BR-06)
        AND expires_at > ?                  -- gate 4: 30-day TTL
        AND include_old = ?
        AND scope_key = ?                   -- a narrowed ask is a different question`,
    nowIso(), includeOld ? 1 : 0, scopeKey);

  let best = null;
  let bestSim = -1;
  let blockedByPermission = 0;

  for (const r of rows) {
    const sim = cosine(qv, fromBlob(r.embedding));
    if (sim <= bestSim) continue;
    // gate 1: permission wall (BR-04b). The asker must be able to see EVERY
    // cited document, or this entry does not exist as far as they are concerned.
    const cited = JSON.parse(r.perm_doc_ids || '[]');
    if (!cited.every((id) => permitted.has(id))) { blockedByPermission++; continue; }
    best = r; bestSim = sim;
  }

  // gate 3: when unsure, pay. Borderline similarity is a MISS, not a guess.
  if (!best || bestSim < config.cache.similarity) {
    return { hit: false, reason: best ? 'BELOW_THRESHOLD' : (blockedByPermission ? 'PERMISSION_SCOPED_MISS' : 'NO_CANDIDATE'),
      similarity: best ? Number(bestSim.toFixed(4)) : null, blockedByPermission };
  }

  run('UPDATE answer_cache SET hits = hits + 1 WHERE id = ?', best.id);
  return {
    hit: true,
    similarity: Number(bestSim.toFixed(4)),
    entry: {
      id: best.id,
      answer: best.answer,
      citations: JSON.parse(best.citations_json),
      // BR-09: the separate "Older versions" list must survive a cache hit, or
      // the same question shows the strip on the first ask and loses it on the
      // second. Stored with the entry, so replaying it costs nothing.
      olderVersions: JSON.parse(best.older_json || '[]'),
      citedChunkIds: JSON.parse(best.cited_chunk_ids),
      citedRevisionIds: JSON.parse(best.cited_revision_ids),
      originalQuestion: best.question,
      createdAt: best.created_at,
      hits: best.hits + 1,
    },
  };
}

/**
 * Store a freshly generated answer.
 * Refusals are deliberately NOT cached: a refusal cites nothing, so it would
 * carry an empty permission scope and be served to every user — including one
 * who CAN see a document that answers the question. Cheap to regenerate, unsafe
 * to share.
 */
export function store({ question, answer, citations, citedChunkIds, citedRevisionIds,
  citedDocumentIds, olderVersions = [], includeOld = false, scopeKey = '', refused = false,
  tokensIn = 0, tokensOut = 0, cost = 0 }) {
  if (!config.cache.enabled || refused) return null;
  if (!citedDocumentIds || !citedDocumentIds.length) return null;
  // The permission scope must cover the older-versions strip too, not just the
  // citations — otherwise replaying it could show an archived clause to someone
  // whose access to that document was narrowed. Widening the key set only ever
  // makes the gate stricter.
  const scope = [...new Set([...citedDocumentIds, ...olderVersions.map((o) => o.documentId).filter(Boolean)])];
  const info = run(
    `INSERT INTO answer_cache (question, question_norm, embedding, answer, citations_json,
        older_json, cited_chunk_ids, cited_revision_ids, perm_doc_ids, include_old, scope_key,
        refused, tokens_in, tokens_out, cost, expires_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    question, normalize(question), toBlob(embed(question)), answer,
    JSON.stringify(citations), JSON.stringify(olderVersions),
    JSON.stringify(citedChunkIds), JSON.stringify(citedRevisionIds),
    JSON.stringify(scope), includeOld ? 1 : 0, scopeKey, 0,
    tokensIn, tokensOut, cost, plusDays(config.cache.ttlDays));
  return Number(info.lastInsertRowid);
}

/**
 * BR-06 / BR-04c: kill every entry citing this document. Called INSIDE the
 * publish/retire/access transaction, never as a later cleanup job — so the
 * revised-first, cache-cleared-before-visible ordering of EC-08 holds.
 */
export function invalidateForDocument(documentId, reason) {
  const rows = all(`SELECT id, perm_doc_ids FROM answer_cache WHERE invalidated_at IS NULL`);
  let n = 0;
  for (const r of rows) {
    const ids = JSON.parse(r.perm_doc_ids || '[]');
    if (ids.includes(documentId)) {
      run('UPDATE answer_cache SET invalidated_at = ?, invalidated_reason = ? WHERE id = ?',
        nowIso(), reason, r.id);
      n++;
    }
  }
  return n;
}

export function clearAll(reason = 'manual clear') {
  const info = run(
    `UPDATE answer_cache SET invalidated_at = ?, invalidated_reason = ? WHERE invalidated_at IS NULL`,
    nowIso(), reason);
  return Number(info.changes);
}

export function stats() {
  const live = one(
    `SELECT COUNT(*) entries, COALESCE(SUM(hits),0) hits FROM answer_cache
      WHERE invalidated_at IS NULL AND expires_at > ?`, nowIso());
  const total = one(`SELECT COUNT(*) c FROM answer_cache`);
  const invalid = one(`SELECT COUNT(*) c FROM answer_cache WHERE invalidated_at IS NOT NULL`);
  const qa = one(`SELECT COUNT(*) total, COALESCE(SUM(cache_hit),0) hits FROM qa_logs`);
  const savedTokens = one(
    `SELECT COALESCE(SUM(tokens_in + tokens_out),0) t FROM answer_cache WHERE hits > 0`);
  return {
    liveEntries: live.entries,
    totalEntries: total.c,
    invalidatedEntries: invalid.c,
    servedFromCache: qa.hits,
    totalQuestions: qa.total,
    hitRate: qa.total ? Number((qa.hits / qa.total).toFixed(4)) : 0,
    ttlDays: config.cache.ttlDays,
    similarityThreshold: config.cache.similarity,
    approxTokensAvoided: savedTokens.t,
  };
}

export const listEntries = (limit = 100) => all(
  `SELECT id, question, hits, created_at, expires_at, invalidated_at, invalidated_reason,
          perm_doc_ids, cost FROM answer_cache ORDER BY id DESC LIMIT ?`, limit);
