// Full descriptive statistics and comparison of one assessment with a reference group,
// as in the "Describe the current document" and "Compare a profile to its document" reports of
// the SOMATOTYPE program (Sweat Technologies, 2001 user guide). SPDX-License-Identifier: MIT
import { MEASURES } from './somatotype.js';
import { sad } from './geometry.js';
import { mean, sd, meanSomatotype } from './stats.js';

const num = v => { const x = typeof v === 'string' ? Number(v.replace(',', '.')) : v; return Number.isFinite(x) ? x : null; };

/**
 * Variables in report order: components, SAD to the mean somatotype of the set, HWR, age and the
 * ten anthropometric measurements. `sad` is computed by the caller (it depends on the reference).
 */
export const DESC_VARS = [
  { key: 'endo', get: r => num(r.endo) },
  { key: 'meso', get: r => num(r.meso) },
  { key: 'ecto', get: r => num(r.ecto) },
  { key: 'sad', get: null },
  { key: 'hwr', get: r => num(r.hwr) },
  { key: 'age', unit: 'y', get: r => num(r.age ?? r.extra?.age) },
  ...MEASURES.map(m => ({ key: m.key, unit: m.unit, get: r => num(r.measures?.[m.key]) })),
];

/** Median with linear interpolation between the two middle values (type 7 = type 2 for the median). */
export function median(a) {
  const v = a.slice().sort((x, y) => x - y), n = v.length;
  if (!n) return NaN;
  return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
}

/** n, median, mean, SD (n − 1), minimum and maximum over the finite values. */
export function summarize(values) {
  const v = values.filter(Number.isFinite);
  if (!v.length) return { n: 0, median: NaN, mean: NaN, sd: NaN, min: NaN, max: NaN };
  return { n: v.length, median: median(v), mean: mean(v), sd: v.length > 1 ? sd(v) : NaN, min: Math.min(...v), max: Math.max(...v) };
}

/** Values of every variable for a set of assessments; SAD is measured to the set's own mean somatotype. */
function columns(rows) {
  const comp = rows.filter(r => [r.endo, r.meso, r.ecto].every(Number.isFinite));
  const m = comp.length ? meanSomatotype(comp) : null;
  return {
    meanSomatotype: m,
    values: Object.fromEntries(DESC_VARS.map(d => [d.key, d.key === 'sad' ? (m ? comp.map(r => sad(r, m)) : []) : rows.map(d.get).filter(v => v != null)])),
  };
}

/**
 * Descriptive table of one set of assessments.
 * @returns {{n:number, meanSomatotype:object|null, vars:{key:string, unit?:string, n, median, mean, sd, min, max}[]}}
 */
export function describeFull(rows) {
  const { meanSomatotype: m, values } = columns(rows);
  return { n: rows.length, meanSomatotype: m, vars: DESC_VARS.map(d => ({ key: d.key, unit: d.unit, ...summarize(values[d.key]) })) };
}

/**
 * Percentile rank of x within a reference sample (mid-rank definition):
 * PR = 100 · (number below + ½ · number equal) / n.
 */
export function percentileRank(x, values) {
  const v = values.filter(Number.isFinite);
  if (!Number.isFinite(x) || !v.length) return NaN;
  let below = 0, equal = 0;
  for (const y of v) { if (y < x) below++; else if (y === x) equal++; }
  return 100 * (below + equal / 2) / v.length;
}

/**
 * One assessment compared with a reference set (which should not contain that athlete).
 * For each variable: the assessment's value, the reference summary, z = (value − mean)/SD and the
 * percentile rank. SAD: the assessment's distance to the reference mean somatotype, ranked among the
 * reference members' distances to that same mean.
 */
export function profileVsGroup(record, refRows) {
  const { meanSomatotype: m, values } = columns(refRows);
  const vars = DESC_VARS.map(d => {
    const value = d.key === 'sad' ? (m && [record.endo, record.meso, record.ecto].every(Number.isFinite) ? sad(record, m) : null) : d.get(record);
    const s = summarize(values[d.key]);
    const z = value != null && Number.isFinite(s.sd) && s.sd > 0 ? (value - s.mean) / s.sd : NaN;
    return { key: d.key, unit: d.unit, value: value ?? NaN, ...s, z, pr: value == null ? NaN : percentileRank(value, values[d.key]) };
  });
  return { nRef: refRows.length, meanSomatotype: m, vars };
}
