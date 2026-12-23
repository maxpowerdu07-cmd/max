// The plan: the general arrangement with its work zones, the same ship in 3D, or its piping. Beside the
// drawing, the permit of the zone in hand, or the list of the zones deck by deck.
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Maximize2, Minus, Plus } from 'lucide-react';
import { useApp } from '../lib/ctx.js';
import { useKept } from '../lib/hot.js';
import { HAZARDS, HAZARD_KEYS, companyColor, companyList, zoneTitle } from '../lib/model.js';
import { pick } from '../lib/i18n.js';
import { plateOf } from '../lib/plate.js';
import PlanSheet, { PlanUpright, levelText } from '../components/drawing/PlanSheet.jsx';
import { deckOf, decksDown } from '../components/drawing/frame.js';
import ZonePanel from './ZonePanel.jsx';
import { HazardTile, Mark, Menu, MenuItem, MenuLabel, MenuSep, Segmented, Sheet, ZonePlate, useIsCompact } from '../components/ui.jsx';

// The two 3D views are loaded only when they are opened.
const Vessel3D = lazy(() => import('../components/Vessel3D.jsx'));
const Piping = lazy(() => import('./Piping.jsx'));
const ZOOMS = [1, 1.35, 1.8, 2.4, 3];

export default function PlanView() {
  const { ship, a, deck, zoneId, setZoneId, setDeckId, focusZone, findZone, planMode, setPlanMode, lang, tx, canEdit, can, actions, openSheet } = useApp();
  const compact = useIsCompact();
  const [tool, setTool] = useState(null);
  const [colorMode, setColorMode] = useKept('colorMode', 'hazard');
  const [deckMenu, setDeckMenu] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [viewId, setViewId] = useState(null);
  const [picked, setPicked] = useState(null);
  const [bar, setBar] = useState(null);
  const [side, setSide] = useState(null);

  const companies = useMemo(() => companyList(a.rows.map((r) => r.zone)), [a.rows]);
  const colorOf = useCallback((z) => (colorMode === 'company' ? companyColor(z.company, companies) : null), [colorMode, companies]);
  const decks = useMemo(() => decksDown(ship), [ship]);
  const selF = findZone(zoneId), selId = selF ? selF.zone.id : null, selDeck = selF ? selF.deck.id : null;
  // Adding zones: the coordination, and company accounts (for their company). Moving one: whoever may edit it.
  const canAdd = can('zone.add');
  // A phone shows the deck in hand; the sheet of a wide screen names the deck that is in view.
  const cur = compact ? deck : ship.decks.find((d) => d.id === viewId) || null, curDeck = cur || deck;
  const target = useMemo(() => (selId ? { key: 'z' + selId, deckId: selDeck, zoneId: selId } : picked || { key: 'top', top: true }), [selId, selDeck, picked]);
  const done = useCallback(() => setTool(null), []);
  function toDeck(id) { setDeckId(id); setPicked({ key: 'd' + id + '.' + Date.now(), deckId: id }); }

  useEffect(() => {
    if (!tool) return undefined;
    const esc = (e) => { if (e.key === 'Escape') setTool(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [tool]);

  const modes = <Segmented value={planMode} onChange={(v) => { setPlanMode(v); setTool(null); }} label={tx('Vue', 'View')} options={[{ value: '2d', label: tx('Pont', 'Deck') }, { value: '3d', label: '3D' }, { value: 'pipes', label: tx('Tuyauterie', 'Piping') }]} />;
  const deckButton = (
    <button type="button" className="btn pl-deck" aria-haspopup="menu" aria-label={tx('Pont : ', 'Deck: ') + (cur ? cur.name : tx('Profil', 'Profile'))} onClick={(e) => setDeckMenu(e.currentTarget)}>
      <span>{cur ? cur.name : tx('Profil', 'Profile')}</span><ChevronDown size={14} aria-hidden="true" />
    </button>);
  const tools = canAdd && planMode === '2d' && (
    <div className="pl-tools" role="group" aria-label={tx('Ajouter une zone', 'Add a zone')}>
      {HAZARD_KEYS.map((k) => (
        <button key={k} type="button" className="btn pl-tool" aria-pressed={tool === k} onClick={() => setTool(tool === k ? null : k)}>
          <HazardTile type={k} />{pick(lang, HAZARDS[k].label.fr, HAZARDS[k].label.en)}
        </button>))}
    </div>);
  const colours = <Segmented className="pl-colour" value={colorMode} onChange={setColorMode} label={tx('Couleur des zones', 'Zone colour')} options={[{ value: 'hazard', label: tx('Danger', 'Hazard') }, { value: 'company', label: tx('Entreprise', 'Company') }]} />;
  const legend = (
    <div className="legend">
      {colorMode === 'company'
        ? (companies.length ? companies.map((c) => <span key={c}><span className="swatch" style={{ '--c': companyColor(c, companies) }} aria-hidden="true" />{c}</span>) : <span>{tx('Aucune entreprise renseignée.', 'No company set.')}</span>)
        : HAZARD_KEYS.map((k) => <span key={k}><HazardTile type={k} />{pick(lang, HAZARDS[k].label.fr, HAZARDS[k].label.en)}</span>)}
      <span><i className="hz-sw plan pl-any" aria-hidden="true" />{tx('Planifié', 'Planned')}</span>
      <span><Mark kind="stop" />{tx('Bloqué', 'Blocked')}</span>
      <span><Mark kind="warn" />{tx('À régulariser', 'To sort out')}</span>
    </div>);
  const hint = tool ? <span className="pl-hint" role="status">{tx('Touchez le plan pour placer la zone : ', 'Tap the plan to place the zone: ')}{pick(lang, HAZARDS[tool].label.fr, HAZARDS[tool].label.en).toLowerCase()}<button type="button" className="btn sm" onClick={() => setTool(null)}>{tx('Annuler', 'Cancel')}</button></span> : null;

  const menu = deckMenu && (
    <Menu anchor={deckMenu} align="start" label={tx('Ponts', 'Decks')} onClose={() => setDeckMenu(null)}>
      <MenuLabel>{tx('Ponts', 'Decks')}</MenuLabel>
      {decks.map((d) => <MenuItem key={d.id} role="menuitemradio" checked={!!cur && d.id === cur.id} sub={d.zones.length ? d.zones.length + ' ' + tx(d.zones.length > 1 ? 'zones' : 'zone', d.zones.length > 1 ? 'zones' : 'zone') : undefined} onSelect={() => toDeck(d.id)}>{d.name}</MenuItem>)}
      {canEdit && <>
        <MenuSep />
        {cur && <MenuLabel>{curDeck.name}</MenuLabel>}
        {cur && <MenuItem onSelect={() => openSheet({ kind: 'deck', deckId: curDeck.id })}>{tx('Modifier ce pont', 'Edit this deck')}</MenuItem>}
        {cur && <MenuItem onSelect={() => actions.pickPlanImage(curDeck.id)} sub={tx('Photo ou scan du plan de ce pont', 'Photo or scan of this deck’s plan')}>{tx('Importer le plan du pont', 'Import the deck plan')}</MenuItem>}
        {cur && curDeck.planImage && <MenuItem onSelect={() => actions.clearPlanImage(curDeck.id)}>{tx('Retirer l’image du plan', 'Remove the plan image')}</MenuItem>}
        {cur && ship.decks.length > 1 && <MenuItem danger onSelect={() => actions.removeDeck(curDeck.id)}>{tx('Supprimer ce pont', 'Delete this deck')}</MenuItem>}
        {cur && <MenuSep />}
        <MenuItem onSelect={actions.addDeck}>{tx('Nouveau pont', 'New deck')}</MenuItem>
        <MenuItem onSelect={actions.startAi} sub={tx('Crée les ponts à partir du plan général', 'Creates decks from the general arrangement')}>{tx('Lire un plan avec l’IA', 'Read a plan with AI')}</MenuItem>
      </>}
    </Menu>);

  const register = (
    <div className="pl-reg">
      <div className="pane-h"><h2>{tx('Zones par pont', 'Zones by deck')}</h2><span className="n">{a.rows.length}</span></div>
      <div className="pane-b">
        {a.conflicts.map((c) => (
          <button key={c.z1.id + c.z2.id} type="button" className="ln crit" onClick={() => focusZone(c.z1.id)}>
            <Mark kind="stop" /><span className="tx"><b>{tx('Conflit : ', 'Conflict: ')}{plateOf(c.z1, c.deck)}{tx(' et ', ' and ')}{plateOf(c.z2, c.deck)}</b><small>{pick(lang, c.rule.fr, c.rule.en)}</small></span>
          </button>))}
        {decks.filter((d) => d.zones.length).map((d) => (
          <section key={d.id} aria-label={d.name}>
            <h3 className="pl-reg-d"><button type="button" className="row-btn" onClick={() => toDeck(d.id)}>{d.name}</button><span className="num">{levelText(deckOf(ship, d), lang)}</span></h3>
            {d.zones.map((z) => (
              <button key={z.id} type="button" className={'ln pl-z' + (z.status === 'done' ? ' old' : '')} onClick={() => focusZone(z.id)}>
                <span className="ov-pl"><ZonePlate zone={z} deck={d} zi={a.info.get(z.id)} /></span>
                <span className="tx">{zoneTitle(z, lang)}<small>{z.company || tx('Sans entreprise', 'No company')}</small></span>
              </button>))}
          </section>))}
        {a.rows.length === 0 && <p className="empty">{canAdd ? tx('Aucune zone. Choisissez un danger au-dessus du plan, puis touchez le plan.', 'No zones. Pick a hazard above the plan, then tap the plan.') : tx('Aucune zone sur ce navire.', 'No zones on this vessel.')}</p>}
      </div>
    </div>);

  const wait = <div className="pl-wait" role="status">{tx('Chargement…', 'Loading…')}</div>;
  // On a wide screen the 3D ship and the piping module put their tools in the bar, beside the switch between the
  // views, which stays in place and keeps the keyboard focus; piping puts its panel in the inspector.
  const pipes = planMode === 'pipes' && <Suspense fallback={wait}><Piping bar={bar} side={side} /></Suspense>;
  const three = planMode === '3d' && <Suspense fallback={wait}><Vessel3D ship={ship} a={a} lang={lang} tx={tx} selectedId={zoneId} deckId={curDeck.id} onSelect={focusZone} bar={bar} /></Suspense>;

  if (compact) {
    const i = decks.findIndex((d) => d.id === deck.id);
    return (
      <div className={'pl phone m' + planMode}>
        <div className="pl-bar">
          {modes}
          {planMode === '2d' && (
            <div className="pl-lift">
              {deckButton}
              <button type="button" className="icon-btn" disabled={i <= 0} onClick={() => toDeck(decks[i - 1].id)} aria-label={tx('Pont au-dessus', 'Deck above')}><ChevronUp size={20} aria-hidden="true" /></button>
              <button type="button" className="icon-btn" disabled={i >= decks.length - 1} onClick={() => toDeck(decks[i + 1].id)} aria-label={tx('Pont en dessous', 'Deck below')}><ChevronDown size={20} aria-hidden="true" /></button>
            </div>)}
        </div>
        {tools}{hint}
        {planMode === '2d' && (<>
          <PlanUpright deck={deck} tool={tool} onPlaced={done} colorOf={colorOf} />
          <div className="pl-legend">{colours}{legend}</div>
        </>)}
        {three}{pipes}
        {selF && planMode !== 'pipes' && (
          <Sheet nonmodal detent icon={<ZonePlate zone={selF.zone} deck={selF.deck} zi={a.info.get(selF.zone.id)} size="md" />} label={zoneTitle(selF.zone, lang)} title={<><span className="zp-t">{zoneTitle(selF.zone, lang)}</span></>} sub={[selF.zone.company, selF.deck.name].filter(Boolean).join(', ')}
            closeLabel={tx('Fermer la fiche', 'Close the zone')} onClose={() => setZoneId(null)}>
            <ZonePanel key={selF.zone.id} zone={selF.zone} deck={selF.deck} inSheet />
          </Sheet>)}
        {menu}
      </div>);
  }

  const z = ZOOMS.indexOf(zoom);
  return (
    <div className={'pl wide m' + planMode}>
      <div className="pl-main">
        <div className="pl-bar">
          {modes}
          {planMode !== '2d' ? <div className="pl-slot" ref={setBar} /> : <>
            {deckButton}{tools}
            <span className="grow" />
            <div className="pl-zoom" role="group" aria-label={tx('Échelle', 'Scale')}>
              <button type="button" className="icon-btn" disabled={z <= 0} onClick={() => setZoom(ZOOMS[z - 1])} aria-label={tx('Réduire', 'Zoom out')}><Minus size={16} aria-hidden="true" /></button>
              <button type="button" className="icon-btn" disabled={z >= ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[z + 1])} aria-label={tx('Agrandir', 'Zoom in')}><Plus size={16} aria-hidden="true" /></button>
              <button type="button" className="icon-btn" disabled={z === 0} onClick={() => setZoom(1)} aria-label={tx('Toute la largeur', 'Fit the width')}><Maximize2 size={15} aria-hidden="true" /></button>
            </div>
          </>}
        </div>
        {planMode === '2d' && (<>
          {hint}
          <PlanSheet zoom={zoom} tool={tool} onPlaced={done} colorOf={colorOf} viewId={viewId} onView={setViewId} target={target} />
          <div className="pl-legend">{legend}{colours}</div>
        </>)}
        {three}{pipes}
      </div>
      {planMode === 'pipes'
        ? <aside key="pipes" className="pl-insp pane" ref={setSide} aria-label={tx('Lignes et tôles', 'Lines and plates')} />
        : <aside key="zones" className="pl-insp pane" aria-label={tx('Zones de travaux', 'Work zones')}>
          {selF ? <div className="pane-b"><ZonePanel key={selF.zone.id} zone={selF.zone} deck={selF.deck} onClose={() => setZoneId(null)} /></div> : register}
        </aside>}
      {menu}
    </div>);
}
