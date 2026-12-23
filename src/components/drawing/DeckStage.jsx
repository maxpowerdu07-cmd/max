// One deck plan with its work zones: the drawing, the fills of the zones under the line-work, and over them
// one button per zone, with its plate. The coordination, or a company on its own zones, moves a zone by
// dragging it or with the arrow keys and sizes it by its corners. With a hazard in hand (`tool`), a click
// places a new zone.
import React, { useId, useMemo, useRef, useState } from 'react';
import { useApp } from '../../lib/ctx.js';
import { HAZARDS, ISSUES, zoneTitle } from '../../lib/model.js';
import { localeOf, pick } from '../../lib/i18n.js';
import { PLATE_H, plateOf, plateTone, plateWidth } from '../../lib/plate.js';
import { zoneMetres } from '../../lib/geo.js';
import { ZonePlate } from '../ui.jsx';
import { deckOf, frameOf, insideShell } from './frame.js';
import { beside, between } from './layout.js';
import { DeckBody, DeckLines, DeckNames, HazardArea, ScaffoldPlan, layNames } from './Ship.jsx';
import { deckStage, moveZone, sizeZone, stageOf } from './stage.js';

const CORNERS = ['nw', 'ne', 'sw', 'se'];

// Where each plate goes: on its zone when it fits, along it when the zone is narrow, else beside it, off the
// names of the rooms where it can.
function layPlates(list, W, H, sizes, names) {
  const px = (q) => ({ x: q.l, y: q.t, w: q.w, h: q.h }), full = list.map(({ b }) => px(b)), boxes = list.map(({ v }) => px(v)), out = [];
  list.forEach((it, i) => {
    const b = boxes[i], text = it.plate, opt = { tone: plateTone(it.zi), count: it.zi ? it.zi.occupants.length : 0 };
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    for (const size of sizes) {
      const w = plateWidth(text, size, opt), h = size * PLATE_H;
      if (b.w >= w + 8 && b.h >= h * 0.62) { out[i] = { size, w, h, x: cx - w / 2, y: cy - h / 2 }; return; }
      if (b.h >= w + 8 && b.w >= h * 0.62) {
        // Along a narrow zone: its middle, or the end that no other zone shares.
        const free = (y) => boxes.every((q, k) => k === i || cx + h / 2 < q.x - 6 || cx - h / 2 > q.x + q.w + 6 || y + w < q.y - 6 || y > q.y + q.h + 6);
        const y = [cy - w / 2, b.y + b.h - w - 4, b.y + 4].find(free);
        if (y !== undefined) { out[i] = { size, w, h, x: cx - h / 2, y, v: true }; return; }
      }
    }
  });
  const taken = full.concat(out.filter(Boolean).map((p) => (p.v ? { x: p.x, y: p.y, w: p.h, h: p.w } : p)));
  list.forEach((it, i) => {
    if (out[i]) return;
    const size = sizes[0], w = plateWidth(it.plate, size, { tone: plateTone(it.zi), count: it.zi ? it.zi.occupants.length : 0 }), h = size * PLATE_H;
    const p = beside(full[i], w, h, W, H, taken.filter((q) => q !== full[i]), boxes[i], names);
    out[i] = { size, w, h, ...p }; taken.push({ x: p.x, y: p.y, w, h });
  });
  return out;
}

export default function DeckStage({ deck, o, W, H, s, ox, oy, tool, onPlaced, colorOf }) {
  const { ship, a, lang, tx, zoneId, setDeckId, focusZone, can, actions } = useApp();
  const uid = useId().replace(/:/g, '');
  const fr = frameOf(ship), d = deckOf(ship, deck), img = o === 'img';
  const st = useMemo(() => (img ? stageOf('img', 0, 0, W / 100, H / 100) : deckStage(fr.m, s, o, ox, oy)), [img, W, H, fr, s, o, ox, oy]);
  const root = useRef(null), drag = useRef(null), moved = useRef(false);
  const [preview, setPreview] = useState(null);

  const list = deck.zones.map((z) => {
    const p = preview && preview.id === z.id ? { ...z, ...preview.at } : z;
    const b = st.box(p); let v = b;
    if (!img) { const f = insideShell(d, zoneMetres(fr.m, p)), [xa, ya] = st.xy(f.x0, f.y0), [xb, yb] = st.xy(f.x1, f.y1); v = { l: Math.min(xa, xb), t: Math.min(ya, yb), w: Math.abs(xb - xa), h: Math.abs(yb - ya) }; }
    return { z, p, zi: a.info.get(z.id), b, v, plate: plateOf(z, deck), color: colorOf(z) };
  });
  const cover = useMemo(() => deck.zones.filter((z) => z.status !== 'done').map((z) => st.box(z)), [deck.zones, st]);
  const names = useMemo(() => (img ? [] : layNames(d, st, lang, cover)), [img, d, st, lang, cover]);
  const plates = layPlates(list, W, H, o === 'v' ? [12, 11] : [13, 11.5, 10.5], names.map((n) => ({ x: n.x - n.hw, y: n.y - n.hh, w: 2 * n.hw, h: 2 * n.hh })));
  // The plates as text: the names are laid out again only when a plate has moved.
  const taken = plates.map((p) => [p.x, p.y, p.v ? p.h : p.w, p.v ? p.w : p.h].map(Math.round).join(' ')).join(';');
  // Two works that must not run side by side: the distance between them, dimensioned in crimson.
  const clashes = a.conflicts.filter((c) => c.deck.id === deck.id).map((c) => {
    const p = list.find((l) => l.z.id === c.z1.id), q = list.find((l) => l.z.id === c.z2.id); if (!p || !q) return null;
    const [f, t] = between(p.b, q.b), gap = img ? null : Math.hypot(t[0] - f[0], t[1] - f[1]) / s;
    const text = tx('Conflit', 'Conflict') + (gap ? ' ' + gap.toLocaleString(localeOf(lang), { maximumFractionDigits: 1 }) + ' m' : '');
    // The dimension stands on its line, or just beside it when a plate is there.
    const hw = text.length * 3.1 + 7, x = (f[0] + t[0]) / 2, y = (f[1] + t[1]) / 2, off = [[0, 0], [hw, 0], [0, 15], [0, -15], [-hw, 0], [hw, 15], [hw, -15]];
    const at = off.find(([dx, dy]) => !plates.some((p) => { const [w, h] = p.v ? [p.h, p.w] : [p.w, p.h]; return x + dx + hw > p.x && x + dx - hw < p.x + w && y + dy + 9 > p.y && y + dy - 9 < p.y + h; })) || off[0];
    return { id: c.z1.id + c.z2.id, f, t, x: x + at[0], y: y + at[1], text };
  }).filter(Boolean);

  // A zone is cut by the shell, except the scaffolding and other work standing outside it.
  const cut = (f) => !d.exterior || Math.max(-f.y0, f.y1) <= d.hb + 0.1;
  function onStage(e) {
    if (moved.current) { moved.current = false; return; }
    if (!tool || !can('zone.add')) { setDeckId(deck.id); return; }
    const r = root.current.getBoundingClientRect(), [x, y] = st.at(e.clientX - r.left, e.clientY - r.top);
    actions.addZone(deck.id, tool, x, y);
    onPlaced();
  }
  function start(e, z, corner) {
    if (!can('zone.update', z) || (e.pointerType === 'touch' && zoneId !== z.id) || e.button > 0) return;
    e.stopPropagation();
    if (corner) e.preventDefault();
    drag.current = { id: z.id, corner, x0: e.clientX, y0: e.clientY, z: { x: z.x, y: z.y, w: z.w, h: z.h }, at: null };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* the pointer is already gone */ }
  }
  function move(e) {
    const g = drag.current; if (!g) return;
    const dX = e.clientX - g.x0, dY = e.clientY - g.y0;
    if (!g.at && Math.abs(dX) < 4 && Math.abs(dY) < 4) return;
    g.at = g.corner ? sizeZone(st, g.z, g.corner, dX, dY) : moveZone(g.z, ...st.by(dX, dY));
    setPreview({ id: g.id, at: g.at });
  }
  function end() {
    const g = drag.current; drag.current = null;
    if (g && g.at) { actions.updateZone(g.id, g.at); moved.current = true; setTimeout(() => { moved.current = false; }, 80); }
    setPreview(null);
  }
  function onKey(e, z) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); focusZone(z.id); return; }
    if (!can('zone.update', z) || zoneId !== z.id) return;
    const q = e.shiftKey ? 5 : 1, dir = { ArrowLeft: [-q, 0], ArrowRight: [q, 0], ArrowUp: [0, -q], ArrowDown: [0, q] }[e.key];
    if (!dir) return;
    e.preventDefault();
    const [dx, dy] = st.o === 'h' ? [dir[1], -dir[0]] : dir;
    actions.updateZone(z.id, moveZone(z, dx, dy));
  }

  // Zones are filled in the drawing's own metres; on an imported picture, in pixels.
  const fills = list.map(({ p, z, b, color, plate }) => {
    if (img) return <HazardArea key={z.id} uid={uid} zone={z} color={color} s={1} x={b.l} y={b.t} w={b.w} h={b.h} />;
    const f = zoneMetres(fr.m, p);
    return d.exterior && z.type === 'height' && /^HULL/.test(plate)
      ? <ScaffoldPlan key={z.id} zone={z} f={f} s={s} color={color} />
      : <g key={z.id} clipPath={cut(f) ? `url(#${uid}-deck)` : undefined}><HazardArea uid={uid} zone={z} color={color} s={s} x={f.x0} y={f.y0} w={f.x1 - f.x0} h={f.y1 - f.y0} /></g>;
  });

  return (
    <div ref={root} className={'stage ' + o + (tool ? ' placing' : '')} style={{ width: W, height: H }} onClick={onStage}>
      {img && <img src={deck.planImage} alt={tx('Plan importé du pont ', 'Imported plan of ') + deck.name} />}
      <svg className="sh" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {img ? fills : (<>
          <defs><clipPath id={uid + '-deck'}><path d={d.art.out} /></clipPath></defs>
          <g transform={st.matrix}>
            <DeckBody art={d.art} />
            {fills}
            <DeckLines art={d.art} s={s} />
          </g>
          <DeckNames deck={d} st={st} lang={lang} names={names} cover={cover} taken={taken} />
        </>)}
        {clashes.map((c) => <path key={c.id} className="sh-clash" d={`M${c.f.map((v) => v.toFixed(1)).join(' ')}L${c.t.map((v) => v.toFixed(1)).join(' ')}`} />)}
        {plates.map((p, i) => (p.to ? <React.Fragment key={list[i].z.id}><path className="sh-leader" d={`M${p.from[0].toFixed(1)} ${p.from[1].toFixed(1)}L${p.to[0].toFixed(1)} ${p.to[1].toFixed(1)}`} /><circle className="sh-dot" cx={p.to[0]} cy={p.to[1]} r="2.6" /></React.Fragment> : null))}
      </svg>
      {clashes.map((c) => <span key={c.id} className="clash" style={{ left: c.x, top: c.y }} aria-hidden="true">{c.text}</span>)}
      {list.map(({ z, zi, b, plate }, i) => {
        const sel = zoneId === z.id, q = plates[i], is = zi && zi.issues.length ? ISSUES[zi.issues[0].code] : null, editable = can('zone.update', z);
        const label = plate + ', ' + zoneTitle(z, lang) + ', ' + pick(lang, HAZARDS[z.type].label.fr, HAZARDS[z.type].label.en) + (z.company ? ', ' + z.company : '') + (is ? ', ' + pick(lang, is.fr, is.en) : '');
        return (
          <div key={z.id} role="button" tabIndex={0} aria-pressed={sel} aria-label={label} title={zoneTitle(z, lang) + (z.company ? ', ' + z.company : '')} data-zone={z.id}
            className={'zone' + (sel ? ' sel' : '') + (editable ? ' editable' : '')} style={{ left: b.l, top: b.t, width: b.w, height: b.h }}
            onPointerDown={(e) => start(e, z)} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
            onClick={(e) => { e.stopPropagation(); if (moved.current) { moved.current = false; return; } focusZone(z.id); }} onKeyDown={(e) => onKey(e, z)}>
            <span className={'zone-plate' + (q.v ? ' v' : '')} style={{ left: q.x - b.l, top: q.y - b.t, fontSize: q.size }}><ZonePlate zone={z} deck={deck} zi={zi} people /></span>
            {sel && editable && CORNERS.map((c) => <span key={c} className={'zone-grip ' + c} aria-hidden="true" onPointerDown={(e) => start(e, z, c)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onClick={(e) => e.stopPropagation()} />)}
          </div>);
      })}
    </div>);
}
