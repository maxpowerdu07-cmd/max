// Keeps this screen in step with the site server. The server's copy of every vessel is the base;
// the changes made here and not yet confirmed are replayed on top of it, so the screen answers at
// once and a change from someone else never wipes out one made here. Accepted changes come back
// through the live feed, refused ones are taken off the screen and reported. The last copy is kept on
// the device, so the site can still be read without network.
import { applyAction } from './actions.js';
import { request as httpRequest } from './api.js';
import { kvDel, kvGet, kvSet } from './idb.js';

// Changes typed key by key (a work description, a dragged zone) join the one still waiting to be
// sent on the same target, so the journal keeps one line per edit, not one per key.
const MERGE = { 'zone.update': 'zoneId', 'deck.update': 'deckId', 'costs.set': 'shipId', 'crew.set': 'shipId' };
const RETRYABLE = [502, 503, 504];

export const cacheKey = (base, userId) => 'site:' + (base || 'here') + ':' + userId;

export function createLink({
  base, token, me, getPending = () => [], onChange = () => {}, onStatus = () => {}, onPresence = () => {}, onMe = () => {},
  onReject = () => {}, onAuthLost = () => {}, request = httpRequest, store = { get: kvGet, set: kvSet, del: kvDel }, pollTimeout = 40000,
}) {
  let seq = 0, ships = [], view = [], outbox = [], status = 'connecting', stopped = false, ready = false;
  let flushTimer = null, flushing = false, saveTimer = null, pollCtl = null, wakeUp = null;
  const key = cacheKey(base, me.id);
  // A pause between two tries that wake() cuts short, when the device says the network is back.
  const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); wakeUp = () => { clearTimeout(t); r(); }; });

  const setStatus = (s) => { if (s !== status) { status = s; onStatus(s); } };
  const settle = (it, res) => { if (it.done) { it.done.forEach((f) => f(res)); it.done = null; } };
  // Sent changes that the base already contains.
  const dropConfirmed = () => { outbox = outbox.filter((it) => !(it.ack && it.ack <= seq)); };
  function replay() {
    let v = ships;
    for (const it of outbox) {
      try { v = applyAction(v, it.action, { pending: getPending() }).ships; } catch (e) { /* no longer applies here; the server will say so */ }
    }
    view = v;
    onChange(view);
  }
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { Promise.resolve(store.set(key, { seq, ships, at: Date.now() })).catch(() => {}); }, 1500);
  }
  function end() {
    stopped = true;
    if (wakeUp) wakeUp();
    clearTimeout(flushTimer);
    clearTimeout(saveTimer);
    if (pollCtl) pollCtl.abort();
    outbox.forEach((it) => settle(it, { ok: false, error: 'stopped' }));
  }
  function lost() { end(); onAuthLost(); }

  async function load() {
    const st = await request(base, token, 'GET', '/api/state', undefined, { timeout: 30000 });
    if (stopped) return;
    seq = st.seq;
    ships = st.ships.map((x) => x.ship);
    ready = true;
    dropConfirmed();
    replay();
    onPresence(st.presence || []);
    onMe(st.me, st.site);
    saveSoon();
  }

  function absorb(events) {
    for (const ev of events) {
      if (ev.seq <= seq) continue;
      try { ships = applyAction(ships, ev.action).ships; }
      catch (e) { load().catch(() => {}); return; } // out of step: take the server's copy again
      seq = ev.seq;
      const it = outbox.find((x) => x.action.id === ev.action.id);
      if (it) {
        if (ev.action.refused && !it.refusedHere) onReject(it.action, { refused: ev.action.refused });
        settle(it, { ok: true, seq: ev.seq, version: ev.version, refused: ev.action.refused });
        outbox = outbox.filter((x) => x !== it);
      }
    }
    dropConfirmed();
    replay();
    saveSoon();
  }

  function schedule(ms) { clearTimeout(flushTimer); if (!stopped) flushTimer = setTimeout(flush, ms); }
  async function flush() {
    if (flushing || stopped || !ready) return;
    const batch = outbox.filter((it) => !it.sent && !it.sending).slice(0, 100);
    if (!batch.length) return;
    flushing = true;
    batch.forEach((it) => { it.sending = true; });
    let retry = -1;
    try {
      const r = await request(base, token, 'POST', '/api/actions', { actions: batch.map((it) => it.action) }, { timeout: 30000 });
      setStatus('online');
      for (const res of r.results) {
        const it = outbox.find((x) => x.action.id === res.id);
        if (!it) continue;
        it.sending = false;
        if (res.ok) {
          it.sent = true;
          it.ack = res.seq;
          if (res.refused && !it.refusedHere) onReject(it.action, { refused: res.refused });
        } else {
          outbox = outbox.filter((x) => x !== it);
          onReject(it.action, { error: res.error });
        }
        settle(it, res);
      }
      dropConfirmed();
      replay();
    } catch (e) {
      batch.forEach((it) => { it.sending = false; });
      if (e.status === 401) { flushing = false; lost(); return; }
      if (e.status >= 400 && !RETRYABLE.includes(e.status)) {
        // The server will never take this batch: report it instead of trying forever.
        outbox = outbox.filter((it) => !batch.includes(it));
        batch.forEach((it) => { onReject(it.action, { error: e.code }); settle(it, { ok: false, error: e.code }); });
        replay();
      } else {
        setStatus('offline');
        retry = 4000;
      }
    }
    flushing = false;
    if (outbox.some((it) => !it.sent && !it.sending)) schedule(retry < 0 ? 0 : retry);
  }

  // Applies a change here at once and queues it for the server. Throws the reducer's ActionError when
  // the change cannot be made at all. With wait, resolves the server's answer instead.
  function dispatch(action, { wait = false } = {}) {
    const r = applyAction(view, action, { pending: getPending() });
    const last = outbox[outbox.length - 1], k = MERGE[action.type];
    let it;
    if (!wait && k && last && !last.sending && !last.sent && !last.done && last.action.type === action.type && last.action.shipId === action.shipId && last.action[k] === action[k]) {
      last.action = { ...last.action, at: action.at, patch: { ...last.action.patch, ...action.patch } };
      it = last;
    } else {
      it = { action, refusedHere: !!(r.result && r.result.refused) };
      outbox.push(it);
    }
    view = r.ships;
    onChange(view);
    schedule(k ? 500 : 0);
    if (!wait) return r.result;
    return new Promise((resolve) => { it.done = [resolve]; });
  }

  // Live feed: each request waits up to 25 s on the server for the next changes.
  async function loop() {
    let wait = 1000;
    while (!stopped) {
      try {
        if (!ready) await load();
        pollCtl = new AbortController();
        const r = await request(base, token, 'GET', '/api/updates?after=' + seq, undefined, { timeout: pollTimeout, signal: pollCtl.signal });
        if (stopped) return;
        setStatus('online');
        wait = 1000;
        if (r.presence) onPresence(r.presence);
        if (r.reset) await load();
        else if (r.events && r.events.length) absorb(r.events);
        if (outbox.some((it) => !it.sent && !it.sending)) schedule(0);
      } catch (e) {
        if (stopped) return;
        if (e.status === 401) { lost(); return; }
        setStatus('offline');
        await sleep(wait);
        wait = Math.min(15000, wait * 2);
      }
    }
  }

  async function start() {
    try {
      await load();
      setStatus('online');
    } catch (e) {
      if (stopped) return;
      if (e.status === 401) { lost(); return; }
      setStatus('offline');
      // Without network: the last copy kept on this device, read-only until the server answers.
      const c = await Promise.resolve(store.get(key)).catch(() => null);
      if (c && Array.isArray(c.ships) && !ready && !stopped) { seq = c.seq || 0; ships = c.ships; ready = true; replay(); }
    }
    loop();
  }

  // The network is back: try the server now rather than at the end of the current pause.
  function wake() {
    if (stopped) return;
    const w = wakeUp; wakeUp = null;
    if (w) w();
    if (outbox.some((it) => !it.sent && !it.sending)) schedule(0);
  }

  return {
    start,
    stop: end,
    dispatch,
    flush,
    wake,
    status: () => status,
    waiting: () => outbox.length,
    forget: () => Promise.resolve(store.del && store.del(key)).catch(() => {}),
  };
}
