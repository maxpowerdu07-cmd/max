import React, { useId } from 'react';
import { HULL_PATH, roomsOf } from '../lib/hull.js';
import { deckPolygon, geoDeck, geoOf, roomBounds, toPlan, waterlinePolygon } from '../lib/geo.js';
import { waterline } from '../lib/rov1679.js';
import { fmtDate, pick } from '../lib/i18n.js';
import { FRAME, GaLines } from './drawing/ga.jsx';
import { TB_ROW, TitleBlock, caps, fitText, tbWidth, textW } from './drawing/kit.jsx';

// A deck plan drawn the way a general arrangement draws it, in screen pixels so the lettering keeps one
// size. The plan's own frame is the 200 × 280 deck plan of lib/hull.js and lib/geo.js (bow at the top,
// starboard on the right), where zones are stored as percentages. orient 'h' turns it a quarter turn
// for wide screens: bow to the right, port at the top, as on a GA sheet; 'v' keeps the bow at the top.
export const planMap = (orient, w, h) => (orient === 'h'
  ? (cx, cy) => [((280 - cy) / 280) * w, (cx / 200) * h]
  : (cx, cy) => [(cx / 200) * w, (cy / 280) * h]);
// Wide stage proportions: close to true scale (about 3:1) with the breadth a little opened up.
export const WIDE_RATIO = 2.65;

const fx = (v) => v.toFixed(1);
const rectOf = (a, b) => ({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) });
const pathOf = (pts) => 'M' + pts.map(([x, y]) => fx(x) + ' ' + fx(y)).join('L') + 'Z';
const deckZ = (v, lang) => '+' + v.toFixed(2).replace('.', pick(lang, ',', '.')) + ' m';

// The part of a room that lies inside a shell deck, so its label sits where the room is drawn.
function visible(d, b) {
  const o = d.outline; if (!o.wl) return b;
  const wl = waterline(o.wl, 72), xa = Math.max(b.x0, o.from != null ? o.from : wl[0][0]), xb = Math.min(b.x1, wl[wl.length - 1][0]);
  const hbAt = (x) => { if (x <= wl[0][0]) return wl[0][1]; const k = wl.findIndex((p) => p[0] >= x); if (k < 0) return 0; const [a, ha] = wl[k - 1], [c, hc] = wl[k]; return c === a ? ha : ha + (hc - ha) * (x - a) / (c - a); };
  if (xb - xa < 0.4) return null;
  let hb = Infinity; for (let i = 0; i <= 6; i++) hb = Math.min(hb, hbAt(xa + (xb - xa) * i / 6));
  const ya = Math.max(b.y0, -hb), yb = Math.min(b.y1, hb);
  return yb - ya < 0.4 ? null : { x0: xa, x1: xb, y0: ya, y1: yb };
}

// Lettering for a room box (px): GA capitals, the short name when the full one does not fit, or nothing.
function roomLabel(key, names, r, cls, lang) {
  const f = fitText(names.filter(Boolean).map((n) => caps(n, lang)), r.w, r.h);
  if (!f) return null;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, lh = f.size * 1.12, y0 = cy - ((f.lines.length - 1) * lh) / 2;
  return (
    <text key={key} className={'rl ' + cls} x={fx(cx)} y={fx(y0)} style={{ fontSize: f.size + 'px' }} textAnchor="middle" dominantBaseline="central" transform={f.v ? `rotate(-90 ${fx(cx)} ${fx(cy)})` : undefined}>
      {f.lines.map((l, i) => <tspan key={i} x={fx(cx)} dy={i ? lh : 0}>{l}</tspan>)}
    </text>);
}

// Lettering for an open deck, lettered as a draughtsman would: clear of the hatches and houses standing
// on it and beside the centreline rather than across it. solid: the boxes to keep clear of (px); cl: the
// centreline's offset across the sheet. Falls back to the middle of the area when nothing is free.
function openLabel(key, names, r, solid, cl, orient, lang) {
  const f = fitText(names.filter(Boolean).map((n) => caps(n, lang)), r.w, r.h);
  if (!f || f.v) return roomLabel(key, names, r, 'open', lang);
  const H = orient === 'h', lh = f.size * 1.12;
  const tw = Math.max(...f.lines.map((l) => textW(l, f.size))) + 6, th = f.lines.length * lh + 4;
  // half sizes along the ship (a) and across it (c), and the room left for the centre of the lettering
  const ha = (H ? tw : th) / 2, hc = (H ? th : tw) / 2;
  const [a0, a1, c0, c1] = H ? [r.x, r.x + r.w, r.y, r.y + r.h] : [r.y, r.y + r.h, r.x, r.x + r.w];
  const am = (a0 + a1) / 2, span = c1 - c0;
  const hits = (ca, cc) => solid.some((s) => {
    const [x, y, bw, bh] = H ? [ca, cc, ha, hc] : [cc, ca, hc, ha];
    return x + bw > s.x - 2 && x - bw < s.x + s.w + 2 && y + bh > s.y - 2 && y - bh < s.y + s.h + 2;
  });
  const across = [hc + 5, span / 4, span / 2 - hc - 4].flatMap((o) => [cl - o, cl + o]).concat(cl);
  const steps = [0]; for (let s = 6; s <= (a1 - a0) / 2; s += 6) steps.push(s, -s);
  for (const cc of across) {
    if (cc - hc < c0 || cc + hc > c1) continue;
    for (const s of steps) {
      const ca = am + s;
      if (ca - ha < a0 || ca + ha > a1 || hits(ca, cc)) continue;
      const [cx, cy] = H ? [ca, cc] : [cc, ca], y0 = cy - ((f.lines.length - 1) * lh) / 2;
      return (
        <text key={key} className="rl open" x={fx(cx)} y={fx(y0)} style={{ fontSize: f.size + 'px' }} textAnchor="middle" dominantBaseline="central">
          {f.lines.map((l, i) => <tspan key={i} x={fx(cx)} dy={i ? lh : 0}>{l}</tspan>)}
        </text>);
    }
  }
  return roomLabel(key, names, r, 'open', lang);
}

// Kind marks inside a room: the diagonal cross of a tank or an opening, the treads of a stair.
function roomMarks(k, p, along) {
  if (k === 'tank' || k === 'hatch' || k === 'trunk') return 'M' + fx(p.x) + ' ' + fx(p.y) + 'L' + fx(p.x + p.w) + ' ' + fx(p.y + p.h) + 'M' + fx(p.x + p.w) + ' ' + fx(p.y) + 'L' + fx(p.x) + ' ' + fx(p.y + p.h);
  if (k === 'stair') {
    const len = along === 'x' ? p.w : p.h, n = Math.max(3, Math.min(12, Math.floor(len / 4))), out = [];
    for (let i = 1; i < n; i++) out.push(along === 'x' ? 'M' + fx(p.x + (p.w * i) / n) + ' ' + fx(p.y) + 'v' + fx(p.h) : 'M' + fx(p.x) + ' ' + fx(p.y + (p.h * i) / n) + 'h' + fx(p.w));
    return out.join('');
  }
  return '';
}

// The centreline, dash-dot, with its CL mark at the aft end.
function Centreline({ orient, w, h }) {
  if (orient === 'h') return (
    <g className="cl"><path className="cl-line" d={'M4 ' + fx(h / 2) + 'H' + fx(w - 4)} /><ClMark x={w * 0.035} y={h / 2 - 9} /></g>);
  return <g className="cl"><path className="cl-line" d={'M' + fx(w / 2) + ' 4V' + fx(h - 4)} /><ClMark x={w / 2 + 6} y={h - 14} /></g>;
}
// ℄ is not in osifont: the C and the L are set over each other, as drawn by hand.
const ClMark = ({ x, y }) => <g className="cl-mark"><text x={fx(x)} y={fx(y)} dominantBaseline="central">C</text><text x={fx(x + 3.2)} y={fx(y + 1.6)} dominantBaseline="central">L</text></g>;

// Frame numbers along the side of the plan (every 10 frames, ticks every 5), or metres for a plain deck.
function SideScale({ orient, w, at, f0, f1, unit }) {
  const ticks = [], nums = [];
  const gap = Math.abs(at(10) - at(0)), every = gap >= 26 ? 10 : 20;
  for (let f = Math.ceil(f0 / 5) * 5; f <= f1; f += 5) {
    const p = at(f), major = f % 10 === 0;
    if (orient === 'h') {
      ticks.push('M' + fx(p) + ' 5v' + (major ? 6 : 3));
      if (f % every === 0) nums.push(<text key={f} x={fx(p)} y="20" textAnchor="middle">{f}</text>);
    } else {
      ticks.push('M' + fx(w - 30) + ' ' + fx(p) + 'h' + (major ? 6 : 3));
      if (f % every === 0) nums.push(<text key={f} x={fx(w - 21)} y={fx(p)} dominantBaseline="central">{f}</text>);
    }
  }
  const line = orient === 'h' ? 'M' + fx(Math.min(at(f0), at(f1))) + ' 5H' + fx(Math.max(at(f0), at(f1))) : 'M' + fx(w - 30) + ' ' + fx(Math.min(at(f0), at(f1))) + 'V' + fx(Math.max(at(f0), at(f1)));
  return (
    <g className="fscale">
      <path className="fs-line" d={line + ticks.join('')} />
      <g className="fs-n">{nums}{unit && (orient === 'h' ? <text x={fx(at(f1) + 12)} y="20">{unit}</text> : <text x={fx(w - 21)} y={fx(at(f1) - 12)} dominantBaseline="central">{unit}</text>)}</g>
    </g>);
}

// Port and starboard, BB and TB in French, P and S in English.
function Sides({ orient, w, h, lang }) {
  const bb = pick(lang, 'BB', 'P'), tb = pick(lang, 'TB', 'S');
  if (orient === 'h') return <g className="sides"><text x="10" y={fx(h * 0.24 - 10)}>{bb}</text><text x="10" y={fx(h * 0.76 + 18)}>{tb}</text></g>;
  return <g className="sides"><text x="8" y="16">{bb}</text><text x={fx(w - 8)} y="16" textAnchor="end">{tb}</text></g>;
}

// Title block rows for a deck sheet.
export function deckSheetRows(ship, a, deck, lang) {
  const tx = (fr, en) => pick(lang, fr, en), g = geoDeck(deck), S = a.schedule, n = deck.zones.length;
  const day = S.started ? caps(tx('jour ', 'day ').trim(), lang) + ' ' + S.dayNo + '/' + S.calDays : caps(tx('entrée en cale le ', 'docking on ').trim(), lang) + ' ' + fmtDate(S.dockIn, lang, { day: '2-digit', month: '2-digit' });
  return [
    [{ t: caps(ship.name, lang), big: true }, { t: caps(deck.name, lang), big: true }],
    [...(g && !g.d.exterior ? [{ t: deckZ(g.d.z0, lang) }] : []), { t: fmtDate(a.now, lang, { day: '2-digit', month: '2-digit', year: 'numeric' }) }, { t: day }, { t: n + ' ' + caps(tx(n > 1 ? 'zones' : 'zone', n > 1 ? 'zones' : 'zone'), lang) }],
  ];
}
// The title block on its own strip, under a plan that stands upright (phone) or an imported plan.
export function SheetTitle({ ship, a, deck, lang, w }) {
  const rows = deckSheetRows(ship, a, deck, lang), tw = Math.min(w - 2, Math.max(tbWidth(rows), 240)), h = rows.length * TB_ROW + 2;
  return <svg className="dwg sheet-title" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><TitleBlock x={w - tw - 1} y={1} w={tw} rows={rows} /></svg>;
}

// Deck drawing: hull outline, rooms, centreline, frame scale and title block.
export default function DeckSchematic({ deck, ship, a, lang, w, h, orient = 'v' }) {
  if (!w || !h) return null;
  const g = geoDeck(deck), P = planMap(orient, w, h);
  return (
    <svg className={'dwg deck ' + orient} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {g ? <GeoDeck g={g} P={P} lang={lang} orient={orient} w={w} h={h} /> : <PlainDeck deck={deck} ship={ship} P={P} lang={lang} orient={orient} w={w} h={h} />}
      <Sides orient={orient} w={w} h={h} lang={lang} />
      {orient === 'h' && (() => { const rows = deckSheetRows(ship, a, deck, lang), tw = Math.max(tbWidth(rows), 240); return <TitleBlock x={w - tw - 6} y={h - rows.length * TB_ROW - 6} w={tw} rows={rows} />; })()}
    </svg>);
}

// A deck read from the general arrangement: its outline, every room, frame numbers along the side.
function GeoDeck({ g, P, lang, orient, w, h }) {
  const { m, key, d } = g;
  const clip = useId().replace(/:/g, '');
  const M = (x, y) => P(...toPlan(m, x, y));
  const poly = (pts) => pathOf(pts.map(([x, y]) => M(x, y)));
  const outline = poly(deckPolygon(d));
  const ghost = key === 'main' || key === 'hull' ? null : poly(waterlinePolygon(9.1));
  const along = orient === 'h' ? 'x' : 'y';
  const lines = { room: [], thin: [], equip: [], marks: [] }, labels = [], opens = [], solid = [];
  d.rooms.forEach((r, i) => {
    const k = r.k || 'room', name = pick(lang, r.fr, r.en);
    if (r.flat) { lines.equip.push(poly(waterlinePolygon(0))); return; }
    if (r.poly) lines.room.push(poly(r.poly));
    else {
      const p = rectOf(M(r.x0, r.y0), M(r.x1, r.y1));
      const sh = 'M' + fx(p.x) + ' ' + fx(p.y) + 'h' + fx(p.w) + 'v' + fx(p.h) + 'h' + fx(-p.w) + 'Z';
      if (k === 'equip') lines.equip.push(sh); else if (k !== 'open') lines.room.push(sh);
      const mk = roomMarks(k, p, along); if (mk) lines.marks.push(mk);
    }
    const b = visible(d, roomBounds(r)); if (!b) return;
    const box = rectOf(M(b.x0, b.y0), M(b.x1, b.y1));
    // Open decks are lettered last, once every box standing on them is known.
    if (k === 'open') { opens.push({ i, names: [name, r.sn], box }); return; }
    solid.push(box);
    const lb = roomLabel('t' + i, [name, r.sn], box, k, lang);
    if (lb) labels.push(lb);
  });
  opens.forEach(({ i, names, box }) => {
    const lb = openLabel('t' + i, names, box, solid, orient === 'h' ? h / 2 : w / 2, orient, lang);
    if (lb) labels.push(lb);
  });
  const at = (f) => { const [px, py] = M(f * FRAME, 0); return orient === 'h' ? px : py; };
  return (
    <>
      <defs><clipPath id={clip}><path d={outline} /></clipPath></defs>
      <SideScale orient={orient} w={w} at={at} f0={-13} f1={134} />
      {ghost && <path className="dk-ghost" d={ghost} />}
      <path className="dk-fill" d={outline} />
      <g clipPath={`url(#${clip})`}>
        <path className="dk-mark" d={lines.marks.join('')} />
        <path className="dk-equip" d={lines.equip.join('')} />
        <path className="dk-room" d={lines.room.join('')} />
      </g>
      <Centreline orient={orient} w={w} h={h} />
      <path className="dk-hull" d={outline} />
      <g className="dk-labels">{labels}</g>
    </>);
}

// A deck without a general arrangement: the plain hull of lib/hull.js and its rooms (a standard layout,
// or rooms read from a plan by the AI), in the same drawing language.
function PlainDeck({ deck, ship, P, lang, orient, w, h }) {
  const rooms = roomsOf(deck);
  const along = orient === 'h' ? 'x' : 'y';
  // HULL_PATH is in plan units; map its points (straight lines and cubic curves) to the sheet.
  const hull = HULL_PATH.replace(/(-?\d+(?:\.\d+)?)[ ,]+(-?\d+(?:\.\d+)?)/g, (s0, a1, b1) => { const [x, y] = P(+a1, +b1); return fx(x) + ' ' + fx(y); });
  const L = (ship && ship.dock && ship.dock.shipLength) || 100;
  const at = (mtr) => { const [px, py] = P(100, 274 - (mtr / L) * 266); return orient === 'h' ? px : py; };
  const shapes = [], marks = [], labels = [];
  rooms.forEach((r, i) => {
    const p = rectOf(P(r.x, r.y), P(r.x + r.w, r.y + r.h));
    shapes.push('M' + fx(p.x) + ' ' + fx(p.y) + 'h' + fx(p.w) + 'v' + fx(p.h) + 'h' + fx(-p.w) + 'Z');
    const nm = pick(lang, r.fr, r.en), k = /citerne|ballast|soute|pic|tank|bunker|peak/i.test(r.fr + ' ' + r.en) ? 'tank' : 'room';
    if (k === 'tank') marks.push(roomMarks('tank', p, along));
    const lb = roomLabel('t' + i, [nm], p, k, lang); if (lb) labels.push(lb);
  });
  return (
    <>
      <SideScale orient={orient} w={w} at={at} f0={0} f1={Math.floor(L / 10) * 10} unit="m" />
      <path className="dk-fill" d={hull} />
      <path className="dk-mark" d={marks.join('')} />
      <path className="dk-room" d={shapes.join('')} />
      <Centreline orient={orient} w={w} h={h} />
      <path className="dk-hull" d={hull} />
      <g className="dk-labels">{labels}</g>
    </>);
}

// Key profile over a wide deck plan: the ship in profile on the plan's own frame scale, with the deck
// shown marked as on a GA (a heavy level line with its view arrows, its name and height).
export function KeyProfile({ ship, deck, lang, w }) {
  const g = geoDeck(deck), m = geoOf(ship);
  if (!w) return null;
  if (g && m) {
    const k = 266 / (m.fwd - m.aft), s = (k / 280) * w, X = (x) => ((272 - (m.fwd - x) * k) / 280) * w;
    const zTop = 25.1, top = 4, Z = (z) => top + (zTop - z) * s, H = Math.ceil(Z(-0.4) + 2);
    const d = g.d, xs = deckPolygon(d).map((p) => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
    const zl = d.exterior ? 0 : d.z0, label = caps(deck.name, lang) + '  ' + (d.exterior ? '' : deckZ(d.z0, lang));
    return (
      <svg className="dwg key" width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
        <GaLines X={X} Z={Z} s={s} />
        <rect className="key-band" x={X(x0)} y={Z(d.exterior ? 9.1 : d.z1)} width={X(x1) - X(x0)} height={Z(d.exterior ? 0 : d.z0) - Z(d.exterior ? 9.1 : d.z1)} />
        <KeyMarker x0={X(x0) - 10} x1={X(x1) + 10} y={Z(zl)} label={label.trim()} w={w} />
      </svg>);
  }
  // A vessel without a general arrangement: its plain hull with the decks as bands.
  const L = (ship.dock && ship.dock.shipLength) || 100, B = (ship.dock && ship.dock.shipWidth) || 20, D = Math.max(6, Math.min(0.6 * B, 0.13 * L));
  const s = (266 / 280 / L) * w, X = (x) => ((6 + (266 * x) / L) / 280) * w, Z = (z) => 6 + (D * 1.3 - z) * s, H = Math.ceil(Z(0) + 8);
  const tech = ship.decks.filter((x) => x.layout === 'technical'), inner = ship.decks.filter((x) => x.layout !== 'technical');
  const lanes = [...inner].reverse().concat(tech), lh = D / Math.max(1, lanes.length), li = lanes.findIndex((x) => x.id === deck.id);
  const hull = plainHull(L, D).map(([x, z], i) => (i ? 'L' : 'M') + fx(X(x)) + ' ' + fx(Z(z))).join('') + 'Z';
  return (
    <svg className="dwg key" width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
      {li >= 0 && <rect className="key-band" x={X(0.02 * L)} y={Z(D - li * lh)} width={X(0.97 * L) - X(0.02 * L)} height={lh * s} />}
      <g className="ga">
        <path className="ga-fill" d={hull} />
        <path className="ga-deck" d={lanes.slice(1).map((_, i) => 'M' + fx(X(0.02 * L)) + ' ' + fx(Z(D - (i + 1) * lh)) + 'H' + fx(X(0.97 * L))).join('') + 'M' + fx(X(0)) + ' ' + fx(Z(D)) + 'H' + fx(X(0.82 * L))} />
        <path className="ga-hull" d={hull} />
      </g>
      {li >= 0 && <KeyMarker x0={X(0) - 10} x1={X(L) + 10} y={Z(D - (li + 1) * lh)} label={caps(deck.name, lang)} w={w} />}
    </svg>);
}
// The plain hull of a vessel without a general arrangement, in metres from the stern: transom, flat
// keel, raked stem with a forecastle.
export function plainHull(L, D) {
  const q = (p0, p1, p2, n = 6) => Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, u = 1 - t; return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]; });
  return [[0, D * 1.1], [0, D * 0.45], ...q([0, D * 0.45], [0.03 * L, 0], [0.09 * L, 0]), [0.88 * L, 0], ...q([0.88 * L, 0], [0.975 * L, 0], [0.985 * L, D * 0.5]), [L, D * 1.22], [0.82 * L, D * 1.22], [0.82 * L, D * 1.1]];
}
// Deck level line with its view arrows (looking down on the deck) and the deck's name.
function KeyMarker({ x0, x1, y, label, w }) {
  const a = (x) => 'M' + fx(x) + ' ' + fx(y) + 'v9m-3.2 -4.6 3.2 4.6 3.2 -4.6';
  const tw = textW(label, 11), right = x1 + 8 + tw < w - 4, tx = right ? x1 + 8 : Math.max(4, x0 - 8 - tw);
  return (
    <g className="key-mark">
      <path className="km-line" d={'M' + fx(x0) + ' ' + fx(y) + 'H' + fx(x1)} />
      <path className="km-arrow" d={a(x0 + 1) + a(x1 - 1)} />
      <text className="km-t" x={fx(tx)} y={fx(y - 7)}>{label}</text>
    </g>);
}
