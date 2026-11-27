// Composite (multi-panel) figure: panels laid out on a grid, lettered A, B, C…, with an optional
// shared legend below. Each panel is generated at its final cell width, so font sizes stay exact.
// SPDX-License-Identifier: MIT
import { svgSymbol } from '../ui/symbols.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = n => +n.toFixed(2);
export const CM2PT = 72 / 2.54;

/** Rows of the grid: each panel takes `span` columns (clamped to cols); a row wraps when full. */
export function gridPlan(spans, cols) {
  const rows = []; let row = [], used = 0;
  spans.forEach((sp, i) => {
    const s = Math.max(1, Math.min(cols, sp || 1));
    if (used + s > cols && row.length) { rows.push(row); row = []; used = 0; }
    row.push({ i, col: used, span: s }); used += s;
  });
  if (row.length) rows.push(row);
  return rows;
}
/** Width in cm of a panel spanning `span` of `cols` columns. */
export const panelWidthCm = (widthCm, cols, span, gapPt) => {
  const W = widthCm * CM2PT, cw = (W - gapPt * (cols - 1)) / cols;
  return (cw * span + gapPt * (span - 1)) / CM2PT;
};
export function letterText(i, style) {
  const L = String.fromCharCode(65 + i);
  return style === 'a' ? L.toLowerCase() : style === '(A)' ? `(${L})` : style === 'none' ? '' : L;
}

/**
 * @param {{svg:string, widthPt:number, heightPt:number}[]} panels already sized with panelWidthCm()
 * @param {object} o { widthCm, cols, spans, gapPt, letters:'A'|'a'|'(A)'|'none', fontPt=8, legend:[{style,label}]|null, grey, title }
 */
export function composeLayout(panels, o) {
  const fp = o.fontPt ?? 8, gap = o.gapPt ?? fp * 1.2, W = o.widthCm * CM2PT, cols = o.cols;
  const cw = (W - gap * (cols - 1)) / cols;
  const plan = gridPlan(o.spans ?? panels.map(() => 1), cols);
  const letterH = o.letters === 'none' ? 0 : fp * 0.4;
  const parts = [];
  let y = 0;
  for (const row of plan) {
    const rh = Math.max(...row.map(c => panels[c.i].heightPt)) + letterH;
    for (const c of row) {
      const p = panels[c.i], x = c.col * (cw + gap);
      const inner = p.svg.replace(/^<svg([^>]*?) width="[^"]*" height="[^"]*"/, `<svg$1 x="${f(x)}" y="${f(y + letterH)}" width="${f(p.widthPt)}" height="${f(p.heightPt)}"`);
      parts.push(inner);
      const lt = letterText(c.i, o.letters);
      if (lt) parts.push(`<text x="${f(x + fp * 0.1)}" y="${f(y + fp * 1.25)}" font-weight="bold" font-size="${f(fp * 1.4)}" fill="#000">${esc(lt)}</text>`);
    }
    y += rh + gap * 0.6;
  }
  // shared legend: symbols and labels flowing in lines
  const L = o.legend ?? [];
  if (L.length) {
    let x = 0, ly = y + fp * 0.6;
    const items = L.map(g => ({ ...g, w: fp * 1.8 + g.label.length * fp * 0.55 + fp * 1.4 }));
    for (const it of items) {
      if (x + it.w > W && x > 0) { x = 0; ly += fp * 1.8; }
      parts.push(svgSymbol(x + fp * 0.6, ly + fp * 0.6, it.style, { scale: 0.75, grey: o.grey }));
      parts.push(`<text x="${f(x + fp * 1.6)}" y="${f(ly + fp * 0.6)}" dominant-baseline="middle" font-size="${f(fp)}" fill="#000">${esc(it.label)}</text>`);
      x += it.w;
    }
    y = ly + fp * 1.6;
  }
  const H = Math.max(y, 1);
  const head = `<svg xmlns="http://www.w3.org/2000/svg" width="${f(o.widthCm)}cm" height="${f(H / CM2PT)}cm" viewBox="0 0 ${f(W)} ${f(H)}" font-family="Arial, Helvetica, sans-serif" font-size="${f(fp)}">`
    + (o.title ? `<title>${esc(o.title)}</title>` : '') + `<rect width="${f(W)}" height="${f(H)}" fill="#fff"/>`;
  return { svg: head + parts.join('') + '</svg>', widthPt: W, heightPt: H, plan };
}
