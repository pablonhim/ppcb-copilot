/**
 * Highlight the words from the question inside retrieved text.
 *
 * The vanilla client walked the DOM with a TreeWalker after render, replacing
 * text nodes. In React that is fighting the framework: the next render throws
 * the <mark> elements away. Here the text is split BEFORE render and returned
 * as nodes, so highlighting survives re-render and never touches the DOM.
 */
import type { ReactNode } from 'react';

const STOP = new Set(`a an the and or of for to in on at by from as is are was were be do does did have has
had i we you it they what which who when where why how can could should would shall will may might must if
then than there here about into over under only own same so too very just now need want get any some all
each per`.split(/\s+/));

/** Words worth marking: 3+ letters, not a stop word, or a number with 2+ digits. */
export function queryTerms(question: string): string[] {
  const raw = String(question).toLowerCase().match(/[a-z0-9][a-z0-9,._%-]*/g) ?? [];
  const cleaned = raw
    .map((w) => w.replace(/[.,_-]+$/, ''))
    .filter((w) => (/^\d/.test(w)
      ? w.replace(/\D/g, '').length >= 2
      : w.length >= 3 && !STOP.has(w)));
  return [...new Set(cleaned)];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @param text the text to render
 * @param question the asked question, or null for no highlighting
 * @param cls class on the <mark>; the stylesheet distinguishes contexts
 */
export function Highlight({ text, question, cls = 'hl' }: {
  text: string;
  question?: string | null | undefined;
  cls?: string;
}): ReactNode {
  if (!question) return text;
  const terms = queryTerms(question);
  if (!terms.length) return text;

  const re = new RegExp(`\\b(${terms.map(escapeRe).join('|')})\\b`, 'gi');
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(<mark className={cls} key={key++}>{m[0]}</mark>);
    last = m.index + m[0].length;
    // A zero-length match would loop forever; \b(...)\b cannot produce one, but
    // guard anyway rather than rely on the pattern staying that way.
    if (m[0].length === 0) re.lastIndex++;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
