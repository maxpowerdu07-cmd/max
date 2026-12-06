import React from 'react';
import { AlertTriangle, Siren } from 'lucide-react';
import { ISSUES } from '../lib/model.js';
import { pick } from '../lib/i18n.js';
import { alertLabel, alertSubject } from '../views/text.js';

// The alert strip of the top bar, read like a ship's alarm panel: the count, then one tab per open
// alert, worst first. Red tabs stop the work (severity 2 and up), dark tabs with an amber edge are
// to sort out, and a person in a confined space without a valid test flashes. A tab opens its zone;
// the count opens the full list on the summary.
export default function AlarmBar({ alerts, lang, tx, onOpen, onAll }) {
  if (!alerts.length) {
    return <div className="alarms calm"><span className="alarms-ok"><span className="live-dot" aria-hidden="true" />{tx('Aucune alerte', 'No alerts')}</span></div>;
  }
  const n = alerts.length, stops = alerts.some((al) => al.sev >= 2);
  const word = tx(n > 1 ? 'alertes' : 'alerte', n > 1 ? 'alerts' : 'alert');
  return (
    <div className="alarms" role="region" aria-label={tx('Alertes', 'Alerts')}>
      <button type="button" className={'alarm-count' + (stops ? '' : ' warn')} onClick={onAll} aria-label={n + ' ' + word + ', ' + tx('voir la liste', 'see the list')}>
        <AlertTriangle size={16} strokeWidth={2.4} aria-hidden="true" /><b>{n}</b><span>{word}</span>
      </button>
      <div className="alarm-tabs">
        {alerts.map((al) => {
          const Ico = al.sev >= 3 ? Siren : AlertTriangle;
          return (
            <button key={al.id} type="button" className={'alarm-tab' + (al.sev >= 2 ? '' : ' minor') + (al.sev >= 3 ? ' flash' : '')}
              title={alertLabel(al, lang) + ', ' + alertSubject(al, lang)} onClick={() => onOpen(al.zone.id)}>
              <Ico size={15} strokeWidth={2.4} aria-hidden="true" />
              <span className="what">{pick(lang, ISSUES[al.code].sfr, ISSUES[al.code].sen)}</span>
              <span className="where">{alertSubject(al, lang)}</span>
            </button>);
        })}
      </div>
    </div>);
}
