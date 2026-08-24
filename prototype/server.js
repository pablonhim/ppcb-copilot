// HTTP server: static files + /api. No framework, no dependencies.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './src/config.js';
import { getDb } from './src/db.js';
import { handleApi, json } from './src/api.js';
import { startWorker, drainQueue } from './src/pipeline.js';
import { activateScheduled } from './src/lifecycle.js';
import { PermissionError } from './src/rbac.js';
import { RuleError } from './src/lifecycle.js';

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
      if (size > 64 * 1024 * 1024) { reject(Object.assign(new Error('payload too large'), { status: 413 })); req.destroy(); return; }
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
  for (const f of ['app.js', 'styles.css', 'index.html', 'chat.js', 'chat.css', 'chat.html', 'theme.css']) {
    const p = path.join(config.publicDir, f);
    if (!fs.existsSync(p)) continue;
    const s = fs.statSync(p);
    const sig = `${f}:${s.size}:${s.mtimeMs}`;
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

// Two front ends over one API:
//   /       the admin workspace (document management, approvals, audit, settings)
//   /chat   the staff Policy Assistant — ask, cite, read sources, nothing else
const SHELLS = { 'index.html': 'index.html', 'chat.html': 'chat.html', chat: 'chat.html' };

function serveStatic(res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '').replace(/\/$/, '');
  const file = path.resolve(config.publicDir, rel);

  const sendShell = (which) => {
    const buf = renderShell(which);
    res.writeHead(200, { 'content-type': MIME['.html'], 'content-length': buf.length, ...NO_CACHE });
    res.end(buf);
  };
  if (SHELLS[rel]) return sendShell(SHELLS[rel]);

  if (!file.startsWith(path.resolve(config.publicDir))) { res.writeHead(403).end('forbidden'); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // SPA fallback: keep an unknown /chat/* path inside the chat client.
    if (rel.startsWith('chat')) return sendShell('chat.html');
    if (fs.existsSync(path.join(config.publicDir, 'index.html'))) return sendShell('index.html');
    res.writeHead(404).end('not found');
    return;
  }
  const buf = fs.readFileSync(file);
  res.writeHead(200, {
    'content-type': MIME[path.extname(file)] || 'application/octet-stream',
    'content-length': buf.length,
    ...NO_CACHE,
  });
  res.end(buf);
}

export function createServer() {
  getDb();
  return http.createServer(async (req, res) => {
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
      const status = err.status || 500;
      if (status >= 500) console.error('[server]', err);
      return json(res, status, { error: err.message, code: err.code || undefined });
    }
  });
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
    console.log(`  UI build: ${buildToken()}  (also shown in My Profile and the browser console)\n`);
  });
}
