// Demo model, generated in code: a fictitious hull section from frame 60 to frame 100 (frames
// 600 mm apart), 16 m wide. Double bottom with ballast tanks WBT 1P and 1S, engine room (aft) and
// pump room (fwd) on the tank top, tween deck, main deck, numbered plates and stiffeners, and six
// lines with elbows, valves, flanges, tees and sleeves where they cross a deck or a bulkhead.
// Every object carries the attributes a CAD export would put in the glTF extras.
// Ship coordinates: x metres forward of frame 0, y metres to starboard, z metres above base.
import * as THREE from 'three';
import { systemInfo } from './systems.js';

const F = 0.6, X_AFT = 36, X_BHD = 48, X_FWD = 60, HALF_B = 8;
const Z_TT = 1.5, Z_TD = 5.5, Z_MD = 9.0;
const X0 = 48; // the scene is centred on frame 80
const P = (x, y, z) => new THREE.Vector3(x - X0, z, y);
const ship = (v) => [v.x + X0, v.z, v.y];
const frameOf = (x) => Math.round(x / F);
const frameSpan = (x0, x1) => { const a = frameOf(Math.min(x0, x1)), b = frameOf(Math.max(x0, x1)); return a === b ? String(a) : a + '-' + b; };

const SEA_CHEST = { x0: 52, x1: 54.5, y0: -HALF_B, y1: -6.6, z0: 0.2, z1: 1.45 };
function compartmentAt(x, y, z) {
  if (x >= SEA_CHEST.x0 && x <= SEA_CHEST.x1 && y <= SEA_CHEST.y1 && z <= SEA_CHEST.z1) return 'Sea chest P';
  if (z < Z_TT) return y < 0 ? 'WBT 1P' : 'WBT 1S';
  if (z < Z_TD) return x < X_BHD ? 'Engine room' : 'Pump room';
  if (z < Z_MD) return 'Tween deck';
  return 'Main deck';
}
const deckAt = (z) => (z < Z_TT ? 'Double bottom' : z < Z_TD ? 'Tank top' : z < Z_MD ? 'Tween deck' : 'Main deck');

// Shared shapes and materials: every object reuses them. The plates are painted steel; the walls of the section
// (WALLS) turn to glass one by one as the view comes round to their outer side, so that the section always reads
// as a solid block open towards the eye.
const WALLS = { shellP: [0, 0, -1], shellS: [0, 0, 1], aft: [-1, 0, 0], fwd: [1, 0, 0], main: [0, 1, 0], tanktop: [0, -1, 0], bottom: [0, -1, 0] };
const GLASS = 0.05;
function kit() {
  const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.25, ...extra });
  const glass = (color, opacity) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.1, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const steel = (color) => std(color, { roughness: 1, metalness: 0, envMapIntensity: 0.15, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  return {
    geo: {
      cyl: new THREE.CylinderGeometry(1, 1, 1, 16, 1),
      box: new THREE.BoxGeometry(1, 1, 1),
      sphere: new THREE.SphereGeometry(1, 16, 10),
      wheel: new THREE.TorusGeometry(1, 0.14, 6, 20),
      elbows: new Map(),
    },
    mat: {
      sys: new Map(),
      valve: std('#2f343a'), wheel: std('#c8102e'), flange: std('#6d767f'),
      equip: steel('#8793a0'), tank: steel('#9a7f63'),
      bottom: steel('#7d3d38'), tanktop: steel('#98a2ac'), tween: glass('#98a2ac', 0.1), main: steel('#98a2ac'),
      shellP: steel('#8f99a4'), shellS: steel('#8f99a4'), bhd: glass('#aab4be', 0.22), aft: steel('#a3adb7'), fwd: steel('#a3adb7'),
      girder: steel('#aab4be'), stiff: std('#6d767f', { transparent: true, opacity: 0.55, depthWrite: false }), chest: glass('#14aadf', 0.3),
      seam: new THREE.LineBasicMaterial({ color: '#2b323a', transparent: true, opacity: 0.55 }), edge: new THREE.LineBasicMaterial({ color: '#8b95a0' }),
    },
  };
}

function elbowGeo(k, R, r) {
  const key = R.toFixed(4) + '|' + r.toFixed(4);
  if (!k.geo.elbows.has(key)) k.geo.elbows.set(key, new THREE.TorusGeometry(R, r, 10, 12, Math.PI / 2));
  return k.geo.elbows.get(key);
}

const UP = new THREE.Vector3(0, 1, 0);
function cylinderBetween(geo, mat, a, b, r) {
  const d = b.clone().sub(a), m = new THREE.Mesh(geo, mat);
  m.scale.set(r, d.length(), r);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  m.position.copy(a).add(b).multiplyScalar(0.5);
  return m;
}
function slab(k, mat, x0, x1, y0, y1, z0, z1) {
  const m = new THREE.Mesh(k.geo.box, mat);
  const a = P(x0, y0, z0), b = P(x1, y1, z1);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.scale.set(Math.abs(b.x - a.x), Math.abs(b.y - a.y), Math.abs(b.z - a.z));
  return m;
}

// ---------- structure ----------
function structure(k) {
  const g = new THREE.Group(); g.name = 'Structure';
  const T = { tt: 0.012, deck: 0.010, shell: 0.014, bhd: 0.010, girder: 0.011 };
  const plate = (mark, mat, box, attrs) => {
    const m = slab(k, mat, ...box); m.name = mark;
    Object.assign(m.userData, { type: 'plate', mark, ...attrs });
    g.add(m);
  };
  const bands = [[-8, -4], [-4, 0], [0, 4], [4, 8]];
  for (let i = 0; i < 10; i++) {
    const x0 = X_AFT + i * 2.4, x1 = x0 + 2.4, frame = frameSpan(x0, x1), n = (j) => String(i * 4 + j + 1).padStart(2, '0');
    bands.forEach(([y0, y1], j) => {
      const tank = y0 < 0 ? 'WBT 1P' : 'WBT 1S', room = x0 < X_BHD ? 'Engine room' : 'Pump room';
      plate('PL-60' + n(j), k.mat.bottom, [x0, x1, y0, y1, -T.shell, 0], { deck: 'Bottom', compartment: tank, frame, thickness: 14 });
      plate('PL-10' + n(j), k.mat.tanktop, [x0, x1, y0, y1, Z_TT - T.tt, Z_TT], { deck: 'Tank top', compartment: room, adjacent: tank, frame, thickness: 12 });
      plate('PL-20' + n(j), k.mat.tween, [x0, x1, y0, y1, Z_TD - T.deck, Z_TD], { deck: 'Tween deck', compartment: 'Tween deck', adjacent: room, frame, thickness: 10 });
      plate('PL-30' + n(j), k.mat.main, [x0, x1, y0, y1, Z_MD - T.deck, Z_MD], { deck: 'Main deck', compartment: 'Main deck', adjacent: 'Tween deck', frame, thickness: 10 });
    });
    // Side shell, three strakes a side, lined up with the decks.
    [[0, Z_TT], [Z_TT, Z_TD], [Z_TD, Z_MD]].forEach(([z0, z1], s) => {
      const nn = String(i * 3 + s + 1).padStart(2, '0');
      plate('PL-40' + nn, k.mat.shellP, [x0, x1, -HALF_B, -HALF_B + T.shell, z0, z1], { deck: deckAt(z0 + 0.1), compartment: compartmentAt(x0 + 0.1, -7, z0 + 0.1), frame, thickness: 14 });
      plate('PL-50' + nn, k.mat.shellS, [x0, x1, HALF_B - T.shell, HALF_B, z0, z1], { deck: deckAt(z0 + 0.1), compartment: compartmentAt(x0 + 0.1, 7, z0 + 0.1), frame, thickness: 14 });
    });
    // Centre girder between the two ballast tanks.
    plate('PL-15' + String(i + 1).padStart(2, '0'), k.mat.girder, [x0, x1, -T.girder / 2, T.girder / 2, 0, Z_TT], { deck: 'Double bottom', compartment: 'WBT 1P', adjacent: 'WBT 1S', frame, thickness: 11 });
  }
  // Transverse bulkheads: frame 80 between engine room and pump room; frames 60 and 100 close the section.
  bands.forEach(([y0, y1], j) => {
    plate('PL-80' + String(j + 1).padStart(2, '0'), k.mat.bhd, [X_BHD - T.bhd / 2, X_BHD + T.bhd / 2, y0, y1, Z_TT, Z_TD], { deck: 'Tank top', compartment: 'Engine room', adjacent: 'Pump room', frame: '80', thickness: 10 });
    [[0, Z_TT], [Z_TT, Z_TD], [Z_TD, Z_MD]].forEach(([z0, z1], s) => {
      const nn = String(j * 3 + s + 1).padStart(2, '0'), mid = (z0 + z1) / 2;
      plate('PL-70' + nn, k.mat.aft, [X_AFT - T.bhd, X_AFT, y0, y1, z0, z1], { deck: deckAt(mid), compartment: compartmentAt(X_AFT + 0.1, (y0 + y1) / 2, mid), frame: '60', thickness: 10 });
      plate('PL-90' + nn, k.mat.fwd, [X_FWD, X_FWD + T.bhd, y0, y1, z0, z1], { deck: deckAt(mid), compartment: compartmentAt(X_FWD - 0.1, (y0 + y1) / 2, mid), frame: '100', thickness: 10 });
    });
  });
  // Stiffeners: vertical flat bars on bulkhead 80, longitudinals under the tank top and the tween deck.
  for (let s = 0; s < 15; s++) {
    const y = -7 + s;
    const m = slab(k, k.mat.stiff, X_BHD - 0.13, X_BHD - T.bhd / 2, y - 0.006, y + 0.006, Z_TT, Z_TD);
    m.name = 'STF-80' + String(s + 1).padStart(2, '0');
    Object.assign(m.userData, { type: 'stiffener', mark: m.name, deck: 'Tank top', compartment: 'Engine room', adjacent: 'Pump room', frame: '80', thickness: 12 });
    g.add(m);
  }
  [-6, -4, -2, 2, 4, 6].forEach((y, s) => {
    [['STF-10', Z_TT - T.tt - 0.16, Z_TT - T.tt, 'Double bottom', y < 0 ? 'WBT 1P' : 'WBT 1S'], ['STF-20', Z_TD - T.deck - 0.16, Z_TD - T.deck, 'Tank top', null]].forEach(([pre, z0, z1, deck, comp]) => {
      const m = slab(k, k.mat.stiff, X_AFT, X_FWD, y - 0.006, y + 0.006, z0, z1);
      m.name = pre + String(s + 1).padStart(2, '0');
      Object.assign(m.userData, { type: 'stiffener', mark: m.name, deck, compartment: comp || 'Engine room', adjacent: comp ? null : 'Pump room', frame: '60-100', thickness: 10 });
      if (!m.userData.adjacent) delete m.userData.adjacent;
      g.add(m);
    });
  });
  return g;
}

// The seams between plates, in fine lines, gathered by the material of the plates; and the edges of the block,
// drawn whatever the side it is seen from.
function seams(k, structure) {
  const by = new Map(), edges = new THREE.EdgesGeometry(k.geo.box).getAttribute('position'), v = new THREE.Vector3();
  structure.updateMatrixWorld(true);
  structure.children.forEach((m) => {
    if (m.userData.type !== 'plate' || m.material === k.mat.tween) return;
    if (!by.has(m.material)) by.set(m.material, []);
    for (let i = 0; i < edges.count; i++) by.get(m.material).push(...v.fromBufferAttribute(edges, i).applyMatrix4(m.matrixWorld).toArray());
  });
  const g = new THREE.Group(); g.name = 'Seams';
  const lines = (pts, mat) => { const l = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), mat); g.add(l); return l; };
  const of = new Map([...by].map(([mat, pts]) => [mat, lines(pts, k.mat.seam)]));
  const X = [X_AFT, X_FWD], Y = [-HALF_B, HALF_B], Z = [0, Z_TT, Z_TD, Z_MD], block = [];
  const seg = (a, b) => block.push(...P(...a).toArray(), ...P(...b).toArray());
  Z.forEach((z) => { X.forEach((x) => seg([x, Y[0], z], [x, Y[1], z])); Y.forEach((y) => seg([X[0], y, z], [X[1], y, z])); });
  X.forEach((x) => Y.forEach((y) => seg([x, y, 0], [x, y, Z_MD])));
  lines(block, k.mat.edge);
  // `dir`: from the section towards the eye.
  const seen = (dir) => Object.entries(WALLS).forEach(([name, n]) => {
    const m = k.mat[name], outer = dir.x * n[0] + dir.y * n[1] + dir.z * n[2] > 0;
    m.transparent = outer; m.opacity = outer ? GLASS : 1; m.depthWrite = !outer;
    of.get(m).visible = !outer;
  });
  return { group: g, seen };
}

// ---------- equipment ----------
function equipment(k) {
  const g = new THREE.Group(); g.name = 'Equipment';
  const add = (name, mat, box, compartment) => { const m = slab(k, mat, ...box); m.name = name; m.userData.compartment = compartment; g.add(m); return m; };
  add('Genset 1', k.mat.equip, [41.5, 46.5, -1.2, 1.2, Z_TT, 3.3], 'Engine room');
  add('Ballast pump', k.mat.equip, [54.4, 55.6, 1.9, 3.1, Z_TT, 2.3], 'Pump room');
  add('Sea water pump', k.mat.equip, [51, 52.2, -2.6, -1.4, Z_TT, 2.3], 'Pump room');
  add('Fire pump', k.mat.equip, [55.4, 56.6, 4.9, 6.1, Z_TT, 2.8], 'Pump room');
  add('Hydraulic power unit', k.mat.equip, [57.8, 59.2, 2.8, 4.2, Z_TT, 2.7], 'Pump room');
  add('Fuel oil day tank', k.mat.tank, [37.8, 40.2, -7.6, -4.4, 6.0, 7.6], 'Tween deck');
  const hyd = cylinderBetween(k.geo.cyl, k.mat.equip, P(57, -6.5, Z_TT), P(57, -6.5, 3.0), 0.45); hyd.name = 'Hydrophore'; hyd.userData.compartment = 'Pump room'; g.add(hyd);
  // The port sea chest, a confined space under the pump room.
  const sc = add('Sea chest P', k.mat.chest, [SEA_CHEST.x0, SEA_CHEST.x1, SEA_CHEST.y0 + 0.02, SEA_CHEST.y1, SEA_CHEST.z0, SEA_CHEST.z1], 'Sea chest P');
  sc.userData.confined = true;
  return g;
}

// ---------- piping ----------
const DN = { BW: 150, FO: 65, FW: 50, SW: 125, HY: 32, FF: 100 };
// Runs are polylines in ship coordinates; branch runs start on a leg of an earlier run (a tee).
const LINES = [
  { line: 'BW-101', system: 'BW', seq: false, runs: [
    [[55, 2.5, 2.3], [55, 2.5, 3.2], [50.5, 2.5, 3.2], [50.5, 2.5, 0.35]],
    [[52, 2.5, 3.2], [52, -4.0, 3.2], [52, -4.0, 0.35]],
  ], valves: [[55, 2.5, 2.72], [50.5, 2.5, 2.45], [52, -2.0, 3.2]] },
  { line: 'FO-201', system: 'FO', seq: true, runs: [
    [[39, -5.5, 6.0], [39, -5.5, 3.6], [43.5, -5.5, 3.6], [43.5, -1.6, 3.6], [43.5, -1.6, 3.3]],
  ], valves: [[39, -5.5, 5.82], [43.5, -3.5, 3.6]] },
  { line: 'FW-301', system: 'FW', seq: true, runs: [
    [[57, -6.5, 3.0], [57, -6.5, 4.2], [36.8, -6.5, 4.2], [36.8, -6.5, 7.0]],
  ], valves: [[57, -6.5, 3.55], [41, -6.5, 4.2]] },
  { line: 'SW-401', system: 'SW', seq: true, runs: [
    [[53.2, -7.0, 1.0], [53.2, -7.0, 2.4], [53.2, -3.6, 2.4], [42.5, -3.6, 2.4], [42.5, -3.6, 1.9]],
  ], valves: [[53.2, -7.0, 1.95], [50.0, -3.6, 2.4]] },
  { line: 'HY-501', system: 'HY', seq: true, runs: [
    [[58.5, 3.5, 2.7], [58.5, 3.5, 7.0], [49, 3.5, 7.0], [49, 3.5, 9.4]],
  ], valves: [[58.5, 3.5, 3.2], [49, 3.5, 8.2]] },
  { line: 'FF-601', system: 'FF', seq: false, runs: [
    [[56, 5.5, 2.8], [56, 5.5, 8.4], [38, 5.5, 8.4], [38, 5.5, 9.6]],
    [[52, 5.5, 8.4], [52, 5.5, 6.3]],
    [[42, 5.5, 8.4], [42, 5.5, 4.0]],
  ], valves: [[56, 5.5, 3.4], [47, 5.5, 8.4], [38, 5.5, 9.32], [52, 5.5, 6.65], [42, 5.5, 4.35]] },
];

// Planes a pipe crosses through a sleeve: decks everywhere, bulkhead 80 between tank top and tween deck.
function crossings(a, b) {
  const out = [];
  const A = ship(a), B = ship(b);
  [Z_TT, Z_TD, Z_MD].forEach((z) => {
    if ((A[2] - z) * (B[2] - z) < 0) { const t = (z - A[2]) / (B[2] - A[2]); out.push({ t, z, kind: 'deck' }); }
  });
  if ((A[0] - X_BHD) * (B[0] - X_BHD) < 0) {
    const t = (X_BHD - A[0]) / (B[0] - A[0]), z = A[2] + (B[2] - A[2]) * t;
    if (z > Z_TT && z < Z_TD) out.push({ t, kind: 'bulkhead' });
  }
  return out;
}
// The plate a sleeve goes through.
function plateAt(x, y, z, kind) {
  const i = Math.max(0, Math.min(9, Math.floor((x - X_AFT) / 2.4))), j = Math.max(0, Math.min(3, Math.floor((y + HALF_B) / 4)));
  if (kind === 'bulkhead') return 'PL-80' + String(j + 1).padStart(2, '0');
  const pre = Math.abs(z - Z_TT) < 0.01 ? 'PL-10' : Math.abs(z - Z_TD) < 0.01 ? 'PL-20' : 'PL-30';
  return pre + String(i * 4 + j + 1).padStart(2, '0');
}

function piping(k) {
  const g = new THREE.Group(); g.name = 'Piping';
  LINES.forEach((spec) => {
    const lg = new THREE.Group(); lg.name = spec.line;
    Object.assign(lg.userData, { line: spec.line, system: spec.system });
    // Painted in the system's ISO 14726 colour, as the legend keys of the module show it.
    const color = systemInfo(spec.system).color;
    if (!k.mat.sys.has(spec.system)) k.mat.sys.set(spec.system, new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.3 }));
    const mat = k.mat.sys.get(spec.system);
    const dn = DN[spec.system], r = dn / 2000, R = 1.5 * dn / 1000;
    const valveLen = Math.max(0.16, 4 * r), flangeT = Math.max(0.025, 0.5 * r), sleeveHalf = 0.125, teeR = 1.4 * r;
    let seq = 0;
    const counters = {};
    const runs = spec.runs.map((pts) => pts.map((p) => P(...p)));
    const valves = spec.valves.map((p) => P(...p));
    const tees = runs.slice(1).map((run) => run[0]);

    const piece = (code, type, obj, center, extra = {}) => {
      counters[code] = (counters[code] || 0) + 1;
      obj.name = spec.line + '_' + code + String(counters[code]).padStart(2, '0');
      const [x, y, z] = ship(center);
      const box = new THREE.Box3().setFromObject(obj);
      const xs = [box.min.x + X0, box.max.x + X0];
      const attrs = { type, deck: deckAt(z), compartment: compartmentAt(x, y, z), frame: frameSpan(xs[0], xs[1]), diameter: dn, ...extra };
      if (spec.seq) attrs.seq = ++seq;
      Object.assign(obj.userData, attrs);
      lg.add(obj);
    };
    const pipe = (a, b) => piece('SEG', 'pipe', cylinderBetween(k.geo.cyl, mat, a, b, r), a.clone().add(b).multiplyScalar(0.5));

    runs.forEach((pts, ri) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], dir = b.clone().sub(a).normalize(), L = a.distanceTo(b);
        const s0 = i === 0 ? (ri > 0 ? teeR : 0) : R, s1 = i === pts.length - 2 ? 0 : R;
        // Features on this leg, by distance from its start.
        const feats = [];
        valves.forEach((v) => { const t = v.clone().sub(a).dot(dir); if (t > 0 && t < L && v.distanceTo(a.clone().addScaledVector(dir, t)) < 1e-3) feats.push({ t, kind: 'valve', half: valveLen / 2 + flangeT }); });
        tees.forEach((tp) => { const t = tp.clone().sub(a).dot(dir); if (t > 0.01 && t < L - 0.01 && tp.distanceTo(a.clone().addScaledVector(dir, t)) < 1e-3) feats.push({ t, kind: 'tee', half: teeR }); });
        crossings(a, b).forEach((c) => feats.push({ t: c.t * L, kind: 'sleeve', half: sleeveHalf, plane: c.kind }));
        feats.sort((x, y) => x.t - y.t);
        const at = (t) => a.clone().addScaledVector(dir, t);
        const pipeT = (t0, t1) => { if (t1 - t0 > 0.01) pipe(at(t0), at(t1)); };
        let cursor = s0;
        feats.forEach((f) => {
          pipeT(cursor, f.t - f.half);
          const c = a.clone().addScaledVector(dir, f.t);
          if (f.kind === 'valve') {
            const fa = a.clone().addScaledVector(dir, f.t - f.half), fb = a.clone().addScaledVector(dir, f.t - f.half + flangeT);
            piece('FLG', 'flange', cylinderBetween(k.geo.cyl, k.mat.flange, fa, fb, 2 * r), fa.clone().add(fb).multiplyScalar(0.5));
            const v = new THREE.Group();
            v.add(cylinderBetween(k.geo.cyl, k.mat.valve, a.clone().addScaledVector(dir, f.t - valveLen / 2), a.clone().addScaledVector(dir, f.t + valveLen / 2), 1.5 * r));
            const side = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : UP.clone();
            const top = c.clone().addScaledVector(side, Math.max(0.12, 4 * r));
            v.add(cylinderBetween(k.geo.cyl, k.mat.valve, c, top, Math.max(0.008, 0.25 * r)));
            const w = new THREE.Mesh(k.geo.wheel, k.mat.wheel); w.position.copy(top); w.scale.setScalar(Math.max(0.05, 2.2 * r)); w.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), side); v.add(w);
            piece('VLV', 'valve', v, c);
            const fc = a.clone().addScaledVector(dir, f.t + f.half - flangeT), fd = a.clone().addScaledVector(dir, f.t + f.half);
            piece('FLG', 'flange', cylinderBetween(k.geo.cyl, k.mat.flange, fc, fd, 2 * r), fc.clone().add(fd).multiplyScalar(0.5));
          } else if (f.kind === 'tee') {
            const m = new THREE.Mesh(k.geo.sphere, mat); m.position.copy(c); m.scale.setScalar(teeR);
            piece('TEE', 'pipe', m, c);
          } else {
            const [x, y, z] = ship(c);
            piece('PEN', 'pipe', cylinderBetween(k.geo.cyl, k.mat.flange, a.clone().addScaledVector(dir, f.t - f.half), a.clone().addScaledVector(dir, f.t + f.half), 1.7 * r),
              c.clone().addScaledVector(dir, 0.05), { penetration: true, through: plateAt(x, y, z, f.plane) });
          }
          cursor = f.t + f.half;
        });
        pipeT(cursor, L - s1);
        // Elbow to the next leg.
        if (i < pts.length - 2) {
          const d2 = pts[i + 2].clone().sub(b).normalize();
          const O = b.clone().addScaledVector(dir, -R).addScaledVector(d2, R);
          const X = d2.clone().negate(), Y = dir.clone(), Z = new THREE.Vector3().crossVectors(X, Y);
          const e = new THREE.Mesh(elbowGeo(k, R, r), mat);
          new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(O).decompose(e.position, e.quaternion, e.scale);
          piece('ELB', 'pipe', e, b.clone().addScaledVector(dir, -R * 0.3).addScaledVector(d2, R * 0.3));
        }
      }
    });
    g.add(lg);
  });
  return g;
}

export const DEMO_LINES = LINES.map((l) => l.line);

// Builds the demo section. Returns the scene root; `dispose()` frees the shared shapes and materials.
export function buildDemoModel() {
  const k = kit();
  const root = new THREE.Group(); root.name = 'Demo section';
  const hull = structure(k), seam = seams(k, hull);
  root.add(hull, seam.group, equipment(k), piping(k));
  root.updateMatrixWorld(true);
  root.userData.demo = true;
  root.userData.seen = seam.seen;
  const dispose = () => {
    seam.group.children.forEach((l) => l.geometry.dispose());
    Object.values(k.geo).forEach((g) => { if (g instanceof Map) g.forEach((x) => x.dispose()); else g.dispose(); });
    Object.values(k.mat).forEach((m) => { if (m instanceof Map) m.forEach((x) => x.dispose()); else m.dispose(); });
  };
  return { root, dispose };
}
