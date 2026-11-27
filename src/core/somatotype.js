// Heath–Carter anthropometric somatotype — Carter (2002), Instruction Manual, pp. 7 and 17.
// Pure module: no DOM, no rounding. Components are returned in the order
// [endomorphy, mesomorphy, ectomorphy] at full double precision.
// SPDX-License-Identifier: MIT

export const HEIGHT_REF_CM = 170.18;
export const HWR_UPPER = 40.75;
export const HWR_LOWER = 38.25;
export const FLOOR_VALUE = 0.1;

/** The ten measurements, with their units. Keys are the stable interchange names. */
export const MEASURES = [
  { key: 'height_cm', unit: 'cm' },
  { key: 'mass_kg', unit: 'kg' },
  { key: 'triceps_mm', unit: 'mm' },
  { key: 'subscapular_mm', unit: 'mm' },
  { key: 'supraspinale_mm', unit: 'mm' },
  { key: 'calf_skinfold_mm', unit: 'mm' },
  { key: 'arm_girth_flexed_cm', unit: 'cm' },
  { key: 'calf_girth_cm', unit: 'cm' },
  { key: 'humerus_breadth_cm', unit: 'cm' },
  { key: 'femur_breadth_cm', unit: 'cm' },
];

/** Height-corrected sum of three skinfolds (X in Carter's equation). */
export function correctedSkinfoldSum(m) {
  return (m.triceps_mm + m.subscapular_mm + m.supraspinale_mm) * (HEIGHT_REF_CM / m.height_cm);
}

export function endomorphyRaw(m, { heightCorrected = true } = {}) {
  const x = heightCorrected ? correctedSkinfoldSum(m) : m.triceps_mm + m.subscapular_mm + m.supraspinale_mm;
  return -0.7182 + 0.1451 * x - 0.00068 * x ** 2 + 0.0000014 * x ** 3;
}

export function correctedArmGirth(m) { return m.arm_girth_flexed_cm - m.triceps_mm / 10; }
export function correctedCalfGirth(m) { return m.calf_girth_cm - m.calf_skinfold_mm / 10; }

export function mesomorphyRaw(m) {
  return 0.858 * m.humerus_breadth_cm + 0.601 * m.femur_breadth_cm
    + 0.188 * correctedArmGirth(m) + 0.161 * correctedCalfGirth(m)
    - 0.131 * m.height_cm + 4.5;
}

export function hwr(m) { return m.height_cm / Math.cbrt(m.mass_kg); }

/** Ectomorphy from HWR. Returns {value, branch}; branch documents which equation applied. */
export function ectomorphyFromHwr(h) {
  if (h >= HWR_UPPER) return { value: 0.732 * h - 28.58, branch: 'upper' };
  if (h > HWR_LOWER) return { value: 0.463 * h - 17.63, branch: 'middle' };
  return { value: FLOOR_VALUE, branch: 'floor' };
}

/**
 * Compute the somatotype of one evaluation.
 * @param {object} m measurements keyed as in MEASURES (numbers, original units)
 * @param {object} [opt] { heightCorrected: true } — Carter's preferred endomorphy
 * @returns {{endo:number, meso:number, ecto:number, hwr:number, flags:string[], raw:object}}
 */
export function somatotype(m, opt = {}) {
  const flags = [];
  const endoRaw = endomorphyRaw(m, opt);
  const mesoRaw = mesomorphyRaw(m);
  const h = hwr(m);
  const ec = ectomorphyFromHwr(h);
  const clamp = (v, name) => {
    if (v <= 0) { flags.push(`${name}_le_zero`); return FLOOR_VALUE; }
    return v;
  };
  const endo = clamp(endoRaw, 'endo');
  const meso = clamp(mesoRaw, 'meso');
  let ecto = ec.value;
  if (ec.branch === 'floor') flags.push('ecto_hwr_floor');
  else ecto = clamp(ecto, 'ecto');
  return {
    endo, meso, ecto, hwr: h, flags,
    raw: { endo: endoRaw, meso: mesoRaw, ecto: ec.value, ectoBranch: ec.branch, x: correctedSkinfoldSum(m) },
  };
}

/** Presentation rounding (half away from zero, guarded against binary artefacts such as 1.25 → 1.2). */
export function round(v, d = 1) {
  if (!Number.isFinite(v)) return v;
  const p = 10 ** d;
  return Math.sign(v) * Math.round(Math.abs(v) * p + 1e-9) / p;
}
