// The ship's drawing on screen. The line-work is held in metres (frame.js) and placed by one uniform scale, s
// pixels to the metre; line widths are given in pixels and divided by s, so a hull line stays a hull line on a
// phone and on a wide sheet. Under about six pixels to the metre the finest lines would clog, so they are left
// out, as on a small-scale plot. Colours come from the palette (styles/drawing.css).
import React, { memo } from 'react';
import { pick } from '../../lib/i18n.js';
import { FLOOR, FRAME, scaffold, scaffoldPlan } from './frame.js';
import { caps, fitText, textW } from './kit.jsx';

const FINE = 6;
const weight = (s) => Math.max(0.78, Math.min(1.5, Math.sqrt(s / 10.35)));
function Pen({ d, w, s, dash, className = 'sh-line' }) {
  return d ? <path className={className} d={d} strokeWidth={(w * weight(s)) / s} strokeDasharray={dash ? dash.map((v) => v / s).join(' ') : undefined} /> : null;
}

// ---------- profile ----------
// The dock floor and the row of keel blocks the ship stands on.
export const DockFloor = memo(function DockFloor({ fr, s }) {
  const [a, b] = fr.floor, xs = []; for (let x = a; x <= b; x += 2.4) xs.push(x);
  return (
    <g>
      <path className="sh-block" d={xs.map((x) => `M${(x - 0.5).toFixed(2)} 0h1v1.85h-1Z`).join('')} strokeWidth={0.8 / s} />
      {s > FINE && <Pen d={xs.map((x) => `M${(x - 0.5).toFixed(2)} .62h1M${(x - 0.5).toFixed(2)} 1.24h1`).join('')} w={0.45} s={s} />}
      <Pen d={`M-900 ${-FLOOR}H1200`} w={1.6} s={s} />
    </g>);
});
// The solid parts of the ship, in paper, which hide what stands behind them.
export const ProfileBody = memo(({ fr }) => <g className="sh-paper">{fr.profile.skins.map((d, i) => <path key={i} d={d} />)}</g>);
export const ProfileLines = memo(function ProfileLines({ fr, s }) {
  const P = fr.profile, full = s >= FINE;
  return (
    <g strokeLinejoin="round">
      <Pen d={P.hidden} w={0.6} s={s} dash={[7, 4]} className="sh-line sh-soft" />
      {full && <Pen d={P.innerFine} w={0.4} s={s} />}
      {full && <Pen d={P.inner} w={0.6} s={s} />}
      {full && P.innerSolid && <path className="sh-ink" d={P.innerSolid} />}
      <Pen d={P.waterline} w={1.2} s={s} className="sh-wl" />
      {full && <Pen d={P.stay} w={0.45} s={s} dash={[6, 3, 1, 3]} />}
      {full && <Pen d={P.fine} w={0.42} s={s} />}
      <Pen d={P.edge} w={full ? 0.75 : 0.6} s={s} />
      <Pen d={P.ports} w={full ? 0.9 : 0.6} s={s} />
      {P.solid && <path className="sh-ink" d={P.solid} />}
      <Pen d={P.glass} w={0.7} s={s} className="sh-glass" />
      {P.people && <path className="sh-ink" d={P.people} />}
      <Pen d={P.hull} w={1.6} s={s} />
    </g>);
});

// The ship standing in the dock, with its work zones: hull and houses in paper, the zones filled under the
// line-work, the port scaffolding behind the hull and the starboard one in front. zones: [{zone, place, color,
// sel}] with the places of frame.js; level: [z0, z1], the deck being shown.
export const Profile = memo(function Profile({ uid, fr, s, ox, oy, zones = [], level }) {
  const tubes = (side) => zones.filter((z) => z.place.kind === 'scaffold' && z.place.side === side).map(({ zone, place, color }) => (
    <path key={zone.id} className="hz-tubes" d={scaffold(place.x0, place.x1, place.z1)} stroke={color || 'var(--tube)'} strokeWidth={(s >= FINE ? 0.9 : 0.6) / s} strokeDasharray={zone.status === 'planned' ? `${5 / s} ${3 / s}` : undefined} opacity={zone.status === 'done' ? 0.35 : 1} />));
  const areas = (loose) => zones.filter((z) => z.place.kind === 'area' && !!z.place.loose === loose).map(({ zone, place: p, color }) => (
    <HazardArea key={zone.id} uid={uid} zone={zone} color={color} s={s} x={p.x0} y={-p.z1} w={p.x1 - p.x0} h={p.z1 - p.z0} />));
  return (
    <g transform={`translate(${ox} ${oy}) scale(${s})`}>
      <defs><clipPath id={uid + '-hull'}><path d={fr.shell} /></clipPath></defs>
      <DockFloor fr={fr} s={s} />
      {tubes(-1)}
      <ProfileBody fr={fr} />
      <g clipPath={`url(#${uid}-hull)`}>
        {level && <rect className="sh-level" x={fr.x0 - 5} y={-level[1]} width={fr.x1 - fr.x0 + 10} height={level[1] - level[0]} />}
        {areas(false)}
      </g>
      {areas(true)}
      <ProfileLines fr={fr} s={s} />
      {tubes(1)}
    </g>);
});

// ---------- scales ----------
// The frame scale of the drawing: a tick at every frame, a number at every tenth. A vessel without a general
// arrangement is measured in metres from the stern.
const marks = (fr, s) => {
  const ga = fr.unit === 'frame', u = ga ? FRAME : 1, every = s * u >= 4 ? 1 : 5, num = s * u * 10 >= 26 ? 10 : 20, out = [];
  for (let f = ga ? -15 : 0; f <= (ga ? 135 : Math.floor(fr.L)); f += 1) if (f % every === 0) out.push({ f, p: f * u, big: f % 10 === 0, mid: f % 5 === 0, label: f % num === 0 ? String(f) : null });
  return out;
};
export const FrameScale = memo(function FrameScale({ fr, s, ox, y, up }) {
  const list = marks(fr, s), k = up ? -1 : 1;
  return (
    <g className="sh-scale">
      <path d={list.map((m) => `M${(ox + m.p * s).toFixed(1)} ${y}v${k * (m.big ? 8 : m.mid ? 5 : 3)}`).join('')} />
      {list.filter((m) => m.label != null).map((m) => <text key={m.f} x={ox + m.p * s} y={up ? y - 12 : y + 19} textAnchor="middle">{m.label}</text>)}
    </g>);
});
// The same scale down the side of a plan that stands upright.
export const SideScale = memo(function SideScale({ fr, s, oy, x }) {
  const list = marks(fr, s);
  return (
    <g className="sh-scale">
      <path d={list.map((m) => `M${x} ${(oy - m.p * s).toFixed(1)}h${m.big ? 8 : m.mid ? 5 : 3}`).join('')} />
      {list.filter((m) => m.label != null).map((m) => <text key={m.f} x={x + 11} y={oy - m.p * s} dominantBaseline="central">{m.label}</text>)}
    </g>);
});

// ---------- deck plans ----------
export const DeckBody = memo(({ art }) => <path className="sh-paper" d={art.out} />);
export const DeckLines = memo(function DeckLines({ art, s }) {
  const full = s >= FINE;
  return (
    <g strokeLinejoin="round">
      <Pen d={art.dot} w={0.55} s={s} dash={[9, 3, 1.5, 3]} className="sh-line sh-soft" />
      <Pen d={art.dash} w={0.7} s={s} dash={[8, 4]} />
      {full && <Pen d={art.fine} w={0.5} s={s} />}
      <Pen d={art.line} w={0.7} s={s} />
      {art.solid && <path className="sh-ink" d={art.solid} />}
      <Pen d={art.wall} w={1.2} s={s} />
      <Pen d={art.out} w={1.9} s={s} />
    </g>);
});

// Room names in the drawing's lettering. Names take the largest size that fits their room, shorten, turn along
// it or stay out; a name on an open deck stands clear of the gear and of the centreline. `cover` holds the
// boxes (px) of the work zones, whose plates already name the place.
const LETTERED = new Set(['room', 'cabin', 'tank', 'void', 'trunk', 'mach', 'equip', 'open']);
const boxOf = (st, b) => { const [xa, ya] = st.xy(b.x0, b.y0), [xb, yb] = st.xy(b.x1, b.y1); return { x: Math.min(xa, xb), y: Math.min(ya, yb), w: Math.abs(xb - xa), h: Math.abs(yb - ya) }; };
const lettering = (st) => (st.s >= 26 ? [14, 13, 12, 11, 10] : st.s >= 15 ? [12.5, 11.5, 10.5, 9.5] : [11, 10, 9]);
const namesOf = (r, lang) => [pick(lang, r.fr, r.en), r.sn].filter(Boolean).map((n) => caps(n, lang));
const LEAD = 1.1; // line spacing of a name on two lines

// The names of the closed rooms, each in the middle of its room: [{ i, f, x, y, hw, hh, b }] in pixels, with
// half its width and height. A name whose room a work zone covers (`cover`) is left out.
export function layNames(deck, st, lang, cover) {
  const sizes = lettering(st), out = [];
  deck.rooms.forEach((r, i) => {
    if (r.k === 'open' || !LETTERED.has(r.k)) return;
    const b = boxOf(st, r.box), x = b.x + b.w / 2, y = b.y + b.h / 2;
    if (cover.some((c) => x > c.l && x < c.l + c.w && y > c.t && y < c.t + c.h)) return;
    const f = fitText(namesOf(r, lang), b.w, b.h, sizes); if (!f) return;
    const along = Math.max(...f.lines.map((l) => textW(l, f.size))) / 2, over = (f.lines.length * f.size * LEAD) / 2;
    out.push({ i, f, x, y, hw: f.v ? over : along, hh: f.v ? along : over, b });
  });
  return out;
}

// The names on a deck. A name under a plate (`taken`: "x y w h;…" in pixels) moves aside in its room, or is
// left out rather than cut. The open decks are lettered last, on whatever room is left along the centreline.
export const DeckNames = memo(function DeckNames({ deck, st, lang, names, cover, taken }) {
  const H = st.o === 'h', sizes = lettering(st), out = [];
  const plates = taken ? taken.split(';').map((t) => { const [x, y, w, h] = t.split(' ').map(Number); return { x, y, w, h }; }) : [];
  const meets = (q, x, y, hw, hh) => x + hw > q.x - 2 && x - hw < q.x + q.w + 2 && y + hh > q.y - 2 && y - hh < q.y + q.h + 2;
  const put = (key, f, cx, cy) => {
    const lh = f.size * LEAD, y0 = cy - ((f.lines.length - 1) * lh) / 2, turn = f.v ? `rotate(-90 ${cx.toFixed(1)} ${cy.toFixed(1)})` : undefined;
    // Paper behind the words: a line of the drawing seen between two of them would read as a hyphen.
    const gaps = f.lines.map((l, i) => { const w = textW(l, f.size) - 2; return l.includes(' ') ? `M${(cx - w / 2).toFixed(1)} ${(y0 + i * lh).toFixed(1)}h${w.toFixed(1)}` : ''; }).join('');
    out.push(
      <g key={key} transform={turn}>
        {gaps && <path className="sh-mask" d={gaps} strokeWidth={f.size * 0.88} />}
        <text x={cx.toFixed(1)} y={y0.toFixed(1)} fontSize={f.size} strokeWidth={f.size * 0.4}>
          {f.lines.map((l, i) => <tspan key={i} x={cx.toFixed(1)} dy={i ? lh : 0}>{l}</tspan>)}
        </text>
      </g>);
  };
  names.forEach(({ i, f, x, y, hw, hh, b }) => {
    const at = [[x, y], [b.x + hw + 4, y], [b.x + b.w - hw - 4, y], [x, b.y + hh + 4], [x, b.y + b.h - hh - 4]].find((c) => !plates.some((q) => meets(q, c[0], c[1], hw, hh)));
    if (at) put(i, f, at[0], at[1]);
  });
  const full = deck.rooms.filter((r) => r.k !== 'open').map((r) => boxOf(st, r.box)).concat(cover.map((c) => ({ x: c.l, y: c.t, w: c.w, h: c.h })), plates);
  deck.rooms.forEach((r, i) => {
    if (r.k !== 'open') return;
    const b = boxOf(st, r.box), f = fitText(namesOf(r, lang), b.w, b.h, sizes); if (!f || f.v) return;
    const tw = Math.max(...f.lines.map((l) => textW(l, f.size))) + 6, th = f.lines.length * f.size * LEAD + 4, cl = H ? st.oy : st.ox;
    const ha = (H ? tw : th) / 2, hc = (H ? th : tw) / 2, [a0, a1, c0, c1] = H ? [b.x, b.x + b.w, b.y, b.y + b.h] : [b.y, b.y + b.h, b.x, b.x + b.w], span = c1 - c0;
    const across = [hc + 5, span / 4, span / 2 - hc - 4].flatMap((o) => [cl - o, cl + o]).concat(cl), steps = [0];
    for (let q = 6; q <= (a1 - a0) / 2; q += 6) steps.push(q, -q);
    for (const cc of across) for (const q of steps) {
      const ca = (a0 + a1) / 2 + q, x = H ? ca : cc, y = H ? cc : ca;
      if (cc - hc < c0 || cc + hc > c1 || ca - ha < a0 || ca + ha > a1 || full.some((o) => meets(o, x, y, H ? ha : hc, H ? hc : ha))) continue;
      put(i, f, x, y); return;
    }
  });
  return <g className="sh-names" textAnchor="middle" dominantBaseline="central">{out}</g>;
});

// ---------- hazards ----------
// A work zone in the drawing's own units: work in progress fills its place, planned work is hatched at 45°,
// grit blasting is stippled, finished work leaves a dashed outline. `color` replaces the hazard's colour when
// the drawing shows the companies.
export function HazardArea({ uid, zone, x, y, w, h, s, color }) {
  const c = color || `var(--hz-${zone.type})`, id = uid + '-' + zone.id, u = 1 / s;
  if (zone.status === 'done') return <rect className="sh-done" x={x} y={y} width={w} height={h} strokeWidth={1.2 * u} strokeDasharray={`${4 * u} ${3 * u}`} />;
  const grit = zone.type === 'blast', live = zone.status === 'progress';
  return (
    <g>
      {(grit || !live) && (
        <defs>
          {grit
            ? <pattern id={id} width={5 * u} height={5 * u} patternUnits="userSpaceOnUse"><circle cx={1.3 * u} cy={1.3 * u} r={(live ? 1.15 : 0.85) * u} fill={c} /><circle cx={3.8 * u} cy={3.8 * u} r={(live ? 1.15 : 0.85) * u} fill={c} /></pattern>
            : <pattern id={id} width={6 * u} height={6 * u} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width={2.2 * u} height={6 * u} fill={c} /></pattern>}
        </defs>)}
      <rect x={x} y={y} width={w} height={h} fill={grit || !live ? `url(#${id})` : c} stroke={c} strokeWidth={(live && !grit ? 1 : 1.5) * u} />
    </g>);
}
// Scaffolding on a plan: the tubes over a light tint, so the drawing shows through.
export function ScaffoldPlan({ zone, f, s, color }) {
  const c = color || `var(--hz-${zone.type})`, done = zone.status === 'done';
  return (
    <g opacity={done ? 0.4 : 1}>
      <rect x={f.x0} y={f.y0} width={f.x1 - f.x0} height={f.y1 - f.y0} fill={c} opacity={zone.status === 'progress' ? 0.28 : 0.1} />
      <path className="hz-tubes" d={scaffoldPlan(f.x0, f.x1, f.y0, f.y1)} stroke={c} strokeWidth={1.1 / s} strokeDasharray={zone.status === 'planned' ? `${5 / s} ${3 / s}` : undefined} />
    </g>);
}
