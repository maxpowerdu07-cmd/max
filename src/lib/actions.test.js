import { describe, expect, it } from 'vitest';
import { ActionError, applyAction, applyToShip, findZone, may, newActionId } from './actions.js';
import { analyze, makeBlankShip, makeExampleShip, normalize } from './model.js';

const T0 = Date.UTC(2026, 11, 7, 9, 0);
const COORD = { id: 'u1', name: 'Anne Coordination', role: 'coordinator', company: '' };
const NORD = { id: 'u2', name: 'Piotr Nordweld', role: 'company', company: 'Nordweld Marine' };
const OTHER = { id: 'u3', name: 'Lena Steel', role: 'company', company: 'Steelworks' };
const VIEW = { id: 'u4', name: 'Ola Viewer', role: 'viewer', company: '' };

let n = 0;
const act = (ship, by, type, payload, at = T0 + n * 1000) => ({ id: 'act' + String(++n).padStart(6, '0'), type, shipId: ship.id, at, by, ...payload });
const run = (ship, by, type, payload, ctx) => applyToShip(ship, act(ship, by, type, payload), ctx).ship;
const code = (fn) => { try { fn(); } catch (e) { return e instanceof ActionError ? e.code : 'other:' + e.message; } return null; };

function blank() {
  const s = normalize(makeBlankShip('Test vessel'));
  s.decks[0].id = 'deck1';
  return s;
}
function withZones() {
  let s = blank();
  s = run(s, COORD, 'zone.add', { deckId: 'deck1', zone: { id: 'hot1', type: 'hot', x: 10, y: 10 } });
  s = run(s, COORD, 'zone.add', { deckId: 'deck1', zone: { id: 'conf1', type: 'confined', x: 60, y: 60 } });
  s = run(s, COORD, 'zone.update', { zoneId: 'hot1', patch: { company: 'Nordweld Marine', work: 'Grid weld' } });
  s = run(s, COORD, 'zone.update', { zoneId: 'conf1', patch: { company: 'Steelworks' } });
  return s;
}

describe('zones', () => {
  it('adds a zone like the plan does, with a log line from the action', () => {
    const s = run(blank(), COORD, 'zone.add', { deckId: 'deck1', zone: { id: 'z1', type: 'confined', x: 95, y: 3 } });
    const z = findZone(s, 'z1').zone;
    expect(z).toMatchObject({ type: 'confined', x: 82, y: 3, w: 18, h: 12, status: 'planned', crew: 2, company: '', interval: 12, checks: [], entries: [] });
    expect(s.log[0]).toMatchObject({ fr: 'Zone créée — Espace confiné', by: 'Anne Coordination' });
    expect(s.log[0].id).toMatch(/^act/);
  });

  it('keeps a moved or resized zone on the plan', () => {
    let s = withZones();
    s = run(s, COORD, 'zone.update', { zoneId: 'hot1', patch: { x: 99, y: -5 } });
    expect(findZone(s, 'hot1').zone).toMatchObject({ x: 82, y: 0 });
    s = run(s, COORD, 'zone.update', { zoneId: 'hot1', patch: { w: 50, h: 2 } });
    expect(findZone(s, 'hot1').zone).toMatchObject({ w: 18, h: 4 });
  });

  it('keeps text as typed but cuts it to length', () => {
    const s = run(withZones(), COORD, 'zone.update', { zoneId: 'hot1', patch: { work: 'Hull ', crew: 7.6, line: 'x'.repeat(200) } });
    const z = findZone(s, 'hot1').zone;
    expect(z.work).toBe('Hull ');
    expect(z.crew).toBe(8);
    expect(z.line).toHaveLength(60);
  });

  it('logs status changes and the post-work watch of hot work', () => {
    let s = run(withZones(), COORD, 'zone.status', { zoneId: 'hot1', status: 'progress' });
    expect(s.log[0].en).toBe('Work started — Grid weld');
    s = run(s, COORD, 'zone.status', { zoneId: 'hot1', status: 'done' });
    expect(findZone(s, 'hot1').zone.doneAt).toBe(s.log[0].ts);
    expect(s.log[0].en).toBe('Work completed — Grid weld. Fire watch stays 60 min.');
    expect(run(s, COORD, 'zone.status', { zoneId: 'hot1', status: 'done' })).toBe(s);
  });

  it('frees the fire watch of a deleted zone and keeps the hours', () => {
    let s = withZones();
    s = run(s, COORD, 'fw.add', { fw: { id: 'fw1', name: 'Marc' } });
    s = run(s, COORD, 'fw.assign', { fwId: 'fw1', zoneId: 'hot1' });
    s = run(s, COORD, 'zone.remove', { zoneId: 'hot1' });
    expect(s.crew.fireWatch[0]).toMatchObject({ status: 'available', zoneId: null });
    expect(s.crew.fwLog).toHaveLength(1);
    expect(findZone(s, 'hot1')).toBeNull();
  });
});

describe('rights', () => {
  it('lets a company account create zones in its own name only', () => {
    const s = run(withZones(), NORD, 'zone.add', { deckId: 'deck1', zone: { id: 'z9', type: 'height', x: 30, y: 30 } });
    expect(findZone(s, 'z9').zone.company).toBe('Nordweld Marine');
    expect(code(() => run(s, NORD, 'zone.update', { zoneId: 'z9', patch: { company: 'Steelworks' } }))).toBe('forbidden');
    expect(run(s, NORD, 'zone.update', { zoneId: 'z9', patch: { company: 'Nordweld Marine', work: 'Scaffold' } })).not.toBe(s);
  });

  it('keeps a company account away from other companies’ zones', () => {
    const s = withZones();
    expect(code(() => run(s, OTHER, 'zone.update', { zoneId: 'hot1', patch: { work: 'x' } }))).toBe('forbidden');
    expect(code(() => run(s, OTHER, 'zone.status', { zoneId: 'hot1', status: 'progress' }))).toBe('forbidden');
    expect(code(() => run(s, OTHER, 'zone.remove', { zoneId: 'hot1' }))).toBe('forbidden');
    expect(code(() => run(s, NORD, 'zone.status', { zoneId: 'hot1', status: 'progress' }))).toBeNull();
  });

  it('leaves permits, fire watch, lockouts, costs and vessels to the coordination', () => {
    const s = withZones();
    expect(code(() => run(s, NORD, 'permit.set', { zoneId: 'hot1', permit: { name: 'p.jpg', key: 'f_abc' } }))).toBe('forbidden');
    expect(code(() => run(s, NORD, 'fw.add', { fw: { id: 'fw2', name: 'X' } }))).toBe('forbidden');
    expect(code(() => run(s, NORD, 'lock.add', { lock: { id: 'l1', valve: 'V-1' } }))).toBe('forbidden');
    expect(code(() => run(s, NORD, 'costs.set', { patch: { labour: 1 } }))).toBe('forbidden');
    expect(code(() => run(s, NORD, 'ship.update', { patch: { name: 'X' } }))).toBe('forbidden');
    expect(code(() => run(s, NORD, 'deck.remove', { deckId: 'deck1' }))).toBe('forbidden');
  });

  it('lets anyone with a company account record gas tests and use the access register', () => {
    let s = withZones();
    s = run(s, NORD, 'check.add', { zoneId: 'conf1', check: { id: 'c1', ts: T0, key: 'f_sheet', fileName: 'sheet.jpg' } });
    expect(findZone(s, 'conf1').zone.checks[0]).toMatchObject({ id: 'c1', by: 'Piotr Nordweld', synced: true });
    expect(code(() => run(s, NORD, 'entry.in', { zoneId: 'conf1', entry: { id: 'e1', name: 'Ivan' } }))).toBeNull();
  });

  it('keeps the viewer read-only and the demo guest on the access register', () => {
    const s = withZones();
    expect(code(() => run(s, VIEW, 'entry.in', { zoneId: 'hot1', entry: { id: 'e1', name: 'Ivan' } }))).toBe('forbidden');
    expect(code(() => run(s, VIEW, 'zone.update', { zoneId: 'hot1', patch: { work: 'x' } }))).toBe('forbidden');
    expect(code(() => run(s, { role: 'guest' }, 'entry.in', { zoneId: 'hot1', entry: { id: 'e1', name: 'Ivan' } }))).toBeNull();
    expect(code(() => run(s, { role: 'guest' }, 'zone.update', { zoneId: 'hot1', patch: { work: 'x' } }))).toBe('forbidden');
    expect(code(() => run(s, undefined, 'entry.in', { zoneId: 'hot1', entry: { id: 'e1', name: 'Ivan' } }))).toBe('forbidden');
  });

  it('tells the screen which buttons to show', () => {
    expect(may(NORD, 'zone.update', { company: 'Nordweld Marine' })).toBe(true);
    expect(may(NORD, 'zone.update', { company: 'Steelworks' })).toBe(false);
    expect(may(NORD, 'permit.set')).toBe(false);
    expect(may(COORD, 'ship.remove')).toBe(true);
    expect(may(VIEW, 'check.add')).toBe(false);
  });
});

describe('access register', () => {
  it('refuses a confined space without a valid test, and logs the refusal', () => {
    const s = withZones();
    const r = applyToShip(s, act(s, NORD, 'entry.in', { zoneId: 'conf1', entry: { id: 'e1', name: ' Ivan ' } }));
    expect(r.result.refused).toEqual({ fr: 'Aucun test atmosphérique valide', en: 'No valid atmospheric test' });
    expect(findZone(r.ship, 'conf1').zone.entries).toEqual([]);
    expect(r.ship.log[0].en).toBe('Entry refused — Ivan (No valid atmospheric test)');
  });

  it('opens once the gas test is recorded, and closes again when it expires', () => {
    let s = run(withZones(), NORD, 'check.add', { zoneId: 'conf1', check: { id: 'c1', ts: T0, key: 'f_sheet' } });
    const ok = applyToShip(s, act(s, NORD, 'entry.in', { zoneId: 'conf1', entry: { id: 'e1', name: 'Ivan' } }, T0 + 3600000));
    expect(ok.result.refused).toBeNull();
    expect(findZone(ok.ship, 'conf1').zone.entries[0]).toMatchObject({ id: 'e1', name: 'Ivan', inAt: T0 + 3600000, outAt: null });
    const late = applyToShip(s, act(s, NORD, 'entry.in', { zoneId: 'conf1', entry: { id: 'e2', name: 'Ivan' } }, T0 + 13 * 3600000));
    expect(late.result.refused.en).toBe('Atmospheric test expired');
    s = run(ok.ship, NORD, 'entry.out', { zoneId: 'conf1', entryId: 'e1' });
    expect(findZone(s, 'conf1').zone.entries[0].outAt).toBeGreaterThan(0);
  });

  it('counts a test still waiting on this device', () => {
    const s = withZones();
    const pending = [{ id: 'c9', zoneId: 'conf1', check: { id: 'c9', ts: T0 } }];
    const r = applyToShip(s, act(s, NORD, 'entry.in', { zoneId: 'conf1', entry: { id: 'e1', name: 'Ivan' } }, T0 + 60000), { pending });
    expect(r.result.refused).toBeNull();
  });

  it('needs a fire watch on hot work', () => {
    let s = withZones();
    expect(applyToShip(s, act(s, COORD, 'entry.in', { zoneId: 'hot1', entry: { id: 'e1', name: 'Ivan' } })).result.refused.en).toBe('No fire watch posted on the zone');
    s = run(s, COORD, 'fw.add', { fw: { id: 'fw1', name: 'Marc' } });
    s = run(s, COORD, 'fw.assign', { fwId: 'fw1', zoneId: 'hot1' });
    expect(applyToShip(s, act(s, COORD, 'entry.in', { zoneId: 'hot1', entry: { id: 'e1', name: 'Ivan' } })).result.refused).toBeNull();
  });

  it('replays the server’s decision instead of deciding again', () => {
    const s = withZones();
    const r = applyToShip(s, { ...act(s, NORD, 'entry.in', { zoneId: 'conf1', entry: { id: 'e1', name: 'Ivan' } }), refused: null });
    expect(findZone(r.ship, 'conf1').zone.entries).toHaveLength(1);
  });
});

describe('gas tests', () => {
  it('keeps the time an offline test was taken, never later than its arrival', () => {
    let s = run(withZones(), COORD, 'check.add', { zoneId: 'conf1', offline: true, check: { id: 'c1', ts: T0 - 7200000, key: 'f_a' } });
    expect(findZone(s, 'conf1').zone.checks[0].ts).toBe(T0 - 7200000);
    expect(s.log[0].en).toBe('Check synced after network recovery');
    s = run(s, COORD, 'check.add', { zoneId: 'conf1', check: { id: 'c2', ts: T0 + 9e9, key: 'f_b' } });
    expect(findZone(s, 'conf1').zone.checks[0].ts).toBeLessThan(T0 + 9e9);
  });

  it('only goes on confined spaces, with a stored sheet', () => {
    const s = withZones();
    expect(code(() => run(s, COORD, 'check.add', { zoneId: 'hot1', check: { id: 'c1', key: 'f_a' } }))).toBe('invalid');
    expect(code(() => run(s, COORD, 'check.add', { zoneId: 'conf1', check: { id: 'c1', key: '../../etc/passwd' } }))).toBe('invalid');
  });
});

describe('input from the network', () => {
  it('rejects what it does not know', () => {
    const s = withZones();
    expect(code(() => applyToShip(s, { ...act(s, COORD, 'zone.explode', {}) }))).toBe('unknown');
    expect(code(() => applyToShip(s, { ...act(s, COORD, 'zone.update', { zoneId: 'hot1', patch: {} }), at: 'now' }))).toBe('invalid');
    expect(code(() => run(s, COORD, 'zone.update', { zoneId: 'nope', patch: {} }))).toBe('not-found');
    expect(code(() => run(s, COORD, 'zone.update', { zoneId: 'hot1', patch: { x: 'left' } }))).toBe('invalid');
    expect(code(() => run(s, COORD, 'zone.add', { deckId: 'deck1', zone: { id: 'a b', type: 'hot', x: 1, y: 1 } }))).toBe('invalid');
    expect(code(() => run(s, COORD, 'zone.add', { deckId: 'deck1', zone: { id: 'z2', type: 'lava', x: 1, y: 1 } }))).toBe('invalid');
    expect(code(() => run(s, COORD, 'zone.add', { deckId: 'deck1', zone: { id: 'hot1', type: 'hot', x: 1, y: 1 } }))).toBe('exists');
    expect(code(() => run(s, COORD, 'deck.update', { deckId: 'deck1', patch: { planImage: 'javascript:alert(1)' } }))).toBe('invalid');
    expect(code(() => run(s, COORD, 'deck.update', { deckId: 'deck1', patch: { planImage: 'data:image/jpeg;base64,AAAA' } }))).toBeNull();
    expect(code(() => run(s, COORD, 'costs.set', { patch: { currency: '€€€' } }))).toBe('invalid');
  });

  it('never deletes the last deck or the last vessel', () => {
    const s = withZones();
    expect(code(() => run(s, COORD, 'deck.remove', { deckId: 'deck1' }))).toBe('last-deck');
    expect(code(() => applyAction([s], act(s, COORD, 'ship.remove', {})))).toBe('last-ship');
  });

  it('adds and deletes vessels in the list', () => {
    const a = withZones(), b = normalize(makeExampleShip());
    let r = applyAction([a], act(b, COORD, 'ship.add', { ship: b }));
    expect(r.ships.map((x) => x.id)).toEqual([a.id, b.id]);
    expect(code(() => applyAction(r.ships, act(b, COORD, 'ship.add', { ship: b })))).toBe('exists');
    r = applyAction(r.ships, act(a, COORD, 'ship.remove', {}));
    expect(r.ships.map((x) => x.id)).toEqual([b.id]);
    expect(code(() => applyAction([a], act(b, COORD, 'ship.add', { ship: { ...b, decks: [{ ...b.decks[0], planImage: 'http://x' }] } })))).toBe('invalid');
  });

  it('creates the decks read by the AI with their rooms and zones', () => {
    const s = run(withZones(), COORD, 'deck.add', { source: 'ai', decks: [{ id: 'd2', name: 'Pont B', layout: 'cabins', aiRooms: [{ x: 50, y: 30, w: 20, h: 10, fr: 'Cabine', en: 'Cabin' }], zones: [{ id: 'z5', type: 'blast', x: 10, y: 10, w: 20, h: 10, work: 'Paint' }] }] });
    const d = s.decks.find((x) => x.id === 'd2');
    expect(d).toMatchObject({ name: 'Pont B', layout: 'cabins', planImage: null });
    expect(d.zones[0]).toMatchObject({ id: 'z5', work: 'Paint', status: 'planned' });
    expect(s.log[0].en).toBe('AI plan analysis — 1 deck(s) created');
  });

  it('gives the same vessel wherever it runs', () => {
    const s = normalize(makeExampleShip());
    const z = s.decks.flatMap((d) => d.zones)[0];
    const a = act(s, COORD, 'zone.status', { zoneId: z.id, status: z.status === 'done' ? 'planned' : 'done' });
    expect(JSON.stringify(applyToShip(s, a).ship)).toBe(JSON.stringify(applyToShip(JSON.parse(JSON.stringify(s)), a).ship));
    expect(analyze(applyToShip(s, a).ship, [], a.at).rows.length).toBe(analyze(s, [], a.at).rows.length);
  });

  it('makes action ids long enough for a whole site journal', () => {
    const ids = new Set(Array.from({ length: 1000 }, newActionId));
    expect(ids.size).toBe(1000);
    expect([...ids][0]).toMatch(/^[0-9a-f]{32}$/);
  });
});
