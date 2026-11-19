// ROV vessel, Fjellstrand yard no. 1679: general arrangement D409, scale 1:150, dated 13.02.07,
// read from photos of the drawing. Lengths are metres forward of the aft perpendicular (frame 0,
// frames 600 mm apart), breadths metres from the centreline (+ starboard), heights metres above
// the base line. Room positions are read off the drawing to about a frame; tank numbers (WBT 1 to 4,
// counted from forward) are assumed, the drawing only says "water ballast".

const F = 0.6;

// A room from frame f0 to f1, breadth y0..y1. Kinds: room, cabin, tank, void, trunk, mach, equip, open, stair, hatch.
const R = (f0, f1, y0, y1, en, fr, k = 'room', sn) => ({ x0: f0 * F, x1: f1 * F, y0, y1, en, fr, k, sn });
// The same room on both sides: yIn..yOut measured outward from the centreline.
const PS = (f0, f1, yIn, yOut, en, fr, k, sn) => [
  R(f0, f1, -yOut, -yIn, en.replace('#', 'P'), fr.replace('#', /^WBT/.test(fr) ? 'P' : 'BB'), k, sn && sn.replace('#', 'P')),
  R(f0, f1, yIn, yOut, en.replace('#', 'S'), fr.replace('#', /^WBT/.test(fr) ? 'S' : 'TB'), k, sn && sn.replace('#', 'S')),
];
const P = (pts, en, fr, k = 'room', sn) => ({ poly: pts.map(([f, y]) => [f * F, y]), en, fr, k, sn });

// Waterlines of the moulded hull: [height, [[x, half-breadth], ...] from the aft end to the stem].
// The aft end of the low waterlines lies on the raised stern bottom over the azimuth thrusters; the
// stem has a bulb (nose at 5.8 m) and a raked, flared bow up to the forecastle at 15.1 m.
export const LOWER_WL = [
  [0, [[6.3, 0], [8, 4.2], [12, 6.0], [20, 6.4], [55, 6.4], [60, 5.2], [65, 3.4], [70, 1.6], [72.6, 0]]],
  [0.6, [[2, 3.5], [6, 6.0], [12, 6.9], [55, 7.0], [60, 5.9], [65, 4.0], [70, 2.0], [73.8, 0]]],
  [1.3, [[-2, 5.0], [2, 6.4], [8, 7.4], [52, 7.5], [58, 7.0], [63, 5.5], [68, 3.4], [72, 1.9], [75, 0]]],
  [2.0, [[-5, 6.0], [0, 7.1], [6, 7.8], [54, 7.85], [60, 7.1], [65, 5.0], [70, 3.0], [74, 1.6], [76, 0]]],
  [3.0, [[-7.1, 6.6], [-3, 7.5], [4, 8.0], [56, 8.0], [61, 7.2], [66, 5.1], [71, 2.9], [75, 1.5], [76.6, 0]]],
  [4.6, [[-8.1, 7.0], [-4, 7.8], [2, 8.0], [57, 8.0], [62, 7.3], [67, 5.2], [72, 2.8], [76, 1.4], [77.3, 0]]],
  [5.8, [[-8.1, 7.3], [0, 8.0], [57, 8.0], [62, 7.4], [67, 5.4], [72, 3.0], [75.5, 1.5], [77.4, 0]]],
  [7.0, [[-8.1, 7.6], [-2, 8.0], [57.5, 8.0], [62.5, 7.4], [67, 5.6], [71.5, 3.0], [74.5, 1.3], [76.6, 0]]],
  [8.0, [[-8.1, 7.8], [-4, 8.0], [58, 8.0], [63, 7.0], [67.5, 5.2], [71, 3.0], [74.0, 0]]],
  [9.1, [[-8.1, 8.0], [58.2, 8.0], [62, 7.2], [65.5, 5.9], [68.4, 4.4], [71.5, 2.6], [73.5, 1.2], [75.0, 0]]],
];
// Shell plating above the main deck, from the accommodation front (x 40) to the forecastle.
export const UPPER_WL = [
  [9.1, [[40, 8.0], [58.2, 8.0], [62, 7.2], [65.5, 5.9], [68.4, 4.4], [71.5, 2.6], [73.5, 1.2], [75.0, 0]]],
  [10.6, [[40, 8.0], [59, 8.0], [65, 6.7], [70, 4.7], [74, 2.4], [76.2, 0]]],
  [12.1, [[40, 8.0], [60, 8.0], [66, 6.9], [71, 5.0], [75, 2.8], [77.6, 0]]],
  [13.6, [[40, 8.0], [61, 8.0], [67, 7.1], [72, 5.4], [76.5, 3.0], [79.2, 0]]],
  [15.1, [[40, 8.0], [62, 8.0], [71, 7.1], [76.8, 4.9], [79.8, 2.7], [80.7, 0]]],
];

const hbOn = (pts, x) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, ha] = pts[i - 1], [b, hb] = pts[i]; return ha + (hb - ha) * (x - a) / (b - a); }
  return 0;
};
// Waterline at height z, sampled at n + 1 points from its aft end to the stem: [[x, half-breadth], ...].
export function waterline(z, n = 64) {
  const table = z > 9.1 ? UPPER_WL : LOWER_WL;
  let i = table.findIndex(([h]) => h >= z); if (i < 0) i = table.length - 1; if (i === 0) i = 1;
  const [za, A] = table[i - 1], [zb, B] = table[i], u = Math.max(0, Math.min(1, (z - za) / (zb - za)));
  const out = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, xa = A[0][0] + (A[A.length - 1][0] - A[0][0]) * t, xb = B[0][0] + (B[B.length - 1][0] - B[0][0]) * t;
    out.push([xa + (xb - xa) * u, hbOn(A, xa) + (hbOn(B, xb) - hbOn(A, xa)) * u]);
  }
  return out;
}
// Half-breadth of the hull at (x, z), 0 outside it.
export function halfBreadth(x, z) {
  const wl = waterline(z, 96);
  if (x < wl[0][0] || x > wl[wl.length - 1][0]) return 0;
  for (let k = 1; k < wl.length; k++) if (x <= wl[k][0]) { const [a, ha] = wl[k - 1], [b, hb] = wl[k]; return b === a ? ha : ha + (hb - ha) * (x - a) / (b - a); }
  return 0;
}

// Side profile: stem from the forecastle down to the keel, then the raised stern bottom to the transom.
export const STEM = [[80.7, 15.1], [79.2, 13.6], [77.6, 12.1], [76.2, 10.6], [75.0, 9.1], [74.0, 8.0], [76.6, 7.0], [77.4, 5.8], [77.3, 4.6], [76.6, 3.0], [76.0, 2.0], [75.0, 1.3], [73.8, 0.6], [72.6, 0]];
export const STERN = [[6.3, 0], [2, 0.6], [-2, 1.3], [-5, 2.0], [-7.1, 3.0], [-8.1, 4.6]];

const WHEELHOUSE = [[42.9, -3.5], [45.5, -8.2], [52.2, -8.2], [55.8, -6], [59.3, -3], [59.3, 3], [55.8, 6], [52.2, 8.2], [45.5, 8.2], [42.9, 3.5]];

// Deck structures above the main deck, extruded between two heights: [x, y] outline.
export const BLOCKS = [
  { key: 'tower', z0: 9.1, z1: 15.1, open: true, pts: [[30.6, -8], [40, -8], [40, 8], [30.6, 8]] },
  { key: 'ops', z0: 15.1, z1: 20.1, pts: [[33, -7.9], [40.7, -7.9], [40.7, 5], [33, 5]] },
  { key: 'house02', z0: 15.1, z1: 18.45, pts: [[41.4, -7.9], [62, -7.9], [70.7, -6.2], [70.7, 6.2], [62, 7.9], [41.4, 7.9]] },
  { key: 'house03', z0: 18.45, z1: 21.4, pts: [[41.4, -7.9], [64.2, -7.9], [64.2, 7.9], [41.4, 7.9]] },
  { key: 'wheelhouse', z0: 21.4, z1: 24.8, pts: WHEELHOUSE },
];

// Main dimensions and class, from the drawing's table.
export const MAIN = {
  loa: 88.8, lpp: 78.15, beam: 16.0, depth: 9.1, draught: 7.0, persons: 66, deckArea: 630,
  fuel: 914, freshWater: 671, waterBallast: 1168,
  cls: 'DNV 1A1, DYNPOS-AUTR, EO, DK(+), CLEAN, COMF-V(3), NAUT-OSV',
};

const ACC03 = [[55 * F, -7.9], [107 * F, -7.9], [118.4 * F, -4.6], [118.4 * F, 4.6], [107 * F, 7.9], [55 * F, 7.9]];
const BRIDGE = [[69.5 * F, -6.5], [71 * F, -7.9], [102 * F, -7.9], [104.2 * F, -6], [104.2 * F, 6], [102 * F, 7.9], [71 * F, 7.9], [69.5 * F, 6.5]];

// Decks, top to bottom. outline: a waterline height (shell decks, cut aft at `from`) or a polygon.
export const DECKS = {
  bridge: {
    en: 'Bridge deck', fr: 'Pont passerelle', z0: 21.4, z1: 24.8, outline: { pts: BRIDGE },
    rooms: [
      { poly: WHEELHOUSE, en: 'Wheelhouse', fr: 'Timonerie', k: 'room' },
      R(73.4, 79.6, -2.5, 2.5, 'Aft console (DP, ROV)', 'Pupitre arrière (DP, ROV)', 'equip', 'Aft console'),
      R(93, 98.3, -2.5, 2.5, 'Fwd console (navigation)', 'Pupitre avant (navigation)', 'equip', 'Fwd console'),
      R(78.5, 81.6, -5, -3.4, 'Stair down', 'Escalier', 'stair'),
      R(84, 86.5, 2, 4, 'WC', 'WC'),
    ],
  },
  acc03: {
    en: '03 accommodation deck', fr: 'Pont aménagements 03', z0: 18.45, z1: 21.4, outline: { pts: ACC03 },
    rooms: [
      R(55, 67.8, -7.9, -2.9, 'Online room (ROV control)', 'Salle ROV (online)'),
      R(55, 67.8, -2.9, 5, 'LARS tower top', 'Haut de la tour LARS', 'equip', 'LARS'),
      R(71, 76, -6.3, -0.7, 'Hospital', 'Infirmerie'),
      R(76, 80.5, -6.3, -0.7, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      R(80.5, 84, -6.3, -0.7, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      R(84, 88.5, -6.3, -3.4, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      R(84, 90, -3.3, -0.7, 'Engine casing', 'Encaissement machine', 'trunk', 'Casing'),
      R(90, 95.5, -6.3, -0.7, '3rd engineer', '3e mécanicien', 'cabin', '3rd Eng.'),
      R(95.5, 101, -6.3, -0.7, '2nd engineer', '2e mécanicien', 'cabin', '2nd Eng.'),
      R(101, 107, -6.3, -0.7, 'Chief engineer', 'Chef mécanicien', 'cabin', 'Chief Eng.'),
      R(71, 107, -0.7, 0.9, 'Corridor', 'Coursive', 'open'),
      R(71, 76, 0.9, 6.5, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      R(76, 80.5, 0.9, 6.5, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      R(80.5, 84, 0.9, 6.5, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      R(84, 89.8, 1.3, 4, 'Stair', 'Escalier', 'stair'),
      R(89.8, 95.5, 0.9, 6.5, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      R(95.5, 101, 0.9, 6.5, 'Cabin 1M', 'Cabine 1 pers.', 'cabin', '1M'),
      R(101, 107, 0.9, 6.5, 'Captain', 'Commandant', 'cabin', 'Capt.'),
      R(107, 118.4, -4.6, 4.6, 'Open deck', 'Pont découvert', 'open'),
    ],
  },
  acc02: {
    en: '02 accommodation deck', fr: 'Pont aménagements 02', z0: 15.1, z1: 18.45, outline: { wl: 15.1, from: 55.2 * F },
    rooms: [
      R(55.2, 67, -7, 4, 'LARS tower', 'Tour LARS', 'equip', 'LARS'),
      R(66, 69.1, -7.5, -5, 'Electrical workshop', 'Atelier électrique', 'room', 'El. W/S'),
      R(70.6, 75.5, 0.8, 6.2, 'ROV umbilical winch', 'Treuil ombilical ROV', 'equip', 'Winch'),
      R(76, 79, 4.3, 8, 'Vent rooms', 'Locaux ventilation', 'room', 'Vent'),
      R(78.9, 84.3, -8, 8, 'Roll reduction tank', 'Citerne anti-roulis', 'tank'),
      R(84.3, 89, -3.3, -0.7, 'Vent ducts', 'Gaines de ventilation', 'trunk', 'Vent'),
      R(84.3, 90.9, 0.5, 3.0, 'Stair', 'Escalier', 'stair'),
      ...[[84.3, 90], [90, 95.7], [95.7, 101.3], [101.3, 106.9], [106.9, 112.5], [112.5, 117]].flatMap(([a, b]) => PS(a, b, 3.3, 8, 'Cabin 2M', 'Cabine 2 pers.', 'cabin', '2M')),
      ...[[91.3, 95.8], [95.8, 100.2], [100.2, 104.6], [104.6, 109], [109, 113.4], [113.4, 117.9]].map(([a, b]) => R(a, b, -2.3, 2.2, 'Cabin 2M', 'Cabine 2 pers.', 'cabin', '2M')),
      R(117.9, 136.4, -8, 8, 'Forecastle (mooring)', 'Gaillard (amarrage)', 'open'),
      ...PS(119.3, 123.3, 1.5, 5.5, 'Windlass #', 'Guindeau #', 'equip', 'Windlass'),
      ...PS(126, 131, 2, 4, 'Mooring winch #', 'Treuil d’amarrage #', 'equip', 'Winch'),
    ],
  },
  acc01: {
    en: '01 accommodation deck', fr: 'Pont aménagements 01', z0: 12.1, z1: 15.1, outline: { wl: 12.1, from: 51 * F },
    rooms: [
      R(51, 55, -8, 8, 'Open deck', 'Pont découvert', 'open'),
      R(55, 67.5, -4, 4, 'LARS tower (over moon pool)', 'Tour LARS (au-dessus du moon pool)', 'equip', 'LARS'),
      R(59.4, 66.2, -7.6, -4.5, 'TMS umbilical winch', 'Treuil ombilical TMS', 'equip', 'Winch'),
      R(66.2, 69.6, -7.6, -5, 'Master cabinets', 'Armoires maîtres', 'room', 'Cab.'),
      R(69.5, 74.3, 2.2, 5.1, 'ROV umbilical winch', 'Treuil ombilical ROV', 'equip', 'Winch'),
      R(57, 69.5, 5.1, 7.7, 'Rescue boat', 'Canot de secours', 'equip', 'MOB boat'),
      R(51.5, 55.5, 6, 7.8, 'Liferafts', 'Radeaux de survie', 'equip', 'Rafts'),
      R(77, 81.5, 4.4, 7.7, 'Fan room', 'Local ventilateurs', 'room', 'Fans'),
      R(79.5, 88, -7.9, -4, 'Emergency generator', 'Groupe de secours', 'mach', 'Em. gen.'),
      R(84, 89.5, -3.5, -0.5, 'Vent ducts', 'Gaines de ventilation', 'trunk', 'Vent'),
      R(88.3, 98.3, -7.9, -1.1, 'Day room', 'Salon'),
      R(98.3, 120, -7.9, 0.8, 'Mess room', 'Réfectoire'),
      R(84.3, 90, 0.5, 2.7, 'Stair', 'Escalier', 'stair'),
      R(82.7, 90.3, 2.7, 4.7, 'Dry provisions', 'Vivres secs', 'room', 'Prov.'),
      R(82.7, 87.4, 4.7, 7.5, 'Freezer −20 °C', 'Chambre froide −20 °C', 'room', '−20 °C'),
      R(91, 100.7, 1.2, 4, 'Cool room +4 °C', 'Chambre froide +4 °C', 'room', '+4 °C'),
      R(100.7, 112.6, 1.2, 6.8, 'Galley', 'Cuisine'),
      R(112.6, 118, 1.2, 5, 'Galley store', 'Réserve cuisine', 'room', 'Store'),
      R(125, 129.4, -1, 1, 'Store', 'Magasin'),
    ],
  },
  main: {
    en: 'Main deck', fr: 'Pont principal', z0: 9.1, z1: 12.1, outline: { wl: 9.1 },
    rooms: [
      R(-13.5, 55, -8, 8, 'Aft working deck (630 m²)', 'Pont de travail arrière (630 m²)', 'open'),
      R(12, 18, -2.5, 2.5, 'Cargo hatch 1', 'Panneau de cale 1', 'hatch', 'Hatch 1'),
      R(39, 45, -2.5, 2.5, 'Cargo hatch 2', 'Panneau de cale 2', 'hatch', 'Hatch 2'),
      R(9.5, 14, 1.5, 5.5, 'Offshore crane', 'Grue offshore', 'equip', 'Crane'),
      R(-12.5, -10, -7.2, -5.6, 'Capstan P', 'Cabestan BB', 'equip', 'Capstan'),
      R(-12.5, -10, 5.6, 7.2, 'Capstan S', 'Cabestan TB', 'equip', 'Capstan'),
      R(56.7, 66.7, -2.7, 2.7, 'Moon pool 5.4 × 6.0 m', 'Moon pool 5,4 × 6,0 m', 'trunk', 'Moon pool'),
      R(56, 67, -7.5, -4.1, 'Work shop', 'Atelier'),
      R(68, 78.5, -7.5, -0.4, 'ROV hangar', 'Hangar ROV'),
      R(55, 58.7, 5.2, 8, 'Deck store', 'Magasin pont', 'room', 'Deck'),
      R(59.1, 60.6, 5.2, 8, 'Oxygen/acetylene store', 'Magasin oxy-acétylène', 'room', 'O/A'),
      R(61.3, 63.8, 5.2, 8, 'Paint store', 'Magasin peinture', 'room', 'Paint'),
      R(64.2, 67.2, 5.2, 8, 'Chemical store', 'Magasin produits chimiques', 'room', 'Chem.'),
      R(67.7, 69.6, 5.2, 8, 'CO₂ room', 'Local CO₂', 'room', 'CO₂'),
      R(72.3, 75, 5.5, 8, 'ROV stores', 'Magasin ROV', 'room', 'ROV'),
      R(75.5, 78.2, 5.5, 8, 'Vent room', 'Local ventilation', 'room', 'Vent'),
      R(72, 83, -0.1, 3.3, 'Wardrobe', 'Vestiaire'),
      R(78.5, 85, 5, 8, 'Client office', 'Bureau client', 'room', 'Client'),
      R(85, 90.5, 5, 8, 'OM office', 'Bureau OM', 'room', 'OM'),
      R(84.6, 90, 0.9, 3.3, 'Stair', 'Escalier', 'stair'),
      R(84.3, 89, -2.4, -0.5, 'Vent ducts', 'Gaines de ventilation', 'trunk', 'Vent'),
      R(91, 95.5, 2, 4.6, 'Laundry', 'Buanderie'),
      R(91, 95.5, -2.4, -0.6, 'Stores', 'Magasins'),
      ...[[84, 90], [90, 95.5], [95.5, 101], [101, 106.5], [106.5, 112]].map(([a, b]) => R(a, b, -7.5, -2.4, 'Cabin 2M', 'Cabine 2 pers.', 'cabin', '2M')),
      ...[[95.5, 101], [101, 106.5], [106.5, 112]].map(([a, b]) => R(a, b, 2.8, 8, 'Cabin 2M', 'Cabine 2 pers.', 'cabin', '2M')),
      ...[[97, 103], [103, 109]].flatMap(([a, b]) => [R(a, b, -2.4, 0, 'Cabin 2M', 'Cabine 2 pers.', 'cabin', '2M'), R(a, b, 0, 2.8, 'Cabin 2M', 'Cabine 2 pers.', 'cabin', '2M')]),
      R(114, 118, -2.2, 0.2, 'Stores', 'Magasins'),
      R(119, 125, -1.5, 1.5, 'Bosun store', 'Magasin du bosco', 'room', 'Bosun'),
    ],
  },
  tween: {
    en: 'Tween deck', fr: 'Entrepont', z0: 6.1, z1: 9.1, outline: { wl: 6.1 },
    rooms: [
      R(-14, -5.7, -8, 8, 'Aft peak tank', 'Coqueron arrière', 'tank', 'APT'),
      R(-5.5, 10, -8, 8, 'Aux. machinery (azimuth thrusters)', 'Machines aux. (propulseurs azimutaux)', 'mach', 'Aux. machinery'),
      ...PS(-4.5, 2.5, 1, 6, 'Azimuth thruster # (top)', 'Propulseur azimutal # (haut)', 'equip', 'Azi #'),
      R(11.4, 35, -8, 8, 'Cargo hold 1', 'Cale 1', 'open'),
      R(28.8, 35, -2, 2, 'Stores / HiPAP', 'Magasins / HiPAP', 'room', 'Stores'),
      R(23, 26.5, 4.2, 6.8, 'HPU', 'Centrale hydraulique', 'equip', 'HPU'),
      R(35, 54.6, -8, 4.9, 'Cargo hold 2', 'Cale 2', 'open'),
      R(37, 45.5, 4.9, 8, 'Work shop', 'Atelier'),
      R(45.5, 54.6, 4.9, 8, 'Work shop', 'Atelier'),
      R(56, 67, -7.8, -3.7, 'Machinery space P', 'Local machines BB', 'mach', 'Mach. P'),
      R(56, 67, -3.7, 3.7, 'Moon pool, splash zone', 'Moon pool, zone d’éclaboussure', 'trunk', 'Moon pool'),
      R(56, 65, 3.7, 8, 'Machinery space S', 'Local machines TB', 'mach', 'Mach. S'),
      R(65, 70, 4.8, 8, 'Work shop', 'Atelier', 'room', 'W/S'),
      R(70.5, 77.5, -7.6, -3.8, 'High-voltage room', 'Local haute tension', 'room', 'HV'),
      R(70.5, 77.5, -3.8, -1, 'Ship office', 'Bureau du bord', 'room', 'Office'),
      R(79.5, 84.6, -6.5, -3, 'Offline office', 'Bureau offline', 'room', 'Offline'),
      R(84.4, 89.5, -3.4, -0.9, 'Vent ducts', 'Gaines de ventilation', 'trunk', 'Vent'),
      R(90, 96, -7.4, -1.2, 'Conference room', 'Salle de conférence', 'room', 'Conf.'),
      R(96.6, 104, -6.5, -1.2, 'Gymnasium', 'Salle de sport', 'room', 'Gym'),
      R(104, 112, -5, -1, 'Changing rooms', 'Vestiaires', 'room', 'Change'),
      R(71, 82.5, 1.7, 7.5, 'Switchboard room', 'Local tableau électrique', 'room', 'Switchboard'),
      R(84.5, 88.5, 1.3, 4.3, 'Stair', 'Escalier', 'stair'),
      R(84.5, 89.5, 4.3, 7.6, 'Engine control room', 'Salle de contrôle machine', 'room', 'ECR'),
      R(92, 96, 1.3, 5.3, 'Converter room', 'Local convertisseurs', 'room', 'Conv.'),
      R(98.4, 106, 1.3, 5.3, 'Vent room', 'Local ventilation', 'room', 'Vent'),
      R(108.5, 113, 1.3, 3.5, 'Laundry', 'Buanderie', 'room', 'Laundry'),
      R(114.6, 116.6, -2.3, -0.9, 'Hot water tank', 'Ballon d’eau chaude', 'tank', 'HW'),
      R(114.6, 116.6, 0.9, 2.3, 'LO tank', 'Citerne huile', 'tank', 'LO'),
      R(115.8, 119.2, -0.7, 0.7, 'Ladder up from the fwd thruster room', 'Échelle depuis le local propulseurs AV', 'stair', 'Up'),
      R(119.6, 131, -3, 3, 'Fore peak tank', 'Coqueron avant', 'tank', 'FPT'),
    ],
  },
  tanktop: {
    en: 'Above tank top', fr: 'Au-dessus du double-fond', z0: 2.75, z1: 6.1, outline: { wl: 2.75 },
    rooms: [
      R(-12, -5.3, -8, 8, 'Aft peak tank', 'Coqueron arrière', 'tank', 'APT'),
      ...PS(-5.3, 1, 1.5, 7.5, 'Void # (azimuth well)', 'Vide # (puits azimutal)', 'void', 'Void'),
      ...PS(1, 11.9, 0.3, 8, 'WBT 4#', 'WBT 4#', 'tank', 'WBT 4#'),
      ...PS(11.9, 24.2, 0.3, 8, 'Fresh water tank 2#', 'Citerne eau douce 2#', 'tank', 'FW 2#'),
      ...PS(24.2, 35, 2, 8, 'Fresh water tank 1#', 'Citerne eau douce 1#', 'tank', 'FW 1#'),
      R(28.8, 35, -1.8, 1.8, 'HiPAP room', 'Local HiPAP', 'room', 'HiPAP'),
      R(35, 36.1, -8, 8, 'Cofferdam 1', 'Cofferdam 1', 'void', 'CD 1'),
      ...PS(36.1, 56.2, 4.6, 8, 'FO tank # (outer)', 'Citerne FO # (ext.)', 'tank', 'FO #'),
      ...PS(36.1, 56.2, 0, 4.6, 'FO tank # (inner)', 'Citerne FO # (int.)', 'tank', 'FO #'),
      ...PS(56.2, 67.8, 4.5, 8, 'Anti-heeling tank #', 'Citerne anti-gîte #', 'tank', 'A-heel #'),
      R(56.2, 67, -3.5, 3.5, 'Moon pool, splash zone', 'Moon pool, zone d’éclaboussure', 'trunk', 'Moon pool'),
      ...PS(69.6, 73.4, 6.6, 8, 'FO settling tank #', 'Citerne décantation FO #', 'tank', 'Settl.'),
      ...PS(69.6, 73.4, 3.8, 6.6, 'FO day tank #', 'Citerne journalière FO #', 'tank', 'Day'),
      ...PS(80.5, 85, 6.6, 8, 'LO store tank #', 'Citerne stock huile #', 'tank', 'LO'),
      P([[68.9, -3.8], [73.4, -3.8], [73.4, -6.6], [95, -6.6], [95, 6.6], [73.4, 6.6], [73.4, 3.8], [68.9, 3.8]], 'Engine room', 'Salle des machines', 'mach'),
      ...PS(71, 77.5, 0.6, 2.4, 'Genset 1#', 'Groupe 1#', 'equip', 'Gen'),
      ...PS(78, 84, 0.6, 2.4, 'Genset 2#', 'Groupe 2#', 'equip', 'Gen'),
      R(84.3, 89.7, -3.3, -1, 'Exhaust casing', 'Encaissement échappement', 'trunk', 'Casing'),
      R(95, 110, -4.6, 4.6, 'Fwd thruster room', 'Local propulseurs avant', 'mach', 'Fwd thrusters'),
      R(110, 112, -3.5, 3.5, 'Bow tunnel thruster 1', 'Propulseur tunnel 1', 'equip', 'Tunnel 1'),
      R(115.6, 117.8, -2.5, 2.5, 'Bow tunnel thruster 2', 'Propulseur tunnel 2', 'equip', 'Tunnel 2'),
      R(123, 131.5, -2.5, 2.5, 'Fore peak tank', 'Coqueron avant', 'tank', 'FPT'),
    ],
  },
  btt: {
    en: 'Below tank top', fr: 'Double-fond', z0: 0, z1: 2.75, outline: { wl: 1.3 },
    rooms: [
      ...PS(-5.3, 1, 1.5, 7.5, 'Void #', 'Vide #', 'void', 'Void'),
      ...PS(1, 11.9, 0.3, 8, 'WBT 4#', 'WBT 4#', 'tank', 'WBT 4#'),
      ...PS(11.9, 24.2, 0.3, 8, 'Fresh water tank 2#', 'Citerne eau douce 2#', 'tank', 'FW 2#'),
      ...PS(24.2, 35, 2, 8, 'Fresh water tank 1#', 'Citerne eau douce 1#', 'tank', 'FW 1#'),
      R(29, 35, -2, 2, 'HiPAP trunk', 'Puits HiPAP', 'trunk', 'HiPAP'),
      R(35, 35.9, -8, 8, 'Cofferdam 1', 'Cofferdam 1', 'void', 'CD 1'),
      ...PS(35.9, 56.2, 0, 3.8, 'FO tank #', 'Citerne FO #', 'tank', 'FO #'),
      ...PS(35.9, 56.2, 3.8, 8, 'WBT 3#', 'WBT 3#', 'tank', 'WBT 3#'),
      ...PS(56.2, 66, 2.9, 8, 'Anti-heeling tank #', 'Citerne anti-gîte #', 'tank', 'A-heel #'),
      R(56.2, 66, -2.9, 2.9, 'Moon pool', 'Moon pool', 'trunk', 'Moon pool'),
      ...PS(66, 80, 3.8, 8, 'WBT 2#', 'WBT 2#', 'tank', 'WBT 2#'),
      R(66.3, 70, -3.8, 3.8, 'FO overflow tank', 'Citerne trop-plein FO', 'tank', 'FO ovfl.'),
      R(70, 76, -3.8, 3.8, 'Bilge water tank', 'Citerne eaux de cale', 'tank', 'Bilge'),
      R(76, 80, -3.8, 0, 'Waste oil tank', 'Citerne huiles usées', 'tank', 'Waste oil'),
      R(76, 80, 0, 3.8, 'Sludge / LO tank', 'Citerne boues / huile', 'tank', 'Sludge'),
      ...PS(80, 85.3, 3.8, 8, 'Cofferdam 2#', 'Cofferdam 2#', 'void', 'CD 2#'),
      ...PS(80, 91.3, 0, 3.8, 'Grey water tank #', 'Citerne eaux grises #', 'tank', 'Grey #'),
      ...PS(91.3, 95, 3.6, 6, 'FO tank (fwd) #', 'Citerne FO (av.) #', 'tank', 'FO'),
      P([[91.3, -3.6], [92.5, -3.6], [92.5, -2.4], [95, -2.4], [95, 2.4], [92.5, 2.4], [92.5, 3.6], [91.3, 3.6]], 'Sewage tank', 'Citerne eaux noires', 'tank', 'Sewage'),
      ...PS(92.5, 95, 2.4, 3.6, 'Sea chest # (box cooler)', 'Sea chest # (box cooler)', 'trunk', 'SC'),
      ...PS(95, 108, 2, 6, 'WBT 1#', 'WBT 1#', 'tank', 'WBT 1#'),
      R(96, 104.6, -2, 2, 'Retractable thruster', 'Propulseur rétractable', 'mach', 'Retract.'),
      R(108, 114.4, -4, 4, 'Void', 'Vide', 'void'),
      R(114.4, 118.5, -2, 2, 'Void space', 'Espace vide', 'void', 'Void'),
      R(118.5, 126.5, -2, 2, 'Fore peak tank', 'Coqueron avant', 'tank', 'FPT'),
    ],
  },
  hull: {
    en: 'Hull exterior', fr: 'Coque extérieure', z0: 0, z1: 9.1, exterior: true, outline: { wl: 9.1 },
    rooms: [
      { flat: true, en: 'Flat of bottom', fr: 'Fond plat', k: 'line' },
      R(56.7, 66.7, -2.7, 2.7, 'Moon pool opening', 'Ouverture du moon pool', 'trunk', 'Moon pool'),
      ...PS(92.5, 95, 2.4, 3.6, 'Sea chest grating # (box cooler)', 'Grille de sea chest # (box cooler)', 'trunk', 'SC'),
      ...PS(-5.3, -1.3, 1.6, 5.6, 'Azimuth thruster #', 'Propulseur azimutal #', 'equip', 'Azi #'),
      R(98, 101, -1.4, 1.4, 'Retractable azimuth thruster', 'Propulseur azimutal rétractable', 'equip', 'Retract.'),
      R(109.2, 112.8, -4.5, 4.5, 'Bow tunnel thruster 1 (grids P and S)', 'Propulseur tunnel 1 (grilles BB et TB)', 'equip', 'Tunnel 1'),
      R(115.2, 118.8, -3.3, 3.3, 'Bow tunnel thruster 2 (grids P and S)', 'Propulseur tunnel 2 (grilles BB et TB)', 'equip', 'Tunnel 2'),
    ],
  },
};
export const DECK_KEYS = ['bridge', 'acc03', 'acc02', 'acc01', 'main', 'tween', 'tanktop', 'btt', 'hull'];

// Appendages and deck equipment for the 3D view and the profile.
export const THRUSTERS = {
  azimuth: [[-3.3, -3.6, 1.2], [-3.3, 3.6, 1.2]], // x, y, z of each pod (Ø 2.0 m)
  retractable: [59.7, 0, -0.9],
  tunnels: [[66.6, 2.4], [70.2, 3.2]], // x, z of the tunnel centrelines: frames 111 and 117, 2.4 and 3.2 m above base
};
export const MOON_POOL = { x0: 34, x1: 40, y: 2.7 };
export const CRANE = { x: 7, y: 3.5, pedestalTop: 12.5, houseTop: 15.3, boom: [[7, 15], [-6, 19.2]], jib: [[-6, 19.2], [-9.4, 14.5]] };
export const MAST = { x: 50.8, z0: 24.8, z1: 31.2 };
