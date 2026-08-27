// Central configuration. Everything here maps to spec §8.5 "Settings" and is
// overridable by environment variable so no value is buried in code.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..');

const num = (v, d) => (v === undefined || v === '' ? d : Number(v));
const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v));

/* Where MUTABLE state lives, split out from ROOT because a read-only deployment
 * target (a serverless function, a container built from an immutable image) can
 * serve the code straight out of the bundle but must put the database and the
 * uploaded files somewhere writable — /tmp, or a mounted volume. Locally both
 * still resolve under prototype/data, so `npm start` is unchanged. */
const dataDir = process.env.DATA_DIR || path.join(ROOT, 'data');

export const config = {
  port: num(process.env.PORT, 4000),
  dataDir,
  uploadsDir: process.env.UPLOADS_DIR || path.join(dataDir, 'uploads'),
  dbFile: process.env.DB_FILE || path.join(dataDir, 'policy.db'),
  samplesDir: path.join(ROOT, 'samples'),
  publicDir: path.join(ROOT, 'public'),

  // ---- Retrieval (spec §10.3, Epic C) ----
  retrieval: {
    // C1: LV1 narrowing. The spec's illustrative figure was 1,247 -> 3; at a
    // real corpus size a shortlist of 3 is too tight for the retriever to
    // recover from a single bad pick, and widening it costs nothing at answer
    // time — only the final LV3 clauses (<= finalChunks) ever reach the model,
    // so the flat-cost property is untouched.
    lv1TopDocs: num(process.env.LV1_TOP, 8),
    lv2TopChapters: num(process.env.LV2_TOP, 4),  // C1: LV2 narrowing
    lv3Candidates: num(process.env.LV3_CAND, 40), // hybrid candidate pool
    finalChunks: num(process.env.FINAL_CHUNKS, 5),// C2 / AC-03: <= 5 clauses
    vectorWeight: num(process.env.W_VEC, 0.6),    // hybrid blend
    bm25Weight: num(process.env.W_BM25, 0.4),
    // BR-01 / AC-05: below this rerank score we refuse instead of guessing.
    // Tuned on the golden evaluation set, as §10.6 principle 3 prescribes
    // ("Threshold tuned via the evaluation set"). Accuracy is flat across
    // 0.20-0.50 on the seeded corpus; 0.30 sits in the middle of that plateau.
    refusalThreshold: num(process.env.REFUSAL_THRESHOLD, 0.30),
  },

  // ---- Semantic cache (spec §10.6) ----
  cache: {
    enabled: bool(process.env.CACHE_ENABLED, true),
    similarity: num(process.env.CACHE_SIMILARITY, 0.95), // principle 3: when unsure, pay
    ttlDays: num(process.env.CACHE_TTL_DAYS, 30),        // principle 4
  },

  // ---- Ingestion pipeline (spec §10.4) ----
  /* Upload limits taken from PPCBank's own CBS check dialog (see the user
   * guide it supplied with circular POU-019/0826), so a file the bank's systems
   * accept is a file this one accepts. */
  upload: {
    maxBytes: num(process.env.UPLOAD_MAX_BYTES, 50 * 1024 * 1024),   // 50 MB
    maxFilenameChars: num(process.env.UPLOAD_MAX_NAME, 100),
    /* What may be UPLOADED. Deliberately narrower than what the parser can
     * read (parse.js supportedExtensions still handles .txt and .md).
     *
     * The bank's policies arrive as Word, PDF and — for anything published as
     * a Groupware circular — HTML, which is the format PPCBank's own source of
     * truth is served in. Those are the three the upload accepts. A .md file
     * reaching the corpus would be something a person typed, not a document
     * that went through review.
     *
     * The parser keeps .txt and .md because the SEEDED corpus is written in
     * markdown: 183 of the 186 demo revisions are .md fixtures loaded by
     * seed.js, not uploads. Narrowing the parser would leave three documents.
     */
    accept: ['.docx', '.pdf', '.html', '.htm'],
  },

  /* The REQUEST cap, which is not the file cap. A file arrives base64-encoded
   * inside a JSON body, and base64 inflates by 4/3 — so a file at exactly the
   * documented 50 MB limit is a ~67 MB request. The transport cap used to be a
   * flat 64 MB, which meant a legitimate 50 MB file was refused with a bare
   * "payload too large" before saveUpload() could refuse it in the bank's own
   * words, and the real ceiling was silently ~48 MB. Derived from the file
   * limit so the two cannot drift apart again. */
  get uploadBodyBytes() {
    return Math.ceil(this.upload.maxBytes * 4 / 3) + 1024 * 1024;   // + JSON envelope
  },

  pipeline: {
    stageWeights: { PARSING: 0.10, CHUNKING: 0.10, SUMMARIZING: 0.25, EMBEDDING: 0.45, COMMIT: 0.10 },
    maxAttempts: num(process.env.MAX_ATTEMPTS, 3),
    staleHeartbeatMs: num(process.env.STALE_HEARTBEAT_MS, 10 * 60 * 1000),
    tickMs: num(process.env.TICK_MS, 120),   // simulated worker cadence
    clauseMaxTokens: num(process.env.CLAUSE_MAX_TOKENS, 500), // BR-03
    clauseMinTokens: num(process.env.CLAUSE_MIN_TOKENS, 20),
    ocrConfidenceFloor: num(process.env.OCR_FLOOR, 0.90),     // quality flag (a)
    clauseCoverageFloor: num(process.env.CLAUSE_COVERAGE_FLOOR, 0.80), // flag (b)
    /* Per-type override for flag (b). A Groupware CIRCULAR legitimately carries a
     * salutation, a preamble and a signature block outside any numbered section
     * (the real PPCBank sample POU-019/0826 scores 0.71 while being perfectly
     * well formed), so holding it to the policy floor of 0.80 would send every
     * circular the bank issues to the review queue. */
    coverageFloorByType: { CIR: num(process.env.CLAUSE_COVERAGE_FLOOR_CIR, 0.60) },
  },

  // ---- Answer generation ----
  llm: {
    provider: process.env.LLM_PROVIDER || 'offline', // 'offline' | 'anthropic'
    model: process.env.LLM_MODEL || 'claude-opus-5',
    effort: process.env.LLM_EFFORT || 'low',
    maxTokens: num(process.env.LLM_MAX_TOKENS, 2000),
    // Server-side refusal fallbacks are on by default for Claude Opus 5.
    fallbacks: bool(process.env.LLM_FALLBACKS, true),
    priceIn: num(process.env.PRICE_IN_PER_MTOK, 5.0),   // USD / 1M input tokens
    priceOut: num(process.env.PRICE_OUT_PER_MTOK, 25.0),// USD / 1M output tokens
  },

  // ---- Quality loop (spec §10.5.5) ----
  feedback: { downvoteThreshold: num(process.env.DOWNVOTE_THRESHOLD, 3), windowDays: num(process.env.DOWNVOTE_WINDOW_DAYS, 7) },

  /* ---- Sessions (src/session.js) ----
   * Signed and self-contained so any instance can verify a token without a
   * shared session store. SESSION_SECRET is the right answer for a real
   * deployment; without it the key is generated once and kept in the database.
   * The lifetime is short BECAUSE a stateless token cannot be revoked. */
  session: {
    secret: process.env.SESSION_SECRET || null,
    ttlHours: num(process.env.SESSION_TTL_HOURS, 12),
  },

  embedDims: num(process.env.EMBED_DIMS, 256),
};

/* ===========================================================================
 * PORTABLE FILE REFERENCES
 *
 * revisions.file_ref used to hold an ABSOLUTE path, which made the database
 * only valid on the machine that wrote it. Every source card then read
 * "source file not available on this server" anywhere else — on a colleague's
 * checkout, and on every Vercel instance, because the seed runs in the build
 * container (/vercel/path0/...) and the function runs from somewhere else.
 *
 * A ref is stored relative to the root it belongs to and resolved against that
 * root when read, so the same database works wherever it is opened:
 *
 *   samples/<rest>   shipped corpus, under ROOT/samples  — travels in the bundle
 *   uploads/<name>   uploaded file,  under DATA_DIR      — travels with the volume
 *
 * Uploads cannot be ROOT-relative: DATA_DIR is /tmp on a read-only host, which
 * is nowhere near ROOT. Two roots, named in the ref itself, is what keeps both
 * kinds correct. Anything else is passed through untouched, so a path outside
 * both roots still works and an old absolute row keeps resolving until the
 * migration rewrites it.
 * ======================================================================== */
const posix = (p) => p.split(path.sep).join('/');
const under = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? posix(rel) : null;
};

/** Absolute path -> the portable form to store. */
export function toStoredRef(absPath) {
  if (!absPath) return absPath;
  const abs = path.resolve(absPath);
  const up = under(abs, config.uploadsDir);
  if (up) return `uploads/${up}`;
  const sa = under(abs, config.samplesDir);
  if (sa) return `samples/${sa}`;
  return posix(abs);
}

/** Stored ref -> an absolute path for the filesystem. */
export function resolveRef(ref) {
  if (!ref) return ref;
  if (ref.startsWith('uploads/')) return path.join(config.uploadsDir, ref.slice('uploads/'.length));
  if (ref.startsWith('samples/')) return path.join(config.samplesDir, ref.slice('samples/'.length));
  return ref;   // absolute, or already resolved — left alone
}

/**
 * A calendar day from a date input, or null for anything else.
 *
 * Shared by the audit log and the library because they were validating the same
 * thing two files apart, and a malformed value must behave identically in both:
 * the bound is DROPPED, never filtered on. An auditor who sees zero rows has to
 * be able to trust that it means zero rows, not a typo in a query string.
 *
 * [0-9] rather than \d on purpose — this expression has been mangled twice by
 * escaping while being written through tooling, and the bracket form has no
 * backslash to lose.
 */
export const asDay = (v) => (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(v || '')) ? String(v) : null);

export const REFUSAL_TEXT = 'No relevant clause found in current policies.';
