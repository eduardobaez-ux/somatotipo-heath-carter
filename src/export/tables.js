// Table models for manuscripts, built from analysis results in the export language.
// One model feeds DOCX, XLSX and CSV. SPDX-License-Identifier: MIT
import { fmtNum, fmtDate } from '../ui/i18n.js';
import { sup } from '../core/master.js';

/**
 * @param {object} a analyses: { compare, cats, chi, longAll, trans, overlap, dfRule }
 * @param {{t:Function, lang:string, dec:{mean,sd,stat,p}, pctDec:number, edits?:object}} o
 * @returns {object[]} table models {id, title, head, rows, note, numericFrom}
 */
export function buildTables(a, o) {
  const { t, lang, dec } = o;
  const m = v => fmtNum(v, lang, dec.mean), sd = v => fmtNum(v, lang, dec.sd), st = v => fmtNum(v, lang, dec.stat);
  const pv = p => !Number.isFinite(p) ? '–' : p < 10 ** -dec.p ? `< ${fmtNum(10 ** -dec.p, lang, dec.p)}` : fmtNum(p, lang, dec.p);
  const ms = (x, k) => `${m(x.mean[k])} ± ${sd(x.sd[k])}`;
  const soma = x => [x.endo, x.meso, x.ecto].map(m).join('–');
  const out = [];
  if (a.master?.groups?.length) out.push(masterTable(a.master, o));
  if (a.describe?.n) out.push(describeTable(a.describe, { ...o, scopeLabel: a.describeScope }));
  if (a.profile) out.push(profileTable(a.profile, { ...o, athleteLabel: a.profileAthlete, refLabel: a.profileRef }));
  const c = a.compare;
  if (c?.groups?.length) {
    const rows = c.groups.map(g => [g.group, g.n, ms(g, 'endo'), ms(g, 'meso'), ms(g, 'ecto'), soma(g.mean), sd(g.sam), sd(g.sav), Number.isFinite(g.hwr.mean) ? `${m(g.hwr.mean)} ± ${sd(g.hwr.sd)}` : '–']);
    if (c.overall && c.groups.length > 1) rows.push([t('total'), c.overall.n, ms(c.overall, 'endo'), ms(c.overall, 'meso'), ms(c.overall, 'ecto'), soma(c.overall.mean), sd(c.overall.sam), sd(c.overall.sav), '']);
    out.push({ id: 'descriptive', title: t('t_desc'), head: [t('col_group'), 'n', t('endo'), t('meso'), t('ecto'), t('col_mean_soma'), 'SAM', 'SAV', t('hwr')], rows,
      note: `${t('x_note_desc')} ${t('x_abbr_desc')}`, boldRows: c.overall && c.groups.length > 1 ? [rows.length - 1] : [] });
    if (c.groups.length > 1) out.push({ id: 'sad_matrix', title: t('t_sad'), head: ['', ...c.groups.map(g => g.group)],
      rows: c.groups.map((g, i) => [g.group, ...c.sadMatrix[i].map((v, j) => j < i ? st(v) : j === i ? '—' : '')]), note: t('x_abbr_sad') });
    if (c.inferential) {
      const s = c.sanova;
      out.push({ id: 'sanova', title: t('t_sanova'), head: [t('col_source'), t('col_ss'), t('col_df'), t('col_ms'), 'F', 'p'],
        rows: [[t('src_between'), st(s.ssb), s.df1, st(s.msb), st(s.F), pv(s.p)], [t('src_within'), st(s.ssw), s.df2, st(s.msw), '', ''], [t('src_total'), st(s.ssb + s.ssw), s.df1 + s.df2, '', '', '']],
        note: `${t('note_sanova')} ${t(s.dfRule === 'cressie' ? 'df_cressie' : 'df_carter')}. ${t('x_abbr_anova')}` });
      out.push({ id: 'anova', title: t('t_anova'), head: [t('col_var'), t('col_df'), 'F', 'p'],
        rows: [...['endo', 'meso', 'ecto', 'hwr'].filter(k => c.anova[k]).map(k => [t(k), `${c.anova[k].df1}, ${c.anova[k].df2}`, st(c.anova[k].F), pv(c.anova[k].p)]),
          [t('dispersion'), `${c.dispersion.df1}, ${c.dispersion.df2}`, st(c.dispersion.F), pv(c.dispersion.p)]], note: t('x_abbr_anova') });
      if (c.pairs) out.push({ id: 'pairs', title: t('t_pairs'), head: [t('col_group'), 'SAD', t('col_df'), 'F', 'p', t('col_pholm')],
        rows: c.pairs.map(p => [`${p.a} – ${p.b}`, st(p.sad), `${p.df1}, ${p.df2}`, st(p.F), pv(p.p), pv(p.pHolm)]), note: t('note_pairs') });
    }
  }
  const T = a.cats;
  if (T?.N) {
    out.push({ id: 'categories', title: t('t_cats'), head: [t('col_category'), ...T.groups.map((g, j) => `${g} (n = ${T.colTotals[j]})`)],
      rows: T.categories.map((k, i) => [t('cat_' + k), ...T.groups.map((_, j) => `${T.counts[i][j]} (${fmtNum(T.pct[i][j], lang, o.pctDec)})`)]), note: [t('note_cats'), o.classNote].filter(Boolean).join(' ') });
    const X = a.chi;
    if (X?.testable) out.push({ id: 'chi_square', title: t('t_chi'), head: ['χ²', t('col_df'), 'p', t('x_cramer'), 'N', t('x_mc_p')],
      rows: [[st(X.x2), X.df, pv(X.p), st(X.cramerV), X.N, X.monteCarlo ? pv(X.monteCarlo.p) : '—']],
      note: [t('chi_excluded', { n: X.excludedCategories.length, u: X.usedCategories.length }),
        t('chi_low', { k: X.lowExpectedCells, c: X.expected.flat().length, pct: fmtNum(X.pctLowExpected, lang, 0), m: fmtNum(X.minExpected, lang, 2) }),
        X.monteCarlo ? t('mc_line', { p: pv(X.monteCarlo.p), b: X.monteCarlo.B, s: X.monteCarlo.seed }) : ''].filter(Boolean).join(' '), numericFrom: 0 });
  }
  const L = a.longAll;
  if (L?.length) out.push({ id: 'longitudinal', title: t('t_long_all'), head: [t('athlete_id'), t('group'), t('col_n_visits'), t('col_first'), t('col_last'), t('col_period_days'), t('x_md'), t('col_net')],
    rows: L.map(x => [x.athlete_id, x.groups.join(', '), x.n, fmtDate(x.first, lang), fmtDate(x.last, lang), x.periodDays, st(x.md), st(x.net)]), note: t('note_long') });
  const M = a.trans;
  if (M?.pairs) {
    const rows = M.categories.map((_, i) => i).filter(i => M.matrix[i].some(v => v));
    const cols = M.categories.map((_, j) => j).filter(j => M.matrix.some(r => r[j]));
    out.push({ id: 'transition', title: t('t_trans', { a: M.labelA, b: M.labelB }), head: ['', ...cols.map(j => t('cat_' + M.categories[j]))],
      rows: rows.map(i => [t('cat_' + M.categories[i]), ...cols.map(j => M.matrix[i][j])]),
      note: t('note_trans', { a: M.labelA, b: M.labelB, p: M.pairs, s: M.stable, pct: fmtNum(100 * M.stable / M.pairs, lang, 1), ua: M.unpairedA, ub: M.unpairedB }) });
  }
  const O = a.overlap;
  if (O?.pairs?.length) out.push({ id: 'overlap', title: t('t_overlap'), head: [t('col_pair'), t('col_case'), t('col_shared'), t('col_pct_union'), t('col_pct_a'), t('col_pct_b'), t('col_people')],
    rows: O.pairs.map(p => [`A = ${p.a}; B = ${p.b}`, t('case_' + p.case), st(p.area), fmtNum(p.pctUnion, lang, 1), fmtNum(p.pctA, lang, 1), fmtNum(p.pctB, lang, 1),
      `${p.people.inBothA + p.people.inBothB}/${p.people.nA + p.people.nB} (${fmtNum(p.people.pctAll, lang, 1)})`]), note: t('note_overlap') });
  // user edits (title / note) and numbering
  out.forEach((tb, i) => {
    const e = o.edits?.[tb.id];
    if (e?.title) tb.title = e.title;
    if (e?.note != null && e.note !== '') tb.note = e.note;
    tb.label = t('x_table_label', { n: i + 1 });
  });
  return out;
}

/**
 * Master comparison table (main table of an article): factor levels as columns, mean ± SD,
 * superscript letters for pairwise differences, * on variables with a global difference, and the
 * statistics (SANOVA, chi-square) in the footnote.
 */
export function masterTable(M, o) {
  const { t, lang, dec } = o;
  const m = v => fmtNum(v, lang, dec.mean), sd = v => fmtNum(v, lang, dec.sd), st = v => fmtNum(v, lang, dec.stat);
  const pv = p => !Number.isFinite(p) ? '–' : p < 10 ** -dec.p ? `< ${fmtNum(10 ** -dec.p, lang, dec.p)}` : fmtNum(p, lang, dec.p);
  const pEq = p => !Number.isFinite(p) ? '–' : p < 10 ** -dec.p ? `p < ${fmtNum(10 ** -dec.p, lang, dec.p)}` : `p = ${fmtNum(p, lang, dec.p)}`;
  const alpha = fmtNum(M.alpha, lang, 2);
  const tested = M.rows.some(r => r.test);
  const cell = (row, c) => {
    if (!c || !c.n) return '–';
    const base = row.kind === 'soma' ? [c.mean.endo, c.mean.meso, c.mean.ecto].map(m).join('–') : Number.isFinite(c.sd) ? `${m(c.mean)} ± ${sd(c.sd)}` : m(c.mean);
    return base + (c.sig?.length ? sup(c.sig) : '');
  };
  const head = [t('col_var'), ...M.groups.map(g => `${g.name} (${g.letter}) n = ${g.n}`), `${t('total')} n = ${M.N}`, ...(tested ? ['F', 'p', 'η²'] : [])];
  const rows = M.rows.map(r => [t('mv_' + r.key) + (r.test && r.test.p < M.alpha ? '*' : ''), ...r.cells.map(c => cell(r, c)), cell(r, r.total),
    ...(tested ? (r.test ? [`${st(r.test.F)} (${r.test.df1}, ${r.test.df2})`, pv(r.test.p), st(r.test.eta2)] : ['–', '–', '–']) : [])]);
  const notes = [t('mt_note_values')];
  if (tested) notes.push(t('mt_note_star', { a: alpha, f: (o.byLabel ?? t('mt_by_' + M.by)) }), t('mt_note_letters', { a: alpha }), t('mt_note_eta'));
  if (M.repeated) notes.push(t('note_repeated', { n: M.repeated }));
  if (M.sanova && tested) notes.push(t('mt_note_sanova', { d1: M.sanova.df1, d2: M.sanova.df2, f: st(M.sanova.F), p: pEq(M.sanova.p), df: t(M.sanova.dfRule === 'cressie' ? 'df_cressie' : 'df_carter') }));
  if (M.chi) notes.push(t('mt_note_chi', { df: M.chi.df, x2: st(M.chi.x2), p: pEq(M.chi.p), v: st(M.chi.cramerV) }) + (M.chi.monteCarlo ? ` ${t('mt_note_mc', { p: pEq(M.chi.monteCarlo.p) })}` : '') + '.');
  const miss = M.rows.filter(r => r.missing > 0).map(r => `${t('mv_' + r.key)}: ${M.N - r.missing}`);
  if (miss.length) notes.push(t('mt_note_missing', { l: miss.join('; ') }));
  if (M.excluded) notes.push(t('mt_note_excluded', { n: M.excluded }));
  if (M.small?.length) notes.push(t('mt_note_small', { m: M.minN, l: M.small.map(x => `${x.name} (n = ${x.n})`).join(', ') }));
  if (o.ruleNote) notes.push(o.ruleNote);
  return { id: 'master', title: t('t_master', { f: (o.byLabel ?? t('mt_by_' + M.by)) }), head, rows, note: notes.join(' ') };
}

/** Row label of a descriptive variable, with its unit (mv_* keys for the master-table variables). */
export function descLabel(key, unit, t) {
  if (key === 'sad') return t('mv_sad');
  if (['endo', 'meso', 'ecto', 'hwr', 'age', 'height_cm', 'mass_kg'].includes(key)) return t('mv_' + key);
  return `${t(key)} (${unit})`;
}

/** Full descriptive table (median, mean, SD, range) of one set — SOMATOTYPE "Describe" report. */
export function describeTable(D, o) {
  const { t, lang, dec } = o;
  const m = v => fmtNum(v, lang, dec.mean), sd = v => fmtNum(v, lang, dec.sd);
  const rows = D.vars.filter(v => v.n).map(v => [descLabel(v.key, v.unit, t), v.n, m(v.median), m(v.mean), Number.isFinite(v.sd) ? sd(v.sd) : '–', `${m(v.min)} – ${m(v.max)}`]);
  const notes = [t('dt_note')];
  const none = D.vars.filter(v => !v.n).map(v => descLabel(v.key, v.unit, t));
  if (none.length) notes.push(t('dt_note_none', { l: none.join('; ') }));
  if (o.ruleNote) notes.push(o.ruleNote);
  return { id: 'describe', title: t('t_describe', { s: o.scopeLabel, n: D.n }), head: [t('col_var'), 'n', t('col_median'), t('col_mean'), t('col_sd'), t('col_range')], rows, note: notes.join(' ') };
}

/** One assessment compared with its reference group — SOMATOTYPE "Compare a profile" report. */
export function profileTable(P, o) {
  const { t, lang, dec } = o;
  const m = v => Number.isFinite(v) ? fmtNum(v, lang, dec.mean) : '–', sd = v => Number.isFinite(v) ? fmtNum(v, lang, dec.sd) : '–';
  const st = v => Number.isFinite(v) ? fmtNum(v, lang, dec.stat) : '–', pr = v => Number.isFinite(v) ? fmtNum(v, lang, 0) : '–';
  const rows = P.vars.filter(v => v.n || Number.isFinite(v.value)).map(v => [descLabel(v.key, v.unit, t), m(v.value), v.n, m(v.median), m(v.mean), sd(v.sd), st(v.z), pr(v.pr)]);
  const notes = [t('pv_note', { r: o.refLabel, n: P.nRef }), t('pv_note_stats')];
  if (o.ruleNote) notes.push(o.ruleNote);
  return { id: 'profile', title: t('t_profile', { a: o.athleteLabel, r: o.refLabel }), head: [t('col_var'), t('pv_athlete'), 'n', t('col_median'), t('col_mean'), t('col_sd'), 'z', t('col_pr')], rows, note: notes.join(' ') };
}

/** CSV rows for one table: caption row, header, body, note row (delimiter chosen by the caller). */
export const tableToRows = tb => [[`${tb.label} ${tb.title}`], tb.head, ...tb.rows.map(r => r.map(v => v ?? '')), ...(tb.note ? [[tb.note]] : [])];

/** XLSX sheet with three-line styling. */
export function tableToSheet(tb, name) {
  const last = tb.rows.length - 1;
  return {
    name, boldHeader: false, freeze: false,
    widths: tb.head.map((h, j) => Math.min(48, Math.max(10, String(h).length + 2, ...tb.rows.map(r => String(r[j] ?? '').length + 2)))),
    rows: [
      [{ v: `${tb.label} ${tb.title}`, s: 'title' }],
      tb.head.map(h => ({ v: h, s: 'head' })),
      ...tb.rows.map((r, i) => r.map(v => ({ v: v ?? '', s: i === last ? (tb.boldRows?.includes(i) ? 'lastBold' : 'last') : (tb.boldRows?.includes(i) ? 'bold' : undefined) }))),
      ...(tb.note ? [[{ v: tb.note, s: 'note' }]] : []),
    ],
  };
}
