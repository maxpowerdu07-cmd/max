import React, { useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { useApp } from '../lib/ctx.js';
import { COORD_CODE, HAZARDS } from '../lib/model.js';
import { DAY, fmtDate, fmtHours, fmtMoney, fmtNum, fmtTime, fromLocalInput, pick, toLocalInput } from '../lib/i18n.js';
import { HazardTile, Mark, Sheet } from './ui.jsx';
import { alertSentence, capFirst, colon } from '../views/text.js';

const HOUR = 3600000;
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

// The exported report is the form seen in the sheet (sheets.css, "daily report"), drawn by this
// stylesheet: the file stands alone, without the app's stylesheet, tokens or fonts, so the colours are
// those of the day palette, written out, and the ruled cells print as they show.
const COND = '"Sofia Sans Condensed","Sofia Sans","Arial Narrow",system-ui,sans-serif';
const PAPER_CSS = 'body{margin:0;background:#d9ddd9;color:#1d2225;font:14.5px/1.45 "Sofia Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
  + '.paper{max-width:760px;margin:32px auto;padding:22px 24px 18px;background:#fff;border:1px solid #7f8784}.paper p{margin:0}.paper dl{margin:0}'
  + '.paper h2{margin:0;padding-bottom:8px;border-bottom:2px solid #1d2225;font-family:' + COND + ';font-size:26px;line-height:30px;font-weight:700}'
  + '.paper h3{margin:22px 0 0;padding:6px 10px;background:#edefeb;border:1px solid #7f8784;font-family:' + COND + ';font-size:15px;line-height:20px;font-weight:700}'
  + '.rp-block,.rp-figs{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));border-left:1px solid #7f8784}.rp-figs{grid-template-columns:repeat(5,minmax(0,1fr))}'
  + '.rp-block>div,.rp-figs>div{min-width:0;padding:6px 10px 7px;border-right:1px solid #7f8784;border-bottom:1px solid #7f8784}.rp-block .w3{grid-column:span 3}.rp-block .w2{grid-column:span 2}'
  + '.paper dt{font-size:12.5px;line-height:16px;color:#61696e}.paper dd{margin:1px 0 0;font-weight:600;overflow-wrap:anywhere}.rp-figs dd{font-variant-numeric:tabular-nums}'
  + '.rp-list{margin:0;padding:0;list-style:none;border:1px solid #7f8784;border-top:0}.rp-list li{display:flex;align-items:baseline;gap:10px;padding:6px 10px}.rp-list li+li{border-top:1px solid #c5cac6}.rp-list .crit{font-weight:600}'
  + '.rp-none{display:flex;align-items:baseline;gap:10px;padding:6px 10px;border:1px solid #7f8784;border-top:0;color:#464e53}'
  + '.mk{width:12px;height:12px;flex:none;position:relative;top:1px;overflow:visible}.mk-stop .f{fill:#b3261e}.mk-stop .c{fill:#fff}'
  + '.mk-warn .f{fill:#f2b100;stroke:#1d2225;stroke-width:.9;stroke-linejoin:round}.mk-warn .c{fill:none;stroke:#1d2225;stroke-width:1.5;stroke-linecap:round}'
  + '.mk-ok .f{fill:#1f7a4d}.mk-ok .c{fill:none;stroke:#fff;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}'
  + '.rp-kv{border:1px solid #7f8784;border-top:0}.rp-kv>div{display:grid;grid-template-columns:minmax(0,15em) minmax(0,1fr)}.rp-kv>div+div{border-top:1px solid #c5cac6}'
  + '.rp-kv dt{padding:6px 10px;background:#edefeb;border-right:1px solid #c5cac6;font-size:13.5px;line-height:19px;color:#464e53}.rp-kv dd{margin:0;padding:6px 10px;font-weight:400}'
  + '.rp-log{display:grid;grid-template-columns:auto 1fr;border:1px solid #7f8784;border-top:0}.rp-log>*{padding:5px 10px;border-top:1px solid #c5cac6}.rp-log>:nth-child(-n+2){border-top:0}'
  + '.rp-log time{border-right:1px solid #c5cac6;color:#464e53;font-variant-numeric:tabular-nums;white-space:nowrap}'
  + '.paper .note{margin-top:18px;padding-top:8px;border-top:1px solid #c5cac6;font-size:12.5px;line-height:17px;color:#61696e}'
  + '@media (max-width:640px){.paper{margin:0;border:0;padding:16px 12px}.rp-block,.rp-figs{grid-template-columns:repeat(2,minmax(0,1fr))}.rp-block .w3,.rp-block .w2{grid-column:span 1}.rp-block>div:first-child,.rp-figs>div:last-child{grid-column:span 2}.rp-kv>div{grid-template-columns:1fr}.rp-kv dt{border-right:0;border-bottom:1px solid #c5cac6}}'
  + '@media print{body{background:#fff}.paper{margin:0;max-width:none;border:0;padding:0}.paper h3{break-after:avoid}.rp-list li,.rp-kv>div,.rp-log>*{break-inside:avoid}}';

// The daily safety report, as the official form: title, title block, the day's figures, then the
// attention points, costs and operations log as ruled tables. Exported as it stands (see exportIt).
export function ReportSheet({ onClose }) {
  const { ship, a, lang, tx, actions } = useApp();
  const ref = useRef(null);
  const C = ship.costs, m = (v) => fmtMoney(v, lang, C.currency);
  const date = capFirst(fmtDate(a.now, lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  const logs = (ship.log || []).filter((l) => l.ts >= sod(a.now)).slice().reverse();
  const fwActive = a.fw.filter((x) => x.state === 'active' || x.state === 'cooldown').length;
  const idle = a.rentals.filter((r) => r.idle).reduce((s, r) => s + r.rental.dayRate, 0);
  const S = a.schedule;

  async function exportIt() {
    if (!ref.current) return;
    const html = '<!doctype html><html lang="' + (lang === 'en' ? 'en' : lang === 'bg' ? 'bg' : 'fr') + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'
      + tx('Rapport journalier', 'Daily report') + ' — ' + ship.name.replace(/</g, '&lt;') + '</title><style>' + PAPER_CSS + '</style></head><body>' + ref.current.outerHTML + '</body></html>';
    const name = tx('rapport-securite', 'safety-report') + '-' + ship.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() + '-' + toLocalInput(a.now, true) + '.html';
    actions.exportFile(name, html, 'text/html', tx('Rapport exporté', 'Report exported'));
  }

  return (
    <Sheet className="report" title={tx('Rapport journalier', 'Daily report')} sub={ship.name} closeLabel={tx('Fermer', 'Close')} width={800} onClose={onClose}
      footer={(close) => <><button type="button" className="btn" onClick={close}>{tx('Fermer', 'Close')}</button><button type="button" className="btn primary" onClick={exportIt}>{tx('Exporter', 'Export')}</button></>}>
      <article ref={ref} className="paper">
        <h2>{tx('Rapport journalier de sécurité', 'Daily safety report')}</h2>
        <dl className="rp-block">
          <div className="w3"><dt>{tx('Navire', 'Vessel')}</dt><dd>{ship.name}</dd></div>
          <div className="w2"><dt>{tx('Date', 'Date')}</dt><dd>{date}</dd></div>
          <div><dt>{tx('Cale', 'Dock')}</dt><dd>{S.started ? tx('Jour ', 'Day ') + S.dayNo + tx(' sur ', ' of ') + S.calDays : tx('Entrée en cale le ', 'Docking on ') + fmtDate(S.dockIn, lang)}</dd></div>
          <div className="w3"><dt>{tx('Coordinateur', 'Coordinator')}</dt><dd>{ship.crew.coordinator || '—'}</dd></div>
          <div className="w3"><dt>{capFirst(tx('assistant', 'assistant'))}</dt><dd>{ship.crew.assistant || '—'}</dd></div>
        </dl>
        <dl className="rp-figs">
          <div><dt>{capFirst(tx('travaux en cours', 'works in progress'))}</dt><dd>{a.counts.progress}</dd></div>
          <div><dt>{capFirst(tx('personnes en zone', 'people in zones'))}</dt><dd>{a.occupants.length}</dd></div>
          <div><dt>{capFirst(tx('contrôles gaz du jour', 'gas checks today'))}</dt><dd>{a.checksToday}</dd></div>
          <div><dt>{capFirst(tx('fire watch en poste', 'fire watch posted'))}</dt><dd>{fwActive} / {ship.crew.fireWatch.length}</dd></div>
          <div><dt>{capFirst(tx('heures pointées', 'hours booked'))}</dt><dd>{fmtHours(a.timesheet.totalMs, lang)}</dd></div>
        </dl>
        <h3>{tx('Points de vigilance', 'Attention points')}</h3>
        {a.alerts.length === 0
          ? <p className="rp-none okt"><Mark kind="ok" />{tx('Aucun point de vigilance : chantier conforme au moment du rapport.', 'No attention point: site compliant at report time.')}</p>
          : <ul className="rp-list">{a.alerts.map((al) => <li key={al.id} className={al.sev >= 3 ? 'crit' : al.sev === 2 ? 'bad' : 'warnt'}><Mark kind={al.sev >= 2 ? 'stop' : 'warn'} /><span>{alertSentence(al, lang)}</span></li>)}</ul>}
        <h3>{tx('Coûts', 'Costs')}</h3>
        <dl className="rp-kv">
          <div><dt>{tx('Main-d’œuvre exposée à un arrêt', 'Labour at risk of a stoppage')}</dt><dd>{a.cost.standbyRate ? m(a.cost.standbyRate) + tx(' par heure (', ' an hour (') + a.cost.standbyPeople + tx(' personnes sur ', ' people on ') + a.cost.blockers.length + tx(' travaux).', ' works).') : capFirst(tx('aucune.', 'none.'))}</dd></div>
          <div><dt>{tx('Heures pointées', 'Hours booked')}</dt><dd>{fmtHours(a.timesheet.totalMs, lang)}{tx(', soit ', ', or ')}{m(a.timesheet.totalCost)}.</dd></div>
          <div><dt>{tx('Matériel en location', 'Hired equipment')}</dt><dd>{m(a.cost.rentalDaily)}{tx(' par jour', ' a day')}{idle ? tx(', dont ', ', of which ') + m(idle) + tx(' pour du matériel inactif.', ' for idle equipment.') : '.'}</dd></div>
          <div><dt>{tx('Cale', 'Dock')}</dt><dd>{capFirst(S.started ? tx('jour ', 'day ') + S.dayNo + tx(' sur ', ' of ') + S.calDays : tx('entrée le ', 'docking on ') + fmtDate(S.dockIn, lang))}. {S.delayDays ? tx('Retard projeté', 'Projected delay') + colon(lang) + fmtNum(S.delayDays, lang, 1) + (S.delayDays > 1 ? tx(' jours, soit ', ' days, or ') : tx(' jour, soit ', ' day, or ')) + m(S.delayCost) + '.' : tx('Sortie prévue tenue au rythme actuel.', 'Planned undocking holds at the current pace.')}</dd></div>
        </dl>
        <h3>{tx('Journal des opérations', 'Operations log')}</h3>
        {logs.length === 0
          ? <p className="rp-none">{tx('Aucune opération enregistrée aujourd’hui.', 'No operation recorded today.')}</p>
          : <div className="rp-log">{logs.map((l) => <React.Fragment key={l.id}><time>{fmtTime(l.ts, lang)}</time><span>{pick(lang, l.fr, l.en)}</span></React.Fragment>)}</div>}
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

// What the AI read on the general arrangement: per deck, its compartments and the hazard zones it
// suggests, as one ruled table. Nothing is created before "Créer les ponts".
export function AiSheet({ phase, result, onApply, onCancel, onClose }) {
  const { tx, lang } = useApp();
  const loading = phase === 'loading';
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
                  <p>{(d.compartments || []).length} {tx('compartiments', 'compartments')}, {(d.suggestedZones || []).length} {tx('zones proposées', 'suggested zones')}</p>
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
  const [name, setName] = useState(ship.name);
  const [dockIn, setDockIn] = useState(toLocalInput(ship.schedule.dockIn, true));
  const [undock, setUndock] = useState(toLocalInput(ship.schedule.undock, true));
  const [len, setLen] = useState(String(ship.dock.shipLength || ''));
  const [beam, setBeam] = useState(String(ship.dock.shipWidth || ''));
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
  const [name, setName] = useState(deck.name);
  const [layout, setLayout] = useState(deck.layout || 'main');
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
  const [name, setName] = useState('');
  const [rate, setRate] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [since, setSince] = useState(toLocalInput(a.now, true));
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
