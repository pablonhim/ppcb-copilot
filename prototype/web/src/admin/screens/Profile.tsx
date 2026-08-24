/** My Profile — read-only. Roles and departments are assigned in Settings. */
import type { Principal } from '../../types';

export function ProfileScreen({ user, build, provider }: {
  user: Principal; build: string; provider: string;
}) {
  return (
    <div className="accwrap" style={{ maxWidth: 820 }}>
      <div className="dochead">
        <div>
          <h3>{user.full_name}</h3>
          <div className="dm2">{user.username} · {user.email ?? ''}</div>
        </div>
        <div className="sum">
          Landing page<br /><b>{user.landing}</b>
        </div>
      </div>

      <div className="rule"><div className="rh"><div>
        <div className="rt">My roles &amp; departments</div>
        <div className="rd">
          Read-only — assigned by a Super Admin in Settings. Holding several roles gives you the
          union of their menus.
        </div>
      </div></div>
        <div className="rb">
          {user.roles.map((r) => <span className="tagx role" key={r}>◆ {r.replace(/_/g, ' ')}</span>)}
          {user.departments.map((d) => (
            <span className="tagx" key={d.id}>🏢 {d.name}{d.managed ? ' (manage)' : ''}</span>
          ))}
          {user.branch ? <span className="tagx usr">🏦 {user.branch.code} {user.branch.name}</span> : null}
        </div>
      </div>

      <div className="rule"><div className="rh"><div>
        <div className="rt">UI build</div>
        <div className="rd">
          The token the server stamped on this page load. If a change you expect is missing, check
          this against the server console line — a mismatch means the browser is serving a cached copy.
        </div>
      </div></div>
        <div className="rb">
          <span className="tagx">build {build}</span>
          <span className="tagx usr">provider {provider}</span>
          <span className="tagx usr">front end React + Vite</span>
        </div>
      </div>

      <div className="rule"><div className="rh"><div>
        <div className="rt">My permission keys ({user.perms.length})</div>
        <div className="rd">
          The frontend renders menus from these keys; the backend independently enforces the same
          key on every API call.
        </div>
      </div></div>
        <div className="rb">{user.perms.map((p) => <span className="accpill" key={p}>{p}</span>)}</div>
      </div>
    </div>
  );
}
