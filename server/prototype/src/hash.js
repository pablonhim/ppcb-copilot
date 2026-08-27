// Password hashing, in its own module so both the API (login) and the admin
// service (create user / reset password) can use it without importing each
// other — api.js imports admin.js, so admin.js must not import api.js.
//
// scrypt with a per-password random salt, stored as "salt:hash". Verification
// is constant-time: comparing hashes with === leaks length and prefix
// information through timing, which is exactly the kind of detail that is
// cheap to get right and awkward to retrofit.
import crypto from 'node:crypto';

const KEY_LEN = 32;
const SALT_LEN = 16;

const derive = (pw, salt) => crypto.scryptSync(pw, salt, KEY_LEN).toString('hex');

export const makeHash = (pw) => {
  const salt = crypto.randomBytes(SALT_LEN).toString('hex');
  return `${salt}:${derive(pw, salt)}`;
};

export const verifyHash = (pw, stored) => {
  const [salt, h] = String(stored ?? '').split(':');
  if (!salt || !h) return false;
  const a = Buffer.from(h, 'hex');
  const b = Buffer.from(derive(pw, salt), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
