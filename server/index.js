// Starts the DryDock Safety site server: `npm run server`, or `node server/index.js`.
// Settings, all optional, as environment variables:
//   DD_PORT      port to listen on (8080)
//   DD_HOST      address to listen on (0.0.0.0: every network card)
//   DD_DATA      folder of the database (./data)
//   DD_STATIC    folder of the built web app (./dist)
//   DD_TLS_CERT  certificate and private key files (PEM) to serve HTTPS
//   DD_TLS_KEY
//   DD_ORIGINS   extra web addresses allowed to call the API, separated by commas
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDb } from './db.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const port = Number(env.DD_PORT) || 8080;
const host = env.DD_HOST || '0.0.0.0';
const dataDir = path.resolve(env.DD_DATA || path.join(root, 'data'));
const staticDir = path.resolve(env.DD_STATIC || path.join(root, 'dist'));
const origins = (env.DD_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const tls = env.DD_TLS_CERT && env.DD_TLS_KEY ? { cert: fs.readFileSync(env.DD_TLS_CERT), key: fs.readFileSync(env.DD_TLS_KEY) } : null;

const db = openDb(dataDir);
const app = createApp({ db, staticDir, origins, version, log: console });
const server = tls ? https.createServer(tls, app.handle) : http.createServer(app.handle);
// Live updates hold a request open for 25 seconds: keep the defaults above that.
server.requestTimeout = 120000;
server.keepAliveTimeout = 65000;

server.listen(port, host, () => {
  const scheme = tls ? 'https' : 'http';
  const addrs = host === '0.0.0.0' || host === '::'
    ? Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address)
    : [host];
  console.log('DryDock Safety ' + version + ', serveur du chantier');
  console.log('Données : ' + dataDir);
  console.log('Adresses : ' + [scheme + '://localhost:' + port, ...addrs.map((a) => scheme + '://' + a + ':' + port)].join('  '));
  const code = app.setupCode();
  if (code) {
    console.log('');
    console.log('Premier démarrage : ouvrez une des adresses ci-dessus et créez le compte administrateur.');
    console.log('Code d’installation : ' + code);
  }
});

function stop() {
  app.close();
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
