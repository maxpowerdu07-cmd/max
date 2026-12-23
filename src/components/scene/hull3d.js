// The shell of a vessel, lofted through her waterlines: two halves, smooth between the measured heights, red
// below the water line. The half the camera looks at can be cut away by the planes of its materials (ship3d.js).
import * as THREE from 'three';
import { LOWER_WL, UPPER_WL, MOON_POOL, THRUSTERS } from '../../lib/rov1679.js';
import { hullStations } from '../../lib/hull.js';
import { bothSides } from '../../lib/geo.js';
import { plainHull } from '../drawing/frame.js';

const N = 84;                     // stations along a waterline
export const WATER = 5.75;        // the painted water line, and the top of the dark band over it
const BOOT = 6.2;
export const CUT = [4.5, 66, 0.45]; // plating taken off the near side: from, to, above (metres)

export const breadthOn = (pts, x) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, ha] = pts[i - 1], [b, hb] = pts[i]; return ha + ((hb - ha) * (x - a)) / (b - a || 1); }
  return 0;
};
const sample = (pts, from = pts[0][0]) => { const to = pts[pts.length - 1][0]; return Array.from({ length: N + 1 }, (_, k) => { const x = from + ((to - from) * k) / N; return [x, breadthOn(pts, x)]; }); };

// Waterlines at the heights `zs` between those of the table: a cubic from height to height, held between its two
// neighbours so the plating never swells past what was measured.
function smooth(table, zs) {
  const T = table.map(([z, pts]) => [z, sample(pts)]);
  return zs.map((z) => {
    let i = 0; while (i < T.length - 2 && z > T[i + 1][0]) i++;
    const [za, A] = T[i], [zb, B] = T[i + 1], P = (T[i - 1] || T[i]), Q = (T[i + 2] || T[i + 1]), d = zb - za || 1, t = Math.max(0, Math.min(1, (z - za) / d));
    const h1 = 2 * t ** 3 - 3 * t * t + 1, h2 = t ** 3 - 2 * t * t + t, h3 = 3 * t * t - 2 * t ** 3, h4 = t ** 3 - t * t;
    const mix = (k, c) => {
      const a = A[k][c], b = B[k][c], ma = i ? ((b - P[1][k][c]) / (zb - P[0])) * d : b - a, mb = T[i + 2] ? ((Q[1][k][c] - a) / (Q[0] - za)) * d : b - a;
      return Math.max(Math.min(a, b), Math.min(Math.max(a, b), h1 * a + h2 * ma + h3 * b + h4 * mb));
    };
    return [z, A.map((_, k) => [mix(k, 0), mix(k, 1)])];
  });
}

const LOW = smooth(LOWER_WL, [0, 0.12, 0.3, 0.6, 0.95, 1.3, 1.7, 2.1, 2.45, 2.75, 3.2, 3.7, 4.1, 4.42, 4.7, 5, 5.3, 5.5, WATER, 6, BOOT, 6.6, 7.2, 7.5, 7.75, 8.2, 8.65, 9.1]);
const UP = smooth(UPPER_WL, [9.1, 9.6, 10.1, 10.6, 11.1, 11.6, 12.1, 12.6, 13.1, 13.6, 14.1, 14.6, 15.1]);
// The bulwark round the forecastle: the deck edge carried up and a little out.
const FORE = UPPER_WL[UPPER_WL.length - 1][1];
const BULWARK = [[15.1, sample(FORE, 71.95)], [15.65, sample(FORE.map(([x, h]) => [x, h * 1.015]), 71.95)], [16.2, sample(FORE.map(([x, h]) => [x, h * 1.03]), 71.95)]];
const from = (rows, x) => rows.map(([z, pts]) => [z, sample(pts, x)]);

// The vessel's half-breadth at (x, z), 0 outside her.
function reader(rows) {
  return (x, z) => {
    let i = 0; while (i < rows.length - 2 && z > rows[i + 1][0]) i++;
    const [za, A] = rows[i], [zb, B] = rows[i + 1], t = Math.max(0, Math.min(1, (z - za) / (zb - za || 1)));
    const at = (P) => (x < P[0][0] || x > P[N][0] ? 0 : breadthOn(P, x));
    return at(A) + (at(B) - at(A)) * t;
  };
}
const lowAt = reader(LOW), upAt = reader(UP);
export const rovBreadth = (x, z) => (z <= 9.1 ? lowAt(x, z) : x < 40 ? 8 : upAt(x, z));

// One side of a set of waterlines as a mesh: plating outside, lighter paint inside.
function plating(rows, side, xc, finish) {
  const pos = [], idx = [[], [], []];
  rows.forEach(([z, pts]) => pts.forEach(([x, h]) => pos.push(x - xc, z, side * h)));
  for (let i = 0; i < rows.length - 1; i++) {
    const z = (rows[i][0] + rows[i + 1][0]) / 2, to = idx[z < WATER ? 0 : z < BOOT ? 1 : 2];
    for (let k = 0; k < N; k++) { const a = i * (N + 1) + k, b = a + 1, d = a + N + 1, c = d + 1; if (side > 0) to.push(a, b, c, a, c, d); else to.push(a, c, b, a, d, c); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx.flat()); g.computeVertexNormals();
  let at = 0; idx.forEach((l, i) => { g.addGroup(at, l.length, i); at += l.length; });
  const out = new THREE.Mesh(g, [finish('anti'), finish('boot'), finish('side')]), inner = new THREE.Mesh(g, finish('inside'));
  [out, inner].forEach((m) => { m.receiveShadow = true; }); out.castShadow = true;
  return [out, inner];
}

// A patch laid on the plating (a port, a thruster tunnel, the ship's name): [u, v] in 0..1 to (x, z).
export function patch(hb, side, xc, at, nu, nv, off = 0.03) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [x, z] = at(i / nu, j / nv); pos.push(x - xc, z, side * (hb(x, z) + off)); uv.push(side > 0 ? i / nu : 1 - i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, d = a + nu + 1, c = d + 1; if (side > 0) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const line = (rows, z) => rows.find((r) => r[0] === z)[1];
const onSide = (pts, z, s) => pts.map(([x, h]) => [x, s * h, z]);

// ---------- the ROV vessel ----------
// S gathers the flat parts, `ink` the lines on the plating, which the cut takes away with it.
export function rovHull({ xc, S, ink, finish, pen }) {
  const group = new THREE.Group(), pool = [[MOON_POOL.x0, -MOON_POOL.y], [MOON_POOL.x1, -MOON_POOL.y], [MOON_POOL.x1, MOON_POOL.y], [MOON_POOL.x0, MOON_POOL.y]];
  // Flat of bottom, with the moon pool through it; the raised stern and the transom between the two halves.
  S.extrude('anti', bothSides(LOW[0][1]), 'z', 0, 0.001, { holes: [pool], pen: null });
  for (let i = 0; i < LOW.length - 1; i++) {
    const [za, A] = LOW[i], [zb, B] = LOW[i + 1], z = (za + zb) / 2;
    S.quad(z < WATER ? 'anti' : z < BOOT ? 'boot' : 'side', [A[0][0], -A[0][1], za], [A[0][0], A[0][1], za], [B[0][0], B[0][1], zb], [B[0][0], -B[0][1], zb]);
  }
  const stern = LOW.filter((r) => r[0] >= 5.3);
  [-1, 1].forEach((s) => {
    const upper = [[UP.filter((r) => r[0] <= 12.1), s > 0 ? 31.45 : 33.05], [UP.filter((r) => r[0] >= 12.1), s > 0 ? 47.3 : 41.4]].map(([rows, x]) => from(rows, x));
    [LOW, ...upper, BULWARK].forEach((rows) => plating(rows, s, xc, finish).forEach((m) => group.add(m)));
    // Edges: main deck aft, boat deck, forecastle, bulwark, stem and transom, and the water line.
    const deck = line(LOW, 9.1);
    ink.path(onSide(deck.filter(([x]) => x <= 32), 9.1, s), 'line'); ink.path(onSide(line(LOW, WATER), WATER, s), 'wl');
    ink.path(onSide(line(upper[0], 12.1).filter(([x]) => x <= 48), 12.1, s), 'line'); ink.path(onSide(line(upper[1], 15.1), 15.1, s), 'line');
    ink.path(onSide(BULWARK[2][1], 16.2, s), 'line'); ink.path(onSide(BULWARK[2][1], 16.2, s).slice(0, 1).concat([[71.95, s * BULWARK[0][1][0][1], 15.1]]), 'line');
    ink.path(upper[0].map(([z, p]) => [p[0][0], s * p[0][1], z]), 'line'); ink.path(upper[1].map(([z, p]) => [p[0][0], s * p[0][1], z]), 'line');
    ink.path(stern.map(([z, p]) => [p[0][0], s * p[0][1], z]), 'line');
    // Bilge keel.
    const keel = [[25.7, 2.25], [30, 1.75], [35, 1.4], [40, 1.22], [44.6, 1.38]].map(([x, z]) => [[x, s * rovBreadth(x, z), z], [x, s * (rovBreadth(x, z) + 0.28), z - 0.28]]);
    keel.slice(1).forEach(([a, b], i) => { S.quad('anti', keel[i][0], a, b, keel[i][1]); ink.seg(keel[i][1], b, 'line'); });
    // Tunnel thrusters: the mouths in the bow, with their bars.
    THRUSTERS.tunnels.forEach(([x, z]) => {
      const g = patch(rovBreadth, s, xc, (u, v) => { const t = u * Math.PI * 2; return [x + Math.cos(t) * v * 1.05, z + Math.sin(t) * v * 1.05]; }, 28, 2, 0.04);
      const m = new THREE.Mesh(g, finish('hole')); group.add(m);
      const round = Array.from({ length: 29 }, (_, i) => { const t = (i / 28) * Math.PI * 2, px = x + Math.cos(t) * 1.08, pz = z + Math.sin(t) * 1.08; return [px, s * (rovBreadth(px, pz) + 0.05), pz]; });
      ink.path(round, 'line');
      [-0.6, -0.2, 0.2, 0.6].forEach((d) => { const h = Math.sqrt(1.05 ** 2 - d * d); ink.seg([x + d, s * (rovBreadth(x + d, z - h) + 0.06), z - h], [x + d, s * (rovBreadth(x + d, z + h) + 0.06), z + h], 'pale'); });
    });
    // Ports in the plating.
    [[13.8, [62.65, 65.65, 69.3], 0.24], [10.85, [48.2, 50.6, 53, 56.05, 59.05, 61.45, 63.85, 66.25], 0.24], [7.95, [60.5, 66.55, 70.2], 0.3]].forEach(([z, xs, r]) => xs.forEach((x) => {
      group.add(new THREE.Mesh(patch(rovBreadth, s, xc, (u, v) => { const t = u * Math.PI * 2; return [x + Math.cos(t) * v * r, z + Math.sin(t) * v * r]; }, 14, 1, 0.03), finish('glass-hull')));
    }));
  });
  ink.path([...LOW, ...UP.slice(1)].map(([z, p]) => [p[N][0], 0, z]).concat([[81.9, 0, 16.2]]), 'line');
  ink.path(LOW.filter((r) => r[0] <= 4.42).map(([z, p]) => [p[0][0], 0, z]), 'line');
  ink.path(bothSides([[stern[0][1][0][0], stern[0][1][0][1]]]).map(([x, y]) => [x, y, 5.3]), 'line');
  // The edge of the cut, one for each side.
  const [xa, xb, zc] = CUT, edge = {};
  [-1, 1].forEach((s) => {
    const zs = (a, b) => Array.from({ length: 24 }, (_, i) => a + ((b - a) * i) / 23), low = [];
    for (let x = xa; x <= xb + 0.01; x += (xb - xa) / 60) if (rovBreadth(x, zc) > 0.02) low.push([x, s * rovBreadth(x, zc), zc]);
    edge[s] = [zs(9.1, zc).map((z) => [xa, s * rovBreadth(xa, z), z]).filter((p) => Math.abs(p[1]) > 0.02), low, zs(zc, 15.1).map((z) => [xb, s * rovBreadth(xb, z), z])];
  });
  return { group, edge, breadth: rovBreadth, ink: pen };
}

// ---------- any other vessel ----------
// A plain hull of her length and beam: the outline of her deck plan, a flat keel, a raked stem.
export function plainHull3D({ xc, L, B, D, S, ink, finish }) {
  const side = plainHull(L, D), st = hullStations().map(([y, h]) => [1 - (y - 8) / 266, h]).reverse(), top = 1.22 * D;
  const stem = (z) => { const p = side.filter(([x]) => x > L / 2 && x >= 0.88 * L); for (let i = 1; i < p.length; i++) if (z <= p[i][1] && p[i][1] > p[i - 1][1]) return p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * (z - p[i - 1][1])) / (p[i][1] - p[i - 1][1]); return L; };
  const tail = (z) => (z < 0.45 * D ? 0.09 * L * (1 - Math.sqrt(z / (0.45 * D))) : 0);
  const full = (z) => 0.62 + 0.38 * Math.min(1, z / (0.3 * D)) ** 0.45;
  const row = (z, a = 0) => { const x0 = Math.max(tail(z), a), x1 = stem(z); return [z, sample(st.map(([t, h]) => [tail(z) + (x1 - tail(z)) * t, Math.max(0, h) * full(z) * (B / 2)]), x0)]; };
  const zs = [0, 0.04, 0.1, 0.2, 0.32, 0.45, 0.6, 0.62, 0.72, 0.86, 1].map((k) => k * D), low = zs.map((z) => row(z)), fore = [D, 1.1 * D, top].map((z) => row(z, 0.82 * L));
  const breadth = reader(low), group = new THREE.Group(), wet = 0.62 * D, paint = (z) => (z < wet ? 'anti' : 'side');
  S.extrude('anti', bothSides(low[0][1]), 'z', 0, 0.001, { pen: null });
  for (let i = 0; i < low.length - 1; i++) { const [za, A] = low[i], [zb, C] = low[i + 1]; S.quad(paint((za + zb) / 2), [A[0][0], -A[0][1], za], [A[0][0], A[0][1], za], [C[0][0], C[0][1], zb], [C[0][0], -C[0][1], zb]); }
  S.quad('side', [0.82 * L, -fore[0][1][0][1], D], [0.82 * L, fore[0][1][0][1], D], [0.82 * L, fore[2][1][0][1], top], [0.82 * L, -fore[2][1][0][1], top]);
  S.extrude('deck', bothSides(fore[2][1]), 'z', top - 0.12, top);
  const scale = WATER / wet; // the bands of paint are set for the ROV vessel's water line
  [-1, 1].forEach((s) => {
    [low, fore].forEach((rows) => plating(rows.map(([z, p]) => [z * scale, p]), s, xc, finish).forEach((m) => { m.scale.y = 1 / scale; group.add(m); }));
    ink.path(onSide(low[low.length - 1][1], D, s), 'line'); ink.path(onSide(low.find((r) => Math.abs(r[0] - wet) < 1e-6)[1], wet, s), 'wl'); ink.path(onSide(fore[2][1], top, s), 'line');
    ink.path(low.map(([z, p]) => [p[0][0], s * p[0][1], z]), 'line');
  });
  ink.path([...low, ...fore.slice(1)].map(([z, p]) => [p[N][0], 0, z]), 'line');
  const xa = 0.06 * L, xb = 0.8 * L, zc = 0.06 * D, edge = {};
  [-1, 1].forEach((s) => {
    const seq = (a, b, n = 24) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
    edge[s] = [seq(D, zc).map((z) => [xa, s * breadth(xa, z), z]), seq(xa, xb, 60).map((x) => [x, s * breadth(x, zc), zc]), seq(zc, D).map((z) => [xb, s * breadth(xb, z), z])];
  });
  return { group, edge, breadth, cut: [xa, xb, zc] };
}
