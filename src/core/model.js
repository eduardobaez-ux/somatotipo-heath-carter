// Evaluation model and validator shared by manual entry and bulk import.
// SPDX-License-Identifier: MIT
import { MEASURES, somatotype } from './somatotype.js';
import { classify } from './classify.js';
import { toXY } from './geometry.js';
import { parseFields } from './fields.js';
import { decimalAge, ageMismatch } from './age.js';

/** Stable interchange columns (CSV/XLSX). Order = template order. */
export const COLUMNS = ['athlete_id', 'group', 'date', 'visit', 'position', ...MEASURES.map(m => m.key)];
export const REQUIRED = ['athlete_id', 'group', 'date', 'visit', ...MEASURES.map(m => m.key)];
/** Optional interchange columns: birth date (ISO or Excel date) and age reported by the source (years). */
export const OPTIONAL_COLUMNS = ['birth_date', 'age_reported'];
/** Plausible range of a reported age (years). */
export const AGE_RANGE = { hard: [0, 100] };

/**
 * Plausibility ranges. `hard` → error (row rejected); `soft` → warning (row kept, flagged for review).
 * Ranges cover adult and youth athletes; they are screening limits, not reference values.
 */
export const RANGES = {
  height_cm: { hard: [100, 230], soft: [140, 210] },
  mass_kg: { hard: [20, 250], soft: [35, 160] },
  triceps_mm: { hard: [1, 70], soft: [2.5, 45] },
  subscapular_mm: { hard: [1, 80], soft: [4, 50] },
  supraspinale_mm: { hard: [1, 70], soft: [2.5, 45] },
  calf_skinfold_mm: { hard: [1, 70], soft: [2.5, 45] },
  arm_girth_flexed_cm: { hard: [12, 70], soft: [20, 55] },
  calf_girth_cm: { hard: [15, 70], soft: [25, 55] },
  humerus_breadth_cm: { hard: [3, 12], soft: [5, 9] },
  femur_breadth_cm: { hard: [5, 16], soft: [7.5, 12] },
};

/** Parse a number written with '.' or ',' as decimal separator. Returns NaN if not numeric. */
export function parseNum(v) {
  if (typeof v === 'number') return v;
  if (v == null) return NaN;
  const s = String(v).trim().replace(/\s/g, '');
  if (s === '') return NaN;
  const norm = /^-?\d+,\d+$/.test(s) ? s.replace(',', '.') : s;
  return /^-?(\d+\.?\d*|\.\d+)$/.test(norm) ? Number(norm) : NaN;
}

/** Accepts YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, Excel serial numbers. Returns ISO string or null. */
export function parseDate(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) { // Excel serial (1900 system)
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let y, m, d, mt;
  if ((mt = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [, y, m, d] = mt;
  else if ((mt = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) [, d, m, y] = mt;
  else return null;
  const dt = new Date(Date.UTC(+y, +m - 1, +d));
  if (dt.getUTCFullYear() !== +y || dt.getUTCMonth() !== +m - 1 || dt.getUTCDate() !== +d) return null;
  return dt.toISOString().slice(0, 10);
}

/**
 * Validate and normalise one raw record (object keyed by COLUMNS).
 * @returns {{ok:boolean, record:object|null, errors:{field,code,value}[], warnings:{field,code,value}[]}}
 */
function checkIdentity(raw, rec, errors) {
  const str = k => (raw[k] == null ? '' : String(raw[k]).trim());
  for (const k of ['athlete_id', 'group']) {
    rec[k] = str(k);
    if (!rec[k]) errors.push({ field: k, code: 'missing' });
  }
  rec.position = str('position');
  rec.date = parseDate(raw.date);
  if (!rec.date) errors.push({ field: 'date', code: str('date') ? 'invalid_date' : 'missing', value: raw.date });
  const visit = parseNum(raw.visit);
  if (str('visit') === '') errors.push({ field: 'visit', code: 'missing' });
  else if (!Number.isInteger(visit) || visit < 1) errors.push({ field: 'visit', code: 'invalid_visit', value: raw.visit });
  rec.visit = visit;
  if (raw.extra && typeof raw.extra === 'object') rec.extra = { ...raw.extra };
  // birth date and reported age (optional)
  rec.birth_date = null; rec.age_reported = null;
  if (str('birth_date')) {
    rec.birth_date = parseDate(raw.birth_date);
    if (!rec.birth_date) errors.push({ field: 'birth_date', code: 'invalid_date', value: raw.birth_date });
    else if (rec.date && decimalAge(rec.birth_date, rec.date) < 0) errors.push({ field: 'birth_date', code: 'birth_after_eval', value: raw.birth_date });
  }
  if (str('age_reported') || typeof raw.age_reported === 'number') {
    const a = parseNum(raw.age_reported);
    if (Number.isNaN(a)) errors.push({ field: 'age_reported', code: 'not_numeric', value: raw.age_reported });
    else if (a < AGE_RANGE.hard[0] || a > AGE_RANGE.hard[1]) errors.push({ field: 'age_reported', code: 'implausible', value: a });
    else rec.age_reported = a;
  }
}
/** Project field values (see fields.js); errors and warnings join the record's diagnostics. */
function checkFields(raw, rec, errors, warnings, defs) {
  const f = parseFields(raw, defs ?? []);
  rec.fields = f.fields; errors.push(...f.errors); warnings.push(...f.warnings);
}

export function validateRecord(raw, { heightCorrected = true, fieldDefs } = {}) {
  const errors = [], warnings = [];
  const rec = {};
  const str = k => (raw[k] == null ? '' : String(raw[k]).trim());
  checkIdentity(raw, rec, errors);
  checkFields(raw, rec, errors, warnings, fieldDefs);
  if (rec.birth_date && rec.age_reported != null && ageMismatch(decimalAge(rec.birth_date, rec.date), rec.age_reported))
    warnings.push({ field: 'age_reported', code: 'age_mismatch', value: rec.age_reported });
  const m = {};
  for (const { key } of MEASURES) {
    const v = parseNum(raw[key]);
    m[key] = v;
    if (str(key) === '' && typeof raw[key] !== 'number') { errors.push({ field: key, code: 'missing' }); continue; }
    if (Number.isNaN(v)) { errors.push({ field: key, code: 'not_numeric', value: raw[key] }); continue; }
    const r = RANGES[key];
    if (v < r.hard[0] || v > r.hard[1]) errors.push({ field: key, code: 'implausible', value: v });
    else if (v < r.soft[0] || v > r.soft[1]) warnings.push({ field: key, code: 'unusual', value: v });
  }
  if (!errors.some(e => MEASURES.some(mm => mm.key === e.field))) {
    if (m.arm_girth_flexed_cm - m.triceps_mm / 10 <= 0) errors.push({ field: 'arm_girth_flexed_cm', code: 'corrected_girth_le_zero' });
    if (m.calf_girth_cm - m.calf_skinfold_mm / 10 <= 0) errors.push({ field: 'calf_girth_cm', code: 'corrected_girth_le_zero' });
  }
  rec.measures = m;
  if (errors.length) return { ok: false, record: null, errors, warnings };
  const s = somatotype(m, { heightCorrected });
  for (const f of s.flags) warnings.push({ field: f.split('_')[0], code: f });
  rec.endo = s.endo; rec.meso = s.meso; rec.ecto = s.ecto; rec.hwr = s.hwr;
  rec.flags = s.flags;
  rec.category = classify(s.endo, s.meso, s.ecto);
  rec.componentSource = 'computed';
  Object.assign(rec, toXY(s.endo, s.meso, s.ecto));
  return { ok: true, record: rec, errors, warnings };
}

/** Plausible range for already-processed component ratings (Heath–Carter ratings rarely exceed 12). */
export const COMPONENT_RANGE = { hard: [0, 16], soft: [0.1, 12] };

/**
 * Validate an already-processed record: identification + stored components (e.g. SOMATOTYPE output).
 * Measures are kept when all 10 are present and valid; otherwise the record carries components only.
 * @param {object} raw identification fields (+ optional measures, extra)
 * @param {{endo, meso, ecto, hwr?}} stored component ratings as given by the source
 */
export function validateStored(raw, stored, { fieldDefs } = {}) {
  const errors = [], warnings = [];
  const rec = {};
  checkIdentity(raw, rec, errors);
  checkFields(raw, rec, errors, warnings, fieldDefs);
  const comp = {};
  for (const k of ['endo', 'meso', 'ecto']) {
    const v = parseNum(stored[k]);
    if (stored[k] == null || String(stored[k]).trim() === '') { errors.push({ field: k, code: 'missing' }); continue; }
    if (Number.isNaN(v)) { errors.push({ field: k, code: 'not_numeric', value: stored[k] }); continue; }
    if (v < COMPONENT_RANGE.hard[0] || v > COMPONENT_RANGE.hard[1]) errors.push({ field: k, code: 'implausible', value: v });
    else if (v < COMPONENT_RANGE.soft[0] || v > COMPONENT_RANGE.soft[1]) warnings.push({ field: k, code: 'unusual', value: v });
    comp[k] = v;
  }
  // measures: complete and valid → keep; otherwise components only
  const mv = validateRecord({ ...raw, athlete_id: 'x', group: 'x', date: '2000-01-01', visit: 1 });
  const anyMeasure = MEASURES.some(m => raw[m.key] != null && String(raw[m.key]).trim() !== '');
  rec.measures = mv.ok ? mv.record.measures : null;
  if (!mv.ok && anyMeasure) warnings.push({ field: 'measures', code: 'measures_incomplete' });
  if (errors.length) return { ok: false, record: null, errors, warnings };
  rec.endo = comp.endo; rec.meso = comp.meso; rec.ecto = comp.ecto;
  const h = parseNum(stored.hwr);
  rec.hwr = Number.isFinite(h) ? h : (rec.measures ? mv.record.hwr : null);
  rec.flags = [];
  rec.category = classify(rec.endo, rec.meso, rec.ecto);
  rec.componentSource = 'stored';
  Object.assign(rec, toXY(rec.endo, rec.meso, rec.ecto));
  return { ok: true, record: rec, errors, warnings };
}

/** Recompute derived fields (after option change or project load). */
export function recompute(rec, opt) {
  if (rec.componentSource === 'stored') return rec;
  const raw = { athlete_id: rec.athlete_id, group: rec.group, date: rec.date, visit: rec.visit, birth_date: rec.birth_date, age_reported: rec.age_reported, fields: rec.fields, extra: rec.extra, ...rec.measures };
  const v = validateRecord(raw, opt);
  return v.ok ? { ...rec, ...v.record, position: rec.position, uid: rec.uid, source: rec.source, review: rec.review, reviewed: rec.reviewed } : rec;
}

/** Duplicate key used for screening: same athlete, date and visit (group deliberately ignored). */
export const dupKey = r => `${r.athlete_id}\u0001${r.date}\u0001${r.visit}`;

let _uid = 0;
export const newUid = () => `r${Date.now().toString(36)}${(++_uid).toString(36)}`;
