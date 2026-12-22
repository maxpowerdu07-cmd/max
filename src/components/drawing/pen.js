// A small pen for line-work held in ship metres. Points are [along, up] on the profile (x forward, z above
// the base line) and [along, across] on a deck plan (x forward, y to starboard). Every function returns SVG
// path data; the drawing is placed and scaled by one transform, with strokes that keep their width on screen
// (vector-effect: non-scaling-stroke), so the same data serves a phone and a wide sheet.
const n = (v) => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? 0 : r; };

// `up` is -1 when the second axis points up on the paper (profile), 1 when it points down (deck plan).
export function makePen(up) {
  const pt = ([a, b]) => n(a) + ' ' + n(up * b);
  const pen = {
    // Open line through points, closed shape, rectangle between two corners.
    line: (...pts) => 'M' + pts.map(pt).join('L'),
    shape: (...pts) => 'M' + pts.map(pt).join('L') + 'Z',
    box: (a0, b0, a1, b1) => pen.shape([a0, b0], [a1, b0], [a1, b1], [a0, b1]),
    // Lines along the ship (at b, from a0 to a1) and across it (at a, from b0 to b1).
    h: (b, a0, a1) => 'M' + pt([a0, b]) + 'H' + n(a1),
    v: (a, b0, b1) => 'M' + pt([a, b0]) + 'V' + n(up * b1),
    disc: (a, b, r, r2 = r) => 'M' + pt([a - r, b]) + 'a' + n(r) + ' ' + n(r2) + ' 0 1 0 ' + n(2 * r) + ' 0a' + n(r) + ' ' + n(r2) + ' 0 1 0 ' + n(-2 * r) + ' 0Z',
    // Arc of a circle between two angles, in degrees, 0 along +a, 90 along +b.
    arc: (a, b, r, d0, d1) => {
      const p = (d) => [a + r * Math.cos(d * Math.PI / 180), b + r * Math.sin(d * Math.PI / 180)];
      return 'M' + pt(p(d0)) + 'A' + n(r) + ' ' + n(r) + ' 0 ' + (Math.abs(d1 - d0) > 180 ? 1 : 0) + ' ' + ((d1 > d0) === (up > 0) ? 1 : 0) + ' ' + pt(p(d1));
    },
    // Two parallel lines w apart from p to q: a pipe, a beam, a rope pair. `end` closes the ends.
    tube: (p, q, w, end = true) => {
      const da = q[0] - p[0], db = q[1] - p[1], l = Math.hypot(da, db) || 1, na = -db / l * w / 2, nb = da / l * w / 2;
      const a = [p[0] + na, p[1] + nb], b = [q[0] + na, q[1] + nb], c = [q[0] - na, q[1] - nb], d = [p[0] - na, p[1] - nb];
      return end ? pen.shape(a, b, c, d) : pen.line(a, b) + pen.line(d, c);
    },
    // A box at any angle: centre, length, width, degrees.
    slab: (a, b, len, w, deg) => { const c = Math.cos(deg * Math.PI / 180) * len / 2, s = Math.sin(deg * Math.PI / 180) * len / 2; return pen.tube([a - c, b - s], [a + c, b + s], w); },
    // A braced beam between p and q: two chords w apart (w1 at q) and zigzag bracing in k bays.
    lattice: (p, q, w, k, w1 = w) => {
      const da = q[0] - p[0], db = q[1] - p[1], l = Math.hypot(da, db) || 1, ua = -db / l, ub = da / l;
      const at = (t, side) => { const h = (w + (w1 - w) * t) / 2 * side; return [p[0] + da * t + ua * h, p[1] + db * t + ub * h]; };
      let d = pen.line(at(0, 1), at(1, 1)) + pen.line(at(0, -1), at(1, -1));
      for (let i = 0; i < k; i++) d += pen.line(at(i / k, i % 2 ? 1 : -1), at((i + 1) / k, i % 2 ? -1 : 1)) + pen.line(at((i + 1) / k, 1), at((i + 1) / k, -1));
      return d;
    },
    // Guard rail standing on b from a0 to a1: top rail, two lower rails, stanchions about every `step`.
    rail: (b, a0, a1, height = 1, step = 1.2) => {
      const k = Math.max(1, Math.round(Math.abs(a1 - a0) / step));
      let d = pen.h(b + height, a0, a1) + pen.h(b + height * 0.66, a0, a1) + pen.h(b + height * 0.32, a0, a1);
      for (let i = 0; i <= k; i++) d += pen.v(a0 + (a1 - a0) * i / k, b, b + height);
      return d;
    },
    // Ladder or stair flight seen from the side or from above: two strings w apart and its treads.
    ladder: (p, q, w, k) => {
      const da = q[0] - p[0], db = q[1] - p[1], l = Math.hypot(da, db) || 1, na = -db / l * w / 2, nb = da / l * w / 2;
      let d = pen.tube(p, q, w, false);
      for (let i = 0; i <= k; i++) { const a = p[0] + da * i / k, b = p[1] + db * i / k; d += pen.line([a + na, b + nb], [a - na, b - nb]); }
      return d;
    },
    // k copies of a figure, each moved on by (da, db).
    rep: (k, da, db, fig) => { let d = ''; for (let i = 0; i < k; i++) d += fig(i * da, i * db, i); return d; },
    // Spokes of a wheel between two radii.
    spokes: (a, b, r0, r1, k, from = 0) => { let d = ''; for (let i = 0; i < k; i++) { const t = (from + 360 * i / k) * Math.PI / 180; d += pen.line([a + r0 * Math.cos(t), b + r0 * Math.sin(t)], [a + r1 * Math.cos(t), b + r1 * Math.sin(t)]); } return d; },
  };
  return pen;
}

// Smooth curve through points (Catmull-Rom), as a list of points to use in a line or a shape.
export function curve(pts, k = 6) {
  const out = [], at = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
