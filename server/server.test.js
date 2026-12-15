// Site server tests: `npm run test:server` (Node's own test runner, no browser).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { newActionId } from '../src/lib/actions.js';
import { createApp } from './app.js';
import { openDb } from './db.js';

const quiet = { info() {}, error() {} };
let clock = Date.UTC(2026, 11, 7, 7, 0);
const now = () => clock;

async function boot(opts = {}) {
  const db = opts.db || openDb(opts.dataDir || null);
  const app = createApp({ db, now, log: quiet, version: 'test', ...opts });
  const srv = http.createServer(app.handle);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const stop = async () => { app.close(); srv.closeAllConnections(); await new Promise((r) => srv.close(r)); };
  return { db, app, srv, base, stop };
}
function client(base) {
  return async (method, p, { token, body, headers, raw } = {}) => {
    const h = { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers };
    if (body !== undefined && !raw) h['Content-Type'] = 'application/json';
    const res = await fetch(base + p, { method, headers: h, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
    const buf = Buffer.from(await res.arrayBuffer());
    let json = null;
    try { json = JSON.parse(buf.toString('utf8')); } catch (e) {}
    return { status: res.status, body: json, buf, headers: res.headers };
  };
}
const act = (shipId, type, payload) => ({ id: newActionId(), type, shipId, ...payload });

describe('site server', () => {
  let S, call, admin, coord, coord2, nord, steel, viewer, shipId;
  const send = async (token, ...actions) => (await call('POST', '/api/actions', { token, body: { actions } })).body;
  const ship = async (token) => (await call('GET', '/api/state', { token })).body.ships.find((s) => s.id === shipId);
  const zone = (s, zid) => s.ship.decks.flatMap((d) => d.zones).find((z) => z.id === zid);
  const login = async (email, password) => (await call('POST', '/api/login', { body: { email, password } })).body.token;

  before(async () => {
    S = await boot();
    call = client(S.base);
  });
  after(async () => { await S.stop(); });

  it('asks for the install code before creating the administrator', async () => {
    const h = await call('GET', '/api/health');
    assert.equal(h.body.setup, true);
    const code = S.app.setupCode();
    assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const bad = await call('POST', '/api/setup', { body: { code: 'AAAA-AAAA', name: 'Admin', email: 'admin@site.test', password: 'secret-123' } });
    assert.equal(bad.status, 403);
    const ok = await call('POST', '/api/setup', { body: { code: code.toLowerCase(), site: 'Chantier Nord', name: 'Anne Admin', email: 'Admin@Site.test', password: 'secret-123', vessel: 'Polar Star' } });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.me.role, 'admin');
    assert.equal(ok.body.me.email, 'admin@site.test');
    admin = ok.body.token;
    assert.equal((await call('POST', '/api/setup', { body: { code, name: 'X', email: 'x@site.test', password: 'secret-123' } })).status, 409);
    assert.equal(S.app.setupCode(), null);
    const st = await call('GET', '/api/state', { token: admin });
    assert.equal(st.body.site, 'Chantier Nord');
    assert.equal(st.body.ships.length, 1);
    assert.equal(st.body.ships[0].ship.name, 'Polar Star');
    shipId = st.body.ships[0].id;
  });

  it('creates personal accounts for each role', async () => {
    const mk = (name, email, role, company) => call('POST', '/api/users', { token: admin, body: { name, email, role, company, password: 'pass-' + name.toLowerCase() } });
    assert.equal((await mk('Cora', 'cora@site.test', 'coordinator')).status, 201);
    assert.equal((await mk('Colm', 'colm@site.test', 'coordinator')).status, 201);
    assert.equal((await mk('Piotr', 'piotr@nordweld.test', 'company', 'Nordweld Marine')).status, 201);
    assert.equal((await mk('Lena', 'lena@steel.test', 'company', 'Steelworks')).status, 201);
    assert.equal((await mk('Vic', 'vic@site.test', 'viewer')).status, 201);
    assert.equal((await mk('Nobody', 'nobody@site.test', 'company')).body.error, 'company-required');
    assert.equal((await mk('Cora2', 'CORA@site.test', 'viewer')).status, 409);
    assert.equal((await call('POST', '/api/users', { token: admin, body: { name: 'Short', email: 's@site.test', role: 'viewer', password: '123' } })).body.error, 'weak-password');
    const list = await call('GET', '/api/users', { token: admin });
    assert.equal(list.body.users.length, 6);
    assert.ok(list.body.users.every((u) => !('pass' in u)));
    coord = await login('cora@site.test', 'pass-cora');
    coord2 = await login('colm@site.test', 'pass-colm');
    nord = await login('piotr@nordweld.test', 'pass-piotr');
    steel = await login('lena@steel.test', 'pass-lena');
    viewer = await login('vic@site.test', 'pass-vic');
    assert.ok(coord && coord2 && nord && steel && viewer);
    assert.equal((await call('GET', '/api/users', { token: coord })).status, 403);
  });

  it('refuses a wrong password without saying whether the email exists', async () => {
    const a = await call('POST', '/api/login', { body: { email: 'cora@site.test', password: 'nope-nope' } });
    const b = await call('POST', '/api/login', { body: { email: 'ghost@site.test', password: 'nope-nope' } });
    assert.equal(a.status, 401);
    assert.deepEqual(a.body, b.body);
    assert.equal((await call('GET', '/api/state')).status, 401);
    assert.equal((await call('GET', '/api/state', { token: 'x'.repeat(43) })).status, 401);
  });

  it('applies the rights of each role on the server', async () => {
    const deckId = (await ship(coord)).ship.decks[0].id;
    let r = await send(coord, act(shipId, 'zone.add', { deckId, zone: { id: 'hot1', type: 'hot', x: 10, y: 10 } }), act(shipId, 'zone.add', { deckId, zone: { id: 'conf1', type: 'confined', x: 60, y: 60 } }));
    assert.ok(r.results.every((x) => x.ok));
    r = await send(coord, act(shipId, 'zone.update', { zoneId: 'hot1', patch: { company: 'Nordweld Marine', work: 'Grid weld' } }), act(shipId, 'zone.update', { zoneId: 'conf1', patch: { company: 'Steelworks' } }));
    assert.ok(r.results.every((x) => x.ok));
    assert.equal((await send(viewer, act(shipId, 'zone.update', { zoneId: 'hot1', patch: { work: 'x' } }))).results[0].error, 'forbidden');
    assert.equal((await send(steel, act(shipId, 'zone.update', { zoneId: 'hot1', patch: { work: 'x' } }))).results[0].error, 'forbidden');
    assert.equal((await send(nord, act(shipId, 'permit.set', { zoneId: 'hot1', permit: { name: 'p.jpg', key: 'f_x' } }))).results[0].error, 'forbidden');
    r = await send(nord, act(shipId, 'zone.add', { deckId, zone: { id: 'h2', type: 'height', x: 30, y: 30 } }), act(shipId, 'zone.update', { zoneId: 'hot1', patch: { crew: 5 } }));
    assert.ok(r.results.every((x) => x.ok));
    const s = await ship(viewer);
    assert.equal(zone(s, 'h2').company, 'Nordweld Marine');
    assert.equal(zone(s, 'hot1').crew, 5);
    assert.equal(s.ship.log[0].by, 'Piotr');
  });

  it('keeps both changes when two people edit the same zone at once', async () => {
    const v0 = (await ship(coord)).version;
    const [a, b] = await Promise.all([
      send(coord, act(shipId, 'zone.update', { zoneId: 'hot1', patch: { work: 'Moon pool weld' } })),
      send(coord2, act(shipId, 'zone.update', { zoneId: 'hot1', patch: { line: 'FO-201' } })),
    ]);
    assert.ok(a.results[0].ok && b.results[0].ok);
    const s = await ship(coord);
    assert.equal(s.version, v0 + 2);
    assert.equal(zone(s, 'hot1').work, 'Moon pool weld');
    assert.equal(zone(s, 'hot1').line, 'FO-201');
  });

  it('rejects a change to a zone deleted meanwhile, and applies a retried action once', async () => {
    const deckId = (await ship(coord)).ship.decks[0].id;
    await send(coord, act(shipId, 'zone.add', { deckId, zone: { id: 'tmp', type: 'blast', x: 40, y: 40 } }));
    await send(coord2, act(shipId, 'zone.remove', { zoneId: 'tmp' }));
    assert.equal((await send(coord, act(shipId, 'zone.update', { zoneId: 'tmp', patch: { work: 'late' } }))).results[0].error, 'not-found');
    const once = act(shipId, 'zone.update', { zoneId: 'hot1', patch: { crew: 6 } });
    const first = (await send(coord, once)).results[0];
    const again = (await send(coord, once)).results[0];
    assert.equal(again.duplicate, true);
    assert.equal(again.version, first.version);
    assert.equal((await ship(coord)).version, first.version);
  });

  it('checks the access gate itself and logs the refusal', async () => {
    const r = (await send(nord, act(shipId, 'entry.in', { zoneId: 'hot1', entry: { id: 'e1', name: 'Ivan' }, refused: null }))).results[0];
    assert.equal(r.ok, true);
    assert.equal(r.refused.en, 'No fire watch posted on the zone');
    const s = await ship(nord);
    assert.equal(zone(s, 'hot1').entries.length, 0);
    assert.match(s.ship.log[0].en, /^Entry refused — Ivan/);
    await send(coord, act(shipId, 'fw.add', { fw: { id: 'fw1', name: 'Marc' } }), act(shipId, 'fw.assign', { fwId: 'fw1', zoneId: 'hot1' }));
    const ok = (await send(nord, act(shipId, 'entry.in', { zoneId: 'hot1', entry: { id: 'e2', name: 'Ivan' } }))).results[0];
    assert.equal(ok.refused, null);
    assert.equal(zone(await ship(nord), 'hot1').entries[0].name, 'Ivan');
  });

  it('pushes each change to the other screens straight away', async () => {
    const { seq } = (await call('GET', '/api/state', { token: viewer })).body;
    const t0 = Date.now();
    const waiting = call('GET', '/api/updates?after=' + seq, { token: viewer });
    await new Promise((r) => setTimeout(r, 60));
    await send(coord, act(shipId, 'zone.status', { zoneId: 'hot1', status: 'progress' }));
    const res = (await waiting).body;
    assert.ok(Date.now() - t0 < 2000);
    const ev = res.events.find((e) => e.action.type === 'zone.status');
    assert.ok(ev);
    assert.equal(ev.shipId, shipId);
    assert.equal(ev.action.by.name, 'Cora');
    assert.equal(ev.action.at, clock);
    assert.ok(res.presence.some((p) => p.name === 'Vic'));
    assert.equal((await call('GET', '/api/updates?after=' + (res.seq + 50), { token: viewer })).body.reset, true);
  });

  it('shows someone who opens the site to the others straight away', async () => {
    assert.equal((await call('POST', '/api/users', { token: admin, body: { name: 'Nora', email: 'nora@site.test', role: 'viewer', password: 'pass-nora' } })).status, 201);
    const nora = await login('nora@site.test', 'pass-nora');
    const { seq } = (await call('GET', '/api/state', { token: viewer })).body;
    const t0 = Date.now();
    const waiting = call('GET', '/api/updates?after=' + seq, { token: viewer });
    await new Promise((r) => setTimeout(r, 60));
    await call('GET', '/api/state', { token: nora });
    const res = (await waiting).body;
    assert.ok(Date.now() - t0 < 2000);
    assert.deepEqual(res.events, []);
    assert.ok(res.presence.some((p) => p.name === 'Nora'));
  });

  it('stores permits and gas test sheets as files', async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 0xff, 0xd9]);
    const up = await call('POST', '/api/files', { token: steel, raw: jpeg, headers: { 'Content-Type': 'image/jpeg', 'X-File-Name': encodeURIComponent('fiche gaz.jpg'), 'X-Ship-Id': shipId } });
    assert.equal(up.status, 201);
    const got = await call('GET', '/api/files/' + up.body.key, { token: viewer });
    assert.equal(got.status, 200);
    assert.equal(got.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(got.buf, jpeg);
    assert.equal((await call('POST', '/api/files', { token: viewer, raw: jpeg, headers: { 'Content-Type': 'image/jpeg' } })).status, 403);
    assert.equal((await call('POST', '/api/files', { token: steel, raw: Buffer.from('<svg/>'), headers: { 'Content-Type': 'image/svg+xml' } })).status, 415);
    assert.equal((await call('POST', '/api/files', { token: steel, raw: Buffer.from('not a jpeg'), headers: { 'Content-Type': 'image/jpeg' } })).status, 400);
    assert.equal((await call('GET', '/api/files/' + up.body.key)).status, 401);
    const r = (await send(steel, act(shipId, 'check.add', { zoneId: 'conf1', check: { id: 'c1', ts: clock, key: up.body.key, fileName: 'fiche gaz.jpg' } }))).results[0];
    assert.equal(r.ok, true);
    assert.equal(zone(await ship(steel), 'conf1').checks[0].by, 'Lena');
  });

  it('keeps a journal of who changed what', async () => {
    const j = await call('GET', '/api/journal?limit=5&ship=' + shipId, { token: coord });
    assert.equal(j.status, 200);
    assert.equal(j.body.items.length, 5);
    assert.equal(j.body.items[0].type, 'check.add');
    assert.equal(j.body.items[0].user, 'Lena');
    assert.equal(j.body.items[0].en, 'Atmospheric check recorded');
    assert.equal((await call('GET', '/api/journal', { token: nord })).status, 403);
  });

  it('signs a person out when the account changes', async () => {
    const users = (await call('GET', '/api/users', { token: admin })).body.users;
    const lena = users.find((u) => u.email === 'lena@steel.test');
    assert.equal((await call('PATCH', '/api/users/' + lena.id, { token: admin, body: { active: false } })).status, 200);
    assert.equal((await call('GET', '/api/me', { token: steel })).status, 401);
    assert.equal((await call('POST', '/api/login', { body: { email: 'lena@steel.test', password: 'pass-lena' } })).status, 401);
    const me = (await call('GET', '/api/me', { token: admin })).body.me;
    assert.equal((await call('PATCH', '/api/users/' + me.id, { token: admin, body: { role: 'coordinator' } })).body.error, 'last-admin');
    assert.equal((await call('PATCH', '/api/users/' + me.id, { token: admin, body: { name: 'Anne A.' } })).status, 200);
    assert.equal((await call('GET', '/api/me', { token: admin })).body.me.name, 'Anne A.');
  });

  it('changes a password and signs out the other devices', async () => {
    const other = await login('cora@site.test', 'pass-cora');
    assert.equal((await call('POST', '/api/me/password', { token: coord, body: { current: 'wrong', password: 'new-pass-123' } })).status, 403);
    assert.equal((await call('POST', '/api/me/password', { token: coord, body: { current: 'pass-cora', password: 'new-pass-123' } })).status, 200);
    assert.equal((await call('GET', '/api/me', { token: other })).status, 401);
    assert.equal((await call('GET', '/api/me', { token: coord })).status, 200);
    assert.equal((await call('POST', '/api/logout', { token: coord })).status, 200);
    assert.equal((await call('GET', '/api/me', { token: coord })).status, 401);
  });

  it('only takes JSON, and lets the installed app call it', async () => {
    assert.equal((await call('POST', '/api/login', { raw: 'email=a', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status, 415);
    const pre = await fetch(S.base + '/api/state', { method: 'OPTIONS', headers: { Origin: 'tauri://localhost', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), 'tauri://localhost');
    const evil = await fetch(S.base + '/api/health', { headers: { Origin: 'https://evil.example' } });
    assert.equal(evil.headers.get('access-control-allow-origin'), null);
  });

  it('slows down repeated wrong passwords', async () => {
    for (let i = 0; i < 10; i++) await call('POST', '/api/login', { body: { email: 'piotr@nordweld.test', password: 'guess-' + i } });
    assert.equal((await call('POST', '/api/login', { body: { email: 'piotr@nordweld.test', password: 'pass-piotr' } })).status, 429);
    clock += 16 * 60000;
    assert.equal((await call('POST', '/api/login', { body: { email: 'piotr@nordweld.test', password: 'pass-piotr' } })).status, 200);
  });
});

describe('restart and the web app', () => {
  let dir;
  before(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-test-')); });
  after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('finds the vessels and their versions again after a restart', async () => {
    const dataDir = path.join(dir, 'data');
    let S = await boot({ dataDir });
    let call = client(S.base);
    const setup = await call('POST', '/api/setup', { body: { code: S.app.setupCode(), name: 'Admin', email: 'a@b.test', password: 'secret-123', sample: true } });
    const token = setup.body.token;
    let st = (await call('GET', '/api/state', { token })).body;
    const id = st.ships[0].id, z = st.ships[0].ship.decks.flatMap((d) => d.zones)[0];
    await call('POST', '/api/actions', { token, body: { actions: [act(id, 'zone.update', { zoneId: z.id, patch: { work: 'After restart' } })] } });
    const seq = (await call('GET', '/api/state', { token })).body.seq;
    S.db.close();
    await S.stop();
    S = await boot({ dataDir });
    call = client(S.base);
    st = (await call('GET', '/api/state', { token })).body;
    assert.equal(st.seq, seq);
    assert.equal(st.ships[0].version, 2);
    assert.equal(st.ships[0].ship.decks.flatMap((d) => d.zones).find((x) => x.id === z.id).work, 'After restart');
    assert.equal((await call('GET', '/api/updates?after=' + (seq - 1), { token })).body.reset, true);
    const bk = await call('GET', '/api/backup', { token });
    assert.equal(bk.status, 200);
    assert.equal(bk.buf.toString('latin1', 0, 15), 'SQLite format 3');
    S.db.close();
    await S.stop();
  });

  it('serves the built app, with its screens and a strict content policy', async () => {
    const web = path.join(dir, 'dist');
    fs.mkdirSync(path.join(web, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(web, 'index.html'), '<!doctype html><title>DryDock</title>' + ' '.repeat(2000));
    fs.writeFileSync(path.join(web, 'assets', 'app-1234.js'), 'console.log(1)');
    const S = await boot({ staticDir: web });
    try {
      const home = await fetch(S.base + '/plan');
      assert.equal(home.status, 200);
      const csp = home.headers.get('content-security-policy');
      assert.match(csp, /default-src 'self'/);
      // Every inline script of the real index.html is allowed by its hash, or the browser would block it.
      const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
      for (const [, code] of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
        assert.ok(csp.includes("'sha256-" + crypto.createHash('sha256').update(code).digest('base64') + "'"), 'inline script hash missing from the CSP');
      }
      assert.match(await home.text(), /DryDock/);
      const js = await fetch(S.base + '/assets/app-1234.js');
      assert.match(js.headers.get('cache-control'), /immutable/);
      assert.equal((await fetch(S.base + '/assets/missing.js')).status, 404);
      // A path that climbs out of the folder once decoded.
      const out = await new Promise((resolve) => http.get(S.base + '/%2e%2e%2f%2e%2e%2fetc%2fpasswd', (res) => { res.resume(); resolve(res.statusCode); }));
      assert.equal(out, 404);
    } finally { await S.stop(); }
  });
});
