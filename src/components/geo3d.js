// 3D model of a vessel drawn from its general arrangement: lofted hull with bulb and raised stern,
// deck houses, wheelhouse, mast, crane, thrusters, moon pool, decks and rooms, and the work zones.
import * as THREE from 'three';
import { BLOCKS, CRANE, LOWER_WL, MAST, MOON_POOL, THRUSTERS, UPPER_WL, halfBreadth } from '../lib/rov1679.js';
import { deckPolygon, geoDeck, roomBounds, zoneMetres } from '../lib/geo.js';
import { HAZARDS, zoneConflicts } from '../lib/model.js';
import { cssVar } from '../lib/palette.js';
import { pick } from '../lib/i18n.js';

const XC = 36.3; // mid-length: the scene is centred here
const N = 72;
// Ship coordinates (x forward, y to starboard, z up) to scene coordinates (bow towards -Z).
const sv = (x, y, z) => new THREE.Vector3(y, z, -(x - XC));

const hbOn = (pts, x) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, ha] = pts[i - 1], [b, hb] = pts[i]; return ha + (hb - ha) * (x - a) / (b - a); }
  return 0;
};
const sampleRow = (pts) => { const a = pts[0][0], b = pts[pts.length - 1][0], o = []; for (let k = 0; k <= N; k++) { const x = a + (b - a) * k / N; o.push([x, hbOn(pts, x)]); } return o; };

// Colours of the drawing palette (styles.css tokens), read at each build so the 3D view follows day and
// night like the drawings: the shell in the drawing fill shaded towards the line colour, line-work in the
// line colours, zones in their hazard colours, conflicts in red, the selection in the selection ink.
export function drawColours() {
  const c = (n, f) => new THREE.Color(cssVar(n, f));
  const fill = c('--draw-fill', '#e8ebe6'), line = c('--draw-line', '#1d2225'), bg = c('--draw-bg', '#fbfbf8');
  return { bg, fill, line, thin: c('--draw-thin', '#8a928f'), shade: fill.clone().lerp(line, 0.2), deep: fill.clone().lerp(line, 0.45), light: fill.clone().lerp(bg, 0.6),
    red: c('--red', '#b3261e'), sel: c('--sel-ink', '#1d5b98'), yellow: c('--yellow', '#e3a600'), ink: cssVar('--ink', '#1d2225'), ink2: cssVar('--ink-2', '#464e53'),
    hz: (t) => c('--hz-' + t, (HAZARDS[t] || {}).color || '#8a928f') };
}

// Hull surface through waterlines (each sampled at N + 1 points), closed at the aft end, bottom and top.
function loft(levels, colorAt) {
  const pos = [], col = [], idx = [], S = [], Pp = [];
  const push = (x, y, z, c) => { pos.push(y, z, -(x - XC)); col.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
  levels.forEach(([z, wl], i) => { const c = colorAt(z); S[i] = wl.map(([x, h]) => push(x, h, z, c)); Pp[i] = wl.map(([x, h]) => push(x, -h, z, c)); });
  const L = levels.length;
  for (let i = 0; i < L - 1; i++) {
    for (let j = 0; j < N; j++) { idx.push(S[i][j], S[i + 1][j], S[i][j + 1], S[i][j + 1], S[i + 1][j], S[i + 1][j + 1]); idx.push(Pp[i][j], Pp[i][j + 1], Pp[i + 1][j], Pp[i][j + 1], Pp[i + 1][j + 1], Pp[i + 1][j]); }
    idx.push(Pp[i][0], S[i][0], Pp[i + 1][0], S[i][0], S[i + 1][0], Pp[i + 1][0]);
  }
  for (const i of [0, L - 1]) for (let j = 0; j < N; j++) idx.push(Pp[i][j], S[i][j], Pp[i][j + 1], S[i][j], S[i][j + 1], Pp[i][j + 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const lines = [], P = (k) => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
  const seg = (p, q) => lines.push(...P(p), ...P(q));
  levels.forEach(([z], i) => { if (i === 0 || i === L - 1 || [2, 4.6, 7, 12.1].includes(z)) for (let j = 0; j < N; j++) { seg(S[i][j], S[i][j + 1]); seg(Pp[i][j], Pp[i][j + 1]); } });
  for (let j = 0; j <= N; j += 6) for (let i = 0; i < L - 1; i++) { seg(S[i][j], S[i + 1][j]); seg(Pp[i][j], Pp[i + 1][j]); }
  for (let i = 0; i < L - 1; i++) { seg(S[i][0], S[i + 1][0]); seg(Pp[i][0], Pp[i + 1][0]); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  return { g, lg };
}

// A vertical prism over an [x, y] outline between two heights.
function prism(pts, z0, z1, scale = 1) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(cy + (y - cy) * scale, cx + (x - cx) * scale - XC)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); g.translate(0, z0, 0);
  return g;
}
// A box from point p to point q (ship coordinates), w wide and t thick.
function beam(p, q, w, t, mat) {
  const a = sv(...p), b = sv(...q), len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, t, len), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5); m.lookAt(b); return m;
}
function cyl(r, len, mat, axis) {
  const g = new THREE.CylinderGeometry(r, r, len, 24, 1, axis === 'open');
  const m = new THREE.Mesh(g, mat);
  return m;
}

export function buildGeo({ ship, m, xray, labels, lang, hide, selectedId, focusDeckId, mkLabel }) {
  const g = new THREE.Group(), zoneMeshes = [], pulse = [], K = drawColours();
  const C = { bottom: K.shade, boot: K.deep, side: K.fill, deck: K.shade };
  const lambert = (c, extra) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide, ...extra });
  const ghostMat = () => new THREE.MeshBasicMaterial({ color: K.thin, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide });
  const lineMat = (o, c = K.thin) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o });
  const add = (o) => { g.add(o); return o; };
  const edges = (geo, o, c) => { const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), lineMat(o, c)); return e; };

  // Hull, then the shell above the main deck from the accommodation front to the forecastle.
  const colorAt = (z) => (z < 6.95 ? C.bottom : z < 7.45 ? C.boot : C.side);
  const lower = loft(LOWER_WL.map(([z, pts]) => [z, sampleRow(pts)]), colorAt);
  const upper = loft(UPPER_WL.map(([z, pts]) => [z, sampleRow(pts)]), () => C.side);
  for (const h of [lower, upper]) {
    add(new THREE.Mesh(h.g, xray ? ghostMat() : new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    add(new THREE.LineSegments(h.lg, lineMat(xray ? 0.5 : 0.16)));
  }
  // Bulwark round the aft working deck.
  const bw = xray ? ghostMat() : lambert(K.fill);
  add(beam([-8.1, 7.94, 9.65], [40, 7.94, 9.65], 0.12, 1.1, bw)); add(beam([-8.1, -7.94, 9.65], [40, -7.94, 9.65], 0.12, 1.1, bw));
  add(beam([-8.1, -7.9, 9.65], [-8.1, 7.9, 9.65], 0.12, 1.1, bw));

  // Deck houses, tower, wheelhouse.
  const white = K.light;
  BLOCKS.forEach((b) => {
    const geo = prism(b.pts, b.z0, b.z1);
    if (b.open) { add(edges(geo, xray ? 0.42 : 0.6, K.thin)); if (!xray) add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: K.thin, transparent: true, opacity: 0.25, side: THREE.DoubleSide }))); return; }
    add(new THREE.Mesh(geo, xray ? ghostMat() : lambert(white)));
    add(edges(geo, xray ? 0.5 : 0.35, xray ? K.thin : K.line));
  });
  if (!xray) {
    const wh = BLOCKS.find((b) => b.key === 'wheelhouse');
    add(new THREE.Mesh(prism(wh.pts, 22.9, 24.3, 1.012), lambert(K.line)));
    const win = new THREE.BoxGeometry(0.08, 0.85, 0.85), wm = lambert(K.line);
    const spots = [];
    [[10.6, 41.2, 69], [13.4, 41.2, 70.5], [16.6, 42.2, 66.5], [19.8, 42.2, 62.5]].forEach(([z, x0, x1]) => { for (let x = x0; x < x1; x += 2.4) { const hb = z < 15.1 ? halfBreadth(x, Math.min(z, 15.1)) : 7.9; if (hb > 1) spots.push([x, hb + 0.04, z], [x, -hb - 0.04, z]); } });
    const inst = new THREE.InstancedMesh(win, wm, spots.length), mx = new THREE.Matrix4();
    spots.forEach(([x, y, z], i) => { mx.makeTranslation(...sv(x, y, z).toArray()); inst.setMatrixAt(i, mx); });
    add(inst);
  }
  // Mast, radar arrays, exhaust frame, LARS A-frame and radar dome on the tower.
  const mastMat = xray ? ghostMat() : lambert(K.light);
  const mast = cyl(0.22, MAST.z1 - MAST.z0, mastMat); mast.position.copy(sv(MAST.x, 0, (MAST.z0 + MAST.z1) / 2)); add(mast);
  add(beam([MAST.x, -1.6, 29], [MAST.x, 1.6, 29], 0.16, 0.16, mastMat));
  add(beam([MAST.x - 1.3, 0, 27.4], [MAST.x + 1.3, 0, 27.4], 0.35, 0.12, mastMat));
  add(beam([MAST.x - 1.1, 0, 30.4], [MAST.x + 1.1, 0, 30.4], 0.3, 0.1, mastMat));
  [-1.2, 1.2].forEach((y) => { add(beam([44.6, y, 24.8], [43.2, y, 29.2], 0.3, 0.3, mastMat)); add(beam([31.4, y * 2.5, 20.1], [32.6, y * 2.5, 22.2], 0.35, 0.35, mastMat)); });
  add(beam([32.6, -3, 22.2], [32.6, 3, 22.2], 0.35, 0.35, mastMat));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.8, 20, 14), mastMat); dome.position.copy(sv(34.3, 0, 23.2)); add(dome);

  // Offshore crane on the aft deck, starboard, boom stowed towards the stern.
  const yellow = xray ? ghostMat() : lambert(K.yellow);
  const ped = cyl(1.0, CRANE.pedestalTop - 9.1, yellow); ped.position.copy(sv(CRANE.x, CRANE.y, (9.1 + CRANE.pedestalTop) / 2)); add(ped);
  const ch = new THREE.Mesh(new THREE.BoxGeometry(4, CRANE.houseTop - CRANE.pedestalTop, 4.5), yellow); ch.position.copy(sv(CRANE.x - 0.2, CRANE.y, (CRANE.pedestalTop + CRANE.houseTop) / 2)); add(ch);
  add(beam([CRANE.boom[0][0], CRANE.y, CRANE.boom[0][1]], [CRANE.boom[1][0], CRANE.y, CRANE.boom[1][1]], 0.9, 0.9, yellow));
  add(beam([CRANE.jib[0][0], CRANE.y, CRANE.jib[0][1]], [CRANE.jib[1][0], CRANE.y, CRANE.jib[1][1]], 0.7, 0.7, yellow));
  add(beam([CRANE.jib[1][0], CRANE.y, CRANE.jib[1][1]], [CRANE.jib[1][0], CRANE.y, 12.6], 0.08, 0.08, mastMat));

  // Thrusters: two azimuth pods aft, a retractable azimuth and two tunnel thrusters forward.
  const thrMat = xray ? new THREE.MeshBasicMaterial({ color: K.thin, transparent: true, opacity: 0.18, depthWrite: false }) : lambert(K.deep);
  THRUSTERS.azimuth.forEach(([x, y, z]) => {
    const pod = cyl(1.0, 2.6, thrMat); pod.rotation.x = Math.PI / 2; pod.position.copy(sv(x, y, z)); add(pod);
    add(beam([x, y, z + 0.6], [x, y, 2.6], 0.5, 0.9, thrMat));
  });
  { const [x, y, z] = THRUSTERS.retractable; const pod = cyl(0.8, 2.2, thrMat); pod.rotation.x = Math.PI / 2; pod.position.copy(sv(x, y, z)); add(pod); add(beam([x, y, z + 0.5], [x, y, 0.2], 0.4, 0.8, thrMat)); }
  THRUSTERS.tunnels.forEach(([x, z]) => { const hb = halfBreadth(x, z) || 2; const t = cyl(1.0, hb * 2 + 0.1, new THREE.MeshBasicMaterial({ color: K.deep, side: THREE.DoubleSide }), 'open'); t.rotation.z = Math.PI / 2; t.position.copy(sv(x, 0, z)); add(t); });
  // Moon pool trunk through the hull.
  const mpg = new THREE.BoxGeometry(MOON_POOL.y * 2, 9.1, MOON_POOL.x1 - MOON_POOL.x0);
  const mp = add(edges(mpg, xray ? 0.45 : 0.2)); mp.position.copy(sv((MOON_POOL.x0 + MOON_POOL.x1) / 2, 0, 4.55));

  if (labels) { const nm = mkLabel(ship.name || '', K.ink, '600 44px "Sofia Sans", system-ui, sans-serif', 40, 7.5); nm.position.copy(sv(XC, 0, 35)); add(nm); }

  // Decks and rooms. The deck in focus (shown on the plan, or holding the selected zone) is drawn brighter, with names.
  const decks = ship.decks.map((dk) => ({ dk, gd: geoDeck(dk) })).filter((x) => x.gd);
  const selDeck = decks.find(({ dk }) => dk.zones.some((z) => z.id === selectedId));
  const focus = (selDeck && selDeck.dk.id) || focusDeckId;
  if (xray) decks.forEach(({ dk, gd }) => {
    const d = gd.d, on = dk.id === focus; if (d.exterior) return;
    const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(deckPolygon(d).map(([x, y]) => sv(x, y, d.z0))), lineMat(on ? 0.9 : 0.25, on ? K.line : K.thin));
    add(ring);
    d.rooms.forEach((r) => {
      if (r.flat || r.k === 'open') return;
      let { x0, x1, y0, y1 } = roomBounds(r);
      const zm = (d.z0 + d.z1) / 2;
      if (d.outline.wl != null) {
        const hbx = (x) => (zm > 9.1 && x < 40 ? 8 : halfBreadth(x, zm)); // decks carried aft over the tower
        let hb = Infinity; for (let i = 0; i <= 4; i++) hb = Math.min(hb, hbx(x0 + (x1 - x0) * i / 4));
        if (!(hb > 0.3)) return;
        y0 = Math.max(y0, -hb); y1 = Math.min(y1, hb); if (y1 - y0 < 0.3) return;
      }
      const bg = new THREE.BoxGeometry(y1 - y0, (d.z1 - d.z0) * 0.9, x1 - x0);
      const e = add(edges(bg, on ? 0.55 : 0.1, on ? K.line : K.thin)); bg.dispose();
      e.position.copy(sv((x0 + x1) / 2, (y0 + y1) / 2, zm));
      if (on && labels && (x1 - x0) * (y1 - y0) >= 5) { const lb = mkLabel(pick(lang, r.fr, r.en).toLocaleUpperCase(), K.ink2, '400 34px osifont, "Sofia Sans", sans-serif', 12, 2.25); lb.position.copy(e.position); add(lb); }
    });
  });

  // Work zones.
  decks.forEach(({ dk, gd }) => {
    const d = gd.d, zp = {};
    (dk.zones || []).forEach((z) => {
      if (z.status === 'done' || hide[z.type]) return;
      const f = zoneMetres(m, z), out = d.exterior && Math.max(Math.abs(f.y0), Math.abs(f.y1)) > 8.05;
      const [za, zb] = d.exterior ? (out ? [0.3, 9.8] : [-0.5, 0.25]) : [d.z0 + 0.12, d.z1 - 0.12];
      const col = K.hz(z.type), sel = z.id === selectedId;
      const op = out ? (sel ? 0.5 : z.status === 'progress' ? 0.16 : 0.07) : (sel ? 0.72 : z.status === 'progress' ? 0.45 : 0.18);
      const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthTest: false });
      const box = new THREE.Mesh(new THREE.BoxGeometry(f.y1 - f.y0, zb - za, f.x1 - f.x0), mat);
      box.position.copy(sv((f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, (za + zb) / 2)); box.renderOrder = 5; box.userData.zoneId = z.id; add(box); zoneMeshes.push(box);
      const eg = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), new THREE.LineBasicMaterial({ color: sel ? K.sel : col, depthTest: false }));
      eg.position.copy(box.position); eg.renderOrder = 6; add(eg);
      zp[z.id] = box.position.clone();
      if (z.type === 'hot' && z.status === 'progress' && !sel) pulse.push(mat);
    });
    zoneConflicts(dk.zones || []).forEach(({ z1, z2 }) => {
      if (!zp[z1.id] || !zp[z2.id]) return;
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([zp[z1.id], zp[z2.id]]), new THREE.LineBasicMaterial({ color: K.red, depthTest: false }));
      ln.renderOrder = 7; add(ln);
    });
  });
  return { group: g, zoneMeshes, pulse };
}
