// Somatochart geometry, distances and circle overlap.
// SPDX-License-Identifier: MIT

/** 2D somatochart coordinates — Carter (2002), p. 8. */
export function toXY(endo, meso, ecto) {
  return { X: ecto - endo, Y: 2 * meso - endo - ecto };
}

/** Somatotype attitudinal distance (3D, component units) — Carter (2002), p. 17. */
export function sad(a, b) {
  return Math.hypot(a.endo - b.endo, a.meso - b.meso, a.ecto - b.ecto);
}

/**
 * Somatotype dispersion distance (2D). SDD = √(3·ΔX² + ΔY²).
 * The factor 3 reflects that one X unit spans √3 Y units on the standard somatochart.
 * Source status: secondary (Ross & Wilson 1973; Carter et al. 1983); not printed in Carter (2002).
 */
export function sdd(a, b) {
  return Math.sqrt(3 * (a.X - b.X) ** 2 + (a.Y - b.Y) ** 2);
}

/** Metric plane in which SDD is Euclidean: u = √3·X, v = Y. Circles are drawn here. */
export const SQRT3 = Math.sqrt(3);
export function toMetric(X, Y) { return { u: SQRT3 * X, v: Y }; }

/**
 * Area of intersection of two circles (centres c1, c2 in metric units, radii r1, r2).
 * Returns { area, a1, a2, union, case } where case ∈ separate|tangent_external|overlap|contained|coincident.
 */
export function circleOverlap(c1, r1, c2, r2, eps = 1e-12) {
  const d = Math.hypot(c2.u - c1.u, c2.v - c1.v);
  const a1 = Math.PI * r1 * r1, a2 = Math.PI * r2 * r2;
  let area, kind;
  if (d < eps && Math.abs(r1 - r2) < eps) { area = a1; kind = 'coincident'; }
  else if (d >= r1 + r2 - eps) { area = 0; kind = Math.abs(d - (r1 + r2)) < 1e-9 ? 'tangent_external' : 'separate'; }
  else if (d <= Math.abs(r1 - r2) + eps) { area = Math.PI * Math.min(r1, r2) ** 2; kind = 'contained'; }
  else {
    const t1 = Math.acos(Math.min(1, Math.max(-1, (d * d + r1 * r1 - r2 * r2) / (2 * d * r1))));
    const t2 = Math.acos(Math.min(1, Math.max(-1, (d * d + r2 * r2 - r1 * r1) / (2 * d * r2))));
    area = r1 * r1 * (t1 - Math.sin(2 * t1) / 2) + r2 * r2 * (t2 - Math.sin(2 * t2) / 2);
    kind = 'overlap';
  }
  const union = a1 + a2 - area;
  return {
    area, a1, a2, union, case: kind, distance: d,
    pctUnion: union > 0 ? 100 * area / union : NaN,
    pctA: a1 > 0 ? 100 * area / a1 : NaN,
    pctB: a2 > 0 ? 100 * area / a2 : NaN,
  };
}
