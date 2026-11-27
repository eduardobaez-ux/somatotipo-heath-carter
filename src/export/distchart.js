// Clean category-distribution somatochart: outline, the three axes (solid to the vertices, dashed
// prolongations beyond the outline) and the percentage (n) of each category written outside the
// outline in the direction of its zone; central in the middle. Typographic points.
// SPDX-License-Identifier: MIT
import { SQRT3 } from '../core/geometry.js';
import { zoneAnchors, rampColor } from './zonemap.js';
import { zoneGeometry } from '../core/zones.js';
import { svgSymbol } from '../ui/symbols.js';

const V = [[-6, -6], [0, 12], [6, -6]];
const Vm = V.map(([X, Y]) => [X * SQRT3, Y]);
const R = Math.hypot(Vm[1][0] - Vm[0][0], Vm[1][1] - Vm[0][1]);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = n => +n.toFixed(2);
const inside = (u, v) => Vm.every(([a, b]) => Math.hypot(u - a, v - b) <= R + 1e-9);
/** Distance from the centre (0, 0) to the outline along angle th (metric plane). */
export function outlineRadius(th) {
  let lo = 0, hi = 25;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; inside(m * Math.cos(th), m * Math.sin(th)) ? lo = m : hi = m; }
  return lo;
}

/**
 * @param {{title:string|null, n:number, counts:Map<string,number>}} panel from zonePanels()
 * @param {object} o { widthCm=8.5, fontPt=8, num:(v,d)=>string, pctDec=0, showEmpty=false, legend:{style,label}|null,
 *   grey, axisLabels:string[]|null, shade=false, max (shared shading scale), title }
 * @returns {{svg:string, widthPt:number, heightPt:number}}
 */
let SEQ = 0;
export function distributionSVG(panel, o = {}) {
  const widthCm = o.widthCm ?? 8.5, W = widthCm / 2.54 * 72, fp = o.fontPt ?? 8;
  const num = o.num ?? ((v, d) => v.toFixed(d)), pd = o.pctDec ?? 0;
  const lf = fp * 0.9;
  const sample = `${num(100, pd)} % (${Math.max(panel.n, 10)})`;
  const tw = sample.length * lf * 0.52;               // widest label (estimate)
  const padX = tw + lf * 1.6, padTop = lf * 2.4 + (o.axisLabels ? fp : 0), padBottom = lf * 2.6;
  const s = (W - 2 * padX) / (2 * 6 * SQRT3);
  const vTop = 12, vBot = -8.79;
  const legH = o.legend ? fp * 2.2 : 0;
  const H = padTop + s * (vTop - vBot) + padBottom + legH;
  const ox = W / 2, oy = padTop + s * vTop;
  const P = (u, v) => [ox + s * u, oy - s * v];       // metric plane → points
  const Pv = Vm.map(([u, v]) => P(u, v));
  const outline = `M${f(Pv[0][0])} ${f(Pv[0][1])}` + [1, 2, 0].map(i => ` A${f(R * s)} ${f(R * s)} 0 0 1 ${f(Pv[i][0])} ${f(Pv[i][1])}`).join('') + 'Z';
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${f(widthCm)}cm" height="${f(H / 72 * 2.54)}cm" viewBox="0 0 ${f(W)} ${f(H)}" font-family="Arial, Helvetica, sans-serif" font-size="${f(lf)}">`];
  if (o.title) parts.push(`<title>${esc(o.title)}</title>`);
  parts.push(`<rect width="${f(W)}" height="${f(H)}" fill="#fff"/>`);
  const pct = k => panel.n ? 100 * (panel.counts.get(k) ?? 0) / panel.n : 0;
  if (o.shade) { // optional light shading of the zones (same ramp as the category map)
    const max = o.max ?? Math.max(1e-9, ...[...panel.counts.keys()].map(pct));
    const by = new Map();
    for (const c of zoneGeometry().cells) { if (!by.has(c.key)) by.set(c.key, []); by.get(c.key).push(c.poly); }
    const id = `dc${++SEQ}`;
    parts.push(`<defs><clipPath id="${id}"><path d="${outline}"/></clipPath></defs><g clip-path="url(#${id})">`);
    for (const [k, polys] of by) if (panel.counts.get(k)) parts.push(`<path fill="${rampColor(pct(k) / max, o.grey)}" d="${polys.map(p => p.map(([X, Y], i) => { const [x, y] = P(X * SQRT3, Y); return `${i ? 'L' : 'M'}${f(x)} ${f(y)}`; }).join('') + 'Z').join('')}"/>`);
    parts.push('</g>');
  }
  // axes: solid from the centre to each vertex, dashed prolongation beyond the outline
  const [cx, cy] = P(0, 0);
  for (const [u, v] of Vm) {
    const [x, y] = P(u, v); parts.push(`<path d="M${f(cx)} ${f(cy)}L${f(x)} ${f(y)}" stroke="#000" stroke-width="0.8"/>`);
    const th = Math.atan2(-v, -u), r = outlineRadius(th) + (lf * 0.9) / s; // short prolongation; the label sits beyond it
    const [x2, y2] = P(r * Math.cos(th), r * Math.sin(th));
    parts.push(`<path d="M${f(cx)} ${f(cy)}L${f(x2)} ${f(y2)}" stroke="#000" stroke-width="0.8" stroke-dasharray="2.5 2"/>`);
  }
  parts.push(`<path d="${outline}" fill="none" stroke="#000" stroke-width="1"/>`);
  // labels
  for (const [k, a] of zoneAnchors()) {
    const n = panel.counts.get(k) ?? 0;
    if (!n && !o.showEmpty && k !== 'central') continue;
    const txt = `${num(pct(k), pd)} % (${n})`;
    if (k === 'central') { parts.push(`<text x="${f(cx)}" y="${f(cy)}" text-anchor="middle" dominant-baseline="middle" stroke="#fff" stroke-width="2.4" paint-order="stroke">${esc(txt)}</text>`); continue; }
    const th = Math.atan2(a.Y, a.X * SQRT3), r = outlineRadius(th) + lf * 1.3 / s;
    const [x, y] = P(r * Math.cos(th), r * Math.sin(th));
    const c = Math.cos(th), sn = Math.sin(th);
    const anchor = c > 0.25 ? 'start' : c < -0.25 ? 'end' : 'middle';
    const dy = sn > 0.25 ? -lf * 0.2 : sn < -0.25 ? lf * 0.85 : lf * 0.35;
    parts.push(`<text x="${f(x)}" y="${f(y + dy)}" text-anchor="${anchor}">${esc(txt)}</text>`);
  }
  if (o.axisLabels) parts.push(`<text x="${f(Pv[1][0])}" y="${f(Pv[1][1] - lf * 1.6)}" text-anchor="middle" font-weight="bold" font-size="${f(fp * 0.85)}">${esc(o.axisLabels[1])}</text>`);
  if (o.legend) {
    const y = H - legH / 2, label = o.legend.label;
    const lw = label.length * fp * 0.55, x0 = W / 2 - (lw + fp * 2.4) / 2;
    if (o.legend.style) parts.push(svgSymbol(x0 + fp * 0.5, y, { ...o.legend.style, size: Math.max(o.legend.style.size, 9) }, { scale: 0.75 * 1.3, grey: o.grey }));
    parts.push(`<text x="${f(x0 + fp * 2.2)}" y="${f(y)}" dominant-baseline="middle" font-weight="bold" font-size="${f(fp)}">${esc(label)}</text>`);
  }
  parts.push('</svg>');
  return { svg: parts.join(''), widthPt: W, heightPt: H };
}
