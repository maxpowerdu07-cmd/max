// What the stay in dock costs: the calendar of the dock and the hired equipment, what can be saved now, the
// hours booked today, and the rates all of it is worked out with.
import React, { useState } from 'react';
import { useApp } from '../lib/ctx.js';
import { ISSUES, zoneTitle } from '../lib/model.js';
import { fmtHours, fmtMoney, fmtSpan, pick } from '../lib/i18n.js';
import { plateOf } from '../lib/plate.js';
import DockCalendar from '../components/DockCalendar.jsx';
import { Mark, Pane, Plate, ZonePlate } from '../components/ui.jsx';

const HOUR = 3600000;

// A number that commits on blur, so a field can be cleared while typing.
function NumField({ label, value, unit, canEdit, onCommit, fmt, min = 0, step = 1 }) {
  const [v, setV] = useState(String(value));
  const commit = () => { const n = Number(String(v).replace(',', '.')); if (Number.isFinite(n) && n >= min) onCommit(n); else setV(String(value)); };
  return (
    <label className="kv">
      <span className="k">{label}</span>
      {canEdit
        ? <span className="v-in"><input type="text" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} aria-label={label + (unit ? ' (' + unit + ')' : '')} step={step} />{unit && <span className="u" aria-hidden="true">{unit}</span>}</span>
        : <span className="v">{fmt(value)}</span>}
    </label>);
}

export default function Costs() {
  const { ship, a, lang, tx, canEdit, actions, openZone } = useApp();
  const C = ship.costs, cur = C.currency, m = (v) => fmtMoney(v, lang, cur), T = a.timesheet, cost = a.cost;
  const maxMs = Math.max(1, ...T.companies.map((c) => c.ms), T.fwMs);
  const people = (k) => k + ' ' + tx(k > 1 ? 'personnes' : 'personne', k > 1 ? 'people' : 'person');

  // One way to save: what to do, on which place, and what it brings back.
  const line = (s) => {
    if (s.kind === 'blocker') return { mark: s.issues.some((i) => i.sev >= 2) ? 'stop' : 'warn', title: tx('Régulariser ', 'Sort out ') + zoneTitle(s.zone, lang), sub: s.issues.map((i) => pick(lang, ISSUES[i.code].sfr, ISSUES[i.code].sen)).join(', ') + ', ' + people(s.people) };
    if (s.kind === 'expiry') return { mark: 'warn', title: (s.deadline.kind === 'gas' ? tx('Refaire le test gaz : ', 'Redo the gas test: ') : tx('Renouveler le permis : ', 'Renew the permit: ')) + zoneTitle(s.zone, lang), sub: tx('Expire dans ', 'Expires in ') + fmtSpan(s.deadline.ts - a.now, lang) + ', ' + people(s.people) };
    if (s.kind === 'fw') return { mark: 'done', title: tx('Libérer ', 'Release ') + s.fw.name, sub: s.zone ? tx('Veille terminée', 'Watch complete') + (s.overMs > 60000 ? tx(' depuis ', ' for ') + fmtSpan(s.overMs, lang) : '') : tx('Sa zone a été supprimée', 'Their zone was deleted'), act: [tx('Libérer', 'Release'), () => actions.fwRelease(s.fw.id), s.fw.name] };
    return { mark: 'done', title: tx('Restituer ', 'Return ') + s.rental.name, sub: s.why === 'gone' ? tx('Ses travaux ont été supprimés', 'Its work was deleted') : tx('Travaux terminés', 'Work finished') + (s.idleMs > HOUR ? tx(', inactif depuis ', ', idle for ') + fmtSpan(s.idleMs, lang) : ''), act: [tx('Restituer', 'Return'), () => actions.rentalReturn(s.rental.id), s.rental.name] };
  };

  const hour = (key, name, n, money, ms) => (
    <tr key={key}>
      <th scope="row">{name}<small className="narrow">{people(n)}, {m(money)}</small></th>
      <td className="cs-share"><span className="hbar" aria-hidden="true"><i style={{ width: (ms / maxMs * 100) + '%' }} /></span></td>
      <td className="r wide num">{n}</td><td className="r wide num">{m(money)}</td><td className="r num"><b>{fmtHours(ms, lang)}</b></td>
    </tr>);

  return (
    <div className="cs">
      <Pane id="cs-cal" className="cs-cal" title={tx('Calendrier de cale', 'Dock calendar')} aside={<span className="aside">{tx('Journée de cale ', 'Day in dock ')}<b>{m(C.dockDay)}</b></span>}><DockCalendar /></Pane>

      <Pane id="cs-save" className="cs-save" title={tx('À faire pour économiser', 'Ways to save')} count={a.savings.length}>
        <p className="cs-risk">
          <Mark kind={cost.standbyRate > 0 ? 'warn' : 'ok'} large />
          {cost.standbyRate > 0
            ? <span>{tx('Main-d’œuvre exposée à un arrêt', 'Labour at risk of a stoppage')} <b>{m(cost.standbyRate)}</b> {tx('par heure', 'an hour')}<small>{people(cost.standbyPeople)} {tx('sur ', 'on ')}{cost.blockers.length} {tx('travaux non conformes', 'non-compliant works')}{tx(' : un poste d’arrêt coûterait ', ': one shift of stoppage would cost ')}{m(cost.perShift)}</small></span>
            : <span>{tx('Tous les travaux en cours sont conformes : un contrôle ne les arrêterait pas.', 'All works in progress are compliant: an inspection wouldn’t stop them.')}</span>}
        </p>
        {a.savings.length === 0 && <p className="empty">{tx('Rien à signaler : aucun travail exposé, aucun fire watch ni matériel inutile.', 'Nothing to flag: no work at risk, no idle fire watch or equipment.')}</p>}
        {a.savings.map((s) => {
          const l = line(s), zi = s.zone && a.info.get(s.zone.id), open = s.zone ? () => openZone(s.zone.id) : null;
          const body = <><span className="cs-pl">{s.zone ? (l.act ? <Plate text={plateOf(s.zone, s.deck)} /> : <ZonePlate zone={s.zone} deck={s.deck} zi={zi} />) : <Mark kind={l.mark} />}</span><span className="tx">{l.title}<small>{l.sub}</small></span></>;
          const amount = <span className="val">{m(s.amount)} <small>{s.unit === 'h' ? tx('par heure', 'an hour') : tx('par jour', 'a day')}</small></span>;
          return l.act
            ? <div key={s.id} className="ln cs-ln">{body}{canEdit && <button type="button" className="btn sm" onClick={l.act[1]}>{l.act[0]}<span className="sr"> {l.act[2]}</span></button>}{amount}</div>
            : <button key={s.id} type="button" className="ln cs-ln" onClick={open}>{body}{amount}</button>;
        })}
      </Pane>

      <div className="cs-side">
        <Pane id="cs-hours" title={tx('Heures pointées aujourd’hui', 'Hours booked today')} aside={<button type="button" className="btn sm" onClick={actions.exportTimesheet}>{tx('Exporter', 'Export')}<span className="sr"> CSV</span></button>}
          note={tx('D’après les entrées et sorties de zone et les postes de fire watch. L’export CSV s’ouvre dans un tableur.', 'From zone check-ins and fire watch posts. The CSV export opens in a spreadsheet.')}>
          {T.companies.length === 0 && T.fwMs === 0
            ? <p className="empty">{tx('Aucune heure pointée aujourd’hui.', 'No hours booked today.')}</p>
            : (
              <table className="tbl cs-hours">
                <thead><tr>
                  <th scope="col">{tx('Entreprise', 'Company')}</th><th scope="col" className="cs-share"><span className="sr">{tx('Part des heures', 'Share of hours')}</span></th>
                  <th scope="col" className="r wide">{tx('Personnes', 'People')}</th><th scope="col" className="r wide">{tx('Coût', 'Cost')}</th><th scope="col" className="r">{tx('Heures', 'Hours')}</th>
                </tr></thead>
                <tbody>
                  {T.companies.map((c) => hour(c.company || '_', c.company || tx('Sans entreprise', 'No company'), c.people, c.cost, c.ms))}
                  {T.fwMs > 0 && hour('_fw', tx('Fire watch', 'Fire watch'), T.fwPeople, T.fwCost, T.fwMs)}
                </tbody>
                <tfoot><tr>
                  <th scope="row">{tx('Total', 'Total')}<small className="narrow">{m(T.totalCost)}</small></th><td className="cs-share" /><td className="r wide" />
                  <td className="r wide num">{m(T.totalCost)}</td><td className="r num">{fmtHours(T.totalMs, lang)}</td>
                </tr></tfoot>
              </table>)}
        </Pane>

        <Pane id="cs-rates" title={tx('Hypothèses de calcul', 'Assumptions')} note={canEdit ? tx('Ajustez-les aux tarifs du chantier : tous les montants se mettent à jour.', 'Match them to the yard’s rates: every amount updates.') : tx('Seule la coordination peut les modifier.', 'Only coordination can change them.')}>
          <NumField key={'l' + C.labour} label={tx('Main-d’œuvre, par personne et par heure', 'Labour, per person per hour')} unit={cur} value={C.labour} canEdit={canEdit} fmt={m} onCommit={(n) => actions.setCosts({ labour: n })} />
          <NumField key={'f' + C.fireWatch} label={tx('Fire watch, par heure', 'Fire watch, per hour')} unit={cur} value={C.fireWatch} canEdit={canEdit} fmt={m} onCommit={(n) => actions.setCosts({ fireWatch: n })} />
          <NumField key={'d' + C.dockDay} label={tx('Une journée de cale', 'One day in dock')} unit={cur} value={C.dockDay} canEdit={canEdit} fmt={m} onCommit={(n) => actions.setCosts({ dockDay: n })} />
          <NumField key={'s' + C.shift} label={tx('Durée d’un poste (heures)', 'Shift length (hours)')} unit="h" value={C.shift} canEdit={canEdit} min={1} fmt={(v) => v + ' h'} onCommit={(n) => actions.setCosts({ shift: Math.max(1, Math.min(24, n)) })} />
          <NumField key={'c' + C.cooldown} label={tx('Veille après travaux à chaud (minutes)', 'Watch after hot work (minutes)')} unit={tx('min', 'min')} value={C.cooldown} canEdit={canEdit} fmt={(v) => v + ' ' + tx('min', 'min')} onCommit={(n) => actions.setCosts({ cooldown: Math.max(0, Math.min(240, Math.round(n))) })} />
        </Pane>
      </div>
    </div>);
}
