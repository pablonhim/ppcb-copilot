/**
 * Toasts, and the hook screens use to raise one.
 *
 * A module-level store rather than context, because a toast is raised from
 * event handlers deep inside forms and tables where threading a context down
 * would mean touching every component in between for a notification that has
 * nothing to do with their data.
 */
import { useEffect, useState } from 'react';

export interface Toast {
  id: number;
  title: string;
  text: string;
  kind: 'ok' | 'warn' | 'err';
}

let seq = 0;
let items: Toast[] = [];
const listeners = new Set<(t: Toast[]) => void>();
const emit = () => { for (const fn of listeners) fn(items); };

const LIFETIME_MS = 3600;

export function toast(title: string, text = '', kind: Toast['kind'] = 'ok'): void {
  const t: Toast = { id: ++seq, title, text, kind };
  items = [...items, t];
  emit();
  window.setTimeout(() => {
    items = items.filter((x) => x.id !== t.id);
    emit();
  }, LIFETIME_MS);
}

export function ToastHost() {
  const [list, setList] = useState<Toast[]>(items);
  useEffect(() => {
    listeners.add(setList);
    return () => { listeners.delete(setList); };
  }, []);
  if (!list.length) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.kind === 'ok' ? '' : t.kind}`}>
          <b>{t.title}</b>{t.text}
        </div>
      ))}
    </div>
  );
}
