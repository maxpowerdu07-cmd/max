// The site server: personal accounts with their role, the reference copy of every vessel (each with
// a version number), the live feed that pushes every accepted change to every open screen, the
// permit and gas test files, and the journal of who changed what. Plain Node: http, sqlite, crypto.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { ActionError, ROLES, applyToShip, isActionId, newActionId } from '../src/lib/actions.js';
import { makeBlankShip, makeExampleShip, normalize } from '../src/lib/model.js';
import { decoyCheck, hashPassword, hashToken, makeLimiter, newId, newSetupCode, newToken, sameText, verifyPassword } from './auth.js';

const DAY = 86400000;
const SESSION_MS = 30 * DAY;
const POLL_MS = 25000;
const PRESENCE_MS = 45000;
const RING = 2000;
const JSON_LIMIT = 8 * 1024 * 1024;
const FILE_LIMIT = 12 * 1024 * 1024;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
// Origins of the installable app (Tauri on macOS/Linux, then Windows) and of the Vite dev server.
const APP_ORIGINS = ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost', 'http://localhost:5173', 'http://127.0.0.1:5173'];
// The one inline script of index.html (it sets a saved night palette before the first paint) is allowed
// by its hash; server.test.js checks the hash still matches the file.
const CSP = "default-src 'self'; script-src 'self' 'sha256-X2eWpvuVP6VeF8u7TVaKGm5lcEGil65k96BKhD5PAeU='; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.glb': 'model/gltf-binary',
};

export class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

const line = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const pubUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, company: u.company || '', active: !!u.active });
const meOf = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, company: u.company || '' });
const isImage = (mime, b) => (mime === 'image/jpeg' ? b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  : mime === 'image/png' ? b.length > 8 && b.toString('latin1', 1, 4) === 'PNG'
    : mime === 'image/webp' ? b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' : false);
// Large pictures stay out of the journal: the vessel keeps them, the journal says one was there.
function forJournal(action) {
  const a = { ...action };
  if (a.patch && typeof a.patch.planImage === 'string') a.patch = { ...a.patch, planImage: '[image]' };
  if (a.type === 'ship.add' && a.ship) a.ship = { id: a.ship.id, name: a.ship.name };
  return a;
}

export function createApp({ db, staticDir = null, origins = [], now = Date.now, log = console, version = '0' }) {
  const allowedOrigins = new Set([...APP_ORIGINS, ...origins]);
  const limiter = makeLimiter(10, 15 * 60000, now);
  let settingUp = false;

  // Install code, kept until the administrator account exists.
  if (db.userCount() === 0 && !db.meta('setup_code')) db.setMeta('setup_code', newSetupCode());
  const setupCode = () => (db.userCount() === 0 ? db.meta('setup_code') : null);

  // ---------- vessels: the reference copy, in memory and in the database ----------
  const ships = new Map();
  for (const r of db.ships()) ships.set(r.id, { version: r.version, position: r.position, ship: JSON.parse(r.data) });
  let seq = db.lastSeq();
  const bootSeq = seq;
  // The latest accepted actions, so a screen that missed a few catches up without reloading.
  const ring = [];
  const shipList = () => [...ships.entries()].sort((a, b) => a[1].position - b[1].position).map(([id, e]) => ({ id, version: e.version, ship: e.ship }));
  const nextPosition = () => Math.max(0, ...[...ships.values()].map((e) => e.position)) + 1;

  // Runs one action from a signed-in person. The server stamps the time and the author, applies it
  // with the same reducer as the screens, saves vessel and journal line together, then queues it for
  // the live feed. The same action sent twice (a retry after a lost answer) is only applied once.
  function runAction(user, raw) {
    if (!raw || typeof raw !== 'object' || !isActionId(raw.id)) return { id: raw && typeof raw.id === 'string' ? raw.id : null, ok: false, error: 'invalid' };
    const dup = db.actionById(raw.id);
    if (dup) {
      const d = JSON.parse(dup.data);
      return { id: raw.id, ok: true, duplicate: true, seq: dup.seq, version: dup.version, ...('refused' in d ? { refused: d.refused } : null) };
    }
    const action = { ...raw, at: now(), by: { id: user.id, name: user.name, role: user.role, company: user.company || '' } };
    delete action.refused;
    const entry = ships.get(action.shipId) || null;
    let out;
    try { out = applyToShip(entry ? entry.ship : null, action, { shipCount: ships.size }); }
    catch (e) { if (e instanceof ActionError) return { id: raw.id, ok: false, error: e.code }; throw e; }
    if (action.type === 'entry.in') action.refused = out.result.refused || null;
    const next = out.ship, version = (entry ? entry.version : 0) + 1, position = entry ? entry.position : nextPosition();
    const logLine = next && next.log && next.log[0] && next.log[0].id === action.id ? next.log[0] : null;
    const s = db.tx(() => {
      if (!next) db.deleteShip(action.shipId);
      else if (!entry) db.insertShip(action.shipId, version, position, JSON.stringify(next), action.at);
      else db.updateShip(action.shipId, version, JSON.stringify(next), action.at);
      return db.addAction({ actionId: action.id, shipId: action.shipId, version, type: action.type, userId: user.id, userName: user.name, at: action.at,
        fr: logLine ? logLine.fr : null, en: logLine ? logLine.en : null, data: JSON.stringify(forJournal(action)) });
    });
    seq = s;
    if (next) ships.set(action.shipId, { version, position, ship: next });
    else ships.delete(action.shipId);
    ring.push({ seq: s, shipId: action.shipId, version, action });
    if (ring.length > RING) ring.splice(0, ring.length - RING);
    return { id: raw.id, ok: true, seq: s, version, ...(action.type === 'entry.in' ? { refused: action.refused } : null) };
  }

  // ---------- live feed (long polling) and who is connected ----------
  const waiters = new Set();
  const presence = new Map();
  const presenceList = () => [...presence.values()].map((p) => p.user).sort((a, b) => a.name.localeCompare(b.name));
  function since(after) {
    if (after > seq) return { reset: true };
    if (after === seq) return { events: [] };
    const first = ring.length ? ring[0].seq : seq + 1;
    if (after < bootSeq || after < first - 1) return { reset: true };
    return { events: ring.filter((e) => e.seq > after) };
  }
  function answer(w) {
    clearTimeout(w.timer);
    waiters.delete(w);
    if (!w.res.writableEnded && !w.res.destroyed) send(w.req, w.res, 200, { seq, presence: presenceList(), ...since(w.after) });
  }
  const wakeAll = () => [...waiters].forEach(answer);
  function seen(user) {
    const known = presence.has(user.id);
    presence.set(user.id, { user: { id: user.id, name: user.name, role: user.role, company: user.company || '' }, last: now() });
    return !known;
  }
  const sweep = setInterval(() => {
    const waiting = new Set([...waiters].map((w) => w.userId));
    let gone = false;
    presence.forEach((p, id) => { if (!waiting.has(id) && now() - p.last > PRESENCE_MS) { presence.delete(id); gone = true; } });
    if (gone) wakeAll();
  }, 10000);
  sweep.unref();
  const sessionSweep = setInterval(() => { try { db.dropExpiredSessions(now()); } catch (e) {} }, DAY);
  sessionSweep.unref();
  try { db.dropExpiredSessions(now()); } catch (e) {}

  // ---------- HTTP plumbing ----------
  function send(req, res, status, body) {
    let buf = Buffer.from(body === undefined ? '' : JSON.stringify(body));
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin, Accept-Encoding' };
    if (buf.length > 2048 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { buf = zlib.gzipSync(buf, { level: 5 }); headers['Content-Encoding'] = 'gzip'; }
    headers['Content-Length'] = buf.length;
    res.writeHead(status, headers);
    res.end(buf);
  }
  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      if (Number(req.headers['content-length']) > limit) { req.resume(); reject(new HttpError(413, 'too-large')); return; }
      const chunks = [];
      let size = 0, over = false;
      req.on('data', (c) => { size += c.length; if (size > limit) over = true; else chunks.push(c); });
      req.on('end', () => (over ? reject(new HttpError(413, 'too-large')) : resolve(Buffer.concat(chunks))));
      req.on('error', reject);
    });
  }
  async function readJson(req) {
    // JSON only: a page from another site cannot send this without the browser asking first.
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'json-expected');
    const buf = await readBody(req, JSON_LIMIT);
    let v;
    try { v = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { throw new HttpError(400, 'invalid-json'); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'invalid-json');
    return v;
  }
  const addr = (req) => req.socket.remoteAddress || '?';
  function cors(req, res) {
    const o = req.headers.origin;
    if (!o || !allowedOrigins.has(o)) return;
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-File-Name, X-Ship-Id');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '600');
  }

  // ---------- accounts ----------
  function startSession(user, device) {
    const token = newToken(), t = now();
    db.addSession({ hash: hashToken(token), userId: user.id, at: t, expires: t + SESSION_MS, device: line(device, 120) });
    return token;
  }
  function authUser(req) {
    const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(req.headers.authorization || '');
    if (!m) throw new HttpError(401, 'auth');
    const hash = hashToken(m[1]), s = db.session(hash), t = now();
    if (!s || !s.active || s.expires_at < t) throw new HttpError(401, 'auth');
    // Sessions last 30 days after the last use.
    if (t - s.last_seen > 10 * 60000) db.touchSession(hash, t, t + SESSION_MS);
    return { id: s.id, email: s.email, name: s.name, role: s.role, company: s.company || '', tokenHash: hash };
  }
  const need = (user, ...roles) => { if (!roles.includes(user.role)) throw new HttpError(403, 'forbidden'); };
  function userFields(b, partial) {
    const out = {};
    if (!partial || 'email' in b) { const e = line(b.email, 200).toLowerCase(); if (!EMAIL.test(e) || e.length > 120) throw new HttpError(400, 'invalid-email'); out.email = e; }
    if (!partial || 'name' in b) { const n = line(b.name, 60); if (!n) throw new HttpError(400, 'invalid-name'); out.name = n; }
    if (!partial || 'role' in b) { if (!ROLES.includes(b.role)) throw new HttpError(400, 'invalid-role'); out.role = b.role; }
    if (!partial || 'company' in b) out.company = line(b.company, 60);
    if (!partial || 'password' in b) { const p = String(b.password == null ? '' : b.password); if (p.length < 8 || p.length > 200) throw new HttpError(400, 'weak-password'); out.password = p; }
    if ('active' in b) out.active = !!b.active;
    return out;
  }
  const taken = (e) => e && /UNIQUE constraint failed: users\.email/.test(e.message || '');

  async function setup(req, res) {
    const b = await readJson(req);
    if (db.userCount() > 0 || settingUp) throw new HttpError(409, 'already-set-up');
    const ip = 'ip:' + addr(req);
    if (limiter.blocked(ip)) throw new HttpError(429, 'too-many-attempts');
    if (!sameText(line(b.code, 20).toUpperCase(), setupCode())) { limiter.fail(ip); throw new HttpError(403, 'bad-code'); }
    const f = userFields({ ...b, role: 'admin', company: '' }, false);
    settingUp = true;
    try {
      const admin = { id: newId(), email: f.email, name: f.name, role: 'admin', company: '', pass: await hashPassword(f.password), createdAt: now(), active: 1 };
      db.addUser(admin);
      db.setMeta('site', line(b.site, 80) || 'Chantier');
      db.setMeta('setup_code', '');
      const ship = normalize(b.sample ? makeExampleShip() : makeBlankShip(line(b.vessel, 60) || 'Navire 1'));
      runAction(admin, { id: newActionId(), type: 'ship.add', shipId: ship.id, ship });
      log.info && log.info('Compte administrateur créé : ' + admin.email);
      send(req, res, 200, { token: startSession(admin, b.device), me: meOf(admin), site: db.meta('site') });
    } finally { settingUp = false; }
  }
  async function login(req, res) {
    const b = await readJson(req);
    const email = line(b.email, 200).toLowerCase(), ip = 'ip:' + addr(req), key = 'email:' + email;
    if (limiter.blocked(ip, key)) throw new HttpError(429, 'too-many-attempts');
    const u = email ? db.userByEmail(email) : null;
    const ok = u && u.active ? await verifyPassword(b.password, u.pass) : await decoyCheck(b.password);
    if (!ok) { limiter.fail(ip, key); throw new HttpError(401, 'bad-credentials'); }
    limiter.clear(key);
    send(req, res, 200, { token: startSession(u, b.device), me: meOf(u), site: db.meta('site') || '' });
  }
  async function createUser(req, res) {
    const f = userFields(await readJson(req), false);
    if (f.role === 'company' && !f.company) throw new HttpError(400, 'company-required');
    const u = { id: newId(), email: f.email, name: f.name, role: f.role, company: f.company, pass: await hashPassword(f.password), createdAt: now(), active: 1 };
    try { db.addUser(u); } catch (e) { if (taken(e)) throw new HttpError(409, 'email-taken'); throw e; }
    send(req, res, 201, { user: pubUser(u) });
  }
  async function updateUser(req, res, me, id) {
    const b = await readJson(req);
    const cur = db.userById(id);
    if (!cur) throw new HttpError(404, 'not-found');
    const f = userFields(b, true);
    const next = { ...cur, ...f, active: 'active' in f ? f.active : !!cur.active };
    if (next.role === 'company' && !next.company) throw new HttpError(400, 'company-required');
    // The site always keeps one active administrator.
    if (cur.role === 'admin' && cur.active && (next.role !== 'admin' || !next.active) && db.adminCount() <= 1) throw new HttpError(409, 'last-admin');
    const pass = f.password ? await hashPassword(f.password) : null;
    try {
      db.tx(() => { db.updateUser(next); if (pass) db.setPassword(id, pass); });
    } catch (e) { if (taken(e)) throw new HttpError(409, 'email-taken'); throw e; }
    // New role, company, password or a closed account: signed out on every device.
    if (pass || next.role !== cur.role || next.company !== (cur.company || '') || !next.active || next.email !== cur.email) db.dropSessionsOf(id, id === me.id ? me.tokenHash : '');
    send(req, res, 200, { user: pubUser(db.userById(id)) });
  }
  async function changePassword(req, res, me) {
    const b = await readJson(req);
    const u = db.userById(me.id);
    if (!(await verifyPassword(b.current, u.pass))) throw new HttpError(403, 'bad-credentials');
    const f = userFields({ password: b.password }, true);
    db.setPassword(me.id, await hashPassword(f.password));
    db.dropSessionsOf(me.id, me.tokenHash);
    send(req, res, 200, { ok: true });
  }

  // ---------- files: permits and gas test sheets ----------
  async function uploadFile(req, res, me) {
    need(me, 'admin', 'coordinator', 'company');
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!IMAGE_TYPES.includes(mime)) throw new HttpError(415, 'image-expected');
    const buf = await readBody(req, FILE_LIMIT);
    if (!isImage(mime, buf)) throw new HttpError(400, 'not-an-image');
    let name = '';
    try { name = line(decodeURIComponent(String(req.headers['x-file-name'] || '')), 120); } catch (e) {}
    const shipId = /^[A-Za-z0-9_-]{1,40}$/.test(req.headers['x-ship-id'] || '') ? req.headers['x-ship-id'] : null;
    const key = 'f_' + newId(18);
    db.addFile({ key, mime, size: buf.length, name, shipId, createdBy: me.id, at: now(), data: buf });
    send(req, res, 201, { key });
  }
  function getFile(req, res, key) {
    const f = db.file(key);
    if (!f) throw new HttpError(404, 'not-found');
    res.writeHead(200, { 'Content-Type': f.mime, 'Content-Length': f.size, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'", Vary: 'Origin' });
    res.end(Buffer.from(f.data));
  }

  // A consistent copy of the whole database, for the site's own backups.
  function backup(req, res) {
    const tmp = path.join(os.tmpdir(), 'drydock-backup-' + newId() + '.db');
    db.raw.exec("VACUUM INTO '" + tmp.replace(/'/g, "''") + "'");
    const stamp = new Date(now()).toISOString().slice(0, 16).replace(/[:T]/g, '-');
    res.writeHead(200, { 'Content-Type': 'application/vnd.sqlite3', 'Content-Length': fs.statSync(tmp).size, 'Content-Disposition': 'attachment; filename="drydock-' + stamp + '.db"', 'Cache-Control': 'no-store' });
    const stream = fs.createReadStream(tmp);
    const clean = () => fs.rm(tmp, { force: true }, () => {});
    stream.on('close', clean);
    stream.on('error', clean);
    stream.pipe(res);
  }

  // ---------- routes ----------
  async function api(req, res, url) {
    const m = req.method, p = url.pathname;
    if (m === 'GET' && p === '/api/health') return send(req, res, 200, { ok: true, app: 'drydock-safety', version, site: db.meta('site') || '', setup: db.userCount() === 0 });
    if (m === 'POST' && p === '/api/setup') return setup(req, res);
    if (m === 'POST' && p === '/api/login') return login(req, res);

    const me = authUser(req);
    if (m === 'POST' && p === '/api/logout') { db.dropSession(me.tokenHash); return send(req, res, 200, { ok: true }); }
    if (m === 'GET' && p === '/api/me') return send(req, res, 200, { me: meOf(me), site: db.meta('site') || '' });
    if (m === 'POST' && p === '/api/me/password') return changePassword(req, res, me);
    if (m === 'GET' && p === '/api/state') {
      // Somebody opens the site: the others see the name straight away.
      if (seen(me)) wakeAll();
      return send(req, res, 200, { seq, site: db.meta('site') || '', me: meOf(me), presence: presenceList(), ships: shipList() });
    }
    if (m === 'POST' && p === '/api/actions') {
      const b = await readJson(req);
      const list = Array.isArray(b.actions) ? b.actions : [b.action];
      if (!list.length || list.length > 200) throw new HttpError(400, 'invalid');
      const results = list.map((a) => runAction(me, a));
      if (results.some((r) => r.ok && !r.duplicate)) wakeAll();
      return send(req, res, 200, { seq, results });
    }
    if (m === 'GET' && p === '/api/updates') {
      const after = Number(url.searchParams.get('after'));
      if (!Number.isInteger(after) || after < 0) throw new HttpError(400, 'invalid');
      // Somebody new: the others see the name straight away.
      if (seen(me)) wakeAll();
      const ready = since(after);
      if (ready.reset || ready.events.length) return send(req, res, 200, { seq, presence: presenceList(), ...ready });
      const w = { req, res, after, userId: me.id, timer: setTimeout(() => answer(w), POLL_MS) };
      waiters.add(w);
      res.on('close', () => { clearTimeout(w.timer); waiters.delete(w); });
      return undefined;
    }
    if (m === 'GET' && p === '/api/journal') {
      need(me, 'admin', 'coordinator');
      const ship = url.searchParams.get('ship') || null, before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
      const limit = Math.max(1, Math.min(500, Number(url.searchParams.get('limit')) || 100));
      const items = db.journal(ship, before, limit).map((r) => ({ seq: r.seq, shipId: r.ship_id, type: r.type, user: r.user_name, at: r.at, fr: r.fr, en: r.en }));
      return send(req, res, 200, { items });
    }
    if (m === 'POST' && p === '/api/files') return uploadFile(req, res, me);
    const fm = /^\/api\/files\/([A-Za-z0-9_-]{1,64})$/.exec(p);
    if (m === 'GET' && fm) return getFile(req, res, fm[1]);
    if (m === 'GET' && p === '/api/users') { need(me, 'admin'); return send(req, res, 200, { users: db.users().map(pubUser) }); }
    if (m === 'POST' && p === '/api/users') { need(me, 'admin'); return createUser(req, res); }
    const um = /^\/api\/users\/([A-Za-z0-9_-]{1,64})$/.exec(p);
    if (m === 'PATCH' && um) { need(me, 'admin'); return updateUser(req, res, me, um[1]); }
    if (m === 'GET' && p === '/api/backup') { need(me, 'admin'); return backup(req, res); }
    throw new HttpError(404, 'not-found');
  }

  // ---------- the web app itself (the built dist folder) ----------
  const gzCache = new Map();
  function sendText(res, status, text) {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    res.end(text);
  }
  const statOf = (f) => { try { return fs.statSync(f); } catch (e) { return null; } };
  function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed');
    const base = staticDir && path.resolve(staticDir);
    if (!base || !statOf(path.join(base, 'index.html'))) return sendText(res, 404, 'DryDock Safety : interface non construite. Lancez npm run build, puis redémarrez le serveur.');
    let rel;
    try { rel = decodeURIComponent(pathname); } catch (e) { return sendText(res, 400, 'Bad request'); }
    let file = path.resolve(base, '.' + rel);
    if (file !== base && !file.startsWith(base + path.sep)) return sendText(res, 404, 'Not found');
    let st = statOf(file);
    if (st && st.isDirectory()) { file = path.join(file, 'index.html'); st = statOf(file); }
    if (!st) {
      // Unknown paths without an extension are screens of the app.
      if (/\.[A-Za-z0-9]+$/.test(rel)) return sendText(res, 404, 'Not found');
      file = path.join(base, 'index.html');
      st = statOf(file);
    }
    const ext = path.extname(file).toLowerCase(), type = MIME[ext] || 'application/octet-stream';
    const headers = { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' };
    if (ext === '.html') Object.assign(headers, { 'Content-Security-Policy': CSP, 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    let body = fs.readFileSync(file);
    if (body.length > 1024 && /^(text\/|application\/(json|manifest)|image\/svg)/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      const key = file + ':' + st.mtimeMs;
      if (!gzCache.has(key)) gzCache.set(key, zlib.gzipSync(body, { level: 9 }));
      body = gzCache.get(key);
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
    }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
    return undefined;
  }

  async function handle(req, res) {
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch (e) { return sendText(res, 400, 'Bad request'); }
    if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url.pathname);
    cors(req, res);
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return undefined; }
    try { await api(req, res, url); }
    catch (e) {
      if (res.headersSent) { res.destroy(); return undefined; }
      if (e instanceof HttpError) return send(req, res, e.status, { error: e.code });
      log.error && log.error(e);
      send(req, res, 500, { error: 'server' });
    }
    return undefined;
  }

  function close() {
    clearInterval(sweep);
    clearInterval(sessionSweep);
    [...waiters].forEach((w) => { clearTimeout(w.timer); waiters.delete(w); try { w.res.destroy(); } catch (e) {} });
  }

  return { handle, close, setupCode, runAction, state: () => ({ seq, ships: shipList() }) };
}
