// Vessels drawn from a real general arrangement: lookups and the mapping between metres and the
// 200 × 280 deck plan (bow at the top, starboard on the right). Zones stay stored as percentages
// of the plan, so the same numbers place them on the plan, in the 3D view and on the profile.
import { DECKS, DECK_KEYS, MAIN, waterline } from './rov1679.js';
import { normKey } from './piping/search.js';

export const GEO = {
  rov1679: { id: 'rov1679', aft: -8.1, fwd: 80.7, E: 6.5, decks: DECKS, keys: DECK_KEYS, main: MAIN },
};
const K = (m) => 266 / (m.fwd - m.aft);

export const geoOf = (ship) => (ship && GEO[ship.model]) || null;
export function geoDeck(deck) {
  if (!deck || !deck.geo) return null;
  const [mid, key] = String(deck.geo).split(':'), m = GEO[mid], d = m && m.decks[key];
  return d ? { m, key, d } : null;
}

export const toPlan = (m, x, y) => [100 + y * m.E, 8 + (m.fwd - x) * K(m)];
export const fromPlan = (m, px, py) => [m.fwd - (py - 8) / K(m), (px - 100) / m.E];

// A room or zone rectangle in metres, as a plan rectangle in plan units.
export function planRect(m, x0, x1, y0, y1) {
  const [px0, py0] = toPlan(m, x1, y0), [px1, py1] = toPlan(m, x0, y1);
  return { x: px0, y: py0, w: px1 - px0, h: py1 - py0 };
}
const r1 = (v) => Math.round(v * 10) / 10;
// The zone that covers a rectangle in metres, in plan percentages.
export function zoneAt(m, x0, x1, y0, y1) {
  const p = planRect(m, x0, x1, y0, y1);
  return { x: r1(p.x / 2), y: r1(p.y / 2.8), w: r1(p.w / 2), h: r1(p.h / 2.8) };
}
// A zone's footprint in metres.
export function zoneMetres(m, z) {
  const [xa, ya] = fromPlan(m, z.x * 2, z.y * 2.8), [xb, yb] = fromPlan(m, (z.x + z.w) * 2, (z.y + z.h) * 2.8);
  return { x0: Math.min(xa, xb), x1: Math.max(xa, xb), y0: Math.min(ya, yb), y1: Math.max(ya, yb) };
}

// Deck outline as a polygon in metres: half-breadths carried to both sides, or the drawn polygon.
export const bothSides = (half) => [...half.map(([x, h]) => [x, -h]), ...half.slice().reverse().filter(([, h]) => h > 0)];
export const deckPolygon = (d) => d.outline.pts || bothSides(d.outline.half);
export const waterlinePolygon = (z, n = 72) => { const wl = waterline(z, n); return [...wl.map(([x, h]) => [x, h]), ...wl.slice().reverse().map(([x, h]) => [x, -h])]; };

export function planPath(m, pts) {
  return pts.map(([x, y], i) => { const [px, py] = toPlan(m, x, y); return (i ? 'L' : 'M') + px.toFixed(2) + ' ' + py.toFixed(2); }).join(' ') + ' Z';
}

// Room footprint: bounds in metres, plus the polygon when the room is not a rectangle.
export function roomBounds(r) {
  if (!r.poly) return { x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y1 };
  const xs = r.poly.map((p) => p[0]), ys = r.poly.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

// ---------- compartments of work zones (link with the piping module) ----------
// Rooms that are not compartments of their own: equipment footprints, stairs, hatches.
const NOT_COMPARTMENT = new Set(['equip', 'stair', 'hatch', 'line']);
function inPoly(pts, x, y) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const polyArea = (pts) => Math.abs(pts.reduce((s, [x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return s + x * y2 - x2 * y; }, 0)) / 2;

const holds = (r, x, y) => (r.poly ? inPoly(r.poly, x, y) : x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
// The smallest room of a drawn deck under a point (metres), among the rooms `accept` lets through.
export function roomAt(d, x, y, accept) {
  let best = null, area = Infinity;
  d.rooms.forEach((r) => {
    if (r.flat || !accept(r) || !holds(r, x, y)) return;
    const s = r.poly ? polyArea(r.poly) : (r.x1 - r.x0) * (r.y1 - r.y0);
    if (s < area) { area = s; best = r; }
  });
  return best;
}

// The room of the deck plan a work zone sits in: the smallest room under the zone's centre, on a
// drawn general arrangement or on rooms read from a plan by AI. {en, fr, sn, kind} or null.
export function zoneRoom(zone, deck) {
  if (!zone || !deck) return null;
  const g = geoDeck(deck);
  if (g) {
    const f = zoneMetres(g.m, zone);
    const r = roomAt(g.d, (f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, (x) => !NOT_COMPARTMENT.has(x.k));
    return r ? { en: r.en, fr: r.fr, sn: r.sn || null, kind: r.k } : null;
  }
  const r = plainRoomAt(deck.aiRooms || [], zone);
  return r ? { en: r.en, fr: r.fr, sn: null, kind: null } : null;
}
// The same on a deck without a general arrangement, whose rooms are boxes on the 200 × 280 plan.
export function plainRoomAt(rooms, zone) {
  const px = (zone.x + zone.w / 2) * 2, py = (zone.y + zone.h / 2) * 2.8;
  let best = null, area = Infinity;
  rooms.forEach((r) => { if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h && r.w * r.h < area) { area = r.w * r.h; best = r; } });
  return best;
}
// Names of a work zone's compartment: the one typed on the zone, else its room on the plan.
export function zoneCompartmentNames(zone, deck) {
  const typed = zone && zone.compartment ? String(zone.compartment).trim() : '';
  if (typed) return [typed];
  const r = zoneRoom(zone, deck);
  return r ? [r.en, r.fr, r.sn].filter(Boolean) : [];
}
// Kind of a drawn room ('tank', 'void', 'mach'…), found by any of its names on the vessel's plans.
export function roomKindByName(ship, name) {
  const m = geoOf(ship), k = normKey(name);
  if (!m || !k) return null;
  for (const key of m.keys) {
    const r = m.decks[key].rooms.find((x) => !x.flat && [x.en, x.fr, x.sn].some((n) => n && normKey(n) === k));
    if (r) return r.k;
  }
  return null;
}
// Room names of a deck plan, to suggest a compartment.
export function deckRoomNames(deck, lang) {
  const g = geoDeck(deck);
  const rooms = g ? g.d.rooms.filter((r) => !r.flat && !NOT_COMPARTMENT.has(r.k)) : (deck && deck.aiRooms) || [];
  return [...new Set(rooms.map((r) => (lang === 'bi' ? r.fr || r.en : r.en || r.fr)).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

// Largest label that fits a w × h box (plan units): font size and orientation, or null.
export function fitLabel(text, w, h, max = 4.2, min = 2.2) {
  const n = Math.max(2, text.length), across = Math.min(max, (w - 1.2) / (0.56 * n), (h - 0.8) * 0.72);
  const along = Math.min(max, (h - 1.2) / (0.56 * n), (w - 0.8) * 0.72);
  if (across >= min && across >= along * 0.9) return { size: across, v: false };
  if (along >= min) return { size: along, v: true };
  return null;
}
