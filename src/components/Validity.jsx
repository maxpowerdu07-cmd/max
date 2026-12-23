// What is valid until when: one lane for each gas test, permit and fire watch, on the clock of the shift. A gas
// test fills the time it covers, a permit runs up to its end, a fire watch lasts as long as someone stands
// there; what has run out goes on in crimson up to now. Under the pointer or the focus a lane adds when it began
// or the time it has left, and it opens its zone.
import React, { useMemo } from 'react';
import { zoneTitle } from '../lib/model.js';
import { fmtSpan, fmtTime, pick } from '../lib/i18n.js';
import { plateOf } from '../lib/plate.js';
import { left } from '../views/text.js';
import { ZonePlate } from './ui.jsx';

const HOUR = 3600000;

// The lanes, by zone: [{ zone, deck, zi, lanes: [{ kind, from, to, late, free, word, end, more }] }]. from null: open to the left.
function validityRows(a, lang) {
  const tx = (fr, en) => pick(lang, fr, en), out = [];
  a.rows.forEach(({ zone, deck }) => {
    const zi = a.info.get(zone.id), lanes = [], live = zone.status !== 'done';
    if (live && zi.atmo && zi.atmo.last) {
      const over = zi.atmo.state === 'overdue';
      lanes.push({ kind: 'gas', from: zi.atmo.last, to: zi.atmo.due, late: over, word: over ? tx('Test gaz en retard de ', 'Gas test overdue by ') + fmtSpan(zi.atmo.remaining, lang) : tx('Test gaz', 'Gas test'), end: over ? '' : fmtTime(zi.atmo.due, lang), more: tx('test à ', 'tested at ') + fmtTime(zi.atmo.last, lang) + (over ? '' : ', ' + left(zi.atmo.remaining, lang)) });
    }
    if (live && zi.permit.validUntil) {
      const over = zi.permit.state === 'expired';
      lanes.push({ kind: 'permit', from: null, to: zi.permit.validUntil, late: over, word: over ? tx('Permis expiré depuis ', 'Permit expired for ') + fmtSpan(a.now - zi.permit.validUntil, lang) : tx('Permis', 'Permit'), end: over ? '' : fmtTime(zi.permit.validUntil, lang), more: over ? '' : left(zi.permit.remaining, lang) });
    }
    a.fw.forEach((x) => {
      if (!x.zone || x.zone.id !== zone.id || !x.f.since) return;
      if (x.end) lanes.push({ kind: 'watch', from: x.f.since, split: zone.doneAt, to: x.end, word: x.state === 'releasable' ? tx('Veille terminée, libérer ', 'Watch over, release ') + x.f.name : tx('Veille de ', 'Watch by ') + x.f.name, end: x.state === 'releasable' ? '' : fmtTime(x.end, lang), free: x.state === 'releasable', more: x.state === 'releasable' ? '' : left(x.remaining, lang) });
      else lanes.push({ kind: 'watch', from: x.f.since, to: a.now, word: tx('Fire watch ', 'Fire watch ') + x.f.name, end: '', more: tx('en poste depuis ', 'on station since ') + fmtTime(x.f.since, lang) });
    });
    if (lanes.length) out.push({ zone, deck, zi, lanes });
  });
  const first = (r) => Math.min(...r.lanes.map((l) => l.to));
  return out.sort((x, y) => first(x) - first(y));
}

export default function Validity({ a, lang, compact, onOpen }) {
  const rows = useMemo(() => validityRows(a, lang), [a, lang]);
  const now = a.now, ends = rows.flatMap((r) => r.lanes.map((l) => l.to));
  const t0 = now - (compact ? 3 : 4) * HOUR, last = Math.min(now + 14 * HOUR, Math.max(now + 3 * HOUR, ...ends));
  const t1 = last + Math.max(HOUR, (last - t0) * (compact ? 0.02 : 0.2)), pos = (t) => Math.max(0, Math.min(100, ((t - t0) / (t1 - t0)) * 100));
  const every = (t1 - t0) / HOUR > (compact ? 7 : 16) ? 4 : (t1 - t0) / HOUR > (compact ? 4 : 9) ? 2 : 1, ticks = [];
  const h0 = new Date(t0); h0.setMinutes(0, 0, 0);
  for (let t = h0.getTime() + HOUR; t < t1; t += HOUR) if (new Date(t).getHours() % every === 0) ticks.push(t);
  if (!rows.length) return <p className="empty">{pick(lang, 'Aucun permis, test gaz ou fire watch en cours.', 'No permit, gas test or fire watch running.')}</p>;
  const pct = (v) => v.toFixed(2) + '%';
  return (
    <div className="vd" style={{ '--now': pos(now) / 100 }}>
      <div className="vd-axis" aria-hidden="true">
        <div className="vd-field">
          {ticks.map((t) => <span key={t} className="vd-tick" style={{ left: pct(pos(t)) }}><i>{Math.abs(pos(t) - pos(now)) > (compact ? 14 : 5) ? fmtTime(t, lang) : ''}</i></span>)}
          <span className="vd-now" style={{ left: pct(pos(now)) }}><i>{fmtTime(now, lang)}</i></span>
        </div>
      </div>
      {rows.map(({ zone, deck, zi, lanes }) => (
        <button key={zone.id} type="button" className={'vd-row hz-' + zone.type} onClick={() => onOpen(zone.id)}
          aria-label={plateOf(zone, deck) + ', ' + zoneTitle(zone, lang) + '. ' + lanes.map((l) => l.word + (l.end ? ' ' + l.end : '') + (l.more ? ', ' + l.more : '')).join(', ')}>
          <span className="vd-plate"><ZonePlate zone={zone} deck={deck} zi={zi} size={compact ? 'sm' : undefined} /></span>
          <span className="vd-lanes">
            {lanes.map((l, i) => {
              const x0 = l.from == null ? 0 : pos(l.from), x1 = pos(l.to), xs = l.split ? pos(l.split) : x1, to = Math.max(x1, l.late || l.free ? pos(now) : 0);
              return (
                <span key={i} className={'vd-lane ' + l.kind + (l.late ? ' late' : '') + (l.free ? ' free' : '')}>
                  <span className="vd-bar" style={{ left: pct(x0), width: pct(Math.max(0, xs - x0)) }} />
                  {l.split && <span className="vd-bar after" style={{ left: pct(xs), width: pct(Math.max(0, x1 - xs)) }} />}
                  {l.late && <span className="vd-bar over" style={{ left: pct(x1), width: pct(Math.max(0, pos(now) - x1)) }} />}
                  {l.kind === 'permit' && !l.late && <span className="vd-stop" style={{ left: pct(x1) }} />}
                  <span className="vd-tail">{!compact && <i style={{ flexBasis: pct(to) }} />}<span className="vd-word">{l.word}{l.end && <b>{l.end}</b>}{l.more && !compact && <span className="vd-more">, {l.more}</span>}</span></span>
                </span>);
            })}
          </span>
        </button>))}
    </div>);
}
