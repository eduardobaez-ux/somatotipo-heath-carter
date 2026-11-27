// Exact 2D boundaries of the 13 Heath–Carter categories on the somatochart.
// SPDX-License-Identifier: MIT
//
// Categories depend only on component differences, which X and Y determine completely:
//   ecto − endo = X,  meso − endo = (X + Y)/2,  meso − ecto = (Y − X)/2.
// The 0.5 and 1.0 thresholds therefore become straight lines in the (X, Y) plane:
//   X = ±0.5, ±1;  Y = −X ± 1, ±2;  Y = X ± 1, ±2.
// The plane (within a bounding box) is cut by these 12 lines into convex cells; each cell is
// classified at its centroid, and an edge is a boundary when the cells on both sides differ.
import { classifyXY, getClassificationRule } from './classify.js';

export const LABEL_AT = {
  central: [3, 3, 3], balanced_endomorph: [6.5, 2, 2], mesomorphic_endomorph: [6, 4.2, 1.5], mesomorph_endomorph: [5.5, 5.5, 1],
  endomorphic_mesomorph: [3.2, 6.5, 1], balanced_mesomorph: [1.5, 7, 1.5], ectomorphic_mesomorph: [1, 6.5, 3.2],
  mesomorph_ectomorph: [1, 5.5, 5.5], mesomorphic_ectomorph: [1.5, 4.2, 6], balanced_ectomorph: [2, 2, 6.5],
  endomorphic_ectomorph: [4.2, 1.5, 6], endomorph_ectomorph: [5, 1, 5], ectomorphic_endomorph: [6, 1.5, 4.2],
};
const LINES = []; // a·X + b·Y = c
for (const t of [0.5, 1]) for (const sg of [-1, 1]) {
  LINES.push([1, 0, sg * t]);          // X = ±t
  LINES.push([1, 1, sg * 2 * t]);      // X + Y = ±2t
  LINES.push([-1, 1, sg * 2 * t]);     // Y − X = ±2t
}

function splitPoly(poly, [a, b, c]) {
  const L = [], R = [];
  const side = p => a * p[0] + b * p[1] - c;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const sp = side(p), sq = side(q);
    if (sp <= 0) L.push(p);
    if (sp >= 0) R.push(p);
    if ((sp < 0 && sq > 0) || (sp > 0 && sq < 0)) {
      const t = sp / (sp - sq);
      const x = [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
      L.push(x); R.push(x);
    }
  }
  return [L, R].filter(P => P.length >= 3 && Math.abs(area(P)) > 1e-12);
}
function area(P) { let s = 0; for (let i = 0; i < P.length; i++) { const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length]; s += x1 * y2 - x2 * y1; } return s / 2; }
function centroid(P) {
  let cx = 0, cy = 0, A = 0;
  for (let i = 0; i < P.length; i++) { const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length]; const f = x1 * y2 - x2 * y1; A += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f; }
  A /= 2; return [cx / (6 * A), cy / (6 * A)];
}

/**
 * @param {{xmin,xmax,ymin,ymax}} box in somatochart units
 * @returns {{cells:{poly:number[][], key:string, area:number}[], edges:number[][][], labels:{key,X,Y}[]}}
 */
const CACHE = new Map();
/** Zone geometry for the current precedence rule (cached). */
export function zoneGeometry(box = { xmin: -9, xmax: 9, ymin: -11, ymax: 17 }) {
  const key = JSON.stringify([getClassificationRule().precedence, box]);
  if (!CACHE.has(key)) CACHE.set(key, buildZones(box));
  return CACHE.get(key);
}
function buildZones(box) {
  let cells = [[[box.xmin, box.ymin], [box.xmax, box.ymin], [box.xmax, box.ymax], [box.xmin, box.ymax]]];
  for (const ln of LINES) cells = cells.flatMap(P => splitPoly(P, ln));
  const out = cells.map(P => { const [X, Y] = centroid(P); return { poly: P, key: classifyXY(X, Y), area: Math.abs(area(P)), X, Y }; });
  const edges = [];
  const eps = 1e-6;
  for (const c of out) {
    const P = c.poly;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], q = P[(i + 1) % P.length];
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
      if (len < 1e-9) continue;
      const nx = -dy / len, ny = dx / len;
      const onBox = Math.abs(mx - box.xmin) < eps || Math.abs(mx - box.xmax) < eps || Math.abs(my - box.ymin) < eps || Math.abs(my - box.ymax) < eps;
      if (onBox) continue;
      const k1 = classifyXY(mx + nx * eps, my + ny * eps), k2 = classifyXY(mx - nx * eps, my - ny * eps);
      // keep each shared edge once: only from the cell that lies on the +normal side… (dedupe by key order)
      if (k1 !== k2 && k1 === c.key) edges.push([p, q]);
    }
  }
  // Label anchors: a canonical somatotype well inside each category (checked by classifyXY in tests).
  const labels = Object.entries(LABEL_AT).map(([key, [en, me, ec]]) => ({ key, X: ec - en, Y: 2 * me - en - ec }));
  return { cells: out, edges, labels };
}
