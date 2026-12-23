// The summary: the ship with every active zone in its place, what is valid until when under it, and beside
// them what has to be put right, who is on board and what has just happened.
import React from 'react';
import { useApp } from '../lib/ctx.js';
import { zoneTitle } from '../lib/model.js';
import { fmtDate, fmtMoney, fmtTime, pick } from '../lib/i18n.js';
import { plateOf } from '../lib/plate.js';
import ProfileSheet, { HazardKeys } from '../components/drawing/ProfileSheet.jsx';
import { useBox } from '../components/drawing/kit.jsx';
import Validity from '../components/Validity.jsx';
import { Mark, Pane, Plate, ZonePlate, useIsCompact } from '../components/ui.jsx';
import { alertReason } from './text.js';

const HOUR = 3600000;

// The alerts of a zone under one plate, the zone with the worst one first.
function byZone(alerts) {
  const map = new Map();
  alerts.forEach((al) => { const g = map.get(al.zone.id); if (g) g.list.push(al); else map.set(al.zone.id, { zone: al.zone, deck: al.deck, list: [al] }); });
  return [...map.values()];
}

export default function Overview() {
  const { ship, a, lang, tx, go, openZone, openSheet } = useApp();
  const compact = useIsCompact();
  const [ref, box] = useBox();
  const n = a.alerts.length, cur = ship.costs.currency;

  const states = { blocked: 0, attention: 0, prepare: 0, ready: 0 };
  a.activeRows.forEach(({ zone }) => { states[a.info.get(zone.id).state] += 1; });
  const tally = [
    ['stop', states.blocked, tx(states.blocked > 1 ? 'zones bloquées' : 'zone bloquée', states.blocked > 1 ? 'zones blocked' : 'zone blocked')],
    ['warn', states.attention, tx('à régulariser', 'to sort out')],
    ['idle', states.prepare, tx('à préparer', 'to prepare')],
    ['ok', states.ready, tx(states.ready > 1 ? 'prêtes' : 'prête', 'ready')],
  ].filter((t) => t[1] > 0);

  const aboard = new Map();
  a.occupants.forEach((o) => { const g = aboard.get(o.zone.id); if (g) g.list.push(o.entry); else aboard.set(o.zone.id, { zone: o.zone, deck: o.deck, list: [o.entry] }); });
  const logs = (ship.log || []).slice(0, compact ? 8 : 30);
  const when = (ts) => (ts >= a.now - 20 * HOUR ? fmtTime(ts, lang) : fmtDate(ts, lang, { day: 'numeric', month: 'short' }));

  const todo = (
    <Pane id="ov-todo" className="ov-todo" title={tx('À traiter', 'Needs attention')} count={n}>
      {n === 0 && <p className="empty">{tx('Tous les espaces confinés sont à jour, les travaux à chaud sont couverts et aucun conflit n’est détecté.', 'All confined spaces are up to date, hot work is covered and no conflict is detected.')}</p>}
      {byZone(a.alerts).map((g) => (
        <button key={g.zone.id} type="button" className={'ln ov-al' + (g.list[0].sev >= 3 ? ' crit' : '')} onClick={() => openZone(g.zone.id)}>
          <span className="ov-pl"><ZonePlate zone={g.zone} deck={g.deck} zi={a.info.get(g.zone.id)} /></span>
          <span className="tx">{g.list.map((al) => <span key={al.id} className="ov-why">{alertReason(al, lang, a)}</span>)}<small>{[g.zone.company, zoneTitle(g.zone, lang)].filter(Boolean).join(', ')}</small></span>
        </button>))}
      {a.cost.standbyRate > 0 && (
        <button type="button" className="ln ov-risk" onClick={() => go('costs')}>
          <span className="tx">{tx('Main-d’œuvre exposée à un arrêt', 'Labour at risk of a stoppage')}<small>{a.cost.standbyPeople} {tx('personnes sur ', 'people on ')}{a.cost.blockers.length} {tx('travaux non conformes', 'non-compliant works')}</small></span>
          <span className="val">{fmtMoney(a.cost.standbyRate, lang, cur)} <small>{tx('par heure', 'an hour')}</small></span>
        </button>)}
    </Pane>);

  const people = (
    <Pane id="ov-people" className="ov-people" title={tx('En zone', 'In zones')} count={a.occupants.length} aside={<button type="button" className="btn sm quiet" onClick={() => go('crew')}>{tx('Équipe', 'Crew')}</button>}>
      {aboard.size === 0 && <p className="empty">{tx('Personne en zone.', 'Nobody in the zones.')}</p>}
      {[...aboard.values()].map((g) => (
        <button key={g.zone.id} type="button" className="ln ov-in" onClick={() => openZone(g.zone.id)}>
          <span className="ov-pl"><Plate text={plateOf(g.zone, g.deck)} /></span>
          <span className="tx">{g.list.map((e) => <span key={e.id} className="ov-name">{e.name}<time>{fmtTime(e.inAt, lang)}</time></span>)}</span>
        </button>))}
    </Pane>);

  const log = (
    <Pane id="ov-log" className="ov-log" title={tx('Journal', 'Log')} aside={<button type="button" className="btn sm" onClick={() => openSheet({ kind: 'report' })}>{tx('Rapport journalier', 'Daily report')}</button>}>
      {logs.length === 0 && <p className="empty">{tx('Les permis, contrôles et mouvements de fire watch s’inscrivent ici avec leur heure.', 'Permits, checks and fire watch moves are recorded here with their time.')}</p>}
      {logs.map((l) => (
        <div key={l.id} className="ln ov-ev">
          <time className="at">{when(l.ts)}</time>
          <span className="ov-ev-pl">{l.place && <Plate text={l.place} size="sm" />}</span>
          <span className="tx">{pick(lang, l.fr, l.en)}{l.by && <small>{l.by}</small>}</span>
        </div>))}
    </Pane>);

  return (
    <div className="ov">
      <section className="ov-ship" ref={ref} aria-label={tx('Profil du navire', 'Ship profile')}>
        {box.w > 0 && <ProfileSheet ship={ship} a={a} lang={lang} W={box.w} H={compact ? 0 : box.h} compact={compact} onOpen={openZone} />}
        {compact && <HazardKeys lang={lang} className="ov-keys legend" />}
        {tally.length > 0 && <ul className="ov-tally">{tally.map(([k, c, w]) => <li key={k}><Mark kind={k} /><b>{c}</b> {w}</li>)}</ul>}
      </section>
      <Pane id="ov-valid" className="ov-valid" title={tx('Validités', 'Validity')}><Validity a={a} lang={lang} compact={compact} onOpen={openZone} /></Pane>
      <div className="ov-side">{todo}{people}{log}</div>
    </div>);
}
