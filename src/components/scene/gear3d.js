// What stands in and on the hull in 3D: decks, bulkheads and fittings of any vessel, and for the ROV vessel her
// deck houses, wheelhouse, masts, crane, launch tower, boat and thrusters, at the places measured on the profile
// (drawing/ship-profile.js) and on the deck plans.
import { BRIDGE, HALF, HOUSE, MOON_POOL, THRUSTERS, TOP03, WHEELHOUSE, WINDOWS } from '../../lib/rov1679.js';
import { bothSides, roomBounds } from '../../lib/geo.js';
import { rovBreadth } from './hull3d.js';

const box = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const lerp = (a, b, t) => a.map(([x, y], i) => [x + (b[i][0] - x) * t, y + (b[i][1] - y) * t]);

// ---------- rooms ----------
// Bulkheads of a deck from its rooms. The outermost ones on each side go with that side's plating (`near`), so a
// cut opens the cabins; those on the shell are the shell itself. `hb(x, z)` is the half-breadth of the hull.
export function rooms({ S, near, d, z0, z1, hb }) {
  const list = d.rooms.filter((r) => !r.flat && r.k !== 'line' && r.k !== 'open'), top = z1 - 0.22;
  const reach = (x, s) => list.reduce((m, r) => { const b = roomBounds(r); return x > b.x0 && x < b.x1 ? Math.max(m, s * (s > 0 ? b.y1 : b.y0)) : m; }, 0);
  const wall = (fin, [ax, ay], [bx, by]) => {
    if (Math.abs(ax - bx) < 0.02) { // across the ship: its ends follow the hull
      const n = 5, x = ax, lo = Math.min(ay, by), hi = Math.max(ay, by), at = (z) => { const h = hb(x, z) - 0.02; return [Math.max(lo, -h), Math.min(hi, h)]; };
      for (let i = 0; i < n; i++) {
        const za = z0 + ((top - z0) * i) / n, zb = z0 + ((top - z0) * (i + 1)) / n, [a0, a1] = at(za), [b0, b1] = at(zb);
        if (a1 <= a0 && b1 <= b0) continue;
        S.quad(fin, [x, a0, za], [x, Math.max(a0, a1), za], [x, Math.max(b0, b1), zb], [x, b0, zb], 0.8 + (0.2 * i) / n, 0.8 + (0.2 * (i + 1)) / n);
        S.seg([x, a0, za], [x, b0, zb], 'fine'); S.seg([x, a1, za], [x, b1, zb], 'fine');
      }
      const [t0, t1] = at(top), [f0, f1] = at(z0 + 0.01); if (t1 > t0) S.seg([x, t0, top], [x, t1, top], 'fine'); if (f1 > f0) S.seg([x, f0, z0 + 0.01], [x, f1, z0 + 0.01], 'fine');
      return;
    }
    const n = Math.max(1, Math.round(Math.abs(bx - ax) / 1.5)), m = 3, side = Math.sign(ay) || 1, along = Math.abs(ay - by) < 0.02;
    const T = along && Math.abs(ay) > 1 && Math.abs(ay) >= reach((ax + bx) / 2, side) - 0.05 && near ? near[side] : S;
    // Where the hull narrows, the wall stops on the plating; one that lies wholly on it is the plating itself.
    const at = (i, z) => { const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n, h = Math.max(0, hb(x, z) - 0.05); return [x, Math.sign(y) * Math.min(Math.abs(y), h), z, Math.abs(y) - h]; };
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const za = z0 + ((top - z0) * j) / m, zb = z0 + ((top - z0) * (j + 1)) / m, q = [at(i, za), at(i + 1, za), at(i + 1, zb), at(i, zb)];
      if (q.every((c) => c[3] > -0.35)) continue;
      T.quad(fin, ...q, 0.8 + (0.2 * j) / m, 0.8 + (0.2 * (j + 1)) / m);
      if (j === m - 1) T.seg(q[3], q[2], 'fine'); if (!j) T.seg(q[0], q[1], 'fine');
    }
  };
  list.forEach((r) => {
    const b = roomBounds(r), h = z1 - z0;
    if (r.k === 'equip') { machine(S, r, b, z0, h); return; }
    if (r.k === 'hatch') { S.box('gear', b.x0, b.x1, b.y0, b.y1, z0, z0 + 0.4); S.seg([b.x0, (b.y0 + b.y1) / 2, z0 + 0.41], [b.x1, (b.y0 + b.y1) / 2, z0 + 0.41], 'fine'); return; }
    const pts = r.poly || box(b.x0, b.x1, b.y0, b.y1), fin = r.k === 'tank' || r.k === 'void' ? 'tank' : 'wall';
    pts.forEach((p, i) => wall(fin, p, pts[(i + 1) % pts.length]));
    if (r.k === 'stair') stairs(S, b, z0, z1);
    if (r.k === 'cabin') cabin(S, b, z0, hb);
  });
}
function stairs(S, b, z0, z1) {
  const n = 12, y0 = b.y0 + 0.2, y1 = Math.min(b.y1 - 0.1, y0 + 1), x0 = b.x0 + 0.3, x1 = b.x1 - 0.3;
  for (let i = 0; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * (i + 1)) / n - 0.12; S.box('gear', x, x + (x1 - x0) / n, y0, y1, z - 0.06, z, i % 2 ? null : 'fine'); }
}
function cabin(S, b, z0, hb) {
  const s = Math.sign(b.y0 + b.y1) || 1, out = Math.min(Math.abs(s > 0 ? b.y1 : b.y0) - 0.15, hb(b.x0 + 0.1, z0) - 0.3, hb(b.x1 - 0.1, z0) - 0.3), y = s * out, x = b.x0 + 0.12;
  if (out < Math.abs(s > 0 ? b.y0 : b.y1) + 2) return;
  S.box('bed', x, x + 0.95, Math.min(y, y - s * 2), Math.max(y, y - s * 2), z0, z0 + 0.6, 'fine');
  if (b.x1 - b.x0 > 2.6) S.box('equip', b.x1 - 0.75, b.x1 - 0.12, Math.min(y, y - s * 1.3), Math.max(y, y - s * 1.3), z0, z0 + 0.78, 'fine');
}
// Equipment by what it is: generating sets, drums, consoles, cylinders, else a casing.
function machine(S, r, b, z0, h) {
  const n = r.en, L = b.x1 - b.x0, W = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  if (/Genset/.test(n)) {
    S.box('dark', b.x0, b.x1, b.y0 + 0.1, b.y1 - 0.1, z0 + 0.05, z0 + 0.42); S.box('equip', b.x0 + 0.15, b.x0 + L * 0.58, b.y0 + 0.3, b.y1 - 0.3, z0 + 0.42, z0 + 1.4); S.box('gear', b.x0 + 0.5, b.x0 + L * 0.54, b.y0 + 0.48, b.y1 - 0.48, z0 + 1.4, z0 + 2.2);
    S.bar('equip', [b.x0 + L * 0.63, cy, z0 + 1.05], [b.x1 - 0.2, cy, z0 + 1.05], 0.62, { n: 18, pen: 'line' }); [0.18, 0.28, 0.38, 0.48].forEach((t) => S.bar('dark', [b.x0 + L * t, b.y1 - 0.32, z0 + 0.95], [b.x0 + L * t, b.y1 - 0.24, z0 + 0.95], 0.2, { n: 12, pen: 'fine' }));
    return;
  }
  if (/LARS|Workboat|Rescue|Liferaft|winch|Crane|Capstan|Bitts|Windlass/i.test(n)) return; // modelled with the gear
  if (/console/i.test(n)) { S.box('dark', b.x0, b.x1, b.y0, b.y1, z0, z0 + 0.95); S.box('equip', b.x0 + L * 0.2, b.x0 + L * 0.5, b.y0 + 0.1, b.y1 - 0.1, z0 + 0.95, z0 + 1.35); return; }
  if (/thruster/i.test(n)) {
    const rr = Math.min(L, W) / 2;
    if (/Azimuth/.test(n) && rr > 1) { S.bar('gear', [cx, cy, z0], [cx, cy, z0 + 0.7], rr * 0.9, { n: 26, pen: 'line' }); S.bar('equip', [cx, cy, z0 + 0.7], [cx, cy, z0 + 1.6], rr * 0.5, { n: 20, pen: 'line' }); return; }
    S.bar('equip', [cx, cy, z0 + 0.3], [cx, cy, z0 + 2.4], 0.6, { n: 16, pen: 'line' }); return;
  }
  S.box('equip', b.x0 + 0.05, b.x1 - 0.05, b.y0 + 0.05, b.y1 - 0.05, z0, z0 + Math.min(1.9, h * 0.55), 'line');
}

// ---------- the ROV vessel ----------
// Panes along an outline between two heights, outside it. `spots`: distances along each side, or a spacing.
function panes(T, a, b, z, w, h, step, out) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = Math.floor((len - w - 0.5) / step) + 1;
  if (len < w + 0.4) return;
  for (let i = 0; i < Math.max(1, n); i++) {
    const t = len / 2 + (i - (Math.max(1, n) - 1) / 2) * step, p = [a[0] + u[0] * t + out[0] * 0.03, a[1] + u[1] * t + out[1] * 0.03], q = (d, dz) => [p[0] + u[0] * d, p[1] + u[1] * d, z + dz];
    T.quad('glass', q(-w / 2, -h / 2), q(w / 2, -h / 2), q(w / 2, h / 2), q(-w / 2, h / 2));
  }
}
// The walls of a deck house: the sides go with the plating of their side, the ends stay.
function house({ S, near, pts, z0, z1, windows, closed }) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.05) return;
    let n = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len]; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (Math.abs(n[1]) > 0.5 ? n[1] * m[1] < 0 : n[0] * (m[0] - cx) < 0) n = [-n[0], -n[1]];
    const T = Math.abs(n[1]) > 0.7 && !closed ? near[Math.sign(m[1]) || 1] : S;
    T.quad('house', [...a, z0], [...b, z0], [...b, z1], [...a, z1], 0.92, 1);
    T.path([[...a, z0], [...b, z0], [...b, z1], [...a, z1]], 'line', true);
    if (windows) panes(T, a, b, windows.z, windows.w, windows.h, windows.step, n);
  });
}

export function rovGear({ S, near, decks }) {
  const { x0: mx0, x1: mx1, y: my } = MOON_POOL, pool = box(mx0, mx1, -my, my), tower = box(33.05, 40.05, -3.6, 3.6), pair = (f) => [-1, 1].forEach(f);
  // Decks. The launch tower and the moon pool go through them.
  const inset = (h, z) => h.map(([x, y]) => [x, Math.min(y, rovBreadth(x, z)) - 0.06]).filter(([, y], i, a) => y > 0 || i === a.length - 1).map(([x, y]) => [x, Math.max(0, y)]);
  S.extrude('deck', bothSides(HALF.main), 'z', 8.95, 9.1, { holes: [pool] });
  S.extrude('floor', bothSides(inset(HALF.tween, 5.98)), 'z', 5.98, 6.1, { holes: [pool], pen: 'fine' });
  S.extrude('floor', bothSides(inset(HALF.tanktop, 2.63)), 'z', 2.63, 2.75, { holes: [pool], pen: 'fine' });
  S.extrude('floor', bothSides(HALF.acc01), 'z', 11.98, 12.1, { holes: [tower], pen: 'line' });
  S.extrude('floor', [[33.05, -3.62], [33.05, -7.95], ...HALF.fcsle.map(([x, y]) => [x, -y]), ...HALF.fcsle.slice().reverse().filter(([, y]) => y > 0), [41.4, -3.62]], 'z', 14.98, 15.1, { holes: [box(42.35, 45.1, 1, 6.2)], pen: 'line' });
  S.extrude('deck', TOP03, 'z', 18.3, 18.45); S.extrude('deck', BRIDGE, 'z', 21.2, 21.4); S.extrude('floor', box(32.94, 41.36, -8.05, -3.36), 'z', 16.78, 16.9);
  decks.forEach(({ d, key }) => { if (!d.exterior) rooms({ S, near, d, z0: key === 'acc03' ? 18.45 : d.z0, z1: d.z1, hb: d.z0 > 15 ? () => 9 : rovBreadth }); });

  // Working deck: bulwark round the stern, guard rails, hatches, capstans, sheathing.
  const aft = HALF.main.filter(([x]) => x <= 2), hbAft = (x) => rovBreadth(x, 9.05);
  pair((s) => {
    const pts = [[-7.85, 7.6], [-2.7, 7.78]].map(([x, y]) => [x, s * y]);
    S.quad('side', [...pts[0], 9.1], [...pts[1], 9.1], [...pts[1], 10.2], [...pts[0], 10.2]); S.path([[...pts[1], 9.1], [...pts[1], 10.2], [...pts[0], 10.2]], 'line');
    const run = Array.from({ length: 10 }, (_, i) => { const x = -2.7 + (34.1 * i) / 9; return [x, s * (hbAft(x) - 0.05)]; });
    S.rail(run, 9.1, { step: 1.2 }); run.slice(1).forEach((p, i) => S.quad('side', [...run[i], 9.1], [...p, 9.1], [...p, 9.4], [...run[i], 9.4]));
    S.bar('gear', [-4.5, s * 5.3, 9.1], [-4.5, s * 5.3, 9.8], 0.5, { r2: 0.34, n: 14 }); S.bar('gear', [-4.5, s * 5.3, 9.8], [-4.5, s * 5.3, 10.05], 0.52, { n: 14, pen: 'line' });
    [[-6.4, 6.4], [3.4, 7.1], [16.2, 7.2], [28, 7.2]].forEach(([x, y]) => [0, 0.7].forEach((d) => S.bar('dark', [x + d, s * y, 9.1], [x + d, s * y, 9.65], 0.16, { n: 10, pen: 'fine' })));
  });
  S.quad('side', [-7.9, -7.6, 9.1], [-7.9, 7.6, 9.1], [-7.95, 7.6, 10.2], [-7.95, -7.6, 10.2]); S.seg([-7.95, -7.6, 10.2], [-7.95, 7.6, 10.2], 'line');
  for (let y = -7; y <= 7; y += 1) S.seg([aft[0][0] + 1, y, 9.13], [31.3, y, 9.13], 'faint');

  // Deck houses.
  house({ S, near, pts: [[47.4, -7.95], [64.9, -7.95], [69, -7.16], [70.86, -3.3], [70.86, 3.24], [68.9, 7.14], [64.9, 7.95], [46.2, 7.95], [46.2, -0.56], [47.4, -0.56]], z0: 15.1, z1: 18.3, windows: { z: 16.8, w: 0.62, h: 0.8, step: 2.45 } });
  house({ S, near, pts: HOUSE, z0: 18.45, z1: 21.2, windows: { z: 19.96, w: 0.6, h: 0.74, step: 2.6 } });
  house({ S, near, pts: box(32.94, 41.36, -8.05, -3.36), z0: 16.9, z1: 19.98, windows: { z: 18.6, w: 1.1, h: 0.8, step: 2.6 } });
  S.quad('house', [41.4, -7.95, 12.1], [41.4, -0.56, 12.1], [41.4, -0.56, 18.3], [41.4, -7.95, 18.3]); S.path([[41.4, -7.95, 12.1], [41.4, -0.56, 12.1], [41.4, -0.56, 18.3], [41.4, -7.95, 18.3]], 'line', true);
  near[-1].quad('house', [41.4, -7.95, 15.1], [47.4, -7.95, 15.1], [47.4, -7.95, 18.3], [41.4, -7.95, 18.3]);
  S.quad('house', [41.4, 0.7, 12.1], [47.3, 0.7, 12.1], [47.3, 0.7, 18.3], [41.4, 0.7, 18.3]); S.path([[41.4, 0.7, 12.1], [41.4, 0.7, 18.3]], 'line');
  S.quad('house', [47.3, 0.7, 12.1], [47.3, 7.95, 12.1], [47.3, 7.95, 15.1], [47.3, 0.7, 15.1]);
  // The side recess of the launch winch, framed by the plating.
  [[41.95, 42.25, 12.1, 18.3], [42.25, 47.3, 16.3, 18.3], [45.4, 47.3, 12.1, 16.3]].forEach(([a, b, c, d]) => near[1].box('house', a, b, 7.75, 7.95, c, d, 'fine'));
  // Wing bulwarks of the forecastle, from the deck house down to the bow.
  pair((s) => { const at = (x) => s * rovBreadth(x, 15.1), y = at(69.4), q = [[68.45, 15.1], [71.95, 15.1], [71.95, 16.2], [69.4, 19.85], [68.45, 19.85]]; S.extrude('house', q, 'y', y - 0.06, y + 0.06); });
  [[TOP03, 18.45], [BRIDGE, 21.4]].forEach(([p, z]) => S.rail(p, z, { step: 1.25, close: true }));
  S.rail(HALF.acc01.slice(0, 1).concat([[41.4, 7.95]]), 12.1); S.rail([[32, 7.9], [32, 4], [32, -4], [32, -7.9], [33, -7.9]], 12.1);

  // Wheelhouse: sill, raked windows all round, eaves and roof.
  const sill = lerp(WHEELHOUSE, WINDOWS, 0.18), low = lerp(WHEELHOUSE, WINDOWS, 0.32), roof = lerp(WHEELHOUSE, WINDOWS, 0.1), n = WINDOWS.length;
  WINDOWS.forEach((p, i) => {
    const j = (i + 1) % n, ring = [[sill, 21.4], [low, 22.9], [WINDOWS, 24.3], [roof, 25.06]];
    ring.slice(1).forEach(([b, zb], k) => { const [a, za] = ring[k]; S.quad(k === 1 ? 'glass' : 'house', [...a[i], za], [...a[j], za], [...b[j], zb], [...b[i], zb], k ? 1 : 0.92, 1); S.seg([...b[i], zb], [...b[j], zb], 'line'); });
    S.seg([...sill[i], 21.4], [...low[i], 22.9], 'line'); S.seg([...WINDOWS[i], 24.3], [...roof[i], 25.06], 'line'); S.seg([...low[i], 22.9], [...p, 24.3], 'pale');
    const len = Math.hypot(WINDOWS[j][0] - p[0], WINDOWS[j][1] - p[1]), m = Math.round(len / 1.5);
    for (let k = 1; k < m; k++) S.seg([low[i][0] + ((low[j][0] - low[i][0]) * k) / m, low[i][1] + ((low[j][1] - low[i][1]) * k) / m, 22.9], [p[0] + ((WINDOWS[j][0] - p[0]) * k) / m, p[1] + ((WINDOWS[j][1] - p[1]) * k) / m, 24.3], 'pale');
  });
  S.extrude('deck', roof, 'z', 25, 25.08, { pen: null }); S.rail(roof, 25.08, { h: 0.9, close: true });
  masts(S, pair); lars(S, near, pair); crane(S); boat(S); thrusters(S, pair);

  // Forecastle: windlasses, bitts, fairleads, rail on the bulwark.
  pair((s) => {
    S.bar('equip', [73.2, s * 0.9, 15.9], [73.2, s * 2.6, 15.9], 0.62, { n: 18, pen: 'line' }); [0.8, 2.7].forEach((y) => S.bar('gear', [73.2, s * y, 15.9], [73.2, s * (y + 0.12), 15.9], 0.86, { n: 20, pen: 'line' })); S.box('dark', 72.3, 74.1, Math.min(s * 0.7, s * 2.9), Math.max(s * 0.7, s * 2.9), 15.1, 15.35);
    [76, 77.4].forEach((x) => S.bar('dark', [x, s * 2.2, 15.1], [x, s * 2.2, 15.85], 0.2, { n: 12, pen: 'fine' }));
  });
}

function masts(S, pair) {
  // Main mast with its radar platforms, scanners and dome; exhaust pipes raked aft from the funnel, on a trestle.
  S.box('gear', 51.12, 51.42, -0.34, 0.34, 25.05, 34.9); S.box('gear', 51.5, 51.74, -0.12, 0.12, 25.05, 36.4); S.box('gear', 50.62, 50.8, -0.7, 0.7, 31.72, 35.4, 'fine'); S.box('gear', 50.6, 51.2, -0.12, 0.12, 31.72, 31.9, null); S.ladder([51.9, 0, 25.1], [51.9, 0, 34.6], 0.4, [0, 1, 0]);
  [[50.4, 54.6, 29.36, 1.1, 0.8], [51.25, 56.5, 27.32, 1.3, 0.7]].forEach(([a, b, z, w, h]) => { S.box('gear', a, b, -w, w, z, z + 0.14); S.rail([[a, -w], [b, -w], [b, w], [a, w]], z + 0.14, { h, step: 0.95, close: true }); });
  S.bar('gear', [54.05, 0, 29.5], [54.05, 0, 30.5], 0.2); S.box('house', 52.72, 55.3, -0.12, 0.12, 30.5, 30.72); S.bar('gear', [55.6, 0, 27.45], [55.6, 0, 28.36], 0.42, { r2: 0.22 }); S.box('house', 53.7, 57.45, -0.14, 0.14, 28.36, 28.62);
  S.bar('gear', [51.74, 0, 33.4], [53.4, 0, 33.4], 0.07); S.bar('gear', [52.74, 0, 33.4], [52.74, 0, 33.6], 0.4); S.ball('house', [52.74, 0, 34.1], 0.66, 14);
  pair((s) => { S.bar('gear', [52.4, s * 0.9, 29.36], [53.2, s * 1.4, 25.1], 0.08, { n: 6 }); S.bar('gear', [54.24, s * 1.1, 27.32], [53.35, s * 1.6, 25.1], 0.08, { n: 6 }); });
  S.extrude('house', [[49.65, 25.05], [49.85, 26.1], [50.3, 26.5], [51, 27.3], [51, 25.05]], 'y', -3.2, -0.62);
  [-2.7, -1.9, -1.1].forEach((y) => { S.bar('dark', [50.7, y, 26.9], [46.45, y, 30.95], 0.2, { n: 10, pen: 'fine' }); });
  [-3, -0.8].forEach((y) => { S.bar('gear', [45.7, y, 25.1], [47, y, 30.1], 0.12, { n: 6 }); S.bar('gear', [47.8, y, 25.1], [47.4, y, 29.7], 0.12, { n: 6 }); for (let k = 0; k < 4; k++) S.seg([45.95 + k * 0.28, y, 26 + k], [47.7 - k * 0.08, y, 26.6 + k], 'line'); });
  [25.9, 27.4, 28.9].forEach((z) => S.bar('gear', [45.9 + (z - 25.9) * 0.27, -3, z], [45.9 + (z - 25.9) * 0.27, -0.8, z], 0.09, { n: 6 }));
  [[58.1, 2.6], [58.1, -2.6]].forEach(([x, y]) => { S.bar('gear', [x, y, 25.05], [x, y, 26.1], 0.07, { n: 6 }); S.bar('house', [x - 0.25, y, 26.3], [x + 0.25, y, 26.3], 0.3, { n: 14, pen: 'fine' }); });
}

function lars(S, near, pair) {
  // The launch tower over the moon pool: legs, ring beams, docking head, roof, winches and the satellite dome.
  [[33.07, 0.4], [39.5, 0.4]].forEach(([x, w]) => pair((s) => S.box('gear', x, x + w, s > 0 ? 3.2 : -3.6, s > 0 ? 3.6 : -3.2, 9.1, 19.5)));
  [12.0, 16.9, 17.2].forEach((z) => { pair((s) => S.box('gear', 33.07, 39.9, s > 0 ? 3.25 : -3.55, s > 0 ? 3.55 : -3.25, z, z + 0.32)); [33.1, 39.55].forEach((x) => S.box('gear', x, x + 0.3, -3.3, 3.3, z, z + 0.32)); });
  pair((s) => { S.bar('gear', [33.3, s * 3.4, 12.3], [39.7, s * 3.4, 16.9], 0.1, { n: 6 }); S.bar('gear', [39.7, s * 3.4, 12.3], [33.3, s * 3.4, 16.9], 0.1, { n: 6 }); S.extrude('gear', [[34, 18.75], [34.45, 18.75], [33.4, 15.55], [32.95, 15.7]], 'y', s * 2.9 - 0.1, s * 2.9 + 0.1); S.extrude('gear', [[38.1, 19.5], [38.5, 19.5], [39.8, 15.6], [39.4, 15.5]], 'y', s * 2.9 - 0.1, s * 2.9 + 0.1); });
  S.box('gear', 34.2, 38.5, -0.5, 0.5, 18.5, 18.85); S.bar('equip', [36.4, 0, 17], [36.4, 0, 18.5], 0.55, { n: 16, pen: 'line' }); S.ring('gear', [36.4, 0, 16.6], [36.4, 0, 17], 0.8, 1.15);
  S.seg([36.4, 0, 16.6], [36.4, 0, 8.2], 'line'); S.box('equip', 35.1, 37.7, -0.95, 0.95, 6.9, 8.1); S.box('dark', 35.2, 37.6, -0.85, 0.85, 6.4, 6.9);
  S.extrude('house', [[32.9, 19.2], [32.9, 19.45], [34.3, 19.98], [41.35, 19.98], [41.35, 19.6], [34.6, 19.55]], 'y', -8.05, 3.8);
  S.rail([[34.4, -8], [41.3, -8], [41.3, 3.7], [34.4, 3.7]], 19.98, { close: true });
  [35.4, 37.7].forEach((x) => { S.box('dark', x, x + 1.7, -1.6, 1.6, 19.98, 20.3); S.bar('equip', [x + 0.85, -1.3, 21], [x + 0.85, 1.3, 21], 0.6, { n: 18, pen: 'line' }); [-1.4, 1.3].forEach((y) => S.bar('gear', [x + 0.85, y, 21], [x + 0.85, y + 0.1, 21], 0.86, { n: 20, pen: 'line' })); });
  S.bar('gear', [35.1, -6.1, 19.98], [35.1, -6.1, 23.2], 0.5, { r2: 0.34, n: 14, pen: 'line' }); S.bar('gear', [35.1, -6.1, 23.1], [35.1, -6.1, 23.3], 1.05, { n: 18, pen: 'line' }); S.ball('house', [35.1, -6.1, 24.75], 1.75, 24);
  // Umbilical winches, starboard in the recess of the house, port on the boat deck.
  [[43.72, 1.3, 5.9, 13.65, 1.05], [37.4, -6.8, -4.1, 13.5, 0.95]].forEach(([x, a, b, z, r]) => { S.box('dark', x - 1.4, x + 1.4, a - 0.1, b + 0.1, 12.1, 12.45); S.bar('equip', [x, a, z], [x, b, z], r * 0.82, { n: 22, pen: 'line' }); [a, (a + b) / 2, b - 0.12].forEach((y) => S.bar('gear', [x, y, z], [x, y + 0.12, z], r * 1.18, { n: 26, pen: 'line' })); });
  S.bar('gear', [42.5, 4.6, 12.4], [44.3, 4.6, 16.1], 0.12, { n: 6 }); near[1].seg([42.25, 7.96, 12.1], [42.25, 7.96, 16.3], 'line');
  // Stair tower at the after end of the deck house.
  S.box('gear', 40.2, 41.3, -0.5, 0.5, 12.1, 12.2, null); [[9.1, 12.1], [12.1, 15.1], [15.1, 18.3]].forEach(([a, b], i) => S.ladder([i % 2 ? 41.1 : 40.2, 2.6, a], [i % 2 ? 40.2 : 41.1, 2.6, b], 0.8, [0, 1, 0], 'line'));
  // Life rafts.
  [5.6, 6.5, 7.4].forEach((y) => S.bar('house', [31.95, y, 12.75], [33.1, y, 12.75], 0.34, { n: 14, pen: 'fine' }));
}

function crane(S) {
  // The offshore crane, starboard on the working deck, knuckle boom stowed towards the stern.
  const X = 9.3, Y = 4.4, slab = (fin, pts, w, pen = 'line') => S.extrude(fin, pts, 'y', Y - w, Y + w, { pen }), disc = (fin, x, z, r, w = 0.18, y = Y) => S.bar(fin, [x, y - w, z], [x, y + w, z], r, { n: 24, pen: 'line' });
  S.bar('gear', [X, Y, 9.1], [X, Y, 15.5], 1.75, { n: 30, pen: 'line' }); S.bar('gear', [X, Y, 12.62], [X, Y, 12.92], 2.3, { r2: 2.95, n: 30, pen: 'line' }); S.bar('dark', [X, Y, 15.5], [X, Y, 15.78], 1.6, { n: 28, pen: 'line' });
  S.rail(Array.from({ length: 24 }, (_, i) => [X + 2.9 * Math.cos((i / 12) * Math.PI), Y + 2.9 * Math.sin((i / 12) * Math.PI)]), 12.92, { step: 0.8, close: true }); S.ladder([X, Y + 2.05, 9.1], [X, Y + 2.05, 12.9], 0.5, [1, 0, 0]);
  S.box('gear', 8.3, 11.6, Y - 1.15, Y + 1.15, 15.78, 19.05); S.box('gear', 6.65, 13.15, Y - 1.9, Y + 1.9, 16.62, 16.8); S.rail([[6.65, Y - 1.9], [13.15, Y - 1.9], [13.15, Y + 1.9], [6.65, Y + 1.9]], 16.8, { h: 0.95, step: 0.9, close: true });
  S.extrude('house', [[7.12, 16.85], [8.2, 16.85], [8.2, 18.7], [6.62, 18.7], [6.7, 18.2]], 'y', Y + 1.15, Y + 2.4); S.quad('glass', [7.09, Y + 1.25, 16.95], [7.09, Y + 2.3, 16.95], [6.6, Y + 2.3, 18.55], [6.6, Y + 1.25, 18.55]); S.quad('glass', [7.2, Y + 2.42, 17.4], [8.05, Y + 2.42, 17.4], [8.05, Y + 2.42, 18.5], [6.85, Y + 2.42, 18.5]);
  // Sheave of the hoist on its platform.
  S.box('gear', 11.3, 15.4, Y - 1.3, Y + 1.3, 18.75, 18.95); S.rail([[11.6, Y - 1.3], [15.4, Y - 1.3], [15.4, Y + 1.3], [11.6, Y + 1.3]], 18.95, { step: 0.95, close: true }); S.ring('gear', [13, Y - 0.3, 21.02], [13, Y + 0.3, 21.02], 1.72, 2.08); S.ring('dark', [13, Y - 0.12, 21.02], [13, Y + 0.12, 21.02], 1.45, 1.74, { pen: 'fine' }); disc('equip', 13, 21.02, 0.42, 0.42);
  for (let k = 0; k < 8; k++) { const t = (k / 8) * Math.PI * 2; S.bar('gear', [13, Y, 21.02], [13 + Math.cos(t) * 1.6, Y, 21.02 + Math.sin(t) * 1.6], 0.07, { n: 6 }); }
  [-0.6, 0.6].forEach((d) => { S.bar('gear', [11.6, Y + d, 18.95], [13, Y + d, 21.02], 0.12, { n: 6 }); S.bar('gear', [14.6, Y + d, 18.95], [13, Y + d, 21.02], 0.12, { n: 6 }); S.bar('gear', [14.9, Y + d, 18.8], [12, Y + d, 17], 0.12, { n: 6 }); });
  // Main boom, knuckle, folded jib and its head.
  slab('gear', [[10.25, 19.05], [10.25, 19.45], [8.75, 20], [-5.66, 20], [-6.05, 19.25], [-6.05, 18.48], [-5, 18.6], [-2.5, 18.42], [0.2, 17.88], [1, 17.7], [1.4, 18.05], [6.62, 18.5], [8.3, 19.05]], 0.5);
  slab('gear', [[-6.12, 19.25], [-5.6, 19.42], [-4.35, 17.38], [2.62, 14.02], [2.1, 13.3], [1.1, 13.75], [-0.85, 14.62], [-3.4, 15.52], [-5.9, 16.45], [-5.95, 17.3], [-6.12, 18.3]], 0.38);
  slab('gear', [[-8.98, 20.02], [-8.72, 20.18], [-8, 20.1], [-7.25, 19.95], [-7.02, 19.62], [-6.12, 18.95], [-6.12, 18.32], [-7.4, 18.82], [-8.15, 19.1]], 0.3); slab('gear', [[2.55, 13.98], [3.3, 13.92], [4.2, 13.12], [4.46, 12.78], [3.72, 12], [3.3, 12.3], [2.1, 13.3]], 0.3);
  [[-7.45, 19.18, 0.55], [-5.42, 15.7, 0.52], [2.9, 13.38, 0.56], [2.15, 12.72, 0.58], [4.1, 12.78, 0.3]].forEach(([x, z, r]) => disc('dark', x, z, r, 0.44));
  [-0.7, 0.7].forEach((d) => { S.bar('equip', [-4.3, Y + d, 17.95], [0.05, Y + d, 17.62], 0.17); S.bar('equip', [2.45, Y + d, 17.5], [7.6, Y + d, 16.6], 0.2); S.rail([[-5.55, Y + d * 0.75], [8.42, Y + d * 0.75]], 20, { h: 0.65, step: 1.27 }); });
  S.path([[-7.1, Y, 19.7], [-2, Y, 20.55], [4.5, Y, 21.55], [12.3, Y, 22.82]], 'line'); [[-2.2, 21.4], [0.7, 21.6], [3.7, 21.8]].forEach(([x, z]) => S.bar('gear', [x, Y, 19.9], [x + 0.1, Y, z], 0.06, { n: 6 }));
  S.seg([2.7, Y, 12.3], [2.7, Y, 11.6], 'line'); S.box('dark', 2.42, 2.98, Y - 0.2, Y + 0.2, 11, 11.62); S.ring('dark', [2.7, Y - 0.06, 10.62], [2.7, Y + 0.06, 10.62], 0.2, 0.34, { n: 14, pen: 'fine' });
  // Boom rest.
  S.bar('gear', [-3.45, Y, 9.1], [-1.6, Y, 13.4], 0.17, { n: 8 }); S.box('gear', -1.76, -1.28, Y - 0.45, Y + 0.45, 9.1, 13.4); S.extrude('gear', [[-1.92, 13.4], [-1.5, 14.6], [-0.62, 14.4], [-1.12, 13.2]], 'y', Y - 0.6, Y + 0.6);
}

function boat(S) {
  // The rescue boat on the boat deck, starboard, in her davit.
  const n = 14, hw = (t) => 1.08 * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.45) / 0.55) ** 2.2)) * (t < 0.1 ? 0.86 + t * 1.4 : 1), Y = 6.5, at = (i) => { const t = i / n, x = 34.05 + 7.5 * t, w = hw(t), k = 13.08 + 0.95 * Math.max(0, (t - 0.55) / 0.45) ** 2, g = 13.85 + 0.42 * t * t; return [[x, Y - w, g], [x, Y - w * 0.72, k + 0.22], [x, Y, k], [x, Y + w * 0.72, k + 0.22], [x, Y + w, g]]; };
  for (let i = 0; i < n; i++) { const a = at(i), b = at(i + 1); for (let j = 0; j < 4; j++) S.quad('boat', a[j], b[j], b[j + 1], a[j + 1]); S.quad('dark', [a[0][0], a[0][1], a[0][2] - 0.25], [b[0][0], b[0][1], b[0][2] - 0.25], [b[4][0], b[4][1], b[4][2] - 0.25], [a[4][0], a[4][1], a[4][2] - 0.25]); S.seg(a[0], b[0], 'line'); S.seg(a[4], b[4], 'line'); S.seg(a[3], b[3], 'fine'); }
  S.path(at(0), 'line'); S.box('house', 37.2, 38.5, Y - 0.4, Y + 0.4, 13.8, 14.8); S.quad('glass', [38.52, Y - 0.35, 14.3], [38.52, Y + 0.35, 14.3], [38.52, Y + 0.35, 14.75], [38.52, Y - 0.35, 14.75]);
  [35.9, 38.4].forEach((x) => S.box('dark', x, x + 0.5, Y - 0.8, Y + 0.8, 12.1, 13.2)); S.box('gear', 36.95, 37.75, 4.3, 4.9, 12.1, 16.2); S.bar('gear', [37.35, 4.6, 16], [37.35, 6.6, 16.6], 0.16, { n: 8 }); S.seg([37.35, 6.6, 16.6], [37.35, 6.6, 14.8], 'line');
}

function thrusters(S, pair) {
  // Azimuth thrusters under the raised stern, and the retractable one lowered forward of the engine room.
  const pod = (x, y, z, r, top) => {
    S.ring('gear', [x - 0.75 * r, y, z], [x + 0.7 * r, y, z], r * 0.92, r * 1.08, { n: 30 }); S.bar('dark', [x - 1.1 * r, y, z], [x + 0.9 * r, y, z], r * 0.3, { r2: r * 0.2, n: 14, pen: 'fine' });
    for (let k = 0; k < 4; k++) { const t = (k / 4) * Math.PI * 2 + 0.4, u = [0, Math.cos(t), Math.sin(t)], v = [0, -Math.sin(t), Math.cos(t)], p = (a, b, d) => [x + d, y + (u[1] * a + v[1] * b) * r, z + (u[2] * a + v[2] * b) * r]; S.quad('equip', p(0.26, -0.12, 0.12), p(0.26, 0.12, -0.12), p(0.88, 0.3, -0.16), p(0.88, -0.24, 0.16)); }
    S.bar('gear', [x + 0.1, y, z + r * 0.2], [x + 0.1, y, top], r * 0.36, { n: 16, pen: 'line' });
  };
  THRUSTERS.azimuth.forEach(([x, y, z]) => { pod(x, y, z, 1.3, 5.3); S.bar('gear', [x + 0.1, y, 5], [x + 0.1, y, 5.4], 1.5, { n: 24, pen: 'line' }); });
  const [x, y, z] = THRUSTERS.retractable; pod(x, y, z, 0.78, 0.2);
  // Sea chest gratings in the flat of bottom.
  pair((s) => { const a = s * 2.42, b = s * 3.65; S.quad('hole', [55.6, a, -0.02], [57.5, a, -0.02], [57.5, b, -0.02], [55.6, b, -0.02]); for (let t = 0; t <= 6; t++) S.seg([55.6 + (1.9 * t) / 6, a, -0.03], [55.6 + (1.9 * t) / 6, b, -0.03], 'pale'); });
}
