// The permit register: every work on board, its place, and the state of the three things it needs before
// anyone starts: a permit, a gas test, a fire watch. Grouped by state, or by company with its hours.
import React from 'react';
import { useApp } from '../lib/ctx.js';
import { useKept } from '../lib/hot.js';
import { HAZARDS, companyColor, companyList, zoneTitle } from '../lib/model.js';
import { fmtHours, fmtSpan, fmtTime, pick } from '../lib/i18n.js';
import { HazardTile, Mark, Segmented, StatusChip, ZonePlate, useIsCompact } from '../components/ui.jsx';

const STATE_ORDER = ['blocked', 'attention', 'prepare', 'ready', 'done'];
const STATE_MARK = { blocked: 'stop', attention: 'warn', prepare: 'idle', ready: 'ok', done: 'done' };

// The three documents of a work: { kind, text } with the sign it carries, or null when the work needs none.
function papers(zi, lang, now) {
  const tx = (fr, en) => pick(lang, fr, en), z = zi.zone, live = z.status === 'progress';
  if (z.status === 'done') return {};
  const p = zi.permit, g = zi.atmo;
  return {
    permit: p.state === 'ok' ? { kind: 'ok', text: p.validUntil ? fmtTime(p.validUntil, lang) : tx('Valide', 'Valid') }
      : p.state === 'expired' ? { kind: 'warn', text: tx('Expiré', 'Expired') } : { kind: live ? 'warn' : 'idle', text: live ? tx('Manquant', 'Missing') : tx('À importer', 'To upload') },
    gas: !g ? null : g.state === 'ok' ? { kind: 'ok', text: fmtTime(g.due, lang) }
      : g.state === 'overdue' ? { kind: 'stop', text: tx('En retard de ', 'Overdue by ') + fmtSpan(now - g.due, lang) } : { kind: 'warn', text: tx('Jamais testé', 'Never tested') },
    watch: z.type !== 'hot' ? null : zi.fwHere.length ? { kind: 'ok', text: zi.fwHere.map((f) => f.name).join(', ') } : { kind: live ? 'stop' : 'idle', text: live ? tx('Absent', 'None') : tx('À poster', 'To post') },
  };
}
const Paper = ({ p, label }) => (p ? <span className={'wk-p ' + p.kind}><Mark kind={p.kind} />{label && <span className="wk-l">{label}</span>}{p.text}</span> : null);

export default function Works() {
  const { a, lang, tx, openZone } = useApp();
  const compact = useIsCompact();
  const [by, setBy] = useKept('worksBy', 'state');
  const titles = { blocked: tx('Bloqués', 'Blocked'), attention: tx('À régulariser', 'To sort out'), prepare: tx('À préparer', 'To prepare'), ready: tx('Prêts', 'Ready'), done: tx('Terminés', 'Completed') };
  const companies = companyList(a.rows.map((r) => r.zone));
  const hoursOf = new Map(a.timesheet.companies.map((c) => [c.company, c]));

  const groups = (by === 'state'
    ? STATE_ORDER.map((st) => ({ key: st, mark: STATE_MARK[st], title: titles[st], items: a.rows.filter((r) => a.info.get(r.zone.id).state === st) }))
    : [...companies, ''].map((c) => {
      const t = hoursOf.get(c);
      return { key: c || '_none', color: c ? companyColor(c, companies) : null, title: c || tx('Sans entreprise', 'No company'), items: a.rows.filter((r) => (r.zone.company || '') === c),
        note: t ? fmtHours(t.ms, lang) + tx(' pointées aujourd’hui par ', ' booked today by ') + t.people + ' ' + tx(t.people > 1 ? 'personnes' : 'personne', t.people > 1 ? 'people' : 'person') : null };
    })).filter((g) => g.items.length);

  const head = (g) => <>{g.mark && <Mark kind={g.mark} />}{g.color && <span className="swatch" style={{ '--c': g.color }} aria-hidden="true" />}<b>{g.title}</b> <span className="n">{g.items.length}</span>{g.note && <span className="wk-note">{g.note}</span>}</>;
  const top = (
    <div className="pane-h wk-top">
      <h1>{tx('Registre des permis', 'Permit register')}</h1><span className="n">{a.rows.length} {tx('travaux, ', 'works, ')}{a.counts.progress} {tx('en cours', 'in progress')}</span>
      <Segmented value={by} onChange={setBy} label={tx('Regrouper', 'Group')} options={[{ value: 'state', label: tx('Par état', 'By state') }, { value: 'company', label: tx('Par entreprise', 'By company') }]} />
    </div>);
  const none = groups.length === 0 && <p className="empty">{tx('Aucun travail pour l’instant. Ajoutez des zones depuis le plan.', 'No work yet. Add zones from the plan.')}</p>;

  if (compact) return (
    <section className="pane wk">
      {top}{none}
      {groups.map((g) => (
        <div key={g.key} role="group" aria-label={g.title}>
          <h2 className="wk-gh">{head(g)}</h2>
          {g.items.map(({ zone, deck }) => {
            const zi = a.info.get(zone.id), d = papers(zi, lang, a.now), n = zi.occupants.length;
            return (
              <button key={zone.id} type="button" className="ln wk-ln" onClick={() => openZone(zone.id)}>
                <span className="wk-ln-top"><ZonePlate zone={zone} deck={deck} zi={zi} people /><StatusChip status={zone.status} lang={lang} /></span>
                <span className="tx">{zoneTitle(zone, lang)}<small>{[by === 'state' && zone.company, deck.name].filter(Boolean).join(', ')}</small></span>
                {(d.permit || d.gas || d.watch) && <span className="wk-ps"><Paper p={d.permit} label={tx('Permis', 'Permit')} /><Paper p={d.gas} label={tx('Gaz', 'Gas')} /><Paper p={d.watch} label="FW" /></span>}
                {n > 0 && <span className="sr">{n} {tx('en zone', 'inside')}</span>}
              </button>);
          })}
        </div>))}
    </section>);

  return (
    <section className="pane wk">
      {top}
      <div className="pane-b">
        {none}
        {groups.length > 0 && (
          <table className="tbl wk-tbl">
            <thead><tr>
              <th scope="col">{tx('Lieu', 'Place')}</th><th scope="col">{tx('Travaux', 'Work')}</th><th scope="col">{tx('Entreprise', 'Company')}</th><th scope="col">{tx('Danger', 'Hazard')}</th>
              <th scope="col">{tx('Statut', 'Status')}</th><th scope="col">{tx('Permis', 'Permit')}</th><th scope="col">{tx('Test gaz', 'Gas test')}</th><th scope="col">Fire watch</th><th scope="col" className="r">{tx('En zone', 'Inside')}</th>
            </tr></thead>
            {groups.map((g) => (
              <tbody key={g.key}>
                <tr className="wk-g"><th scope="rowgroup" colSpan={9}><span className="wk-gh">{head(g)}</span></th></tr>
                {g.items.map(({ zone, deck }) => {
                  const zi = a.info.get(zone.id), d = papers(zi, lang, a.now), n = zi.occupants.length;
                  return (
                    <tr key={zone.id} className={'go' + (zone.status === 'done' ? ' old' : '')} onClick={() => openZone(zone.id)}>
                      <td className="wk-c-plate"><ZonePlate zone={zone} deck={deck} zi={zi} /></td>
                      <td className="wk-c-work"><button type="button" className="row-btn" onClick={(e) => { e.stopPropagation(); openZone(zone.id); }}>{zoneTitle(zone, lang)}</button></td>
                      <td>{zone.company || <span className="dim">{tx('Sans entreprise', 'No company')}</span>}</td>
                      <td><span className="wk-hz"><HazardTile type={zone.type} planned={zone.status === 'planned'} />{pick(lang, HAZARDS[zone.type].label.fr, HAZARDS[zone.type].label.en)}</span></td>
                      <td><StatusChip status={zone.status} lang={lang} /></td>
                      <td><Paper p={d.permit} /></td><td><Paper p={d.gas} /></td><td><Paper p={d.watch} /></td>
                      <td className="r num">{n > 0 && <b>{n}</b>}</td>
                    </tr>);
                })}
              </tbody>))}
          </table>)}
      </div>
    </section>);
}
