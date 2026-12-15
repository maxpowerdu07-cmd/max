import React from 'react';
import { ChevronRight } from 'lucide-react';
import { useApp } from '../lib/ctx.js';
import { HAZARDS, HAZARD_KEYS, zoneTitle } from '../lib/model.js';
import { fmtDate, fmtMoney, fmtNum, fmtTime, pick } from '../lib/i18n.js';
import ShipProfile from '../components/ShipProfile.jsx';
import { HazardTile, Mark, Section, useIsCompact } from '../components/ui.jsx';
import { alertLabel, alertSubject, capFirst, inSpan } from './text.js';

const HOUR = 3600000;
const STATE_MARK = { blocked: 'stop', attention: 'warn', prepare: 'idle', ready: 'ok' };

// The overview is one sheet of ruled cells that share their borders, like the title block of a drawing:
// the profile, what needs doing, the readouts, then the registers (to do, deadlines, site journal).
export default function Overview() {
  const { ship, a, lang, tx, go, openZone, openSheet } = useApp();
  const compact = useIsCompact();
  const S = a.schedule, cur = ship.costs.currency;
  const n = a.alerts.length;
  const today = capFirst(fmtDate(a.now, lang, { weekday: 'long', day: 'numeric', month: 'long' }));
  const sub = today + ', ' + (S.started ? tx('jour ', 'day ') + S.dayNo + tx(' sur ', ' of ') + S.calDays + tx(' en cale', ' in dock') : tx('entrée en cale le ', 'docking on ') + fmtDate(S.dockIn, lang));

  const states = { blocked: 0, attention: 0, prepare: 0, ready: 0 };
  a.activeRows.forEach(({ zone }) => { states[a.info.get(zone.id).state] += 1; });
  const order = ['blocked', 'attention', 'prepare', 'ready'];
  const words = { blocked: [tx('bloqué', 'blocked'), tx('bloqués', 'blocked')], attention: [tx('à régulariser', 'to sort out'), tx('à régulariser', 'to sort out')], prepare: [tx('à préparer', 'to prepare'), tx('à préparer', 'to prepare')], ready: [tx('prêt', 'ready'), tx('prêts', 'ready')] };
  const worst = a.alerts.length ? (a.alerts[0].sev >= 2 ? 'stop' : 'warn') : 'ok';

  const fwOn = a.fw.filter((x) => x.state === 'active' || x.state === 'cooldown').length;
  const logs = (ship.log || []).slice(0, 8);
  const hUnit = lang === 'bg' ? 'ч' : 'h';
  const when = (ts, span) => (Math.abs(ts - a.now) < span ? fmtTime(ts, lang) : fmtDate(ts, lang, { day: 'numeric', month: 'short' }));

  return (
    <>
      <div className="page-head">
        <div><h1 className="t-large">{tx('Aperçu', 'Summary')}</h1><p className="page-sub">{sub}</p></div>
      </div>

      <div className="ov">
        <div className="ov-art">
          <div className="ov-draw"><ShipProfile ship={ship} a={a} lang={lang} compact={compact} onOpen={openZone} /></div>
          <div className="ov-legend legend">
            {HAZARD_KEYS.map((k) => <span key={k}><HazardTile type={k} />{pick(lang, HAZARDS[k].label.fr, HAZARDS[k].label.en)}</span>)}
            <span><Mark kind="stop" />{tx('Bloqué', 'Blocked')}</span>
            <span><Mark kind="warn" />{tx('À régulariser', 'To sort out')}</span>
          </div>
        </div>

        <section className="ov-sum" aria-labelledby="ov-sum-t">
          <div className="ov-sum-main">
            <h2 id="ov-sum-t" className="ov-sum-title"><Mark kind={worst} large />{n ? n + ' ' + tx(n > 1 ? 'points à traiter' : 'point à traiter', n > 1 ? 'items need attention' : 'item needs attention') : tx('Chantier conforme', 'Site compliant')}</h2>
            <p className="ov-sum-sub">{n ? alertLabel(a.alerts[0], lang) + (lang === 'bi' ? ' : ' : ': ') + alertSubject(a.alerts[0], lang) : tx('Espaces confinés testés, travaux à chaud couverts, aucun conflit.', 'Confined spaces tested, hot work covered, no conflicts.')}</p>
          </div>
          <div className="ov-sum-act">
            <button type="button" className="btn primary" onClick={() => openSheet({ kind: 'report' })}>{tx('Rapport journalier', 'Daily report')}</button>
            <button type="button" className="btn" onClick={() => go('plan')}>{tx('Ouvrir le plan', 'Open the plan')}</button>
          </div>
          {a.activeRows.length > 0 && (
            <div className="ov-tally">
              <span className="ov-tally-k" id="ov-tally-k">{tx('Travaux actifs', 'Active works')}</span>
              <ul aria-labelledby="ov-tally-k">
                {order.map((st) => (
                  <li key={st} className={states[st] ? '' : 'zero'}><Mark kind={STATE_MARK[st]} /><span className="num">{states[st]}</span> {words[st][states[st] > 1 ? 1 : 0]}</li>))}
              </ul>
            </div>)}
          {a.cost.standbyRate > 0 && (
            <button type="button" className="ov-cost" onClick={() => go('costs')}>
              <span className="ov-cost-tx">
                <span className="ov-cost-k">{tx('Main-d’œuvre exposée à un arrêt', 'Labour at risk of a stoppage')}</span>
                <span className="ov-cost-sub">{a.cost.standbyPeople} {tx('personnes sur ', 'people on ')}{a.cost.blockers.length} {tx('travaux non conformes', 'non-compliant works')}</span>
              </span>
              <span className="ov-cost-v num">{fmtMoney(a.cost.standbyRate, lang, cur)}<small>{tx('/h', '/h')}</small></span>
              <ChevronRight className="row-chev" size={18} aria-hidden="true" />
            </button>)}
        </section>

        <div className="ov-read">
          <button type="button" className="ov-field" onClick={() => go('works')}><span className="k">{tx('Travaux en cours', 'Works in progress')}</span><span className="v num">{a.counts.progress}</span></button>
          <button type="button" className="ov-field" onClick={() => go('crew')}><span className="k">{tx('Personnes en zone', 'People in zones')}</span><span className="v num">{a.occupants.length}</span></button>
          <button type="button" className="ov-field" onClick={() => go('crew')}><span className="k">{tx('Fire watch en poste', 'Fire watch posted')}</span><span className="v num">{fwOn}<small> / {ship.crew.fireWatch.length}</small></span></button>
          <button type="button" className="ov-field" onClick={() => go('costs')}><span className="k">{tx('Heures pointées aujourd’hui', 'Hours booked today')}</span><span className="v num">{fmtNum(a.timesheet.totalMs / HOUR, lang, 1)}<small> {hUnit}</small></span></button>
        </div>

        <Section className="ov-alerts" title={tx('À traiter', 'Needs attention')} count={n}>
          <div className="group">
            {n === 0 && <p className="row-empty ov-ok"><Mark kind="ok" />{tx('Tous les espaces confinés sont à jour, les travaux à chaud sont couverts et aucun conflit n’est détecté.', 'All confined spaces are up to date, hot work is covered and no conflict is detected.')}</p>}
            {a.alerts.map((al) => (
              <button key={al.id} type="button" className={'row ov-al' + (al.sev >= 3 ? ' crit' : '')} onClick={() => openZone(al.zone.id)}>
                <Mark kind={al.sev >= 2 ? 'stop' : 'warn'} />
                <span className="row-main"><span className="row-title">{alertLabel(al, lang)}</span><span className="row-sub">{alertSubject(al, lang)}, {al.deck.name}</span></span>
                <ChevronRight className="row-chev" size={18} aria-hidden="true" />
              </button>))}
          </div>
        </Section>

        <Section className="ov-due" title={tx('Échéances', 'Coming up')}>
          <div className="group">
            {a.deadlines.length === 0 && <p className="row-empty">{tx('Aucune échéance.', 'Nothing due.')}</p>}
            {a.deadlines.slice(0, 6).map((d) => {
              const title = d.kind === 'gas' ? tx('Test gaz', 'Gas test') : d.kind === 'permit' ? tx('Fin de permis', 'Permit ends') : d.kind === 'fw' ? tx('Fin de veille incendie', 'Post-work watch ends') : tx('Sortie de cale prévue', 'Planned undocking');
              const what = d.kind === 'undock' ? ship.name : d.kind === 'fw' ? d.fw.name + ', ' + zoneTitle(d.zone, lang) : zoneTitle(d.zone, lang);
              const soon = d.ts - a.now < 2 * HOUR && d.kind !== 'undock';
              return (
                <button key={d.id} type="button" className={'row ov-reg' + (soon ? ' soon' : '')} onClick={() => (d.zone ? openZone(d.zone.id) : go('costs'))}>
                  <span className="row-time">{when(d.ts, 20 * HOUR)}</span>
                  <span className="row-main"><span className="row-title">{title}</span><span className="row-sub">{what}</span></span>
                  <span className="ov-in num">{soon && <Mark kind="warn" />}{inSpan(d.ts - a.now, lang)}</span>
                  <ChevronRight className="row-chev" size={18} aria-hidden="true" />
                </button>);
            })}
          </div>
        </Section>

        <Section className="ov-log" title={tx('Journal du chantier', 'Site log')}>
          <div className="group">
            {logs.length === 0 && <p className="row-empty">{tx('Les permis, contrôles et mouvements de fire watch s’inscrivent ici avec leur heure.', 'Permits, checks and fire watch moves are recorded here with their time.')}</p>}
            {logs.map((l) => (
              <div key={l.id} className="row ov-reg">
                <span className="row-time">{l.ts >= a.now - 20 * HOUR ? fmtTime(l.ts, lang) : fmtDate(l.ts, lang, { day: 'numeric', month: 'short' })}</span>
                <span className="row-main"><span className="row-title">{pick(lang, l.fr, l.en)}</span>{l.by && <span className="row-sub">{l.by}</span>}</span>
              </div>))}
          </div>
        </Section>
      </div>
    </>
  );
}
