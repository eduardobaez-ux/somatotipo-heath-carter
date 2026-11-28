import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trajectory, allTrajectories, transitionMatrix } from '../../src/core/longitudinal.js';

const close = (a, b, tol = 1e-12, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} expected ${b} ± ${tol}, got ${a}`);
const R = (id, date, visit, endo, meso, ecto, group = 'G') => ({ athlete_id: id, group, date, visit, endo, meso, ecto });

test('one athlete, three visits given out of order: SAD steps, migratory and net distance', () => {
  const recs = [R('A', '2025-11-01', 3, 3, 5, 4), R('A', '2025-01-01', 1, 2, 3, 4), R('B', '2025-01-01', 1, 1, 1, 1), R('A', '2025-06-01', 2, 3, 4, 5)];
  const t = trajectory(recs, 'A');
  assert.equal(t.n, 3);
  assert.deepEqual(t.visits.map(v => v.visit), [1, 2, 3]);
  assert.equal(t.first, '2025-01-01'); assert.equal(t.last, '2025-11-01'); assert.equal(t.periodDays, 304);
  close(t.steps[0].sad, Math.sqrt(3)); close(t.steps[1].sad, Math.SQRT2);
  assert.deepEqual([t.steps[1].dEndo, t.steps[1].dMeso, t.steps[1].dEcto], [0, 1, -1]);
  close(t.md, Math.sqrt(3) + Math.SQRT2);
  close(t.net, Math.sqrt(5));                        // 2-3-4 → 3-5-4
  assert.deepEqual(t.total, { dEndo: 1, dMeso: 2, dEcto: 0 });
  assert.equal(t.steps[0].days, 151);
});

test('single visit: MD and net are 0; allTrajectories keeps ≥ 2 visits', () => {
  const recs = [R('A', '2025-01-01', 1, 2, 3, 4), R('B', '2025-01-01', 1, 1, 1, 1), R('B', '2025-02-01', 2, 1, 2, 1)];
  const a = trajectory(recs, 'A');
  assert.equal(a.md, 0); assert.equal(a.net, 0); assert.equal(a.steps.length, 0);
  assert.deepEqual(allTrajectories(recs).map(t => t.athlete_id), ['B']);
});

test('transition matrix between visits 1 and 2, paired by ID', () => {
  const recs = [
    R('A', '2025-01-01', 1, 2, 6, 2), R('A', '2025-06-01', 2, 2, 6, 2),   // balanced meso → balanced meso
    R('B', '2025-01-01', 1, 2, 6, 2), R('B', '2025-06-01', 2, 4, 6, 2),   // balanced meso → endomorphic meso
    R('C', '2025-01-01', 1, 3, 3, 3),                                    // no visit 2
    R('D', '2025-06-01', 2, 3, 3, 3),                                    // no visit 1
  ];
  const m = transitionMatrix(recs, 1, 2);
  const i = k => m.categories.indexOf(k);
  assert.equal(m.matrix[i('balanced_mesomorph')][i('balanced_mesomorph')], 1);
  assert.equal(m.matrix[i('balanced_mesomorph')][i('endomorphic_mesomorph')], 1);
  assert.equal(m.pairs, 2); assert.equal(m.stable, 1); assert.equal(m.unpairedA, 1); assert.equal(m.unpairedB, 1);
  const fl = transitionMatrix(recs, 'first', 'last');
  assert.equal(fl.pairs, 2);                           // C and D have a single assessment
});

test('synthetic follow-up fixture through the normal importer: 2 groups, one athlete with 3 visits', async () => {
  const fs = await import('node:fs');
  const { readTabular } = await import('../../src/io/project.js');
  const { round } = await import('../../src/core/somatotype.js');
  const { sad } = await import('../../src/core/geometry.js');
  const t = await readTabular('f.csv', new Uint8Array(fs.readFileSync(new URL('../fixtures/synthetic_followup.csv', import.meta.url))));
  const recs = t.results.map(r => r.record);
  assert.equal(recs.length, 5); assert.ok(t.results.every(r => r.ok && r.dups.length === 0));
  const tr = trajectory(recs, 'F001');
  assert.deepEqual(tr.visits.map(v => v.visit), [1, 2, 3]);           // file order was 1, 3, 2
  assert.deepEqual([round(tr.visits[0].endo), round(tr.visits[0].meso), round(tr.visits[0].ecto)], [1.6, 5.4, 3.2]); // Carter subject 573
  close(tr.md, sad(tr.visits[0], tr.visits[1]) + sad(tr.visits[1], tr.visits[2]), 1e-12);
  close(tr.net, sad(tr.visits[0], tr.visits[2]), 1e-12);
  assert.ok(tr.md >= tr.net);                                           // triangle inequality
  assert.equal(tr.periodDays, 304);
  assert.deepEqual(allTrajectories(recs).map(x => x.athlete_id), ['F001']);
});

test('trajectory interval keeps original visit numbers; MD and net SAD on the interval', async () => {
  const { trajectory } = await import('../../src/core/longitudinal.js');
  const { sad } = await import('../../src/core/geometry.js');
  const mk = (visit, date, endo, meso, ecto) => ({ athlete_id: 'Z', group: 'G', visit, date, endo, meso, ecto });
  const R = [mk(1, '2019-01-01', 2, 5, 2), mk(2, '2020-06-01', 2.5, 5.5, 1.5), mk(4, '2022-02-01', 3, 6, 1), mk(5, '2023-01-01', 2.2, 5.1, 1.9)];
  const all = trajectory(R, 'Z');
  const part = trajectory(R, 'Z', { from: 2, to: 5 });
  assert.deepEqual(part.visits.map(v => v.visit), [2, 4, 5]);
  assert.equal(part.nAll, 4);
  assert.ok(Math.abs(part.md - (sad(R[1], R[2]) + sad(R[2], R[3]))) < 1e-12);
  assert.ok(Math.abs(part.net - sad(R[1], R[3])) < 1e-12);
  assert.ok(Math.abs(all.md - (sad(R[0], R[1]) + part.md)) < 1e-12);
});
