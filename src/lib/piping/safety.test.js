import { describe, expect, it } from 'vitest';
import { confinedByName, safetyReport } from './safety.js';

const zone = (id, type, status, compartment, extra = {}) => ({ id, type, status, compartment, work: id, ...extra });
function setup(zones, lockouts = []) {
  const ship = { decks: [{ id: 'd1', name: 'Deck', zones }], lockouts };
  const info = new Map(zones.map((z) => [z.id, {
    permit: { state: z.permit ? 'ok' : 'none' },
    atmo: z.type === 'confined' ? { state: z.test || 'none', last: z.test ? 1000 : null } : null,
  }]));
  return { ship, a: { info } };
}
const zoneCompartments = (z) => (z.compartment ? [z.compartment] : []);
const fo = [
  { id: 'v1', type: 'valve', name: 'FO-201_V01', line: 'FO-201', compartment: 'Tween deck', deck: 'Tween deck' },
  { id: 'p1', type: 'pipe', name: 'FO-201_S01', line: 'FO-201', compartment: 'Engine room', deck: 'Tank top' },
  { id: 'v2', type: 'valve', name: 'FO-201_V02', line: 'FO-201', compartment: 'Engine room', deck: 'Tank top' },
];
const report = (zones, opts = {}) => {
  const { ship, a } = setup(zones, opts.lockouts);
  return safetyReport({ items: opts.items || fo, subjects: opts.subjects || ['FO-201'], sensitive: opts.sensitive !== false, ship, a, zoneCompartments, roomKind: opts.roomKind });
};

describe('confinedByName', () => {
  it('knows tanks, voids, cofferdams, pump rooms and sea chests', () => {
    ['WBT 1P', 'Ballast tank 2', 'Citerne FO', 'Cofferdam 1', 'Void space', 'Pump room', 'Chambre des pompes', 'Sea chest P', 'Fore peak tank', 'Double bottom'].forEach((n) => expect(confinedByName(n)).toBe(true));
    ['Engine room', 'Tween deck', 'Wheelhouse'].forEach((n) => expect(confinedByName(n)).toBe(false));
  });
});

describe('safetyReport', () => {
  it('lists the compartments crossed and the zones in them', () => {
    const r = report([zone('genset', 'hot', 'planned', 'Engine room'), zone('elsewhere', 'hot', 'planned', 'Bridge')]);
    expect(r.compartments.map((c) => c.name)).toEqual(['Tween deck', 'Engine room']);
    expect(r.compartments[1].zones.map((z) => z.zone.id)).toEqual(['genset']);
    expect(r.linked).toBe(1);
  });

  it('warns when hot work is planned where a sensitive line passes, and escalates once it starts', () => {
    expect(report([zone('genset', 'hot', 'planned', 'Engine room')]).alerts[0]).toMatchObject({ code: 'hot-sensitive', level: 'warn' });
    expect(report([zone('genset', 'hot', 'progress', 'Engine room')]).alerts[0]).toMatchObject({ code: 'hot-sensitive', level: 'danger' });
    expect(report([zone('genset', 'hot', 'planned', 'Engine room')], { sensitive: false }).alerts).toEqual([]);
  });

  it('flags hot work on the line itself, wherever it is', () => {
    const r = report([zone('weld', 'hot', 'planned', null, { line: 'fo 201' })]);
    expect(r.alerts[0]).toMatchObject({ code: 'hot-sensitive', level: 'danger', onSubject: true });
    expect(report([zone('weld', 'hot', 'planned', null, { line: 'FO-201' })], { sensitive: false }).alerts[0]).toMatchObject({ code: 'hot-on-line' });
  });

  it('gives the permits of hot work and the gas tests of confined spaces', () => {
    const items = [{ id: 'b', type: 'pipe', line: 'BW-101', compartment: 'WBT 1P' }, { id: 'c', type: 'pipe', line: 'BW-101', compartment: 'Pump room' }];
    const r = report([zone('tank', 'confined', 'progress', 'WBT 1P', { test: 'ok' }), zone('weld', 'hot', 'planned', 'Pump room', { permit: {} })], { items, subjects: ['BW-101'], sensitive: false });
    expect(r.gas.map((g) => [g.zone.id, g.atmo.state])).toEqual([['tank', 'ok']]);
    expect(r.permits.map((p) => [p.zone.id, p.state])).toEqual([['weld', 'ok']]);
  });

  it('marks confined spaces by name, drawn room or confined work zone, and asks for a gas test', () => {
    const items = [{ id: 'b', type: 'pipe', line: 'BW-101', compartment: 'WBT 1S' }, { id: 'c', type: 'pipe', line: 'BW-101', compartment: 'Store' }, { id: 'd', type: 'pipe', line: 'BW-101', compartment: 'Tank 9' }];
    const r = report([zone('store-work', 'confined', 'planned', 'Store')], { items, subjects: ['BW-101'], sensitive: false, roomKind: (n) => (n === 'Tank 9' ? 'tank' : null) });
    const [s1, store, t9] = r.compartments;
    expect(s1).toMatchObject({ confined: true, reasons: ['name'] });
    expect(store).toMatchObject({ confined: true, reasons: ['zone'] });
    expect(t9.reasons).toContain('room');
    expect(r.alerts.filter((x) => x.code === 'confined-no-test').map((x) => x.comp.name)).toEqual(['WBT 1S', 'Store', 'Tank 9']);
  });

  it('lists the valves to lock out with their lockout, and warns about open ones during hot work', () => {
    const lockouts = [{ id: 'l1', valve: 'FO-201_V01', line: 'FO-201', by: 'A', at: 1 }, { id: 'l2', valve: 'FO-201_V02', line: 'FO-201', at: 1, releasedAt: 2 }];
    const r = report([zone('genset', 'hot', 'progress', 'Engine room')], { lockouts });
    expect(r.valves.map((v) => [v.item.name, v.lock && v.lock.id])).toEqual([['FO-201_V01', 'l1'], ['FO-201_V02', null]]);
    expect(r.alerts.map((x) => x.code)).toEqual(['hot-sensitive', 'valves-open']);
  });
});
