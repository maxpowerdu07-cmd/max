// The opening: the ship is docked. She comes in over the gate lying on the sill, the gate swings up behind her,
// the water goes down and sets her on her blocks; then the drawing moves to its place in the overview, which is
// the same drawing. Two seconds, transforms and fades only, and any key or touch cuts it short.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { takeOpening } from '../lib/opening.js';
import { FLOOR, frameOf } from './drawing/frame.js';
import { DockFloor, ProfileBody, ProfileLines } from './drawing/Ship.jsx';
import { BrandMark, Plate } from './ui.jsx';

const AFLOAT = 1.5;     // metres the ship is lifted by the water before she sits on the blocks
const IN = 880, GATE = [600, 300], DRAIN = [840, 660], HOME = [1480, 460], HAND = 150; // [start, length] in ms
const STEPS = 24;
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

// The dock in section around the ship, in pixels: scale, origin, and the edges of the basin.
function lay(fr) {
  const W = window.innerWidth, H = window.innerHeight, phone = W < 900;
  const s = Math.min(((phone ? 0.88 : 0.78) * W) / (fr.x1 - fr.x0), (0.6 * H) / (fr.top - FLOOR));
  const ox = (W - s * (fr.x0 + fr.x1)) / 2, floor = Math.round(H * (phone ? 0.58 : 0.7)), oy = floor + FLOOR * s;
  const level = fr.wl + AFLOAT, cope = level + 1.9, sill = ox + (fr.x0 - 1.6) * s, head = ox + (fr.x1 + 1.6) * s;
  return { W, H, s, ox, oy, floor, sill, head, top: oy - level * s, cope: oy - cope * s, gate: 1.7 * s, phone };
}

function Docking({ ship, dayText, tab, onEnd }) {
  const root = useRef(null), fr = useMemo(() => frameOf(ship), [ship]), [L] = useState(() => lay(fr)), at = useRef(tab);
  at.current = tab;
  useEffect(() => {
    const el = root.current, part = (n) => el.querySelector('.op-' + n), list = [], { s, top, floor } = L;
    const run = (n, frames, delay, duration, easing = 'linear') => { const x = part(n).animate(frames, { delay, duration, easing, fill: 'both' }); list.push(x); return x; };
    const drop = floor - top, lift = AFLOAT * s, going = [], sinking = [];
    for (let i = 0; i <= STEPS; i++) { const d = drop * ease(i / STEPS); going.push({ transform: `translateY(${d}px)` }); sinking.push({ transform: `translateY(${Math.min(0, d - lift)}px)` }); }
    run('in', [{ transform: `translateX(${-(L.ox + fr.x0 * s) - (fr.x1 - fr.x0) * s * 0.6}px)` }, { transform: 'none' }], 0, IN, 'cubic-bezier(.22,.7,.2,1)');
    run('gate', [{ transform: 'rotate(-90deg)' }, { transform: 'none' }], GATE[0], GATE[1], 'cubic-bezier(.4,0,.3,1)');
    run('water', going, ...DRAIN);
    run('ship', sinking, ...DRAIN);
    let over = false;
    const end = () => { if (!over) { over = true; onEnd(); } };
    const leave = (ms) => { el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, fill: 'forwards' }).onfinish = end; };
    // The place of the same drawing in the overview, when it is on screen.
    const home = setTimeout(() => {
      const svg = at.current === 'overview' && document.querySelector('.main svg[data-ship]'), r = svg && svg.getBoundingClientRect();
      if (!r || !r.width) { leave(240); return; }
      const [s1, ox1, oy1] = svg.dataset.ship.split(' ').map(Number), k = s1 / s;
      ['ground', 'gatebox', 'sea', 'pool', 'name'].forEach((n) => run(n, [{ opacity: 1 }, { opacity: 0 }], 0, 200));
      run('paper', [{ opacity: 1 }, { opacity: 0 }], 170, HOME[1] - 170);
      run('draw', [{ transform: 'none' }, { transform: `translate(${r.left + ox1 - k * L.ox}px, ${r.top + oy1 - k * L.oy}px) scale(${k})` }], 0, HOME[1], 'cubic-bezier(.6,0,.15,1)').onfinish = () => leave(HAND);
    }, HOME[0]);
    const cut = () => { clearTimeout(home); leave(120); };
    window.addEventListener('pointerdown', cut, { once: true }); window.addEventListener('keydown', cut, { once: true });
    return () => { over = true; clearTimeout(home); list.forEach((x) => x.cancel()); window.removeEventListener('pointerdown', cut); window.removeEventListener('keydown', cut); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { W, H, s, ox, oy, floor, sill, head, top, cope, gate } = L, step = (floor - cope) / 3, tread = 1.5 * s;
  const wall = `M${-W} ${floor}H${head}V${floor - step}h${tread}v${-step}h${tread}V${cope}H${2 * W}V${2 * H}H${-W}Z`, high = floor - cope + 0.7 * s;
  return (
    <div className="op" ref={root} aria-hidden="true">
      <div className="op-paper" />
      <div className="op-draw">
        <div className="op-in"><div className="op-ship">
          <svg className="sh" width={W} height={H}><g transform={`translate(${ox} ${oy}) scale(${s})`}><ProfileBody fr={fr} /><ProfileLines fr={fr} s={s} /></g></svg>
        </div></div>
        <svg className="op-blocks sh" width={W} height={H}><g transform={`translate(${ox} ${oy}) scale(${s})`}><DockFloor fr={fr} s={s} /></g></svg>
        <div className="op-gatebox" style={{ left: sill - gate, top: floor - high, width: gate, height: high }}><div className="op-gate" /></div>
        <div className="op-sea" style={{ top, height: floor - top, width: W + sill, left: -W }} />
        <div className="op-pool" style={{ top, height: floor - top, left: sill, width: head + 2 * tread - sill }}><div className="op-water" /></div>
        <svg className="op-ground sh" width={W} height={H}><path d={wall} /></svg>
      </div>
      <div className="op-name" style={{ top: floor, left: Math.max(sill, 20), right: Math.max(W - head, 20) }}>
        <span className="op-brand"><BrandMark size={L.phone ? 28 : 36} /><b>DryDock Safety</b></span>
        <span className="op-vessel"><Plate text={ship.name} /><span>{dayText}</span></span>
      </div>
    </div>);
}

export default function Opening(props) {
  const [on, setOn] = useState(takeOpening);
  return on ? <Docking {...props} onEnd={() => setOn(false)} /> : null;
}
