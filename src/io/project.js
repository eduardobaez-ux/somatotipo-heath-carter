// Local project files (.somaproj, JSON) and unified tabular import (CSV / XLSX).
// SPDX-License-Identifier: MIT
import { MEASURES } from '../core/somatotype.js';
import { validateRecord, validateStored } from '../core/model.js';
import { tableToRaw } from '../core/headers.js';
import { screenBatch } from '../core/duplicates.js';
import { migrateProject } from '../core/fields.js';
import { parseCSV } from './csv.js';
import { readXlsx } from './xlsx.js';
import { parseSoma, parseSomaExportText } from './soma.js';
import { isSomaHeader, tableToSomaEntries, somaRowsToEntries, groupSourceSummary } from './somaformat.js';

export const PROJECT_FORMAT = 'somatotipo-project';
export const PROJECT_VERSION = 2; // 2: birth date, reported age and project fields (version 1 files still open)

/** Fields persisted per record: identification + original measurements + review flags. Derived values are recomputed on load. */
const KEEP = ['uid', 'athlete_id', 'group', 'date', 'visit', 'birth_date', 'age_reported', 'fields', 'source', 'review', 'reviewed', 'componentSource', 'stored', 'extra'];
// `position` is no longer stored: it lives in the project field with role 'position' (migrated on load).

export function serializeProject({ records, settings, appVersion }) {
  return JSON.stringify({
    format: PROJECT_FORMAT, version: PROJECT_VERSION, app_version: appVersion, saved: new Date().toISOString(),
    records: records.map(r => ({ ...Object.fromEntries(KEEP.map(k => [k, r[k]])), measures: r.measures ? { ...r.measures } : null })),
    settings,
  }, null, 1);
}

/** @returns {{records:object[], settings:object, problems:string[]}} */
export function parseProject(text, opt = {}) {
  let o;
  try { o = JSON.parse(text); } catch { throw new Error('project_not_json'); }
  if (o?.format !== PROJECT_FORMAT) throw new Error('project_wrong_format');
  if (!(o.version <= PROJECT_VERSION)) throw new Error('project_newer_version');
  const problems = [], records = [];
  const settings = o.settings ?? {};
  const fieldDefs = settings.fieldDefs ?? [];
  for (const r of o.records ?? []) {
    const raw = { athlete_id: r.athlete_id, group: r.group, date: r.date, visit: r.visit, position: r.position, extra: r.extra,
      birth_date: r.birth_date, age_reported: r.age_reported, fields: r.fields, ...(r.measures ?? {}) };
    const v = r.componentSource === 'stored' ? validateStored(raw, r.stored ?? {}, { fieldDefs }) : validateRecord(raw, { ...opt, fieldDefs });
    if (!v.ok) { problems.push(r.uid ?? r.athlete_id); continue; }
    records.push({ ...v.record, uid: r.uid, source: r.source, review: r.review ?? [], reviewed: !!r.reviewed, ...(r.stored ? { stored: r.stored } : {}) });
  }
  migrateProject(records, settings, { positionName: opt.positionName });
  return { records, settings, problems, version: o.version };
}

/** Decode text from bytes: UTF-8, falling back to Windows-1252 when invalid. */
export function decodeText(bytes) {
  const u = new TextDecoder('utf-8').decode(bytes);
  return u.includes('�') ? new TextDecoder('windows-1252').decode(bytes) : u;
}

const isXlsx = (name, bytes) => /\.xlsx$/i.test(name) || (bytes[0] === 0x50 && bytes[1] === 0x4B);

/**
 * Read a CSV or XLSX file into validated records + diagnostics (same validator as manual entry).
 * @returns {Promise<{format:string, sheet?:string, header:object, results:object[]}>}
 */
export async function readTabular(name, bytes, existing = [], opt = {}) {
  let table, format, sheet;
  if (isXlsx(name, bytes)) {
    const { sheets } = await readXlsx(bytes);
    const pick = sheets.find(s => s.rows.length && tableToRaw(s.rows, opt).header.missing.length === 0) ?? sheets[0];
    if (!pick) throw new Error('xlsx_no_sheets');
    table = pick.rows; format = 'xlsx'; sheet = pick.name;
  } else { table = parseCSV(decodeText(bytes)); format = 'csv'; }
  return { format, sheet, table, ...validateTable(table, existing, opt) };
}

/**
 * Validate an already-read table (first row = header) with an optional manual column mapping.
 * Used again when the user reassigns columns in the preview.
 * @param {{fieldDefs?:object[], mapping?:object, heightCorrected?:boolean}} opt
 */
export function validateTable(table, existing = [], opt = {}) {
  const { raw, header } = tableToRaw(table, opt);
  const results = raw.map(r => ({ raw: r, row: r._row, ...validateRecord(r, opt) }));
  const ok = results.filter(r => r.ok);
  const dups = screenBatch(ok.map(r => ({ ...r.record, _row: r.row })), existing);
  ok.forEach((r, i) => { r.dups = dups[i]; });
  results.forEach(r => { r.dups ??= []; });
  return { header, results };
}

/**
 * Read any supported input and decide its structure.
 *   format: 'auto' (default) | 'template' (raw measurements, app columns) | 'somatotype' (SOMATOTYPE output)
 * For 'somatotype' the entries are returned unconverted: the caller converts them with
 * convertSomaEntries() using the options chosen by the user (group column, ID mode, components).
 */
export async function readInput(name, bytes, existing = [], { format = 'auto', ...opt } = {}) {
  if (/\.soma$/i.test(name) || (bytes[0] === 0x52 && bytes[1] === 0x45 && bytes[2] === 0x56 && bytes[3] === 0x4F)) {
    const { rows } = parseSoma(bytes);
    const entries = somaRowsToEntries(rows);
    return { kind: 'somatotype', format: 'soma', entries, unknown: [], sources: groupSourceSummary(entries) };
  }
  let table, fmt, sheet;
  if (isXlsx(name, bytes)) {
    const { sheets } = await readXlsx(bytes);
    const pick = sheets.find(s => s.rows.length && (isSomaHeader(s.rows[0] ?? []) || tableToRaw(s.rows).header.missing.length === 0)) ?? sheets[0];
    if (!pick) throw new Error('xlsx_no_sheets');
    table = pick.rows; fmt = 'xlsx'; sheet = pick.name;
  } else {
    const text = decodeText(bytes);
    const first = text.split(/\r?\n/, 1)[0] ?? '';
    if (first.includes('\t') && isSomaHeader(first.split('\t'))) {
      const entries = somaRowsToEntries(parseSomaExportText(text), 2);
      return { kind: 'somatotype', format: 'txt', entries, unknown: [], sources: groupSourceSummary(entries) };
    }
    table = parseCSV(text); fmt = 'csv';
  }
  const soma = format === 'somatotype' || (format === 'auto' && isSomaHeader(table[0] ?? []));
  if (soma) {
    const { entries, unknown } = tableToSomaEntries(table);
    return { kind: 'somatotype', format: fmt, sheet, entries, unknown, sources: groupSourceSummary(entries) };
  }
  return { kind: 'template', ...(await readTabular(name, bytes, existing, opt)) };
}

/** Rows for the error report (row, athlete, field, code, value). Messages are added by the UI in the export language. */
export function problemRows(results) {
  const out = [];
  for (const r of results) {
    const id = r.raw?.athlete_id ?? '';
    for (const e of r.errors) out.push({ row: r.row, athlete_id: id, level: 'error', field: e.field, code: e.code, value: e.value ?? '' });
    for (const w of r.warnings) out.push({ row: r.row, athlete_id: id, level: 'warning', field: w.field, code: w.code, value: w.value ?? '' });
    for (const d of r.dups) out.push({ row: r.row, athlete_id: id, level: 'review', field: 'athlete_id', code: d.code, value: '', ref_row: d.where === 'dup_file' ? d.row : null, where: d.where, group: d.group ?? '' });
  }
  return out;
}

export const MEASURE_KEYS = MEASURES.map(m => m.key);
