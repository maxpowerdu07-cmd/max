// The frame around the views: the pictograms of the phone's tab bar and the status bar of a wide screen.
import React from 'react';
import { useApp } from '../lib/ctx.js';
import { fmtDate, fmtTime } from '../lib/i18n.js';
import { Plate } from './ui.jsx';
import { plateOf } from '../lib/plate.js';
import { capFirst } from '../views/text.js';

// Drawn for this app: the ship in profile, a deck from above, a permit on its clip, a helmet, the dock calendar.
const ICONS = {
  overview: <><path d="M1.5 13.5h4.7l.8-4h7.2l1.6 4h6.7l-2.6 6H3.6Z" /><path d="M9 9.5v-3h3.4v3M10.7 6.5V3" /></>,
  plan: <><path d="M2 7.5h12c4.2 0 6.7 2.3 8 4.5-1.3 2.2-3.8 4.5-8 4.5H2Z" /><path d="M6.5 7.5v9M11.5 7.5v9M6.5 12h5M15.5 7.7v8.600" /></>,
  works: <><path d="M5 4.5h14v17H5Z" /><path d="M9 2.5h6v4H9ZM8.2 11.5h7.600M8.2 15h7.600M8.2 18.5h4" /></>,
  crew: <><path d="M3.5 16.5a8.5 9.5 0 0 1 17 0" /><path d="M1.5 16.5h21v3h-21ZM9.5 7.600V4.5h5v3.100M9.5 7.600v5M14.5 7.600v5" /></>,
  costs: <><path d="M3 5.5h18v15H3ZM3 10h18M7.5 3v4M16.5 3v4" /><path d="M6.5 15.2h8" strokeWidth="3" /></>,
};
export function TabIcon({ name }) {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="miter" aria-hidden="true">{ICONS[name]}</svg>;
}

// What a coordinator keeps an eye on, whichever view is open: the dock day, the people on board, the fire
// watch, the next thing to expire, and the time.
export function StatusBar({ note }) {
  const { a, lang, tx, go, openZone } = useApp();
  if (!a) return <footer className="statusbar"><span className="sb-note">{note}</span></footer>;
  const S = a.schedule, next = a.deadlines.find((d) => d.kind !== 'undock');
  const what = next && (next.kind === 'gas' ? tx('test gaz', 'gas test') : next.kind === 'permit' ? tx('permis', 'permit') : tx('veille incendie', 'fire watch'));
  return (
    <footer className="statusbar">
      <button type="button" onClick={() => go('costs')}>{tx('Cale', 'Dock')} <b>{S.started ? tx('jour ', 'day ') + S.dayNo + tx(' sur ', ' of ') + S.calDays : tx('entrée le ', 'docking on ') + fmtDate(S.dockIn, lang)}</b></button>
      <button type="button" onClick={() => go('crew')}>{tx('En zone', 'In zones')} <b>{a.occupants.length}</b></button>
      <button type="button" onClick={() => go('crew')}>{tx('Fire watch', 'Fire watch')} <b>{a.fwPosted} {tx(a.fwPosted > 1 ? 'postés' : 'posté', 'posted')}, {a.fwAvail} {tx(a.fwAvail > 1 ? 'libres' : 'libre', 'free')}</b></button>
      {next && <button type="button" className="sb-next" onClick={() => openZone(next.zone.id)}>{tx('Prochaine échéance', 'Next to expire')} <Plate text={plateOf(next.zone, next.deck)} size="sm" /> {what} <b>{fmtTime(next.ts, lang)}</b></button>}
      <span className="sb-note">{note}</span>
      <time className="sb-time">{capFirst(fmtDate(a.now, lang, { weekday: 'long', day: 'numeric', month: 'long' }))} <b>{fmtTime(a.now, lang)}</b></time>
    </footer>);
}
