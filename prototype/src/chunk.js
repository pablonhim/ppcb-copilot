// CHUNKING stage of §10.4 — clause-preserving, per BR-03.
// "Chunking must preserve clause boundaries (Article N). A clause longer than
//  500 tokens is split with clause number inherited by all parts."
// Never an arbitrary token cut: we cut on structure first, and only split
// oversized clauses as a bounded exception with the clause number inherited.
import { estimateTokens } from './embed.js';
import { config } from './config.js';

/**
 * Clause openers across the three candidate languages (spec Q2), plus the
 * Roman-numeral section form PPCBank actually uses in its Groupware circulars.
 *
 * Two corrections came out of testing against the real PPCBank documents:
 *
 * 1. Korean was never matching. This pattern used 第 (U+7B2C, the CJK ideograph)
 *    where Korean legal drafting uses 제 (U+C81C, Hangul) — so `제5조` fell
 *    through to unstructured text while the comment claimed Korean support. Both
 *    forms are now accepted, because a Korean-parent bank receives both.
 *
 * 2. PPCBank's internal circulars are not Article-numbered at all. They use
 *    `I. Purpose`, `II. Process Change`, `III. Effective Date` … A real sample
 *    (POU-019/0826) chunked to ZERO clauses and 0% coverage before this change,
 *    which would have sent every circular the bank issues straight to the
 *    CLAUSE_COVERAGE_LOW review queue.
 */
const CLAUSE_RE = new RegExp(
  '^\\s*(?:' +
  'Article\\s+([0-9]+[A-Za-z]?(?:\\.[0-9]+)*)' +      // Article 12 / Article 12.3
  '|Art\\.\\s*([0-9]+[A-Za-z]?(?:\\.[0-9]+)*)' +
  '|Section\\s+([0-9]+[A-Za-z]?(?:\\.[0-9]+)*)' +
  '|Clause\\s+([0-9]+[A-Za-z]?(?:\\.[0-9]+)*)' +
  '|មាត្រា\\s*([0-9]+)' +                      // Khmer: មាត្រា N
  '|제\\s*([0-9]+)\\s*조' +                     // Korean: 제5조  (Hangul 제)
  '|第\\s*([0-9]+)\\s*条' +                     // CJK: 第5条 (Japanese / Chinese)
  ')\\s*[.:\\u2014-]?\\s*(.*)$', 'i');

/**
 * A Roman-numeral section heading, as used in PPCBank Groupware circulars.
 * Deliberately strict: the numeral must be followed by a period and a capitalised
 * title on the same line, so it cannot swallow prose that happens to start with
 * "I " or a list item like "V." in a citation.
 */
const ROMAN_SECTION_RE = /^\s*(X{0,3}(?:IX|IV|V?I{0,3}))\.\s+([A-Z][^.]{2,80})\s*:?\s*$/;

const ROMAN_VALUE = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10,
  XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15, XVI: 16, XVII: 17, XVIII: 18, XIX: 19, XX: 20 };

const CHAPTER_RE = /^\s*(?:#{1,3}\s*)?(?:(CHAPTER|PART|TITLE)\s+([IVXLC0-9]+)\s*[.:—-]?\s*(.*)|#{1,3}\s*(.+))$/i;

/**
 * The header block of a PPCBank Groupware circular. These are METADATA, not
 * body text: counting them as unstructured content depressed coverage on a
 * document that is otherwise perfectly well structured.
 */
// A mandatory colon, and no bare To/From: without the colon requirement this
// matched the body sentence "To improve the process ..." and filed it as a
// header field. The field list is the one the real circular actually uses.
const CIRCULAR_HEADER_RE =
  /^\s*(Document\s+Number|Receive|Reference|Subject|Attention|Cc|Send|Date)\s*:\s*(.*)$/i;
// "Document Number POU-019/0826" appears without a colon in the PDF text layer,
// so that one field is also accepted bare.
const CIRCULAR_DOCNO_LINE_RE = /^\s*Document\s+Number\s*:?\s*(\S+)/i;

/** PPCBank Groupware document number: POU-019/0826 → unit, sequence, MM/YY. */
export const CIRCULAR_NO_RE = /\b([A-Z]{2,6})-(\d{2,4})\/(\d{2})(\d{2})\b/;

/**
 * Read the Groupware header block into structured metadata.
 * Returns null when the text is not a circular, so ordinary policies are
 * unaffected.
 */
export function circularHeader(text) {
  const head = text.replace(/\r\n/g, '\n').split('\n').slice(0, 40);
  const out = {};
  for (const raw of head) {
    // Stop at the first numbered section: everything after it is body.
    if (ROMAN_SECTION_RE.test(raw.trim())) break;
    const bare = raw.trim().match(CIRCULAR_DOCNO_LINE_RE);
    if (bare && !out.documentNumber) {
      const n = bare[1].match(CIRCULAR_NO_RE);
      out.documentNumber = n ? n[0] : bare[1];
      if (n) { out.unitCode = n[1]; out.sequence = Number(n[2]); out.issueMonth = `20${n[4]}-${n[3]}`; }
      continue;
    }
    const m = raw.trim().match(CIRCULAR_HEADER_RE);
    if (!m) continue;
    const key = m[1].toLowerCase().replace(/\s+/g, '');
    const val = m[2].trim();
    if (!val) { if (!(key in out)) out[key] = null; continue; }
    if (key === 'documentnumber') {
      const n = val.match(CIRCULAR_NO_RE);
      out.documentNumber = n ? n[0] : val.split(/\s+/)[0];
      if (n) { out.unitCode = n[1]; out.sequence = Number(n[2]); out.issueMonth = `20${n[4]}-${n[3]}`; }
    } else if (!out[key]) out[key] = val;
  }
  return out.documentNumber || (out.subject && out.receive) ? out : null;
}

const isMarkdownHeading = (line) => /^#{1,3}\s+\S/.test(line);

/** Detect script mix so we can raise quality flag (d) language mismatch. */
export function detectLanguages(text) {
  const counts = { en: 0, km: 0, ko: 0 };
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c >= 0x1780 && c <= 0x17ff) counts.km++;
    else if ((c >= 0xac00 && c <= 0xd7af) || (c >= 0x1100 && c <= 0x11ff)) counts.ko++;
    else if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)) counts.en++;
  }
  const total = counts.en + counts.km + counts.ko || 1;
  const langs = Object.entries(counts)
    .filter(([, n]) => n / total > 0.08)
    .map(([k]) => k);
  return { langs: langs.length ? langs : ['en'], ratios: {
    en: counts.en / total, km: counts.km / total, ko: counts.ko / total } };
}

/**
 * Parse a document into chapters -> clauses (LV3 units).
 * @returns {{chapters:Array, clauses:Array, coverage:number, languages:object}}
 */
export function structure(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const chapters = [];
  const clauses = [];
  let chapter = null;
  let clause = null;
  let unstructuredChars = 0;
  let totalChars = 0;
  // Header-block characters count as neither structured nor unstructured: they
  // are metadata, and charging them to "unstructured" penalised coverage on a
  // correctly-formed circular.
  let headerChars = 0;

  const closeClause = () => {
    if (!clause) return;
    clause.text = clause.lines.join('\n').trim();
    delete clause.lines;
    if (clause.text) clauses.push(clause);
    clause = null;
  };
  const openChapter = (title) => {
    closeClause();
    chapter = { ordinal: chapters.length + 1, title: title.trim() || `Chapter ${chapters.length + 1}`, clauseIdx: [] };
    chapters.push(chapter);
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/\f/g, '');
    const trimmed = line.trim();
    totalChars += trimmed.length;
    if (!trimmed) { if (clause) clause.lines.push(''); continue; }

    const cm = trimmed.match(CLAUSE_RE);
    if (cm) {
      closeClause();
      if (!chapter) openChapter('General');
      const no = cm[1] || cm[2] || cm[3] || cm[4] || cm[5] || cm[6] || cm[7] || '';
      const heading = (cm[8] || '').trim();
      clause = {
        clauseNo: `Article ${no}`,
        heading,
        chapterOrdinal: chapter.ordinal,
        ordinal: clauses.length + 1,
        lines: heading ? [heading] : [],
      };
      chapter.clauseIdx.push(clauses.length);
      continue;
    }

    // A Groupware circular's numbered section — cited as "Section III", which is
    // how staff refer to it ("see section III of POU-019").
    const rm = trimmed.match(ROMAN_SECTION_RE);
    if (rm && ROMAN_VALUE[rm[1].toUpperCase()]) {
      closeClause();
      if (!chapter) openChapter('General');
      const heading = rm[2].trim();
      clause = {
        clauseNo: `Section ${rm[1].toUpperCase()}`,
        heading,
        chapterOrdinal: chapter.ordinal,
        ordinal: clauses.length + 1,
        lines: [heading],
      };
      chapter.clauseIdx.push(clauses.length);
      continue;
    }

    // Header-block fields are metadata, not unstructured body text.
    if (!clause && CIRCULAR_HEADER_RE.test(trimmed)) { headerChars += trimmed.length; continue; }

    const chm = trimmed.match(CHAPTER_RE);
    if (chm && (isMarkdownHeading(trimmed) || /^(CHAPTER|PART|TITLE)\b/i.test(trimmed))) {
      const title = (chm[3] || chm[4] || '').trim() ||
        `${(chm[1] || '').toUpperCase()} ${chm[2] || ''}`.trim();
      // A level-1 markdown heading is the document title, not a chapter.
      if (/^#\s+\S/.test(trimmed) && chapters.length === 0 && clauses.length === 0) continue;
      openChapter(title);
      continue;
    }

    if (clause) clause.lines.push(line);
    else unstructuredChars += trimmed.length;   // text that maps to no Article
  }
  closeClause();

  // Re-link chapter -> clause indices after the final close.
  for (const ch of chapters) ch.clauseIdx = [];
  clauses.forEach((c, i) => {
    const ch = chapters.find((x) => x.ordinal === c.chapterOrdinal);
    if (ch) ch.clauseIdx.push(i);
  });

  const body = Math.max(1, totalChars - headerChars);
  const coverage = totalChars ? 1 - unstructuredChars / body : 0;
  return { chapters, clauses, coverage, languages: detectLanguages(text) };
}

/**
 * BR-03: split an oversized clause, inheriting the clause number in every part.
 * Splits on sentence boundaries so no rule is cut mid-sentence.
 */
export function splitClause(clause, maxTokens = config.pipeline.clauseMaxTokens) {
  const total = estimateTokens(clause.text);
  if (total <= maxTokens) return [{ ...clause, tokenCount: total, partOf: null }];
  const sentences = clause.text.match(/[^.!?\n]+[.!?]?(?:\s|$)/g) || [clause.text];
  const parts = [];
  let cur = [];
  let curTokens = 0;
  for (const s of sentences) {
    const t = estimateTokens(s);
    if (curTokens + t > maxTokens && cur.length) {
      parts.push(cur.join('').trim()); cur = []; curTokens = 0;
    }
    cur.push(s); curTokens += t;
  }
  if (cur.length) parts.push(cur.join('').trim());
  return parts.map((text, i) => ({
    ...clause,
    text,
    // Clause number inherited by ALL parts (BR-03) — citations stay correct.
    clauseNo: clause.clauseNo,
    partLabel: `part ${i + 1} of ${parts.length}`,
    partOf: clause.clauseNo,
    tokenCount: estimateTokens(text),
  }));
}

/** Build the LV3 unit list, applying BR-03 splitting. */
export function buildLv3(structured) {
  const out = [];
  for (const c of structured.clauses) for (const part of splitClause(c)) out.push(part);
  return out.map((c, i) => ({ ...c, ordinal: i + 1 }));
}

// --- Extractive summaries. The offline stand-in for the SUMMARIZING stage; the
// anthropic provider replaces these with real model summaries (see llm.js).
const firstSentence = (t) => {
  const m = (t || '').match(/[^.!?\n]+[.!?]/);
  return (m ? m[0] : (t || '').slice(0, 180)).trim();
};

export function extractiveChapterSummary(chapterTitle, clauses) {
  const heads = clauses.slice(0, 8).map((c) =>
    `${c.clauseNo}${c.heading ? ` (${c.heading})` : ''}: ${firstSentence(c.text)}`);
  return `${chapterTitle} — covers ${clauses.length} clause(s). ${heads.join(' ')}`.trim();
}

/**
 * The string that gets EMBEDDED for an LV1/LV2 entry — deliberately different
 * from the human-readable summary.
 *
 * Why: a long prose summary dilutes the vector. Every extra sentence adds
 * concepts that are true of the document but useless for narrowing, and with a
 * bag-of-concepts vector that pushed the right document out of the LV1 top-3.
 * Clause HEADINGS are the drafter's own index of the document, so the index key
 * is title + chapter titles + clause headings and nothing else.
 */
export function lv1IndexKey(meta, chapters, clauses) {
  return [
    meta.title, meta.docCode, meta.docTypeName, meta.deptName,
    ...chapters.map((c) => c.title),
    ...clauses.map((c) => c.heading).filter(Boolean),
  ].join(' \n ');
}

export function lv2IndexKey(chapterTitle, clauses) {
  return [chapterTitle, ...clauses.map((c) => c.heading).filter(Boolean)].join(' \n ');
}

export function extractiveDocSummary(meta, chapters, clauses) {
  const chapterList = chapters.map((c) => c.title).join('; ');
  return [
    `${meta.title} (${meta.docCode}, revision ${meta.revision}) is a ${meta.docTypeName}`,
    `owned by ${meta.deptName}, effective ${meta.effectiveDate || 'unspecified'}.`,
    `It contains ${chapters.length} chapter(s) and ${clauses.length} clause(s).`,
    `Chapters: ${chapterList}.`,
    `Key clauses: ${clauses.slice(0, 12).map((c) => c.clauseNo + (c.heading ? ` ${c.heading}` : '')).join(', ')}.`,
  ].join(' ');
}

/** Quality flag (c): empty / too-small / too-large chunks. */
/**
 * Section headings that are legitimately terse. A circular's "III. Effective
 * Date" is one sentence and complete; the real PPCBank sample tripped
 * TOO_SMALL on Effective Date (11 tokens) and Attachment (14 tokens) and went
 * to the review queue for being correctly written. A policy Article that short
 * really is suspicious, so the exemption is by heading, not by a lower floor.
 */
const TERSE_OK = /^(effective\s+date|attachment|attachments|reference|references|purpose|scope|distribution|enquir|contact)/i;

export function anomalousChunks(lv3, { docTypeCode = null } = {}) {
  const { clauseMinTokens } = config.pipeline;
  const bad = [];
  const terseAllowed = docTypeCode === 'CIR';
  for (const c of lv3) {
    if (!c.text.trim()) bad.push({ clause: c.clauseNo, reason: 'EMPTY' });
    else if (c.tokenCount < clauseMinTokens) {
      if (terseAllowed && TERSE_OK.test((c.heading || '').trim())) continue;
      bad.push({ clause: c.clauseNo, reason: 'TOO_SMALL', tokens: c.tokenCount });
    } else if (c.tokenCount > 800) bad.push({ clause: c.clauseNo, reason: 'TOO_LARGE', tokens: c.tokenCount });
  }
  return bad;
}

/**
 * Clause-level diff between two revisions — powers incremental re-indexing
 * (A2 / AC-04) and the approver diff view (E3).
 */
export function diffClauses(oldLv3, newLv3) {
  const oldMap = new Map(oldLv3.map((c) => [`${c.clauseNo}|${c.partLabel || ''}`, c.text]));
  const newMap = new Map(newLv3.map((c) => [`${c.clauseNo}|${c.partLabel || ''}`, c.text]));
  const added = [], removed = [], changed = [], unchanged = [];
  for (const [k, text] of newMap) {
    if (!oldMap.has(k)) added.push({ key: k, clauseNo: k.split('|')[0], text });
    else if (oldMap.get(k) !== text) changed.push({ key: k, clauseNo: k.split('|')[0], before: oldMap.get(k), after: text });
    else unchanged.push({ key: k, clauseNo: k.split('|')[0] });
  }
  for (const [k, text] of oldMap) if (!newMap.has(k)) removed.push({ key: k, clauseNo: k.split('|')[0], text });
  return { added, removed, changed, unchanged,
    changedCount: added.length + removed.length + changed.length, totalCount: newMap.size };
}
