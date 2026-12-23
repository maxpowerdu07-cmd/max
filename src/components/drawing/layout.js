// Placing plates on a drawing: in rows beside the ship, each as close as possible to what it names and none
// over another, or beside a zone too small to hold its plate.

// Rows of plates between lo and hi. items: [{ c: wanted centre, w: width, … }]. Returns the items with x (left
// edge) and row, sorted; a second row opens when one is not enough.
export function rows(items, lo, hi, gap = 8) {
  const list = items.slice().sort((a, b) => a.c - b.c), total = list.reduce((s, i) => s + i.w + gap, -gap);
  const n = Math.max(1, Math.ceil(total / Math.max(1, hi - lo))), out = [];
  for (let r = 0; r < n; r++) {
    const row = list.filter((_, i) => i % n === r); let off = 0;
    // Least movement without overlap: isotonic regression on the left edges, less the widths before them.
    const blocks = [], offs = [];
    row.forEach((it) => {
      offs.push(off);
      blocks.push({ v: it.c - it.w / 2 - off, n: 1 });
      while (blocks.length > 1 && blocks[blocks.length - 2].v > blocks[blocks.length - 1].v) { const b = blocks.pop(), a = blocks.pop(); blocks.push({ v: (a.v * a.n + b.v * b.n) / (a.n + b.n), n: a.n + b.n }); }
      off += it.w + gap;
    });
    const max = Math.max(lo, hi - (off - gap));
    let i = 0;
    blocks.forEach((b) => { for (let k = 0; k < b.n; k++, i++) out.push({ ...row[i], x: Math.max(lo, Math.min(max, b.v)) + offs[i], row: r }); });
  }
  return out;
}

const meets = (a, b, m = 3) => a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;
// A plate (w × h) beside the box b, clear of the obstacles and inside W × H: { x, y, from: [x, y], to: [x, y] },
// with the ends of its leader, which stops inside `seen`, the part of the box that shows. The nearest place
// that is free and hides no room name (`names`) wins, then the nearest free one, then the first one.
export function beside(b, w, h, W, H, obstacles, seen = b, names = []) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, tries = [];
  [14, 30, 52, 80].forEach((d) => {
    tries.push([cx - w / 2, b.y - d - h], [cx - w / 2, b.y + b.h + d], [b.x + b.w + d, cy - h / 2], [b.x - d - w, cy - h / 2], [b.x + b.w + d * 0.6, b.y - d - h], [b.x + b.w + d * 0.6, b.y + b.h + d], [b.x - d * 0.6 - w, b.y - d - h], [b.x - d * 0.6 - w, b.y + b.h + d]);
  });
  const inside = ([x, y]) => x >= 3 && y >= 3 && x + w <= W - 3 && y + h <= H - 3;
  const free = tries.filter(([x, y]) => inside([x, y]) && !obstacles.some((o) => meets({ x, y, w, h }, o)));
  const [x, y] = free.find(([px, py]) => !names.some((o) => meets({ x: px, y: py, w, h }, o, 0))) || free[0] || tries.find(inside) || [Math.max(3, Math.min(W - w - 3, cx - w / 2)), Math.max(3, b.y - h - 10)];
  // The leader leaves the middle of the plate, or as near to it as it takes to miss the names it would cross.
  const clamp = (v, a, z) => Math.max(a, Math.min(z, v)), side = y < b.y + b.h && y + h > b.y, my = Math.min(5, seen.h / 2), steps = [0];
  for (let d = 5; d <= (side ? h : w) / 2; d += 5) steps.push(d, -d);
  const leads = steps.map((d) => {
    const to = [clamp(x + w / 2 + (side ? 0 : d), seen.x + 3, seen.x + seen.w - 3), clamp(y + h / 2 + (side ? d : 0), seen.y + my, seen.y + seen.h - my)];
    return { from: [clamp(to[0], x + 4, x + w - 4), clamp(to[1], y, y + h)], to };
  });
  const crosses = ({ from: [xa, ya], to: [xb, yb] }) => names.some((o) => meets({ x: Math.min(xa, xb), y: Math.min(ya, yb), w: Math.abs(xb - xa), h: Math.abs(yb - ya) }, o, 1));
  return { x, y, ...(leads.find((l) => !crosses(l)) || leads[0]) };
}

// The shortest way between two boxes, corner to corner or straight across: [[x, y], [x, y]].
export function between(p, q) {
  const axis = (a0, a1, b0, b1) => (a1 < b0 ? [a1, b0] : b1 < a0 ? [a0, b1] : [(Math.max(a0, b0) + Math.min(a1, b1)) / 2, (Math.max(a0, b0) + Math.min(a1, b1)) / 2]);
  const [x0, x1] = axis(p.l, p.l + p.w, q.l, q.l + q.w), [y0, y1] = axis(p.t, p.t + p.h, q.t, q.t + q.h);
  return [[x0, y0], [x1, y1]];
}
