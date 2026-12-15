import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../lib/ctx.js';
import { HAZARDS, STATUS, STATUS_KEYS, mergedChecks, zoneTitle } from '../lib/model.js';
import { fmtClock, fmtSince, fmtSpan, fmtTime, fromLocalInput, pick, toLocalInput } from '../lib/i18n.js';
import { Chip, HazardName, HazardTile, Mark, Segmented, StateChip, StatusChip, Stepper } from '../components/ui.jsx';
import { ago, issueText, left } from './text.js';
import { deckRoomNames, zoneRoom } from '../lib/geo.js';

// A heading band of the form, with what belongs beside it on the right (a count, a state, a setting).
const Head = ({ children, aside }) => <h3 className="zp-h"><span>{children}</span>{aside}</h3>;

// Everything about one work zone, laid out like a permit form: the title block, the state of the work,
// its particulars, the access register, the permit, gas tests, fire watch, PPE, then its size on the plan.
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
  const bi = (fr, en) => (lang === 'bi' ? fr + ' / ' + en : pick(lang, fr, en));
  const live = zone.status !== 'done';

  const gate = zone.type === 'confined' && (!zi.atmo || zi.atmo.state !== 'ok')
    ? (zi.atmo && zi.atmo.state === 'overdue' ? tx('test atmosphérique expiré', 'atmospheric test expired') : tx('aucun test atmosphérique valide', 'no valid atmospheric test'))
    : zone.type === 'hot' && !zi.fwHere.length ? tx('aucun fire watch posté', 'no fire watch posted') : null;

  // The permit's state: valid reads as a sign and a word, a missing or expired permit as a tag.
  const permit = zi.permit;
  const permitState = permit.state === 'ok' ? <span className="status"><Mark kind="ok" />{tx('Valide', 'Valid')}</span> : permit.state === 'expired' ? <Chip tone="danger">{tx('Expiré', 'Expired')}</Chip> : <Chip tone={zone.status === 'progress' ? 'warn' : ''}>{tx('Manquant', 'Missing')}</Chip>;
  const permitLine = permit.state === 'expired' ? tx('Expiré ', 'Expired ') + ago(a.now - permit.validUntil, lang)
    : permit.validUntil ? tx('Valable jusqu’à ', 'Valid until ') + fmtTime(permit.validUntil, lang) + ' (' + left(permit.remaining, lang) + ')' : tx('Sans échéance', 'No end time');

  const checks = zone.type === 'confined' ? mergedChecks(zone, pending) : [];
  const atmo = zi.atmo;
  const availableFw = ship.crew.fireWatch.filter((f) => f.status !== 'posted');
  // Compartment: typed on the zone, else the room of the deck plan under it (link with the piping module).
  const room = zoneRoom(zone, deck), roomName = room ? pick(lang, room.fr, room.en) : null;
  const compName = (zone.compartment || '').trim() || roomName;
  const cooldown = zone.type === 'hot' && zone.status === 'done' ? a.fw.find((f) => f.zone && f.zone.id === zone.id && (f.state === 'cooldown' || f.state === 'releasable')) : null;

  function submit(e) {
    e.preventDefault();
    const r = actions.checkIn(zone.id, name);
    if (r.ok) { setName(''); setRefused(null); } else if (r.fr) setRefused(r);
  }

  return (
    <div className={'zp' + (inSheet ? ' in-sheet' : '')}>
      {!inSheet && (
        <div className="zp-head">
          <HazardTile type={zone.type} large />
          <div className="tx"><h2>{zoneTitle(zone, lang)}</h2><p>{[zone.company, deck.name].filter(Boolean).join(', ')}</p></div>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label={tx('Fermer la fiche', 'Close the zone')}><X size={16} strokeWidth={2.4} aria-hidden="true" /></button>
        </div>)}

      <div className="zp-sec zp-status">
        {canStatus
          ? <Segmented block value={zone.status} onChange={(v) => actions.setZoneStatus(zone.id, v)} label={tx('Statut', 'Status')} options={STATUS_KEYS.map((k) => ({ value: k, label: pick(lang, STATUS[k].fr, STATUS[k].en) }))} />
          : <div className="zp-states"><StatusChip status={zone.status} lang={lang} />{zi.state === 'ready' && <StateChip zi={zi} lang={lang} />}</div>}
        {canStatus && zi.state === 'ready' && <div className="zp-states"><StateChip zi={zi} lang={lang} /></div>}
      </div>
      {(zi.issues.length > 0 || zi.prep.length > 0 || cooldown) && (
        <ul className="zp-issues">
          {zi.issues.map((is, i) => <li key={'i' + i} className={is.sev >= 2 ? 'stop' : 'warn'}><Mark kind={is.sev >= 2 ? 'stop' : 'warn'} /><span>{issueText(is, lang)}</span></li>)}
          {zi.prep.map((is, i) => <li key={'p' + i}><Mark kind="idle" /><span>{tx('Avant de démarrer : ', 'Before starting: ')}{issueText(is, lang).toLowerCase()}</span></li>)}
          {cooldown && <li><Mark kind={cooldown.state === 'cooldown' ? 'live' : 'done'} /><span>{cooldown.state === 'cooldown' ? tx('Veille incendie après travaux : ', 'Post-work fire watch: ') + left(cooldown.remaining, lang) : tx('Veille terminée : le fire watch peut être libéré.', 'Watch complete: the fire watch can be released.')}</span></li>}
        </ul>)}

      <Head>{tx('Travaux', 'Work')}</Head>
      <dl className="zp-kv">
        <div><dt>{tx('Danger', 'Hazard')}</dt><dd className="hz-v"><HazardTile type={zone.type} /><span><HazardName type={zone.type} lang={lang} /></span></dd></div>
        {!canWork && <>
          <div><dt>{tx('Entreprise', 'Company')}</dt><dd>{zone.company || '—'}</dd></div>
          <div><dt>{tx('Compartiment', 'Compartment')}</dt><dd>{compName || '—'}</dd></div>
          {zone.line && <div><dt>{tx('Ligne ou tôle', 'Line or plate')}</dt><dd>{zone.line}</dd></div>}
          <div><dt>{tx('Effectif prévu', 'Planned crew')}</dt><dd className="num">{zone.crew || 2}</dd></div>
        </>}
      </dl>
      {canWork && (
        <div className="zp-sec zp-form">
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
          <div className="zp-crew">
            <span className="tx">{tx('Effectif prévu', 'Planned crew')}<small>{tx('Sert au coût d’un arrêt', 'Used for the stoppage cost')}</small></span>
            <Stepper value={zone.crew || 2} onChange={(v) => actions.updateZone(zone.id, { crew: v })} min={1} max={40} label={tx('Effectif prévu', 'Planned crew')} lessLabel={tx('Une personne de moins', 'One person fewer')} moreLabel={tx('Une personne de plus', 'One more person')} />
          </div>
        </div>)}

      <Head aside={zi.occupants.length > 0 && <span className="n num">{zi.occupants.length} {tx('en zone', 'inside')}</span>}>{tx('Accès', 'Access')}</Head>
      {zi.occupants.length === 0 && <p className="zp-empty">{tx('Personne dans la zone.', 'Nobody in the zone.')}</p>}
      {zi.occupants.length > 0 && (
        <ul className="zp-list">
          {zi.occupants.map((e) => (
            <li key={e.id} className="zp-line">
              <span className="tx">{e.name}</span>
              <span className="val num">{tx('depuis ', 'for ')}{fmtSince(e.inAt, lang)}</span>
              {can('entry.out') && <button type="button" className="btn sm" onClick={() => actions.checkOut(zone.id, e.id)}>{tx('Sortie', 'Check out')}</button>}
            </li>))}
        </ul>)}
      {live && can('entry.in') && (
        <div className="zp-sec zp-in">
          {gate && <p className="zp-alert"><Mark kind="stop" /><span>{tx('Entrée bloquée : ', 'Entry blocked: ')}{gate}.</span></p>}
          <form className="zp-inline" onSubmit={submit}>
            <input className="input" value={name} onChange={(e) => { setName(e.target.value); setRefused(null); }} placeholder={tx('Nom de l’intervenant', 'Worker’s name')} aria-label={tx('Nom de l’intervenant', 'Worker’s name')} autoComplete="off" />
            <button type="submit" className="btn" disabled={!name.trim()}>{tx('Entrée', 'Check in')}</button>
          </form>
          {refused && <p className="zp-alert" role="alert"><Mark kind="stop" /><span>{tx('Entrée refusée et consignée au journal : ', 'Entry refused and logged: ')}{pick(lang, refused.fr, refused.en).toLowerCase()}.</span></p>}
        </div>)}

      <Head aside={permitState}>{tx('Permis', 'Permit')}</Head>
      <div className="zp-sec">
        <p className="zp-req">{bi(h.permit.fr, h.permit.en)}</p>
        {zone.permit ? (<>
          <div className="zp-doc">
            <span className="tx">{zone.permit.name}<small>{permitLine}</small></span>
            <button type="button" className="btn sm" onClick={() => actions.openDoc('permit', zone.permit)}>{tx('Voir', 'View')}</button>
          </div>
          {canEdit && (<>
            <label className="field"><span className="lbl">{tx('Valable jusqu’à', 'Valid until')}</span>
              <input className="input" type="datetime-local" value={zone.permit.validUntil ? toLocalInput(zone.permit.validUntil) : ''} onChange={(e) => { const t = fromLocalInput(e.target.value); if (t) actions.setPermitUntil(zone.id, t); }} />
            </label>
            <div className="zp-acts">
              <button type="button" className="btn sm" onClick={() => actions.pickDoc(zone.id, 'permit')}>{tx('Remplacer', 'Replace')}</button>
              <button type="button" className="btn sm danger" onClick={() => actions.removePermit(zone.id)}>{tx('Retirer', 'Remove')}</button>
            </div>
          </>)}
        </>) : canEdit
          ? <button type="button" className="btn block" onClick={() => actions.pickDoc(zone.id, 'permit')}>{tx('Importer le permis (photo ou scan)', 'Upload the permit (photo or scan)')}</button>
          : <p className="hint">{tx('Aucun permis importé.', 'No permit uploaded.')}</p>}
      </div>

      {zone.type === 'confined' && (<>
        <Head aside={canWork
          ? <select className="input sm" value={zone.interval || 12} onChange={(e) => actions.updateZone(zone.id, { interval: Number(e.target.value) })} aria-label={tx('Intervalle entre deux tests', 'Interval between tests')}>
              {[4, 8, 12, 24].map((v) => <option key={v} value={v}>{tx('Toutes les ', 'Every ') + v + ' h'}</option>)}
            </select>
          : <span className="n">{tx('Toutes les ', 'Every ')}{zone.interval || 12} h</span>}>{tx('Tests atmosphériques', 'Gas tests')}</Head>
        <div className={'zp-gas ' + atmo.state}>
          <Mark kind={atmo.state === 'ok' ? 'ok' : atmo.state === 'overdue' ? 'stop' : 'warn'} />
          <span className="tx">{atmo.state === 'none' ? tx('Aucun test enregistré', 'No test recorded') : atmo.state === 'overdue' ? tx('En retard de ', 'Overdue by ') + fmtSpan(-atmo.remaining, lang) : tx('Prochain test dans ', 'Next test in ') + fmtSpan(atmo.remaining, lang)}
            {atmo.state !== 'none' && <small>{tx('Dernier test à ', 'Last test at ')}{fmtTime(atmo.last, lang)}</small>}</span>
          {atmo.state !== 'none' && <span className="val num">{fmtTime(atmo.due, lang)}</span>}
        </div>
        {checks.length > 0 && (
          <ul className="zp-list">
            {checks.slice(0, 5).map((c) => (
              <li key={c.id} className="zp-line">
                <span className="at num">{fmtClock(c.ts, lang)}</span>
                <span className="tx">{c.by}{c.pending && <small>{tx('en attente de réseau', 'waiting for network')}</small>}</span>
                <button type="button" className="btn sm" onClick={() => actions.openDoc('atmo', c)}>{tx('Voir', 'View')}</button>
              </li>))}
          </ul>)}
        {canCheck && (
          <div className="zp-sec">
            <button type="button" className="btn block" onClick={() => actions.pickDoc(zone.id, 'check')}>{tx('Nouveau contrôle (photo de la fiche)', 'New check (photo of the sheet)')}</button>
            <p className="hint">{tx('Hors-ligne, le contrôle reste sur l’appareil et part au retour du réseau.', 'Offline, the check stays on the device and is sent when the network returns.')}</p>
          </div>)}
      </>)}

      {zone.type === 'hot' && (<>
        <Head>Fire watch</Head>
        {zi.fwHere.length > 0 && (
          <ul className="zp-list">
            {zi.fwHere.map((f) => (
              <li key={f.id} className="zp-line">
                <span className="tx">{f.name}</span>
                <span className="val num">{tx('en poste depuis ', 'on station for ')}{fmtSince(f.since, lang)}</span>
                {canEdit && <button type="button" className="btn sm" onClick={() => actions.fwRelease(f.id, zone.status === 'progress')}>{tx('Libérer', 'Release')}</button>}
              </li>))}
          </ul>)}
        {!zi.fwHere.length && (zone.status === 'progress'
          ? <p className="zp-alert"><Mark kind="stop" /><span>{tx('Aucun fire watch posté sur cette zone.', 'No fire watch posted on this zone.')}</span></p>
          : <p className="zp-empty">{tx('Aucun fire watch posté sur cette zone.', 'No fire watch posted on this zone.')}</p>)}
        {canEdit && live && (
          <div className="zp-sec">
            {availableFw.length
              ? <select className="input" value="" onChange={(e) => { if (e.target.value) actions.fwAssign(e.target.value, zone.id); }} aria-label={tx('Poster un fire watch', 'Post a fire watch')}>
                  <option value="" disabled>{tx('Poster un fire watch…', 'Post a fire watch…')}</option>
                  {availableFw.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              : <button type="button" className="btn sm" onClick={() => go('crew')}>{tx('Aucun disponible : voir l’équipe', 'None available: see crew')}</button>}
          </div>)}
      </>)}

      <Head>{tx('Équipements de protection', 'Protective equipment')}</Head>
      <ul className="zp-ppe">{h.epi.map((e, i) => <li key={i}><span className="box" aria-hidden="true" />{bi(e.fr, e.en)}</li>)}</ul>

      {canWork && (<>
        <Head>{tx('Taille sur le plan', 'Size on the plan')}</Head>
        <div className="zp-sec">
          <label className="zp-size"><span>{tx('Largeur', 'Width')}</span><input type="range" min="4" max="80" value={Math.round(zone.w)} onChange={(e) => actions.updateZone(zone.id, { w: Math.max(4, Math.min(100 - zone.x, Number(e.target.value))) })} /><output className="num">{Math.round(zone.w)} %</output></label>
          <label className="zp-size"><span>{tx('Hauteur', 'Height')}</span><input type="range" min="4" max="80" value={Math.round(zone.h)} onChange={(e) => actions.updateZone(zone.id, { h: Math.max(4, Math.min(100 - zone.y, Number(e.target.value))) })} /><output className="num">{Math.round(zone.h)} %</output></label>
          <p className="hint">{tx('Vous pouvez aussi faire glisser la zone ou son coin blanc sur le plan.', 'You can also drag the zone, or its white corner, on the plan.')}</p>
          {can('zone.remove', zone) && <button type="button" className="btn danger block zp-del" onClick={() => actions.removeZone(zone.id)}>{tx('Supprimer la zone', 'Delete zone')}</button>}
        </div>
      </>)}
    </div>
  );
}
