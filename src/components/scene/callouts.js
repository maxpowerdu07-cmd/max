// What is written over the 3D view: the plates of the zones, clear of the ship above and below her with a leader
// to what they name; the distance between two works in conflict; and the names of the rooms the cut opens, each
// as soon as it fits its room. Laid out again after every picture.
import * as THREE from 'three';
import { rows } from '../drawing/layout.js';

const BIN = 8, GAP = 16, v = new THREE.Vector3();
const EDGES = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const meets = (a, b, m) => a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;

export class Callouts {
  /** @param {HTMLElement} root the layer over the canvas; its elements are found by their data attributes */
  constructor(viewer, root) { this.viewer = viewer; this.root = root; this.off = new Map(); this.data = { plates: [], clashes: [], names: [] }; }

  // plates: [{ id, w, h, up }], clashes: [{ id, from: [x, y, z], to }], names: [{ id, side, a, b, h, texts: [[text, width]] }]
  set(data) {
    const all = (k) => new Map([...this.root.querySelectorAll('[data-' + k + ']')].map((e) => [e.dataset[k], e]));
    this.data = data;
    this.el = { plate: all('plate'), clash: all('clash'), name: all('name'), leads: this.root.querySelector('[data-leads]'), dots: this.root.querySelector('[data-dots]'), red: this.root.querySelector('[data-red]') };
    this.viewer.request();
  }
  at([x, y, z]) { return this.viewer.project(v.set(x - this.viewer.xc, z, y)); }

  // The highest and the lowest point of the ship in every strip of the view.
  silhouette() {
    const n = Math.ceil(this.viewer.w / BIN) + 1, top = new Float32Array(n).fill(1e6), low = new Float32Array(n).fill(-1e6);
    this.viewer.masses.forEach(([x0, x1, y0, y1, z0, z1]) => {
      const p = []; for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) p.push(this.at([x, y, z]));
      EDGES.forEach(([i, j]) => {
        const a = p[i], b = p[j]; if (!a || !b) return;
        const [l, r] = a[0] < b[0] ? [a, b] : [b, a], from = Math.max(0, Math.floor(l[0] / BIN)), to = Math.min(n - 1, Math.ceil(r[0] / BIN));
        for (let k = from; k <= to; k++) { const y = l[1] + (r[1] - l[1]) * clamp((k * BIN - l[0]) / (r[0] - l[0] || 1), 0, 1); if (y < top[k]) top[k] = y; if (y > low[k]) low[k] = y; }
      });
    });
    const span = (arr, x, w, f, none) => { let m = none; for (let k = clamp(Math.floor(x / BIN), 0, n - 1); k <= clamp(Math.ceil((x + w) / BIN), 0, n - 1); k++) if (Math.abs(arr[k]) < 1e6) m = f(m, arr[k]); return m; };
    return { top: (x, w) => span(top, x, w, Math.min, 1e6), low: (x, w) => span(low, x, w, Math.max, -1e6) };
  }

  place() {
    const V = this.viewer, { plates, clashes, names } = this.data, { el } = this;
    if (!el || !V.anchors || !V.masses) return;
    const hull = this.silhouette(), top = V.room.top, bottom = V.h - V.room.bottom, taken = [];
    let leads = '', dots = '', red = '', moving = false;
    const seen = plates.map((p) => ({ ...p, a: V.anchors.get(p.id) && V.project(V.anchors.get(p.id)) })).filter((p) => p.a && p.a[0] > -6 && p.a[0] < V.w + 6 && p.a[1] > 0 && p.a[1] < V.h);
    const shown = new Set(seen.map((p) => p.id));
    [true, false].forEach((up) => rows(seen.filter((p) => p.up === up).map((p) => ({ ...p, c: p.a[0] })), 8, V.w - 8).forEach((p) => {
      const step = p.row * (p.h + 8), edge = up ? hull.top(p.x, p.w) : hull.low(p.x, p.w);
      let y = up ? Math.min(edge, p.a[1]) - GAP - p.h - step : Math.max(edge, p.a[1]) + GAP + step;
      y = up ? Math.max(top + 4, Math.min(y, bottom - p.h - 4)) : Math.min(bottom - p.h - 4 - step, Math.max(y, top + 4));
      const want = [p.x - p.a[0], y - p.a[1]], cur = this.off.get(p.id) || want, far = Math.hypot(want[0] - cur[0], want[1] - cur[1]);
      // A plate that has to change place slides there; its zone it follows at once.
      const k = V.reduced || far < 0.6 ? 1 : 0.26, d = [cur[0] + (want[0] - cur[0]) * k, cur[1] + (want[1] - cur[1]) * k];
      if (k < 1) moving = true;
      this.off.set(p.id, d);
      const b = { x: p.a[0] + d[0], y: p.a[1] + d[1], w: p.w, h: p.h }, e = el.plate.get(p.id);
      taken.push(b);
      if (e) { e.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px)`; e.style.visibility = 'visible'; }
      const fx = clamp(p.a[0], b.x + 6, b.x + b.w - 6), fy = b.y > p.a[1] ? b.y : b.y + b.h;
      leads += `M${fx.toFixed(1)} ${fy.toFixed(1)}L${p.a[0].toFixed(1)} ${p.a[1].toFixed(1)}`; dots += `M${(p.a[0] - 2.6).toFixed(1)} ${p.a[1].toFixed(1)}a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0`;
    }));
    plates.forEach((p) => { if (!shown.has(p.id)) { this.off.delete(p.id); const e = el.plate.get(p.id); if (e) e.style.visibility = 'hidden'; } });
    clashes.forEach((c) => {
      const a = this.at(c.from), b = this.at(c.to), e = el.clash.get(c.id);
      if (a && b) red += `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
      if (!e) return;
      e.style.visibility = a && b ? 'visible' : 'hidden';
      if (a && b) { const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`; taken.push({ x: x - 42, y: y - 9, w: 84, h: 18 }); }
    });
    // Room names, the ones already showing first so they do not flicker while the ship turns.
    const [xa, xb, zc] = V.cut, list = names.filter((r) => r.side === V.side && !V.closed && !V.low && r.a[0] > xa - 1 && r.b[0] < xb + 1 && r.a[2] > zc), kept = new Set();
    list.sort((p, q) => (this.on && this.on.has(q.id) ? 1 : 0) - (this.on && this.on.has(p.id) ? 1 : 0) || q.size - p.size).forEach((r) => {
      const a = this.at(r.a), b = this.at(r.b); if (!a || !b) return;
      const w = Math.abs(b[0] - a[0]), foot = this.at([r.a[0], r.a[1], r.a[2] - r.h]), h = foot ? Math.abs(foot[1] - a[1]) : 0, t = r.texts.find(([, tw]) => tw + 6 <= w);
      if (!t || h < 13) return;
      const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2 + h * 0.5, box = { x: x - t[1] / 2, y: y - 6, w: t[1], h: 12 }, e = el.name.get(r.id);
      if (!e || y < top || y > bottom || x < 0 || x > V.w || taken.some((q) => meets(box, q, 2))) return;
      if (e.textContent !== t[0]) e.textContent = t[0];
      e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`; e.style.visibility = 'visible';
      taken.push(box); kept.add(r.id);
    });
    el.name.forEach((e, id) => { if (!kept.has(id)) e.style.visibility = 'hidden'; });
    this.on = kept;
    if (el.leads) el.leads.setAttribute('d', leads); if (el.dots) el.dots.setAttribute('d', dots); if (el.red) el.red.setAttribute('d', red);
    if (moving) V.request();
  }
}
