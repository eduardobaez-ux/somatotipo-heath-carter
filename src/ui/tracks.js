// Drawing of athlete trajectories (visits joined in chronological order) on a 2D canvas, used by
// the 2D somatochart and by the projected 3D view. Geometry comes from export/tracklayout.js, the
// same module used by the SVG figure. SPDX-License-Identifier: MIT
import { toGrey } from './symbols.js';
import { trackLayout, arrowHead } from '../export/tracklayout.js';

/** Marker radius and font (device px) for a given pixel ratio; larger when numbers go inside. */
export const trackSizes = (d, numbers) => ({ r: (numbers ? 8 : 5.5) * d, font: 10 * d, arrow: 7 * d, line: 1.8 * d });

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x:number,y:number,visit:number}[]} pts screen points in chronological order
 * @param {object} style group style (stroke colour)
 * @param {{dpr:number, ink:string, surface:string, grey?:boolean, numbers?:boolean, progression?:boolean}} o
 * @returns {object} the layout (for hit testing)
 */
export function drawTrack(ctx, pts, style, o) {
  if (!pts.length) return null;
  const d = o.dpr, S = trackSizes(d, o.numbers);
  const color = o.grey ? toGrey(style.stroke) : style.stroke;
  const T = trackLayout(pts, { r: S.r, font: S.font, arrow: S.arrow, color, ink: o.ink, surface: o.surface, progression: o.progression, numbers: o.numbers });
  ctx.save();
  ctx.lineCap = 'round';
  for (const s of T.segments) { ctx.strokeStyle = s.color; ctx.lineWidth = S.line; ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke(); }
  for (const a of T.arrows) { const P = arrowHead(a); ctx.fillStyle = a.color; ctx.beginPath(); ctx.moveTo(...P[0]); ctx.lineTo(...P[1]); ctx.lineTo(...P[2]); ctx.closePath(); ctx.fill(); }
  for (const m of T.markers) {
    if (m.ring) { ctx.beginPath(); ctx.arc(m.x, m.y, m.ring, 0, Math.PI * 2); ctx.lineWidth = m.width; ctx.strokeStyle = m.stroke; ctx.stroke(); }
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fillStyle = m.fill; ctx.fill();
    if (m.kind !== 'end') { ctx.lineWidth = m.width; ctx.strokeStyle = m.stroke; ctx.stroke(); }
  }
  for (const l of T.labels) {
    if (l.leader) { ctx.strokeStyle = '#444'; ctx.lineWidth = 1.1 * d; ctx.beginPath(); ctx.moveTo(l.leader[0], l.leader[1]); ctx.lineTo(l.leader[2], l.leader[3]); ctx.stroke(); }
    ctx.font = `${l.inside ? 700 : 600} ${l.size}px system-ui, sans-serif`; ctx.textBaseline = 'middle';
    ctx.textAlign = l.inside ? 'center' : l.anchor === 'start' ? 'left' : l.anchor === 'end' ? 'right' : 'center';
    if (!l.inside) { ctx.lineJoin = 'round'; ctx.lineWidth = 3 * d; ctx.strokeStyle = o.surface; ctx.strokeText(l.text, l.x, l.y); }
    ctx.fillStyle = l.color; ctx.fillText(l.text, l.x, l.y + (l.inside ? 0.5 * d : 0));
  }
  ctx.restore();
  return T;
}
