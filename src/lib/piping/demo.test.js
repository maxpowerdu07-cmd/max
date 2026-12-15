import { describe, expect, it } from 'vitest';
import { buildDemoModel, DEMO_LINES } from './demo.js';
import { classifyModel } from './attrs.js';
import { measureItems } from './geom.js';
import { orderSegments, traversal } from './route.js';

const { root, dispose } = buildDemoModel();
const model = classifyModel(root);
const shapes = measureItems(model.items);
const segsOf = (id) => model.lines.get(id).items.map((it) => ({ id: it.id, seq: it.seq, ...shapes.get(it.id) }));

describe('demo model', () => {
  it('has the six lines, numbered plates and stiffeners', () => {
    expect([...model.lines.keys()].sort()).toEqual([...DEMO_LINES].sort());
    expect(model.plates.filter((p) => p.type === 'plate').length).toBeGreaterThan(200);
    expect(model.plates.some((p) => p.mark === 'PL-8001' && p.compartment === 'Engine room' && p.adjacent === 'Pump room')).toBe(true);
    expect(model.plates.filter((p) => p.type === 'stiffener').length).toBe(27);
  });

  it('gives every line elbows, valves and flanges, and sleeves where it crosses a deck or bulkhead', () => {
    DEMO_LINES.forEach((id) => {
      const items = model.lines.get(id).items;
      expect(items.some((it) => it.type === 'valve')).toBe(true);
      expect(items.filter((it) => it.type === 'flange').length).toBe(2 * items.filter((it) => it.type === 'valve').length);
      expect(items.some((it) => /_ELB/.test(it.name))).toBe(true);
      expect(items.some((it) => it.penetration && it.through)).toBe(true);
    });
  });

  it('chains the lines without seq into one piece each, with their branches', () => {
    ['BW-101', 'FF-601'].forEach((id) => {
      const r = orderSegments(segsOf(id), { tol: 0.05 });
      expect(r.method).toBe('geometry');
      expect(r.parts).toBe(1);
      expect(r.order).toHaveLength(model.lines.get(id).items.length);
    });
    const ff = orderSegments(segsOf('FF-601'), { tol: 0.05 });
    expect(ff.runs).toHaveLength(3);
    const first = model.byId.get(ff.order[0]);
    expect(first.compartment).toBe('Pump room');
  });

  it('orders the lines with seq by seq and finds where they go', () => {
    const fo = orderSegments(segsOf('FO-201'));
    expect(fo.method).toBe('seq');
    const stops = traversal(fo.order.map((id) => model.byId.get(id))).map((g) => g.compartment);
    expect(stops).toEqual(['Tween deck', 'Engine room']);
    const sw = traversal(orderSegments(segsOf('SW-401')).order.map((id) => model.byId.get(id))).map((g) => g.compartment);
    expect(sw).toEqual(['Sea chest P', 'Pump room', 'Engine room']);
  });

  it('marks the sea chest as a confined compartment', () => {
    expect(model.compartments.get('sea chest p').confined).toBe(true);
  });

  it('frees its shapes', () => { expect(() => dispose()).not.toThrow(); });
});
