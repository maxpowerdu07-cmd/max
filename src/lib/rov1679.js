// ROV support vessel: hull, decks and compartments measured on photos of its general arrangement.
// Lengths are metres forward of the aft perpendicular (frame 0, frames 600 mm apart), breadths metres from
// the centreline (+ starboard), heights metres above the base line. The line-work of the same drawing is in
// components/drawing (ship-profile.js, ship-decks.js). Tank numbers (WBT 1 to 4, counted from forward) are
// assumed, the drawing only says "water ballast".
import { curve } from './curve.js';

// A room between x0 and x1 (metres), breadth y0..y1. Kinds: room, cabin, tank, void, trunk, mach, equip, open, stair, hatch.
const B = (x0, x1, y0, y1, en, fr, k = 'room', sn) => ({ x0, x1, y0, y1, en, fr, k, sn });
// The same room on both sides: yIn..yOut measured outward from the centreline.
const side = (s, fr, d) => (d ? s && s.replace('#', d < 0 ? (/^WBT/.test(fr) ? 'P' : 'BB') : (/^WBT/.test(fr) ? 'S' : 'TB')) : s);
const names = (en, fr, sn, d) => [en.replace('#', d < 0 ? 'P' : 'S'), side(fr, fr, d), sn && sn.replace('#', d < 0 ? 'P' : 'S')];
const PS = (x0, x1, yIn, yOut, en, fr, k, sn) => [-1, 1].map((d) => { const [e, f, s] = names(en, fr, sn, d); return B(x0, x1, d < 0 ? -yOut : yIn, d < 0 ? -yIn : yOut, e, f, k, s); });
const Q = (poly, en, fr, k = 'room', sn) => ({ poly, en, fr, k, sn });
// The same outline on both sides; `at` is the place of its name [x0, x1, yIn, yOut] when the middle is cut away.
const PQ = (poly, en, fr, k, sn, at) => [-1, 1].map((d) => { const [e, f, s] = names(en, fr, sn, d), r = Q(poly.map(([x, y]) => [x, d * y]), e, f, k, s); return at ? { ...r, name: { x0: at[0], x1: at[1], y0: Math.min(d * at[2], d * at[3]), y1: Math.max(d * at[2], d * at[3]) } } : r; });

// Half-breadths of the decks as drawn: [x, half-breadth] from the aft end to the stem.
export const HALF = {
  main: [[-7.85, 7.6], [-2.75, 7.78], [2, 7.9], [8, 8], [50, 8], ...curve([[50, 8], [54, 7.86], [57.6, 7.38], [59.8, 6.92], [61.7, 6.46], [64, 5.74], [66.3, 4.87], [68.4, 3.94], [71.9, 2.06], [74.3, 0.72], [75.05, 0]], 4).slice(1)],
  tween: [...curve([[-6.5, 5.15], [-3.6, 6.05], [0, 6.8], [4, 7.3], [8, 7.64], [11, 7.86], [15, 8]], 3), [49, 8], ...curve([[49, 8], [51.4, 7.84], [53.5, 7.52], [57.5, 6.7], [60, 5.9], [62.3, 5.06], [65.4, 3.76], [68.4, 2.5], [70.6, 1.84], [73.3, 1.54], [76.2, 1.2], [77.5, 0.84], [78.1, 0]], 4).slice(1)],
  tanktop: [...curve([[-6.35, 5.18], [-3.6, 6.04], [2.4, 7.0], [6.6, 7.5], [14.4, 7.92], [21, 8]], 3), [41.9, 8], ...curve([[41.9, 8], [44.4, 7.92], [47.9, 7.46], [50.7, 6.86], [53.9, 6], [57.5, 4.96], [60, 4.24], [64, 3.1], [66, 2.52], [69.6, 1.64], [72, 1.08], [75.7, 0.26], [76.4, 0]], 3).slice(1)],
  btt: [...curve([[21, 5.7], [23.9, 6.6], [29.5, 7.7], [33.5, 8], [39.5, 8], [42.3, 7.82], [47.8, 7.26], [51, 6.5], [57.5, 4.86], [63.4, 3.04], [67.2, 1.92], [71.5, 0.86], [75.7, 0]], 4)],
  acc01: [[32, 7.95], [52, 7.95], ...curve([[52, 7.95], [58.6, 7.9], [60.6, 7.56], [62.7, 6.98], [65.5, 6.2], [69.2, 5.18], [71.9, 4.16], [74.65, 2.78], [76.8, 1.34], [77.8, 0.42], [78, 0]], 4).slice(1)],
  fcsle: [[41.4, 7.95], [60, 7.95], ...curve([[60, 7.95], [65, 7.88], [68.9, 7.2], [72.7, 6.02], [76.8, 4.4], [80, 2.72], [81.5, 1.1], [81.9, 0]], 5).slice(1)],
};
// Closed outline from half-breadths: port side to the bow, back down the starboard side.
const both = (h) => [...h.map(([x, y]) => [x, -y]), ...h.slice().reverse().filter(([, y]) => y > 0)];

// Waterlines of the moulded hull: [height, [[x, half-breadth], ...] from the aft end to the stem]. The flat
// raised stern (4.4 to 5.3 m) carries the azimuth thrusters aft of the skeg; the bulb's nose is at 6.3 m.
export const LOWER_WL = [
  [0, [[6.4, 0], [10, 1.9], [16, 3.8], [21, 5.0], [26, 6.2], [33, 7.1], [42, 7.1], [48, 6.3], [54, 4.7], [60, 3.0], [66, 1.3], [69.5, 0.3], [70, 0]]],
  [0.6, [[3.5, 0], [8, 1.9], [14, 3.9], [21, 5.5], [27, 6.9], [33.5, 7.7], [40, 7.7], [48, 6.9], [57.5, 4.4], [63.4, 2.6], [67.2, 1.5], [71, 0.4], [71.7, 0]]],
  [1.3, [[2.86, 0], [4.5, 0.9], [8, 2.3], [14, 4.2], [21, 5.9], [23.9, 6.7], [29.5, 7.75], [33.5, 8], [39.5, 8], [42.3, 7.82], [47.8, 7.26], [51, 6.5], [57.5, 4.86], [63.4, 3.04], [67.2, 1.92], [71.5, 0.86], [73.3, 0]]],
  [2.1, [[2.86, 0], [5, 1.6], [9, 3.4], [15, 5.5], [21, 7.0], [27, 7.85], [32, 8], [41, 8], [47.9, 7.36], [53.9, 5.8], [60, 4.0], [66, 2.3], [70, 1.35], [74, 0.6], [74.95, 0]]],
  [2.75, [[3.35, 0], [5, 2.2], [8, 4.2], [13, 6.2], [19, 7.6], [23, 8], [41.9, 8], [44.4, 7.92], [47.9, 7.46], [50.7, 6.86], [53.9, 6], [57.5, 4.96], [60, 4.24], [64, 3.1], [66, 2.52], [69.6, 1.64], [72, 1.2], [75, 0.7], [75.95, 0]]],
  [3.7, [[3.4, 0], [4.2, 2.6], [6.5, 4.9], [11, 6.8], [17, 7.8], [21, 8], [43, 8], [50, 7.4], [57.5, 5.5], [62, 4.1], [66, 2.8], [69.6, 1.85], [73, 1.4], [76, 0.9], [76.9, 0]]],
  [4.42, [[2.1, 0], [2.4, 3.4], [4.5, 5.6], [9, 7.1], [15, 7.9], [45, 8], [51, 7.6], [57.5, 5.95], [62.3, 4.4], [66, 3.05], [70, 1.85], [74, 1.45], [76.6, 0.95], [77.5, 0]]],
  [5.3, [[-6.6, 4.9], [-3.6, 5.75], [0, 6.5], [5, 7.2], [11, 7.75], [16, 8], [47, 8], [53.5, 7.3], [57.5, 6.4], [62.3, 4.8], [68.4, 2.3], [71, 1.7], [75, 1.35], [77.3, 0.8], [78, 0]]],
  [6.1, [[-6.85, 5.4], [-3.6, 6.15], [0, 6.85], [4, 7.35], [8, 7.66], [11, 7.86], [15, 8], [49, 8], [53.5, 7.52], [57.5, 6.7], [62.3, 5.06], [65.4, 3.76], [68.4, 2.5], [70.6, 1.84], [73.3, 1.54], [76.2, 1.2], [77.5, 0.84], [78.25, 0]]],
  [7.2, [[-7.25, 6.4], [-3, 7.0], [3, 7.6], [9, 7.95], [49, 8], [54, 7.65], [58, 6.9], [62.3, 5.6], [66.5, 4.0], [69.5, 2.5], [72.5, 1.6], [75.5, 1.05], [77, 0.6], [77.7, 0]]],
  [7.75, [[-7.45, 6.8], [-2, 7.4], [5, 7.85], [10, 8], [50, 8], [57.6, 7.15], [62.3, 5.9], [66.3, 4.4], [69.5, 2.8], [72.5, 1.35], [74, 0.5], [74.5, 0]]],
  [9.1, HALF.main],
];
// Shell plating above the main deck, from the deck house to the forecastle.
export const UPPER_WL = [
  [9.1, [[40, 8], ...HALF.main.filter(([x]) => x > 40)]],
  [10.6, [[40, 8], [54, 7.95], [60, 7.4], [65.5, 5.9], [69.2, 4.7], [71.9, 3.4], [74.6, 1.7], [76.6, 0]]],
  [12.1, [[40, 8], ...HALF.acc01.filter(([x]) => x > 40)]],
  [13.6, [[40, 8], [60, 8], [65.5, 7.1], [69.2, 6.1], [72.7, 4.9], [75.7, 3.3], [78.6, 1.4], [79.7, 0]]],
  [15.1, [[40, 8], ...HALF.fcsle.filter(([x]) => x > 42)]],
];

const hbOn = (pts, x) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, ha] = pts[i - 1], [b, hb] = pts[i]; return ha + (hb - ha) * (x - a) / (b - a || 1); }
  return 0;
};
// Waterline at height z, sampled at n + 1 points from its aft end to the stem: [[x, half-breadth], ...].
export function waterline(z, n = 64) {
  const table = z > 9.1 ? UPPER_WL : LOWER_WL;
  let i = table.findIndex(([h]) => h >= z); if (i < 0) i = table.length - 1; if (i === 0) i = 1;
  const [za, A] = table[i - 1], [zb, C] = table[i], u = Math.max(0, Math.min(1, (z - za) / (zb - za)));
  const out = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, xa = A[0][0] + (A[A.length - 1][0] - A[0][0]) * t, xb = C[0][0] + (C[C.length - 1][0] - C[0][0]) * t;
    out.push([xa + (xb - xa) * u, hbOn(A, xa) + (hbOn(C, xb) - hbOn(A, xa)) * u]);
  }
  return out;
}
// Half-breadth of the hull at (x, z), 0 outside it.
export function halfBreadth(x, z) {
  const wl = waterline(z, 96);
  if (x < wl[0][0] || x > wl[wl.length - 1][0]) return 0;
  return hbOn(wl, x);
}

// Wheelhouse: outer line of the windows and inner wall. Deck houses, extruded between two heights.
export const WINDOWS = [[43.6, -3.54], [46.56, -4.6], [46.5, -8.0], [52.6, -8.0], [54.1, -5.56], [57.4, -5.56], [60.25, -2.3], [60.25, 2.32], [57.4, 5.58], [54.15, 5.58], [52.7, 8.0], [46.6, 8.0], [46.58, 4.62], [43.6, 3.56]];
export const WHEELHOUSE = [[44.52, -3.0], [47.5, -4.14], [47.44, -7.12], [52.1, -7.12], [53.76, -4.73], [57.06, -4.73], [59.46, -2.02], [59.46, 2.04], [57.06, 4.74], [53.8, 4.74], [52.16, 7.14], [47.44, 7.14], [47.54, 4.16], [44.5, 3.02]];
export const HOUSE = [[42.46, -6.24], [63.04, -6.24], [64.72, -3.42], [64.72, 3.44], [63.04, 6.3], [42.46, 6.3]];
export const BRIDGE = [[42.42, -6.25], [45.48, -6.25], [45.78, -8.37], [52.68, -8.37], [54.02, -6.25], [61.3, -6.25], [63.1, -3.4], [63.1, 3.42], [61.44, 6.26], [54.1, 6.26], [52.9, 8.34], [45.94, 8.34], [45.6, 6.26], [42.42, 6.26]];
export const TOP03 = [[41.45, -7.95], [65.4, -7.95], [67.25, -7.68], [69.4, -3.3], [69.4, 3.3], [67.25, 7.68], [65.4, 7.95], [41.45, 7.95]];
export const BLOCKS = [
  { key: 'house02', z0: 15.1, z1: 18.3, pts: [[47.4, -7.95], [64.9, -7.95], [69.0, -7.16], [70.86, -3.3], [70.86, 3.24], [68.9, 7.14], [64.9, 7.95], [46.2, 7.95], [46.2, -0.56], [47.4, -0.56]] },
  { key: 'house01', z0: 9.1, z1: 15.1, pts: [[41.4, -7.95], [44, -7.95], [44, 7.95], [41.4, 7.95]] },
  { key: 'top03', z0: 18.3, z1: 18.5, pts: TOP03 },
  { key: 'house03', z0: 18.5, z1: 21.2, pts: HOUSE },
  { key: 'topbridge', z0: 21.2, z1: 21.4, pts: BRIDGE },
  { key: 'wheelhouse', z0: 21.4, z1: 25.05, pts: WINDOWS },
  { key: 'ops', z0: 16.9, z1: 20.0, pts: [[32.94, -8.05], [41.36, -8.05], [41.36, -3.36], [32.94, -3.36]] },
];

// Main dimensions and class.
export const MAIN = {
  loa: 88.8, lpp: 78.15, beam: 16.0, depth: 9.1, draught: 7.0, persons: 66, deckArea: 630,
  fuel: 914, freshWater: 671, waterBallast: 1168,
  cls: 'DNV 1A1, DYNPOS-AUTR, EO, DK(+), CLEAN, COMF-V(3), NAUT-OSV',
};

// Azimuth thruster wells, cut out of the aft ballast tanks.
const well = Array.from({ length: 13 }, (_, i) => { const t = Math.PI * (1 - i / 12); return [-0.56 + 2.08 * Math.cos(t), 3.6 - 2.08 * Math.sin(t)]; });

// Decks, top to bottom. outline: half-breadths of a shell deck, or a polygon.
export const DECKS = {
  bridge: {
    en: 'Bridge deck', fr: 'Pont passerelle', z0: 21.4, z1: 25.05, outline: { pts: BRIDGE },
    rooms: [
      Q(WHEELHOUSE, 'Wheelhouse', 'Timonerie', 'room'),
      B(45.08, 48.66, -2.38, 2.5, 'Aft console (DP, ROV)', 'Pupitre arrière (DP, ROV)', 'equip', 'Aft console'),
      B(55.5, 58.3, -3.9, 3.9, 'Fwd console (navigation)', 'Pupitre avant (navigation)', 'equip', 'Fwd console'),
      B(47.8, 49.5, -5.7, -4.8, 'Stair down', 'Escalier', 'stair'),
      B(50.26, 52.24, 2.04, 3.08, 'WC', 'WC'),
    ],
  },
  acc03: {
    en: '03 accommodation deck', fr: 'Pont aménagements 03', z0: 18.45, z1: 21.2, outline: { pts: [[32.94, -8.05], [41.45, -8.05], ...TOP03.slice(1), [41.45, 3.6], [33.05, 3.6]] },
    rooms: [
      B(32.94, 41.36, -8.05, -3.36, 'Online room (ROV control)', 'Salle ROV (online)', 'room', 'Online room'),
      B(33.05, 40.05, -3.36, 3.6, 'LARS tower top', 'Haut de la tour LARS', 'equip', 'LARS'),
      B(43, 45.6, -5.76, -0.52, 'Hospital', 'Infirmerie'),
      B(45.6, 48.82, -5.76, -0.52, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      B(48.82, 50.3, -5.76, -0.52, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      B(50.3, 53.6, -5.76, -3.4, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      B(50.32, 53.5, -3.2, -0.64, 'Engine casing', 'Encaissement machine', 'trunk', 'Casing'),
      B(53.6, 56.2, -5.76, -0.52, '3rd engineer', '3e mécanicien', 'cabin', '3rd Eng.'),
      B(56.2, 58.92, -5.76, -0.52, '2nd engineer', '2e mécanicien', 'cabin', '2nd Eng.'),
      B(60.08, 63.92, -5.76, -0.52, 'Chief engineer', 'Chef mécanicien', 'cabin', 'Chief Eng.'),
      B(43, 63.9, -0.52, 0.62, 'Corridor', 'Coursive', 'open'),
      B(43, 45.58, 0.62, 5.86, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      B(46.76, 48.82, 0.62, 5.86, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      B(48.82, 50.3, 0.62, 5.86, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      B(50.34, 53.94, 0.76, 3.06, 'Stair', 'Escalier', 'stair'),
      B(54.6, 56.2, 0.62, 5.86, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      B(56.2, 58.92, 0.62, 3.5, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      B(60.08, 63.92, 0.62, 5.86, 'Captain', 'Commandant', 'cabin', 'Capt.'),
      B(64.72, 69.4, -3.9, 7.8, 'Open deck', 'Pont découvert', 'open'),
    ],
  },
  acc02: {
    en: '02 accommodation deck', fr: 'Pont aménagements 02', z0: 15.1, z1: 18.3, outline: { pts: [[33.05, -7.95], ...both(HALF.fcsle), [41.4, 3.6], [33.05, 3.6]] },
    rooms: [
      B(33.05, 40.05, -3.6, 3.6, 'LARS tower', 'Tour LARS', 'equip', 'LARS'),
      B(38.9, 41.3, -7.5, -3.7, 'Electrical workshop', 'Atelier électrique', 'room', 'El. W/S'),
      B(42.24, 45.24, 0.82, 6.3, 'ROV umbilical winch', 'Treuil ombilical ROV', 'equip', 'ROV winch'),
      B(46.2, 47.4, 4.46, 7.95, 'Vent rooms', 'Locaux ventilation', 'room', 'Vent'),
      B(47.4, 50.4, -7.1, 7.95, 'Roll reduction tank', 'Citerne anti-roulis', 'tank'),
      B(50.4, 53.46, -3.2, -0.66, 'Vent ducts', 'Gaines de ventilation', 'trunk', 'Vent'),
      B(50.58, 53.94, 0.64, 2.98, 'Stair', 'Escalier', 'stair'),
      ...[[50.6, 53.46], [53.46, 56.6], [56.6, 59.52], [59.52, 62.6], [62.6, 65.64], [65.64, 69.4]].map(([a, b]) => B(a, b, -7.42, -3.28, 'Cabin 2M', 'Cabine 2 pers.', 'cabin', '2M')),
      ...[[50.6, 53.3], [53.3, 55.96], [55.96, 60.02], [60.02, 63], [63, 66], [66, 69.4]].map(([a, b]) => B(a, b, 3.26, 7.42, 'Cabin 2M', 'Cabine 2 pers.', 'cabin', '2M')),
      ...[[55.62, 58], [58, 60.4], [60.4, 62.74], [62.74, 65.24], [65.24, 67.64], [67.64, 69.84]].map(([a, b]) => B(a, b, -2.22, 2.24, 'Cabin 2M', 'Cabine 2 pers.', 'cabin', '2M')),
      B(70.86, 81.9, -8, 8, 'Forecastle (mooring)', 'Gaillard (amarrage)', 'open', 'Forecastle'),
      ...PS(71.8, 74.6, 0.6, 2.9, 'Windlass #', 'Guindeau #', 'equip', 'Windlass'),
      ...PS(75.7, 77.8, 1.9, 2.6, 'Mooring bitts #', 'Bittes d’amarrage #', 'equip', 'Bitts'),
    ],
  },
  acc01: {
    en: '01 accommodation deck', fr: 'Pont aménagements 01', z0: 12.1, z1: 15.1, outline: { half: HALF.acc01 },
    rooms: [
      B(41.6, 47.3, 0.7, 7.95, 'Open deck', 'Pont découvert', 'open'),
      B(33.05, 40.05, -3.6, 3.6, 'LARS tower (over moon pool)', 'Tour LARS (au-dessus du moon pool)', 'equip', 'LARS'),
      B(35.9, 38.84, -7.16, -2.62, 'TMS umbilical winch', 'Treuil ombilical TMS', 'equip', 'TMS winch'),
      B(39.7, 41.45, -7.6, -4.68, 'Master cabinets', 'Armoires maîtres', 'room', 'Cab.'),
      B(42.24, 45.24, 0.82, 6.4, 'ROV umbilical winch', 'Treuil ombilical ROV', 'equip', 'ROV winch'),
      B(34.3, 41.84, 5.02, 7.94, 'Rescue boat', 'Canot de secours', 'equip', 'MOB boat'),
      B(32.08, 33.16, 5.02, 7.95, 'Liferafts', 'Radeaux de survie', 'equip', 'Rafts'),
      B(46.2, 48.52, 4.36, 7.95, 'Fan room', 'Local ventilateurs', 'room', 'Fans'),
      B(47.62, 52.6, -7.5, -0.94, 'Emergency generator', 'Groupe de secours', 'mach', 'Em. gen.'),
      B(50.34, 53.5, -3.2, -0.7, 'Vent ducts', 'Gaines de ventilation', 'trunk', 'Vent'),
      B(52.8, 59.26, -7.95, -0.88, 'Day room', 'Salon'),
      B(59.26, 71.9, -7.95, 0.58, 'Mess room', 'Réfectoire'),
      B(50.34, 53.98, 0.68, 2.98, 'Stair', 'Escalier', 'stair'),
      B(46.22, 50.3, 0.62, 4.16, 'Dry provisions', 'Vivres secs', 'room', 'Prov.'),
      B(48.82, 54.62, 4.26, 7.76, 'Freezer −20 °C', 'Chambre froide −20 °C', 'room', '−20 °C'),
      B(55.0, 60.44, 0.66, 3.56, 'Cool room +4 °C', 'Chambre froide +4 °C', 'room', '+4 °C'),
      B(60.62, 67.18, 0.58, 7.6, 'Galley', 'Cuisine'),
      B(67.18, 71.9, 1.4, 5.6, 'Galley store', 'Réserve cuisine', 'room', 'Store'),
      B(71.99, 77.6, -3.9, 3.9, 'Store', 'Magasin'),
    ],
  },
  main: {
    en: 'Main deck', fr: 'Pont principal', z0: 9.1, z1: 12.1, outline: { half: HALF.main },
    rooms: [
      B(-7.85, 33.05, -8, 8, 'Aft working deck (630 m²)', 'Pont de travail arrière (630 m²)', 'open'),
      B(7.2, 10.76, -2.87, 0.5, 'Cargo hatch 1', 'Panneau de cale 1', 'hatch', 'Hatch 1'),
      B(23.46, 27.02, -1.7, 1.76, 'Cargo hatch 2', 'Panneau de cale 2', 'hatch', 'Hatch 2'),
      B(7.85, 11.35, 2.65, 6.15, 'Crane', 'Grue', 'equip'),
      B(-5.02, -4.04, -5.82, -4.82, 'Capstan P', 'Cabestan BB', 'equip', 'Capstan'),
      B(-5.02, -4.04, 4.88, 5.88, 'Capstan S', 'Cabestan TB', 'equip', 'Capstan'),
      B(33.6, 39.6, -2.7, 2.7, 'Moon pool 5.4 × 6.0 m', 'Moon pool 5,4 × 6,0 m', 'trunk', 'Moon pool'),
      B(33.66, 41.4, -8, -3.6, 'Work shop', 'Atelier'),
      B(41.4, 47.42, -8, -0.56, 'ROV hangar', 'Hangar ROV'),
      B(33.05, 35.26, 4.86, 8, 'Deck store', 'Magasin pont', 'room', 'Deck'),
      B(35.26, 36.66, 4.86, 8, 'Oxygen/acetylene store', 'Magasin oxy-acétylène', 'room', 'O/A'),
      B(36.66, 38.46, 4.86, 8, 'Paint store', 'Magasin peinture', 'room', 'Paint'),
      B(38.46, 40.26, 4.86, 8, 'Chemical store', 'Magasin produits chimiques', 'room', 'Chem.'),
      B(40.26, 42.04, 4.86, 8, 'CO₂ room', 'Local CO₂', 'room', 'CO₂'),
      B(42.04, 45.04, 4.4, 8, 'ROV stores', 'Magasin ROV', 'room', 'ROV'),
      B(45.04, 46.84, 5.4, 8, 'Vent room', 'Local ventilation', 'room', 'Vent'),
      B(43.4, 50.36, -0.38, 2.98, 'Wardrobe', 'Vestiaire'),
      B(46.96, 51, 4.5, 8, 'Client office', 'Bureau client', 'room', 'Client'),
      B(51, 54.68, 3.2, 8, 'OM office', 'Bureau OM', 'room', 'OM'),
      B(50.46, 53.92, 0.74, 3.0, 'Stair', 'Escalier', 'stair'),
      B(50.4, 53.42, -3.2, -0.72, 'Vent ducts', 'Gaines de ventilation', 'trunk', 'Vent'),
      B(54.75, 57.44, 0.6, 7.4, 'Laundry', 'Buanderie'),
      B(54.5, 57.44, -2.12, -0.62, 'Stores', 'Magasins'),
      ...[[50.4, 53.9, -3.4], [53.9, 57.44, -2.12], [57.6, 60.18, -0.62], [60.18, 62.42, -0.62], [62.42, 64.72, -0.62], [64.72, 68.22, -0.62]].map(([a, b, c]) => B(a, b, -8, c, 'Cabin 2M', 'Cabine 2 pers.', 'cabin', '2M')),
      ...[[57.6, 60.4, 0.6], [60.4, 62.56, 1.18], [62.56, 65.1, 1.18], [65.1, 68.22, 1.18]].map(([a, b, c]) => B(a, b, c, 8, 'Cabin 2M', 'Cabine 2 pers.', 'cabin', '2M')),
      B(54.6, 68.22, -0.62, 0.6, 'Corridor', 'Coursive', 'open'),
      B(68.38, 71.92, -4, 4, 'Stores', 'Magasins'),
      B(71.92, 75.05, -2.1, 2.1, 'Bosun store', 'Magasin du bosco', 'room', 'Bosun'),
    ],
  },
  tween: {
    en: 'Tween deck', fr: 'Entrepont', z0: 6.1, z1: 9.1, outline: { half: HALF.tween },
    rooms: [
      B(-6.5, -3.6, -8, 8, 'Aft peak tank', 'Coqueron arrière', 'tank', 'APT'),
      B(-3.6, 6.6, -8, 8, 'Aux. machinery (azimuth thrusters)', 'Machines aux. (propulseurs azimutaux)', 'mach', 'Aux. machinery'),
      ...PS(-3.22, 2.3, 0.56, 6.08, 'Azimuth thruster # (top)', 'Propulseur azimutal # (haut)', 'equip', 'Azi #'),
      B(6.6, 21, -8, 8, 'Cargo hold 1', 'Cale 1', 'open'),
      B(17.4, 21, -1.86, 1.86, 'Stores / HiPAP', 'Magasins / HiPAP', 'room', 'Stores'),
      B(11.6, 13.56, 6.02, 7.4, 'HPU', 'Centrale hydraulique', 'equip', 'HPU'),
      B(21, 33.66, -8, 4.95, 'Cargo hold 2', 'Cale 2', 'open'),
      B(22.1, 27.2, 4.95, 8, 'Work shop', 'Atelier'),
      B(27.2, 32.38, 4.95, 8, 'Work shop', 'Atelier'),
      B(33.72, 42.08, -8, -3.66, 'Machinery space P', 'Local machines BB', 'mach', 'Mach. P'),
      B(33.04, 40.16, -3.66, 3.72, 'Moon pool, splash zone', 'Moon pool, zone d’éclaboussure', 'trunk', 'Moon pool'),
      B(33.66, 39.06, 3.72, 8, 'Machinery space S', 'Local machines TB', 'mach', 'Mach. S'),
      B(39.06, 42.08, 4.94, 8, 'Work shop', 'Atelier', 'room', 'W/S'),
      B(42.08, 46.18, -8, -4.5, 'High-voltage room', 'Local haute tension', 'room', 'HV'),
      B(42.52, 46.18, -4.5, -0.56, 'Ship office', 'Bureau du bord', 'room', 'Office'),
      B(46.18, 53.52, -8, -0.56, 'Offline office', 'Bureau offline', 'room', 'Offline'),
      B(50.24, 53.46, -3.2, -0.62, 'Vent ducts', 'Gaines de ventilation', 'trunk', 'Vent'),
      B(53.52, 57.52, -8, -0.56, 'Conference room', 'Salle de conférence', 'room', 'Conf.'),
      B(57.6, 62.28, -7, -0.66, 'Gymnasium', 'Salle de sport', 'room', 'Gym'),
      B(62.28, 68.2, -5.2, -0.66, 'Changing rooms', 'Vestiaires', 'room', 'Change'),
      B(42.2, 57.4, -0.56, 0.64, 'Corridor', 'Coursive', 'open'),
      B(42.2, 50.42, 0.64, 8, 'Switchboard room', 'Local tableau électrique', 'room', 'Switchboard'),
      B(50.5, 53.9, 0.76, 3.06, 'Stair', 'Escalier', 'stair'),
      B(50.42, 54.64, 3.14, 8, 'Engine control room', 'Salle de contrôle machine', 'room', 'ECR'),
      B(54.64, 57.44, 0.64, 7.4, 'Converter room', 'Local convertisseurs', 'room', 'Conv.'),
      B(57.6, 64.84, 0.66, 7, 'Vent room', 'Local ventilation', 'room', 'Vent'),
      B(64.84, 68.28, 0.66, 4.2, 'Laundry', 'Buanderie', 'room', 'Laundry'),
      B(68.78, 69.82, -1.88, -0.84, 'Hot water tank', 'Ballon d’eau chaude', 'tank', 'HW'),
      B(68.78, 69.82, 1.06, 2.1, 'LO tank', 'Citerne huile', 'tank', 'LO'),
      B(71.0, 71.86, -0.86, -0.1, 'Ladder up from the fwd thruster room', 'Échelle depuis le local propulseurs AV', 'stair', 'Up'),
      B(72, 78.1, -2, 2, 'Fore peak tank', 'Coqueron avant', 'tank', 'FPT'),
    ],
  },
  tanktop: {
    en: 'Above tank top', fr: 'Au-dessus du double-fond', z0: 2.75, z1: 6.1, outline: { half: HALF.tanktop },
    rooms: [
      B(-6.35, -3.6, -6.2, 6.2, 'Aft peak tank', 'Coqueron arrière', 'tank', 'APT'),
      ...PQ([[-3.6, 6.04], [-3.6, 3.6], ...well, [2.42, 3.6], [2.42, 7.0]], 'Void # (azimuth well)', 'Vide # (puits azimutal)', 'void', 'Void', [-3.4, 2.4, 4.3, 5.9]),
      ...PQ([[-3.6, 0], [6.6, 0], [6.6, 7.5], [2.42, 7.0], [2.42, 3.6], ...well.slice().reverse(), [-3.6, 3.6]], 'WBT 4#', 'WBT 4#', 'tank', 'WBT 4#', [-3.4, 6.4, 0.2, 1.4]),
      ...PS(6.6, 14.4, 0, 8, 'Fresh water tank 2#', 'Citerne eau douce 2#', 'tank', 'FW 2#'),
      ...PQ([[14.4, 0], [17.4, 0], [17.4, 1.8], [21, 1.8], [21, 8], [14.4, 8]], 'Fresh water tank 1#', 'Citerne eau douce 1#', 'tank', 'FW 1#'),
      B(17.4, 21, -1.72, 1.88, 'HiPAP room', 'Local HiPAP', 'room', 'HiPAP'),
      B(21, 21.6, -8, 8, 'Cofferdam 1', 'Cofferdam 1', 'void', 'CD 1'),
      ...PS(21.6, 33.5, 3.6, 8, 'FO tank # (outer)', 'Citerne FO # (ext.)', 'tank', 'FO #'),
      ...PS(21.6, 33, 0, 3.6, 'FO tank # (inner)', 'Citerne FO # (int.)', 'tank', 'FO #'),
      ...PS(33.5, 41.94, 3.6, 8, 'Anti-heeling tank #', 'Citerne anti-gîte #', 'tank', 'A-heel #'),
      B(33, 40, -3.6, 3.64, 'Moon pool, splash zone', 'Moon pool, zone d’éclaboussure', 'trunk', 'Moon pool'),
      ...PS(41.94, 44.32, 6.7, 8, 'FO settling tank #', 'Citerne décantation FO #', 'tank', 'Settl.'),
      ...PS(41.94, 44.32, 4.86, 6.7, 'FO day tank #', 'Citerne journalière FO #', 'tank', 'Day'),
      ...PS(48.58, 50.38, 6.7, 8, 'LO store tank #', 'Citerne stock huile #', 'tank', 'LO'),
      Q([[40, -3.6], [41.94, -3.6], [41.94, -4.86], [44.32, -4.86], [44.32, -8], [57.52, -8], [57.52, 8], [44.32, 8], [44.32, 4.86], [41.94, 4.86], [41.94, 3.64], [40, 3.64]], 'Engine room', 'Salle des machines', 'mach'),
      ...PS(42.32, 47.8, 0.52, 2.3, 'Genset 1#', 'Groupe 1#', 'equip', 'Gen'),
      ...PS(48.9, 54.44, 0.52, 2.3, 'Genset 2#', 'Groupe 2#', 'equip', 'Gen'),
      B(50.24, 53.5, -3.4, -0.6, 'Exhaust casing', 'Encaissement échappement', 'trunk', 'Casing'),
      B(57.52, 66, -5, 5, 'Fwd thruster room', 'Local propulseurs avant', 'mach', 'Fwd thrusters'),
      B(66, 67.2, -2.6, 2.6, 'Bow tunnel thruster 1', 'Propulseur tunnel 1', 'equip', 'Tunnel 1'),
      B(69.6, 70.8, -1.7, 1.7, 'Bow tunnel thruster 2', 'Propulseur tunnel 2', 'equip', 'Tunnel 2'),
      B(72, 78, -1.7, 1.7, 'Fore peak tank', 'Coqueron avant', 'tank', 'FPT'),
    ],
  },
  btt: {
    en: 'Below tank top', fr: 'Double-fond', z0: 0, z1: 2.75, outline: { half: HALF.btt },
    rooms: [
      B(17.4, 21, -1.8, 1.8, 'HiPAP trunk', 'Puits HiPAP', 'trunk', 'HiPAP'),
      B(21, 21.6, -8, 8, 'Cofferdam 1', 'Cofferdam 1', 'void', 'CD 1'),
      ...PS(21.6, 33.5, 0, 3.65, 'FO tank #', 'Citerne FO #', 'tank', 'FO #'),
      ...PS(21.6, 33.5, 3.65, 8, 'WBT 3#', 'WBT 3#', 'tank', 'WBT 3#'),
      ...PS(33.5, 39.5, 2.76, 8, 'Anti-heeling tank #', 'Citerne anti-gîte #', 'tank', 'A-heel #'),
      B(33.5, 39.5, -2.76, 2.76, 'Moon pool', 'Moon pool', 'trunk', 'Moon pool'),
      ...PS(39.5, 47.8, 3.65, 8, 'WBT 2#', 'WBT 2#', 'tank', 'WBT 2#'),
      B(39.5, 41.8, -3.65, 3.65, 'FO overflow tank', 'Citerne trop-plein FO', 'tank', 'FO ovfl.'),
      B(41.8, 45.5, -3.65, 3.65, 'Bilge water tank', 'Citerne eaux de cale', 'tank', 'Bilge'),
      B(45.5, 47.8, -3.65, 0, 'Waste oil tank', 'Citerne huiles usées', 'tank', 'Waste oil'),
      B(45.5, 47.8, 0, 3.65, 'Sludge / LO tank', 'Citerne boues / huile', 'tank', 'Sludge'),
      ...PS(47.8, 51, 3.65, 8, 'Cofferdam 2#', 'Cofferdam 2#', 'void', 'CD 2#'),
      ...PS(47.8, 54.4, 0, 3.65, 'Grey water tank #', 'Citerne eaux grises #', 'tank', 'Grey #'),
      ...PS(51, 57.5, 3.65, 6.6, 'FO tank (fwd) #', 'Citerne FO (av.) #', 'tank', 'FO'),
      Q([[54.4, -3.65], [55.6, -3.65], [55.6, -2.42], [57.5, -2.42], [57.5, 2.42], [55.6, 2.42], [55.6, 3.65], [54.4, 3.65]], 'Sewage tank', 'Citerne eaux noires', 'tank', 'Sewage'),
      ...PS(55.6, 57.5, 2.42, 3.65, 'Sea chest # (box cooler)', 'Sea chest # (box cooler)', 'trunk', 'SC'),
      ...PS(57.5, 64.8, 1.72, 5, 'WBT 1#', 'WBT 1#', 'tank', 'WBT 1#'),
      B(57.5, 62.6, -1.72, 1.72, 'Retractable thruster', 'Propulseur rétractable', 'mach', 'Retract.'),
      B(64.8, 68.7, -3, 3, 'Void', 'Vide', 'void'),
      B(68.7, 71.6, -1.8, 1.8, 'Void space', 'Espace vide', 'void', 'Void'),
      B(71.6, 75.7, -1, 1, 'Fore peak tank', 'Coqueron avant', 'tank', 'FPT'),
    ],
  },
  hull: {
    en: 'Hull exterior', fr: 'Coque extérieure', z0: 0, z1: 9.1, exterior: true, outline: { half: HALF.main },
    rooms: [
      { flat: true, en: 'Flat of bottom', fr: 'Fond plat', k: 'line' },
      B(33.6, 39.6, -2.7, 2.7, 'Moon pool opening', 'Ouverture du moon pool', 'trunk', 'Moon pool'),
      ...PS(55.6, 57.5, 2.42, 3.65, 'Sea chest grid # (box cooler)', 'Grille de sea chest # (box cooler)', 'trunk', 'SC'),
      ...PS(-2.6, 1.6, 1.22, 5.42, 'Azimuth thruster #', 'Propulseur azimutal #', 'equip', 'Azi #'),
      B(58.4, 61.5, -1.5, 1.5, 'Retractable azimuth thruster', 'Propulseur azimutal rétractable', 'equip', 'Retract.'),
      B(65.6, 67.6, -2.8, 2.8, 'Bow tunnel thruster 1 (grids P and S)', 'Propulseur tunnel 1 (grilles BB et TB)', 'equip', 'Tunnel 1'),
      B(69.2, 71.2, -1.9, 1.9, 'Bow tunnel thruster 2 (grids P and S)', 'Propulseur tunnel 2 (grilles BB et TB)', 'equip', 'Tunnel 2'),
    ],
  },
};
export const DECK_KEYS = ['bridge', 'acc03', 'acc02', 'acc01', 'main', 'tween', 'tanktop', 'btt', 'hull'];

// Appendages and deck equipment for the 3D view, as measured on the profile and the main deck.
export const THRUSTERS = {
  azimuth: [[-0.95, -3.32, 3.75], [-0.95, 3.32, 3.75]], // x, y, z of each pod's shaft (nozzle Ø 2.6 m)
  retractable: [58.9, 0, -0.75],
  tunnels: [[66.6, 2.36], [70.2, 3.16]], // x, z of the tunnel centrelines, frames 111 and 117
};
export const MOON_POOL = { x0: 33.6, x1: 39.6, y: 2.7 };
export const TOWER = { x0: 33.05, x1: 40.05, y: 3.6, z0: 9.1, z1: 19.98, head: [34.4, 38.66, 2.35] };
export const CRANE = { x: 9.4, y: 4.4, r: 1.75, pedestalTop: 15.6 };
export const MAST = { x: 51.4, z0: 25.05, z1: 36.4 };
