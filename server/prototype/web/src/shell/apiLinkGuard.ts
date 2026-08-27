/**
 * Downloads and CSV exports are plain `<a href="/api/...">`. The browser fetches
 * those itself, so they never pass through api() and never see its 401 rule. On
 * a dead session the server answers with JSON and the browser RENDERS it: the
 * file popup fills with {"error":"not authenticated"} instead of the document.
 * That is the last place those words could still reach a reader.
 *
 * One delegated listener covers every such link, now and any added later. The
 * click is held, the session checked, then the SAME anchor is clicked again with
 * a marker so the guard steps aside — which keeps the browser's own download
 * behaviour exactly as it was, rather than reimplementing it with a location
 * assignment or a blob (both of which get `download`, Content-Disposition and
 * inline PDF rendering subtly wrong).
 *
 * /session answers 200 whether or not you are signed in, so the check itself can
 * never be the thing that trips the rule.
 */
import { Api } from '../api';

export function installApiLinkGuard(onDead: () => void): () => void {
  const handler = async (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    const a = target?.closest?.('a[href^="/api/"]') as HTMLAnchorElement | null;
    if (!a || a.dataset['sessionChecked']) return;
    e.preventDefault();

    let alive = false;
    try {
      alive = !!(await Api.session()).authenticated;
    } catch {
      return;   // api() has already routed a 401 back to sign-in
    }
    if (!alive) { onDead(); return; }

    a.dataset['sessionChecked'] = '1';
    a.click();
    delete a.dataset['sessionChecked'];
  };

  document.addEventListener('click', handler, true);
  return () => document.removeEventListener('click', handler, true);
}
