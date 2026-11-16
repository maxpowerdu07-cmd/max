import React, { useId } from 'react';
import { zoneSpan } from '../lib/hull.js';
import { HAZARDS, ISSUES, STATUS, zoneTitle } from '../lib/model.js';
import { geoDeck, geoOf, zoneMetres } from '../lib/geo.js';
import { BLOCKS, CRANE, MAST, MOON_POOL, STEM, STERN, THRUSTERS } from '../lib/rov1679.js';
import { pick } from '../lib/i18n.js';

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

// The ship in profile, bow to the right, standing on its keel blocks.
// One band per deck (tank top at the bottom); each zone is drawn where it sits along the hull.
// Zones that overlap along the length (port and starboard) share the band in rows.
export default function ShipProfile(props) {
  const m = geoOf(props.ship);
  return m ? <GeoProfile {...props} m={m} /> : <PlainProfile {...props} />;
}

// A vessel drawn from its general arrangement: real silhouette, decks at their heights.
function GeoProfile({ ship, a, lang, compact, onOpen, m }) {
  const vx = compact ? 1.45 : 1, s = 7.45, top = 12, zTop = 32.6;
  const X = (x) => 8 + (x + 11) * s, Z = (z) => top + (zTop - z) * s * vx;
  const H = Math.ceil(Z(-2.7) + 4);
  const pt = ([x, z]) => X(x).toFixed(1) + ' ' + Z(z).toFixed(1);
  const path = (pts) => 'M ' + pts.map(pt).join(' L ') + ' Z';
  const hull = [[-8.1, 10.2], [40, 10.2], [40, 15.1], ...STEM, ...STERN];
  const house = (k, x0, x1, z0, z1, front = 0) => <path key={k} className="sup" d={path([[x0, z0], [x1, z0], [x1 - front, z1], [x0, z1]])} />;
  const b = Object.fromEntries(BLOCKS.map((k) => [k.key, k]));
  const span = (k) => { const xs = b[k].pts.map((p) => p[0]); return [Math.min(...xs), Math.max(...xs)]; };
  const [w0, w1] = span('wheelhouse');
  const windows = [];
  [[16.6, 42.2, 66.5], [19.8, 42.2, 62.5], [13.4, 41.2, 70.5], [10.6, 41.2, 69]].forEach(([z, x0, x1], n) => {
    for (let x = x0; x < x1; x += 2.4) windows.push(<rect key={'w' + n + x} className="win" x={X(x)} y={Z(z + 0.45)} width={0.9 * s} height={0.9 * s * vx} rx="1" />);
  });
  const blocks = []; for (let x = 1; x <= 70; x += 5.6) blocks.push(<rect key={x} className="block" x={X(x)} y={Z(-0.2)} width={2.1 * s} height={1.6 * s * vx} rx="1.5" />);

  const marks = [];
  ship.decks.forEach((deck) => {
    const g = geoDeck(deck); if (!g) return;
    const items = deck.zones.map((z) => { const f = zoneMetres(m, z); return { z, deck, x: X(f.x0), w: Math.max(8, (f.x1 - f.x0) * s), out: g.d.exterior && Math.max(Math.abs(f.y0), Math.abs(f.y1)) > 8.05 }; });
    const groups = g.d.exterior ? [items.filter((i) => i.out), items.filter((i) => !i.out)] : [items];
    groups.forEach((list, gi) => {
      if (!list.length) return;
      const [z0, z1] = g.d.exterior ? (gi === 0 ? [0.4, 9.1] : [-0.7, 0.7]) : [g.d.z0, g.d.z1];
      const n = rows(list), y0 = Z(z1), bh = Z(z0) - y0, rh = (bh - 1.5 * (n - 1)) / n;
      list.forEach((it) => marks.push({ ...it, y: y0 + it.r * (rh + 1.5), h: rh }));
    });
  });
  marks.sort((p, q) => (q.out ? 1 : 0) - (p.out ? 1 : 0)); // scaffolding on the hull side first, works inside on top
  const dot = compact ? 7 : 4.4;
  const deckLines = [[2.75, -7.1, 76.6], [6.1, -8.1, 77.2], [9.1, -8.1, 75], [12.1, 40, 77.6]];

  return (
    <svg className="profile" viewBox={`0 0 720 ${H}`} role="group" aria-label={pick(lang, 'Profil du navire : zones de travaux par pont', 'Ship profile: work zones by deck')}>
      {blocks}
      <path className="floor" d={`M 4 ${Z(-1.9)} H 716`} />
      <path className="hull" d={path(hull)} />
      {deckLines.map(([z, x0, x1]) => <path key={z} className="dl" d={`M ${X(x0)} ${Z(z)} H ${X(x1)}`} />)}
      <rect className="dl" x={X(MOON_POOL.x0)} y={Z(9.1)} width={(MOON_POOL.x1 - MOON_POOL.x0) * s} height={9.1 * s * vx} />
      <path className="frame" d={`M ${pt([30.6, 9.1])} L ${pt([30.6, 15.1])} L ${pt([40, 15.1])} M ${pt([30.6, 9.1])} L ${pt([40, 15.1])} M ${pt([30.6, 15.1])} L ${pt([40, 9.1])}`} />
      {house('ops', ...span('ops'), 15.1, 20.1)}
      {house('h02', ...span('house02'), 15.1, 18.45, 3.4)}
      {house('h03', ...span('house03'), 18.45, 21.4, 1.7)}
      <path className="sup" d={path([[w0, 21.4], [w1, 21.4], [w1 + 0.8, 23.9], [w1 + 0.2, 24.8], [w0, 24.8]])} />
      <rect className="win" x={X(w0 + 0.6)} y={Z(24.3)} width={(w1 - w0) * s} height={1.4 * s * vx} />
      {windows}
      <path className="frame" d={`M ${pt([MAST.x, MAST.z0])} L ${pt([MAST.x, MAST.z1])} M ${pt([MAST.x - 1.6, 29])} L ${pt([MAST.x + 1.6, 29])} M ${pt([MAST.x - 1.3, 27.4])} L ${pt([MAST.x + 1.3, 27.4])} M ${pt([44.6, 24.8])} L ${pt([43.2, 29.2])} M ${pt([46.4, 24.8])} L ${pt([45.2, 29.2])} M ${pt([31.4, 20.1])} L ${pt([32.6, 22.2])} L ${pt([39.4, 20.1])}`} />
      <circle className="thr" cx={X(34.3)} cy={Z(23.2)} r={0.8 * s} />
      <rect className="sup" x={X(CRANE.x - 1)} y={Z(CRANE.pedestalTop)} width={2 * s} height={(CRANE.pedestalTop - 9.1) * s * vx} />
      <rect className="sup" x={X(CRANE.x - 2)} y={Z(CRANE.houseTop)} width={4.5 * s} height={(CRANE.houseTop - CRANE.pedestalTop) * s * vx} rx="2" />
      <path className="boom" d={`M ${pt(CRANE.boom[0])} L ${pt(CRANE.boom[1])} L ${pt(CRANE.jib[1])}`} />
      <path className="frame" d={`M ${pt(CRANE.jib[1])} L ${pt([CRANE.jib[1][0], 12.6])}`} />
      {THRUSTERS.azimuth.slice(0, 1).map(([x, , z]) => <g key="az"><path className="frame" d={`M ${pt([x, z])} L ${pt([x, 2.4])}`} /><ellipse className="thr" cx={X(x)} cy={Z(z)} rx={1.4 * s} ry={1.0 * s * vx} /></g>)}
      <path className="frame" d={`M ${pt([THRUSTERS.retractable[0], 0])} L ${pt([THRUSTERS.retractable[0], THRUSTERS.retractable[2]])}`} />
      <ellipse className="thr" cx={X(THRUSTERS.retractable[0])} cy={Z(THRUSTERS.retractable[2])} rx={1.2 * s} ry={0.8 * s * vx} />
      {THRUSTERS.tunnels.map(([x, z]) => <circle key={x} className="thr" cx={X(x)} cy={Z(z)} r={1.0 * s} />)}
      {marks.map((mk) => {
        const zi = a.info.get(mk.z.id), flag = zi && (zi.state === 'blocked' || zi.state === 'attention') ? zi.state : null;
        const label = describeZone(mk.z, mk.deck, zi, lang);
        return (
          <g key={mk.z.id} className={'pz hz-' + mk.z.type + ' ' + mk.z.status + (mk.out ? ' side' : '')} role="button" tabIndex={0} aria-label={label}
            onClick={() => onOpen(mk.z.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(mk.z.id); } }}>
            <title>{label}</title>
            <rect className="mark-bg" x={mk.x} y={mk.y} width={mk.w} height={mk.h} rx="2.5" fill="#0d0d0f" />
            <rect className="mark" x={mk.x} y={mk.y} width={mk.w} height={mk.h} rx="2.5" />
            {flag && <circle className={'flag ' + flag} cx={mk.x + mk.w - dot - 1} cy={mk.y + Math.min(mk.h / 2, dot + 1)} r={dot} />}
            <rect className="hit" x={Math.min(mk.x, mk.x + mk.w / 2 - 14)} y={mk.y - 3} width={Math.max(mk.w, 28)} height={Math.max(mk.h + 6, 18)} />
          </g>);
      })}
    </svg>
  );
}

function PlainProfile({ ship, a, lang, compact, onOpen }) {
  const clip = useId();
  const D = compact ? 230 : 100, yD = 86, yK = yD + D;
  const hull = `M 30 ${yD} L 566 ${yD - 6} C 612 ${yD - 7} 652 ${yD - 16} 694 ${yD - 32} L 676 ${yD + 0.52 * D} C 674 ${yD + 0.64 * D} 694 ${yD + 0.7 * D} 692 ${yD + 0.84 * D} C 690 ${yD + 0.96 * D} 672 ${yK} 652 ${yK} L 126 ${yK} C 84 ${yK} 50 ${yK - 0.16 * D} 40 ${yD + 0.56 * D} Z`;
  const top = yD + 8, bottom = yK - 8, H = bottom - top, X0 = 44, X1 = 676, LEN = X1 - X0;
  const tech = ship.decks.filter((d) => d.layout === 'technical'), inner = ship.decks.filter((d) => d.layout !== 'technical');
  const lanes = [...inner].reverse().concat(tech);
  const n = Math.max(1, lanes.length), gap = 4;
  const lh = Math.min(compact ? 96 : 38, (H - gap * (n - 1)) / n), pad = (H - (lh * n + gap * (n - 1))) / 2;
  const blocks = []; for (let x = 140; x <= 632; x += 41) blocks.push(x);
  const dot = compact ? 8 : 4.6;

  const marks = [];
  lanes.forEach((deck, li) => {
    const y0 = top + pad + li * (lh + gap);
    const items = deck.zones.map((z) => { const [t0, t1] = zoneSpan(z); return { z, x: X1 - t1 * LEN, w: Math.max(10, (t1 - t0) * LEN) }; }).sort((p, q) => p.x - q.x || q.w - p.w);
    const ends = [];
    items.forEach((it) => { let r = ends.findIndex((end) => end <= it.x - 2); if (r < 0) { r = ends.length; ends.push(0); } ends[r] = it.x + it.w; it.r = r; });
    const rc = Math.max(1, ends.length), rh = (lh - 2 * (rc - 1)) / rc;
    items.forEach((it) => marks.push({ ...it, deck, y: y0 + it.r * (rh + 2), h: rh }));
  });

  const describe = (m) => {
    const zi = a.info.get(m.z.id), h = HAZARDS[m.z.type], s = STATUS[m.z.status];
    const parts = [zoneTitle(m.z, lang), m.deck.name, pick(lang, h.label.fr, h.label.en), pick(lang, s.fr, s.en)];
    if (zi && zi.issues.length) parts.push(zi.issues.map((i) => pick(lang, ISSUES[i.code].fr, ISSUES[i.code].en)).join(', '));
    return parts.join(' — ');
  };

  return (
    <svg className="profile" viewBox={`0 22 720 ${yK + 12}`} role="group" aria-label={pick(lang, 'Profil du navire : zones de travaux par pont', 'Ship profile: work zones by deck')}>
      <defs><clipPath id={clip}><path d={hull} /></clipPath></defs>
      <path className="line" d={`M 64 ${yD} V 50 H 186 V 62 H 208 V ${yD - 2}`} />
      <path className="line" d="M 100 50 V 30 H 128 V 50" />
      <path className="line" d={`M 250 ${yD - 3} v -6 h 72 v 6 M 350 ${yD - 4} v -6 h 72 v 6 M 450 ${yD - 5} v -6 h 72 v 6`} />
      <path className="line" d={`M 598 ${yD - 8} V 44 M 590 54 H 606`} />
      <path className="line" d={`M 46 ${yD + 0.68 * D} V ${yK} H 60 V ${yK - 0.14 * D}`} />
      <path className="hull" d={hull} />
      <g clipPath={`url(#${clip})`}>
        {lanes.map((deck, li) => { const y = top + pad + li * (lh + gap); return <rect key={deck.id} x="0" y={y} width="720" height={lh} fill="rgba(255,255,255,0.035)" />; })}
        {marks.map((m) => <rect key={'m' + m.z.id} className="mark-bg" x={m.x} y={m.y} width={m.w} height={m.h} rx="3" fill="#0d0d0f" />)}
      </g>
      {blocks.map((x) => <rect key={x} className="block" x={x} y={yK + 2} width="16" height="18" rx="1.5" />)}
      <path className="floor" d={`M 4 ${yK + 21} H 716`} />
      <g clipPath={`url(#${clip})`}>
        {marks.map((m) => {
          const zi = a.info.get(m.z.id), flag = zi && (zi.state === 'blocked' || zi.state === 'attention') ? zi.state : null;
          const label = describe(m);
          return (
            <g key={m.z.id} className={'pz hz-' + m.z.type + ' ' + m.z.status} role="button" tabIndex={0} aria-label={label}
              onClick={() => onOpen(m.z.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(m.z.id); } }}>
              <title>{label}</title>
              <rect className="mark" x={m.x} y={m.y} width={m.w} height={m.h} rx="3" />
              {flag && <circle className={'flag ' + flag} cx={m.x + m.w - dot - 1} cy={m.y + Math.min(m.h / 2, dot + 1)} r={dot} />}
              <rect className="hit" x={Math.min(m.x, m.x + m.w / 2 - 14)} y={m.y - 2} width={Math.max(m.w, 28)} height={m.h + 4} />
            </g>);
        })}
      </g>
    </svg>
  );
}
