// Retrieval — Epic C, §9.1 enforcement, BR-08/09/10 version handling.
//
// Order of operations is load-bearing and matches the spec exactly:
//   1. resolve the permitted document set (union of access rules)
//   2. PRE-FILTER every index level to that set  <-- Wall 3: restricted text
//      never enters the prompt, because it never leaves the database
//   3. LV1 narrow (documents) -> LV2 narrow (chapters) -> LV3 hybrid + rerank
//   4. cap at 3-5 clauses (C2 / AC-03)
// Superseded content lives in a separate ARCHIVE index (BR-08) and can never
// compete with current content; it is only ever returned in a separate list.
import { all, one } from './db.js';
import { config } from './config.js';
import { embed, cosine, fromBlob, tokenize } from './embed.js';
import * as bm25 from './bm25.js';

/**
 * §9.1: the union. A user reaches a document if ANY rule matches — their
 * department, OR one of their roles, OR their user id, OR the document is
 * marked all-staff.
 */
export function permittedDocumentIds(principal) {
  const roleIds = all(
    `SELECT r.id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?`,
    principal.id).map((r) => r.id);
  const deptIds = principal.deptIds;
  const rows = all(
    `SELECT DISTINCT document_id, rule_type, target_id FROM doc_access`);
  const ok = new Set();
  for (const r of rows) {
    if (r.rule_type === 'ALL_STAFF') ok.add(r.document_id);
    else if (r.rule_type === 'DEPT' && deptIds.includes(r.target_id)) ok.add(r.document_id);
    else if (r.rule_type === 'ROLE' && roleIds.includes(r.target_id)) ok.add(r.document_id);
    else if (r.rule_type === 'USER' && r.target_id === principal.id) ok.add(r.document_id);
  }
  return ok;
}

const inList = (n) => Array.from({ length: n }, () => '?').join(',');

/** Documents visible to this asker, after scope filters (B3). */
function candidateDocuments(principal, permitted, scope = {}) {
  if (!permitted.size) return [];
  const ids = [...permitted];
  const params = [...ids];
  let sql = `SELECT d.id, d.doc_code, d.title, d.dept_id, d.doc_type_id, d.downloadable,
                    dep.name AS dept_name, dep.code AS dept_code, dt.name AS doc_type_name
               FROM documents d
               JOIN departments dep ON dep.id = d.dept_id
               JOIN doc_types dt ON dt.id = d.doc_type_id
              WHERE d.id IN (${inList(ids.length)})`;
  if (scope.deptIds?.length) { sql += ` AND d.dept_id IN (${inList(scope.deptIds.length)})`; params.push(...scope.deptIds); }
  if (scope.docTypeIds?.length) { sql += ` AND d.doc_type_id IN (${inList(scope.docTypeIds.length)})`; params.push(...scope.docTypeIds); }
  return all(sql, ...params);
}

/** The one revision per document that may answer: status ACTIVE only (BR-02). */
function activeRevisions(docIds, { effectiveFrom = null } = {}) {
  if (!docIds.length) return [];
  const params = [...docIds];
  let sql = `SELECT r.id, r.document_id, r.revision, r.effective_date, r.published_date
               FROM revisions r
              WHERE r.status = 'ACTIVE' AND r.document_id IN (${inList(docIds.length)})`;
  if (effectiveFrom) { sql += ' AND (r.effective_date IS NULL OR r.effective_date >= ?)'; params.push(effectiveFrom); }
  return all(sql, ...params);
}

function archivedRevisions(docIds) {
  if (!docIds.length) return [];
  return all(
    `SELECT r.id, r.document_id, r.revision, r.superseded_date, r.status,
            (SELECT revision FROM revisions x WHERE x.id = r.replaced_by) AS replaced_by_revision
       FROM revisions r
      WHERE r.status IN ('SUPERSEDED','RETIRED') AND r.document_id IN (${inList(docIds.length)})`,
    ...docIds);
}

function chunksFor(revIds, level, indexKind) {
  if (!revIds.length) return [];
  return all(
    `SELECT id, revision_id, level, parent_id, clause_no, heading, ordinal, text, token_count, embedding
       FROM chunks
      WHERE index_kind = ? AND level = ? AND revision_id IN (${inList(revIds.length)})`,
    indexKind, level, ...revIds);
}

const scoreByCosine = (qv, rows) => rows
  .map((r) => ({ row: r, sim: cosine(qv, fromBlob(r.embedding)) }))
  .sort((a, b) => b.sim - a.sim);

/**
 * Reranker. A real deployment puts a cross-encoder here; this is a transparent
 * feature blend (documented stand-in, same seam):
 *   hybrid score + exact-number match + clause-number mention + heading match.
 * Numbers matter disproportionately in policy answers, so they get a bonus.
 */
function rerank(question, candidates) {
  const qNums = (question.match(/\d[\d,.]*/g) || []).map((s) => s.replace(/[,.]$/, ''));
  const qLower = question.toLowerCase();
  const qTokens = new Set(tokenize(question));
  const clauseMentions = [...qLower.matchAll(/(?:article|clause|section)\s*(\d+(?:\.\d+)*)/g)].map((m) => m[1]);
  return candidates.map((c) => {
    let bonus = 0;
    const textLower = c.text.toLowerCase();
    for (const n of qNums) if (n.length > 1 && c.text.includes(n)) bonus += 0.06;
    for (const cm of clauseMentions) if ((c.clauseNo || '').includes(cm)) bonus += 0.25;
    // Clause HEADINGS are the highest-signal text in a policy document: they are
    // the drafter's own summary of the rule ("Suspicious Transaction Reporting",
    // "Credit Limit Assignment"). Score the share of heading concepts the
    // question actually mentions.
    if (c.heading) {
      const h = new Set(tokenize(c.heading));
      const shared = [...h].filter((t) => qTokens.has(t)).length;
      // Count of shared heading concepts, NOT the share of the heading matched.
      // Dividing by heading length rewarded one-word headings: on "what gift
      // value may an employee accept", the 1-word "Entertainment" heading beat
      // the correct 2-word "Gifts Received".
      bonus += Math.min(0.36, 0.13 * shared);
    }
    // Prefer clauses that actually state a rule over cross-references.
    if (/\b(shall|must|may not|is required|limit|maximum|no later than)\b/i.test(textLower)) bonus += 0.03;
    // Title-field weighting (BM25F-style): a question naming a word from the
    // document TITLE is naming the document. "How long must AML records be
    // retained" belongs to the AML policy, not to an identically-headed
    // "Record Retention" clause in the FX guideline.
    const titleTokens = new Set(tokenize(`${c.docTitle} ${c.docCode}`));
    const titleShared = [...titleTokens].filter((t) => qTokens.has(t)).length;
    bonus += Math.min(0.26, 0.13 * titleShared);
    // Document affinity: how well the whole DOCUMENT matched at LV1. Hierarchical
    // retrieval should not throw the document-level signal away after selection —
    // "how long must AML records be retained" must prefer the AML policy over an
    // identically-headed "Record Retention" clause in an FX guideline.
    const affinity = 0.55 * (c.docAffinity ?? 0);
    return {
      ...c,
      rerankScore: Number((c.hybrid + bonus + affinity).toFixed(6)),
      rerankBonus: Number(bonus.toFixed(4)),
      docAffinityTerm: Number(affinity.toFixed(4)),
    };
  }).sort((a, b) => b.rerankScore - a.rerankScore);
}

function hybridScore(question, rows, docsById, revsById, { isOld = false, affinityByRev = null } = {}) {
  const qv = embed(question);
  const idx = bm25.buildIndex(rows.map((r) => ({ id: r.id, text: `${r.clause_no || ''} ${r.heading || ''} ${r.text}` })));
  const kw = bm25.normalizeScores(bm25.score(idx, question));
  const { vectorWeight, bm25Weight } = config.retrieval;
  return rows.map((r) => {
    const vec = cosine(qv, fromBlob(r.embedding));
    const key = kw.get(r.id) || 0;
    const rev = revsById.get(r.revision_id);
    const doc = docsById.get(rev.document_id);
    return {
      chunkId: r.id,
      revisionId: r.revision_id,
      documentId: rev.document_id,
      docCode: doc.doc_code,
      docTitle: doc.title,
      deptName: doc.dept_name,
      docTypeName: doc.doc_type_name,
      downloadable: !!doc.downloadable,
      revision: rev.revision,
      clauseNo: r.clause_no,
      heading: r.heading,
      text: r.text,
      tokenCount: r.token_count,
      vector: Number(vec.toFixed(6)),
      keyword: Number(key.toFixed(6)),
      hybrid: Number((vectorWeight * vec + bm25Weight * key).toFixed(6)),
      docAffinity: affinityByRev ? (affinityByRev.get(r.revision_id) ?? 0) : 0,
      isOld,
      supersededDate: isOld ? rev.superseded_date : null,
      replacedByLabel: isOld && rev.replaced_by_revision ? `Rev ${rev.replaced_by_revision}` : null,
    };
  });
}

/**
 * @returns {{clauses:Array, olderVersions:Array, trace:object, permittedCount:number}}
 */
export function retrieve(principal, question, { includeOld = false, scope = {} } = {}) {
  const t0 = Date.now();
  const permitted = permittedDocumentIds(principal);
  const docs = candidateDocuments(principal, permitted, scope);
  const docsById = new Map(docs.map((d) => [d.id, d]));

  const trace = {
    permittedDocuments: permitted.size,
    afterScopeFilter: docs.length,
    lv1: { in: 0, out: 0, picked: [] },
    lv2: { in: 0, out: 0, picked: [] },
    lv3: { candidates: 0, afterRerank: 0, sent: 0 },
    olderVersions: 0,
    promptTokens: 0,
    ms: 0,
  };

  if (!docs.length) {
    trace.ms = Date.now() - t0;
    return { clauses: [], olderVersions: [], trace, permittedCount: permitted.size };
  }

  // ---- LV1: pick candidate DOCUMENTS from tiny summaries -------------------
  const revs = activeRevisions(docs.map((d) => d.id), scope);
  const revsById = new Map(revs.map((r) => [r.id, r]));
  const lv1 = chunksFor(revs.map((r) => r.id), 1, 'ACTIVE');
  trace.lv1.in = lv1.length;
  const qv = embed(question);
  // LV1 selection is the make-or-break step at corpus scale: if the right
  // document is not in this shortlist, no amount of LV3 skill recovers it.
  // The document TITLE is the strongest available signal for "which document is
  // this question about", so it is weighted as its own field rather than being
  // diluted among a dozen clause headings inside the index key.
  const qTokensLv1 = new Set(tokenize(question));
  const lv1Ranked = lv1.map((r) => {
    const base = cosine(qv, fromBlob(r.embedding));
    const titleTokens = new Set(tokenize(r.heading || ''));
    const shared = [...titleTokens].filter((t) => qTokensLv1.has(t)).length;
    return { row: r, sim: base + Math.min(0.36, 0.12 * shared), titleHits: shared };
  }).sort((a, b) => b.sim - a.sim).slice(0, config.retrieval.lv1TopDocs);
  const pickedRevIds = lv1Ranked.map((x) => x.row.revision_id);
  // Keep the LV1 score per revision: it is the document-level relevance signal
  // used by the reranker (docAffinity), not just a selection filter.
  const affinityByRev = new Map(lv1Ranked.map((x) => [x.row.revision_id, Math.max(0, x.sim)]));
  trace.lv1.out = pickedRevIds.length;
  trace.lv1.picked = lv1Ranked.map((x) => {
    const rev = revsById.get(x.row.revision_id);
    return { docCode: docsById.get(rev.document_id).doc_code, score: Number(x.sim.toFixed(4)) };
  });

  // ---- LV2: pick candidate CHAPTERS inside those documents -----------------
  const lv2 = chunksFor(pickedRevIds, 2, 'ACTIVE');
  trace.lv2.in = lv2.length;
  const lv2Ranked = scoreByCosine(qv, lv2).slice(0, config.retrieval.lv2TopChapters);
  const pickedLv2Ids = new Set(lv2Ranked.map((x) => x.row.id));
  trace.lv2.out = pickedLv2Ids.size;
  trace.lv2.picked = lv2Ranked.map((x) => ({ heading: x.row.heading, score: Number(x.sim.toFixed(4)) }));

  // ---- LV3: hybrid retrieval over the narrowed clause set ------------------
  let lv3 = chunksFor(pickedRevIds, 3, 'ACTIVE').filter((c) => pickedLv2Ids.has(c.parent_id));
  // Safety net: if chapter narrowing left too little, widen to the LV1-selected
  // documents. Narrowing must never manufacture a false "no clause found".
  if (lv3.length < config.retrieval.finalChunks) {
    lv3 = chunksFor(pickedRevIds, 3, 'ACTIVE');
    trace.lv3.widened = true;
  }
  trace.lv3.candidates = lv3.length;

  let scored = hybridScore(question, lv3, docsById, revsById, { affinityByRev })
    .sort((a, b) => b.hybrid - a.hybrid)
    .slice(0, config.retrieval.lv3Candidates);
  let ranked = rerank(question, scored);
  trace.lv3.afterRerank = ranked.length;

  // ---- BR-09/BR-10: older versions, always a separate list ----------------
  const archRevs = archivedRevisions(docs.map((d) => d.id));
  const archRevsById = new Map(archRevs.map((r) => [r.id, r]));
  let older = [];
  if (archRevs.length) {
    const archChunks = chunksFor(archRevs.map((r) => r.id), 3, 'ARCHIVE');
    if (archChunks.length) {
      const archScored = hybridScore(question, archChunks, docsById, archRevsById, { isOld: true })
        .sort((a, b) => b.hybrid - a.hybrid).slice(0, 20);
      older = rerank(question, archScored)
        .filter((c) => c.rerankScore >= config.retrieval.refusalThreshold * 0.75)
        .slice(0, 5);
    }
  }
  trace.olderVersions = older.length;

  // BR-10: old content only competes for ranking when explicitly requested.
  if (includeOld && older.length) {
    ranked = rerank(question, [...ranked, ...older]);
    trace.lv3.oldMerged = true;
  }

  const top = ranked.slice(0, config.retrieval.finalChunks)
    .filter((c) => c.rerankScore >= config.retrieval.refusalThreshold);
  trace.lv3.sent = top.length;
  trace.promptTokens = top.reduce((s, c) => s + c.tokenCount, 0);
  trace.topScore = ranked.length ? ranked[0].rerankScore : 0;
  trace.refusalThreshold = config.retrieval.refusalThreshold;
  trace.ms = Date.now() - t0;

  // allRanked feeds the "related documents" list. It needs enough depth to reach
  // a SECOND document: the top handful of clauses are often all from the same
  // one, so a shallow slice made the related list come back empty on broad
  // queries — exactly when it is most useful.
  return { clauses: top, olderVersions: older, trace, permittedCount: permitted.size,
    allRanked: ranked.slice(0, 40) };
}

/**
 * §8.3 scope chips: "Generated per user, never hardcoded" — the user permitted
 * set intersected with document metadata. A collection they cannot access never
 * appears as a chip.
 */
export function scopeChips(principal) {
  const permitted = permittedDocumentIds(principal);
  if (!permitted.size) return { departments: [], docTypes: [] };
  const ids = [...permitted];
  const departments = all(
    `SELECT dep.id, dep.code, dep.name, COUNT(*) n FROM documents d
       JOIN departments dep ON dep.id = d.dept_id
      WHERE d.id IN (${inList(ids.length)}) GROUP BY dep.id ORDER BY dep.name`, ...ids);
  const docTypes = all(
    `SELECT dt.id, dt.code, dt.name, COUNT(*) n FROM documents d
       JOIN doc_types dt ON dt.id = d.doc_type_id
      WHERE d.id IN (${inList(ids.length)}) GROUP BY dt.id ORDER BY dt.name`, ...ids);
  return { departments, docTypes };
}
