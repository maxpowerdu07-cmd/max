// Order of the pieces of a line, from A to Z. When every piece carries `seq`, that order is used.
// Otherwise pieces are linked where they touch (within a tolerance in metres) and walked from one
// end: the longest run first, then each branch from the piece it leaves (tees, hydrant drops…).
import { boxGap, dist, pointBoxDist, pointSegDist } from './geom.js';

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

// Do two pieces touch? Straight pieces meet end to end, or end to side for a tee; compact pieces
// (elbows, valves, flanges, sleeves) are compared by their boxes.
export function touches(a, b, tol) {
  if (a.ends && b.ends) {
    const near = (p, s) => pointSegDist(p, s.ends[0], s.ends[1]) <= tol + (s.radius || 0);
    return a.ends.some((p) => near(p, b)) || b.ends.some((p) => near(p, a));
  }
  if (a.ends) return a.ends.some((p) => pointBoxDist(p, b.box) <= tol);
  if (b.ends) return b.ends.some((p) => pointBoxDist(p, a.box) <= tol);
  return boxGap(a.box, b.box) <= tol;
}

const centre = (s) => s.box.min.map((v, k) => (v + s.box.max[k]) / 2);

// Which pieces are linked to which: lists of indexes, in increasing order.
export function adjacency(segs, tol) {
  const sets = segs.map(() => new Set()), links = [];
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    if (boxGap(segs[i].box, segs[j].box) > tol + 1e-9) continue;
    if (touches(segs[i], segs[j], tol)) { sets[i].add(j); sets[j].add(i); links.push([i, j]); }
  }
  // Drop shortcuts: a pipe also touches the valve behind its flange when the flange is thinner than
  // the tolerance. When a third piece touching both lies between them, the two are not linked.
  // Longest links first, each checked against the links still kept: the two pieces stay linked
  // through the third one, so a cut never splits the line.
  const C = segs.map(centre);
  links.map(([i, j]) => ({ i, j, d: dist(C[i], C[j]) })).sort((x, y) => y.d - x.d).forEach(({ i, j, d }) => {
    for (const m of sets[i]) {
      if (m !== j && sets[j].has(m) && dist(C[i], C[m]) + dist(C[m], C[j]) <= 1.2 * d) { sets[i].delete(j); sets[j].delete(i); return; }
    }
  });
  return sets.map((s) => [...s].sort((a, b) => a - b));
}

// Breadth-first walk from `start` over `allowed` nodes: distances and parents.
function bfs(adj, start, allowed) {
  const depth = new Map([[start, 0]]), parent = new Map([[start, -1]]), queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const n = queue[q];
    for (const m of adj[n]) if (allowed.has(m) && !depth.has(m)) { depth.set(m, depth.get(n) + 1); parent.set(m, n); queue.push(m); }
  }
  let far = start;
  depth.forEach((d, n) => { if (d > depth.get(far)) far = n; });
  return { depth, parent, far };
}
const pathTo = (parent, end) => { const p = []; for (let n = end; n !== -1; n = parent.get(n)) p.unshift(n); return p; };

/**
 * @param {Array<{id:string, seq?:number|null, ends?:number[][]|null, box:{min:number[],max:number[]}, radius?:number}>} segs
 * @param {{tol?: number}} opts tolerance in metres
 * @returns {{method:'seq'|'geometry', order:string[], runs:Array<{ids:string[], from:string|null}>, parts:number}}
 */
export function orderSegments(segs, opts = {}) {
  const tol = opts.tol != null ? opts.tol : 0.05;
  if (!segs.length) return { method: 'seq', order: [], runs: [], parts: 0 };
  if (segs.every((s) => finite(s.seq))) {
    const order = segs.map((s, i) => ({ s, i })).sort((x, y) => x.s.seq - y.s.seq || x.i - y.i).map((x) => x.s.id);
    return { method: 'seq', order, runs: [{ ids: order, from: null }], parts: 1 };
  }
  const adj = adjacency(segs, tol);
  const seqOf = (i) => (finite(segs[i].seq) ? segs[i].seq : Infinity);
  const byHint = (x, y) => seqOf(x) - seqOf(y) || x - y;
  const seen = new Set(), comps = [];
  for (let i = 0; i < segs.length; i++) {
    if (seen.has(i)) continue;
    const { depth } = bfs(adj, i, new Set(segs.map((_, k) => k)));
    const nodes = [...depth.keys()].sort((x, y) => x - y);
    nodes.forEach((n) => seen.add(n));
    comps.push(nodes);
  }
  // Pieces carrying a sequence number come first.
  comps.sort((x, y) => Math.min(...x.map(seqOf)) - Math.min(...y.map(seqOf)) || x[0] - y[0]);

  const runs = [];
  comps.forEach((nodes) => {
    const allowed = new Set(nodes);
    // Start: the lowest sequence number; else the first piece if it is an end; else one end of
    // the longest path.
    let start = [...nodes].sort(byHint)[0];
    if (!finite(segs[start].seq) && adj[start].filter((m) => allowed.has(m)).length > 1) start = bfs(adj, start, allowed).far;
    const visited = new Set();
    const walk = (from, first) => {
      const free = new Set([...allowed].filter((n) => !visited.has(n)));
      const { parent, far } = bfs(adj, first, free);
      const path = pathTo(parent, far);
      path.forEach((n) => visited.add(n));
      // A piece touching two consecutive pieces of the run sits between them (a flange between a
      // pipe and its valve): put it in the run instead of leaving it as a one-piece branch.
      for (let i = 0; i < path.length - 1; i++) {
        const x = path[i], y = path[i + 1];
        const m = adj[x].filter((k) => allowed.has(k) && !visited.has(k) && adj[y].includes(k)).sort(byHint)[0];
        if (m != null) { path.splice(i + 1, 0, m); visited.add(m); i -= 1; }
      }
      runs.push({ ids: path.map((n) => segs[n].id), from: from == null ? null : segs[from].id });
      path.forEach((n) => {
        [...adj[n]].filter((m) => allowed.has(m)).sort(byHint).forEach((m) => { if (!visited.has(m)) walk(n, m); });
      });
    };
    walk(null, start);
  });
  return { method: 'geometry', order: runs.flatMap((r) => r.ids), runs, parts: comps.length };
}

// "74", "70-74", "70–74", "fr. 70 / 74" → [70, 74]; anything else → null.
export function parseFrame(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? [v, v] : null;
  // A dash right after a digit separates a range ("84-91"); otherwise it is a minus sign ("-5").
  const s = String(v), re = /-?\d+(?:[.,]\d+)?/g, xs = [];
  for (let m = re.exec(s); m; m = re.exec(s)) {
    let t = m[0];
    if (t[0] === '-' && m.index > 0 && /\d/.test(s[m.index - 1])) t = t.slice(1);
    xs.push(parseFloat(t.replace(',', '.')));
  }
  if (!xs.length) return null;
  return [Math.min(...xs), Math.max(...xs)];
}

// Decks, compartments and frames a line goes through, in order: consecutive pieces in the same
// deck and compartment are one stop. `crossing` says how the line got there from the stop before.
export function traversal(items) {
  const out = [];
  items.forEach((it) => {
    const deck = it.deck || null, comp = it.compartment || null;
    let g = out[out.length - 1];
    if (!g || g.deck !== deck || g.compartment !== comp) {
      const prev = g;
      g = { deck, compartment: comp, frames: null, ids: [], crossing: !prev ? null : prev.deck !== deck ? 'deck' : 'bulkhead' };
      out.push(g);
    }
    g.ids.push(it.id);
    const f = parseFrame(it.frame);
    if (f) g.frames = g.frames ? [Math.min(g.frames[0], f[0]), Math.max(g.frames[1], f[1])] : f;
  });
  return out;
}

// Approximate length of a line: the sum of its pieces (attribute `length` when given).
export function routeLength(items, shapes) {
  return items.reduce((s, it) => s + (it.length != null ? it.length : shapes && shapes.get(it.id) ? shapes.get(it.id).length : 0), 0);
}

export { dist };
