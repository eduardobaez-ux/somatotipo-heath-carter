// Group statistics for whole somatotypes — Carter (2002), pp. 13 and 17.
// SPDX-License-Identifier: MIT
import { sad } from './geometry.js';

export const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
/** Sample SD (divisor n − 1). */
export function sd(a) {
  if (a.length < 2) return NaN;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
}

export function meanSomatotype(rows) {
  return { endo: mean(rows.map(r => r.endo)), meso: mean(rows.map(r => r.meso)), ecto: mean(rows.map(r => r.ecto)) };
}

/** n, mean/SD per component, mean somatotype, SAM = ΣSAD/n, SAV = ΣSAD²/n (divisor n). */
export function describeGroup(rows) {
  const n = rows.length;
  const m = meanSomatotype(rows);
  const d = rows.map(r => sad(r, m));
  return {
    n, mean: m,
    sd: { endo: sd(rows.map(r => r.endo)), meso: sd(rows.map(r => r.meso)), ecto: sd(rows.map(r => r.ecto)) },
    sam: mean(d), sav: mean(d.map(x => x * x)), sads: d,
  };
}

/** Matrix of SAD between mean somatotypes of groups. */
export function sadMatrix(means) {
  return means.map(a => means.map(b => sad(a, b)));
}

/**
 * SAD-ANOVA (Carter et al., 1983; Carter 2002 p. 17).
 * SSb = Σ n_j·SAD(mean_j, grand mean)²; SSw = ΣΣ SAD(i, mean_j)².
 * df: 'carter' → (k−1, N−k); 'cressie' → (3(k−1), 3(N−k)) — alternative of Cressie et al. (1986).
 * Grand mean = mean of all individuals (weighted by n_j).
 */
export function sanova(groups, { df = 'carter' } = {}) {
  const all = groups.flat();
  const N = all.length, k = groups.length;
  const G = meanSomatotype(all);
  let ssb = 0, ssw = 0;
  for (const g of groups) {
    const m = meanSomatotype(g);
    ssb += g.length * sad(m, G) ** 2;
    for (const r of g) ssw += sad(r, m) ** 2;
  }
  const mult = df === 'cressie' ? 3 : 1;
  const df1 = mult * (k - 1), df2 = mult * (N - k);
  const msb = ssb / df1, msw = ssw / df2;
  const F = msb / msw;
  return { k, N, ssb, ssw, df1, df2, msb, msw, F, p: fSurvival(F, df1, df2), grandMean: G, dfRule: df };
}

/** One-way ANOVA on a scalar variable. */
export function anova1(groups) {
  const all = groups.flat(), N = all.length, k = groups.length, G = mean(all);
  let ssb = 0, ssw = 0;
  for (const g of groups) { const m = mean(g); ssb += g.length * (m - G) ** 2; for (const x of g) ssw += (x - m) ** 2; }
  const df1 = k - 1, df2 = N - k, F = (ssb / df1) / (ssw / df2);
  return { ssb, ssw, df1, df2, F, p: fSurvival(F, df1, df2) };
}

// ---- distributions -------------------------------------------------------------------------
function lgamma(x) { // Lanczos approximation (g = 7, n = 9)
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
function betacf(a, b, x) { // continued fraction (Numerical Recipes, modified Lentz)
  const MAXIT = 300, EPS = 1e-15, FPMIN = 1e-300;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - qab * x / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d; let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}
/** Regularized incomplete beta I_x(a, b). */
export function ibeta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
}
/** P(F > f) for F(df1, df2). */
export function fSurvival(f, df1, df2) {
  if (!(f > 0)) return f === 0 ? 1 : NaN;
  return ibeta(df2 / (df2 + df1 * f), df2 / 2, df1 / 2);
}
/** Regularized upper incomplete gamma Q(s, x) → chi-square survival. */
function gammaQ(s, x) {
  if (x <= 0) return 1;
  if (x < s + 1) { // series for P
    let sum = 1 / s, del = sum, ap = s;
    for (let n = 0; n < 1000; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break; }
    return 1 - sum * Math.exp(-x + s * Math.log(x) - lgamma(s));
  }
  let b = x + 1 - s, c = 1e300, d = 1 / b, h = d; // continued fraction for Q
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - s); b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-15) break;
  }
  return Math.exp(-x + s * Math.log(x) - lgamma(s)) * h;
}
export function chiSquareSurvival(x, df) { return gammaQ(df / 2, x / 2); }
