// Everything about one work zone, set out as its permit is: the plate of the place, the state of the work and
// what stops it, the three papers it needs, the access register, the work itself, protective equipment, and
// its place on the plan. In the inspector of a wide screen, or in a sheet on a phone.
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../lib/ctx.js';
import { HAZARDS, STATUS, STATUS_KEYS, mergedChecks, zoneTitle } from '../lib/model.js';
import { fmtClock, fmtSince, fmtSpan, fmtTime, fromLocalInput, pick, toLocalInput } from '../lib/i18n.js';
import { HazardName, HazardTile, Mark, Segmented, StateChip, StatusChip, Stepper, ZonePlate } from '../components/ui.jsx';
import { ago, capFirst, issueText, left } from './text.js';
import { deckRoomNames, geoDeck, zoneMetres, zoneRoom } from '../lib/geo.js';

// A part of the permit: its name, what belongs beside it (a state, a count, a setting), its content.
const Part = ({ title, aside, children, className }) => <section className={'zp-part' + (className ? ' ' + className : '')}><div className="zp-h"><h3>{title}</h3>{aside}</div>{children}</section>;
const State = ({ kind, children }) => <span className={'zp-state ' + kind}><Mark kind={kind} />{children}</span>;

export default function ZonePanel({ zone, deck, inSheet, onClose }) {
  const { a, lang, tx, canEdit, can, actions, ship, pending, go } = useApp();
  const zi = a.info.get(zone.id);
  const h = HAZARDS[zone.type];
  const [name, setName] = useState('');
  const [refused, setRefused] = useState(null);
  useEffect(() => { setName(''); setRefused(null); }, [zone.id]);
  if (!zi) return null;
  // A company account works on its own zones; the coordination on all of them.
  const canStatus = can('zone.status', zone), canWork = can('zone.update', zone), canCheck = can('check.add', zone);
  const bi = (fr, en) => (lang === 'bi' ? <>{fr} <span className="sub-en">/ {en}</span></> : pick(lang, fr, en));
  const live = zone.status !== 'done', started = zone.status === 'progress';

  const gate = zone.type === 'confined' && (!zi.atmo || zi.atmo.state !== 'ok')
    ? (zi.atmo && zi.atmo.state === 'overdue' ? tx('test atmosphérique expiré', 'atmospheric test expired') : tx('aucun test atmosphérique valide', 'no valid atmospheric test'))
    : zone.type === 'hot' && !zi.fwHere.length ? tx('aucun fire watch posté', 'no fire watch posted') : null;

  const permit = zi.permit, atmo = zi.atmo;
  const permitState = permit.state === 'ok' ? <State kind="ok">{tx('Valide', 'Valid')}</State> : permit.state === 'expired' ? <State kind="warn">{tx('Expiré', 'Expired')}</State> : live ? <State kind={started ? 'warn' : 'idle'}>{tx('Manquant', 'Missing')}</State> : null;
  const permitLine = permit.state === 'expired' ? tx('Expiré ', 'Expired ') + ago(a.now - permit.validUntil, lang)
    : permit.validUntil ? tx('Valable jusqu’à ', 'Valid until ') + fmtTime(permit.validUntil, lang) + ', ' + left(permit.remaining, lang) : tx('Sans échéance', 'No end time');
  const checks = zone.type === 'confined' ? mergedChecks(zone, pending) : [];
  const availableFw = ship.crew.fireWatch.filter((f) => f.status !== 'posted');
  // Compartment: typed on the zone, else the room of the deck plan under it (link with the piping module).
  const room = zoneRoom(zone, deck), roomName = room ? pick(lang, room.fr, room.en) : null;
  const compName = (zone.compartment || '').trim() || roomName;
  const cooldown = zone.type === 'hot' && zone.status === 'done' ? a.fw.find((f) => f.zone && f.zone.id === zone.id && (f.state === 'cooldown' || f.state === 'releasable')) : null;

  // The place in the ship's own terms, when the drawing gives them: frames and size in metres.
  const g = geoDeck(deck), box = g ? zoneMetres(g.m, zone) : null;
  const metres = (v) => v.toLocaleString(lang === 'en' ? 'en-GB' : lang === 'bg' ? 'bg-BG' : 'fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const where = box ? tx('Couples ', 'Frames ') + Math.round(box.x0 / 0.6) + tx(' à ', ' to ') + Math.round(box.x1 / 0.6) + ', ' + metres(box.x1 - box.x0) + ' × ' + metres(box.y1 - box.y0) + ' m' : null;

  function submit(e) {
    e.preventDefault();
    const r = actions.checkIn(zone.id, name);
    if (r.ok) { setName(''); setRefused(null); } else if (r.fr) setRefused(r);
  }

  return (
    <div className={'zp hz-' + zone.type + (inSheet ? ' in-sheet' : '')}>
      {!inSheet && (
        <div className="zp-head">
          <ZonePlate zone={zone} deck={deck} zi={zi} size="lg" />
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label={tx('Fermer la fiche', 'Close the zone')}><X size={16} strokeWidth={2.4} aria-hidden="true" /></button>
          <h2>{zoneTitle(zone, lang)}</h2>
          <p>{[zone.company, deck.name].filter(Boolean).join(', ')}</p>
        </div>)}
      <p className="zp-hz"><HazardTile type={zone.type} /><b><HazardName type={zone.type} lang={lang} /></b></p>

      <div className="zp-status">
        {canStatus
          ? <Segmented block value={zone.status} onChange={(v) => actions.setZoneStatus(zone.id, v)} label={tx('Statut', 'Status')} options={STATUS_KEYS.map((k) => ({ value: k, label: pick(lang, STATUS[k].fr, STATUS[k].en) }))} />
          : <StatusChip status={zone.status} lang={lang} />}
        {zi.state === 'ready' && <StateChip zi={zi} lang={lang} />}
      </div>
      {(zi.issues.length > 0 || zi.prep.length > 0 || cooldown) && (
        <ul className="zp-issues">
          {zi.issues.map((is, i) => <li key={'i' + i} className={is.sev >= 2 ? 'stop' : 'warn'}><Mark kind={is.sev >= 2 ? 'stop' : 'warn'} /><span>{issueText(is, lang)}</span></li>)}
          {zi.prep.length > 0 && <li><Mark kind="idle" /><span>{tx('Avant de démarrer : ', 'Before starting: ')}{zi.prep.map((is) => issueText(is, lang).toLowerCase()).join(', ')}</span></li>}
          {cooldown && <li><Mark kind={cooldown.state === 'cooldown' ? 'live' : 'done'} /><span>{cooldown.state === 'cooldown' ? tx('Veille incendie après travaux : ', 'Post-work fire watch: ') + left(cooldown.remaining, lang) : tx('Veille terminée : le fire watch peut être libéré.', 'Watch complete: the fire watch can be released.')}</span></li>}
        </ul>)}

      <Part title={tx('Permis', 'Permit')} aside={permitState}>
        <p className="zp-req">{bi(h.permit.fr, h.permit.en)}</p>
        {zone.permit ? (<>
          <div className="zp-line">
            <span className="tx">{zone.permit.name}<small>{permitLine}</small></span>
            <button type="button" className="btn sm" onClick={() => actions.openDoc('permit', zone.permit)}>{tx('Voir', 'View')}</button>
          </div>
          {canEdit && (<>
            <label className="kv"><span className="k">{tx('Valable jusqu’à', 'Valid until')}</span>
              <input className="input zp-when" type="datetime-local" value={zone.permit.validUntil ? toLocalInput(zone.permit.validUntil) : ''} onChange={(e) => { const t = fromLocalInput(e.target.value); if (t) actions.setPermitUntil(zone.id, t); }} />
            </label>
            <div className="zp-acts">
              <button type="button" className="btn sm" onClick={() => actions.pickDoc(zone.id, 'permit')}>{tx('Remplacer', 'Replace')}</button>
              <button type="button" className="btn sm" onClick={() => actions.removePermit(zone.id)}>{tx('Retirer', 'Remove')}</button>
            </div>
          </>)}
        </>) : canEdit
          ? <div className="zp-acts"><button type="button" className="btn block" onClick={() => actions.pickDoc(zone.id, 'permit')}>{tx('Importer le permis (photo ou scan)', 'Upload the permit (photo or scan)')}</button></div>
          : <p className="zp-none">{tx('Aucun permis importé.', 'No permit uploaded.')}</p>}
      </Part>

      {zone.type === 'confined' && (
        <Part title={tx('Tests atmosphériques', 'Gas tests')} aside={canWork
          ? <select className="input sm" value={zone.interval || 12} onChange={(e) => actions.updateZone(zone.id, { interval: Number(e.target.value) })} aria-label={tx('Intervalle entre deux tests', 'Interval between tests')}>
              {[4, 8, 12, 24].map((v) => <option key={v} value={v}>{tx('Toutes les ', 'Every ') + v + ' h'}</option>)}
            </select>
          : <span className="n">{tx('Toutes les ', 'Every ')}{zone.interval || 12} h</span>}>
          <div className={'zp-line zp-gas ' + atmo.state}>
            <Mark kind={atmo.state === 'ok' ? 'ok' : atmo.state === 'overdue' ? 'stop' : 'warn'} large />
            <span className="tx">{atmo.state === 'none' ? tx('Aucun test enregistré', 'No test recorded') : atmo.state === 'overdue' ? tx('En retard de ', 'Overdue by ') + fmtSpan(-atmo.remaining, lang) : tx('Prochain test dans ', 'Next test in ') + fmtSpan(atmo.remaining, lang)}
              {atmo.state !== 'none' && <small>{tx('Dernier test à ', 'Last test at ')}{fmtTime(atmo.last, lang)}</small>}</span>
            {atmo.state !== 'none' && <span className="zp-big">{fmtTime(atmo.due, lang)}</span>}
          </div>
          {checks.slice(0, 5).map((c) => (
            <div key={c.id} className="zp-line">
              <span className="at">{fmtClock(c.ts, lang)}</span>
              <span className="tx">{c.by}{c.pending && <small>{tx('en attente de réseau', 'waiting for network')}</small>}</span>
              <button type="button" className="btn sm" onClick={() => actions.openDoc('atmo', c)}>{tx('Voir', 'View')}</button>
            </div>))}
          {canCheck && (
            <div className="zp-acts">
              <button type="button" className={'btn block' + (atmo.state !== 'ok' && live ? ' primary' : '')} onClick={() => actions.pickDoc(zone.id, 'check')}>{tx('Nouveau contrôle (photo de la fiche)', 'New check (photo of the sheet)')}</button>
              <p className="hint">{tx('Hors-ligne, le contrôle reste sur l’appareil et part au retour du réseau.', 'Offline, the check stays on the device and is sent when the network returns.')}</p>
            </div>)}
        </Part>)}

      {zone.type === 'hot' && (
        <Part title="Fire watch" aside={live && !zi.fwHere.length ? <State kind={started ? 'stop' : 'idle'}>{tx('Absent', 'None')}</State> : null}>
          {zi.fwHere.map((f) => (
            <div key={f.id} className="zp-line">
              <span className="tx">{f.name}<small>{tx('En poste depuis ', 'On station for ')}{fmtSince(f.since, lang)}</small></span>
              {canEdit && <button type="button" className="btn sm" onClick={() => actions.fwRelease(f.id, started)}>{tx('Libérer', 'Release')}</button>}
            </div>))}
          {!zi.fwHere.length && <p className="zp-none">{tx('Aucun fire watch posté sur cette zone.', 'No fire watch posted on this zone.')}</p>}
          {canEdit && live && (
            <div className="zp-acts">
              {availableFw.length
                ? <select className="input" value="" onChange={(e) => { if (e.target.value) actions.fwAssign(e.target.value, zone.id); }} aria-label={tx('Poster un fire watch', 'Post a fire watch')}>
                    <option value="" disabled>{tx('Poster un fire watch…', 'Post a fire watch…')}</option>
                    {availableFw.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                : <button type="button" className="btn sm" onClick={() => go('crew')}>{tx('Aucun disponible : voir l’équipe', 'None available: see crew')}</button>}
            </div>)}
        </Part>)}

      <Part title={tx('Accès', 'Access')} aside={<span className="n">{zi.occupants.length} {tx('en zone', 'inside')}</span>}>
        {zi.occupants.length === 0 && <p className="zp-none">{tx('Personne dans la zone.', 'Nobody in the zone.')}</p>}
        {zi.occupants.map((e) => (
          <div key={e.id} className="zp-line">
            <span className="tx">{e.name}</span>
            <span className="at">{fmtTime(e.inAt, lang)}, {fmtSince(e.inAt, lang)}</span>
            {can('entry.out') && <button type="button" className="btn sm" onClick={() => actions.checkOut(zone.id, e.id)}>{tx('Sortie', 'Check out')}</button>}
          </div>))}
        {live && can('entry.in') && (<>
          {gate && <p className="zp-alert"><Mark kind="stop" /><span>{tx('Entrée bloquée : ', 'Entry blocked: ')}{gate}.</span></p>}
          <form className="zp-in" onSubmit={submit}>
            <input className="input" value={name} onChange={(e) => { setName(e.target.value); setRefused(null); }} placeholder={tx('Nom de l’intervenant', 'Worker’s name')} aria-label={tx('Nom de l’intervenant', 'Worker’s name')} autoComplete="off" />
            <button type="submit" className="btn" disabled={!name.trim()}>{tx('Entrée', 'Check in')}</button>
          </form>
          {refused && <p className="zp-alert" role="alert"><Mark kind="stop" /><span>{tx('Entrée refusée et consignée au journal : ', 'Entry refused and logged: ')}{pick(lang, refused.fr, refused.en).toLowerCase()}.</span></p>}
        </>)}
      </Part>

      <Part title={tx('Travaux', 'Work')}>
        {canWork ? (<>
          <div className="zp-form">
            <label className="field"><span className="lbl">{tx('Description', 'Description')}</span><input className="input" value={zone.work} onChange={(e) => actions.updateZone(zone.id, { work: e.target.value })} placeholder={tx('Sablage de la carène', 'Hull blasting')} /></label>
            {canEdit
              ? <label className="field"><span className="lbl">{tx('Entreprise', 'Company')}</span><input className="input" value={zone.company} onChange={(e) => actions.updateZone(zone.id, { company: e.target.value })} placeholder="Nordweld Marine" /></label>
              : <div className="field"><span className="lbl">{tx('Entreprise', 'Company')}</span><span className="input ro">{zone.company || '—'}</span></div>}
            <label className="field"><span className="lbl">{tx('Compartiment', 'Compartment')}</span>
              <input className="input" list={'rooms-' + zone.id} value={zone.compartment || ''} onChange={(e) => actions.updateZone(zone.id, { compartment: e.target.value })}
                placeholder={roomName ? roomName + tx(' (d’après le plan)', ' (from the plan)') : tx('WBT 1P, salle des machines…', 'WBT 1P, engine room…')} />
              <datalist id={'rooms-' + zone.id}>{deckRoomNames(deck, lang).map((r) => <option key={r} value={r} />)}</datalist>
            </label>
            <label className="field"><span className="lbl">{tx('Ligne ou tôle concernée', 'Line or plate concerned')}</span>
              <input className="input" value={zone.line || ''} onChange={(e) => actions.updateZone(zone.id, { line: e.target.value })} placeholder="FO-201, PL-1012" autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
              <span className="hint">{tx('Relie la zone au module Tuyauterie : alertes de travail à chaud et consignations.', 'Links the zone to the Piping module: hot work alerts and lockouts.')}</span>
            </label>
          </div>
          <div className="kv">
            <span className="k">{tx('Effectif prévu', 'Planned crew')}<small className="sub">{tx('Sert au coût d’un arrêt', 'Used for the stoppage cost')}</small></span>
            <Stepper value={zone.crew || 2} onChange={(v) => actions.updateZone(zone.id, { crew: v })} min={1} max={40} label={tx('Effectif prévu', 'Planned crew')} lessLabel={tx('Une personne de moins', 'One person fewer')} moreLabel={tx('Une personne de plus', 'One more person')} />
          </div>
        </>) : (<>
          <div className="kv"><span className="k">{tx('Entreprise', 'Company')}</span><span className="v">{zone.company || '—'}</span></div>
          <div className="kv"><span className="k">{tx('Compartiment', 'Compartment')}</span><span className="v">{compName || '—'}</span></div>
          {zone.line && <div className="kv"><span className="k">{tx('Ligne ou tôle', 'Line or plate')}</span><span className="v">{zone.line}</span></div>}
          <div className="kv"><span className="k">{tx('Effectif prévu', 'Planned crew')}</span><span className="v">{zone.crew || 2}</span></div>
        </>)}
      </Part>

      <Part title={tx('Équipements de protection', 'Protective equipment')}>
        <ul className="zp-ppe">{h.epi.map((e, i) => <li key={i}>{typeof bi(e.fr, e.en) === 'string' ? capFirst(bi(e.fr, e.en)) : bi(capFirst(e.fr), e.en)}</li>)}</ul>
      </Part>

      {(canWork || where) && (
        <Part title={tx('Place sur le plan', 'Place on the plan')}>
          {where && <p className="zp-none num">{where}</p>}
          {canWork && (<>
            <label className="zp-size"><span>{tx('Largeur', 'Width')}</span><input type="range" min="1" max="100" value={Math.round(zone.w)} onChange={(e) => actions.updateZone(zone.id, { w: Math.max(1, Math.min(100 - zone.x, Number(e.target.value))) })} /><output className="num">{Math.round(zone.w)} %</output></label>
            <label className="zp-size"><span>{tx('Longueur', 'Length')}</span><input type="range" min="1" max="100" value={Math.round(zone.h)} onChange={(e) => actions.updateZone(zone.id, { h: Math.max(1, Math.min(100 - zone.y, Number(e.target.value))) })} /><output className="num">{Math.round(zone.h)} %</output></label>
            <p className="zp-none hint">{tx('Sur le plan : glisser la zone pour la déplacer, un coin pour la redimensionner.', 'On the plan: drag the zone to move it, a corner to resize it.')}</p>
            {can('zone.remove', zone) && <div className="zp-acts"><button type="button" className="btn block zp-del" onClick={() => actions.removeZone(zone.id)}>{tx('Supprimer la zone', 'Delete zone')}</button></div>}
          </>)}
        </Part>)}
    </div>);
}
