// What the site's safety data says about a selected line or plate: confined spaces it goes
// through, hot work permits and gas tests of the work zones in those compartments, valves to lock
// out, and alerts when hot work is planned on or near a sensitive line (fuel, oils, hydraulics).
import { normKey } from './search.js';

// Compartments that are confined spaces by name: tanks, voids, cofferdams, peaks, double
// bottoms, pump rooms, sea chests, chain lockers.
const CONFINED = /(wbt|ballast|tank|citerne|cofferdam|void|vide|peak|coqueron|doublebottom|doublefond|pumproom|chambredespompes|seachest|chainlocker|puitsachaine|duckkeel|sludge|sewage|bilgewell|puisard)/;
export function confinedByName(name) { return !!name && CONFINED.test(normKey(name)); }

const LIVE = new Set(['planned', 'progress']);

/**
 * @param {object} p
 * @param {object[]} p.items           selected pieces, in route order
 * @param {string[]} p.subjects        line ids or plate marks the work zones can name (zone.line)
 * @param {boolean}  p.sensitive       the selection is (or sits near) a sensitive line
 * @param {object[]} [p.sensitiveLines] for a plate: sensitive lines in its compartment [{id, system}]
 * @param {object}   p.ship            the app's vessel (decks, zones, lockouts)
 * @param {object}   p.a               the app's analysis (a.info: zone id → readiness, gas test, permit)
 * @param {(zone:object, deck:object) => string[]} p.zoneCompartments compartment names of a work zone
 * @param {(name:string) => string|null} [p.roomKind] kind of a drawn room ('tank', 'void'…) by name
 * @param {Map<string, {confined:boolean}>} [p.modelCompartments] compartments described in the model
 */
export function safetyReport(p) {
  const { items, subjects = [], sensitive, sensitiveLines = [], ship, a, zoneCompartments, roomKind, modelCompartments } = p;
  const subjectKeys = new Set(subjects.map(normKey));

  // Compartments crossed, in order, with the work zones of the app that sit in them.
  const comps = [], byKey = new Map();
  const addComp = (name, deck) => {
    if (!name) return;
    const key = normKey(name);
    if (!byKey.has(key)) { const c = { key, name, deck: deck || null, zones: [], reasons: [] }; byKey.set(key, c); comps.push(c); }
  };
  items.forEach((it) => { addComp(it.compartment, it.deck); if (it.adjacent) addComp(it.adjacent, null); });

  const zonesHere = [];
  (ship.decks || []).forEach((deck) => (deck.zones || []).forEach((zone) => {
    const keys = (zoneCompartments(zone, deck) || []).map(normKey).filter(Boolean);
    const onSubject = !!zone.line && subjectKeys.has(normKey(zone.line));
    const comp = keys.map((k) => byKey.get(k)).find(Boolean) || null;
    if (!comp && !onSubject) return;
    const z = { zone, deck, zi: a && a.info ? a.info.get(zone.id) : null, comp, onSubject };
    if (comp) comp.zones.push(z);
    zonesHere.push(z);
  }));

  comps.forEach((c) => {
    const m = modelCompartments ? modelCompartments.get(c.name.trim().toLowerCase()) : null;
    if (m && m.confined) c.reasons.push('model');
    const kind = roomKind ? roomKind(c.name) : null;
    if (kind === 'tank' || kind === 'void') c.reasons.push('room');
    else if (confinedByName(c.name)) c.reasons.push('name');
    if (c.zones.some((z) => z.zone.type === 'confined')) c.reasons.push('zone');
    c.confined = c.reasons.length > 0;
  });

  // Hot work: permits of the zones in the compartments crossed, or on the line itself.
  const permits = zonesHere.filter((z) => z.zone.type === 'hot' && z.zone.status !== 'done')
    .map((z) => ({ ...z, state: z.zi ? z.zi.permit.state : z.zone.permit ? 'ok' : 'none' }));
  // Gas tests: every zone with a gas test regime (confined spaces) in the compartments crossed.
  const gas = zonesHere.filter((z) => z.zone.type === 'confined' && z.zone.status !== 'done')
    .map((z) => ({ ...z, atmo: z.zi ? z.zi.atmo : null }));

  // Valves of the line, in order, with their lockout.
  const locks = (ship.lockouts || []).filter((l) => !l.releasedAt);
  const valves = items.filter((it) => it.type === 'valve').map((it) => ({
    item: it,
    lock: locks.find((l) => normKey(l.valve) === normKey(it.name) && (!l.line || !it.line || normKey(l.line) === normKey(it.line))) || null,
  }));

  const alerts = [];
  zonesHere.forEach((z) => {
    if (z.zone.type !== 'hot' || !LIVE.has(z.zone.status)) return;
    const live = z.zone.status === 'progress';
    if (sensitive) alerts.push({ code: 'hot-sensitive', level: live || z.onSubject ? 'danger' : 'warn', live, zone: z.zone, deck: z.deck, comp: z.comp, onSubject: z.onSubject, lines: sensitiveLines });
    else if (z.onSubject) alerts.push({ code: 'hot-on-line', level: 'warn', live, zone: z.zone, deck: z.deck, comp: z.comp, onSubject: true, lines: [] });
  });
  const hotLive = zonesHere.some((z) => z.zone.type === 'hot' && z.zone.status === 'progress' && (z.onSubject || sensitive));
  const open = valves.filter((x) => !x.lock);
  if (hotLive && open.length) alerts.push({ code: 'valves-open', level: 'warn', count: open.length });
  comps.forEach((c) => {
    if (!c.confined) return;
    const ok = c.zones.some((z) => z.zone.type === 'confined' && z.zi && z.zi.atmo && z.zi.atmo.state === 'ok');
    if (!ok) alerts.push({ code: 'confined-no-test', level: 'warn', comp: c });
  });
  alerts.sort((x, y) => (x.level === y.level ? 0 : x.level === 'danger' ? -1 : 1));

  return { compartments: comps, zones: zonesHere, permits, gas, valves, alerts, linked: zonesHere.length };
}
