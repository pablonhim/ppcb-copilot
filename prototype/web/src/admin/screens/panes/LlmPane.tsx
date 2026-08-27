/**
 * LLM & Embedding pane — read-only.
 *
 * The `rebuilds` flag on a group is the point of the screen: changing the
 * embedding model is not a like-for-like swap, it re-embeds every clause and
 * schedules a golden-set re-run. The row descriptions are coloured red in those
 * groups so that cost is visible before anyone edits a deployment variable.
 */
import { useEffect } from 'react';
import { Api } from '../../../api';
import { ErrorBox, Loading, useAsync } from '../../../ui/useAsync';
import { T } from '../../../shell/adminI18n';

export function LlmPane({ onCount }: { onCount: (s: string) => void }) {
  const q = useAsync(() => Api.settingsPane.llm(), []);

  useEffect(() => {
    if (q.data) onCount(`${q.data.groups.reduce((n, g) => n + g.rows.length, 0)} SETTINGS`);
  }, [q.data, onCount]);

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="llm & embedding" />;

  return (
    <>
      {q.data.groups.map((g) => (
        <div key={g.group} className="panel" style={{ maxWidth: 1100 }}>
          <div className="ph">{g.group.toUpperCase()}
            <span className="r">{g.rebuilds
              ? '⚠ CHANGING THESE RE-EMBEDS THE WHOLE CORPUS'
              : 'CHANGES TAKE EFFECT ON THE NEXT QUESTION'}</span>
          </div>
          <table>
            <thead><tr>
              <th style={{ width: '24%' }}>{T('SETTING')}</th><th style={{ width: '22%' }}>{T('VALUE')}</th>
              <th style={{ width: '18%' }}>{T('ENV VAR')}</th><th>{T('WHAT IT DOES')}</th>
            </tr></thead>
            <tbody>
              {g.rows.map(([label, value, envVar, why]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td className="mono"><b>{value}</b></td>
                  <td className="mono" style={{ fontSize: '9.5px', color: 'var(--ink-mute)' }}>{envVar}</td>
                  <td {...(g.rebuilds ? { style: { color: 'var(--red-ink)' } } : {})}>{why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
