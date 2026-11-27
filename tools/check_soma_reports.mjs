#!/usr/bin/env node
// Local check of group statistics against SOMATOTYPE "Compare two or more documents" reports.
// Reads private .soma files from a local folder; prints AGGREGATED results only (no names, no rows).
// Usage: node tools/check_soma_reports.mjs "<folder with CHILE BJJ.soma and guarderos vs pasadores combinados.soma>"
// SPDX-License-Identifier: MIT
import fs from 'node:fs';
import path from 'node:path';
import { parseSoma } from '../src/io/soma.js';
import { compareGroups } from '../src/core/compare.js';
import { categoryTable } from '../src/core/categories.js';

const dir = process.argv[2];
if (!dir) { console.error('usage: node tools/check_soma_reports.mjs <folder>'); process.exit(2); }
const read = f => parseSoma(new Uint8Array(fs.readFileSync(path.join(dir, f)))).rows;

// Reference values transcribed from the PDF reports in the same folder.
const REPORTS = [
  { file: 'guardero CH vs pasadores CH.pdf', n2: 11, mean: [2.93, 6.78, 1.07], sd: [0.61, 1.01, 0.60], F: 10.96, p: 0.003, anova: { endo: 7.06, meso: 9.6, ecto: 18.8 } },
  { file: 'bjj chile comparacion.pdf', n2: 12, mean: [3.23, 6.82, 0.99], sd: [1.21, 0.97, 0.63], F: 10.58, p: 0.003, anova: { endo: 6.3, meso: 11.28, ecto: 21.4 } },
];
const G_REF = { n: 15, mean: [2.39, 5.84, 1.90], sd: [0.43, 0.52, 0.38] };
// Category counts printed in the reports (non-zero cells only).
const CAT_REF = { G: { balanced_mesomorph: 10, endomorphic_mesomorph: 5 }, P11: { endomorphic_mesomorph: 11 }, P12: { endomorphic_mesomorph: 12 } };
const nonzero = (tab, j) => Object.fromEntries(tab.categories.map((k, i) => [k, tab.counts[i][j]]).filter(([, n]) => n > 0));
const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

const key = r => [r.first_name, r.last_name, r.test_year, r.test_month, r.test_day].join('|');
const chile = read('CHILE BJJ.soma');
const pool = new Map();
for (const f of ['CHILE BJJ.soma', 'guarderos vs pasadores combinados.soma']) for (const r of read(f)) if (/pasador/i.test(r.sport)) pool.set(key(r), r);
const toRec = (r, group, i) => ({ athlete_id: `${group}${i}`, group, date: '2000-01-01', visit: 1, endo: +r.ref_endo, meso: +r.ref_meso, ecto: +r.ref_ecto,
  hwr: +r.ref_hwr, measures: { height_cm: +r.height_cm, mass_kg: +r.mass_kg } });
const G = chile.filter(r => /guardero/i.test(r.sport)).map((r, i) => toRec(r, 'G', i));
const P = [...pool.values()];
const r2 = v => Math.round(v * 100 + 1e-9) / 100;

function findSubset(k, tm, ts) { // the pasadores used by the report: match mean and SD (2 decimals) of stored components
  const V = P.map(r => [+r.ref_endo, +r.ref_meso, +r.ref_ecto]); const found = []; const pick = [];
  (function rec(s) {
    if (pick.length === k) {
      for (let c = 0; c < 3; c++) { const xs = pick.map(i => V[i][c]); const m = xs.reduce((a, b) => a + b) / k; const v = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (k - 1)); if (r2(m) !== tm[c] || r2(v) !== ts[c]) return; }
      found.push(pick.slice()); return;
    }
    if (P.length - s < k - pick.length) return;
    for (let i = s; i < P.length; i++) { pick.push(i); rec(i + 1); pick.pop(); }
  })(0);
  return found;
}

const out = { guarderos: null, reports: [] };
const cg = compareGroups(G, { rule: 'all' }).groups[0];
out.guarderos = { n: cg.n, mean: ['endo', 'meso', 'ecto'].map(k => r2(cg.mean[k])), sd: ['endo', 'meso', 'ecto'].map(k => r2(cg.sd[k])), matches: cg.n === G_REF.n && ['endo', 'meso', 'ecto'].every((k, i) => r2(cg.mean[k]) === G_REF.mean[i] && r2(cg.sd[k]) === G_REF.sd[i]) };
for (const R of REPORTS) {
  const subsets = findSubset(R.n2, R.mean, R.sd);
  const res = { report: R.file, n: [15, R.n2], candidate_subsets: subsets.length, reference: { F: R.F, p: R.p, anova: R.anova } };
  if (subsets.length === 1) {
    const recs = [...G, ...subsets[0].map((i, j) => toRec(P[i], 'P', j))];
    const c = compareGroups(recs, { rule: 'all' });
    res.obtained = { F: +c.sanova.F.toFixed(3), p: +c.sanova.p.toFixed(4), df: [c.sanova.df1, c.sanova.df2], anova: Object.fromEntries(['endo', 'meso', 'ecto'].map(k => [k, +c.anova[k].F.toFixed(2)])) };
    res.abs_diff_F = +Math.abs(c.sanova.F - R.F).toFixed(3);
    res.p_agrees_3dp = c.sanova.p.toFixed(3) === R.p.toFixed(3);
    const tab = categoryTable(recs);
    const gc = nonzero(tab, tab.groups.indexOf('G')), pc = nonzero(tab, tab.groups.indexOf('P'));
    res.categories = { guarderos: gc, pasadores: pc, matches: same(gc, CAT_REF.G) && same(pc, CAT_REF['P' + R.n2]) };
  }
  out.reports.push(res);
}
console.log(JSON.stringify(out, null, 2));
