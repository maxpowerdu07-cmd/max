// Line-work of a vessel in profile, bow to the right, as on its general arrangement: the shell in a heavy
// line, decks and bulkheads thin, deck houses and windows as line-work, crane, mast and thrusters drawn,
// not pictured. X(x) and Z(z) map metres (forward of the aft perpendicular, above the base line) to
// pixels; s is pixels per metre, which decides how much detail is legible. Used by the overview profile
// (ShipProfile) and by the key profile over a deck plan (DeckSchematic).
import React from 'react';
import { BLOCKS, CRANE, DECKS, MAST, MOON_POOL, STEM, STERN, THRUSTERS } from '../../lib/rov1679.js';

export const FRAME = 0.6; // frame spacing of ROV 1679, metres
export const HULL = [[-8.1, 10.2], [40, 10.2], [40, 15.1], ...STEM, ...STERN];
const DECK_LINES = [[2.75, -7.1, 76.6], [6.1, -8.1, 77.2], [9.1, -8.1, 75], [12.1, 40, 77.6]];
// Watertight bulkheads: compartment ends shared by the tank top and tween deck plans (frame, top in m).
const BULKHEADS = [[-5.5, 9.1], [11.6, 6.1], [35, 9.1], [56.1, 9.1], [67.4, 9.1], [95, 6.1], [110, 6.1], [119.6, 9.1]];
// Height of the bottom shell at x: flat keel, raised stern over the azimuth thrusters.
export function bottomAt(x) {
  if (x >= 6.3) return 0;
  const p = STERN; for (let i = 1; i < p.length; i++) if (x >= p[i][0]) { const [a, za] = p[i - 1], [b, zb] = p[i]; return za + (zb - za) * (x - a) / (b - a); }
  return p[p.length - 1][1];
}
// One window per cabin or living space that reaches the starboard shell (the side this profile shows):
// side scuttles in the hull, windows in the deck houses.
const LIVING = /office|galley|hospital|online|captain|engineer/i;
export const WINDOWS = ['main', 'acc01', 'acc02', 'acc03'].flatMap((k) => DECKS[k].rooms
  .filter((r) => !r.poly && r.y1 >= 5 && (r.k === 'cabin' || LIVING.test(r.en)))
  .map((r) => ({ x: (r.x0 + r.x1) / 2, z: DECKS[k].z0 + 1.5, scuttle: k === 'main' || k === 'acc01' })));

const span = (key) => { const xs = BLOCKS.find((b) => b.key === key).pts.map((p) => p[0]); return [Math.min(...xs), Math.max(...xs)]; };

export function GaLines({ X, Z, s, plot }) {
  const pt = ([x, z]) => X(x).toFixed(1) + ' ' + Z(z).toFixed(1);
  const poly = (pts, close = true) => 'M' + pts.map(pt).join('L') + (close ? 'Z' : '');
  const seg = (a, b) => 'M' + pt(a) + 'L' + pt(b);
  const pen = plot ? { pathLength: 1 } : null;
  const t = (ms) => (plot ? { style: { '--t': ms + 'ms' } } : null);
  const fine = s >= 5;

  const [o0, o1] = span('ops'), [h0, h1] = span('house02'), [k0, k1] = span('house03'), [w0, w1] = span('wheelhouse');
  const house = poly([[h0, 15.1], [h1, 15.1], [h1 - 3.4, 18.45], [h0, 18.45]]);
  const house3 = poly([[k0, 18.45], [k1, 18.45], [k1 - 1.7, 21.4], [k0, 21.4]]);
  const wheel = poly([[w0, 21.4], [w1, 21.4], [w1 + 0.8, 23.9], [w1 + 0.2, 24.8], [w0, 24.8]]);
  const ops = poly([[o0, 15.1], [o1, 15.1], [o1, 20.1], [o0, 20.1]]);
  const tower = poly([[30.6, 9.1], [40, 9.1], [40, 15.1], [30.6, 15.1]]) + seg([30.6, 9.1], [35.3, 15.1]) + seg([40, 9.1], [35.3, 15.1]) + seg([30.6, 12.1], [40, 12.1]);
  const decks = DECK_LINES.map(([z, a, b]) => seg([a, z], [b, z])).join('') + seg([o0, 18.45], [o1, 18.45]);
  const bulk = BULKHEADS.map(([f, top]) => seg([f * FRAME, bottomAt(f * FRAME) + 0.05], [f * FRAME, top])).join('');
  const moon = seg([MOON_POOL.x0, 0], [MOON_POOL.x0, 9.1]) + seg([MOON_POOL.x1, 0], [MOON_POOL.x1, 9.1]);
  // Crane: pedestal, house, box boom stowed aft and jib, with the hoist rope and its block.
  const bw = (a, b, h) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = -dz / l * h, nz = dx / l * h; return poly([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]]); };
  const crane = poly([[CRANE.x - 0.9, 9.1], [CRANE.x + 0.9, 9.1], [CRANE.x + 0.9, CRANE.pedestalTop], [CRANE.x - 0.9, CRANE.pedestalTop]])
    + poly([[CRANE.x - 2.2, CRANE.pedestalTop], [CRANE.x + 2.3, CRANE.pedestalTop], [CRANE.x + 2.3, CRANE.houseTop - 0.6], [CRANE.x + 1.6, CRANE.houseTop], [CRANE.x - 2.2, CRANE.houseTop]])
    + bw(CRANE.boom[0], CRANE.boom[1], 0.42) + bw(CRANE.jib[0], CRANE.jib[1], 0.28);
  const tip = CRANE.jib[1], hook = seg(tip, [tip[0], 12.9]) + poly([[tip[0] - 0.35, 12.9], [tip[0] + 0.35, 12.9], [tip[0] + 0.35, 12.2], [tip[0] - 0.35, 12.2]]);
  // Mast with its yards, the exhaust frame on the wheelhouse roof, the A-frame and radar dome on the tower.
  const mast = seg([MAST.x, MAST.z0], [MAST.x, MAST.z1]) + seg([MAST.x - 1.6, 29], [MAST.x + 1.6, 29]) + seg([MAST.x - 1.3, 27.4], [MAST.x + 1.3, 27.4]) + seg([MAST.x - 1.1, 30.4], [MAST.x + 1.1, 30.4])
    + seg([44.6, 24.8], [43.2, 29.2]) + seg([46.4, 24.8], [45.2, 29.2]) + seg([43.2, 29.2], [45.2, 29.2]) + 'M' + pt([31.4, 20.1]) + 'L' + pt([32.6, 22.2]) + 'L' + pt([39.4, 20.1]);
  const az = THRUSTERS.azimuth[0], rt = THRUSTERS.retractable;
  const thr = seg([az[0], az[2] + 0.8], [az[0], 2.6]) + seg([rt[0], rt[2] + 0.6], [rt[0], 0]);

  const panes = [];
  if (fine) for (let x = w0 + 1.6; x < w1 - 0.2; x += 1.25) panes.push('M' + pt([x, 23.0]) + 'V' + Z(24.2).toFixed(1));
  const win = fine ? WINDOWS.map((w, i) => (w.scuttle
    ? <circle key={i} cx={X(w.x)} cy={Z(w.z)} r={Math.max(1.4, 0.28 * s)} />
    : <rect key={i} x={X(w.x - 0.5)} y={Z(w.z + 0.4)} width={s} height={0.75 * s} />)) : null;

  return (
    <g className="ga">
      <path className="ga-fill pl-fill" d={poly(HULL) + house + house3 + wheel + ops} {...t(420)} />
      <g className="ga-thin pl-fade" {...t(560)}>
        <path d={bulk + moon} />
        {fine && <path d={hook} />}
      </g>
      <path className="ga-deck pl-pen" d={decks} {...pen} {...t(380)} />
      <g className="ga-sup pl-pen" {...t(520)}>
        <path d={house + house3 + ops} {...pen} />
        <path d={wheel} {...pen} />
        <path d={tower} {...pen} />
        <path d={crane} {...pen} />
      </g>
      <g className="ga-thin pl-fade" {...t(700)}>
        <path d={mast + thr} />
        <path d={panes.join('') + poly([[w0 + 0.6, 23.0], [w1 + 0.45, 23.0], [w1 + 0.62, 24.2], [w0 + 0.6, 24.2]])} />
        <circle cx={X(34.3)} cy={Z(23.2)} r={0.8 * s} />
        <ellipse cx={X(az[0])} cy={Z(az[2])} rx={1.4 * s} ry={1.0 * s} />
        <ellipse cx={X(rt[0])} cy={Z(rt[2])} rx={1.2 * s} ry={0.8 * s} />
        {THRUSTERS.tunnels.map(([x, z]) => <circle key={x} cx={X(x)} cy={Z(z)} r={1.0 * s} />)}
        <g className="ga-win">{win}</g>
      </g>
      <path className="ga-hull pl-pen" d={poly(HULL)} {...pen} {...t(0)} />
    </g>);
}
