/* ===========================================================================
 * SESSIONS — signed, self-contained, no server-side row to look up.
 *
 * The token used to be a random string with a matching row in `sessions`, which
 * is the right design on one server and the wrong one on a platform that runs
 * several. On Vercel each instance gets its OWN copy of the SQLite file in its
 * own /tmp, so a cookie issued by instance A was unknown to instance B and the
 * user was thrown back to "not authenticated" at random.
 *
 * A signed token removes the lookup: the token CARRIES the user id, and any
 * instance holding the same secret can verify it without shared storage.
 *
 * WHAT THIS KEEPS
 *   EC-09 still holds — the token carries only an id and an expiry, never the
 *   permitted set or the role list. Every request re-resolves permissions from
 *   the database through loadPrincipal(), so a department transfer or a
 *   deactivated account takes effect on the very next request.
 *
 * WHAT THIS GIVES UP
 *   Server-side revocation. Deleting a row invalidated a token instantly;
 *   nothing here can un-sign one. Sign-out clears the cookie, so the browser
 *   stops presenting the token — but a token already copied out of that browser
 *   stays valid until it expires. That is the trade a stateless session makes,
 *   and it is why the lifetime is short (SESSION_TTL_HOURS, 12 by default)
 *   rather than open-ended. Real revocation needs storage every instance can
 *   see — Redis, Postgres — which is the same conclusion the rest of this
 *   deployment reaches: a container host with a real database.
 * ======================================================================== */
import crypto from 'node:crypto';
import { one, run } from './db.js';
import { config } from './config.js';

const VERSION = 'v1';
const SETTING_KEY = 'session_secret';

let cached = null;

/**
 * Where the signing key comes from, in order:
 *
 *  1. SESSION_SECRET. The right answer for a real deployment — the key is held
 *     by the platform, not by the artefact.
 *  2. A random key stored in `settings`, generated once. The seed creates it
 *     (see ensureStoredSecret), so it is already inside the database the build
 *     bakes into the bundle — which is what makes every instance agree without
 *     a hardcoded constant in the repository, and what lets a local restart
 *     keep everyone signed in.
 *
 * There is deliberately no third fallback. A constant compiled into a public
 * repository is not a secret, and anyone could mint a token for user 1.
 */
export function secret() {
  if (cached) return cached;
  if (config.session.secret) {
    cached = Buffer.from(config.session.secret, 'utf8');
    return cached;
  }
  cached = ensureStoredSecret();
  return cached;
}

/**
 * Create the stored key if it is absent, and return it. Called by the seed so
 * the key exists before the first request — an instance that generated its own
 * on demand would disagree with every other instance, which is the bug this
 * module exists to fix.
 */
export function ensureStoredSecret() {
  const row = one('SELECT value FROM settings WHERE key = ?', SETTING_KEY);
  if (row?.value) return Buffer.from(row.value, 'hex');
  const generated = crypto.randomBytes(32);
  run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
    SETTING_KEY, generated.toString('hex'));
  /* Worth saying out loud on a platform that runs several instances: if THIS is
   * where the key came from, the database in the bundle did not have one, and
   * every instance has just minted a different key — which looks exactly like
   * the random sign-outs signed sessions were meant to fix. The seed creates it
   * so that cannot happen; reaching here means the bundle was not seeded. */
  console.warn('[session] no signing key in the database — generated one. '
    + 'On a multi-instance host set SESSION_SECRET, or re-run the seed.');
  return generated;
}

/** How the signing key was resolved — for the boot banner, never for a client. */
export function secretSource() {
  return config.session.secret ? 'SESSION_SECRET' : 'generated (stored in the database)';
}

const sign = (payload) =>
  crypto.createHmac('sha256', secret()).update(`${VERSION}.${payload}`).digest();

/** @returns {string} `v1.<payload>.<signature>`, payload = base64url("<uid>.<exp>") */
export function issue(userId, { ttlHours = config.session.ttlHours } = {}) {
  const exp = Math.floor(Date.now() / 1000) + Math.round(ttlHours * 3600);
  const payload = Buffer.from(`${userId}.${exp}`, 'utf8').toString('base64url');
  return `${VERSION}.${payload}.${sign(payload).toString('base64url')}`;
}

/**
 * @returns {number|null} the user id, or null for anything that is not a token
 *   this server signed and that has not expired. Never throws on junk input —
 *   a malformed cookie is an anonymous request, not a 500.
 */
export function verify(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== VERSION) return null;
  const [, payload, sig] = parts;

  const want = sign(payload);
  let got;
  try { got = Buffer.from(sig, 'base64url'); } catch { return null; }
  // Length has to match before timingSafeEqual, which throws on a mismatch.
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;

  const claim = Buffer.from(payload, 'base64url').toString('utf8').split('.');
  const [uid, exp] = claim;
  if (claim.length !== 2 || !/^\d+$/.test(uid) || !/^\d+$/.test(exp)) return null;
  if (Number(exp) <= Math.floor(Date.now() / 1000)) return null;
  return Number(uid);
}

/** The token as it arrives: `x-session` header, or the `sid` cookie. */
export function tokenFrom(req) {
  // NOT [a-f0-9]+ any more — a signed token is base64url with two dots in it.
  const cookie = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie || '');
  return req.headers['x-session'] || (cookie ? cookie[1].trim() : null);
}

/**
 * Secure is set only when the request actually arrived over TLS, or the browser
 * would refuse the cookie on plain-http localhost and no one could sign in.
 */
export function cookieFor(token, req, { clear = false } = {}) {
  const https = (req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
  const flags = ['HttpOnly', 'Path=/', 'SameSite=Lax', ...(https ? ['Secure'] : [])];
  return clear
    ? `sid=; ${flags.join('; ')}; Max-Age=0`
    : `sid=${token}; ${flags.join('; ')}; Max-Age=${Math.round(config.session.ttlHours * 3600)}`;
}
