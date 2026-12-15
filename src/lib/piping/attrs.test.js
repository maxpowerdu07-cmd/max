import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { canonLine, classifyModel, patternError, typeFrom } from './attrs.js';

const mesh = (name, userData = {}) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)); m.name = name; Object.assign(m.userData, userData); return m; };
const group = (name, userData = {}, children = []) => { const g = new THREE.Group(); g.name = name; Object.assign(g.userData, userData); children.forEach((c) => g.add(c)); return g; };
const byName = (model, name) => model.items.find((it) => it.name === name);

describe('canonLine', () => {
  it('writes line names one way', () => {
    expect(canonLine('bw 101')).toBe('BW-101');
    expect(canonLine('BW101')).toBe('BW-101');
    expect(canonLine('fo_201a')).toBe('FO-201A');
    expect(canonLine('  SW--401 ')).toBe('SW-401');
  });
});

describe('typeFrom', () => {
  it('reads types in several spellings', () => {
    expect(typeFrom('Gate valve')).toBe('valve');
    expect(typeFrom('Vanne')).toBe('valve');
    expect(typeFrom('BRIDE')).toBe('flange');
    expect(typeFrom('Tôle')).toBe('plate');
    expect(typeFrom('raidisseur')).toBe('stiffener');
    expect(typeFrom('Elbow 90')).toBe('pipe');
    expect(typeFrom('steel')).toBe(null);
    expect(typeFrom('support')).toBe(null);
  });
});

describe('classifyModel', () => {
  it('reads the glTF extras of an object', () => {
    const root = group('ship', {}, [mesh('n1', { line: 'BW-101', type: 'pipe', seq: 3, deck: 'Tank top', compartment: 'Pump room', frame: '84-86', diameter: 'DN150' })]);
    const it = classifyModel(root).items[0];
    expect(it).toMatchObject({ line: 'BW-101', type: 'pipe', seq: 3, system: 'BW', deck: 'Tank top', compartment: 'Pump room', frame: '84-86', diameter: 150 });
  });

  it('inherits attributes from parent nodes, the nearest winning', () => {
    const root = group('ship', {}, [group('FO line', { line: 'fo 201', system: 'Fuel oil', deck: 'Tween deck' }, [
      mesh('a', { type: 'pipe', seq: 1 }),
      mesh('b', { type: 'Gate valve', seq: 2, deck: 'Engine room flat' }),
    ])]);
    const m = classifyModel(root);
    expect(m.items).toHaveLength(2);
    expect(byName(m, 'a')).toMatchObject({ line: 'FO-201', system: 'FO', deck: 'Tween deck', seq: 1, type: 'pipe' });
    expect(byName(m, 'b')).toMatchObject({ type: 'valve', deck: 'Engine room flat', seq: 2 });
    expect(m.lines.get('FO-201').items).toHaveLength(2);
  });

  it('reads objects without attributes from their name', () => {
    const root = group('ship', {}, [mesh('BW-101_SEG03'), mesh('FO-201_VLV02'), mesh('SW-401-FLG-1'), mesh('HY-501_PEN04')]);
    const m = classifyModel(root);
    expect(byName(m, 'BW-101_SEG03')).toMatchObject({ line: 'BW-101', seq: 3, type: 'pipe' });
    expect(byName(m, 'FO-201_VLV02')).toMatchObject({ line: 'FO-201', seq: 2, type: 'valve' });
    expect(byName(m, 'SW-401-FLG-1')).toMatchObject({ line: 'SW-401', seq: 1, type: 'flange' });
    expect(byName(m, 'HY-501_PEN04')).toMatchObject({ line: 'HY-501', penetration: true });
  });

  it('takes the sequence from the name only when the object has no attributes', () => {
    const m = classifyModel(group('ship', {}, [mesh('BW-101_SEG07', { type: 'pipe' })]));
    expect(m.items[0]).toMatchObject({ line: 'BW-101', seq: null });
  });

  it('uses a custom name pattern', () => {
    const root = group('ship', {}, [mesh('LINE_BW101_S03'), mesh('LINE_BW101_S04')]);
    const m = classifyModel(root, { linePattern: '^LINE_(?<line>[A-Z]+\\d+)_S(?<seq>\\d+)' });
    expect(m.items.map((it) => [it.line, it.seq])).toEqual([['BW-101', 3], ['BW-101', 4]]);
  });

  it('finds plates and stiffeners by attribute or by name', () => {
    const root = group('ship', {}, [mesh('x', { type: 'plate', mark: 'pl-1001', thickness: '12 mm', compartment: 'Engine room', adjacent: 'WBT 1P' }), mesh('STF-2004'), mesh('PL-8003')]);
    const m = classifyModel(root);
    expect(byName(m, 'x')).toMatchObject({ type: 'plate', mark: 'PL-1001', thickness: 12, adjacent: 'WBT 1P', line: null });
    expect(byName(m, 'STF-2004')).toMatchObject({ type: 'stiffener', mark: 'STF-2004' });
    expect(byName(m, 'PL-8003')).toMatchObject({ type: 'plate', mark: 'PL-8003' });
    expect(m.plates).toHaveLength(3);
  });

  it('leaves unknown objects as structure', () => {
    const root = group('ship', {}, [mesh('Hull'), mesh('pipe support', { line: 'BW-101', type: 'support' }), mesh('BW-101_SEG01')]);
    const m = classifyModel(root);
    expect(m.items.map((it) => it.name)).toEqual(['BW-101_SEG01']);
    expect(m.structure.map((s) => s.name)).toEqual(['Hull', 'pipe support']);
  });

  it('keeps a mesh with several materials as one piece', () => {
    const root = group('ship', {}, [group('BW-101_SEG04', {}, [mesh('BW-101_SEG04_1'), mesh('BW-101_SEG04_2')])]);
    const m = classifyModel(root);
    expect(m.items).toHaveLength(1);
    expect(m.items[0]).toMatchObject({ name: 'BW-101_SEG04', seq: 4 });
    expect(m.items[0].meshes).toHaveLength(2);
  });

  it('indexes systems and compartments, confined ones included', () => {
    const root = group('ship', {}, [
      group('tank', { compartment: 'WBT 1P', confined: 'yes' }),
      mesh('BW-101_SEG01'), mesh('FO-201_SEG01'), mesh('FO-202_SEG01'),
      mesh('p', { line: 'BW-101', compartment: 'Pump room' }),
    ]);
    const m = classifyModel(root);
    expect([...m.systems.keys()].sort()).toEqual(['BW', 'FO']);
    expect(m.systems.get('FO').lines.sort()).toEqual(['FO-201', 'FO-202']);
    expect(m.compartments.get('wbt 1p').confined).toBe(true);
    expect(m.compartments.get('pump room').confined).toBe(false);
  });

  it('checks user patterns', () => {
    expect(patternError('^(?<line>[A-Z]+')).toBeTruthy();
    expect(patternError('^(?<line>[A-Z]+-\\d+)')).toBe(null);
  });
});
