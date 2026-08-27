/**
 * Settings — the card grid, and the four detail panes behind the manageable
 * cards.
 *
 * A card is clickable only when there is something to manage; the ⚙ Manage
 * control is what makes that visible, so the affordance means something.
 *
 * A pane is a sub-screen with a back bar rather than a dialog. These tables are
 * wide — 19 departments, 26 permission keys — and a modal would force
 * horizontal scrolling for no reason.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Api } from '../../api';
import type { SettingsSummary } from '../../types';
import { ErrorBox, Loading, useAsync } from '../../ui/useAsync';
import { DepartmentsPane } from './panes/DepartmentsPane';
import { DoctypesPane } from './panes/DoctypesPane';
import { LlmPane } from './panes/LlmPane';
import { UsersPane } from './panes/UsersPane';
import { T } from '../../shell/adminI18n';

export type PaneKey = 'users' | 'departments' | 'doctypes' | 'llm';

/** Title and blurb for each pane, so the back bar and the head agree. */
export const PANES: Record<PaneKey, [string, string]> = {
  users: ['Users & Roles',
    'Who holds which role, in which department, and what they have actually done. A user may hold several '
    + 'roles — their menus are the union. Every change here is audit-logged.'],
  departments: ['Branches & Departments',
    'One list feeding document ownership, the Ask-screen scope chips, and Doc Manager / Approval Manager '
    + 'scoping. Rename once and every reference follows.'],
  doctypes: ['Document Types & Code Scheme',
    'The doc_code prefix and which types FORCE the approval gate regardless of what the uploader chose. '
    + 'Forcing applies to future revisions; live documents are untouched.'],
  llm: ['LLM & Embedding',
    'Model, endpoint and the widths around them. Changing the EMBEDDING model re-embeds every clause and '
    + 'schedules a golden-set re-run — it is not a like-for-like swap.'],
};

export function SettingsScreen() {
  const [pane, setPane] = useState<PaneKey | null>(null);
  if (pane) return <PaneShell pane={pane} onBack={() => setPane(null)} />;
  return <CardGrid onOpen={setPane} />;
}

/* --------------------------------------------------------------- card grid */
function CardGrid({ onOpen }: { onOpen: (p: PaneKey) => void }) {
  const q = useAsync(() => Api.settings(), []);
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading what="settings" />;
  const s: SettingsSummary = q.data;

  const card = (title: string, tip: string, desc: ReactNode, tags: ReactNode, pane?: PaneKey) => (
    <div key={title} className={`rule${pane ? ' manageable' : ''}`}
      {...(pane ? { 'data-pane': pane, tabIndex: 0, role: 'button' } : {})}
      onClick={pane ? () => onOpen(pane) : undefined}
      onKeyDown={pane ? (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(pane); }
      } : undefined}>
      <div className="rh">
        <div>
          <div className="rt" title={tip}>{title}</div>
          <div className="rd">{desc}</div>
        </div>
        {pane ? <button className="managebtn" tabIndex={-1}>{T('⚙ Manage')} <span className="ar">→</span></button> : null}
      </div>
      <div className="rb">{tags}</div>
    </div>
  );

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, maxWidth: 1000 }}>
        {card('Users & Roles',
          'Like an ID card + job title deciding which keys you carry. Change takes effect on the person’s next request. Rule: least privilege.',
          <>Add and edit users, assign the 5 roles (a user may hold several — menus are the union), set
            departments and branch, reset passwords. Role→permission-key mapping is read from the DB on every
            request, so a change takes effect immediately. Every edit is audit-logged.</>,
          <>
            <span className="tagx usr">{s.users.length} users</span>
            <span className="tagx">{s.roles.length} roles · {s.permissionKeys.length} permission keys</span>
          </>, 'users')}

        {card('Branches & Departments',
          'The org chart on the wall — one list feeding document ownership, scope chips, and manager scoping. Rename once, everywhere follows.',
          'The source for access rules, scope chips, and Doc Manager / Approval Manager scoping.',
          s.departments.map((d) => <span key={d.id} className="tagx">{d.name}</span>), 'departments')}

        {card('Document Types & Code Scheme',
          'Colored folders in a paper archive — the color carries rules. A type that forces approval does so for all FUTURE revisions; live documents untouched.',
          'Controls the doc_code prefix and which types FORCE the approval gate regardless of uploader choice.',
          s.docTypes.map((t) => (
            <span key={t.id} className={`tagx ${t.forces_approval ? 'role' : ''}`}>
              {t.prefix}{t.forces_approval ? ' — approval always required' : ''}
            </span>
          )), 'doctypes')}

        {card('LLM & Embedding',
          'Which expert the bank employs and where they sit. Swapping the EMBEDDING model rebuilds the whole card catalog: every clause re-embedded + golden exam re-taken.',
          'Model and endpoint within the approved network boundary (open point Q1). Changing the embedding model schedules re-evaluation.',
          <>
            <span className="tagx usr">Answer model: {s.llm.provider} · {s.llm.model}</span>
            <span className="tagx usr">Effort: {s.llm.effort}</span>
            <span className="tagx usr">Refusal fallbacks: {s.llm.fallbacks ? 'on' : 'off'}</span>
            <span className="tagx">${s.llm.priceIn} in / ${s.llm.priceOut} out per Mtok</span>
          </>, 'llm')}

        {card('Cache & Retention',
          'Front-desk FAQ sheet (cache, rewritten every 30d as a staleness safety net) + record-keeping law (retention). Permission-scoping of cache is a built-in seatbelt — not configurable off.',
          s.cache.note,
          <>
            <span className="tagx">Cache TTL {s.cache.ttlDays}d</span>
            <span className="tagx">Similarity ≥ {s.cache.similarity}</span>
            <span className="tagx usr">Permission-scoped: always</span>
          </>)}

        {card('Retrieval & Refusal',
          'How wide each narrowing step is, and how sure the system must be before it answers at all. The refusal threshold is tuned on the golden set.',
          'LV1/LV2/LV3 widths, the hybrid blend, and the score below which the system says "no relevant clause" instead of guessing.',
          <>
            <span className="tagx">LV1 → {s.retrieval.lv1TopDocs} docs</span>
            <span className="tagx">LV2 → {s.retrieval.lv2TopChapters} chapters</span>
            <span className="tagx">≤ {s.retrieval.finalChunks} clauses to the model</span>
            <span className="tagx usr">vector {s.retrieval.vectorWeight} / BM25 {s.retrieval.bm25Weight}</span>
            <span className="tagx role">refuse below {s.retrieval.refusalThreshold}</span>
          </>)}
      </div>

      <div className="panel" style={{ marginTop: 16, maxWidth: 1000 }}>
        <div className="ph">{T('ROLES → PERMISSION KEYS')}
          <span className="r">THE BACKEND CHECKS THESE ON EVERY REQUEST</span></div>
        {s.roles.map((r) => (
          <div key={r.key} className="qrow">
            <span className="qn">{r.key.slice(0, 8)}</span>
            <span className="grow">
              <b>{r.name}</b> — {r.permCount} keys<br />
              <span className="mono" style={{ fontSize: '9.5px', color: 'var(--ink-mute)' }}>
                {r.perms.join(' · ')}
              </span>
            </span>
          </div>
        ))}
      </div>

      <p className="mono" style={{ fontSize: '9.5px', color: 'var(--ink-mute)', marginTop: 14 }}>
        SUPER ADMIN ONLY · EVERY CHANGE HERE IS WRITTEN TO ADMIN ACTIONS IN AUDIT LOGS — NO EXEMPTIONS
      </p>
    </>
  );
}

/* -------------------------------------------------------------- pane shell */
function PaneShell({ pane, onBack }: { pane: PaneKey; onBack: () => void }) {
  const [title, blurb] = PANES[pane];
  const [count, setCount] = useState('');
  const editable = pane === 'users' || pane === 'departments';

  return (
    <>
      <div className="backbar">
        <button className="btn ghost" id="setBack" onClick={onBack}>{T('← Back to Settings')}</button>
        <span className="backnote">{title.toUpperCase()}{count ? ` · ${count}` : ''}</span>
      </div>
      <div className="dochead" style={{ maxWidth: 1240 }}>
        <div><h3>{title}</h3><div className="dm2">{blurb}</div></div>
      </div>

      {pane === 'users' ? <UsersPane onCount={setCount} /> : null}
      {pane === 'departments' ? <DepartmentsPane onCount={setCount} /> : null}
      {pane === 'doctypes' ? <DoctypesPane onCount={setCount} /> : null}
      {pane === 'llm' ? <LlmPane onCount={setCount} /> : null}

      <p className="mono" style={{ fontSize: '9.5px', color: 'var(--ink-mute)', marginTop: 14, maxWidth: 1240 }}>
        {editable
          ? 'EVERY CHANGE ON THIS SCREEN IS WRITTEN TO ADMIN ACTIONS IN THE AUDIT LOG, WITH ITS BEFORE AND '
            + 'AFTER VALUES, IN THE SAME TRANSACTION AS THE CHANGE — NO EXEMPTIONS, NOT EVEN FOR SUPER ADMIN. '
            + 'ACCOUNTS AND DEPARTMENTS ARE RETIRED, NEVER DELETED, WHILE ANYTHING STILL REFERENCES THEM (BR-05).'
          : 'READ-ONLY · THESE VALUES COME FROM DEPLOYMENT CONFIGURATION, NOT FROM THIS SCREEN'}
      </p>
    </>
  );
}
