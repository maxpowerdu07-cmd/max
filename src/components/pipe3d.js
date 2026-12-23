// 3D viewer of the piping and plating module, on the window of scene/view3d.js: it shows a model, lights up a
// selection (the rest of the ship turns to grey glass), flies the camera to it, and follows a line from A to Z
// piece by piece. Its colours are those of the palette (docs/design.md), read again by setPalette().
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { cssVar, currentPalette } from '../lib/palette.js';
import { View3D } from './scene/view3d.js';

const HOME = new THREE.Vector3(0.62, 0.5, 0.6).normalize(); // three-quarter view from above
const vec = (p) => (p && p.isVector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2]));
const tmp = new THREE.Vector3();

// A contour of constant width on screen, in the drawing's line colour: the back faces pushed out
// along their normals.
function outlineMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color() }, width: { value: 0.0032 } },
    vertexShader: 'uniform float width;\nvoid main() {\n  vec4 mv = modelViewMatrix * vec4(position, 1.0);\n  vec3 n = normalize(normalMatrix * normal);\n  mv.xyz += n * width * -mv.z;\n  gl_Position = projectionMatrix * mv;\n}',
    fragmentShader: 'uniform vec3 color;\nvoid main() { gl_FragColor = vec4(color, 1.0); }',
    side: THREE.BackSide,
  });
}

export class PipeViewer extends View3D {
  /**
   * @param {HTMLElement} el container (positioned); the canvas and the labels go inside
   * @param {{onPick?: (item:object) => void, onTourStep?: (i:number) => void, onTourState?: (playing:boolean) => void, reducedMotion?: boolean}} opts
   */
  constructor(el, opts = {}) {
    super(el, opts);
    this.opts = opts;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    const pmrem = new THREE.PMREMGenerator(this.renderer), room = new RoomEnvironment();
    this.envTex = pmrem.fromScene(room, 0.04).texture;
    room.dispose(); pmrem.dispose();
    this.scene.environment = this.envTex;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x383e44, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.3);
    sun.position.set(0.5, 1, 0.35);
    this.scene.add(sun);
    this.overlay = new THREE.Group(); // contours, kept out of the model's own scene graph
    this.scene.add(this.overlay);
    this.camera.position.set(14, 10, 18);

    this.mat = {
      ghost: new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false }),
      hi: new THREE.MeshStandardMaterial({ emissiveIntensity: 0.3, roughness: 0.5, metalness: 0.05 }),
      cur: new THREE.MeshStandardMaterial({ emissiveIntensity: 0.5, roughness: 0.45, metalness: 0.05 }),
      outline: outlineMaterial(),
    };
    this.root = null;
    this.byMesh = new Map();
    this.orig = new Map();
    this.hiMeshes = new Set();
    this.curMeshes = new Set();
    this.outlines = new Map();
    this.tour = null;
    this.diag = 30;

    this.marksEl = document.createElement('div');
    this.marksEl.className = 'pp-marks';
    this.marksEl.setAttribute('aria-hidden', 'true');
    el.appendChild(this.marksEl);
    this.marks = [];
    this.setPalette();
    this.resize();
  }
  held() { if (this.tour && this.tour.playing) this.pauseTour(); }
  tap(x, y) { const it = this.pick(x, y); if (it && this.opts.onPick) this.opts.onPick(it); }
  drawn() { this.drawMarks(); }

  // The scene in the palette's colours: the ground of the drawings, the rest of the ship as thin grey glass, the
  // selection in its pipe marking (a plate in pale steel), the piece in hand in ink, both with a contour in the
  // line colour. Called again when the palette changes; the model's own colours stay as the file gives them.
  setPalette() {
    const col = (name, fallback) => new THREE.Color().setStyle(cssVar(name, fallback));
    this.renderer.setClearColor(col('--paper', '#ffffff'));
    this.mat.ghost.color.copy(col('--pen-2', '#7c858f'));
    // Grey glass shows less against the dark ground: more of it is needed there.
    this.mat.ghost.opacity = currentPalette() === 'night' ? 0.14 : 0.1;
    const ink = col('--ink', '#14181d');
    this.steel = currentPalette() === 'night' ? '#c3ccd6' : '#8d99a6';
    this.paintHi();
    this.mat.cur.color.copy(ink); this.mat.cur.emissive.copy(ink);
    this.mat.outline.uniforms.color.value.copy(col('--pen', '#11151a'));
    this.request();
  }

  paintHi() { const c = this.hue || this.steel; this.mat.hi.color.set(c); this.mat.hi.emissive.set(c); }

  // ---------- model ----------
  /** Shows a model (null to clear). `byMesh` maps each mesh to its item, for picking. */
  setModel(root, byMesh) {
    this.stopTour();
    this.highlight(null);
    if (this.root) this.scene.remove(this.root);
    this.root = root || null;
    this.byMesh = byMesh || new Map();
    this.orig = new Map();
    this.setMarks([]);
    if (!root) { this.request(); return; }
    this.scene.add(root);
    root.updateMatrixWorld(true);
    // A model that opens towards the eye (the demo section) is told where the eye is before each picture.
    const seen = root.userData.seen;
    this.scene.onBeforeRender = seen ? () => seen(tmp.subVectors(this.camera.position, this.controls.target)) : () => {};
    const box = new THREE.Box3().setFromObject(root);
    this.modelBox = box;
    this.diag = box.isEmpty() ? 30 : Math.max(0.5, box.getSize(tmp).length());
    this.camera.near = Math.max(this.diag / 4000, 0.005);
    this.camera.far = this.diag * 12;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = this.diag / 600;
    this.controls.maxDistance = this.diag * 3;
    this.frameBox(box, { animate: false, dir: HOME });
  }
  setIndex(byMesh) { this.byMesh = byMesh || new Map(); }

  // ---------- selection ----------
  /** Lights up these items in `hue`; everything else turns to grey glass. null or [] restores the model. */
  highlight(items, hue) {
    this.hue = hue || null; this.paintHi();
    const hi = new Set();
    (items || []).forEach((it) => it.meshes.forEach((m) => hi.add(m)));
    this.clearOutlines();
    this.hiMeshes = hi;
    this.curMeshes = new Set();
    if (this.root) {
      const any = hi.size > 0;
      this.root.traverse((o) => {
        if (o.isLineSegments && o.parent && o.parent.name === 'Seams') o.parent.visible = !any;
        if (!o.isMesh) return;
        if (!this.orig.has(o)) this.orig.set(o, o.material);
        o.material = !any ? this.orig.get(o) : hi.has(o) ? this.mat.hi : this.mat.ghost;
      });
      hi.forEach((m) => this.addOutline(m));
    }
    this.request();
  }
  /** The piece in focus (tour step, list click), in a second colour. */
  setCurrent(items) {
    const cur = new Set();
    (items || []).forEach((it) => it.meshes.forEach((m) => cur.add(m)));
    this.curMeshes.forEach((m) => { if (!cur.has(m)) m.material = this.hiMeshes.has(m) ? this.mat.hi : this.hiMeshes.size ? this.mat.ghost : this.orig.get(m) || m.material; });
    cur.forEach((m) => {
      if (!this.orig.has(m)) this.orig.set(m, m.material);
      m.material = this.mat.cur;
      if (!this.outlines.has(m)) this.addOutline(m);
    });
    this.curMeshes = cur;
    this.request();
  }
  addOutline(mesh) {
    const g = mesh.geometry;
    if (!g || !g.attributes.position || mesh.isInstancedMesh || mesh.isSkinnedMesh || this.outlines.has(mesh)) return;
    if (!g.attributes.normal) g.computeVertexNormals();
    const o = new THREE.Mesh(g, this.mat.outline);
    o.matrixAutoUpdate = false;
    o.matrix.copy(mesh.matrixWorld);
    o.raycast = () => {};
    this.overlay.add(o);
    this.outlines.set(mesh, o);
  }
  clearOutlines() {
    this.outlines.forEach((o) => this.overlay.remove(o));
    this.outlines = new Map();
  }

  // Which item a tap hits: the selection first, then pipe pieces seen through glass, then plates.
  pick(x, y) {
    if (!this.root) return null;
    const hits = this.aim(x, y).intersectObject(this.root, true);
    let plate = null;
    for (const h of hits) {
      const o = h.object;
      if (!o.isMesh || !o.visible) continue;
      const it = this.byMesh.get(o), clear = this.seeThrough(o);
      if (it && (this.hiMeshes.has(o) || it.line)) return it;
      if (it) { if (!clear) return plate || it; if (!plate) plate = it; continue; }
      if (!clear) break;
    }
    return plate;
  }
  seeThrough(o) {
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    return m === this.mat.ghost || (!!m && m.transparent && m.opacity < 0.6);
  }

  // ---------- camera ----------
  boxOf(items) {
    const b = new THREE.Box3();
    (items || []).forEach((it) => it.meshes.forEach((m) => b.expandByObject(m)));
    return b;
  }
  /** Flies to these items. `close`: frame a single piece with some of its surroundings. */
  focusItems(items, { close = false, animate = true } = {}) {
    const box = this.boxOf(items);
    if (box.isEmpty()) return;
    this.frameBox(box, { animate, minRadius: close ? Math.max(0.9, this.diag * 0.012) : this.diag * 0.02 });
  }
  frameBox(box, { animate = true, minRadius = 0.3, dir = null } = {}) {
    if (!box || box.isEmpty()) return;
    const v = dir ? dir.clone() : this.camera.position.clone().sub(this.controls.target);
    if (v.lengthSq() < 1e-9) v.copy(HOME);
    v.normalize();
    // A small piece is seen with what stands around it.
    const s = box.getBoundingSphere(new THREE.Sphere()), b = s.radius < minRadius ? new THREE.Box3().setFromCenterAndSize(s.center, new THREE.Vector3(1, 1, 1).multiplyScalar(1.155 * minRadius)) : box;
    const pts = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));
    // The buttons lie over the top of the view, and the ends of a line carry their letters.
    const buttons = 10 + (parseFloat(cssVar('--ctl-h', '30px')) || 30);
    const { pos, target } = this.fit(pts, v, { top: buttons + 30, bottom: 30, side: 34, near: minRadius, far: Math.max(60, this.diag * 6) });
    this.flyTo(pos, target, animate ? 680 : 0);
  }
  fitAll(animate = true) { if (this.modelBox) this.frameBox(this.modelBox, { animate, dir: HOME }); }

  // ---------- labels ----------
  /** Small labels pinned to points of the model: [{text, pos:[x,y,z], tone}] */
  setMarks(list) {
    this.marksEl.textContent = '';
    this.marks = (list || []).map((m) => {
      const el = document.createElement('span');
      el.className = 'pp-mark' + (m.tone ? ' ' + m.tone : '');
      el.textContent = m.text;
      this.marksEl.appendChild(el);
      return { el, pos: vec(m.pos) };
    });
    this.request();
  }
  // Each label over its point, or else under it or beside it when another one is already there.
  drawMarks() {
    const taken = [];
    this.marks.forEach((m) => {
      const at = this.project(m.pos);
      if (!m.w) { m.w = m.el.offsetWidth; m.h = m.el.offsetHeight; }
      const { w, h } = m, spots = at ? [[-w / 2, -h - 7], [-w / 2, 7], [9, -h / 2], [-w - 9, -h / 2], [-w / 2, -2 * h - 12], [-w / 2, h + 12]] : [];
      const box = spots.map(([x, y]) => [at[0] + x, at[1] + y]).find(([x, y]) => x > 0 && y > 0 && x + w < this.w && y + h < this.h && !taken.some((t) => x < t[0] + t[2] + 2 && t[0] < x + w + 2 && y < t[1] + t[3] + 2 && t[1] < y + h + 2));
      m.el.style.visibility = box ? 'visible' : 'hidden';
      if (!box) return;
      taken.push([...box, w, h]);
      m.el.style.transform = `translate(${box[0].toFixed(1)}px,${box[1].toFixed(1)}px)`;
    });
  }

  // ---------- tour from A to Z ----------
  /**
   * Follows a line: the camera glides from piece to piece at an even pace, pauses briefly at
   * valves and sleeves, and jumps to each branch. A touch on the view pauses it.
   * @param {Array<{id:string, center:number[], jump?:boolean, hold?:boolean}>} steps
   */
  startTour(steps) {
    this.stopTour();
    if (!steps || !steps.length) return;
    const pts = steps.map((s) => ({ ...s, c: vec(s.center) }));
    let total = 0;
    const box = new THREE.Box3();
    pts.forEach((p, i) => { box.expandByPoint(p.c); if (i && !p.jump) total += p.c.distanceTo(pts[i - 1].c); });
    const span = box.getSize(tmp).length();
    const dist = THREE.MathUtils.clamp(span * 0.3, 2.5, 14);
    const dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-9) dir.copy(HOME);
    dir.normalize();
    // Look from above the line rather than along it or from underneath.
    if (dir.y < 0.25) { dir.y = 0.25; dir.normalize(); }
    this.tour = { pts, i: 0, t: 0, hold: 0, playing: true, offset: dir.multiplyScalar(dist), speed: THREE.MathUtils.clamp(total / 28, 0.5, 6) };
    this.flyTo(pts[0].c.clone().add(this.tour.offset), pts[0].c, 900);
    this.emitStep();
    this.emitState();
  }
  tick(dt) {
    const T = this.tour;
    if (!T || !T.playing || this.anim) return false;
    if (T.hold > 0) { T.hold -= dt; return true; }
    if (T.i >= T.pts.length - 1) { T.playing = false; this.emitState(); return false; }
    const a = T.pts[T.i].c, b = T.pts[T.i + 1].c, L = a.distanceTo(b);
    if (T.pts[T.i + 1].jump || L < 1e-6 || this.reduced) {
      T.i += 1; T.t = 0;
      if (this.reduced) T.hold = 1.4;
      this.flyTo(b.clone().add(T.offset), b, 800);
      this.emitStep();
      return true;
    }
    T.t += (T.speed * dt) / L;
    if (T.t >= 1) {
      T.i += 1; T.t = 0;
      if (T.pts[T.i].hold) T.hold = 0.7;
      this.place(b);
      this.emitStep();
      return true;
    }
    this.place(tmp.lerpVectors(a, b, T.t));
    return true;
  }
  place(target) {
    this.controls.target.copy(target);
    this.camera.position.copy(target).add(this.tour.offset);
  }
  pauseTour() {
    if (!this.tour || !this.tour.playing) return;
    this.tour.playing = false;
    this.emitState();
  }
  resumeTour() {
    const T = this.tour;
    if (!T) return;
    if (T.i >= T.pts.length - 1) { T.i = 0; T.t = 0; this.emitStep(); }
    // Keep the angle and distance the user chose while paused.
    const off = this.camera.position.clone().sub(this.controls.target);
    if (off.lengthSq() > 1e-6) T.offset.copy(off);
    const a = T.pts[T.i].c, b = T.pts[Math.min(T.i + 1, T.pts.length - 1)].c, p = new THREE.Vector3().lerpVectors(a, b, T.t);
    if (p.distanceTo(this.controls.target) > 1e-3) this.flyTo(p.clone().add(T.offset), p, 600);
    T.playing = true;
    this.emitState();
    this.request();
  }
  stepTour(delta) {
    const T = this.tour;
    if (!T) return;
    T.i = Math.max(0, Math.min(T.pts.length - 1, T.i + delta));
    T.t = 0; T.hold = 0;
    const off = this.camera.position.clone().sub(this.controls.target);
    if (off.lengthSq() > 1e-6) T.offset.copy(off);
    const c = T.pts[T.i].c;
    this.flyTo(c.clone().add(T.offset), c, 520);
    this.emitStep();
  }
  stopTour() {
    if (!this.tour) return;
    this.tour = null;
    this.emitState();
  }
  emitStep() { if (this.tour && this.opts.onTourStep) this.opts.onTourStep(this.tour.i); }
  emitState() { if (this.opts.onTourState) this.opts.onTourState(!!(this.tour && this.tour.playing)); }

  dispose() {
    this.tour = null;
    this.clearOutlines();
    this.orig.forEach((m, o) => { o.material = m; });
    if (this.root) this.scene.remove(this.root);
    Object.values(this.mat).forEach((m) => m.dispose());
    this.envTex.dispose();
    super.dispose();
    if (this.marksEl.parentNode) this.marksEl.parentNode.removeChild(this.marksEl);
  }
}
