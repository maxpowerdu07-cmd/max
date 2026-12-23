// The profile sheet: the ship standing in the dock, every active work zone filled in its place, and the plates
// of the zones around the ship with a leader to what they name. A plate opens its zone, except on a printed
// page (no `onOpen`). On a phone only the zones that need something keep a plate; the others are in the
// registers.
import React, { useId, useMemo } from 'react';
import { HAZARDS, HAZARD_KEYS, ISSUES, zoneTitle } from '../../lib/model.js';
import { pick } from '../../lib/i18n.js';
import { PLATE_H, plateOf, plateTone, plateWidth } from '../../lib/plate.js';
import { HazardTile, ZonePlate } from '../ui.jsx';
import { FLOOR, frameOf, profilePlace } from './frame.js';
import { rows } from './layout.js';
import { FrameScale, Profile } from './Ship.jsx';

const PAD = 10;

// The scale and the place of the ship in a W × H sheet (H is worked out when it is not given), and the plates.
function layProfile({ ship, items, W, H, size }) {
  const fr = frameOf(ship), h = size * PLATE_H, len = fr.x1 - fr.x0;
  const low = items.filter((i) => i.place.at[1] < (fr.ga ? 9 : fr.D / 2)), high = items.filter((i) => !low.includes(i));
  const at = (list, s, ox) => list.map((i) => ({ ...i, c: ox + i.place.at[0] * s }));
  const sw = (W - 2 * PAD) / len, ruler = 27;
  const lowRows = (s, ox) => rows(at(low, s, ox), PAD, W - PAD);
  let s = sw, ox = PAD - fr.x0 * sw, lr = lowRows(s, ox);
  const deep = () => ruler + (lr.length ? (Math.max(...lr.map((i) => i.row)) + 1) * (h + 9) + 5 : 0) + 8;
  // Without a drawing of its own a vessel has no sky to put plates in: a row is kept free above the hull.
  const sky = fr.ga || !high.length ? 8 : h + 34;
  if (H) { s = Math.min(sw, (H - deep() - sky) / (fr.top - FLOOR)); ox = (W - s * (fr.x0 + fr.x1)) / 2; lr = lowRows(s, ox); }
  const oy = sky + fr.top * s, floor = oy - FLOOR * s, height = H || Math.ceil(floor + deep());
  const plates = lr.map((i) => ({ ...i, h, y: floor + ruler + 5 + i.row * (h + 9), top: true }));
  // Above the main deck: over the crane and the hull aft, or in the sky forward of the mast.
  const aft = high.filter((i) => !fr.ga || i.place.at[0] < 45), fwd = high.filter((i) => !aft.includes(i));
  const put = (list, lo, hi, base) => rows(at(list, s, ox), lo, Math.max(lo + 60, hi)).forEach((i) => plates.push({ ...i, h, y: base - h - i.row * (h + 9), top: false }));
  put(aft, PAD, fr.ga ? ox + 45 * s : W - PAD, fr.ga ? oy - 28.6 * s : oy - (fr.D * 1.22 + 0.4) * s - 18);
  put(fwd, ox + 56 * s, W - PAD, oy - 28 * s);
  plates.forEach((p) => {
    p.y = Math.max(4, p.y);
    p.to = [ox + p.place.at[0] * s, oy - p.place.at[1] * s];
    p.from = [Math.max(p.x + 6, Math.min(p.x + p.w - 6, p.to[0])), p.top ? p.y : p.y + p.h];
  });
  return { fr, s, ox, oy, floor, W, H: height, plates };
}

// The fills of the drawing and what they mean.
export const HazardKeys = ({ lang, className }) => (
  <div className={className}>{HAZARD_KEYS.map((k) => <span key={k}><HazardTile type={k} />{pick(lang, HAZARDS[k].label.fr, HAZARDS[k].label.en)}</span>)}</div>);

// `bare`: the drawing alone, for a page that gives its title and its keys itself.
export default function ProfileSheet({ ship, a, lang, W, H, compact, onOpen, bare }) {
  const uid = useId().replace(/:/g, ''), size = compact ? 11 : W < 760 ? 11.5 : 13;
  const zones = useMemo(() => a.rows.map(({ zone, deck }) => ({ zone, deck, zi: a.info.get(zone.id), place: profilePlace(ship, deck, zone) })), [ship, a]);
  const items = useMemo(() => zones.filter(({ zone, zi }) => zone.status !== 'done' && (!compact || zi.issues.length > 0)).map((z) => {
    const text = plateOf(z.zone, z.deck);
    return { ...z, text, w: plateWidth(text, size, { tone: plateTone(z.zi), count: z.zi.occupants.length }) };
  }), [zones, compact, size]);
  if (!W) return null;
  const L = layProfile({ ship, items, W, H, size });
  return (
    <div className="prof" style={{ height: L.H }}>
      <svg className="sh" width={W} height={L.H} viewBox={`0 0 ${W} ${L.H}`} aria-hidden="true" data-ship={[L.s, L.ox, L.oy].join(' ')}>
        <Profile uid={uid} fr={L.fr} s={L.s} ox={L.ox} oy={L.oy} zones={zones} />
        <FrameScale fr={L.fr} s={L.s} ox={L.ox} y={L.floor + 8} />
        <path className="sh-leader" d={L.plates.map((p) => `M${p.from.map((v) => v.toFixed(1)).join(' ')}L${p.to.map((v) => v.toFixed(1)).join(' ')}`).join('')} />
        {L.plates.map((p) => <circle key={p.zone.id} className="sh-dot" cx={p.to[0]} cy={p.to[1]} r="2.6" />)}
      </svg>
      {L.plates.map(({ zone, deck, zi, x, y }) => {
        const is = zi.issues[0], label = plateOf(zone, deck) + ', ' + zoneTitle(zone, lang) + (is ? ', ' + pick(lang, ISSUES[is.code].fr, ISSUES[is.code].en) : '');
        const at = { left: x, top: y, fontSize: size }, plate = <ZonePlate zone={zone} deck={deck} zi={zi} people />;
        return onOpen
          ? <button key={zone.id} type="button" className="plate-btn" style={at} aria-label={label} title={label} onClick={() => onOpen(zone.id)}>{plate}</button>
          : <span key={zone.id} className="plate-btn still" style={at}>{plate}</span>;
      })}
      {!bare && !compact && <span className="draw-name prof-name">{pick(lang, 'Profil', 'Profile')}</span>}
      {!bare && !compact && <HazardKeys lang={lang} className="prof-key legend" />}
    </div>);
}
