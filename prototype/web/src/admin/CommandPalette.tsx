/**
 * ⌘K palette. With no query it lists the screens this role can reach; typing
 * searches the document library too, so a document is one keystroke away from
 * anywhere.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Api } from '../api';
import type { LibraryRow } from '../types';
import type { ScreenKey } from './AdminApp';

interface Entry {
  kind: 'SCREEN' | 'DOC';
  label: string;
  sub?: string;
  run: () => void;
}

export function CommandPalette({ visible, meta, onClose, onGo, onOpenDocument }: {
  visible: ScreenKey[];
  meta: Record<ScreenKey, [string, string]>;
  onClose: () => void;
  onGo: (k: ScreenKey) => void;
  onOpenDocument: (id: number) => void;
}) {
  const [q, setQ] = useState('');
  const [docs, setDocs] = useState<LibraryRow[] | null>(null);
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  // The library is fetched once on first keystroke and filtered locally: the
  // palette must feel instant, and re-querying per character would not.
  useEffect(() => {
    if (q && docs === null) Api.library().then(setDocs).catch(() => setDocs([]));
  }, [q, docs]);

  const items = useMemo<Entry[]>(() => {
    const needle = q.trim().toLowerCase();
    const screens: Entry[] = visible.map((k) => ({
      kind: 'SCREEN' as const,
      label: meta[k][1],
      sub: meta[k][0],
      run: () => onGo(k),
    })).filter((e) => !needle || e.label.toLowerCase().includes(needle) || (e.sub ?? '').toLowerCase().includes(needle));

    if (!needle) return screens;

    const matched: Entry[] = (docs ?? [])
      .filter((d) => `${d.doc_code} ${d.title}`.toLowerCase().includes(needle))
      .slice(0, 12)
      .map((d) => ({
        kind: 'DOC' as const,
        label: d.title,
        sub: `${d.doc_code} · ${d.dept_name}`,
        run: () => onOpenDocument(d.id),
      }));
    return [...screens, ...matched];
  }, [q, docs, visible, meta, onGo, onOpenDocument]);

  // Keep the selection inside the list as it shrinks under the query.
  useEffect(() => { setSel((i) => Math.min(i, Math.max(0, items.length - 1))); }, [items.length]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((i) => Math.min(i + 1, items.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); items[sel]?.run(); }
  };

  return (
    <div className="cmdk open" id="cmdk" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cmdkbox" role="dialog" aria-modal="true" aria-label="Jump to">
        <input
          ref={inputRef}
          id="cmdkinput"
          value={q}
          placeholder="Jump to a screen, or search the document library…"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKey}
        />
        <div className="cmdklist" id="cmdklist">
          {items.length ? items.map((e, i) => (
            <div
              key={`${e.kind}${i}`}
              className={`cmdkitem${i === sel ? ' on' : ''}`}
              data-i={i}
              onMouseEnter={() => setSel(i)}
              onClick={() => e.run()}
            >
              <span className="kind">{e.kind}</span>
              <span>{e.label}</span>
              {e.sub ? <span className="sub">{e.sub}</span> : null}
            </div>
          )) : <div className="cmdkempty">Nothing matches.</div>}
        </div>
      </div>
    </div>
  );
}
