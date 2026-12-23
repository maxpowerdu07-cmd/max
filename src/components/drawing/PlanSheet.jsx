// The general arrangement as one sheet: the profile, then every deck from top to bottom on the same frames and
// at the same scale, so a tank under the engine room lies under it on the sheet. The frame scale stays at the
// top and the deck names stay at the right while the sheet moves. A phone shows one deck at a time, upright,
// the bow at the top.
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { useApp } from '../../lib/ctx.js';
import { localeOf } from '../../lib/i18n.js';
import { prefersReducedMotion } from '../../lib/platform.js';
import { Mark } from '../ui.jsx';
import DeckStage from './DeckStage.jsx';
import { FLOOR, deckOf, decksDown, frameOf, profilePlace } from './frame.js';
import { useBox } from './kit.jsx';
import { FrameScale, Profile, SideScale } from './Ship.jsx';

const SIDE = 128, PAD = 14, RULER = 26, SKY = 14, ROOM = 30; // ROOM: clear height above and below a deck

// The level of a deck above the base line, as on the drawing: +9,10 m.
export const levelText = (d, lang) => (d.z0 == null || d.exterior ? '' : (d.z0 > 0 ? '+' : '') + d.z0.toLocaleString(localeOf(lang), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m');
// The worst sign among the zones of a deck.
function deckMark(deck, a) {
  let k = null;
  deck.zones.forEach((z) => { const st = a.info.get(z.id).state; if (st === 'blocked') k = 'stop'; else if (st === 'attention' && k !== 'stop') k = 'warn'; });
  return k;
}
// Labels at their heights, moved apart so that none covers another. items: [{ y }], from top to bottom.
function spread(items, gap, lo, hi) {
  const ys = items.map((i) => i.y);
  for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + gap);
  const over = ys.length ? ys[ys.length - 1] - hi : 0;
  if (over > 0) { ys[ys.length - 1] -= over; for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - gap); }
  return items.map((i, k) => ({ ...i, at: Math.max(lo, ys[k]) }));
}

function useZones(ship, a, colorOf) {
  return useMemo(() => a.rows.map(({ zone, deck }) => ({ zone, place: profilePlace(ship, deck, zone), color: colorOf(zone) })), [ship, a, colorOf]);
}

export default function PlanSheet({ zoom, tool, onPlaced, colorOf, viewId, onView, target }) {
  const { ship, a, lang, tx, zoneId } = useApp();
  const uid = useId().replace(/:/g, ''), [boxRef, box] = useBox(), scroller = useRef(null), rows = useRef({});
  const fr = frameOf(ship), decks = useMemo(() => decksDown(ship), [ship]), zones = useZones(ship, a, colorOf);
  const s = box.w ? ((box.w - SIDE - 2 * PAD) / (fr.x1 - fr.x0)) * zoom : 0, ox = PAD - fr.x0 * s, W = (fr.x1 - fr.x0) * s + 2 * PAD;
  const profileH = (fr.top - FLOOR) * s + SKY + 12, oy = SKY + fr.top * s;
  const height = (d, deck) => (deck.planImage ? Math.min(640, box.w * 0.9) * zoom : (d.y1 - d.y0) * s + 2 * ROOM);
  const cur = decks.find((d) => d.id === viewId), level = cur && !cur.planImage ? deckOf(ship, cur) : null;
  const jump = (el, top, smooth = true) => el.scrollTo({ top: Math.max(0, top), behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' });
  const setRef = (el) => { scroller.current = el; boxRef(el); };

  // Brings a deck, or a zone of it, into view: at once when the sheet opens, else by sliding there.
  const shown = useRef(null);
  useLayoutEffect(() => {
    const el = scroller.current; if (!el || !s || !target) return;
    const key = target.key; if (shown.current === key) return;
    const first = shown.current === null; shown.current = key;
    const row = rows.current[target.deckId]; if (!row) { if (target.top) jump(el, 0, !first); return; }
    if (!target.zoneId) { jump(el, row.offsetTop - RULER, !first); return; }
    const deck = decks.find((d) => d.id === target.deckId), z = deck && deck.zones.find((x) => x.id === target.zoneId); if (!z) return;
    const node = row.querySelector('[data-zone="' + CSS.escape(z.id) + '"]'); if (!node) return;
    const r = node.getBoundingClientRect(), e = el.getBoundingClientRect(), mid = r.top + r.height / 2 - e.top;
    if (mid < RULER + 30 || mid > el.clientHeight - 40 || first) jump(el, el.scrollTop + mid - el.clientHeight / 2, !first);
    const left = r.left - e.left, right = r.right - e.left;
    if (left < 10 || right > el.clientWidth - SIDE) el.scrollLeft += (left + right) / 2 - (el.clientWidth - SIDE) / 2;
  }, [target, s, decks]);

  // The deck under the top of the view gives its name to the tool bar and its level to the profile.
  useEffect(() => {
    const el = scroller.current; if (!el || !s) return undefined;
    let raf = 0;
    const look = () => {
      raf = 0;
      // The deck in hand when it is in view, else the row nearest the middle; the profile counts as a row.
      const top = el.scrollTop + RULER, mid = (top + el.scrollTop + el.clientHeight) / 2, first = decks[0] && rows.current[decks[0].id];
      const mine = target && target.deckId && rows.current[target.deckId], seen = (r) => { const c = r.offsetTop + r.offsetHeight / 2; return c > top && c < el.scrollTop + el.clientHeight; };
      if (mine && seen(mine)) { onView(target.deckId); return; }
      let id = null, best = first ? Math.abs((RULER + first.offsetTop) / 2 - mid) : Infinity;
      decks.forEach((d) => { const r = rows.current[d.id]; if (!r) return; const gap = Math.abs(r.offsetTop + r.offsetHeight / 2 - mid); if (gap < best) { best = gap; id = d.id; } });
      onView(el.scrollTop < 40 ? null : id);
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(look); };
    look(); el.addEventListener('scroll', on, { passive: true });
    return () => { el.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, [s, decks, onView, target]);

  const go = (id) => jump(scroller.current, rows.current[id].offsetTop - RULER);
  const stops = s ? spread(decks.map((deck) => { const d = deckOf(ship, deck); return { deck, y: d.exterior ? oy + 8 : oy - ((d.z0 ?? 0) + 0.2) * s }; }), 21, SKY + 10, profileH - 10) : [];
  return (
    <div ref={setRef} className="ps" tabIndex={0} role="group" aria-label={tx('Plan général, ', 'General arrangement, ') + ship.name}>
      {s > 0 && (
        <div className="ps-sheet" style={{ width: W + SIDE }}>
          <div className="ps-ruler" aria-hidden="true"><svg className="sh" width={W} height={RULER}><FrameScale fr={fr} s={s} ox={ox} y={RULER - 1} up /></svg><span className="ps-unit">{fr.ga ? tx('couples', 'frames') : tx('mètres', 'metres')}</span></div>
          <div className="ps-row" style={{ height: profileH }}>
            <h2 className="draw-name ps-title">{tx('Profil', 'Profile')}</h2>
            <svg className="sh" width={W} height={profileH} viewBox={`0 0 ${W} ${profileH}`} aria-hidden="true"><Profile uid={uid} fr={fr} s={s} ox={ox} oy={oy} zones={zones} level={level && level.z0 != null ? [level.z0, level.z1] : null} /></svg>
            <div className="ps-side levels" style={{ width: SIDE }}>
              {stops.map(({ deck, at }) => { const k = deckMark(deck, a); return (
                <button key={deck.id} type="button" className="ps-level" aria-current={deck.id === viewId ? 'true' : undefined} style={{ top: at - 10 }} onClick={() => go(deck.id)}><span>{deck.name}</span>{k ? <Mark kind={k} /> : deck.zones.length > 0 && <em>{deck.zones.length}</em>}</button>); })}
            </div>
          </div>
          {decks.map((deck) => {
            const d = deckOf(ship, deck), H = height(d, deck), img = !!deck.planImage, iw = (H * 200) / 280, n = deck.zones.length;
            return (
              <div key={deck.id} ref={(el) => { if (el) rows.current[deck.id] = el; else delete rows.current[deck.id]; }} className={'ps-row' + (deck.zones.some((z) => z.id === zoneId) ? ' on' : '')} style={{ height: H }}>
                <div className="ps-draw" style={{ width: W, paddingLeft: img ? Math.max(0, (W - iw) / 2) : 0 }}>
                  <DeckStage deck={deck} o={img ? 'img' : 'h'} W={img ? iw : W} H={H} s={s} ox={ox} oy={img ? 0 : ROOM - d.y0 * s} tool={tool} onPlaced={onPlaced} colorOf={colorOf} />
                </div>
                <div className="ps-side" style={{ width: SIDE, paddingTop: img ? undefined : ROOM - 2 + (-d.y0 - d.hb) * s }}>
                  <h2 className="draw-name">{deck.name}</h2>
                  <p className="num">{levelText(d, lang)}</p>
                  {n > 0 && <p>{n} {tx(n > 1 ? 'zones' : 'zone', n > 1 ? 'zones' : 'zone')}</p>}
                </div>
              </div>);
          })}
        </div>)}
    </div>);
}

// One deck on a phone: a small profile that shows its level, then the deck upright beside the frame scale.
export function PlanUpright({ deck, tool, onPlaced, colorOf }) {
  const { ship, a } = useApp();
  const uid = useId().replace(/:/g, ''), [ref, box] = useBox(), zones = useZones(ship, a, colorOf), W = box.w;
  const fr = frameOf(ship), d = deckOf(ship, deck), img = !!deck.planImage, half = Math.max(d.hb, d.exterior && fr.ga ? 10.1 : 0);
  const k = W ? (W - 20) / (fr.x1 - fr.x0) : 0, kx = 10 - fr.x0 * k, ky = 8 + fr.top * k, kh = (fr.top - FLOOR) * k + 16;
  const s = W ? (W - 46 - 10) / (2 * half) : 0, y0 = 26, oy = y0 + d.x1 * s, H = (d.x1 - d.x0) * s + y0 + 26;
  return (
    <div ref={ref} className="pu">
      {W > 0 && <svg className="sh pu-key" width={W} height={kh} viewBox={`0 0 ${W} ${kh}`} aria-hidden="true"><Profile uid={uid} fr={fr} s={k} ox={kx} oy={ky} zones={zones} level={d.z0 != null ? [d.z0, d.z1] : null} /></svg>}
      {W > 0 && (img
        ? <DeckStage deck={deck} o="img" W={W} H={(W * 280) / 200} s={1} ox={0} oy={0} tool={tool} onPlaced={onPlaced} colorOf={colorOf} />
        : <div className="pu-deck" style={{ height: H }}>
            <svg className="sh pu-scale" width="46" height={H} aria-hidden="true"><SideScale fr={fr} s={s} oy={oy} x={8} /></svg>
            <DeckStage deck={deck} o="v" W={W} H={H} s={s} ox={46 + (W - 56) / 2} oy={oy} tool={tool} onPlaced={onPlaced} colorOf={colorOf} />
          </div>)}
    </div>);
}
