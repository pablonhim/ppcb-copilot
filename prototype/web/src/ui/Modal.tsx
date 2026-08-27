/**
 * Modal, and the declarative form built on it.
 *
 * The behaviour that matters is the error path. Every guard in the API refuses
 * with a sentence explaining why; the form shows that sentence inline and stays
 * open with the user's input intact. Losing the input to an alert() would also
 * lose the reason, which is the only useful part.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { T } from '../shell/adminI18n';

interface ModalProps {
  title: string;
  note?: ReactNode;
  danger?: boolean;
  wide?: boolean;
  onClose: () => void;
  footer?: ReactNode;
  children?: ReactNode;
}

export function Modal({ title, note, danger, wide, onClose, footer, children }: ModalProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  // Escape closes, and focus starts inside the dialog rather than wherever the
  // page happened to have it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    document.addEventListener('keydown', onKey);
    const first = boxRef.current?.querySelector<HTMLElement>(
      'input:not([type=hidden]):not([disabled]), select, textarea, button');
    first?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="ed open" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={boxRef} className={`edbox${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="edhead">
          <span className="t" id={titleId}>{title}</span>
          <button className="x" onClick={onClose} title="Cancel (Esc)" aria-label="Cancel">✕</button>
        </div>
        {note ? <div className={`ednote${danger ? ' danger' : ''}`}>{note}</div> : null}
        <div className="edbody">{children}</div>
        {footer ? <div className="edfoot">{footer}</div> : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- fields */
export type FieldValue = string | boolean | string[] | DeptPick[] | DeptPick | null;
export interface DeptPick { deptId: number; managed: boolean }
export interface Option { value: string; label: string; hint?: string; disabled?: boolean }

export type Field =
  | { k: string; label: string; type: 'text' | 'email' | 'password'; v?: string; hint?: ReactNode; placeholder?: string }
  | { k: string; label: string; type: 'select'; v?: string; options: Option[]; hint?: ReactNode }
  /** Exactly one department, searchable, with its own manage flag. */
  | { k: string; label: string; type: 'deptone'; v?: DeptPick | null; options: Option[]; hint?: ReactNode }
  | { k: string; label: string; type: 'toggle'; v?: boolean; on?: string; hint?: ReactNode }
  | { k: string; label: string; type: 'checks'; v?: string[]; options: Option[]; hint?: ReactNode }
  /** Exactly one of `options`. Same markup as `checks`, so the two read alike. */
  | { k: string; label: string; type: 'radio'; v?: string | null; options: Option[]; hint?: ReactNode }
  | { k: string; label: string; type: 'depts'; v?: DeptPick[]; options: Option[]; hint?: ReactNode };

const initial = (f: Field): FieldValue => {
  switch (f.type) {
    case 'toggle': return f.v ?? false;
    case 'checks': return f.v ?? [];
    case 'radio': return f.v ?? null;
    case 'depts': return f.v ?? [];
    case 'deptone': return f.v ?? null;
    case 'password': return '';
    default: return f.v ?? '';
  }
};

interface FormModalProps {
  title: string;
  note?: ReactNode;
  submit?: string;
  danger?: boolean;
  wide?: boolean;
  fields: Field[];
  onClose: () => void;
  onSave: (values: Record<string, FieldValue>) => Promise<void>;
}

export function FormModal({ title, note, submit, danger, wide, fields, onClose, onSave }: FormModalProps) {
  const [values, setValues] = useState<Record<string, FieldValue>>(() =>
    Object.fromEntries(fields.map((f) => [f.k, initial(f)])));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (k: string, v: FieldValue) => setValues((prev) => ({ ...prev, [k]: v }));

  const save = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      await onSave(values);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }, [values, onSave, onClose]);

  return (
    <Modal
      title={title}
      {...(note !== undefined ? { note } : {})}
      {...(danger !== undefined ? { danger } : {})}
      {...(wide !== undefined ? { wide } : {})}
      onClose={onClose}
      footer={(
        <>
          <button className="btn ghost" onClick={onClose} disabled={busy}>{T('Cancel')}</button>
          <button
            className={`btn${danger ? ' danger' : ''}`}
            id="edSave"
            onClick={save}
            disabled={busy}
          >
            {busy ? 'Saving…' : T(submit ?? 'Save')}
          </button>
        </>
      )}
    >
      {error ? <div className="ederr" id="edErr">{error}</div> : null}
      {fields.map((f) => (
        <div className="edrow" key={f.k}>
          <label htmlFor={`f_${f.k}`}>{f.label}</label>
          <div className="edin">
            <FieldInput
              field={f}
              value={values[f.k] ?? initial(f)}
              onChange={(v) => set(f.k, v)}
              onEnter={save}
            />
            {f.hint ? <div className="edhint">{f.hint}</div> : null}
          </div>
        </div>
      ))}
    </Modal>
  );
}

/**
 * ONE department, typed rather than hunted for.
 *
 * The checkbox wall this replaces was nineteen departments long, every one of
 * them scrolled past on the way to creating a single teller. Membership and
 * "manage" stay one control, because a manager who is not a member is a state
 * the access model cannot express.
 *
 * Its own component rather than a case in the switch, because it needs state —
 * the query and whether the list is open — and FieldInput is a plain function.
 */
function DeptOne({ id, options, value, onChange }: {
  id: string;
  options: Option[];
  value: DeptPick | null;
  onChange: (v: DeptPick | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  /* The list is position:fixed, so it has to be told where the field is. Fixed
   * because the dialog body scrolls (.edbody has overflow-y:auto) and would
   * otherwise clip it — which is what cut this list off at the dialog footer,
   * showing two departments out of nineteen. */
  const [at, setAt] = useState<{ left: number; width: number; top?: number; bottom?: number } | null>(null);

  const place = useCallback(() => {
    const el = search.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    // Flip above when there is no room below, so a field near the bottom of a
    // dialog still shows its options rather than two of them.
    setAt(below < 224 && r.top > below
      ? { left: r.left, width: r.width, bottom: window.innerHeight - r.top + 4 }
      : { left: r.left, width: r.width, top: r.bottom + 4 });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    place();
    // Fixed coordinates go stale the moment anything moves underneath them.
    const reflow = () => place();
    window.addEventListener('resize', reflow);
    document.addEventListener('scroll', reflow, true);
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => {
      window.removeEventListener('resize', reflow);
      document.removeEventListener('scroll', reflow, true);
      document.removeEventListener('mousedown', away);
    };
  }, [open, place]);

  const chosen = value ? options.find((o) => String(o.value) === String(value.deptId)) ?? null : null;
  const needle = query.trim().toLowerCase();
  const shown = needle ? options.filter((o) => o.label.toLowerCase().includes(needle)) : options;

  return (
    <div className="deptpick" id={id} ref={box}>
      <input
        type="text"
        ref={search}
        className="deptsearch"
        role="combobox"
        aria-expanded={open}
        autoComplete="off"
        placeholder={chosen ? chosen.label : 'Type to find a department…'}
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
      />
      {open ? (
        <div className="deptopts" style={at ? { left: at.left, width: at.width, ...(at.top !== undefined ? { top: at.top } : { bottom: at.bottom }) } : undefined}>
          {shown.length ? shown.map((o) => (
            <button
              type="button"
              key={o.value}
              className={`deptopt${chosen?.value === o.value ? ' on' : ''}`}
              onClick={() => {
                onChange({ deptId: Number(o.value), managed: value?.managed ?? false });
                setQuery('');
                setOpen(false);
              }}
            >{o.label}</button>
          )) : <div className="deptnone">No department matches that.</div>}
        </div>
      ) : null}
      {chosen ? (
        <div className="deptchosen">
          <span className="pickd">{chosen.label}</span>
          <label className="mgr">
            <input
              type="checkbox"
              checked={value?.managed ?? false}
              onChange={(e) => onChange({ deptId: Number(chosen.value), managed: e.target.checked })}
            />
            manage
          </label>
          <button type="button" className="clr" title="Clear"
            onClick={() => { onChange(null); setQuery(''); }}>✕</button>
        </div>
      ) : null}
    </div>
  );
}

function FieldInput({ field, value, onChange, onEnter }: {
  field: Field;
  value: FieldValue;
  onChange: (v: FieldValue) => void;
  onEnter: () => void;
}) {
  const id = `f_${field.k}`;
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } };

  switch (field.type) {
    case 'text':
    case 'email':
    case 'password':
      return (
        <input
          id={id}
          type={field.type}
          value={typeof value === 'string' ? value : ''}
          placeholder={field.placeholder ?? ''}
          autoComplete={field.type === 'password' ? 'new-password' : 'off'}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={enter}
        />
      );

    case 'select':
      return (
        <select id={id} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)}>
          {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );

    case 'toggle':
      return (
        <label className="edtog">
          <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          <span>{field.on ?? 'enabled'}</span>
        </label>
      );

    case 'radio': {
      const picked = typeof value === 'string' ? value : null;
      return (
        <div className="edchecks" id={id}>
          {field.options.map((o) => (
            <label key={o.value} className={`edcheck${o.disabled ? ' off' : ''}`} title={o.hint ?? ''}>
              <input
                type="radio"
                name={id}
                value={o.value}
                checked={picked === o.value}
                disabled={o.disabled ?? false}
                onChange={() => onChange(o.value)}
              />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
      );
    }

    case 'checks': {
      const list = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div className="edchecks" id={id}>
          {field.options.map((o) => (
            <label key={o.value} className={`edcheck${o.disabled ? ' off' : ''}`} title={o.hint ?? ''}>
              <input
                type="checkbox"
                value={o.value}
                checked={list.includes(o.value)}
                disabled={o.disabled ?? false}
                onChange={(e) => onChange(e.target.checked
                  ? [...list, o.value]
                  : list.filter((x) => x !== o.value))}
              />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
      );
    }

    case 'deptone':
      return (
        <DeptOne id={id} options={field.options}
          value={(value ?? null) as DeptPick | null} onChange={onChange} />
      );

    case 'depts': {
      const picks = Array.isArray(value) ? (value as DeptPick[]) : [];
      const find = (v: string) => picks.find((p) => String(p.deptId) === v);
      return (
        <div className="edchecks wide" id={id}>
          {field.options.map((o) => {
            const cur = find(o.value);
            return (
              <label key={o.value} className="edcheck dept">
                <input
                  type="checkbox"
                  data-dept={o.value}
                  checked={!!cur}
                  onChange={(e) => onChange(e.target.checked
                    ? [...picks, { deptId: Number(o.value), managed: false }]
                    : picks.filter((p) => String(p.deptId) !== o.value))}
                />
                <span>{o.label}</span>
                <span className="mgr">
                  <input
                    type="checkbox"
                    data-manage={o.value}
                    checked={cur?.managed ?? false}
                    onChange={(e) => {
                      const on = e.target.checked;
                      // Ticking "manage" implies membership — the two together
                      // are one decision, and a manager who is not a member
                      // would be a state the access model cannot express.
                      const without = picks.filter((p) => String(p.deptId) !== o.value);
                      onChange(on || cur
                        ? [...without, { deptId: Number(o.value), managed: on }]
                        : without);
                    }}
                  /> manage
                </span>
              </label>
            );
          })}
        </div>
      );
    }

    default:
      return null;
  }
}

/** A confirm that states the consequence rather than asking "are you sure". */
export function ConfirmModal({ title, note, submit, onClose, onSave }: {
  title: string; note: ReactNode; submit: string;
  onClose: () => void; onSave: () => Promise<void>;
}) {
  return (
    <FormModal
      title={title}
      note={note}
      submit={submit}
      danger
      fields={[]}
      onClose={onClose}
      onSave={onSave}
    />
  );
}
