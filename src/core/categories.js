// Distribution of the 13 Heath–Carter categories by group, Pearson chi-square, Cramér's V and
// Monte Carlo p value. SPDX-License-Identifier: MIT
import { CATEGORIES, classify, getClassificationRule } from './classify.js';
import { chiSquareSurvival } from './stats.js';
import { mulberry32 } from './synthetic.js';

/**
 * Contingency table categories × groups. Zeros are kept (13 rows always).
 * @param {object[]} records with endo, meso, ecto, group
 * @param {{precision?:'full'|number, precedence?:string}} opt classification rule (default: project rule, see classify.js)
 */
export function categoryTable(records, opt = {}) {
  const groups = [...new Set(records.map(r => r.group))].sort((a, b) => a.localeCompare(b));
  const gi = new Map(groups.map((g, i) => [g, i]));
  const ci = new Map(CATEGORIES.map((c, i) => [c.key, i]));
  const counts = CATEGORIES.map(() => groups.map(() => 0));
  for (const r of records) counts[ci.get(classify(r.endo, r.meso, r.ecto, opt))][gi.get(r.group)]++;
  const colTotals = groups.map((_, j) => counts.reduce((s, row) => s + row[j], 0));
  const rowTotals = counts.map(row => row.reduce((s, x) => s + x, 0));
  const pct = counts.map(row => row.map((x, j) => colTotals[j] ? 100 * x / colTotals[j] : NaN));
  return { categories: CATEGORIES.map(c => c.key), groups, counts, pct, colTotals, rowTotals, N: colTotals.reduce((a, b) => a + b, 0), rule: { ...getClassificationRule(), ...opt } };
}

/** Pearson X² for a table (rows × cols of counts). Rows/cols with zero total must be removed first. */
export function pearson(table) {
  const R = table.length, C = table[0].length;
  const rt = table.map(r => r.reduce((a, b) => a + b, 0));
  const ct = table[0].map((_, j) => table.reduce((s, r) => s + r[j], 0));
  const N = rt.reduce((a, b) => a + b, 0);
  let x2 = 0;
  const expected = table.map((r, i) => r.map((_, j) => rt[i] * ct[j] / N));
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { const e = expected[i][j]; x2 += (table[i][j] - e) ** 2 / e; }
  return { x2, expected, rt, ct, N };
}

/**
 * Monte Carlo p value conditional on both margins (random permutation of column labels over
 * individuals = multivariate hypergeometric null, the same null as R's r2dtable / chisq.test).
 * p = (1 + #{X²_sim ≥ X²_obs·(1 − 64ε)}) / (B + 1), as in R.
 */
export function monteCarloP(table, { B = 10000, seed = 20261126 } = {}) {
  const { x2, rt, ct } = pearson(table);
  const rnd = mulberry32(seed);
  const rowOf = [], colOf = [];
  rt.forEach((n, i) => { for (let k = 0; k < n; k++) rowOf.push(i); });
  ct.forEach((n, j) => { for (let k = 0; k < n; k++) colOf.push(j); });
  const N = rowOf.length, R = rt.length, C = ct.length;
  const E = rt.map(r => ct.map(c => r * c / N));
  const cell = new Int32Array(R * C);
  const thr = x2 * (1 - 64 * Number.EPSILON);
  let ge = 0;
  for (let b = 0; b < B; b++) {
    for (let i = N - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); const t = colOf[i]; colOf[i] = colOf[k]; colOf[k] = t; }
    cell.fill(0);
    for (let i = 0; i < N; i++) cell[rowOf[i] * C + colOf[i]]++;
    let s = 0;
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { const e = E[i][j]; s += (cell[i * C + j] - e) ** 2 / e; }
    if (s >= thr) ge++;
  }
  return { p: (1 + ge) / (B + 1), B, seed, method: 'permutation_fixed_margins', exceed: ge };
}

/**
 * Chi-square test of the category distribution between independent groups.
 * Categories empty in every group are excluded; groups with n = 0 are excluded.
 */
export function categoryChiSquare(tab, { monteCarlo = 'auto', B = 10000, seed = 20261126 } = {}) {
  const keepR = tab.rowTotals.map((t, i) => t > 0 ? i : -1).filter(i => i >= 0);
  const keepC = tab.colTotals.map((t, j) => t > 0 ? j : -1).filter(j => j >= 0);
  const res = { usedCategories: keepR.map(i => tab.categories[i]), excludedCategories: tab.categories.filter((_, i) => tab.rowTotals[i] === 0), groups: keepC.map(j => tab.groups[j]) };
  if (keepR.length < 2 || keepC.length < 2) return { ...res, testable: false };
  const T = keepR.map(i => keepC.map(j => tab.counts[i][j]));
  const { x2, expected, N } = pearson(T);
  const df = (keepR.length - 1) * (keepC.length - 1);
  const flat = expected.flat();
  const low = flat.filter(e => e < 5).length;
  const minExp = Math.min(...flat);
  const lowExpected = low / flat.length > 0.2 || minExp < 1; // Cochran's rule
  const v = Math.sqrt(x2 / (N * (Math.min(keepR.length, keepC.length) - 1)));
  const out = { ...res, testable: true, table: T, x2, df, p: chiSquareSurvival(x2, df), cramerV: v, N,
    expected, lowExpectedCells: low, pctLowExpected: 100 * low / flat.length, minExpected: minExp, lowExpected };
  if (monteCarlo === true || (monteCarlo === 'auto' && lowExpected)) out.monteCarlo = monteCarloP(T, { B, seed });
  return out;
}

/** Records of one category (for zone selection on the somatochart). */
export const inCategory = (records, key, opt = {}) => records.filter(r => classify(r.endo, r.meso, r.ecto, opt) === key);
