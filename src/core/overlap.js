// Dispersion circles and their overlap on the somatochart (after Irurtia Amigó et al., 2009).
// SPDX-License-Identifier: MIT
//
// One circle per group, centred on the projected mean somatotype (X̄, Ȳ) = toXY(mean endo, meso, ecto),
// with radius = SDM = mean SDD of the group's individuals to that centre. SDD = √(3ΔX² + ΔY²),
// i.e. the Euclidean distance in the metric plane (u, v) = (√3·X, Y). Area and radii are therefore
// expressed in that plane ("square somatochart units", where one unit = one Y unit).
//
// Shared area is reported against three denominators, each named explicitly:
//   pctUnion = shared / (A ∪ B) · 100   (100 % when circles coincide)
//   pctA     = shared / area(A) · 100
//   pctB     = shared / area(B) · 100
// Note: the denominator published by Irurtia Amigó et al. (2009) does not yield 100 % for the
// complete-coincidence case described in the same article; it is NOT used here. The name
// "Ross I index" is deliberately not used until the original source is verified.
// The share of PEOPLE whose somatopoint lies inside both circles is a different quantity and is
// reported separately.
import { meanSomatotype } from './stats.js';
import { toXY, sdd, toMetric, circleOverlap } from './geometry.js';

/** @param {object[]} rows records of one group (endo, meso, ecto, X, Y) */
export function dispersionCircle(rows) {
  const m = meanSomatotype(rows);
  const c = toXY(m.endo, m.meso, m.ecto);
  const d = rows.map(r => sdd(r, c));
  const radius = d.reduce((a, b) => a + b, 0) / d.length;
  return { n: rows.length, mean: m, X: c.X, Y: c.Y, center: toMetric(c.X, c.Y), radius, area: Math.PI * radius * radius };
}

const inside = (r, C) => { const p = toMetric(r.X, r.Y); return Math.hypot(p.u - C.center.u, p.v - C.center.v) <= C.radius + 1e-12; };

/**
 * @param {Map<string, object[]>|object} byGroup group → records
 * @returns {{circles: object[], pairs: object[]}}
 */
export function overlapAnalysis(byGroup) {
  const entries = byGroup instanceof Map ? [...byGroup] : Object.entries(byGroup);
  const circles = entries.filter(([, rs]) => rs.length > 0).map(([g, rs]) => ({ group: g, ...dispersionCircle(rs), rows: rs }));
  const pairs = [];
  for (let i = 0; i < circles.length; i++) for (let j = i + 1; j < circles.length; j++) {
    const A = circles[i], B = circles[j];
    const o = circleOverlap(A.center, A.radius, B.center, B.radius);
    const peopleA = A.rows.filter(r => inside(r, A) && inside(r, B)).length;
    const peopleB = B.rows.filter(r => inside(r, A) && inside(r, B)).length;
    pairs.push({
      a: A.group, b: B.group, case: o.case, distance: o.distance,
      area: o.area, areaA: o.a1, areaB: o.a2, union: o.union, pctUnion: o.pctUnion, pctA: o.pctA, pctB: o.pctB,
      people: { inBothA: peopleA, inBothB: peopleB, nA: A.n, nB: B.n, pctA: 100 * peopleA / A.n, pctB: 100 * peopleB / B.n, pctAll: 100 * (peopleA + peopleB) / (A.n + B.n) },
    });
  }
  return { circles: circles.map(({ rows, ...c }) => c), pairs };
}
