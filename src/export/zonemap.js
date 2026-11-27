// Category map: somatochart whose 13 zones are shaded by the percentage of assessments in each
// category (one panel for the whole sample, one per group, or small multiples of all groups).
// Pure string generation in typographic points (screen and export). SPDX-License-Identifier: MIT
import { SQRT3 } from '../core/geometry.js';
import { zoneGeometry } from '../core/zones.js';
import { classify, classifyXY, getClassificationRule } from '../core/classify.js';
import { axisTexts, axisExtent, axisSVG } from './axislabels.js';

const V = [[-6, -6], [0, 12], [6, -6]];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = n => +n.toFixed(2);
const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const toHex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
// Sequential single-hue ramp (light → dark); white is reserved for empty zones.
export const RAMP = { color: ['#e6eff7', '#0b3a63'], grey: ['#ececec', '#1c1c1c'] };
export function rampColor(frac, grey = false) {
  const [a, b] = (grey ? RAMP.grey : RAMP.color).map(hex);
  const u = Math.max(0, Math.min(1, frac)) ** 0.85;
  return toHex(a.map((v, i) => v + (b[i] - v) * u));
}

/**
 * Label anchor per category: centroid of the part of the zone inside the somatochart outline
 * (grid sampling in the metric plane; cached per rule precedence).
 */
const ANCHORS = new Map();
export function zoneAnchors() {
  const key = getClassificationRule().precedence;
  if (ANCHORS.has(key)) return ANCHORS.get(key);
  const Vm = V.map(([X, Y]) => [X * SQRT3, Y]), R = Math.hypot(Vm[1][0] - Vm[0][0], Vm[1][1] - Vm[0][1]);
  const acc = new Map();
  for (let u = -10.4; u <= 10.4; u += 0.12) for (let v = -8.8; v <= 12; v += 0.12) {
    if (Vm.some(([a, b]) => Math.hypot(u - a, v - b) > R)) continue;
    const k = classifyXY(u / SQRT3, v), A = acc.get(k) ?? [0, 0, 0];
    A[0] += u; A[1] += v; A[2]++; acc.set(k, A);
  }
  const out = new Map([...acc].map(([k, [su, sv, n]]) => [k, { X: su / n / SQRT3, Y: sv / n }]));
  ANCHORS.set(key, out);
  return out;
}

/** Panels to draw: [{title, n, counts:Map(key→n)}]. */
export function zonePanels(tab, panel = 'total') {
  const mk = (title, j) => ({ title, n: j == null ? tab.N : tab.colTotals[j], group: j == null ? null : tab.groups[j],
    counts: new Map(tab.categories.map((k, i) => [k, j == null ? tab.rowTotals[i] : tab.counts[i][j]])) });
  if (panel === 'groups') return tab.groups.map((g, j) => mk(g, j));
  const j = tab.groups.indexOf(panel);
  return j >= 0 ? [mk(panel, j)] : [mk(null, null)];
}

/**
 * @param {object} tab categoryTable() result
 * @param {object} o { panel:'total'|'groups'|group, labels:'pct_n'|'pct'|'n'|'none', showEmpty, points:records|null,
 *   grey, t, num:(v,d)=>string, pctDec=0, widthCm=8.5, fontPt=8, axisLabels, totalLabel, title }
 * @returns {{svg:string, widthPt:number, heightPt:number, max:number}}
 */
let SEQ = 0;
export function zoneMapSVG(tab, o = {}) {
  const id = `zm${++SEQ}_`; // unique ids: several maps can share one HTML page
  const widthCm = o.widthCm ?? 8.5, W = widthCm / 2.54 * 72, fp = o.fontPt ?? 8;
  const t = o.t ?? (k => k), num = o.num ?? ((v, d) => v.toFixed(d)), pd = o.pctDec ?? 0, grey = !!o.grey;
  const panels = zonePanels(tab, o.panel ?? 'total');
  const k = panels.length, cols = k === 1 ? 1 : k <= 6 ? 2 : 3, rows = Math.ceil(k / cols);
  const gapX = fp * 1.2, pw = (W - gapX * (cols - 1)) / cols;
  const mode = o.axisMode ?? 'full';
  const texts = axisTexts(mode, o.axisLabels ?? ['ENDOMORPHY', 'MESOMORPHY', 'ECTOMORPHY'], o.axisShort ?? ['ENDO', 'MESO', 'ECTO']);
  // font sizes scale with the panel, never below 4.5 pt
  const pf = Math.max(4.5, Math.min(fp, pw / 26)), zf = Math.max(4.2, Math.min(fp * 0.85, pw / 30));
  const umin = -6 * SQRT3, umax = 6 * SQRT3, vmin = -8.9, vmax = 12;
  const afs = pf * 0.85, gapL = pf * 0.4;
  const ext = axisExtent(mode, texts, afs, gapL);
  const padX = Math.max(pf * 0.6, ext.x + pf * 0.2), titleH = pf * 1.8;
  const s = (pw - 2 * padX) / (umax - umin);
  const padTop = Math.max(pf * 0.5, ext.top + pf * 0.2);
  const padBottom = Math.max(pf * 1.2, ext.below - s * (-6 - vmin));
  const ph = titleH + padTop + s * (vmax - vmin) + padBottom;
  const pct = (p, key) => p.n ? 100 * p.counts.get(key) / p.n : 0;
  const max = Math.max(1e-9, ...panels.flatMap(p => [...p.counts.keys()].map(key => pct(p, key))));
  const geo = zoneGeometry();
  const scaleH = pf * 4.2;
  const H = rows * ph + (rows - 1) * pf * 0.8 + scaleH;
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${f(widthCm)}cm" height="${f(H / 72 * 2.54)}cm" viewBox="0 0 ${f(W)} ${f(H)}" font-family="Arial, Helvetica, sans-serif" font-size="${f(pf)}" role="img">`];
  if (o.title) parts.push(`<title>${esc(o.title)}</title>`);
  parts.push(`<rect width="${f(W)}" height="${f(H)}" fill="#fff"/>`);
  panels.forEach((p, i) => {
    const x0 = (i % cols) * (pw + gapX), y0 = Math.floor(i / cols) * (ph + pf * 0.8);
    const ox = x0 + padX - s * umin, oy = y0 + titleH + padTop + s * vmax;
    const P = (X, Y) => [ox + s * X * SQRT3, oy - s * Y];
    const Pv = V.map(([X, Y]) => P(X, Y)), R = Math.hypot(Pv[1][0] - Pv[0][0], Pv[1][1] - Pv[0][1]);
    const outline = `M${f(Pv[0][0])} ${f(Pv[0][1])}` + [1, 2, 0].map(q => ` A${f(R)} ${f(R)} 0 0 1 ${f(Pv[q][0])} ${f(Pv[q][1])}`).join('') + 'Z';
    const title = p.title == null ? `${o.totalLabel ?? 'Total'} (n = ${p.n})` : `${p.title} (n = ${p.n})`;
    parts.push(`<text x="${f(x0 + pw / 2)}" y="${f(y0 + pf * 1.1)}" text-anchor="middle" font-weight="bold" font-size="${f(pf)}" fill="#000">${esc(title)}</text>`);
    parts.push(`<defs><clipPath id="${id}${i}"><path d="${outline}"/></clipPath></defs><g clip-path="url(#${id}${i})">`);
    // shaded zones, one group per category (hover title on screen)
    const byKey = new Map();
    for (const c of geo.cells) { if (!byKey.has(c.key)) byKey.set(c.key, []); byKey.get(c.key).push(c.poly); }
    for (const [key, polys] of byKey) {
      const v = pct(p, key), n = p.counts.get(key) ?? 0;
      const fill = n ? rampColor(v / max, grey) : '#ffffff';
      const d = polys.map(poly => poly.map((pt, q) => { const [x, y] = P(...pt); return `${q ? 'L' : 'M'}${f(x)} ${f(y)}`; }).join('') + 'Z').join('');
      parts.push(`<path d="${d}" fill="${fill}" data-zone="${key}"><title>${esc(t('cat_' + key))}: ${n} (${num(v, pd)} %)</title></path>`);
    }
    parts.push(`<path fill="none" stroke="#8a8a8a" stroke-width="0.45" d="${geo.edges.map(([a, b]) => { const A = P(...a), B = P(...b); return `M${f(A[0])} ${f(A[1])}L${f(B[0])} ${f(B[1])}`; }).join('')}"/>`);
    parts.push('</g>');
    parts.push(`<path d="${outline}" fill="none" stroke="#000" stroke-width="0.8"/>`);
    if (o.points) {
      const pts = p.group == null ? o.points : o.points.filter(r => r.group === p.group);
      parts.push(`<g fill="#000" fill-opacity="0.45">${pts.map(r => { const [x, y] = P(r.X, r.Y); return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(Math.max(0.6, pf * 0.13))}"/>`; }).join('')}</g>`);
    }
    // zone values
    const anchors = zoneAnchors();
    if ((o.labels ?? 'pct_n') !== 'none') for (const lb of geo.labels.map(l => ({ key: l.key, ...(anchors.get(l.key) ?? l) }))) {
      const n = p.counts.get(lb.key) ?? 0; if (!n && !o.showEmpty) continue;
      const v = pct(p, lb.key), [x, y] = P(lb.X, lb.Y);
      const dark = n && (v / max) ** 0.85 > 0.5;
      const col = dark ? '#fff' : '#000', halo = dark ? 'none' : '#fff';
      const ps = `${num(v, pd)} %`, ns = o.labels === 'n' ? String(n) : `(${n})`;
      const l1 = o.labels === 'n' ? ns : ps, l2 = o.labels === 'pct_n' ? ns : null;
      const a = `text-anchor="middle" font-size="${f(zf)}" fill="${col}" stroke="${halo}" stroke-width="${halo === 'none' ? 0 : 1.6}" paint-order="stroke"`;
      if (l2) parts.push(`<text x="${f(x)}" y="${f(y - zf * 0.15)}" ${a}>${esc(l1)}</text><text x="${f(x)}" y="${f(y + zf * 0.95)}" ${a}>${esc(l2)}</text>`);
      else parts.push(`<text x="${f(x)}" y="${f(y + zf * 0.35)}" ${a}>${esc(l1)}</text>`);
    }
    parts.push(axisSVG(mode, texts, Pv, afs, { gap: gapL }));
  });
  // colour scale (shared by all panels)
  const sy = H - scaleH + pf * 0.9, sw = Math.min(W * 0.6, pf * 22), sx = (W - sw) / 2, sh = pf * 0.9;
  parts.push(`<defs><linearGradient id="${id}ramp">${[0, 0.25, 0.5, 0.75, 1].map(u => `<stop offset="${u}" stop-color="${rampColor(u, grey)}"/>`).join('')}</linearGradient></defs>`);
  parts.push(`<rect x="${f(sx - sh * 3)}" y="${f(sy)}" width="${f(sh)}" height="${f(sh)}" fill="#fff" stroke="#8a8a8a" stroke-width="0.4"/>`);
  parts.push(`<rect x="${f(sx)}" y="${f(sy)}" width="${f(sw)}" height="${f(sh)}" fill="url(#${id}ramp)" stroke="#8a8a8a" stroke-width="0.4"/>`);
  parts.push(`<g font-size="${f(pf * 0.8)}" fill="#000"><text x="${f(sx - sh * 2.5)}" y="${f(sy + sh + pf * 1.05)}" text-anchor="middle">0</text>`
    + `<text x="${f(sx + sw)}" y="${f(sy + sh + pf * 1.05)}" text-anchor="middle">${esc(num(max, pd))} %</text>`
    + `<text x="${f(sx + sw / 2)}" y="${f(sy + sh + pf * 1.05)}" text-anchor="middle">${esc(o.scaleLabel ?? '% of group')}</text></g>`);
  parts.push('</svg>');
  return { svg: parts.join(''), widthPt: W, heightPt: H, max };
}

/** Points (X, Y) for the optional overlay, classified with the same rule as the table. */
export const zonePoints = records => records.map(r => ({ group: r.group, X: r.ecto - r.endo, Y: 2 * r.meso - r.endo - r.ecto, key: classify(r.endo, r.meso, r.ecto) }));
