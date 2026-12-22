// The ship on her keel blocks, across the bottom of a screen that has nothing to show yet: the sign-in
// screens. The dock floor runs from side to side.
import React, { useId } from 'react';
import { frameOf, FLOOR } from './frame.js';
import { useBox } from './kit.jsx';
import { Profile } from './Ship.jsx';

const NONE = [];

export default function DockedShip({ className }) {
  const uid = useId().replace(/:/g, ''), [ref, box] = useBox(), fr = frameOf({ model: 'rov1679' });
  const s = box.w ? Math.min((box.w * 0.94) / (fr.x1 - fr.x0), (box.h * 0.9) / (fr.top - FLOOR)) : 0;
  const ox = (box.w - s * (fr.x0 + fr.x1)) / 2, floor = box.h - Math.max(14, box.h * 0.12), oy = floor + FLOOR * s;
  return (
    <div ref={ref} className={className} aria-hidden="true">
      {s > 0 && <svg className="sh" width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`}><Profile uid={uid} fr={fr} s={s} ox={ox} oy={oy} zones={NONE} /></svg>}
    </div>);
}
