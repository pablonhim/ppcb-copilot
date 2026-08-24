// CHUNKING stage of §10.4 — clause-preserving, per BR-03.
// "Chunking must preserve clause boundaries (Article N). A clause longer than
//  500 tokens is split with clause number inherited by all parts."
// Never an arbitrary token cut: we cut on structure first, and only split
// oversized clauses as a bounded exception with the clause number inherited.
import { estimateTokens } from './embed.js';
import { config } from './config.js';

// Clause openers across the three candidate languages (spec Q2).
const CLAUSE_RE = new RegExp(
  '^\\s*(?:' +
  'Article\\s+([0-9]+[A-Za-z]?(?:\\.[0-9]+)*)' +      // Article 12 / Article 12.3
  '|Art\\.\\s*([0-9]+[A-Za-z]?(?:\\.[0-9]+)*)' +
  '|Section\\s+([0-9]+[A-Za-z]?(?:\\.[0-9]+)*)' +
  '|Clause\\s+([0-9]+[A-Za-z]?(?:\\.[0-9]+)*)' +
  '|មាត្រា\\s*([0-9]+)' + // Khmer: មាត្រា N
  '|第\\s*([0-9]+)\\s*条' +                     // Korean/CJK: 제 N 조
  ')\\s*[.:\\u2014-]?\\s*(.*)$', 'i');

const CHAPTER_RE = /^\s*(?:#{1,3}\s*)?(?:(CHAPTER|PART|TITLE)\s+([IVXLC0-9]+)\s*[.:—-]?\s*(.*)|#{1,3}\s*(.+))$/i;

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
      const no = cm[1] || cm[2] || cm[3] || cm[4] || cm[5] || cm[6] || '';
      const heading = (cm[7] || '').trim();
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

  const coverage = totalChars ? 1 - unstructuredChars / totalChars : 0;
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
export function anomalousChunks(lv3) {
  const { clauseMinTokens } = config.pipeline;
  const bad = [];
  for (const c of lv3) {
    if (!c.text.trim()) bad.push({ clause: c.clauseNo, reason: 'EMPTY' });
    else if (c.tokenCount < clauseMinTokens) bad.push({ clause: c.clauseNo, reason: 'TOO_SMALL', tokens: c.tokenCount });
    else if (c.tokenCount > 800) bad.push({ clause: c.clauseNo, reason: 'TOO_LARGE', tokens: c.tokenCount });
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
