/**
 * Source-file viewer (B2).
 *
 * ORIGINAL frames the real file — PDF only, because nothing else renders
 * natively in a browser. TEXT shows what the pipeline extracted and indexed,
 * with the asked terms highlighted, and is the only view a view-in-app-only
 * document (§9.0) is allowed to offer.
 */
import { useEffect, useState } from 'react';
import { Api } from '../api';
import type { FileView } from '../types';
import { Highlight } from './Highlight';

const kb = (n: number | null): string => {
  if (n === null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
};

/**
 * Render the extracted text with headings and article numbers picked out.
 * Every character is kept — including the raw # markers, only dimmed — because
 * the point of this view is that it is exactly what the index read.
 */
function ExtractedText({ text, question }: { text: string; question?: string | null | undefined }) {
  const lines = text.split('\n');
  return (
    <pre className="ftxt">
      {lines.map((ln, i) => {
        const h = /^(#{1,6})(\s+)(.*)$/.exec(ln);
        if (h) {
          return (
            <span key={i}>
              <span className={`fh h${h[1]!.length}`}>
                <span className="fm">{h[1]}{h[2]}</span>
                <Highlight text={h[3] ?? ''} question={question} />
              </span>
              {i < lines.length - 1 ? '\n' : ''}
            </span>
          );
        }
        const a = /^(Article\s+\d+[.)]?)(\s*)(.*)$/.exec(ln);
        if (a) {
          return (
            <span key={i}>
              <span className="fa">{a[1]}</span>{a[2]}
              <Highlight text={a[3] ?? ''} question={question} />
              {i < lines.length - 1 ? '\n' : ''}
            </span>
          );
        }
        return (
          <span key={i}>
            <Highlight text={ln} question={question} />
            {i < lines.length - 1 ? '\n' : ''}
          </span>
        );
      })}
    </pre>
  );
}

export function FileViewer({ documentId, revisionId, question, onClose, onOpenClauses }: {
  documentId: number;
  revisionId?: number;
  question?: string | null | undefined;
  onClose: () => void;
  onOpenClauses?: (documentId: number, question?: string | null) => void;
}) {
  const [file, setFile] = useState<FileView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'original' | 'text'>('text');

  useEffect(() => {
    let live = true;
    Api.fileView(documentId, revisionId)
      .then((f) => {
        if (!live) return;
        setFile(f);
        setView(f.inlineRenderable && f.canDownload ? 'original' : 'text');
      })
      .catch((e) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [documentId, revisionId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const both = !!file?.inlineRenderable && !!file?.canDownload;
  const href = file ? Api.fileHref(file.documentId, file.revisionId) : '';

  return (
    <div className="fv open" id="fv" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="fvbox" role="dialog" aria-modal="true" aria-labelledby="fvt">
        <div className="fvhead">
          <span className="t" id="fvt">{file ? (file.fileName ?? file.title) : error ? 'Cannot open file' : 'Opening…'}</span>
          <span className="sp" />
          <span className="fvacts" id="fvacts">
            {both ? (
              <span className="fvtabs">
                <button className={view === 'original' ? 'on' : ''} data-v="original" onClick={() => setView('original')}>ORIGINAL</button>
                <button className={view === 'text' ? 'on' : ''} data-v="text" onClick={() => setView('text')}>TEXT</button>
              </span>
            ) : null}
            {file?.canDownload ? <a className="dl" href={href} download>⬇ DOWNLOAD</a> : null}
            {file && onOpenClauses ? (
              <button className="inapp" onClick={() => { onClose(); onOpenClauses(file.documentId, question); }}>
                CLAUSES →
              </button>
            ) : null}
          </span>
          <button className="x" id="fvclose" onClick={onClose} title="Close (Esc)" aria-label="Close">✕</button>
        </div>

        <div className="fvmeta" id="fvmeta">
          {file ? (
            <>
              {file.docCode} · REV {file.revision} · {file.status} · {file.deptName.toUpperCase()}
              {' · EFFECTIVE '}{file.effectiveDate ?? 'N/A'}
              {file.kind ? ` · ${file.kind}` : ''}{file.bytes !== null ? ` ${kb(file.bytes)}` : ''}
              {file.specimen ? <span className="specimen">SPECIMEN · NOT PPCBANK POLICY</span> : null}
            </>
          ) : null}
        </div>

        <div className="fvbody" id="fvbody">
          {error ? <div className="fverr"><b>CANNOT OPEN</b>{error}</div> : null}
          {!file && !error ? <div className="fvload">LOADING FILE…</div> : null}
          {file && view === 'original' ? (
            <iframe className="fvframe" src={`${href}#view=FitH`} title={file.fileName ?? file.title} />
          ) : null}
          {file && view === 'text' ? (
            file.text ? (
              <>
                <div className="fvnote">
                  EXTRACTED TEXT — THIS IS WHAT THE SEARCH INDEX READ
                  {file.inlineRenderable || !file.canDownload
                    ? ''
                    : `. ${file.kind ?? 'THIS FORMAT'} CANNOT BE DISPLAYED IN THE BROWSER — USE DOWNLOAD FOR THE ORIGINAL`}
                </div>
                <ExtractedText text={file.text} question={question} />
              </>
            ) : (
              <div className="fverr">
                <b>NO TEXT STORED</b>
                This revision has no extracted text{file.canDownload ? ' — download the original instead' : ''}.
              </div>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}
