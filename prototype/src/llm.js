// The configurable LLM provider seam (spec §10.1 "[LLM Provider] — configurable
// (on-prem / API within approved boundary)", settings row "LLM & Embedding").
//
// Two providers ship:
//   'offline'  (default) — deterministic, extractive, no network, no API key, no
//                deps. Proves the whole pipeline including citation enforcement
//                and the refusal path. This is what runs in the smoke test.
//   'anthropic'          — real Claude call through the official SDK.
//                Enable with: npm i @anthropic-ai/sdk && set LLM_PROVIDER=anthropic
//
// Both return the same shape, so nothing upstream knows which one answered.
// Citation enforcement (BR-01) does NOT live here — it lives in answer.js, so a
// model can never talk its way past it.
import { config, REFUSAL_TEXT } from './config.js';
import { estimateTokens } from './embed.js';

/** The one instruction set both providers honour. */
export const SYSTEM_PROMPT = [
  'You are the answer engine of a bank internal policy search system.',
  '',
  'ABSOLUTE RULES:',
  '1. Answer ONLY from the numbered clauses provided in the user message. They are',
  '   the complete evidence set. You have no other knowledge of this bank.',
  '2. Every factual statement must be traceable to a provided clause, and you must',
  '   cite the clauses you used by their reference number.',
  '3. If the provided clauses do not answer the question, you MUST refuse: set',
  `   refused=true and answer="${REFUSAL_TEXT}". Never guess, never generalise from`,
  '   banking knowledge, never invent a clause number, article, amount or date.',
  '4. Quote amounts, dates, percentages and deadlines exactly as written.',
  '5. If clauses conflict, say so and cite both (order by effective date).',
  '6. A clause marked [OLD - superseded ...] is historical: label it as such and',
  '   name the current revision that replaced it.',
  '7. Be concise: a short paragraph, then the citation list. No preamble.',
].join('\n');

/** Render the retrieved LV3 clauses as the model-visible evidence set. */
export function buildUserPrompt(question, clauses, { includeOld = false } = {}) {
  const lines = [`QUESTION: ${question}`, '', 'CLAUSES (the only evidence you may use):'];
  clauses.forEach((c, i) => {
    const oldTag = c.isOld ? ` [OLD - superseded ${c.supersededDate || 'unknown'}${c.replacedByLabel ? `, replaced by ${c.replacedByLabel}` : ''}]` : '';
    lines.push('');
    lines.push(`[${i + 1}] ${c.docCode} "${c.docTitle}" rev ${c.revision} - ${c.clauseNo}${c.heading ? ` (${c.heading})` : ''}${oldTag}`);
    lines.push(c.text);
  });
  lines.push('');
  lines.push(includeOld
    ? 'Historical scope is ON: old clauses may be cited but must be labelled as superseded.'
    : 'Only current clauses are in scope.');
  return lines.join('\n');
}

const ANSWER_TOOL = {
  name: 'answer_from_clauses',
  description: 'Return the grounded answer and the reference numbers of the clauses actually used.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      refused: { type: 'boolean', description: 'true when the clauses cannot answer the question' },
      answer: { type: 'string', description: 'The answer, or the standard refusal sentence' },
      used_clause_refs: {
        type: 'array', items: { type: 'integer' },
        description: 'The [n] reference numbers of clauses actually used. Empty when refused.',
      },
    },
    required: ['refused', 'answer', 'used_clause_refs'],
    additionalProperties: false,
  },
};

// ---------------------------------------------------------------- offline
function offlineAnswer(question, clauses) {
  if (!clauses.length) return { refused: true, answer: REFUSAL_TEXT, usedRefs: [], tokensIn: 0, tokensOut: 0 };
  const top = clauses.slice(0, 3);
  const sentences = (t) => (t.match(/[^.!?\n]+[.!?]/g) || [t]).map((s) => s.trim());
  // Prefer sentences carrying the numbers/deadlines a policy answer hinges on.
  const pick = (t) => {
    const ss = sentences(t);
    const withNumbers = ss.filter((s) => /\d|percent|%|USD|KHR|day|working/i.test(s));
    return (withNumbers.length ? withNumbers : ss).slice(0, 2).join(' ');
  };
  const body = top.map((c, i) => `${c.isOld ? '[OLD] ' : ''}${pick(c.text)} (see [${i + 1}])`).join(' ');
  const answer = `${body}`.trim();
  return {
    refused: false,
    answer,
    usedRefs: top.map((_, i) => i + 1),
    tokensIn: estimateTokens(question) + top.reduce((s, c) => s + estimateTokens(c.text), 0),
    tokensOut: estimateTokens(answer),
  };
}

function offlineSummary(kind, text, meta) {
  return null; // signals "use the extractive summariser in chunk.js"
}

// ---------------------------------------------------------------- anthropic
let _client = null;
async function anthropicClient() {
  if (_client) return _client;
  let mod;
  try {
    mod = await import('@anthropic-ai/sdk');
  } catch {
    throw Object.assign(new Error(
      'LLM_PROVIDER=anthropic requires the official SDK: run `npm i @anthropic-ai/sdk`. ' +
      'Leave LLM_PROVIDER unset to use the offline provider.'), { code: 'SDK_MISSING' });
  }
  const Anthropic = mod.default;
  // No apiKey passed on purpose: the SDK resolves ANTHROPIC_API_KEY, then
  // ANTHROPIC_AUTH_TOKEN, then an `ant auth login` profile.
  _client = { Anthropic, client: new Anthropic() };
  return _client;
}

async function anthropicAnswer(question, clauses, opts) {
  const { Anthropic, client } = await anthropicClient();
  const params = {
    model: config.llm.model,
    // Deliberately small: a policy answer is one short paragraph (~400 output
    // tokens per the sizing estimate), so a low ceiling keeps cost honest.
    max_tokens: config.llm.maxTokens,
    system: [{ type: 'text', text: SYSTEM_PROMPT }],
    messages: [{ role: 'user', content: buildUserPrompt(question, clauses, opts) }],
    // Grounded extraction from <=5 clauses is a simple task: low effort.
    output_config: { effort: config.llm.effort },
    tools: [ANSWER_TOOL],
  };

  let res;
  try {
    if (config.llm.fallbacks) {
      // Server-side refusal fallbacks, on by default for Claude Opus 5: if a
      // safety classifier declines, the API re-runs on a fallback model inside
      // the same call instead of the request simply stopping.
      res = await client.beta.messages.create({
        ...params,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      });
    } else {
      res = await client.messages.create(params);
    }
  } catch (error) {
    // Most-specific-first, per the SDK error hierarchy.
    if (error instanceof Anthropic.BadRequestError) throw Object.assign(new Error(`LLM rejected the request: ${error.message}`), { code: 'LLM_BAD_REQUEST', cause: error });
    if (error instanceof Anthropic.AuthenticationError) throw Object.assign(new Error('LLM authentication failed - check ANTHROPIC_API_KEY or `ant auth login`.'), { code: 'LLM_AUTH', cause: error });
    if (error instanceof Anthropic.RateLimitError) throw Object.assign(new Error('LLM rate limited - retry shortly.'), { code: 'LLM_RATE_LIMIT', cause: error });
    if (error instanceof Anthropic.APIConnectionError) throw Object.assign(new Error('Could not reach the LLM endpoint.'), { code: 'LLM_UNREACHABLE', cause: error });
    if (error instanceof Anthropic.APIError) throw Object.assign(new Error(`LLM API error ${error.status}: ${error.message}`), { code: 'LLM_API', cause: error });
    throw error;
  }

  // EC-06 shape: a whole-chain safety refusal is an error state, never silently
  // turned into uncited fallback text.
  if (res.stop_reason === 'refusal') {
    return { refused: true, answer: REFUSAL_TEXT, usedRefs: [],
      tokensIn: res.usage?.input_tokens ?? 0, tokensOut: res.usage?.output_tokens ?? 0,
      note: `model refused (${res.stop_details?.category ?? 'unspecified'})` };
  }

  let parsed = null;
  let textOut = '';
  for (const block of res.content) {
    if (block.type === 'tool_use' && block.name === ANSWER_TOOL.name) parsed = block.input;
    else if (block.type === 'text') textOut += block.text;
  }
  if (!parsed && textOut) {
    // The model answered in prose. Try JSON, else treat the prose as the answer
    // and let answer.js decide whether it is adequately cited.
    const m = textOut.match(/\{[\s\S]*\}/);
    if (m) { try { parsed = JSON.parse(m[0]); } catch { /* fall through */ } }
  }
  const refs = Array.isArray(parsed?.used_clause_refs)
    ? parsed.used_clause_refs.map(Number).filter((n) => Number.isInteger(n))
    : [...textOut.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));

  return {
    refused: !!parsed?.refused,
    answer: (parsed?.answer ?? textOut ?? '').trim(),
    usedRefs: [...new Set(refs)],
    tokensIn: res.usage?.input_tokens ?? 0,
    tokensOut: res.usage?.output_tokens ?? 0,
    model: res.model,
  };
}

async function anthropicSummary(kind, text, meta) {
  const { client } = await anthropicClient();
  const instruction = kind === 'doc'
    ? 'Write a 3-4 sentence summary of this policy document for a retrieval index. State its purpose, scope and the subjects its clauses cover. No preamble.'
    : 'Write a 2-3 sentence summary of this chapter for a retrieval index. Name the subjects and any limits/thresholds it sets. No preamble.';
  const res = await client.messages.create({
    model: config.llm.model,
    max_tokens: 600,
    output_config: { effort: 'low' },
    system: [{ type: 'text', text: 'You write terse, factual index summaries. No opinions, no preamble.' }],
    messages: [{ role: 'user', content: `${instruction}\n\nTITLE: ${meta?.title || ''}\n\n${text.slice(0, 20000)}` }],
  });
  return res.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}

// ---------------------------------------------------------------- facade
export function providerName() { return config.llm.provider; }

export async function generateAnswer(question, clauses, opts = {}) {
  const t0 = Date.now();
  const out = config.llm.provider === 'anthropic'
    ? await anthropicAnswer(question, clauses, opts)
    : offlineAnswer(question, clauses, opts);
  return { ...out, provider: config.llm.provider, llmMs: Date.now() - t0 };
}

/** Returns null when the caller should fall back to extractive summarisation. */
export async function generateSummary(kind, text, meta) {
  if (config.llm.provider !== 'anthropic') return offlineSummary(kind, text, meta);
  try { return await anthropicSummary(kind, text, meta); }
  catch { return null; }   // summarisation is not worth failing an ingest over
}

export function priceOf(tokensIn, tokensOut) {
  return (tokensIn / 1e6) * config.llm.priceIn + (tokensOut / 1e6) * config.llm.priceOut;
}
