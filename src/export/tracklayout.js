// Geometry of a longitudinal trajectory, shared by the Canvas chart (Seguimiento) and the SVG
// figure (Layout), so both show exactly the same picture. Pure functions; units are whatever the
// caller uses (device pixels or points). SPDX-License-Identifier: MIT
//
// Reading aids:
//  - visits are joined in chronological order; segments stop at the marker edges;
//  - a small arrow head sits in the middle of each segment (between markers), only when the
//    segment is long enough to show it;
//  - start = hollow circle with a thick outline; end = filled circle with an outer ring;
//    intermediate visits = small filled circles (readable in greyscale);
//  - optional colour progression (light → dark) reinforces the order;
//  - visit numbers (the original visit numbers, kept after filtering) go inside each circle when
//    they fit; visits whose markers overlap keep their coordinates and share one external label
//    with a leader line.

const hex = h => { const n = parseInt(String(h).replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const toHex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
const lum = h => { const [r, g, b] = hex(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

/**
 * @param {{x:number,y:number,visit:number}[]} pts chronological screen points
 * @param {object} o { r, color, ink='#111', surface='#fff', progression=false, numbers=false, font, arrow }
 * @returns {{segments:object[], arrows:object[], markers:object[], labels:object[], clusters:number[][]}}
 */
export function trackLayout(pts, o) {
  const n = pts.length, r = o.r, ink = o.ink ?? '#111', surface = o.surface ?? '#fff', font = o.font ?? r * 1.1, A = o.arrow ?? r * 1.1;
  const colorAt = i => !o.progression || n < 2 ? o.color : i === n - 1 ? mix(o.color, ink, 0.25) : mix(mix(o.color, surface, 0.62), mix(o.color, ink, 0.25), i / (n - 1));
  const big = r * 1.38;
  const radius = i => (i === 0 || i === n - 1) && n > 1 ? big : r;
  const segments = [], arrows = [];
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
    const ra = radius(i - 1) + r * 0.25, rb = radius(i) + r * 0.25;
    if (L <= ra + rb) continue;                                      // markers touch: nothing visible to draw
    const ux = dx / L, uy = dy / L, col = colorAt(i);
    const x1 = a.x + ux * ra, y1 = a.y + uy * ra, x2 = b.x - ux * rb, y2 = b.y - uy * rb;
    segments.push({ x1, y1, x2, y2, color: col, from: i - 1, to: i });
    if (L - ra - rb > A * 2.6) arrows.push({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, ang: Math.atan2(dy, dx), size: A, color: col });
  }
  const markers = pts.map((p, i) => {
    const kind = n === 1 ? 'end' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'mid';
    const col = colorAt(i);
    if (kind === 'start') return { x: p.x, y: p.y, r: big, kind, fill: surface, stroke: col, width: r * 0.42, text: ink, visit: p.visit, i };
    if (kind === 'end') return { x: p.x, y: p.y, r: big, kind, fill: col, stroke: ink, width: r * 0.22, ring: big + r * 0.42, text: lum(col) > 0.45 ? '#111' : '#fff', visit: p.visit, i };
    return { x: p.x, y: p.y, r, kind, fill: col, stroke: surface, width: r * 0.18, text: lum(col) > 0.45 ? '#111' : '#fff', visit: p.visit, i };
  });
  // clusters of overlapping markers (single linkage)
  const parent = pts.map((_, i) => i), find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++)
    if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) < (markers[i].r + markers[j].r) * 0.92) parent[find(j)] = find(i);
  const groups = new Map(); pts.forEach((_, i) => { const k = find(i); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); });
  const clusters = [...groups.values()];
  const labels = [];
  if (o.numbers) {
    const cx = pts.reduce((s, p) => s + p.x, 0) / (n || 1), cy = pts.reduce((s, p) => s + p.y, 0) / (n || 1);
    for (const c of clusters) {
      const text = c.map(i => String(pts[i].visit)).join(', ');
      if (c.length === 1) {
        const m = markers[c[0]], fits = String(pts[c[0]].visit).length * font * 0.6 <= m.r * 1.7 && font <= m.r * 1.55;
        if (fits) { labels.push({ x: m.x, y: m.y, text, inside: true, color: m.text, size: font }); continue; }
      }
      // external label: to the side of the cluster away from the trajectory centre (horizontal leader line)
      const gx = c.reduce((s, i) => s + pts[i].x, 0) / c.length, gy = c.reduce((s, i) => s + pts[i].y, 0) / c.length;
      const side = gx >= cx ? 1 : -1;
      const edge = Math.max(...c.map(i => Math.abs(pts[i].x - gx) + (markers[i].ring ?? markers[i].r)));
      const lx = gx + side * (edge + font * 2.2);
      labels.push({ x: lx, y: gy, text, inside: false, color: ink, size: font, anchor: side > 0 ? 'start' : 'end',
        leader: [gx + side * (edge + 1), gy, lx - side * font * 0.35, gy], visits: c.map(i => pts[i].visit) });
    }
  }
  return { segments, arrows, markers, labels, clusters };
}

/** Arrow head polygon (3 points) for an arrow primitive. */
export function arrowHead(a) {
  const L = a.size, c = Math.cos(a.ang), s = Math.sin(a.ang);
  const tip = [a.x + c * L * 0.6, a.y + s * L * 0.6];
  const back = [a.x - c * L * 0.5, a.y - s * L * 0.5];
  return [tip, [back[0] - s * L * 0.48, back[1] + c * L * 0.48], [back[0] + s * L * 0.48, back[1] - c * L * 0.48]];
}

/** SVG markup of a trajectory layout (units: the caller's). */
export function trackSVG(T, { lineWidth = 1.2 } = {}) {
  const f = v => +v.toFixed(2), out = [];
  for (const s of T.segments) out.push(`<path d="M${f(s.x1)} ${f(s.y1)}L${f(s.x2)} ${f(s.y2)}" stroke="${s.color}" stroke-width="${f(lineWidth)}" stroke-linecap="round" fill="none"/>`);
  for (const a of T.arrows) out.push(`<polygon points="${arrowHead(a).map(p => p.map(f).join(',')).join(' ')}" fill="${a.color}"/>`);
  for (const m of T.markers) {
    if (m.ring) out.push(`<circle cx="${f(m.x)}" cy="${f(m.y)}" r="${f(m.ring)}" fill="none" stroke="${m.stroke}" stroke-width="${f(m.width)}"/>`);
    out.push(`<circle cx="${f(m.x)}" cy="${f(m.y)}" r="${f(m.r)}" fill="${m.fill}" stroke="${m.kind === 'end' ? m.fill : m.stroke}" stroke-width="${f(m.width)}"/>`);
  }
  for (const l of T.labels) {
    if (l.leader) out.push(`<path d="M${f(l.leader[0])} ${f(l.leader[1])}L${f(l.leader[2])} ${f(l.leader[3])}" stroke="#444" stroke-width="${f(lineWidth * 0.7)}"/>`);
    out.push(l.inside
      ? `<text x="${f(l.x)}" y="${f(l.y)}" text-anchor="middle" dominant-baseline="central" font-size="${f(l.size)}" font-weight="bold" fill="${l.color}">${l.text}</text>`
      : `<text x="${f(l.x)}" y="${f(l.y)}" text-anchor="${l.anchor}" dominant-baseline="central" font-size="${f(l.size)}" fill="${l.color}" stroke="#fff" stroke-width="${f(l.size * 0.28)}" paint-order="stroke">${l.text}</text>`);
  }
  return out.join('');
}
