// Where a deck plan falls on the screen. Zones are stored as percentages of an upright plan (bow up,
// starboard on the right); a stage maps those percentages to pixels. 'h' lays the ship down with the bow to
// the right and port at the top, as on a general arrangement; 'v' keeps the bow at the top (phone); 'img' is
// an imported picture of the plan, upright too.
const r1 = (v) => Math.round(v * 10) / 10;
const MIN = 1; // smallest side of a zone, in percent of the plan (lib/actions.js)

export function stageOf(o, x0, y0, kx, ky) {
  const h = o === 'h';
  return {
    o, x0, y0, kx, ky,
    // The box of a zone, percentages to pixels and back.
    box: (z) => (h ? { l: x0 + (100 - z.y - z.h) * ky, t: y0 + z.x * kx, w: z.h * ky, h: z.w * kx } : { l: x0 + z.x * kx, t: y0 + z.y * ky, w: z.w * kx, h: z.h * ky }),
    unbox: (b) => (h ? { x: (b.t - y0) / kx, y: 100 - (b.l + b.w - x0) / ky, w: b.h / kx, h: b.w / ky } : { x: (b.l - x0) / kx, y: (b.t - y0) / ky, w: b.w / kx, h: b.h / ky }),
    // A point and a move, pixels to percentages.
    at: (X, Y) => (h ? [(Y - y0) / kx, 100 - (X - x0) / ky] : [(X - x0) / kx, (Y - y0) / ky]),
    by: (dX, dY) => (h ? [dY / kx, -dX / ky] : [dX / kx, dY / ky]),
  };
}

// The stage of a deck drawn to scale: s pixels per metre, with frame 0 on the centreline at (ox, oy).
// m is the frame of the plan in metres (lib/geo.js); `matrix` places the line-work, held in metres.
export function deckStage(m, s, o, ox, oy) {
  const K = 266 / (m.fwd - m.aft), kx = (2 * s) / m.E, ky = (2.8 * s) / K, h = o === 'h';
  const st = h ? stageOf('h', ox + s * (m.fwd - 272 / K), oy - (100 * s) / m.E, kx, ky) : stageOf('v', ox - (100 * s) / m.E, oy - s * m.fwd - (8 * s) / K, kx, ky);
  return { ...st, s, ox, oy, xy: (x, y) => (h ? [ox + x * s, oy + y * s] : [ox + y * s, oy - x * s]), matrix: h ? `translate(${ox} ${oy}) scale(${s})` : `matrix(0 ${-s} ${s} 0 ${ox} ${oy})` };
}

// A zone moved by (dx, dy) percent, kept on the plan.
export function moveZone(z, dx, dy) {
  return { x: r1(Math.max(0, Math.min(100 - z.w, z.x + dx))), y: r1(Math.max(0, Math.min(100 - z.h, z.y + dy))) };
}
// A zone resized by one of its corners, dragged by (dX, dY) pixels. corner: 'nw', 'ne', 'sw' or 'se'.
export function sizeZone(st, z, corner, dX, dY) {
  const b = st.box(z), min = 10;
  let l = b.l, t = b.t, r = b.l + b.w, d = b.t + b.h;
  if (corner[1] === 'w') l = Math.min(l + dX, r - min); else r = Math.max(r + dX, l + min);
  if (corner[0] === 'n') t = Math.min(t + dY, d - min); else d = Math.max(d + dY, t + min);
  const u = st.unbox({ l, t, w: r - l, h: d - t });
  const x = Math.max(0, u.x), y = Math.max(0, u.y);
  return { x: r1(x), y: r1(y), w: r1(Math.max(MIN, Math.min(100, u.x + u.w) - x)), h: r1(Math.max(MIN, Math.min(100, u.y + u.h) - y)) };
}
