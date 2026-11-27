// Drawing of athlete trajectories (visits joined in chronological order) on a 2D canvas,
// used by the 2D somatochart and by the projected 3D view. SPDX-License-Identifier: MIT
import { drawSymbol, toGrey } from './symbols.js';

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x:number,y:number,visit:number}[]} pts screen points in chronological order
 * @param {object} style group style
 * @param {{dpr:number, ink:string, surface:string, startLabel:string, endLabel:string, grey?:boolean}} o
 */
export function drawTrack(ctx, pts, style, o) {
  if (!pts.length) return;
  const d = o.dpr, col = o.grey ? toGrey(style.stroke) : style.stroke;
  ctx.save();
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.8 * d; ctx.lineJoin = 'round';
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
  // arrow head at the middle of each segment
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, ang = Math.atan2(b.y - a.y, b.x - a.x), L = 7 * d;
    if (Math.hypot(b.x - a.x, b.y - a.y) < 3 * L) continue;
    ctx.beginPath(); ctx.moveTo(mx + L * Math.cos(ang), my + L * Math.sin(ang));
    ctx.lineTo(mx + L * Math.cos(ang + 2.6), my + L * Math.sin(ang + 2.6)); ctx.lineTo(mx + L * Math.cos(ang - 2.6), my + L * Math.sin(ang - 2.6));
    ctx.closePath(); ctx.fill();
  }
  pts.forEach((p, i) => {
    const first = i === 0, last = i === pts.length - 1;
    // start: hollow marker; end: solid marker; intermediate: small solid
    drawSymbol(ctx, p.x, p.y, { ...style, shape: style.shape, filled: !first, size: first || last ? style.size * 1.6 : style.size, lineWidth: 1.6 }, { scale: d, grey: o.grey });
    const lab = `V${p.visit}${first && pts.length > 1 ? ` · ${o.startLabel}` : ''}${last && pts.length > 1 ? ` · ${o.endLabel}` : ''}`;
    ctx.font = `${first || last ? 600 : 400} ${11 * d}px system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.lineWidth = 3 * d; ctx.strokeStyle = o.surface; ctx.strokeText(lab, p.x + 7 * d, p.y - 4 * d);
    ctx.fillStyle = o.ink; ctx.fillText(lab, p.x + 7 * d, p.y - 4 * d);
  });
  ctx.restore();
}
