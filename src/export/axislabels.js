// Vertex labels of the somatochart: full words, abbreviations, body silhouettes, silhouette +
// abbreviation, or none. Shared by the SVG figures and the Canvas chart. Positions: mesomorphy
// above its vertex; endomorphy and ectomorphy beyond their vertices along the axis prolongation,
// always outside the outline. SPDX-License-Identifier: MIT
export const AXIS_MODES = ['full', 'short', 'icons', 'icons_short', 'none'];
const COS30 = Math.sqrt(3) / 2;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = n => +n.toFixed(2);

// Simple, original body silhouettes in a 100-unit-tall box (x −50…50, y 0 = top of the head).
// Each entry is a list of closed sub-paths, drawn as separate fills.
const HEAD = r => `M${-r} ${r + 1}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
export const ICONS = {
  endo: [HEAD(10), 'M-22 46a22 21 0 1 0 44 0a22 21 0 1 0-44 0Z', 'M-15 27L-25 35L-27 56L-21 56L-18 39Z', 'M15 27L25 35L27 56L21 56L18 39Z',
    'M-13 62L-2 62L-3 99L-12 99Z', 'M2 62L13 62L12 99L3 99Z'],
  meso: [HEAD(9), 'M-21 22L21 22L11 59L-11 59Z', 'M-21 22L-28 26L-30 55L-23 55L-21 33Z', 'M21 22L28 26L30 55L23 55L21 33Z',
    'M-11 58L-1 58L-3 99L-11 99Z', 'M1 58L11 58L11 99L3 99Z'],
  ecto: [HEAD(8), 'M-7 20L7 20L6 58L-6 58Z', 'M-7 21L-11 21L-13 55L-10 55Z', 'M7 21L11 21L13 55L10 55Z',
    'M-6 57L-1 57L-2 99L-6 99Z', 'M1 57L6 57L6 99L2 99Z'],
};

/** Texts for a mode (full words or abbreviations); null when the mode draws no text. */
export function axisTexts(mode, full, short) {
  if (mode === 'full') return full;
  if (mode === 'short' || mode === 'icons_short') return short;
  return null;
}

/**
 * Room needed outside the outline (output units).
 * @returns {{x:number, below:number, top:number, iconH:number}} x: beyond the endo/ecto vertices
 *   sideways; below: under those vertices; top: above the mesomorphy vertex
 */
export function axisExtent(mode, texts, fs, gap = fs * 0.5) {
  const iconH = fs * 3.4, tl = texts ? Math.max(...texts.map(s => s.length)) * fs * 0.68 : 0;
  if (mode === 'full' || mode === 'short') return { x: tl * COS30 + gap * COS30 + fs * 0.3, below: (tl + gap) * 0.5 + fs * 0.6, top: gap + fs * 1.1, iconH };
  if (mode === 'icons' || mode === 'icons_short') {
    const d = gap + iconH * 0.5, lab = mode === 'icons_short' ? fs * 1.2 : 0;
    const halfW = Math.max(iconH * 0.32, mode === 'icons_short' ? tl / 2 : 0);
    return { x: d * COS30 + halfW + fs * 0.2, below: d * 0.5 + iconH * 0.5 + lab + fs * 0.2, top: gap + iconH + lab, iconH };
  }
  return { x: fs * 0.3, below: fs * 0.3, top: fs * 0.3, iconH };
}

/** Centre of each silhouette (endo, meso, ecto) for vertices Pv in output coordinates (y down). */
function iconCentres(Pv, ext, gap) {
  const d = gap + ext.iconH * 0.5;
  return [[Pv[0][0] - d * COS30, Pv[0][1] + d * 0.5], [Pv[1][0], Pv[1][1] - gap - ext.iconH / 2], [Pv[2][0] + d * COS30, Pv[2][1] + d * 0.5]];
}

/** SVG markup for the three vertex labels. Pv: endo, meso, ecto vertices (points, y down). */
export function axisSVG(mode, texts, Pv, fs, { gap = fs * 0.5, ink = '#000' } = {}) {
  if (mode === 'none') return '';
  const out = [];
  if (mode === 'full' || mode === 'short') {
    out.push(`<g font-weight="bold" font-size="${f(fs)}" fill="${ink}">`);
    out.push(`<text x="${f(Pv[1][0])}" y="${f(Pv[1][1] - gap)}" text-anchor="middle">${esc(texts[1])}</text>`);
    for (const [p, side, s] of [[Pv[0], -1, texts[0]], [Pv[2], 1, texts[2]]]) {
      const lx = p[0] + side * gap * COS30, ly = p[1] + gap * 0.5;
      out.push(`<text x="${f(lx)}" y="${f(ly)}" text-anchor="${side < 0 ? 'end' : 'start'}" dominant-baseline="middle" transform="rotate(${side * 30} ${f(lx)} ${f(ly)})">${esc(s)}</text>`);
    }
    out.push('</g>');
    return out.join('');
  }
  const ext = axisExtent(mode, texts, fs, gap), k = ext.iconH / 100;
  const C = iconCentres(Pv, ext, gap);
  ['endo', 'meso', 'ecto'].forEach((key, i) => {
    const [cx, cy] = C[i];
    out.push(`<g transform="translate(${f(cx)} ${f(cy - ext.iconH / 2)}) scale(${f(k)})" fill="${ink}" data-axis="${key}">${ICONS[key].map(d => `<path d="${d}"/>`).join('')}</g>`);
    if (mode === 'icons_short') {
      const y = i === 1 ? cy - ext.iconH / 2 - fs * 0.35 : cy + ext.iconH / 2 + fs * 0.95;
      out.push(`<text x="${f(cx)}" y="${f(y)}" text-anchor="middle" font-weight="bold" font-size="${f(fs * 0.85)}" fill="${ink}">${esc(texts[i])}</text>`);
    }
  });
  return out.join('');
}

/** Same labels on a Canvas (Pv in device pixels; fs = font size in device pixels). */
export function drawAxisCanvas(ctx, mode, texts, Pv, fs, ink) {
  if (mode === 'none') return;
  const gap = fs * 0.6;
  ctx.save(); ctx.fillStyle = ink;
  if (mode === 'full' || mode === 'short') {
    ctx.font = `600 ${fs}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(texts[1], Pv[1][0], Pv[1][1] - gap * 0.7);
    ctx.textBaseline = 'middle';
    for (const [p, side, s] of [[Pv[0], -1, texts[0]], [Pv[2], 1, texts[2]]]) {
      ctx.save(); ctx.translate(p[0] + side * gap * COS30, p[1] + gap / 2); ctx.rotate(side * Math.PI / 6);
      ctx.textAlign = side < 0 ? 'right' : 'left'; ctx.fillText(s, 0, 0); ctx.restore();
    }
    ctx.restore(); return;
  }
  const ext = axisExtent(mode, texts, fs, gap), k = ext.iconH / 100, C = iconCentres(Pv, ext, gap);
  ['endo', 'meso', 'ecto'].forEach((key, i) => {
    const [cx, cy] = C[i];
    ctx.save(); ctx.translate(cx, cy - ext.iconH / 2); ctx.scale(k, k);
    for (const d of ICONS[key]) ctx.fill(new Path2D(d));
    ctx.restore();
    if (mode === 'icons_short') {
      ctx.font = `600 ${fs * 0.85}px system-ui, sans-serif`; ctx.textAlign = 'center';
      ctx.textBaseline = i === 1 ? 'bottom' : 'top';
      ctx.fillText(texts[i], cx, i === 1 ? cy - ext.iconH / 2 - fs * 0.2 : cy + ext.iconH / 2 + fs * 0.2);
    }
  });
  ctx.restore();
}
