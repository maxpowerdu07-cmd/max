// Passwords, session tokens and the brake on repeated sign-in attempts.
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const COST = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

// Passwords are stored as scrypt hashes with their own salt: scrypt$N$r$p$salt$hash.
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(String(password), salt, 64, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const want = Buffer.from(parts[5], 'base64');
  try {
    const got = await scrypt(String(password), Buffer.from(parts[4], 'base64'), want.length, { N: Number(parts[1]), r: Number(parts[2]), p: Number(parts[3]), maxmem: COST.maxmem });
    return want.length > 0 && crypto.timingSafeEqual(want, got);
  } catch (e) { return false; }
}

// A password nobody can match, checked when the email is unknown so the answer takes the same time.
let decoy = null;
export async function decoyCheck(password) {
  if (!decoy) decoy = await hashPassword(crypto.randomBytes(18).toString('base64'));
  await verifyPassword(password, decoy);
  return false;
}

// Session tokens: 256 random bits handed to the device; the database only keeps their SHA-256.
export const newToken = () => crypto.randomBytes(32).toString('base64url');
export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
export const newId = (bytes = 9) => crypto.randomBytes(bytes).toString('base64url');

// Install code shown in the server console: whoever first opens the server needs it to create the
// administrator account, so nobody else on the network can claim the server first.
export function newSetupCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.randomBytes(8);
  const s = Array.from(b, (x) => abc[x % abc.length]).join('');
  return s.slice(0, 4) + '-' + s.slice(4);
}
export function sameText(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

// At most `max` failed attempts per key (an address, an email) in `windowMs`.
export function makeLimiter(max = 10, windowMs = 15 * 60000, now = Date.now) {
  const fails = new Map();
  const live = (key) => { const f = fails.get(key); if (f && f.until < now()) { fails.delete(key); return null; } return f; };
  return {
    blocked: (...keys) => keys.some((k) => { const f = live(k); return f && f.count >= max; }),
    fail: (...keys) => keys.forEach((k) => { const f = live(k) || { count: 0, until: now() + windowMs }; f.count += 1; fails.set(k, f); }),
    clear: (...keys) => keys.forEach((k) => fails.delete(k)),
  };
}
