import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { categoryTable, categoryChiSquare, pearson, monteCarloP } from '../../src/core/categories.js';
import { readTabular } from '../../src/io/project.js';

const close = (a, b, tol = 1e-12, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} expected ${b} ± ${tol}, got ${a}`);
const R = (group, endo, meso, ecto) => ({ group, endo, meso, ecto });

test('table keeps 13 rows with zeros and n (%) per group', () => {
  const t = categoryTable([R('A', 2, 6, 2), R('A', 2, 6, 4), R('B', 3, 3, 3), R('B', 2, 6, 2)]);
  assert.equal(t.counts.length, 13);
  assert.deepEqual(t.groups, ['A', 'B']);
  const row = k => t.counts[t.categories.indexOf(k)];
  assert.deepEqual(row('balanced_mesomorph'), [1, 1]);
  assert.deepEqual(row('central'), [0, 1]);
  assert.deepEqual(row('endomorph_ectomorph'), [0, 0]);
  assert.equal(t.pct[t.categories.indexOf('central')][1], 50);
  assert.deepEqual(t.colTotals, [2, 2]);
});

test('Pearson X² by hand: 2×2 and 2×3', () => {
  // [[10,20],[30,40]]: N=100, E = [[12,18],[28,42]] → X² = 4/12 + 4/18 + 4/28 + 4/42
  close(pearson([[10, 20], [30, 40]]).x2, 4 / 12 + 4 / 18 + 4 / 28 + 4 / 42);
  // [[5,0,5],[0,10,0]]: complete association, X² = N·(min(r,c)−1) = 20
  close(pearson([[5, 0, 5], [0, 10, 0]]).x2, 20);
});

test('empty categories excluded; df, Cramér V and low expected counts reported', () => {
  const recs = [...Array(5)].map(() => R('A', 2, 6, 2)).concat([...Array(5)].map(() => R('A', 5, 1, 5)), [...Array(10)].map(() => R('B', 3, 3, 3)));
  const c = categoryChiSquare(categoryTable(recs), { monteCarlo: false });
  assert.equal(c.usedCategories.length, 3);          // balanced mesomorph, endomorph-ectomorph, central
  assert.equal(c.excludedCategories.length, 10);
  assert.equal(c.df, 2);
  close(c.x2, 20); close(c.cramerV, 1);
  assert.equal(c.lowExpected, true);                 // expected counts: 2.5 in 4 cells, 5 in 2 cells
  assert.equal(c.lowExpectedCells, 4); close(c.minExpected, 2.5);
});

test('Monte Carlo p: reproducible with seed, documented, and within MC error of R', async () => {
  const ref = JSON.parse(fs.readFileSync(new URL('../fixtures/r_categories.json', import.meta.url), 'utf8'));
  const bytes = new Uint8Array(fs.readFileSync(new URL('../fixtures/synthetic_three_groups.csv', import.meta.url)));
  const recs = (await readTabular('s.csv', bytes)).results.map(r => r.record);
  const tab = categoryTable(recs);
  const c = categoryChiSquare(tab, { monteCarlo: true, B: 20000, seed: 7 });
  assert.deepEqual(c.groups, ref.groups);
  // counts per category (R orders categories alphabetically)
  ref.categories.forEach((k, i) => assert.deepEqual(c.table[c.usedCategories.indexOf(k)], ref.counts[i], k));
  close(c.x2, ref.x2, 1e-9, 'x2'); assert.equal(c.df, ref.df);
  close(c.p, ref.p, 1e-9, 'p'); close(c.cramerV, ref.cramer_v, 1e-9, 'V');
  assert.ok(c.lowExpected);
  const se = Math.sqrt(ref.mc_p_B100000 * (1 - ref.mc_p_B100000) / 20000);
  close(c.monteCarlo.p, ref.mc_p_B100000, 4 * se + 0.0005, 'MC p');
  assert.equal(c.monteCarlo.seed, 7); assert.equal(c.monteCarlo.B, 20000);
  assert.equal(monteCarloP(c.table, { B: 2000, seed: 7 }).p, monteCarloP(c.table, { B: 2000, seed: 7 }).p);
});
