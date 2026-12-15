import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { orderSegments, parseFrame, routeLength, traversal } from './route.js';
import { shapeOf, worldPoints } from './geom.js';

const R = 0.05;
// A straight pipe from a to b, measured like the viewer does.
function pipe(id, a, b, extra = {}) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, d.length(), 12));
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.updateMatrixWorld(true);
  return { id, ...shapeOf(worldPoints([m])), ...extra };
}
// A compact piece (elbow, valve, flange) given by its box.
const compact = (id, min, max, extra = {}) => ({ id, box: { min, max }, ends: null, radius: 0.1, center: min.map((v, k) => (v + max[k]) / 2), ...extra });
const shuffle = (xs, order) => order.map((i) => xs[i]);

describe('measured pipes', () => {
  it('have their two ends on their axis', () => {
    const p = pipe('a', [0, 0, 0], [2, 0, 0]);
    const [e0, e1] = [...p.ends].sort((x, y) => x[0] - y[0]);
    [[e0, [0, 0, 0]], [e1, [2, 0, 0]]].forEach(([got, want]) => want.forEach((w, k) => expect(got[k]).toBeCloseTo(w, 6)));
    expect(p.length).toBeCloseTo(2, 3);
    expect(p.radius).toBeCloseTo(R, 2);
  });
});

describe('orderSegments', () => {
  it('follows seq when every piece has one', () => {
    const segs = [pipe('c', [2, 0, 0], [3, 0, 0], { seq: 3 }), pipe('a', [0, 0, 0], [1, 0, 0], { seq: 1 }), pipe('b', [1, 0, 0], [2, 0, 0], { seq: 2 })];
    const r = orderSegments(segs);
    expect(r.method).toBe('seq');
    expect(r.order).toEqual(['a', 'b', 'c']);
  });

  it('links pieces end to end when there is no seq', () => {
    const run = [pipe('a', [0, 0, 0], [1, 0, 0]), pipe('b', [1, 0, 0], [2, 0, 0]), pipe('c', [2, 0, 0], [2, 1, 0]), pipe('d', [2, 1, 0], [2, 1, 1])];
    const r = orderSegments(shuffle(run, [0, 3, 1, 2]));
    expect(r.method).toBe('geometry');
    expect(r.order).toEqual(['a', 'b', 'c', 'd']);
    expect(r.parts).toBe(1);
  });

  it('starts from one end when the first piece is in the middle', () => {
    const run = [pipe('a', [0, 0, 0], [1, 0, 0]), pipe('b', [1, 0, 0], [2, 0, 0]), pipe('c', [2, 0, 0], [3, 0, 0])];
    const r = orderSegments(shuffle(run, [1, 0, 2]));
    expect([r.order.join(''), [...r.order].reverse().join('')]).toContain('abc');
  });

  it('uses the tolerance to bridge small gaps', () => {
    const segs = [pipe('a', [0, 0, 0], [1, 0, 0]), pipe('b', [1.04, 0, 0], [2, 0, 0])];
    expect(orderSegments(segs, { tol: 0.05 }).parts).toBe(1);
    const split = orderSegments(segs, { tol: 0.01 });
    expect(split.parts).toBe(2);
    expect(split.order).toEqual(['a', 'b']);
  });

  it('walks the longest run first, then each branch from its tee', () => {
    const segs = [
      pipe('m1', [0, 0, 0], [1, 0, 0]), pipe('m2', [1, 0, 0], [2, 0, 0]), pipe('m3', [2, 0, 0], [3, 0, 0]), pipe('m4', [3, 0, 0], [4, 0, 0]),
      pipe('b1', [1.5, 0, 0], [1.5, 0.8, 0]), // branch leaving the side of m2
    ];
    const r = orderSegments(segs);
    expect(r.runs).toEqual([{ ids: ['m1', 'm2', 'm3', 'm4'], from: null }, { ids: ['b1'], from: 'm2' }]);
    expect(r.order).toEqual(['m1', 'm2', 'm3', 'm4', 'b1']);
  });

  it('links elbows, valves and flanges by their boxes', () => {
    const segs = [
      pipe('a', [0, 0, 0], [1, 0, 0]),
      compact('elbow', [1, -0.06, -0.06], [1.16, 0.06, 0.16]),
      pipe('b', [1.1, 0, 0.16], [1.1, 0, 1.2]),
      compact('valve', [1.02, -0.2, 1.2], [1.18, 0.2, 1.4]),
      pipe('c', [1.1, 0, 1.4], [1.1, 0, 2.4]),
    ];
    expect(orderSegments(shuffle(segs, [0, 4, 2, 1, 3])).order).toEqual(['a', 'elbow', 'b', 'valve', 'c']);
  });

  it('keeps a flange between its pipe and its valve when all three touch', () => {
    const segs = [
      pipe('p1', [0, 0, 0], [1, 0, 0]),
      compact('f1', [1, -0.1, -0.1], [1.03, 0.1, 0.1]),
      compact('v', [1.03, -0.12, -0.12], [1.33, 0.12, 0.4]),
      compact('f2', [1.33, -0.1, -0.1], [1.36, 0.1, 0.1]),
      pipe('p2', [1.36, 0, 0], [2.4, 0, 0]),
    ];
    const r = orderSegments(segs, { tol: 0.05 });
    expect(r.order).toEqual(['p1', 'f1', 'v', 'f2', 'p2']);
    expect(r.runs).toHaveLength(1);
  });

  it('starts at the lowest seq when only some pieces have one', () => {
    const segs = [pipe('a', [0, 0, 0], [1, 0, 0]), pipe('b', [1, 0, 0], [2, 0, 0]), pipe('c', [2, 0, 0], [3, 0, 0], { seq: 1 })];
    expect(orderSegments(segs).order).toEqual(['c', 'b', 'a']);
  });
});

describe('traversal', () => {
  it('lists decks, compartments and frames in order', () => {
    const items = [
      { id: '1', deck: 'Tank top', compartment: 'Pump room', frame: '92' },
      { id: '2', deck: 'Tank top', compartment: 'Pump room', frame: '84-91' },
      { id: '3', deck: 'Tank top', compartment: 'Engine room', frame: 79 },
      { id: '4', deck: 'Tween deck', compartment: 'Tween deck', frame: 'fr. 70' },
    ];
    expect(traversal(items)).toEqual([
      { deck: 'Tank top', compartment: 'Pump room', frames: [84, 92], ids: ['1', '2'], crossing: null },
      { deck: 'Tank top', compartment: 'Engine room', frames: [79, 79], ids: ['3'], crossing: 'bulkhead' },
      { deck: 'Tween deck', compartment: 'Tween deck', frames: [70, 70], ids: ['4'], crossing: 'deck' },
    ]);
  });

  it('reads frames written in several ways', () => {
    expect(parseFrame('70–74')).toEqual([70, 74]);
    expect(parseFrame('fr. 81 / 79')).toEqual([79, 81]);
    expect(parseFrame('84-91')).toEqual([84, 91]);
    expect(parseFrame('-5')).toEqual([-5, -5]);
    expect(parseFrame('')).toBe(null);
  });
});

describe('routeLength', () => {
  it('adds the pieces, preferring the length attribute', () => {
    const shapes = new Map([['a', { length: 2 }], ['b', { length: 1.5 }]]);
    expect(routeLength([{ id: 'a' }, { id: 'b' }, { id: 'c', length: 0.5 }], shapes)).toBe(4);
  });
});
