// The site database: one SQLite file in the data folder. Vessels are stored whole, with a version
// number that goes up by one with every accepted action; the actions table is the site journal (who
// changed what, and when); files hold permits and gas test sheets.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  pass TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  device TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS ships (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  position INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS actions (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  action_id TEXT NOT NULL UNIQUE,
  ship_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  type TEXT NOT NULL,
  user_id TEXT,
  user_name TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL,
  fr TEXT,
  en TEXT,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS actions_ship ON actions(ship_id, seq);
CREATE TABLE IF NOT EXISTS files (
  key TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  ship_id TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  data BLOB NOT NULL
);
`;

export function openDb(dataDir) {
  let file = ':memory:';
  if (dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
    file = path.join(dataDir, 'drydock.db');
  }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  const q = (sql) => db.prepare(sql);
  const st = {
    metaGet: q('SELECT value FROM meta WHERE key = ?'),
    metaSet: q('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
    userCount: q('SELECT COUNT(*) AS n FROM users'),
    adminCount: q("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1"),
    userById: q('SELECT * FROM users WHERE id = ?'),
    userByEmail: q('SELECT * FROM users WHERE email = ?'),
    users: q('SELECT id, email, name, role, company, active, created_at FROM users ORDER BY active DESC, name COLLATE NOCASE'),
    userInsert: q('INSERT INTO users (id, email, name, role, company, pass, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'),
    userUpdate: q('UPDATE users SET email = ?, name = ?, role = ?, company = ?, active = ? WHERE id = ?'),
    userPass: q('UPDATE users SET pass = ? WHERE id = ?'),
    sessionInsert: q('INSERT INTO sessions (token_hash, user_id, created_at, last_seen, expires_at, device) VALUES (?, ?, ?, ?, ?, ?)'),
    session: q('SELECT s.token_hash, s.expires_at, s.last_seen, u.id, u.email, u.name, u.role, u.company, u.active FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?'),
    sessionTouch: q('UPDATE sessions SET last_seen = ?, expires_at = ? WHERE token_hash = ?'),
    sessionDelete: q('DELETE FROM sessions WHERE token_hash = ?'),
    sessionsOfUser: q('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?'),
    sessionsExpired: q('DELETE FROM sessions WHERE expires_at < ?'),
    ships: q('SELECT id, version, position, data FROM ships ORDER BY position'),
    shipInsert: q('INSERT INTO ships (id, version, position, data, updated_at) VALUES (?, ?, ?, ?, ?)'),
    shipUpdate: q('UPDATE ships SET version = ?, data = ?, updated_at = ? WHERE id = ?'),
    shipDelete: q('DELETE FROM ships WHERE id = ?'),
    lastSeq: q('SELECT COALESCE(MAX(seq), 0) AS n FROM actions'),
    actionById: q('SELECT seq, ship_id, version, data FROM actions WHERE action_id = ?'),
    actionInsert: q('INSERT INTO actions (action_id, ship_id, version, type, user_id, user_name, at, fr, en, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
    journal: q('SELECT seq, ship_id, type, user_name, at, fr, en FROM actions WHERE (? IS NULL OR ship_id = ?) AND seq < ? ORDER BY seq DESC LIMIT ?'),
    fileInsert: q('INSERT INTO files (key, mime, size, name, ship_id, created_by, created_at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
    file: q('SELECT mime, size, name, data FROM files WHERE key = ?'),
  };

  // Runs fn inside one transaction: either everything is written, or nothing.
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }

  return {
    raw: db,
    tx,
    close: () => db.close(),
    meta: (key) => { const r = st.metaGet.get(key); return r ? r.value : null; },
    setMeta: (key, value) => st.metaSet.run(key, String(value)),
    userCount: () => st.userCount.get().n,
    adminCount: () => st.adminCount.get().n,
    userById: (id) => st.userById.get(id),
    userByEmail: (email) => st.userByEmail.get(email),
    users: () => st.users.all(),
    addUser: (u) => st.userInsert.run(u.id, u.email, u.name, u.role, u.company || '', u.pass, u.createdAt),
    updateUser: (u) => st.userUpdate.run(u.email, u.name, u.role, u.company || '', u.active ? 1 : 0, u.id),
    setPassword: (id, pass) => st.userPass.run(pass, id),
    addSession: (s) => st.sessionInsert.run(s.hash, s.userId, s.at, s.at, s.expires, s.device || ''),
    session: (hash) => st.session.get(hash),
    touchSession: (hash, at, expires) => st.sessionTouch.run(at, expires, hash),
    dropSession: (hash) => st.sessionDelete.run(hash),
    // Signs a person out everywhere, except on the device given (keepHash).
    dropSessionsOf: (userId, keepHash) => st.sessionsOfUser.run(userId, keepHash || ''),
    dropExpiredSessions: (at) => st.sessionsExpired.run(at),
    ships: () => st.ships.all(),
    insertShip: (id, version, position, data, at) => st.shipInsert.run(id, version, position, data, at),
    updateShip: (id, version, data, at) => st.shipUpdate.run(version, data, at, id),
    deleteShip: (id) => st.shipDelete.run(id),
    lastSeq: () => st.lastSeq.get().n,
    actionById: (id) => st.actionById.get(id),
    addAction: (r) => Number(st.actionInsert.run(r.actionId, r.shipId, r.version, r.type, r.userId, r.userName, r.at, r.fr, r.en, r.data).lastInsertRowid),
    journal: (shipId, before, limit) => st.journal.all(shipId, shipId, before, limit),
    addFile: (f) => st.fileInsert.run(f.key, f.mime, f.size, f.name, f.shipId, f.createdBy, f.at, f.data),
    file: (key) => st.file.get(key),
  };
}
