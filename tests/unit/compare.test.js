import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareGroups, holm, sadT } from '../../src/core/compare.js';
import { sanova } from '../../src/core/stats.js';

const close = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, `expected ${b} ± ${tol}, got ${a}`);
const R = (id, group, endo, meso, ecto, extra = {}) => ({ athlete_id: id, group, date: '2025-01-01', visit: 1, endo, meso, ecto, hwr: 42, measures: { height_cm: 175, mass_kg: 70 }, ...extra });

test('two groups by hand: SAM, SAV, SAD matrix, SANOVA and t² = F', () => {
  const recs = [R('a1', 'A', 1, 1, 1), R('a2', 'A', 3, 1, 1), R('b1', 'B', 2, 3, 1), R('b2', 'B', 2, 5, 1)];
  const c = compareGroups(recs);
  const [A, B] = c.groups;
  assert.deepEqual([A.n, B.n], [2, 2]);
  close(A.sam, 1); close(A.sav, 1); close(A.sdSom, 1);
  close(c.sadMatrix[0][1], 3);                     // 2-1-1 vs 2-4-1
  close(c.sanova.ssb, 9); close(c.sanova.ssw, 4); close(c.sanova.F, 4.5);
  assert.deepEqual([c.sanova.df1, c.sanova.df2], [1, 2]);
  const t = sadT(recs.slice(0, 2), recs.slice(2));
  close(t.t ** 2, c.sanova.F, 1e-9); close(t.p, c.sanova.p, 1e-12);
  close(c.anova.meso.F, (2 * 2.25 * 2) / (2 / 2), 1e-12); // meso: means 1 and 4 → SSb 9, SSw 2 → F 9
});

test('three groups: pairwise SANOVA with Holm adjustment', () => {
  const recs = [];
  const add = (g, base) => [[0, 0, 0], [0.4, -0.2, 0.1], [-0.3, 0.3, -0.2], [0.2, 0.1, 0.3]].forEach((d, i) => recs.push(R(`${g}${i}`, g, base[0] + d[0], base[1] + d[1], base[2] + d[2])));
  add('A', [2, 5, 2]); add('B', [2.2, 5.1, 2.1]); add('C', [4, 3, 1]);
  const c = compareGroups(recs);
  assert.equal(c.pairs.length, 3);
  const AB = c.pairs.find(p => p.a === 'A' && p.b === 'B'), AC = c.pairs.find(p => p.a === 'A' && p.b === 'C');
  assert.ok(AB.p > 0.05 && AC.p < 0.001);
  for (const p of c.pairs) { close(p.F, sanova([recs.filter(r => r.group === p.a), recs.filter(r => r.group === p.b)]).F); assert.ok(p.pHolm >= p.p); }
});

test('Holm adjustment by hand', () => {
  const a = holm([0.01, 0.04, 0.03]);           // sorted .01,.03,.04 → .03, .06, .06 (monotone)
  close(a[0], 0.03); close(a[2], 0.06); close(a[1], 0.06);
});

test('repeated athletes block inference unless one row per athlete is selected', () => {
  const recs = [R('x', 'A', 2, 5, 2), R('x', 'A', 2.5, 5, 2, { date: '2025-06-01', visit: 2 }), R('y', 'A', 3, 4, 2), R('z', 'B', 2, 6, 1), R('w', 'B', 1, 6, 2)];
  const all = compareGroups(recs, { rule: 'all' });
  assert.equal(all.repeated, 1); assert.equal(all.inferential, false); assert.equal(all.sanova, undefined);
  const first = compareGroups(recs, { rule: 'first' });
  assert.equal(first.inferential, true); assert.equal(first.groups[0].n, 2);
  const last = compareGroups(recs, { rule: 'last' });
  close(last.groups[0].mean.endo, 2.75);
});

test('Cressie degrees of freedom triple both df', () => {
  const recs = [R('a1', 'A', 1, 1, 1), R('a2', 'A', 3, 1, 1), R('b1', 'B', 2, 3, 1), R('b2', 'B', 2, 5, 1)];
  const c = compareGroups(recs, { df: 'cressie' });
  assert.deepEqual([c.sanova.df1, c.sanova.df2], [3, 6]);
  close(c.sanova.F, (9 / 3) / (4 / 6));
});

test('cross-check against independent base-R implementation (tools/crosscheck.R)', async () => {
  const fs = await import('node:fs');
  const { readTabular } = await import('../../src/io/project.js');
  const ref = JSON.parse(fs.readFileSync(new URL('../fixtures/r_reference.json', import.meta.url), 'utf8'));
  const bytes = new Uint8Array(fs.readFileSync(new URL('../fixtures/synthetic_three_groups.csv', import.meta.url)));
  const recs = (await readTabular('s.csv', bytes)).results.map(r => r.record);
  ref.first_rows.forEach((v, i) => { close(recs[i].endo, v[0], 1e-11); close(recs[i].meso, v[1], 1e-11); close(recs[i].ecto, v[2], 1e-11); });
  const c = compareGroups(recs, { rule: 'first' });
  assert.deepEqual(c.groups.map(g => g.group), ref.groups);
  c.groups.forEach((g, j) => {
    close(g.mean.endo, ref.means[j][0], 1e-11); close(g.mean.meso, ref.means[j][1], 1e-11); close(g.mean.ecto, ref.means[j][2], 1e-11);
    close(g.sam, ref.sam[j], 1e-11); close(g.sav, ref.sav[j], 1e-11);
  });
  close(c.sanova.ssb, ref.sanova.ssb, 1e-9); close(c.sanova.ssw, ref.sanova.ssw, 1e-9);
  close(c.sanova.F, ref.sanova.F, 1e-9);
  assert.ok(Math.abs(c.sanova.p - ref.sanova.p) / ref.sanova.p < 1e-6);
  for (const k of ['endo', 'meso', 'ecto', 'hwr']) {
    close(c.anova[k].F, ref.anova[k].F, 1e-8);
    assert.ok(Math.abs(c.anova[k].p - ref.anova[k].p) / ref.anova[k].p < 1e-6, `${k} p`);
  }
});
