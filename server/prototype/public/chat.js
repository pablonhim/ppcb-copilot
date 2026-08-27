/* ==========================================================================
   USER (STAFF) UI — "Policy Assistant"
   A chat client over the same API the admin workspace uses. It exposes exactly
   the staff surface of the spec: ASK.QUERY, ASK.HISTORY.OWN, ASK.OLDVERSIONS,
   DOC.VIEW/DOC.DOWNLOAD for sources. No document management, no administration.
   The guarantees are unchanged because they live server-side: every answer is
   citation-enforced, permission pre-filtered, and logged.
   ========================================================================== */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = (n) => String(n || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const money = (n) => '$' + Number(n || 0).toFixed(4);
const hhmm = (t) => (t && t.length >= 16 ? t.slice(11, 16) : '');


/* ---------------- theme + toasts ---------------- */
const THEME_KEY = 'ps-theme';
const readTheme = () => { try { return localStorage.getItem(THEME_KEY) || 'system'; } catch { return 'system'; } };
function applyTheme(mode) {
  const root = document.documentElement;
  if (mode === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', mode);
  try { mode === 'system' ? localStorage.removeItem(THEME_KEY) : localStorage.setItem(THEME_KEY, mode); } catch { /* blocked */ }
}
const themeIcon = () => ({ system: '◐', dark: '☾', light: '☀' }[readTheme()] || '◐');
const themeTitle = () => ({ system: 'Following your system setting', dark: 'Dark theme', light: 'Light theme' }[readTheme()] || 'System');
function cycleTheme() {
  applyTheme({ system: 'dark', dark: 'light', light: 'system' }[readTheme()] || 'dark');
  const b = document.getElementById('themebtn');
  if (b) { b.textContent = themeIcon(); b.title = themeTitle(); }
  toast('Appearance', themeTitle());
}
function toast(title, text, kind) {
  let box = document.querySelector('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = 'toast ' + (kind || '');
  t.innerHTML = '<b>' + esc(title) + '</b>' + esc(text);
  box.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 200); }, 3200);
}

const S = {
  me: null, convs: [], convId: null, turns: [], includeOld: false,
  busy: false, canAdmin: false,
  // null = closed; 'root' or 'profile' while open.
  acct: null,
  /* Scope narrowing, same contract as the admin Ask screen: chips come from
   * /scope-chips (generated per user, §8.3) and ride on /ask as deptIds /
   * docTypeIds. Empty means "everything I may see" — it can only narrow. */
  chips: { departments: [], docTypes: [] }, deptIds: [], docTypeIds: [],
};

async function api(p, o = {}) {
  const r = await fetch(`/api${p}`, {
    method: o.method || 'GET',
    headers: o.body ? { 'content-type': 'application/json' } : {},
    body: o.body ? JSON.stringify(o.body) : undefined,
  });
  const t = await r.text();
  let d; try { d = t ? JSON.parse(t) : {}; } catch { d = {}; }
  if (!r.ok) {
  /* A 401 on any route other than /login means the session ended UNDER the app:
   * the token expired (SESSION_TTL_HOURS), the signing key rotated on a redeploy,
   * or the account was deactivated mid-visit. Boot already sends an unauthenticated
   * visitor to sign-in; without this, one that goes stale later just paints
   * "not authenticated" into whatever panel asked, and the screen looks broken
   * instead of signed out.
   *
   * /login is excluded on purpose — it answers 401 for a wrong password, and
   * treating that as a lost session would bounce the login screen off itself. */
    if (r.status === 401 && !p.startsWith('/login')) {
      S.me = null;
      login('Your session has ended. Please sign in again.');
    }
    throw Object.assign(new Error(d.error || r.statusText), { data: d, status: r.status });
  }
  return d;
}

/* ------------------------------------------------------------------ login */
async function login(msg) {
  if (!CAT.langs.length) await loadCatalogue(readLang());
  let users = [];
  try { users = await api('/demo-users'); } catch { /* ignore */ }
  const staff = users.filter((u) => /STAFF/.test(u.roles || ''));
  document.body.innerHTML = `
  <div class="lg"><div class="lgbox">
    <img class="brandlogo wide" src="/brand/ppcbank-logo.svg" alt="PPCBank" width="170" height="34">
    <h1>Policy Assistant</h1>
    <div class="tg">INTERNAL POLICY &amp; GUIDELINE SEARCH</div>
    <p>Ask about any bank policy, guideline or procedure you are permitted to see.
       Every answer quotes the clause it came from.</p>
    ${msg ? `<div class="lgerr">${esc(msg)}</div>` : ''}
    ${staff.length ? `<div class="lgwho">${staff.map((u) => `<button data-u="${esc(u.username)}">
      ${esc(u.full_name)}<span class="r"> — ${esc(u.username)}</span></button>`).join('')}</div>` : ''}
    <div class="lgf">
      <label>USERNAME</label><input id="u" value="${staff[0] ? esc(staff[0].username) : ''}" autocomplete="username">
      <label>PASSWORD</label><input id="p" type="password" value="demo1234" autocomplete="current-password">
      <button id="go">Sign in</button>
    </div>
  </div></div>`;
  $$('.lgwho button').forEach((b) => { b.onclick = () => { $('#u').value = b.dataset.u; go(); }; });
  $('#go').onclick = go;
  $('#p').onkeydown = (e) => { if (e.key === 'Enter') go(); };
}

async function go() {
  try {
    const r = await api('/login', { method: 'POST', body: { username: $('#u').value, password: $('#p').value } });
    S.me = r.user;
    await boot();
  } catch (e) { login(e.message); }
}

/* ------------------------------------------------ language
 * The catalogue comes from the server (/api/i18n) so this client and the React
 * one read the same strings; a catalogue kept per client is one that drifts.
 * The CHOICE is local, like the theme, so it survives a reload.
 *
 * A key the catalogue lacks returns the key itself rather than an empty string:
 * a missing string is then visible in the UI instead of showing as a blank
 * button nobody can explain.
 */
const LANG_KEY = 'ps-lang';
let CAT = { lang: 'en', langs: [], reviewed: true, strings: {} };
const tr = (k) => CAT.strings[k] ?? k;

function readLang() {
  try { return localStorage.getItem(LANG_KEY) || 'en'; } catch { return 'en'; }
}
async function loadCatalogue(code) {
  try { CAT = await api(`/i18n?lang=${encodeURIComponent(code)}`); } catch { /* keys show through */ }
  // Real `lang` on the document: it picks the font for Khmer and Korean, and a
  // screen reader switches voice on it.
  document.documentElement.setAttribute('lang', CAT.lang || 'en');
}
async function setLang(code) {
  try { localStorage.setItem(LANG_KEY, code); } catch { /* private window */ }
  await loadCatalogue(code);
  shell(); drawScope(); paint(); drawConvs();
}
const langBarHtml = () => (CAT.reviewed ? '' :
  `<span class="langnote" title="These strings were written for the prototype and have not been reviewed by PPCBank.">DRAFT TRANSLATION</span>`)
  + `<span class="langbar" role="group" aria-label="${esc(tr('lang.title'))}">`
  + (CAT.langs || []).map((l) =>
    `<button type="button" lang="${esc(l.code)}" data-lang="${esc(l.code)}" title="${esc(l.name)}"
       aria-pressed="${l.code === CAT.lang}" class="${l.code === CAT.lang ? 'on' : ''}">${esc(l.label)}</button>`).join('')
  + '</span>';

/* ------------------------------------------------ account menu
 * Opened from your own name in the rail footer. Two views in one popup rather
 * than a modal: the profile is a handful of read-only facts about the person
 * already signed in, and a full-screen overlay for that would cover the
 * conversation they were reading.
 *
 * Only items that EXIST. The reference this was modelled on carries Help centre,
 * Release notes, Download apps and Report a bug; none of those exist here, and a
 * menu item that goes nowhere is worse than a shorter menu.
 */
/* The password dialog. Same markup and the same classes the admin workspace
 * uses; theme.css carries them now, so this is the same form rather than a
 * second one that drifts. Only the fields this screen needs — porting the
 * admin's whole field-renderer for three password inputs would be machinery
 * without a purpose. */
function pwDialog() {
  let el = document.querySelector('#ed');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ed';
    el.className = 'ed';
    document.body.appendChild(el);
  }
  const row = (id, label, hint) => `<div class="edrow">
    <label for="${id}">${esc(label)}</label>
    <div class="edin"><input type="password" id="${id}" autocomplete="${id === 'pwCur' ? 'current-password' : 'new-password'}">
      ${hint ? `<div class="edhint">${esc(hint)}</div>` : ''}</div></div>`;
  el.innerHTML = `<div class="edbox" role="dialog" aria-modal="true" aria-labelledby="edt">
    <div class="edhead"><span class="t" id="edt">${esc(tr('menu.password'))}</span>
      <button class="x" id="edX" title="Cancel (Esc)">✕</button></div>
    <div class="ednote">${esc(tr('pw.why'))}</div>
    <div class="edbody">
      <div class="ederr" id="edErr" hidden></div>
      ${row('pwCur', tr('pw.current'))}
      ${row('pwNew', tr('pw.new'), tr('pw.hint'))}
      ${row('pwRep', tr('pw.repeat'))}
    </div>
    <div class="edfoot">
      <button class="btn ghost" id="edCancel">Cancel</button>
      <button class="btn gold" id="edSave">${esc(tr('menu.password'))}</button>
    </div></div>`;
  el.classList.add('open');
  const close = () => { el.classList.remove('open'); el.innerHTML = ''; };
  el.onclick = (e) => { if (e.target === el) close(); };
  $('#edX').onclick = close;
  $('#edCancel').onclick = close;
  document.getElementById('pwCur')?.focus();

  const save = async () => {
    const err = $('#edErr');
    const btn = $('#edSave');
    err.hidden = true;
    /* Checked here because the server never sees the confirmation — it cannot
       tell a typo from a deliberate value. */
    if ($('#pwNew').value !== $('#pwRep').value) {
      err.hidden = false; err.textContent = tr('pw.mismatch'); return;
    }
    btn.disabled = true;
    try {
      await api('/me/password', { method: 'POST', body: {
        currentPassword: $('#pwCur').value, newPassword: $('#pwNew').value } });
      close();
    } catch (e) {
      err.hidden = false; err.textContent = e.message;
    } finally { btn.disabled = false; }
  };
  $('#edSave').onclick = save;
  el.onkeydown = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Enter') { e.preventDefault(); save(); }
  };
}

function acctMenuHtml() {
  const u = S.me;
  if (S.acct === 'profile') {
    const depts = u.departments.length
      ? u.departments.map((d) => `<div>${esc(d.name)}${d.managed ? `<span class="mg"> · ${esc(tr('profile.manages'))}</span>` : ''}</div>`).join('')
      : esc(tr('nav.noDepartment'));
    return `<div class="acctmenu" role="menu">
      <button class="acctback" data-acct="root">${esc(tr('menu.back'))}</button>
      <div class="accthead">
        <span class="av">${esc(initials(u.full_name))}</span>
        <span class="acctwho"><span class="n">${esc(u.full_name)}</span><span class="u">${esc(u.username)}</span></span>
      </div>
      <div class="acctroles">${(u.roleLabels || u.roles).map((r) => `<span class="acctrole">${esc(r)}</span>`).join('')}</div>
      <dl class="acctfacts">
        ${u.email ? `<dt>${esc(tr('profile.email'))}</dt><dd>${esc(u.email)}</dd>` : ''}
        <dt>${esc(tr('profile.departments'))}</dt><dd>${depts}</dd>
        ${u.branch ? `<dt>${esc(tr('profile.branch'))}</dt><dd>${esc(u.branch.code)} ${esc(u.branch.name)}</dd>` : ''}
        <dt>${esc(tr('profile.keys'))}</dt><dd>${u.perms.length}</dd>
      </dl>
    </div>`;
  }
  return `<div class="acctmenu" role="menu">
    <div class="who"><div class="n">${esc(u.full_name)}</div><div class="u">${esc(u.username)}</div></div>
    <button class="acctitem" role="menuitem" data-acct="profile"><span class="ic">👤</span>${esc(tr('menu.profile'))}</button>
    <button class="acctitem" role="menuitem" id="toPw"><span class="ic">🔑</span>${esc(tr('menu.password'))}</button>
    ${S.canAdmin ? `<button class="acctitem" role="menuitem" id="toAdmin"><span class="ic">⚙</span>${esc(tr('nav.admin'))}</button>` : ''}
    <div class="acctsep"></div>
    <button class="acctitem danger" role="menuitem" id="out"><span class="ic">⏏</span>${esc(tr('nav.signOut'))}</button>
  </div>`;
}

/* ------------------------------------------------------------------ shell */

function shell() {
  // Decided once on the server (rbac.js ADMIN_KEYS), not re-derived per client.
  S.canAdmin = !!S.me.canAdmin;
  document.body.innerHTML = `
  <div class="wrap">
    <aside class="rail">
      <div class="top">
        <div class="brand"><span class="bi mark"><img src="/brand/ppcbank-mark.svg" alt="" width="28" height="28"></span>
          <span class="bt">PPCBank<br>Assistant</span></div>
        <button class="newchat" id="new">${esc(tr('nav.newChat'))}</button>
      </div>
      <div class="convs" id="convs"></div>
      <div id="scope"></div>
      <div class="railfoot">
        <div class="acct" id="acct">
          ${S.acct ? acctMenuHtml() : ''}
          <button class="acctbtn" id="acctbtn" aria-haspopup="menu" aria-expanded="${!!S.acct}">
            <span class="av">${esc(initials(S.me.full_name))}</span>
            <span class="acctwho"><span class="nm">${esc(S.me.full_name)}</span><br>
            <span class="rl">${esc(S.me.departments.map((d) => d.name).join(', ') || tr('nav.noDepartment'))}</span></span>
            <span class="cv">${S.acct ? '▾' : '▴'}</span>
          </button>
        </div>
      </div>
    </aside>
    <main class="main">
      <div class="hdr">
        <span class="ttl" id="ttl">New chat</span>
        <span class="sp"></span>
        <span class="tog ${S.includeOld ? 'on' : ''}" id="old"
          title="${S.includeOld
            ? 'ON — superseded clauses may be quoted, each labelled with the date it was replaced.'
            : 'OFF — only current policy answers. Turn on for historical questions.'}"
          >${esc(S.includeOld ? tr('hdr.oldOn') : tr('hdr.oldOff'))}</span>
        ${langBarHtml()}
        <button class="themebtn" id="themebtn" title="${esc(themeTitle())}">${themeIcon()}</button>
      </div>
      <div class="stream" id="stream"><div class="col" id="col"></div></div>
      <div class="comp">
        <div id="scopenow"></div>
        <div class="compin">
          <textarea id="msg" rows="1" placeholder="${esc(tr('composer.placeholder'))}"></textarea>
          <button class="send" id="send" title="Send">↑</button>
        </div>
        <div class="foot">${esc(tr('composer.foot'))}</div>
      </div>
    </main>
  </div>
  <div class="drawer" id="drawer"><div class="dpane">
    <div class="dhead"><span class="t" id="dt">Document</span><button id="dclose">Close</button></div>
    <div class="dbody" id="db"></div>
  </div></div>
  <div class="fv" id="fv"><div class="fvbox" role="dialog" aria-modal="true" aria-labelledby="fvt">
    <div class="fvhead">
      <span class="t" id="fvt">File</span>
      <span class="sp"></span>
      <span class="fvacts" id="fvacts"></span>
      <button class="x" id="fvclose" title="Close (Esc)">✕</button>
    </div>
    <div class="fvmeta" id="fvmeta"></div>
    <div class="fvbody" id="fvbody"></div>
  </div></div>`;

  $('#new').onclick = newChat;
  /* Redraw just the footer, so opening the menu does not rebuild the shell and
   * throw away a half-typed question. */
  const drawAcct = () => {
    const box = $('#acct');
    if (!box) return;
    box.innerHTML = (S.acct ? acctMenuHtml() : '')
      + `<button class="acctbtn" id="acctbtn" aria-haspopup="menu" aria-expanded="${!!S.acct}">
          <span class="av">${esc(initials(S.me.full_name))}</span>
          <span class="acctwho"><span class="nm">${esc(S.me.full_name)}</span><br>
          <span class="rl">${esc(S.me.departments.map((d) => d.name).join(', ') || tr('nav.noDepartment'))}</span></span>
          <span class="cv">${S.acct ? '▾' : '▴'}</span>
        </button>`;
    wireAcct();
  };
  const wireAcct = () => {
    $('#acctbtn').onclick = (e) => { e.stopPropagation(); S.acct = S.acct ? null : 'root'; drawAcct(); };
    $$('[data-acct]').forEach((b) => {
      b.onclick = () => { S.acct = b.dataset.acct; drawAcct(); };
    });
    if ($('#toAdmin')) $('#toAdmin').onclick = () => { window.location.href = '/'; };
    if ($('#toPw')) {
      $('#toPw').onclick = () => { S.acct = null; drawAcct(); pwDialog(); };
    }
  };
  wireAcct();
  /* Escape and a click anywhere else both close it. Without the outside-click a
   * menu opened by accident can only be dismissed by choosing something from it,
   * which is how people sign out when they meant to look. */
  document.addEventListener('mousedown', (e) => {
    if (S.acct && !$('#acct')?.contains(e.target)) { S.acct = null; drawAcct(); }
  });
  // shell() rebuilds the DOM, so the scope block has to be redrawn with it.
  $('#old').onclick = () => { S.includeOld = !S.includeOld; shell(); drawScope(); paint(); drawConvs(); };
  $('#send').onclick = send;
  $$('.langbar button').forEach((b) => { b.onclick = () => setLang(b.dataset.lang); });
  if ($('#themebtn')) $('#themebtn').onclick = cycleTheme;
  const ta = $('#msg');
  ta.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  };
  ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 180)}px`; };
  $('#drawer').onclick = (e) => { if (e.target.id === 'drawer') closeDrawer(); };
  $('#dclose').onclick = closeDrawer;
  $('#fv').onclick = (e) => { if (e.target.id === 'fv') closeFile(); };
  $('#fvclose').onclick = closeFile;
  // Esc closes the topmost layer only — the file popup can sit over the drawer.
  document.onkeydown = (e) => {
    if (e.key !== 'Escape') return;
    if ($('#fv')?.classList.contains('open')) { closeFile(); return; }
    if ($('#drawer')?.classList.contains('open')) closeDrawer();
  };
}

/* ------------------------------------------------ conversation rail */
async function drawConvs() {
  try { S.convs = await api('/conversations'); } catch { S.convs = []; }
  const today = new Date().toISOString().slice(0, 10);
  const yest = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const week = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const bucket = (d) => (d === today ? tr('nav.today') : d === yest ? tr('nav.yesterday')
    : d >= week ? tr('nav.thisWeek') : tr('nav.earlier'));
  let html = '';
  let grp = null;
  for (const c of S.convs) {
    const g = bucket((c.updated_at || '').slice(0, 10));
    if (g !== grp) { grp = g; html += `<div class="grp">${g}</div>`; }
    html += `<button class="conv ${c.id === S.convId ? 'on' : ''}" data-c="${c.id}" title="${esc(c.title)}">${esc(c.title)}</button>`;
  }
  const el = $('#convs');
  if (!el) return;
  el.innerHTML = html || `<div class="grp">${esc(tr('nav.noChats'))}</div>`;
  $$('.conv', el).forEach((b) => { b.onclick = () => openConv(+b.dataset.c); });
}

/* ------------------------------------------------ scope filter
 * Rendered on its own so a pill click repaints the rail and the composer line
 * WITHOUT rebuilding the shell — rebuilding would discard a half-typed
 * question, which is exactly when someone reaches for a filter.
 */
/* ---------------------------------------------------------------- scope store
 * The scope filter is ONE setting shared by the Ask screen and the chat client,
 * not two. They are separate documents, so each used to hold its own selection:
 * narrowing Ask to Compliance and then asking the same question in chat gave a
 * different answer — correctly, since they were searching different sets, but
 * nothing said so. Same key and same format as web/src/shell/scope.ts.
 *
 * Two guards matter more than the sharing itself:
 *   1. Stamped with the user. Chips are per-user (§8.3) and localStorage is per
 *      BROWSER, and this demo is used by signing in as one persona after
 *      another — so a stored scope is ignored for anybody but its owner.
 *   2. Intersected with the chips actually offered, so a department the user can
 *      no longer see cannot narrow the search to nothing with no chip lit. */
const SCOPE_KEY = 'ps-scope';
const scopeNums = (v) => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isFinite(n)) : []);

function storedScope(userId) {
  try {
    const raw = localStorage.getItem(SCOPE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (Number(v.u) !== Number(userId)) return null;
    return { deptIds: scopeNums(v.d), docTypeIds: scopeNums(v.t) };
  } catch { return null; }        // private window throws; a hand-edited key is junk
}

function readScope(userId, chips) {
  const s = storedScope(userId);
  const empty = { deptIds: [], docTypeIds: [] };
  if (!s) return empty;
  const has = (list, id) => (list || []).some((x) => x.id === id);
  return {
    deptIds: s.deptIds.filter((id) => has(chips && chips.departments, id)),
    docTypeIds: s.docTypeIds.filter((id) => has(chips && chips.docTypes, id)),
  };
}

/* A change made in the other tab. Without this, sharing the setting only holds
   until somebody keeps both screens open. */
window.addEventListener('storage', (e) => {
  if (e.key !== SCOPE_KEY || !S.me) return;
  ({ deptIds: S.deptIds, docTypeIds: S.docTypeIds } = readScope(S.me.id, S.chips));
  drawScope();
});

function writeScope(userId, scope) {
  try {
    if (!scope.deptIds.length && !scope.docTypeIds.length) localStorage.removeItem(SCOPE_KEY);
    else localStorage.setItem(SCOPE_KEY,
      JSON.stringify({ u: Number(userId), d: scope.deptIds, t: scope.docTypeIds }));
  } catch { /* blocked storage still leaves the in-page selection working */ }
}

function drawScope() {
  const el = $('#scope');
  if (!el) return;
  const { departments, docTypes } = S.chips;
  if (!departments.length && !docTypes.length) { el.className = ''; el.innerHTML = ''; return; }

  const narrowed = S.deptIds.length || S.docTypeIds.length;
  const pill = (cls, on, label, title, attr) =>
    `<button class="scopepill ${cls}${on ? ' on' : ''}" ${attr} title="${esc(title)}">${esc(label)}</button>`;

  el.className = 'scopefil';
  el.innerHTML = `<div class="ft">${esc(tr('scope.title'))} <span class="opt">${esc(tr('scope.optional'))}</span></div>`
    + pill('', !narrowed, tr('scope.all'),
      'Everything you are permitted to search. This is the default — the filters below only narrow it.',
      'id="scopeAll"')
    + departments.map((d) => pill('dept', S.deptIds.includes(d.id), d.name,
      `${d.n} ${d.name} document${d.n === 1 ? '' : 's'} you may see. A department you cannot access never appears here.`,
      `data-d="${d.id}"`)).join('')
    + docTypes.map((t) => pill('type', S.docTypeIds.includes(t.id), t.name,
      `Document type — ${t.n} within your permitted set.`,
      `data-t="${t.id}"`)).join('');

  const flip = (list, id) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const save = () => writeScope(S.me && S.me.id, { deptIds: S.deptIds, docTypeIds: S.docTypeIds });
  $('#scopeAll').onclick = () => { S.deptIds = []; S.docTypeIds = []; save(); drawScope(); };
  $$('.scopepill[data-d]', el).forEach((b) => {
    b.onclick = () => { S.deptIds = flip(S.deptIds, +b.dataset.d); save(); drawScope(); };
  });
  $$('.scopepill[data-t]', el).forEach((b) => {
    b.onclick = () => { S.docTypeIds = flip(S.docTypeIds, +b.dataset.t); save(); drawScope(); };
  });

  // What the next question will actually search, above the composer. Shown only
  // when the scope IS narrowed: an "everything" line would be noise every turn.
  const now = $('#scopenow');
  if (!now) return;
  const names = [
    ...departments.filter((d) => S.deptIds.includes(d.id)).map((d) => d.name),
    ...docTypes.filter((t) => S.docTypeIds.includes(t.id)).map((t) => t.name),
  ];
  now.innerHTML = names.length
    ? `<div class="scopenow">${esc(tr('scope.title'))}`
      + names.map((n) => `<span class="sv">${esc(n)}</span>`).join('')
      + `<button class="clr" id="scopeClear" title="Search everything you are permitted to see again.">${esc(tr('scope.clear'))}</button></div>`
    : '';
  if ($('#scopeClear')) {
    $('#scopeClear').onclick = () => { S.deptIds = []; S.docTypeIds = []; save(); drawScope(); };
  }
}

function newChat() {
  S.convId = null; S.turns = [];
  if ($('#ttl')) $('#ttl').textContent = 'New chat';
  paint(); drawConvs();
  $('#msg')?.focus();
}

async function openConv(id) {
  try {
    const d = await api(`/conversations/${id}`);
    S.convId = id;
    S.turns = d.messages.map((m) => ({ q: m.question, res: m, open: false }));
    $('#ttl').textContent = d.conversation.title;
    paint(); drawConvs();
  } catch (e) { toast('Could not open', e.message, 'err'); }
}

/* ------------------------------------------------ suggestions */
const SUGGEST = [
  ['LIMITS', 'What is the maximum cash advance on a credit card?'],
  ['DEADLINES', 'How quickly must a suspicious transaction be reported?'],
  ['ENTITLEMENTS', 'How many days of annual leave do I get?'],
  ['THRESHOLDS', 'Do I need documents for a remittance below USD 5,000?'],
];

/* ------------------------------------------------ rendering */
function paint() {
  const col = $('#col');
  if (!col) return;
  if (!S.turns.length) {
    col.innerHTML = `
      <div class="hello">
        <h2>How can I help with policy today?</h2>
        <p>I answer only from the ${S.me.departments.length ? 'documents you are permitted to see' : 'policy library'} —
          and I quote the clause every time.</p>
        <div class="sugg">${SUGGEST.map(([k, q]) => `<button data-q="${esc(q)}"><span class="k">${k}</span>${esc(q)}</button>`).join('')}</div>
      </div>`;
    $$('.sugg button', col).forEach((b) => { b.onclick = () => { $('#msg').value = b.dataset.q; send(); }; });
    return;
  }
  col.innerHTML = S.turns.map(turnHtml).join('');
  wire();
  scrollEnd();
}

/* One line naming the filter a question was asked under — see ScopeWas.tsx for
   why a refusal that cannot name its own scope is misleading. */
const scopeWasHtml = (sc) => (sc && sc.label
  ? `<div class="scopewas" title="The scope filter in force when this question was asked.">SEARCHED WITHIN ${esc(sc.label)}</div>`
  : '');

function turnHtml(t, i) {
  const r = t.res;
  const you = `<div class="you"><div class="b">${esc(t.q)}</div></div>`;
  if (!r) {
    return `<div class="turn">${you}<div class="bot">${botIcon(r)}<div class="bd">
      <div class="typing"><i></i><i></i><i></i></div></div></div></div>`;
  }
  if (r.error) {
    return `<div class="turn">${you}<div class="bot">${botIcon(r)}<div class="bd">
      <div class="norel"><b>SOMETHING WENT WRONG</b>${esc(r.error)}</div></div></div></div>`;
  }
  if (r.refused) {
    return `<div class="turn">${you}<div class="bot">${botIcon(r)}<div class="bd">
      <div class="norel"><b>NO RELEVANT CLAUSE FOUND</b>
        ${esc(r.answer)} Nothing in the policies you can see answers this, so no answer was invented.
        Try different wording, or ask the owning department.
        ${scopeWasHtml(r.scope)}</div>
      ${footer(r, i)}</div></div></div>`;
  }

  // Answer prose with the "(see [n])" markers replaced by clickable chips.
  let body = esc(r.answer);
  const used = new Set();
  const chip = (n) => {
    const c = r.citations[n - 1];
    if (!c) return '';
    used.add(n - 1);
    return `<span class="chip" data-c="${i}:${n - 1}">📄 ${esc(c.docTitle)} · ${esc(c.clauseNo)}</span>`;
  };
  body = body.replace(/\s*\(see \[(\d+)\]\)/g, (m, n) => ` ${chip(+n) || m}`);
  body = body.replace(/\s*\[(\d+)\]/g, (m, n) => ` ${chip(+n) || m}`);
  const extra = r.citations.map((c, k) => (used.has(k) ? '' : `<span class="chip" data-c="${i}:${k}">📄 ${esc(c.docTitle)} · ${esc(c.clauseNo)}</span>`)).join(' ');

  const stale = (r.revisedSince || []).length
    ? `<div class="warn"><b>Policy revised since this answer.</b> ${r.revisedSince.map((s) =>
      `${esc(s.docCode)} Rev ${esc(s.citedRevision)} → ${esc(s.currentRevision || 'retired')}`).join('; ')} — ask again for the current rule.</div>`
    : '';

  const docs = [
    ...(r.references || []).map((x) => docHtml(x, false)),
    ...(r.olderVersions || []).map((x) => oldHtml(x)),
  ].join('');

  return `<div class="turn">${you}
    <div class="bot">${botIcon(r)}<div class="bd">
      ${stale}
      <div class="ans">${body}${extra ? ` ${extra}` : ''}</div>
      ${footer(r, i, docs)}
      <div class="srcs ${t.open ? 'open' : ''}" data-s="${i}">${docs}</div>
    </div></div></div>`;
}

function footer(r, i, docs = '') {
  const n = (r.references || []).length;
  return `<div class="srcbar">
    ${docs ? `<button class="srcbtn" data-t="${i}">${n ? `${n} source${n === 1 ? '' : 's'}` : 'sources'} ▾</button>` : ''}
    <button class="act" data-fb="${i}:UP" title="Helpful">👍</button>
    <button class="act" data-fb="${i}:DOWN" title="Not helpful">👎</button>
    <button class="act" data-copy="${i}" title="Copy answer">⧉</button>
    <span class="meta" data-meta="${i}">${r.cacheHit ? '⚡ instant · no AI call' : `${(r.tokensIn || 0) + (r.tokensOut || 0)} tokens · ${money(r.cost)}`}${
      r.followUp ? ' · follow-up' : ''}</span>
  </div>`;
}

/* The assistant's mark — a four-point spark. Inline rather than an <img> so it
 * inherits the tile's colour through currentColor: the tile is teal with white
 * content today, and an asset with white baked in would quietly go invisible the
 * day that changes. Kept identical to the React client's AiMark. */
/* ---------------------------------------------------------------- bot mark
 * The tile beside an answer says whether a MODEL was actually called.
 *
 *   teal spark  a model wrote this from the retrieved clauses, and it cost tokens
 *   brass bolt  no model was called — the semantic cache answered it (§10.6), or
 *               the question was refused before anything was generated
 *
 * The footer already reports this in words ("⚡ instant · no AI call" against a
 * token count), but a footer is read once and a tile is scannable down the whole
 * transcript — which is the question a cost-conscious reader actually has.
 *
 * The test is TOKENS, not `cacheHit`. A refusal raised because nothing was
 * retrievable never reaches the model either, so keying on the cache alone would
 * badge it as model-written. Tokens are the honest signal: a cache hit reports
 * zero (asserted in the suite), a pre-generation refusal reports zero, and both
 * a generated answer and the citation-enforcement refusal that DID cost a call
 * report more than zero. */
const usedModel = (r) => ((r && ((r.tokensIn || 0) + (r.tokensOut || 0))) > 0);

/* The letters AI, not a spark. A spark is decoration — it said "assistant",
   not "a model was called for this one". Text rather than an asset so it
   inherits the tile colour through currentColor. */
const AI_MARK = '<span class="ailbl" aria-hidden="true">AI</span>';

/* A bolt rather than a second spark: at 16px the two have to be told apart at a
 * glance, and the bolt is already the cache's glyph in the footer. */
const CACHE_MARK = '<svg class="aimark" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">'
  + '<path fill="currentColor" d="M13 2 6 13.5h4.5L9 22l9-11.5h-4.5L13 2Z"/></svg>';

const MARK_TITLE = {
  model: 'A model wrote this answer from the retrieved clauses — it cost tokens.',
  cache: 'Served from the semantic cache: the same question in meaning was already answered for someone '
    + 'with the same permissions, so no model was called and no tokens were spent (§10.6).',
  refused: 'No model was called — nothing retrievable matched, so no answer was generated rather than '
    + 'guessed (BR-01).',
};

/** The tile for one answer. `null` while the reply is still being written. */
function botIcon(r) {
  /* No claim while the reply is still being written, and none for a request that
     failed outright: "no model was called" would be a statement about an answer
     that does not exist. */
  if (!r || r.error) return `<span class="ic" role="img" aria-label="Assistant">${AI_MARK}</span>`;
  if (usedModel(r)) {
    return `<span class="ic" role="img" aria-label="Written by a model"
      title="${esc(MARK_TITLE.model)}">${AI_MARK}</span>`;
  }
  const why = r.cacheHit ? 'cache' : 'refused';
  const label = r.cacheHit ? 'Served from the cache, no model call' : 'Refused without a model call';
  return `<span class="ic nocall" role="img" aria-label="${esc(label)}"
    title="${esc(MARK_TITLE[why])}">${CACHE_MARK}</span>`;
}

const docHtml = (x, old) => `
  <div class="doc ${old ? 'old' : ''}">
    <div class="dt">${esc(x.title)}
      <span class="cl">${esc(x.docCode)} · Rev ${esc(x.revision)}${x.file ? ` · ${esc(x.file.kind)}${x.file.size ? ` ${esc(x.file.size)}` : ''}` : ''}</span></div>
    <div class="qx">${esc(x.deptName)} · ${esc(x.docTypeName)} · effective ${esc(x.effectiveDate || 'n/a')}${
      (x.citedClauses || []).length ? ` · quoted: ${esc(x.citedClauses.join(', '))}` : ''}</div>
    <div class="lk">
      <button data-open="${x.documentId}">VIEW</button>
      ${x.canDownload
        ? `<button data-file="${x.documentId}:${x.revisionId}">VIEW ORIGIN ATTACHES</button>`
        : `<span class="nofile">${esc(x.downloadNote || 'no file')}</span>`}
    </div>
  </div>`;

const oldHtml = (c) => `
  <div class="doc old">
    <div class="dt"><span class="oldtag">OLD VERSION</span> ${esc(c.docTitle)}
      <span class="cl">Rev ${esc(c.revision)} · ${esc(c.clauseNo)} · superseded ${esc(c.supersededDate || '—')}</span></div>
    <div class="qx">“…${esc(c.excerpt)}…”</div>
    <div class="lk"><button data-open="${c.documentId}">VIEW</button></div>
  </div>`;

function wire() {
  $$('.srcbtn[data-t]').forEach((b) => {
    b.onclick = () => {
      const i = +b.dataset.t;
      S.turns[i].open = !S.turns[i].open;
      $(`.srcs[data-s="${i}"]`)?.classList.toggle('open', S.turns[i].open);
      b.textContent = b.textContent.replace(/[▾▴]/, S.turns[i].open ? '▴' : '▾');
    };
  });
  $$('.chip[data-c]').forEach((el) => {
    el.onclick = () => {
      const [i, k] = el.dataset.c.split(':');
      const c = S.turns[+i]?.res?.citations?.[+k];
      if (c) openDoc(c.documentId, c.clauseNo, S.turns[+i].q);
    };
  });
  $$('button[data-file]').forEach((b) => {
    b.onclick = () => {
      const turn = b.closest('.turn');
      const i = $$('.turn').indexOf(turn);
      const [docId, revId] = b.dataset.file.split(':');
      openFile(+docId, +revId, S.turns[i]?.q);
    };
  });
  $$('button[data-open]').forEach((b) => {
    b.onclick = () => {
      const turn = b.closest('.turn');
      const i = $$('.turn').indexOf(turn);
      openDoc(+b.dataset.open, null, S.turns[i]?.q);
    };
  });
  $$('.act[data-copy]').forEach((b) => {
    b.onclick = async () => {
      const r = S.turns[+b.dataset.copy]?.res;
      if (!r) return;
      const cites = (r.citations || []).map((c) => `${c.docCode} ${c.clauseNo}`).join('; ');
      try {
        await navigator.clipboard.writeText(`${r.answer}\n\nSource: ${cites}`);
        b.textContent = '✓';
        setTimeout(() => { b.textContent = '⧉'; }, 1200);
      } catch { /* clipboard unavailable */ }
    };
  });
  $$('.act[data-fb]').forEach((b) => {
    b.onclick = async () => {
      const [i, vote] = b.dataset.fb.split(':');
      const r = S.turns[+i]?.res;
      if (!r?.qaLogId) return;
      try {
        const out = await api('/feedback', { method: 'POST', body: { qaLogId: r.qaLogId, vote,
          comment: vote === 'DOWN' ? (prompt('What was wrong? (optional)') || null) : null } });
        const meta = $(`.meta[data-meta="${i}"]`);
        if (meta) meta.textContent = out.escalated?.length ? 'THANKS — FLAGGED TO THE DOCUMENT OWNER' : 'THANKS FOR THE FEEDBACK';
      } catch { /* ignore */ }
    };
  });
}

const scrollEnd = () => { const s = $('#stream'); if (s) s.scrollTop = s.scrollHeight; };

/* ------------------------------------------------ send */
async function send() {
  const ta = $('#msg');
  const text = ta.value.trim();
  if (!text || S.busy) return;
  S.busy = true;
  ta.value = ''; ta.style.height = 'auto';
  $('#send').disabled = true;

  const isNew = !S.convId;
  S.turns.push({ q: text, res: null, open: false });
  paint();

  try {
    const r = await api('/ask', { method: 'POST', body: {
      question: text, includeOld: S.includeOld,
      deptIds: S.deptIds.length ? S.deptIds : null,
      docTypeIds: S.docTypeIds.length ? S.docTypeIds : null,
      conversationId: S.convId, newConversation: isNew } });
    S.turns[S.turns.length - 1].res = r;
    if (r.conversationId && r.conversationId !== S.convId) {
      S.convId = r.conversationId;
      const t = $('#ttl'); if (t && isNew) t.textContent = text.length > 58 ? `${text.slice(0, 55)}…` : text;
    }
    paint(); drawConvs();
  } catch (e) {
    S.turns[S.turns.length - 1].res = { error: e.message };
    paint();
  } finally {
    S.busy = false;
    $('#send').disabled = false;
    ta.focus();
  }
}

/* ------------------------------------------------ document drawer */
async function openDoc(documentId, clauseNo, question) {
  const dr = $('#drawer');
  $('#db').innerHTML = '<div class="dmeta">LOADING…</div>';
  dr.classList.add('open');
  try {
    const d = await api(`/documents/${documentId}`);
    const doc = d.document;
    const cur = d.revisions.find((r) => r.status === 'ACTIVE') || d.revisions[0];
    $('#dt').textContent = doc.title;
    $('#db').innerHTML = `
      <div class="dmeta">${esc(doc.doc_code)} · REV ${esc(cur?.revision || '—')} · ${esc(doc.dept_name.toUpperCase())}
        · ${esc(doc.doc_type_name.toUpperCase())} · EFFECTIVE ${esc(cur?.effective_date || 'N/A')}
        · ${d.clauses.length} CLAUSES</div>
      ${d.clauses.map((c) => `
        <div class="cls ${clauseNo && c.clause_no === clauseNo ? 'hit' : ''}" ${clauseNo && c.clause_no === clauseNo ? 'id="hit"' : ''}>
          <div class="n">${esc(c.clause_no)}</div>
          ${c.heading ? `<div class="h">${esc(c.heading)}</div>` : ''}
          <div class="x">${esc(c.excerpt)}</div>
        </div>`).join('')}`;
    if (question) markTerms($('#db'), question);
    $('#hit')?.scrollIntoView({ block: 'center' });
  } catch (e) {
    $('#db').innerHTML = `<div class="norel"><b>CANNOT OPEN</b>${esc(e.message)}</div>`;
  }
}
const closeDrawer = () => $('#drawer')?.classList.remove('open');

/* ------------------------------------------------ file popup (B2)
 * "VIEW ORIGIN ATTACHES" used to hand the file to the browser in a new tab, which loses the
 * question and — for .docx — just triggers a download. The popup keeps the reader
 * in the conversation and can show either view:
 *   ORIGINAL   the real file, framed (PDF only — nothing else renders natively)
 *   TEXT       the text the pipeline extracted and indexed, with the asked terms
 *              highlighted. This is also the only view a "view in app only"
 *              document (§9.0) is allowed to show.
 */
const kb = (n) => (n == null ? '' : n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/**
 * Render the extracted text so headings and article numbers stand out. Every
 * character is kept — including the raw # markers, only dimmed — because the
 * whole point of this view is that it is exactly what the index read.
 */
const fvText = (t) => String(t).split('\n').map((ln) => {
  const h = /^(#{1,6})(\s+)(.*)$/.exec(ln);
  if (h) return `<span class="fh h${h[1].length}"><span class="fm">${h[1]}${h[2]}</span>${esc(h[3])}</span>`;
  const a = /^(Article\s+\d+[.)]?)(\s*)(.*)$/.exec(ln);
  if (a) return `<span class="fa">${esc(a[1])}</span>${esc(a[2])}${esc(a[3])}`;
  return esc(ln);
}).join('\n');

async function openFile(documentId, revisionId, question) {
  const fv = $('#fv');
  $('#fvt').textContent = 'Opening…';
  $('#fvmeta').textContent = '';
  $('#fvacts').innerHTML = '';
  $('#fvbody').innerHTML = '<div class="fvload">LOADING FILE…</div>';
  fv.classList.add('open');
  $('#fvclose').focus();
  try {
    const q = revisionId ? `?revisionId=${revisionId}` : '';
    const f = await api(`/documents/${documentId}/text${q}`);
    S.file = { ...f, question, view: f.inlineRenderable && f.canDownload ? 'original' : 'text' };
    paintFile();
  } catch (e) {
    $('#fvt').textContent = 'Cannot open file';
    $('#fvbody').innerHTML = `<div class="fverr"><b>CANNOT OPEN</b>${esc(e.message)}</div>`;
  }
}

function paintFile() {
  const f = S.file;
  if (!f) return;
  const href = `/api/documents/${f.documentId}/file?revisionId=${f.revisionId}`;
  const both = f.inlineRenderable && f.canDownload;

  $('#fvt').textContent = f.fileName || f.title;
  $('#fvmeta').innerHTML = `${esc(f.docCode)} · REV ${esc(f.revision)} · ${esc(f.status)}
    · ${esc((f.deptName || '').toUpperCase())} · EFFECTIVE ${esc(f.effectiveDate || 'N/A')}
    ${f.kind ? ` · ${esc(f.kind)}` : ''}${f.bytes != null ? ` ${esc(kb(f.bytes))}` : ''}
    ${f.specimen ? '<span class="specimen">SPECIMEN · NOT PPCBANK POLICY</span>' : ''}`;

  $('#fvacts').innerHTML = `
    ${both ? `<span class="fvtabs">
      <button class="${f.view === 'original' ? 'on' : ''}" data-v="original">ORIGINAL</button>
      <button class="${f.view === 'text' ? 'on' : ''}" data-v="text">TEXT</button>
    </span>` : ''}
    ${f.canDownload ? `<a class="dl" href="${href}" download>⬇ DOWNLOAD</a>` : ''}
    <button class="inapp" data-inapp="1">CLAUSES →</button>`;

  if (f.view === 'original') {
    // A framed PDF: the browser's own viewer, so paging and search still work.
    $('#fvbody').innerHTML = `<iframe class="fvframe" src="${href}#view=FitH" title="${esc(f.fileName || f.title)}"></iframe>`;
  } else if (f.text) {
    $('#fvbody').innerHTML = `<div class="fvnote">EXTRACTED TEXT — THIS IS WHAT THE SEARCH INDEX READ${
      f.inlineRenderable || !f.canDownload ? '' : `. ${esc(f.kind || 'THIS FORMAT')} CANNOT BE DISPLAYED IN THE BROWSER — USE DOWNLOAD FOR THE ORIGINAL`}</div>
      <pre class="ftxt">${fvText(f.text)}</pre>`;
    if (f.question) markTerms($('.ftxt'), f.question);
  } else {
    $('#fvbody').innerHTML = `<div class="fverr"><b>NO TEXT STORED</b>This revision has no extracted text${
      f.canDownload ? ' — download the original instead' : ''}.</div>`;
  }

  $$('#fvacts .fvtabs button').forEach((b) => {
    b.onclick = () => { S.file.view = b.dataset.v; paintFile(); };
  });
  const inapp = $('#fvacts .inapp');
  if (inapp) inapp.onclick = () => { closeFile(); openDoc(f.documentId, null, f.question); };
}

function closeFile() {
  $('#fv')?.classList.remove('open');
  $('#fvbody').innerHTML = '';   // stop the framed PDF rendering behind the overlay
  S.file = null;
}

/* ---- highlight the asked terms in the drawer, on text nodes only ---- */
const STOP = new Set(`a an the and or of for to in on at by from as is are was were be do does did have has
had i we you it they what which who when where why how can could should would shall will may might must if
then than there here about into over under only own same so too very just now need want get any some all each per`.split(/\s+/));
function markTerms(root, question) {
  if (!root) return;
  const terms = [...new Set((String(question).toLowerCase().match(/[a-z0-9][a-z0-9,._%-]*/g) || [])
    .map((w) => w.replace(/[.,_-]+$/, ''))
    .filter((w) => (/^\d/.test(w) ? w.replace(/\D/g, '').length >= 2 : w.length >= 3 && !STOP.has(w))))];
  if (!terms.length) return;
  const re = new RegExp(`\\b(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'gi');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeValue.trim() && n.parentElement.tagName !== 'MARK'
      ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const txt = n.nodeValue;
    re.lastIndex = 0;
    if (!re.test(txt)) continue;
    re.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0; let m;
    while ((m = re.exec(txt))) {
      if (m.index > last) frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
      const mk = document.createElement('mark');
      mk.textContent = m[0];
      frag.appendChild(mk);
      last = m.index + m[0].length;
    }
    if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
    n.parentNode.replaceChild(frag, n);
  }
}

/* ------------------------------------------------ API links
 * Downloads and CSV exports are plain <a href="/api/..."> — the browser fetches
 * them itself, so they never pass through api() and never see its 401 rule. On a
 * dead session the server answers with JSON, and the browser RENDERS it: the
 * file popup fills with {"error":"not authenticated"} instead of the document.
 * That is the last place the words could still appear.
 *
 * One delegated listener covers every such link, now and later. The click is
 * held, the session checked (/session answers 200 either way, so this can never
 * be the thing that trips the rule), then the SAME anchor is clicked again with
 * a marker so the guard steps aside — which keeps the browser's own download
 * behaviour exactly as it was, rather than reimplementing it with location or a
 * blob.
 */
function guardApiLinks(onDead) {
  document.addEventListener('click', async (e) => {
    const a = e.target?.closest?.('a[href^="/api/"]');
    if (!a || a.dataset.sessionChecked) return;
    e.preventDefault();
    let alive = false;
    try { alive = !!(await api('/session')).authenticated; } catch { return; }
    if (!alive) { onDead(); return; }
    a.dataset.sessionChecked = '1';
    a.click();
    delete a.dataset.sessionChecked;
  }, true);
}

/* ------------------------------------------------ boot */
async function boot() {
  await loadCatalogue(readLang());
  shell();
  // A convenience, not a guarantee: without chips the composer simply searches
  // everything the user is permitted to see.
  try { S.chips = await api('/scope-chips'); } catch { S.chips = { departments: [], docTypes: [] }; }
  ({ deptIds: S.deptIds, docTypeIds: S.docTypeIds } = readScope(S.me && S.me.id, S.chips));
  drawScope();
  await drawConvs();
  paint();
  $('#msg')?.focus();
}

(async function start() {
  guardApiLinks(() => { S.me = null; login('Your session has ended. Please sign in again.'); });
  console.info('[policy-assistant] UI build', document.body?.dataset?.build || 'unknown');
  try {
    const r = await api('/session');
    if (!r.authenticated) return login();
    S.me = r.user;
    if (!S.me.perms.includes('ASK.QUERY')) return login('This account cannot ask questions.');
    await boot();
  } catch { login(); }
})();
