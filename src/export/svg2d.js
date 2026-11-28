// Publication SVG of the 2D somatochart. Pure string generation (no DOM), same geometry and styles
// as the on-screen Canvas chart. Units: typographic points, so font sizes are exact at the final
// print width. SPDX-License-Identifier: MIT
import { SQRT3 } from '../core/geometry.js';
import { zoneGeometry } from '../core/zones.js';
import { svgSymbol, meanLayers, toGrey } from '../ui/symbols.js';
import { placeLabels } from './figstats.js';
import { axisTexts, axisExtent, axisSVG } from './axislabels.js';
import { trackLayout, trackSVG } from './tracklayout.js';

const V = [[-6, -6], [0, 12], [6, -6]];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = n => +n.toFixed(2);
const PX2PT = 0.75;

/**
 * @param {{points:object[], means:object[], circles?:object[]}} data
 * @param {object} o { widthCm=8.5, t, axisLabels, axisShort, axisMode:'full'|'short'|'icons'|'icons_short'|'none',
 *   showPoints, showMeans, showZones, showLabels, showCircles, circleOpacity, interOpacity, meanMode, grey,
 *   legend:[{group,n,style,label?}], fontPt=8, title?, stats?: formatChartStats() result (mean labels on the chart),
 *   fitTracks (zoom on data.tracks with an orientation inset), trackNumbers, trackProgression, trackNote:string[] }
 * @returns {{svg:string, widthPt:number, heightPt:number}}
 */
let SEQ = 0;
export function somatochartSVG(data, o = {}) {
  const id = `sc${++SEQ}_`;
  const widthCm = o.widthCm ?? 8.5, W = widthCm / 2.54 * 72, fp = o.fontPt ?? 8;
  const grey = !!o.grey, col = c => grey ? toGrey(c) : c;
  // bounds in metric plane (same rules as the Canvas chart)
  let umin = -6 * SQRT3, umax = 6 * SQRT3, vmin = -8.5, vmax = 13;
  for (const c of (o.showCircles ? data.circles ?? [] : [])) { umin = Math.min(umin, c.center.u - c.radius); umax = Math.max(umax, c.center.u + c.radius); vmin = Math.min(vmin, c.center.v - c.radius); vmax = Math.max(vmax, c.center.v + c.radius); }
  const tv = (data.tracks ?? []).flatMap(t => t.visits);
  const fit = !!(o.fitTracks && tv.length);   // zoom on the trajectory (same rule as the Canvas chart)
  for (const p of [...(o.showPoints !== false ? data.points : []), ...(o.showMeans !== false ? data.means : []), ...tv]) { umin = Math.min(umin, p.X * SQRT3 - 1); umax = Math.max(umax, p.X * SQRT3 + 1); vmin = Math.min(vmin, p.Y - 1); vmax = Math.max(vmax, p.Y + 1); }
  if (fit) {
    const us = tv.map(v => v.X * SQRT3), vs = tv.map(v => v.Y);
    const cu = (Math.min(...us) + Math.max(...us)) / 2, cv = (Math.min(...vs) + Math.max(...vs)) / 2;
    const half = Math.max(1.5, (Math.max(...us) - Math.min(...us)) / 2 + 0.8, (Math.max(...vs) - Math.min(...vs)) / 2 + 0.8);
    umin = cu - half; umax = cu + half; vmin = cv - half; vmax = cv + half;
  }
  // Vertex labels (words, abbreviations or silhouettes) sit outside the outline; margins hold them.
  const mode = fit ? 'none' : o.axisMode ?? 'full';
  const texts = axisTexts(mode, o.axisLabels ?? ['ENDOMORPHY', 'MESOMORPHY', 'ECTOMORPHY'], o.axisShort ?? ['ENDO', 'MESO', 'ECTO']);
  const afs = fp * 0.95, gapL = fp * 0.5, ext = axisExtent(mode, texts, afs, gapL);
  const padX = fit ? fp * 0.6 : Math.max(fp * 1.5, ext.x + fp * 0.3);
  const s = (W - 2 * padX) / (umax - umin);
  const padTop = fit ? fp * 0.6 : Math.max(fp * 0.6, ext.top + fp * 0.2 - s * (vmax - 12));
  const padBottom = fit ? fp * 0.6 : Math.max(fp * 1.2, ext.below - s * (-6 - vmin));
  const chartH = padTop + s * (vmax - vmin) + padBottom;
  const stats = o.stats ?? null;
  const legend = o.legend ?? [];
  const legRow = fp * 1.7, legH = legend.length ? legend.length * legRow + fp * 0.8 : 0;
  const notes = o.trackNote ?? [], noteRow = fp * 1.35, noteH = notes.length ? notes.length * noteRow + fp * 0.5 : 0;
  const H = chartH + legH + noteH;
  const ox = padX - s * umin, oy = padTop + s * vmax;
  const P = (X, Y) => [ox + s * X * SQRT3, oy - s * Y];
  const ink = '#000', muted = '#555', line = '#999';
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${f(widthCm)}cm" height="${f(H / 72 * 2.54)}cm" viewBox="0 0 ${f(W)} ${f(H)}" font-family="Arial, Helvetica, sans-serif" font-size="${fp}">`);
  if (o.title) parts.push(`<title>${esc(o.title)}</title>`);
  parts.push(`<rect width="${f(W)}" height="${f(H)}" fill="#fff"/>`);
  // outline (Reuleaux triangle) and clip
  const Pv = V.map(([X, Y]) => P(X, Y)), R = Math.hypot(Pv[1][0] - Pv[0][0], Pv[1][1] - Pv[0][1]);
  const outline = `M${f(Pv[0][0])} ${f(Pv[0][1])}` + [1, 2, 0].map(i => ` A${f(R)} ${f(R)} 0 0 1 ${f(Pv[i][0])} ${f(Pv[i][1])}`).join('') + 'Z';
  parts.push(`<defs><clipPath id="${id}outline"><path d="${outline}"/></clipPath>`);
  const C = o.showCircles ? data.circles ?? [] : [];
  C.forEach((c, i) => { const [x, y] = P(c.center.u / SQRT3, c.center.v); parts.push(`<clipPath id="${id}circ${i}"><circle cx="${f(x)}" cy="${f(y)}" r="${f(c.radius * s)}"/></clipPath>`); });
  const plotBox = [padX, padTop, W - 2 * padX, s * (vmax - vmin)];
  if (fit) parts.push(`<clipPath id="${id}plot"><rect x="${f(plotBox[0])}" y="${f(plotBox[1])}" width="${f(plotBox[2])}" height="${f(plotBox[3])}"/></clipPath>`);
  parts.push('</defs>');
  if (fit) parts.push(`<rect x="${f(plotBox[0])}" y="${f(plotBox[1])}" width="${f(plotBox[2])}" height="${f(plotBox[3])}" fill="none" stroke="${line}" stroke-width="0.5"/><g clip-path="url(#${id}plot)">`);
  parts.push(`<g clip-path="url(#${id}outline)" stroke="${line}" stroke-width="0.6" stroke-dasharray="2 2" fill="none">`);
  for (const [X, Y] of V) { const [a, b] = P(0, 0), [c, d] = P(X, Y), [e, g] = P(-X, -Y); parts.push(`<path d="M${f(e)} ${f(g)}L${f(c)} ${f(d)}"/>`); }
  parts.push('</g>');
  if (o.showZones) {
    parts.push(`<path clip-path="url(#${id}outline)" fill="none" stroke="${muted}" stroke-width="0.5" d="${zoneGeometry().edges.map(([p, q]) => { const a = P(...p), b = P(...q); return `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`; }).join('')}"/>`);
  }
  parts.push(`<path d="${outline}" fill="none" stroke="${ink}" stroke-width="0.9"/>`);
  if (o.showZones && o.showLabels && o.t) for (const lb of zoneGeometry().labels) {
    const [x, y] = P(lb.X, lb.Y);
    parts.push(`<text x="${f(x)}" y="${f(y)}" font-size="${f(fp * 0.75)}" fill="${muted}" text-anchor="middle" dominant-baseline="middle" stroke="#fff" stroke-width="2" paint-order="stroke">${esc(o.t('cat_' + lb.key))}</text>`);
  }
  parts.push(axisSVG(mode, texts, Pv, afs, { gap: gapL, ink }));
  // circles and pairwise intersections
  C.forEach(c => { const [x, y] = P(c.center.u / SQRT3, c.center.v);
    parts.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(c.radius * s)}" fill="${col(c.style.fill)}" fill-opacity="${o.circleOpacity ?? 0.12}" stroke="${col(c.style.stroke)}" stroke-width="0.9" stroke-dasharray="4 2"/>`); });
  for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
    const [x, y] = P(C[j].center.u / SQRT3, C[j].center.v);
    parts.push(`<circle clip-path="url(#${id}circ${i})" cx="${f(x)}" cy="${f(y)}" r="${f(C[j].radius * s)}" fill="${ink}" fill-opacity="${o.interOpacity ?? 0.35}"/>`);
  }
  const sc = PX2PT;
  if (o.showPoints !== false) for (const p of data.points) { const [x, y] = P(p.X, p.Y); parts.push(svgSymbol(x, y, p.style, { scale: sc, grey })); }
  if (o.showMeans !== false) for (const m of data.means) { const [x, y] = P(m.X, m.Y); for (const l of meanLayers(m.style, o.meanMode, ink)) parts.push(svgSymbol(x, y, l, { scale: sc, grey: grey && !l.noGrey })); }
  // mean labels (mean somatotype next to each group mean)
  {
    const ML = (stats?.meanLabels ?? []).map(ml => ({ ml, m: data.means.find(q => q.group === ml.group) })).filter(q => q.m);
    const lfs = fp * 0.8;
    const items = ML.map(({ ml, m }) => { const [x, y] = P(ml.X, ml.Y); return { x, y, r: (m.style.size * 1.9 * sc) / 2 + 2 }; });
    const pos = placeLabels(items, { h: lfs * 1.3, w: Math.max(0, ...ML.map(q => q.ml.text.length * lfs * 0.55)), gap: fp * 0.5 });
    pos.forEach((p, i) => {
      if (p.leader) parts.push(`<path d="M${f(items[i].x)} ${f(items[i].y)}L${f(p.lx - 1.5)} ${f(p.ly)}" stroke="${muted}" stroke-width="0.4" fill="none"/>`);
      parts.push(`<text x="${f(p.lx)}" y="${f(p.ly)}" dominant-baseline="middle" font-size="${f(lfs)}" fill="${ink}" stroke="#fff" stroke-width="2" paint-order="stroke">${esc(ML[i].ml.text)}</text>`);
    });
  }
  // trajectories (same geometry as the Canvas chart in Seguimiento)
  for (const tr of data.tracks ?? []) {
    const numbers = !!o.trackNumbers, r = fp * (numbers ? 0.62 : 0.42);
    const L = trackLayout(tr.visits.map(v => { const [x, y] = P(v.X, v.Y); return { x, y, visit: v.visit }; }),
      { r, font: fp * 0.72, arrow: fp * 0.62, color: grey ? toGrey(tr.style.stroke) : tr.style.stroke, ink, surface: '#fff', progression: !!o.trackProgression, numbers });
    parts.push(trackSVG(L, { lineWidth: fp * 0.13 }));
  }
  if (fit) {
    parts.push('</g>');
    // inset: whole somatochart with the zoomed area, so the reader keeps the orientation
    const iw = Math.min(plotBox[2] * 0.26, fp * 7), k = iw / (12 * SQRT3), ix = plotBox[0] + plotBox[2] - iw - fp * 0.5, iy = plotBox[1] + fp * 0.5;
    const Q = (u, v) => [ix + (u + 6 * SQRT3) * k, iy + (12 - v) * k];
    const Qv = V.map(([X, Y]) => Q(X * SQRT3, Y)), Ri = Math.hypot(Qv[1][0] - Qv[0][0], Qv[1][1] - Qv[0][1]);
    parts.push(`<rect x="${f(ix - 1)}" y="${f(iy - 1)}" width="${f(iw + 2)}" height="${f(20.8 * k + 2)}" fill="#fff" fill-opacity="0.85"/>`);
    parts.push(`<path d="M${f(Qv[0][0])} ${f(Qv[0][1])}` + [1, 2, 0].map(i => ` A${f(Ri)} ${f(Ri)} 0 0 1 ${f(Qv[i][0])} ${f(Qv[i][1])}`).join('') + `Z" fill="none" stroke="${muted}" stroke-width="0.5"/>`);
    const [a1, b1] = Q(umin, vmax), [a2, b2] = Q(umax, vmin);
    parts.push(`<rect x="${f(a1)}" y="${f(b1)}" width="${f(Math.max(1, a2 - a1))}" height="${f(Math.max(1, b2 - b1))}" fill="${ink}" fill-opacity="0.15" stroke="${ink}" stroke-width="0.5"/>`);
  }
  notes.forEach((n, i) => parts.push(`<text x="${f(padX)}" y="${f(chartH + legH + fp * 0.3 + (i + 0.75) * noteRow)}" font-size="${f(fp * 0.85)}" fill="${ink}">${esc(n)}</text>`));
  // legend
  legend.forEach((g, i) => {
    const y = chartH + fp * 0.6 + i * legRow + legRow / 2, x0 = padX * 0.6;
    parts.push(svgSymbol(x0, y, g.style, { scale: sc, grey }));
    for (const l of meanLayers(g.style, o.meanMode, ink)) parts.push(svgSymbol(x0 + fp * 2.2, y, l, { scale: sc * 0.8, grey: grey && !l.noGrey }));
    parts.push(`<text x="${f(x0 + fp * 4)}" y="${f(y)}" dominant-baseline="middle" fill="${ink}">${esc(g.label ?? `${g.group} (n = ${g.n})`)}</text>`);
  });
  parts.push('</svg>');
  return { svg: parts.join(''), widthPt: W, heightPt: H };
}
