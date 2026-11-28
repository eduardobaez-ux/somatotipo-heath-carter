// Master Excel template configurable per project: «Evaluaciones» (one row per assessment),
// «Diccionario» (meaning, type, format, units and accepted options of every column) and a hidden
// «Listas» sheet that feeds the drop-down lists of categorical fields.
// Headers end with the stable key between brackets («Talla (cm) [height_cm]», «Estilo de lucha
// [bjj_style]»), so the importer recognises the app's own columns even after the visible text
// changes. SPDX-License-Identifier: MIT
import { MEASURES } from '../core/somatotype.js';
import { REQUIRED, RANGES, AGE_RANGE } from '../core/model.js';
import { sortedDefs } from '../core/fields.js';

const IDENTITY = ['athlete_id', 'group', 'date', 'visit'];
const MEASURE_KEYS = MEASURES.map(m => m.key);
export const TEMPLATE_ROWS = 1000;   // rows prepared with validation lists
const colName = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

/** Optional columns the user can add: birth date, reported age and every active project field. */
export function optionalColumns(defs = []) {
  return ['birth_date', 'age_reported', ...sortedDefs(defs, { activeOnly: true }).map(d => 'f:' + d.id)];
}
/** Default configuration: birth date + active fields, in field order. */
export const defaultTemplateCfg = defs => ({ optional: ['birth_date', ...sortedDefs(defs, { activeOnly: true }).map(d => 'f:' + d.id)] });

/** Ordered columns: identification (required) → chosen optional columns → the 10 measures (required). */
export function templateColumns(cfg, defs = []) {
  const avail = new Set(optionalColumns(defs));
  const opt = (cfg?.optional ?? []).filter(k => avail.has(k));
  return [...IDENTITY, ...opt, ...MEASURE_KEYS].map(key => ({ key, required: REQUIRED.includes(key), def: key.startsWith('f:') ? defs.find(d => d.id === key.slice(2)) : null }));
}

/**
 * @param {{optional:string[]}} cfg
 * @param {object[]} defs project field definitions
 * @param {Function} T translator (export language)
 * @returns {{name:string, rows:any[][]}[]} sheets for writeXlsx()
 */
export function buildMasterTemplate(cfg, defs, T) {
  const cols = templateColumns(cfg, defs);
  const unit = k => MEASURES.find(m => m.key === k)?.unit ?? '';
  const label = c => c.def ? c.def.name : unit(c.key) ? `${T(c.key)} (${unit(c.key)})` : T(c.key);
  const header = cols.map(c => `${label(c)}${c.required ? ' *' : ''} [${c.key.startsWith('f:') ? c.key.slice(2) : c.key}]`);
  // hidden sheet with the options of each categorical field (one column per field)
  const lists = cols.filter(c => c.def?.type === 'select');
  const listRows = [lists.map(c => c.def.name)];
  const maxOpt = Math.max(0, ...lists.map(c => c.def.options.length));
  for (let i = 0; i < maxOpt; i++) listRows.push(lists.map(c => c.def.options[i]?.label ?? null));
  const validations = lists.map((c, j) => {
    const ci = cols.indexOf(c), L = colName(j), n = c.def.options.length;
    return n ? { sqref: `${colName(ci)}2:${colName(ci)}${TEMPLATE_ROWS + 1}`, list: `Listas!$${L}$2:$${L}$${n + 1}`, title: c.def.name, prompt: T('tpl_prompt_list') } : null;
  }).filter(Boolean);
  const colStyles = {};
  cols.forEach((c, i) => { if (c.key === 'date' || c.key === 'birth_date') colStyles[i] = 'date'; });
  // dictionary
  const typeOf = c => c.def ? T('ft_' + c.def.type) : ['date', 'birth_date'].includes(c.key) ? T('ft_date') : ['athlete_id', 'group'].includes(c.key) ? T('ft_text') : T('ft_number');
  const fmt = c => {
    if (c.key === 'date' || c.key === 'birth_date') return T('tpl_fmt_date');
    if (c.key === 'visit') return T('tpl_fmt_visit');
    if (c.key === 'age_reported') return T('tpl_fmt_age', { a: AGE_RANGE.hard[0], b: AGE_RANGE.hard[1] });
    if (RANGES[c.key]) return `${unit(c.key)} · ${T('tpl_fmt_decimal')}`;
    if (c.def?.type === 'number') return T('tpl_fmt_decimal');
    return '';
  };
  const desc = c => c.def ? T(c.def.scope === 'athlete' ? 'tpl_desc_field_athlete' : 'tpl_desc_field_visit') + (c.def.sensitive ? ' ' + T('tpl_desc_sensitive') : '') : T('tpl_desc_' + c.key, {}) === 'tpl_desc_' + c.key ? T(c.key) : T('tpl_desc_' + c.key);
  const opts = c => c.def?.type === 'select' ? c.def.options.map(o => o.label).join(' | ') : '';
  const range = c => RANGES[c.key] ? `${T('tpl_rejected')} ${RANGES[c.key].hard[0]}–${RANGES[c.key].hard[1]}; ${T('tpl_review')} ${RANGES[c.key].soft[0]}–${RANGES[c.key].soft[1]}` : '';
  const dict = [[T('tpl_d_col'), T('tpl_d_key'), T('tpl_d_desc'), T('tpl_d_type'), T('tpl_d_format'), T('tpl_d_req'), T('tpl_d_options'), T('tpl_d_range')],
    ...cols.map((c, i) => [header[i], c.key.startsWith('f:') ? c.key.slice(2) : c.key, desc(c), typeOf(c), fmt(c), c.required ? T('yes') : T('no'), opts(c), range(c)]),
    [], [T('tpl_note_rows')], [T('tpl_note_ids')], [T('tpl_note_age')], [T('tpl_note_lists')]];
  return [
    { name: T('tpl_sheet_eval'), rows: [header], widths: header.map(h => Math.min(34, Math.max(12, h.length * 0.9))), colStyles, validations },
    { name: T('tpl_sheet_dict'), rows: dict, widths: [34, 16, 48, 14, 30, 11, 40, 34], freeze: true },
    ...(lists.length ? [{ name: 'Listas', rows: listRows, hidden: true, boldHeader: true, freeze: false }] : []),
  ];
}
