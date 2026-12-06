// The backup command (server/backup.js) on a database the server holds open. `npm run test:server`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';

const script = fileURLToPath(new URL('./backup.js', import.meta.url));
const run = (dataDir, ...args) => execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', script, ...args], { env: { ...process.env, DD_DATA: dataDir }, stdio: 'pipe' }).toString();

describe('backup command', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drydock-backup-'));
  const db = openDb(path.join(dir, 'data'));
  after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

  it('copies the database while the server holds it open', () => {
    db.setMeta('site', 'Forme 2, Brest');
    const out = path.join(dir, 'copies');
    fs.mkdirSync(out);
    assert.match(run(path.join(dir, 'data'), out), /^Sauvegarde : /);
    const [name] = fs.readdirSync(out);
    assert.match(name, /^drydock-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}\.db$/);
    const copy = new DatabaseSync(path.join(out, name), { readOnly: true });
    assert.equal(copy.prepare("SELECT value FROM meta WHERE key = 'site'").get().value, 'Forme 2, Brest');
    copy.close();
  });

  it('never writes over an existing file', () => {
    const file = path.join(dir, 'kept.db');
    fs.writeFileSync(file, 'old');
    assert.throws(() => run(path.join(dir, 'data'), file));
    assert.equal(fs.readFileSync(file, 'utf8'), 'old');
  });

  it('says so when there is no database', () => {
    assert.throws(() => run(path.join(dir, 'nothing-here'), dir), /Base introuvable/);
  });
});
