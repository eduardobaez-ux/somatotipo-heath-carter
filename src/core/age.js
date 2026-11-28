// Decimal age at each assessment. SPDX-License-Identifier: MIT
//
// Decimal age = calendar days elapsed between birth date and assessment date / 365.25.
// Dates are ISO strings (YYYY-MM-DD) handled as UTC calendar days, so time zones never shift them.
// Full precision is kept internally; the interface shows two decimals by default.

const DAY = 86400000;
export const DAYS_PER_YEAR = 365.25;
/**
 * Tolerance used to compare a reported age with the age calculated from both dates.
 *  - reported age with decimals: discrepancy when |calculated − reported| > 0.1 year (≈ 37 days);
 *  - reported age as a whole number (completed years): discrepancy when floor(calculated) ≠ reported.
 */
export const AGE_TOLERANCE = 0.1;

/** Day number (days since 1970-01-01, UTC) of an ISO date, or NaN when the string is not a valid date. */
export function dayNumber(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) return NaN;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(t);
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return NaN;
  return t / DAY;
}

/** Decimal age in years; null when a date is missing, NaN when a date is invalid. Negative when the assessment precedes birth. */
export function decimalAge(birthDate, assessmentDate) {
  if (!birthDate || !assessmentDate) return null;
  const b = dayNumber(birthDate), d = dayNumber(assessmentDate);
  if (!Number.isFinite(b) || !Number.isFinite(d)) return NaN;
  return (d - b) / DAYS_PER_YEAR;
}

/** Does a reported age disagree with the calculated one (see AGE_TOLERANCE)? */
export function ageMismatch(calculated, reported) {
  if (!Number.isFinite(calculated) || !Number.isFinite(reported)) return false;
  if (Number.isInteger(reported)) return Math.floor(calculated + 1e-9) !== reported;
  return Math.abs(calculated - reported) > AGE_TOLERANCE + 1e-12;
}

/**
 * Age of one record. The calculated age has priority; the reported age is used only when a date is missing.
 * @param {{birth_date?:string|null, date?:string, age_reported?:number|null}} r
 * @returns {{age:number|null, source:'calculated'|'reported'|null, calculated:number|null, reported:number|null, issue:null|'invalid_birth_date'|'birth_after_eval'|'age_mismatch'}}
 */
export function ageInfo(r) {
  const reported = Number.isFinite(r.age_reported) ? r.age_reported : null;
  const calc = decimalAge(r.birth_date, r.date);
  if (Number.isNaN(calc)) return { age: reported, source: reported != null ? 'reported' : null, calculated: null, reported, issue: 'invalid_birth_date' };
  if (calc != null && calc < 0) return { age: null, source: null, calculated: calc, reported, issue: 'birth_after_eval' };
  if (calc != null) return { age: calc, source: 'calculated', calculated: calc, reported, issue: ageMismatch(calc, reported) ? 'age_mismatch' : null };
  return { age: reported, source: reported != null ? 'reported' : null, calculated: null, reported, issue: null };
}
