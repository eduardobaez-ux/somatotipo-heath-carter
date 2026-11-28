// Master comparison table: one column per level of a factor (group, playing position or both),
// every variable as mean ± SD, a global test per variable and pairwise differences shown as
// letters. SPDX-License-Identifier: MIT
import { onePerAthlete } from './select.js';
import { compareGroups, holm } from './compare.js';
import { anova1, fSurvival, mean, sd } from './stats.js';
import { categoryTable, categoryChiSquare } from './categories.js';
import { categoryOf } from './fields.js';

/** Superscript letters (Unicode, no "q") used to name the columns: a, b, c… */
export const LETTERS = 'abcdefghijklmnoprstuvwxyz'.split('');
const SUP = { a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ', n: 'ⁿ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ', s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ' };
export const sup = letters => letters.map(l => SUP[l] ?? `(${l})`).join('');

/** Factors: 'group', 'field:<id>', 'group_field:<id>' (legacy 'position' / 'group_position' still accepted). */
export const FACTORS = ['group', 'position', 'group_position'];
const factorValue = (r, by, defs) => {
  if (by.startsWith('field:') || by.startsWith('group_field:')) {
    const v = categoryOf(r, by.slice(by.indexOf(':') + 1), defs);
    if (v == null) return null;
    return by.startsWith('group_') ? `${r.group} · ${v}` : v;
  }
  const pos = String(r.position ?? '').trim();
  if (by === 'position') return pos || null;
  if (by === 'group_position') return pos ? `${r.group} · ${pos}` : null;
  return r.group;
};

export const MASTER_VARS = [
  { key: 'age', get: r => num(r.age ?? r.extra?.age) },
  { key: 'height_cm', get: r => num(r.measures?.height_cm) },
  { key: 'mass_kg', get: r => num(r.measures?.mass_kg) },
  { key: 'hwr', get: r => num(r.hwr) },
  { key: 'endo', get: r => r.endo },
  { key: 'meso', get: r => r.meso },
  { key: 'ecto', get: r => r.ecto },
];
function num(v) { const x = typeof v === 'string' ? Number(v.replace(',', '.')) : v; return Number.isFinite(x) ? x : null; }

/** Pairwise comparisons after a one-way ANOVA: t with the pooled within-group variance, Holm-adjusted. */
export function pairwisePooled(groups) {
  const a = anova1(groups), mse = a.ssw / a.df2, m = groups.map(mean);
  const pairs = [];
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
    const tt = (m[i] - m[j]) / Math.sqrt(mse * (1 / groups[i].length + 1 / groups[j].length));
    pairs.push({ i, j, t: tt, df: a.df2, p: fSurvival(tt * tt, 1, a.df2) });
  }
  holm(pairs.map(p => p.p)).forEach((q, k) => { pairs[k].pHolm = q; });
  return pairs;
}
const lettersFrom = (pairs, k, alpha) => Array.from({ length: k }, (_, g) =>
  pairs.filter(p => p.pHolm < alpha && (p.i === g || p.j === g)).map(p => LETTERS[p.i === g ? p.j : p.i]).sort());

/**
 * @param {object[]} records assessments (already filtered by the caller)
 * @param {{by?:string, rule?:string, df?:string, alpha?:number, mc?:object}} o
 */
export function masterComparison(records, { by = 'group', rule = 'first', df = 'carter', alpha = 0.05, minN = 2, mc = { monteCarlo: 'auto' }, defs = [] } = {}) {
  let rows = records, selection = null;
  if (rule !== 'all') { selection = onePerAthlete(records, rule); rows = selection.rows; }
  const noLevel = [];
  const all = [];
  for (const r of rows) { const v = factorValue(r, by, defs); if (v == null) noLevel.push(r); else all.push({ ...r, group: v }); }
  // levels with fewer than minN assessments are left out of the table (and named in the note)
  const cnt = new Map(); for (const r of all) cnt.set(r.group, (cnt.get(r.group) ?? 0) + 1);
  const small = [...cnt].filter(([, n]) => n < minN).map(([name, n]) => ({ name, n })).sort((a, b) => a.name.localeCompare(b.name));
  const smallSet = new Set(small.map(x => x.name));
  const mapped = all.filter(r => !smallSet.has(r.group));
  const c = compareGroups(mapped, { rule: 'all', df });
  const names = c.groups.map(g => g.group), k = names.length;
  const byG = names.map(g => mapped.filter(r => r.group === g));
  const testable = k >= 2 && !c.repeated;
  const out = { by, rule, alpha, minN, small, selection, excluded: noLevel.length, repeated: c.repeated, N: mapped.length,
    groups: c.groups.map((g, i) => ({ name: g.group, n: g.n, letter: LETTERS[i] })), rows: [], sanova: c.sanova ?? null, chi: null };
  for (const V of MASTER_VARS) {
    const vals = byG.map(g => g.map(V.get).filter(x => x != null));
    const all = vals.flat();
    if (!all.length) continue;
    const row = { key: V.key, kind: 'scalar', cells: vals.map(v => ({ n: v.length, mean: v.length ? mean(v) : NaN, sd: v.length > 1 ? sd(v) : NaN, sig: [] })),
      total: { n: all.length, mean: mean(all), sd: all.length > 1 ? sd(all) : NaN }, missing: mapped.length - all.length, test: null };
    if (testable && vals.every(v => v.length >= 2)) {
      const a = anova1(vals);
      row.test = { F: a.F, df1: a.df1, df2: a.df2, p: a.p, eta2: a.ssb / (a.ssb + a.ssw) };
      const L = lettersFrom(pairwisePooled(vals), k, alpha); row.cells.forEach((cl, i) => { cl.sig = L[i]; });
    }
    out.rows.push(row);
  }
  // mean somatotype: SANOVA and pairwise SANOVA (Holm)
  if (k) {
    const soma = { key: 'soma', kind: 'soma', cells: c.groups.map(g => ({ n: g.n, mean: g.mean, sig: [] })), total: c.overall && { n: c.overall.n, mean: c.overall.mean }, missing: 0, test: null };
    if (testable && c.sanova) {
      const s = c.sanova;
      soma.test = { F: s.F, df1: s.df1, df2: s.df2, p: s.p, eta2: s.ssb / (s.ssb + s.ssw) };
      const pairs = k === 2 ? [{ i: 0, j: 1, pHolm: s.p }] : c.pairs.map(p => ({ i: names.indexOf(p.a), j: names.indexOf(p.b), pHolm: p.pHolm }));
      const L = lettersFrom(pairs, k, alpha); soma.cells.forEach((cl, i) => { cl.sig = L[i]; });
    }
    out.rows.push(soma);
    // dispersion: SAM (mean SAD to the group mean) ± SD of the SADs; ANOVA on the SADs
    const sads = c.groups.map(g => g.sads);
    const allSad = sads.flat();
    const sam = { key: 'sam', kind: 'scalar', cells: c.groups.map(g => ({ n: g.n, mean: g.sam, sd: g.sadSd, sig: [] })), total: c.overall && { n: c.overall.n, mean: c.overall.sam, sd: NaN }, missing: 0, test: null };
    if (testable && c.dispersion && sads.every(v => v.length >= 2)) {
      const a = c.dispersion;
      sam.test = { F: a.F, df1: a.df1, df2: a.df2, p: a.p, eta2: a.ssb / (a.ssb + a.ssw) };
      const L = lettersFrom(pairwisePooled(sads), k, alpha); sam.cells.forEach((cl, i) => { cl.sig = L[i]; });
    }
    if (allSad.length) out.rows.push(sam);
  }
  if (testable) { const ch = categoryChiSquare(categoryTable(mapped), mc); if (ch.testable) out.chi = ch; }
  return out;
}
