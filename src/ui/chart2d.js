// 2D somatochart (Canvas). Drawn in the metric plane u = √3·X, v = Y so that one X unit spans √3 Y
// units, as on the standard Heath–Carter somatochart; SDD distances and dispersion circles are then
// Euclidean on screen.
// SPDX-License-Identifier: MIT
import { SQRT3 } from '../core/geometry.js';
import { zoneGeometry } from '../core/zones.js';
import { classify, classifyXY } from '../core/classify.js';
import { drawSymbol, drawSymbolsBatched, drawMean, toGrey } from './symbols.js';
import { drawTrack } from './tracks.js';
import { placeLabels } from '../export/figstats.js';
import { axisTexts, axisExtent, drawAxisCanvas } from '../export/axislabels.js';

// Outline: Reuleaux triangle through 7-1-1 (−6, −6), 1-7-1 (0, 12) and 1-1-7 (6, −6).
const V = [[-6, -6], [0, 12], [6, -6]];

export class Chart2D {
  constructor(canvas, { onPick, onZone } = {}) {
    this.onZone = onZone; this.zone = null;
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.onPick = onPick;
    this.data = { points: [], means: [] };
    this.opt = { showPoints: true, showMeans: true, showZones: false, showLabels: false, grey: false };
    this.selected = null;
    canvas.addEventListener('click', e => this.pick(e));
    canvas.addEventListener('mousemove', e => { canvas.style.cursor = this.hit(e) ? 'pointer' : 'default'; });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  set(data, opt) { this.data = data; Object.assign(this.opt, opt); this.draw(); }

  /** Map somatochart (X, Y) → canvas px. */
  layout() {
    const r = this.c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const w = Math.max(10, Math.round(r.width * dpr)), h = Math.max(10, Math.round(r.height * dpr));
    if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; }
    let umin = -6 * SQRT3, umax = 6 * SQRT3, vmin = -8.5, vmax = 13;
    const tv = (this.data.tracks ?? []).flatMap(t => t.visits);
    if (this.opt.fitTracks && tv.length) { // zoom to the trajectory (min. span 3 Y units, margin 0.6)
      const us = tv.map(v => v.X * SQRT3), vs = tv.map(v => v.Y);
      const cu = (Math.min(...us) + Math.max(...us)) / 2, cv = (Math.min(...vs) + Math.max(...vs)) / 2;
      const half = Math.max(1.5, (Math.max(...us) - Math.min(...us)) / 2 + 0.6, (Math.max(...vs) - Math.min(...vs)) / 2 + 0.6);
      umin = cu - half; umax = cu + half; vmin = cv - half; vmax = cv + half;
    }
    if (!(this.opt.fitTracks && tv.length)) for (const c of (this.opt.showCircles ? this.data.circles ?? [] : [])) {
      umin = Math.min(umin, c.center.u - c.radius); umax = Math.max(umax, c.center.u + c.radius);
      vmin = Math.min(vmin, c.center.v - c.radius); vmax = Math.max(vmax, c.center.v + c.radius);
    }
    if (!(this.opt.fitTracks && tv.length)) for (const p of [...this.data.points, ...this.data.means, ...tv]) {
      umin = Math.min(umin, p.X * SQRT3 - 1); umax = Math.max(umax, p.X * SQRT3 + 1);
      vmin = Math.min(vmin, p.Y - 1); vmax = Math.max(vmax, p.Y + 1);
    }
    // room for vertex labels; endo/ecto labels run diagonally outward along their axes
    let padX = 44 * dpr, padTop = 28 * dpr, padBottom = 28 * dpr;
    if (!(this.opt.fitTracks && tv.length)) {
      const mode = this.opt.axisMode ?? 'full', fs = 12 * dpr;
      const texts = axisTexts(mode, this.opt.axisLabels || ['ENDOMORPHY', 'MESOMORPHY', 'ECTOMORPHY'], this.opt.axisShort || ['ENDO', 'MESO', 'ECTO']);
      this.ctx.font = `600 ${fs}px system-ui, sans-serif`;
      const ext = axisExtent(mode, texts, fs, fs * 0.6);
      padX = Math.max(20 * dpr, ext.x + 6 * dpr); padBottom = Math.max(20 * dpr, ext.below + 6 * dpr); padTop = Math.max(16 * dpr, ext.top);
    }
    const s = Math.max(1e-3, Math.min((w - 2 * padX) / (umax - umin), (h - padTop - padBottom) / (vmax - vmin)));
    const ox = padX + ((w - 2 * padX) - s * (umax - umin)) / 2 - s * umin;
    const oy = padTop + ((h - padTop - padBottom) - s * (vmax - vmin)) / 2 + s * vmax;
    return { w, h, dpr, s, toPx: (X, Y) => [ox + s * X * SQRT3, oy - s * Y], fromPx: (x, y) => [(x - ox) / (s * SQRT3), (oy - y) / s] };
  }

  outlinePath(ctx, L) {
    // Reuleaux arcs: each side is an arc centred on the opposite vertex, radius = side length.
    const P = V.map(([X, Y]) => L.toPx(X, Y));
    const R = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]);
    ctx.beginPath();
    ctx.moveTo(...P[0]);
    for (let i = 0; i < 3; i++) {
      const a = P[i], b = P[(i + 1) % 3], c = P[(i + 2) % 3];
      ctx.arc(c[0], c[1], R, Math.atan2(a[1] - c[1], a[0] - c[0]), Math.atan2(b[1] - c[1], b[0] - c[0]), false);
    }
    ctx.closePath();
  }

  draw() {
    if (!this.c.getClientRects().length || this.c.getBoundingClientRect().width < 20) return; // hidden: nothing to draw
    const ctx = this.ctx, L = this.layout(), cs = getComputedStyle(this.c);
    const ink = cs.getPropertyValue('--ink').trim() || '#222', muted = cs.getPropertyValue('--muted').trim() || '#777';
    const line = cs.getPropertyValue('--line').trim() || '#ccc';
    const surface = cs.getPropertyValue('--surface').trim() || '#fff';
    this.L = L;
    ctx.save();
    ctx.fillStyle = surface; ctx.fillRect(0, 0, L.w, L.h);
    // outline and axes
    ctx.lineWidth = 1.2 * L.dpr; ctx.strokeStyle = muted;
    this.outlinePath(ctx, L); ctx.stroke();
    ctx.save(); this.outlinePath(ctx, L); ctx.clip();
    ctx.lineWidth = 1 * L.dpr; ctx.strokeStyle = line;
    ctx.setLineDash([4 * L.dpr, 4 * L.dpr]);
    for (const [X, Y] of V) { ctx.beginPath(); ctx.moveTo(...L.toPx(0, 0)); ctx.lineTo(...L.toPx(X, Y)); ctx.stroke(); }
    // extend axes beyond centre (opposite rays) as in the classic chart
    for (const [X, Y] of V) { ctx.beginPath(); ctx.moveTo(...L.toPx(0, 0)); ctx.lineTo(...L.toPx(-X, -Y)); ctx.stroke(); }
    ctx.setLineDash([]);
    if (this.zone) {
      ctx.fillStyle = cs.getPropertyValue('--accent').trim() || '#1f6f5c'; ctx.globalAlpha = 0.16; ctx.beginPath();
      for (const c of zoneGeometry().cells) if (c.key === this.zone) { c.poly.forEach(([X, Y], i) => { const [x, y] = L.toPx(X, Y); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); }
      ctx.fill(); ctx.globalAlpha = 1;
    }
    if (this.opt.showZones) {
      ctx.strokeStyle = muted; ctx.lineWidth = 0.8 * L.dpr; ctx.beginPath();
      for (const [p, q] of zoneGeometry().edges) { ctx.moveTo(...L.toPx(...p)); ctx.lineTo(...L.toPx(...q)); }
      ctx.stroke();
    }
    ctx.restore();
    if (this.opt.showZones && this.opt.showLabels && this.opt.t) {
      ctx.font = `${10 * L.dpr}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.lineWidth = 3 * L.dpr; ctx.strokeStyle = surface; ctx.fillStyle = muted;
      for (const lb of zoneGeometry().labels) { const [x, y] = L.toPx(lb.X, lb.Y); const s = this.opt.t('cat_' + lb.key); ctx.strokeText(s, x, y); ctx.fillText(s, x, y); }
    }
    // vertex labels (words, abbreviations or silhouettes), outside the outline
    {
      const mode = this.opt.axisMode ?? 'full';
      const texts = axisTexts(mode, this.opt.axisLabels || ['ENDOMORPHY', 'MESOMORPHY', 'ECTOMORPHY'], this.opt.axisShort || ['ENDO', 'MESO', 'ECTO']);
      drawAxisCanvas(ctx, mode, texts, V.map(([X, Y]) => L.toPx(X, Y)), 12 * L.dpr, ink);
    }
    // dispersion circles (metric plane: 1 SDD unit = L.s px in every direction)
    if (this.opt.showCircles && this.data.circles?.length) {
      const C = this.data.circles, px = c => L.toPx(c.center.u / SQRT3, c.center.v);
      const col = c => this.opt.grey ? toGrey(c.style.stroke) : c.style.stroke;
      for (const c of C) {
        const [x, y] = px(c);
        ctx.beginPath(); ctx.arc(x, y, c.radius * L.s, 0, Math.PI * 2);
        ctx.globalAlpha = this.opt.circleOpacity ?? 0.12; ctx.fillStyle = this.opt.grey ? toGrey(c.style.fill) : c.style.fill; ctx.fill();
        ctx.globalAlpha = 1; ctx.lineWidth = 1.5 * L.dpr; ctx.strokeStyle = col(c); ctx.setLineDash([6 * L.dpr, 3 * L.dpr]); ctx.stroke(); ctx.setLineDash([]);
      }
      for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
        const [xa, ya] = px(C[i]), [xb, yb] = px(C[j]);
        ctx.save(); ctx.beginPath(); ctx.arc(xa, ya, C[i].radius * L.s, 0, Math.PI * 2); ctx.clip();
        ctx.beginPath(); ctx.arc(xb, yb, C[j].radius * L.s, 0, Math.PI * 2);
        ctx.globalAlpha = this.opt.interOpacity ?? 0.35; ctx.fillStyle = this.opt.interColor || ink; ctx.fill();
        ctx.restore();
      }
    }
    // points
    const scale = L.dpr;
    if (this.opt.showPoints && this.zone) {
      const inZ = p => classify(p.endo, p.meso, p.ecto) === this.zone;
      ctx.globalAlpha = 0.18;
      for (const p of this.data.points) if (!inZ(p)) { const [x, y] = L.toPx(p.X, p.Y); drawSymbol(ctx, x, y, p.style, { scale, grey: this.opt.grey }); }
      ctx.globalAlpha = 1;
      for (const p of this.data.points) if (inZ(p)) { const [x, y] = L.toPx(p.X, p.Y); drawSymbol(ctx, x, y, p.style, { scale, grey: this.opt.grey }); }
    } else if (this.opt.showPoints) {
      if (this.data.points.length > 3000) drawSymbolsBatched(ctx, this.data.points.map(p => { const [x, y] = L.toPx(p.X, p.Y); return { x, y, style: p.style }; }), { scale, grey: this.opt.grey });
      else for (const p of this.data.points) { const [x, y] = L.toPx(p.X, p.Y); drawSymbol(ctx, x, y, p.style, { scale, grey: this.opt.grey }); }
    }
    if (this.opt.showMeans) for (const m of this.data.means) {
      const [x, y] = L.toPx(m.X, m.Y);
      drawMean(ctx, x, y, m.style, { mode: this.opt.meanMode, ink, scale, grey: this.opt.grey });
    }
    if (this.opt.showMeans && this.opt.meanLabels?.length) {
      const fs = 11 * L.dpr;
      ctx.font = `600 ${fs}px system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const ML = this.opt.meanLabels.map(ml => ({ ml, m: this.data.means.find(q => q.group === ml.group) })).filter(o => o.m);
      const items = ML.map(({ ml, m }) => { const [x, y] = L.toPx(ml.X, ml.Y); return { x, y, r: ((m.style?.size ?? 7) * 1.9 / 2 + 3) * L.dpr }; });
      const pos = placeLabels(items, { h: fs * 1.35, w: Math.max(...ML.map(o => ctx.measureText(o.ml.text).width)), gap: 6 * L.dpr });
      ctx.lineJoin = 'round'; ctx.strokeStyle = muted; ctx.lineWidth = 0.8 * L.dpr; ctx.beginPath();
      pos.forEach((p, i) => { if (p.leader) { ctx.moveTo(items[i].x, items[i].y); ctx.lineTo(p.lx - 2 * L.dpr, p.ly); } }); ctx.stroke();
      ctx.lineWidth = 3 * L.dpr; ctx.strokeStyle = surface; ctx.fillStyle = ink;
      pos.forEach((p, i) => { ctx.strokeText(ML[i].ml.text, p.lx, p.ly); ctx.fillText(ML[i].ml.text, p.lx, p.ly); });
    }
    for (const tr of this.data.tracks ?? []) {
      drawTrack(ctx, tr.visits.map(v => { const [x, y] = L.toPx(v.X, v.Y); return { x, y, visit: v.visit }; }), tr.style,
        { dpr: L.dpr, ink, surface, grey: this.opt.grey, numbers: !!this.opt.trackNumbers, progression: !!this.opt.trackProgression });
    }
    if (this.selected) {
      const [x, y] = L.toPx(this.selected.X, this.selected.Y);
      ctx.strokeStyle = ink; ctx.lineWidth = 2 * L.dpr; ctx.beginPath(); ctx.arc(x, y, (this.selected.style?.size ?? 7) * L.dpr, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  hit(e) {
    if (!this.L) return null;
    const r = this.c.getBoundingClientRect(), d = this.L.dpr;
    const mx = (e.clientX - r.left) * d, my = (e.clientY - r.top) * d;
    let best = null, bd = (10 * d) ** 2;
    const cand = [...(this.opt.showMeans ? this.data.means : []), ...(this.opt.showPoints ? this.data.points : []), ...(this.data.tracks ?? []).flatMap(t => t.visits.map(v => ({ ...v, isVisit: true, athlete_id: t.athlete_id, alias: t.alias })))];
    for (const p of cand) {
      const [x, y] = this.L.toPx(p.X, p.Y); const dd = (x - mx) ** 2 + (y - my) ** 2;
      if (dd < bd) { bd = dd; best = p; }
    }
    return best;
  }
  pick(e) {
    this.selected = this.hit(e);
    if (!this.selected && this.opt.showZones && this.L) {
      const r = this.c.getBoundingClientRect(), d = this.L.dpr;
      const [X, Y] = this.L.fromPx((e.clientX - r.left) * d, (e.clientY - r.top) * d);
      const k = classifyXY(X, Y);
      this.zone = this.zone === k ? null : k;
      this.draw(); this.onZone?.(this.zone); return;
    }
    this.draw(); this.onPick?.(this.selected);
  }
  setZone(k) { this.zone = k; this.draw(); }
}
