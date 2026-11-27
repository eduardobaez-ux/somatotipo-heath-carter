// Marker symbols shared by 2D, 3D, legends and exports (Canvas and SVG back-ends).
// SPDX-License-Identifier: MIT

export const SHAPES = ['circle', 'triangle', 'square', 'diamond', 'plus', 'cross'];
export const CLOSED = new Set(['circle', 'triangle', 'square', 'diamond']);

// Okabe–Ito palette (colour-vision-deficiency safe), yellow omitted for contrast on white.
export const PALETTE = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#000000', '#7F7F7F'];

export function defaultStyle(i) {
  const c = PALETTE[i % PALETTE.length];
  return { shape: SHAPES[i % 4], filled: true, fill: c, stroke: c, size: 7, lineWidth: 1.25 };
}

/** Polygon vertices (unit size = half-width) for closed polygonal shapes. */
function poly(shape) {
  if (shape === 'triangle') return [[0, -1.15], [1, 0.58], [-1, 0.58]];
  if (shape === 'square') return [[-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]];
  if (shape === 'diamond') return [[0, -1.15], [1.0, 0], [0, 1.15], [-1.0, 0]];
  return null;
}

/** Draw one marker. `s` = style {shape, filled, fill, stroke, size, lineWidth}; size = diameter in px. */
export function drawSymbol(ctx, x, y, s, { scale = 1, grey = false } = {}) {
  const r = (s.size * scale) / 2;
  const fill = grey ? toGrey(s.fill) : s.fill, stroke = grey ? toGrey(s.stroke) : s.stroke;
  ctx.lineWidth = s.lineWidth * scale;
  ctx.strokeStyle = stroke;
  ctx.beginPath();
  if (s.shape === 'circle') ctx.arc(x, y, r, 0, Math.PI * 2);
  else if (s.shape === 'plus') { ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); }
  else if (s.shape === 'cross') { const k = r * 0.85; ctx.moveTo(x - k, y - k); ctx.lineTo(x + k, y + k); ctx.moveTo(x + k, y - k); ctx.lineTo(x - k, y + k); }
  else { const p = poly(s.shape); ctx.moveTo(x + p[0][0] * r, y + p[0][1] * r); for (const [a, b] of p.slice(1)) ctx.lineTo(x + a * r, y + b * r); ctx.closePath(); }
  if (CLOSED.has(s.shape) && s.filled) { ctx.fillStyle = fill; ctx.fill(); }
  ctx.stroke();
}

/** Append one marker to the current path (no begin/fill/stroke) — used for batched drawing. */
export function pathSymbol(ctx, x, y, s, scale = 1) {
  const r = (s.size * scale) / 2;
  if (s.shape === 'circle') { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }
  else if (s.shape === 'plus') { ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); }
  else if (s.shape === 'cross') { const k = r * 0.85; ctx.moveTo(x - k, y - k); ctx.lineTo(x + k, y + k); ctx.moveTo(x + k, y - k); ctx.lineTo(x - k, y + k); }
  else { const p = poly(s.shape); ctx.moveTo(x + p[0][0] * r, y + p[0][1] * r); for (const [a, b] of p.slice(1)) ctx.lineTo(x + a * r, y + b * r); ctx.closePath(); }
}

const SPRITES = new Map();
function sprite(s, scale, grey) {
  const key = JSON.stringify([s.shape, s.filled, s.fill, s.stroke, s.size, s.lineWidth, scale, grey]);
  let sp = SPRITES.get(key);
  if (!sp) {
    const half = Math.ceil((s.size * scale) / 2 * 1.25 + s.lineWidth * scale + 1);
    const c = (typeof OffscreenCanvas !== 'undefined') ? new OffscreenCanvas(2 * half, 2 * half) : Object.assign(document.createElement('canvas'), { width: 2 * half, height: 2 * half });
    drawSymbol(c.getContext('2d'), half, half, s, { scale, grey });
    sp = { c, half }; SPRITES.set(key, sp);
    if (SPRITES.size > 256) SPRITES.delete(SPRITES.keys().next().value);
  }
  return sp;
}

/** Draw many markers fast with pre-rendered sprites (pixel-identical to drawSymbol; order preserved). */
export function drawSymbolsBatched(ctx, items, { scale = 1, grey = false } = {}) {
  for (const it of items) {
    const sp = sprite(it.style, scale, grey);
    ctx.drawImage(sp.c, it.x - sp.half, it.y - sp.half);
  }
}

/** SVG markup for one marker (same geometry as drawSymbol). */
export function svgSymbol(x, y, s, { scale = 1, grey = false } = {}) {
  const r = (s.size * scale) / 2, lw = s.lineWidth * scale;
  const fill = CLOSED.has(s.shape) && s.filled ? (grey ? toGrey(s.fill) : s.fill) : 'none';
  const stroke = grey ? toGrey(s.stroke) : s.stroke;
  const f = n => +n.toFixed(2);
  const common = `fill="${fill}" stroke="${stroke}" stroke-width="${f(lw)}"`;
  if (s.shape === 'circle') return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" ${common}/>`;
  if (s.shape === 'plus') return `<path d="M${f(x - r)} ${f(y)}H${f(x + r)}M${f(x)} ${f(y - r)}V${f(y + r)}" ${common}/>`;
  if (s.shape === 'cross') { const k = r * 0.85; return `<path d="M${f(x - k)} ${f(y - k)}L${f(x + k)} ${f(y + k)}M${f(x + k)} ${f(y - k)}L${f(x - k)} ${f(y + k)}" ${common}/>`; }
  const p = poly(s.shape).map(([a, b]) => `${f(x + a * r)},${f(y + b * r)}`).join(' ');
  return `<polygon points="${p}" ${common}/>`;
}

/** Luminance-preserving greyscale (Rec. 709). */
export function toGrey(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
  const y = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b).toString(16).padStart(2, '0');
  return `#${y}${y}${y}`;
}

/**
 * Marker layers for a group mean. mode: 'size_ring' (default) | 'size' | 'ring'.
 * Returned layers are drawn in order; the ring uses `ink`.
 */
export function meanLayers(style, mode = 'size_ring', ink = '#222') {
  const big = mode !== 'ring';
  const main = big ? { ...style, size: style.size * 1.9, lineWidth: style.lineWidth * 1.6 } : { ...style };
  const layers = [];
  if (mode !== 'size') layers.push({ ...main, shape: 'circle', filled: false, size: main.size + 8, stroke: ink, lineWidth: 1, noGrey: true });
  layers.push(main);
  return layers;
}
export function drawMean(ctx, x, y, style, { mode, ink, scale = 1, grey = false } = {}) {
  for (const l of meanLayers(style, mode, ink)) drawSymbol(ctx, x, y, l, { scale, grey: grey && !l.noGrey });
}
