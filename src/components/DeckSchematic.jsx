import React, { useId } from 'react';
import { HULL_PATH, roomsOf } from '../lib/hull.js';
import { deckPolygon, fitLabel, geoDeck, planPath, planRect, roomBounds, toPlan, waterlinePolygon } from '../lib/geo.js';
import { halfBreadth, waterline } from '../lib/rov1679.js';
import { pick } from '../lib/i18n.js';

// Schematic deck: hull outline and compartments, bow at the top.
export default function DeckSchematic({ deck, lang }) {
  const g = geoDeck(deck);
  if (g) return <GeoDeck g={g} lang={lang} />;
  const rooms = roomsOf(deck);
  return (
    <svg className="schem" viewBox="0 0 200 280" aria-hidden="true">
      <path className="hull" d={HULL_PATH} />
      {rooms.map((r, i) => {
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        return (
          <g key={i}>
            <rect className="room" x={r.x} y={r.y} width={r.w} height={r.h} rx="1.4" />
            <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle" transform={r.v ? `rotate(-90 ${cx} ${cy})` : undefined}>{pick(lang, r.fr, r.en)}</text>
          </g>);
      })}
      <text className="end" x="100" y="21" textAnchor="middle">{pick(lang, 'PROUE', 'BOW')}</text>
      <text className="end" x="100" y="267" textAnchor="middle">{pick(lang, 'POUPE', 'STERN')}</text>
    </svg>
  );
}

// The part of a room that lies inside a shell deck, so its label sits where the room is drawn.
function visible(d, b) {
  const o = d.outline; if (!o.wl) return b;
  const wl = waterline(o.wl, 72), xa = Math.max(b.x0, o.from != null ? o.from : wl[0][0]), xb = Math.min(b.x1, wl[wl.length - 1][0]);
  const hbAt = (x) => (x < wl[0][0] ? wl[0][1] : halfBreadth(x, o.wl));
  if (xb - xa < 0.4) return null;
  let hb = Infinity; for (let i = 0; i <= 6; i++) hb = Math.min(hb, hbAt(xa + (xb - xa) * i / 6));
  const ya = Math.max(b.y0, -hb), yb = Math.min(b.y1, hb);
  return yb - ya < 0.4 ? null : { x0: xa, x1: xb, y0: ya, y1: yb };
}

// A deck read from the general arrangement: its outline, every room, frame numbers along the side.
function GeoDeck({ g, lang }) {
  const { m, key, d } = g;
  const clip = useId().replace(/:/g, '');
  const outline = planPath(m, deckPolygon(d));
  const ghost = key === 'main' || key === 'hull' ? null : planPath(m, waterlinePolygon(9.1));
  const shapes = [], labels = [];
  d.rooms.forEach((r, i) => {
    const k = r.k || 'room', name = pick(lang, r.fr, r.en);
    if (r.flat) { shapes.push(<path key={i} className="flat" d={planPath(m, waterlinePolygon(0))}><title>{name}</title></path>); return; }
    if (r.poly) shapes.push(<path key={i} className={'room ' + k} d={planPath(m, r.poly)}><title>{name}</title></path>);
    else {
      const p = planRect(m, r.x0, r.x1, r.y0, r.y1);
      shapes.push(
        <g key={i}>
          <rect className={'room ' + k} x={p.x} y={p.y} width={p.w} height={p.h}><title>{name}</title></rect>
          {(k === 'tank' || k === 'hatch') && <path className="tx" d={`M ${p.x} ${p.y} L ${p.x + p.w} ${p.y + p.h} M ${p.x + p.w} ${p.y} L ${p.x} ${p.y + p.h}`} />}
          {k === 'stair' && <path className="tx" d={[0.2, 0.4, 0.6, 0.8].map((t) => `M ${p.x} ${p.y + p.h * t} H ${p.x + p.w}`).join(' ')} />}
        </g>);
    }
    const b = visible(d, roomBounds(r)); if (!b) return;
    const p = planRect(m, b.x0, b.x1, b.y0, b.y1);
    let text = name, f = fitLabel(text, p.w, p.h);
    if (!f && r.sn) { text = r.sn; f = fitLabel(text, p.w, p.h); }
    if (!f) return;
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    labels.push(<text key={'t' + i} className={'lbl ' + k} x={cx} y={cy} textAnchor="middle" dominantBaseline="central" style={{ fontSize: f.size.toFixed(2) + 'px' }} transform={f.v ? `rotate(-90 ${cx} ${cy})` : undefined}>{text}</text>);
  });
  const ticks = [];
  for (let fr = -10; fr <= 130; fr += 10) {
    const y = toPlan(m, fr * 0.6, 0)[1]; if (y < 10 || y > 272) continue;
    ticks.push(<g key={fr}><path className="tick" d={`M 157 ${y} H 161`} /><text className="frame" x="163" y={y} dominantBaseline="central">{fr}</text></g>);
  }
  const zs = (v) => v.toFixed(2).replace('.', pick(lang, ',', '.'));
  return (
    <svg className="schem geo" viewBox="0 0 200 280" aria-hidden="true">
      <defs><clipPath id={clip}><path d={outline} /></clipPath></defs>
      {ghost && <path className="ghost" d={ghost} />}
      <path className="hull" d={outline} />
      <g clipPath={`url(#${clip})`}>{shapes}</g>
      {labels}
      {ticks}
      <text className="frame" x="163" y="276">{pick(lang, 'couple', 'frame')}</text>
      <text className="end" x="6" y="13">{pick(lang, 'PROUE', 'BOW')}</text>
      <text className="end" x="6" y="273">{pick(lang, 'POUPE', 'STERN')}</text>
      <text className="cap" x="6" y="21">{d.exterior ? pick(lang, 'Fond et bordé', 'Bottom and sides') : '+' + zs(d.z0) + ' m'}</text>
    </svg>
  );
}
