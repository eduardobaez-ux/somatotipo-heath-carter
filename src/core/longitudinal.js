// Longitudinal tracking of somatotypes (Carter 2002, p. 17: migratory distance).
// SPDX-License-Identifier: MIT
import { sad } from './geometry.js';
import { classify, CATEGORIES } from './classify.js';

const chrono = (a, b) => a.date.localeCompare(b.date) || a.visit - b.visit;
const days = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

/**
 * Trajectory of one athlete: visits in chronological order (date, then visit number).
 * Optional interval {from, to}: original visit numbers of the first and last visit to keep (inclusive,
 * in chronological order). Visit numbers are never renumbered.
 *   md  = migratory distance: Σ SAD between consecutive visits of the interval (Carter 2002, p. 17);
 *   net = SAD between the first and the last visit of the interval.
 * @returns {{athlete_id, n, nAll, first, last, periodDays, visits:object[], steps:object[], md:number, net:number, ties:number}}
 */
export function trajectory(records, athleteId, { from = null, to = null } = {}) {
  const all = records.filter(r => r.athlete_id === athleteId).slice().sort(chrono);
  let i0 = 0, i1 = all.length - 1;
  if (from != null && from !== '') { const k = all.findIndex(r => r.visit === +from); if (k >= 0) i0 = k; }
  if (to != null && to !== '') { let k = -1; all.forEach((r, j) => { if (r.visit === +to) k = j; }); if (k >= 0) i1 = k; }
  if (i1 < i0) [i0, i1] = [i1, i0];
  const v = all.slice(i0, i1 + 1);
  const steps = [];
  for (let i = 1; i < v.length; i++) {
    const a = v[i - 1], b = v[i];
    steps.push({ from: a.visit, to: b.visit, fromDate: a.date, toDate: b.date, days: days(a.date, b.date),
      dEndo: b.endo - a.endo, dMeso: b.meso - a.meso, dEcto: b.ecto - a.ecto, sad: sad(a, b) });
  }
  const ties = v.filter((r, i) => i > 0 && chrono(r, v[i - 1]) === 0).length;
  return {
    athlete_id: athleteId, n: v.length, nAll: all.length, interval: { from: v[0]?.visit ?? null, to: v[v.length - 1]?.visit ?? null }, groups: [...new Set(v.map(r => r.group))],
    first: v[0]?.date ?? null, last: v[v.length - 1]?.date ?? null,
    periodDays: v.length ? days(v[0].date, v[v.length - 1].date) : 0,
    visits: v.map(r => ({ ...r, category: classify(r.endo, r.meso, r.ecto) })),
    steps,
    md: steps.reduce((s, x) => s + x.sad, 0),           // migratory distance = Σ consecutive SAD
    net: v.length > 1 ? sad(v[0], v[v.length - 1]) : 0,  // net SAD first → last
    total: v.length > 1 ? { dEndo: v[v.length - 1].endo - v[0].endo, dMeso: v[v.length - 1].meso - v[0].meso, dEcto: v[v.length - 1].ecto - v[0].ecto } : null,
    ties,
  };
}

/** Trajectories of every athlete with ≥ minVisits assessments. */
export function allTrajectories(records, { minVisits = 2 } = {}) {
  const ids = [...new Set(records.map(r => r.athlete_id))].sort((a, b) => a.localeCompare(b));
  return ids.map(id => trajectory(records, id)).filter(t => t.n >= minVisits);
}

/**
 * Category transition matrix between two visits, paired by athlete ID.
 * a, b: visit selectors — a number (visit number) or 'first' / 'last'.
 * @returns {{categories:string[], matrix:number[][], pairs:number, stable:number, unpairedA:number, unpairedB:number, ambiguous:string[]}}
 */
export function transitionMatrix(records, a = 1, b = 2) {
  const byId = new Map();
  for (const r of records) { if (!byId.has(r.athlete_id)) byId.set(r.athlete_id, []); byId.get(r.athlete_id).push(r); }
  const pick = (list, sel) => {
    const s = list.slice().sort(chrono);
    if (sel === 'first') return { r: s[0], amb: false };
    if (sel === 'last') return { r: s[s.length - 1], amb: false };
    const m = s.filter(r => r.visit === +sel);
    return { r: m[0] ?? null, amb: m.length > 1 };
  };
  const keys = CATEGORIES.map(c => c.key), idx = new Map(keys.map((k, i) => [k, i]));
  const matrix = keys.map(() => keys.map(() => 0));
  let pairs = 0, stable = 0, unpairedA = 0, unpairedB = 0;
  const ambiguous = [];
  for (const [id, list] of byId) {
    const A = pick(list, a), B = pick(list, b);
    if (A.amb || B.amb) ambiguous.push(id);
    if (!A.r && !B.r) continue;
    if (!A.r) { unpairedB++; continue; }
    if (!B.r) { unpairedA++; continue; }
    if (A.r === B.r) continue; // same assessment selected twice (e.g. one visit only with first/last)
    const ka = classify(A.r.endo, A.r.meso, A.r.ecto), kb = classify(B.r.endo, B.r.meso, B.r.ecto);
    matrix[idx.get(ka)][idx.get(kb)]++; pairs++; if (ka === kb) stable++;
  }
  return { categories: keys, matrix, pairs, stable, unpairedA, unpairedB, ambiguous, a, b };
}
