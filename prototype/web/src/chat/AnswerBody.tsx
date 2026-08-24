/**
 * The answer prose, with the model's "(see [n])" markers turned into clickable
 * citation chips.
 *
 * The vanilla client did this by escaping the answer to an HTML string and
 * running two regex replacements over it. That works but it means building
 * markup out of user-adjacent text, and one missed escape is an injection. Here
 * the answer is split into React nodes, so the text can never be interpreted as
 * markup no matter what the model returns.
 */
import type { ReactNode } from 'react';
import type { AskResponse, Citation } from '../types';

const CITE_RE = /\s*\(see \[(\d+)\]\)|\s*\[(\d+)\]/g;

export function AnswerBody({ res, onCite }: {
  res: AskResponse;
  onCite: (c: Citation) => void;
}) {
  const text = res.answer;
  const used = new Set<number>();
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  let m: RegExpExecArray | null;

  const chip = (idx: number): ReactNode | null => {
    const c = res.citations[idx];
    if (!c) return null;
    used.add(idx);
    return (
      <span
        className="chip"
        key={`c${key++}`}
        role="button"
        tabIndex={0}
        onClick={() => onCite(c)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onCite(c); } }}
      >
        📄 {c.docTitle} · {c.clauseNo}
      </span>
    );
  };

  CITE_RE.lastIndex = 0;
  while ((m = CITE_RE.exec(text)) !== null) {
    const n = Number(m[1] ?? m[2]);
    const el = chip(n - 1);
    if (m.index > last) nodes.push(text.slice(last, m.index));
    // A marker with no matching citation is left as the model wrote it rather
    // than silently deleted — BR-01 validates citations server-side, so a
    // leftover marker is information, not noise to hide.
    nodes.push(el ? <>{' '}{el}</> : m[0]);
    last = m.index + m[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));

  const extra = res.citations
    .map((c, i) => (used.has(i) ? null : c))
    .filter((c): c is Citation => c !== null);

  return (
    <div className="ans">
      {nodes.map((n, i) => <span key={i}>{n}</span>)}
      {extra.length ? ' ' : null}
      {extra.map((c, i) => (
        <span
          className="chip"
          key={`x${i}`}
          role="button"
          tabIndex={0}
          onClick={() => onCite(c)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onCite(c); } }}
        >
          📄 {c.docTitle} · {c.clauseNo}
        </span>
      ))}
    </div>
  );
}
