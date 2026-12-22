// Every change to a vessel is a small action that can be sent over the network: { id, type, shipId,
// at, by, ...payload }. The same reducer runs in the browser, applied at once so the screen answers
// straight away, and on the site server, which keeps the reference copy and sends each action it
// accepts to every connected screen. Ids of new objects come from the device that creates them, the
// time and the author are stamped by the server, so both sides end up with the same vessel.
import { HAZARDS, STATUS, analyze, normalize, zoneTitle } from './model.js';
import { fmtMoney } from './i18n.js';
import { plateOf } from './plate.js';

const HOUR = 3600000;
const LAYOUTS = ['main', 'cabins', 'machinery', 'technical'];

// Roles of a site server account. 'guest' only exists in the demo without a server: no coordination
// code, so the access register is the one thing it can use.
export const ROLES = ['admin', 'coordinator', 'company', 'viewer'];
// A company account manages the zones that carry its company name, the access register and the gas
// tests. Permits, fire watch, lockouts, costs and vessels stay with the coordination.
const COMPANY = new Set(['zone.add', 'zone.update', 'zone.status', 'zone.remove', 'entry.in', 'entry.out', 'check.add']);
const OWN_ZONE = new Set(['zone.update', 'zone.status', 'zone.remove']);
const GUEST = new Set(['entry.in', 'entry.out']);

export class ActionError extends Error {
  constructor(code, detail) { super(detail ? code + ': ' + detail : code); this.code = code; this.detail = detail || null; }
}
const fail = (code, detail) => { throw new ActionError(code, detail); };

// Whether an author may run an action type, on a given zone when the action targets one.
export function may(by, type, zone) {
  const role = by && by.role;
  if (role === 'admin' || role === 'coordinator') return true;
  if (role === 'guest') return GUEST.has(type);
  if (role !== 'company' || !COMPANY.has(type)) return false;
  if (zone && OWN_ZONE.has(type)) return !!by.company && zone.company === by.company;
  return true;
}

// ---------- input checks: the server runs this on whatever a client sends ----------
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const ACTION_ID = /^[A-Za-z0-9_-]{8,64}$/;
const FILE_KEY = /^[A-Za-z0-9_:.-]{1,120}$/;
const DATA_IMAGE = /^data:image\/(svg\+xml|jpeg|png|webp)[;,]/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const obj = (v, what) => (isObj(v) ? v : fail('invalid', what || 'object'));
const list = (v, max, what) => (Array.isArray(v) && v.length <= max ? v : fail('invalid', what || 'list'));
const okId = (v, what) => (typeof v === 'string' && ID.test(v) ? v : fail('invalid', what || 'id'));
const num = (v, lo, hi, what) => { const n = Number(v); if (v === null || v === '' || !Number.isFinite(n)) fail('invalid', what || 'number'); return Math.max(lo, Math.min(hi, n)); };
const time = (v, what) => { const n = Number(v); if (!Number.isFinite(n) || n <= 0) fail('invalid', what || 'time'); return n; };
// Typed into a field key by key: kept as typed, only cut to length.
const text = (v, max) => (v == null ? '' : String(v)).slice(0, max);
// Entered once (a name, a valve): trimmed.
const line = (v, max) => text(v, max).trim();
const fileKey = (v) => (typeof v === 'string' && FILE_KEY.test(v) ? v : fail('invalid', 'file'));
const image = (v, max) => (typeof v === 'string' && v.length <= max && DATA_IMAGE.test(v) ? v : fail('invalid', 'image'));

// A random id long enough to be unique across a whole site journal (128 bits).
export function newActionId() {
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
export const isActionId = (v) => typeof v === 'string' && ACTION_ID.test(v);

// ---------- pure helpers on one vessel ----------
export const findZone = (s, zid) => { if (!s || !zid) return null; for (const d of s.decks) { const z = d.zones.find((x) => x.id === zid); if (z) return { zone: z, deck: d }; } return null; };
const zoneOf = (s, zid) => findZone(s, zid) || fail('not-found', 'zone');
const deckOf = (s, did) => s.decks.find((d) => d.id === did) || fail('not-found', 'deck');
const withZone = (s, zid, fn) => ({ ...s, decks: s.decks.map((d) => (d.zones.some((z) => z.id === zid) ? { ...d, zones: d.zones.map((z) => (z.id === zid ? fn(z) : z)) } : d)) });
// The log line takes the action's id and time, the name of its author when there is one, and the plate of the
// place it is about, written down so it stays right when the zone is renamed or deleted. f: { zone, deck }.
const addLog = (s, a, fr, en, f) => ({ ...s, log: [{ id: a.id, ts: a.at, fr, en, ...(f ? { place: plateOf(f.zone, f.deck) } : null), ...(a.by && a.by.name ? { by: a.by.name } : null) }, ...(s.log || [])].slice(0, 150) });
// Takes fire watches off their post, keeping their hours for the timesheet.
const freeFw = (s, at, pred) => {
  const log = [...(s.crew.fwLog || [])];
  const fireWatch = s.crew.fireWatch.map((f) => {
    if (f.status !== 'posted' || !pred(f)) return f;
    if (f.since) log.push({ name: f.name, zoneId: f.zoneId, from: f.since, to: at });
    return { ...f, status: 'available', zoneId: null, since: null };
  });
  return { ...s, crew: { ...s.crew, fireWatch, fwLog: log.slice(-200) } };
};
const allZoneIds = (s) => new Set(s.decks.flatMap((d) => d.zones.map((z) => z.id)));

// Why the gate of the access register stays shut, or null when the person may go in.
export function entryGate(zi) {
  const z = zi.zone;
  if (z.type === 'confined' && (!zi.atmo || zi.atmo.state !== 'ok')) return zi.atmo && zi.atmo.state === 'overdue' ? { fr: 'Test atmosphérique expiré', en: 'Atmospheric test expired' } : { fr: 'Aucun test atmosphérique valide', en: 'No valid atmospheric test' };
  if (z.type === 'hot' && !zi.fwHere.length) return { fr: 'Aucun fire watch posté sur la zone', en: 'No fire watch posted on the zone' };
  return null;
}

// A new zone, as the plan creates it, or as the AI reading of a plan proposes it.
function newZone(z0, by, fixed) {
  const type = HAZARDS[z0.type] ? z0.type : fail('invalid', 'hazard');
  const w = fixed ? 18 : num(z0.w, 4, 40), h = fixed ? 12 : num(z0.h, 4, 30);
  return { id: okId(z0.id), type, x: num(z0.x, 0, 100 - w), y: num(z0.y, 0, 100 - h), w, h,
    company: by && by.role === 'company' ? by.company : '', work: fixed ? '' : line(z0.work, 80), status: 'planned', crew: 2, permit: null, atmo: null, entries: [],
    ...(type === 'confined' ? { interval: 12, checks: [] } : {}) };
}
function newDeck(d0, by) {
  const d = obj(d0, 'deck');
  const room = (r) => { const o = obj(r, 'room'); return { x: num(o.x, -1000, 1000), y: num(o.y, -1000, 1000), w: num(o.w, 0, 1000), h: num(o.h, 0, 1000), fr: line(o.fr, 80) || '?', en: line(o.en, 80) || '?' }; };
  return { id: okId(d.id), name: line(d.name, 60) || 'Pont', layout: LAYOUTS.includes(d.layout) ? d.layout : 'main', planImage: null,
    aiRooms: d.aiRooms == null ? null : list(d.aiRooms, 12, 'rooms').map(room), zones: list(d.zones || [], 4, 'zones').map((z) => newZone(obj(z, 'zone'), by, false)) };
}

// A whole vessel sent by a coordinator (a new blank vessel or a sample): the fields every screen
// relies on are checked, and pictures may only be images.
function checkShip(raw) {
  const s = normalize(JSON.parse(JSON.stringify(obj(raw, 'ship'))));
  okId(s.id, 'ship');
  s.name = line(s.name, 60) || fail('invalid', 'name');
  const seen = new Set();
  list(s.decks, 40, 'decks');
  if (!s.decks.length) fail('invalid', 'decks');
  s.decks.forEach((d) => {
    okId(d.id, 'deck');
    if (typeof d.name !== 'string') fail('invalid', 'deck name');
    if (d.planImage != null) image(d.planImage, 4000000);
    list(d.zones, 400, 'zones').forEach((z) => {
      okId(z.id, 'zone');
      if (seen.has(z.id)) fail('invalid', 'duplicate zone');
      seen.add(z.id);
      if (!HAZARDS[z.type] || !STATUS[z.status]) fail('invalid', 'zone');
      ['x', 'y', 'w', 'h'].forEach((k) => { if (!Number.isFinite(z[k])) fail('invalid', 'zone ' + k); });
      if (z.permit != null) { obj(z.permit, 'permit'); if (z.permit.data != null) image(z.permit.data, 400000); }
      if (z.atmo != null) { obj(z.atmo, 'atmo'); if (z.atmo.data != null) image(z.atmo.data, 400000); }
      list(z.entries, 2000, 'entries');
      (z.checks ? list(z.checks, 2000, 'checks') : []).forEach((c) => { obj(c, 'check'); if (c.data != null) image(c.data, 400000); });
    });
  });
  list(s.crew.fireWatch, 200, 'fire watch').forEach((f) => { okId(obj(f).id, 'fire watch'); if (f.status !== 'available' && f.status !== 'posted') fail('invalid', 'fire watch'); });
  list(s.rentals, 500, 'rentals'); list(s.lockouts, 500, 'lockouts'); list(s.log, 150, 'log');
  return s;
}

// ---------- the actions ----------
// Each handler gets the vessel (null for a new one) and returns the vessel after the action, or null
// when the vessel is deleted. `out` collects what the caller needs to know, such as a refused entry.
const HANDLERS = {
  'ship.add': (s, a) => {
    if (s) fail('exists', 'ship');
    const ship = checkShip(a.ship);
    if (ship.id !== a.shipId) fail('invalid', 'ship');
    return ship;
  },
  'ship.remove': (s, a, out, ctx) => {
    if (ctx.shipCount != null && ctx.shipCount <= 1) fail('last-ship');
    return null;
  },
  'ship.update': (s, a) => {
    const p = obj(a.patch, 'patch'), n = { ...s };
    if ('name' in p) n.name = line(p.name, 60) || fail('invalid', 'name');
    if ('schedule' in p) {
      const q = obj(p.schedule, 'schedule'), sc = { ...s.schedule };
      if ('dockIn' in q) sc.dockIn = time(q.dockIn, 'dockIn');
      if ('undock' in q) sc.undock = time(q.undock, 'undock');
      if (sc.undock <= sc.dockIn) fail('invalid', 'schedule');
      n.schedule = sc;
    }
    if ('dock' in p) {
      const q = obj(p.dock, 'dock'), dk = { ...s.dock };
      const lim = { dockLength: [10, 600], dockWidth: [3, 150], shipLength: [20, 400], shipWidth: [5, 70] };
      Object.keys(lim).forEach((k) => { if (k in q) dk[k] = num(q[k], lim[k][0], lim[k][1], k); });
      n.dock = dk;
    }
    return n;
  },

  'deck.add': (s, a) => {
    const decks = list(a.decks, 8, 'decks').map((d) => newDeck(d, a.by));
    if (!decks.length) fail('invalid', 'decks');
    const ids = allZoneIds(s);
    decks.forEach((d) => {
      if (s.decks.some((x) => x.id === d.id)) fail('exists', 'deck');
      d.zones.forEach((z) => { if (ids.has(z.id)) fail('exists', 'zone'); ids.add(z.id); });
    });
    const n = { ...s, decks: [...s.decks, ...decks] };
    return a.source === 'ai' ? addLog(n, a, 'Plan lu par l’IA : ' + decks.length + (decks.length > 1 ? ' ponts créés' : ' pont créé'), 'Plan read by AI: ' + decks.length + (decks.length > 1 ? ' decks created' : ' deck created')) : n;
  },
  'deck.update': (s, a) => {
    const d = deckOf(s, a.deckId), p = obj(a.patch, 'patch'), patch = {};
    if ('name' in p) { const v = line(p.name, 60); if (v) patch.name = v; }
    if ('layout' in p) patch.layout = LAYOUTS.includes(p.layout) ? p.layout : fail('invalid', 'layout');
    if ('planImage' in p) patch.planImage = p.planImage == null ? null : image(p.planImage, 4000000);
    return { ...s, decks: s.decks.map((x) => (x.id === d.id ? { ...x, ...patch } : x)) };
  },
  'deck.remove': (s, a) => {
    const d0 = deckOf(s, a.deckId);
    if (s.decks.length <= 1) fail('last-deck');
    const ids = new Set(d0.zones.map((z) => z.id));
    return addLog(freeFw({ ...s, decks: s.decks.filter((d) => d.id !== d0.id) }, a.at, (fw) => ids.has(fw.zoneId)), a, 'Pont supprimé : ' + d0.name, 'Deck removed: ' + d0.name);
  },

  'zone.add': (s, a) => {
    const d = deckOf(s, a.deckId), z = newZone(obj(a.zone, 'zone'), a.by, true);
    if (a.by && a.by.role === 'company' && !a.by.company) fail('forbidden', 'company');
    if (findZone(s, z.id)) fail('exists', 'zone');
    return addLog({ ...s, decks: s.decks.map((x) => (x.id === d.id ? { ...x, zones: [...x.zones, z] } : x)) }, a, 'Zone créée : ' + HAZARDS[z.type].label.fr.toLowerCase(), 'Zone created: ' + HAZARDS[z.type].label.en.toLowerCase(), { zone: z, deck: d });
  },
  'zone.update': (s, a) => {
    const z = zoneOf(s, a.zoneId).zone, p = obj(a.patch, 'patch'), patch = {};
    if (!may(a.by, a.type, z)) fail('forbidden', 'zone');
    // Size first, then position, so the zone stays on the plan.
    if ('w' in p) patch.w = Math.min(num(p.w, 1, 100, 'w'), 100 - ('x' in p ? num(p.x, 0, 99, 'x') : z.x));
    if ('h' in p) patch.h = Math.min(num(p.h, 1, 100, 'h'), 100 - ('y' in p ? num(p.y, 0, 99, 'y') : z.y));
    if ('x' in p) patch.x = Math.min(num(p.x, 0, 99, 'x'), 100 - (patch.w ?? z.w));
    if ('y' in p) patch.y = Math.min(num(p.y, 0, 99, 'y'), 100 - (patch.h ?? z.h));
    if ('work' in p) patch.work = text(p.work, 120);
    if ('company' in p) {
      if (a.by && a.by.role === 'company' && p.company !== z.company) fail('forbidden', 'company');
      patch.company = text(p.company, 60);
    }
    if ('compartment' in p) patch.compartment = text(p.compartment, 60);
    if ('line' in p) patch.line = text(p.line, 60);
    if ('crew' in p) patch.crew = Math.round(num(p.crew, 1, 40, 'crew'));
    if ('interval' in p) patch.interval = num(p.interval, 1, 72, 'interval');
    return withZone(s, z.id, (x) => ({ ...x, ...patch }));
  },
  'zone.status': (s, a) => {
    const f = zoneOf(s, a.zoneId), z = f.zone, status = STATUS[a.status] ? a.status : fail('invalid', 'status');
    if (!may(a.by, a.type, z)) fail('forbidden', 'zone');
    if (z.status === status) return s;
    const t = zoneTitle(z, 'fr'), te = zoneTitle(z, 'en');
    const n = withZone(s, z.id, (x) => ({ ...x, status, doneAt: status === 'done' ? a.at : null }));
    if (status === 'done') return addLog(n, a, 'Travaux terminés : ' + t + (z.type === 'hot' ? '. Veille incendie de ' + s.costs.cooldown + ' min.' : ''), 'Work completed: ' + te + (z.type === 'hot' ? '. Fire watch stays ' + s.costs.cooldown + ' min.' : ''), f);
    if (status === 'progress') return addLog(n, a, 'Travaux démarrés : ' + t, 'Work started: ' + te, f);
    return addLog(n, a, 'Travaux replanifiés : ' + t, 'Work re-planned: ' + te, f);
  },
  'zone.remove': (s, a) => {
    const f = zoneOf(s, a.zoneId), z = f.zone;
    if (!may(a.by, a.type, z)) fail('forbidden', 'zone');
    const n = freeFw({ ...s, decks: s.decks.map((d) => ({ ...d, zones: d.zones.filter((x) => x.id !== z.id) })) }, a.at, (fw) => fw.zoneId === z.id);
    return addLog(n, a, 'Zone supprimée : ' + zoneTitle(z, 'fr'), 'Zone removed: ' + zoneTitle(z, 'en'), f);
  },

  'permit.set': (s, a) => {
    const f = zoneOf(s, a.zoneId), z = f.zone, p = obj(a.permit, 'permit');
    const name = line(p.name, 120) || 'permis', key = fileKey(p.key);
    return addLog(withZone(s, z.id, (x) => ({ ...x, permit: { name, key, validUntil: a.at + (s.costs.shift || 8) * HOUR } })), a, 'Permis importé : ' + name, 'Permit uploaded: ' + name, f);
  },
  'permit.remove': (s, a) => {
    const f = zoneOf(s, a.zoneId);
    return addLog(withZone(s, f.zone.id, (x) => ({ ...x, permit: null })), a, 'Permis retiré', 'Permit removed', f);
  },
  'permit.until': (s, a) => {
    const z = zoneOf(s, a.zoneId).zone, ts = time(a.validUntil, 'validUntil');
    return withZone(s, z.id, (x) => (x.permit ? { ...x, permit: { ...x.permit, validUntil: ts } } : x));
  },
  // A gas test sheet. Recorded without network, it keeps the time it was taken (never later than
  // when the server receives it) and says in the log that it came in late.
  'check.add': (s, a) => {
    const f = zoneOf(s, a.zoneId), z = f.zone, c = obj(a.check, 'check');
    if (z.type !== 'confined') fail('invalid', 'not confined');
    const cid = okId(c.id, 'check');
    if ((z.checks || []).some((x) => x.id === cid)) fail('exists', 'check');
    const check = { id: cid, ts: Math.min(c.ts == null ? a.at : time(c.ts, 'check time'), a.at), by: (a.by && a.by.name) || line(c.by, 60) || '—', fileName: line(c.fileName, 120), key: fileKey(c.key), synced: true };
    const n = withZone(s, z.id, (x) => ({ ...x, checks: [check, ...(x.checks || [])] }));
    return a.offline ? addLog(n, a, 'Test gaz reçu au retour du réseau', 'Gas test received once back online', f) : addLog(n, a, 'Test gaz enregistré', 'Gas test recorded', f);
  },

  // Access register. The gate is checked again here: the server can refuse an entry that the screen
  // allowed, and the refusal is logged. Once the server has decided, its answer travels with the
  // action ('refused') so every screen replays the same outcome.
  'entry.in': (s, a, out, ctx) => {
    const f = zoneOf(s, a.zoneId), z = f.zone, e = obj(a.entry, 'entry');
    const name = line(e.name, 60) || fail('invalid', 'name'), eid = okId(e.id, 'entry');
    const gate = 'refused' in a ? a.refused : entryGate(analyze(s, ctx.pending || [], a.at).info.get(z.id));
    out.refused = gate || null;
    if (gate) return addLog(s, a, 'Entrée refusée : ' + name + ' (' + gate.fr.toLowerCase() + ')', 'Entry refused: ' + name + ' (' + gate.en.toLowerCase() + ')', f);
    if ((z.entries || []).some((x) => x.id === eid)) fail('exists', 'entry');
    const entry = { id: eid, name, inAt: a.at, outAt: null };
    return addLog(withZone(s, z.id, (x) => ({ ...x, entries: [entry, ...(x.entries || [])] })), a, 'Entrée : ' + name, 'Checked in: ' + name, f);
  },
  'entry.out': (s, a) => {
    const f = zoneOf(s, a.zoneId), z = f.zone, e = (z.entries || []).find((x) => x.id === a.entryId) || fail('not-found', 'entry');
    if (e.outAt) return s;
    return addLog(withZone(s, z.id, (x) => ({ ...x, entries: x.entries.map((y) => (y.id === e.id ? { ...y, outAt: a.at } : y)) })), a, 'Sortie : ' + e.name, 'Checked out: ' + e.name, f);
  },

  'fw.add': (s, a) => {
    const f = obj(a.fw, 'fire watch'), name = line(f.name, 60) || fail('invalid', 'name'), fid = okId(f.id, 'fire watch');
    if (s.crew.fireWatch.some((x) => x.id === fid)) fail('exists', 'fire watch');
    return { ...s, crew: { ...s.crew, fireWatch: [...s.crew.fireWatch, { id: fid, name, status: 'available', zoneId: null, since: null }] } };
  },
  'fw.assign': (s, a) => {
    const f = s.crew.fireWatch.find((x) => x.id === a.fwId) || fail('not-found', 'fire watch'), at = zoneOf(s, a.zoneId), z = at.zone;
    let n = freeFw(s, a.at, (x) => x.id === f.id);
    n = { ...n, crew: { ...n.crew, fireWatch: n.crew.fireWatch.map((x) => (x.id === f.id ? { ...x, status: 'posted', zoneId: z.id, since: a.at } : x)) } };
    return addLog(n, a, 'Fire watch posté : ' + f.name, 'Fire watch posted: ' + f.name, at);
  },
  'fw.release': (s, a) => {
    const f = s.crew.fireWatch.find((x) => x.id === a.fwId) || fail('not-found', 'fire watch');
    if (f.status !== 'posted') return s;
    return addLog(freeFw(s, a.at, (x) => x.id === f.id), a, 'Fire watch libéré : ' + f.name, 'Fire watch released: ' + f.name, findZone(s, f.zoneId));
  },
  'fw.remove': (s, a) => {
    const f = s.crew.fireWatch.find((x) => x.id === a.fwId) || fail('not-found', 'fire watch');
    const n = freeFw(s, a.at, (x) => x.id === f.id);
    return { ...n, crew: { ...n.crew, fireWatch: n.crew.fireWatch.filter((x) => x.id !== f.id) } };
  },
  'crew.set': (s, a) => {
    const p = obj(a.patch, 'patch'), crew = { ...s.crew };
    if ('coordinator' in p) crew.coordinator = line(p.coordinator, 60);
    if ('assistant' in p) crew.assistant = line(p.assistant, 60);
    return { ...s, crew };
  },

  'costs.set': (s, a) => {
    const p = obj(a.patch, 'patch'), c = { ...s.costs };
    const lim = { labour: [0, 100000], fireWatch: [0, 100000], dockDay: [0, 100000000], shift: [1, 24], cooldown: [0, 240] };
    Object.keys(lim).forEach((k) => { if (k in p) c[k] = num(p[k], lim[k][0], lim[k][1], k); });
    if ('cooldown' in p) c.cooldown = Math.round(c.cooldown);
    if ('currency' in p) c.currency = /^[A-Z]{3}$/.test(p.currency) ? p.currency : fail('invalid', 'currency');
    return { ...s, costs: c };
  },
  'rental.add': (s, a) => {
    const r = obj(a.rental, 'rental'), rid = okId(r.id, 'rental'), name = line(r.name, 60) || fail('invalid', 'name');
    if ((s.rentals || []).some((x) => x.id === rid)) fail('exists', 'rental');
    const zoneId = typeof r.zoneId === 'string' && findZone(s, r.zoneId) ? r.zoneId : null;
    const rental = { id: rid, returnedAt: null, name, dayRate: Math.round(num(r.dayRate, 0, 10000000, 'rate')), zoneId, since: time(r.since, 'since') };
    return addLog({ ...s, rentals: [...(s.rentals || []), rental] }, a, 'Matériel loué : ' + name, 'Equipment hired: ' + name);
  },
  'rental.return': (s, a) => {
    const r = (s.rentals || []).find((x) => x.id === a.rentalId) || fail('not-found', 'rental');
    if (r.returnedAt) return s;
    return addLog({ ...s, rentals: s.rentals.map((x) => (x.id === r.id ? { ...x, returnedAt: a.at } : x)) }, a,
      'Matériel restitué : ' + r.name + ', ' + fmtMoney(r.dayRate, 'fr', s.costs.currency) + ' par jour en moins', 'Equipment returned: ' + r.name + ', ' + fmtMoney(r.dayRate, 'en', s.costs.currency) + ' a day saved');
  },
  // Valve lockouts, from the piping module: who locked which valve, and when it was released.
  'lock.add': (s, a) => {
    const l = obj(a.lock, 'lock'), lid = okId(l.id, 'lock'), valve = line(l.valve, 60) || fail('invalid', 'valve'), ln = line(l.line, 60) || null;
    if ((s.lockouts || []).some((x) => x.id === lid)) fail('exists', 'lock');
    if ((s.lockouts || []).some((x) => !x.releasedAt && x.valve === valve)) return s;
    const lock = { id: lid, valve, line: ln, by: (a.by && a.by.name) || s.crew.coordinator || '', at: a.at, releasedAt: null };
    return addLog({ ...s, lockouts: [lock, ...(s.lockouts || [])] }, a, 'Vanne consignée : ' + valve + (ln ? ' (' + ln + ')' : ''), 'Valve locked out: ' + valve + (ln ? ' (' + ln + ')' : ''));
  },
  'lock.release': (s, a) => {
    const l = (s.lockouts || []).find((x) => x.id === a.lockId) || fail('not-found', 'lock');
    if (l.releasedAt) return s;
    return addLog({ ...s, lockouts: s.lockouts.map((x) => (x.id === l.id ? { ...x, releasedAt: a.at } : x)) }, a, 'Vanne déconsignée : ' + l.valve, 'Valve lockout released: ' + l.valve);
  },
};
export const ACTION_TYPES = Object.keys(HANDLERS);

// How the site journal names each kind of change.
export const ACTION_LABELS = {
  'ship.add': { fr: 'Navire ajouté', en: 'Vessel added' }, 'ship.remove': { fr: 'Navire supprimé', en: 'Vessel deleted' }, 'ship.update': { fr: 'Navire modifié', en: 'Vessel edited' },
  'deck.add': { fr: 'Pont ajouté', en: 'Deck added' }, 'deck.update': { fr: 'Pont modifié', en: 'Deck edited' }, 'deck.remove': { fr: 'Pont supprimé', en: 'Deck deleted' },
  'zone.add': { fr: 'Zone créée', en: 'Zone created' }, 'zone.update': { fr: 'Zone modifiée', en: 'Zone edited' }, 'zone.status': { fr: 'Statut des travaux', en: 'Work status' }, 'zone.remove': { fr: 'Zone supprimée', en: 'Zone deleted' },
  'permit.set': { fr: 'Permis importé', en: 'Permit uploaded' }, 'permit.remove': { fr: 'Permis retiré', en: 'Permit removed' }, 'permit.until': { fr: 'Validité du permis', en: 'Permit validity' },
  'check.add': { fr: 'Test gaz', en: 'Gas test' }, 'entry.in': { fr: 'Entrée en zone', en: 'Check-in' }, 'entry.out': { fr: 'Sortie de zone', en: 'Check-out' },
  'fw.add': { fr: 'Fire watch ajouté', en: 'Fire watch added' }, 'fw.assign': { fr: 'Fire watch posté', en: 'Fire watch posted' }, 'fw.release': { fr: 'Fire watch libéré', en: 'Fire watch released' }, 'fw.remove': { fr: 'Fire watch retiré', en: 'Fire watch removed' },
  'crew.set': { fr: 'Coordination du chantier', en: 'Site coordination' }, 'costs.set': { fr: 'Tarifs', en: 'Rates' },
  'rental.add': { fr: 'Location ajoutée', en: 'Hire added' }, 'rental.return': { fr: 'Location restituée', en: 'Hire returned' },
  'lock.add': { fr: 'Vanne consignée', en: 'Valve locked out' }, 'lock.release': { fr: 'Vanne déconsignée', en: 'Valve released' },
};

// Applies one action to one vessel. Returns { ship, result }: ship is null when the action deletes the
// vessel. Throws an ActionError (invalid, forbidden, not-found, exists, last-ship, last-deck, unknown).
// ctx.pending: gas tests still waiting on this device, for the entry gate; ctx.shipCount: vessels on
// the site, so the last one is never deleted.
export function applyToShip(ship, action, ctx = {}) {
  const a = obj(action, 'action');
  const h = Object.prototype.hasOwnProperty.call(HANDLERS, a.type) ? HANDLERS[a.type] : fail('unknown', String(a.type));
  if (!Number.isFinite(a.at)) fail('invalid', 'at');
  okId(a.shipId, 'ship');
  if (!ship && a.type !== 'ship.add') fail('not-found', 'ship');
  if (!may(a.by, a.type)) fail('forbidden', a.type);
  const out = {};
  const next = h(ship, a, out, ctx);
  return { ship: next, result: out };
}

// Same, on the list of vessels.
export function applyAction(ships, action, ctx = {}) {
  const i = ships.findIndex((s) => s.id === action.shipId);
  const { ship, result } = applyToShip(i < 0 ? null : ships[i], action, { ...ctx, shipCount: ctx.shipCount ?? ships.length });
  if (i < 0) return { ships: ship ? [...ships, ship] : ships, result };
  if (!ship) return { ships: ships.filter((_, j) => j !== i), result };
  if (ship === ships[i]) return { ships, result };
  const next = ships.slice();
  next[i] = ship;
  return { ships: next, result };
}
