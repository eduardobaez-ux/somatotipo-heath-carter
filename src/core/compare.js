// Comparison of independent groups of whole somatotypes.
// SPDX-License-Identifier: MIT
//
// Inference requires one assessment per athlete (independence). The caller chooses the rule
// (see select.js); the rule and its consequences are returned with the results.
import { describeGroup, sadMatrix, sanova, anova1, mean, sd, fSurvival } from './stats.js';
import { sad, sdd, toXY } from './geometry.js';
import { onePerAthlete } from './select.js';

/** Mean and SD over finite values only (component-only records have no measures; HWR may be missing). */
const msd = a => { const v = a.filter(Number.isFinite); return { mean: v.length ? mean(v) : NaN, sd: v.length > 1 ? sd(v) : NaN, n: v.length }; };

/** Holm step-down adjustment of p values (keeps input order). */
export function holm(ps) {
  const idx = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(ps.length);
  let run = 0;
  idx.forEach(([p, i], k) => { run = Math.max(run, Math.min(1, (ps.length - k) * p)); out[i] = run; });
  return out;
}

/**
 * @param {object[]} records validated records (already filtered by group etc.)
 * @param {{rule?:string, df?:'carter'|'cressie'}} opt  rule: 'first'|'last'|'visit:N'|'all'
 */
export function compareGroups(records, { rule = 'first', df = 'carter' } = {}) {
  let rows = records, selection = null;
  if (rule !== 'all') { selection = onePerAthlete(records, rule); rows = selection.rows; }
  const repeated = rule === 'all' ? records.length - new Set(records.map(r => r.athlete_id)).size : 0;
  const names = [...new Set(rows.map(r => r.group))].sort((a, b) => a.localeCompare(b));
  const byGroup = names.map(g => rows.filter(r => r.group === g));
  const groups = byGroup.map((rs, j) => {
    const d = describeGroup(rs);
    const c = toXY(d.mean.endo, d.mean.meso, d.mean.ecto);
    const sdds = rs.map(r => sdd(r, c));
    return {
      group: names[j], n: d.n, mean: d.mean, sd: d.sd, sam: d.sam, sav: d.sav, sdSom: Math.sqrt(d.sav),
      sadSd: sd(d.sads), sdm: mean(sdds), X: c.X, Y: c.Y,
      hwr: msd(rs.map(r => r.hwr)),
      height: msd(rs.map(r => r.measures?.height_cm)),
      mass: msd(rs.map(r => r.measures?.mass_kg)),
      sads: d.sads,
    };
  });
  const all = rows.length ? describeGroup(rows) : null;
  const k = groups.length;
  const inferential = k >= 2 && groups.every(g => g.n >= 2) && repeated === 0;
  const res = { rule, dfRule: df, selection, repeated, groups, overall: all && { n: all.n, mean: all.mean, sd: all.sd, sam: all.sam, sav: all.sav }, inferential };
  res.sadMatrix = sadMatrix(groups.map(g => g.mean));
  if (!inferential) return res;
  res.sanova = sanova(byGroup, { df });
  res.anova = Object.fromEntries(['endo', 'meso', 'ecto'].map(c => [c, anova1(byGroup.map(g => g.map(r => r[c])))]));
  const hw = byGroup.map(g => g.map(r => r.hwr).filter(Number.isFinite));
  if (hw.every(g => g.length >= 2)) res.anova.hwr = anova1(hw);
  // Dispersion: ANOVA on each individual's SAD to its own group mean (differences among SAMs; Carter 2002, p. 13).
  res.dispersion = anova1(groups.map(g => g.sads));
  if (k > 2) {
    const pairs = [];
    for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) {
      const s = sanova([byGroup[a], byGroup[b]], { df });
      pairs.push({ a: names[a], b: names[b], sad: sad(groups[a].mean, groups[b].mean), F: s.F, df1: s.df1, df2: s.df2, p: s.p });
    }
    const adj = holm(pairs.map(p => p.p));
    pairs.forEach((p, i) => { p.pHolm = adj[i]; });
    res.pairs = pairs;
  }
  return res;
}

/** Two-group SAD t-ratio (Carter 2002, p. 17); t² equals the SANOVA F with Carter's df. */
export function sadT(g1, g2) {
  const m1 = describeGroup(g1), m2 = describeGroup(g2);
  const n1 = g1.length, n2 = g2.length;
  const ss = g1.reduce((s, r) => s + sad(r, m1.mean) ** 2, 0) + g2.reduce((s, r) => s + sad(r, m2.mean) ** 2, 0);
  const t = sad(m1.mean, m2.mean) / Math.sqrt(ss / (n1 + n2 - 2) * (1 / n1 + 1 / n2));
  return { t, df: n1 + n2 - 2, p: fSurvival(t * t, 1, n1 + n2 - 2) };
}
