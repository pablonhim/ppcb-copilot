// HTTP server: static files + /api. No framework, no dependencies.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from './src/config.js';
import { getDb } from './src/db.js';
import { handleApi, json } from './src/api.js';
import { startWorker, drainQueue } from './src/pipeline.js';
import { activateScheduled } from './src/lifecycle.js';
import { PermissionError } from './src/rbac.js';
import { RuleError } from './src/lifecycle.js';
import { AdminError } from './src/admin.js';
import { secretSource as sessionSecretSource, ensureStoredSecret } from './src/session.js';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      /* Sized so a file at the documented limit fits once base64 has inflated
         it — see config.uploadBodyBytes. Anything past THIS is refused as
         transport; anything under it reaches saveUpload(), which refuses an
         oversized file in PPCBank's own wording. */
      if (size > config.uploadBodyBytes) {
        reject(Object.assign(new Error('payload too large'), { status: 413 })); req.destroy(); return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      const raw = Buffer.concat(chunks).toString('utf8');
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch { reject(Object.assign(new Error('invalid JSON body'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

/* ===========================================================================
 * TWO FRONT ENDS, ONE API
 *
 * There are two clients over the same API, and both stay runnable:
 *
 *   web/dist   the Vite + React + TypeScript build   -> /        and /chat
 *   public/    the dependency-free client            -> /legacy  and /legacy/chat
 *
 * Whichever is at `/` is decided by whether the React bundle has been built. Not
 * building it must not break `node server.js`, so an absent web/dist simply
 * leaves the dependency-free client at `/` — which is also why that client is
 * kept rather than deleted: it is the fallback that needs no toolchain, and the
 * regression suites drive it.
 * ======================================================================== */
const DIST_DIR = path.join(ROOT, 'web', 'dist');
const reactBuilt = () => fs.existsSync(path.join(DIST_DIR, 'index.html'));

// A prototype is edited constantly, and with no cache headers browsers apply
// heuristic caching — which silently serves a stale stylesheet and makes a fixed
// layout look broken. Never cache the UI assets here.
const NO_CACHE = {
  'cache-control': 'no-store, no-cache, must-revalidate, max-age=0',
  pragma: 'no-cache',
  expires: '0',
};

/**
 * A build token derived from the UI files themselves. index.html is served with
 * no-store, so it is always refetched; stamping this token onto the asset URLs
 * means a changed app.js or styles.css is a NEW URL that no cache can satisfy.
 * Headers alone were not enough: a tab opened before the no-store headers
 * existed kept serving a heuristically cached copy until a manual hard reload,
 * which looks exactly like a broken feature.
 */
export function buildToken() {
  let h = 0;
  const files = [
    ...['app.js', 'styles.css', 'index.html', 'chat.js', 'chat.css', 'chat.html', 'theme.css']
      .map((f) => path.join(config.publicDir, f)),
    // The React build's own entry, so My Profile's build id moves when the
    // bundle is rebuilt. Its asset URLs are content-hashed by Vite, so it needs
    // no token of its own — this is for the humans reading the id.
    path.join(DIST_DIR, 'index.html'),
  ];
  for (const p of files) {
    if (!fs.existsSync(p)) continue;
    const s = fs.statSync(p);
    const sig = `${path.basename(p)}:${s.size}:${s.mtimeMs}`;
    for (let i = 0; i < sig.length; i++) { h = ((h << 5) - h + sig.charCodeAt(i)) | 0; }
  }
  return Math.abs(h).toString(36);
}

/** Stamp the build token onto an HTML shell's asset URLs. */
function renderShell(htmlFile) {
  const v = buildToken();
  const html = fs.readFileSync(path.join(config.publicDir, htmlFile), 'utf8')
    .replace(/href="\/(theme|styles|chat)\.css"/g, (m, n) => `href="/${n}.css?v=${v}"`)
    .replace(/src="\/(app|chat)\.js"/, (m, n) => `src="/${n}.js?v=${v}"`)
    .replace('<body>', `<body data-build="${v}">`);
  return Buffer.from(html, 'utf8');
}

// Within each client:
//   index.html   the admin workspace (documents, approvals, audit, settings)
//   chat.html    the staff Policy Assistant — ask, cite, read sources, nothing else
const SHELLS = { 'index.html': 'index.html', 'chat.html': 'chat.html', chat: 'chat.html' };

function send(res, buf, ext, cache = NO_CACHE) {
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'content-length': buf.length,
    ...cache,
  });
  res.end(buf);
}

/** Serve one file out of a directory, refusing any path that escapes it. */
function sendFile(res, dir, rel, cache) {
  const file = path.resolve(dir, rel);
  if (!file.startsWith(path.resolve(dir))) { res.writeHead(403).end('forbidden'); return true; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return false;
  send(res, fs.readFileSync(file), path.extname(file), cache);
  return true;
}

/** The dependency-free client: HTML shells get the build token stamped in. */
function serveLegacy(res, rel) {
  const sendShell = (which) => send(res, renderShell(which), '.html');
  if (SHELLS[rel]) return sendShell(SHELLS[rel]);
  if (sendFile(res, config.publicDir, rel)) return;
  // SPA fallback: keep an unknown /chat/* path inside the chat client.
  if (rel.startsWith('chat')) return sendShell('chat.html');
  if (fs.existsSync(path.join(config.publicDir, 'index.html'))) return sendShell('index.html');
  res.writeHead(404).end('not found');
}

/**
 * The React build. Vite content-hashes every asset filename, so those may be
 * cached hard; the two HTML entries must not be, or a rebuild would keep serving
 * the previous bundle's asset URLs.
 */
function serveReact(res, rel) {
  const entry = (which) => send(res, fs.readFileSync(path.join(DIST_DIR, which)), '.html');
  if (SHELLS[rel]) return entry(SHELLS[rel]);
  if (rel.startsWith('assets/')) {
    if (sendFile(res, DIST_DIR, rel, { 'cache-control': 'public, max-age=31536000, immutable' })) return;
  } else if (sendFile(res, DIST_DIR, rel)) {
    return;
  }
  // Anything else is a client-side path: keep it inside the app it belongs to.
  if (rel.startsWith('chat')) return entry('chat.html');
  return entry('index.html');
}

function serveStatic(res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '').replace(/\/$/, '');

  // /legacy and /legacy/* are always the dependency-free client, explicitly.
  if (rel === 'legacy' || rel.startsWith('legacy/')) {
    const inner = rel.slice('legacy'.length).replace(/^\/+/, '');
    return serveLegacy(res, inner || 'index.html');
  }

  // Not built yet: the dependency-free client holds the root, unchanged.
  if (!reactBuilt()) return serveLegacy(res, rel);

  // The React entries own / and /chat. Everything the dependency-free client
  // needs at a root path — app.js, chat.js, the stylesheets — is still served
  // from public/, so /legacy keeps working with its root-relative asset URLs.
  if (!SHELLS[rel] && fs.existsSync(path.resolve(config.publicDir, rel))
      && !fs.statSync(path.resolve(config.publicDir, rel)).isDirectory()) {
    return serveLegacy(res, rel);
  }
  return serveReact(res, rel);
}

/**
 * The whole application as ONE request listener. Kept separate from
 * createServer() so a host that owns the listening socket itself — a serverless
 * function, a platform adapter — can mount the identical routing rather than
 * reimplementing them; the deployed app and `node server.js` are then the same
 * code path, and cannot drift.
 */
export async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api')) {
      const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : {};
      await handleApi(req, res, url, body);
      return;
    }
    serveStatic(res, url.pathname);
  } catch (err) {
    if (res.headersSent) { try { res.end(); } catch {} return; }
    if (err instanceof PermissionError) return json(res, 403, { error: err.message, permissionKey: err.permKey });
    if (err instanceof RuleError) return json(res, err.status || 400, { error: err.message, rule: err.rule });
    // Administration guards (no self-lockout, referential integrity, validation)
    // carry their own status: 409 for a refused conflict, 400 for bad input.
    if (err instanceof AdminError) return json(res, err.status || 400, { error: err.message, rule: err.rule });
    const status = err.status || 500;
    if (status >= 500) console.error('[server]', err);
    return json(res, status, { error: err.message, code: err.code || undefined });
  }
}

export function createServer() {
  getDb();
  /* Create the session signing key here if the database predates it, so a copy
   * taken from this database afterwards carries the same key. It cannot live in
   * getDb() — db.js is imported BY session.js, and the cycle would be worse
   * than the explicit call. Doing it lazily on the first request instead is the
   * one option that must be avoided: several instances would each mint their
   * own and reject each other's tokens. */
  ensureStoredSecret();
  return http.createServer(handleRequest);
}

// Run directly: node server.js
if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` ||
    process.argv[1]?.endsWith('server.js')) {
  const server = createServer();
  startWorker();
  drainQueue().catch(() => {});
  // §2.4 scheduled effectivity: future-dated revisions activate themselves.
  const sweep = setInterval(() => { try { activateScheduled(null); } catch (e) { console.error('[sweep]', e.message); } }, 60_000);
  if (sweep.unref) sweep.unref();

  server.listen(config.port, () => {
    console.log(`\n  Policy & Guideline Search System — PROTOTYPE`);
    console.log(`  http://localhost:${config.port}`);
    console.log(`  LLM provider: ${config.llm.provider}${config.llm.provider === 'offline' ? ' (deterministic, no network, no API key)' : ` (${config.llm.model})`}`);
    console.log(`  DB: ${config.dbFile}`);
    console.log(`  Sessions: signed, ${sessionSecretSource()} · ${config.session.ttlHours}h lifetime`);
    console.log(reactBuilt()
      ? `  Front end: React build at /  and /chat  ·  dependency-free client at /legacy`
      : `  Front end: dependency-free client at /  and /chat  (run "npm run build" in web/ to serve React)`);
    console.log(`  UI build: ${buildToken()}  (also shown in My Profile and the browser console)\n`);
  });
}
