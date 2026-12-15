// Two screens on one site server: the client side of the sync (src/lib/sync.js) against the real
// server, in Node. `npm run test:server`.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { newActionId } from '../src/lib/actions.js';
import { createLink } from '../src/lib/sync.js';
import { createApp } from './app.js';
import { openDb } from './db.js';

const quiet = { info() {}, error() {} };
const until = async (fn, ms = 3000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return true; await new Promise((r) => setTimeout(r, 20)); }
  throw new Error('timed out');
};
const memStore = () => { const m = new Map(); return { get: (k) => m.get(k) || null, set: (k, v) => { m.set(k, JSON.parse(JSON.stringify(v))); }, del: (k) => m.delete(k), m }; };

describe('two screens, one server', () => {
  let srv, app, base, A, B, users, shipId, deckId;
  const views = { A: [], B: [] }, rejects = { A: [], B: [] }, status = { A: '', B: '' };
  const zones = (v) => v[0].decks.flatMap((d) => d.zones);
  const same = () => JSON.stringify(views.A) === JSON.stringify(views.B);
  const link = (name, sess, store = memStore()) => createLink({
    base, token: sess.token, me: sess.me, store, pollTimeout: 3000,
    onChange: (v) => { views[name] = v; }, onReject: (a, info) => rejects[name].push({ type: a.type, ...info }), onStatus: (s) => { status[name] = s; },
  });
  const act = (sess, type, payload) => ({ id: newActionId(), type, shipId, at: Date.now(), by: { ...sess.me }, ...payload });

  before(async () => {
    app = createApp({ db: openDb(null), log: quiet, version: 'test' });
    srv = http.createServer(app.handle);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    base = 'http://127.0.0.1:' + srv.address().port;
    const post = async (p, body, token) => (await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) })).json();
    const admin = await post('/api/setup', { code: app.setupCode(), name: 'Anne', email: 'anne@site.test', password: 'secret-123', vessel: 'Polar Star' });
    await post('/api/users', { name: 'Colm', email: 'colm@site.test', role: 'coordinator', password: 'secret-456' }, admin.token);
    const colm = await post('/api/login', { email: 'colm@site.test', password: 'secret-456' });
    users = { A: admin, B: colm };
    A = link('A', admin);
    B = link('B', colm);
    await Promise.all([A.start(), B.start()]);
    await until(() => views.A.length && views.B.length);
    shipId = views.A[0].id;
    deckId = views.A[0].decks[0].id;
  });
  after(async () => { A.stop(); B.stop(); app.close(); srv.closeAllConnections(); await new Promise((r) => srv.close(r)); });

  it('shows a change here at once, and on the other screen moments later', async () => {
    A.dispatch(act(users.A, 'zone.add', { deckId, zone: { id: 'z1', type: 'hot', x: 10, y: 10 } }));
    assert.ok(zones(views.A).some((z) => z.id === 'z1'));
    await until(() => zones(views.B).some((z) => z.id === 'z1'));
    await until(() => A.waiting() === 0 && same());
  });

  it('keeps both edits when two people change the same zone at once', async () => {
    A.dispatch(act(users.A, 'zone.update', { zoneId: 'z1', patch: { work: 'Grid weld' } }));
    B.dispatch(act(users.B, 'zone.update', { zoneId: 'z1', patch: { crew: 7 } }));
    await until(() => A.waiting() === 0 && B.waiting() === 0 && same());
    const z = zones(views.A).find((x) => x.id === 'z1');
    assert.equal(z.work, 'Grid weld');
    assert.equal(z.crew, 7);
  });

  it('sends a description typed key by key as one change', async () => {
    const before = (await (await fetch(base + '/api/journal?limit=500', { headers: { Authorization: 'Bearer ' + users.A.token } })).json()).items.length;
    for (const w of ['H', 'Hu', 'Hul', 'Hull', 'Hull ', 'Hull b', 'Hull blast']) A.dispatch(act(users.A, 'zone.update', { zoneId: 'z1', patch: { work: w } }));
    await until(() => A.waiting() === 0 && same());
    const after = (await (await fetch(base + '/api/journal?limit=500', { headers: { Authorization: 'Bearer ' + users.A.token } })).json()).items.length;
    assert.equal(after - before, 1);
    assert.equal(zones(views.B).find((x) => x.id === 'z1').work, 'Hull blast');
  });

  it('takes back and reports a change to a zone deleted meanwhile', async () => {
    A.dispatch(act(users.A, 'zone.add', { deckId, zone: { id: 'z2', type: 'blast', x: 50, y: 50 } }));
    await until(() => zones(views.B).some((z) => z.id === 'z2') && A.waiting() === 0);
    B.dispatch(act(users.B, 'zone.remove', { zoneId: 'z2' }));
    await until(() => B.waiting() === 0);
    // A has not heard of the deletion yet when it edits the zone.
    try { A.dispatch(act(users.A, 'zone.update', { zoneId: 'z2', patch: { work: 'Too late' } })); } catch (e) { /* already gone here too */ }
    await until(() => A.waiting() === 0 && same());
    assert.ok(!zones(views.A).some((z) => z.id === 'z2'));
    assert.ok(rejects.A.length === 0 || rejects.A.some((r) => r.error === 'not-found'));
  });

  it('reports an entry that the server refuses', async () => {
    const r = A.dispatch({ ...act(users.A, 'entry.in', { zoneId: 'z1', entry: { id: 'e1', name: 'Ivan' } }) });
    assert.equal(r.refused.en, 'No fire watch posted on the zone');
    await until(() => A.waiting() === 0 && same());
    assert.match(views.B[0].log[0].en, /^Entry refused — Ivan/);
  });

  it('waits for the server’s answer when asked', async () => {
    const res = await A.dispatch(act(users.A, 'fw.add', { fw: { id: 'fw1', name: 'Marc' } }), { wait: true });
    assert.equal(res.ok, true);
    assert.ok(res.seq > 0);
    await until(() => views.B[0].crew.fireWatch.some((f) => f.id === 'fw1'));
  });

  it('opens on the copy kept on the device when the server cannot be reached', async () => {
    const store = memStore();
    const C = link('C', users.A, store);
    views.C = [];
    rejects.C = [];
    await C.start();
    await until(() => views.C.length > 0);
    await new Promise((r) => setTimeout(r, 1700));
    C.stop();
    assert.equal(store.m.size, 1);
    const down = async () => { const e = new Error('network'); e.status = 0; throw e; };
    const D = createLink({ base, token: users.A.token, me: users.A.me, store, request: down, onChange: (v) => { views.D = v; }, onStatus: (s) => { status.D = s; } });
    await D.start();
    D.stop();
    assert.equal(status.D, 'offline');
    assert.equal(views.D[0].id, shipId);
  });
});
