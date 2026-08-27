/**
 * The rail footer as a control, not a label.
 *
 * It was three lines of static text — name, roles, department — and everything
 * you might want to do with your own account lived somewhere else. Changing
 * your own password lived nowhere at all: the only password route was
 * ADMIN.USERS-only, so a Staff member could not change theirs.
 *
 * The markup and styles are the chat rail's, which moved to theme.css so both
 * rails are one control rather than two copies that drift.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Api, ApiError } from '../api';
import type { Principal } from '../types';
import { FormModal } from '../ui/Modal';
import { toast } from '../ui/Toasts';
import { T } from '../shell/adminI18n';

const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

export function AccountMenu({ user, onProfile, onSignOut }: {
  user: Principal;
  onProfile: () => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  /* Capture phase, so a click on a nav item both closes this and still reaches
   * the item. Escape returns focus to the trigger rather than nowhere. */
  useEffect(() => {
    if (!open) return undefined;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('click', away, true);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('click', away, true);
      document.removeEventListener('keydown', esc, true);
    };
  }, [open]);

  const depts = user.departments.map((d) => d.code).join(', ');
  const roleLine = `${user.roles.join(' + ').replace(/_/g, ' ')} · ${user.departments.map((d) => d.code).join(',')}`;

  const change = useCallback(async (v: Record<string, unknown>) => {
    const cur = String(v.currentPassword ?? '');
    const next = String(v.newPassword ?? '');
    /* Checked here as well as on the server, because the server never sees the
     * confirmation — it cannot tell a typo from a deliberate value. */
    if (next !== String(v.confirm ?? '')) throw new Error('the two new passwords do not match');
    try {
      await Api.changeOwnPassword(cur, next);
      toast('Password changed', 'Your next sign-in uses the new one.');
    } catch (e) {
      throw new Error(e instanceof ApiError ? e.message : String(e));
    }
  }, []);

  return (
    <div className="acct" id="acctBox" ref={box}>
      <button className="acctbtn" id="acctBtn" aria-haspopup="menu" aria-expanded={open}
        title="Your account — profile, password, sign out"
        onClick={() => setOpen((o) => !o)}>
        <span className="av">{initials(user.full_name)}</span>
        <span className="acctwho">
          <span className="nm">{user.full_name}</span>
          <span className="rl">{roleLine}</span>
        </span>
        <span className="cv">▲</span>
      </button>

      {open ? (
        <div className="acctmenu" role="menu">
          <div className="accthead">
            <span className="av">{initials(user.full_name)}</span>
            <span className="acctwho">
              <span className="n">{user.full_name}</span>
              <span className="u">{user.username}</span>
            </span>
          </div>
          <div className="acctroles">
            {user.roles.map((r) => (
              <span className="acctrole" key={r}>{r.replace(/_/g, ' ')}</span>
            ))}
          </div>
          <dl className="acctfacts">
            <dt>{T('Email')}</dt><dd>{user.email || '—'}</dd>
            <dt>{T('Department')}</dt><dd>{depts || T('none')}</dd>
            <dt>{T('Branch')}</dt><dd>{user.branch ? `${user.branch.code} ${user.branch.name}` : '—'}</dd>
          </dl>
          <div className="acctsep" />
          <button className="acctitem" role="menuitem" id="acctProfile"
            onClick={() => { setOpen(false); onProfile(); }}>
            <span className="ic">👤</span>{T('My profile')}
          </button>
          <button className="acctitem" role="menuitem" id="acctPw"
            onClick={() => { setOpen(false); setPw(true); }}>
            <span className="ic">🔑</span>{T('Change password')}
          </button>
          <div className="acctsep" />
          <button className="acctitem danger" role="menuitem" id="acctOut"
            onClick={() => { setOpen(false); onSignOut(); }}>
            <span className="ic">⏏</span>{T('Sign out')}
          </button>
        </div>
      ) : null}

      {pw ? (
        <FormModal
          title="Change your password"
          note={<>Your <b>current</b> password is required. A session left open on a shared terminal
            is enough to reach this screen — it is not enough to take the account.</>}
          submit="Change password"
          onClose={() => setPw(false)}
          fields={[
            { k: 'currentPassword', label: 'Current password', type: 'password' },
            { k: 'newPassword', label: 'New password', type: 'password',
              hint: 'At least 8 characters, with a letter and a digit' },
            { k: 'confirm', label: 'Repeat new password', type: 'password' },
          ]}
          onSave={change}
        />
      ) : null}
    </div>
  );
}
