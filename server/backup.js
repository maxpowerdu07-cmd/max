// Copies the site database, server running or not: `npm run backup -- <folder or file>`. For backups
// on a schedule (cron, Windows Task Scheduler). The copy is consistent (SQLite VACUUM INTO) and holds
// everything: accounts, vessels, journal, permits and gas test sheets.
// Same setting as the server: DD_DATA, folder of the database (./data).
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(path.resolve(process.env.DD_DATA || path.join(root, 'data')), 'drydock.db');
const stop = (text) => { console.error(text); process.exit(1); };

if (!fs.existsSync(source)) stop('Base introuvable : ' + source);
let target = path.resolve(process.argv[2] || '.');
if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  target = path.join(target, 'drydock-' + stamp + '.db');
}
if (fs.existsSync(target)) stop('Ce fichier existe déjà : ' + target);

const db = new DatabaseSync(source, { readOnly: true });
try { db.exec("VACUUM INTO '" + target.replace(/'/g, "''") + "'"); }
catch (e) { stop('Sauvegarde impossible : ' + e.message); }
finally { db.close(); }
console.log('Sauvegarde : ' + target);
