// 3D viewer of the piping and plating module. It shows a model with three.js, turns, pans and
// zooms with the mouse or the fingers, highlights a selection (the rest of the ship turns to grey
// glass), flies the camera to it, and follows a line from A to Z piece by piece.
// It draws only when something changes (camera, selection, animation), to spare tablet batteries.
// Its colours are the palette's drawing tokens (docs/design.md), read again by setPalette().
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { cssVar, currentPalette } from '../lib/palette.js';

const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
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

export class PipeViewer {
  /**
   * @param {HTMLElement} el container (positioned); the canvas and the labels go inside
   * @param {{onPick?: (item:object) => void, onTourStep?: (i:number) => void, onTourState?: (playing:boolean) => void, reducedMotion?: boolean}} opts
   */
  constructor(el, opts = {}) {
    this.el = el;
    this.opts = opts;
    this.reduced = !!opts.reducedMotion;
    // Throws when WebGL is not available: the screen catches it.
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer = renderer;
    this.canvas = renderer.domElement;
    el.appendChild(this.canvas);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
    this.envTex = pmrem.fromScene(room, 0.04).texture;
    room.dispose(); pmrem.dispose();
    this.scene.environment = this.envTex;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x383e44, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.3);
    sun.position.set(0.5, 1, 0.35);
    this.scene.add(sun);
    this.overlay = new THREE.Group(); // contours, kept out of the model's own scene graph
    this.scene.add(this.overlay);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 2000);
    this.camera.position.set(14, 10, 18);
    const c = new OrbitControls(this.camera, this.canvas);
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.screenSpacePanning = true;
    c.zoomToCursor = true;
    c.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    c.addEventListener('change', () => this.request());
    this.controls = c;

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
    this.anim = null;
    this.tour = null;
    this.raf = 0;
    this.last = 0;
    this.diag = 30;
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    this.marksEl = document.createElement('div');
    this.marksEl.className = 'pp-marks';
    this.marksEl.setAttribute('aria-hidden', 'true');
    el.appendChild(this.marksEl);
    this.marks = [];

    this.onDown = (e) => {
      this.down = { x: e.clientX, y: e.clientY, t: performance.now(), primary: e.isPrimary && (e.button === 0 || e.pointerType !== 'mouse') };
      this.anim = null;
      if (this.tour && this.tour.playing) this.pauseTour();
    };
    this.onUp = (e) => {
      const d = this.down; this.down = null;
      if (!d || !d.primary || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 600) return;
      const it = this.pick(e.clientX, e.clientY);
      if (it && this.opts.onPick) this.opts.onPick(it);
    };
    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointerup', this.onUp);
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.resize()) : null;
    if (this.ro) this.ro.observe(el);
    this.frame = this.frame.bind(this);
    this.setPalette();
    this.resize();
  }

  // The scene in the palette's colours: the drawing ground, the rest of the ship as thin grey glass,
  // the selection in the selection blue, the current piece in ink with a contour in the line colour.
  // Called again when the palette changes; the model's own colours stay as the file gives them.
  setPalette() {
    const col = (name, fallback) => new THREE.Color().setStyle(cssVar(name, fallback));
    const night = currentPalette() === 'night';
    this.renderer.setClearColor(col('--draw-bg', '#fbfbf8'));
    this.mat.ghost.color.copy(col('--draw-thin', '#8a928f'));
    // Grey glass shows less against the dark ground: more of it is needed there.
    this.mat.ghost.opacity = night ? 0.14 : 0.1;
    const sel = col('--sel', '#1d5b98'), ink = col('--ink', '#1d2225');
    this.mat.hi.color.copy(sel); this.mat.hi.emissive.copy(sel);
    this.mat.cur.color.copy(ink); this.mat.cur.emissive.copy(ink);
    this.mat.outline.uniforms.color.value.copy(col('--draw-line', '#1d2225'));
    this.request();
  }

  resize() {
    const w = Math.max(200, this.el.clientWidth), h = Math.max(200, this.el.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.request();
  }

  request() { if (!this.raf && !this.disposed) this.raf = requestAnimationFrame(this.frame); }

  frame(now) {
    this.raf = 0;
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    let more = false;
    const A = this.anim;
    if (A) {
      const k = Math.min(1, (now - A.start) / A.ms), e = ease(k);
      this.camera.position.lerpVectors(A.p0, A.p1, e);
      this.controls.target.lerpVectors(A.t0, A.t1, e);
      if (k >= 1) this.anim = null;
      more = true;
    }
    if (this.tick(dt)) more = true;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.drawMarks();
    if (more) this.request(); else this.last = 0;
  }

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
  /** Lights up these items; everything else turns to grey glass. null or [] restores the model. */
  highlight(items) {
    const hi = new Set();
    (items || []).forEach((it) => it.meshes.forEach((m) => hi.add(m)));
    this.clearOutlines();
    this.hiMeshes = hi;
    this.curMeshes = new Set();
    if (this.root) {
      const any = hi.size > 0;
      this.root.traverse((o) => {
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
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const hits = this.ray.intersectObject(this.root, true);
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
  frameBox(box, { animate = true, minRadius = 0.3, dir = null, margin = 1.12 } = {}) {
    if (!box || box.isEmpty()) return;
    const s = box.getBoundingSphere(new THREE.Sphere()), r = Math.max(s.radius, minRadius);
    const vfov = THREE.MathUtils.degToRad(this.camera.fov), hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    const d = (r * margin) / Math.sin(Math.min(vfov, hfov) / 2);
    const v = dir ? dir.clone() : this.camera.position.clone().sub(this.controls.target);
    if (v.lengthSq() < 1e-9) v.copy(HOME);
    v.normalize();
    this.flyTo(s.center.clone().addScaledVector(v, d), s.center, animate ? 680 : 0);
  }
  fitAll(animate = true) { if (this.modelBox) this.frameBox(this.modelBox, { animate, dir: HOME }); }
  flyTo(pos, target, ms) {
    if (this.reduced || !ms) {
      this.anim = null;
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.request();
      return;
    }
    this.anim = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: pos.clone(), t1: target.clone(), start: performance.now(), ms };
    this.request();
  }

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
  drawMarks() {
    if (!this.marks.length) return;
    const w = this.el.clientWidth, h = this.el.clientHeight;
    this.marks.forEach((m) => {
      tmp.copy(m.pos).project(this.camera);
      const on = tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
      m.el.style.visibility = on ? '' : 'hidden';
      if (on) m.el.style.transform = 'translate(' + ((tmp.x + 1) / 2 * w).toFixed(1) + 'px,' + ((1 - tmp.y) / 2 * h).toFixed(1) + 'px) translate(-50%, -135%)';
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
    this.disposed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.tour = null;
    this.clearOutlines();
    this.orig.forEach((m, o) => { o.material = m; });
    if (this.root) this.scene.remove(this.root);
    this.controls.dispose();
    Object.values(this.mat).forEach((m) => m.dispose());
    this.envTex.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
    if (this.marksEl.parentNode) this.marksEl.parentNode.removeChild(this.marksEl);
  }
}
