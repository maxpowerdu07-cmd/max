import React, { Suspense, lazy, useCallback, useRef, useState } from 'react';
import { ChevronsUpDown } from 'lucide-react';
import { useApp } from '../lib/ctx.js';
import { HAZARDS, HAZARD_KEYS, ISSUES, STATUS, companyColor, companyList, zoneConflicts, zoneTitle } from '../lib/model.js';
import { pick } from '../lib/i18n.js';
import DeckSchematic, { KeyProfile, SheetTitle } from '../components/DeckSchematic.jsx';
import { useBox } from '../components/drawing/kit.jsx';
import Vessel3D from '../components/Vessel3D.jsx';
import ZonePanel from './ZonePanel.jsx';
import { HazardName, HazardTile, Mark, Menu, MenuItem, MenuLabel, MenuSep, Segmented, Sheet, useIsCompact } from '../components/ui.jsx';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Piping & plating 3D: loaded only when its view is opened.
const Piping = lazy(() => import('./Piping.jsx'));
// Zones are stored as percentages of the upright plan (x across, y along from the bow). On a wide stage
// the plan lies bow to the right, so a zone's box turns with it.
const place = (o, p) => (o === 'h' ? { left: 100 - p.y - p.h, top: p.x, width: p.h, height: p.w } : { left: p.x, top: p.y, width: p.w, height: p.h });

export default function PlanView() {
  const { ship, a, deck, zoneId, setZoneId, setDeckId, focusZone, findZone, planMode, setPlanMode, lang, tx, canEdit, can, actions, openSheet } = useApp();
  const compact = useIsCompact();
  const [tool, setTool] = useState(null);
  const [colorMode, setColorMode] = useState('hazard');
  const [deckMenu, setDeckMenu] = useState(null);
  const [preview, setPreview] = useState(null);
  const [colRef, col] = useBox();
  const [boxRef, box] = useBox();
  const stageRef = useRef(null);
  const setStage = useCallback((n) => { stageRef.current = n; boxRef(n); }, [boxRef]);
  const drag = useRef(null);
  const moved = useRef(false);

  const companies = companyList(deck.zones);
  const conflicts = zoneConflicts(deck.zones);
  const selF = findZone(zoneId);
  // Adding zones: the coordination, and company accounts (for their company). Moving one: whoever may edit it.
  const canAdd = can('zone.add');
  // Wide column: the GA layout, bow to the right. An imported plan image keeps the upright stage its zones
  // were placed on.
  const orient = deck.planImage ? 'img' : col.w >= 600 ? 'h' : 'v';

  function onStageClick(e) {
    if (moved.current) { moved.current = false; return; }
    if (!tool || !canAdd) { if (zoneId) setZoneId(null); return; }
    const r = stageRef.current.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    const [x, y] = orient === 'h' ? [fy * 100, 100 - fx * 100] : [fx * 100, fy * 100];
    actions.addZone(deck.id, tool, x, y);
    setTool(null);
  }
  function startDrag(e, z, mode) {
    if (!can('zone.update', z)) return;
    e.stopPropagation();
    if (mode === 'size') e.preventDefault();
    const r = stageRef.current.getBoundingClientRect();
    drag.current = { id: z.id, mode, o: orient, x0: e.clientX, y0: e.clientY, z: { x: z.x, y: z.y, w: z.w, h: z.h }, rw: r.width, rh: r.height, active: false };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function onDrag(e) {
    const d = drag.current; if (!d) return;
    if (!d.active && Math.abs(e.clientX - d.x0) < 4 && Math.abs(e.clientY - d.y0) < 4) return;
    d.active = true;
    const sx = ((e.clientX - d.x0) / d.rw) * 100, sy = ((e.clientY - d.y0) / d.rh) * 100, z = d.z;
    const [dx, dy] = d.o === 'h' ? [sy, -sx] : [sx, sy]; // across, along the plan
    if (d.mode === 'move') setPreview({ id: d.id, x: clamp(z.x + dx, 0, 100 - z.w), y: clamp(z.y + dy, 0, 100 - z.h) });
    // The grip sits at the bottom right of the zone; lying down, its right edge is the forward end.
    else if (d.o === 'h') { const y = clamp(z.y + dy, 0, z.y + z.h - 4); setPreview({ id: d.id, w: clamp(z.w + dx, 4, 100 - z.x), y, h: z.y + z.h - y }); }
    else setPreview({ id: d.id, w: clamp(z.w + dx, 4, 100 - z.x), h: clamp(z.h + dy, 4, 100 - z.y) });
  }
  function endDrag() {
    const d = drag.current; drag.current = null;
    if (d && d.active && preview && preview.id === d.id) { const { id, ...patch } = preview; actions.updateZone(id, patch); moved.current = true; setTimeout(() => { moved.current = false; }, 80); }
    setPreview(null);
  }
  function onZoneKey(e, z) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setZoneId(z.id); return; }
    if (!can('zone.update', z) || zoneId !== z.id) return;
    const step = e.shiftKey ? 5 : 1, map = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!map) return;
    e.preventDefault();
    const [dx, dy] = orient === 'h' ? [map[1], -map[0]] : map;
    actions.updateZone(z.id, { x: clamp(z.x + dx, 0, 100 - z.w), y: clamp(z.y + dy, 0, 100 - z.h) });
  }

  const hint = !canAdd
    ? tx('Lecture seule : touchez une zone pour voir sa fiche.', 'View only: tap a zone to see its details.')
    : tool ? tx('Touchez le plan pour placer la zone : ', 'Tap the plan to place the zone: ') + pick(lang, HAZARDS[tool].label.fr, HAZARDS[tool].label.en).toLowerCase() + '.'
      : tx('Choisissez un danger puis touchez le plan. Faites glisser une zone pour la déplacer.', 'Pick a hazard, then tap the plan. Drag a zone to move it.');

  return (
    <>
      <div className="page-head">
        <div><h1 className="t-large">{tx('Plan', 'Plan')}</h1><p className="page-sub">{planMode === 'pipes' ? tx('Tuyauterie et tôlerie 3D', 'Piping and plating 3D') : <>{ship.decks.length} {tx(ship.decks.length > 1 ? 'ponts' : 'pont', ship.decks.length > 1 ? 'decks' : 'deck')}, {a.rows.length} {tx('zones de travaux', 'work zones')}</>}</p></div>
        <Segmented value={planMode} onChange={(v) => { setPlanMode(v); setTool(null); }} label={tx('Vue', 'View')} options={[{ value: '2d', label: tx('Pont', 'Deck') }, { value: '3d', label: '3D' }, { value: 'pipes', label: tx('Tuyauterie', 'Piping') }]} />
      </div>

      {planMode === 'pipes' ? (
        <Suspense fallback={<div className="scene pp-wait" role="status">{tx('Chargement…', 'Loading…')}</div>}>
          <Piping />
        </Suspense>
      ) : (
        <div className="plan-wrap">
          <div ref={colRef} className="plan-col">
            {planMode === '2d' ? (<>
              <div className="plan-bar">
                <button type="button" className="deck-btn" aria-haspopup="menu" aria-label={tx('Pont : ', 'Deck: ') + deck.name} onClick={(e) => setDeckMenu(e.currentTarget)}>
                  <span>{deck.name}</span><ChevronsUpDown size={15} aria-hidden="true" />
                </button>
                <span className="grow" />
                <Segmented value={colorMode} onChange={setColorMode} label={tx('Couleur des zones', 'Zone colour')} options={[{ value: 'hazard', label: tx('Danger', 'Hazard') }, { value: 'company', label: tx('Entreprise', 'Company') }]} />
              </div>
              {canAdd && (
                <div className="tools" role="group" aria-label={tx('Ajouter une zone', 'Add a zone')}>
                  {HAZARD_KEYS.map((k) => (
                    <button key={k} type="button" className="tool" aria-pressed={tool === k} onClick={() => setTool(tool === k ? null : k)}>
                      <HazardTile type={k} />{pick(lang, HAZARDS[k].label.fr, HAZARDS[k].label.en)}
                    </button>))}
                </div>)}
              <p className="plan-hint" aria-live="polite">{hint}</p>
              {conflicts.length > 0 && (
                <div className="banner" role="status">
                  <Mark kind="stop" />
                  <div>
                    <strong>{conflicts.length > 1 ? conflicts.length + tx(' conflits de travaux', ' work conflicts') : tx('Conflit de travaux', 'Work conflict')}</strong>
                    {conflicts.map((c, i) => <p key={i}>{zoneTitle(c.z1, lang)} ↔ {zoneTitle(c.z2, lang)}{lang === 'bi' ? ' : ' : ': '}{pick(lang, c.rule.fr, c.rule.en).toLowerCase()}.</p>)}
                  </div>
                </div>)}
              <div className={'plan-sheet ' + orient}>
                {orient === 'h' && <KeyProfile ship={ship} deck={deck} lang={lang} w={box.w} />}
                <div ref={setStage} className={'plan-stage ' + orient + (tool ? ' placing' : '')} onClick={onStageClick}>
                  {deck.planImage ? <img src={deck.planImage} alt={tx('Plan importé du pont ', 'Imported plan of ') + deck.name} /> : <DeckSchematic deck={deck} ship={ship} a={a} lang={lang} w={box.w} h={box.h} orient={orient} />}
                  {deck.zones.map((z) => {
                    const p = preview && preview.id === z.id ? { ...z, ...preview } : z;
                    const zi = a.info.get(z.id), isSel = zoneId === z.id;
                    const flag = zi && (zi.state === 'blocked' || zi.state === 'attention') ? zi.state : null;
                    const color = colorMode === 'company' && z.company ? companyColor(z.company, companies) : null;
                    const issue = zi && zi.issues.length ? ISSUES[zi.issues[0].code] : null;
                    const label = zoneTitle(z, lang) + ', ' + pick(lang, HAZARDS[z.type].label.fr, HAZARDS[z.type].label.en) + (z.company ? ', ' + z.company : '') + (issue ? ', ' + pick(lang, issue.fr, issue.en) : '');
                    // The label goes inside when it fits, else outside on a leader, towards the middle of the plan.
                    const q = place(orient, p), pw = (q.width / 100) * box.w, ph = (q.height / 100) * box.h;
                    const meta = [
                      colorMode === 'company' && z.company ? <span key="c">{z.company}</span> : null,
                      issue ? <span key="i" className={zi.sev >= 2 ? 'bad' : undefined}>{pick(lang, issue.sfr, issue.sen)}</span> : null,
                      zi && zi.occupants.length > 0 ? <span key="o">{zi.occupants.length} {tx('en zone', 'inside')}</span> : null,
                    ].filter(Boolean).flatMap((x, i) => (i ? [', ', x] : [x]));
                    const inside = pw >= 64 && ph >= 21, showMeta = meta.length > 0 && (!inside || ph >= 36);
                    const out = inside ? '' : ' out' + ((q.left + q.width / 2) / 100 * box.w > box.w / 2 ? ' r' : '') + ((q.top / 100) * box.h < 36 ? ' below' : '');
                    return (
                      <div key={z.id} role="button" tabIndex={0} aria-pressed={isSel} aria-label={label}
                        className={'zone hz-' + z.type + ' ' + z.status + (isSel ? ' sel' : '') + (can('zone.update', z) ? ' editable' : '') + (flag ? ' flag' : '') + (flag === 'blocked' ? ' blocked' : '')}
                        style={{ left: q.left + '%', top: q.top + '%', width: q.width + '%', height: q.height + '%', ...(color ? { '--hz': color } : null) }}
                        onPointerDown={(e) => startDrag(e, z, 'move')} onPointerMove={onDrag} onPointerUp={endDrag} onPointerCancel={endDrag}
                        onClick={(e) => { e.stopPropagation(); if (moved.current) { moved.current = false; return; } setZoneId(z.id); }}
                        onKeyDown={(e) => onZoneKey(e, z)}>
                        <span className={'zl' + out} aria-hidden="true">
                          <span className="zl-t">{flag && <Mark kind={flag === 'blocked' ? 'stop' : 'warn'} />}<span>{zoneTitle(z, lang)}</span></span>
                          {showMeta && <span className="zl-m">{meta}</span>}
                        </span>
                        {isSel && can('zone.update', z) && <span className="zone-grip" aria-hidden="true" onPointerDown={(e) => startDrag(e, z, 'size')} onPointerMove={onDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onClick={(e) => e.stopPropagation()} />}
                      </div>);
                  })}
                </div>
                {orient !== 'h' && box.w > 0 && <SheetTitle ship={ship} a={a} deck={deck} lang={lang} w={box.w} />}
              </div>
              <div className="plan-foot">
                <div className="legend">
                  {colorMode === 'company'
                    ? (companies.length ? companies.map((c) => <span key={c}><span className="swatch" style={{ '--c': companyColor(c, companies) }} aria-hidden="true" />{c}</span>) : <span>{tx('Aucune entreprise renseignée sur ce pont.', 'No company set on this deck.')}</span>)
                    : HAZARD_KEYS.map((k) => <span key={k}><HazardTile type={k} /><HazardName type={k} lang={lang} /></span>)}
                  <span><Mark kind="stop" />{tx('Bloqué', 'Blocked')}</span>
                  <span><Mark kind="warn" />{tx('À régulariser', 'To sort out')}</span>
                </div>
                <div className="legend" style={{ marginTop: 6 }}>
                  {[['progress', 'ln'], ['planned', 'ln dash'], ['done', 'ln faint']].map(([k, c]) => <span key={k}><span className={c} aria-hidden="true" />{pick(lang, STATUS[k].fr, STATUS[k].en)}</span>)}
                </div>
              </div>
            </>) : (
              <Vessel3D ship={ship} lang={lang} tx={tx} selectedId={zoneId} deckId={deck.id} onSelect={focusZone} />
            )}
          </div>

          {!compact && (
            <div className="insp-col card">
              {selF
                ? <ZonePanel key={selF.zone.id} zone={selF.zone} deck={selF.deck} onClose={() => setZoneId(null)} />
                : <div className="insp-empty"><p>{tx('Touchez une zone pour voir son permis, ses tests, son registre d’accès et ses équipements.', 'Tap a zone to see its permit, tests, access register and equipment.')}</p></div>}
            </div>)}
        </div>
      )}

      {compact && selF && planMode !== 'pipes' && (
        <Sheet nonmodal detent icon={<HazardTile type={selF.zone.type} />} title={zoneTitle(selF.zone, lang)} sub={[selF.zone.company, selF.deck.name].filter(Boolean).join(', ')}
          closeLabel={tx('Fermer la fiche', 'Close the zone')} onClose={() => setZoneId(null)}>
          <ZonePanel key={selF.zone.id} zone={selF.zone} deck={selF.deck} inSheet />
        </Sheet>)}

      {deckMenu && (
        <Menu anchor={deckMenu} align="start" label={tx('Ponts', 'Decks')} onClose={() => setDeckMenu(null)}>
          <MenuLabel>{tx('Ponts', 'Decks')}</MenuLabel>
          {ship.decks.map((d) => <MenuItem key={d.id} role="menuitemradio" checked={d.id === deck.id} sub={d.zones.length + ' ' + tx('zones', 'zones')} onSelect={() => setDeckId(d.id)}>{d.name}</MenuItem>)}
          {canEdit && <>
            <MenuSep />
            <MenuItem onSelect={() => openSheet({ kind: 'deck', deckId: deck.id })}>{tx('Modifier ce pont', 'Edit this deck')}</MenuItem>
            <MenuItem onSelect={actions.addDeck}>{tx('Nouveau pont', 'New deck')}</MenuItem>
            <MenuItem onSelect={() => actions.pickPlanImage(deck.id)} sub={tx('Photo ou scan du plan de ce pont', 'Photo or scan of this deck’s plan')}>{tx('Importer le plan du pont', 'Import the deck plan')}</MenuItem>
            <MenuItem onSelect={actions.startAi} sub={tx('Crée les ponts à partir du plan général', 'Creates decks from the general arrangement')}>{tx('Lire un plan avec l’IA', 'Read a plan with AI')}</MenuItem>
            {deck.planImage && <MenuItem onSelect={() => actions.clearPlanImage(deck.id)}>{tx('Retirer l’image du plan', 'Remove the plan image')}</MenuItem>}
            {ship.decks.length > 1 && <MenuItem danger onSelect={() => actions.removeDeck(deck.id)}>{tx('Supprimer ce pont', 'Delete this deck')}</MenuItem>}
          </>}
        </Menu>)}
    </>
  );
}
