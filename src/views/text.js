// Sentences shared by the overview, the plan and the report.
import { ISSUES, zoneTitle } from '../lib/model.js';
import { fmtSpan, fmtTime, pick } from '../lib/i18n.js';
import { plateOf } from '../lib/plate.js';

export const colon = (lang) => (lang === 'bi' ? ' : ' : ': ');
export const alertLabel = (al, lang) => pick(lang, ISSUES[al.code].fr, ISSUES[al.code].en);
export const alertSubject = (al, lang) => (al.code === 'conflict' ? zoneTitle(al.zone, lang) + ' ↔ ' + zoneTitle(al.other, lang) : zoneTitle(al.zone, lang));
export const alertSentence = (al, lang) => alertLabel(al, lang) + colon(lang) + alertSubject(al, lang) + ' (' + al.deck.name + ')';
// What is behind an alert, in a few words after its name: the other zone of a conflict, the time of the last
// test, who is inside. The plate beside it already says where.
export function alertDetail(al, lang, a) {
  const tx = (fr, en) => pick(lang, fr, en), zi = a.info.get(al.zone.id);
  if (al.code === 'conflict') return tx('avec ', 'with ') + plateOf(al.other, al.deck);
  if (al.code === 'occupied-risk') return zi.occupants.map((e) => e.name).join(', ') + tx(' à l’intérieur', ' inside');
  if (al.code === 'gas-overdue') return tx('dernier test à ', 'last test at ') + fmtTime(zi.atmo.last, lang) + tx(', à refaire avant toute entrée', ', test again before any entry');
  if (al.code === 'gas-none') return tx('aucune entrée avant le premier test', 'no entry before the first test');
  if (al.code === 'permit-expired') return tx('depuis ', 'since ') + fmtTime(zi.permit.validUntil, lang);
  return zoneTitle(al.zone, lang);
}
// The same alert as a line of the to-do list, under the plate of its zone.
export function alertReason(al, lang, a) {
  const tx = (fr, en) => pick(lang, fr, en), zi = a.info.get(al.zone.id);
  if (al.code === 'conflict') return tx('Conflit avec ', 'Conflict with ') + plateOf(al.other, al.deck);
  if (al.code === 'occupied-risk') return tx('Évacuer : ', 'Evacuate: ') + zi.occupants.map((e) => e.name).join(', ');
  if (al.code === 'gas-overdue') return tx('Test gaz en retard de ', 'Gas test overdue by ') + fmtSpan(zi.atmo.remaining, lang);
  if (al.code === 'permit-expired') return tx('Permis expiré depuis ', 'Permit expired for ') + fmtSpan(a.now - zi.permit.validUntil, lang);
  return pick(lang, ISSUES[al.code].fr, ISSUES[al.code].en);
}
export const issueText = (is, lang) => {
  if (is.code === 'conflict') return pick(lang, 'Conflit avec « ', 'Conflict with “') + zoneTitle(is.other, lang) + pick(lang, ' » : ', '”: ') + pick(lang, is.rule.fr, is.rule.en);
  return pick(lang, ISSUES[is.code].fr, ISSUES[is.code].en);
};
const spanIn = { en: (s) => 'in ' + s, bg: (s) => 'след ' + s, fr: (s) => 'dans ' + s };
const spanAgo = { en: (s) => s + ' ago', bg: (s) => 'преди ' + s, fr: (s) => 'il y a ' + s };
const spanLeft = { en: (s) => s + ' left', bg: (s) => 'остават ' + s, fr: (s) => 'encore ' + s };
const by = (table, lang) => table[lang] || table.fr;
export const ago = (ms, lang) => by(spanAgo, lang)(fmtSpan(ms, lang));
export const left = (ms, lang) => by(spanLeft, lang)(fmtSpan(ms, lang));
export const inSpan = (ms, lang) => (ms >= 0 ? by(spanIn, lang)(fmtSpan(ms, lang)) : ago(-ms, lang));
export const capFirst = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
