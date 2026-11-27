#!/usr/bin/env node
// Reproducible audit of a SOMATOTYPE database (.soma documents and/or the program's .txt exports).
//
//   node tools/audit.mjs <folder-or-file> [--out private/audit] [--salt-file private/audit/salt.txt]
//
// Reads the originals READ-ONLY. Writes to --out (default private/audit, git-ignored):
//   report.json / report.md      aggregated results only (safe to share)
//   discrepancies.csv            per-record mismatches with pseudonymised IDs (local only)
//   records_all_rows.csv         every dated row in the app's interchange format (pseudonymised)
//   records_unique.csv           one row per distinct assessment (see rules) for analyses
// Names never leave the machine: IDs are HMAC-SHA256(salt, normalised full name), first 10 hex.
// SPDX-License-Identifier: MIT
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseSoma, parseSomaExportText, SOMA_FIELDS } from '../src/io/soma.js';
import { validateRecord, COLUMNS } from '../src/core/model.js';
import { somatotype, round, MEASURES } from '../src/core/somatotype.js';
import { classify } from '../src/core/classify.js';
import { toCSV } from '../src/io/csv.js';

const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version;
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const input = args.find(a => !a.startsWith('--') && args[args.indexOf(a) - 1]?.startsWith('--') !== true);
if (!input) { console.error('usage: node tools/audit.mjs <folder-or-file> [--out dir] [--salt-file file]'); process.exit(2); }
const OUT = opt('--out', 'private/audit');
fs.mkdirSync(OUT, { recursive: true });
const saltFile = opt('--salt-file', path.join(OUT, 'salt.txt'));
if (!fs.existsSync(saltFile)) fs.writeFileSync(saltFile, crypto.randomBytes(32).toString('hex') + '\n', { mode: 0o600 });
const SALT = fs.readFileSync(saltFile, 'utf8').trim();

// ---------------------------------------------------------------- rules (reported verbatim)
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const RULES = {
  identity: 'athlete = normalised first + last name (accents, case and punctuation ignored); pseudonym = HMAC-SHA256(salt, name)[0:10]. Names are not used for deduplication.',
  date: 'test day/month/year → ISO date; rows with a missing or impossible date are rejected (no imputation).',
  measures: 'the 10 measures go through the same validator as the app (hard range → rejected; soft range → review).',
  group: 'group = country label after explicit mapping {Brazil → Brasil}; variants are reported.',
  position: 'position = "guardero" or "pasador" when the sport label contains it (e.g. "BJJ-guardero" → guardero); otherwise empty. Raw labels are reported.',
  visit: 'visit number = rank of the distinct test dates of each athlete across all documents.',
  duplicates: 'same athlete + date: identical measures and labels → exact duplicate (cross-document copy); identical measures, different group/position/sport label → same assessment with different label; different measures → conflicting records (review). Same athlete, identical 10 measures on a DIFFERENT date → suspected copy with altered date (review; not a follow-up). Different date and different measures → legitimate follow-up.',
  unique_set: 'records_unique.csv keeps one row per (athlete, identical 10 measures). Among copies, the earliest test date is kept (assumption: later dates are re-entry dates; reported as an ambiguity); when labels differ, the row with a guardero/pasador position is preferred, then the first document in alphabetical order. Conflicting records (same date, different measures) are all kept.',
  agreement: 'engine (Carter 2002, height-corrected endomorphy, full precision) vs components stored by SOMATOTYPE: agreement = equal after rounding to 1 decimal; tolerance = |difference| ≤ 0.05.',
};
const GROUP_MAP = { brazil: 'Brasil', brasil: 'Brasil', chile: 'Chile' };
const pseudo = name => 'A' + crypto.createHmac('sha256', SALT).update(norm(name)).digest('hex').slice(0, 10);

// ---------------------------------------------------------------- read sources
const files = fs.statSync(input).isDirectory() ? fs.readdirSync(input).sort().map(f => path.join(input, f)) : [input];
const somaFiles = files.filter(f => /\.soma$/i.test(f)), txtFiles = files.filter(f => /\.txt$/i.test(f));
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const sources = [];
const rows = [];
for (const f of somaFiles) {
  const b = new Uint8Array(fs.readFileSync(f));
  const { rows: rs, fieldCounts, magic } = parseSoma(b);
  sources.push({ file: path.basename(f), kind: 'soma', format: magic, bytes: b.length, sha256: sha(f), rows: rs.length, fields_per_row: fieldCounts });
  rs.forEach(r => rows.push({ ...r, _doc: path.basename(f, '.soma') }));
}
const txt = [];
for (const f of txtFiles) {
  const rs = parseSomaExportText(fs.readFileSync(f, 'latin1'));
  sources.push({ file: path.basename(f), kind: 'somatotype_txt_export', bytes: fs.statSync(f).size, sha256: sha(f), rows: rs.length });
  txt.push(...rs.map(r => ({ ...r, _doc: path.basename(f) })));
}

// ---------------------------------------------------------------- reader verification (.soma vs .txt export)
const rowKey = r => [norm(r.first_name), norm(r.last_name), +r.test_year || '', +r.test_month || '', +r.test_day || ''].join('|');
const readerCheck = { txt_rows: txt.length, matched: 0, identical: 0, differing: 0, unmatched: 0, differing_fields: {} };
if (txt.length) {
  const somaByKey = new Map();
  for (const r of rows) { const k = rowKey(r); if (!somaByKey.has(k)) somaByKey.set(k, []); somaByKey.get(k).push(r); }
  const numeq = (a, b) => (a === b) || (a !== '' && b !== '' && !isNaN(+a) && !isNaN(+b) && +a === +b);
  for (const t of txt) {
    const cands = somaByKey.get(rowKey(t)) ?? [];
    if (!cands.length) { readerCheck.unmatched++; continue; }
    readerCheck.matched++;
    // pick the candidate with fewest differing fields
    let best = null;
    for (const c of cands) { const d = SOMA_FIELDS.filter(k => !numeq(String(t[k]).trim(), String(c[k]).trim())); if (!best || d.length < best.length) best = d; }
    if (best.length) { readerCheck.differing++; for (const k of best) readerCheck.differing_fields[k] = (readerCheck.differing_fields[k] ?? 0) + 1; } else readerCheck.identical++;
  }
}

// ---------------------------------------------------------------- per-row validation
const pad = n => String(n).padStart(2, '0');
const audit = { read: rows.length, rejected: 0, usable: 0, review: 0, reasons: {}, review_reasons: {}, labels: { country: {}, sport: {}, gender: {} } };
const bump = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
const recs = [];
for (const r of rows) {
  bump(audit.labels.country, r.country || '(empty)'); bump(audit.labels.sport, r.sport || '(empty)'); bump(audit.labels.gender, r.gender || '(empty)');
  const name = `${r.first_name} ${r.last_name}`;
  const y = +r.test_year, m = +r.test_month, d = +r.test_day;
  const date = y && m && d ? `${y}-${pad(m)}-${pad(d)}` : '';
  const role = /guardero/i.test(r.sport) ? 'guardero' : /pasador/i.test(r.sport) ? 'pasador' : '';
  const raw = { athlete_id: pseudo(name), group: GROUP_MAP[norm(r.country)] ?? (r.country || ''), date, visit: 1, position: role,
    ...Object.fromEntries(MEASURES.map(mm => [mm.key, r[mm.key]])) };
  const v = validateRecord(raw);
  const rec = { raw, v, doc: r._doc, name, sport: r.sport, stored: { endo: r.ref_endo, meso: r.ref_meso, ecto: r.ref_ecto, hwr: r.ref_hwr, category: r.ref_category, x: r.ref_x, y: r.ref_y } };
  if (!v.ok) { audit.rejected++; for (const e of v.errors) bump(audit.reasons, `${e.field}:${e.code}`); }
  else { audit.usable++; for (const w of v.warnings) bump(audit.review_reasons, `${w.field}:${w.code}`); }
  recs.push(rec);
}

// ---------------------------------------------------------------- duplicates and visits (usable rows)
const ok = recs.filter(r => r.v.ok);
const measKey = r => MEASURES.map(m => r.v.record.measures[m.key]).join('|');
const labelKey = r => [r.raw.group, r.raw.position, norm(r.sport)].join('|');
const byAD = new Map();
for (const r of ok) { const k = `${r.raw.athlete_id}|${r.raw.date}`; if (!byAD.has(k)) byAD.set(k, []); byAD.get(k).push(r); }
const dup = { exact_duplicate_rows: 0, same_assessment_other_label_rows: 0, conflicting_rows: 0, groups_exact: 0, groups_other_label: 0, groups_conflict: 0,
  same_measures_other_date_groups: 0, same_measures_other_date_rows: 0, date_shift_days: {} };
for (const list of byAD.values()) {
  if (list.length < 2) continue;
  const meas = new Set(list.map(measKey));
  if (meas.size > 1) { dup.groups_conflict++; dup.conflicting_rows += list.length; list.forEach(r => (r.flag = 'conflicting_same_date')); continue; }
  const labels = new Set(list.map(labelKey));
  if (labels.size === 1) { dup.groups_exact++; dup.exact_duplicate_rows += list.length - 1; list.slice(1).forEach(r => (r.flag = 'exact_duplicate')); }
  else { dup.groups_other_label++; dup.same_assessment_other_label_rows += list.length - 1; list.forEach(r => (r.flagLabel = true)); }
}
// same athlete, identical measures, different dates → suspected copies with altered date
const byAM = new Map();
for (const r of ok) { const k = `${r.raw.athlete_id}|${measKey(r)}`; if (!byAM.has(k)) byAM.set(k, []); byAM.get(k).push(r); }
for (const list of byAM.values()) {
  const dates = [...new Set(list.map(r => r.raw.date))].sort();
  if (dates.length < 2) continue;
  dup.same_measures_other_date_groups++; dup.same_measures_other_date_rows += list.filter(r => r.raw.date !== dates[0]).length;
  const span = Math.round((Date.parse(dates.at(-1)) - Date.parse(dates[0])) / 864e5);
  dup.date_shift_days[span] = (dup.date_shift_days[span] ?? 0) + 1;
  list.forEach(r => { if (!r.flag) r.flag = 'identical_measures_other_date'; });
}
// unique assessments: one per (athlete, identical measures); earliest date; prefer specific position label
const unique = [];
for (const list of byAM.values()) unique.push(list.slice().sort((a, b) => a.raw.date.localeCompare(b.raw.date) || (b.raw.position ? 1 : 0) - (a.raw.position ? 1 : 0) || a.doc.localeCompare(b.doc))[0]);
unique.sort((a, b) => a.raw.athlete_id.localeCompare(b.raw.athlete_id) || a.raw.date.localeCompare(b.raw.date));
// visits: rank of distinct dates per athlete (all rows: every date seen; unique set: dates of distinct assessments)
const rankVisits = (set, prop) => {
  const by = new Map();
  for (const r of set) { if (!by.has(r.raw.athlete_id)) by.set(r.raw.athlete_id, new Set()); by.get(r.raw.athlete_id).add(r.raw.date); }
  for (const r of set) r[prop] = [...by.get(r.raw.athlete_id)].sort().indexOf(r.raw.date) + 1;
  return by;
};
rankVisits(ok, 'visitAll');
const datesU = rankVisits(unique, 'visitUnique');
const athletes = datesU.size, followUps = [...datesU.values()].filter(x => x.size > 1).length;

audit.review = ok.filter(r => r.v.warnings.length || r.flag || r.flagLabel).length;

// ---------------------------------------------------------------- engine vs SOMATOTYPE
const comps = ['endo', 'meso', 'ecto'];
function agreement(set) {
  const res = { comparable: 0, all_three_agree: 0, per_component: {} };
  for (const c of [...comps, 'hwr', 'category']) res.per_component[c] = { comparable: 0, agree_1dp: 0, within_tol: 0, max_abs_error: 0, discrepancies: 0, causes: {} };
  const disc = [];
  for (const r of set) {
    const st = r.stored; if (comps.some(c => st[c] === '' || isNaN(+st[c]))) continue;
    res.comparable++;
    const m = r.v.record.measures, e = somatotype(m), eNoHC = somatotype(m, { heightCorrected: false });
    let all = true;
    for (const c of comps) {
      const P = res.per_component[c]; P.comparable++;
      const diff = e[c] - +st[c], a = round(e[c], 1) === +st[c];
      P.max_abs_error = Math.max(P.max_abs_error, Math.abs(diff));
      if (Math.abs(diff) <= 0.05 + 1e-9) P.within_tol++;
      if (a) { P.agree_1dp++; continue; }
      all = false; P.discrepancies++;
      let cause = Math.abs(diff) <= 0.05 + 1e-9 ? 'rounding_boundary' : 'unexplained';
      if (c === 'endo' && round(eNoHC.endo, 1) === +st.endo) cause = 'stored_endo_without_height_correction';
      if (e.flags.length) cause += '+floor_rule';
      P.causes[cause] = (P.causes[cause] ?? 0) + 1;
      disc.push({ athlete: r.raw.athlete_id, date: r.raw.date, document: r.doc, component: c, engine: +e[c].toFixed(4), engine_no_height_corr: c === 'endo' ? +eNoHC.endo.toFixed(4) : '', stored: +st[c], diff: +diff.toFixed(4), cause });
    }
    if (all) res.all_three_agree++;
    const H = res.per_component.hwr; if (st.hwr !== '') { H.comparable++; const d = Math.abs(e.hwr - +st.hwr); H.max_abs_error = Math.max(H.max_abs_error, d); if (round(e.hwr, 2) === +st.hwr) H.agree_1dp++; else H.discrepancies++; if (d <= 0.005 + 1e-9) H.within_tol++; }
    const K = res.per_component.category; if (st.category) { K.comparable++; const k = classify(+st.endo, +st.meso, +st.ecto).replace(/_/g, ' '); if (k === st.category.trim().toLowerCase().replace(/-/g, ' ').replace(/_/g, ' ') || k === st.category.trim().toLowerCase().replace(/ /g, ' ')) K.agree_1dp++; else K.discrepancies++; }
  }
  for (const P of Object.values(res.per_component)) P.max_abs_error = +P.max_abs_error.toFixed(4);
  return { res, disc };
}
const A_all = agreement(ok), A_unique = agreement(unique);

// ---------------------------------------------------------------- outputs
const toRow = (r, visitProp) => COLUMNS.map(k => k === 'visit' ? r[visitProp] : (r.raw[k] ?? ''));
fs.writeFileSync(path.join(OUT, 'records_all_rows.csv'), toCSV([COLUMNS, ...ok.map(r => toRow(r, 'visitAll'))]));
fs.writeFileSync(path.join(OUT, 'records_unique.csv'), toCSV([COLUMNS, ...unique.map(r => toRow(r, 'visitUnique'))]));
const D = A_unique.disc;
fs.writeFileSync(path.join(OUT, 'discrepancies.csv'), toCSV([['athlete', 'date', 'document', 'component', 'engine', 'engine_no_height_corr', 'stored', 'diff', 'cause'], ...D.map(d => Object.values(d))]));
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
const report = {
  tool: 'tools/audit.mjs', app_version: VERSION, run: new Date().toISOString(), node: process.version,
  sources, rules: RULES, reader_check: readerCheck,
  counts: { rows_read: audit.read, rejected: audit.rejected, usable: audit.usable, usable_pending_review: audit.review,
    reconciled: audit.read === audit.rejected + audit.usable, rejection_reasons: audit.reasons, review_reasons: audit.review_reasons,
    unique_assessments: unique.length, athletes, athletes_with_follow_up: followUps },
  duplicates: dup, labels: audit.labels,
  agreement_all_usable_rows: A_all.res, agreement_unique_assessments: A_unique.res,
};
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
const pc = (a, b) => b ? `${a}/${b} (${(100 * a / b).toFixed(1)} %)` : '–';
const md = [];
md.push(`# Auditoría de la base de somatotipo (resultados agregados)`, '', `Herramienta: \`tools/audit.mjs\` · app v${VERSION} · ${report.run.slice(0, 10)} · Node ${process.version}`, '');
md.push('## Fuentes (solo lectura)', '', '| Archivo | Tipo | Filas | SHA-256 |', '|---|---|---|---|', ...sources.map(s => `| ${s.file} | ${s.kind}${s.format ? ` (${s.format})` : ''} | ${s.rows} | \`${s.sha256.slice(0, 16)}…\` |`), '');
md.push('## Recuentos', '', `- Filas leídas: **${audit.read}** = rechazadas ${audit.rejected} + utilizables ${audit.usable} (${report.counts.reconciled ? 'reconciliado' : 'NO reconciliado'}).`,
  `- Utilizables pendientes de revisión: ${audit.review}.`, `- Evaluaciones distintas: ${unique.length}; atletas: ${athletes}; con seguimiento (≥ 2 fechas): ${followUps}.`, '',
  '| Motivo de rechazo | n |', '|---|---|', ...Object.entries(audit.reasons).map(([k, v]) => `| ${k} | ${v} |`), '',
  '| Motivo de revisión (advertencias del validador) | n |', '|---|---|', ...Object.entries(audit.review_reasons).map(([k, v]) => `| ${k} | ${v} |`), '');
md.push('## Duplicados (ninguno se elimina automáticamente)', '', `| Clase | Conjuntos atleta-fecha | Filas extra |`, '|---|---|---|',
  `| Duplicado exacto (copia entre documentos) | ${dup.groups_exact} | ${dup.exact_duplicate_rows} |`,
  `| Misma evaluación, distinta etiqueta | ${dup.groups_other_label} | ${dup.same_assessment_other_label_rows} |`,
  `| Conflicto (misma fecha, medidas distintas) | ${dup.groups_conflict} | ${dup.conflicting_rows} |`,
  `| Medidas idénticas en otra fecha (copia con fecha cambiada, sospecha) | ${dup.same_measures_other_date_groups} | ${dup.same_measures_other_date_rows} |`, '',
  `Desfase entre fechas de las copias (días: conjuntos): ${Object.entries(dup.date_shift_days).map(([k, v]) => `${k}: ${v}`).join(', ') || '—'}.`, '');
md.push('## Etiquetas observadas', '', `- País: ${Object.entries(audit.labels.country).map(([k, v]) => `${k} (${v})`).join(', ')}`,
  `- Deporte/posición: ${Object.entries(audit.labels.sport).map(([k, v]) => `${k} (${v})`).join(', ')}`, `- Sexo: ${Object.entries(audit.labels.gender).map(([k, v]) => `${k} (${v})`).join(', ')}`, '');
if (txt.length) md.push('## Verificación del lector `.soma` frente a la exportación `.txt`', '',
  `Filas del .txt: ${readerCheck.txt_rows}; emparejadas por nombre y fecha: ${readerCheck.matched}; idénticas en los 35 campos: ${readerCheck.identical}; con diferencias: ${readerCheck.differing} (${Object.entries(readerCheck.differing_fields).map(([k, v]) => `${k}: ${v}`).join(', ') || '—'}); sin pareja: ${readerCheck.unmatched}.`, '');
const agrTable = A => ['| Componente | Comparables | Concordancia a 1 decimal | Dentro de ±0,05 | Error abs. máx. | Discrepancias | Causa probable |', '|---|---|---|---|---|---|---|',
  ...comps.map(c => { const P = A.per_component[c]; return `| ${c} | ${P.comparable} | ${pc(P.agree_1dp, P.comparable)} | ${pc(P.within_tol, P.comparable)} | ${P.max_abs_error} | ${P.discrepancies} | ${Object.entries(P.causes).map(([k, v]) => `${k}: ${v}`).join('; ') || '—'} |`; }),
  `| HWR (2 decimales) | ${A.per_component.hwr.comparable} | ${pc(A.per_component.hwr.agree_1dp, A.per_component.hwr.comparable)} | ${pc(A.per_component.hwr.within_tol, A.per_component.hwr.comparable)} | ${A.per_component.hwr.max_abs_error} | ${A.per_component.hwr.discrepancies} | — |`,
  `| Categoría (desde componentes almacenados) | ${A.per_component.category.comparable} | ${pc(A.per_component.category.agree_1dp, A.per_component.category.comparable)} | — | — | ${A.per_component.category.discrepancies} | — |`,
  '', `Evaluaciones con los tres componentes concordantes a 1 decimal: ${pc(A.all_three_agree, A.comparable)}.`];
md.push('## Concordancia del motor con SOMATOTYPE', '', '### Evaluaciones distintas', '', ...agrTable(A_unique.res), '', '### Todas las filas utilizables (incluye copias entre documentos)', '', ...agrTable(A_all.res), '');
md.push('## Reglas aplicadas', '', ...Object.entries(RULES).map(([k, v]) => `- **${k}**: ${v}`), '');
md.push('## Salidas locales (no publicar)', '', '- `discrepancies.csv` (ID seudonimizado), `records_all_rows.csv`, `records_unique.csv`, `salt.txt`.', '');
fs.writeFileSync(path.join(OUT, 'report.md'), md.join('\n'));
console.log(md.join('\n'));
