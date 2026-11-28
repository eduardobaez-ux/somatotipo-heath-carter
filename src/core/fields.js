// Project fields: user-defined characteristics (text, single-choice list, number) attached to the
// athlete or to each assessment, with stable internal identifiers. Also: migration of the legacy
// «position» column, filters, grouping by a field, cross tables and athlete-level conflicts.
// No DOM; no dependency on model.js (it imports this module). SPDX-License-Identifier: MIT
import { ageInfo } from './age.js';

export const FIELD_TYPES = ['text', 'select', 'number'];
export const SCOPES = ['athlete', 'visit'];
/** Filter / cross-table key for an empty value. */
export const MISSING = '__missing__';
/** Option id of «prefer not to answer» (a declared answer, distinct from a missing value). */
export const PREFER_NOT = 'prefer_not';

export const normLabel = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const slug = s => normLabel(s).replace(/ /g, '_').slice(0, 24) || 'opt';
function parseNumber(v) {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  const n = /^-?\d+,\d+$/.test(s) ? s.replace(',', '.') : s;
  return /^-?(\d+\.?\d*|\.\d+)$/.test(n) ? Number(n) : NaN;
}
let seq = 0;
/** New stable identifier (never derived from the visible name, so renaming keeps the data). */
export function newFieldId(defs = []) {
  let id;
  do id = `f_${Date.now().toString(36).slice(-4)}${(++seq).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`; while (defs.some(d => d.id === id));
  return id;
}
const nextOrder = defs => defs.reduce((m, d) => Math.max(m, d.order ?? 0), 0) + 1;
export const sortedDefs = (defs = [], { activeOnly = false } = {}) => defs.filter(d => !activeOnly || d.active !== false).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
export const isCategorical = d => d.type === 'select' || d.type === 'text';
export const positionDef = defs => (defs ?? []).find(d => d.role === 'position') ?? null;

/** Find an option by id or by label (accents and case ignored). */
export function findOption(def, v) {
  if (v == null || v === '') return null;
  const s = String(v), n = normLabel(s);
  return (def.options ?? []).find(o => o.id === s) ?? (def.options ?? []).find(o => normLabel(o.label) === n) ?? null;
}
/** Return the option for `label`, creating it when absent (explicit additions and migration only). */
export function ensureOption(def, label) {
  const hit = findOption(def, label); if (hit) return hit;
  def.options ??= [];
  let id = slug(label), k = 1;
  while (def.options.some(o => o.id === id)) id = `${slug(label)}_${++k}`;
  const o = { id, label: String(label).trim() };
  def.options.push(o);
  return o;
}

/** Ready-made, editable fields. Ids are fixed so that re-activating a preset never duplicates it. */
export function presetField(key, T) {
  const P = {
    football_position: { id: 'position', role: 'position', name: T('fp_football_position'), type: 'select', scope: 'visit',
      options: [['goalkeeper', 'fp_gk'], ['defender', 'fp_def'], ['midfielder', 'fp_mid'], ['forward', 'fp_fwd']] },
    bjj_style: { id: 'bjj_style', name: T('fp_bjj_style'), type: 'select', scope: 'visit', options: [['guard', 'fp_guard'], ['passer', 'fp_passer'], ['mixed', 'fp_mixed']] },
    nationality: { id: 'nationality', name: T('fp_nationality'), type: 'text', scope: 'athlete', options: [] },
    ethnicity: { id: 'ethnicity', name: T('fp_ethnicity'), type: 'select', scope: 'athlete', sensitive: true, options: [[PREFER_NOT, 'fp_prefer_not']] },
  }[key];
  if (!P) throw new Error('unknown_preset');
  return { ...P, options: P.options.map(([id, k]) => ({ id, label: T(k) })), active: true };
}
/** Activate a preset: a field with the same id (or the migrated position field) is reused and only missing options are added. */
export function addPreset(defs, key, T) {
  const p = presetField(key, T);
  const hit = defs.find(d => d.id === p.id) ?? (p.role ? defs.find(d => d.role === p.role) : null);
  if (hit) { hit.active = true; for (const o of p.options) if (!hit.options?.some(x => x.id === o.id || normLabel(x.label) === normLabel(o.label))) (hit.options ??= []).push(o); return hit; }
  const d = { ...p, order: nextOrder(defs) };
  defs.push(d);
  return d;
}
export function makeField(defs, { name, type = 'text', scope = 'visit', sensitive = false }) {
  if (!FIELD_TYPES.includes(type) || !SCOPES.includes(scope)) throw new Error('invalid_field');
  const d = { id: newFieldId(defs), name: String(name).trim(), type, scope, active: true, order: nextOrder(defs), options: [], sensitive };
  defs.push(d);
  return d;
}
/** Move a field up (-1) or down (+1) in the display order. */
export function moveField(defs, id, dir) {
  const s = sortedDefs(defs); const i = s.findIndex(d => d.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= s.length) return;
  [s[i], s[j]] = [s[j], s[i]]; s.forEach((d, k) => { d.order = k + 1; });
}

/**
 * Parse one raw value for a field.
 * @returns {{value:any, issue:null|'field_not_numeric'|'field_unknown_option', raw?:string}}
 */
export function parseFieldValue(def, raw) {
  if (raw == null || String(raw).trim() === '') return { value: undefined, issue: null };
  if (def.type === 'number') { const n = parseNumber(raw); return Number.isFinite(n) ? { value: n, issue: null } : { value: undefined, issue: 'field_not_numeric', raw: String(raw) }; }
  if (def.type === 'select') { const o = findOption(def, raw); return o ? { value: o.id, issue: null } : { value: undefined, issue: 'field_unknown_option', raw: String(raw).trim() }; }
  return { value: String(raw).trim(), issue: null };
}
/** Display label of a stored value. */
export function labelOf(def, v) {
  if (v == null || v === '') return '';
  if (def?.type === 'select') return findOption(def, v)?.label ?? String(v);
  return String(v);
}

/**
 * Parse every field value of a raw record. Keys: 'f:<id>' columns (import/form) and/or a `fields`
 * object of stored values. The legacy `position` column feeds the position field when it exists.
 * @returns {{fields:object, errors:object[], warnings:object[]}}
 */
export function parseFields(raw, defs = []) {
  const fields = {}, errors = [], warnings = [];
  if (raw.fields && typeof raw.fields === 'object') for (const [k, v] of Object.entries(raw.fields)) if (v != null && v !== '') fields[k] = v;
  const pos = positionDef(defs);
  const cols = Object.entries(raw).filter(([k]) => k.startsWith('f:')).map(([k, v]) => [k.slice(2), v]);
  if (pos && raw.position != null && String(raw.position).trim() && !cols.some(([id]) => id === pos.id) && fields[pos.id] == null) cols.push([pos.id, raw.position]);
  for (const [id, v] of cols) {
    const def = defs.find(d => d.id === id); if (!def) continue;
    const p = parseFieldValue(def, v);
    if (p.issue === 'field_not_numeric') errors.push({ field: 'f:' + id, code: p.issue, value: p.raw });
    else if (p.issue) warnings.push({ field: 'f:' + id, code: p.issue, value: p.raw });
    if (p.value !== undefined) fields[id] = p.value; else if (!p.issue) delete fields[id];
  }
  return { fields, errors, warnings };
}

/**
 * Migrate a project: legacy `position` text → position field (stable id 'position'), SOMATOTYPE
 * extras (birth date, age) → birth_date / age_reported. Idempotent; never duplicates the field.
 */
export function migrateProject(records, settings, { positionName = 'Posición' } = {}) {
  const defs = (settings.fieldDefs ??= []);
  for (const r of records) {
    r.fields ??= {};
    if (r.extra) {
      if (!r.birth_date && r.extra.birth_date) r.birth_date = r.extra.birth_date;
      if (r.age_reported == null && Number.isFinite(r.extra.age)) r.age_reported = r.extra.age;
    }
  }
  const withPos = records.filter(r => String(r.position ?? '').trim());
  let def = positionDef(defs);
  if (withPos.length && !def) {
    def = { id: defs.some(d => d.id === 'position') ? newFieldId(defs) : 'position', role: 'position', name: positionName, type: 'select', scope: 'visit', active: true, order: nextOrder(defs), options: [] };
    defs.push(def);
  }
  if (def) for (const r of withPos) if (r.fields[def.id] == null) r.fields[def.id] = def.type === 'select' ? ensureOption(def, r.position).id : String(r.position).trim();
  return defs;
}

/** Derived values used by the analyses (age, legacy position alias). Mutates and returns the record. */
export function enrich(r, defs = []) {
  const a = ageInfo(r);
  r.age = a.age; r.ageSource = a.source; r.ageIssue = a.issue; r.ageCalculated = a.calculated;
  const pos = positionDef(defs);
  if (pos) r.position = labelOf(pos, r.fields?.[pos.id]);
  return r;
}

/** Category label of a record for a grouping key ('group' or a field id); null when missing. */
export function categoryOf(r, key, defs = []) {
  if (!key || key === 'group') return r.team ?? r.group;
  const def = defs.find(d => d.id === key); if (!def) return null;
  const v = r.fields?.[key];
  if (v == null || v === '') return null;
  return def.type === 'number' ? String(v) : labelOf(def, v);
}

/**
 * Combined filters (all must hold): age range [min, max) and, per field, a list of accepted values
 * (option ids / texts, MISSING for empty) or a numeric range {min, max} with max excluded.
 * Records without age are excluded only when an age bound is set.
 */
export function applyFilters(records, filters = {}, defs = []) {
  const amin = Number.isFinite(filters.ageMin) ? filters.ageMin : null, amax = Number.isFinite(filters.ageMax) ? filters.ageMax : null;
  const fx = Object.entries(filters.f ?? {}).filter(([id, v]) => defs.some(d => d.id === id && d.active !== false)
    && (Array.isArray(v) ? v.length > 0 : v && (Number.isFinite(v.min) || Number.isFinite(v.max))));
  if (amin == null && amax == null && !fx.length) return records;
  return records.filter(r => {
    if (amin != null || amax != null) {
      if (!Number.isFinite(r.age)) return false;
      if (amin != null && r.age < amin) return false;
      if (amax != null && r.age >= amax) return false;
    }
    for (const [id, v] of fx) {
      const val = r.fields?.[id];
      if (Array.isArray(v)) { if (!v.includes(val == null || val === '' ? MISSING : String(val))) return false; }
      else { const x = Number(val); if (val == null || val === '' || !Number.isFinite(x)) return false; if (Number.isFinite(v.min) && x < v.min) return false; if (Number.isFinite(v.max) && x >= v.max) return false; }
    }
    return true;
  });
}

/** Group records by a field: `group` becomes the field's label (original group kept in `team`). */
export function regroup(records, key, defs = [], missingLabel = '—') {
  if (!key || key === 'group' || !defs.some(d => d.id === key)) return records;
  return records.map(r => ({ ...r, team: r.team ?? r.group, group: categoryOf(r, key, defs) ?? missingLabel }));
}

/**
 * Cross table of two categorical keys. Rows = A, columns = B. Missing values are counted apart.
 * @returns {{rows:string[], cols:string[], counts:number[][], rowTotals:number[], colTotals:number[], N:number, missing:{a:number,b:number,both:number}, total:number}}
 */
export function crossTab(records, keyA, keyB, defs = []) {
  const miss = { a: 0, b: 0, both: 0 };
  const pairs = [];
  for (const r of records) {
    const a = categoryOf(r, keyA, defs), b = categoryOf(r, keyB, defs);
    if (a == null && b == null) miss.both++; else if (a == null) miss.a++; else if (b == null) miss.b++; else pairs.push([a, b]);
  }
  const order = (key, vals) => { const def = defs.find(d => d.id === key); const opt = def?.type === 'select' ? def.options.map(o => o.label) : [];
    return [...new Set(vals)].sort((x, y) => { const i = opt.indexOf(x), j = opt.indexOf(y); return (i < 0 ? 1e9 : i) - (j < 0 ? 1e9 : j) || String(x).localeCompare(String(y)); }); };
  const rows = order(keyA, pairs.map(p => p[0])), cols = order(keyB, pairs.map(p => p[1]));
  const counts = rows.map(() => cols.map(() => 0));
  for (const [a, b] of pairs) counts[rows.indexOf(a)][cols.indexOf(b)]++;
  const rowTotals = counts.map(r => r.reduce((s, x) => s + x, 0)), colTotals = cols.map((_, j) => counts.reduce((s, r) => s + r[j], 0));
  return { rows, cols, counts, rowTotals, colTotals, N: pairs.length, missing: miss, total: records.length };
}

/** Athlete-level keys: birth date + every athlete-scope field. */
export const athleteKeys = defs => ['birth_date', ...defs.filter(d => d.scope === 'athlete').map(d => 'f:' + d.id)];
const getKey = (r, k) => (k === 'birth_date' ? r.birth_date : r.fields?.[k.slice(2)]) ?? null;

/**
 * Conflicting athlete-level values between incoming records and the project, or inside the
 * incoming set. Each conflict needs an explicit decision before anything is overwritten.
 * @returns {{athlete_id:string, key:string, existing:any, incoming:any[]}[]}
 */
export function athleteConflicts(incoming, existing, defs = []) {
  const keys = athleteKeys(defs), out = [];
  const byId = (list) => { const m = new Map(); for (const r of list) { if (!m.has(r.athlete_id)) m.set(r.athlete_id, []); m.get(r.athlete_id).push(r); } return m; };
  const E = byId(existing), I = byId(incoming);
  for (const [id, rs] of I) for (const k of keys) {
    const inc = [...new Set(rs.map(r => getKey(r, k)).filter(v => v != null && v !== '').map(String))];
    const ex = [...new Set((E.get(id) ?? []).map(r => getKey(r, k)).filter(v => v != null && v !== '').map(String))];
    if (inc.length > 1 || (inc.length === 1 && ex.length && !ex.includes(inc[0])) || ex.length > 1) out.push({ athlete_id: id, key: k, existing: ex[0] ?? null, existingAll: ex, incoming: inc });
  }
  return out;
}

/** Set an athlete-level value on every record of that athlete (birth date or athlete-scope field). */
export function setAthleteValue(records, athleteId, key, value) {
  for (const r of records) if (r.athlete_id === athleteId) {
    if (key === 'birth_date') r.birth_date = value || null;
    else { r.fields ??= {}; if (value == null || value === '') delete r.fields[key.slice(2)]; else r.fields[key.slice(2)] = value; }
  }
}
/** Athlete-level values already known for an athlete (used to pre-fill a new visit). */
export function athleteProfile(records, athleteId, defs = []) {
  const out = {};
  for (const k of athleteKeys(defs)) { const v = records.filter(r => r.athlete_id === athleteId).map(r => getKey(r, k)).find(x => x != null && x !== ''); if (v != null) out[k] = v; }
  return out;
}
