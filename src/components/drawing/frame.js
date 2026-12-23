// What there is to draw of a vessel, in metres: its extent, its profile, and for each deck the line-work, the
// rooms to letter and its level. A vessel read from a general arrangement brings its own drawing; any other
// gets a plain hull of its length and beam, with the standard rooms of the deck or those read by the AI.
import { deckPolygon, fromPlan, geoDeck, geoOf, roomBounds, zoneMetres } from '../../lib/geo.js';
import { HULL_PATH, roomsOf } from '../../lib/hull.js';
import { MAIN } from '../../lib/rov1679.js';
import { PROFILE, SHELL } from './ship-profile.js';
import { deckArt } from './ship-decks.js';
import { plateOf } from '../../lib/plate.js';

export const FRAME = 0.6;            // frame spacing of the general arrangement, metres
export const FLOOR = -1.85;          // dock floor under the keel blocks, metres
const f2 = (v) => (Math.round(v * 100) / 100).toString();
const poly = (pts, close = true) => 'M' + pts.map(([x, y]) => f2(x) + ' ' + f2(y)).join('L') + (close ? 'Z' : '');

// Half-breadth of a deck at x, from its outline.
function halfAt(half, x) {
  if (!half) return Infinity;
  if (x <= half[0][0] || x >= half[half.length - 1][0]) return 0;
  for (let i = 1; i < half.length; i++) if (x <= half[i][0]) { const [a, ha] = half[i - 1], [b, hb] = half[i]; return ha + ((hb - ha) * (x - a)) / (b - a || 1); }
  return 0;
}
// The part of a room inside the shell, so its name sits where the room is drawn.
function visible(half, b) {
  if (!half) return b;
  const x0 = Math.max(b.x0, half[0][0]), x1 = Math.min(b.x1, half[half.length - 1][0]);
  if (x1 - x0 < 0.4) return null;
  let hb = Infinity; for (let i = 0; i <= 8; i++) hb = Math.min(hb, halfAt(half, x0 + 0.05 + ((x1 - x0 - 0.1) * i) / 8));
  const y0 = Math.max(b.y0, -hb), y1 = Math.min(b.y1, hb);
  return y1 - y0 < 0.4 ? null : { x0, x1, y0, y1 };
}
// A tapering room (fore peak, bosun store) is lettered in its wide aft part.
function letterBox(half, b) {
  const whole = visible(half, b), aft = visible(half, { ...b, x1: b.x0 + (b.x1 - b.x0) * 0.5 });
  const area = (r) => (r ? (r.x1 - r.x0) * (r.y1 - r.y0) : 0);
  return area(aft) > area(whole) ? aft : whole;
}

// ---------- the ROV vessel ----------
let rov = null;
function gaFrame(g) {
  if (rov) return rov;
  rov = { ga: true, m: g, x0: -9.2, x1: 81.6, top: 36.6, wl: 5.75, unit: 'frame', shell: poly(SHELL.map(([x, z]) => [x, -z])), profile: PROFILE, floor: [8, 68] };
  return rov;
}
const gaDecks = {};
// How far the drawing of a deck reaches past its shell, to port and to starboard: the launch frame of the ROV
// hangar swung out over the side, the scaffolding along the hull.
const REACH = { main: [13.6, 0], hull: [10.2, 10.2] };
// The ends of that drawing along the ship, with the flare of the decks above drawn round the bow.
const ENDS = { bridge: [33, 63.4], acc03: [32.9, 81.9], acc02: [33, 81.9], acc01: [32, 81.9], main: [-8.6, 78.1], tween: [-8.1, 78.1], tanktop: [-6.4, 78.1], btt: [-6.6, 75.8], hull: [-8.2, 78.1] };
function gaDeck(key, d) {
  if (gaDecks[key]) return gaDecks[key];
  const pts = deckPolygon(d), ys = pts.map((p) => Math.abs(p[1])), hb = Math.max(...ys);
  const rooms = d.rooms.filter((r) => !r.flat && r.k !== 'line').map((r) => ({ ...r, box: r.name || letterBox(d.outline.half, roomBounds(r)) })).filter((r) => r.box);
  const [port, stbd] = REACH[key] || [0, 0];
  return (gaDecks[key] = { key, art: deckArt(key), rooms, hb, half: d.outline.half, y0: -Math.max(hb, port), y1: Math.max(hb, stbd), x0: ENDS[key][0], x1: ENDS[key][1], z0: d.z0, z1: d.z1, exterior: !!d.exterior, ga: true });
}

// ---------- any other vessel ----------
const plain = new Map();
function plainFrame(ship) {
  const dock = ship.dock || {}, L = dock.shipLength || 100, B = dock.shipWidth || 20, key = L + '×' + B;
  if (plain.has(key)) return plain.get(key);
  const D = Math.max(6, Math.min(0.6 * B, 0.13 * L)), hull = plainHull(L, D).map(([x, z]) => [x, -z]), line = poly(hull);
  const fr = { ga: false, m: { aft: 0, fwd: L, E: 104 / B }, L, B, D, x0: -1, x1: L + 1, top: D * 1.22 + 3, wl: 0.62 * D, unit: 'm', shell: line, floor: [0.1 * L, 0.88 * L],
    profile: { skins: [line], waterline: `M${f2(0.004 * L)} ${f2(-0.62 * D)}H${f2(0.983 * L)}`, edge: `M0 ${f2(-D)}H${f2(0.82 * L)}`, hull: line } };
  plain.set(key, fr);
  return fr;
}
// The plain hull in metres from the stern: transom, flat keel, raked stem with a forecastle.
export function plainHull(L, D) {
  const q = (p0, p1, p2, n = 6) => Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, u = 1 - t; return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]; });
  return [[0, D * 1.1], [0, D * 0.45], ...q([0, D * 0.45], [0.03 * L, 0], [0.09 * L, 0]), [0.88 * L, 0], ...q([0.88 * L, 0], [0.975 * L, 0], [0.985 * L, D * 0.5]), [L, D * 1.22], [0.82 * L, D * 1.22], [0.82 * L, D * 1.1]];
}
const plainDecks = new WeakMap();
function plainDeck(deck, m) {
  const rooms0 = roomsOf(deck), kept = plainDecks.get(rooms0);
  if (kept && kept.m === m) return kept.deck;
  const pt = (px, py) => fromPlan(m, px, py), at = (px, py) => pt(px, py).map(f2).join(' ');
  const out = HULL_PATH.replace(/(-?\d+(?:\.\d+)?)[ ,]+(-?\d+(?:\.\d+)?)/g, (all, a, b) => at(+a, +b)), hb = 52 / m.E;
  let wall = '', fine = '';
  const rooms = rooms0.map((r) => {
    const [xa, ya] = pt(r.x, r.y), [xb, yb] = pt(r.x + r.w, r.y + r.h), b = { x0: Math.min(xa, xb), x1: Math.max(xa, xb), y0: Math.min(ya, yb), y1: Math.max(ya, yb) };
    const k = /citerne|ballast|soute|pic|tank|bunker|peak/i.test(r.fr + ' ' + r.en) ? 'tank' : 'room';
    wall += poly([[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]);
    if (k === 'tank') fine += poly([[b.x0, b.y0], [b.x1, b.y1]], false) + poly([[b.x1, b.y0], [b.x0, b.y1]], false);
    return { ...b, en: r.en, fr: r.fr, k, box: b };
  });
  const made = { key: null, art: { out, wall, line: '', fine, dash: '', dot: `M${f2(m.aft + 0.6)} 0H${f2(m.fwd - 0.6)}`, solid: '' }, rooms, hb, y0: -hb, y1: hb, x0: m.aft, x1: m.fwd, z0: null, z1: null, exterior: deck.layout === 'technical', ga: false };
  plainDecks.set(rooms0, { m, deck: made });
  return made;
}

// The part of a zone that shows inside the shell, where its plate may point to.
export function insideShell(d, f) {
  if (!d.half || d.exterior) return f;
  const x = (f.x0 + f.x1) / 2, part = visible(d.half, f), hb = halfAt(d.half, x) - 0.3;
  if (part) return part;
  const y0 = Math.max(f.y0, -hb), y1 = Math.min(f.y1, hb);
  return y1 > y0 ? { x0: x - 0.2, x1: x + 0.2, y0, y1 } : f;
}

// ---------- what the views use ----------
export function frameOf(ship) { const g = geoOf(ship); return g ? gaFrame(g) : plainFrame(ship); }

// The drawing of a deck, with its level on the profile ({z0, z1}, null when the drawing has none).
export function deckOf(ship, deck) {
  const fr = frameOf(ship), g = geoDeck(deck);
  if (g) return gaDeck(g.key, g.d);
  const d = plainDeck(deck, fr.m);
  if (fr.ga) return { ...d, z0: MAIN.depth, z1: MAIN.depth + 3, exterior: false };
  const lanes = plainLanes(ship), i = lanes.findIndex((x) => x.id === deck.id), h = fr.D / Math.max(1, lanes.length);
  return i < 0 ? d : { ...d, z0: fr.D - (i + 1) * h, z1: fr.D - i * h };
}
// Decks from top to bottom. A vessel without a general arrangement lists its decks from the bottom up,
// tanks and hull last.
const plainLanes = (ship) => { const tech = ship.decks.filter((x) => x.layout === 'technical'); return ship.decks.filter((x) => x.layout !== 'technical').reverse().concat(tech); };
export function decksDown(ship) {
  if (!geoOf(ship)) return plainLanes(ship);
  const z = (d) => { const g = geoDeck(d); return !g ? -2 : g.d.exterior ? -1 : g.d.z0; };
  return ship.decks.slice().sort((a, b) => z(b) - z(a));
}

// Where a zone shows on the profile: { kind: 'area' | 'scaffold', x0, x1, z0, z1, side, at: [x, z] }, the box
// it fills and the point its leader goes to. On an open deck the zone is a strip on the plating; round the
// crane it is the crane itself.
export function profilePlace(ship, deck, zone) {
  const fr = frameOf(ship), d = deckOf(ship, deck), f = zoneMetres(fr.m, zone);
  const x = (f.x0 + f.x1) / 2, y = (f.y0 + f.y1) / 2;
  if (!fr.ga) return { kind: 'area', x0: f.x0, x1: f.x1, z0: d.z0, z1: d.z1, at: [x, (d.z0 + d.z1) / 2] };
  const plate = plateOf(zone, deck);
  if (d.exterior) {
    if (plate === 'HULL P' || plate === 'HULL S') return { kind: 'scaffold', side: y < 0 ? -1 : 1, x0: f.x0, x1: f.x1, z0: FLOOR, z1: MAIN.depth + 0.4, at: [f.x0 + (f.x1 - f.x0) * (y < 0 ? 0.24 : 0.5), MAIN.depth + 1.4] };
    if (/^TUNNEL/.test(plate)) return { kind: 'area', x0: f.x0, x1: f.x1, z0: 1, z1: 4, at: [x, 2.5] };
    return { kind: 'area', x0: f.x0, x1: f.x1, z0: 0, z1: 0.75, at: [f.x0 + (f.x1 - f.x0) * 0.93, 0.4] };
  }
  if (plate === 'CRANE') return { kind: 'area', loose: true, x0: 8, x1: 14, z0: 11.4, z1: 22, at: [11.4, 18] };
  const open = d.z0 >= MAIN.depth && !d.rooms.some((r) => r.k !== 'open' && r.k !== 'equip' && !r.poly && r.x0 <= x && r.x1 >= x && r.y0 <= y && r.y1 >= y);
  return open ? { kind: 'area', loose: true, x0: f.x0, x1: f.x1, z0: d.z0, z1: d.z0 + 0.7, at: [x, d.z0 + 0.35] } : { kind: 'area', loose: d.z0 >= MAIN.depth, x0: f.x0, x1: f.x1, z0: d.z0, z1: d.z1, at: [x, (d.z0 + d.z1) / 2] };
}

// Scaffolding against the hull, seen from the side: standards, ledgers, a brace in every third bay, the guard
// rail above the last lift. Metres, z negated like the profile.
export function scaffold(x0, x1, top, floor = FLOOR) {
  const n = Math.max(1, Math.round((x1 - x0) / 2.5)), step = (x1 - x0) / n;
  let d = '';
  const lifts = []; for (let z = floor + 0.35; z <= top + 0.01; z += 2) lifts.push(z);
  for (let i = 0; i <= n; i++) d += `M${f2(x0 + i * step)} ${f2(-floor)}V${f2(-top - 1.1)}`;
  lifts.concat(top + 1).forEach((z) => { d += `M${f2(x0)} ${f2(-z)}H${f2(x1)}`; });
  for (let i = 0; i < n; i += 3) lifts.slice(0, -1).forEach((z, k) => { const a = x0 + i * step, b = a + step; d += k % 2 ? `M${f2(b)} ${f2(-z)}L${f2(a)} ${f2(-lifts[k + 1])}` : `M${f2(a)} ${f2(-z)}L${f2(b)} ${f2(-lifts[k + 1])}`; });
  return d;
}
// The same scaffolding from above: two rows of standards, the planks and the ties between them.
export function scaffoldPlan(x0, x1, y0, y1) {
  const n = Math.max(1, Math.round((x1 - x0) / 2.5)), step = (x1 - x0) / n, a = y0 + 0.2, b = y1 - 0.2, r = 0.13;
  let d = '';
  [a, a + (b - a) / 3, a + (2 * (b - a)) / 3, b].forEach((y) => { d += `M${f2(x0)} ${f2(y)}H${f2(x1)}`; });
  for (let i = 0; i <= n; i++) { const x = x0 + i * step; d += `M${f2(x)} ${f2(a)}V${f2(b)}`; [a, b].forEach((y) => { d += `M${f2(x - r)} ${f2(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`; }); }
  return d;
}
