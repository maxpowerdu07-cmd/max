// The dock calendar: one column a day from docking to undocking, or to the date the present pace leads to. On
// it the time in dock, the work done laid on the same length so that the two compare, and each hired item for as
// long as it is on site.
import React from 'react';
import { useApp } from '../lib/ctx.js';
import { zoneTitle } from '../lib/model.js';
import { DAY, fmtDate, fmtMoney, fmtNum } from '../lib/i18n.js';
import { plateOf } from '../lib/plate.js';
import { Mark, Plate } from './ui.jsx';

const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const MAX = 120; // days shown at most

export default function DockCalendar() {
  const { ship, a, lang, tx, canEdit, actions, openSheet, openZone } = useApp();
  const S = a.schedule, C = ship.costs, m = (v) => fmtMoney(v, lang, C.currency);
  const d0 = dayStart(S.dockIn), end = Math.min(d0 + MAX * DAY, Math.max(S.undock, S.projectedUndock || 0, a.now));
  const days = []; for (let t = d0; t <= end; t = dayStart(t + 26 * 3600000)) days.push(t);
  const d1 = dayStart(days[days.length - 1] + 26 * 3600000), pos = (t) => Math.max(0, Math.min(100, ((t - d0) / (d1 - d0)) * 100)), pct = (v) => v.toFixed(3) + '%';
  const bar = (from, to) => ({ left: pct(pos(from)), width: pct(Math.max(0, pos(to) - pos(from))) });
  const today = dayStart(a.now), step = days.length > 62 ? 7 : days.length > 32 ? 2 : 1, at = days.indexOf(today);
  const week = (i) => i % 7 === 0 && (at < 0 || Math.abs(i - at) > 2); // the only dates a narrow calendar has room for
  const day = (t, o) => fmtDate(t, lang, o || { weekday: 'short', day: 'numeric', month: 'short' });
  const share = (v) => Math.round(Math.max(0, Math.min(1, v)) * 100) + ' %', used = Math.min(1, S.elapsedDays / S.totalDays);
  const late = S.delayDays > 0, days1 = (n) => fmtNum(n, lang, 1) + ' ' + tx(n > 1 ? 'jours' : 'jour', n > 1 ? 'days' : 'day');
  const field = (children, label) => <div className="dc-field" role={label ? 'img' : undefined} aria-label={label} title={label}>{children}{a.now >= d0 && <i className="dc-now" style={{ left: pct(pos(a.now)) }} />}</div>;

  return (
    <div className={'dc' + (canEdit ? '' : ' ro')} style={{ '--days': days.length }}>
      <div className="dc-row dc-head" aria-hidden="true">
        <div className="dc-k" />
        <div className="dc-field">
          {days.map((t, i) => { const d = new Date(t), wk = d.getDay() === 0 || d.getDay() === 6; return (
            <span key={t} className={'dc-day' + (wk ? ' wk' : '') + (week(i) ? ' k' : '') + (t === today ? ' on' : '')} style={{ left: pct(pos(t)), width: pct(100 / days.length) }}>
              {(i === 0 || d.getDate() === 1) && <em>{fmtDate(t, lang, { month: 'long' })}</em>}{i % step === 0 && <b>{d.getDate()}</b>}
            </span>); })}
        </div>
        <div className="dc-v" /><div className="dc-a" />
      </div>

      <div className="dc-row">
        <div className="dc-k"><b>{tx('Navire en cale', 'Vessel in dock')}</b><small>{day(S.dockIn)} {tx('au ', 'to ')}{day(S.undock)}</small></div>
        {field(<>
          <span className="dc-bar plan" style={bar(S.dockIn, S.undock)} />
          <span className="dc-bar" style={bar(S.dockIn, Math.min(a.now, S.undock))} />
          {late && <span className="dc-bar over" style={bar(S.undock, S.projectedUndock)} />}
        </>, tx('Temps de cale écoulé : ', 'Dock time used: ') + share(used))}
        <div className="dc-v">{share(used)}</div>
        <div className="dc-a">{canEdit && <button type="button" className="btn sm" onClick={() => openSheet({ kind: 'vessel' })}>{tx('Modifier les dates', 'Edit dates')}</button>}</div>
      </div>
      <div className="dc-row">
        <div className="dc-k"><b>{tx('Travaux réalisés', 'Work completed')}</b><small>{a.counts.done} {tx(a.counts.done > 1 ? 'terminés sur ' : 'terminé sur ', 'finished of ')}{a.rows.length}</small></div>
        {field(<><span className="dc-bar plan" style={bar(S.dockIn, S.undock)} /><span className="dc-bar" style={bar(S.dockIn, S.dockIn + S.completion * (S.undock - S.dockIn))} /></>, tx('Travaux réalisés : ', 'Work completed: ') + share(S.completion))}
        <div className="dc-v">{share(S.completion)}</div>
        <div className="dc-a" />
      </div>
      <p className={'dc-say' + (late ? ' late' : '')}>
        <Mark kind={late ? 'warn' : 'ok'} />
        {late
          ? <span>{tx('Au rythme actuel, sortie le ', 'At the current pace, undocking on ')}<b>{day(S.projectedUndock)}</b>{tx(' : ', ': ')}{days1(S.delayDays)}{tx(' de retard, soit ', ' late, or ')}<b>{m(S.delayCost)}</b>{tx(' de cale en plus.', ' of extra dock time.')} <small>{tx('Projection : jours écoulés divisés par la part des travaux réalisée.', 'Projection: days used divided by the share of work done.')}</small></span>
          : <span>{tx('Au rythme actuel, la sortie prévue est tenue.', 'At the current pace, the planned undocking holds.')} <small>{tx('Une journée de cale coûte ', 'A day in dock costs ')}{m(C.dockDay)}.</small></span>}
      </p>

      <div className="dc-row dc-sub">
        <div className="dc-k"><h3>{tx('Matériel en location', 'Hired equipment')} <span className="n">{a.rentals.length}</span></h3></div>
        <div className="dc-field" /><div className="dc-v">{a.rentals.length > 0 && <>{m(a.cost.rentalDaily)}{tx('/j', '/day')}</>}</div>
        <div className="dc-a">{canEdit && <button type="button" className="btn sm" onClick={() => openSheet({ kind: 'rental' })}>{tx('Ajouter', 'Add')}</button>}</div>
      </div>
      {a.rentals.length === 0 && <p className="empty">{tx('Aucun matériel en location suivi.', 'No hired equipment tracked.')}</p>}
      {a.rentals.map((r) => {
        const from = r.rental.since, stop = r.why === 'done' && r.zone ? Math.max(from, r.zone.doneAt || a.now) : r.why ? from : a.now;
        return (
          <div key={r.rental.id} className="dc-row">
            <div className="dc-k"><b>{r.rental.name}</b><small>{r.zone && <button type="button" className="row-btn dc-at" onClick={() => openZone(r.zone.id)} title={zoneTitle(r.zone, lang)}><Plate text={plateOf(r.zone, r.deck)} size="sm" /></button>}{r.days} {tx(r.days > 1 ? 'jours' : 'jour', r.days > 1 ? 'days' : 'day')} × {m(r.rental.dayRate)}</small></div>
            {field(<>
              <span className="dc-bar hire" style={bar(from, stop)} />
              {r.idle && <span className="dc-bar idle" style={bar(stop, a.now)} />}
              {r.idle && <span className="dc-word" style={{ left: pct(pos(a.now)) }}>{tx('Inactif', 'Idle')}</span>}
            </>, tx('Sur site depuis le ', 'On site since ') + day(from))}
            <div className="dc-v">{m(r.cost)}</div>
            <div className="dc-a">{canEdit && <button type="button" className="btn sm" onClick={() => actions.rentalReturn(r.rental.id)}>{tx('Restituer', 'Return')}<span className="sr"> {r.rental.name}</span></button>}</div>
          </div>);
      })}
    </div>);
}
