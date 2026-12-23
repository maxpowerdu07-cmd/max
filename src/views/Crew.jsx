// Who is where: the tally board of the ship, one group of names beside the plate of each occupied zone, then
// the empty zones with what keeps their entry shut, the fire watch and the site coordination.
import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useApp } from '../lib/ctx.js';
import { useKept } from '../lib/hot.js';
import { zoneTitle } from '../lib/model.js';
import { entryGate } from '../lib/actions.js';
import { fmtMoney, fmtSince, fmtTime, pick } from '../lib/i18n.js';
import { plateOf } from '../lib/plate.js';
import { Mark, Pane, Plate, ZonePlate } from '../components/ui.jsx';
import { left } from './text.js';

// A fire watch's state as a sign: on post, not started, watch over (to release), or a post that lost
// its zone. A free fire watch is ready to be posted.
const FW_MARK = { active: 'live', cooldown: 'live', waiting: 'idle', releasable: 'done', orphan: 'warn', available: 'ok' };

function LineField({ label, value, canEdit, onCommit, placeholder }) {
  const [v, setV] = useState(value || '');
  return (
    <label className="kv">
      <span className="k">{label}</span>
      {canEdit
        ? <input className="txt" value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v.trim() !== (value || '')) onCommit(v.trim()); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        : <span className="v">{value || '—'}</span>}
    </label>);
}

export default function Crew() {
  const { ship, a, lang, tx, canEdit, can, actions, openZone } = useApp();
  const [fwName, setFwName] = useKept('fwName', '');
  const hotZones = a.rows.filter(({ zone }) => zone.type === 'hot' && zone.status !== 'done');
  const rate = fmtMoney(ship.costs.fireWatch, lang, ship.costs.currency), out = can('entry.out');

  const board = new Map();
  a.occupants.forEach((o) => { const g = board.get(o.zone.id); if (g) g.list.push(o.entry); else board.set(o.zone.id, { zone: o.zone, deck: o.deck, list: [o.entry] }); });
  const empty = a.rows.filter(({ zone }) => zone.status !== 'done' && !board.has(zone.id)).map(({ zone, deck }) => ({ zone, deck, zi: a.info.get(zone.id), gate: entryGate(a.info.get(zone.id)) }));
  empty.sort((x, y) => y.zi.sev - x.zi.sev || (x.gate ? 0 : 1) - (y.gate ? 0 : 1));

  return (
    <div className="crew">
      <div className="cr-main">
      <Pane id="cr-board" title={tx('En zone maintenant', 'In the zones now')} count={a.occupants.length}>
        {board.size === 0 && <p className="empty">{tx('Personne en zone pour l’instant.', 'Nobody in a zone right now.')}</p>}
        {[...board.values()].map((g) => {
          const zi = a.info.get(g.zone.id), risk = zi.issues.some((i) => i.code === 'occupied-risk');
          return (
            <div key={g.zone.id} className={'cr-zone' + (risk ? ' crit' : '')}>
              <button type="button" className="cr-head row-btn" onClick={() => openZone(g.zone.id)}>
                <ZonePlate zone={g.zone} deck={g.deck} zi={zi} size="md" />
                <span className="tx">{zoneTitle(g.zone, lang)}<small>{[g.zone.company, g.deck.name].filter(Boolean).join(', ')}</small></span>
                {risk && <span className="cr-risk">{tx('Test gaz plus valide : faire sortir.', 'Gas test no longer valid: get them out.')}</span>}
              </button>
              <ul className="cr-tallies">
                {g.list.map((e) => (
                  <li key={e.id} className="cr-tally">
                    <b>{e.name}</b>
                    <span className="num">{fmtTime(e.inAt, lang)}<small>{fmtSince(e.inAt, lang)}</small></span>
                    {out && <button type="button" className="btn sm" onClick={() => actions.checkOut(g.zone.id, e.id)}>{tx('Sortie', 'Check out')}<span className="sr"> {e.name}</span></button>}
                  </li>))}
              </ul>
            </div>);
        })}
      </Pane>
      <Pane id="cr-empty" title={tx('Zones vides', 'Empty zones')} count={empty.length}
        note={out ? tx('Les entrées se pointent depuis la fiche de chaque zone. Tout le monde peut pointer une sortie.', 'Entries are recorded from each zone’s sheet. Anyone can record an exit.') : tx('Consultation seule : les entrées et sorties sont pointées par les équipes sur place.', 'View only: entries and exits are recorded by the teams on site.')}>
        {empty.map(({ zone, deck, zi, gate }) => (
          <button key={zone.id} type="button" className="cr-zone cr-free row-btn" onClick={() => openZone(zone.id)}>
            <span className="cr-head"><ZonePlate zone={zone} deck={deck} zi={zi} /><span className="tx">{zoneTitle(zone, lang)}<small>{[zone.company, deck.name].filter(Boolean).join(', ')}</small></span></span>
            {gate
              ? <span className="cr-slot shut"><Mark kind="stop" /><span>{tx('Entrée bloquée : ', 'Entry blocked: ')}{pick(lang, gate.fr, gate.en).toLowerCase()}</span></span>
              : <span className="cr-slot">{tx('Personne', 'Nobody')}</span>}
          </button>))}
      </Pane>
      </div>

      <div className="cr-side">
        <Pane id="cr-fw" title="Fire watch" count={ship.crew.fireWatch.length} aside={<span className="aside">{rate} {tx('par heure', 'an hour')}</span>}
          note={tx('Après des travaux à chaud, le fire watch reste ', 'After hot work, the fire watch stays ') + ship.costs.cooldown + tx(' min, puis peut être libéré.', ' min, then can be released.')}>
          {a.fw.length === 0 && <p className="empty">{tx('Aucun fire watch. Ajoutez les surveillants incendie du chantier.', 'No fire watch yet. Add the site’s fire sentries.')}</p>}
          {a.fw.map((x) => {
            const f = x.f;
            const sub = x.state === 'active' ? tx('En poste depuis ', 'On station for ') + fmtSince(f.since, lang)
              : x.state === 'cooldown' ? tx('Veille après travaux, ', 'Post-work watch, ') + left(x.remaining, lang)
                : x.state === 'releasable' ? tx('Veille terminée, à libérer', 'Watch complete, ready to release')
                  : x.state === 'waiting' ? tx('Affecté, travaux pas encore démarrés', 'Assigned, work not started yet')
                    : x.state === 'orphan' ? tx('Sa zone a été supprimée', 'Their zone was deleted') : tx('Disponible', 'Available');
            return (
              <div key={f.id} className="ln cr-fw">
                <Mark kind={FW_MARK[x.state]} />
                <span className="tx">{f.name}<small>{sub}</small></span>
                {x.zone && <button type="button" className="row-btn cr-at" onClick={() => openZone(x.zone.id)} aria-label={plateOf(x.zone, x.deck) + ', ' + zoneTitle(x.zone, lang)}><Plate text={plateOf(x.zone, x.deck)} /></button>}
                {canEdit && x.state !== 'available' && <button type="button" className="btn sm" onClick={() => actions.fwRelease(f.id, x.state === 'active')}>{tx('Libérer', 'Release')}</button>}
                {canEdit && x.state === 'available' && hotZones.length > 0 && (
                  <select className="input sm" value="" onChange={(e) => { if (e.target.value) actions.fwAssign(f.id, e.target.value); }} aria-label={tx('Poster ', 'Post ') + f.name}>
                    <option value="" disabled>{tx('Poster…', 'Post…')}</option>
                    {hotZones.map(({ zone, deck }) => <option key={zone.id} value={zone.id}>{plateOf(zone, deck)}, {zoneTitle(zone, lang)}</option>)}
                  </select>)}
                {canEdit && x.state === 'available' && <button type="button" className="icon-btn sm" onClick={() => actions.fwRemove(f.id)} aria-label={tx('Retirer ', 'Remove ') + f.name}><Trash2 size={15} aria-hidden="true" /></button>}
              </div>);
          })}
          {canEdit && (
            <form className="ln add" onSubmit={(e) => { e.preventDefault(); actions.fwAdd(fwName); setFwName(''); }}>
              <input className="input" value={fwName} onChange={(e) => setFwName(e.target.value)} placeholder={tx('Nom du fire watch', 'Fire watch name')} aria-label={tx('Nom du fire watch', 'Fire watch name')} />
              <button type="submit" className="btn" disabled={!fwName.trim()}>{tx('Ajouter', 'Add')}</button>
            </form>)}
        </Pane>
        <Pane id="cr-co" title={tx('Coordination du chantier', 'Site coordination')}>
          <LineField key={'c' + ship.id} label={tx('Coordinateur', 'Coordinator')} value={ship.crew.coordinator} canEdit={canEdit} placeholder={tx('Nom', 'Name')} onCommit={(v) => actions.setCrew({ coordinator: v })} />
          <LineField key={'a' + ship.id} label={tx('Assistant', 'Assistant')} value={ship.crew.assistant} canEdit={canEdit} placeholder={tx('Nom (facultatif)', 'Name (optional)')} onCommit={(v) => actions.setCrew({ assistant: v })} />
        </Pane>
      </div>
    </div>);
}
