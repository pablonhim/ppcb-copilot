// BM25 keyword scoring — the other half of the hybrid retrieval in Epic C / C2.
// Deck slide 5 explains BM25 to the client; this is that formula, built over the
// same analyzer the embeddings use so the two halves see the same tokens
// (a language-aware tokenizer is open point Q2).
import { tokenize } from './embed.js';

const K1 = 1.5;
const B = 0.75;

/**
 * Build an in-memory BM25 index over the candidate set.
 * Rebuilt per query over the already-narrowed LV3 candidates, which is cheap
 * because LV1/LV2 narrowing means we never score the whole corpus (§10.3).
 */
export function buildIndex(docs) {
  const postings = new Map();   // term -> Map(docId -> tf)
  const lengths = new Map();    // docId -> token count
  let totalLen = 0;
  for (const d of docs) {
    const toks = tokenize(d.text);
    lengths.set(d.id, toks.length);
    totalLen += toks.length;
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    for (const [t, c] of tf) {
      if (!postings.has(t)) postings.set(t, new Map());
      postings.get(t).set(d.id, c);
    }
  }
  return { postings, lengths, avgLen: docs.length ? totalLen / docs.length : 0, n: docs.length };
}

export function score(index, query) {
  const { postings, lengths, avgLen, n } = index;
  const out = new Map();
  if (!n) return out;
  const qTerms = new Map();
  for (const t of tokenize(query)) qTerms.set(t, (qTerms.get(t) || 0) + 1);

  for (const [term] of qTerms) {
    const post = postings.get(term);
    if (!post) continue;
    const df = post.size;
    const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
    for (const [docId, tf] of post) {
      const len = lengths.get(docId) || 0;
      const denom = tf + K1 * (1 - B + B * (avgLen ? len / avgLen : 1));
      out.set(docId, (out.get(docId) || 0) + idf * ((tf * (K1 + 1)) / (denom || 1)));
    }
  }
  return out;
}

/**
 * Scale scores into 0..1 so they can be blended with cosine similarity.
 *
 * This is an ABSOLUTE saturating transform, s/(s+K), deliberately NOT
 * normalisation by the in-set maximum. Dividing by the max would guarantee that
 * some candidate always scores 1.0 — even when every candidate is a bad match —
 * which silently defeats the BR-01 refusal threshold: a question with no good
 * answer would still clear the gate on keyword score alone. With a saturating
 * transform a weak match stays weak, so "no relevant clause" can actually fire.
 */
const SATURATION_K = 4;

export function normalizeScores(map, k = SATURATION_K) {
  const out = new Map();
  for (const [key, v] of map) out.set(key, v / (v + k));
  return out;
}
