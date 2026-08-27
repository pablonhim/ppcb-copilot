/**
 * Document Types & Code Scheme pane — §8.4, full CRUD.
 *
 * A type is BEHAVIOUR, not a label. It carries the doc_code prefix and whether
 * the approval gate is forced, so both consequences are stated in the dialog
 * before the button is pressed rather than discovered afterwards: renaming a
 * prefix does not rewrite the codes already issued (BR-11), and flipping the
 * gate applies to future revisions only.
 *
 * The coverage-floor table stays read-only. It exists because of a real finding:
 * PPCBank's own circular POU-019/0826 scores 0.71 clause coverage while being
 * perfectly well formed — a circular legitimately carries a salutation, a
 * preamble and a signature block outside any numbered section. A single global
 * floor would have flagged the client's own document as defective.
 */
import { useEffect, useState } from 'react';
import { Api } from '../../../api';
import type { DoctypesPane as DoctypesPaneData } from '../../../types';
import { ConfirmModal, FormModal } from '../../../ui/Modal';
import { toast } from '../../../ui/Toasts';
import { ErrorBox, Loading, useAsync } from '../../../ui/useAsync';
import { T } from '../../../shell/adminI18n';

type Row = DoctypesPaneData['rows'][number];

type Dialog =
  | { kind: 'add' }
  | { kind: 'edit'; type: Row }
  | { kind: 'del'; type: Row };

const asString = (v: unknown): string => (typeof v === 'string' ? v : '');

const WHY_FLOOR = (key: string) => (key === 'default'
  ? 'A policy puts nearly every sentence inside an Article, so it is held to a high floor.'
  : 'A circular legitimately carries a salutation, a preamble and a signature block outside any numbered '
    + 'section. The real PPCBank sample POU-019/0826 scores 0.71 while being perfectly well formed.');

const GATE_HINT = 'On: the approval gate is forced regardless of what the uploader ticks (BR-13). '
  + 'Off: the uploader chooses';

export function DoctypesPane({ onCount }: { onCount: (s: string) => void }) {
  const q = useAsync(() => Api.settingsPane.doctypes(), []);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  useEffect(() => { if (q.data) onCount(`${q.data.rows.length} ROWS`); }, [q.data, onCount]);

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="document types" />;
  const d = q.data;
  const close = () => setDialog(null);
  const done = (title: string, text: string, kind: 'ok' | 'warn' = 'ok') => {
    toast(title, text, kind); q.reload();
  };

  return (
    <>
      <div className="panel" style={{ maxWidth: 1240 }}>
        <div className="ph">{T('DOCUMENT TYPES')}
          <span className="r">THE PREFIX BECOMES THE doc_code · A FORCING TYPE OVERRIDES THE UPLOADER
            <button className="addbtn" id="addType" onClick={() => setDialog({ kind: 'add' })}>
              + Add type
            </button>
          </span>
        </div>
        <table>
          <thead><tr>
            <th style={{ width: '7%' }}>{T('CODE')}</th><th style={{ width: '18%' }}>{T('NAME')}</th>
            <th style={{ width: '7%' }}>{T('PREFIX')}</th><th style={{ width: '14%' }}>{T('APPROVAL GATE')}</th>
            <th style={{ width: '8%' }}>{T('DOCUMENTS')}</th><th style={{ width: '7%' }}>{T('ACTIVE')}</th>
            <th style={{ width: '7%' }}>{T('PENDING')}</th><th>{T('CODE RANGE')}</th>
            <th style={{ width: '12%' }}>{T('MANAGE')}</th>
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
                <td className="acts">
                  <button onClick={() => setDialog({ kind: 'edit', type: t })}>Edit</button>
                  <button className="warn" onClick={() => setDialog({ kind: 'del', type: t })}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel" style={{ maxWidth: 1240 }}>
        <div className="ph">{T('CLAUSE-COVERAGE FLOOR BY TYPE')}
          <span className="r">BELOW THIS, INGESTION RAISES CLAUSE_COVERAGE_LOW</span>
        </div>
        <table>
          <thead><tr>
            <th style={{ width: '18%' }}>{T('TYPE')}</th><th style={{ width: '12%' }}>{T('FLOOR')}</th>
            <th>{T('WHY IT DIFFERS')}</th>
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

      <p className="mono" style={{ fontSize: '9.5px', color: 'var(--ink-mute)', maxWidth: 1240 }}>
        A TYPE IS BEHAVIOUR, NOT A LABEL. THE PREFIX BECOMES THE FIRST SEGMENT OF EVERY doc_code THE TYPE
        ISSUES (<b>POL</b>-CMP-0001) AND THOSE CODES ARE PERMANENT (BR-11) — RENAMING A PREFIX DOES NOT
        REWRITE THEM.<br />
        &ldquo;ALWAYS REQUIRED&rdquo; OVERRIDES WHATEVER THE UPLOADER TICKED (BR-13), AND APPLIES TO
        REVISIONS SUBMITTED FROM THAT MOMENT ON — LIVE DOCUMENTS ARE UNTOUCHED.<br />
        THE COVERAGE FLOORS ABOVE ARE READ-ONLY: THEY COME FROM DEPLOYMENT CONFIGURATION, NOT FROM THIS
        SCREEN.
      </p>

      {dialog?.kind === 'add' ? (
        <FormModal
          title="Add document type"
          note={<>The <b>prefix</b> becomes the first segment of every <span className="mono">doc_code</span>
            {' '}this type issues (<span className="mono"><b>POL</b>-CMP-0001</span>). It is unique bank-wide,
            because the prefix is what makes a code identify its type.</>}
          submit="Create type"
          onClose={close}
          fields={[
            { k: 'code', label: 'Type code', type: 'text', hint: '2–8 letters or digits, e.g. CIR' },
            { k: 'name', label: 'Type name', type: 'text', hint: 'What a person calls it, e.g. Circular' },
            { k: 'prefix', label: 'Code prefix', type: 'text',
              hint: 'Usually the same as the code — change it only if the bank scheme differs' },
            { k: 'forcesApproval', label: 'Approval gate', type: 'toggle', v: false,
              on: 'approval is ALWAYS required for this type', hint: GATE_HINT },
          ]}
          onSave={async (v) => {
            const code = asString(v.code);
            await Api.createDocType({
              code, name: asString(v.name), prefix: asString(v.prefix) || code,
              forcesApproval: v.forcesApproval === true,
            });
            done('Document type created', `${code.toUpperCase()} — ${asString(v.name)}`);
          }}
        />
      ) : null}

      {dialog?.kind === 'edit' ? (
        <FormModal
          title={`Edit ${dialog.type.name}`}
          note={dialog.type.documents ? (
            <>{dialog.type.documents} document code(s) already carry the prefix
              {' '}<b>{dialog.type.prefix}</b>. Changing it does not rewrite them — doc_code is permanent
              (BR-11) — so the type would end up with two number lines.</>
          ) : 'No document uses this type yet, so the code and prefix can still be changed freely.'}
          onClose={close}
          fields={[
            { k: 'code', label: 'Type code', type: 'text', v: dialog.type.code },
            { k: 'name', label: 'Type name', type: 'text', v: dialog.type.name },
            { k: 'prefix', label: 'Code prefix', type: 'text', v: dialog.type.prefix,
              hint: 'Unique bank-wide — a prefix must identify exactly one type' },
            { k: 'forcesApproval', label: 'Approval gate', type: 'toggle',
              v: !!dialog.type.forces_approval, on: 'approval is ALWAYS required for this type',
              hint: 'Flipping this affects revisions submitted from now on. Live documents are untouched — '
                + 'it is not a way to re-gate published policy' },
          ]}
          onSave={async (v) => {
            const t = dialog.type;
            const out = await Api.updateDocType(t.id, {
              code: asString(v.code), name: asString(v.name), prefix: asString(v.prefix),
              forcesApproval: v.forcesApproval === true,
            });
            done('Document type updated', out.warning ?? t.name, out.warning ? 'warn' : 'ok');
          }}
        />
      ) : null}

      {dialog?.kind === 'del' ? (
        <ConfirmModal
          title={`Delete ${dialog.type.name}?`}
          note={dialog.type.documents ? (
            <>This type classifies <b>{dialog.type.documents} document(s)</b>, and their codes carry its
              prefix <b>{dialog.type.prefix}</b> permanently (BR-11). Deletion will be refused.</>
          ) : 'No document uses this type, so it can be removed outright.'}
          submit="Delete type"
          onClose={close}
          onSave={async () => {
            const t = dialog.type;
            await Api.deleteDocType(t.id);
            done('Document type deleted', t.name);
          }}
        />
      ) : null}
    </>
  );
}
