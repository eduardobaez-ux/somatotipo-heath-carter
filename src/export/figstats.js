// Statistics printed on the somatochart figure (screen and export). Pure functions, no DOM.
// They are computed on exactly the assessments drawn on the chart. SPDX-License-Identifier: MIT
import { compareGroups } from '../core/compare.js';
import { categoryTable, categoryChiSquare } from '../core/categories.js';

export const FIG_STATS_DEFAULT = { meanLabels: false, sam: false, sanova: false, chi: false };

/**
 * @param {object[]} records visible assessments (endo, meso, ecto, group, athlete_id)
 * @param {{df?:string, mc?:object}} o df rule for SANOVA; Monte Carlo options for chi-square
 */
export function chartStats(records, { df = 'carter', mc = { monteCarlo: 'auto', B: 10000, seed: 20261126 } } = {}) {
  const c = compareGroups(records, { rule: 'all', df });
  const out = { groups: c.groups, overall: c.overall, repeated: c.repeated, sanova: c.sanova ?? null, chi: null, nGroups: c.groups.length };
  if (!c.repeated && c.groups.length >= 2) {
    const ch = categoryChiSquare(categoryTable(records), mc);
    if (ch.testable) out.chi = ch;
  }
  return out;
}

/**
 * What goes on the figure (mean labels; SAM in the legend) and what goes in the caption text
 * outside the figure (SANOVA, chi-square), ready to paste into a manuscript.
 * @param {object} S result of chartStats
 * @param {object} opt FIG_STATS_DEFAULT-like switches
 * @param {{t:Function, num:(v:number,d:number)=>string, dec:{mean,sd,stat,p}}} f
 * @returns {{legend:Map<string,string>, lines:string[], meanLabels:{group,X,Y,text}[]}}
 */
export function formatChartStats(S, opt, { t, num, dec }) {
  const o = { ...FIG_STATS_DEFAULT, ...opt };
  const s = v => num(v, dec.sd), st = v => num(v, dec.stat);
  const p = v => !Number.isFinite(v) ? '–' : v < 10 ** -dec.p ? t('p_lt', { v: num(10 ** -dec.p, dec.p) }) : `= ${num(v, dec.p)}`;
  const legend = new Map(S.groups.map(g => [g.group, `${g.group} (n = ${g.n})${o.sam ? `; SAM = ${s(g.sam)}` : ''}`]));
  const lines = [];
  if (o.sanova) {
    if (S.repeated) lines.push(t('fs_need_one', { n: S.repeated }));
    else if (S.sanova) lines.push(t('fs_sanova', { d1: S.sanova.df1, d2: S.sanova.df2, f: st(S.sanova.F), p: p(S.sanova.p) }));
    else if (S.nGroups < 2) lines.push(t('fs_need_groups'));
  }
  if (o.chi) {
    if (S.repeated) { if (!o.sanova) lines.push(t('fs_need_one', { n: S.repeated })); }
    else if (S.chi) {
      const c = S.chi;
      lines.push(t('fs_chi', { df: c.df, x2: st(c.x2), p: p(c.p), v: st(c.cramerV) }) + (c.monteCarlo ? ` ${t('fs_chi_mc', { p: p(c.monteCarlo.p) })}` : ''));
    } else if (S.nGroups < 2 && !o.sanova) lines.push(t('fs_need_groups'));
  }
  const meanLabels = o.meanLabels ? S.groups.map(g => ({ group: g.group, X: g.X, Y: g.Y, text: (S.groups.length > 1 ? `${g.group}: ` : '') + [g.mean.endo, g.mean.meso, g.mean.ecto].map(v => num(v, 1)).join('–') })) : [];
  return { legend, lines, meanLabels, sam: o.sam };
}

/**
 * Figure caption text (to paste below the figure in a manuscript): what the symbols show, the
 * SAM definition when SAM is in the legend, and the test results.
 */
export function figureCaption(F, { t, selection = '' }) {
  return [t('cap_2d', { sel: selection }), F.meanLabels.length ? t('cap_mean_labels') : '', F.sam ? t('cap_sam') : '', ...F.lines.map(l => l.endsWith('.') ? l : l + '.')].filter(Boolean).join(' ');
}

/**
 * Non-overlapping positions for mean labels. Means whose labels would collide form a cluster; the
 * cluster's labels are stacked in a column to its right, centred on the means, and get leader lines.
 * @param {{x:number,y:number,r:number}[]} items marker centres and radii (any unit; y grows downwards)
 * @param {{h:number, w:number, gap:number}} o line height, label width estimate, gap to the marker
 * @returns {{lx:number, ly:number, leader:boolean}[]} in input order (ly = text middle)
 */
export function placeLabels(items, { h, w, gap }) {
  const order = items.map((_, i) => i).sort((a, b) => items[a].y - items[b].y);
  let clusters = order.map(i => [i]);
  const layout = c => {
    const single = c.length === 1, it0 = items[c[0]];
    const lx = single ? it0.x + it0.r + gap : Math.max(...c.map(i => items[i].x + items[i].r)) + gap;
    const my = c.reduce((s, i) => s + items[i].y, 0) / c.length;
    const ys = c.map((i, j) => single ? items[i].y - items[i].r * 0.6 : my + (j - (c.length - 1) / 2) * h);
    return { lx, top: Math.min(...ys) - h / 2, bottom: Math.max(...ys) + h / 2, ys };
  };
  // merge neighbouring clusters until no two label blocks overlap
  for (let changed = true; changed;) {
    changed = false;
    outer: for (let k = 0; k < clusters.length; k++) for (let l = k + 1; l < clusters.length; l++) {
      const a = layout(clusters[k]), b = layout(clusters[l]);
      if (b.top < a.bottom && a.top < b.bottom && Math.abs(a.lx - b.lx) < w + gap) {
        const merged = [...clusters[k], ...clusters[l]].sort((p, q) => items[p].y - items[q].y);
        clusters.splice(l, 1); clusters[k] = merged;
        changed = true; break outer;
      }
    }
  }
  const out = new Array(items.length);
  for (const c of clusters) { const L = layout(c); c.forEach((i, j) => { out[i] = { lx: L.lx, ly: L.ys[j], leader: c.length > 1 }; }); }
  return out;
}
