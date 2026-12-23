// The vessel in 3D, standing on her keel blocks: a solid model with inked edges, the plating of the side the
// viewer looks at cut away to show decks, bulkheads and work zones, or closed. Zones are solids that follow the
// hull, hatched while they are only planned; those on the outside are the scaffolding itself.
import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { HAZARDS } from '../../lib/model.js';
import { bothSides, zoneMetres } from '../../lib/geo.js';
import { cssVar, currentPalette } from '../../lib/palette.js';
import { FLOOR, deckOf, decksDown, frameOf, profilePlace } from '../drawing/frame.js';
import { View3D } from './view3d.js';
import { Solids } from './solids.js';
import { CUT, patch, plainHull3D, rovBreadth, rovHull } from './hull3d.js';
import { rooms, rovGear } from './gear3d.js';

// The livery: neutral greys over a dull antifouling red, so that only the signs and the zones carry colour.
const PAINT = {
  anti: '#7d3d38', boot: '#2b3037', side: '#c6ccd2', inside: '#8f99a4', deck: '#98a2ac', floor: '#a9b3bd', wall: '#d9dee4', tank: '#b4bec8', house: '#e4e8ec', glass: '#1f2731', 'glass-hull': '#1f2731',
  gear: '#aab3bc', equip: '#87929d', dark: '#454e58', bed: '#c3cbd3', boat: '#d5dadf', hole: '#14181d', block: '#6f6455',
};
const ON_HULL = new Set(['anti', 'boot', 'side', 'inside', 'glass-hull', 'hole']); // cut away on the near side
// The bulk of the ROV vessel in boxes [x0, x1, y0, y1, z0, z1], which the plates keep clear of.
const MASSES = [[-8, 32, -8, 8, 5, 10.3], [8, 70, -5, 5, FLOOR, 5], [32, 41.4, -8, 8, 5, 21.4], [41.4, 70.9, -8, 8, 5, 18.6], [42.4, 64.7, -6.6, 6.6, 18, 22.5], [43.6, 60, -5.4, 5.4, 21, 25.4], [70.9, 80.8, -3.5, 3.5, 4, 16.3], [-9, 14.4, 2.6, 6.2, 9, 23]];
const VIEWS = { quarter: [0.52, 0.46, 0.86], side: [0, 0.07, 1], top: [0, 1, 0.06], below: [0.42, -0.52, 0.86] };

const colour = (name, fallback) => new THREE.Color().setStyle(cssVar(name, fallback));
const free = (o) => o.traverse((c) => { if (c.geometry) c.geometry.dispose(); });

// Hatching at 45 degrees across the view, for the zones that are only planned.
function hatched(material) {
  material.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  float band = mod(gl_FragCoord.x + gl_FragCoord.y, 13.0);\n  gl_FragColor.a *= band < 5.0 ? 1.0 : 0.2;');
  };
  material.customProgramCacheKey = () => 'hatched';
  return material;
}

// A zone as a solid between x0 and x1, z0 and z1, its sides held by `edge(x, z)` = [from, to] across the ship:
// the faces, and the edges as pairs of points.
function solid(x0, x1, z0, z1, edge) {
  const n = Math.max(1, Math.ceil((x1 - x0) / 1.1)), m = Math.max(1, Math.ceil((z1 - z0) / 0.8)), at = (i, j, k) => { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * j) / m; return [x, edge(x, z)[k], z]; };
  const quads = [], lines = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) { quads.push([at(i, j, 1), at(i + 1, j, 1), at(i + 1, j + 1, 1), at(i, j + 1, 1)], [at(i + 1, j, 0), at(i, j, 0), at(i, j + 1, 0), at(i + 1, j + 1, 0)]); }
    quads.push([at(i, m, 1), at(i + 1, m, 1), at(i + 1, m, 0), at(i, m, 0)], [at(i, 0, 0), at(i + 1, 0, 0), at(i + 1, 0, 1), at(i, 0, 1)]);
    [[0, 0], [0, 1], [m, 0], [m, 1]].forEach(([j, k]) => lines.push(at(i, j, k), at(i + 1, j, k)));
  }
  for (let j = 0; j < m; j++) {
    quads.push([at(n, j, 1), at(n, j, 0), at(n, j + 1, 0), at(n, j + 1, 1)], [at(0, j, 0), at(0, j, 1), at(0, j + 1, 1), at(0, j + 1, 0)]);
    [[0, 0], [0, 1], [n, 0], [n, 1]].forEach(([i, k]) => lines.push(at(i, j, k), at(i, j + 1, k)));
  }
  [[0, 0], [0, m], [n, 0], [n, m]].forEach(([i, j]) => lines.push(at(i, j, 0), at(i, j, 1)));
  return { quads, lines };
}

export class ShipViewer extends View3D {
  /**
   * @param {HTMLElement} el container (positioned); the canvas goes inside
   * @param {{onPick?: (id:string) => void, onDrawn?: () => void, reducedMotion?: boolean}} opts
   */
  constructor(el, opts = {}) {
    super(el, { ...opts, fov: 26 });
    this.opts = opts;
    this.camera.near = 3; this.camera.far = 1200;
    const r = this.renderer;
    r.localClippingEnabled = true;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
    this.controls.minDistance = 14; this.controls.maxDistance = 420; this.controls.maxPolarAngle = Math.PI * 0.94;
    this.planes = [new THREE.Plane(new THREE.Vector3(-1, 0, 0)), new THREE.Plane(new THREE.Vector3(1, 0, 0)), new THREE.Plane(new THREE.Vector3(0, -1, 0)), new THREE.Plane(new THREE.Vector3(0, 0, -1))];
    this.side = 1; this.low = false; this.closed = false; this.room = { top: 0, bottom: 0 };
    this.fin = {}; this.pens = {};
    this.sky = new THREE.HemisphereLight(0xffffff, 0xaeb6be, 1.5); this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.intensity = 0.62; this.sun.shadow.normalBias = 0.06;
    this.scene.add(this.sky, this.sun, this.sun.target);
    this.ship = null; this.zones = []; this.zoneGroup = new THREE.Group(); this.scene.add(this.zoneGroup);
    this.controls.addEventListener('start', () => { this.touched = true; });
    this.setPalette();
    this.resize();
  }
  // Until someone turns the ship she stays fitted to the view.
  resize() { super.resize(); if (this.ship && !this.touched) this.view(this.shown, 0); }

  // ---------- materials ----------
  finish(name) {
    if (this.fin[name]) return this.fin[name];
    const inner = name === 'inside', m = new THREE.MeshLambertMaterial({ color: PAINT[name] || PAINT.gear, side: inner ? THREE.BackSide : ON_HULL.has(name) && name !== 'hole' ? THREE.FrontSide : THREE.DoubleSide, vertexColors: false, polygonOffset: true, polygonOffsetFactor: 1.2, polygonOffsetUnits: 1.2 });
    if (ON_HULL.has(name)) { m.clippingPlanes = this.planes; m.clipIntersection = true; m.clipShadows = true; }
    return (this.fin[name] = m);
  }
  // Faces made by Solids carry a shade per vertex and turn either way; the lofted plating does not.
  flat(name) { const k = name + '.f'; if (!this.fin[k]) { const m = this.finish(name).clone(); m.vertexColors = true; m.side = THREE.DoubleSide; m.clippingPlanes = ON_HULL.has(name) ? this.planes : null; this.fin[k] = m; } return this.fin[k]; }
  pen(name, cut) {
    const k = name + (cut ? '.c' : '');
    if (!this.pens[k]) { const m = new THREE.LineBasicMaterial({ transparent: true }); if (cut) { m.clippingPlanes = this.planes; m.clipIntersection = true; } this.pens[k] = m; this.ink(k, m); }
    return this.pens[k];
  }
  ink(k, m) { const [c, o] = this.inks[k.replace('.c', '')] || this.inks.line; m.color.copy(c); m.opacity = o; }

  // The ground and the ink follow the palette; the ship keeps her paint, in the light of day or of the night shift.
  setPalette() {
    const night = currentPalette() === 'night', ink = new THREE.Color(night ? '#0d1116' : '#1a2027');
    this.night = night;
    this.renderer.setClearColor(colour('--paper', '#ffffff'));
    this.inks = { line: [ink, night ? 0.72 : 0.62], fine: [ink, night ? 0.38 : 0.32], faint: [ink, 0.14], pale: [new THREE.Color('#dfe5ec'), 0.75], wl: [colour('--wl', '#0a9cc4'), 1], dock: [colour('--pen-2', '#7c858f'), night ? 0.5 : 0.55] };
    Object.entries(this.pens).forEach(([k, m]) => this.ink(k, m));
    this.sky.intensity = night ? 1.55 : 1.9; this.sun.intensity = night ? 1.6 : 1.75;
    if (this.shade) this.shade.opacity = night ? 0.4 : 0.22;
    if (this.edgeMat) this.edgeMat.color.copy(colour('--ink', '#14181d'));
    if (this.scaleMat) this.scaleMat.color.copy(this.inks.dock[0]);
    if (this.last3) this.setZones(...this.last3);
    this.request();
  }

  // ---------- the ship ----------
  // side: +1 to look at her from starboard, -1 from port.
  setShip(ship, side = 1) {
    this.side = side;
    if (this.ship) { this.scene.remove(this.model); free(this.model); }
    const fr = frameOf(ship), len = fr.m.fwd - fr.m.aft, xc = fr.ga ? 36.3 : len / 2, near = { [-1]: new Solids(xc), 1: new Solids(xc) };
    const S = new Solids(xc), ink = new Solids(xc), decks = decksDown(ship).map((k) => ({ deck: k, d: deckOf(ship, k), key: null })).map((o) => ({ ...o, key: o.d.key }));
    this.ship = ship; this.fr = fr; this.xc = xc; this.decks = decks;
    const fin = (n) => this.finish(n), model = new THREE.Group();
    let hull;
    if (fr.ga) {
      hull = rovHull({ xc, S, ink, finish: fin });
      hull.cut = CUT;
      rovGear({ S, near, decks: decks.filter((o) => o.key) });
      this.masses = MASSES;
      model.add(this.lettering(ship.name || ''));
    } else {
      const { L, B, D } = fr;
      hull = plainHull3D({ xc, L, B, D, S, ink, finish: fin });
      decks.forEach(({ d }) => {
        if (d.z0 == null) return;
        const half = Array.from({ length: 61 }, (_, i) => { const x = (L * i) / 60; return [x, Math.max(0, hull.breadth(x, d.z0 + 0.01) - 0.05)]; }).filter(([, h], i, a) => h > 0.02 || (a[i - 1] && a[i - 1][1] > 0.02) || (a[i + 1] && a[i + 1][1] > 0.02));
        if (d.z0 > 0.05) S.extrude('floor', bothSides(half), 'z', d.z0 - 0.1, d.z0, { pen: 'fine' });
        rooms({ S, near, d: { ...d, rooms: d.rooms.map((q) => ({ ...q, x0: q.box.x0, x1: q.box.x1, y0: q.box.y0, y1: q.box.y1 })) }, z0: d.z0, z1: d.z1, hb: hull.breadth });
      });
      this.masses = [[0.02 * L, 0.9 * L, -B / 2, B / 2, 0.3 * D, D], [0.82 * L, 0.99 * L, -B / 4, B / 4, 0.5 * D, 1.22 * D], [0.1 * L, 0.88 * L, -0.3 * B, 0.3 * B, FLOOR, 0.3 * D]];
    }
    this.breadth = hull.breadth; this.cut = hull.cut;
    model.add(hull.group, S.build((n) => this.flat(n), (n) => this.pen(n)), ink.build((n) => this.flat(n), (n) => this.pen(n, true)));
    this.near = { [-1]: near[-1].build((n) => this.flat(n), (n) => this.pen(n)), 1: near[1].build((n) => this.flat(n), (n) => this.pen(n)) };
    model.add(this.near[-1], this.near[1]);
    // The line where the plating is cut.
    this.edgeMat = this.edgeMat || new LineMaterial({ linewidth: 2 }); this.edgeMat.color.copy(colour('--ink', '#14181d'));
    this.edge = {};
    [-1, 1].forEach((s) => { const g = new LineSegments2(new LineSegmentsGeometry().setPositions(hull.edge[s].flatMap((l) => l.slice(1).flatMap((p, i) => [l[i], p].flatMap(([x, y, z]) => [x - xc, z, y + s * 0.06])))), this.edgeMat); this.edge[s] = g; model.add(g); });
    model.add(this.dock(fr));
    this.model = model; this.scene.add(model);
    this.sun.target.position.set(0, 4, 0);
    const c = this.sun.shadow.camera, w = len * 0.62; c.left = -w; c.right = w; c.top = 40; c.bottom = -34; c.near = 1; c.far = 240; c.updateProjectionMatrix();
    this.cutaway(true);
  }

  // The dock: keel blocks, the shadow of the ship, and the frame scale painted on the floor on either side.
  dock(fr) {
    const g = new THREE.Group(), S = new Solids(this.xc), [a, b] = fr.floor, half = fr.ga ? 14 : fr.B / 2 + 6, from = fr.m.aft, to = fr.m.fwd;
    for (let x = a; x <= b; x += 1.8) if (!fr.ga || x < 32.4 || x > 40.4) S.box('block', x, x + 0.9, -0.8, 0.8, FLOOR, -0.02, 'fine');
    for (let x = a + 6; x <= b - 8; x += 5.4) [-1, 1].forEach((s) => { const y = s * Math.min(4.6, this.breadth(x, 0.05) - 0.7); if (Math.abs(y) > 2) S.box('block', x, x + 0.9, y - 0.7, y + 0.7, FLOOR, -0.02, 'fine'); });
    const step = fr.unit === 'frame' ? 6 : 10, first = Math.ceil(from / step) * step;
    for (let x = first; x <= to + 0.1; x += step) S.seg([x, -half, FLOOR], [x, half, FLOOR], 'dock');
    [-1, 1].forEach((s) => { S.seg([from - 3, s * half, FLOOR], [to + 3, s * half, FLOOR], 'dock'); for (let x = first; x <= to; x += step / 5) S.seg([x, s * half, FLOOR], [x, s * (half - 0.6), FLOOR], 'dock'); });
    g.add(S.build((n) => this.flat(n), (n) => this.pen(n)), this.scale(first, to, step, half, fr.unit));
    this.shade = this.shade || new THREE.ShadowMaterial({ opacity: this.night ? 0.4 : 0.22 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(260, 160), this.shade); floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR - 0.01; floor.receiveShadow = true; g.add(floor);
    return g;
  }

  // The numbers of that scale, to be read from either side of the dock.
  scale(first, to, step, half, unit) {
    const g = new THREE.Group(), n = Math.floor((to - first) / step) + 1, cell = 96, cv = document.createElement('canvas'); cv.width = n * cell; cv.height = 40;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const draw = () => { const c = cv.getContext('2d'); c.clearRect(0, 0, cv.width, cv.height); c.fillStyle = '#fff'; c.font = '34px osifont, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let i = 0; i < n; i++) c.fillText(String(Math.round((first + i * step) / (unit === 'frame' ? 0.6 : 1))), (i + 0.5) * cell, 21); tex.needsUpdate = true; this.request(); };
    draw(); if (document.fonts && document.fonts.load) document.fonts.load('34px osifont').then(draw, () => {});
    this.scaleMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: this.inks.dock[0], opacity: 0.95 }); this.scaleTex = tex;
    const wide = 3.4, tall = (wide * 40) / cell;
    for (let i = 0; i < n; i++) [-1, 1].forEach((s) => {
      const geo = new THREE.PlaneGeometry(wide, tall), uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / n);
      const m = new THREE.Mesh(geo, this.scaleMat); m.rotation.set(-Math.PI / 2, 0, s > 0 ? 0 : Math.PI); m.position.set(first + i * step - this.xc, FLOOR + 0.01, s * (half + 1.1)); g.add(m);
    });
    return g;
  }

  // The ship's name on both bows, in the letters of the plates.
  lettering(name) {
    const g = new THREE.Group(), cv = document.createElement('canvas'), W = 1024, H = 128; cv.width = W; cv.height = H;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const draw = () => { const c = cv.getContext('2d'); c.clearRect(0, 0, W, H); c.fillStyle = '#232a32'; c.textAlign = 'center'; c.textBaseline = 'middle'; let s = 104; do { c.font = `900 ${s}px Jost, sans-serif`; s -= 4; } while (c.measureText(name.toUpperCase()).width > W - 20 && s > 20); c.fillText(name.toUpperCase(), W / 2, H * 0.55); tex.needsUpdate = true; this.request(); };
    draw(); if (document.fonts && document.fonts.load) document.fonts.load('900 40px Jost').then(draw, () => {});
    const m = new THREE.MeshLambertMaterial({ map: tex, transparent: true, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -1 });
    [-1, 1].forEach((s) => g.add(new THREE.Mesh(patch(rovBreadth, s, this.xc, (u, v) => [67.5 + u * 8 + v * 0.25, 12.4 + v], 24, 3, 0.05), m)));
    this.nameTex = tex; this.nameMat = m;
    return g;
  }

  // Which plating is off: that of the side the camera is on, unless the hull is closed.
  cutaway(force) {
    const p = this.camera.position, t = this.controls.target, dz = p.z - t.z, side = Math.abs(dz) < 2 ? this.side : Math.sign(dz), low = this.low ? p.y < 2 : p.y < -4;
    if (!force && side === this.side && low === this.low) return;
    this.side = side; this.low = low;
    const [xa, xb, zc] = this.cut, far = 1e4, open = !this.closed;
    this.planes[0].constant = open ? xa - this.xc : far; this.planes[1].constant = -(xb - this.xc); this.planes[2].constant = zc; this.planes[3].normal.set(0, 0, -side); this.planes[3].constant = 0;
    [-1, 1].forEach((s) => { this.near[s].visible = !open || s !== side; this.edge[s].visible = open && s === side; });
    this.veil();
    this.sun.position.set(24, low ? -70 : 84, side * 46);
    this.sky.color.set(low ? 0xaeb6be : 0xffffff); this.sky.groundColor.set(low ? 0xffffff : 0xaeb6be);
    this.renderer.shadowMap.needsUpdate = true;
    this.request();
  }
  // Scaffolding in front of the opened side is drawn light, so the inside shows through it.
  veil() {
    (this.scaffolds || []).forEach(({ side, plank, tube, planned }) => { const thin = !this.closed && side === this.side; plank.opacity = thin ? 0.32 : 1; plank.transparent = planned || thin; plank.depthWrite = !plank.transparent; tube.opacity = thin ? 0.55 : 1; tube.transparent = thin; });
  }
  setClosed(closed) { if (closed === this.closed && this.ship) return; this.closed = closed; this.cutaway(true); }

  // The floor of the deck in hand is lighter.
  setDeck(id) {
    if (this.focus) { this.model.remove(this.focus); free(this.focus); this.focus = null; }
    const o = this.decks.find((x) => x.deck.id === id);
    this.focusDeck = o || null;
    if (!o || o.d.exterior || o.d.z0 == null) { this.request(); return; }
    const S = new Solids(this.xc), z = (o.key === 'acc03' ? 18.45 : o.d.z0) + 0.03, half = o.d.half, pts = half ? bothSides(half.map(([x, h]) => [x, Math.max(0, Math.min(h, this.breadth(x, Math.min(z, 15))) - 0.12)])) : null;
    if (pts) S.extrude('focus', pts, 'z', z, z + 0.001, { pen: null, open: false });
    this.focusMat = this.focusMat || new THREE.MeshLambertMaterial({ color: '#eef2f5', side: THREE.DoubleSide, transparent: true, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: 0.6, polygonOffsetUnits: 0.6 });
    this.focus = S.build(() => this.focusMat, (n) => this.pen(n)); this.model.add(this.focus);
    this.renderer.shadowMap.needsUpdate = true;
    this.request();
  }

  // ---------- zones ----------
  // list: [{ zone, deck, plate }], selected: the id of the zone in hand.
  setZones(list, selected) {
    this.last3 = [list, selected];
    this.scene.remove(this.zoneGroup); free(this.zoneGroup);
    (this.zoneMats || []).forEach((m) => m.dispose()); this.zoneMats = [];
    const g = this.zoneGroup = new THREE.Group(), mat = (m) => { this.zoneMats.push(m); return m; };
    this.pickable = []; this.anchors = new Map(); this.scaffolds = [];
    list.forEach(({ zone, deck, plate }) => {
      const place = profilePlace(this.ship, deck, zone), d = deckOf(this.ship, deck), f = zoneMetres(this.fr.m, zone), hue = colour('--hz-' + zone.type, HAZARDS[zone.type].color), planned = zone.status !== 'progress', sel = zone.id === selected;
      const line = mat(new THREE.LineBasicMaterial({ color: hue.clone().multiplyScalar(this.night ? 1.05 : 0.62) })), S = new Solids(this.xc);
      let body, at;
      if (place.kind === 'scaffold') { body = this.scaffold(S, zone, f, place, plate, hue, planned, mat); at = [f.x0 + (f.x1 - f.x0) * 0.5, place.side * (this.reach + 1.3), 9.9]; }
      else {
        const hb = this.breadth, out = d.exterior ? 0.14 : -0.07, z0 = d.exterior ? place.z0 - (place.z0 ? 0 : 0.14) : place.z0 + 0.05, z1 = place.kind === 'area' && !place.loose && !d.exterior ? place.z1 - 0.3 : place.z1;
        const wide = !d.exterior && z0 > 15 ? () => 30 : (x, z) => Math.max(0.05, hb(x, Math.max(0.02, z)) + out);
        const edge = (x, z) => { const h = wide(x, z), a = Math.max(-h, Math.min(h, f.y0)), b = Math.max(-h, Math.min(h, f.y1)); return [a, b]; };
        const s = solid(place.x0, place.x1, z0, z1, edge);
        s.quads.forEach((q) => S.quad('z', ...q)); s.lines.forEach((p, i) => { if (i % 2) S.seg(s.lines[i - 1], p, 'z'); });
        const make = (extra) => { const m = mat(new THREE.MeshLambertMaterial({ color: hue, emissive: hue, emissiveIntensity: 0.22, side: THREE.DoubleSide, transparent: true, polygonOffset: true, polygonOffsetFactor: -0.5, ...extra })); return planned ? hatched(m) : m; };
        body = S.build(() => make({ opacity: place.loose ? 0.62 : 0.82, depthWrite: !planned && !place.loose }), () => line, { shadow: false });
        // What stands in front of a zone lets a trace of it through.
        const ghost = body.children[0].clone(); ghost.material = mat(new THREE.MeshBasicMaterial({ color: hue, transparent: true, opacity: planned ? 0.14 : 0.3, depthFunc: THREE.GreaterDepth, depthWrite: false, side: THREE.DoubleSide })); ghost.renderOrder = 3; body.add(ghost);
        const mx = (place.x0 + place.x1) / 2, mz = (z0 + z1) / 2, [ya, yb] = edge(mx, mz); at = [mx, (ya + yb) / 2, mz];
        if (sel) { const pts = s.lines.flatMap(([x, y, z]) => [x - this.xc, z, y]), geo = new LineSegmentsGeometry().setPositions(pts), ink = colour('--ink', '#14181d'); [[1, true], [0.35, false]].forEach(([o, test]) => { const l = new LineSegments2(geo, mat(new LineMaterial({ color: ink, linewidth: 3.2, transparent: true, opacity: o, depthTest: test }))); l.renderOrder = 4; body.add(l); }); }
      }
      body.children.forEach((c) => { if (c.isMesh && !c.isLineSegments2) { c.userData.zone = zone.id; this.pickable.push(c); } });
      if (sel && place.kind === 'scaffold') body.children.forEach((c) => { if (c.isLineSegments) c.material = mat(new THREE.LineBasicMaterial({ color: colour('--ink', '#14181d') })); });
      g.add(body);
      this.anchors.set(zone.id, new THREE.Vector3(at[0] - this.xc, at[2], at[1]));
    });
    this.scene.add(g);
    this.veil();
    this.renderer.shadowMap.needsUpdate = true;
    this.request();
  }

  // Scaffolding along the hull: standards, ledgers, planks on every lift, guard rails and braces.
  scaffold(S, zone, f, place, plate, hue, planned, mat) {
    let reach = 0; for (let x = f.x0; x <= f.x1; x += 1) for (let z = 2; z <= 9; z += 1) reach = Math.max(reach, this.breadth(x, z));
    this.reach = reach;
    const s = place.side, a = s * (reach + 0.35), b = s * (reach + 1.65), n = Math.max(1, Math.round((f.x1 - f.x0) / 2.5)), step = (f.x1 - f.x0) / n, lifts = [];
    for (let z = FLOOR + 0.35; z <= place.z1 + 0.01; z += 2) lifts.push(z);
    const top = place.z1, tube = (p, q) => S.bar('tube', p, q, 0.055, { n: 6, caps: false });
    for (let i = 0; i <= n; i++) { const x = f.x0 + i * step; [a, b].forEach((y) => { tube([x, y, FLOOR], [x, y, top + 1.1]); S.box('tube', x - 0.14, x + 0.14, Math.min(y - 0.14, y + 0.14), Math.max(y - 0.14, y + 0.14), FLOOR, FLOOR + 0.05, null); }); lifts.forEach((z) => tube([x, a, z], [x, b, z])); }
    lifts.forEach((z, k) => {
      [a, b].forEach((y) => tube([f.x0, y, z], [f.x1, y, z])); tube([f.x0, b, z + 1.05], [f.x1, b, z + 1.05]);
      if (k) S.box('plank', f.x0, f.x1, Math.min(a, b) + 0.12, Math.max(a, b) - 0.12, z + 0.06, z + 0.12, 'edge');
    });
    for (let i = 0; i < n; i += 3) lifts.slice(0, -1).forEach((z, k) => { const x = f.x0 + i * step; tube(k % 2 ? [x + step, b, z] : [x, b, z], k % 2 ? [x, b, lifts[k + 1]] : [x + step, b, lifts[k + 1]]); });
    const plank = mat(new THREE.MeshLambertMaterial({ color: hue, emissive: hue, emissiveIntensity: 0.5, side: THREE.DoubleSide, transparent: planned })), tubeMat = mat(new THREE.MeshLambertMaterial({ color: this.night ? '#c9d1da' : '#59626c' }));
    if (planned) hatched(plank);
    this.scaffolds.push({ side: s, plank, tube: tubeMat, planned });
    return S.build((k) => (k === 'plank' ? plank : tubeMat), () => mat(new THREE.LineBasicMaterial({ color: hue.clone().multiplyScalar(this.night ? 1 : 0.6) })), { shadow: true });
  }

  // ---------- views ----------
  // The box the ship and her dock take, seen along `dir`, fitted between the tools and the keys.
  view(name, ms) {
    this.shown = name; this.touched = false;
    // A tall view (a phone held upright) takes the ship more from the bow, so she fills it better.
    const v = name === 'quarter' && this.w < this.h ? [0.96, 0.62, 0.66] : VIEWS[name] || VIEWS.quarter, dir = new THREE.Vector3(v[0], v[1], v[2] * this.side).normalize();
    const target = new THREE.Vector3(0, 7, 0), cam = this.camera.clone(), pts = [];
    this.masses.forEach(([x0, x1, y0, y1, z0, z1]) => [x0, x1].forEach((x) => [y0, y1].forEach((y) => [z0, z1].forEach((z) => pts.push(new THREE.Vector3(x - this.xc, z, y))))));
    const pos = new THREE.Vector3(), q = new THREE.Vector3(), t = (this.room.top / this.h) * 2, b = (this.room.bottom / this.h) * 2, m = Math.min(0.1, 26 / this.w);
    let near = 10, far = 900, shift = 0;
    for (let i = 0; i < 26; i++) {
      const r = (near + far) / 2; pos.copy(target).addScaledVector(dir, r); cam.position.copy(pos); cam.up.set(0, 1, 0); cam.lookAt(target); cam.updateMatrixWorld();
      let x = 0, up = -9, dn = 9; pts.forEach((p) => { q.copy(p).project(cam); x = Math.max(x, Math.abs(q.x)); up = Math.max(up, q.y); dn = Math.min(dn, q.y); });
      if (x <= 1 - m && up - dn <= 2 - t - b - 0.04) { far = r; shift = (up + dn) / 2 - (b - t) / 2; } else near = r;
    }
    // Centre what is seen between the margins.
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize(), upv = new THREE.Vector3().crossVectors(dir, right), k = shift * far * Math.tan((this.camera.fov * Math.PI) / 360);
    target.addScaledVector(upv, k);
    this.flyTo(target.clone().addScaledVector(dir, far), target, ms);
  }

  // ---------- frames ----------
  tick() { if (this.ship) this.cutaway(); return false; }
  drawn() { if (this.opts.onDrawn) this.opts.onDrawn(this); }
  tap(x, y) {
    const hit = this.aim(x, y).intersectObjects(this.pickable || [], false)[0];
    if (hit && this.opts.onPick) this.opts.onPick(hit.object.userData.zone);
  }

  dispose() {
    if (this.model) free(this.model);
    free(this.zoneGroup);
    [...Object.values(this.fin), ...Object.values(this.pens), ...(this.zoneMats || []), this.shade, this.edgeMat, this.focusMat, this.nameMat, this.nameTex, this.scaleMat, this.scaleTex].forEach((m) => m && m.dispose());
    this.sun.shadow.dispose && this.sun.shadow.dispose();
    super.dispose();
  }
}
