/* Live client for the Policy & Guideline Search System prototype.
 *
 * The markup here deliberately mirrors policy_search_system_mockup.html class
 * for class — .app/.sidebar/.topbar, the .thread chat with .q bubbles and .a
 * answer cards, .cite chips, .srcs/.src, the collapsible .oldwrap, the .trace
 * strip, .rule cards with .sw toggles and .tagx tags, .kpi/.panel/.bars.
 * Same stylesheet, same wording, real data behind it.
 *
 * Menus still come from /api/me: a role that cannot use an item never sees it.
 */
'use strict';

// Printed once on load: compare with the server console to spot a cached page.
console.info('[policy-search] UI build', document.body?.dataset?.build || 'unknown');

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + Number(n || 0).toFixed(4);
/* Token counts run to six figures, and a six-figure number in a 9px column is
   read as noise. Thousands and millions, with the exact figure on the hover. */
const tokens = (n) => {
  const v = Number(n || 0);
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(v);
};
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
/** "2026-08" -> "August 2026". Blank stays blank rather than becoming "undefined". */
const monthLabel = (m) => {
  const [y, mm] = String(m || '').split('-');
  return MONTH_NAMES[Number(mm) - 1] ? `${MONTH_NAMES[Number(mm) - 1]} ${y}` : String(m || '—');
};
const pct = (n) => (Number(n || 0) * 100).toFixed(1) + '%';
const initials = (name) => String(name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const hhmm = (ts) => (ts && ts.length >= 16 ? ts.slice(11, 16) : '');

// Screen key -> [crumb, title], exactly the mockup's `meta` map.
const META = {
  ask: ['WORKSPACE / ASK', 'Ask about internal policies'],
  lib: ['WORKSPACE / DOCUMENT LIBRARY', 'Document Library'],
  acc: ['DOCUMENT LIBRARY / ACCESS CONTROL', 'Search Access'],
  upl: ['DOCUMENT LIBRARY / UPLOAD', 'Upload Document'],
  det: ['DOCUMENT LIBRARY / DETAIL', 'Document Detail'],
  apr: ['ADMINISTRATION / APPROVALS', 'Approvals — Pending Revisions'],
  adm: ['ADMINISTRATION / DASHBOARD', 'Dashboard'],
  aud: ['ADMINISTRATION / AUDIT LOGS', 'Audit Logs — Append-Only Record'],
  set: ['ADMINISTRATION / SETTINGS', 'Settings'],
  prof: ['WORKSPACE / MY PROFILE', 'My Profile'],
};
// Menu key from the API -> mockup screen key.
const SCREEN_OF = { ask: 'ask', library: 'lib', approvals: 'apr', admin: 'adm', audit: 'aud', settings: 'set', profile: 'prof' };


/* ---------------- theme, toasts, command palette ---------------- */
const THEME_KEY = 'ps-theme';
const readTheme = () => { try { return localStorage.getItem(THEME_KEY) || 'system'; } catch { return 'system'; } };
function applyTheme(mode) {
  const root = document.documentElement;
  if (mode === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
  try { mode === 'system' ? localStorage.removeItem(THEME_KEY) : localStorage.setItem(THEME_KEY, mode); } catch { /* blocked */ }
}
/** system -> dark -> light -> system, so the OS setting stays reachable. */
function cycleTheme() {
  const next = { system: 'dark', dark: 'light', light: 'system' }[readTheme()] || 'dark';
  applyTheme(next);
  const b = document.getElementById('themebtn');
  if (b) { b.textContent = themeIcon(); b.title = themeTitle(); }
  toast('Appearance', themeTitle());
}
const themeIcon = () => ({ system: '◐', dark: '☾', light: '☀' }[readTheme()] || '◐');
const themeTitle = () => ({ system: 'Following your system setting', dark: 'Dark theme', light: 'Light theme' }[readTheme()] || 'System');

function toast(title, text, kind = '') {
  let box = document.querySelector('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.innerHTML = '<b>' + esc(title) + '</b>' + esc(text);
  box.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 200); }, 3200);
}

/**
 * ⌘K / Ctrl+K palette: jump to a screen, or straight to any document in the
 * permitted library. At 133 documents, hunting the table is slower than typing.
 */
const CMDK = { open: false, items: [], sel: 0, docs: null };

async function cmdkOpen() {
  let box = document.querySelector('.cmdk');
  if (!box) {
    box = document.createElement('div');
    box.className = 'cmdk';
    box.innerHTML = `<div class="cmdkbox">
      <input id="cmdkq" placeholder="Jump to a screen or search ${S.me ? 'documents' : ''}…" autocomplete="off">
      <div class="cmdklist" id="cmdklist"></div>
      <div class="cmdkfoot">↑↓ MOVE · ↵ OPEN · ESC CLOSE</div></div>`;
    document.body.appendChild(box);
    box.onclick = (e) => { if (e.target === box) cmdkClose(); };
    box.querySelector('#cmdkq').oninput = (e) => cmdkFilter(e.target.value);
  }
  box.classList.add('open');
  CMDK.open = true;
  const q = box.querySelector('#cmdkq');
  q.value = ''; q.focus();
  if (!CMDK.docs) {
    try { CMDK.docs = await api('/documents'); } catch { CMDK.docs = []; }
  }
  cmdkFilter('');
}
function cmdkClose() {
  document.querySelector('.cmdk')?.classList.remove('open');
  CMDK.open = false;
}
function cmdkFilter(term) {
  const t = term.trim().toLowerCase();
  const screens = S.menu
    .map((m) => ({ kind: 'GO', label: m.label, sub: '', run: () => { S.screen = SCREEN_OF[m.key]; S.docId = null; renderShell(); } }))
    .filter((x) => !t || x.label.toLowerCase().includes(t));
  const docs = (CMDK.docs || [])
    .filter((d) => !t || `${d.doc_code} ${d.title} ${d.dept_name}`.toLowerCase().includes(t))
    .slice(0, 8)
    .map((d) => ({ kind: 'DOC', label: d.title, sub: `${d.doc_code} · ${d.dept_name}`,
      run: () => { cmdkClose(); openDocument(d.id, { from: { screen: 'lib', label: '← Back to Library' } }); } }));
  const theme = [{ kind: 'VIEW', label: `Appearance: ${themeTitle()}`, sub: 'switch', run: () => { cmdkClose(); cycleTheme(); } }]
    .filter(() => !t || 'appearance theme dark light'.includes(t));
  CMDK.items = [...screens, ...docs, ...theme];
  CMDK.sel = 0;
  cmdkRender();
}
function cmdkRender() {
  const list = document.getElementById('cmdklist');
  if (!list) return;
  list.innerHTML = CMDK.items.length
    ? CMDK.items.map((x, i) => `<div class="cmdkitem ${i === CMDK.sel ? 'sel' : ''}" data-i="${i}">
        <span class="kind">${x.kind}</span><span>${esc(x.label)}</span>
        ${x.sub ? `<span class="sub">${esc(x.sub)}</span>` : ''}</div>`).join('')
    : '<div class="cmdkempty">Nothing matches.</div>';
  list.querySelectorAll('.cmdkitem').forEach((el) => {
    el.onclick = () => CMDK.items[+el.dataset.i]?.run();
  });
}
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); CMDK.open ? cmdkClose() : cmdkOpen(); return; }
  // The file popup sits above everything, so it takes Escape first.
  if (e.key === 'Escape' && document.querySelector('#fv.open')) { e.preventDefault(); closeFileView(); return; }
  if (!CMDK.open) return;
  if (e.key === 'Escape') { e.preventDefault(); cmdkClose(); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); CMDK.sel = Math.min(CMDK.sel + 1, CMDK.items.length - 1); cmdkRender(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); CMDK.sel = Math.max(CMDK.sel - 1, 0); cmdkRender(); }
  else if (e.key === 'Enter') { e.preventDefault(); CMDK.items[CMDK.sel]?.run(); }
});

/* ============================================================ file viewer (B2)
 * Both front ends open a source file in a popup rather than a new browser tab:
 * a new tab loses the question, and a .docx just downloads instead of opening.
 * ORIGINAL frames the real file (PDF only — nothing else renders natively);
 * TEXT shows what the pipeline extracted and indexed, with the asked terms
 * highlighted, and is the only view a view-in-app-only document may show.
 */
let FV = null;
const fvKb = (n) => (n == null ? '' : n < 1024 ? `${n} B`
  : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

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

function fvMount() {
  let el = document.querySelector('#fv');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'fv';
  el.className = 'fv';
  el.innerHTML = `<div class="fvbox" role="dialog" aria-modal="true" aria-labelledby="fvt">
    <div class="fvhead"><span class="t" id="fvt">File</span><span class="sp"></span>
      <span class="fvacts" id="fvacts"></span>
      <button class="x" id="fvclose" title="Close (Esc)">✕</button></div>
    <div class="fvmeta" id="fvmeta"></div>
    <div class="fvbody" id="fvbody"></div>
  </div>`;
  document.body.appendChild(el);
  el.onclick = (e) => { if (e.target === el) closeFileView(); };
  el.querySelector('#fvclose').onclick = closeFileView;
  return el;
}

async function openFileView(documentId, revisionId, question) {
  const el = fvMount();
  el.querySelector('#fvt').textContent = 'Opening…';
  el.querySelector('#fvmeta').textContent = '';
  el.querySelector('#fvacts').innerHTML = '';
  el.querySelector('#fvbody').innerHTML = '<div class="fvload">LOADING FILE…</div>';
  el.classList.add('open');
  el.querySelector('#fvclose').focus();
  try {
    const q = revisionId ? `?revisionId=${revisionId}` : '';
    const f = await api(`/documents/${documentId}/text${q}`);
    FV = { ...f, question, view: f.inlineRenderable && f.canDownload ? 'original' : 'text' };
    paintFileView();
  } catch (e) {
    el.querySelector('#fvt').textContent = 'Cannot open file';
    el.querySelector('#fvbody').innerHTML = `<div class="fverr"><b>CANNOT OPEN</b>${esc(e.message)}</div>`;
  }
}

function paintFileView() {
  const f = FV;
  if (!f) return;
  const el = fvMount();
  const href = `/api/documents/${f.documentId}/file?revisionId=${f.revisionId}`;
  const both = f.inlineRenderable && f.canDownload;

  el.querySelector('#fvt').textContent = f.fileName || f.title;
  el.querySelector('#fvmeta').innerHTML = `${esc(f.docCode)} · REV ${esc(f.revision)} · ${esc(f.status)}
    · ${esc((f.deptName || '').toUpperCase())} · EFFECTIVE ${esc(f.effectiveDate || 'N/A')}
    ${f.kind ? ` · ${esc(f.kind)}` : ''}${f.bytes != null ? ` ${esc(fvKb(f.bytes))}` : ''}
    ${f.specimen ? '<span class="specimen">SPECIMEN · NOT PPCBANK POLICY</span>' : ''}`;
  el.querySelector('#fvacts').innerHTML = `
    ${both ? `<span class="fvtabs">
      <button class="${f.view === 'original' ? 'on' : ''}" data-v="original">${esc(T('ORIGINAL'))}</button>
      <button class="${f.view === 'text' ? 'on' : ''}" data-v="text">${esc(T('TEXT'))}</button></span>` : ''}
    ${f.canDownload ? `<a class="dl" href="${href}" download>⬇ DOWNLOAD</a>` : ''}
    <button class="inapp" data-inapp="1">${esc(T('CLAUSES →'))}</button>`;

  const body = el.querySelector('#fvbody');
  if (f.view === 'original') {
    body.innerHTML = `<iframe class="fvframe" src="${href}#view=FitH" title="${esc(f.fileName || f.title)}"></iframe>`;
  } else if (f.text) {
    body.innerHTML = `<div class="fvnote">EXTRACTED TEXT — THIS IS WHAT THE SEARCH INDEX READ${
      f.inlineRenderable || !f.canDownload ? '' : `. ${esc(f.kind || 'THIS FORMAT')} CANNOT BE DISPLAYED IN THE BROWSER — USE DOWNLOAD FOR THE ORIGINAL`}</div>
      <pre class="ftxt">${fvText(f.text)}</pre>`;
    if (f.question) markMatches(body.querySelector('.ftxt'), f.question);
  } else {
    body.innerHTML = `<div class="fverr"><b>NO TEXT STORED</b>This revision has no extracted text${
      f.canDownload ? ' — download the original instead' : ''}.</div>`;
  }

  el.querySelectorAll('.fvtabs button').forEach((b) => {
    b.onclick = () => { FV.view = b.dataset.v; paintFileView(); };
  });
  el.querySelector('.inapp').onclick = () => {
    const id = f.documentId;
    const question = f.question;
    closeFileView();
    openDocument(id, { question, from: { screen: S.screen, label: '← Back' } });
  };
}

function closeFileView() {
  const el = document.querySelector('#fv');
  if (!el) return;
  el.classList.remove('open');
  el.querySelector('#fvbody').innerHTML = '';   // stop the framed PDF behind the overlay
  FV = null;
}

const S = {
  me: null, menu: [], screen: 'ask',
  thread: [],                       // [{role:'q'|'a', ...}] — the chat transcript
  scope: { deptIds: [], docTypeIds: [] }, includeOld: false, chips: null,
  history: [], curHist: null,
  docId: null, revId: null, docsIndexed: 0, pendingCount: 0,
  alert: null,
  // Where "← Back" should return to, and what to focus/highlight on arrival.
  returnTo: null,                   // {screen, label}
  focusClause: null,                // clause_no to scroll to and mark
  focusQuestion: null,              // question whose terms to highlight there
};

/* ---------------- query-term highlighting ----------------
 * "Highlight the text that relates to what is being asked": the question's
 * content words are marked in the answer prose, in the cited clause excerpts,
 * and in the clause table of a document opened from a citation. Done on TEXT
 * NODES after render, never by string-splicing HTML, so it cannot corrupt the
 * markup (citation chips, tags and metadata are skipped).
 */
const HL_STOP = new Set(`a an the and or of for to in on at by with from as is are was were be been being do does did
doing have has had having i we you he she it they them my our your this that these those what which who whom when where
why how can could should would shall will may might must if then than there here about into over under again further
once no not only own same so too very just now please tell me give show know need want get got any some all each per
does need required must shall may`.split(/\s+/));

function highlightTerms(question) {
  const raw = (question || '').toLowerCase().match(/[a-z0-9][a-z0-9,._%-]*/g) || [];
  const terms = new Set();
  for (const w of raw) {
    const t = w.replace(/[.,_-]+$/, '');
    if (!t) continue;
    if (/^\d/.test(t)) {                      // amounts, dates, article numbers
      if (t.replace(/\D/g, '').length >= 2) terms.add(t);
      continue;
    }
    if (t.length < 3 || HL_STOP.has(t)) continue;
    terms.add(t);
    if (t.length > 4 && t.endsWith('s')) terms.add(t.slice(0, -1));   // crude singular
    else if (t.length > 3) terms.add(`${t}s`);                         // crude plural
  }
  return [...terms].sort((a, b) => b.length - a.length);
}

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function markMatches(root, question) {
  const terms = highlightTerms(question);
  if (!root || !terms.length) return 0;
  const re = new RegExp(`\\b(${terms.map(reEsc).join('|')})\\b`, 'gi');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      for (let p = n.parentElement; p && p !== root.parentElement; p = p.parentElement) {
        // Never mark inside citation chips, clause metadata or an existing mark.
        if (p.tagName === 'MARK' || p.classList?.contains('cite')
          || p.classList?.contains('cl') || p.classList?.contains('repl')) return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let hits = 0;
  for (const n of nodes) {
    const txt = n.nodeValue;
    re.lastIndex = 0;
    if (!re.test(txt)) continue;
    re.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0;
    let m;
    while ((m = re.exec(txt))) {
      if (m.index > last) frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
      const mk = document.createElement('mark');
      mk.className = 'hl';
      mk.textContent = m[0];
      frag.appendChild(mk);
      last = m.index + m[0].length;
      hits++;
    }
    if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
    n.parentNode.replaceChild(frag, n);
  }
  return hits;
}

/** Open a document from a citation, remembering where to come back to. */
function openDocument(documentId, { clauseNo = null, question = null, from = null } = {}) {
  if (!documentId) return;
  S.returnTo = from || { screen: S.screen, label: S.screen === 'ask' ? '← Back to answer' : '← Back' };
  S.focusClause = clauseNo;
  S.focusQuestion = question;
  S.docId = documentId;
  S.screen = 'det';
  renderShell();
}

async function api(path, opts = {}) {
  const res = await fetch(`/api${path}`, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'content-type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const txt = await res.text();
  let data;
  try { data = txt ? JSON.parse(txt) : {}; } catch { data = { raw: txt }; }
  if (!res.ok) {
  /* A 401 on any route other than /login means the session ended UNDER the app:
   * the token expired (SESSION_TTL_HOURS), the signing key rotated on a redeploy,
   * or the account was deactivated mid-visit. Boot already sends an unauthenticated
   * visitor to sign-in; without this, one that goes stale later just paints
   * "not authenticated" into whatever panel asked, and the screen looks broken
   * instead of signed out.
   *
   * /login is excluded on purpose — it answers 401 for a wrong password, and
   * treating that as a lost session would bounce the login screen off itself. */
    if (res.status === 401 && !path.startsWith('/login')) {
      S.me = null;
      renderLogin('Your session has ended. Please sign in again.');
    }
    throw Object.assign(new Error(data.error || res.statusText), { data, status: res.status });
  }
  return data;
}
const alertHtml = (e) => `<div class="alert">${esc(e.message)}` +
  `${e.data?.permissionKey ? ` <span class="k">[permission key: ${esc(e.data.permissionKey)}]</span>` : ''}` +
  `${e.data?.rule ? ` <span class="k">[${esc(e.data.rule)}]</span>` : ''}</div>`;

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

/* ============================== LOGIN ============================== */
/* Consecutive runs of the same primary role. The API sorts the rows
 * most-privileged-first and marks each one's primary role, so this only has to
 * notice where the role changes — a ranking here would be a second copy of the
 * server's, free to drift from it and from the React client's. */
/* ---------------------------------------------------- sign-in language
 * Korean and English, Korean by default — PPCBank is Korean-owned, so the
 * sign-in leads in Korean. Separate from the chat client's three-language
 * catalogue: see src/i18n-signin.js for why.
 *
 * SL.t(key, fallback) falls back to the ENGLISH the server already sent, so a
 * role or screen added later renders in English rather than as a raw key. */
const SIGNIN_LANG_KEY = 'ps-signin-lang';
const SL = { lang: 'ko', strings: {}, langs: [] };

const readSigninLang = () => {
  try { return localStorage.getItem(SIGNIN_LANG_KEY) || 'ko'; } catch { return 'ko'; }
};
const writeSigninLang = (code) => {
  try { localStorage.setItem(SIGNIN_LANG_KEY, code); } catch { /* private window */ }
};
async function loadSigninLang(code) {
  try {
    const c = await api(`/i18n/signin?lang=${encodeURIComponent(code)}`);
    SL.lang = c.lang; SL.strings = c.strings; SL.langs = c.langs;
  } catch {
    /* The screen still has to render: every lookup falls through to the
       English the server sent with the personas. */
    SL.lang = 'en'; SL.strings = {}; SL.langs = [];
  }
}
SL.t = (key, fallback) => SL.strings[key] || fallback || '';

/* -------------------------------------------------- workspace language
 * The SAME localStorage key as the sign-in screen, deliberately: the workspace
 * is what you land in from it, so choosing EN there and arriving in a Korean
 * workspace would be the switch not working. One choice, two surfaces.
 *
 * Keyed by the ENGLISH SOURCE TEXT — T('Document Library') reads as what it
 * will show, and a string with no translation renders as the English rather
 * than as a raw key. That is what makes partial coverage safe: the long
 * teaching tooltips are deliberately untranslated (see src/i18n-admin.js) and
 * they simply stay English.
 */
const AL = { lang: 'ko', strings: {}, langs: [] };
async function loadAdminLang(code) {
  try {
    const c = await api(`/i18n/admin?lang=${encodeURIComponent(code)}`);
    AL.lang = c.lang; AL.strings = c.strings; AL.langs = c.langs;
  } catch {
    /* The workspace still renders — in English, which is the source text. */
    AL.lang = 'en'; AL.strings = {}; AL.langs = [];
  }
}
const T = (en) => AL.strings[en] || en;

/* The switch, for the topbar. Same control as the sign-in bar so the two read
   as one setting rather than two that happen to agree. */
const langBarAdminHtml = () => (AL.langs.length
  ? `<div class="signinlang topbarlang">${AL.langs.map((l) => `<button class="slbtn${
    l.code === AL.lang ? ' on' : ''}" data-al="${esc(l.code)}" title="${esc(l.name)}">${
    esc(l.label)}</button>`).join('')}</div>`
  : '');

const langBarSigninHtml = () => (SL.langs.length
  ? `<div class="signinlang">${SL.langs.map((l) => `<button class="slbtn${
    l.code === SL.lang ? ' on' : ''}" data-sl="${esc(l.code)}" title="${esc(l.name)}">${
    esc(l.label)}</button>`).join('')}</div>`
  : '');

function groupByRole(users) {
  const groups = [];
  for (const u of users) {
    const last = groups[groups.length - 1];
    const key = u.primaryRole || null;
    if (last && last.key === key) last.users.push(u);
    else groups.push({ key, label: SL.t(`role.${key}`, u.primaryRoleLabel || 'No role'), users: [u] });
  }
  return groups;
}

/** The second line of the panel: the other roles this person holds, if any. */
const alsoHolds = (u) => {
  const extra = (u.roleLabels || []).slice(1);
  return extra.length ? `Also holds: ${extra.join(', ')}` : '';
};

/* The card IS the sign-in. It always was — clicking one has signed you in since
   the personas existed — but nothing on it said so, so it read as a description
   of a role while the form below it read as the way in. The hover strip says it
   outright; the title carries the same sentence for a pointer that hovers
   without reading. The seeded password rides on the card, so it does not depend
   on the state of a form that is now hidden. */
const signinAs = (u) => (u.password
  ? SL.t('card.signin', 'Sign in as {name}')
  : SL.t('card.typepw', 'Type {name}’s password')
).replace('{name}', u.full_name || u.username);

const personaHtml = (u) => `<button class="persona" data-u="${esc(u.username)}"
        data-pw="${esc(u.password || '')}" title="${esc(signinAs(u))}">
        <span class="av">${esc(initials(u.full_name))}</span>
        <span><span class="nm">${esc(u.full_name)}</span><br>
        <span class="rl">${esc(u.username)}</span>
        <span class="rolechips"><span class="rolechip" data-role="${esc(u.primaryRole || '')}">${esc(u.primaryRoleLabel || '')}</span></span></span>
        <!-- Absolutely positioned, so hovering a card never changes the height of
             its row. A hover-revealed element that takes layout space is the exact
             bug that once stretched every row to its tallest panel and pushed the
             form off the bottom of the screen. -->
        <span class="pgo">${esc(signinAs(u))}</span>
      </button>`;

/* The screens this role gets, named. The sentence above says what they may DO;
   this says where they do it — which is the question somebody looking at a
   sign-in screen full of unfamiliar roles is actually asking. The list comes
   from the server, computed by the same menuFor() that builds the real menu,
   so it cannot drift from what they will see a second later. */
/* One labelled row of chips per surface. The label matters: an administrator
   gets the workspace AND the chat, and a single unlabelled list would read as
   one menu with two halves. */
const menuListHtml = (where, menus) => (Array.isArray(menus) && menus.length
  ? `<span class="rolemenus"><span class="rmw">${esc(where)}</span>${
    menus.map((m) => `<span class="rm${m.signature ? ' sig' : ''}">${
      esc(SL.t(m.key, m.label))}</span>`).join('')}</span>`
  : '');

const roleGroupsHtml = (users) => groupByRole(users).map((g) => {
  const lead = g.users[0] || {};
  const also = alsoHolds(lead);
  return `
      <div class="rolegrp" data-role="${esc(g.key || '')}">
        <div class="rolehd"><span class="sw"></span>${esc(g.label)}<span class="ct">${g.users.length}</span><span class="ln"></span></div>
        <div class="rolerow">${g.users.map(personaHtml).join('')}</div>
        <!-- Below the cards, not beside them, and always shown.

             It used to be a reserved column revealed on hover. That column
             stretched every row to the height of its tallest panel — the sign-in
             box grew past the viewport and the form at the bottom became
             unreachable — and on four rows out of five it was simply an empty
             rectangle. Hover also hides it outright on a touch screen. It says
             what the role does and which screens it gets; that is worth its
             own line. -->
        <div class="rolewhat"><span class="sum">${esc(SL.t(`sum.${g.key}`, lead.primaryRoleSummary || ''))}</span>
          <span class="lands">${esc(SL.t('panel.landsIn', 'Signs in to'))} <b>${
  esc(SL.t(lead.primaryRoleLandsInKey, lead.primaryRoleLandsIn || ''))}</b></span>
          ${menuListHtml(SL.t('panel.workspace', 'WORKSPACE'), lead.primaryRoleMenus)}
          ${menuListHtml(SL.t('panel.chat', 'CHAT'), lead.primaryRoleChatMenus)}${
  also ? `<span class="also">${esc(also)}</span>` : ''}</div>
      </div>`;
}).join('');

async function renderLogin(msg) {
  let users = [];
  await loadSigninLang(readSigninLang());
  try { users = await api('/demo-users'); } catch { /* ignore */ }
  document.body.innerHTML = `
  <div class="loginwrap"><div class="loginbox">
    <img class="brandlogo wide" src="/brand/ppcbank-logo.svg" alt="PPCBank" width="170" height="34">
    ${langBarSigninHtml()}
    <h1>${esc(SL.t('app.title', 'Policy Search'))}</h1>
    <div class="tag">${esc(SL.t('app.tag', 'PHNOM PENH COMMERCIAL BANK PLC · PROTOTYPE'))}</div>
    <div class="lead">${esc(SL.t('app.lead', 'Sign in as one of the seeded roles.'))}</div>
    ${msg ? `<div class="alert">${esc(msg)}</div>` : ''}
    <div class="personas">${roleGroupsHtml(users)}</div>
    <!-- Hidden, not removed.

         The cards send the SEEDED password, so a persona whose password was
         changed through the account menu — a feature this prototype has — can
         only be reached by typing one. Deleting the form would make that account
         unreachable and the only cure a reseed. So it collapses behind a link:
         out of the way, still there. -->
    <button class="revealform" id="revealForm">${esc(SL.t('form.reveal', 'Sign in with a username and password'))}</button>
    <div class="loginform" id="loginform" hidden>
      <div class="ffield"><label>${esc(SL.t('form.username', 'USERNAME'))}</label><input id="u" value="sokha"></div>
      <div class="ffield"><label>${esc(SL.t('form.password', 'PASSWORD'))}</label><input id="p" type="password" value="demo1234"></div>
      <button class="btn gold" id="go">${esc(SL.t('form.submit', 'Sign in'))}</button>
    </div>
  </div></div>`;
  const showForm = (focus) => {
    $('#loginform').hidden = false;
    $('#revealForm').hidden = true;
    $(focus).focus();
  };
  $$('.persona').forEach((b) => {
    b.onclick = () => {
      $('#u').value = b.dataset.u;
      /* No seeded password left on this account, so there is nothing to send.
         Opening the form on the password field is the honest outcome — better
         than firing a request we know answers 'invalid credentials'. */
      if (!b.dataset.pw) return showForm('#p');
      $('#p').value = b.dataset.pw;
      doLogin();
    };
  });
  $('#revealForm').onclick = () => showForm('#u');
  /* Switching redraws the whole screen: every string on it comes from the
     catalogue, so there is nothing to patch in place. */
  $$('.slbtn').forEach((b) => {
    b.onclick = async () => {
      writeSigninLang(b.dataset.sl);
      await loadSigninLang(b.dataset.sl);
      renderLogin(msg);
    };
  });
  $('#go').onclick = doLogin;
  $('#p').onkeydown = (e) => { if (e.key === 'Enter') doLogin(); };
}

/**
 * Staff have no administration keys, so every item under ADMINISTRATION is
 * hidden for them (§8.0(1) — hidden, not disabled) and this workspace is a shell
 * around the two things the chat client already does better. Send them there.
 *
 * replace(), not assign(): Back should return to wherever they came from rather
 * than to a page that immediately bounces them here again.
 */
function toChatIfStaff(user) {
  if (user?.canAdmin) return false;
  paint('<div class="loading">TAKING YOU TO THE POLICY ASSISTANT…</div>');
  window.location.replace('/chat');
  return true;
}

async function doLogin() {
  try {
    const r = await api('/login', { method: 'POST', body: { username: $('#u').value, password: $('#p').value } });
    if (toChatIfStaff(r.user)) return;
    S.me = r.user; S.menu = r.menu;
    /* Falls back to the library, not to Ask: Ask is no longer a workspace screen,
       so it would have been an empty rail with a hidden screen behind it. */
    S.screen = SCREEN_OF[r.user.landing] || 'lib';
    S.thread = []; S.chips = null; S.curHist = null;
    /* The language chosen on the sign-in screen carries into the workspace:
       one key, one choice, both surfaces. */
    await loadAdminLang(readSigninLang());
    await preload();
    renderShell();
  } catch (e) { renderLogin(e.message); }
}

async function preload() {
  const may = (k) => S.me?.perms?.includes(k);
  try { S.chips = may('ASK.QUERY') ? await api('/scope-chips') : { departments: [], docTypes: [] }; }
  catch { S.chips = { departments: [], docTypes: [] }; }
  S.scope = readScope(S.me && S.me.id, S.chips);
  try { const d = await api('/documents'); S.docsIndexed = d.filter((x) => x.indexStatus?.badge === 'INDEXED').length; }
  catch { S.docsIndexed = 0; }
  // Only ask for the approval queue if this role may see it — firing a request
  // we know will 403 just litters the browser console with fake errors.
  if (may('APPROVAL.QUEUE.VIEW')) {
    try { S.pendingCount = (await api('/approvals')).length; } catch { S.pendingCount = 0; }
  } else { S.pendingCount = 0; }
}

/* ============================== SHELL ============================== */
/* ---------------------------------------------------------------- account
 * The rail footer is a control, not a label.
 *
 * It was three lines of static text: name, roles, department. Everything you
 * might want to do with your own account lived somewhere else — and changing
 * your own password lived nowhere at all, because the only password route was
 * ADMIN.USERS-only.
 *
 * The markup and the styles are the chat client's, moved into theme.css so the
 * two rails are one control rather than two that drift.
 */
const acctMenuHtml = () => {
  const u = S.me;
  const roles = (u.roles || []).map((r) => r.replace(/_/g, ' '));
  const depts = (u.departments || []).map((d) => d.code).join(', ');
  return `<div class="acctmenu" role="menu">
    <div class="accthead">
      <span class="av">${esc(initials(u.full_name))}</span>
      <span class="acctwho">
        <span class="n">${esc(u.full_name)}</span>
        <span class="u">${esc(u.username)}</span></span>
    </div>
    <div class="acctroles">${roles.map((r) => `<span class="acctrole">${esc(r)}</span>`).join('')}</div>
    <dl class="acctfacts">
      <dt>${esc(T('Email'))}</dt><dd>${esc(u.email || '—')}</dd>
      <dt>${esc(T('Department'))}</dt><dd>${esc(depts || T('none'))}</dd>
      <dt>${esc(T('Branch'))}</dt><dd>${u.branch ? `${esc(u.branch.code)} ${esc(u.branch.name)}` : '—'}</dd>
    </dl>
    <div class="acctsep"></div>
    <button class="acctitem" role="menuitem" id="acctProfile">
      <span class="ic">👤</span>${esc(T('My profile'))}</button>
    <button class="acctitem" role="menuitem" id="acctPw">
      <span class="ic">🔑</span>${esc(T('Change password'))}</button>
    <div class="acctsep"></div>
    <button class="acctitem danger" role="menuitem" id="acctOut">
      <span class="ic">⏏</span>${esc(T('Sign out'))}</button>
  </div>`;
};

function wireAcct() {
  const btn = $('#acctBtn');
  if (!btn) return;
  const box = $('#acctBox');
  const close = () => {
    box.querySelector('.acctmenu')?.remove();
    btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', away, true);
    document.removeEventListener('keydown', esckey, true);
  };
  /* Capture phase: a click anywhere else closes it, including on a nav item,
     and the nav item still gets its own click. */
  const away = (e) => { if (!box.contains(e.target)) close(); };
  const esckey = (e) => { if (e.key === 'Escape') { close(); btn.focus(); } };

  btn.onclick = () => {
    if (btn.getAttribute('aria-expanded') === 'true') return close();
    btn.setAttribute('aria-expanded', 'true');
    box.insertAdjacentHTML('beforeend', acctMenuHtml());
    document.addEventListener('click', away, true);
    document.addEventListener('keydown', esckey, true);

    $('#acctProfile').onclick = () => { close(); S.screen = 'prof'; renderShell(); };
    $('#acctOut').onclick = async () => {
      close(); await api('/logout', { method: 'POST' }); S.me = null; renderLogin();
    };
    $('#acctPw').onclick = () => {
      close();
      editForm({
        title: 'Change your password',
        note: 'Your <b>current</b> password is required. A session left open on a shared terminal '
          + 'is enough to reach this screen — it is not enough to take the account.',
        submit: 'Change password',
        fields: [
          { k: 'currentPassword', label: 'Current password', type: 'password' },
          { k: 'newPassword', label: 'New password', type: 'password',
            hint: 'At least 8 characters, with a letter and a digit' },
          { k: 'confirm', label: 'Repeat new password', type: 'password' },
        ],
        onSave: async (v) => {
          /* Checked here as well as on the server: the server cannot tell a typo
             in the confirmation from a deliberate value, so it never sees it. */
          if (v.newPassword !== v.confirm) throw new Error('the two new passwords do not match');
          await api('/me/password', { method: 'POST', body: {
            currentPassword: v.currentPassword, newPassword: v.newPassword } });
          toast('Password changed', 'Your next sign-in uses the new one.');
        },
      });
    };
  };
}

function renderShell() {
  const visible = new Set(S.menu.map((m) => SCREEN_OF[m.key]));
  const item = (key, icon, label, pill) => {
    if (!visible.has(key)) return '';
    return `<a data-s="${key}" class="${S.screen === key ? 'active' : ''}"><span class="ic">${icon}</span> ${esc(label)}` +
      `${pill ? `<span class="pill"${pill.gold ? ' style="background:var(--brass)"' : ''}>${esc(pill.text)}</span>` : ''}</a>`;
  };
  /* Dashboard sits ABOVE the workspace group, ungrouped: it is the overview the
     rest drill down from. A role without a dashboard key renders nothing here
     and the rail simply starts at WORKSPACE. The order matches the command
     palette, which lists the menu as the SERVER declares it. */
  const dashItem = item('adm', '📊', T('Dashboard'));
  const adminItems = item('apr', '✔', T('Approvals'), S.pendingCount ? { text: String(S.pendingCount), gold: true } : null)
    + item('aud', '🛡', T('Audit Logs')) + item('set', '⚙', T('Settings'));

  document.body.innerHTML = `
  <div class="app">
    <aside class="sidebar">
      <div class="logo">
        <img class="brandlogo" src="/brand/ppcbank-logo-white.svg" alt="PPCBank" width="130" height="26">
        <div class="sys">${esc(T('Policy Search'))}</div>
        <div class="tag">${esc(T('PHNOM PENH COMMERCIAL BANK · RAG'))}</div>
      </div>
      <nav class="nav">
        ${dashItem}
        <div class="grp">${esc(T('WORKSPACE'))}</div>
        ${item('lib', '📚', T('Document Library'))}
        ${adminItems ? `<div class="grp">${esc(T('ADMINISTRATION'))}</div>${adminItems}` : ''}
      </nav>
      <!-- The footer is the ACCOUNT group now.
           My Profile and Sign out were rail items AND items in the avatar menu
           below them — the same two actions offered twice, a hand-span apart,
           which is a question about which one is the real one. The avatar menu
           keeps them: it is the control that already carries your name, your
           roles and your department, it is the one the chat client has too, and
           it is where a password change lives. So the rail is screens only.

           My Profile is hidden, not gone: it stays in the menu the SERVER
           declares, so ⌘K still finds it and the avatar menu still opens it.

           The chat link comes down here to sit with the account, because it is
           the same kind of thing as the rest of the footer — it leaves this
           workspace rather than moving inside it. -->
      <div class="userbox">
        <a class="chatlink" id="toChat"
          title="The staff-facing chat client — ask and read sources, no administration.">
          <span class="ic">💬</span><span class="lb">${esc(T('Policy Assistant (chat) →'))}</span></a>
        <div class="acct" id="acctBox">
          <button class="acctbtn" id="acctBtn" aria-haspopup="menu" aria-expanded="false"
            title="Your account — profile, password, sign out">
            <span class="av">${esc(initials(S.me.full_name))}</span>
            <span class="acctwho">
              <span class="nm">${esc(S.me.full_name)}</span>
              <span class="rl">${esc(S.me.roles.join(' + ').replace(/_/g, ' '))} · ${esc(S.me.departments.map((d) => d.code).join(','))}</span></span>
            <span class="cv">▲</span>
          </button>
        </div>
      </div>
    </aside>
    <div class="main">
      <div class="topbar">
        <div>
          <div class="crumb" id="crumb"></div>
          <h2 id="ttl"></h2>
        </div>
        <div class="right">
          <span class="badge ok">${S.docsIndexed} ${esc(T('DOCS INDEXED'))}</span>
          ${S.me.perms.includes('ASK.OLDVERSIONS') ? `
            <span class="badge tog ${S.includeOld ? 'on' : ''}" id="togOld"
              title="${S.includeOld
                ? 'ON — superseded clauses may be cited, each labelled [OLD — superseded date] with the revision that replaced it (BR-10).'
                : 'OFF — only current revisions answer. Superseded matches appear in a separate collapsed list. Turn on for historical or audit questions.'}"
              >⏱ ${esc(T(S.includeOld ? 'INCLUDE OLD VERSIONS: ON' : 'INCLUDE OLD VERSIONS: OFF'))}</span>` : ''}
          <span class="badge conf">${esc(T('CONFIDENTIAL'))}</span>
          <button class="badge" id="cmdkbtn" title="Jump to a screen or document (⌘K / Ctrl+K)"
            style="cursor:pointer;border:1px solid var(--line);background:var(--surface);color:var(--ink-mute)">⌘K</button>
          ${langBarAdminHtml()}
          <button class="themebtn" id="themebtn" title="${esc(themeTitle())}">${themeIcon()}</button>
        </div>
      </div>
      <div class="content${S.screen === 'ask' ? ' chat' : ''}" id="content"><section class="screen on" id="scr"></section></div>
    </div>
  </div>`;
  $$('.nav a[data-s]').forEach((a) => {
    a.onclick = () => { S.screen = a.dataset.s; S.docId = null; S.revId = null; S.alert = null; renderShell(); };
  });
  if ($('#toChat')) $('#toChat').onclick = () => { window.location.href = '/chat'; };
  wireAcct();
  /* Switching redraws the whole shell: every string on it comes from the
     catalogue, so there is nothing to patch in place. Writing the SIGN-IN key
     is the point — one choice, both surfaces. */
  $$('.slbtn[data-al]').forEach((b) => {
    b.onclick = async () => {
      writeSigninLang(b.dataset.al);
      await loadAdminLang(b.dataset.al);
      renderShell();
    };
  });
  if ($('#themebtn')) $('#themebtn').onclick = cycleTheme;
  if ($('#cmdkbtn')) $('#cmdkbtn').onclick = cmdkOpen;
  // Global search-scope preference, so it is visible and switchable from every
  // screen rather than only while the Ask scope bar is on screen.
  if ($('#togOld')) $('#togOld').onclick = () => { S.includeOld = !S.includeOld; renderShell(); };
  draw();
}

/* META holds the ENGLISH; the lookup translates. One site rather than twenty
   template literals, and the command palette reads the same map. */
function setHead(key, titleOverride) {
  const [crumb, title] = META[key] || ['', ''];
  $('#crumb').textContent = T(crumb);
  /* titleOverride is DATA — a document code, a person's name — so it is passed
     through untranslated. Only the screen's own title goes through T(). */
  $('#ttl').textContent = titleOverride || T(title);
}
const paint = (html) => { $('#scr').innerHTML = (S.alert ? `<div class="alert">${esc(S.alert)}</div>` : '') + html; };

function draw() {
  const k = S.screen;
  // Leaving Settings closes any open detail pane, so coming back lands on the
  // card grid rather than the table you happened to be reading last time.
  if (k !== 'set') S.setPane = null;
  // Only Ask locks the viewport and scrolls its transcript; every other screen
  // scrolls the content region normally.
  const c = $('#content');
  if (c) c.classList.toggle('chat', k === 'ask');
  if (k === 'ask') return drawAsk();
  if (k === 'lib') return S.docId ? drawDetail() : drawLibrary();
  if (k === 'acc') return drawAccess();
  if (k === 'upl') return drawUpload();
  if (k === 'det') return drawDetail();
  if (k === 'apr') return S.revId ? drawApprovalDiff() : drawApprovals();
  if (k === 'adm') return drawAdmin();
  if (k === 'aud') return drawAudit();
  if (k === 'set') return drawSettings();
  if (k === 'prof') return drawProfile();
}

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
  S.scope = readScope(S.me.id, S.chips);
  if (S.screen === 'ask') drawAsk();
});

function writeScope(userId, scope) {
  try {
    if (!scope.deptIds.length && !scope.docTypeIds.length) localStorage.removeItem(SCOPE_KEY);
    else localStorage.setItem(SCOPE_KEY,
      JSON.stringify({ u: Number(userId), d: scope.deptIds, t: scope.docTypeIds }));
  } catch { /* blocked storage still leaves the in-page selection working */ }
}

/* ============================== ASK ============================== */
function drawAsk() {
  setHead('ask');
  const chips = S.chips || { departments: [], docTypes: [] };
  const allSel = !S.scope.deptIds.length && !S.scope.docTypeIds.length;
  paint(`
  <div class="askwrap">
    <div class="askmain">
      <div class="scopebar">
        <span class="lbl">SCOPE</span>
        <span class="chip ${allSel ? 'sel' : ''}" id="chipAll"
          title="Union of all departments whose documents YOU are permitted to search — generated from your access rules, different per user.">All my departments</span>
        ${chips.departments.map((d) => `<span class="chip dept ${S.scope.deptIds.includes(d.id) ? 'sel' : ''}" data-d="${d.id}"
          title="Metadata filter: only ${esc(d.name)} documents you are permitted to see. Collections you cannot access never appear as chips.">${esc(d.name)}</span>`).join('')}
        ${chips.docTypes.map((t) => `<span class="chip type ${S.scope.docTypeIds.includes(t.id) ? 'sel' : ''}" data-t="${t.id}"
          title="Metadata filter over document type, within your permitted set.">${esc(t.name)}</span>`).join('')}
        ${S.includeOld ? '<span class="chip sel" id="chipOldMirror" title="Historical scope is on — click to turn it off. The switch also lives in the top bar.">⏱ OLD VERSIONS INCLUDED</span>' : ''}
      </div>

      <div class="thread" id="thread">
        ${S.thread.length ? S.thread.map(threadItem).join('') : `
          <div class="empty">Ask a question below. Every answer cites the document and clause it came from —
          or says <b>no relevant clause found</b> rather than guessing.</div>`}
      </div>

      <!-- Outside .thread on purpose: the transcript scrolls, the input stays. -->
      <div class="askbar">
        <div class="askrow">
          <input type="text" id="q" placeholder="Ask a question about policies or guidelines…">
          <button id="askBtn">${esc(T('Ask'))}</button>
        </div>
        <div class="askhint">ANSWERS ALWAYS CITE DOCUMENT + CLAUSE · REPEATED QUESTIONS SERVED FROM CACHE</div>
      </div>
    </div>

    <aside class="hist">
      <button class="newq" id="newq">${esc(T('＋ New question'))}</button>
      <div class="hsearch">🔍 <input id="hq" placeholder="Search my history…"></div>
      <div class="histlist" id="histList"><div class="loading">LOADING…</div></div>
    </aside>
  </div>`);

  $('#askBtn').onclick = doAsk;
  $('#q').onkeydown = (e) => { if (e.key === 'Enter') doAsk(); };
  $('#newq').onclick = () => { S.thread = []; S.curHist = null; drawAsk(); };
  const saveScope = () => writeScope(S.me && S.me.id, S.scope);
  $('#chipAll').onclick = () => { S.scope = { deptIds: [], docTypeIds: [] }; saveScope(); drawAsk(); };
  // Only rendered while historical scope is on; the switch itself is in the top bar.
  if ($('#chipOldMirror')) $('#chipOldMirror').onclick = () => { S.includeOld = false; renderShell(); };
  $$('.chip.dept').forEach((c) => { c.onclick = () => { flip(S.scope.deptIds, +c.dataset.d); saveScope(); drawAsk(); }; });
  $$('.chip.type').forEach((c) => { c.onclick = () => { flip(S.scope.docTypeIds, +c.dataset.t); saveScope(); drawAsk(); }; });
  $('#hq').oninput = (e) => loadHistory(e.target.value);
  wireThread();
  loadHistory();
  scrollThread();
}
const flip = (arr, v) => { const i = arr.indexOf(v); i < 0 ? arr.push(v) : arr.splice(i, 1); };
/** Keep the newest turn in view — the transcript is its own scroll region now. */
const scrollThread = () => { const t = $('#thread'); if (t) t.scrollTop = t.scrollHeight; };

/** One transcript entry, in the mockup's markup. */
/* One line naming the filter a question was asked under. Rendered on a refusal,
   and on any answer reopened from history — where the chip bar shows what is
   selected NOW, which is not what produced the answer on screen. */
const scopeWasHtml = (sc) => (sc && sc.label
  ? `<div class="scopewas" title="The scope filter in force when this question was asked. Reopening a
 logged answer does not change your current selection — history is never re-run (BR-12).">SEARCHED
 WITHIN ${esc(sc.label)}</div>`
  : '');

function threadItem(it, idx) {
  if (it.role === 'q') return `<div class="q">${esc(it.text)}</div>`;
  const r = it.res;

  if (r.refused) {
    /* The scope is shown as its own line, not left inside the prose. "Broaden
     * the scope filter" used to print even when nothing was narrowed, and never
     * said WHICH filter was in force when something was — so a refusal caused
     * by a single selected department read as "this policy does not exist". */
    return `<div class="norel" data-idx="${idx}"><b>NO RELEVANT CLAUSE FOUND</b>
      ${esc(r.answer)} No answer was generated to avoid an uncited response.
      ${r.scope ? '' : 'Nothing you are permitted to see covers it — contact the owning Document Manager.'}
      ${scopeWasHtml(r.scope)}</div>`;
  }

  // .cite chips are woven INTO the prose where the answer refers to a clause,
  // the way the mockup shows them — not dumped in a row at the end. The answer
  // text carries "(see [n])" / "[n]" markers; each becomes the chip for that
  // citation. Anything never referenced is appended so no source goes unshown.
  const chip = (i, c) =>
    `<span class="cite" data-cite="${idx}:${i}" title="Open source clause">📄 ${esc(c.docTitle)} · ${esc(c.clauseNo)}</span>`;
  const refd = new Set();
  let body = esc(r.answer);
  const sub = (m, n) => {
    const i = Number(n) - 1;
    const c = (r.citations || [])[i];
    if (!c) return m;
    refd.add(i);
    return chip(i, c);
  };
  body = body.replace(/\s*\(see \[(\d+)\]\)/g, (m, n) => ' ' + sub(m, n));
  body = body.replace(/\s*\[(\d+)\]/g, (m, n) => ' ' + sub(m, n));
  const trailing = (r.citations || []).map((c, i) => (refd.has(i) ? '' : chip(i, c))).filter(Boolean).join(' ');

  // Each source block opens its document at the cited clause.
  const srcs = (r.citations || []).map((c, i) => `
    <div class="src" data-src="${idx}:${i}" title="Open ${esc(c.docCode)} at ${esc(c.clauseNo)}">
      <div class="st">${c.isOld ? '<span class="oldtag">OLD VERSION</span> ' : ''}${esc(c.docTitle)}
        <span class="cl">${esc(c.docCode)} · Rev ${esc(c.revision)} · ${esc(c.clauseNo)}${c.heading ? ` · ${esc(c.heading)}` : ''}${c.isOld && c.supersededDate ? ` · superseded ${esc(c.supersededDate)}` : ''}</span>
        <span class="opensrc">OPEN →</span></div>
      <div class="sx">"…${esc(c.excerpt)}…"</div>
      ${c.isOld ? `<div class="repl">→ REPLACED BY ${esc(c.replacedBy || 'A NEWER REVISION')} · SHOWN BECAUSE "INCLUDE OLD VERSIONS" IS ON</div>` : ''}
    </div>`).join('');

  const older = (r.olderVersions || []).length ? `
    <div class="oldwrap" data-old="${idx}">
      <div class="oldhead"><span class="car">▶</span> OLDER VERSIONS — ${r.olderVersions.length} SUPERSEDED MATCH${r.olderVersions.length > 1 ? 'ES' : ''} EXCLUDED FROM THIS ANSWER</div>
      <div class="oldbody">
        ${r.olderVersions.map((c, i) => `<div class="oldsrc" data-old-src="${idx}:${i}" title="Open ${esc(c.docCode)} version history">
          <div class="st"><span class="oldtag">OLD VERSION</span> ${esc(c.docTitle)}
            <span class="cl" style="font-family:var(--font-mono);font-size:10px;color:var(--ink-mute);font-weight:400;">Rev ${esc(c.revision)} · ${esc(c.clauseNo)} · superseded ${esc(c.supersededDate || '—')}</span></div>
          <div class="sx">"…${esc(c.excerpt)}…"</div>
          <div class="repl">→ REPLACED BY ${esc(c.replacedBy || 'A NEWER REVISION')} · NOT USED IN ANSWERS UNLESS "INCLUDE OLD VERSIONS" IS ON</div>
        </div>`).join('')}
      </div>
    </div>` : '';

  // B2: the documents behind the answer, listed as references with their files.
  const refRow = (x, kind) => `
    <div class="ref ${kind}">
      <div class="rf1">
        <span class="rfdoc">${esc(x.title)}</span>
        <span class="rfcode">${esc(x.docCode)} · Rev ${esc(x.revision)}${x.isOld ? ' · OLD' : ''}</span>
        ${x.file ? `<span class="rffile">${esc(x.file.kind)}${x.file.size ? ` · ${esc(x.file.size)}` : ''}</span>` : '<span class="rffile">no file</span>'}
      </div>
      <div class="rf2">${esc(x.deptName)} · ${esc(x.docTypeName)} · effective ${esc(x.effectiveDate || 'n/a')} · ${x.clauseCount} clauses
        ${kind === 'cited' ? `· cited: ${esc((x.citedClauses || []).join(', '))}` : (x.matchedClause ? `· also mentions it in ${esc(x.matchedClause)}` : '')}</div>
      <div class="rf3">
        ${x.canDownload
          ? `<button class="btn ghost" data-reffile="${x.documentId}:${x.revisionId}">${esc(T('⬇ View origin attaches'))}</button>`
          : `<span class="rfno" title="${esc(x.downloadNote || '')}">⃠ ${esc(x.downloadNote || 'not downloadable')}</span>`}
        <button class="btn ghost" data-refdoc="${x.documentId}">${esc(T('Open document'))}</button>
      </div>
    </div>`;

  const refs = (r.references || []).length ? `
    <div class="refwrap">
      <div class="refhead">REFERENCE DOCUMENTS — ${r.references.length} SOURCE FILE${r.references.length === 1 ? '' : 'S'} BEHIND THIS ANSWER</div>
      ${r.references.map((x) => refRow(x, 'cited')).join('')}
      ${(r.related || []).length ? `
        <div class="refhead sub">RELATED DOCUMENTS — ${r.related.length} MORE IN YOUR PERMITTED SET MENTION THIS, NOT CITED IN THE ANSWER</div>
        ${r.related.map((x) => refRow(x, 'related')).join('')}` : ''}
    </div>` : '';

  const t = r.trace || {};
  const trace = r.cacheHit
    ? `<div class="trace"><span class="tl">RETRIEVAL</span>
        <span class="step"><span class="bx">⚡ SEMANTIC CACHE HIT · similarity <b>${r.cacheSimilarity}</b></span></span>
        <span class="arw">→</span>
        <span class="step"><span class="bx">NO MODEL CALL · answer replayed</span></span>
        <span class="cost">0 tokens · $0</span></div>`
    : `<div class="trace"><span class="tl">RETRIEVAL</span>
        <span class="step"><span class="bx"><span class="lv">LV1</span>${t.lv1?.in ?? '—'} docs → <b>${t.lv1?.out ?? '—'}</b></span></span>
        <span class="arw">→</span>
        <span class="step"><span class="bx"><span class="lv">LV2</span>${t.lv2?.in ?? '—'} chapters → <b>${t.lv2?.out ?? '—'}</b></span></span>
        <span class="arw">→</span>
        <span class="step"><span class="bx"><span class="lv">LV3</span>rerank ${t.lv3?.candidates ?? '—'} → <b>${t.lv3?.sent ?? 0} clause${t.lv3?.sent === 1 ? '' : 's'}</b></span></span>
        <span class="cost">${(r.tokensIn + r.tokensOut) || t.promptTokens || 0} tokens · ${money(r.cost)}</span></div>`;

  return `
  <div class="also" data-idx="${idx}">
    <div class="ahead">
      <span class="dot"></span>
      <span class="t">${r.reopenedAt
        ? `REOPENED · AS ANSWERED ${esc(r.reopenedAt)}`
        : `ANSWER · ${r.citations.length} SOURCE${r.citations.length === 1 ? '' : 'S'} CITED${r.cacheHit ? ' · CACHED' : ''}`}</span>
      <span class="time">${Number(r.latencyMs) >= 1000 ? `${(r.latencyMs / 1000).toFixed(1)}s` : `${Number(r.latencyMs) || 0}ms`}</span>
    </div>
    <div class="body">${body}${trailing ? ` ${trailing}` : ''}</div>
    <div class="srcs">${srcs}</div>
    ${refs}
    ${older}
    ${trace}
    <div class="afoot">
      <span class="fb" data-fb="${idx}:UP">👍 Helpful</span>
      <span class="fb" data-fb="${idx}:DOWN">👎 Not helpful</span>
      <span class="cached">LOGGED · QA-${String(r.qaLogId).padStart(6, '0')}${r.cacheHit ? ' · ⚡ CACHED' : ''}</span>
    </div>
  </div>`;
}

function wireThread() {
  $$('.oldwrap').forEach((w) => { $('.oldhead', w).onclick = () => w.classList.toggle('open'); });
  $$('.fb[data-fb]').forEach((b) => {
    b.onclick = async () => {
      const [idx, vote] = b.dataset.fb.split(':');
      const r = S.thread[+idx]?.res;
      if (!r) return;
      try {
        const out = await api('/feedback', { method: 'POST', body: { qaLogId: r.qaLogId, vote,
          comment: vote === 'DOWN' ? (prompt('What was wrong with this answer? (optional)') || null) : null } });
        const foot = b.closest('.afoot');
        $('.cached', foot).textContent = out.escalated?.length
          ? `RECORDED · CLAUSE ESCALATED TO THE OWNING DOC MANAGER`
          : `RECORDED · THANK YOU`;
      } catch (e) { S.alert = e.message; draw(); }
    };
  });
  // The question that produced turn `idx` — used for highlighting and for
  // carrying the search terms into the opened document.
  const questionFor = (idx) => {
    for (let i = Number(idx) - 1; i >= 0; i--) if (S.thread[i]?.role === 'q') return S.thread[i].text;
    return S.lastQ || '';
  };
  const open = (idx, i, listKey) => {
    const res = S.thread[+idx]?.res;
    const cit = res?.[listKey]?.[+i];
    if (cit) openDocument(cit.documentId, { clauseNo: cit.clauseNo, question: questionFor(idx),
      from: { screen: 'ask', label: '← Back to answer' } });
  };

  // Citation chip, source block and older-version block all open the document.
  $$('.cite[data-cite]').forEach((c) => {
    c.onclick = (e) => { e.stopPropagation(); const [a, b] = c.dataset.cite.split(':'); open(a, b, 'citations'); };
  });
  $$('.src[data-src]').forEach((el) => {
    el.onclick = () => { const [a, b] = el.dataset.src.split(':'); open(a, b, 'citations'); };
  });
  $$('.oldsrc[data-old-src]').forEach((el) => {
    el.onclick = () => { const [a, b] = el.dataset.oldSrc.split(':'); open(a, b, 'olderVersions'); };
  });
  // "View origin attaches" opens the viewer popup; "Open document" navigates to the clauses.
  $$('button[data-reffile]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const [docId, revId] = b.dataset.reffile.split(':');
      openFileView(+docId, +revId, questionFor(b.closest('[data-idx]')?.dataset.idx ?? 0));
    };
  });
  $$('button[data-refdoc]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      openDocument(+b.dataset.refdoc, { question: questionFor(b.closest('[data-idx]')?.dataset.idx ?? 0),
        from: { screen: 'ask', label: '← Back to answer' } });
    };
  });

  // Highlight each turn's own question inside that turn only.
  $$('#thread [data-idx]').forEach((card) => {
    const q = questionFor(card.dataset.idx);
    if (!q) return;
    markMatches(card.querySelector('.body'), q);
    card.querySelectorAll('.sx').forEach((sx) => markMatches(sx, q));
    if (card.classList.contains('norel')) markMatches(card, q);
  });
}

async function doAsk() {
  const q = $('#q').value.trim();
  if (!q) return;
  S.thread.push({ role: 'q', text: q });
  $('#q').value = '';
  drawAsk();
  $('#thread').appendChild(Object.assign(document.createElement('div'),
    { className: 'loading', id: 'pending', textContent: 'PERMISSION PRE-FILTER → CACHE → LV1 → LV2 → LV3 → ANSWER…' }));
  scrollThread();
  try {
    const res = await api('/ask', { method: 'POST', body: {
      question: q, includeOld: S.includeOld,
      deptIds: S.scope.deptIds.length ? S.scope.deptIds : null,
      docTypeIds: S.scope.docTypeIds.length ? S.scope.docTypeIds : null } });
    S.thread.push({ role: 'a', res });
  } catch (e) {
    S.thread.push({ role: 'a', res: { refused: true, answer: e.message, citations: [], olderVersions: [], trace: {}, qaLogId: 0, latencyMs: 0, cost: 0, tokensIn: 0, tokensOut: 0 } });
  }
  drawAsk();
}

async function loadHistory(q) {
  try {
    const rows = await api(`/history${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    S.history = rows;
    let out = '';
    let grp = null;
    for (const r of rows) {
      if (r.group !== grp) { grp = r.group; out += `<div class="hgrp">${esc(grp.toUpperCase())}</div>`; }
      const pills = r.badges.map((b) => {
        if (b === 'NO_CLAUSE') return '<span class="hs no">⊘ NO CLAUSE</span>';
        if (b === 'CACHED') return '<span class="hs cash">⚡ CACHED</span>';
        if (b === 'SOURCE_REVISED_SINCE') return '<span class="hs rev">SOURCE REVISED SINCE</span>';
        return '<span class="hs ok">✓ ANSWERED</span>';
      }).join(' ');
      out += `<div class="hitem ${S.curHist === r.id ? 'cur' : ''}" data-h="${r.id}">
        <div class="hq">${esc(r.question)}</div>
        <div class="hm">${esc(hhmm(r.createdAt))} ${pills}${r.citationCount ? ` <span>${r.citationCount} source${r.citationCount === 1 ? '' : 's'}</span>` : ''}</div>
      </div>`;
    }
    const el = $('#histList');
    if (!el) return;
    el.innerHTML = (out || `<div class="empty">${esc(T('No questions yet.'))}</div>`) +
      `<div style="text-align:center;margin-top:4px;"><span class="linkish">${rows.length} QUESTION${rows.length === 1 ? '' : 'S'} IN MY HISTORY</span></div>`;
    $$('.hitem', el).forEach((it) => { it.onclick = () => reopen(+it.dataset.h); });
  } catch { /* best effort */ }
}

async function reopen(id) {
  try {
    const r = await api(`/history/${id}`);
    S.curHist = id;
    S.thread = [{ role: 'q', text: r.question }, { role: 'a', res: {
      ...r,
      // /history/:id returns `id`; the thread renderer expects `qaLogId` — without
      // this the footer read "QA-undefined" and 👍/👎 posted an undefined id.
      qaLogId: r.id,
      trace: r.trace || {},
      olderVersions: r.olderVersions || [],
      reopenedAt: r.createdAt,
    } }];
    drawAsk();
    if (r.banner) {
      const n = document.createElement('div');
      n.className = 'notice';
      n.innerHTML = `<b>SOURCE REVISED SINCE.</b> ${esc(r.banner)}`;
      $('#thread').prepend(n);
      scrollThread();
    }
  } catch (e) { S.alert = e.message; draw(); }
}

/* ============================== LIBRARY ============================== */
const statClass = (b) => ({ INDEXED: 'idx', NEEDS_REVIEW: 'fail', FAILED: 'fail', PROCESSING: 'proc',
  REINDEXING: 'proc', QUEUED: 'queued', SCHEDULED: 'sched', SUPERSEDED: 'ret', RETIRED: 'ret' }[b] || 'ret');

async function drawLibrary(from = '', to = '') {
  setHead('lib');
  paint('<div class="loading">LOADING LIBRARY…</div>');
  try {
    /* Unlike the text search below, the range goes to the SERVER: it decides
     * which rows exist rather than which fetched ones are shown, so it agrees
     * with the same filter on the audit log and keeps agreeing once the library
     * outgrows a single response. */
    const range = (from ? `?from=${encodeURIComponent(from)}` : '')
      + (to ? `${from ? '&' : '?'}to=${encodeURIComponent(to)}` : '');
    const rows = await api(`/documents${range}`);
    const canUpload = S.me.perms.includes('DOC.UPLOAD');
    paint(`
    <div class="toolrow">
      <div class="search">🔍 <input id="ls" placeholder="Search by title, department, document type…"></div>
      ${dateRangeHtml({ label: 'EFFECTIVE', from, to, idFrom: 'lfrom', idTo: 'lto', idClear: 'lclear' })}
      ${canUpload ? `<button class="btn gold" id="up">${esc(T('⬆ Upload document'))}</button>` : ''}
    </div>
    <table>
      <thead><tr>
        <!-- Every column EXCEPT the title carries a width, so the title is the one
             that absorbs a wide window. Leaving them all to the auto layout put the
             surplus in INDEX STATUS, whose pill is nowrap and therefore cannot give
             it back: a 200px dead gap beside a 16-character badge. -->
        <th>${esc(T('DOCUMENT'))}</th><th style="width:11%">${esc(T('DEPARTMENT'))}</th><th style="width:11%">${esc(T('TYPE'))}</th>
        <th style="width:12%">${esc(T('AUTHOR'))}</th><th style="width:9%">${esc(T('EFFECTIVE'))}</th><th style="width:5%">${esc(T('REV'))}</th>
        <th style="width:12%">${esc(T('INDEX STATUS'))}</th><th style="width:13%">${esc(T('SEARCH ACCESS'))}</th><th style="width:8%"></th>
      </tr></thead>
      <tbody>${rows.map(libRow).join('')
    || `<tr><td colspan="9" class="empty">${from || to
      ? 'No document has an effective date in that range.'
      : 'No documents you can see.'}</td></tr>`}</tbody>
    </table>
    <p class="askhint">${rows.length} DOCUMENT${rows.length === 1 ? '' : 'S'} VISIBLE TO YOU ·
      DOCUMENTS OUTSIDE YOUR ACCESS RULES ARE ABSENT FROM THIS LIST AND FROM SEARCH — NOT GREYED OUT</p>`);
    const LIB_BACK = { screen: 'lib', label: '← Back to Library' };
    // Row, action button and access pill are nested targets: stop the inner ones
    // bubbling up to the row handler or every click would open the detail.
    $$('tr.clickrow[data-row]').forEach((tr) => {
      tr.onclick = () => openDocument(+tr.dataset.row, { from: LIB_BACK });
    });
    $$('button[data-doc]').forEach((b) => {
      b.onclick = (e) => { e.stopPropagation(); openDocument(+b.dataset.doc, { from: LIB_BACK }); };
    });
    $$('.accpill[data-acc]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        S.returnTo = LIB_BACK; S.docId = +b.dataset.acc; S.screen = 'acc'; renderShell();
      };
    });
    if ($('#up')) $('#up').onclick = () => { S.docId = null; S.screen = 'upl'; renderShell(); };
    $('#ls').oninput = (e) => {
      const v = e.target.value.toLowerCase();
      $$('tbody tr').forEach((tr) => { tr.style.display = tr.textContent.toLowerCase().includes(v) ? '' : 'none'; });
    };
    // The date range re-queries; the text search above only hides fetched rows.
    $('#lfrom').onchange = (e) => drawLibrary(e.target.value, to);
    $('#lto').onchange = (e) => drawLibrary(from, e.target.value);
    if ($('#lclear')) $('#lclear').onclick = () => drawLibrary('', '');
  } catch (e) { paint(alertHtml(e)); }
}

function libRow(d) {
  const b = d.indexStatus || {};
  const j = d.job;
  const sub = j?.qualityFlags?.length
    ? `OCR / quality review required — ${j.qualityFlags.map((f) => f.type + (f.pages ? ` pages ${f.pages.join(',')}` : '')).join('; ')}`
    : (j?.scope === 'DIFF' && j.changedClauses != null && b.badge !== 'INDEXED'
      ? `re-indexing changed sections only — ${j.changedClauses} of ${j.totalClauses} clauses`
      : `${d.current ? d.current.clauseCount + ' clauses' : 'no active revision'}${d.pending.length ? ` · ${d.pending.length} pending` : ''}`);
  const accessShort = d.accessShort || '—';   // "ALL STAFF" / "2 DEPTS · 1 ROLE"
  // The whole row opens the document — same affordance as a source block in an
  // answer. The access pill and the action button keep their own targets.
  return `<tr class="clickrow" data-row="${d.id}" title="Open ${esc(d.doc_code)}">
    <td><div class="dt">${esc(d.title)}</div><div class="dm">${esc(d.doc_code)} · ${esc(sub)}</div></td>
    <td>${esc(d.dept_name)}</td><td>${esc(d.doc_type_name)}</td>
    <!-- The uploader of the revision this row shows — the current one. An earlier
         revision may have a different author; the version history names each. -->
    <td title="${d.current?.uploadedBy ? esc(`Filed revision ${d.current.revision} of this document`) : ''}">${esc(d.current?.uploadedBy || '—')}</td>
    <td class="rev">${esc(d.current?.effectiveDate || '—')}</td>
    <td class="rev">${esc(d.current?.revision || '—')}</td>
    <td><span class="stat ${statClass(b.badge)}">${esc(b.label || '—')}</span>
      ${j && j.progress > 0 && j.progress < 100 ? `<div class="pbar" style="margin:6px 0 0"><div class="fillp" style="width:${j.progress}%"></div></div>` : ''}</td>
    <td>${d.canManage
      ? `<span class="accpill" data-acc="${d.id}" title="Edit who can find this in search">${esc(accessShort)} ✎</span>`
      : `<span class="accpill">${esc(accessShort)}</span>`}</td>
    <td><button class="btn ghost" data-doc="${d.id}" style="padding:5px 10px;font-size:11.5px;">${
      T(b.badge === 'NEEDS_REVIEW' && d.canManage ? 'Review' : b.badge === 'SUPERSEDED' ? 'History' : 'Details')}</button></td>
  </tr>`;
}

/* ============================== DOCUMENT DETAIL ============================== */
const STAGES = ['PARSING', 'CHUNKING', 'SUMMARIZING', 'EMBEDDING', 'COMMIT'];

async function drawDetail() {
  setHead('det');
  paint('<div class="loading">LOADING DOCUMENT…</div>');
  try {
    const d = await api(`/documents/${S.docId}`);
    const doc = d.document;
    setHead('det', doc.title);
    const revs = d.revisions;
    const cur = revs.find((r) => r.status === 'ACTIVE') || revs[0];
    const job = cur?.job;
    const b = cur?.indexStatus || {};
    const flags = job?.qualityFlags || [];

    paint(`
    <div class="accwrap" style="max-width:880px;">
      <!-- Back control at the TOP as well: when a citation scrolls the cited
           clause into view, the savebar at the bottom is off-screen. -->
      <div class="backbar">
        <button class="btn ghost" id="backTop">${esc(S.returnTo?.label || '← Back to Library')}</button>
        ${S.focusClause ? `<span class="backnote">OPENED FROM A CITATION · ${esc(S.focusClause)} IS MARKED BELOW</span>` : ''}
      </div>
      <div class="dochead">
        <div>
          <h3>${esc(doc.title)}</h3>
          <div class="dm2">${esc(doc.doc_code)} · REV ${esc(cur?.revision || '—')} · ${esc(doc.dept_name.toUpperCase())} ·
            EFFECTIVE ${esc(cur?.effective_date || '—')} · ${esc(doc.doc_type_name.toUpperCase())}
            ${cur?.specimen ? '<span class="specimen" title="Generated demonstration text under a real PPCBank product name. Not a statement of PPCBank policy.">SPECIMEN · NOT PPCBANK POLICY</span>' : ''}</div>
        </div>
        <div class="sum">
          ${cur?.hasFile ? `<button class="btn ghost" id="openFile"
            title="Open the source file in a viewer">⧉ View origin attaches${cur.fileKind ? ` · ${esc(cur.fileKind)}` : ''}</button>` : ''}
          <span class="stat ${statClass(b.badge)}">${esc(b.label || '—')}</span></div>
      </div>

      <div class="dstat">
        <div class="db"><div class="l">LIFECYCLE</div><div class="v">${esc(cur?.status || '—')}${cur?.status === 'ACTIVE' ? ' (answering)' : ''}</div></div>
        <div class="db"><div class="l">CLAUSES</div><div class="v">${cur?.clause_count ?? 0} total${job?.scope === 'DIFF' && job.changedClauses != null ? ` · ${job.changedClauses} changed` : ''}</div></div>
        <div class="db"><div class="l">${esc(T('SEARCH ACCESS'))}</div><div class="v">${esc((d.access?.summary || '—').replace(/^Visible to:\s*/, ''))}</div></div>
        <div class="db"><div class="l">ANSWERS</div><div class="v">${d.usage.answers} cited
          <span class="votes"><span class="up${d.usage.up ? ' on' : ''}" title="Staff marked an answer from this document helpful">👍 ${d.usage.up}</span><span class="down${d.usage.down ? ' on' : ''}" title="Staff marked an answer from this document unhelpful">👎 ${d.usage.down}</span></span>
        </div></div>
        <div class="db"><div class="l">APPROVAL</div><div class="v">${cur?.approval ? esc(cur.approval.status) : (doc.forces_approval ? 'Forced by document type' : 'Not required (Manager’s choice)')}</div></div>
      </div>

      ${job && job.state !== 'INDEXED' ? `
      <div class="rule">
        <div class="rh"><div>
          <div class="rt">Index progress — ${job.scope === 'DIFF' ? 'incremental (diff scope)' : 'full pipeline'}</div>
          <div class="rd">${job.scope === 'DIFF'
            ? `Only changed clauses are re-embedded: ${job.changedClauses} of ${job.totalClauses}. The current revision keeps answering until the atomic switch.`
            : 'The document is not searchable until the pipeline reaches INDEXED.'}</div></div></div>
        <div class="rb" style="display:block;">
          <div class="pbar"><div class="fillp" style="width:${job.progress}%"></div></div>
          <div style="font-family:var(--font-mono);font-size:10px;color:var(--ink-mute);">
            JOB #${job.id} · ${esc(job.stage || job.state)} · ${job.progress}%</div>
          <div class="stagerow">${STAGES.map((s) => {
            // A job that reached VERIFYING / NEEDS_REVIEW / INDEXED has cleared
            // `stage`, so "no current stage" means the pipeline stages are done —
            // not that none of them ran.
            const finished = ['VERIFYING', 'NEEDS_REVIEW', 'INDEXED'].includes(job.state);
            const at = STAGES.indexOf(job.stage);
            const me = STAGES.indexOf(s);
            const cls = finished || (at > -1 && me < at) ? 'done' : (s === job.stage ? 'now' : 'todo');
            return `<span class="stg ${cls}">${cls === 'done' ? '✓ ' : cls === 'now' ? '◔ ' : ''}${s}</span>`;
          }).join('')}<span class="stg ${job.state === 'INDEXED' ? 'done' : job.state === 'NEEDS_REVIEW' ? 'now' : 'todo'}">${
            job.state === 'INDEXED' ? '✓ ' : job.state === 'NEEDS_REVIEW' ? '◔ ' : ''}VERIFY</span></div>
        </div>
      </div>` : ''}

      ${flags.length && d.canManage ? `
      <div class="rule">
        <div class="rh"><div><div class="rt">▲ Needs review — flagged parts only</div>
        <div class="rd">The pipeline finished but is not confident. It points at the exact pages, so you check those, not the whole document.
          Resolve the cause and the <b>system</b> re-verifies and flips the badge itself.</div></div></div>
        <div class="rb" style="display:block;">
          ${flags.map((f) => `<div class="flagbox">
            <div class="fh">${esc(f.type)}${f.pages ? ` · PAGES ${f.pages.join(', ')}` : ''}${f.conf != null ? ` · MEAN CONFIDENCE ${(f.conf * 100).toFixed(0)}%` : ''}</div>
            ${(f.detail || []).filter((x) => x.page).map((x) => `<div class="fx">page ${x.page} (${(x.conf * 100).toFixed(0)}%): "${esc(x.text)}"</div>`).join('')}
            ${typeof f.detail === 'string' ? `<div class="fx">${esc(f.detail)}</div>` : ''}
          </div>`).join('')}
          <div class="formgrid" style="margin-top:10px">
            <div class="ffield"><label>${esc(T('CLAUSE TO CORRECT'))}</label><input id="fixClause" placeholder="e.g. Article 6"></div>
            <div class="ffield"><label>${esc(T('CORRECTED TEXT'))}</label><input id="fixText" placeholder="Paste the correct clause text"></div>
          </div>
          <div class="savebar">
            <button class="btn ghost" id="okText">${esc(T('✓ Text is correct'))}</button>
            <button class="btn gold" id="fixIt">${esc(T('✎ Correct the text'))}</button>
            <span class="note">EVERY REVIEW ACTION IS AUDIT-LOGGED (WHO CONFIRMED WHICH PAGE, WHEN)</span>
          </div>
        </div>
      </div>` : ''}

      <div class="acclog revlist">
        <p style="font-family:var(--font-mono);font-size:10px;letter-spacing:.1em;color:var(--brass-dark);margin:0 0 8px;">VERSION HISTORY — SUPERSEDE CHAIN</p>
        ${revs.map((r) => {
          const pillStyle = r.status === 'ACTIVE' ? 'background:var(--teal-soft);color:var(--teal)'
            : r.status === 'PENDING_APPROVAL' ? 'background:var(--brass-soft);color:var(--brass-dark)' : '';
          return `<div class="qrow"><span class="qn">${esc(r.revision)}</span>
            <span class="grow"><b>${esc(r.status)}</b> — eff. ${esc(r.effective_date || 'n/a')}
            ${r.change_summary ? ` · ${esc(r.change_summary)}` : ''}
            ${r.replaced_by_revision ? ` · replaced by Rev ${esc(r.replaced_by_revision)} · archive index` : ''}</span>
            <span class="accpill" style="margin-left:auto;${pillStyle}">${esc(r.indexStatus.badge)}</span>
            ${r.status === 'DRAFT' && r.indexStatus.badge === 'INDEXED' && d.canManage
              ? `<button class="btn ghost" data-pub="${r.id}" style="padding:4px 9px;font-size:11px;margin-left:8px">${esc(T('Publish'))}</button>` : ''}
          </div>`;
        }).join('')}
      </div>

      ${d.clauses.length ? `
      <div class="panel" style="margin-top:16px">
        <div class="ph">${esc(T('CLAUSES IN THE ACTIVE REVISION'))} <span class="r">${d.clauses.length} LV3 UNITS${
          S.focusClause ? ` · SHOWING ${esc(S.focusClause)}` : ''}</span></div>
        <table class="clausetbl"><thead><tr><th style="width:14%">${esc(T('CLAUSE'))}</th><th style="width:26%">${esc(T('HEADING'))}</th><th style="width:8%">${esc(T('TOKENS'))}</th><th>${esc(T('EXCERPT'))}</th></tr></thead>
        <tbody>${d.clauses.map((c) => {
          const cited = S.focusClause && c.clause_no === S.focusClause;
          return `<tr${cited ? ' class="citedrow" id="citedrow"' : ''}>
            <td class="rev">${esc(c.clause_no)}${cited ? ' <span class="citedtag">CITED</span>' : ''}</td>
            <td>${esc(c.heading || '')}</td>
            <td class="rev">${c.token_count}</td><td>${esc(c.excerpt)}</td></tr>`;
        }).join('')}</tbody></table>
      </div>` : ''}

      <div class="savebar" style="margin-top:16px;">
        ${d.canManage ? `<button class="btn ghost" id="newRev" title="Opens the Upload form pre-filled for THIS document (doc code locked, next revision suggested). Keeps the version chain unbroken.">${esc(T('⬆ New revision'))}</button>` : ''}
        ${S.me.perms.includes('DOC.ACCESS.VIEW') ? `<button class="btn ghost" id="goAcc" title="Decide who can find this document in search.">${esc(T('Search access'))}</button>` : ''}
        ${d.canManage ? `<button class="btn ghost" id="retire" title="End of life WITHOUT replacement: archived, stops answering, staff get ‘no current policy’. Kept for audit — never deleted.">${esc(T('Retire document'))}</button>` : ''}
        <button class="btn ghost" id="back">${esc(S.returnTo?.label || '← Back to Library')}</button>
      </div>
    </div>`);

    const goBack = () => {
      const to = S.returnTo?.screen || 'lib';
      S.returnTo = null; S.focusClause = null; S.focusQuestion = null;
      if (to !== 'ask') S.docId = null;      // the Ask thread keeps its own state
      S.screen = to;
      renderShell();
    };
    $('#back').onclick = goBack;
    $('#backTop').onclick = goBack;
    if ($('#openFile')) $('#openFile').onclick = () => openFileView(S.docId, cur.id, S.focusQuestion);

    // Arrived from a citation: mark the question's terms across the clause table
    // and pull the cited clause into view, so the reader lands on the sentence
    // they actually asked about.
    if (S.focusQuestion) $$('.clausetbl tbody tr').forEach((tr) => markMatches(tr, S.focusQuestion));
    if (S.focusClause) $('#citedrow')?.scrollIntoView({ block: 'center' });
    if ($('#goAcc')) $('#goAcc').onclick = () => { S.screen = 'acc'; renderShell(); };
    if ($('#newRev')) $('#newRev').onclick = () => { S.screen = 'upl'; renderShell(); };
    $$('button[data-pub]').forEach((btn) => {
      btn.onclick = () => act(() => api(`/revisions/${btn.dataset.pub}/publish`, { method: 'POST' }));
    });
    if ($('#retire')) $('#retire').onclick = () => {
      if (confirm(`Retire "${doc.title}"?\n\nIt stops answering questions and staff get "no current policy". It is archived for audit, never deleted.`)) {
        act(() => api(`/documents/${S.docId}/retire`, { method: 'POST', body: { reason: 'retired from prototype UI' } }));
      }
    };
    if ($('#okText')) $('#okText').onclick = () => act(() =>
      api(`/jobs/${job.id}/review`, { method: 'POST', body: { action: 'confirm', flagType: flags[0]?.type } }));
    if ($('#fixIt')) $('#fixIt').onclick = () => act(() =>
      api(`/jobs/${job.id}/review`, { method: 'POST', body: { action: 'correct', flagType: flags[0]?.type,
        clauseNo: $('#fixClause').value, correctedText: $('#fixText').value } }));
  } catch (e) { paint(alertHtml(e)); }
}

async function act(fn) {
  try { await fn(); S.alert = null; await preload(); renderShell(); }
  catch (e) { S.alert = e.message + (e.data?.rule ? ` [${e.data.rule}]` : ''); draw(); }
}

/* ============================== ACCESS CONTROL ============================== */
async function drawAccess() {
  setHead('acc');
  paint('<div class="loading">LOADING ACCESS RULES…</div>');
  try {
    const d = await api(`/documents/${S.docId}`);
    const acc = await api(`/documents/${S.docId}/access`);
    const doc = d.document;
    const settings = S.me.perms.includes('DOC.ACCESS.VIEW') ? await api('/access-targets').catch(() => null) : null;
    setHead('acc', `Search Access — ${doc.title}`);
    const cur = d.revisions.find((r) => r.status === 'ACTIVE');
    const has = (t) => acc.rules.filter((r) => r.rule_type === t);
    const allStaff = has('ALL_STAFF').length > 0;
    const editable = d.canManage;

    const ruleCard = (type, title, desc, tagCls, icon) => {
      const rules = has(type);
      const on = allStaff ? type === 'ALL_STAFF' : rules.length > 0;
      return `<div class="rule ${on ? '' : 'dis'}" data-rule="${type}">
        <div class="rh">
          <span class="sw ${on ? '' : 'off'} ${editable ? '' : 'ro'}" data-sw="${type}"></span>
          <div><div class="rt">${esc(title)}</div><div class="rd">${esc(desc)}</div></div>
        </div>
        <div class="rb">${
          type === 'ALL_STAFF'
            ? `<span style="font-size:12px;color:var(--ink-mute);">${on
                ? 'On — every authenticated employee can find this document'
                : 'Off — access limited by the rules below (any match grants access)'}</span>`
            : (rules.map((r) => `<span class="tagx ${tagCls}">${icon} ${esc(r.label.replace(/^[^:]+:\s*/, ''))}${
                editable ? ` <span class="x" data-rm="${r.id}">✕</span>` : ''}</span>`).join('')
               + (editable ? `<button class="addt" data-add="${type}">＋ Add ${type.toLowerCase()}</button>` : ''))
        }</div></div>`;
    };

    paint(`
    <div class="accwrap">
      <div class="dochead">
        <div><h3>${esc(doc.title)}</h3>
        <div class="dm2">${esc(doc.doc_code)} · REV ${esc(cur?.revision || '—')} · ${esc(doc.dept_name.toUpperCase())} ·
          ${cur ? esc(cur.clause_count) : 0} CLAUSES INDEXED</div></div>
        <div class="sum">Visible in search to<br><b>${esc((acc.summary || '').replace(/^Visible to:\s*/, ''))}</b></div>
      </div>

      ${ruleCard('ALL_STAFF', 'All staff', 'Every authenticated employee can find this document in search', '', '')}
      ${ruleCard('DEPT', 'Departments', 'All members of these departments', '', '🏢')}
      ${ruleCard('ROLE', 'Roles', 'Any user holding these roles, in any department', 'role', '◆')}
      ${ruleCard('USER', 'Specific users', 'Named staff granted individual access', 'usr', '👤')}

      ${editable ? `<div class="savebar">
        <button class="btn gold" id="saveAcc">${esc(T('Save access rules'))}</button>
        <button class="btn ghost" id="cancelAcc">${esc(T('Cancel'))}</button>
        <span class="note">SAVING INVALIDATES RELATED CACHED ANSWERS · CHANGE IS AUDIT-LOGGED</span>
      </div>` : `<p class="askhint">READ-ONLY — YOU HOLD DOC.ACCESS.VIEW BUT NOT DOC.ACCESS.MANAGE FOR THIS DEPARTMENT</p>`}

      <div class="acclog">
        <p style="font-family:var(--font-mono);font-size:10px;letter-spacing:.1em;color:var(--brass-dark);margin:0 0 8px;">ACCESS CHANGE HISTORY</p>
        ${(acc.history || []).length ? acc.history.map((h) => {
          let c = {};
          try { c = JSON.parse(h.change_json); } catch { c = {}; }
          return `<div class="qrow"><span class="qn">${esc((h.changed_at || '').slice(5, 10))}</span>
            <span class="grow">${esc(h.actor_name || 'System')} — before: ${esc((c.before || []).join(', ') || '—')} → after: ${esc((c.after || []).join(', ') || '—')}</span>
            <span class="accpill" style="margin-left:auto;${c.narrowed ? 'background:var(--red-soft);color:var(--red)' : ''}">${c.narrowed ? 'NARROWED' : 'UPDATED'}</span></div>`;
        }).join('') : `<div class="empty">${esc(T('No access changes recorded yet.'))}</div>`}
      </div>
    </div>`);

    // Local working copy so Save is one atomic PUT, as the mockup implies.
    let working = acc.rules.map((r) => ({ rule_type: r.rule_type, target_id: r.target_id, id: r.id, label: r.label }));
    const redraw = () => { drawAccessFrom(doc, working, acc, d, settings); };

    $$('.sw[data-sw]').forEach((sw) => {
      if (!editable) return;
      sw.onclick = () => {
        const t = sw.dataset.sw;
        if (t === 'ALL_STAFF') {
          working = working.some((r) => r.rule_type === 'ALL_STAFF')
            ? working.filter((r) => r.rule_type !== 'ALL_STAFF')
            : [{ rule_type: 'ALL_STAFF', target_id: null, label: 'All staff' }];
        } else {
          working = working.filter((r) => r.rule_type !== t);
        }
        redraw();
      };
    });
    $$('.x[data-rm]').forEach((x) => {
      x.onclick = () => { working = working.filter((r) => String(r.id) !== x.dataset.rm); redraw(); };
    });
    $$('.addt[data-add]').forEach((b) => {
      b.onclick = async () => {
        const t = b.dataset.add;
        const st = settings || await api('/access-targets').catch(() => null);
        if (!st) { alert('Could not load access targets — you need the DOC.ACCESS.VIEW permission.'); return; }
        const opts = t === 'DEPT' ? st.departments.map((x) => [x.id, x.name])
          : t === 'ROLE' ? st.roles.map((x) => [x.id, x.name])
          : st.users.map((x) => [x.id, `${x.full_name} (${x.username})`]);
        const pick = prompt(`Add ${t.toLowerCase()} — enter the number:\n\n` +
          opts.map(([id, nm], i) => `${i + 1}. ${nm}`).join('\n'));
        const idx = Number(pick) - 1;
        if (!opts[idx]) return;
        working.push({ rule_type: t, target_id: opts[idx][0], label: opts[idx][1] });
        redraw();
      };
    });
    if ($('#saveAcc')) $('#saveAcc').onclick = () => act(async () => {
      await api(`/documents/${S.docId}/access`, { method: 'PUT',
        body: { rules: working.map((r) => ({ rule_type: r.rule_type, target_id: r.target_id })) } });
      S.screen = 'det';
    });
    if ($('#cancelAcc')) $('#cancelAcc').onclick = () => { S.screen = 'det'; renderShell(); };
  } catch (e) { paint(alertHtml(e)); }
}

// Re-render access rules from the in-memory working set (no server round-trip).
function drawAccessFrom(doc, working, acc, d, settings) {
  const has = (t) => working.filter((r) => r.rule_type === t);
  const allStaff = has('ALL_STAFF').length > 0;
  const editable = d.canManage;
  const card = (type, title, desc, tagCls, icon) => {
    const rules = has(type);
    const on = allStaff ? type === 'ALL_STAFF' : rules.length > 0;
    return `<div class="rule ${on ? '' : 'dis'}">
      <div class="rh"><span class="sw ${on ? '' : 'off'} ${editable ? '' : 'ro'}" data-sw="${type}"></span>
      <div><div class="rt">${esc(title)}</div><div class="rd">${esc(desc)}</div></div></div>
      <div class="rb">${type === 'ALL_STAFF'
        ? `<span style="font-size:12px;color:var(--ink-mute);">${on ? 'On — every authenticated employee can find this document' : 'Off — access limited by the rules below (any match grants access)'}</span>`
        : (rules.map((r, i) => `<span class="tagx ${tagCls}">${icon} ${esc(String(r.label).replace(/^[^:]+:\s*/, ''))}${editable ? ` <span class="x" data-rmi="${type}:${i}">✕</span>` : ''}</span>`).join('')
           + (editable ? `<button class="addt" data-add="${type}">＋ Add ${type.toLowerCase()}</button>` : ''))}</div></div>`;
  };
  const wrap = $('.accwrap');
  const head = $('.dochead', wrap).outerHTML;
  wrap.innerHTML = head
    + card('ALL_STAFF', 'All staff', 'Every authenticated employee can find this document in search', '', '')
    + card('DEPT', 'Departments', 'All members of these departments', '', '🏢')
    + card('ROLE', 'Roles', 'Any user holding these roles, in any department', 'role', '◆')
    + card('USER', 'Specific users', 'Named staff granted individual access', 'usr', '👤')
    + `<div class="savebar"><button class="btn gold" id="saveAcc">${esc(T('Save access rules'))}</button>
       <button class="btn ghost" id="cancelAcc">${esc(T('Cancel'))}</button>
       <span class="note">SAVING INVALIDATES RELATED CACHED ANSWERS · CHANGE IS AUDIT-LOGGED</span></div>`;
  $$('.sw[data-sw]', wrap).forEach((sw) => {
    sw.onclick = () => {
      const t = sw.dataset.sw;
      if (t === 'ALL_STAFF') {
        const i = working.findIndex((r) => r.rule_type === 'ALL_STAFF');
        if (i >= 0) working.splice(i, 1);
        else { working.length = 0; working.push({ rule_type: 'ALL_STAFF', target_id: null, label: 'All staff' }); }
      } else {
        for (let i = working.length - 1; i >= 0; i--) if (working[i].rule_type === t) working.splice(i, 1);
      }
      drawAccessFrom(doc, working, acc, d, settings);
    };
  });
  $$('.x[data-rmi]', wrap).forEach((x) => {
    x.onclick = () => {
      const [t, i] = x.dataset.rmi.split(':');
      const idxs = working.map((r, k) => (r.rule_type === t ? k : -1)).filter((k) => k >= 0);
      working.splice(idxs[+i], 1);
      drawAccessFrom(doc, working, acc, d, settings);
    };
  });
  $$('.addt[data-add]', wrap).forEach((b) => {
    b.onclick = async () => {
      const t = b.dataset.add;
      const st = settings || await api('/access-targets').catch(() => null);
      if (!st) { alert('Could not load access targets — you need the DOC.ACCESS.VIEW permission.'); return; }
      const opts = t === 'DEPT' ? st.departments.map((x) => [x.id, x.name])
        : t === 'ROLE' ? st.roles.map((x) => [x.id, x.name])
        : st.users.map((x) => [x.id, `${x.full_name} (${x.username})`]);
      const pick = prompt(`Add ${t.toLowerCase()} — enter the number:\n\n` + opts.map(([id, nm], i) => `${i + 1}. ${nm}`).join('\n'));
      const idx = Number(pick) - 1;
      if (!opts[idx]) return;
      working.push({ rule_type: t, target_id: opts[idx][0], label: opts[idx][1] });
      drawAccessFrom(doc, working, acc, d, settings);
    };
  });
  $('#saveAcc').onclick = () => act(async () => {
    await api(`/documents/${S.docId}/access`, { method: 'PUT',
      body: { rules: working.map((r) => ({ rule_type: r.rule_type, target_id: r.target_id })) } });
    S.screen = 'det';
  });
  $('#cancelAcc').onclick = () => { S.screen = 'det'; renderShell(); };
}

/* ---------------------------------------------------------------- dropzone
 * The upload zone is a real drop target, a real button and a real validator.
 *
 * It used to be a dashed rectangle with a sentence in it. The server has always
 * accepted a genuine upload (filename + contentBase64); neither client ever
 * sent one, so every "upload" was really a pick from the sample corpus and the
 * rectangle advertised something that could not be done.
 *
 * Three things beyond drag and drop:
 *   1. REFUSE BEFORE ENCODING. Reading a 50 MB file to base64 costs real time
 *      and memory and posting it costs more, so the size, name and extension are
 *      checked against the limits the SERVER served — in the server's own
 *      wording, so the form and the API never disagree.
 *   2. REACHABLE WITHOUT A MOUSE. The zone is a button: Enter or Space opens
 *      the picker.
 *   3. SAY WHAT IS ATTACHED. Once a file is chosen the zone stops advertising
 *      and reports the name and size, with a way to take it back off.
 *
 * UP holds the pending file for the screen; it is cleared whenever the upload
 * screen is drawn, so a file left behind cannot be submitted with a later form. */
const UP = { file: null, options: null };

const UPLOAD_FALLBACK = {
  maxBytes: 50 * 1024 * 1024, maxFilenameChars: 100,
  extensions: ['.txt', '.md', '.docx', '.pdf'], samples: [],
};

const prettyBytes = (n) => (n >= 1048576
  ? `${(n / 1048576).toFixed(1)} MB`
  : `${Math.max(1, Math.round(n / 1024))} KB`);

/* PPCBank's own upload rules, quoted from the CBS check dialog in the user guide
 * it supplied, and the same three saveUpload() enforces. Staff are trained on
 * this wording, so the form reuses it rather than inventing its own. */
function uploadReject(file, o) {
  const dot = file.name.lastIndexOf('.');
  const ext = dot < 0 ? '' : file.name.slice(dot).toLowerCase();
  if (!o.extensions.includes(ext)) {
    return `${ext || 'that'} is not a readable format — ${o.extensions.join(', ')} only`;
  }
  if (file.name.length > o.maxFilenameChars) {
    return `file name is ${file.name.length} characters — the limit is ${o.maxFilenameChars}`;
  }
  if (/[^\w.\- ()]/.test(file.name)) {
    return 'file name contains special characters — use letters, digits, spaces, dot, hyphen, '
      + 'underscore and brackets only';
  }
  if (file.size > o.maxBytes) {
    return `file is ${prettyBytes(file.size)} — the limit is ${o.maxBytes / 1048576} MB`;
  }
  if (file.size === 0) return 'that file is empty';
  return null;
}

/* FileReader, not arrayBuffer + btoa: btoa on a 50 MB string overflows. */
const readAsBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onerror = () => reject(new Error('the file could not be read'));
  r.onload = () => {
    const url = String(r.result || '');
    const comma = url.indexOf(',');
    resolve(comma < 0 ? '' : url.slice(comma + 1));
  };
  r.readAsDataURL(file);
});

/* The SOURCE FILE row has to stop looking armed once a file is attached, or the
   form shows two source controls and only one of them is real. */
const sourceFileHtml = (samples) => (UP.file
  ? `<input value="${esc(UP.file.filename)} — uploaded file" disabled style="background:#f3f4f7;">
     <div class="edhint">The dropped file is what gets submitted — remove it above to pick from the corpus instead.</div>`
  : `<select id="file">${samples.map((x) => `<option>${esc(x)}</option>`).join('')}</select>
     <div class="edhint">The seeded demo corpus — mostly markdown fixtures, which is why it is wider than what an upload accepts. Your own file goes in the zone above: Word or PDF.</div>`);

function dropzoneHtml(o, err) {
  if (UP.file) {
    return `<div class="dropzone has" id="dz">
      <span class="fic" aria-hidden="true">📄</span>
      <span class="fnm">${esc(UP.file.filename)}<br>
        <span class="fsz">${esc(prettyBytes(UP.file.bytes))} · READY TO SUBMIT · A CONTENT HASH IS COMPUTED ON UPLOAD (EC-07)</span></span>
      <button type="button" class="drop-x" id="dzPick">${esc(T('Replace'))}</button>
      <button type="button" class="drop-x" id="dzClear">${esc(T('Remove'))}</button>
    </div>${err ? `<div class="drop-err">${esc(err)}</div>` : ''}`;
  }
  return `<div class="dropzone" id="dz" role="button" tabindex="0"
    aria-label="Drop a document here, or press Enter to browse">
    ⬆ &nbsp;<b>Drop a document here</b> or click to browse — ${esc(o.extensions.join(', '))} ·
    max ${o.maxBytes / 1048576} MB<br>
    <span style="font-family:var(--font-mono);font-size:10px;">A CONTENT HASH IS COMPUTED ON UPLOAD —
      A DUPLICATE IS WARNED, NOT DOUBLE-INDEXED (EC-07) · OR PICK FROM THE SAMPLE CORPUS BELOW</span>
    ${err ? `<div class="drop-err">${esc(err)}</div>` : ''}</div>`;
}

/** Wire the zone. `redraw` repaints the dropzone and the SOURCE FILE row. */
function wireDropzone(redraw) {
  const zone = $('#dz');
  if (!zone) return;
  const o = UP.options || UPLOAD_FALLBACK;
  let input = $('#dzInput');
  if (!input) {
    input = document.createElement('input');
    input.type = 'file';
    input.id = 'dzInput';
    input.hidden = true;
    input.accept = o.extensions.join(',');
    document.body.appendChild(input);
  }

  const take = async (file) => {
    if (!file) return;
    const why = uploadReject(file, o);
    if (why) { redraw(why); return; }
    try {
      UP.file = { filename: file.name, contentBase64: await readAsBase64(file), bytes: file.size };
      redraw(null);
    } catch (e) { redraw(e.message); }
  };

  input.onchange = (e) => { const f = e.target.files?.[0]; e.target.value = ''; take(f); };
  const open = () => input.click();
  if ($('#dzPick')) $('#dzPick').onclick = open;
  if ($('#dzClear')) $('#dzClear').onclick = () => { UP.file = null; redraw(null); };
  if (!UP.file) {
    zone.onclick = open;
    zone.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    };
  }

  /* dragenter/dragleave fire for every child the pointer crosses, so a boolean
   * flickers. Counting entries and exits keeps the highlight on while the
   * pointer moves across the text inside the zone. */
  let depth = 0;
  zone.ondragenter = (e) => { e.preventDefault(); depth += 1; zone.classList.add('over'); };
  // Without preventDefault the browser navigates to the file instead of dropping.
  zone.ondragover = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; };
  zone.ondragleave = (e) => {
    e.preventDefault(); depth -= 1;
    if (depth <= 0) { depth = 0; zone.classList.remove('over'); }
  };
  zone.ondrop = (e) => {
    e.preventDefault(); depth = 0; zone.classList.remove('over');
    // Only ever the first: the form is one revision of one document.
    take(e.dataTransfer.files?.[0]);
  };
}

/* A file dropped anywhere else on the page must not be opened by the browser,
   which replaces the whole app with the raw document. */
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => { if (!e.target.closest?.('.dropzone')) e.preventDefault(); });

/* ============================== UPLOAD ============================== */
async function drawUpload() {
  setHead('upl');
  let st = null;
  let doc = null;
  try { st = await api('/settings').catch(() => null); } catch { /* not admin */ }
  if (S.docId) { try { doc = await api(`/documents/${S.docId}`); } catch { doc = null; } }
  const isRevision = !!doc;
  setHead('upl', isRevision ? `Upload — New Revision of ${doc.document.title}` : 'Upload Document — New');

  const depts = st?.departments || S.me.departments.map((d) => ({ id: d.id, name: d.name, code: d.code }));
  const types = st?.docTypes || [];
  /* Served, not listed here — see GET /upload/options. Both clients used to
   * carry their own copy of this list and of the limits, and both had drifted. */
  UP.options = await api('/upload/options').catch(() => UPLOAD_FALLBACK);
  UP.file = null;            // a file left from a previous visit is not this form's
  const samples = UP.options.samples;

  paint(`
  <div class="accwrap" style="max-width:880px;">
    <div id="dzwrap">${dropzoneHtml(UP.options)}</div>
    <div class="formgrid">
      <div class="ffield"><label>${esc(T('DOCUMENT'))}</label>
        ${isRevision
          ? `<input value="${esc(doc.document.doc_code)} · ${esc(doc.document.title)}" disabled style="background:#f3f4f7;">`
          : '<input value="New document (a new doc code is generated)" disabled style="background:#f3f4f7;">'}</div>
      <div class="ffield"><label>${esc(T('REVISION'))}</label>
        ${isRevision
          ? `<select id="revKind">
              <option value="MAJOR">${esc(doc.nextRevision.major.revision)} — MAJOR (rule change) · computed from ${esc(doc.revisions[0]?.revision || '—')}</option>
              <option value="MINOR">${esc(doc.nextRevision.minor.revision)} — MINOR (editorial only)</option></select>`
          : '<input value="1.0 — first revision" disabled style="background:#f3f4f7;">'}</div>
      <div class="ffield"><label>${esc(T('SOURCE FILE'))}</label>
        <div id="srcwrap">${sourceFileHtml(samples)}</div></div>
      <div class="ffield"><label>${esc(T('TITLE'))}</label>
        <input id="title" value="${isRevision ? esc(doc.document.title) : ''}" ${isRevision ? 'disabled style="background:#f3f4f7;"' : 'placeholder="Document title"'}></div>
      <div class="ffield"><label>${esc(T('DEPARTMENT (OWNER)'))}</label>
        ${isRevision ? `<input value="${esc(doc.document.dept_name)}" disabled style="background:#f3f4f7;">`
          : `<select id="dept">${depts.filter((d) => S.me.departments.some((x) => x.id === d.id && x.managed) || S.me.perms.includes('ADMIN.USERS'))
              .map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select>`}</div>
      <div class="ffield"><label>${esc(T('DOCUMENT TYPE'))}</label>
        ${isRevision ? `<input value="${esc(doc.document.doc_type_name)}" disabled style="background:#f3f4f7;">`
          : `<select id="dtype" title="List managed in Settings → Document Types. A type that forces the approval gate locks the toggle below ON.">
              ${types.map((t) => `<option value="${t.id}" data-force="${t.forces_approval}">${esc(t.name)}${t.forces_approval ? ' — forces approval' : ''}</option>`).join('')}</select>`}</div>
      <div class="ffield"><label>${esc(T('EFFECTIVE DATE'))}</label><input id="eff" type="date"></div>
      <div class="ffield"><label>${esc(T('CHANGE SUMMARY (REQUIRED FOR MAJOR)'))}</label>
        <input id="summary" placeholder="What changed and why"></div>
    </div>
    <div class="togglerow">
      <span class="sw2 off" id="apprSw"></span>
      <div style="flex:1"><b style="font-size:13px;">Approval required</b>
      <div style="font-size:11.5px;color:var(--ink-mute);margin-top:2px;">Optional — but once chosen, this revision
        <b>cannot go live until an Approval Manager approves it</b>. Pipeline-verified in staging first, then queued for
        approval. The uploader cannot self-approve (four-eyes).</div>

      <!-- Routing, revealed only while approval is required. -->
      <div id="apprRoute" style="display:none;margin-top:12px;">
        <div class="routeopt">
          <label class="radiorow"><input type="radio" name="aroute" value="ALL" checked>
            <span><b>All approvers in the owning department</b>
            <span class="rd">Any Approval Manager of that department sees it in their queue and may decide (the default, E1).</span></span></label>
          <label class="radiorow"><input type="radio" name="aroute" value="SPECIFIC">
            <span><b>Specific approvers</b>
            <span class="rd">Only the people you name below see it and may decide. Everyone else — including other Approval Managers — is blocked.</span></span></label>
        </div>
        <div id="approverList" class="approverlist" style="display:none"></div>
      </div></div>
    </div>

    <!-- The mockup's second upload toggle: set search access now, or inherit. -->
    <div class="togglerow" style="margin-top:10px;">
      <span class="sw2 off" id="accSw"></span>
      <div style="flex:1"><b style="font-size:13px;">Change search access now</b>
      <div style="font-size:11.5px;color:var(--ink-mute);margin-top:2px;" id="accHint">Off — ${isRevision
        ? 'inherits this document&rsquo;s current rules (editable later in the Access tab).'
        : 'a new document defaults to <b>your department only</b> (BR-04a); widen it later in the Access tab.'}</div>
      <div id="accessPick" style="display:none;margin-top:12px;">
        <div class="routeopt">
          <label class="radiorow"><input type="radio" name="acc" value="ALL_STAFF"><span><b>All staff</b>
            <span class="rd">Every authenticated employee can find it in search.</span></span></label>
          <label class="radiorow"><input type="radio" name="acc" value="DEPT" checked><span><b>Owning department only</b>
            <span class="rd">Members of the department that owns the document.</span></span></label>
          <label class="radiorow"><input type="radio" name="acc" value="DEPT_ROLE"><span><b>Department + a role</b>
            <span class="rd">Adds everyone holding a chosen role, in any department (rules combine as a union).</span></span></label>
          <label class="radiorow"><input type="radio" name="acc" value="USERS"><span><b>Named users only</b>
            <span class="rd">Restricted circulation — invisible to everyone else, even in "no results" (BR-04, EC-10).</span></span></label>
        </div>
        <div id="accExtra" class="approverlist" style="display:none"></div>
        <div class="askhint" style="margin-top:8px">SAVING ACCESS AT UPLOAD IS AUDIT-LOGGED AND INVALIDATES RELATED CACHED ANSWERS</div>
      </div></div>
    </div>

    <div class="savebar" style="margin-top:18px;">
      <button class="btn gold" id="submit">${esc(T('Submit — parse & verify in staging'))}</button>
      <button class="btn ghost" id="cancel">${esc(T('Cancel'))}</button>
      <span class="note">NEXT: QUEUED → PROCESSING → VERIFYING → ${'APPROVAL →'} ACTIVE</span>
    </div>
    <div id="upMsg"></div>
  </div>`);

  /* The zone and the SOURCE FILE row are redrawn together, because attaching a
     file changes both — and only those two, so the rest of the half-filled form
     survives dropping a file into it. */
  const redrawDrop = (err) => {
    $('#dzwrap').innerHTML = dropzoneHtml(UP.options, err);
    $('#srcwrap').innerHTML = sourceFileHtml(samples);
    wireDropzone(redrawDrop);
  };
  wireDropzone(redrawDrop);

  let appr = false;
  let accOn = false;
  const swEl = $('#apprSw');
  const accEl = $('#accSw');
  const ownDept = () => (isRevision ? doc.document.dept_id : Number($('#dept')?.value || 0));

  // ---- approver routing ----
  const renderApprovers = async () => {
    const box = $('#approverList');
    box.innerHTML = '<div class="loading">LOADING ELIGIBLE APPROVERS…</div>';
    try {
      const list = await api(`/approvers?deptId=${ownDept()}`);
      if (!list.length) {
        box.innerHTML = '<div class="alert">No user holds the APPROVAL.DECIDE key. Assign an Approval Manager in Settings first.</div>';
        return;
      }
      box.innerHTML = list.map((u) => `
        <label class="approver ${u.isSelf ? 'self' : ''}">
          <input type="checkbox" value="${u.id}" ${u.isSelf ? 'disabled' : ''}>
          <span><b>${esc(u.full_name)}</b> <span class="rd">${esc(u.username)} · ${esc((u.roles || '').replace(/,/g, ' + '))}${
            u.inDept ? '' : ' · other department'}${u.isSelf ? ' · you uploaded this, so you cannot approve it' : ''}</span></span>
        </label>`).join('');
    } catch (e) { box.innerHTML = alertHtml(e); }
  };
  const syncRoute = () => {
    const on = appr;
    $('#apprRoute').style.display = on ? 'block' : 'none';
    const mode = $('input[name="aroute"]:checked')?.value || 'ALL';
    const showList = on && mode === 'SPECIFIC';
    $('#approverList').style.display = showList ? 'block' : 'none';
    if (showList && !$('#approverList').dataset.loaded) {
      $('#approverList').dataset.loaded = '1';
      renderApprovers();
    }
  };
  $$('input[name="aroute"]').forEach((r) => { r.onchange = syncRoute; });

  const syncForce = () => {
    const sel = $('#dtype');
    const forced = sel && sel.selectedOptions[0]?.dataset.force === '1';
    if (forced) { appr = true; swEl.classList.remove('off'); swEl.style.cursor = 'not-allowed'; swEl.title = 'Locked ON by the document type (BR-13)'; }
    else { swEl.style.cursor = 'pointer'; swEl.title = ''; }
    syncRoute();
  };
  swEl.onclick = () => {
    const sel = $('#dtype');
    if (sel && sel.selectedOptions[0]?.dataset.force === '1') return;
    appr = !appr; swEl.classList.toggle('off', !appr);
    syncRoute();
  };
  if ($('#dtype')) {
    $('#dtype').onchange = () => { syncForce(); $('#approverList').dataset.loaded = ''; syncRoute(); };
    syncForce();
  } else { syncRoute(); }
  if ($('#dept')) $('#dept').onchange = () => { $('#approverList').dataset.loaded = ''; syncRoute(); };

  // ---- search access at upload ----
  const renderAccExtra = async () => {
    const mode = $('input[name="acc"]:checked')?.value;
    const box = $('#accExtra');
    if (mode !== 'DEPT_ROLE' && mode !== 'USERS') { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = 'block';
    box.innerHTML = '<div class="loading">LOADING…</div>';
    try {
      // Real database ids, and reachable by a Doc Manager (A5).
      const t = await api('/access-targets');
      box.innerHTML = mode === 'DEPT_ROLE'
        ? t.roles.map((r, i) => `<label class="approver"><input type="radio" name="accrole" value="${r.id}" ${i === 0 ? 'checked' : ''}>
            <span><b>${esc(r.name)}</b> <span class="rd">${esc(r.key)}</span></span></label>`).join('')
        : t.users.map((u) => `<label class="approver"><input type="checkbox" name="accuser" value="${u.id}">
            <span><b>${esc(u.full_name)}</b> <span class="rd">${esc(u.username)} · ${esc(u.departments || 'no department')}</span></span></label>`).join('');
    } catch (e) {
      box.innerHTML = alertHtml(e);
    }
  };
  accEl.onclick = () => {
    accOn = !accOn;
    accEl.classList.toggle('off', !accOn);
    $('#accessPick').style.display = accOn ? 'block' : 'none';
    $('#accHint').style.display = accOn ? 'none' : 'block';
    if (accOn) renderAccExtra();
  };
  $$('input[name="acc"]').forEach((r) => { r.onchange = renderAccExtra; });

  /** Translate the chosen access mode into BR-04 union rules. */
  const accessRules = () => {
    if (!accOn) return null;
    const mode = $('input[name="acc"]:checked')?.value;
    const dep = ownDept();
    if (mode === 'ALL_STAFF') return [{ rule_type: 'ALL_STAFF' }];
    if (mode === 'DEPT') return [{ rule_type: 'DEPT', target_id: dep }];
    if (mode === 'DEPT_ROLE') {
      const roleIdx = Number($('input[name="accrole"]:checked')?.value || 0);
      return roleIdx
        ? [{ rule_type: 'DEPT', target_id: dep }, { rule_type: 'ROLE', target_id: roleIdx }]
        : [{ rule_type: 'DEPT', target_id: dep }];
    }
    const ids = $$('input[name="accuser"]:checked').map((c) => Number(c.value));
    return ids.length ? ids.map((id) => ({ rule_type: 'USER', target_id: id })) : null;
  };

  $('#cancel').onclick = () => { S.screen = isRevision ? 'det' : 'lib'; renderShell(); };
  $('#submit').onclick = async () => {
    $('#upMsg').innerHTML = '<div class="loading">UPLOADING → QUEUED…</div>';
    try {
      const routeSpecific = appr && $('input[name="aroute"]:checked')?.value === 'SPECIFIC';
      const approverIds = routeSpecific
        ? $$('#approverList input[type="checkbox"]:checked').map((c) => Number(c.value)) : null;
      if (routeSpecific && (!approverIds || !approverIds.length)) {
        $('#upMsg').innerHTML = '<div class="alert">Select at least one approver, or choose "All approvers in the owning department".</div>';
        return;
      }
      const body = { ...(UP.file
        ? { filename: UP.file.filename, contentBase64: UP.file.contentBase64 }
        : { samplePath: $('#file').value }),
      changeSummary: $('#summary').value || null,
        effectiveDate: $('#eff').value || null, approvalRequired: appr,
        approverIds, accessRules: accessRules() };
      let out;
      if (isRevision) {
        out = await api(`/documents/${S.docId}/revisions`, { method: 'POST', body: { ...body, revisionKind: $('#revKind').value } });
      } else {
        out = await api('/documents', { method: 'POST', body: { ...body, title: $('#title').value,
          deptId: +$('#dept').value, docTypeId: +$('#dtype').value, revision: '1.0' } });
        S.docId = out.documentId;
      }
      $('#upMsg').innerHTML = `<div class="notice">Created <b>${esc(out.docCode || '')} rev ${esc(out.revision)}</b>
        (scope ${esc(out.scope)})${out.approvalRequired
          ? ` — PENDING_APPROVAL, routed to ${routeSpecific ? `${approverIds.length} named approver(s)` : 'all approvers in the department'}`
          : ''}${out.access ? ` · access: ${esc(out.access.replace(/^Visible to:\s*/, ''))}` : ''}. Indexing…</div>`;
      setTimeout(async () => { await preload(); S.screen = 'det'; renderShell(); }, 1500);
    } catch (e) { $('#upMsg').innerHTML = alertHtml(e); }
  };
}

/* ============================== APPROVALS ============================== */
/* The filter bar is deliberately the Document Library's, plus the one control the
 * library has no use for: a status. PENDING and APPROVED / REJECTED are the same
 * column on the same table — the page draws them as two sections, so the status
 * decides which sections exist rather than filtering inside one.
 *
 * Every part of it goes to the SERVER, including the text key. The library can
 * search text in the browser because it holds every row it may see; the approval
 * history is capped at 100 rows, so a filter applied to the fetched page would
 * search only the newest hundred and would answer "nothing in March" out of a
 * list that stopped at April. */
const APR = { q: '', status: 'ALL', from: '', to: '' };
const aprFiltered = () => !!(APR.q || APR.from || APR.to || APR.status !== 'ALL');
const aprQs = () => {
  const s = new URLSearchParams();
  if (APR.q) s.set('q', APR.q);
  if (APR.status && APR.status !== 'ALL') s.set('status', APR.status);
  if (APR.from) s.set('from', APR.from);
  if (APR.to) s.set('to', APR.to);
  const qs = s.toString();
  return qs ? `?${qs}` : '';
};

async function drawApprovals({ refocus = false } = {}) {
  setHead('apr');
  paint('<div class="loading">LOADING APPROVAL QUEUE…</div>');
  try {
    const wantPending = APR.status === 'ALL' || APR.status === 'PENDING';
    const wantHistory = APR.status !== 'PENDING' && S.me.perms.includes('APPROVAL.HISTORY.VIEW');
    const [rows, hist, filters] = await Promise.all([
      wantPending ? api(`/approvals${aprQs()}`) : [],
      wantHistory ? api(`/approvals/history${aprQs()}`).catch(() => []) : [],
      api('/approvals/filters').catch(() => ({ statuses: [{ key: 'ALL', label: 'ALL' }] })),
    ]);
    const canDecide = S.me.perms.includes('APPROVAL.DECIDE');
    const filtered = aprFiltered();
    /* The sidebar badge counts what is REALLY pending. Reporting the filtered
     * length would make narrowing the page look like clearing the queue. */
    if (!filtered) S.pendingCount = rows.length;
    const note = filtered ? ' · FILTERED' : '';

    paint(`
    <div class="toolrow">
      <div class="search">🔍 <input id="as" value="${esc(APR.q)}"
        placeholder="Search by document, code, person or change summary…"></div>
      <!-- SUBMITTED, not decided: it is the one date every row has, and a range whose
           meaning changed depending on whether a row happened to be decided would be
           a filter that misreports what it searched. -->
      ${dateRangeHtml({ label: 'SUBMITTED', from: APR.from, to: APR.to,
    idFrom: 'afrom', idTo: 'ato', idClear: 'aclear' })}
    </div>
    <div class="toolrow">
      <span class="scopebar" style="margin:0"><span class="lbl">STATUS</span></span>
      ${(filters.statuses || []).map((st) => `<span class="chip ${APR.status === st.key ? 'sel' : ''}"
        data-status="${esc(st.key)}" role="button" tabindex="0">${esc(st.label)}</span>`).join('')}
      ${filtered ? '<div style="flex:1"></div><button class="btn ghost" id="aclr"'
        + ` style="padding:5px 11px;font-size:11.5px">${esc(T('Clear filters'))}</button>` : ''}
    </div>

    <div class="accwrap" style="max-width:900px;">
      ${wantPending ? `
      <p style="font-family:var(--font-mono);font-size:10px;letter-spacing:.1em;color:var(--brass-dark);margin:0 0 12px;">
        ${canDecide ? `PENDING APPROVAL (${rows.length})` : `MY SUBMISSIONS AWAITING APPROVAL (${rows.length}) — STATUS ONLY, NO DECISION RIGHT`}${note}</p>

      ${rows.length ? rows.map((r) => `
        <div class="rule">
          <div class="rh"><div style="flex:1">
            <div class="rt">${esc(r.title)} — Rev ${esc(r.revision)}
              <span style="font-family:var(--font-mono);font-size:10px;font-weight:400;color:var(--ink-mute)">
              ${esc(r.doc_code)} · submitted by ${esc(r.uploader || '—')} · ${esc((r.created_at || '').slice(0, 10))} ·
              effective ${esc(r.effective_date || 'immediately')} · index ${esc(r.job_state || '—')}</span></div>
            <div class="rd">Change summary: ${esc(r.change_summary || '(none provided)')}</div>
            <div class="rd" style="margin-top:4px">Routed to: <b>${esc(r.routing || 'all approvers in the department')}</b></div></div>
          </div>
          <div class="rb">
            ${r.canDecide
    ? `<button class="btn gold" data-rev="${r.revision_id}">${esc(T('Open clause diff & decide'))}</button>
                 <span style="font-family:var(--font-mono);font-size:9px;color:var(--ink-mute);margin-left:12px;">FOUR-EYES: UPLOADER CANNOT SELF-APPROVE</span>`
    : `<span class="stat fail">BLOCKED</span>
                 <span style="font-family:var(--font-mono);font-size:9px;color:var(--ink-mute);margin-left:10px;">${esc((r.blockedReason || 'no decision right').toUpperCase())}</span>`}
          </div>
        </div>`).join('')
    : `<div class="empty">${filtered ? 'Nothing pending matches this filter.' : 'Nothing pending.'}</div>`}` : ''}

      ${wantHistory ? `
      <div class="acclog">
        <p style="font-family:var(--font-mono);font-size:10px;letter-spacing:.1em;color:var(--brass-dark);margin:0 0 8px;">APPROVAL HISTORY${note}</p>
        ${hist.length ? hist.map((h) => `<div class="qrow"><span class="qn">${esc((h.decided_at || '').slice(5, 10))}</span>
          <span class="grow">${esc(h.doc_code)} ${esc(h.title)} Rev ${esc(h.revision)} — <b>${h.status === 'APPROVED' ? 'Approved' : 'Rejected'}</b>
          by ${esc(h.decided_by_name || '—')}${h.comment ? ` — "${esc(h.comment)}"` : ''}</span>
          <span class="accpill" style="margin-left:auto;${h.status === 'APPROVED' ? 'background:var(--teal-soft);color:var(--teal)' : 'background:var(--red-soft);color:var(--red)'}">${esc(h.status)}</span></div>`).join('')
    : `<div class="empty">${filtered ? 'No decision matches this filter.' : 'No decisions yet.'}</div>`}
      </div>` : ''}
    </div>`);

    $$('button[data-rev]').forEach((b) => { b.onclick = () => { S.revId = +b.dataset.rev; draw(); }; });
    $$('.chip[data-status]').forEach((c) => {
      c.onclick = () => { APR.status = c.dataset.status; drawApprovals(); };
    });
    // Typing is not a request per keystroke, but the search is still the
    // server's — so the value settles first rather than moving into the browser.
    let t = null;
    const box = $('#as');
    box.oninput = (e) => {
      const v = e.target.value;
      clearTimeout(t);
      t = setTimeout(() => { APR.q = v; drawApprovals({ refocus: true }); }, 250);
    };
    $('#afrom').onchange = (e) => { APR.from = e.target.value; drawApprovals(); };
    $('#ato').onchange = (e) => { APR.to = e.target.value; drawApprovals(); };
    if ($('#aclear')) $('#aclear').onclick = () => { APR.from = ''; APR.to = ''; drawApprovals(); };
    if ($('#aclr')) {
      $('#aclr').onclick = () => {
        APR.q = ''; APR.status = 'ALL'; APR.from = ''; APR.to = '';
        drawApprovals();
      };
    }
    /* The whole screen repaints, so without this the caret would jump out of
       the search box on the first keystroke that reached the server. */
    if (refocus) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
  } catch (e) { paint(alertHtml(e)); }
}

async function drawApprovalDiff() {
  setHead('apr');
  paint('<div class="loading">LOADING CLAUSE DIFF…</div>');
  try {
    const d = await api(`/approvals/${S.revId}/diff`);
    const total = d.added.length + d.changed.length + d.removed.length;
    setHead('apr', `${d.revision.title} — Rev ${d.revision.revision}`);
    paint(`
    <div class="accwrap" style="max-width:900px;">
      <div class="dochead">
        <div><h3>${esc(d.revision.title)} — Rev ${esc(d.revision.revision)}</h3>
        <div class="dm2">${esc(d.revision.docCode)} · PREVIOUS ${d.previous ? 'REV ' + esc(d.previous.revision) : 'NONE'} ·
          EFFECTIVE ${esc(d.revision.effectiveDate || 'IMMEDIATELY')}</div></div>
        <div class="sum">Clause diff<br><b>${total} of ${total + d.unchangedCount} clauses changed</b></div>
      </div>

      <div class="rule">
        <div class="rh"><div><div class="rt">Change summary from the uploader</div>
        <div class="rd">${esc(d.revision.changeSummary || '(none provided)')}</div></div></div>
        <div class="rb" style="display:block;">
          <div class="diffblk">
            <div class="dh">CLAUSE DIFF — ${total} OF ${total + d.unchangedCount} CLAUSES CHANGED</div>
            ${d.changed.map((c) => `<div class="old"><s>${esc(c.clauseNo)} …${esc(c.before.slice(0, 220))}…</s></div>
              <div class="new">${esc(c.clauseNo)} …${esc(c.after.slice(0, 220))}…</div>`).join('')}
            ${d.added.map((c) => `<div class="new">＋ ${esc(c.clauseNo)} NEW CLAUSE — …${esc(c.after.slice(0, 220))}…</div>`).join('')}
            ${d.removed.map((c) => `<div class="old"><s>− ${esc(c.clauseNo)} REMOVED — …${esc(c.before.slice(0, 220))}…</s></div>`).join('')}
            ${total === 0 ? '<div style="color:var(--ink-mute)">No clause text changed — metadata/editorial revision only.</div>' : ''}
          </div>
          <div style="font-family:var(--font-mono);font-size:9px;color:var(--ink-mute);margin-bottom:10px;">
            ACCESS RULES THAT WILL APPLY: ${esc(d.accessRules.rules.map((r) => r.label).join(' · '))}</div>
          <div class="ffield" style="margin-bottom:10px"><label>${esc(T('COMMENT (MANDATORY WHEN REJECTING)'))}</label>
            <input class="cmt" id="cmt" placeholder="Reason for the decision"></div>
          <button class="btn gold" id="ap">${esc(T('✔ Approve — atomic publish'))}</button>
          <button class="btn ghost" id="rj" style="margin-left:8px;">${esc(T('✕ Reject (comment required)'))}</button>
          <button class="btn ghost" id="back" style="margin-left:8px;">${esc(T('← Queue'))}</button>
          <span style="font-family:var(--font-mono);font-size:9px;color:var(--ink-mute);margin-left:12px;">FOUR-EYES: UPLOADER CANNOT SELF-APPROVE</span>
        </div>
      </div>
      <div id="dMsg"></div>
    </div>`);
    $('#back').onclick = () => { S.revId = null; draw(); };
    const decide = async (decision) => {
      $('#dMsg').innerHTML = '<div class="loading">APPLYING DECISION…</div>';
      try {
        const out = await api(`/approvals/${S.revId}/decide`, { method: 'POST', body: { decision, comment: $('#cmt').value } });
        $('#dMsg').innerHTML = `<div class="notice">${esc(out.decision)}${out.status ? ` → ${esc(out.status)}` : ''}${
          out.superseded ? ` · superseded Rev ${esc(out.superseded)}` : ''}${
          out.cacheInvalidated ? ` · ${out.cacheInvalidated} cache entries invalidated` : ''}</div>`;
        setTimeout(async () => { S.revId = null; await preload(); renderShell(); }, 1400);
      } catch (e) { $('#dMsg').innerHTML = alertHtml(e); }
    };
    $('#ap').onclick = () => decide('APPROVE');
    $('#rj').onclick = () => decide('REJECT');
  } catch (e) { paint(alertHtml(e)); }
}

/* ============================== ADMIN DASHBOARD ============================== */
/* The golden-set card carries four numbers that decide whether a build ships,
 * and none of them explains itself. The meaning lives on the hover, next to the
 * number, rather than only in a document nobody opens while looking at it.
 * Full write-up: Golden_Set_Evaluation_Explained.md */
const EVAL_TIP = {
  card: 'The mystery-shopper exam (§8.5): a fixed list of questions whose correct clause is already known, '
    + 'asked again after every release or model change. The run bypasses the semantic cache and asks as the '
    + 'user each item names, so it measures retrieval and permissions rather than the cache.',
  top1: 'Of the golden questions, the share where the FIRST citation was the document and clause the question '
    + 'was written against. Correct but ranked second counts as a miss — a person reads the top answer. Items '
    + 'marked expect-refusal pass only if the system refused. Target ≥ 90% (AC-01).',
  clauses: 'Average clauses handed to the answer model, counted over answers only — a refusal cites nothing '
    + 'and is excluded from both sides. This is the cost and precision dial: if it climbs, the LV1 → LV2 → LV3 '
    + 'narrowing has stopped narrowing. Target ≤ 5 (AC-03). Reported, but it does not decide the verdict.',
  halluc: 'Citations pointing at no real indexed clause. Every citation is looked up again in the chunks table '
    + 'after the run — independently of the enforcement in answer.js that is supposed to make this impossible. '
    + 'Above zero means that enforcement is broken, which is worse than a low score. Target 0 (AC-05).',
  verdict: 'GO only when TOP-1 ≥ 90% AND fabricated citations = 0. Both, no partial credit, no override on '
    + 'this screen. Adding harder questions may lower the score — per §8.5 that is a better exam, not a bug.',
};

async function drawAdmin() {
  setHead('adm');
  paint('<div class="loading">LOADING DASHBOARD…</div>');
  try {
    const d = await api('/dashboard');
    const jobs = await api('/jobs').catch(() => []);
    if (d.reduced) {
      paint(`<p class="askhint" style="margin-bottom:14px">${esc(d.note)}</p>${queuePanel(jobs)}`);
      return;
    }
    const u = d.usage;
    const c = d.cache;
    const runs = d.evalRuns || [];
    const last = runs[0];
    /* Chronological, oldest first, which is the direction a cost trend is read
       in. The API returns newest-first because that is what a LIMIT wants. */
    const months = [...(u.byMonth || [])].reverse();
    /* The bar is sized by QUESTIONS, not by cost, because questions are what the
       two colours divide: a cached answer costs nothing, so a gold COST segment
       would always be zero height and the split would say nothing. Cost stays on
       the label and in the table, where a figure belongs. */
    const maxAsked = Math.max(...months.map((x) => x.questions), 1);
    const monthTokens = (x) => (x.tokensIn || 0) + (x.tokensOut || 0);
    const modelAnswered = (x) => Math.max(0, (x.questions || 0) - (x.hits || 0));
    const monthTip = (x) => `${monthLabel(x.month)} — ${x.questions} question(s): `
      + `${modelAnswered(x)} answered by a model, ${x.hits} served from cache · `
      + `${(x.tokensIn || 0).toLocaleString()} tokens in + ${(x.tokensOut || 0).toLocaleString()} out · `
      + `${money(x.cost)}`;

    paint(`
    <div class="cards">
      <div class="kpi"><div class="kl">DOCUMENTS INDEXED</div><div class="kv">${d.documents}</div>
        <div class="kd up">${d.activeRevisions} active revisions</div></div>
      <div class="kpi"><div class="kl">QUESTIONS ASKED</div><div class="kv">${u.questions}</div>
        <div class="kd">${u.refusals} refusals · avg ${u.avgLatencyMs}ms</div></div>
      <div class="kpi"><div class="kl">CACHE HIT RATE</div><div class="kv">${pct(c.hitRate)}</div>
        <div class="kd up">${c.servedFromCache} of ${c.totalQuestions} answers free</div></div>
      <div class="kpi"><div class="kl">TOKEN COST TOTAL</div><div class="kv">${money(u.cost)}</div>
        <div class="kd dn">${money(u.costPerAnswer)} per answer</div></div>
    </div>

    <div class="two">
      <div class="panel">
        <div class="ph">${esc(T('MONTHLY USAGE & COST'))}
          <span class="r">GREEN = A MODEL WAS CALLED · GOLD = SERVED FROM CACHE, NO TOKENS</span></div>
        <div class="bars">
          ${months.length ? months.map((x) => `
            <div class="bar" title="${esc(monthTip(x))}">
              <div class="col" style="height:${Math.max(3, (x.questions / maxAsked) * 100)}%">
                ${x.hits ? `<div class="seg cache" style="height:${(x.hits / x.questions) * 100}%"></div>` : ''}
                ${modelAnswered(x) ? `<div class="seg ai" style="height:${(modelAnswered(x) / x.questions) * 100}%"></div>` : ''}
              </div>
              <div class="bl">${esc(String(x.month))}<br>${esc(money(x.cost))}</div></div>`).join('')
    : `<div class="empty">${esc(T('No questions logged yet.'))}</div>`}
        </div>
        ${months.length ? `<div class="barleg">
          <span><i class="ai"></i>AI · A MODEL WAS CALLED</span>
          <span><i class="cache"></i>CACHED · FREE</span></div>` : ''}
        ${months.length ? `<table class="fit">
          <thead><tr><th style="width:28%">${esc(T('MONTH'))}</th><th style="width:14%">AI</th>
            <th style="width:17%">${esc(T('CACHED'))}</th><th style="width:18%">${esc(T('TOKENS'))}</th><th>${esc(T('COST'))}</th></tr></thead>
          <tbody>${[...months].reverse().map((x) => `<tr title="${esc(monthTip(x))}">
            <td class="mono"><b>${esc(String(x.month))}</b></td>
            <td class="mono" style="color:var(--teal)">${modelAnswered(x)}</td>
            <td class="mono" style="color:var(--brass-dark)">${x.hits}</td>
            <td class="mono">${esc(tokens(monthTokens(x)))}</td>
            <td class="mono">${esc(money(x.cost))}</td>
          </tr>`).join('')}</tbody>
        </table>` : ''}
      </div>
      <div class="panel">
        <div class="ph" title="${esc(EVAL_TIP.card)}">${esc(T('EVALUATION — GOLDEN SET ACCURACY'))} <span class="r">${last ? 'LAST RUN ' + esc((last.started_at || '').slice(0, 10)) : 'NEVER RUN'}</span></div>
        ${last ? `
          <div class="qrow help" title="${esc(EVAL_TIP.top1)}"><span class="qn">TOP-1</span><b style="color:${last.accuracy >= 0.9 ? 'var(--teal)' : 'var(--red)'}">${pct(last.accuracy)}</b>&nbsp;correct clause cited first (target ≥ 90%)</div>
          <div class="qrow help" title="${esc(EVAL_TIP.clauses)}"><span class="qn">CLAUSES</span><b>${Number(last.avg_chunks || 0).toFixed(2)}</b>&nbsp;average per answer (AC-03 target ≤ 5)</div>
          <div class="qrow help" title="${esc(EVAL_TIP.halluc)}"><span class="qn">HALLUC.</span><b style="color:${last.fabricated ? 'var(--red)' : 'var(--teal)'}">${last.fabricated}</b>&nbsp;fabricated citations (target: 0)</div>
          <div class="qrow help" title="${esc(EVAL_TIP.verdict)}"><span class="qn">VERDICT</span><b style="color:${last.accuracy >= 0.9 && !last.fabricated ? 'var(--teal)' : 'var(--red)'}">${last.accuracy >= 0.9 && !last.fabricated ? 'GO' : 'NO-GO'}</b>&nbsp;— the exam is the go/no-go, not opinions</div>`
          : `<div class="empty">${esc(T('No evaluation run yet.'))}</div>`}
        <div class="qrow">${S.me.perms.includes('DASH.EVAL.RUN')
          ? `<button class="btn ghost" id="runEval" style="padding:5px 11px;font-size:11.5px">${esc(T('Run evaluation set'))}</button>`
          : '<span style="color:var(--ink-mute);font-size:11.5px">Running the exam requires DASH.EVAL.RUN</span>'}
          <span id="evalMsg" style="font-family:var(--font-mono);font-size:10px;color:var(--ink-mute);margin-left:10px"></span></div>
      </div>
    </div>

    <div class="two">
      <div class="panel">
        <div class="ph">${esc(T('TOKEN COST PER DEPARTMENT'))} <span class="r">WHO IS ASKING</span></div>
        ${u.byDept.length ? u.byDept.map((r) => `<div class="qrow"><span class="qn">${esc((r.dept || '').slice(0, 8).toUpperCase())}</span>
          <span class="grow">${esc(r.dept)}</span><span>${r.questions} q</span>
          <span style="margin-left:auto;font-family:var(--font-mono)">${money(r.cost)}</span></div>`).join('')
          : `<div class="empty">${esc(T('No questions yet.'))}</div>`}
      </div>
      <div class="panel">
        <div class="ph">${esc(T('SEMANTIC CACHE'))} <span class="r">THRESHOLD ${c.similarityThreshold} · TTL ${c.ttlDays}d</span></div>
        <div class="qrow"><span class="qn">LIVE</span><span class="grow">${c.liveEntries} entries serving answers</span></div>
        <div class="qrow"><span class="qn">DEAD</span><span class="grow">${c.invalidatedEntries} invalidated by publishes / access changes</span></div>
        <div class="qrow"><span class="qn">SAVED</span><span class="grow">≈ ${c.approxTokensAvoided} tokens never sent to a model</span></div>
        <div class="qrow"><span class="qn">INDEX</span><span class="grow">${d.activeIndexClauses} active clauses · ${d.archiveIndexClauses} archived (BR-08)</span></div>
        ${S.me.perms.includes('DASH.CACHE.CLEAR')
          ? `<div class="qrow"><button class="btn ghost" id="clearCache" style="padding:5px 11px;font-size:11.5px">${esc(T('Clear cache'))}</button><span id="cacheMsg" style="font-family:var(--font-mono);font-size:10px;color:var(--ink-mute);margin-left:10px"></span></div>`
          : ''}
      </div>
    </div>

    ${(d.escalations || []).length ? `<div class="panel">
      <div class="ph">${esc(T('CLAUSE ESCALATIONS FROM 👎 FEEDBACK'))} <span class="r">SEARCHERS REPORT · MANAGERS REVIEW</span></div>
      ${d.escalations.map((e) => `<div class="qrow"><span class="qn">${esc((e.created_at || '').slice(5, 10))}</span>
        <span class="grow">${esc(e.target)}</span><span class="accpill" style="margin-left:auto">ESCALATED</span></div>`).join('')}
    </div>` : ''}

    ${queuePanel(jobs)}`);

    if ($('#runEval')) $('#runEval').onclick = async () => {
      $('#evalMsg').textContent = 'RUNNING THE GOLDEN SET…';
      try {
        const out = await api('/eval/run', { method: 'POST', body: {} });
        $('#evalMsg').textContent = `${out.passed}/${out.total} · ${pct(out.accuracy)} · ${out.verdict}`;
        setTimeout(drawAdmin, 1300);
      } catch (e) { $('#evalMsg').textContent = e.message; }
    };
    if ($('#clearCache')) $('#clearCache').onclick = async () => {
      try { const o = await api('/cache/clear', { method: 'POST', body: { reason: 'cleared from dashboard' } });
        $('#cacheMsg').textContent = `${o.invalidated} INVALIDATED`; setTimeout(drawAdmin, 900); }
      catch (e) { $('#cacheMsg').textContent = e.message; }
    };
  } catch (e) { paint(alertHtml(e)); }
}

const queuePanel = (jobs) => `<div class="panel">
  <div class="ph">${esc(T('INDEXING QUEUE'))} <span class="r">INCREMENTAL — CHANGED SECTIONS ONLY</span></div>
  ${jobs.length ? jobs.slice(0, 12).map((j) => `<div class="qrow"><span class="qn">#${j.id}</span>
    <span class="grow">${esc(j.docCode)} ${esc(j.title)} Rev ${esc(j.revision)} —
    ${j.scope === 'DIFF' && j.changedClauses != null ? `diff: ${j.changedClauses} of ${j.totalClauses} clauses re-embedded` : 'full pipeline'}
    ${(j.qualityFlags || []).length ? ` · ${esc(j.qualityFlags.map((f) => f.type + (f.pages ? ` pages ${f.pages.join(',')}` : '')).join('; '))}` : ''}
    ${j.errorCode ? ` · ${esc(j.errorCode)}` : ''}</span>
    <span class="stat ${statClass(j.state === 'NEEDS_REVIEW' ? 'NEEDS_REVIEW' : j.state === 'INDEXED' ? 'INDEXED' : 'PROCESSING')}" style="margin-left:auto">${
      j.state === 'INDEXED' ? '● DONE' : j.state === 'NEEDS_REVIEW' ? '▲ REVIEW' : j.state === 'FAILED' ? '✖ FAILED' : `◐ ${j.progress}%`}</span></div>`).join('')
    : `<div class="empty">${esc(T('No ingestion jobs.'))}</div>`}
</div>`;

/* ============================== AUDIT ============================== */
// Audit category filters are served ORDERED AND LABELLED by /api/audit. This
// file used to keep its own copy, which drifted from the React client's: the
// same ten filters in two different orders, with REVIEW named two ways.

/**
 * Render one audit row's detail. Q&A rows get the mockup's shape —
 * `Q: "<question>" → cited X, Y · N tok · $cost` — so the ASKED CONTENT is the
 * first thing an auditor reads, and a refusal says so plainly.
 */
function auditDetail(r) {
  let j = null;
  try { j = JSON.parse(r.detail_json || 'null'); } catch { j = null; }
  if (!j) return esc((r.detail_json || '').slice(0, 300));

  if (r.category === 'QA' && j.question) {
    const refused = !!j.refused || /REFUS/i.test(r.action);
    const cites = Array.isArray(j.citations) ? j.citations : [];
    const cost = j.cost != null ? ` · ${money(j.cost)}` : '';
    const toks = (j.tokensIn != null && j.tokensOut != null) ? ` · ${j.tokensIn + j.tokensOut} tok` : '';
    const outcome = refused
      ? '<span class="noclause">⊘ NO RELEVANT CLAUSE FOUND — no answer generated</span>'
      : (cites.length
        ? `cited ${esc(cites.join(', '))}${j.cacheHit ? ' <span class="cachedtag">⚡ CACHED</span>' : ''}`
        : 'no citation recorded');
    return `<div class="qasked">Q: “${esc(j.question)}”</div>
            <div class="qmeta">→ ${outcome}${toks}${cost}</div>`;
  }

  if (r.category === 'FEEDBACK' && j.comment) {
    return `<div class="qasked">“${esc(j.comment)}”</div>`;
  }
  const flat = Object.entries(j).map(([k, v]) =>
    `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ');
  return esc(flat.slice(0, 300));
}

/* Either side may be left empty — "everything since Monday" and "everything up
 * to the audit date" are both real questions, and a mandatory pair refuses them.
 * The clear button appears only once a bound is set; an always-present ✕ beside
 * two empty fields reads as an error state.
 *
 * One renderer for both screens: the control has to behave identically on the
 * audit log and the library, and two copies of it would not stay that way. */
function dateRangeHtml({ label, from, to, idFrom, idTo, idClear }) {
  return `<span class="daterange">
    <span class="lbl">${esc(label)}</span>
    <input type="date" id="${idFrom}" aria-label="From date" value="${esc(from || '')}"${to ? ` max="${esc(to)}"` : ''}>
    <span class="sep">→</span>
    <input type="date" id="${idTo}" aria-label="To date" value="${esc(to || '')}"${from ? ` min="${esc(from)}"` : ''}>
    ${from || to ? `<button class="clr" id="${idClear}" title="Clear the date range">✕</button>` : ''}
  </span>`;
}

async function drawAudit(cat = 'ALL', outcome = 'ALL', from = '', to = '') {
  setHead('aud');
  paint('<div class="loading">LOADING AUDIT LOG…</div>');
  try {
    const OUT_ACTIONS = { ALL: null, REFUSED: 'ANSWER_REFUSED,CITATION_ENFORCEMENT_REFUSAL',
      CACHED: 'ANSWER_CACHED', ANSWERED: 'ANSWER_GENERATED' };
    const actionParam = OUT_ACTIONS[outcome] ? `&action=${encodeURIComponent(OUT_ACTIONS[outcome])}` : '';
    const range = (from ? `&from=${encodeURIComponent(from)}` : '')
      + (to ? `&to=${encodeURIComponent(to)}` : '');
    const d = await api(`/audit?category=${encodeURIComponent(cat)}${actionParam}${range}&limit=200`);
    const catOf = (c) => ({ APPROVAL: 'background:var(--teal-soft);color:var(--teal)',
      ACCESS: 'background:var(--brass-soft);color:var(--brass-dark)',
      ADMIN: 'background:var(--red-soft);color:var(--red)' }[c] || '');
    const actionOf = (a) => (/REFUS/i.test(a) ? 'background:var(--red-soft);color:var(--red)' : '');
    // The export carries the SAME range as the screen it was clicked from.
    const exportHref = `/api/audit/export?category=${encodeURIComponent(cat)}${actionParam}${range}`;

    paint(`
    <div class="toolrow">
      <span class="scopebar" style="margin:0"><span class="lbl">CATEGORY</span></span>
      ${(d.categories || []).map((c) => `<span class="chip ${c.key === cat ? 'sel' : ''}" data-c="${esc(c.key)}">${esc(c.label)}</span>`).join('')}
    </div>
    <div class="toolrow">
      <span class="scopebar" style="margin:0"><span class="lbl">Q&amp;A OUTCOME</span></span>
      ${(d.outcomes || []).map((o) => `<span class="chip ${o.key === outcome ? 'sel' : ''}" data-o="${o.key}">${esc(o.label)}</span>`).join('')}
      <div style="flex:1"></div>
      ${dateRangeHtml({ label: 'DATE', from, to, idFrom: 'afrom', idTo: 'ato', idClear: 'aclear' })}
      ${S.me.perms.includes('AUDIT.EXPORT')
        ? `<a class="btn ghost" href="${exportHref}" style="text-decoration:none;display:inline-block"
             title="Exports the CURRENT filter, watermarked with exporter name + timestamp.">Export CSV</a>` : ''}
    </div>
    ${outcome === 'REFUSED' ? `<p class="askhint" style="margin:-6px 0 12px">
      SHOWING EVERY QUESTION THE SYSTEM DECLINED TO ANSWER — BOTH THE PRE-MODEL REFUSAL (NOTHING RETRIEVABLE)
      AND THE CITATION-ENFORCEMENT REFUSAL (BR-01: PROSE WITH NO USABLE CLAUSE IS NEVER PUBLISHED)</p>` : ''}
    <table>
      <thead><tr><th style="width:11%">${esc(T('TIME'))}</th><th style="width:14%">${esc(T('ACTOR'))}</th><th style="width:15%">${esc(T('EVENT'))}</th><th>${esc(T('DETAIL'))}</th><th style="width:9%">${esc(T('REF'))}</th></tr></thead>
      <tbody>${d.rows.map((r) => `<tr>
        <td class="rev">${esc((r.created_at || '').slice(5, 16))}</td>
        <td>${esc(r.actor_name || 'SYSTEM')}<div class="dm">${esc(r.category)}</div></td>
        <td><span class="accpill" style="${actionOf(r.action) || catOf(r.category)}">${esc(r.action)}</span></td>
        <td>${auditDetail(r)}</td><td class="rev">${esc(r.target || '—')}</td></tr>`).join('')
        || `<tr><td colspan="5" class="empty">${esc(T('No entries match this filter.'))}</td></tr>`}</tbody>
    </table>
    <p style="font-family:var(--font-mono);font-size:10px;color:var(--ink-mute);margin-top:12px;">
      ${d.total} OF ${d.grandTotal} ENTRIES MATCH · APPEND-ONLY — NO EDIT, NO DELETE, FOR ANY ROLE INCLUDING
      SUPER ADMIN (THE TABLE ITSELF REFUSES UPDATE/DELETE) · RETENTION PER BANK POLICY (OPEN POINT Q6) ·
      EXPORTS WATERMARKED</p>`);
    $$('.chip[data-c]').forEach((c) => { c.onclick = () => drawAudit(c.dataset.c, outcome, from, to); });
    $$('.chip[data-o]').forEach((c) => { c.onclick = () => drawAudit(cat, c.dataset.o, from, to); });
    $('#afrom').onchange = (e) => drawAudit(cat, outcome, e.target.value, to);
    $('#ato').onchange = (e) => drawAudit(cat, outcome, from, e.target.value);
    if ($('#aclear')) $('#aclear').onclick = () => drawAudit(cat, outcome, '', '');
  } catch (e) { paint(alertHtml(e)); }
}

/* ============================== SETTINGS ============================== */
async function drawSettings() {
  setHead('set');
  // A pane is open: render its table instead of the card grid.
  if (S.setPane) return drawSettingsPane(S.setPane);
  paint('<div class="loading">LOADING SETTINGS…</div>');
  try {
    const s = await api('/settings');
    /**
     * A settings card. `pane` makes it manageable: the whole card becomes
     * clickable and grows a ⚙ Manage control that opens the detail table.
     * Cards without a pane are read-only summaries and stay inert, so the
     * affordance means something.
     */
    const card = (title, tip, desc, tags, pane) => `
      <div class="rule${pane ? ' manageable' : ''}"${pane ? ` data-pane="${pane}" tabindex="0" role="button"` : ''}>
        <div class="rh"><div>
          <div class="rt" title="${esc(tip)}">${esc(title)}</div>
          <div class="rd">${desc}</div></div>
          ${pane ? `<button class="managebtn" tabindex="-1">${esc(T('⚙ Manage'))} <span class="ar">→</span></button>` : ''}
        </div>
        <div class="rb">${tags}</div></div>`;
    paint(`
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;max-width:1000px;">
      ${card('Users & Roles',
        'Like an ID card + job title deciding which keys you carry. Change takes effect on the person’s next request. Rule: least privilege.',
        'Add and edit users, assign the 5 roles (a user may hold several — menus are the union), '
        + 'set departments and branch, reset passwords. Role→permission-key mapping is read from the DB '
        + 'on every request, so a change takes effect immediately. Every edit is audit-logged.',
        `<span class="tagx usr">${s.users.length} users</span><span class="tagx">${s.roles.length} roles · ${s.permissionKeys.length} permission keys</span>`, 'users')}
      ${card('Branches & Departments',
        'The org chart on the wall — one list feeding document ownership, scope chips, and manager scoping. Rename once, everywhere follows.',
        'The source for access rules, scope chips, and Doc Manager / Approval Manager scoping.',
        s.departments.map((d) => `<span class="tagx">${esc(d.name)}</span>`).join(''), 'departments')}
      ${card('Document Types & Code Scheme',
        'Colored folders in a paper archive — the color carries rules. A type that forces approval does so for all FUTURE revisions; live documents untouched.',
        'Controls the doc_code prefix and which types FORCE the approval gate regardless of uploader choice.',
        s.docTypes.map((t) => `<span class="tagx ${t.forces_approval ? 'role' : ''}">${esc(t.prefix)}${t.forces_approval ? ' — approval always required' : ''}</span>`).join(''), 'doctypes')}
      ${card('LLM & Embedding',
        'Which expert the bank employs and where they sit. Swapping the EMBEDDING model rebuilds the whole card catalog: every clause re-embedded + golden exam re-taken.',
        'Model and endpoint within the approved network boundary (open point Q1). Changing the embedding model schedules re-evaluation.',
        `<span class="tagx usr">Answer model: ${esc(s.llm.provider)} · ${esc(s.llm.model)}</span>
         <span class="tagx usr">Effort: ${esc(s.llm.effort)}</span>
         <span class="tagx usr">Refusal fallbacks: ${s.llm.fallbacks ? 'on' : 'off'}</span>
         <span class="tagx">$${s.llm.priceIn} in / $${s.llm.priceOut} out per Mtok</span>`, 'llm')}
      ${card('Cache & Retention',
        'Front-desk FAQ sheet (cache, rewritten every 30d as a staleness safety net) + record-keeping law (retention). Permission-scoping of cache is a built-in seatbelt — not configurable off.',
        esc(s.cache.note),
        `<span class="tagx">Cache TTL ${s.cache.ttlDays}d</span>
         <span class="tagx">Similarity ≥ ${s.cache.similarity}</span>
         <span class="tagx usr">Permission-scoped: always</span>`)}
      ${card('Retrieval & Refusal',
        'How wide each narrowing step is, and how sure the system must be before it answers at all. The refusal threshold is tuned on the golden set.',
        'LV1/LV2/LV3 widths, the hybrid blend, and the score below which the system says "no relevant clause" instead of guessing.',
        `<span class="tagx">LV1 → ${s.retrieval.lv1TopDocs} docs</span><span class="tagx">LV2 → ${s.retrieval.lv2TopChapters} chapters</span>
         <span class="tagx">≤ ${s.retrieval.finalChunks} clauses to the model</span>
         <span class="tagx usr">vector ${s.retrieval.vectorWeight} / BM25 ${s.retrieval.bm25Weight}</span>
         <span class="tagx role">refuse below ${s.retrieval.refusalThreshold}</span>`)}
    </div>

    <div class="panel" style="margin-top:16px;max-width:1000px">
      <div class="ph">${esc(T('ROLES → PERMISSION KEYS'))} <span class="r">THE BACKEND CHECKS THESE ON EVERY REQUEST</span></div>
      ${s.roles.map((r) => `<div class="qrow"><span class="qn">${esc(r.key.slice(0, 8))}</span>
        <span class="grow"><b>${esc(r.name)}</b> — ${r.permCount} keys<br>
        <span style="font-family:var(--font-mono);font-size:10px;color:var(--ink-mute)">${esc(r.perms.join(' · '))}</span></span></div>`).join('')}
    </div>
    <p style="font-family:var(--font-mono);font-size:10px;color:var(--ink-mute);margin-top:14px;">
      SUPER ADMIN ONLY · EVERY CHANGE HERE IS WRITTEN TO ADMIN ACTIONS IN AUDIT LOGS — NO EXEMPTIONS</p>`);

    // Open a pane by clicking anywhere on a manageable card, or by keyboard.
    $$('.rule.manageable').forEach((el) => {
      const open = () => { S.setPane = el.dataset.pane; drawSettings(); };
      el.onclick = open;
      el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
    });
  } catch (e) { paint(alertHtml(e)); }
}

/* ---------------------------------------------------------------- settings panes
 * The detail table behind one card. Rendered as a sub-screen of Settings with a
 * back bar, not a modal: these tables are wide (19 departments, 26 permission
 * keys) and a dialog would force horizontal scrolling for no reason.
 */
const SET_PANES = {
  users: ['Users & Roles', 'Who holds which role, in which department, and what they have actually done. '
    + 'A user may hold several roles — their menus are the union. Every change here is audit-logged.'],
  departments: ['Branches & Departments', 'One list feeding document ownership, the Ask-screen scope chips, '
    + 'and Doc Manager / Approval Manager scoping. Rename once and every reference follows.'],
  doctypes: ['Document Types & Code Scheme', 'The doc_code prefix and which types FORCE the approval gate '
    + 'regardless of what the uploader chose. Forcing applies to future revisions; live documents are untouched.'],
  llm: ['LLM & Embedding', 'Model, endpoint and the widths around them. Changing the EMBEDDING model '
    + 're-embeds every clause and schedules a golden-set re-run — it is not a like-for-like swap.'],
};

/* ---------------------------------------------------------------- form modal
 * One dialog for every administration form.
 *
 * The important behaviour is the error path. Every guard in src/admin.js
 * refuses with a sentence explaining WHY ("this would leave the system with no
 * active Super Admin — assign the role to somebody else first"). Those
 * sentences are the most useful thing the screen can show, so they are rendered
 * inside the form next to the fields, and the form stays open with the user's
 * input intact. An alert() would throw the input away and lose the reason.
 */
const FIELD = {
  text: (f) => `<input id="f_${f.k}" type="text" value="${esc(f.v ?? '')}" ${f.attrs || ''}>`,
  email: (f) => `<input id="f_${f.k}" type="email" value="${esc(f.v ?? '')}" ${f.attrs || ''}>`,
  // Never pre-filled and never echoed back by the API.
  password: (f) => `<input id="f_${f.k}" type="password" value="" autocomplete="new-password" ${f.attrs || ''}>`,
  select: (f) => `<select id="f_${f.k}">${f.options.map((o) =>
    `<option value="${esc(o.value)}"${String(o.value) === String(f.v ?? '') ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`,
  toggle: (f) => `<label class="edtog"><input id="f_${f.k}" type="checkbox"${f.v ? ' checked' : ''}> <span>${esc(f.on || 'enabled')}</span></label>`,
  // Exactly one of the options. Same markup as `checks`, so the two read alike.
  radio: (f) => `<div class="edchecks" id="f_${f.k}">${f.options.map((o) => `
    <label class="edcheck${o.disabled ? ' off' : ''}" title="${esc(o.hint || '')}">
      <input type="radio" name="f_${f.k}" value="${esc(o.value)}"${f.v === o.value ? ' checked' : ''}${o.disabled ? ' disabled' : ''}>
      <span>${esc(o.label)}</span></label>`).join('')}</div>`,
  checks: (f) => `<div class="edchecks" id="f_${f.k}">${f.options.map((o) => `
    <label class="edcheck${o.disabled ? ' off' : ''}" title="${esc(o.hint || '')}">
      <input type="checkbox" value="${esc(o.value)}"${f.v?.includes(o.value) ? ' checked' : ''}${o.disabled ? ' disabled' : ''}>
      <span>${esc(o.label)}</span></label>`).join('')}</div>`,
  // Department list with a per-row "may manage" box — the two are one decision.
  /* ONE department, typed rather than hunted for. The checkbox wall this
   * replaces was nineteen departments long, every one of them scrolled past on
   * the way to creating a single teller. Membership and "manage" stay one
   * control: a manager who is not a member is a state the access model cannot
   * express.
   *
   * The selection lives in the container's dataset rather than a variable, so
   * readField can recover it without this renderer keeping state of its own. */
  deptone: (f) => {
    const cur = f.v || null;
    const chosen = cur ? f.options.find((o) => String(o.value) === String(cur.deptId)) : null;
    return `<div class="deptpick" id="f_${f.k}" data-dept="${chosen ? esc(String(chosen.value)) : ''}"
      data-managed="${cur && cur.managed ? '1' : ''}">
      <input type="text" class="deptsearch" role="combobox" aria-expanded="false" autocomplete="off"
        placeholder="${chosen ? esc(chosen.label) : 'Type to find a department…'}">
      <div class="deptopts" hidden>${f.options.map((o) =>
    `<button type="button" class="deptopt" data-v="${esc(String(o.value))}">${esc(o.label)}</button>`).join('')}
        <div class="deptnone" hidden>No department matches that.</div>
      </div>
      <div class="deptchosen"${chosen ? '' : ' hidden'}>
        <span class="pickd">${chosen ? esc(chosen.label) : ''}</span>
        <label class="mgr"><input type="checkbox" class="mgbox"${cur && cur.managed ? ' checked' : ''}> manage</label>
        <button type="button" class="clr" title="Clear">✕</button>
      </div>
    </div>`;
  },
  depts: (f) => `<div class="edchecks wide" id="f_${f.k}">${f.options.map((o) => {
    const cur = (f.v || []).find((x) => String(x.deptId) === String(o.value));
    return `<label class="edcheck dept">
      <input type="checkbox" data-dept="${esc(o.value)}"${cur ? ' checked' : ''}>
      <span>${esc(o.label)}</span>
      <span class="mgr"><input type="checkbox" data-manage="${esc(o.value)}"${cur?.managed ? ' checked' : ''}> manage</span>
    </label>`;
  }).join('')}</div>`,
};

function readField(f) {
  const el = document.getElementById(`f_${f.k}`);
  if (!el) return undefined;
  if (f.type === 'toggle') return el.checked;
  if (f.type === 'checks') return [...el.querySelectorAll('input:checked')].map((i) => i.value);
  if (f.type === 'radio') return el.querySelector('input:checked')?.value ?? null;
  if (f.type === 'deptone') {
    const id = el.dataset.dept;
    return id ? { deptId: Number(id), managed: el.dataset.managed === '1' } : null;
  }
  if (f.type === 'depts') {
    return [...el.querySelectorAll('input[data-dept]:checked')].map((i) => ({
      deptId: Number(i.dataset.dept),
      managed: !!el.querySelector(`input[data-manage="${i.dataset.dept}"]`)?.checked,
    }));
  }
  if (f.type === 'select') return el.value === '' ? null : el.value;
  return el.value;
}

/**
 * @param {object} spec {title, note, fields:[{k,label,type,v,hint,options}],
 *                       submit, danger, onSave: async(values) => void}
 */
/* Wiring for every deptone field in an open dialog: filter as you type, click to
 * choose, click away to close. Called once after the form is painted. */
function wireDeptPickers(root = document) {
  $$('.deptpick', root).forEach((box) => {
    const search = $('.deptsearch', box);
    const list = $('.deptopts', box);
    const none = $('.deptnone', box);
    const chosen = $('.deptchosen', box);
    const label = $('.pickd', box);
    const mg = $('.mgbox', box);

    /* The list is position:fixed, so it must be told where the field is. Fixed
     * because .edbody scrolls and would otherwise clip it — which is what cut
     * this list off at the dialog footer. Flips above the field when there is
     * not room below, so a field near the bottom of a dialog still shows its
     * options rather than two of them. */
    const place = () => {
      const r = search.getBoundingClientRect();
      const below = window.innerHeight - r.bottom;
      const need = Math.min(214, list.scrollHeight + 10);
      list.style.left = `${r.left}px`;
      list.style.width = `${r.width}px`;
      if (below < need && r.top > below) {
        list.style.top = 'auto';
        list.style.bottom = `${window.innerHeight - r.top + 4}px`;
      } else {
        list.style.bottom = 'auto';
        list.style.top = `${r.bottom + 4}px`;
      }
    };
    const show = (on) => {
      list.hidden = !on;
      search.setAttribute('aria-expanded', String(!!on));
      if (on) place();
    };
    const filter = () => {
      const q = search.value.trim().toLowerCase();
      let hits = 0;
      $$('.deptopt', box).forEach((b) => {
        const match = !q || b.textContent.toLowerCase().includes(q);
        b.hidden = !match;
        if (match) hits++;
      });
      none.hidden = hits > 0;
    };

    search.onfocus = () => { filter(); show(true); };
    search.oninput = () => { filter(); show(true); };
    $$('.deptopt', box).forEach((b) => {
      b.onclick = () => {
        box.dataset.dept = b.dataset.v;
        label.textContent = b.textContent;
        chosen.hidden = false;
        search.value = '';
        search.placeholder = b.textContent;
        show(false);
      };
    });
    if (mg) mg.onchange = () => { box.dataset.managed = mg.checked ? '1' : ''; };
    $('.clr', box).onclick = () => {
      box.dataset.dept = '';
      box.dataset.managed = '';
      if (mg) mg.checked = false;
      chosen.hidden = true;
      search.value = '';
      search.placeholder = 'Type to find a department…';
    };
    // Fixed coordinates go stale the moment anything moves underneath them.
    const reflow = () => { if (!list.hidden) place(); };
    window.addEventListener('resize', reflow);
    document.addEventListener('scroll', reflow, true);
    // A click elsewhere closes the list, or it sits over the fields below it.
    document.addEventListener('mousedown', (e) => {
      if (!box.contains(e.target)) show(false);
    });
  });
}

function editForm(spec) {
  let el = document.querySelector('#ed');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ed';
    el.className = 'ed';
    document.body.appendChild(el);
  }
  el.innerHTML = `<div class="edbox" role="dialog" aria-modal="true" aria-labelledby="edt">
    <div class="edhead"><span class="t" id="edt">${esc(spec.title)}</span>
      <button class="x" id="edX" title="Cancel (Esc)">✕</button></div>
    ${spec.note ? `<div class="ednote${spec.danger ? ' danger' : ''}">${spec.note}</div>` : ''}
    <div class="edbody">
      <div class="ederr" id="edErr" hidden></div>
      ${spec.fields.map((f) => `<div class="edrow">
        <label for="f_${f.k}">${esc(f.label)}</label>
        <div class="edin">${FIELD[f.type](f)}
          ${f.hint ? `<div class="edhint">${f.hint}</div>` : ''}</div>
      </div>`).join('')}
    </div>
    <div class="edfoot">
      <button class="btn ghost" id="edCancel">${esc(T('Cancel'))}</button>
      <button class="btn${spec.danger ? ' danger' : ''}" id="edSave">${esc(T(spec.submit || 'Save'))}</button>
    </div>
  </div>`;
  el.classList.add('open');
  const close = () => { el.classList.remove('open'); el.innerHTML = ''; };
  el.onclick = (e) => { if (e.target === el) close(); };
  $('#edX').onclick = close;
  $('#edCancel').onclick = close;
  // Any searchable department picker in this dialog needs its handlers.
  wireDeptPickers(el);
  document.getElementById(`f_${spec.fields[0]?.k}`)?.focus();

  const save = async () => {
    const btn = $('#edSave');
    const err = $('#edErr');
    err.hidden = true;
    btn.disabled = true;
    const values = {};
    for (const f of spec.fields) values[f.k] = readField(f);
    try {
      await spec.onSave(values);
      close();
    } catch (e) {
      // The guard's sentence IS the useful content. Keep the form and the input.
      err.textContent = e.message;
      err.hidden = false;
      btn.disabled = false;
      err.scrollIntoView({ block: 'nearest' });
    }
  };
  $('#edSave').onclick = save;
  el.onkeydown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') {
      e.preventDefault(); save();
    }
  };
}

/** A confirm dialog that states the consequence, not just "are you sure". */
function confirmAction({ title, note, submit, onSave }) {
  editForm({ title, note, danger: true, submit, fields: [], onSave });
}

async function drawSettingsPane(pane) {
  const [title, blurb] = SET_PANES[pane] || ['Settings', ''];
  paint(`<div class="backbar"><button class="btn ghost" id="setBack">${esc(T('← Back to Settings'))}</button>
    <span class="backnote">${esc(title.toUpperCase())}</span></div>
    <div class="loading">LOADING ${esc(title.toUpperCase())}…</div>`);
  $('#setBack').onclick = () => { S.setPane = null; drawSettings(); };

  // The two editable panes read from /admin/*, which carries the aggregates AND
  // the option lists the forms need (roles, departments, branches, permission
  // keys) in one round trip. The read-only panes keep using /settings/:pane.
  const SOURCE = { users: '/admin/users', departments: '/admin/departments' };
  let d;
  try {
    d = await api(SOURCE[pane] || `/settings/${pane}`);
    // Branches and the kind list live on their own route; the departments pane
    // shows both tables, so it needs them together.
    if (pane === 'departments') Object.assign(d, await api('/admin/branches'));
  } catch (e) {
    paint(`<div class="backbar"><button class="btn ghost" id="setBack2">${esc(T('← Back to Settings'))}</button></div>${alertHtml(e)}`);
    $('#setBack2').onclick = () => { S.setPane = null; drawSettings(); };
    return;
  }

  const count = pane === 'llm' ? `${d.groups.reduce((n, g) => n + g.rows.length, 0)} SETTINGS`
    : pane === 'users' ? `${d.users.length} USERS · ${d.roles.length} ROLES`
      : pane === 'departments' ? `${d.branches.length} BRANCHES · ${d.departments.length} DEPARTMENTS`
        : `${d.rows.length} ROWS`;

  const head = `
    <div class="backbar">
      <button class="btn ghost" id="setBack">${esc(T('← Back to Settings'))}</button>
      <span class="backnote">${esc(title.toUpperCase())} · ${esc(count)}</span>
    </div>
    <div class="dochead" style="max-width:1240px">
      <div><h3>${esc(title)}</h3><div class="dm2">${esc(blurb)}</div></div>
    </div>`;

  let body = '';
  // Set by an editable pane to wire its buttons after paint().
  let after = null;

  if (pane === 'users') {
    /* The server's ranked labels, with role_keys as the FALLBACK. A browser
     * holding a newer bundle than the server it is talking to finds roleLabels
     * absent, and printing "none" for every user — as this did — is a false
     * statement about who can do what, on the one screen where that matters
     * most. "none" is now reachable only when the person really holds no role. */
    const roleLabelsOf = (u) => (u.roleLabels && u.roleLabels.length
      ? u.roleLabels
      : (u.role_keys || '').split(',').filter(Boolean).map((k) => k.replace(/_/g, ' ')));
    const roleOpts = d.roles.map((r) => ({
      value: r.key, label: `${r.name} (${r.permCount} keys)`,
      hint: r.immutable ? 'Permission set is locked' : '',
    }));
    // Each department option names the BRANCH it sits under. There is no branch
    // field on a person — BRANCH > DEPARTMENT > EMPLOYEE means picking the
    // department IS picking the branch, so it has to be visible while choosing.
    const deptOpts = d.departments.filter((x) => x.active !== 0)
      .map((x) => ({ value: x.id,
        label: `${x.code} — ${x.name}${x.branch_code ? `  ·  ${x.branch_code} ${x.branch_name}` : '  ·  no branch'}` }));

    body = `
    <div class="panel" style="max-width:1240px">
      <div class="ph">${esc(T('USERS'))} <span class="r">A USER MAY HOLD SEVERAL ROLES — MENUS ARE THE UNION
        <button class="addbtn" id="addUser">${esc(T('+ Add user'))}</button></span></div>
      <table>
        <thead><tr>
          <th style="width:15%">${esc(T('USER'))}</th><th style="width:8%">${esc(T('LOGIN'))}</th><th style="width:20%">${esc(T('ROLES'))}</th>
          <th style="width:16%">${esc(T('DEPARTMENT · BRANCH'))}</th>
          <th style="width:6%">${esc(T('ASKED'))}</th><th style="width:11%">${esc(T('LAST LOGIN'))}</th>
          <th style="width:6%">${esc(T('STATE'))}</th><th style="width:13%">${esc(T('MANAGE'))}</th>
        </tr></thead>
        <tbody>${d.users.map((u) => `<tr${u.active ? '' : ' class="dim"'}>
          <td><b>${esc(u.full_name)}</b><br><span class="mono" style="font-size:10px;color:var(--ink-mute)">${esc(u.email || '')}</span></td>
          <td class="mono">${esc(u.username)}</td>
          <td class="roleset" title="${roleLabelsOf(u).length > 1
    ? esc(`Holds ${roleLabelsOf(u).length} roles: ${roleLabelsOf(u).join(', ')}`) : ''}">${roleLabelsOf(u).length
    ? `<span class="tagx role">◆ ${esc(roleLabelsOf(u)[0])}${roleLabelsOf(u).length > 1 ? ` +${roleLabelsOf(u).length - 1}` : ''}</span>`
    : `<span class="mono" style="color:var(--ink-mute)">${esc(T('none'))}</span>`}</td>
          <td class="deptcell" title="* = may manage that department. The branch comes from the department — it is never set on a person.">
            <span class="mono d">${esc(u.dept_codes || '—')}</span>
            <span class="mono b">${u.branch_code ? `${esc(u.branch_code)} ${esc(u.branch_name)}` : 'no department'}</span>
          </td>
          <td class="mono">${u.questions}</td>
          <td class="mono" style="font-size:10px">${esc((u.last_login || 'never').slice(0, 10))}</td>
          <td>${u.active ? '<span class="tagx">active</span>' : '<span class="tagx role">disabled</span>'}</td>
          <td class="acts">
            <button data-eu="${u.id}">${esc(T('Edit'))}</button>
            <button data-er="${u.id}">${esc(T('Roles'))}</button>
            <button data-ed="${u.id}">${esc(T('Depts'))}</button>
            <button data-ep="${u.id}">${esc(T('Password'))}</button>
            <button data-ea="${u.id}" class="${u.active ? 'warn' : ''}">${u.active ? 'Disable' : 'Enable'}</button>
          </td>
        </tr>`).join('')}</tbody>
      </table>
    </div>
    <div class="panel" style="max-width:1240px">
      <div class="ph">${esc(T('ROLES → PERMISSION KEYS'))}
        <span class="r">READ FROM THE DATABASE ON EVERY REQUEST — A CHANGE TAKES EFFECT IMMEDIATELY</span></div>
      <table>
        <thead><tr><th style="width:16%">${esc(T('ROLE'))}</th><th style="width:6%">${esc(T('KEYS'))}</th>
          <th style="width:7%">${esc(T('MEMBERS'))}</th><th>${esc(T('PERMISSION KEYS'))}</th><th style="width:11%">${esc(T('MANAGE'))}</th></tr></thead>
        <tbody>${d.roles.map((r) => {
    const drift = r.perms.length !== r.defaultPerms.length
      || r.perms.some((k) => !r.defaultPerms.includes(k));
    return `<tr>
          <td><b>${esc(r.name)}</b><br><span class="mono" style="font-size:9px;color:var(--ink-mute)">${esc(r.key)}</span>
            ${drift ? '<br><span class="tagx role" title="Differs from the set this role ships with">changed from default</span>' : ''}</td>
          <td class="mono">${r.permCount}</td>
          <td class="mono">${r.members}</td>
          <td>${r.perms.map((k) => `<span class="accpill">${esc(k)}</span>`).join(' ')}</td>
          <td class="acts">${r.immutable
    ? '<span class="tagx" title="Removing an administrative key from Super Admin would leave the system unadministrable with no way back through the UI">🔒 locked</span>'
    : `<button data-erp="${esc(r.key)}">${esc(T('Permissions'))}</button>`}</td>
        </tr>`;
  }).join('')}</tbody>
      </table>
    </div>`;

    after = () => {
      const byId = (id) => d.users.find((u) => u.id === Number(id));
      const refresh = () => drawSettingsPane('users');

      $('#addUser').onclick = () => editForm({
        title: 'Add user',
        note: 'The account is created active. A user with no role can sign in and see nothing, so at least one is required.',
        submit: 'Create user',
        fields: [
          { k: 'username', label: 'Username', type: 'text', hint: '3–32 chars, lowercase, starts with a letter' },
          { k: 'fullName', label: 'Full name', type: 'text' },
          { k: 'email', label: 'Email', type: 'email', hint: 'Optional, must be unique' },
          { k: 'password', label: 'Password', type: 'password',
            hint: `At least ${d.passwordPolicy.minLength} characters, with a letter and a digit` },
          { k: 'role', label: 'Role', type: 'radio', v: 'STAFF', options: roleOpts },
          { k: 'department', label: 'Department', type: 'deptone', v: null, options: deptOpts,
            hint: 'The department decides which branch they are in — there is no separate branch to pick. '
              + 'Tick <b>manage</b> to make them a Doc / Approval Manager for that department.' },
        ],
        onSave: async (v) => {
          /* The form collects ONE role and ONE department; the API takes a list
           * of each. Mapped here rather than posting the form object as-is —
           * `department` is not `departments`, and the difference is a user
           * created with no department at all. */
          await api('/admin/users', { method: 'POST', body: {
            ...v,
            roles: v.role ? [v.role] : [],
            departments: v.department ? [v.department] : [],
          } });
          toast('User created', `${v.username} — ${String(v.role || '').replace(/_/g, ' ')}`);
          refresh();
        },
      });

      $$('button[data-eu]').forEach((b) => { b.onclick = () => {
        const u = byId(b.dataset.eu);
        editForm({
          title: `Edit ${u.full_name}`,
          note: `Login <b>${esc(u.username)}</b> cannot be changed — it appears in every audit row `
            + `already written. Branch is <b>${u.branch_code ? esc(`${u.branch_code} ${u.branch_name}`) : 'not set'}</b>, `
            + 'derived from their department — change it with <b>Depts</b>.',
          fields: [
            { k: 'fullName', label: 'Full name', type: 'text', v: u.full_name },
            { k: 'email', label: 'Email', type: 'email', v: u.email || '' },
          ],
          onSave: async (v) => {
            await api(`/admin/users/${u.id}`, { method: 'PUT', body: v });
            toast('User updated', u.full_name);
            refresh();
          },
        });
      }; });

      $$('button[data-er]').forEach((b) => { b.onclick = () => {
        const u = byId(b.dataset.er);
        const held = (u.role_keys || '').split(',').filter(Boolean);
        editForm({
          title: `Role — ${u.full_name}`,
          note: held.length > 1
            ? `This person currently holds <b>${held.length} roles</b> (${esc(held.join(', ').replace(/_/g, ' '))}). `
              + 'Saving here leaves them with the <b>one</b> selected below. '
              + 'Takes effect on their next request.'
            : 'One role per person. It decides their menu and their permission keys, '
              + 'and takes effect on their next request.',
          fields: [{ k: 'role', label: 'Role', type: 'radio', v: held[0] || null, options: roleOpts }],
          onSave: async (v) => {
            // The API takes a list; the UI now only ever offers one of them.
            await api(`/admin/users/${u.id}/roles`, { method: 'PUT', body: { roles: v.role ? [v.role] : [] } });
            toast('Role updated', `${u.full_name} — ${String(v.role || '').replace(/_/g, ' ')}`);
            refresh();
          },
        });
      }; });

      $$('button[data-ed]').forEach((b) => { b.onclick = () => {
        const u = byId(b.dataset.ed);
        const cur = (u.dept_codes || '').split(' ').filter(Boolean).map((c) => {
          const managed = c.endsWith('*');
          const code = managed ? c.slice(0, -1) : c;
          const dep = d.departments.find((x) => x.code === code);
          return dep ? { deptId: dep.id, managed } : null;
        }).filter(Boolean);
        editForm({
          title: `Departments — ${u.full_name}`,
          note: 'Departments decide which documents they can reach (BR-04) and, with <b>manage</b>, '
            + 'which they may revise or approve.',
          fields: [{ k: 'departments', label: 'Departments', type: 'depts', v: cur, options: deptOpts }],
          onSave: async (v) => {
            await api(`/admin/users/${u.id}/departments`, { method: 'PUT', body: { departments: v.departments } });
            toast('Departments updated', u.full_name);
            refresh();
          },
        });
      }; });

      $$('button[data-ep]').forEach((b) => { b.onclick = () => {
        const u = byId(b.dataset.ep);
        editForm({
          title: `Reset password — ${u.full_name}`,
          note: 'The password is hashed with scrypt and a fresh salt. It is never stored in plain text, '
            + 'never returned by the API, and never written to the audit log — only the fact of the reset is.',
          submit: 'Reset password',
          fields: [{ k: 'password', label: 'New password', type: 'password',
            hint: `At least ${d.passwordPolicy.minLength} characters, with a letter and a digit` }],
          onSave: async (v) => {
            await api(`/admin/users/${u.id}/password`, { method: 'POST', body: { password: v.password } });
            toast('Password reset', u.full_name);
            refresh();
          },
        });
      }; });

      $$('button[data-ea]').forEach((b) => { b.onclick = () => {
        const u = byId(b.dataset.ea);
        const off = !!u.active;
        confirmAction({
          title: `${off ? 'Disable' : 'Enable'} ${u.full_name}`,
          note: off
            ? 'They will not be able to sign in. Their history, questions and audit rows are kept — '
              + 'accounts are never deleted, because the audit trail references them permanently (BR-05).'
            : 'They will be able to sign in again with their existing password.',
          submit: off ? 'Disable account' : 'Enable account',
          onSave: async () => {
            await api(`/admin/users/${u.id}`, { method: 'PUT', body: { active: !off } });
            toast(off ? 'Account disabled' : 'Account enabled', u.full_name);
            refresh();
          },
        });
      }; });

      $$('button[data-erp]').forEach((b) => { b.onclick = () => {
        const r = d.roles.find((x) => x.key === b.dataset.erp);
        editForm({
          title: `Permission keys — ${r.name}`,
          note: `<b>${r.members}</b> user(s) hold this role. The backend reads these keys from the database on `
            + 'every request, so a change takes effect immediately — including for anyone signed in now.',
          submit: 'Save permission keys',
          fields: [{ k: 'perms', label: 'Permission keys', type: 'checks', v: r.perms,
            options: d.permissionKeys.map((k) => ({ value: k, label: k })) }],
          onSave: async (v) => {
            await api(`/admin/roles/${r.key}/permissions`, { method: 'PUT', body: { perms: v.perms } });
            toast('Role updated', `${r.name} — ${v.perms.length} keys`);
            refresh();
          },
        });
      }; });
    };
  }

  if (pane === 'departments') {
    const deps = d.departments;
    const brs = d.branches;
    const unmanaged = deps.filter((r) => !r.managers).length;
    const unparented = deps.filter((r) => !r.branch_id).length;
    // The department table reads as the org chart: a branch header, then its units.
    const byBranch = [];
    for (const r of deps) {
      const key = r.branch_id || 'none';
      const label = r.branch_id ? `${r.branch_code} ${r.branch_name}`
        : 'NO BRANCH — these predate the org tree and need one assigned';
      const g = byBranch.find((x) => x.key === key);
      if (g) g.rows.push(r); else byBranch.push({ key, label, rows: [r] });
    }

    body = `
    <div class="panel" style="max-width:1240px">
      <div class="ph">${esc(T('BRANCHES'))} <span class="r">${brs.length} TOTAL · THE TOP OF THE ORG CHART
        <button class="addbtn" id="addBranch">${esc(T('+ Add branch'))}</button></span></div>
      <table>
        <thead><tr>
          <th style="width:9%">${esc(T('CODE'))}</th><th style="width:27%">${esc(T('NAME'))}</th><th style="width:13%">${esc(T('KIND'))}</th>
          <th style="width:10%">${esc(T('DEPARTMENTS'))}</th>
          <th style="width:10%">${esc(T('STAFF'))}</th><th style="width:9%">${esc(T('STATE'))}</th><th>${esc(T('MANAGE'))}</th>
        </tr></thead>
        <tbody>${brs.map((b) => `<tr${b.active ? '' : ' class="dim"'}>
          <td class="mono"><b>${esc(b.code)}</b></td>
          <td>${esc(b.name)}</td>
          <td class="mono" style="font-size:10px">${esc(b.kind.replace(/_/g, ' '))}</td>
          <td class="mono">${b.departments
    ? `${b.active_departments}${b.departments !== b.active_departments ? ` <span style="color:var(--ink-mute)">of ${b.departments}</span>` : ''}`
    : `<span class="tagx role" title="A branch with no departments can hold no staff">${esc(T('none'))}</span>`}</td>
          <td class="mono" title="Counted through this branch&#39;s departments">${b.active_members}${b.members !== b.active_members ? ` <span style="color:var(--ink-mute)">of ${b.members}</span>` : ''}</td>
          <td>${b.active ? '<span class="tagx">active</span>' : '<span class="tagx role">closed</span>'}</td>
          <td class="acts"><button data-eb="${b.id}">${esc(T('Edit'))}</button>
            <button data-xb="${b.id}" class="warn">${esc(T('Delete'))}</button></td>
        </tr>`).join('')}</tbody>
      </table>
    </div>

    <div class="panel" style="max-width:1240px">
      <div class="ph">${esc(T('DEPARTMENTS'))} <span class="r">${deps.length} TOTAL · ${unmanaged} WITH NO MANAGER${
    unparented ? ` · ${unparented} WITH NO BRANCH` : ''}
        <button class="addbtn" id="addDept">${esc(T('+ Add department'))}</button></span></div>
      <table>
        <thead><tr>
          <th style="width:7%">${esc(T('CODE'))}</th><th style="width:18%">${esc(T('NAME'))}</th><th style="width:8%">${esc(T('DOCS'))}</th>
          <th style="width:8%">${esc(T('ACTIVE'))}</th><th style="width:7%">${esc(T('MEMBERS'))}</th>
          <th style="width:21%">${esc(T('MANAGERS'))}</th><th style="width:14%">${esc(T('ACCESS RULE'))}</th><th>${esc(T('MANAGE'))}</th>
        </tr></thead>
        <tbody>${byBranch.map((g) => `
          <tr class="grouprow"><td colspan="8" class="mono" data-branchgroup="${esc(String(g.key))}">
            🏛 ${esc(g.label)} — ${g.rows.length} department${g.rows.length === 1 ? '' : 's'}</td></tr>
          ${g.rows.map((r) => `<tr${r.active === 0 ? ' class="dim"' : ''}>
            <td class="mono" style="padding-left:22px"><b>${esc(r.code)}</b></td>
            <td>${esc(r.name)}</td>
            <td class="mono">${r.documents}</td>
            <td class="mono">${r.active_revisions}</td>
            <td class="mono">${r.members}</td>
            <td>${r.managers ? esc(r.managers) : '<span class="tagx role">none assigned</span>'}</td>
            <td class="mono" style="font-size:10px">${r.granted_by_rule
    ? `${r.granted_by_rule} doc${r.granted_by_rule === 1 ? '' : 's'} scoped`
    : '<span style="color:var(--ink-mute)">not used</span>'}</td>
            <td class="acts"><button data-edp="${r.id}">${esc(T('Edit'))}</button>
              <button data-xdp="${r.id}" class="warn">${esc(T('Delete'))}</button></td>
          </tr>`).join('')}`).join('')}</tbody>
      </table>
    </div>
    <p class="mono" style="font-size:10px;color:var(--ink-mute);max-width:1240px">
      THE ORG CHART IS A TREE: BRANCH → DEPARTMENT → EMPLOYEE. A DEPARTMENT SITS UNDER ONE BRANCH, AND A
      PERSON&rsquo;S BRANCH FOLLOWS THEIR DEPARTMENT — IT IS NOT SET ON THEM, SO IT CANNOT CONTRADICT ITSELF.
      DEPARTMENTS STILL OWN DOCUMENTS AND DRIVE ACCESS RULES (BR-04); THE BRANCH SAYS WHERE THE DEPARTMENT
      SITS. A DEPARTMENT WITH NO MANAGER CAN STILL OWN DOCUMENTS, BUT NOBODY CAN REVISE OR APPROVE THEM.<br>
      DEPARTMENT CODES ARE UNIQUE BANK-WIDE, NOT PER BRANCH: THE CODE IS THE MIDDLE SEGMENT OF EVERY
      doc_code THE DEPARTMENT ISSUES, AND THOSE ARE PERMANENT (BR-11).<br>
      BRANCH CODES 0100, 0126 AND 0133 ARE OBSERVED IN THE CBS SCREENSHOTS PPCBANK SUPPLIED;
      THE OTHERS ARE ASSIGNED IN THE SAME FOUR-DIGIT SHAPE AND AWAIT CONFIRMATION (OPEN POINT Q10).</p>`;

    after = () => {
      const refresh = () => drawSettingsPane('departments');
      const kindOpts = d.kinds.map((k) => ({ value: k, label: k.replace(/_/g, ' ') }));
      // Only OPEN branches can take a department — a closed one would leave its
      // members with no location.
      const branchOpts = brs.filter((b) => b.active)
        .map((b) => ({ value: b.id, label: `${b.code} ${b.name}` }));

      $('#addBranch').onclick = () => editForm({
        title: 'Add branch',
        note: 'PPCBank branch codes are four digits. Head office is unique — there can be only one.',
        submit: 'Create branch',
        fields: [
          { k: 'code', label: 'Branch code', type: 'text', hint: 'Four digits, e.g. 0134' },
          { k: 'name', label: 'Branch name', type: 'text' },
          { k: 'kind', label: 'Kind', type: 'select', v: 'BRANCH', options: kindOpts },
        ],
        onSave: async (v) => {
          await api('/admin/branches', { method: 'POST', body: v });
          toast('Branch created', `${v.code} ${v.name}`);
          refresh();
        },
      });

      $$('button[data-eb]').forEach((btn) => { btn.onclick = () => {
        const b = brs.find((x) => x.id === Number(btn.dataset.eb));
        editForm({
          title: `Edit ${b.name}`,
          fields: [
            { k: 'code', label: 'Branch code', type: 'text', v: b.code, hint: 'Four digits' },
            { k: 'name', label: 'Branch name', type: 'text', v: b.name },
            { k: 'kind', label: 'Kind', type: 'select', v: b.kind, options: kindOpts },
            { k: 'active', label: 'Open', type: 'toggle', v: !!b.active, on: 'branch is open',
              hint: 'A branch with active departments cannot be closed — retire or move them first, '
                + 'or their members would be left with no location' },
          ],
          onSave: async (v) => {
            await api(`/admin/branches/${b.id}`, { method: 'PUT', body: v });
            toast('Branch updated', b.name);
            refresh();
          },
        });
      }; });

      $$('button[data-xb]').forEach((btn) => { btn.onclick = () => {
        const b = brs.find((x) => x.id === Number(btn.dataset.xb));
        confirmAction({
          title: `Delete ${b.name}?`,
          note: b.departments
            ? `<b>${b.departments} department(s)</b> sit under this branch`
              + (b.members ? ` with <b>${b.members} member(s)</b> between them` : '')
              + '. Deletion will be refused — move or delete those departments first, '
              + 'or close the branch instead.'
            : 'No department sits under this branch, so it can be removed outright.',
          submit: 'Delete branch',
          onSave: async () => {
            await api(`/admin/branches/${b.id}`, { method: 'DELETE' });
            toast('Branch deleted', b.name);
            refresh();
          },
        });
      }; });

      $('#addDept').onclick = () => editForm({
        title: 'Add department',
        note: 'A department sits <b>under a branch</b>, and everyone in it is located there — a person&rsquo;s '
          + 'branch follows their department. The code becomes the middle part of every '
          + '<span class="mono">doc_code</span> this department issues '
          + '(<span class="mono">POL-<b>CMP</b>-0001</span>), and those are permanent (BR-11).',
        submit: 'Create department',
        fields: [
          { k: 'branchId', label: 'Under branch', type: 'select',
            v: branchOpts[0] ? branchOpts[0].value : '', options: branchOpts,
            hint: 'Only open branches are listed — a closed branch cannot take a new department' },
          { k: 'code', label: 'Department code', type: 'text',
            hint: '2–6 letters or digits, e.g. WMG. Unique bank-wide, not per branch' },
          { k: 'name', label: 'Department name', type: 'text' },
        ],
        onSave: async (v) => {
          await api('/admin/departments', { method: 'POST', body: v });
          const b = brs.find((x) => x.id === Number(v.branchId));
          toast('Department created',
            `${v.code} — ${v.name} under ${b ? `${b.code} ${b.name}` : 'its branch'}`);
          refresh();
        },
      });

      $$('button[data-edp]').forEach((btn) => { btn.onclick = () => {
        const r = deps.find((x) => x.id === Number(btn.dataset.edp));
        editForm({
          title: `Edit ${r.name}`,
          note: r.documents
            ? `${r.documents} document code(s) already carry the prefix <b>${esc(r.code)}</b>. `
              + 'Changing the code does not rewrite them — doc_code is permanent (BR-11).'
            : '',
          fields: [
            { k: 'branchId', label: 'Under branch', type: 'select', v: r.branch_id || '', options: branchOpts,
              hint: r.members
                ? `Moving this department moves its ${r.members} member(s) to the new branch with it — `
                  + 'their branch follows their department'
                : 'Where this department sits in the org chart' },
            { k: 'code', label: 'Department code', type: 'text', v: r.code },
            { k: 'name', label: 'Department name', type: 'text', v: r.name },
            { k: 'active', label: 'In use', type: 'toggle', v: r.active !== 0, on: 'department is in use',
              hint: 'A department owning active documents cannot be retired — move or retire them first' },
          ],
          onSave: async (v) => {
            const out = await api(`/admin/departments/${r.id}`, { method: 'PUT', body: v });
            toast('Department updated', out.warning || r.name, out.warning ? 'warn' : '');
            refresh();
          },
        });
      }; });

      $$('button[data-xdp]').forEach((btn) => { btn.onclick = () => {
        const r = deps.find((x) => x.id === Number(btn.dataset.xdp));
        const refs = r.documents + r.members + r.granted_by_rule;
        confirmAction({
          title: `Delete ${r.name}?`,
          note: refs
            ? `This department is referenced by <b>${r.documents} document(s)</b>, `
              + `<b>${r.members} member(s)</b> and <b>${r.granted_by_rule} access rule(s)</b>. `
              + 'Deletion will be refused so the audit trail stays intact (BR-05) — retire it instead.'
            : 'Nothing references this department, so it can be removed outright.',
          submit: 'Delete department',
          onSave: async () => {
            await api(`/admin/departments/${r.id}`, { method: 'DELETE' });
            toast('Department deleted', r.name);
            refresh();
          },
        });
      }; });
    };
  }

  if (pane === 'doctypes') {
    body = `
    <div class="panel" style="max-width:1240px">
      <div class="ph">${esc(T('DOCUMENT TYPES'))} <span class="r">THE PREFIX BECOMES THE doc_code · A FORCING TYPE OVERRIDES THE UPLOADER
        <button class="addbtn" id="addType">${esc(T('+ Add type'))}</button></span></div>
      <table>
        <thead><tr>
          <th style="width:7%">${esc(T('CODE'))}</th><th style="width:18%">${esc(T('NAME'))}</th><th style="width:7%">${esc(T('PREFIX'))}</th>
          <th style="width:14%">${esc(T('APPROVAL GATE'))}</th><th style="width:8%">${esc(T('DOCUMENTS'))}</th>
          <th style="width:7%">${esc(T('ACTIVE'))}</th><th style="width:7%">${esc(T('PENDING'))}</th><th>${esc(T('CODE RANGE'))}</th>
          <th style="width:12%">${esc(T('MANAGE'))}</th>
        </tr></thead>
        <tbody>${d.rows.map((t) => `<tr>
          <td class="mono"><b>${esc(t.code)}</b></td>
          <td>${esc(t.name)}</td>
          <td class="mono">${esc(t.prefix)}</td>
          <td>${t.forces_approval
    ? '<span class="tagx role">always required</span>'
    : '<span class="tagx">uploader chooses</span>'}</td>
          <td class="mono">${t.documents}</td>
          <td class="mono">${t.active_revisions}</td>
          <td class="mono">${t.pending || 0}</td>
          <td class="mono" style="font-size:10px">${t.documents
    ? `${esc(t.first_code)} … ${esc(t.last_code)}` : '<span style="color:var(--ink-mute)">none yet</span>'}</td>
          <td class="acts"><button data-edt="${t.id}">${esc(T('Edit'))}</button>
            <button data-xdt="${t.id}" class="warn">${esc(T('Delete'))}</button></td>
        </tr>`).join('')}</tbody>
      </table>
    </div>
    <div class="panel" style="max-width:1240px">
      <div class="ph">${esc(T('CLAUSE-COVERAGE FLOOR BY TYPE'))} <span class="r">BELOW THIS, INGESTION RAISES CLAUSE_COVERAGE_LOW</span></div>
      <table>
        <thead><tr><th style="width:18%">${esc(T('TYPE'))}</th><th style="width:12%">${esc(T('FLOOR'))}</th><th>${esc(T('WHY IT DIFFERS'))}</th></tr></thead>
        <tbody>${Object.entries(d.coverageFloors).map(([k, v]) => `<tr>
          <td class="mono"><b>${esc(k)}</b></td><td class="mono">${v}</td>
          <td>${k === 'default'
    ? 'A policy puts nearly every sentence inside an Article, so it is held to a high floor.'
    : 'A circular legitimately carries a salutation, a preamble and a signature block outside any numbered section. '
      + 'The real PPCBank sample POU-019/0826 scores 0.71 while being perfectly well formed.'}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>
    <p class="mono" style="font-size:10px;color:var(--ink-mute);max-width:1240px">
      A TYPE IS BEHAVIOUR, NOT A LABEL. THE PREFIX BECOMES THE FIRST SEGMENT OF EVERY doc_code THE TYPE ISSUES
      (<b>POL</b>-CMP-0001) AND THOSE CODES ARE PERMANENT (BR-11) — RENAMING A PREFIX DOES NOT REWRITE THEM.<br>
      &ldquo;ALWAYS REQUIRED&rdquo; OVERRIDES WHATEVER THE UPLOADER TICKED (BR-13), AND APPLIES TO REVISIONS
      SUBMITTED FROM THAT MOMENT ON — LIVE DOCUMENTS ARE UNTOUCHED.<br>
      THE COVERAGE FLOORS BELOW ARE READ-ONLY: THEY COME FROM DEPLOYMENT CONFIGURATION, NOT FROM THIS SCREEN.</p>`;

    after = () => {
      const refresh = () => drawSettingsPane('doctypes');
      const byId = (id) => d.rows.find((x) => x.id === Number(id));

      $('#addType').onclick = () => editForm({
        title: 'Add document type',
        note: 'The <b>prefix</b> becomes the first segment of every <span class="mono">doc_code</span> this type '
          + 'issues (<span class="mono"><b>POL</b>-CMP-0001</span>). It is unique bank-wide, because the prefix '
          + 'is what makes a code identify its type.',
        submit: 'Create type',
        fields: [
          { k: 'code', label: 'Type code', type: 'text', hint: '2–8 letters or digits, e.g. CIR' },
          { k: 'name', label: 'Type name', type: 'text', hint: 'What a person calls it, e.g. Circular' },
          { k: 'prefix', label: 'Code prefix', type: 'text',
            hint: 'Usually the same as the code. Leave it matching unless the bank&rsquo;s own scheme differs' },
          { k: 'forcesApproval', label: 'Approval gate', type: 'toggle', v: false,
            on: 'approval is ALWAYS required for this type',
            hint: 'On: the approval gate is forced regardless of what the uploader ticks (BR-13). '
              + 'Off: the uploader chooses' },
        ],
        onSave: async (v) => {
          await api('/admin/doctypes', { method: 'POST', body: {
            code: v.code, name: v.name, prefix: v.prefix || v.code, forcesApproval: !!v.forcesApproval } });
          toast('Document type created', `${String(v.code || '').toUpperCase()} — ${v.name}`);
          refresh();
        },
      });

      $$('button[data-edt]').forEach((btn) => { btn.onclick = () => {
        const t = byId(btn.dataset.edt);
        editForm({
          title: `Edit ${t.name}`,
          note: t.documents
            ? `${t.documents} document code(s) already carry the prefix <b>${esc(t.prefix)}</b>. `
              + 'Changing it does not rewrite them — doc_code is permanent (BR-11) — so the type would '
              + 'end up with two number lines.'
            : 'No document uses this type yet, so the code and prefix can still be changed freely.',
          fields: [
            { k: 'code', label: 'Type code', type: 'text', v: t.code },
            { k: 'name', label: 'Type name', type: 'text', v: t.name },
            { k: 'prefix', label: 'Code prefix', type: 'text', v: t.prefix,
              hint: 'Unique bank-wide — a prefix must identify exactly one type' },
            { k: 'forcesApproval', label: 'Approval gate', type: 'toggle', v: !!t.forces_approval,
              on: 'approval is ALWAYS required for this type',
              hint: 'Flipping this affects revisions submitted from now on. '
                + 'Live documents are untouched — it is not a way to re-gate published policy' },
          ],
          onSave: async (v) => {
            const out = await api(`/admin/doctypes/${t.id}`, { method: 'PUT', body: {
              code: v.code, name: v.name, prefix: v.prefix, forcesApproval: !!v.forcesApproval } });
            toast('Document type updated', out.warning || t.name, out.warning ? 'warn' : '');
            refresh();
          },
        });
      }; });

      $$('button[data-xdt]').forEach((btn) => { btn.onclick = () => {
        const t = byId(btn.dataset.xdt);
        confirmAction({
          title: `Delete ${t.name}?`,
          note: t.documents
            ? `This type classifies <b>${t.documents} document(s)</b>, and their codes carry its prefix `
              + `<b>${esc(t.prefix)}</b> permanently (BR-11). Deletion will be refused.`
            : 'No document uses this type, so it can be removed outright.',
          submit: 'Delete type',
          onSave: async () => {
            await api(`/admin/doctypes/${t.id}`, { method: 'DELETE' });
            toast('Document type deleted', t.name);
            refresh();
          },
        });
      }; });
    };
  }

  if (pane === 'llm') {
    body = d.groups.map((g) => `
    <div class="panel" style="max-width:1100px">
      <div class="ph">${esc(g.group.toUpperCase())}
        <span class="r">${g.rebuilds
    ? '⚠ CHANGING THESE RE-EMBEDS THE WHOLE CORPUS'
    : 'CHANGES TAKE EFFECT ON THE NEXT QUESTION'}</span></div>
      <table>
        <thead><tr><th style="width:24%">${esc(T('SETTING'))}</th><th style="width:22%">${esc(T('VALUE'))}</th>
          <th style="width:18%">${esc(T('ENV VAR'))}</th><th>${esc(T('WHAT IT DOES'))}</th></tr></thead>
        <tbody>${g.rows.map(([k, v, envv, why]) => `<tr>
          <td>${esc(k)}</td>
          <td class="mono"><b>${esc(v)}</b></td>
          <td class="mono" style="font-size:10px;color:var(--ink-mute)">${esc(envv)}</td>
          <td${g.rebuilds ? ' style="color:var(--red-ink)"' : ''}>${esc(why)}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>`).join('');
  }

  const editable = pane === 'users' || pane === 'departments';
  paint(head + body + `
    <p class="mono" style="font-size:10px;color:var(--ink-mute);margin-top:14px;max-width:1240px">
      ${editable
    ? 'EVERY CHANGE ON THIS SCREEN IS WRITTEN TO ADMIN ACTIONS IN THE AUDIT LOG, WITH ITS BEFORE AND AFTER '
      + 'VALUES, IN THE SAME TRANSACTION AS THE CHANGE — NO EXEMPTIONS, NOT EVEN FOR SUPER ADMIN. '
      + 'ACCOUNTS AND DEPARTMENTS ARE RETIRED, NEVER DELETED, WHILE ANYTHING STILL REFERENCES THEM (BR-05).'
    : 'READ-ONLY · THESE VALUES COME FROM DEPLOYMENT CONFIGURATION, NOT FROM THIS SCREEN'}</p>`);
  $('#setBack').onclick = () => { S.setPane = null; drawSettings(); };
  if (after) after();
}

/* ============================== PROFILE ============================== */
function drawProfile() {
  setHead('prof');
  const m = S.me;
  paint(`
  <div class="accwrap" style="max-width:820px;">
    <div class="dochead">
      <div><h3>${esc(m.full_name)}</h3>
      <div class="dm2">${esc(m.username)} · ${esc(m.email || '')}</div></div>
      <div class="sum">Landing page<br><b>${esc((META[SCREEN_OF[m.landing]] || ['', ''])[1])}</b></div>
    </div>
    <div class="rule"><div class="rh"><div><div class="rt">My roles &amp; departments</div>
      <div class="rd">Read-only — assigned by a Super Admin in Settings. Holding several roles gives you the union of their menus.</div></div></div>
      <div class="rb">${m.roles.map((r) => `<span class="tagx role">◆ ${esc(r.replace(/_/g, ' '))}</span>`).join('')}
        ${m.departments.map((d) => `<span class="tagx">🏢 ${esc(d.name)}${d.managed ? ' (manage)' : ''}</span>`).join('')}</div></div>
    <div class="rule"><div class="rh"><div><div class="rt">UI build</div>
    <div class="rd">The token the server stamped on this page load. If a change you expect is missing,
      check this against the server console line — a mismatch means the browser is serving a cached copy.</div></div></div>
    <div class="rb"><span class="tagx">build ${esc(document.body.dataset.build || 'unknown')}</span>
      <span class="tagx usr">provider ${esc(S.provider || 'offline')}</span></div></div>
  <div class="rule"><div class="rh"><div><div class="rt">My permission keys (${m.perms.length})</div>
      <div class="rd">The frontend renders menus from these keys; the backend independently enforces the same key on every API call.</div></div></div>
      <div class="rb">${m.perms.map((p) => `<span class="accpill">${esc(p)}</span>`).join(' ')}</div></div>
  </div>`);
}

/* ============================== BOOT ============================== */
(async function boot() {
  guardApiLinks(() => { S.me = null; renderLogin('Your session has ended. Please sign in again.'); });
  try {
    // /api/session answers 200 either way, so a first visit does not log a 401.
    const r = await api('/session');
    if (!r.authenticated) return renderLogin();
    if (toChatIfStaff(r.user)) return;
    S.me = r.user; S.menu = r.menu; S.provider = r.provider;
    S.screen = SCREEN_OF[r.user.landing] || 'lib';
    await loadAdminLang(readSigninLang());
    await preload();
    renderShell();
  } catch { renderLogin(); }
})();
