// Duplicate screening shared by manual entry, bulk import and the audit tool.
// Never deduplicates automatically: it only flags records for review.
// SPDX-License-Identifier: MIT
//
// Classes (checked in this order):
//   dup_exact      all fields identical (ID, group, date, visit, position, 10 measures)
//   dup_same_key   same athlete, date and visit but some other field differs (e.g. group label)
//   dup_same_date  same athlete and date, different visit number (possible mislabelled visit)
//   dup_same_measures  same athlete, identical 10 measures on a different date (possible copy with
//                  an altered date; real repeated measurements are virtually never identical)
// Same athlete with a different date and different measures is a legitimate follow-up.
import { MEASURES } from './somatotype.js';

/** Measurement fingerprint; component-only records (no measures) use their stored ratings instead. */
const fp = r => r.measures ? MEASURES.map(m => r.measures[m.key]).join('|') : `C:${r.endo}|${r.meso}|${r.ecto}`;
export const exactKey = r => JSON.stringify([r.athlete_id, r.group, r.date, r.visit, r.position ?? '', fp(r)]);
export const sameKey = r => `${r.athlete_id}\u0001${r.date}\u0001${r.visit}`;
export const sameDate = r => `${r.athlete_id}\u0001${r.date}`;
export const sameMeasures = r => `${r.athlete_id}\u0001${fp(r)}`;

/** Build an index over records (validated, with `.measures`). Each entry keeps a reference `ref`. */
export function makeIndex(records, ref = (r, i) => i) {
  const idx = { exact: new Map(), key: new Map(), date: new Map(), meas: new Map() };
  records.forEach((r, i) => add(idx, r, ref(r, i)));
  return idx;
}
export function add(idx, r, ref) {
  const e = exactKey(r), k = sameKey(r), d = sameDate(r);
  if (!idx.exact.has(e)) idx.exact.set(e, { ref, r });
  if (!idx.key.has(k)) idx.key.set(k, { ref, r });
  if (!idx.date.has(d)) idx.date.set(d, []);
  idx.date.get(d).push({ ref, r });
  const m = sameMeasures(r);
  if (!idx.meas.has(m)) idx.meas.set(m, []);
  idx.meas.get(m).push({ ref, r });
}

/** @returns {{code:string, ref:any, group?:string, visit?:number}|null} first (strongest) match */
export function check(idx, r, { ignoreRef } = {}) {
  const e = idx.exact.get(exactKey(r));
  if (e && e.ref !== ignoreRef) return { code: 'dup_exact', ref: e.ref };
  const k = idx.key.get(sameKey(r));
  if (k && k.ref !== ignoreRef) return { code: 'dup_same_key', ref: k.ref, group: k.r.group };
  const d = (idx.date.get(sameDate(r)) ?? []).find(x => x.ref !== ignoreRef && x.r.visit !== r.visit);
  if (d) return { code: 'dup_same_date', ref: d.ref, visit: d.r.visit };
  // identical measurements on another date (only meaningful with raw measures: stored ratings repeat legitimately)
  const m = r.measures ? (idx.meas.get(sameMeasures(r)) ?? []).find(x => x.ref !== ignoreRef && x.r.date !== r.date && x.r.measures) : null;
  if (m) return { code: 'dup_same_measures', ref: m.ref, date: m.r.date };
  return null;
}

/**
 * Screen a batch: each record against saved records and against earlier rows of the same batch.
 * @param {object[]} batch validated records (with `_row`)
 * @param {object[]} existing saved records
 */
export function screenBatch(batch, existing) {
  const ex = makeIndex(existing, r => r.uid);
  const seen = makeIndex([]);
  return batch.map(r => {
    const hits = [];
    const a = check(ex, r); if (a) hits.push({ ...a, where: 'dup_existing' });
    const b = check(seen, r); if (b) hits.push({ ...b, where: 'dup_file', row: b.ref });
    add(seen, r, r._row);
    return hits;
  });
}
