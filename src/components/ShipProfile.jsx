import React, { useId, useLayoutEffect, useState } from 'react';
import { zoneSpan } from '../lib/hull.js';
import { HAZARDS, ISSUES, STATUS, zoneTitle } from '../lib/model.js';
import { geoDeck, geoOf, zoneMetres } from '../lib/geo.js';
import { MAIN } from '../lib/rov1679.js';
import { fmtDate, pick } from '../lib/i18n.js';
import { PLOT_MS, takePlot } from '../lib/plot.js';
import { FRAME, GaLines, bottomAt } from './drawing/ga.jsx';
import { HatchDefs, SignMark, TB_ROW, TitleBlock, caps, hatchUrl, tbWidth, textW, useBox } from './drawing/kit.jsx';

const describeZone = (z, deck, zi, lang) => {
  const h = HAZARDS[z.type], s = STATUS[z.status];
  const parts = [zoneTitle(z, lang), deck.name, pick(lang, h.label.fr, h.label.en), pick(lang, s.fr, s.en)];
  if (zi && zi.issues.length) parts.push(zi.issues.map((i) => pick(lang, ISSUES[i.code].fr, ISSUES[i.code].en)).join(', '));
  return parts.join(' — ');
};

// Stack zones that overlap along the ship into rows: sets r on each item, returns the row count.
function rows(items) {
  const ends = [];
  items.sort((p, q) => p.x - q.x || q.w - p.w).forEach((it) => { let r = ends.findIndex((end) => end <= it.x - 2); if (r < 0) { r = ends.length; ends.push(0); } ends[r] = it.x + it.w; it.r = r; });
  return Math.max(1, ends.length);
}
const short = (t, n = 28) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
const flagOf = (zi) => (zi && (zi.state === 'blocked' || zi.state === 'attention') ? zi.state : null);

// The ship in profile on a drawing sheet, bow to the right, standing on its keel blocks in the dock.
// Each zone is drawn where it sits along the hull, in the band of its deck, hatched for its hazard;
// zones that overlap along the length (port and starboard) share the band in rows. The drawing is plotted
// once per session (lib/plot.js) and laid out in screen pixels, so its lettering keeps one size.
export default function ShipProfile(props) {
  const [ref, box] = useBox();
  const [plot, setPlot] = useState(false);
  // No cleanup on purpose: the plot is taken once per session, so a remount (StrictMode) must still end it.
  useLayoutEffect(() => {
    if (!takePlot()) return;
    setPlot(true);
    setTimeout(() => setPlot(false), PLOT_MS + 120);
  }, []);
  const m = geoOf(props.ship);
  return (
    <div ref={ref} className="dwg-box">
      {box.w > 0 && (m ? <GeoProfile {...props} m={m} W={box.w} plot={plot} /> : <PlainProfile {...props} W={box.w} plot={plot} />)}
    </div>);
}

// Title block rows of a sheet: vessel, view; date, day in dock, zones.
function sheetRows(ship, a, lang, view, extra) {
  const tx = (fr, en) => pick(lang, fr, en);
  const S = a.schedule, n = a.rows.length;
  const day = S.started ? caps(tx('jour ', 'day ').trim(), lang) + ' ' + S.dayNo + '/' + S.calDays : caps(tx('entrée en cale le ', 'docking on ').trim(), lang) + ' ' + fmtDate(S.dockIn, lang, { day: '2-digit', month: '2-digit' });
  return [
    [{ t: caps(ship.name, lang), big: true }, { t: view }],
    [{ t: fmtDate(a.now, lang, { day: '2-digit', month: '2-digit', year: 'numeric' }) }, { t: day }, { t: n + ' ' + caps(tx(n > 1 ? 'zones' : 'zone', n > 1 ? 'zones' : 'zone'), lang) }, ...(extra || [])],
  ];
}

// Zone marks with their hatching, outline, state mark and hit area; callout labels on a paper box with a
// leader, for zones that need attention and for the one under the pointer or the keyboard.
function Zones({ marks, a, lang, onOpen, hid, fine, callTop, callBot, split, W }) {
  const [hot, setHot] = useState(null);
  const calls = [];
  marks.forEach((mk) => { const zi = a.info.get(mk.z.id); if ((fine && flagOf(zi)) || hot === mk.z.id) calls.push({ mk, zi }); });
  // Place callouts in two lanes above the ship, in the order of the zones along it; zones low in the hull
  // get theirs in two lanes under the dock floor when there is room, so leaders stay short.
  const sets = { top: [[], []], bot: [[], []] }, LH = 17, placed = [];
  calls.sort((p, q) => (p.mk.x + p.mk.w / 2) - (q.mk.x + q.mk.w / 2)).forEach(({ mk, zi }) => {
    const flag = flagOf(zi), text = short(zoneTitle(mk.z, lang)), bw = textW(text, 10.5) + (flag ? 26 : 12), ax = mk.x + mk.w / 2;
    const low = callBot != null && mk.y + mk.h / 2 > split, lanes = low ? sets.bot : sets.top;
    let best = null;
    lanes.forEach((ln, li) => {
      let x = Math.max(6, Math.min(W - 6 - bw, ax - bw / 2));
      ln.forEach((b) => { if (x < b.x + b.w + 6 && x + bw > b.x - 6) x = b.x + b.w + 6; });
      if (x + bw > W - 6) return;
      const cost = Math.abs(x + bw / 2 - ax) + li * 40;
      if (!best || cost < best.cost) best = { li, x, cost };
    });
    if (!best) best = { li: 0, x: Math.max(6, Math.min(W - 6 - bw, ax - bw / 2)) };
    const b = { x: best.x, w: bw, y: (low ? callBot : callTop) + best.li * (LH + 5) }; lanes[best.li].push(b);
    placed.push({ mk, flag, text, low, ...b, ax, ay: low ? mk.y + mk.h - Math.min(mk.h / 2, 3) : mk.y + Math.min(mk.h / 2, 3) });
  });
  const on = (id) => ({ onMouseEnter: () => setHot(id), onMouseLeave: () => setHot((h) => (h === id ? null : h)), onFocus: () => setHot(id), onBlur: () => setHot((h) => (h === id ? null : h)) });
  const ms = fine ? 11 : 9;
  return (
    <>
      <g className="pl-zones">
        {marks.map((mk) => {
          const zi = a.info.get(mk.z.id), flag = flagOf(zi), label = describeZone(mk.z, mk.deck, zi, lang);
          const hw = Math.max(mk.w, fine ? 22 : 30), hh = Math.max(mk.h, fine ? 16 : 30);
          return (
            <g key={mk.z.id} className={'dz hz-' + mk.z.type + ' ' + mk.z.status + (mk.out ? ' side' : '') + (flag === 'blocked' ? ' blocked' : '')} role="button" tabIndex={0} aria-label={label}
              onClick={() => onOpen(mk.z.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(mk.z.id); } }} {...on(mk.z.id)}>
              <title>{label}</title>
              <rect className="dz-bg" x={mk.x} y={mk.y} width={mk.w} height={mk.h} />
              <rect className="dz-fill" x={mk.x} y={mk.y} width={mk.w} height={mk.h} fill={hatchUrl(hid, mk.z.type)} />
              <rect className="dz-line" x={mk.x} y={mk.y} width={mk.w} height={mk.h} />
              {flag && <SignMark kind={flag === 'blocked' ? 'stop' : 'warn'} x={mk.x + mk.w - (mk.w > ms + 4 ? ms / 2 + 2 : -ms / 2 - 2)} y={mk.y + (mk.h > ms + 4 ? ms / 2 + 2 : mk.h / 2)} s={ms} />}
              <rect className="dz-hit" x={mk.x + mk.w / 2 - hw / 2} y={mk.y + mk.h / 2 - hh / 2} width={hw} height={hh} />
            </g>);
        })}
      </g>
      <g className="callouts pl-zones" aria-hidden="true">
        {placed.map((c) => {
          const lx = Math.max(c.x + 6, Math.min(c.x + c.w - 6, c.ax));
          return (
            <g key={c.mk.z.id} className={'callout' + (hot === c.mk.z.id ? ' hot' : '')} onClick={() => onOpen(c.mk.z.id)} {...on(c.mk.z.id)}>
              <path className="leader" d={'M' + lx.toFixed(1) + ' ' + (c.low ? c.y : c.y + LH).toFixed(1) + 'L' + c.ax.toFixed(1) + ' ' + c.ay.toFixed(1)} />
              <circle className="leader-dot" cx={c.ax} cy={c.ay} r="1.8" />
              <rect className="callout-box" x={c.x} y={c.y} width={c.w} height={LH} />
              {c.flag && <SignMark kind={c.flag === 'blocked' ? 'stop' : 'warn'} x={c.x + 10} y={c.y + LH / 2} s={10} />}
              <text className="callout-t" x={c.x + (c.flag ? 20 : 6)} y={c.y + LH / 2 + 0.5} dominantBaseline="central">{c.text}</text>
            </g>);
        })}
      </g>
    </>);
}

// Dock floor with its section hatching, and the keel blocks (concrete with a timber cap) under the keel.
function Dock({ X, Z, x0, x1, keel, s, skip = [] }) {
  const yF = Z(-1.9), hatch = [];
  for (let x = X(x0) + 4; x < X(x1) - 2; x += 7) hatch.push('M' + x.toFixed(1) + ' ' + (yF + 1).toFixed(1) + 'l-5 5');
  const blocks = [];
  for (let x = keel[0]; x <= keel[1]; x += 3) if (!skip.some(([a, b]) => x > a && x < b)) blocks.push(x);
  const bw = Math.max(3, 1.2 * s);
  return (
    <g className="dock">
      <g className="pl-fade" style={{ '--t': '300ms' }}>
        {blocks.map((x) => <g key={x} className="kb"><rect x={X(x) - bw / 2} y={Z(0)} width={bw} height={yF - Z(0)} /><path d={'M' + (X(x) - bw / 2).toFixed(1) + ' ' + Z(-0.35).toFixed(1) + 'h' + bw.toFixed(1)} /></g>)}
        <path className="dock-hatch" d={hatch.join('')} />
      </g>
      <path className="dock-floor pl-pen" d={'M' + X(x0).toFixed(1) + ' ' + yF.toFixed(1) + 'H' + X(x1).toFixed(1)} pathLength={1} style={{ '--t': '0ms' }} />
    </g>);
}

// Frame scale under the drawing: numbers every 10 frames, ticks every 5 (every 20 and 10 when tight).
function FrameScale({ X, y, f0, f1, step = FRAME, unit, s }) {
  const wide = 10 * step * s >= 30, n = wide ? 10 : 20, ticks = [], nums = [];
  for (let f = Math.ceil(f0 / 5) * 5; f <= f1; f += 5) {
    const x = X(f * step), major = f % n === 0;
    ticks.push('M' + x.toFixed(1) + ' ' + y + 'v' + (f % 10 === 0 ? 6 : 3));
    if (major) nums.push(<text key={f} x={x} y={y + 15} textAnchor="middle">{f}</text>);
  }
  return (
    <g className="fscale pl-fade" style={{ '--t': '640ms' }}>
      <path className="fs-line" d={'M' + X(f0 * step).toFixed(1) + ' ' + y + 'H' + X(f1 * step).toFixed(1) + ticks.join('')} />
      <g className="fs-n">{nums}{unit && <text x={X(f1 * step) + 6} y={y + 15}>{unit}</text>}</g>
    </g>);
}

// A vessel drawn from its general arrangement: real silhouette, decks at their heights, frames.
function GeoProfile({ ship, a, lang, compact, onOpen, m, W, plot }) {
  const hid = useId().replace(/:/g, '');
  const xa = -13, xb = 84.5, s = (W - 16) / (xb - xa), fine = s >= 6 && !compact;
  const X = (x) => 8 + (x - xa) * s;
  const zTop = fine ? 33.2 : 31.6, top = 6;
  const Z = (z) => top + (zTop - z) * s;
  const yF = Z(-1.9), yS = yF + 12;
  const tb = sheetRows(ship, a, lang, caps(pick(lang, 'Profil', 'Profile'), lang));
  const tbw = Math.min(W - 12, Math.max(tbWidth(tb), 230));

  const marks = [];
  ship.decks.forEach((deck) => {
    const g = geoDeck(deck); if (!g) return;
    const items = deck.zones.map((z) => { const f = zoneMetres(m, z); return { z, deck, x: X(f.x0), w: Math.max(6, (f.x1 - f.x0) * s), out: g.d.exterior && Math.max(Math.abs(f.y0), Math.abs(f.y1)) > 8.05 }; });
    const groups = g.d.exterior ? [items.filter((i) => i.out), items.filter((i) => !i.out)] : [items];
    groups.forEach((list, gi) => {
      if (!list.length) return;
      const [z0, z1] = g.d.exterior ? (gi === 0 ? [0.4, 9.1] : [-0.7, 0.7]) : [g.d.z0 + 0.12, g.d.z1 - 0.12];
      const n = rows(list), y0 = Z(z1), bh = Z(z0) - y0, rh = (bh - 1.5 * (n - 1)) / n;
      list.forEach((it) => marks.push({ ...it, y: y0 + it.r * (rh + 1.5), h: rh }));
    });
  });
  marks.sort((p, q) => (q.out ? 1 : 0) - (p.out ? 1 : 0)); // scaffolding on the hull side first, works inside on top
  const lpp = MAIN.lpp, dash = (x) => 'M' + X(x).toFixed(1) + ' ' + (yF - 1).toFixed(1) + 'V' + Z(7).toFixed(1);
  // Room under the dock floor for the callouts of zones low in the hull that need attention.
  const split = Z(5.5), callBot = fine && marks.some((mk) => !mk.out && flagOf(a.info.get(mk.z.id)) && mk.y + mk.h / 2 > split) ? yF + 10 : null;
  const yS2 = callBot == null ? yS : yS + 2 * 22, yT2 = yS2 + 24, H2 = Math.ceil(yT2 + tb.length * TB_ROW + 6);

  return (
    <svg className={'dwg profile' + (plot ? ' plotting' : '')} width={W} height={H2} viewBox={`0 0 ${W} ${H2}`} role="group" aria-label={pick(lang, 'Profil du navire : zones de travaux par pont', 'Ship profile: work zones by deck')}>
      <HatchDefs id={hid} />
      <Dock X={X} Z={Z} x0={xa} x1={xb} keel={[7.5, 71.5]} s={s} skip={[[57.6, 61.8]]} />
      <GaLines X={X} Z={Z} s={s} plot={plot} />
      <g className="refs pl-fade" style={{ '--t': '640ms' }}>
        <path className="ref-line" d={'M' + X(xa + 0.6).toFixed(1) + ' ' + Z(0).toFixed(1) + 'H' + X(bottomAt(-8.1) > 0 ? 5.6 : 0).toFixed(1) + 'M' + X(73.4).toFixed(1) + ' ' + Z(0).toFixed(1) + 'H' + X(xb - 0.6).toFixed(1)} />
        <path className="ref-perp" d={dash(0) + dash(lpp)} />
        <text className="ref-t" x={X(xa + 0.6)} y={Z(0) - 4}>BL</text>
        <text className="ref-t" x={X(0) + 3} y={yF - 4}>AP</text>
        <text className="ref-t" x={X(lpp) + 3} y={yF - 4}>FP</text>
      </g>
      <FrameScale X={X} y={yS2} f0={-13} f1={135} s={s} />
      <Zones marks={marks} a={a} lang={lang} onOpen={onOpen} hid={hid} fine={fine} callTop={Z(32.9)} callBot={callBot} split={split} W={W} />
      <g className="pl-fade" style={{ '--t': '700ms' }}><TitleBlock x={W - 6 - tbw} y={yT2} w={tbw} rows={tb} /></g>
    </svg>);
}

// A vessel without a general arrangement: a plain hull of its length in the dock, its decks as bands
// (technical decks at the bottom), zones placed by where they sit along the deck plan.
function PlainProfile({ ship, a, lang, compact, onOpen, W, plot }) {
  const hid = useId().replace(/:/g, '');
  const L = (ship.dock && ship.dock.shipLength) || 100, B = (ship.dock && ship.dock.shipWidth) || 20, D = Math.max(6, Math.min(0.6 * B, 0.13 * L));
  const xa = -0.08 * L, xb = 1.1 * L, s = (W - 16) / (xb - xa), fine = s * L / 100 >= 6 && !compact;
  const X = (x) => 8 + (x - xa) * s;
  const zTop = D * 1.28 + (fine ? 3 : 0.5), top = 6;
  const Z = (z) => top + (zTop - z) * s;
  const yF = Z(-1.9), yS = yF + 12;
  const tb = sheetRows(ship, a, lang, caps(pick(lang, 'Profil', 'Profile'), lang));
  const tbw = Math.min(W - 12, Math.max(tbWidth(tb), 230)), yT = yS + 24, H = Math.ceil(yT + tb.length * TB_ROW + 6);
  const P = (pts) => 'M' + pts.map(([x, z]) => X(x).toFixed(1) + ' ' + Z(z).toFixed(1)).join('L');
  const C = (x1, z1, x, z) => 'Q' + X(x1).toFixed(1) + ' ' + Z(z1).toFixed(1) + ' ' + X(x).toFixed(1) + ' ' + Z(z).toFixed(1);
  // Transom, flat keel, raked stem with a forecastle sheer.
  const hull = P([[-0.03 * L, D * 1.1], [-0.03 * L, D * 0.45]]) + C(0.01 * L, 0.02 * D, 0.06 * L, 0) + 'L' + X(0.9 * L).toFixed(1) + ' ' + Z(0).toFixed(1)
    + C(1.0 * L, 0, 1.03 * L, D * 0.5) + 'L' + X(1.05 * L).toFixed(1) + ' ' + Z(D * 1.22).toFixed(1) + 'L' + X(0.82 * L).toFixed(1) + ' ' + Z(D * 1.22).toFixed(1) + 'L' + X(0.82 * L).toFixed(1) + ' ' + Z(D * 1.1).toFixed(1) + 'Z';
  const tech = ship.decks.filter((d) => d.layout === 'technical'), inner = ship.decks.filter((d) => d.layout !== 'technical');
  const lanes = [...inner].reverse().concat(tech), n = Math.max(1, lanes.length), lh = D / n;
  const marks = [], lines = [];
  lanes.forEach((deck, li) => {
    const z1 = D - li * lh, z0 = z1 - lh;
    if (li > 0) lines.push(P([[0.02 * L, z1], [0.97 * L, z1]]));
    const items = deck.zones.map((z) => { const [t0, t1] = zoneSpan(z); return { z, deck, x: X((1 - t1) * L), w: Math.max(6, (t1 - t0) * L * s) }; });
    const nr = rows(items), y0 = Z(z1 - 0.1 * lh), bh = Z(z0 + 0.1 * lh) - y0, rh = (bh - 1.5 * (nr - 1)) / nr;
    items.forEach((it) => marks.push({ ...it, y: y0 + it.r * (rh + 1.5), h: rh }));
  });
  const names = fine ? lanes.map((deck, li) => {
    const z = D - li * lh - lh / 2, t = caps(deck.name, lang);
    return textW(t, 10) < 0.3 * L * s ? <text key={deck.id} className="lane-t" x={X(0.035 * L)} y={Z(z)} dominantBaseline="central">{t}</text> : null;
  }) : null;

  return (
    <svg className={'dwg profile' + (plot ? ' plotting' : '')} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={pick(lang, 'Profil du navire : zones de travaux par pont', 'Ship profile: work zones by deck')}>
      <HatchDefs id={hid} />
      <Dock X={X} Z={Z} x0={xa} x1={xb} keel={[0.08 * L, 0.86 * L]} s={s} />
      <g className="ga">
        <path className="ga-fill pl-fill" d={hull} style={{ '--t': '420ms' }} />
        <path className="ga-deck pl-pen" d={lines.join('') + P([[-0.03 * L, D], [0.82 * L, D]])} pathLength={plot ? 1 : undefined} style={{ '--t': '380ms' }} />
        <g className="pl-fade" style={{ '--t': '600ms' }}>{names}</g>
        <path className="ga-hull pl-pen" d={hull} pathLength={plot ? 1 : undefined} style={{ '--t': '0ms' }} />
      </g>
      <g className="refs pl-fade" style={{ '--t': '640ms' }}>
        <path className="ref-line" d={'M' + X(xa + 0.01 * L).toFixed(1) + ' ' + Z(0).toFixed(1) + 'H' + X(0.04 * L).toFixed(1)} />
        <text className="ref-t" x={X(xa + 0.01 * L)} y={Z(0) - 4}>BL</text>
      </g>
      <FrameScale X={X} y={yS} f0={0} f1={Math.floor(L / 10) * 10} step={1} unit="m" s={s} />
      <Zones marks={marks} a={a} lang={lang} onOpen={onOpen} hid={hid} fine={fine} callTop={Z(zTop - 0.6)} W={W} />
      <g className="pl-fade" style={{ '--t': '700ms' }}><TitleBlock x={W - 6 - tbw} y={yT} w={tbw} rows={tb} /></g>
    </svg>);
}
