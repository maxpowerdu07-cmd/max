// The 3D window, shared by the ship (ship3d.js) and the piping module (pipe3d.js): the renderer, a camera
// turned, moved and zoomed with the mouse or the fingers, and its flights from one view to another. It draws
// only when something changes, to spare tablet batteries.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const TAP_PX = 6, TAP_MS = 600; // a wider or longer press turns the model instead of picking
const tmp = new THREE.Vector3();

export class View3D {
  /**
   * @param {HTMLElement} el container (positioned); the canvas goes inside
   * @param {{reducedMotion?: boolean, fov?: number}} opts
   */
  constructor(el, { reducedMotion = false, fov = 45 } = {}) {
    this.el = el;
    this.reduced = !!reducedMotion;
    // Throws when WebGL is not available: the screen catches it.
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer = renderer;
    this.canvas = renderer.domElement;
    el.appendChild(this.canvas);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(fov, 1, 0.05, 2000);
    const c = new OrbitControls(this.camera, this.canvas);
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.screenSpacePanning = true;
    c.zoomToCursor = true;
    c.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    c.addEventListener('change', () => this.request());
    this.controls = c;
    this.anim = null;
    this.raf = 0;
    this.last = 0;
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.onDown = (e) => {
      this.press = { x: e.clientX, y: e.clientY, t: performance.now(), primary: e.isPrimary && (e.button === 0 || e.pointerType !== 'mouse') };
      this.anim = null;
      this.held();
    };
    this.onUp = (e) => {
      const d = this.press; this.press = null;
      if (d && d.primary && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= TAP_PX && performance.now() - d.t <= TAP_MS) this.tap(e.clientX, e.clientY);
    };
    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointerup', this.onUp);
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.resize()) : null;
    if (this.ro) this.ro.observe(el);
    this.frame = this.frame.bind(this);
  }

  // ---------- for the views built on this one ----------
  tap() {}                       // a short press at (x, y) of the page
  held() {}                      // the pointer has taken the model
  tick() { return false; }       // before each picture, dt seconds later; true asks for another one
  drawn() {}                     // after each picture: the labels follow

  resize() {
    const w = Math.max(200, this.el.clientWidth), h = Math.max(200, this.el.clientHeight);
    this.w = w; this.h = h;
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
    this.drawn();
    if (more) this.request(); else this.last = 0;
  }

  // Aims the picking ray at a point of the page.
  aim(x, y) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    return this.ray;
  }
  // A point of the model on the view, in pixels, or null when it is behind the camera.
  project(p) {
    tmp.copy(p).project(this.camera);
    return tmp.z < 1 ? [((tmp.x + 1) / 2) * this.w, ((1 - tmp.y) / 2) * this.h] : null;
  }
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

  dispose() {
    this.disposed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }
}
