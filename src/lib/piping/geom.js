// Geometry of model items, measured once per model: world bounding box, centre, and for long
// pieces (straight pipes) the two end points along their axis. Plain arrays [x, y, z] so the
// route and safety code stay free of three.js.
import * as THREE from 'three';

const MAX_POINTS = 600;
const v = new THREE.Vector3();

// World-space vertex positions of an item's meshes, sampled evenly to at most MAX_POINTS.
export function worldPoints(meshes) {
  const total = meshes.reduce((n, m) => n + (m.geometry && m.geometry.attributes.position ? m.geometry.attributes.position.count : 0), 0);
  const step = Math.max(1, Math.ceil(total / MAX_POINTS));
  const pts = [];
  let i = 0;
  meshes.forEach((m) => {
    const pos = m.geometry && m.geometry.attributes.position;
    if (!pos) return;
    m.updateWorldMatrix(true, false);
    for (let k = 0; k < pos.count; k++, i++) {
      if (i % step) continue;
      v.fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld);
      pts.push([v.x, v.y, v.z]);
    }
  });
  return pts;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.sqrt(dot(a, a));
export const dist = (a, b) => len(sub(a, b));

// Main axis of a point cloud (power iteration on the covariance matrix).
function principalAxis(pts, c) {
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  pts.forEach((p) => { const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2]; xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z; });
  let a = [1, 0.7, 0.3];
  for (let it = 0; it < 40; it++) {
    const b = [xx * a[0] + xy * a[1] + xz * a[2], xy * a[0] + yy * a[1] + yz * a[2], xz * a[0] + yz * a[1] + zz * a[2]];
    const n = len(b); if (!n) return [1, 0, 0];
    a = [b[0] / n, b[1] / n, b[2] / n];
  }
  return a;
}

// Shape of a piece from its points: box, centre, and when it is elongated (straight pipe), its two
// ends, its radius and its length along the axis.
export function shapeOf(pts) {
  if (!pts.length) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  pts.forEach((p) => { for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; } });
  const center = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const mean = [0, 0, 0];
  pts.forEach((p) => { mean[0] += p[0]; mean[1] += p[1]; mean[2] += p[2]; });
  mean[0] /= pts.length; mean[1] /= pts.length; mean[2] /= pts.length;
  const axis = principalAxis(pts, mean);
  let lo = Infinity, hi = -Infinity, radius = 0;
  const proj = pts.map((p) => { const t = dot(sub(p, mean), axis); if (t < lo) lo = t; if (t > hi) hi = t; return t; });
  pts.forEach((p, i) => { const d = sub(p, mean), t = proj[i]; const r = len([d[0] - axis[0] * t, d[1] - axis[1] * t, d[2] - axis[2] * t]); if (r > radius) radius = r; });
  const extent = hi - lo;
  const box = { min, max };
  const diag = dist(min, max);
  // A straight piece is at least twice as long as it is wide.
  if (extent < 2 * (2 * radius) || extent < 1e-6) return { box, center, ends: null, radius, length: Math.max(extent, 2 * radius, diag / 2) };
  const eps = Math.max(extent * 0.02, 1e-6);
  // The centre of the points at each end (box centre: duplicated rim vertices do not bias it).
  const endAt = (target) => {
    const lo3 = [Infinity, Infinity, Infinity], hi3 = [-Infinity, -Infinity, -Infinity];
    pts.forEach((p, i) => { if (Math.abs(proj[i] - target) > eps) return; for (let k = 0; k < 3; k++) { if (p[k] < lo3[k]) lo3[k] = p[k]; if (p[k] > hi3[k]) hi3[k] = p[k]; } });
    return [(lo3[0] + hi3[0]) / 2, (lo3[1] + hi3[1]) / 2, (lo3[2] + hi3[2]) / 2];
  };
  return { box, center, ends: [endAt(lo), endAt(hi)], radius, length: extent };
}

// Distance between two boxes (0 when they touch or overlap).
export function boxGap(a, b) {
  let s = 0;
  for (let k = 0; k < 3; k++) { const d = Math.max(0, a.min[k] - b.max[k], b.min[k] - a.max[k]); s += d * d; }
  return Math.sqrt(s);
}
// Distance from a point to a box.
export function pointBoxDist(p, b) {
  let s = 0;
  for (let k = 0; k < 3; k++) { const d = Math.max(0, b.min[k] - p[k], p[k] - b.max[k]); s += d * d; }
  return Math.sqrt(s);
}
// Distance from a point to the segment [a, b].
export function pointSegDist(p, a, b) {
  const ab = sub(b, a), l2 = dot(ab, ab);
  const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
  return dist(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]);
}

// World box of an item from its meshes' bounding boxes: quick, no walk over the vertices.
const box3 = new THREE.Box3();
export function itemBox(meshes) {
  box3.makeEmpty();
  meshes.forEach((m) => box3.expandByObject(m));
  return box3.isEmpty() ? null : { min: box3.min.toArray(), max: box3.max.toArray() };
}

// Measures every item of a classified model: id → shape.
export function measureItems(items) {
  const out = new Map();
  items.forEach((it) => { const s = shapeOf(worldPoints(it.meshes)); if (s) out.set(it.id, s); });
  return out;
}
