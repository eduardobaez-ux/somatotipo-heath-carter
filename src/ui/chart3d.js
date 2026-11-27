// 3D somatotype space (Canvas, orthographic projection). Axes: endomorphy, mesomorphy, ectomorphy,
// all with the same scale per component unit and origin at 0-0-0 (Carter 2002, p. 11).
// SPDX-License-Identifier: MIT
import { drawSymbol, drawSymbolsBatched, drawMean } from './symbols.js';
import { drawTrack } from './tracks.js';

export const BATCH_THRESHOLD = 3000;
/** While dragging, at most this many individual points are drawn (every k-th point); full set on release. */
export const INTERACTIVE_MAX = 6000;

const DEFAULT_VIEW = { yaw: -0.75, pitch: 0.45, zoom: 1 };

export class Chart3D {
  constructor(canvas, { onPick } = {}) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.onPick = onPick;
    this.view = { ...DEFAULT_VIEW };
    this.data = { points: [], means: [] };
    this.opt = { showPoints: true, showMeans: true, grey: false };
    this.selected = null;
    let drag = null;
    canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: false }; this.dragging = true; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
      this.view.yaw += dx * 0.01; this.view.pitch = Math.max(-1.5, Math.min(1.5, this.view.pitch + dy * 0.01));
      drag.x = e.clientX; drag.y = e.clientY; this.request();
    });
    canvas.addEventListener('pointerup', e => { const wasDrag = drag?.moved; if (drag && !drag.moved) this.pick(e); drag = null; this.dragging = false; if (wasDrag) this.request(); });
    canvas.addEventListener('wheel', e => { e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12); }, { passive: false });
    canvas.addEventListener('keydown', e => {
      const k = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
      if (k) { e.preventDefault(); this.view.yaw += k[0]; this.view.pitch = Math.max(-1.5, Math.min(1.5, this.view.pitch + k[1])); this.request(); }
      if (e.key === '+' || e.key === '=') this.zoomBy(1.12);
      if (e.key === '-') this.zoomBy(1 / 1.12);
    });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }
  set(data, opt) { this.data = data; Object.assign(this.opt, opt); this.draw(); }
  zoomBy(f) { this.view.zoom = Math.max(0.3, Math.min(8, this.view.zoom * f)); this.request(); }
  reset() { this.view = { ...DEFAULT_VIEW }; this.request(); }
  request() { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.draw(); }); }

  extent() {
    let m = 8;
    for (const p of [...this.data.points, ...this.data.means, ...(this.data.tracks ?? []).flatMap(t => t.visits)]) m = Math.max(m, Math.ceil(p.endo), Math.ceil(p.meso), Math.ceil(p.ecto));
    return Math.min(m, 16);
  }

  /** world (endo, meso, ecto) → screen; world axes: endo→x, ecto→y(depth), meso→z(up). */
  projector(L) {
    const { yaw, pitch } = this.view, E = this.extent(), half = E / 2;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const s = L.s;
    return (en, me, ec) => {
      const x = en - half, y = ec - half, z = me - half;
      const x1 = x * cy - y * sy, y1 = x * sy + y * cy;       // yaw about vertical (z)
      const y2 = y1 * cp - z * sp, z2 = y1 * sp + z * cp;     // pitch about screen x
      return [L.cx + s * x1, L.cy - s * z2, y2];               // depth = y2 (larger = farther)
    };
  }

  draw() {
    if (!this.c.getClientRects().length || this.c.getBoundingClientRect().width < 20) return; // hidden
    const cs = getComputedStyle(this.c);
    const r = this.c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const w = Math.max(10, Math.round(r.width * dpr)), h = Math.max(10, Math.round(r.height * dpr));
    if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; }
    const col = k => cs.getPropertyValue(k).trim();
    this.paint(this.ctx, w, h, dpr, { ink: col('--ink') || '#222', muted: col('--muted') || '#777', line: col('--line') || '#ddd', surface: col('--surface') || '#fff' }, true);
  }

  /**
   * Render the current view (rotation, zoom) on any canvas. `scale` plays the role of devicePixelRatio
   * (line widths, fonts and markers scale with it). Used for on-screen drawing and for exports.
   */
  paint(ctx, w, h, dpr, { ink, muted, line, surface }, record = false) {
    const E = this.extent();
    const L = { w, h, dpr, cx: w / 2, cy: h / 2 + 10 * dpr, s: this.view.zoom * Math.min(w, h) / (E * 1.9) };
    const P = this.projector(L);
    if (record) { this.L = L; this.P = P; }
    ctx.save(); ctx.fillStyle = surface; ctx.fillRect(0, 0, w, h);
    // floor grid (meso = 0) and back walls
    ctx.lineWidth = 1 * dpr; ctx.strokeStyle = line; ctx.beginPath();
    for (let i = 0; i <= E; i++) {
      ctx.moveTo(...P(i, 0, 0).slice(0, 2)); ctx.lineTo(...P(i, 0, E).slice(0, 2));
      ctx.moveTo(...P(0, 0, i).slice(0, 2)); ctx.lineTo(...P(E, 0, i).slice(0, 2));
    }
    ctx.stroke();
    // axes with ticks
    const axes = [
      { to: [E, 0, 0], label: this.opt.axisLabels?.[0] ?? 'Endomorphy', tick: i => [i, 0, 0] },
      { to: [0, E, 0], label: this.opt.axisLabels?.[1] ?? 'Mesomorphy', tick: i => [0, i, 0] },
      { to: [0, 0, E], label: this.opt.axisLabels?.[2] ?? 'Ectomorphy', tick: i => [0, 0, i] },
    ];
    ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = 1.5 * dpr;
    ctx.font = `${10 * dpr}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const a of axes) {
      ctx.beginPath(); ctx.moveTo(...P(0, 0, 0).slice(0, 2)); ctx.lineTo(...P(...a.to).slice(0, 2)); ctx.stroke();
      for (let i = 1; i <= E; i++) {
        const [x, y] = P(...a.tick(i));
        ctx.fillStyle = muted; ctx.beginPath(); ctx.arc(x, y, 1.6 * dpr, 0, Math.PI * 2); ctx.fill();
        if (i % 2 === 0 || E <= 9) ctx.fillText(String(i), x + 9 * dpr, y + 9 * dpr);
      }
      const [lx, ly] = P(...a.to.map(v => v * 1.1));
      ctx.fillStyle = ink; ctx.font = `600 ${12 * dpr}px system-ui, sans-serif`; ctx.fillText(a.label, lx, ly);
      ctx.font = `${10 * dpr}px system-ui, sans-serif`;
    }
    // points, painter's algorithm (far → near)
    const items = [];
    if (this.opt.showPoints) {
      const pts = this.data.points, k = this.dragging && pts.length > INTERACTIVE_MAX ? Math.ceil(pts.length / INTERACTIVE_MAX) : 1;
      for (let i = 0; i < pts.length; i += k) items.push([pts[i], false]);
    }
    if (this.opt.showMeans) for (const m of this.data.means) items.push([m, true]);
    const proj = items.map(([p, isMean]) => { const q = P(p.endo, p.meso, p.ecto); return { p, isMean, x: q[0], y: q[1], d: q[2] }; });
    proj.sort((a, b) => b.d - a.d);
    if (record) this.proj = proj;
    if (proj.length > BATCH_THRESHOLD) {
      // Large samples: sprites drawn in depth order; means on top.
      drawSymbolsBatched(ctx, proj.filter(it => !it.isMean).map(it => ({ x: it.x, y: it.y, style: it.p.style })), { scale: dpr, grey: this.opt.grey });
    }
    for (const it of proj) {
      if (!it.isMean && proj.length > BATCH_THRESHOLD) continue;
      if (it.isMean) {
        drawMean(ctx, it.x, it.y, it.p.style, { mode: this.opt.meanMode, ink, scale: dpr, grey: this.opt.grey });
      } else drawSymbol(ctx, it.x, it.y, it.p.style, { scale: dpr, grey: this.opt.grey });
    }
    for (const tr of this.data.tracks ?? []) {
      drawTrack(ctx, tr.visits.map(v => { const q = P(v.endo, v.meso, v.ecto); return { x: q[0], y: q[1], visit: v.visit }; }), tr.style,
        { dpr, ink, surface, startLabel: this.opt.startLabel ?? 'start', endLabel: this.opt.endLabel ?? 'end', grey: this.opt.grey });
    }
    if (this.selected) {
      const [x, y] = P(this.selected.endo, this.selected.meso, this.selected.ecto);
      ctx.strokeStyle = ink; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.arc(x, y, (this.selected.style?.size ?? 7) * dpr, 0, Math.PI * 2); ctx.stroke();
      // drop line to floor helps read depth
      ctx.setLineDash([3 * dpr, 3 * dpr]); ctx.lineWidth = 1 * dpr; ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(...P(this.selected.endo, 0, this.selected.ecto).slice(0, 2)); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }

  /** Export the current framing at w × h pixels on a white background, with an optional legend strip. */
  renderExport(w, h, scale, { legend = [], meanMode, grey = false, fontScale = 1 } = {}) {
    const c = (typeof OffscreenCanvas !== 'undefined') ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = c.getContext('2d');
    const legH = legend.length ? Math.round((legend.length * 18 + 10) * scale) : 0;
    const keepSel = this.selected; this.selected = null;
    this.paint(ctx, w, h - legH, scale, { ink: '#000', muted: '#444', line: '#d0d0d0', surface: '#ffffff' });
    this.selected = keepSel;
    if (legH) {
      ctx.fillStyle = '#fff'; ctx.fillRect(0, h - legH, w, legH);
      ctx.font = `${11 * scale * fontScale}px Arial, Helvetica, sans-serif`; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000';
      legend.forEach((g, i) => {
        const y = h - legH + (5 + 9 + i * 18) * scale, x0 = 14 * scale;
        drawSymbol(ctx, x0, y, g.style, { scale, grey });
        drawMean(ctx, x0 + 22 * scale, y, g.style, { mode: meanMode, ink: '#000', scale: scale * 0.8, grey });
        ctx.fillStyle = '#000'; ctx.fillText(g.label ?? `${g.group} (n = ${g.n})`, x0 + 40 * scale, y);
      });
    }
    return c;
  }

  pick(e) {
    if (!this.proj) return;
    const r = this.c.getBoundingClientRect(), d = this.L.dpr;
    const mx = (e.clientX - r.left) * d, my = (e.clientY - r.top) * d;
    let best = null, bd = (10 * d) ** 2;
    for (let i = this.proj.length - 1; i >= 0; i--) { // nearest-to-viewer first
      const it = this.proj[i]; const dd = (it.x - mx) ** 2 + (it.y - my) ** 2;
      if (dd < bd) { bd = dd; best = it.p; }
    }
    this.selected = best; this.draw(); this.onPick?.(best);
  }
}
