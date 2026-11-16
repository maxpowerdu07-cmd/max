// Vessels drawn from a real general arrangement: lookups and the mapping between metres and the
// 200 × 280 deck plan (bow at the top, starboard on the right). Zones stay stored as percentages
// of the plan, so the same numbers place them on the plan, in the 3D view and on the profile.
import { DECKS, DECK_KEYS, MAIN, waterline } from './rov1679.js';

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

// Deck outline as a polygon in metres: a shell deck follows the hull waterline at its height.
export function deckPolygon(d, n = 72) {
  const o = d.outline;
  if (o.pts) return o.pts;
  let wl = waterline(o.wl, n);
  if (o.from != null) {
    // Cut the shell at `from`, or carry it straight aft at full breadth over the tower.
    const k = wl.findIndex(([x]) => x >= o.from);
    if (k > 0) { const [a, ha] = wl[k - 1], [b, hb] = wl[k], h = ha + (hb - ha) * (o.from - a) / (b - a || 1); wl = [[o.from, h], ...wl.slice(k)]; }
    else if (k === 0 && o.from < wl[0][0]) wl = [[o.from, wl[0][1]], ...wl];
  }
  return [...wl.map(([x, h]) => [x, h]), ...wl.slice().reverse().map(([x, h]) => [x, -h])];
}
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

// Largest label that fits a w × h box (plan units): font size and orientation, or null.
export function fitLabel(text, w, h, max = 4.2, min = 2.2) {
  const n = Math.max(2, text.length), across = Math.min(max, (w - 1.2) / (0.56 * n), (h - 0.8) * 0.72);
  const along = Math.min(max, (h - 1.2) / (0.56 * n), (w - 0.8) * 0.72);
  if (across >= min && across >= along * 0.9) return { size: across, v: false };
  if (along >= min) return { size: along, v: true };
  return null;
}
