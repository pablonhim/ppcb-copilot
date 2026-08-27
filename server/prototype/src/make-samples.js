// Generates the two BINARY sample documents, so the prototype exercises the
// real .docx path and the scanned-PDF / OCR-review path (EC-01, §10.5.3).
// Text samples are checked in as .md; these two have to be built.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { config } from './config.js';

// ---------------------------------------------------------------- ZIP writer
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0 ^ -1;
  for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ CRC_TABLE[(c ^ buf[i]) & 0xff];
  return (c ^ -1) >>> 0;
}

/** Minimal ZIP writer (deflate). Enough to produce a Word-readable .docx. */
function zipWrite(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const crc = crc32(data);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);       // version needed
    lh.writeUInt16LE(0, 6);        // flags
    lh.writeUInt16LE(8, 8);        // method: deflate
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x2100, 12); // fixed time/date
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    locals.push(lh, nameBuf, comp);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x2100, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt16LE(0, 34);
    ch.writeUInt16LE(0, 36); ch.writeUInt32LE(0, 38);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);

    offset += lh.length + nameBuf.length + comp.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, centralBuf, eocd]);
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function buildDocx(blocks) {
  const body = blocks.map((b) => {
    if (b.heading) {
      return `<w:p><w:pPr><w:pStyle w:val="Heading${b.heading}"/></w:pPr>` +
        `<w:r><w:t xml:space="preserve">${esc(b.text)}</w:t></w:r></w:p>`;
    }
    return `<w:p><w:r><w:t xml:space="preserve">${esc(b.text)}</w:t></w:r></w:p>`;
  }).join('');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  return zipWrite([
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rels, 'utf8') },
    { name: 'word/document.xml', data: Buffer.from(documentXml, 'utf8') },
  ]);
}

// ---------------------------------------------------------------- scanned PDF
/**
 * Builds a PDF carrying an %OCR-SIM payload. The OCR text deliberately contains
 * the error from the spec walkthrough: the per-trip limit is really USD 50,000
 * but the "scan" was misread as USD 5,000 on page 12 at 71% confidence. That is
 * exactly the §10.5.3 review screen scenario, end to end.
 */
function buildScannedPdf(ocrPayload) {
  const marker = `%OCR-SIM:\n${Buffer.from(JSON.stringify(ocrPayload), 'utf8').toString('base64')}\n%OCR-END\n`;

  /* The page draws a facsimile of a scanned sheet so the file viewer shows
   * something recognisable instead of a blank frame. This is presentation only:
   * pdfToText() matches the %OCR-SIM block and returns before it ever looks at a
   * content stream, so what the pipeline extracts — and the OCR_LOW quality flag
   * that follows from it — is completely unaffected by what is drawn here. */
  // The PDF is written as latin1, so an en/em dash would silently vanish.
  const esc = (s) => String(s).replace(/[–—]/g, '-').replace(/([\\()])/g, '\\$1');
  const lines = [
    ['SIMULATED SCAN — NO TEXT LAYER', 9, 'F2', 0.45],
    ['', 9, 'F1', 0],
    ['Staff Overseas Travel SOP', 19, 'F2', 0.15],
    ['SOP-HRM-0001  ·  Revision 1.0  ·  Human Resources', 9, 'F1', 0.45],
    ['', 9, 'F1', 0],
    ['CHAPTER 1 — AUTHORISATION', 11, 'F2', 0.2],
    ['Article 1. Travel Approval', 11, 'F2', 0.2],
    ['All overseas travel on Bank business requires prior written approval from', 11, 'F1', 0.2],
    ['the employee division head and from Human Resources. Approval shall be', 11, 'F1', 0.2],
    ['obtained at least ten business days before departure.', 11, 'F1', 0.2],
    ['', 9, 'F1', 0],
    ['Article 2. Travel Purpose', 11, 'F2', 0.2],
    ['Overseas travel shall be approved only where the business purpose cannot', 11, 'F1', 0.2],
    ['reasonably be achieved by video conference.', 11, 'F1', 0.2],
    ['', 9, 'F1', 0],
    ['[ pages 2–14 of this scan are not reproduced in the sample fixture ]', 9, 'F1', 0.55],
  ];
  let y = 770;
  // A faint page tint, so the sheet reads as a scan rather than a white void.
  let stream = '0.976 0.973 0.965 rg\n0 0 595 842 re f\n0.85 0.85 0.83 RG\n0.5 w\n28 28 539 786 re S\n';
  for (const [txt, size, font, gray] of lines) {
    if (txt) {
      stream += `BT /${font} ${size} Tf ${gray} g 1 0 0 1 64 ${y} Tm (${esc(txt)}) Tj ET\n`;
    }
    y -= Math.round(size * 1.75);
  }

  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R'
      + ' /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
  ];
  let pdf = `%PDF-1.4\n${marker}`;
  for (const o of objs) pdf += o;
  pdf += 'trailer\n<< /Root 1 0 R /Size 7 >>\n%%EOF\n';
  return Buffer.from(pdf, 'latin1');
}

const TRAVEL_OCR_TEXT = `# Staff Overseas Travel SOP

## CHAPTER 1 — Authorisation

Article 1. Travel Approval
All overseas travel on Bank business requires prior written approval from the employee division head and from Human Resources. Approval shall be obtained at least ten business days before departure.

Article 2. Travel Purpose
Overseas travel shall be approved only where the business purpose cannot reasonably be achieved by video conference.

## CHAPTER 2 — Entitlements

Article 3. Class of Travel
Economy class shall be used for all flights with a scheduled duration below eight hours. Business class may be approved for flights of eight hours or more, and for members of the Executive Committee on any flight.

Article 4. Accommodation
Accommodation shall be booked through the Bank travel desk at the negotiated corporate rate. Where no corporate rate is available, the nightly rate shall not exceed USD 180 per night.

Article 5. Per Diem
A per diem allowance of USD 60 per full day is payable for meals and incidental expenses. The per diem is reduced by one third for each meal provided by the host or included in the accommodation.

Article 6. Advance Limit
An employee may request a travel advance covering expected expenses. The maximum travel advance is a limit of USD 5,000 per trip and shall be settled within ten business days of return.

## CHAPTER 3 — Expense Claims

Article 7. Claim Deadline
Expense claims shall be submitted within ten business days of return, with original receipts attached. Claims submitted after thirty days shall not be reimbursed except with the written approval of the Chief Financial Officer.

Article 8. Non-Reimbursable Expenses
Personal entertainment, minibar charges, spa services, in-flight purchases and fines are not reimbursable.

Article 9. Currency Conversion
Expenses incurred in foreign currency shall be converted at the rate on the credit card statement, or where cash was used, at the Bank published rate on the date of the expense.

Article 10. Insurance
Every travelling employee is covered by the Bank corporate travel insurance policy. The employee shall carry the policy number and the emergency assistance contact details while travelling.`;

export function generateBinarySamples() {
  const dir = config.samplesDir;
  fs.mkdirSync(dir, { recursive: true });

  // 1) A real .docx (HR Leave Policy)
  const docxPath = path.join(dir, 'POL-HRM-0002_Leave-Policy_v1.0.docx');
  fs.writeFileSync(docxPath, buildDocx([
    { heading: 1, text: 'Staff Leave Policy' },
    { heading: 2, text: 'CHAPTER 1 — Annual Leave' },
    { text: 'Article 1. Annual Leave Entitlement' },
    { text: 'A full-time employee is entitled to eighteen working days of paid annual leave per calendar year, accruing at one and a half days per completed month of service.' },
    { text: 'Article 2. Carry Forward' },
    { text: 'A maximum of five days of unused annual leave may be carried forward into the following calendar year and shall be used before 31 March, after which it lapses without payment.' },
    { text: 'Article 3. Leave Application' },
    { text: 'Annual leave shall be applied for at least five working days in advance and requires the approval of the line manager. Leave of more than ten consecutive working days additionally requires division head approval.' },
    { heading: 2, text: 'CHAPTER 2 — Sick Leave' },
    { text: 'Article 4. Sick Leave Entitlement' },
    { text: 'An employee is entitled to thirty days of paid sick leave per calendar year. Sick leave of more than two consecutive days requires a medical certificate from a registered practitioner.' },
    { text: 'Article 5. Notification' },
    { text: 'An employee unable to attend work due to illness shall notify their line manager before the start of business on the first day of absence.' },
    { heading: 2, text: 'CHAPTER 3 — Special Leave' },
    { text: 'Article 6. Maternity Leave' },
    { text: 'A female employee is entitled to ninety days of maternity leave on full pay, which may commence up to fifteen days before the expected date of delivery.' },
    { text: 'Article 7. Paternity Leave' },
    { text: 'A male employee is entitled to seven working days of paternity leave on full pay, to be taken within one month of the birth.' },
    { text: 'Article 8. Compassionate Leave' },
    { text: 'Three working days of compassionate leave on full pay are available on the death of an immediate family member.' },
    { text: 'Article 9. Unpaid Leave' },
    { text: 'Unpaid leave of up to three months may be granted at the discretion of Human Resources where annual leave is exhausted and the circumstances warrant it.' },
  ]));

  // 2) The scanned PDF with simulated low-confidence OCR
  const pdfPath = path.join(dir, 'SOP-HRM-0001_Staff-Overseas-Travel-SOP_v1.0_SCANNED.pdf');
  fs.writeFileSync(pdfPath, buildScannedPdf({
    text: TRAVEL_OCR_TEXT,
    meanConfidence: 0.83,
    pages: [
      { page: 11, confidence: 0.97, text: 'Article 5. Per Diem — recognised cleanly.' },
      // The three pages the spec walkthrough names, with the amount error.
      { page: 12, confidence: 0.71, text: 'Article 6. Advance Limit — "...maximum travel advance is a limit of USD 5,000 per trip..." (low confidence: the source page reads USD 50,000)' },
      { page: 13, confidence: 0.74, text: 'Article 7. Claim Deadline — smudged table, deadline digits uncertain.' },
      { page: 14, confidence: 0.78, text: 'Article 8. Non-Reimbursable Expenses — list partially illegible.' },
      { page: 15, confidence: 0.96, text: 'Article 9/10 — recognised cleanly.' },
    ],
  }));

  return { docxPath, pdfPath };
}

// CLI: node src/make-samples.js
if (process.argv[1]?.endsWith('make-samples.js')) {
  const out = generateBinarySamples();
  console.log('generated:\n  ' + Object.values(out).join('\n  '));
}
