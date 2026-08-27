/**
 * Upload — a new document, or a new revision of an existing one.
 *
 * The form is the same one the mockup shows, with two things that are rules
 * rather than layout:
 *
 *  - A document type that FORCES approval locks the approval toggle on. The
 *    uploader's preference does not survive contact with BR-13.
 *  - "Specific approvers" hides nobody: the uploader appears in the list,
 *    disabled, with the reason on the row. Four-eyes is easier to trust when you
 *    can see it applied to you.
 */
import { useEffect, useMemo, useState } from 'react';
import { Api, ApiError } from '../../api';
import type {
  AccessTargets, Approver, DocType, DocumentDetail as DocDetail, Principal,
} from '../../types';
import { can } from '../../shell/useSession';
import { toast } from '../../ui/Toasts';
import { useAsync } from '../../ui/useAsync';
import type { PickedFile, UploadOptions } from '../../ui/FileDrop';
import { FileDrop } from '../../ui/FileDrop';
import type { Nav } from '../AdminApp';
import { T } from '../../shell/adminI18n';

/* The limits and the sample corpus are SERVED — see GET /upload/options. The
 * list used to be hard-coded here and in the other client, and the two had
 * drifted from the samples directory and from the server's real 50 MB limit. */
const FALLBACK_OPTIONS: UploadOptions = {
  maxBytes: 50 * 1024 * 1024,
  maxFilenameChars: 100,
  extensions: ['.txt', '.md', '.docx', '.pdf'],
  samples: [],
};

type AccessMode = 'ALL_STAFF' | 'DEPT' | 'DEPT_ROLE' | 'USERS';
type Route = 'ALL' | 'SPECIFIC';

const DISABLED = { background: 'var(--paper)' } as const;

export function UploadScreen({ user, nav, documentId }: {
  user: Principal; nav: Nav; documentId: number | null;
}) {
  // /settings is ADMIN.USERS-only; a Doc Manager falls back to their own
  // departments, which is all they may own a document in anyway.
  const meta = useAsync(async () => {
    const settings = await Api.settings().catch(() => null);
    const doc = documentId ? await Api.document(documentId).catch(() => null) : null;
    const options = await Api.uploadOptions().catch(() => FALLBACK_OPTIONS);
    return { settings, doc, options };
  }, [documentId]);

  const [samplePath, setSamplePath] = useState('');
  /* A real upload and a sample pick are mutually exclusive: whichever the
   * uploader chose last is the one that is sent, and the other control says so
   * rather than sitting there looking equally armed. */
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [revKind, setRevKind] = useState<'MAJOR' | 'MINOR'>('MAJOR');
  const [title, setTitle] = useState('');
  const [deptId, setDeptId] = useState<number>(0);
  const [docTypeId, setDocTypeId] = useState<number>(0);
  const [effectiveDate, setEffectiveDate] = useState('');
  const [changeSummary, setChangeSummary] = useState('');

  const [approval, setApproval] = useState(false);
  const [route, setRoute] = useState<Route>('ALL');
  const [approverIds, setApproverIds] = useState<number[]>([]);

  const [accessOn, setAccessOn] = useState(false);
  const [accessMode, setAccessMode] = useState<AccessMode>('DEPT');
  const [accessRoleId, setAccessRoleId] = useState<number | null>(null);
  const [accessUserIds, setAccessUserIds] = useState<number[]>([]);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'notice' | 'alert'; text: string } | null>(null);

  const doc: DocDetail | null = meta.data?.doc ?? null;
  const isRevision = !!doc;
  const settings = meta.data?.settings ?? null;
  const options = meta.data?.options ?? FALLBACK_OPTIONS;

  const depts = useMemo(() => settings?.departments
    ?? user.departments.map((d) => ({ id: d.id, code: d.code, name: d.name })), [settings, user]);
  const types: DocType[] = settings?.docTypes ?? [];

  // Only departments you may upload into — the server enforces this too, but
  // offering a choice that will be refused is not a choice.
  const ownable = useMemo(() => depts.filter((d) =>
    user.departments.some((x) => x.id === d.id && !!x.managed) || can(user, 'ADMIN.USERS')),
  [depts, user]);

  useEffect(() => {
    if (!deptId && ownable[0]) setDeptId(ownable[0].id);
  }, [ownable, deptId]);
  useEffect(() => {
    if (!docTypeId && types[0]) setDocTypeId(types[0].id);
  }, [types, docTypeId]);
  useEffect(() => {
    if (!samplePath && options.samples[0]) setSamplePath(options.samples[0]);
  }, [options, samplePath]);

  const owningDept = isRevision ? doc.document.dept_id : deptId;
  const chosenType = types.find((t) => t.id === docTypeId);
  const forced = !!chosenType?.forces_approval;
  const approvalOn = forced || approval;

  // Eligible approvers, and the access targets, are fetched only once the
  // matching option is actually chosen.
  const approvers = useAsync(
    () => (approvalOn && route === 'SPECIFIC' && owningDept
      ? Api.approvers(owningDept)
      : Promise.resolve<Approver[] | null>(null)),
    [approvalOn, route, owningDept]);

  const targets = useAsync(
    () => (accessOn && (accessMode === 'DEPT_ROLE' || accessMode === 'USERS')
      ? Api.accessTargets()
      : Promise.resolve<AccessTargets | null>(null)),
    [accessOn, accessMode]);

  /** Translate the chosen access mode into BR-04 union rules. */
  const accessRules = (): { rule_type: string; target_id?: number }[] | null => {
    if (!accessOn) return null;
    if (accessMode === 'ALL_STAFF') return [{ rule_type: 'ALL_STAFF' }];
    if (accessMode === 'DEPT') return [{ rule_type: 'DEPT', target_id: owningDept }];
    if (accessMode === 'DEPT_ROLE') {
      return accessRoleId
        ? [{ rule_type: 'DEPT', target_id: owningDept }, { rule_type: 'ROLE', target_id: accessRoleId }]
        : [{ rule_type: 'DEPT', target_id: owningDept }];
    }
    return accessUserIds.length
      ? accessUserIds.map((id) => ({ rule_type: 'USER', target_id: id }))
      : null;
  };

  const submit = async () => {
    const specific = approvalOn && route === 'SPECIFIC';
    if (specific && !approverIds.length) {
      setMessage({ kind: 'alert',
        text: 'Select at least one approver, or choose "All approvers in the owning department".' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      /* A real file wins over the sample pick. Sending both would leave the
       * server to guess, and saveUpload() takes samplePath first — so the file
       * the uploader just dropped would be silently ignored. */
      const body = {
        ...(picked
          ? { filename: picked.filename, contentBase64: picked.contentBase64 }
          : { samplePath }),
        changeSummary: changeSummary || null,
        effectiveDate: effectiveDate || null,
        approvalRequired: approvalOn,
        approverIds: specific ? approverIds : null,
        accessRules: accessRules(),
      };
      const out = isRevision
        ? await Api.createRevision(doc.document.id, { ...body, revisionKind: revKind })
        : await Api.createDocument({ ...body, title, deptId, docTypeId, revision: '1.0' });

      setMessage({ kind: 'notice', text: `Created ${out.docCode} rev ${out.revision} (scope ${out.scope})`
        + (out.approvalRequired
          ? ` — PENDING_APPROVAL, routed to ${specific ? `${approverIds.length} named approver(s)` : 'all approvers in the department'}`
          : '')
        + (out.access ? ` · access: ${out.access.replace(/^Visible to:\s*/, '')}` : '')
        + '. Indexing…' });
      toast('Upload accepted', `${out.docCode} rev ${out.revision}`);
      const openId = out.documentId ?? doc?.document.id;
      // Give the pipeline a moment so the detail screen opens on real progress
      // rather than an empty QUEUED row.
      if (openId) window.setTimeout(() => nav.openDocument(openId), 1500);
    } catch (e) {
      setMessage({ kind: 'alert',
        text: e instanceof ApiError ? e.message + (e.rule ? ` [${e.rule}]` : '') : String(e) });
    } finally { setBusy(false); }
  };

  return (
    <div className="accwrap" style={{ maxWidth: 880 }}>
      <FileDrop options={options} picked={picked} disabled={busy}
        onPick={setPicked} onClear={() => setPicked(null)} />

      <div className="formgrid">
        <div className="ffield"><label>{T('DOCUMENT')}</label>
          <input disabled style={DISABLED}
            value={isRevision
              ? `${doc.document.doc_code} · ${doc.document.title}`
              : 'New document (a new doc code is generated)'} /></div>

        <div className="ffield"><label>{T('REVISION')}</label>
          {isRevision ? (
            <select id="revKind" value={revKind}
              onChange={(e) => setRevKind(e.target.value as 'MAJOR' | 'MINOR')}>
              <option value="MAJOR">
                {doc.nextRevision.major.revision} — MAJOR (rule change) · computed from {doc.revisions[0]?.revision ?? '—'}
              </option>
              <option value="MINOR">{doc.nextRevision.minor.revision} — MINOR (editorial only)</option>
            </select>
          ) : <input disabled style={DISABLED} value="1.0 — first revision" />}
        </div>

        <div className="ffield"><label>{T('SOURCE FILE')}</label>
          {picked ? (
            <input disabled style={DISABLED} value={`${picked.filename} — uploaded file`} />
          ) : (
            <select id="file" value={samplePath} onChange={(e) => setSamplePath(e.target.value)}>
              {options.samples.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          )}
          <div className="edhint">{picked
            ? 'The dropped file is what gets submitted — remove it above to pick from the corpus instead.'
            : 'The seeded demo corpus — mostly markdown fixtures, which is why it is wider than what an upload accepts. Your own file goes in the zone above: Word or PDF.'}</div></div>

        <div className="ffield"><label>{T('TITLE')}</label>
          {isRevision
            ? <input disabled style={DISABLED} value={doc.document.title} />
            : <input id="title" value={title} placeholder="Document title"
              onChange={(e) => setTitle(e.target.value)} />}
        </div>

        <div className="ffield"><label>{T('DEPARTMENT (OWNER)')}</label>
          {isRevision
            ? <input disabled style={DISABLED} value={doc.document.dept_name} />
            : (
              <select id="dept" value={deptId} onChange={(e) => setDeptId(Number(e.target.value))}>
                {ownable.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            )}
        </div>

        <div className="ffield"><label>{T('DOCUMENT TYPE')}</label>
          {isRevision
            ? <input disabled style={DISABLED} value={doc.document.doc_type_name} />
            : (
              <select id="dtype" value={docTypeId}
                title="List managed in Settings → Document Types. A type that forces the approval gate locks the toggle below ON."
                onChange={(e) => setDocTypeId(Number(e.target.value))}>
                {types.map((t) => (
                  <option key={t.id} value={t.id} data-force={t.forces_approval}>
                    {t.name}{t.forces_approval ? ' — forces approval' : ''}
                  </option>
                ))}
              </select>
            )}
        </div>

        <div className="ffield"><label>{T('EFFECTIVE DATE')}</label>
          <input id="eff" type="date" value={effectiveDate}
            onChange={(e) => setEffectiveDate(e.target.value)} /></div>

        <div className="ffield"><label>{T('CHANGE SUMMARY (REQUIRED FOR MAJOR)')}</label>
          <input id="summary" value={changeSummary} placeholder="What changed and why"
            onChange={(e) => setChangeSummary(e.target.value)} /></div>
      </div>

      {/* ---- approval gate ------------------------------------------------ */}
      <div className="togglerow">
        <span
          className={`sw2${approvalOn ? '' : ' off'}`}
          id="apprSw"
          role="button"
          tabIndex={forced ? -1 : 0}
          style={forced ? { cursor: 'not-allowed' } : { cursor: 'pointer' }}
          title={forced ? 'Locked ON by the document type (BR-13)' : ''}
          onClick={() => { if (!forced) setApproval((v) => !v); }}
          onKeyDown={(e) => {
            if (!forced && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setApproval((v) => !v); }
          }}
        />
        <div style={{ flex: 1 }}>
          <b style={{ fontSize: 13 }}>Approval required</b>
          <div style={{ fontSize: '11.5px', color: 'var(--ink-mute)', marginTop: 2 }}>
            Optional — but once chosen, this revision <b>cannot go live until an Approval Manager approves it</b>.
            Pipeline-verified in staging first, then queued for approval. The uploader cannot self-approve
            (four-eyes).
          </div>

          {approvalOn ? (
            <div id="apprRoute" style={{ marginTop: 12 }}>
              <div className="routeopt">
                <label className="radiorow">
                  <input type="radio" name="aroute" value="ALL" checked={route === 'ALL'}
                    onChange={() => setRoute('ALL')} />
                  <span><b>All approvers in the owning department</b>
                    <span className="rd">Any Approval Manager of that department sees it in their queue and may
                      decide (the default, E1).</span></span>
                </label>
                <label className="radiorow">
                  <input type="radio" name="aroute" value="SPECIFIC" checked={route === 'SPECIFIC'}
                    onChange={() => setRoute('SPECIFIC')} />
                  <span><b>Specific approvers</b>
                    <span className="rd">Only the people you name below see it and may decide. Everyone
                      else — including other Approval Managers — is blocked.</span></span>
                </label>
              </div>

              {route === 'SPECIFIC' ? (
                <div id="approverList" className="approverlist">
                  {approvers.error ? <div className="alert">{approvers.error}</div>
                    : !approvers.data ? <div className="loading">LOADING ELIGIBLE APPROVERS…</div>
                      : !approvers.data.length ? (
                        <div className="alert">
                          No user holds the APPROVAL.DECIDE key. Assign an Approval Manager in Settings first.
                        </div>
                      ) : approvers.data.map((u) => (
                        <label key={u.id} className={`approver${u.isSelf ? ' self' : ''}`}>
                          <input type="checkbox" value={u.id} disabled={u.isSelf}
                            checked={approverIds.includes(u.id)}
                            onChange={(e) => setApproverIds((ids) => (e.target.checked
                              ? [...ids, u.id] : ids.filter((x) => x !== u.id)))} />
                          <span><b>{u.full_name}</b> <span className="rd">
                            {u.username} · {(u.roles ?? '').replace(/,/g, ' + ')}
                            {u.inDept ? '' : ' · other department'}
                            {u.isSelf ? ' · you uploaded this, so you cannot approve it' : ''}
                          </span></span>
                        </label>
                      ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* ---- search access at upload -------------------------------------- */}
      <div className="togglerow" style={{ marginTop: 10 }}>
        <span className={`sw2${accessOn ? '' : ' off'}`} id="accSw" role="button" tabIndex={0}
          onClick={() => setAccessOn((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAccessOn((v) => !v); }
          }} />
        <div style={{ flex: 1 }}>
          <b style={{ fontSize: 13 }}>Change search access now</b>
          {accessOn ? (
            <div id="accessPick" style={{ marginTop: 12 }}>
              <div className="routeopt">
                {([
                  ['ALL_STAFF', 'All staff', 'Every authenticated employee can find it in search.'],
                  ['DEPT', 'Owning department only', 'Members of the department that owns the document.'],
                  ['DEPT_ROLE', 'Department + a role',
                    'Adds everyone holding a chosen role, in any department (rules combine as a union).'],
                  ['USERS', 'Named users only',
                    'Restricted circulation — invisible to everyone else, even in "no results" (BR-04, EC-10).'],
                ] as [AccessMode, string, string][]).map(([mode, label, why]) => (
                  <label key={mode} className="radiorow">
                    <input type="radio" name="acc" value={mode} checked={accessMode === mode}
                      onChange={() => setAccessMode(mode)} />
                    <span><b>{label}</b><span className="rd">{why}</span></span>
                  </label>
                ))}
              </div>

              {accessMode === 'DEPT_ROLE' || accessMode === 'USERS' ? (
                <div id="accExtra" className="approverlist">
                  {targets.error ? <div className="alert">{targets.error}</div>
                    : !targets.data ? <div className="loading">LOADING…</div>
                      : accessMode === 'DEPT_ROLE' ? targets.data.roles.map((r) => (
                        <label key={r.id} className="approver">
                          <input type="radio" name="accrole" value={r.id}
                            checked={accessRoleId === r.id}
                            onChange={() => setAccessRoleId(r.id)} />
                          <span><b>{r.name}</b> <span className="rd">{r.key}</span></span>
                        </label>
                      )) : targets.data.users.map((u) => (
                        <label key={u.id} className="approver">
                          <input type="checkbox" name="accuser" value={u.id}
                            checked={accessUserIds.includes(u.id)}
                            onChange={(e) => setAccessUserIds((ids) => (e.target.checked
                              ? [...ids, u.id] : ids.filter((x) => x !== u.id)))} />
                          <span><b>{u.full_name}</b> <span className="rd">
                            {u.username} · {u.departments ?? 'no department'}</span></span>
                        </label>
                      ))}
                </div>
              ) : null}

              <div className="askhint" style={{ marginTop: 8 }}>
                SAVING ACCESS AT UPLOAD IS AUDIT-LOGGED AND INVALIDATES RELATED CACHED ANSWERS
              </div>
            </div>
          ) : (
            <div style={{ fontSize: '11.5px', color: 'var(--ink-mute)', marginTop: 2 }} id="accHint">
              {isRevision
                ? 'Off — inherits this document’s current rules (editable later in the Access tab).'
                : 'Off — a new document defaults to your department only (BR-04a); widen it later in the Access tab.'}
            </div>
          )}
        </div>
      </div>

      <div className="savebar" style={{ marginTop: 18 }}>
        <button className="btn gold" id="submit" disabled={busy} onClick={() => void submit()}>
          {busy ? 'Uploading…' : 'Submit — parse & verify in staging'}
        </button>
        <button className="btn ghost" id="cancel"
          onClick={() => (isRevision ? nav.openDocument(doc.document.id) : nav.go('lib'))}>Cancel</button>
        <span className="note">
          NEXT: QUEUED → PROCESSING → VERIFYING → {approvalOn ? 'APPROVAL → ' : ''}ACTIVE
        </span>
      </div>

      <div id="upMsg">
        {busy ? <div className="loading">UPLOADING → QUEUED…</div> : null}
        {message ? <div className={message.kind}>{message.text}</div> : null}
      </div>
    </div>
  );
}
