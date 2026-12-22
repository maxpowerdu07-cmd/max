// The plate of a work zone: the place on board in the words the ship itself is marked with, so it reads
// the same in every language and matches the plate on the bulkhead. The compartment typed on the zone comes
// first, else the drawing gives it: the room or the equipment under the zone, the side of the hull, or the
// open deck.
import { geoDeck, plainRoomAt, roomAt, roomBounds, zoneMetres } from './geo.js';
import { roomsOf } from './hull.js';

const LONG = 16, MAX = 22;
// Abbreviations of the drawing that a plate spells out.
const SPELLED = { 'El. W/S': 'El. workshop', 'Em. gen.': 'Em. generator', 'O/A': 'Oxy-acetylene', HV: 'HV room', 'Mach.': 'Machinery', Azi: 'Azimuth', 'A-heel': 'Heeling tank', 'Settl.': 'FO settling', Grey: 'Grey water', 'Retract.': 'Retractable' };
const spell = (sn) => SPELLED[sn] || sn.replace(/^(\S+)( [PS])$/, (all, w, side) => (SPELLED[w] || w) + side);
const PASSAGE = new Set(['stair', 'hatch', 'line']);
const cut = (s) => (s.length > MAX ? s.slice(0, MAX - 1).trimEnd() + '…' : s);

// The marking of a room: its English name, or its short name when that one is too long for a plate.
export function marking(r) {
  const full = String(r.en || r.fr || '').replace(/\s*\(.*\)$/, '');
  return cut((full.length > LONG && r.sn ? spell(r.sn) : full).toUpperCase());
}

function overlap(r, f) {
  const b = roomBounds(r);
  return Math.max(0, Math.min(b.x1, f.x1) - Math.max(b.x0, f.x0)) * Math.max(0, Math.min(b.y1, f.y1) - Math.max(b.y0, f.y0));
}

export function plateOf(zone, deck) {
  const typed = String((zone && zone.compartment) || '').trim();
  if (typed) return cut(typed.toUpperCase());
  const name = cut(String((deck && deck.name) || '').toUpperCase());
  const g = geoDeck(deck);
  if (!g) { const r = deck ? plainRoomAt(roomsOf(deck), zone) : null; return r ? marking(r) : name; }

  const f = zoneMetres(g.m, zone), x = (f.x0 + f.x1) / 2, y = (f.y0 + f.y1) / 2, area = (f.x1 - f.x0) * (f.y1 - f.y0);
  // A room names the zone when it takes a fair share of it: the ship's bottom is not "moon pool".
  const r = roomAt(g.d, x, y, (q) => !PASSAGE.has(q.k) && (q.k === 'open' || overlap(q, f) > 0.2 * area));
  if (g.d.exterior) {
    if (r) return marking(r);
    const half = g.d.outline.half, i = half.findIndex(([px]) => px >= x), side = i < 0 ? 0 : half[i][1];
    return Math.abs(y) > side - 1 ? (y < 0 ? 'HULL P' : 'HULL S') : 'BOTTOM';
  }
  if (r && r.k !== 'open') return marking(r);
  // On an open deck, the gear the zone reaches names it: a crane, a winch, a capstan.
  const gear = g.d.rooms.filter((q) => q.k === 'equip' && !q.poly).map((q) => ({ q, s: overlap(q, f) })).filter((e) => e.s > 0.2).sort((a, b) => b.s - a.s)[0];
  return gear ? marking(gear.q) : r ? marking(r) : name;
}

// The sign on the plate: the work is stopped, something has to be put right, or nothing.
export const plateTone = (zi) => (!zi ? '' : zi.state === 'blocked' ? 'stop' : zi.state === 'attention' ? 'warn' : zi.state === 'done' ? 'done' : '');

// Width of a plate in pixels, from the advances of its typeface (Jost Black), for the drawings, which
// place plates before they are painted. `size` is the font size; the sign tile and the head count add to it.
const ADV = { A: 0.78, B: 0.73, C: 0.71, D: 0.76, E: 0.63, F: 0.58, G: 0.84, H: 0.83, I: 0.36, J: 0.38, K: 0.78, L: 0.57, M: 0.94, N: 0.8, O: 0.84, P: 0.67, Q: 0.91, R: 0.7, S: 0.67, T: 0.62, U: 0.75, V: 0.78, W: 1.11, X: 0.76, Y: 0.72, Z: 0.66, ' ': 0.3, '-': 0.23, '/': 0.66, '.': 0.34, ',': 0.33, '…': 1 };
export const PLATE_H = 1.62;
export function plateWidth(text, size, { tone, count } = {}) {
  let w = 0;
  for (const c of text) w += (ADV[c] || (/[0-9]/.test(c) ? 0.72 : 0.86)) + 0.012;
  return (w + 1 + (tone === 'stop' || tone === 'warn' ? 1.42 : 0) + (count ? 1.54 + 0.72 * String(count).length : 0)) * size;
}
