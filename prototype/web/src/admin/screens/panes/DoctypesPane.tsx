/**
 * Document Types & Code Scheme pane — read-only.
 *
 * The coverage-floor table exists because of a real finding: PPCBank's own
 * circular POU-019/0826 scores 0.71 clause coverage while being perfectly well
 * formed — a circular legitimately carries a salutation, a preamble and a
 * signature block outside any numbered section. A single global floor would have
 * flagged the client's own document as defective.
 */
import { useEffect } from 'react';
import { Api } from '../../../api';
import { ErrorBox, Loading, useAsync } from '../../../ui/useAsync';

const WHY_FLOOR = (key: string) => (key === 'default'
  ? 'A policy puts nearly every sentence inside an Article, so it is held to a high floor.'
  : 'A circular legitimately carries a salutation, a preamble and a signature block outside any numbered '
    + 'section. The real PPCBank sample POU-019/0826 scores 0.71 while being perfectly well formed.');

export function DoctypesPane({ onCount }: { onCount: (s: string) => void }) {
  const q = useAsync(() => Api.settingsPane.doctypes(), []);

  useEffect(() => { if (q.data) onCount(`${q.data.rows.length} ROWS`); }, [q.data, onCount]);

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="document types" />;
  const d = q.data;

  return (
    <>
      <div className="panel" style={{ maxWidth: 1100 }}>
        <div className="ph">DOCUMENT TYPES
          <span className="r">THE PREFIX BECOMES THE doc_code · A FORCING TYPE OVERRIDES THE UPLOADER</span>
        </div>
        <table>
          <thead><tr>
            <th style={{ width: '8%' }}>CODE</th><th style={{ width: '22%' }}>NAME</th>
            <th style={{ width: '8%' }}>PREFIX</th><th style={{ width: '16%' }}>APPROVAL GATE</th>
            <th style={{ width: '9%' }}>DOCUMENTS</th><th style={{ width: '9%' }}>ACTIVE</th>
            <th style={{ width: '8%' }}>PENDING</th><th>CODE RANGE</th>
          </tr></thead>
          <tbody>
            {d.rows.map((t) => (
              <tr key={t.id}>
                <td className="mono"><b>{t.code}</b></td>
                <td>{t.name}</td>
                <td className="mono">{t.prefix}</td>
                <td>{t.forces_approval
                  ? <span className="tagx role">always required</span>
                  : <span className="tagx">uploader chooses</span>}</td>
                <td className="mono">{t.documents}</td>
                <td className="mono">{t.active_revisions}</td>
                <td className="mono">{t.pending || 0}</td>
                <td className="mono" style={{ fontSize: '9.5px' }}>
                  {t.documents
                    ? `${t.first_code} … ${t.last_code}`
                    : <span style={{ color: 'var(--ink-mute)' }}>none yet</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel" style={{ maxWidth: 1100 }}>
        <div className="ph">CLAUSE-COVERAGE FLOOR BY TYPE
          <span className="r">BELOW THIS, INGESTION RAISES CLAUSE_COVERAGE_LOW</span>
        </div>
        <table>
          <thead><tr>
            <th style={{ width: '18%' }}>TYPE</th><th style={{ width: '12%' }}>FLOOR</th>
            <th>WHY IT DIFFERS</th>
          </tr></thead>
          <tbody>
            {Object.entries(d.coverageFloors).map(([k, v]) => (
              <tr key={k}>
                <td className="mono"><b>{k}</b></td>
                <td className="mono">{v}</td>
                <td>{WHY_FLOOR(k)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
