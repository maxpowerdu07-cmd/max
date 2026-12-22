import { describe, expect, it } from 'vitest';
import { makeAtalante, makeExampleShip, normalize } from './model.js';
import { marking, plateOf, plateWidth } from './plate.js';
import { DECKS } from './rov1679.js';

const platesOf = (ship) => Object.fromEntries(ship.decks.flatMap((d) => d.zones.map((z) => [z.work, plateOf(z, d)])));

describe('plates', () => {
  it('names the places of the demo vessel as they are marked on board', () => {
    expect(platesOf(normalize(makeExampleShip()))).toEqual({
      'Offshore crane boom inspection': 'CRANE',
      'Genset exhaust manifold repair': 'GENSET 1S',
      'Moon pool guide rail weld repair': 'MOON POOL',
      'WBT 1P coating inspection': 'WBT 1P',
      'WBT 3P thickness gauging': 'WBT 3P',
      'Cofferdam 1 gas-freeing and inspection': 'COFFERDAM 1',
      'Port side scaffolding (fr. 20–95)': 'HULL P',
      'Starboard side scaffolding (fr. 20–95)': 'HULL S',
      'Hull bottom blasting and painting': 'BOTTOM',
      'Bow tunnel thruster 1 grid weld': 'TUNNEL 1',
    });
  });
  it('takes the compartment typed on the zone first', () => {
    const s = normalize(makeExampleShip()), d = s.decks.find((x) => x.name === 'Below tank top');
    expect(plateOf({ ...d.zones[0], compartment: ' Frame 58 to 66 ' }, d)).toBe('FRAME 58 TO 66');
  });
  it('names a room on a vessel without a general arrangement, or the deck', () => {
    const p = platesOf(normalize(makeAtalante()));
    Object.values(p).forEach((t) => { expect(t).toBeTruthy(); expect(t.length).toBeLessThanOrEqual(22); });
    expect(plateOf({ x: 0, y: 0, w: 4, h: 4 }, { name: 'Pont 3', layout: 'main' })).toBe('PONT 3');
  });
  it('keeps every marking of the drawing short enough for a plate', () => {
    Object.values(DECKS).forEach((d) => d.rooms.filter((r) => r.k !== 'line').forEach((r) => expect(marking(r).length, r.en).toBeLessThanOrEqual(19)));
  });
  it('measures a plate wider with its sign and its head count', () => {
    expect(plateWidth('WBT 3P', 10)).toBeCloseTo(52, 0);
    expect(plateWidth('WBT 3P', 10, { tone: 'stop', count: 2 })).toBeGreaterThan(plateWidth('WBT 3P', 10, { tone: 'stop' }));
  });
});
