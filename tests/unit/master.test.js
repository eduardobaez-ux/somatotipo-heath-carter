import { test } from 'node:test';
import assert from 'node:assert/strict';
import { masterComparison, pairwisePooled, sup } from '../../src/core/master.js';
import { masterTable } from '../../src/export/tables.js';
import { anova1 } from '../../src/core/stats.js';
import { toXY } from '../../src/core/geometry.js';
import { mulberry32 } from '../../src/core/synthetic.js';

// three synthetic groups; C differs clearly in mesomorphy and height, A and B are similar
function sample() {
  const rnd = mulberry32(11), out = [];
  const mu = { A: [2.5, 4.5, 2.5, 172], B: [2.6, 4.6, 2.4, 173], C: [2.0, 6.5, 1.5, 182] };
  for (const g of ['A', 'B', 'C']) for (let i = 0; i < 25; i++) {
    const [en, me, ec] = mu[g].slice(0, 3).map(m => Math.max(0.1, m + (rnd() - 0.5) * 1.5));
    out.push({ athlete_id: `${g}${i}`, group: g, position: i % 2 ? 'Def' : (i % 3 ? 'Mid' : ''), date: '2025-01-01', visit: 1,
      endo: en, meso: me, ecto: ec, hwr: 42 + rnd(), measures: { height_cm: mu[g][3] + (rnd() - 0.5) * 8, mass_kg: 70 + rnd() * 10 }, extra: { age: String(18 + Math.floor(rnd() * 5)) }, ...toXY(en, me, ec) });
  }
  return out;
}
const t = (k, p) => p ? `${k}:${JSON.stringify(p)}` : k;

test('pooled pairwise comparisons agree with the two-group ANOVA when k = 2', () => {
  const g = [[1, 2, 3, 4, 5], [3, 4, 5, 6, 8]];
  const [p] = pairwisePooled(g);
  assert.ok(Math.abs(p.p - anova1(g).p) < 1e-12);
  assert.equal(p.pHolm, p.p);
});

test('master comparison by group: tests, letters and footnote statistics', () => {
  const M = masterComparison(sample(), { rule: 'first', mc: { monteCarlo: false } });
  assert.deepEqual(M.groups.map(g => g.letter), ['a', 'b', 'c']);
  assert.deepEqual(M.rows.map(r => r.key), ['age', 'height_cm', 'mass_kg', 'hwr', 'endo', 'meso', 'ecto', 'soma', 'sam']);
  const meso = M.rows.find(r => r.key === 'meso');
  assert.ok(meso.test.p < 0.001);
  assert.deepEqual(meso.cells[2].sig, ['a', 'b']);   // C differs from A and B
  assert.ok(!meso.cells[0].sig.includes('b'));        // A and B are alike
  const soma = M.rows.find(r => r.key === 'soma');
  assert.ok(soma.test && soma.cells[2].sig.includes('a'));
  assert.ok(M.sanova && M.chi);
  const T = masterTable(M, { t, lang: 'en', dec: { mean: 1, sd: 1, stat: 2, p: 3 } });
  assert.equal(T.id, 'master');
  assert.deepEqual(T.head.slice(-3), ['F', 'p', 'η²']);
  const mesoRow = T.rows.find(r => r[0].startsWith('mv_meso'));
  assert.ok(mesoRow[0].endsWith('*'));
  assert.ok(mesoRow[3].endsWith(sup(['a', 'b'])));
  assert.ok(T.note.includes('mt_note_sanova') && T.note.includes('mt_note_chi') && T.note.includes('mt_note_letters'));
});

test('master comparison by position excludes rows without a position and says so', () => {
  const R = sample();
  const M = masterComparison(R, { by: 'position', rule: 'first', mc: { monteCarlo: false } });
  assert.deepEqual(M.groups.map(g => g.name), ['Def', 'Mid']);
  assert.equal(M.excluded, R.filter(r => !r.position).length);
  const G = masterComparison(R, { by: 'group_position', rule: 'first', mc: { monteCarlo: false } });
  assert.equal(G.groups.length, 6);
  assert.ok(G.groups[0].name.includes(' · '));
});

test('repeated athletes: no tests, explained in the note', () => {
  const R = sample(); R.push({ ...R[0], visit: 2 });
  const M = masterComparison(R, { rule: 'all', mc: { monteCarlo: false } });
  assert.ok(M.repeated > 0 && M.rows.every(r => !r.test));
  const T = masterTable(M, { t, lang: 'es', dec: { mean: 1, sd: 1, stat: 2, p: 3 } });
  assert.ok(!T.head.includes('F') && T.note.includes('note_repeated'));
});

test('columns below the minimum n are left out and named in the note', () => {
  const R = sample(); R.push({ ...R[0], athlete_id: 'Z1', position: 'Solo' });
  const M = masterComparison(R, { by: 'position', rule: 'first', minN: 2, mc: { monteCarlo: false } });
  assert.deepEqual(M.groups.map(g => g.name), ['Def', 'Mid']);
  assert.deepEqual(M.small, [{ name: 'Solo', n: 1 }]);
  assert.ok(M.rows.some(r => r.test));
  const T = masterTable(M, { t, lang: 'es', dec: { mean: 1, sd: 1, stat: 2, p: 3 } });
  assert.ok(T.note.includes('mt_note_small'));
});
