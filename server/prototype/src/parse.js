// Document parsing — the PARSING stage of §10.4.
// Supports .txt/.md natively, .docx via a minimal built-in ZIP reader (a .docx
// is a ZIP holding word/document.xml), and .pdf via a basic text-operator
// extractor. A PDF with no extractable text layer is an image-only scan: it
// routes to the OCR path and raises the OCR_LOW quality flag (EC-01).
//
// HONEST LABEL: there is no real OCR engine here. For image-only pages the
// parser looks for an "%OCR-SIM:" block that the sample generator embeds, which
// lets the prototype demonstrate the low-confidence review workflow of §10.5.3
// end to end. Real deployments plug a real OCR engine in at this seam.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

// ---------------------------------------------------------------- ZIP (docx)
function findEOCD(buf) {
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

/** Read one named entry out of a ZIP archive. Returns Buffer or null. */
export function zipRead(buf, wantedName) {
  const eocd = findEOCD(buf);
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (name === wantedName) {
      const lNameLen = buf.readUInt16LE(localOff + 26);
      const lExtraLen = buf.readUInt16LE(localOff + 28);
      const start = localOff + 30 + lNameLen + lExtraLen;
      const data = buf.subarray(start, start + compSize);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return zlib.inflateRawSync(data);
      return null;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
const decodeXml = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (m) => ENTITIES[m])
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));

function docxToText(buf) {
  const xml = zipRead(buf, 'word/document.xml');
  if (!xml) throw Object.assign(new Error('not a readable .docx (word/document.xml missing)'),
    { code: 'PARSE_DOCX' });
  let s = xml.toString('utf8');
  // Headings carry structure we want to keep: mark them before stripping tags.
  s = s.replace(/<w:pStyle[^>]*w:val="Heading(\d)"[^>]*\/>/g, (_, lvl) => `H${lvl}`);
  s = s.replace(/<w:tab\b[^>]*\/>/g, '\t');
  s = s.replace(/<w:br\b[^>]*\/>/g, '\n');
  s = s.replace(/<\/w:p>/g, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = decodeXml(s);
  // Re-materialise heading markers as markdown-ish hashes for the chunker.
  s = s.split('\n').map((line) => {
    const m = line.match(/H(\d)\s*(.*)$/);
    if (!m) return line.replace(/H\d/g, '').trimEnd();
    return `${'#'.repeat(Number(m[1]))} ${m[2].trim()}`;
  }).join('\n');
  return s;
}

// ---------------------------------------------------------------- PDF
function pdfStreams(buf) {
  const out = [];
  const s = buf.toString('latin1');
  const re = /stream\r?\n?/g;
  let m;
  while ((m = re.exec(s))) {
    const start = m.index + m[0].length;
    const end = s.indexOf('endstream', start);
    if (end < 0) break;
    const raw = buf.subarray(start, end);
    const header = s.slice(Math.max(0, m.index - 400), m.index);
    if (/FlateDecode/.test(header)) {
      try { out.push(zlib.inflateSync(raw).toString('latin1')); } catch { /* skip */ }
    } else {
      out.push(raw.toString('latin1'));
    }
    re.lastIndex = end;
  }
  return out;
}

function pdfTextFromContent(content) {
  const parts = [];
  // (literal) Tj  and  [ (a) (b) ] TJ
  const reTj = /\(((?:\\.|[^\\()])*)\)\s*Tj/g;
  const reTJ = /\[((?:[^\][]|\\.)*)\]\s*TJ/g;
  const unescape = (t) => t.replace(/\\([()\\])/g, '$1').replace(/\\(\d{1,3})/g,
    (_, o) => String.fromCharCode(parseInt(o, 8)));
  let m;
  while ((m = reTj.exec(content))) parts.push(unescape(m[1]));
  while ((m = reTJ.exec(content))) {
    const inner = [];
    const reStr = /\(((?:\\.|[^\\()])*)\)/g;
    let s2;
    while ((s2 = reStr.exec(m[1]))) inner.push(unescape(s2[1]));
    if (inner.length) parts.push(inner.join(''));
  }
  // Line breaks: Td/TD/T* move to a new line.
  return parts.join('\n');
}

function pdfToText(buf) {
  const raw = buf.toString('latin1');
  // Simulated-OCR fixture support (see honest label at top of file).
  const sim = raw.match(/%OCR-SIM:([\s\S]*?)%OCR-END/);
  if (sim) {
    const payload = JSON.parse(Buffer.from(sim[1].trim(), 'base64').toString('utf8'));
    return { text: payload.text, ocr: true, pages: payload.pages, meanConfidence: payload.meanConfidence };
  }
  const text = pdfStreams(buf).map(pdfTextFromContent).filter(Boolean).join('\n');
  if (text.replace(/\s/g, '').length < 40) {
    // Image-only scan with no OCR fixture: honest failure, not invented content.
    return { text: '', ocr: true, imageOnly: true, meanConfidence: 0 };
  }
  return { text, ocr: false };
}

// ---------------------------------------------------------------- HTML
/* PPCBank publishes its Groupware circulars as HTML, so this is the format the
 * bank actually keeps its source of truth in. Headings are re-materialised as
 * the same markdown-ish "#" markers docxToText emits, because chunk.js anchors
 * clause citations ("Section III") to those markers — flattening headings into
 * prose would parse without error and silently produce uncitable chunks. */
const HTML_ENTITIES = {
  '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"',
  '&apos;': "'", '&#39;': "'", '&mdash;': '—', '&ndash;': '–', '&hellip;': '…',
  '&laquo;': '«', '&raquo;': '»', '&bull;': '•', '&middot;': '·',
  '&trade;': '™', '&copy;': '©', '&reg;': '®', '&deg;': '°',
};
const decodeHtml = (s) => s
  .replace(/&(nbsp|amp|lt|gt|quot|apos|#39|mdash|ndash|hellip|laquo|raquo|bull|middot|trade|copy|reg|deg);/g,
    (m) => HTML_ENTITIES[m] ?? m)
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));

/* A heading that is itself a clause designation — Roman-numeral section as used
   in PPCBank Groupware circulars, or an explicit Article/Section/Clause in any
   of the four languages chunk.js reads. Kept deliberately in step with
   ROMAN_SECTION_RE and CLAUSE_RE in chunk.js; widening one without the other
   reintroduces the NO_CLAUSES ingestion failure. */
const HTML_CLAUSE_HEADING_RE = new RegExp(
  '^(?:'
  + 'X{0,3}(?:IX|IV|V?I{0,3})\\.\\s+[A-Z]'      // I. Purpose
  + '|(?:Article|Section|Clause)\\s+[0-9]'       // Article 12 / Section 3.1
  + '|មាត្រា\\s*[0-9]'                            // Khmer
  + '|제\\s*[0-9]+\\s*조'                         // Korean
  + '|第\\s*[0-9]+\\s*条'                         // CJK
  + ')', 'i');

/* Block-level elements whose boundaries are line breaks in the rendered page. */
const HTML_BLOCK = 'address|article|aside|blockquote|details|dd|div|dl|dt'
  + '|fieldset|figcaption|figure|footer|form|header|hgroup|hr|main|nav|ol|p'
  + '|pre|section|table|tbody|tfoot|thead|ul';

function htmlToText(buf) {
  let s = buf.toString('utf8');
  /* Script, style and head carry no document text. Left in, their contents
     would be indexed and retrieved as if a teller could read them. */
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
  s = s.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '');
  s = s.replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/gi, '');
  /* Headings first, while their nesting is still intact.

     A heading that is ALREADY a clause designation is emitted bare, without a
     "#" prefix. chunk.js's ROMAN_SECTION_RE and CLAUSE_RE both anchor at start
     of line and do not tolerate a leading "#", while CHAPTER_RE does — so
     prefixing every heading is what makes a Groupware circular published as
     HTML fail ingestion with NO_CLAUSES. Ordinary headings keep the "#" so
     they still register as chapters. */
  s = s.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi, (_, lvl, inner) => {
    const title = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return `\n\n${HTML_CLAUSE_HEADING_RE.test(title) ? '' : '#'.repeat(Number(lvl)) + ' '}${title}\n\n`;
  });
  /* Structure that must survive as whitespace. */
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(?:td|th)\s*>/gi, '\t');
  s = s.replace(/<\/tr\s*>/gi, '\n');
  s = s.replace(/<li\b[^>]*>/gi, '\n- ');
  s = s.replace(new RegExp(`</?(?:${HTML_BLOCK})\\b[^>]*>`, 'gi'), '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = decodeHtml(s);
  /* One trailing shape: no leading/trailing space per line, no run of blank
     lines longer than one — the chunker treats a blank line as a boundary. */
  s = s.split('\n').map((l) => l.replace(/ +/g, ' ').replace(/^[ \t]+|[ \t]+$/g, '')).join('\n');
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

// ---------------------------------------------------------------- entry point
/**
 * @returns {{text:string, pages:number, ocr:boolean, meanConfidence:number|null,
 *            ocrPages:Array, contentHash:string, ext:string}}
 */
export function parseFile(filePath) {
  const buf = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentHash = 'sha256:' + crypto.createHash('sha256').update(buf).digest('hex');
  let text = '';
  let ocr = false;
  let meanConfidence = null;
  let ocrPages = [];

  if (ext === '.txt' || ext === '.md') {
    text = buf.toString('utf8');
  } else if (ext === '.docx') {
    text = docxToText(buf);
  } else if (ext === '.html' || ext === '.htm') {
    text = htmlToText(buf);
  } else if (ext === '.pdf') {
    const r = pdfToText(buf);
    text = r.text; ocr = !!r.ocr;
    meanConfidence = r.meanConfidence ?? null;
    ocrPages = r.pages || [];
    if (r.imageOnly) {
      throw Object.assign(new Error('PDF has no text layer and no OCR engine is configured'),
        { code: 'OCR_REQUIRED' });
    }
  } else {
    throw Object.assign(new Error(`unsupported file type ${ext}`), { code: 'UNSUPPORTED_TYPE' });
  }

  if (!text || !text.trim()) {
    throw Object.assign(new Error('no text could be extracted'), { code: 'EMPTY_DOCUMENT' });
  }

  // Page count: real page breaks if present, else a ~45-lines-per-page estimate.
  const formFeeds = (text.match(/\f/g) || []).length;
  const pages = formFeeds ? formFeeds + 1 : Math.max(1, Math.ceil(text.split('\n').length / 45));
  return { text, pages, ocr, meanConfidence, ocrPages, contentHash, ext };
}

export const supportedExtensions = ['.txt', '.md', '.docx', '.html', '.htm', '.pdf'];
