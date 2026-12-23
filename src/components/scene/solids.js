// Solid modelling in the ship's own metres: x forward, y to starboard, z up. Faces are gathered by finish, so a
// whole ship is a few meshes, and the ink lines of the edges are gathered by pen. In the scene the bow points
// to +X, up is +Y and starboard +Z, with the origin on the base line at mid-length.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// Where an extruded outline (u, v) stands when it is pushed along x, y or z.
const PLACE = { x: (u, v, h) => [h, u, v], y: (u, v, h) => [u, h, v], z: (u, v, h) => [u, v, h] };

export class Solids {
  constructor(xc) { this.xc = xc; this.faces = {}; this.pens = {}; }

  // ---------- faces and lines ----------
  tri(fin, a, b, c, sa = 1, sb = sa, sc = sa) {
    const f = this.faces[fin] || (this.faces[fin] = { pos: [], col: [] });
    [[a, sa], [b, sb], [c, sc]].forEach(([p, s]) => { f.pos.push(p[0] - this.xc, p[2], p[1]); f.col.push(s, s, s); });
  }
  // `lo` shades the edge a-b, `hi` the edge c-d: a wall is a little darker at its foot.
  quad(fin, a, b, c, d, lo = 1, hi = 1) { this.tri(fin, a, b, c, lo, lo, hi); this.tri(fin, a, c, d, lo, hi, hi); }
  seg(a, b, pen = 'line') { (this.pens[pen] || (this.pens[pen] = [])).push(a[0] - this.xc, a[2], a[1], b[0] - this.xc, b[2], b[1]); }
  path(pts, pen, close) { for (let i = 1; i < pts.length; i++) this.seg(pts[i - 1], pts[i], pen); if (close) this.seg(pts[pts.length - 1], pts[0], pen); }

  // ---------- solids ----------
  // An outline pushed from h0 to h1 along an axis: 'z' takes (x, y) points, 'y' takes (x, z), 'x' takes (y, z).
  extrude(fin, pts, axis, h0, h1, { pen = 'line', holes = [], ends = fin, open = false } = {}) {
    const at = PLACE[axis], v2 = (l) => l.map(([u, v]) => new THREE.Vector2(u, v)), loops = [pts, ...holes], flat = loops.flat();
    if (!open) THREE.ShapeUtils.triangulateShape(v2(pts), holes.map(v2)).forEach((t) => [h0, h1].forEach((h) => this.tri(ends, ...t.map((i) => at(flat[i][0], flat[i][1], h)))));
    loops.forEach((l) => l.forEach(([u, v], i) => {
      const [u2, v2b] = l[(i + 1) % l.length], [u0, v0] = l[(i + l.length - 1) % l.length];
      this.quad(fin, at(u, v, h0), at(u2, v2b, h0), at(u2, v2b, h1), at(u, v, h1));
      if (!pen) return;
      this.seg(at(u, v, h0), at(u2, v2b, h0), pen); this.seg(at(u, v, h1), at(u2, v2b, h1), pen);
      const turn = Math.abs(Math.atan2((u - u0) * (v2b - v) - (v - v0) * (u2 - u), (u - u0) * (u2 - u) + (v - v0) * (v2b - v)));
      if (turn > 0.4) this.seg(at(u, v, h0), at(u, v, h1), pen);
    }));
  }
  box(fin, x0, x1, y0, y1, z0, z1, pen = 'line') { this.extrude(fin, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], 'z', z0, z1, { pen }); }

  // A round bar, cone or drum from p to q.
  bar(fin, p, q, r, { r2 = r, n = 10, caps = true, pen = null } = {}) {
    const w = unit(add(q, p, -1)), u = unit(cross(Math.abs(w[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], w)), v = cross(w, u);
    const rim = (c, rad, i) => { const t = (i / n) * TAU; return add(add(c, u, Math.cos(t) * rad), v, Math.sin(t) * rad); };
    for (let i = 0; i < n; i++) {
      const a = rim(p, r, i), b = rim(p, r, i + 1), c = rim(q, r2, i + 1), d = rim(q, r2, i);
      this.quad(fin, a, b, c, d);
      if (caps) { this.tri(fin, p, a, b); this.tri(fin, q, c, d); }
      if (pen) { this.seg(a, b, pen); this.seg(c, d, pen); }
    }
  }
  // A ring round an axis (nozzle, sheave, drum flange): inner and outer radius, from p to q.
  ring(fin, p, q, r0, r1, { n = 28, pen = 'line' } = {}) {
    const w = unit(add(q, p, -1)), u = unit(cross(Math.abs(w[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], w)), v = cross(w, u);
    const rim = (c, rad, i) => { const t = (i / n) * TAU; return add(add(c, u, Math.cos(t) * rad), v, Math.sin(t) * rad); };
    for (let i = 0; i < n; i++) {
      this.quad(fin, rim(p, r1, i), rim(p, r1, i + 1), rim(q, r1, i + 1), rim(q, r1, i));
      this.quad(fin, rim(p, r0, i), rim(p, r0, i + 1), rim(q, r0, i + 1), rim(q, r0, i));
      [p, q].forEach((c) => { this.quad(fin, rim(c, r0, i), rim(c, r0, i + 1), rim(c, r1, i + 1), rim(c, r1, i)); if (pen) { this.seg(rim(c, r1, i), rim(c, r1, i + 1), pen); this.seg(rim(c, r0, i), rim(c, r0, i + 1), pen); } });
    }
  }
  ball(fin, c, r, n = 18) {
    const at = (i, j) => { const a = (i / n) * TAU, b = (j / (n / 2)) * Math.PI; return add(c, [Math.cos(a) * Math.sin(b), Math.sin(a) * Math.sin(b), -Math.cos(b)], r); };
    for (let i = 0; i < n; i++) for (let j = 0; j < n / 2; j++) this.quad(fin, at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
  }

  // ---------- fittings, in ink ----------
  // A guard rail along [x, y] points standing at height z: posts and three rails.
  rail(pts, z, { h = 1.05, step = 1.2, pen = 'fine', close = false } = {}) {
    const l = close ? [...pts, pts[0]] : pts;
    [h, h * 0.66, h * 0.33].forEach((d) => this.path(l.map(([x, y]) => [x, y, z + d]), pen));
    for (let i = 1; i < l.length; i++) {
      const [ax, ay] = l[i - 1], [bx, by] = l[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
      for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, y = ay + ((by - ay) * k) / n; this.seg([x, y, z], [x, y, z + h], pen); }
    }
  }
  // A ladder between p and q, `w` wide across `dir`.
  ladder(p, q, w, dir, pen = 'fine') {
    const a = add(p, dir, w / 2), b = add(p, dir, -w / 2), c = add(q, dir, w / 2), d = add(q, dir, -w / 2), n = Math.max(2, Math.round(Math.hypot(...add(q, p, -1)) / 0.32));
    this.seg(a, c, pen); this.seg(b, d, pen);
    for (let i = 1; i < n; i++) { const t = i / n; this.seg(add(a, add(c, a, -1), t), add(b, add(d, b, -1), t), pen); }
  }

  // ---------- into the scene ----------
  // finish and pen give the materials by name.
  build(finish, pen, { shadow = true } = {}) {
    const g = new THREE.Group();
    Object.entries(this.faces).forEach(([k, f]) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(f.pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(f.col, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, finish(k)); m.castShadow = shadow; m.receiveShadow = shadow; g.add(m);
    });
    Object.entries(this.pens).forEach(([k, pos]) => {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.add(new THREE.LineSegments(geo, pen(k)));
    });
    return g;
  }
}
