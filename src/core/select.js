// One row per athlete for inferential comparisons of independent groups.
// SPDX-License-Identifier: MIT
//
// Rules (explicit, recorded in exports):
//   'first'  earliest assessment (date, then visit number)
//   'last'   latest assessment (date, then visit number)
//   'visit:N' assessment with visit number N; athletes without it are excluded
// Ties (same athlete, same date and visit — duplicates) are resolved by keeping the first stored
// record and reporting the athlete. An athlete whose selected assessment exists in more than one
// group is reported; with 'first'/'last' a single record is still selected (the group it belongs to).

const chrono = (a, b) => a.date.localeCompare(b.date) || a.visit - b.visit;

/**
 * @param {object[]} records
 * @param {string} rule 'first' | 'last' | 'visit:N'
 * @returns {{rows:object[], excluded:{athlete_id:string, reason:string}[], ties:string[], multiGroup:string[]}}
 */
export function onePerAthlete(records, rule = 'first') {
  const by = new Map();
  for (const r of records) { if (!by.has(r.athlete_id)) by.set(r.athlete_id, []); by.get(r.athlete_id).push(r); }
  const rows = [], excluded = [], ties = [], multiGroup = [];
  for (const [id, list] of by) {
    const sorted = list.slice().sort(chrono);
    let pick;
    if (rule === 'first') pick = sorted[0];
    else if (rule === 'last') pick = sorted.filter(r => chrono(r, sorted[sorted.length - 1]) === 0)[0];
    else if (rule.startsWith('visit:')) {
      const n = +rule.slice(6);
      const c = sorted.filter(r => r.visit === n);
      if (!c.length) { excluded.push({ athlete_id: id, reason: 'no_such_visit' }); continue; }
      pick = c[0];
    } else throw new Error(`unknown_rule_${rule}`);
    const same = sorted.filter(r => chrono(r, pick) === 0);
    if (same.length > 1) ties.push(id);
    if (new Set(list.map(r => r.group)).size > 1) multiGroup.push(id);
    rows.push(pick);
  }
  return { rows, excluded, ties, multiGroup, rule };
}

/** Number of assessments, period and visits per athlete (for longitudinal summaries). */
export function athleteSummary(records) {
  const by = new Map();
  for (const r of records) { if (!by.has(r.athlete_id)) by.set(r.athlete_id, []); by.get(r.athlete_id).push(r); }
  return [...by].map(([id, l]) => { const s = l.slice().sort(chrono); return { athlete_id: id, n: s.length, first: s[0].date, last: s[s.length - 1].date, groups: [...new Set(s.map(r => r.group))] }; });
}
