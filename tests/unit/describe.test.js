import { test } from 'node:test';
import assert from 'node:assert/strict';
import { median, summarize, percentileRank, describeFull, profileVsGroup, DESC_VARS } from '../../src/core/describe.js';
import { sad } from '../../src/core/geometry.js';

const close = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const rec = (endo, meso, ecto, extra = {}) => ({ endo, meso, ecto, hwr: extra.hwr, age: extra.age, measures: extra.measures ?? {} });

test('median: odd, even, unsorted, empty', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.ok(Number.isNaN(median([])));
});

test('summarize: n, median, mean, SD (n − 1), range; ignores non-finite values', () => {
  const s = summarize([2, 4, 4, 4, 5, 5, 7, 9, NaN]);
  assert.equal(s.n, 8); assert.equal(s.median, 4.5); assert.equal(s.mean, 5);
  close(s.sd, Math.sqrt(32 / 7)); assert.equal(s.min, 2); assert.equal(s.max, 9);
  const one = summarize([3]);
  assert.equal(one.n, 1); assert.ok(Number.isNaN(one.sd));
  assert.equal(summarize([]).n, 0);
});

test('percentile rank: mid-rank definition', () => {
  const v = [1, 2, 3, 4];
  assert.equal(percentileRank(0, v), 0);
  assert.equal(percentileRank(5, v), 100);
  assert.equal(percentileRank(2, v), 37.5);      // 1 below + ½ equal → 1.5/4
  assert.equal(percentileRank(2.5, v), 50);
  assert.equal(percentileRank(2, [2, 2]), 50);
  assert.ok(Number.isNaN(percentileRank(1, [])));
});

test('describeFull: report variables in order, SAD to the set mean, missing measures skipped', () => {
  const rows = [rec(2, 5, 2, { hwr: 42, age: 20, measures: { height_cm: 170, triceps_mm: 8 } }), rec(3, 6, 1, { hwr: 41, measures: { height_cm: 180 } }), rec(4, 4, 3, { hwr: 43, age: 30 })];
  const D = describeFull(rows);
  assert.deepEqual(D.vars.map(v => v.key), DESC_VARS.map(v => v.key));
  assert.equal(D.vars.length, 16);
  const m = { endo: 3, meso: 5, ecto: 2 };
  assert.deepEqual(D.meanSomatotype, m);
  const S = D.vars.find(v => v.key === 'sad');
  close(S.mean, rows.map(r => sad(r, m)).reduce((a, b) => a + b) / 3);   // mean SAD = SAM
  const H = D.vars.find(v => v.key === 'height_cm');
  assert.equal(H.n, 2); assert.equal(H.median, 175); assert.equal(H.min, 170); assert.equal(H.max, 180);
  assert.equal(D.vars.find(v => v.key === 'age').n, 2);
  assert.equal(D.vars.find(v => v.key === 'triceps_mm').n, 1);
  assert.equal(D.vars.find(v => v.key === 'femur_breadth_cm').n, 0);
});

test('profileVsGroup: value, z and percentile against the reference; SAD to the reference mean', () => {
  const ref = [rec(2, 5, 2, { hwr: 40 }), rec(3, 6, 1, { hwr: 42 }), rec(4, 4, 3, { hwr: 44 })];
  const P = profileVsGroup(rec(3, 5, 2, { hwr: 44 }), ref);
  assert.equal(P.nRef, 3);
  const h = P.vars.find(v => v.key === 'hwr');
  assert.equal(h.value, 44); assert.equal(h.mean, 42); close(h.z, 1); assert.equal(h.pr, 100 * (2 + 0.5) / 3);
  const s = P.vars.find(v => v.key === 'sad');
  assert.equal(s.value, 0);                                   // the profile equals the reference mean somatotype
  assert.equal(s.pr, 0);
  const a = P.vars.find(v => v.key === 'age');
  assert.ok(Number.isNaN(a.value)); assert.ok(Number.isNaN(a.z)); assert.ok(Number.isNaN(a.pr));
});

test('table models: describe and profile, labels with units, export language, DOCX/XLSX build', async () => {
  const { describeTable, profileTable, buildTables, tableToSheet } = await import('../../src/export/tables.js');
  const { makeT } = await import('../../src/ui/i18n.js');
  const { buildDocx } = await import('../../src/io/docx.js');
  const { writeXlsx } = await import('../../src/io/xlsx.js');
  const rows = [rec(2, 5, 2, { hwr: 42, measures: { height_cm: 170, triceps_mm: 8 } }), rec(3, 6, 1, { hwr: 41, measures: { height_cm: 180, triceps_mm: 10 } })];
  const o = { t: makeT('es'), lang: 'es', dec: { mean: 2, sd: 2, stat: 2, p: 3 } };
  const D = describeTable(describeFull(rows), { ...o, scopeLabel: 'Muestra total' });
  assert.deepEqual(D.head, ['Variable', 'n', 'Mediana', 'Media', 'DE', 'Rango']);
  assert.ok(D.rows.some(r => r[0] === 'Pliegue tricipital (mm)' && r[5] === '8,00 – 10,00'));
  assert.ok(!D.rows.some(r => r[0].startsWith('Edad')));                 // no data → listed in the note, not as a row
  assert.match(D.note, /Sin datos: Edad/);
  const P = profileTable(profileVsGroup(rec(3, 5, 2, { hwr: 44 }), rows), { ...o, t: makeT('en'), lang: 'en', athleteLabel: 'A1', refLabel: 'group X' });
  assert.equal(P.title, 'A1 versus group X');
  assert.equal(P.head.at(-1), 'Percentile');
  const all = buildTables({ describe: describeFull(rows), describeScope: 'Total', profile: null }, { ...o, edits: {} });
  assert.deepEqual(all.map(t => t.id), ['describe']);
  assert.ok((await buildDocx([{ type: 'table', ...D }, { type: 'table', ...P }], { lang: 'es-CL' })).length > 1000);
  assert.ok((await writeXlsx([tableToSheet({ ...D, label: 'Tabla 1.' }, 'T1')])).length > 1000);
});
