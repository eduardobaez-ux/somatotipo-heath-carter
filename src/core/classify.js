// Heath–Carter 13-category classification — Carter (2002), pp. 10 and 16.
// SPDX-License-Identifier: MIT
//
// "Equal" = do not differ by more than one-half unit (≤ 0.5, inclusive), as worded in the manual.
// Two configurable aspects (recorded in exports and the manifest):
//
// PRECISION
//   'full' (default)  classify the unrounded components. This is what the classic SOMATOTYPE program
//                     does: it reproduces the stored category in 660/660 football and 105/105 BJJ
//                     profiles, whereas classifying components rounded to 0.1 reproduces only 640/660.
//   <n decimals>      round to n decimals first (e.g. 1); comparisons in integer units → exact thresholds.
//   With 'full', comparisons use a 1e-9 tolerance so that 0.5 and 1.0 stay inclusive.
//
// PRECEDENCE
//   'manual' (default) as written by Carter (2002):
//      1. Central: no component differs by more than 1.0 from either of the other two.
//      2. Sort a ≥ b ≥ c. If a − b ≤ 0.5 → pair category (mesomorph-endomorph, etc.).
//      3. If b − c ≤ 0.5 → "balanced <a>". 4. Otherwise "<b>ic <a>".
//   'somatotype'  as the classic program behaves: the pair test (2) comes before central, and a
//      profile is central only when, in addition, b − c ≤ 0.5. It differs from 'manual' only for
//      profiles whose two highest components are equal and whose third is 0.5–1.0 lower
//      (observed once in 660 football profiles: 1.61 / 2.25 / 2.27 stored as mesomorph-ectomorph).

const DEFAULTS = { precision: 'full', precedence: 'manual' };
/** Set the project-wide classification rule. */
export function setClassificationRule({ precision, precedence } = {}) {
  if (precision !== undefined) DEFAULTS.precision = precision;
  if (precedence !== undefined) DEFAULTS.precedence = precedence;
}
export const getClassificationRule = () => ({ ...DEFAULTS });

/** Category ids follow the numbering of the classic SOMATOTYPE program's category key. */
export const CATEGORIES = [
  { id: 1, key: 'endomorph_ectomorph' },
  { id: 2, key: 'ectomorphic_endomorph' },
  { id: 3, key: 'balanced_endomorph' },
  { id: 4, key: 'mesomorphic_endomorph' },
  { id: 5, key: 'mesomorph_endomorph' },
  { id: 6, key: 'endomorphic_mesomorph' },
  { id: 7, key: 'balanced_mesomorph' },
  { id: 8, key: 'ectomorphic_mesomorph' },
  { id: 9, key: 'mesomorph_ectomorph' },
  { id: 10, key: 'mesomorphic_ectomorph' },
  { id: 11, key: 'balanced_ectomorph' },
  { id: 12, key: 'endomorphic_ectomorph' },
  { id: 13, key: 'central' },
];
export const CATEGORY_BY_KEY = Object.fromEntries(CATEGORIES.map(c => [c.key, c]));

const NAME = ['endomorph', 'mesomorph', 'ectomorph'];
const ADJ = ['endomorphic', 'mesomorphic', 'ectomorphic'];
const PAIR = { '0,1': 'mesomorph_endomorph', '1,2': 'mesomorph_ectomorph', '0,2': 'endomorph_ectomorph' };

/**
 * @param {number} endo @param {number} meso @param {number} ecto
 * @param {{precision?: 'full'|number, decimals?: number, precedence?: 'manual'|'somatotype'}} [opt]
 *   (`decimals` is accepted as an alias of a numeric precision)
 * @returns {string} category key (see CATEGORIES)
 */
export function classify(endo, meso, ecto, opt = {}) {
  const precision = opt.decimals ?? opt.precision ?? DEFAULTS.precision;
  const precedence = opt.precedence ?? DEFAULTS.precedence;
  let v, half, one, eps;
  if (precision === 'full') { v = [endo, meso, ecto]; half = 0.5; one = 1; eps = 1e-9; }
  else { const s = 10 ** precision; v = [endo, meso, ecto].map(x => Math.round(x * s + Math.sign(x) * 1e-9)); half = 0.5 * s; one = s; eps = 0; }
  const le = (d, t) => d <= t + eps;
  const central = le(Math.abs(v[0] - v[1]), one) && le(Math.abs(v[1] - v[2]), one) && le(Math.abs(v[0] - v[2]), one);
  const [a, b, c] = [0, 1, 2].sort((i, j) => v[j] - v[i] || i - j);
  const pair = le(v[a] - v[b], half), lowerEqual = le(v[b] - v[c], half);
  if (precedence === 'somatotype') {
    if (pair) return central && lowerEqual ? 'central' : PAIR[[a, b].sort().join(',')];
    if (central) return 'central';
  } else {
    if (central) return 'central';
    if (pair) return PAIR[[a, b].sort().join(',')];
  }
  if (lowerEqual) return `balanced_${NAME[a]}`;
  return `${ADJ[b]}_${NAME[a]}`;
}

/** Category key from 2D somatochart coordinates (differences are fully determined by X, Y). */
export function classifyXY(X, Y) {
  // endo = 0 reference: ecto = X, meso = (X + Y) / 2
  return classify(0, (X + Y) / 2, X, { decimals: 6 });
}
