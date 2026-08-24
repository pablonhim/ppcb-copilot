/* ===========================================================================
 * VERCEL ENTRY POINT — one catch-all function that serves the whole prototype.
 *
 * Everything (the API, the React build, the dependency-free client) is routed by
 * prototype/server.js's `handleRequest`, so a Vercel deployment and a local
 * `node server.js` run the SAME routing code. The alternative — re-expressing
 * the SPA fallback, the /legacy split and the asset cache rules as vercel.json
 * rewrites — would be a second implementation of rules that already exist, free
 * to drift from the first. Static assets therefore go through a function
 * invocation rather than Vercel's CDN: the wrong trade for a production site,
 * the right one for a demo whose value is being identical to what runs locally.
 *
 * WHAT THIS DEPLOYMENT CANNOT DO. The prototype keeps its state in a file-backed
 * SQLite database and writes uploads next to it. A serverless function gets a
 * read-only bundle plus a /tmp that belongs to one instance and dies with it, so:
 *
 *   - Writes (approvals, uploads, edits, audit rows) live only as long as the
 *     instance that served them. A cold start resets to the seeded state.
 *   - There is no background worker; see the drain below.
 *
 * Sessions used to be on that list — a cookie issued by one instance was
 * unknown to the next, and the user was thrown back to the login screen at
 * random. src/session.js fixed it by signing the token instead of storing it,
 * so any instance holding the same key accepts it. Set SESSION_SECRET in the
 * project settings to own that key; without it the seed generates one into the
 * database, which is baked into the bundle and therefore still identical across
 * instances — fine for a demo, but rotated on every rebuild.
 *
 * That is fine for showing the system, and wrong for anything with real users.
 * A container host with a persistent volume (Render, Railway, Fly) runs this
 * server unmodified with none of the above — `npm start` is the whole contract.
 * ======================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/* --- 1. Writable state ---------------------------------------------------
 * config.js reads these at import time, so they must be set BEFORE anything
 * pulls it in — which is why prototype/server.js is imported dynamically below
 * rather than at the top of this file. */
const DATA_DIR = process.env.DATA_DIR || '/tmp/ppcb-data';
process.env.DATA_DIR = DATA_DIR;
process.env.DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'policy.db');
// No background worker means the queue is drained inline, so the simulated
// per-stage delay is pure added latency here.
process.env.TICK_MS = process.env.TICK_MS || '0';

/* --- 2. Seeded database --------------------------------------------------
 * The build seeds prototype/data/policy.db (see vercel.json) and it ships in the
 * bundle read-only. Copying it into /tmp is what makes a cold start fast: the
 * alternative, seeding on first request, spends the better part of a minute
 * generating the corpus while the visitor waits. */
function seedDbFromBundle() {
  const target = process.env.DB_FILE;
  if (fs.existsSync(target)) return 'reused';

  const candidates = [
    path.resolve(here, '..', 'prototype', 'data', 'policy.db'),
    path.resolve(process.cwd(), 'prototype', 'data', 'policy.db'),
  ];
  const source = candidates.find((p) => fs.existsSync(p));
  if (!source) return 'missing';

  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
  return 'copied';
}

let app = null;

async function boot() {
  const origin = seedDbFromBundle();
  const server = await import('../prototype/server.js');

  if (origin === 'missing') {
    // The build did not produce a database. Rather than serve a 500 for every
    // route, seed now and say so — slow, but a working demo.
    console.warn('[vercel] no seeded database in the bundle; seeding into %s', process.env.DB_FILE);
    const { seed } = await import('../prototype/src/seed.js');
    await seed({ reset: true });
  }
  console.log('[vercel] database %s at %s', origin, process.env.DB_FILE);
  if (!process.env.SESSION_SECRET) {
    console.warn('[vercel] SESSION_SECRET is not set — signing with the key the '
      + 'seed put in the bundled database. Sessions work across instances, but '
      + 'every rebuild rotates the key and signs everyone out.');
  }

  const { drainQueue } = await import('../prototype/src/pipeline.js');
  const { activateScheduled } = await import('../prototype/src/lifecycle.js');
  return { handleRequest: server.handleRequest, drainQueue, activateScheduled };
}

/* vercel.json rewrites every path to this function as `/api/index?__p=/<path>`.
 * Passing the original path explicitly rather than reading req.url is what makes
 * the routing deterministic: what a rewrite leaves in req.url is a platform
 * detail, and the router downstream dispatches purely on url.pathname. */
function restorePath(req) {
  const u = new URL(req.url || '/', 'http://localhost');
  const original = u.searchParams.get('__p');
  if (!original) return;
  u.searchParams.delete('__p');
  const qs = u.searchParams.toString();
  req.url = original + (qs ? `?${qs}` : '');
}

export default async function handler(req, res) {
  restorePath(req);
  app ??= boot();
  const { handleRequest, drainQueue, activateScheduled } = await app;

  /* The ingestion worker and the §2.4 effectivity sweep are setInterval timers
   * in server.js, and a frozen instance runs no timers. Both are therefore
   * driven by API traffic instead: the queue advances on each request, which
   * works because the UI polls job progress — every poll is another tick. */
  if (req.url?.startsWith('/api')) {
    try { await drainQueue(); } catch (err) { console.error('[vercel drain]', err); }
    try { activateScheduled(null); } catch (err) { console.error('[vercel sweep]', err.message); }
  }

  return handleRequest(req, res);
}
