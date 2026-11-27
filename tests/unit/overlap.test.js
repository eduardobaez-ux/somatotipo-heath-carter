import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dispersionCircle, overlapAnalysis } from '../../src/core/overlap.js';
import { toXY } from '../../src/core/geometry.js';

const close = (a, b, tol = 1e-9, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} expected ${b} ± ${tol}, got ${a}`);
const P = (endo, meso, ecto) => ({ endo, meso, ecto, ...toXY(endo, meso, ecto) });

// Four points around centre 3-4-3 (X = 0, Y = 2) with known SDD:
//  ±0.5 in meso → ΔY = ±1 → SDD 1;  endo/ecto swap ±0.5 → ΔX = ±1, ΔY = 0 → SDD √3
const ring = (e, m, c) => [P(e, m + 0.5, c), P(e, m - 0.5, c), P(e - 0.5, m, c + 0.5), P(e + 0.5, m, c - 0.5)];

test('dispersion circle: centre = projected mean, radius = mean SDD (metric plane)', () => {
  const C = dispersionCircle(ring(3, 4, 3));
  close(C.X, 0); close(C.Y, 2);
  close(C.center.u, 0); close(C.center.v, 2);
  close(C.radius, (1 + 1 + Math.sqrt(3) + Math.sqrt(3)) / 4);
  close(C.area, Math.PI * C.radius ** 2);
});

test('overlap cases: separated, tangent, coincident, contained', () => {
  const A = ring(3, 4, 3);
  // separated: far group
  let o = overlapAnalysis({ A, B: ring(6, 2, 1) }).pairs[0];
  assert.equal(o.case, 'separate'); assert.equal(o.area, 0); assert.equal(o.pctUnion, 0);
  // coincident: identical group
  o = overlapAnalysis({ A, B: ring(3, 4, 3) }).pairs[0];
  assert.equal(o.case, 'coincident'); close(o.pctUnion, 100); close(o.pctA, 100); close(o.pctB, 100);
  // radius = (1+1+√3+√3)/4 ≈ 1.366: the two points at SDD √3 lie outside both circles
  assert.equal(o.people.inBothA, 2); close(o.people.pctAll, 50);
  // contained: same centre, half the spread
  const small = [P(3, 4.25, 3), P(3, 3.75, 3), P(2.75, 4, 3.25), P(3.25, 4, 2.75)];
  o = overlapAnalysis({ A, B: small }).pairs[0];
  assert.equal(o.case, 'contained'); close(o.pctB, 100); close(o.pctA, 25); close(o.pctUnion, 25);
  // tangent: shift B along Y by exactly 2r (meso shift of r: ΔY = 2·Δmeso)
  const r = dispersionCircle(A).radius;
  o = overlapAnalysis({ A, B: ring(3, 4 + r, 3) }).pairs[0];
  close(o.distance, 2 * r, 1e-12); close(o.area, 0, 1e-9);
});

test('partial overlap equals analytic lens area; % denominators are distinct', () => {
  const A = ring(3, 4, 3), r = dispersionCircle(A).radius;
  const o = overlapAnalysis({ A, B: ring(3, 4 + r / 2, 3) }).pairs[0];   // centres r apart
  close(o.distance, r, 1e-12);
  const lens = 2 * r * r * Math.acos(0.5) - (r / 2) * Math.sqrt(4 * r * r - r * r);
  close(o.area, lens, 1e-9);
  close(o.pctA, 100 * lens / (Math.PI * r * r), 1e-9);
  close(o.pctUnion, 100 * lens / (2 * Math.PI * r * r - lens), 1e-9);
  assert.ok(o.pctUnion < o.pctA);
});
