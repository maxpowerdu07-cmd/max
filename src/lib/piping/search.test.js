import { describe, expect, it } from 'vitest';
import { buildSearchIndex, normKey, suggest } from './search.js';

const model = {
  lines: new Map(['BW-101', 'BW-120', 'BW-11', 'FO-201', 'FW-301', 'SW-401'].map((id) => [id, { id, system: id.split('-')[0], items: [1, 2] }])),
  plates: [{ id: 'p1', mark: 'PL-1001', type: 'plate', compartment: 'Engine room' }, { id: 'p2', mark: 'STF-2004', type: 'stiffener' }],
  systems: new Map([['BW', { code: 'BW', lines: ['BW-101', 'BW-120', 'BW-11'] }], ['FO', { code: 'FO', lines: ['FO-201'] }], ['FW', { code: 'FW', lines: ['FW-301'] }], ['SW', { code: 'SW', lines: ['SW-401'] }]]),
};
const names = { BW: ['Ballast', 'Ballast water'], FO: ['Combustible', 'Fuel oil'], FW: ['Eau douce', 'Fresh water'], SW: ['Eau de mer', 'Sea water'] };
const index = buildSearchIndex(model, (code) => names[code] || []);
const labels = (q, n) => suggest(index, q, n).map((e) => e.kind + ':' + e.label);

describe('normKey', () => {
  it('ignores case, accents, spaces, dashes, underscores and dots', () => {
    const k = normKey('BW-101');
    expect(normKey('bw 101')).toBe(k);
    expect(normKey('Bw_101')).toBe(k);
    expect(normKey('bw.101')).toBe(k);
    expect(normKey('Système Éau')).toBe('systemeeau');
  });
});

describe('suggest', () => {
  it('finds a line however it is typed', () => {
    expect(labels('bw101')[0]).toBe('line:BW-101');
    expect(labels('BW 101')[0]).toBe('line:BW-101');
    expect(labels('b w-1 0 1')[0]).toBe('line:BW-101');
  });

  it('puts exact matches, then names starting with the query, then the rest', () => {
    expect(labels('bw1')).toEqual(['line:BW-11', 'line:BW-101', 'line:BW-120']);
    expect(labels('fo')).toEqual(['system:FO', 'line:FO-201']);
    expect(labels('01')).toEqual(['line:BW-101', 'line:FO-201', 'line:FW-301', 'line:SW-401', 'plate:PL-1001']);
  });

  it('finds systems by their names in either language', () => {
    expect(labels('fuel')).toEqual(['system:FO']);
    expect(labels('eau de mer')).toEqual(['system:SW']);
    expect(labels('ballast')[0]).toBe('system:BW');
  });

  it('finds plates and stiffeners by their mark', () => {
    expect(labels('pl1001')).toEqual(['plate:PL-1001']);
    expect(labels('stf')).toEqual(['plate:STF-2004']);
  });

  it('returns nothing for an empty query and respects the limit', () => {
    expect(suggest(index, '  ')).toEqual([]);
    expect(suggest(index, 'w', 2)).toHaveLength(2);
  });
});
