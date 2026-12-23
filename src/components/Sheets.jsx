import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { LoaderCircle } from 'lucide-react';
import { useApp } from '../lib/ctx.js';
import { useKept } from '../lib/hot.js';
import { COORD_CODE, HAZARDS, zoneTitle } from '../lib/model.js';
import { DAY, fmtDate, fmtHours, fmtMoney, fmtNum, fmtTime, fromLocalInput, pick, toLocalInput } from '../lib/i18n.js';
import { plateOf } from '../lib/plate.js';
import { HazardTile, Mark, Plate, Sheet, useIsCompact } from './ui.jsx';
import ProfileSheet, { HazardKeys } from './drawing/ProfileSheet.jsx';
import { useBox } from './drawing/kit.jsx';
import { alertReason, capFirst, colon } from '../views/text.js';
import signsCss from '../styles/signs.css?raw';
import drawingCss from '../styles/drawing.css?raw';
import reportCss from '../styles/report.css?raw';
import jost from '../assets/fonts/jost-latin-900-normal.woff2?url';
import jostCyrillic from '../assets/fonts/jost-cyrillic-900-normal.woff2?url';
import osifont from '../assets/fonts/osifont-lgpl3fe.woff2?url';

const sod = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };

export function LoginSheet({ onClose, login }) {
  const { tx } = useApp();
  const [code, setCode] = useState('');
  const [err, setErr] = useState(false);
  return (
    <Sheet title={tx('Accès coordination', 'Coordination access')} closeLabel={tx('Fermer', 'Close')} onClose={onClose} width={420}
      footer={(close) => <><button type="button" className="btn" onClick={close}>{tx('Annuler', 'Cancel')}</button><button type="submit" form="login-form" className="btn primary">{tx('Déverrouiller', 'Unlock')}</button></>}>
      {(close) => (
        <form id="login-form" className="form" onSubmit={(e) => { e.preventDefault(); if (login(code)) close(); else setErr(true); }}>
          <p className="sheet-text">{tx('La coordination modifie les zones, les permis, les équipes et les coûts. Tout le monde peut consulter le chantier et pointer les entrées en zone.', 'Coordination edits zones, permits, crews and costs. Everyone can view the site and record zone entries.')}</p>
          <label className="field">
            <span className="lbl">{tx('Code d’accès', 'Access code')}</span>
            <input className={'input' + (err ? ' err' : '')} type="password" name="access-code" autoComplete="current-password" spellCheck={false} data-autofocus value={code} onChange={(e) => { setCode(e.target.value); setErr(false); }} aria-invalid={err} />
          </label>
          {err && <p className="err-text" role="alert">{tx('Code incorrect. Vérifiez-le auprès de la coordination.', 'Wrong code. Check it with site coordination.')}</p>}
          <p className="hint">{tx('Démo : le code est ', 'Demo: the code is ')}{COORD_CODE}</p>
        </form>)}
    </Sheet>);
}

const PAGE_W = 718; // the drawing across the page: 210 mm less the margins

// A font file as a data address, so the exported page keeps the lettering of the plates and of the drawing.
async function dataUrl(url) {
  if (url.startsWith('data:')) return url;
  const b = await (await fetch(url)).blob();
  return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
}
async function reportFonts(cyrillic) {
  const face = (name, weight, src) => `@font-face{font-family:"${name}";font-weight:${weight};src:url(${src}) format("woff2")}`;
  try {
    const list = [['Jost', 900, cyrillic ? jostCyrillic : jost], ['osifont', 400, osifont]];
    return (await Promise.all(list.map(async ([n, w, u]) => face(n, w, await dataUrl(u))))).join('');
  } catch (e) { return ''; } // the fallback faces are close enough
}

// The daily safety report, one page as it will be printed: the title block, the ship with the zones of the day,
// the figures, then what needs attention, the costs and the log. The exported file is this page, with the same
// stylesheets written in it, so it opens and prints anywhere.
export function ReportSheet({ onClose }) {
  const { ship, a, lang, tx, actions } = useApp();
  const compact = useIsCompact();
  const ref = useRef(null), [box, size] = useBox();
  const [wide, setWide] = useState(false); // the page drawn at full width, for the time of an export from a phone
  const C = ship.costs, m = (v) => fmtMoney(v, lang, C.currency);
  const date = capFirst(fmtDate(a.now, lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  const logs = (ship.log || []).filter((l) => l.ts >= sod(a.now)).slice().reverse();
  const idle = a.rentals.filter((r) => r.idle).reduce((s, r) => s + r.rental.dayRate, 0);
  const S = a.schedule, none = tx('Non renseigné', 'Not set');

  async function exportIt() {
    if (!ref.current) return;
    flushSync(() => setWide(true));
    const page = ref.current.outerHTML;
    setWide(false);
    const css = (await reportFonts(lang === 'bg')) + '*,*::before,*::after{box-sizing:border-box}body{margin:0;padding:24px 0;background:#d4d9de}' + signsCss + drawingCss + reportCss;
    const html = '<!doctype html><html lang="' + (lang === 'en' ? 'en' : lang === 'bg' ? 'bg' : 'fr') + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'
      + tx('Rapport journalier', 'Daily report') + ', ' + ship.name.replace(/</g, '&lt;') + '</title><style>' + css + '</style></head><body>' + page + '</body></html>';
    const name = tx('rapport-securite', 'safety-report') + '-' + ship.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() + '-' + toLocalInput(a.now, true) + '.html';
    actions.exportFile(name, html, 'text/html', tx('Rapport exporté', 'Report exported'));
  }

  const figs = [
    [a.counts.progress, a.counts.progress === 1 ? tx('travail en cours', 'work in progress') : tx('travaux en cours', 'works in progress')],
    [a.occupants.length, a.occupants.length === 1 ? tx('personne en zone', 'person in a zone') : tx('personnes en zone', 'people in zones')],
    [a.checksToday, a.checksToday === 1 ? tx('contrôle gaz du jour', 'gas check today') : tx('contrôles gaz du jour', 'gas checks today')],
    [a.fwPosted + ' / ' + ship.crew.fireWatch.length, tx('fire watch postés', 'fire watch posted')], [fmtHours(a.timesheet.totalMs, lang), tx('pointées', 'booked')],
  ];
  const W = wide || !compact ? PAGE_W : size.w;
  return (
    <Sheet className="report" title={tx('Rapport journalier', 'Daily report')} sub={ship.name} closeLabel={tx('Fermer', 'Close')} width={860} onClose={onClose}
      footer={(close) => <><button type="button" className="btn" onClick={close}>{tx('Fermer', 'Close')}</button><button type="button" className="btn primary" onClick={exportIt}>{tx('Exporter', 'Export')}</button></>}>
      <article ref={ref} className="paper">
        <header className="rp-top"><h2>{tx('Rapport journalier de sécurité', 'Daily safety report')}</h2><p><b>{ship.name}</b> {date}</p></header>
        <dl className="rp-block">
          <div><dt>{tx('Navire', 'Vessel')}</dt><dd>{ship.name}</dd></div>
          <div><dt>{tx('Cale', 'Dock')}</dt><dd>{S.started ? tx('Jour ', 'Day ') + S.dayNo + tx(' sur ', ' of ') + S.calDays : tx('Entrée le ', 'Docking on ') + fmtDate(S.dockIn, lang)}</dd></div>
          <div><dt>{tx('Coordinateur', 'Coordinator')}</dt><dd>{ship.crew.coordinator || none}</dd></div>
          <div><dt>{tx('Assistant', 'Assistant')}</dt><dd>{ship.crew.assistant || none}</dd></div>
        </dl>
        <div className="rp-draw" ref={box}>{W > 0 && <ProfileSheet ship={ship} a={a} lang={lang} W={W} compact={compact && !wide} bare />}<HazardKeys lang={lang} className="rp-keys" /></div>
        <dl className="rp-figs">{figs.map(([v, k]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <h3>{tx('Points de vigilance', 'Attention points')}</h3>
        {a.alerts.length === 0
          ? <p className="rp-none"><Mark kind="ok" />{tx('Aucun point de vigilance : chantier conforme au moment du rapport.', 'No attention point: site compliant at report time.')}</p>
          : <ul className="rp-list">{a.alerts.map((al) => <li key={al.id}><Plate text={plateOf(al.zone, al.deck)} tone={al.sev >= 2 ? 'stop' : 'warn'} /><span><b>{alertReason(al, lang, a)}</b> <span>{[al.zone.company, zoneTitle(al.zone, lang)].filter(Boolean).join(', ')}</span></span></li>)}</ul>}
        <h3>{tx('Coûts', 'Costs')}</h3>
        <dl className="rp-kv">
          <div><dt>{tx('Main-d’œuvre exposée à un arrêt', 'Labour at risk of a stoppage')}</dt><dd>{a.cost.standbyRate ? m(a.cost.standbyRate) + tx(' par heure (', ' an hour (') + a.cost.standbyPeople + tx(' personnes sur ', ' people on ') + a.cost.blockers.length + tx(' travaux)', ' works)') : tx('Aucune', 'None')}</dd></div>
          <div><dt>{tx('Heures pointées', 'Hours booked')}</dt><dd>{fmtHours(a.timesheet.totalMs, lang)}{tx(', soit ', ', or ')}{m(a.timesheet.totalCost)}</dd></div>
          <div><dt>{tx('Matériel en location', 'Hired equipment')}</dt><dd>{m(a.cost.rentalDaily)}{tx(' par jour', ' a day')}{idle ? tx(', dont ', ', of which ') + m(idle) + tx(' pour du matériel inactif', ' for idle equipment') : ''}</dd></div>
          <div><dt>{tx('Sortie de cale', 'Undocking')}</dt><dd>{S.delayDays ? tx('Retard projeté', 'Projected delay') + colon(lang) + fmtNum(S.delayDays, lang, 1) + (S.delayDays > 1 ? tx(' jours, soit ', ' days, or ') : tx(' jour, soit ', ' day, or ')) + m(S.delayCost) : tx('Date prévue tenue au rythme actuel', 'Planned date holds at the current pace')}</dd></div>
        </dl>
        <h3>{tx('Journal des opérations', 'Operations log')}</h3>
        {logs.length === 0
          ? <p className="rp-none">{tx('Aucune opération enregistrée aujourd’hui.', 'No operation recorded today.')}</p>
          : <ul className="rp-log">{logs.map((l) => <li key={l.id}><time>{fmtTime(l.ts, lang)}</time><span>{l.place && <Plate text={l.place} />}</span><span>{pick(lang, l.fr, l.en)}</span></li>)}</ul>}
        <div className="rp-sign"><p>{tx('Visa du coordinateur', 'Coordinator’s signature')}</p><p>{tx('Visa du navire', 'Vessel’s signature')}</p></div>
        <p className="note">{tx('Généré par DryDock Safety (bêta) le ', 'Generated by DryDock Safety (beta) on ')}{fmtDate(a.now, lang, { day: 'numeric', month: 'long', year: 'numeric' })}{tx(' à ', ' at ')}{fmtTime(a.now, lang)}.</p>
      </article>
    </Sheet>);
}

export function DocSheet({ docKind, obj, onClose }) {
  const { tx, loadDoc } = useApp();
  const [state, setState] = useState({ loading: true, data: null });
  useEffect(() => { let alive = true; loadDoc(obj).then((d) => { if (alive) setState({ loading: false, data: d }); }); return () => { alive = false; }; }, []);
  const name = obj.name || obj.fileName || '';
  return (
    <Sheet className="doc" title={docKind === 'permit' ? tx('Permis de travail', 'Work permit') : tx('Test atmosphérique', 'Atmospheric test')} sub={name} closeLabel={tx('Fermer', 'Close')} width={620} onClose={onClose}>
      <div className="doc-frame">
        {state.loading ? <div className="doc-empty" role="status">{tx('Chargement…', 'Loading…')}</div>
          : state.data ? <img src={state.data} alt={name} />
            : <div className="doc-empty">{tx('Document indisponible sur cet appareil.', 'Document not available on this device.')}</div>}
      </div>
    </Sheet>);
}

// What the AI read on the general arrangement: for each deck its compartments and the hazard zones it
// suggests. Nothing is created before "Créer les ponts".
export function AiSheet({ phase, result, onApply, onCancel, onClose }) {
  const { tx, lang } = useApp();
  const loading = phase === 'loading';
  const count = (list, fr, en) => { const n = (list || []).length, k = n > 1 ? 1 : 0; return n + ' ' + tx(fr[k], en[k]); };
  return (
    <Sheet title={tx('Lecture du plan par l’IA', 'AI plan reading')} closeLabel={tx('Fermer', 'Close')} width={520}
      onClose={() => { if (loading) onCancel(); onClose(); }}
      footer={(close) => (loading
        ? <button type="button" className="btn" onClick={close}>{tx('Annuler', 'Cancel')}</button>
        : <><button type="button" className="btn" onClick={close}>{tx('Annuler', 'Cancel')}</button><button type="button" className="btn primary" onClick={() => { onApply(result); close(); }}>{tx('Créer les ponts', 'Create decks')}</button></>)}>
      {loading ? (
        <div className="ai-wait" aria-live="polite">
          <p className="ai-step"><LoaderCircle size={18} className="spin" aria-hidden="true" />{tx('Lecture du plan d’arrangement général…', 'Reading the general arrangement plan…')}</p>
          <p className="hint">{tx('L’IA repère les ponts, découpe les compartiments et propose des zones à risque. Rien n’est créé avant votre accord.', 'The AI finds the decks, maps the compartments and suggests hazard zones. Nothing is created until you agree.')}</p>
        </div>
      ) : result ? (
        <div>
          {result.demo && <p className="sheet-note">{tx('Lecture IA indisponible ici. Voici un exemple (pétrolier) pour montrer le résultat.', 'AI reading isn’t available here. This sample (a tanker) shows the result.')}</p>}
          <div className="ai-decks">
            {result.decks.map((d, i) => (
              <section key={i} className="ai-deck">
                <div className="ai-deck-head">
                  <h3>{d.name}</h3>
                  <p>{count(d.compartments, ['compartiment', 'compartiments'], ['compartment', 'compartments'])}, {count(d.suggestedZones, ['zone proposée', 'zones proposées'], ['suggested zone', 'suggested zones'])}</p>
                </div>
                {(d.suggestedZones || []).length > 0 && <ul>{d.suggestedZones.filter((z) => HAZARDS[z.type]).map((z, j) => <li key={j}><HazardTile type={z.type} />{pick(lang, z.workFr || z.workEn, z.workEn || z.workFr)}</li>)}</ul>}
              </section>))}
          </div>
        </div>
      ) : null}
    </Sheet>);
}

export function VesselSheet({ isNew, onClose }) {
  const { ship, tx, actions } = useApp();
  const [name, setName] = useKept('vessel.name', ship.name);
  const [dockIn, setDockIn] = useKept('vessel.dockIn', () => toLocalInput(ship.schedule.dockIn, true));
  const [undock, setUndock] = useKept('vessel.undock', () => toLocalInput(ship.schedule.undock, true));
  const [len, setLen] = useKept('vessel.length', String(ship.dock.shipLength || ''));
  const [beam, setBeam] = useKept('vessel.beam', String(ship.dock.shipWidth || ''));
  const [err, setErr] = useState(null);
  function save(close) {
    const di = fromLocalInput(dockIn + 'T07:00'), ud = fromLocalInput(undock + 'T17:00');
    if (!name.trim()) { setErr(tx('Donnez un nom au navire.', 'Give the vessel a name.')); return; }
    if (!di || !ud || ud <= di) { setErr(tx('La sortie doit suivre l’entrée en cale.', 'Undocking must come after docking.')); return; }
    const L = Math.max(20, Math.min(400, Number(len) || ship.dock.shipLength)), B = Math.max(5, Math.min(70, Number(beam) || ship.dock.shipWidth));
    actions.updateShip({ name: name.trim().slice(0, 60), schedule: { dockIn: di, undock: ud }, dock: { ...ship.dock, shipLength: L, shipWidth: B } });
    close();
  }
  const days = (() => { const di = fromLocalInput(dockIn + 'T07:00'), ud = fromLocalInput(undock + 'T17:00'); return di && ud && ud > di ? Math.round((ud - di) / DAY) + 1 : null; })();
  return (
    <Sheet title={isNew ? tx('Nouveau navire', 'New vessel') : tx('Modifier le navire', 'Edit vessel')} closeLabel={tx('Fermer', 'Close')} width={460} onClose={onClose}
      footer={(close) => <><button type="button" className="btn" onClick={close}>{tx('Annuler', 'Cancel')}</button><button type="submit" form="vessel-form" className="btn primary">{tx('Enregistrer', 'Save')}</button></>}>
      {(close) => (
        <form id="vessel-form" className="form" onSubmit={(e) => { e.preventDefault(); save(close); }}>
          <label className="field"><span className="lbl">{tx('Nom', 'Name')}</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} data-autofocus /></label>
          <div className="field-row">
            <label className="field"><span className="lbl">{tx('Entrée en cale', 'Docking')}</span><input className="input" type="date" value={dockIn} onChange={(e) => setDockIn(e.target.value)} /></label>
            <label className="field"><span className="lbl">{tx('Sortie prévue', 'Undocking')}</span><input className="input" type="date" value={undock} onChange={(e) => setUndock(e.target.value)} /></label>
          </div>
          {days && <p className="hint num">{days} {tx('jours de cale', 'days in dock')}</p>}
          <div className="field-row">
            <label className="field"><span className="lbl">{tx('Longueur (m)', 'Length (m)')}</span><input className="input" type="number" inputMode="decimal" min="20" max="400" value={len} onChange={(e) => setLen(e.target.value)} /></label>
            <label className="field"><span className="lbl">{tx('Largeur (m)', 'Beam (m)')}</span><input className="input" type="number" inputMode="decimal" min="5" max="70" value={beam} onChange={(e) => setBeam(e.target.value)} /></label>
          </div>
          {err && <p className="err-text" role="alert">{err}</p>}
        </form>)}
    </Sheet>);
}

export function DeckSheet({ deckId, onClose }) {
  const { ship, tx, actions } = useApp();
  const deck = ship.decks.find((d) => d.id === deckId) || ship.decks[0];
  const [name, setName] = useKept('deck.name', deck.name);
  const [layout, setLayout] = useKept('deck.layout', deck.layout || 'main');
  return (
    <Sheet title={tx('Pont', 'Deck')} sub={deck.name} closeLabel={tx('Fermer', 'Close')} width={420} onClose={onClose}
      footer={(close) => <><button type="button" className="btn" onClick={close}>{tx('Annuler', 'Cancel')}</button><button type="submit" form="deck-form" className="btn primary">{tx('Enregistrer', 'Save')}</button></>}>
      {(close) => (
        <form id="deck-form" className="form" onSubmit={(e) => { e.preventDefault(); actions.updateDeck(deck.id, { name: name.trim().slice(0, 60) || deck.name, layout }); close(); }}>
          <label className="field"><span className="lbl">{tx('Nom du pont', 'Deck name')}</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} data-autofocus /></label>
          {!deck.geo && <><label className="field"><span className="lbl">{tx('Schéma du pont', 'Deck layout')}</span>
            <select className="input" value={layout} onChange={(e) => setLayout(e.target.value)}>
              <option value="main">{tx('Général', 'General')}</option>
              <option value="cabins">{tx('Cabines', 'Cabins')}</option>
              <option value="machinery">{tx('Machines', 'Machinery')}</option>
              <option value="technical">{tx('Fonds et coque', 'Tanks and hull')}</option>
            </select>
          </label>
          <p className="hint">{tx('Le schéma sert de fond quand aucun plan n’est importé, et place le pont dans la vue 3D.', 'The layout is the background when no plan is imported, and places the deck in the 3D view.')}</p></>}
        </form>)}
    </Sheet>);
}

export function RentalSheet({ onClose }) {
  const { ship, a, lang, tx, actions } = useApp();
  const [name, setName] = useKept('rental.name', '');
  const [rate, setRate] = useKept('rental.rate', '');
  const [zoneId, setZoneId] = useKept('rental.zone', '');
  const [since, setSince] = useKept('rental.since', () => toLocalInput(a.now, true));
  const [err, setErr] = useState(null);
  return (
    <Sheet title={tx('Matériel en location', 'Hired equipment')} closeLabel={tx('Fermer', 'Close')} width={440} onClose={onClose}
      footer={(close) => <><button type="button" className="btn" onClick={close}>{tx('Annuler', 'Cancel')}</button><button type="submit" form="rental-form" className="btn primary">{tx('Ajouter', 'Add')}</button></>}>
      {(close) => (
        <form id="rental-form" className="form" onSubmit={(e) => {
          e.preventDefault();
          const r = Number(String(rate).replace(',', '.'));
          if (!name.trim()) { setErr(tx('Indiquez le matériel.', 'Name the equipment.')); return; }
          if (!(r > 0)) { setErr(tx('Indiquez le prix par jour.', 'Enter the daily rate.')); return; }
          actions.rentalAdd({ name: name.trim().slice(0, 60), dayRate: Math.round(r), zoneId: zoneId || null, since: fromLocalInput(since + 'T07:00') || a.now });
          close();
        }}>
          <label className="field"><span className="lbl">{tx('Matériel', 'Equipment')}</span><input className="input" value={name} onChange={(e) => { setName(e.target.value); setErr(null); }} placeholder={tx('Nacelle 16 m', 'Boom lift 16 m')} data-autofocus /></label>
          <div className="field-row">
            <label className="field"><span className="lbl">{tx('Prix par jour', 'Daily rate')} ({ship.costs.currency})</span><input className="input" type="number" inputMode="decimal" min="1" value={rate} onChange={(e) => { setRate(e.target.value); setErr(null); }} /></label>
            <label className="field"><span className="lbl">{tx('Sur site depuis', 'On site since')}</span><input className="input" type="date" value={since} onChange={(e) => setSince(e.target.value)} /></label>
          </div>
          <label className="field"><span className="lbl">{tx('Pour les travaux', 'For the work')}</span>
            <select className="input" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
              <option value="">{tx('Aucun en particulier', 'None in particular')}</option>
              {a.rows.map(({ zone, deck }) => <option key={zone.id} value={zone.id}>{(zone.work || pick(lang, HAZARDS[zone.type].label.fr, HAZARDS[zone.type].label.en)) + ' (' + deck.name + ')'}</option>)}
            </select>
          </label>
          <p className="hint">{tx('Quand ces travaux sont terminés, le matériel est signalé comme inactif à restituer.', 'When that work is finished, the equipment is flagged as idle, ready to return.')}</p>
          {err && <p className="err-text" role="alert">{err}</p>}
        </form>)}
    </Sheet>);
}
