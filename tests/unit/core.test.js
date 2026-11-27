import { test } from 'node:test';
import assert from 'node:assert/strict';
import { somatotype, round, ectomorphyFromHwr, HWR_UPPER, HWR_LOWER } from '../../src/core/somatotype.js';
import { classify, classifyXY, CATEGORIES } from '../../src/core/classify.js';
import { toXY, sad, sdd, circleOverlap, toMetric } from '../../src/core/geometry.js';
import { zoneGeometry, LABEL_AT } from '../../src/core/zones.js';
import { describeGroup, sanova, anova1, fSurvival, chiSquareSurvival, sadMatrix } from '../../src/core/stats.js';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`);

// Carter (2002) Fig. 1–2 (p. 21), measurements transcribed in referencias/NOTAS_fuentes.md
const S573 = { height_cm: 178.5, mass_kg: 69.2, triceps_mm: 6.4, subscapular_mm: 7.1, supraspinale_mm: 4.6, calf_skinfold_mm: 5.2,
  arm_girth_flexed_cm: 33.9, calf_girth_cm: 37.6, humerus_breadth_cm: 7.20, femur_breadth_cm: 9.85 };
const B188 = { height_cm: 170.7, mass_kg: 52.6, triceps_mm: 15.0, subscapular_mm: 8.8, supraspinale_mm: 6.0, calf_skinfold_mm: 12.4,
  arm_girth_flexed_cm: 24.9, calf_girth_cm: 33.1, humerus_breadth_cm: 6.10, femur_breadth_cm: 8.65 };

test('Carter example 573 → 1.6–5.4–3.2 (decimal, height-corrected endomorphy)', () => {
  const s = somatotype(S573);
  assert.deepEqual([round(s.endo), round(s.meso), round(s.ecto)], [1.6, 5.4, 3.2]);
  close(s.hwr, 43.48, 0.01);
  assert.equal(classify(s.endo, s.meso, s.ecto), 'ectomorphic_mesomorph'); // manual p. 10
});

test('Carter example B-188 → 3.0–2.1–4.8', () => {
  const s = somatotype(B188);
  assert.deepEqual([round(s.endo), round(s.meso), round(s.ecto)], [3.0, 2.1, 4.8]);
  close(s.hwr, 45.56, 0.01);
  assert.equal(classify(s.endo, s.meso, s.ecto), 'endomorphic_ectomorph'); // manual p. 10
});

test('HWR limits: 40.75 uses upper equation, 38.25 floors to 0.1, interior uses middle', () => {
  assert.equal(ectomorphyFromHwr(HWR_UPPER).branch, 'upper');
  close(ectomorphyFromHwr(HWR_UPPER).value, 0.732 * 40.75 - 28.58, 1e-12);
  assert.equal(ectomorphyFromHwr(HWR_UPPER - 1e-9).branch, 'middle');
  assert.equal(ectomorphyFromHwr(HWR_LOWER).branch, 'floor');
  assert.equal(ectomorphyFromHwr(HWR_LOWER).value, 0.1);
  assert.equal(ectomorphyFromHwr(HWR_LOWER + 1e-9).branch, 'middle');
  close(ectomorphyFromHwr(39.5).value, 0.463 * 39.5 - 17.63, 1e-12);
});

test('HWR boundary through measurements: mass that gives HWR exactly 40.75', () => {
  const h = 175, mass = (h / 40.75) ** 3;
  const s = somatotype({ ...S573, height_cm: h, mass_kg: mass });
  close(s.hwr, 40.75, 1e-9);
  close(s.ecto, 1.249, 1e-3);
});

test('components ≤ 0 are set to 0.1 and flagged', () => {
  const lean = { ...S573, triceps_mm: 1, subscapular_mm: 1, supraspinale_mm: 1 };
  const s = somatotype(lean);
  assert.ok(s.raw.endo <= 0);
  assert.equal(s.endo, 0.1);
  assert.ok(s.flags.includes('endo_le_zero'));
  const heavy = somatotype({ ...S573, mass_kg: 120 });
  assert.equal(heavy.ecto, 0.1);
  assert.ok(heavy.flags.includes('ecto_hwr_floor'));
});

test('presentation rounding avoids binary artefacts', () => {
  assert.equal(round(1.25, 1), 1.3);
  assert.equal(round(2.05, 1), 2.1);
  assert.equal(round(-0.05, 1), -0.1);
});

test('2–3–4 and 3–4–5 coincide in 2D, separate in 3D with SAD = √3', () => {
  const a = { endo: 2, meso: 3, ecto: 4 }, b = { endo: 3, meso: 4, ecto: 5 };
  const pa = toXY(a.endo, a.meso, a.ecto), pb = toXY(b.endo, b.meso, b.ecto);
  assert.deepEqual(pa, pb);
  assert.deepEqual(pa, { X: 2, Y: 0 });
  close(sad(a, b), Math.sqrt(3), 1e-12);
  assert.equal(sdd(pa, pb), 0);
});

test('all 13 categories reachable with expected keys', () => {
  const cases = {
    central: [3, 3, 3],
    balanced_endomorph: [6, 2, 2],
    mesomorphic_endomorph: [6, 4, 2],
    mesomorph_endomorph: [5, 5, 1],
    endomorphic_mesomorph: [4, 6, 2],
    balanced_mesomorph: [2, 6, 2],
    ectomorphic_mesomorph: [2, 6, 4],
    mesomorph_ectomorph: [1, 5, 5],
    mesomorphic_ectomorph: [2, 4, 6],
    balanced_ectomorph: [2, 2, 6],
    endomorphic_ectomorph: [4, 2, 6],
    endomorph_ectomorph: [5, 1, 5],
    ectomorphic_endomorph: [6, 2, 4],
  };
  for (const [k, v] of Object.entries(cases)) assert.equal(classify(...v), k, `${v} → ${k}`);
  assert.equal(new Set(Object.keys(cases)).size, CATEGORIES.length);
});

test('category boundaries at exactly 0.5 and 1.0 units', () => {
  assert.equal(classify(3.0, 4.0, 3.0), 'central');           // max difference 1.0 → central
  assert.equal(classify(3.0, 4.1, 3.0), 'balanced_mesomorph'); // 1.1 > 1 and others equal
  assert.equal(classify(2.0, 4.5, 4.0), 'mesomorph_ectomorph');  // top two differ by 0.5 → equal
  assert.equal(classify(2.0, 4.6, 4.0), 'ectomorphic_mesomorph'); // 0.6 → meso dominant
  assert.equal(classify(2.0, 5.0, 2.5), 'balanced_mesomorph');    // 0.5 between lower two → balanced
  assert.equal(classify(2.0, 5.0, 2.6), 'ectomorphic_mesomorph');
  assert.equal(classify(4.4, 4.4, 1.0), 'mesomorph_endomorph');   // exact tie
  // with precision = 1 decimal, components are rounded first: 2.04–4.96–2.54 → 2.0–5.0–2.5
  assert.equal(classify(2.04, 4.96, 2.54, { precision: 1 }), 'balanced_mesomorph');
});

test('classifyXY agrees with classify', () => {
  for (const v of [[1.6, 5.4, 3.2], [3, 2.1, 4.8], [3, 3, 3], [6, 2, 2], [2, 2, 6]]) {
    const { X, Y } = toXY(...v);
    assert.equal(classifyXY(X, Y), classify(...v, { decimals: 6 }));
  }
});

test('SAM and SAV by hand (n divisor)', () => {
  const g = [{ endo: 1, meso: 1, ecto: 1 }, { endo: 3, meso: 1, ecto: 1 }];
  const d = describeGroup(g);           // centre 2-1-1, each SAD = 1
  close(d.sam, 1, 1e-12);
  close(d.sav, 1, 1e-12);
  const g3 = [{ endo: 0, meso: 0, ecto: 0 }, { endo: 3, meso: 0, ecto: 0 }, { endo: 0, meso: 3, ecto: 0 }];
  const d3 = describeGroup(g3);         // centre 1-1-0; SADs √2, √5, √5
  close(d3.sam, (Math.SQRT2 + 2 * Math.sqrt(5)) / 3, 1e-12);
  close(d3.sav, (2 + 5 + 5) / 3, 1e-12);
});

test('SAD matrix symmetric with zero diagonal', () => {
  const M = sadMatrix([{ endo: 2, meso: 3, ecto: 4 }, { endo: 3, meso: 4, ecto: 5 }]);
  assert.equal(M[0][0], 0);
  close(M[0][1], Math.sqrt(3), 1e-12);
  assert.equal(M[0][1], M[1][0]);
});

test('SANOVA by hand: two groups of two', () => {
  const A = [{ endo: 1, meso: 1, ecto: 1 }, { endo: 3, meso: 1, ecto: 1 }];  // mean 2-1-1
  const B = [{ endo: 2, meso: 3, ecto: 1 }, { endo: 2, meso: 5, ecto: 1 }];  // mean 2-4-1
  const s = sanova([A, B]);   // grand 2-2.5-1; SAD(mean, grand) = 1.5 each → SSb = 2·2.25·2 = 9; SSw = 4·1 = 4
  close(s.ssb, 9, 1e-12); close(s.ssw, 4, 1e-12);
  assert.equal(s.df1, 1); assert.equal(s.df2, 2);
  close(s.F, 4.5, 1e-12);
  close(s.p, fSurvival(4.5, 1, 2), 1e-15);
  const c = sanova([A, B], { df: 'cressie' });
  assert.equal(c.df1, 3); assert.equal(c.df2, 6);
});

test('F and chi-square survival functions against tabulated values', () => {
  close(fSurvival(4.5, 1, 2), 0.16795, 1e-4);        // = 1 − 2/π·atan(√(F/2))… closed form for (1,2)
  close(fSurvival(161.4476, 1, 1), 0.05, 1e-5);
  close(fSurvival(3.885294, 2, 12), 0.05, 1e-5);
  close(chiSquareSurvival(3.841459, 1), 0.05, 1e-6);
  close(chiSquareSurvival(5.991465, 2), 0.05, 1e-6);
  close(chiSquareSurvival(18.307038, 10), 0.05, 1e-6);
});

test('ANOVA one-way by hand', () => {
  const a = anova1([[1, 2, 3], [4, 5, 6]]); // means 2 and 5, grand 3.5: SSb = 13.5, SSw = 4
  close(a.ssb, 13.5, 1e-12); close(a.ssw, 4, 1e-12); close(a.F, 13.5, 1e-12);
});

test('circle overlap: separate, tangent, coincident, contained, partial', () => {
  const o = { u: 0, v: 0 };
  assert.equal(circleOverlap(o, 1, { u: 3, v: 0 }, 1).area, 0);
  const t = circleOverlap(o, 1, { u: 2, v: 0 }, 1);
  assert.equal(t.area, 0); assert.equal(t.case, 'tangent_external');
  const c = circleOverlap(o, 1, o, 1);
  close(c.area, Math.PI, 1e-12); close(c.pctUnion, 100, 1e-9); close(c.pctA, 100, 1e-9);
  const k = circleOverlap(o, 2, { u: 0.5, v: 0 }, 1);
  assert.equal(k.case, 'contained'); close(k.area, Math.PI, 1e-12); close(k.pctB, 100, 1e-9); close(k.pctA, 25, 1e-9);
  // two unit circles at distance 1: lens area = 2π/3 − √3/2
  const p = circleOverlap(o, 1, { u: 1, v: 0 }, 1);
  close(p.area, 2 * Math.PI / 3 - Math.sqrt(3) / 2, 1e-12);
  close(p.pctUnion, 100 * p.area / (2 * Math.PI - p.area), 1e-9);
});

test('metric plane makes SDD Euclidean', () => {
  const a = { X: 1, Y: 2 }, b = { X: -1, Y: 5 };
  const ma = toMetric(a.X, a.Y), mb = toMetric(b.X, b.Y);
  close(Math.hypot(ma.u - mb.u, ma.v - mb.v), sdd(a, b), 1e-12);
});

test('zone geometry: 13 categories, label anchors fall in their own category', () => {
  const z = zoneGeometry();
  assert.equal(new Set(z.cells.map(c => c.key)).size, 13);
  for (const lb of z.labels) assert.equal(classifyXY(lb.X, lb.Y), lb.key);
  assert.equal(Object.keys(LABEL_AT).length, 13);
});

test('classification precision: unrounded (SOMATOTYPE behaviour) vs rounded to 0.1', () => {
  // stored as 2.9–5.4–2.4 by SOMATOTYPE, which labelled it endomorphic mesomorph: the unrounded
  // lower components differ by 0.58 (> 0.5); after rounding they differ by exactly 0.5 (= equal)
  assert.equal(classify(2.94, 5.41, 2.36, { precision: 'full' }), 'endomorphic_mesomorph');
  assert.equal(classify(2.94, 5.41, 2.36, { precision: 1 }), 'balanced_mesomorph');
  // thresholds stay inclusive at full precision despite binary arithmetic (2.9 − 2.4, 3.1 − 2.1)
  assert.equal(classify(2.4, 5.4, 2.9, { precision: 'full' }), 'balanced_mesomorph');
  assert.equal(classify(2.1, 3.1, 3.1, { precision: 'full' }), 'central');
});

test('classification precedence: manual (central first) vs SOMATOTYPE-compatible (pair first)', () => {
  // the single discriminating football profile: 1.61 / 2.25 / 2.27, stored as mesomorph-ectomorph
  assert.equal(classify(1.61297, 2.2509, 2.27396, { precision: 'full', precedence: 'manual' }), 'central');
  assert.equal(classify(1.61297, 2.2509, 2.27396, { precision: 'full', precedence: 'somatotype' }), 'mesomorph_ectomorph');
  for (const p of ['manual', 'somatotype']) {
    assert.equal(classify(3, 3, 3, { precedence: p }), 'central');
    assert.equal(classify(2.5, 3, 3.5, { precedence: p }), 'central');
    assert.equal(classify(1.6, 5.4, 3.2, { precedence: p }), 'ectomorphic_mesomorph');
  }
});
