// The ship in 3D: the solid model of scene/ship3d.js, the plates of the active zones over it, and the tools that
// cut her open, turn her and hide a hazard. A plate, or the zone itself, opens the zone. Loaded with its view.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HAZARDS, HAZARD_KEYS, ISSUES, zoneTitle } from '../lib/model.js';
import { pick, localeOf } from '../lib/i18n.js';
import { usePalette } from '../lib/palette.js';
import { prefersReducedMotion } from '../lib/platform.js';
import { PLATE_H, plateOf, plateTone, plateWidth } from '../lib/plate.js';
import { zoneMetres } from '../lib/geo.js';
import { deckOf, frameOf, profilePlace } from './drawing/frame.js';
import { between } from './drawing/layout.js';
import { caps, textW } from './drawing/kit.jsx';
import { ShipViewer } from './scene/ship3d.js';
import { Callouts } from './scene/callouts.js';
import { HazardTile, Segmented, ZonePlate, useIsCompact } from './ui.jsx';

const NAMED = new Set(['room', 'cabin', 'mach', 'tank', 'void']);
// The rooms a cut opens on each side: those nothing stands between them and the plating.
function openRooms(ship, lang, size) {
  const out = [];
  ship.decks.forEach((deck) => {
    const d = deckOf(ship, deck); if (d.exterior || d.z0 == null || d.key === 'bridge') return;
    const list = d.rooms.filter((r) => r.k !== 'line' && r.k !== 'open' && r.k !== 'equip').map((r) => ({ r, b: r.box }));
    list.forEach(({ r, b }, i) => {
      if (!NAMED.has(r.k)) return;
      const x = (b.x0 + b.x1) / 2;
      [-1, 1].forEach((side) => {
        const y = side > 0 ? b.y1 : b.y0;
        if (y * side < 1 || list.some((o) => o.b.x0 < x && o.b.x1 > x && side * (side > 0 ? o.b.y1 : o.b.y0) > y * side + 0.3)) return;
        const texts = [pick(lang, r.fr, r.en), r.sn].filter(Boolean).map((t) => caps(t, lang)).map((t) => [t, textW(t, size)]);
        out.push({ id: deck.id + '.' + i + (side > 0 ? 's' : 'p'), side, a: [b.x0, y, d.z1 - 0.2], b: [b.x1, y, d.z1 - 0.2], h: d.z1 - d.z0 - 0.2, size: b.x1 - b.x0, texts });
      });
    });
  });
  return out;
}

/** `bar`: where the tools go on a wide screen (the bar of the plan, views/Plan.jsx); without it they lie over the view. */
export default function Vessel3D({ ship, a, lang, tx, selectedId, deckId, onSelect, bar = null }) {
  const mount = useRef(null), over = useRef(null), viewer = useRef(null), marks = useRef(null), open = useRef(onSelect);
  open.current = onSelect;
  const compact = useIsCompact(), palette = usePalette();
  const [closed, setClosed] = useState(false);
  const [names, setNames] = useState(true);
  const [hide, setHide] = useState({});
  const [failed, setFailed] = useState(false);

  const size = compact ? 11 : 12.5;
  const all = ship.decks.flatMap((deck) => deck.zones.filter((z) => z.status !== 'done' && !hide[z.type]).map((zone) => ({ zone, deck, zi: a.info.get(zone.id), plate: plateOf(zone, deck) })));
  // On a phone only the zones that need something keep a plate, as on the profile.
  const plates = all.filter(({ zone, zi }) => !compact || zone.id === selectedId || (zi && zi.issues.length > 0));
  const shipSig = JSON.stringify([ship.id, ship.model, ship.name, ship.dock, ship.decks.map((d) => [d.id, d.geo, d.layout, d.aiRooms ? d.aiRooms.length : 0])]);
  const zoneSig = JSON.stringify([shipSig, all.map(({ zone: z, plate }) => [z.id, z.type, z.x, z.y, z.w, z.h, z.status, plate])]);
  const rooms = useMemo(() => openRooms(ship, lang, 10.5), [shipSig, lang]);
  const fr = frameOf(ship);
  const clashes = a.conflicts.filter((c) => !hide[c.z1.type] && !hide[c.z2.type]).map((c) => {
    const d = deckOf(ship, c.deck), box = (z) => { const f = zoneMetres(fr.m, z); return { l: f.x0, t: f.y0, w: f.x1 - f.x0, h: f.y1 - f.y0 }; }, [f, t] = between(box(c.z1), box(c.z2)), z = (d.z0 || 0) + 1.2, gap = Math.hypot(t[0] - f[0], t[1] - f[1]);
    return { id: c.z1.id + c.z2.id, from: [...f, z], to: [...t, z], text: tx('Conflit', 'Conflict') + (gap ? ' ' + gap.toLocaleString(localeOf(lang), { maximumFractionDigits: 1 }) + ' m' : '') };
  });

  useEffect(() => {
    let v;
    try { v = new ShipViewer(mount.current, { reducedMotion: prefersReducedMotion(), onPick: (id) => open.current(id), onDrawn: () => marks.current && marks.current.place() }); } catch (e) { setFailed(true); return undefined; }
    viewer.current = v; marks.current = new Callouts(v, over.current);
    if (import.meta.env.DEV) window.__ship3d = v;
    return () => { marks.current = null; viewer.current = null; v.dispose(); };
  }, []);
  useEffect(() => { const v = viewer.current; if (v) v.room = compact ? { top: 104, bottom: 44 } : { top: 48, bottom: 48 }; }, [compact]);
  // She is first seen from the side where something is wrong.
  useEffect(() => {
    const v = viewer.current; if (!v) return;
    const lean = all.reduce((m, { zone, zi }) => { const f = zoneMetres(fr.m, zone); return m + (zi ? zi.sev : 0) * (f.y0 + f.y1); }, 0);
    v.setShip(ship, lean < -0.5 ? -1 : 1); v.view('quarter', 0);
  }, [shipSig]);
  useEffect(() => { const v = viewer.current; if (v) v.setPalette(); }, [palette]);
  useEffect(() => { const v = viewer.current; if (v) v.setClosed(closed); }, [closed]);
  useEffect(() => { const v = viewer.current; if (v) v.setDeck(deckId); }, [shipSig, deckId]);
  useEffect(() => { const v = viewer.current; if (v) v.setZones(all, selectedId); }, [zoneSig, selectedId]);
  useEffect(() => {
    if (!marks.current) return;
    marks.current.set({
      plates: plates.map(({ zone, deck, zi, plate }) => ({ id: zone.id, h: size * PLATE_H, w: plateWidth(plate, size, { tone: plateTone(zi), count: zi ? zi.occupants.length : 0 }), up: profilePlace(ship, deck, zone).at[1] >= (fr.ga ? 9 : fr.D / 2) })),
      clashes, names: names ? rooms : [],
    });
  });

  const tools = (
    <>
      <Segmented value={closed ? 'out' : 'in'} onChange={(v) => setClosed(v === 'out')} label={tx('Coque', 'Hull')} options={[{ value: 'in', label: tx('Écorché', 'Cutaway') }, { value: 'out', label: tx('Extérieur', 'Outside') }]} />
      <Segmented value={null} onChange={(v) => viewer.current && viewer.current.view(v, 420)} label={tx('Point de vue', 'Viewpoint')} options={[{ value: 'quarter', label: tx('Trois quarts', 'Three-quarter') }, { value: 'side', label: tx('Profil', 'Side') }, { value: 'top', label: tx('Dessus', 'Above') }, { value: 'below', label: tx('Dessous', 'Below') }]} />
    </>);

  return (
    <div className="v3">
      {bar ? createPortal(tools, bar) : <div className="v3-tools">{tools}</div>}
      <div className="v3-view">
        <div className="scene" ref={mount} role="img" aria-label={tx('Vue 3D de ', '3D view of ') + ship.name + ', ' + all.length + tx(' zones actives : ', ' active zones: ') + all.map(({ zone }) => zoneTitle(zone, lang)).join(', ')} />
        {failed && <div className="scene-fail">{tx('La vue 3D n’est pas disponible sur cet appareil. Le plan 2D reste complet.', '3D isn’t available on this device. The 2D plan has everything.')}</div>}
        <div className="v3-over" ref={over} hidden={failed}>
          {rooms.map((r) => <span key={r.id} className="v3-name" data-name={r.id} aria-hidden="true" />)}
          <svg className="v3-lead" aria-hidden="true"><path className="sh-clash" data-red="" /><path className="sh-leader" data-leads="" /><path className="sh-dot" data-dots="" /></svg>
          {clashes.map((c) => <span key={c.id} className="clash" data-clash={c.id} aria-hidden="true">{c.text}</span>)}
          {plates.map(({ zone, deck, zi, plate }) => {
            const is = zi && zi.issues[0], label = plate + ', ' + zoneTitle(zone, lang) + (is ? ', ' + pick(lang, ISSUES[is.code].fr, ISSUES[is.code].en) : '');
            return <button key={zone.id} type="button" className="plate-btn" data-plate={zone.id} style={{ fontSize: size }} aria-pressed={zone.id === selectedId} aria-label={label} title={label} onClick={() => onSelect(zone.id)}><ZonePlate zone={zone} deck={deck} zi={zi} people /></button>;
          })}
        </div>
      </div>
      <div className="v3-keys" role="group" aria-label={tx('Dangers affichés', 'Hazards shown')}>
        {HAZARD_KEYS.map((k) => (
          <button key={k} type="button" className={'v3-key hz-' + k} aria-pressed={!hide[k]} onClick={() => setHide({ ...hide, [k]: !hide[k] })}>
            <HazardTile type={k} />{pick(lang, HAZARDS[k].label.fr, HAZARDS[k].label.en)}
          </button>))}
        <button type="button" className="v3-key" aria-pressed={names} onClick={() => setNames(!names)}>{tx('Noms des locaux', 'Room names')}</button>
      </div>
    </div>);
}
