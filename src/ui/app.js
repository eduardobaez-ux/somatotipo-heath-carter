// Application controller. SPDX-License-Identifier: MIT
import { MEASURES } from '../core/somatotype.js';
import { COLUMNS, REQUIRED, validateRecord, newUid, RANGES } from '../core/model.js';
import { makeIndex, check } from '../core/duplicates.js';
import { onePerAthlete } from '../core/select.js';
import { compareGroups } from '../core/compare.js';
import { masterComparison } from '../core/master.js';
import { categoryTable, categoryChiSquare } from '../core/categories.js';
import { CAT_COLOR } from './catcolors.js';
import { meanSomatotype } from '../core/stats.js';
import { toXY } from '../core/geometry.js';
import { classify, setClassificationRule, getClassificationRule } from '../core/classify.js';
import { syntheticSample } from '../core/synthetic.js';
import { toCSV } from '../io/csv.js';
import { writeXlsx } from '../io/xlsx.js';
import { readTabular, readInput, serializeProject, parseProject, problemRows } from '../io/project.js';
import { convertSomaEntries, GROUP_SOURCES } from '../io/somaformat.js';
import { loadStored, saveStored } from './storage.js';
import { makeT, fmtNum, fmtDate, fmtSoma } from './i18n.js';
import { defaultStyle, drawSymbol, drawMean, SHAPES, CLOSED, PALETTE } from './symbols.js';
import { overlapAnalysis } from '../core/overlap.js';
import { trajectory, allTrajectories, transitionMatrix } from '../core/longitudinal.js';
import { buildTables, tableToRows, tableToSheet, masterTable } from '../export/tables.js';
import { buildManifest, methodsText } from '../export/methods.js';
import { somatochartSVG } from '../export/svg2d.js';
import { chartStats, formatChartStats, figureCaption, FIG_STATS_DEFAULT } from '../export/figstats.js';
import { zoneMapSVG, zonePoints, zonePanels } from '../export/zonemap.js';
import { distributionSVG } from '../export/distchart.js';
import { composeLayout, gridPlan, panelWidthCm, letterText } from '../export/layout.js';
import { buildDocx } from '../io/docx.js';
import { zip } from '../io/zip.js';
import { pxForCm, setPngDpi, encodeTiff } from '../io/raster.js';
import { Chart2D } from './chart2d.js';
import { Chart3D } from './chart3d.js';

export const VERSION = '0.11.0';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- state
const state = {
  records: [],
  settings: { lang: 'es', exportLang: 'es', view: '2d', groupsOff: [], visit: 'all',
    showPoints: true, showMeans: true, showZones: false, showLabels: false, styles: {},
    showCircles: false, circleOpacity: 0.12, interOpacity: 0.35, meanMode: 'size_ring', grey: false,
    classPrecision: 'full', classPrecedence: 'manual' },
  editing: null, pendingImport: null,
};
state.settings.reviewOnly = false;
const persist = () => saveStored(serializeProject({ records: state.records, settings: state.settings, appVersion: VERSION }));
let t = makeT(state.settings.lang);
const tx = () => makeT(state.settings.exportLang); // export-language translator
/** Axis label options (mode + full words + abbreviations) in language T. */
const axisOpt = (T, mode = state.settings.axisMode ?? 'full') => ({ axisMode: mode,
  axisLabels: [T('endo').toUpperCase(), T('meso').toUpperCase(), T('ecto').toUpperCase()], axisShort: [T('endo_s').toUpperCase(), T('meso_s').toUpperCase(), T('ecto_s').toUpperCase()] });

// ---------------------------------------------------------------- i18n
function applyI18n() {
  t = makeT(state.settings.lang);
  document.documentElement.lang = state.settings.lang === 'en' ? 'en' : 'es';
  document.title = t('app_title');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  $('lang-ui').value = state.settings.lang; $('lang-export').value = state.settings.exportLang;
  $('ver').textContent = VERSION;
  renderMeasureFields(); renderPreview(); renderRecords(); renderFilters(); renderChart(); renderGroups(); renderCats(); renderLong();
  if (state.pendingImport) renderImportPreview();
}
$('lang-ui').addEventListener('change', e => { state.settings.lang = e.target.value; persist(); applyI18n(); });
$('lang-export').addEventListener('change', e => { state.settings.exportLang = e.target.value; persist(); });

// ---------------------------------------------------------------- tabs
const tabs = [['tab-data', 'panel-data'], ['tab-chart', 'panel-chart'], ['tab-groups', 'panel-groups'], ['tab-cats', 'panel-cats'], ['tab-long', 'panel-long'], ['tab-layout', 'panel-layout'], ['tab-export', 'panel-export']];
function selectTab(id) {
  for (const [tb, pn] of tabs) {
    const on = tb === id;
    $(tb).setAttribute('aria-selected', on); $(tb).tabIndex = on ? 0 : -1; $(pn).hidden = !on;
  }
  if (id === 'tab-chart') renderChart();
  if (id === 'tab-groups') renderGroups();
  if (id === 'tab-cats') renderCats();
  if (id === 'tab-long') renderLong();
  if (id === 'tab-layout') renderLayout();
  if (id === 'tab-export') renderExport();
}
tabs.forEach(([tb], i) => {
  $(tb).addEventListener('click', () => selectTab(tb));
  $(tb).addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const j = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
    $(tabs[j][0]).focus(); selectTab(tabs[j][0]);
  });
});

// ---------------------------------------------------------------- form
const GROUPS = [
  ['basics', ['height_cm', 'mass_kg']],
  ['skinfolds', ['triceps_mm', 'subscapular_mm', 'supraspinale_mm', 'calf_skinfold_mm']],
  ['girths', ['arm_girth_flexed_cm', 'calf_girth_cm']],
  ['breadths', ['humerus_breadth_cm', 'femur_breadth_cm']],
];
const UNIT = Object.fromEntries(MEASURES.map(m => [m.key, m.unit]));
const form = $('form');

function renderMeasureFields() {
  const keep = readForm();
  $('measure-fields').innerHTML = GROUPS.map(([g, keys]) => `
    <div class="mgroup"><h3>${esc(t(g))}</h3><div class="fields">
      ${keys.map(k => `<label for="f-${k}"><span>${esc(t(k))}</span>
        <span class="unit-input"><input id="f-${k}" name="${k}" inputmode="decimal" aria-describedby="m-${k}"
          placeholder="${RANGES[k].soft[0]}–${RANGES[k].soft[1]}"><span class="unit">${UNIT[k]}</span></span>
        <span class="field-msg" id="m-${k}"></span></label>`).join('')}
    </div></div>`).join('');
  for (const k of MEASURES.map(m => m.key)) if (keep[k] != null) form.elements[k].value = keep[k];
}
function readForm() {
  const o = {};
  for (const k of COLUMNS) { const el = form.elements[k]; if (el) o[k] = el.value; }
  return o;
}
function fieldMessages(v, { showMissing }) {
  for (const k of COLUMNS) {
    const el = form.elements[k]; if (!el) continue;
    const err = v.errors.find(e => e.field === k && (showMissing || e.code !== 'missing'));
    const warn = v.warnings.find(w => w.field === k);
    el.setAttribute('aria-invalid', err ? 'true' : 'false');
    el.classList.toggle('warn', !err && !!warn);
    const msg = $(`m-${k}`);
    if (msg) { msg.textContent = err ? t('err_' + err.code) : warn ? t('warn_' + warn.code) : ''; msg.className = 'field-msg' + (!err && warn ? ' w' : ''); }
  }
}
function renderPreview() {
  const v = validateRecord(readForm(), {});
  fieldMessages(v, { showMissing: false });
  const box = $('preview');
  const measuresOk = !v.errors.some(e => MEASURES.some(m => m.key === e.field));
  if (!measuresOk) { box.innerHTML = `<strong>${esc(t('preview'))}</strong><p class="note">${esc(t('preview_empty'))}</p>`; return; }
  // compute somatotype even if athlete fields are still incomplete
  const tmp = validateRecord({ ...readForm(), athlete_id: 'x', group: 'x', date: '2000-01-01', visit: 1 }, {});
  const r = tmp.record, L = state.settings.lang;
  box.innerHTML = `<strong>${esc(t('preview'))}</strong>
    <div class="soma">${esc(fmtSoma(r, L))}</div>
    <dl><dt>${esc(t('endo'))}</dt><dd>${fmtNum(r.endo, L, 2)}</dd><dt>${esc(t('hwr'))}</dt><dd>${fmtNum(r.hwr, L, 2)}</dd>
    <dt>${esc(t('meso'))}</dt><dd>${fmtNum(r.meso, L, 2)}</dd><dt>X</dt><dd>${fmtNum(r.X, L, 1)}</dd>
    <dt>${esc(t('ecto'))}</dt><dd>${fmtNum(r.ecto, L, 2)}</dd><dt>Y</dt><dd>${fmtNum(r.Y, L, 1)}</dd></dl>
    <div>${esc(t('category'))}: <strong>${esc(t('cat_' + r.category))}</strong></div>
    ${tmp.warnings.filter(w => w.code !== 'unusual').map(w => `<span class="flag">${esc(t('warn_' + w.code))}</span>`).join('')}`;
}
form.addEventListener('input', renderPreview);

function save(next) {
  const v = validateRecord(readForm(), {});
  fieldMessages(v, { showMissing: true });
  if (!v.ok) { const first = form.querySelector('[aria-invalid="true"]'); first?.focus(); $('form-status').textContent = ''; return; }
  const rec = { ...v.record, uid: state.editing ?? newUid(), source: state.editing ? (state.records.find(r => r.uid === state.editing)?.source ?? 'manual') : 'manual' };
  const dup = check(makeIndex(state.records, r => r.uid), rec, { ignoreRef: rec.uid });
  rec.review = dup ? [dup.code] : []; rec.reviewed = false;
  if (state.editing) state.records = state.records.map(r => r.uid === rec.uid ? rec : r);
  else state.records.push(rec);
  const msg = (state.editing ? t('updated_ok') : t('saved_ok')) + (dup ? ` ⚠ ${t(dup.code)} (${t('dup_existing')}).` : '');
  state.editing = null; setEditMode(false);
  persist(); renderRecords(); renderFilters(); renderChart();
  if (next) {
    for (const k of ['athlete_id', 'position', ...MEASURES.map(m => m.key)]) form.elements[k].value = '';
    renderPreview(); fieldMessages(validateRecord(readForm(), {}), { showMissing: false });
    form.elements.athlete_id.focus();
  }
  $('form-status').textContent = msg;
}
form.addEventListener('submit', e => { e.preventDefault(); save(true); });
$('btn-save').addEventListener('click', () => save(false));
$('btn-clear').addEventListener('click', () => {
  form.reset(); state.editing = null; setEditMode(false); renderPreview(); $('form-status').textContent = '';
  fieldMessages(validateRecord(readForm(), {}), { showMissing: false });
});
function setEditMode(on) {
  $('btn-save-next').textContent = on ? t('update') : t('save_next');
  $('btn-clear').textContent = on ? t('cancel_edit') : t('clear');
}
function editRecord(uid) {
  const r = state.records.find(x => x.uid === uid); if (!r) return;
  state.editing = uid; setEditMode(true);
  for (const k of ['athlete_id', 'group', 'date', 'visit', 'position']) form.elements[k].value = r[k] ?? '';
  for (const m of MEASURES) form.elements[m.key].value = r.measures?.[m.key] ?? '';
  renderPreview(); selectTab('tab-data'); form.elements.athlete_id.focus();
}

// ---------------------------------------------------------------- records table
function renderRecords() {
  const L = state.settings.lang, R = state.records;
  $('records-count').textContent = t('records_count', { n: R.length, a: new Set(R.map(r => r.athlete_id)).size, g: new Set(R.map(r => r.group)).size });
  if (!R.length) { $('records').innerHTML = `<p class="note" style="padding:8px">${esc(t('none_yet'))}</p>`; return; }
  const base = state.settings.reviewOnly ? R.filter(r => r.review?.length && !r.reviewed) : R;
  const rows = base.slice().sort((a, b) => a.group.localeCompare(b.group) || a.athlete_id.localeCompare(b.athlete_id) || a.date.localeCompare(b.date) || a.visit - b.visit);
  const shown = rows.slice(0, 1000);
  $('records').innerHTML = `<table><thead><tr><th>${esc(t('athlete_id'))}</th><th>${esc(t('group'))}</th><th>${esc(t('date'))}</th><th>${esc(t('visit'))}</th>
    <th>${esc(t('endo_s'))}</th><th>${esc(t('meso_s'))}</th><th>${esc(t('ecto_s'))}</th><th>${esc(t('category'))}</th><th></th></tr></thead><tbody>
    ${shown.map(r => `<tr class="${(r.review?.length && !r.reviewed) || r.flags?.some(f => f.endsWith('le_zero')) ? 'warn' : ''}">
      <td>${esc(r.athlete_id)}</td><td>${esc(r.group)}</td><td>${esc(fmtDate(r.date, L))}</td><td class="num">${r.visit}</td>
      <td class="num">${fmtNum(r.endo, L)}</td><td class="num">${fmtNum(r.meso, L)}</td><td class="num">${fmtNum(r.ecto, L)}</td>
      <td>${esc(t('cat_' + r.category))}${r.componentSource === 'stored' ? ` <span class="flag" title="${esc(t('comp_stored'))}">${esc(t('stored_badge'))}</span>` : ''}${r.review?.length ? ` <span class="flag">${esc(t(r.review[0]))}${r.reviewed ? ' · ' + esc(t('reviewed')) : ''}</span>` : ''}</td>
      <td>${r.review?.length ? `<button class="mini ghost" data-rev="${r.uid}">${esc(t(r.reviewed ? 'unmark_reviewed' : 'mark_reviewed'))}</button> ` : ''}${r.measures ? `<button class="mini ghost" data-edit="${r.uid}">${esc(t('edit'))}</button> ` : ''}<button class="mini ghost danger" data-del="${r.uid}" aria-label="${esc(t('delete'))} ${esc(r.athlete_id)}">${esc(t('delete'))}</button></td></tr>`).join('')}
    </tbody></table>${rows.length > shown.length ? `<p class="note" style="padding:6px">… +${rows.length - shown.length}</p>` : ''}`;
}
$('records').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.edit) editRecord(b.dataset.edit);
  if (b.dataset.rev) { const r = state.records.find(x => x.uid === b.dataset.rev); if (r) { r.reviewed = !r.reviewed; persist(); renderRecords(); } }
  if (b.dataset.del) { state.records = state.records.filter(r => r.uid !== b.dataset.del); persist(); renderRecords(); renderFilters(); renderChart(); }
});
$('opt-review-only').addEventListener('change', e => { state.settings.reviewOnly = e.target.checked; renderRecords(); });
$('btn-delete-all').addEventListener('click', () => {
  if (!state.records.length || !confirm(t('confirm_delete_all'))) return;
  state.records = []; persist(); renderRecords(); renderFilters(); renderChart();
});

// ---------------------------------------------------------------- import / export
function download(name, data, type = 'text/csv;charset=utf-8') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name;
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const stamp = () => new Date().toISOString().slice(0, 10);
const TEMPLATE_EXAMPLE = ['A001', 'Equipo A', '2026-03-15', 1, 'defensa', 178.5, 69.2, 6.4, 7.1, 4.6, 5.2, 33.9, 37.6, 7.20, 9.85];

$('btn-template').addEventListener('click', () => download('plantilla_somatotipo.csv', toCSV([COLUMNS, TEMPLATE_EXAMPLE])));
$('btn-template-xlsx').addEventListener('click', async () => {
  const es = makeT('es'), en = makeT('en'), T = tx();
  const unit = k => ({ height_cm: 'cm', mass_kg: 'kg' })[k] ?? (k.endsWith('_mm') ? 'mm' : k.endsWith('_cm') ? 'cm' : '');
  const dict = [[T('dict_key'), T('dict_desc_es'), T('dict_desc_en'), T('dict_unit'), T('dict_req'), T('dict_range')],
    ...COLUMNS.map(k => [k, es(k), en(k), unit(k), REQUIRED.includes(k) ? T('yes') : T('no'), RANGES[k] ? `${RANGES[k].hard[0]}–${RANGES[k].hard[1]}` : ''])];
  dict.push(['date', 'AAAA-MM-DD, DD/MM/AAAA o fecha de Excel', 'YYYY-MM-DD, DD/MM/YYYY or Excel date', '', '', '']);
  const bytes = await writeXlsx([
    { name: 'evaluaciones', rows: [COLUMNS, TEMPLATE_EXAMPLE], widths: COLUMNS.map(c => Math.max(12, c.length + 2)) },
    { name: 'diccionario', rows: dict, widths: [22, 44, 44, 8, 12, 14] },
  ]);
  download('plantilla_somatotipo.xlsx', bytes, XLSX_TYPE);
});

$('file-csv').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  e.target.value = '';
  try {
    const res = await readInput(f.name, new Uint8Array(await f.arrayBuffer()), state.records, { format: $('import-format').value });
    state.pendingImport = { name: f.name, ...res };
    if (res.kind === 'somatotype') {
      const split = res.sources.find(x => x.key === 'sport_part2') && res.entries.filter(e => String(e.sport ?? '').includes('_')).length > res.entries.length / 2;
      const best = split ? { key: 'sport_part1' } : res.sources.find(x => x.key === 'sport' && x.distinct > 1) ?? res.sources.find(x => x.distinct > 1) ?? { key: 'file' };
      state.pendingImport.opts = { group: best.key, position: split ? 'sport_part2' : 'none', normalize: true, idMode: state.settings.somaIdMode ?? 'name', components: state.settings.somaComp ?? 'recompute', fileLabel: f.name.replace(/\.[^.]+$/, '') };
      await convertPending();
    }
  } catch (err) { state.pendingImport = { name: f.name, error: String(err.message ?? err), results: [] }; }
  renderImportPreview();
});

/** (Re)convert SOMATOTYPE entries with the options chosen in the preview. */
async function convertPending() {
  const P = state.pendingImport; if (!P || P.kind !== 'somatotype') return;
  if (!state.settings.salt) { state.settings.salt = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); persist(); }
  const c = await convertSomaEntries(P.entries, { ...P.opts, salt: state.settings.salt }, state.records);
  P.results = c.results; P.agreement = c.agreement; P.merges = c.merges;
}
function somaOptionsHTML(P) {
  const L = state.settings.lang, o = P.opts, srcs = [...P.sources.map(x => [x.key, `${t('src_' + x.key)} · ${t('distinct_values', { n: x.distinct })}`]), ['file', `${t('src_file')} (${o.fileLabel})`]];
  const sel = (id, value, opts) => `<select data-o="${id}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const A = P.agreement, pc = (a, n) => n ? `${a}/${n} (${fmtNum(100 * a / n, L, 1)} %)` : '–';
  const comp = P.results.filter(r => r.ok && r.record.componentSource === 'computed').length, stor = P.results.filter(r => r.ok && r.record.componentSource === 'stored').length;
  return `<div class="soma-opts card-sunk">
    <p><strong>${esc(t('soma_detected', { n: P.entries.length, sheet: P.sheet ? ` · ${t('header_sheet', { s: P.sheet })}` : '' }))}</strong></p>
    <div class="fields">
      <label><span>${esc(t('soma_group'))}</span>${sel('group', o.group, srcs)}</label>
      <label><span>${esc(t('soma_position'))}</span>${sel('position', o.position, [['none', t('soma_none')], ...srcs.filter(([k]) => k !== 'file')])}</label>
      <label><span>${esc(t('soma_id'))}</span>${sel('idMode', o.idMode, [['name', t('id_name')], ['pseudonym', t('id_pseudo')]])}</label>
      <label><span>${esc(t('soma_comp'))}</span>${sel('components', o.components, [['recompute', t('comp_recompute')], ['stored', t('comp_stored')]])}</label>
    </div>
    <label class="inline-check"><input type="checkbox" data-o="normalize" ${o.normalize ? 'checked' : ''}> <span>${esc(t('soma_normalize'))}</span></label>
    ${o.normalize && (P.merges?.group.length || P.merges?.position.length) ? `<details><summary class="note">${esc(t('soma_merges', { n: P.merges.group.length + P.merges.position.length }))}</summary><ul class="merges">${['group', 'position'].flatMap(f => P.merges[f].map(m => `<li>${esc(t(f === 'group' ? 'soma_group' : 'soma_position'))}: «${esc(m.from)}» (${m.n}) → «${esc(m.to || t('soma_empty'))}» · ${esc(t('merge_' + m.rule))}</li>`)).join('')}</ul></details>` : ''}
    ${A.comparable ? `<p class="note">${esc(t('soma_agree', { n: A.comparable, e: pc(A.per.endo.agree, A.comparable), m: pc(A.per.meso.agree, A.comparable), c: pc(A.per.ecto.agree, A.comparable) }))}${A.per.endo.noHeightCorr ? ' ' + esc(t('soma_agree_nhc', { k: A.per.endo.noHeightCorr })) : ''}</p>` : ''}
    <p class="note">${esc(t('soma_mix', { c: comp, s: stor }))}</p></div>`;
}

function problemTable(results, T, lang) {
  const msg = p => p.level === 'error' ? T('err_' + p.code) : p.level === 'warning' ? T('warn_' + p.code) : T(p.code);
  const head = [T('col_row'), T('athlete_id'), T('col_level'), T('col_field'), T('col_problem'), T('col_value'), T('col_detail')];
  const body = problemRows(results).map(p => [p.row, p.athlete_id, T('level_' + p.level), T(p.field), msg(p),
    p.ref_row ? `${T('row')} ${p.ref_row}` : typeof p.value === 'number' ? fmtNum(p.value, lang, 2) : p.value,
    p.level === 'review' ? [T(p.where), p.group ? `${T('group')}: ${p.group}` : ''].filter(Boolean).join(' · ') : p.code]);
  return [head, ...body];
}

function renderImportPreview() {
  const P = state.pendingImport, L = state.settings.lang; if (!P) { $('import-preview').innerHTML = ''; return; }
  if (P.error) { $('import-preview').innerHTML = `<p class="field-msg">${esc(t('project_error', { e: P.error }))}</p>`; return; }
  const R = P.results, valid = R.filter(r => r.ok);
  const invalid = R.filter(r => !r.ok), warn = valid.filter(r => r.warnings.length), dups = valid.filter(r => r.dups.length);
  const H = P.header;
  const notes = [P.sheet && P.kind !== 'somatotype' ? t('header_sheet', { s: P.sheet }) : '', H?.missing.length ? t('header_missing', { c: H.missing.join(', ') }) : '', H?.unknown.length ? t('header_unknown', { c: H.unknown.join(', ') }) : ''].filter(Boolean);
  const table = problemTable(R, t, L);
  $('import-preview').innerHTML = `<p><strong>${esc(P.name)}</strong> — ${esc(t('import_summary', { read: R.length, valid: valid.length, invalid: invalid.length, warn: warn.length, dups: dups.length }))}</p>
    ${P.kind === 'somatotype' ? somaOptionsHTML(P) : ''}
    ${notes.map(n => `<p class="note">${esc(n)}</p>`).join('')}
    ${P.unknown?.length ? `<p class="note">${esc(t('header_unknown', { c: P.unknown.join(', ') }))}</p>` : ''}
    ${table.length > 1 ? `<div class="table-wrap" style="max-height:260px"><table><thead><tr>${table[0].map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${table.slice(1).map(r => `<tr class="${r[2] === t('level_error') ? 'err' : 'warn'}">${r.map((c, i) => `<td${i === 0 ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="note">${esc(t('no_errors'))}</p>`}
    <div class="actions"><button class="primary" id="btn-import" ${valid.length ? '' : 'disabled'}>${esc(t('import_valid'))} (${valid.length})</button>
    ${table.length > 1 ? `<button class="ghost" id="btn-err-csv">${esc(t('export_errors_csv'))}</button><button class="ghost" id="btn-err-xlsx">${esc(t('export_errors_xlsx'))}</button>` : ''}
    <button class="ghost" id="btn-import-cancel">${esc(t('clear'))}</button></div>`;
  $('btn-import').onclick = () => {
    for (const r of valid) state.records.push({ ...r.record, uid: newUid(), source: P.name, review: r.dups.map(d => d.code), reviewed: false });
    const n = valid.length; state.pendingImport = null; persist();
    $('import-preview').innerHTML = `<p class="status">${esc(t('imported_ok', { n }))}</p>`;
    renderRecords(); renderFilters(); renderChart();
  };
  const base = P.name.replace(/\.[^.]+$/, '');
  if ($('btn-err-csv')) $('btn-err-csv').onclick = () => download(`${base}_problemas.csv`, toCSV(problemTable(R, tx(), state.settings.exportLang)));
  if ($('btn-err-xlsx')) $('btn-err-xlsx').onclick = async () => download(`${base}_problemas.xlsx`, await writeXlsx([{ name: 'problemas', rows: problemTable(R, tx(), state.settings.exportLang), widths: [8, 14, 12, 26, 40, 12, 30] }]), XLSX_TYPE);
  $('btn-import-cancel').onclick = () => { state.pendingImport = null; renderImportPreview(); };
  $('import-preview').querySelectorAll('[data-o]').forEach(el => el.addEventListener('change', async () => {
    P.opts[el.dataset.o] = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.o === 'idMode') state.settings.somaIdMode = el.value;
    if (el.dataset.o === 'components') state.settings.somaComp = el.value;
    await convertPending(); renderImportPreview();
  }));
}
$('btn-demo').addEventListener('click', async () => {
  const raws = syntheticSample({ n: 40, groups: ['Equipo A', 'Equipo B'], visits: 1 })
    .concat(syntheticSample({ n: 1, groups: ['Equipo A'], visits: 3, seed: 7 }).map(r => ({ ...r, athlete_id: 'T0001' })));
  const bytes = new TextEncoder().encode(toCSV([COLUMNS, ...raws.map(r => COLUMNS.map(k => r[k]))]));
  state.pendingImport = { name: 'ejemplo_sintetico.csv', ...(await readTabular('ejemplo_sintetico.csv', bytes, state.records)) };
  renderImportPreview();
});

// ---------------------------------------------------------------- project and data export
const DERIVED = ['endo', 'meso', 'ecto', 'hwr', 'X', 'Y', 'category', 'component_source', 'stored_endo', 'stored_meso', 'stored_ecto', 'sex', 'birth_date', 'age', 'flags', 'review', 'reviewed', 'source'];
function dataTable() {
  return [[...COLUMNS, ...DERIVED], ...state.records.map(r => [
    r.athlete_id, r.group, r.date, r.visit, r.position, ...MEASURES.map(m => r.measures?.[m.key] ?? ''),
    r.endo, r.meso, r.ecto, r.hwr ?? '', r.X, r.Y, r.category, r.componentSource ?? 'computed', r.stored?.endo ?? '', r.stored?.meso ?? '', r.stored?.ecto ?? '', r.extra?.sex ?? '', r.extra?.birth_date ?? '', r.extra?.age ?? '', (r.flags ?? []).join('|'), (r.review ?? []).join('|'), r.reviewed ? 1 : 0, r.source ?? ''])];
}
$('btn-export-csv').addEventListener('click', () => download(`somatotipo_datos_${stamp()}.csv`, toCSV(dataTable())));
$('btn-export-xlsx').addEventListener('click', async () => download(`somatotipo_datos_${stamp()}.xlsx`, await writeXlsx([{ name: 'datos', rows: dataTable() }]), XLSX_TYPE));
$('btn-project-save').addEventListener('click', () => {
  download(`somatotipo_${stamp()}.somaproj`, serializeProject({ records: state.records, settings: state.settings, appVersion: VERSION }), 'application/json');
});
$('file-project').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  if (state.records.length && !confirm(t('confirm_replace'))) return;
  try {
    const p = parseProject(await f.text());
    loadProject(p);
    $('project-status').textContent = t('project_loaded', { n: p.records.length }) + (p.problems.length ? ' ' + t('project_problems', { n: p.problems.length }) : '');
  } catch (err) { $('project-status').textContent = t('project_error', { e: err.message }); }
});
$('btn-project-new').addEventListener('click', () => {
  if (state.records.length && !confirm(t('confirm_new'))) return;
  loadProject({ records: [], settings: { styles: {}, groupsOff: [], visit: 'all' } });
  $('project-status').textContent = '';
});
function loadProject(p) {
  state.records = p.records;
  Object.assign(state.settings, p.settings);
  state.pendingImport = null; state.editing = null;
  persist(); applyI18n();
}

// ---------------------------------------------------------------- chart
const groupsAll = () => [...new Set(state.records.map(r => r.group))].sort((a, b) => a.localeCompare(b));
function styleOf(g) {
  const S = state.settings.styles;
  if (!S[g]) S[g] = defaultStyle(groupsAll().indexOf(g) >= 0 ? groupsAll().indexOf(g) : Object.keys(S).length);
  return S[g];
}
function filtered() {
  const off = new Set(state.settings.groupsOff);
  let R = state.records.filter(r => !off.has(r.group));
  const v = state.settings.visit;
  state.selection = null;
  if (v === 'first' || v === 'last') { state.selection = onePerAthlete(R, v); R = state.selection.rows; }
  else if (v !== 'all') R = R.filter(r => r.visit === +v);
  return R;
}
function renderFilters() {
  const G = groupsAll(), off = new Set(state.settings.groupsOff);
  $('filter-groups').innerHTML = G.map((g, i) => `<label><input type="checkbox" data-g="${esc(g)}" ${off.has(g) ? '' : 'checked'}> ${esc(g)}</label>`).join('') || `<span class="note">${esc(t('none_yet'))}</span>`;
  const maxV = Math.max(0, ...state.records.map(r => r.visit));
  const opts = [['all', t('visits_all')], ['first', t('visits_first')], ['last', t('visits_last')], ...Array.from({ length: maxV }, (_, i) => [String(i + 1), `${t('visit')} ${i + 1}`])];
  $('filter-visit').innerHTML = opts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('filter-visit').value = opts.some(o => o[0] === state.settings.visit) ? state.settings.visit : 'all';
  for (const [id, k] of [['opt-points', 'showPoints'], ['opt-means', 'showMeans'], ['opt-zones', 'showZones'], ['opt-labels', 'showLabels'], ['opt-circles', 'showCircles'], ['opt-grey', 'grey']]) $(id).checked = state.settings[k];
  $('opt-axis').value = state.settings.axisMode ?? 'full';
  const fo = figStatsOpt();
  document.querySelectorAll('[data-fs]').forEach(el => { el.checked = !!fo[el.dataset.fs]; });
}
const figStatsOpt = () => ({ ...FIG_STATS_DEFAULT, ...(state.settings.figStats ?? {}) });
document.querySelectorAll('[data-fs]').forEach(el => el.addEventListener('change', e => {
  state.settings.figStats = { ...figStatsOpt(), [e.target.dataset.fs]: e.target.checked }; persist(); renderFilters(); renderChart();
}));
/** Statistics for the somatochart figure, on exactly the drawn assessments (null when all switches are off). */
function figureStats(points, T, lang) {
  const o = figStatsOpt();
  if (!['meanLabels', 'sam', 'sanova', 'chi'].some(k => o[k]) || !points.length) return null;
  const O = catOpt();
  const S = chartStats(points, { df: state.settings.dfRule ?? 'carter', mc: { monteCarlo: O.mc === 'always' ? true : O.mc === 'never' ? false : 'auto', B: O.B, seed: O.seed } });
  return formatChartStats(S, o, { t: T, num: (v, d) => fmtNum(v, lang, d), dec: dec() });
}
/** Caption text for the 2D figure in language T (pasted below the figure in a manuscript). */
function captionText(points, T, lang) {
  const fs = figureStats(points, T, lang) ?? { lines: [], meanLabels: [], sam: false };
  const v = state.settings.visit;
  const sel = v === 'first' ? T('cap_sel_first') : v === 'last' ? T('cap_sel_last') : v === 'all' ? T('cap_sel_all') : T('cap_sel_visit', { n: v });
  return figureCaption(fs, { t: T, selection: sel });
}
function renderChartStats(points) {
  const box = $('chart-stats');
  if (!points.length) { box.innerHTML = ''; return; }
  const txt = captionText(points, tx(), state.settings.exportLang);
  box.innerHTML = `<section class="card"><div class="row-between"><h3 class="cap">${esc(t('cap_title'))}</h3><button type="button" class="ghost mini" id="btn-copy-cap">${esc(t('copy'))}</button></div>
    <textarea id="cap-text" rows="4" readonly>${esc(txt)}</textarea><p class="note">${esc(t('cap_help'))}</p></section>`;
  $('btn-copy-cap').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(txt); } catch { $('cap-text').select(); document.execCommand('copy'); }
    $('btn-copy-cap').textContent = t('copied');
  });
}
$('filter-groups').addEventListener('change', e => {
  const g = e.target.dataset.g; if (g == null) return;
  const off = new Set(state.settings.groupsOff); e.target.checked ? off.delete(g) : off.add(g);
  state.settings.groupsOff = [...off]; persist(); renderChart();
});
$('filter-visit').addEventListener('change', e => { state.settings.visit = e.target.value; persist(); renderChart(); });
$('opt-axis').addEventListener('change', e => { state.settings.axisMode = e.target.value; persist(); renderChart(); renderCats(); });
for (const [id, k] of [['opt-points', 'showPoints'], ['opt-means', 'showMeans'], ['opt-zones', 'showZones'], ['opt-labels', 'showLabels'], ['opt-circles', 'showCircles'], ['opt-grey', 'grey']])
  $(id).addEventListener('change', e => { state.settings[k] = e.target.checked; persist(); renderChart(); });

function showSelection(p) {
  const L = state.settings.lang, box = $('selection');
  if (!p) { box.innerHTML = `<p class="note">${esc(t('none_selected'))}</p>`; return; }
  const rows = p.isMean
    ? [[t('group'), p.group], [t('n'), p.n]]
    : [[t('athlete_id'), p.athlete_id], [t('group'), p.group], [t('date'), fmtDate(p.date, L)], [t('visit'), p.visit]];
  rows.push([t('endo'), fmtNum(p.endo, L)], [t('meso'), fmtNum(p.meso, L)], [t('ecto'), fmtNum(p.ecto, L)], [t('category'), t('cat_' + classify(p.endo, p.meso, p.ecto))]);
  box.innerHTML = `<strong>${esc(p.isMean ? t('mean_of', { g: p.group }) : t('selected'))}</strong><dl>${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`;
}
const chart2d = new Chart2D($('c2d'), { onPick: showSelection, onZone: showZone });
const chart3d = new Chart3D($('c3d'), { onPick: showSelection });

function chartData() {
  const R = filtered();
  const points = R.map(r => ({ ...r, style: styleOf(r.group) }));
  const by = new Map(); for (const r of R) { if (!by.has(r.group)) by.set(r.group, []); by.get(r.group).push(r); }
  const means = [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([g, rs]) => { const m = meanSomatotype(rs); return { ...m, ...toXY(m.endo, m.meso, m.ecto), group: g, n: rs.length, isMean: true, style: styleOf(g) }; });
  const circ = state.settings.showCircles ? overlapAnalysis(by) : { circles: [], pairs: [] };
  const circles = circ.circles.map(c => ({ ...c, style: styleOf(c.group) }));
  return { points, means, circles, pairs: circ.pairs };
}
function renderLegend(data) {
  const L = state.settings.lang;
  $('legend').innerHTML = data.means.map((m, i) => `<div class="item"><canvas width="44" height="44" data-i="${i}" aria-hidden="true"></canvas><span>${esc(state.figLegend?.get(m.group) ?? `${m.group} (n = ${m.n})`)} · ${esc(fmtSoma(m, L))}</span></div>`).join('');
  const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
  $('legend').querySelectorAll('canvas').forEach(c => {
    c.width = 88; c.style.width = '44px'; const ctx = c.getContext('2d'); const st = data.means[+c.dataset.i].style;
    drawSymbol(ctx, 20, 22, st, { scale: 2, grey: state.settings.grey });
    drawMean(ctx, 62, 22, st, { mode: state.settings.meanMode, ink, scale: 1.2, grey: state.settings.grey });
  });
}
function renderChart() {
  if ($('panel-chart').hidden) return;
  const data = chartData();
  const is3d = state.settings.view === '3d';
  const ax = [t('endo').toUpperCase(), t('meso').toUpperCase(), t('ecto').toUpperCase()];
  $('c2d').hidden = is3d; $('c3d').hidden = !is3d; $('ctl-3d').hidden = !is3d;
  $('view-2d').setAttribute('aria-pressed', !is3d); $('view-3d').setAttribute('aria-pressed', is3d);
  $('chart-help').textContent = is3d ? t('chart_help_3d') : `${t('chart_help_2d')} ${state.settings.showZones ? t('zone_help') : ''}`;
  const S = state.selection;
  $('visible-n').textContent = t('visible_n', { n: data.points.length }) + (S ? ' · ' + t('sel_note', { r: t('rule_' + S.rule), t: S.ties.length, m: S.multiGroup.length, x: S.excluded.length }) : '');
  const st = state.settings;
  const opt = { showPoints: st.showPoints, showMeans: st.showMeans, showZones: st.showZones, showLabels: st.showLabels, t, ...axisOpt(t),
    showCircles: st.showCircles, circleOpacity: st.circleOpacity, interOpacity: st.interOpacity, meanMode: st.meanMode, grey: st.grey };
  const fs = figureStats(data.points, t, st.lang);
  opt.meanLabels = fs?.meanLabels ?? [];
  state.figLegend = fs?.legend ?? null;
  renderChartStats(data.points);
  if (is3d) chart3d.set(data, { ...opt, axisLabels: [t('endo'), t('meso'), t('ecto')] }); else chart2d.set(data, opt);
  renderLegend(data); renderStylePanel(); renderOverlap(data, is3d);
  if (!state.settings.showZones && chart2d.zone) chart2d.setZone(null);
  if (!is3d && chart2d.zone) showZone(chart2d.zone); else showSelection((is3d ? chart3d : chart2d).selected);
}
$('view-2d').addEventListener('click', () => { state.settings.view = '2d'; persist(); renderChart(); });
$('view-3d').addEventListener('click', () => { state.settings.view = '3d'; persist(); renderChart(); });
$('zoom-in').addEventListener('click', () => chart3d.zoomBy(1.2));
$('zoom-out').addEventListener('click', () => chart3d.zoomBy(1 / 1.2));
$('reset-view').addEventListener('click', () => chart3d.reset());

// ---------------------------------------------------------------- style panel and overlap
function renderStylePanel() {
  const box = $('style-groups'); if (!box) return;
  $('mean-mode').value = state.settings.meanMode; $('opt-circle-op').value = state.settings.circleOpacity; $('opt-inter-op').value = state.settings.interOpacity;
  if (box.contains(document.activeElement)) return; // do not rebuild while the user edits
  box.innerHTML = groupsAll().map(g => {
    const s = styleOf(g), closed = CLOSED.has(s.shape);
    return `<div class="style-row" data-g="${esc(g)}"><div class="head"><canvas width="44" height="44" style="width:22px;height:22px" aria-hidden="true"></canvas>${esc(g)}</div>
      <div class="grid2">
        <label><span>${esc(t('st_shape'))}</span><select data-k="shape">${SHAPES.map(x => `<option value="${x}" ${x === s.shape ? 'selected' : ''}>${esc(t('sh_' + x))}</option>`).join('')}</select></label>
        <label class="inline-check" ${closed ? '' : 'hidden'}><input type="checkbox" data-k="filled" ${s.filled ? 'checked' : ''}> <span>${esc(t('st_filled'))}</span></label>
        <label ${closed ? '' : 'hidden'}><span>${esc(t('st_fill'))}</span><input type="color" data-k="fill" value="${s.fill}"></label>
        <label><span>${esc(t('st_stroke'))}</span><input type="color" data-k="stroke" value="${s.stroke}"></label>
        <label><span>${esc(t('st_size'))}</span><input type="number" data-k="size" min="2" max="30" step="0.5" value="${s.size}"></label>
        <label><span>${esc(t('st_lw'))}</span><input type="number" data-k="lineWidth" min="0.25" max="5" step="0.25" value="${s.lineWidth}"></label>
      </div></div>`;
  }).join('');
  box.querySelectorAll('.style-row').forEach(row => drawSymbol(row.querySelector('canvas').getContext('2d'), 22, 22, styleOf(row.dataset.g), { scale: 2, grey: state.settings.grey }));
}
$('style-groups').addEventListener('change', e => {
  const row = e.target.closest('.style-row'), k = e.target.dataset.k; if (!row || !k) return;
  const s = styleOf(row.dataset.g);
  s[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? +e.target.value : e.target.value;
  persist(); e.target.blur(); renderChart();
});
function applyPreset(kind) {
  groupsAll().forEach((g, i) => {
    const d = defaultStyle(i);
    if (kind === 'color') Object.assign(styleOf(g), { ...d, shape: 'circle' });
    else if (kind === 'shape') { const c = PALETTE[6]; Object.assign(styleOf(g), { ...d, shape: SHAPES[i % SHAPES.length], filled: i % 2 === 0, fill: c, stroke: c }); }
    else state.settings.styles[g] = d;
  });
  persist(); renderChart();
}
$('preset-color').addEventListener('click', () => applyPreset('color'));
$('preset-shape').addEventListener('click', () => applyPreset('shape'));
$('preset-reset').addEventListener('click', () => applyPreset('reset'));
$('mean-mode').addEventListener('change', e => { state.settings.meanMode = e.target.value; persist(); renderChart(); });
$('opt-circle-op').addEventListener('input', e => { state.settings.circleOpacity = +e.target.value; persist(); renderChart(); });
$('opt-inter-op').addEventListener('input', e => { state.settings.interOpacity = +e.target.value; persist(); renderChart(); });

function renderOverlap(data, is3d) {
  const out = $('overlap-out');
  if (!state.settings.showCircles || is3d || !data.circles.length) { out.innerHTML = ''; return; }
  const L = state.settings.lang, D = dec(), f = v => fmtNum(v, L, D.stat), pc = v => fmtNum(v, L, 1);
  let html = table(t('circles'), [t('col_circle'), t('col_n'), t('col_center'), t('col_radius'), t('col_area')],
    data.circles.map(c => [c.group, c.n, `${f(c.X)}; ${f(c.Y)}`, f(c.radius), f(c.area)]), t('note_circle_data'));
  if (data.pairs.length) html += table(t('t_overlap'), [t('col_pair'), t('col_case'), t('col_shared'), t('col_pct_union'), t('col_pct_a'), t('col_pct_b'), t('col_people')],
    data.pairs.map(p => [`A = ${p.a}; B = ${p.b}`, t('case_' + p.case), f(p.area), pc(p.pctUnion), pc(p.pctA), pc(p.pctB),
      `${p.people.inBothA + p.people.inBothB} / ${p.people.nA + p.people.nB} (${pc(p.people.pctAll)} %)`]), t('note_overlap'));
  out.innerHTML = html;
}

// ---------------------------------------------------------------- groups
const DEC_DEFAULT = { mean: 2, sd: 2, stat: 2, p: 3 };
const dec = () => ({ ...DEC_DEFAULT, ...(state.settings.dec ?? {}) });
function fmtP(p, L, d) {
  if (!Number.isFinite(p)) return '–';
  const lim = 10 ** -d;
  return p < lim ? t('p_lt', { v: fmtNum(lim, L, d) }) : fmtNum(p, L, d);
}
function table(caption, head, rows, note, cls = '') {
  return `<section class="card"><div class="table-wrap plain"><table class="tbl3 ${cls}"><caption>${esc(caption)}</caption>
    <thead><tr>${head.map((h, i) => `<th${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${note ? `<p class="note">${esc(note)}</p>` : ''}</section>`;
}
function renderGroups() {
  const out = $('cmp-out'); if (!out || $('panel-groups').hidden) return;
  const L = state.settings.lang, D = dec();
  const maxV = Math.max(0, ...state.records.map(r => r.visit));
  const rules = [['first', t('rule_first')], ['last', t('rule_last')], ...Array.from({ length: maxV }, (_, i) => [`visit:${i + 1}`, t('rule_visit', { n: i + 1 })]), ['all', t('rule_all')]];
  $('cmp-rule').innerHTML = rules.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  const rule = rules.some(r => r[0] === state.settings.compareRule) ? state.settings.compareRule : 'first';
  $('cmp-rule').value = rule; $('cmp-df').value = state.settings.dfRule ?? 'carter';
  for (const k of ['mean', 'sd', 'stat', 'p']) $(`dec-${k}`).value = D[k];
  const off = new Set(state.settings.groupsOff);
  const recs = state.records.filter(r => !off.has(r.group));
  if (!recs.length) { out.innerHTML = `<section class="card"><p class="note">${esc(t('none_yet'))}</p></section>`; return; }
  const c = compareGroups(recs, { rule, df: state.settings.dfRule ?? 'carter' });
  state.lastComparison = c;
  const MO = masterOpt(); $('mt-by').value = MO.by; $('mt-alpha').value = String(MO.alpha); $('mt-min').value = MO.minN;
  const MT = masterTable(masterData(recs, rule), { t, lang: L, dec: D, ruleNote: rule === 'all' ? '' : t('note_rule_short', { r: rules.find(r => r[0] === rule)[1] }) });
  const m = v => fmtNum(v, L, D.mean), sdv = v => fmtNum(v, L, D.sd), st = v => fmtNum(v, L, D.stat), pv = v => fmtP(v, L, D.p);
  const soma = x => [x.endo, x.meso, x.ecto].map(m).join('–');
  const comp = (g, k) => `${m(g.mean[k])} ± ${sdv(g.sd[k])}`;
  let html = `<section class="card master"><div class="row-between"><h3 class="cap">${esc(MT.title)}</h3><button type="button" class="ghost mini" id="btn-copy-master">${esc(t('copy_table'))}</button></div>
    <div class="table-wrap plain"><table class="tbl3" id="master-table"><thead><tr>${MT.head.map((h, i) => `<th${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${MT.rows.map(r => `<tr>${r.map((v, i) => `<td${i ? ' class="num"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="note" id="master-note">${esc(MT.note)}</p></section>`;
  state.lastMaster = MT;
  const S = c.selection;
  const ruleNote = S ? t('note_rule', { r: rules.find(r => r[0] === rule)[1], t: S.ties.length, m: S.multiGroup.length, x: S.excluded.length }) : '';
  html += table(t('t_desc'), [t('col_group'), t('col_n'), t('endo'), t('meso'), t('ecto'), t('col_mean_soma'), t('col_sam'), t('col_sav'), t('hwr')],
    [...c.groups.map(g => [g.group, g.n, comp(g, 'endo'), comp(g, 'meso'), comp(g, 'ecto'), soma(g.mean), sdv(g.sam), sdv(g.sav), `${m(g.hwr.mean)} ± ${sdv(g.hwr.sd)}`]),
     ...(c.overall && c.groups.length > 1 ? [[t('total'), c.overall.n, `${m(c.overall.mean.endo)} ± ${sdv(c.overall.sd.endo)}`, `${m(c.overall.mean.meso)} ± ${sdv(c.overall.sd.meso)}`, `${m(c.overall.mean.ecto)} ± ${sdv(c.overall.sd.ecto)}`, soma(c.overall.mean), sdv(c.overall.sam), sdv(c.overall.sav), '']] : [])],
    [t('note_desc'), ruleNote].filter(Boolean).join(' '));
  if (c.groups.length > 1) html += table(t('t_sad'), ['', ...c.groups.map(g => g.group)], c.groups.map((g, i) => [g.group, ...c.sadMatrix[i].map((v, j) => j < i ? st(v) : j === i ? '—' : '')]));
  if (c.repeated) html += `<section class="card"><p class="field-msg">${esc(t('note_repeated', { n: c.repeated }))}</p></section>`;
  else if (!c.inferential) html += `<section class="card"><p class="note">${esc(t('note_need_groups'))}</p></section>`;
  if (c.inferential) {
    const s = c.sanova;
    html += table(t('t_sanova'), [t('col_source'), t('col_ss'), t('col_df'), t('col_ms'), t('col_f'), t('col_p')],
      [[t('src_between'), st(s.ssb), s.df1, st(s.msb), st(s.F), pv(s.p)], [t('src_within'), st(s.ssw), s.df2, st(s.msw), '', ''], [t('src_total'), st(s.ssb + s.ssw), s.df1 + s.df2, '', '', '']],
      `${t('note_sanova')} ${t(s.dfRule === 'cressie' ? 'df_cressie' : 'df_carter')}.`);
    const an = c.anova;
    html += table(t('t_anova'), [t('col_var'), t('col_df'), t('col_f'), t('col_p')],
      [['endo', 'meso', 'ecto', 'hwr'].map(k => [t(k), `${an[k].df1}, ${an[k].df2}`, st(an[k].F), pv(an[k].p)]), [[t('dispersion'), `${c.dispersion.df1}, ${c.dispersion.df2}`, st(c.dispersion.F), pv(c.dispersion.p)]]].flat());
    if (c.pairs) html += table(t('t_pairs'), [t('col_group'), 'SAD', t('col_df'), t('col_f'), t('col_p'), t('col_pholm')],
      c.pairs.map(p => [`${p.a} – ${p.b}`, st(p.sad), `${p.df1}, ${p.df2}`, st(p.F), pv(p.p), pv(p.pHolm)]), t('note_pairs'));
  }
  out.innerHTML = html;
  $('btn-copy-master').addEventListener('click', () => copyTable(MT, $('btn-copy-master')));
}
const masterOpt = () => ({ by: 'group', alpha: 0.05, minN: 2, ...(state.settings.master ?? {}) });
function masterData(recs, rule) {
  const O = catOpt();
  return masterComparison(recs, { by: masterOpt().by, rule, df: state.settings.dfRule ?? 'carter', alpha: masterOpt().alpha, minN: masterOpt().minN,
    mc: { monteCarlo: O.mc === 'always' ? true : O.mc === 'never' ? false : 'auto', B: O.B, seed: O.seed } });
}
/** Copy a table model to the clipboard as HTML (pastes as a table in Word) and as tab-separated text. */
async function copyTable(tb, btn) {
  const html = `<table border="1" style="border-collapse:collapse"><caption>${esc(tb.title)}</caption><thead><tr>${tb.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${tb.rows.map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table><p>${esc(tb.note)}</p>`;
  const text = [tb.title, tb.head.join('\t'), ...tb.rows.map(r => r.join('\t')), tb.note].join('\n');
  try {
    if (window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    else await navigator.clipboard.writeText(text);
    btn.textContent = t('copied');
  } catch { btn.textContent = t('copy_failed'); }
}
$('mt-by').addEventListener('change', e => { state.settings.master = { ...masterOpt(), by: e.target.value }; persist(); renderGroups(); });
$('mt-min').addEventListener('change', e => { state.settings.master = { ...masterOpt(), minN: Math.max(2, Math.min(100, Math.round(+e.target.value || 2))) }; persist(); renderGroups(); });
$('mt-alpha').addEventListener('change', e => { state.settings.master = { ...masterOpt(), alpha: +e.target.value }; persist(); renderGroups(); });
$('cmp-rule').addEventListener('change', e => { state.settings.compareRule = e.target.value; persist(); renderGroups(); renderCats(); });
$('cmp-df').addEventListener('change', e => { state.settings.dfRule = e.target.value; persist(); renderGroups(); });
for (const k of ['mean', 'sd', 'stat', 'p']) $(`dec-${k}`).addEventListener('change', e => {
  const v = Math.max(0, Math.min(4, Math.round(+e.target.value || 0)));
  state.settings.dec = { ...dec(), [k]: k === 'p' ? Math.max(2, v) : v }; persist(); renderGroups();
});
$('filter-groups').addEventListener('change', () => { renderGroups(); renderCats(); });

// ---------------------------------------------------------------- categories
const CAT_DEFAULT = { mc: 'auto', B: 10000, seed: 20261126, dec: 1 };
const catOpt = () => ({ ...CAT_DEFAULT, ...(state.settings.cat ?? {}) });
/** Records used for category analyses: group filter + per-athlete rule shared with the Groups tab. */
function catRecords() {
  const off = new Set(state.settings.groupsOff);
  const R = state.records.filter(r => !off.has(r.group));
  const rule = state.settings.compareRule ?? 'first';
  if (rule === 'all') return { rows: R, rule, repeated: R.length - new Set(R.map(r => r.athlete_id)).size };
  const S = onePerAthlete(R, rule);
  return { rows: S.rows, rule, selection: S, repeated: 0 };
}
const luminance = hex => { const n = parseInt(hex.slice(1), 16); const c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
/** 100 % stacked horizontal bars as standalone SVG (reused by exports). */
export function stackedBarsSVG(tab, { t: tr = t, width = 640, grey = false } = {}) {
  const barH = 26, gap = 10, left = 120, top = 8, W = width - left - 12;
  const H = top + tab.groups.length * (barH + gap) + 8;
  const used = tab.categories.filter((_, i) => tab.rowTotals[i] > 0);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${H}" width="${width}" height="${H}" font-family="system-ui, sans-serif" font-size="12" role="img" aria-label="${esc(tr('t_bars'))}">`;
  tab.groups.forEach((g, j) => {
    const y = top + j * (barH + gap); let x = left;
    svg += `<text x="${left - 8}" y="${y + barH / 2 + 4}" text-anchor="end" fill="currentColor">${esc(g)}</text>`;
    tab.categories.forEach((k, i) => {
      const pc = tab.pct[i][j]; if (!(pc > 0)) return;
      const w = W * pc / 100;
      svg += `<rect x="${x.toFixed(2)}" y="${y}" width="${w.toFixed(2)}" height="${barH}" fill="${grey ? '#888' : CAT_COLOR[k]}" stroke="#fff" stroke-width="1"><title>${esc(tr('cat_' + k))}: ${tab.counts[i][j]} (${pc.toFixed(1)} %)</title></rect>`;
      if (w > 34) svg += `<text x="${(x + w / 2).toFixed(2)}" y="${y + barH / 2 + 4}" text-anchor="middle" fill="${luminance(grey ? '#888888' : CAT_COLOR[k]) > 0.4 ? '#111' : '#fff'}" font-size="11">${Math.round(pc)}%</text>`;
      x += w;
    });
  });
  svg += '</svg>';
  const legend = used.map(k => `<span class="lg"><i style="background:${CAT_COLOR[k]}"></i>${esc(tr('cat_' + k))}</span>`).join('');
  return { svg, legend };
}
function renderCats() {
  const out = $('cat-out'); if (!out || $('panel-cats').hidden) return;
  const L = state.settings.lang, O = catOpt(), D = dec();
  $('cat-precision').value = String(state.settings.classPrecision ?? 'full'); $('cat-precedence').value = state.settings.classPrecedence ?? 'manual';
  $('cat-mc').value = O.mc; $('cat-b').value = O.B; $('cat-seed').value = O.seed; $('cat-dec').value = O.dec;
  const { rows, rule, selection, repeated } = catRecords();
  if (!rows.length) { out.innerHTML = `<section class="card"><p class="note">${esc(t('none_yet'))}</p></section>`; return; }
  const tab = categoryTable(rows);
  state.lastCategories = tab;
  const cell = (i, j) => `${tab.counts[i][j]} (${fmtNum(tab.pct[i][j], L, O.dec)})`;
  const ruleNote = selection ? t('note_rule', { r: t('rule_' + (rule.startsWith('visit:') ? 'visit' : rule), { n: rule.slice(6) }), t: selection.ties.length, m: selection.multiGroup.length, x: selection.excluded.length }) : '';
  let html = table(t('t_cats'), [t('col_category'), ...tab.groups.map((g, j) => `${g} (n = ${tab.colTotals[j]})`)],
    tab.categories.map((k, i) => [t('cat_' + k), ...tab.groups.map((_, j) => cell(i, j))]), [t('note_cats'), classRuleNote(t), ruleNote].filter(Boolean).join(' '));
  const bars = stackedBarsSVG(tab);
  html += `<section class="card"><h3 class="cap">${esc(t('t_bars'))}</h3><div class="bars">${bars.svg}</div><div class="cat-legend">${bars.legend}</div></section>`;
  const Z = zoneOpt();
  $('zm-panel').innerHTML = [['total', t('zm_total')], ['groups', t('zm_groups')], ...tab.groups.map(g => [g, t('zm_group', { g })])].map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  $('zm-panel').value = [...$('zm-panel').options].some(op => op.value === Z.panel) ? Z.panel : 'total';
  $('zm-labels').value = Z.labels; $('zm-empty').checked = Z.showEmpty; $('zm-points').checked = Z.points;
  const zm = zonesSVG(tab, rows, t, L, Z.panel === 'groups' && tab.groups.length > 1 ? 18 : 12);
  html += `<section class="card"><h3 class="cap">${esc(t('zm_title'))}</h3><div class="zonemap">${zm.svg}</div><p class="note">${esc(t('zm_note'))} ${esc(classRuleNote(t))}</p></section>`;
  let chi = '';
  if (repeated) chi = `<p class="field-msg">${esc(t('note_repeated', { n: repeated }))}</p>`;
  else {
    const c = categoryChiSquare(tab, { monteCarlo: O.mc === 'always' ? true : O.mc === 'never' ? false : 'auto', B: O.B, seed: O.seed });
    state.lastChi = c;
    if (!c.testable) chi = `<p class="note">${esc(t('chi_na'))}</p>`;
    else {
      chi = `<p>${esc(t('chi_line', { df: c.df, x2: fmtNum(c.x2, L, D.stat), p: fmtP(c.p, L, D.p), v: fmtNum(c.cramerV, L, D.stat), n: c.N }))}</p>
        <p class="note">${esc(t('chi_excluded', { n: c.excludedCategories.length, u: c.usedCategories.length }))}</p>
        <p class="note">${esc(t('chi_low', { k: c.lowExpectedCells, c: c.expected.flat().length, pct: fmtNum(c.pctLowExpected, L, 0), m: fmtNum(c.minExpected, L, 2) }))}</p>
        ${c.lowExpected ? `<p class="field-msg w">${esc(t('chi_low_warn'))}</p>` : ''}
        ${c.monteCarlo ? `<p><strong>${esc(t('mc_line', { p: fmtP(c.monteCarlo.p, L, D.p), b: c.monteCarlo.B, s: c.monteCarlo.seed }))}</strong></p>` : ''}`;
    }
  }
  html += `<section class="card"><h3 class="cap">${esc(t('t_chi'))}</h3>${chi}</section>`;
  out.innerHTML = html;
}
for (const [id, k, prop] of [['zm-panel', 'panel', 'value'], ['zm-labels', 'labels', 'value'], ['zm-empty', 'showEmpty', 'checked'], ['zm-points', 'points', 'checked']])
  $(id).addEventListener('change', e => { state.settings.zoneMap = { ...zoneOpt(), [k]: e.target[prop] }; persist(); renderCats(); });
$('cat-mc').addEventListener('change', e => { state.settings.cat = { ...catOpt(), mc: e.target.value }; persist(); renderCats(); });
$('cat-b').addEventListener('change', e => { state.settings.cat = { ...catOpt(), B: Math.max(1000, Math.min(200000, Math.round(+e.target.value || 10000))) }; persist(); renderCats(); });
$('cat-seed').addEventListener('change', e => { state.settings.cat = { ...catOpt(), seed: Math.max(1, Math.round(+e.target.value || 1)) }; persist(); renderCats(); });
$('cat-dec').addEventListener('change', e => { state.settings.cat = { ...catOpt(), dec: Math.max(0, Math.min(2, Math.round(+e.target.value || 0))) }; persist(); renderCats(); });

/** Human-readable statement of the active classification rule (screen and exports). */
function classRuleNote(T) {
  const R = getClassificationRule();
  return T('class_rule_note', { p: T(R.precision === 'full' ? 'class_prec_full' : 'class_prec_1'), o: T(R.precedence === 'somatotype' ? 'class_ord_soma' : 'class_ord_manual') });
}
/** Zone picked on the 2D chart: n (%) per group among the visible points. */
function showZone(key) {
  const box = $('selection'), L = state.settings.lang;
  if (!key) { showSelection(null); return; }
  const pts = chartData().points;
  const groups = [...new Set(pts.map(p => p.group))].sort((a, b) => a.localeCompare(b));
  const rows = groups.map(g => { const gp = pts.filter(p => p.group === g); const n = gp.filter(p => classify(p.endo, p.meso, p.ecto) === key).length; return [g, `${n} / ${gp.length} (${fmtNum(gp.length ? 100 * n / gp.length : NaN, L, 1)} %)`]; });
  box.innerHTML = `<strong>${esc(t('zone_sel', { k: t('cat_' + key) }))}</strong><dl>${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`;
}

// ---------------------------------------------------------------- longitudinal
const lchart2d = new Chart2D($('l2d'), {}), lchart3d = new Chart3D($('l3d'), {});
function renderLong() {
  if ($('panel-long').hidden) return;
  const L = state.settings.lang, D = dec(), f = v => fmtNum(v, L, D.mean), st = v => fmtNum(v, L, D.stat);
  const sgn = v => (v > 0 ? '+' : '') + fmtNum(v, L, D.mean);
  const off = new Set(state.settings.groupsOff);
  const R = state.records.filter(r => !off.has(r.group));
  const all = allTrajectories(R);
  $('long-ids').innerHTML = all.map(x => `<option value="${esc(x.athlete_id)}">`).join('');
  $('long-count').textContent = t('long_count', { n: all.length });
  const id = state.settings.longId ?? '';
  if (document.activeElement !== $('long-id')) $('long-id').value = id;
  const maxV = Math.max(0, ...R.map(r => r.visit));
  const sels = [['first', t('sel_first')], ['last', t('sel_last')], ...Array.from({ length: maxV }, (_, i) => [String(i + 1), `${t('visit')} ${i + 1}`])];
  const ta = state.settings.transA ?? 'first', tb = state.settings.transB ?? 'last';
  $('trans-a').innerHTML = sels.map(([v, l]) => `<option value="${v}" ${v === ta ? 'selected' : ''}>${esc(l)}</option>`).join('');
  $('trans-b').innerHTML = sels.map(([v, l]) => `<option value="${v}" ${v === tb ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const is3d = state.settings.lview === '3d';
  $('l2d').hidden = is3d; $('l3d').hidden = !is3d; $('lreset-view').hidden = !is3d;
  $('lview-2d').setAttribute('aria-pressed', !is3d); $('lview-3d').setAttribute('aria-pressed', is3d);
  const tr = id ? trajectory(R, id) : null;
  const tracks = tr && tr.n ? [{ athlete_id: id, style: styleOf(tr.visits[0].group), visits: tr.visits.map(v => ({ ...v, ...toXY(v.endo, v.meso, v.ecto) })) }] : [];
  $('lfit').checked = state.settings.lfit !== false; $('lfit-wrap').hidden = is3d;
  const opt = { fitTracks: state.settings.lfit !== false, showPoints: false, showMeans: false, startLabel: t('start'), endLabel: t('end'), grey: state.settings.grey, t,
    axisLabels: is3d ? [t('endo'), t('meso'), t('ecto')] : [t('endo').toUpperCase(), t('meso').toUpperCase(), t('ecto').toUpperCase()] };
  (is3d ? lchart3d : lchart2d).set({ points: [], means: [], tracks }, opt);
  let html = '';
  if (!tr || !tr.n) html += `<section class="card"><p class="note">${esc(t('long_none'))}</p></section>`;
  else {
    html += table(t('t_visits', { id }), [t('visit'), t('date'), t('group'), t('endo_s'), t('meso_s'), t('ecto_s'), t('category')],
      tr.visits.map(v => [v.visit, fmtDate(v.date, L), v.group, f(v.endo), f(v.meso), f(v.ecto), t('cat_' + v.category)]),
      tr.ties ? t('long_ties', { n: tr.ties }) : '');
    if (tr.steps.length) {
      html += table(t('t_steps'), [t('col_from_to'), t('col_days'), t('col_d_endo'), t('col_d_meso'), t('col_d_ecto'), t('col_sad')],
        tr.steps.map(s => [`V${s.from} → V${s.to}`, s.days, sgn(s.dEndo), sgn(s.dMeso), sgn(s.dEcto), st(s.sad)]));
      html += table(t('t_long_sum', { id }), [t('col_n_visits'), t('col_first'), t('col_last'), t('col_period_days'), t('col_d_endo'), t('col_d_meso'), t('col_d_ecto'), t('col_md'), t('col_net')],
        [[tr.n, fmtDate(tr.first, L), fmtDate(tr.last, L), tr.periodDays, sgn(tr.total.dEndo), sgn(tr.total.dMeso), sgn(tr.total.dEcto), st(tr.md), st(tr.net)]], t('note_long'));
    }
  }
  if (all.length) html += table(t('t_long_all'), [t('athlete_id'), t('group'), t('col_n_visits'), t('col_first'), t('col_last'), t('col_period_days'), t('col_md'), t('col_net')],
    all.map(x => [x.athlete_id, x.groups.join(', '), x.n, fmtDate(x.first, L), fmtDate(x.last, L), x.periodDays, st(x.md), st(x.net)]));
  const M = transitionMatrix(R, ta === 'first' || ta === 'last' ? ta : +ta, tb === 'first' || tb === 'last' ? tb : +tb);
  if (M.pairs) {
    const rows = M.categories.map((_, i) => i).filter(i => M.matrix[i].some(x => x));
    const cols = M.categories.map((_, j) => j).filter(j => M.matrix.some(r => r[j]));
    const lab = v => sels.find(s => s[0] === String(v))?.[1] ?? v;
    html += table(t('t_trans', { a: lab(ta), b: lab(tb) }), ['', ...cols.map(j => t('cat_' + M.categories[j]))],
      rows.map(i => [t('cat_' + M.categories[i]), ...cols.map(j => M.matrix[i][j])]),
      t('note_trans', { a: lab(ta), b: lab(tb), p: M.pairs, s: M.stable, pct: fmtNum(100 * M.stable / M.pairs, L, 1), ua: M.unpairedA, ub: M.unpairedB }));
  }
  $('long-out').innerHTML = html;
}
$('long-id').addEventListener('change', e => { state.settings.longId = e.target.value.trim(); persist(); renderLong(); });
$('trans-a').addEventListener('change', e => { state.settings.transA = e.target.value; persist(); renderLong(); });
$('trans-b').addEventListener('change', e => { state.settings.transB = e.target.value; persist(); renderLong(); });
$('lview-2d').addEventListener('click', () => { state.settings.lview = '2d'; persist(); renderLong(); });
$('lview-3d').addEventListener('click', () => { state.settings.lview = '3d'; persist(); renderLong(); });
$('lreset-view').addEventListener('click', () => lchart3d.reset());
$('lfit').addEventListener('change', e => { state.settings.lfit = e.target.checked; persist(); renderLong(); });
$('long-out').addEventListener('click', e => {
  const tr = e.target.closest('tr'); const cell = tr?.querySelector('td'); if (!cell) return;
  const id = cell.textContent; if (allTrajectories(state.records).some(x => x.athlete_id === id)) { state.settings.longId = id; persist(); renderLong(); $('long-id').focus(); }
});

// ---------------------------------------------------------------- export
const expOpt = () => ({ cm: 8.5, dpi: 300, ...(state.settings.exp ?? {}) });
const rulesLabel = (T, rule) => rule.startsWith('visit:') ? T('rule_visit', { n: rule.slice(6) }) : T('rule_' + rule);
/** All analyses on the same filtered set used on screen (group filter + per-athlete rule). */
function collectAnalyses() {
  const off = new Set(state.settings.groupsOff);
  const R = state.records.filter(r => !off.has(r.group));
  const rule = state.settings.compareRule ?? 'first';
  const compare = compareGroups(R, { rule, df: state.settings.dfRule ?? 'carter' });
  const { rows } = catRecords();
  const cats = categoryTable(rows);
  const O = catOpt();
  const chi = compare.repeated ? null : categoryChiSquare(cats, { monteCarlo: O.mc === 'always' ? true : O.mc === 'never' ? false : 'auto', B: O.B, seed: O.seed });
  const cd = chartData();
  const longAll = allTrajectories(R);
  const ta = state.settings.transA ?? 'first', tb = state.settings.transB ?? 'last';
  const trans = transitionMatrix(R, isNaN(+ta) ? ta : +ta, isNaN(+tb) ? tb : +tb);
  const master = masterData(R, rule);
  return { R, rule, master, compare, cats, catRows: rows, chi, longAll, trans, ta, tb, overlap: state.settings.showCircles ? { pairs: cd.pairs } : null, chart: cd };
}
function exportTables(A) {
  const T = tx(), lang = state.settings.exportLang;
  const lab = v => v === 'first' ? T('sel_first') : v === 'last' ? T('sel_last') : `${T('visit')} ${v}`;
  A.trans.labelA = lab(A.ta); A.trans.labelB = lab(A.tb);
  return buildTables(A, { t: T, lang, dec: dec(), pctDec: catOpt().dec, edits: state.settings.exportEdits ?? {}, classNote: classRuleNote(T),
    ruleNote: A.rule === 'all' ? '' : T('note_rule_short', { r: rulesLabel(T, A.rule) }) });
}
function renderExport() {
  if ($('panel-export').hidden) return;
  const E = expOpt();
  $('exp-cm').value = E.cm; $('exp-dpi').value = String(E.dpi);
  const px = pxForCm(E.cm, E.dpi);
  $('exp-size').textContent = t('exp_size', { w: px, h: '…', d: E.dpi, cm: fmtNum(E.cm, state.settings.lang, 1) });
  if (!state.records.length) { $('exp-tables').innerHTML = `<p class="note">${esc(t('exp_none'))}</p>`; return; }
  const tabs = exportTables(collectAnalyses());
  const off = new Set(state.settings.exportOff ?? []);
  if (document.activeElement?.closest?.('#exp-tables')) return;
  $('exp-tables').innerHTML = tabs.map(tb => `<div class="exp-table" data-id="${tb.id}">
    <label class="head"><input type="checkbox" data-k="include" ${off.has(tb.id) ? '' : 'checked'}> ${esc(tb.label)} ${esc(tb.title)}</label>
    <label><span class="note">${esc(t('exp_edit_title'))}</span><input data-k="title" value="${esc(tb.title)}"></label>
    <label><span class="note">${esc(t('exp_edit_note'))}</span><textarea data-k="note">${esc(tb.note ?? '')}</textarea></label></div>`).join('');
}
$('exp-tables').addEventListener('change', e => {
  const box = e.target.closest('.exp-table'), k = e.target.dataset.k; if (!box || !k) return;
  const id = box.dataset.id;
  if (k === 'include') { const off = new Set(state.settings.exportOff ?? []); e.target.checked ? off.delete(id) : off.add(id); state.settings.exportOff = [...off]; }
  else { state.settings.exportEdits = { ...(state.settings.exportEdits ?? {}), [id]: { ...(state.settings.exportEdits?.[id] ?? {}), [k]: e.target.value } }; }
  persist(); e.target.blur(); renderExport();
});
$('exp-cm').addEventListener('change', e => { state.settings.exp = { ...expOpt(), cm: Math.max(4, Math.min(30, +e.target.value || 8.5)) }; persist(); renderExport(); });
$('exp-dpi').addEventListener('change', e => { state.settings.exp = { ...expOpt(), dpi: +e.target.value }; persist(); renderExport(); });
const selectedTables = A => { const off = new Set(state.settings.exportOff ?? []); return exportTables(A).filter(tb => !off.has(tb.id)); };
const csvDelim = () => state.settings.exportLang === 'es' ? ';' : ',';
const tablesCSV = tabs => toCSV(tabs.flatMap((tb, i) => [...(i ? [[]] : []), ...tableToRows(tb)]), csvDelim());
const tablesXLSX = tabs => writeXlsx(tabs.map((tb, i) => tableToSheet(tb, `${tx()('x_table_label', { n: i + 1 }).replace(/[.:]/g, '')}`)));
const tablesDOCX = tabs => buildDocx(tabs.map(tb => ({ type: 'table', ...tb })), { landscape: tabs.some(tb => tb.head.length > 7), lang: state.settings.exportLang === 'en' ? 'en-US' : 'es-CL' });
$('btn-tab-docx').addEventListener('click', async () => download(`tablas_${stamp()}.docx`, await tablesDOCX(selectedTables(collectAnalyses())), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
$('btn-tab-xlsx').addEventListener('click', async () => download(`tablas_${stamp()}.xlsx`, await tablesXLSX(selectedTables(collectAnalyses())), XLSX_TYPE));
$('btn-tab-csv').addEventListener('click', () => download(`tablas_${stamp()}.csv`, tablesCSV(selectedTables(collectAnalyses()))));

// figures ------------------------------------------------------------
function figure2D(A) {
  const T = tx(), st = state.settings, E = expOpt();
  const stats = figureStats(A.chart.points, T, st.exportLang);
  const legend = A.chart.means.map(m => ({ group: m.group, n: m.n, style: m.style, label: stats?.legend.get(m.group) }));
  return somatochartSVG(A.chart, { widthCm: E.cm, t: T, ...axisOpt(T),
    showPoints: st.showPoints, showMeans: st.showMeans, showZones: st.showZones, showLabels: st.showLabels, showCircles: st.showCircles,
    circleOpacity: st.circleOpacity, interOpacity: st.interOpacity, meanMode: st.meanMode, grey: st.grey, legend, title: T('fig_caption_2d'),
    stats });
}
function zoneOpt() { return { panel: 'total', labels: 'pct_n', showEmpty: false, points: false, ...(state.settings.zoneMap ?? {}) }; }
function zonesSVG(tab, rows, T, lang, widthCm) {
  const Z = zoneOpt();
  const panel = Z.panel === 'groups' || Z.panel === 'total' || tab.groups.includes(Z.panel) ? Z.panel : 'total';
  return zoneMapSVG(tab, { panel, labels: Z.labels, showEmpty: Z.showEmpty, points: Z.points ? zonePoints(rows) : null, grey: state.settings.grey,
    t: T, num: (v, d) => fmtNum(v, lang, d), pctDec: catOpt().dec, widthCm, ...axisOpt(T),
    totalLabel: T('zm_total_lbl'), scaleLabel: T('zm_scale'), title: T('fig_caption_zones') });
}
function barsSVG(A) {
  const T = tx(), E = expOpt(), W = E.cm / 2.54 * 72;
  const b = stackedBarsSVG(A.cats, { t: T, width: 640 });
  const used = A.cats.categories.filter((_, i) => A.cats.rowTotals[i] > 0);
  const legH = Math.ceil(used.length / 2) * 16 + 8;
  const vb = /viewBox="0 0 (\d+) ([\d.]+)"/.exec(b.svg), w0 = +vb[1], h0 = +vb[2], H = h0 + legH;
  const leg = used.map((k, i) => `<g transform="translate(${12 + (i % 2) * 320},${h0 + 6 + Math.floor(i / 2) * 16})"><rect width="11" height="11" fill="${CAT_COLOR[k]}"/><text x="16" y="9.5" font-size="11">${esc(T('cat_' + k))}</text></g>`).join('');
  const inner = b.svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${E.cm}cm" height="${(E.cm * H / w0).toFixed(3)}cm" viewBox="0 0 ${w0} ${H}" font-family="Arial, Helvetica, sans-serif" font-size="12" color="#000"><rect width="${w0}" height="${H}" fill="#fff"/>${inner}${leg}</svg>`, widthPt: W, heightPt: W * H / w0 };
}
async function svgToCanvas(svg, w, h) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image(); img.decoding = 'sync';
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('svg_render_failed')); img.src = url; });
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
async function canvasBytes(c, fmt, dpi) {
  if (fmt === 'tiff') { const ctx = c.getContext('2d'); const d = ctx.getImageData(0, 0, c.width, c.height); return encodeTiff(d.data, c.width, c.height, dpi); }
  const blob = c.convertToBlob ? await c.convertToBlob({ type: 'image/png' }) : await new Promise(r => c.toBlob(r, 'image/png'));
  return setPngDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
}
/** @returns {Promise<{name:string, bytes:Uint8Array|string, w?:number, h?:number}>} */
async function makeFigure(kind, fmt, A = collectAnalyses()) {
  const E = expOpt(), W = pxForCm(E.cm, E.dpi);
  const base = { '2d': 'figura_somatocarta', '3d': 'figura_3d', bars: 'figura_categorias', zones: 'figura_somatocarta_categorias', layout: 'figura_compuesta' }[kind];
  if (kind === '3d') {
    const st = state.settings;
    const legend = A.chart.means.map(m => ({ group: m.group, n: m.n, style: m.style }));
    const sc = E.dpi / 96; // 1 CSS px = 0.75 pt at the final size (same convention as the SVG figure)
    const h = W + Math.round((legend.length * 18 + 10) * sc);
    const prevOpt = { ...chart3d.opt };
    chart3d.data = A.chart; Object.assign(chart3d.opt, { axisLabels: [tx()('endo'), tx()('meso'), tx()('ecto')], meanMode: st.meanMode, grey: st.grey });
    const c = chart3d.renderExport(W, h, sc, { legend, meanMode: st.meanMode, grey: st.grey });
    Object.assign(chart3d.opt, prevOpt); renderChart();
    return { name: `${base}_${E.dpi}ppp.${fmt === 'tiff' ? 'tif' : 'png'}`, bytes: await canvasBytes(c, fmt, E.dpi), w: W, h };
  }
  if (kind === 'layout') {
    const f = layoutFigure(A);
    if (fmt === 'svg') return { name: `${base}.svg`, bytes: f.svg, caption: f.caption };
    const Wl = pxForCm(layOpt().cm, E.dpi), Hl = Math.round(Wl * f.heightPt / f.widthPt);
    const c = await svgToCanvas(f.svg, Wl, Hl);
    return { name: `${base}_${E.dpi}ppp.${fmt === 'tiff' ? 'tif' : 'png'}`, bytes: await canvasBytes(c, fmt, E.dpi), w: Wl, h: Hl, caption: f.caption };
  }
  const f = kind === '2d' ? figure2D(A) : kind === 'zones' ? zonesSVG(A.cats, A.catRows, tx(), state.settings.exportLang, E.cm) : barsSVG(A);
  if (fmt === 'svg') return { name: `${base}.svg`, bytes: f.svg };
  const H = Math.round(W * f.heightPt / f.widthPt);
  const c = await svgToCanvas(f.svg, W, H);
  return { name: `${base}_${E.dpi}ppp.${fmt === 'tiff' ? 'tif' : 'png'}`, bytes: await canvasBytes(c, fmt, E.dpi), w: W, h: H };
}
const MIME = { svg: 'image/svg+xml', png: 'image/png', tiff: 'image/tiff' };
document.querySelector('#panel-export .exp-grid').addEventListener('click', async e => {
  const b = e.target.closest('button[data-fig]'); if (!b) return;
  try {
    const f = await makeFigure(b.dataset.fig, b.dataset.fmt);
    download(f.name, f.bytes, MIME[b.dataset.fmt]);
    $('exp-status').textContent = t('exp_done', { f: f.name }) + (f.w ? ` ${t('exp_size', { w: f.w, h: f.h, d: expOpt().dpi, cm: fmtNum(expOpt().cm, state.settings.lang, 1) })}` : '');
    state.lastFigure = f;
  } catch (err) { $('exp-status').textContent = t('project_error', { e: err.message }); }
});

// ---------------------------------------------------------------- composite figure (layout)
const LAY_DEFAULT = { cols: 2, cm: 17, font: 8, letters: 'A', axis: 'short', legend: true, meanLabels: true, zones: false, shade: false, empty: false, panels: null };
const layOpt = () => ({ ...LAY_DEFAULT, ...(state.settings.layout ?? {}) });
const setLay = patch => { state.settings.layout = { ...layOpt(), ...patch }; persist(); renderLayout(); };
const LAY_TYPES = ['points', 'means', 'dist', 'shaded'];
/** Ready-made layouts; `groups` are the groups currently analysed. */
function layoutPreset(kind, groups) {
  const g = groups.slice(0, 12), dist = g.map(x => ({ type: 'dist', group: x, span: 1 }));
  if (kind === 'overview') return { cols: Math.min(3, Math.max(2, g.length)), panels: [{ type: 'points', group: 'all', span: 3 }, ...dist] };
  if (kind === 'dist') return { cols: Math.max(1, Math.min(3, g.length)), panels: dist };
  if (kind === 'single') return { cols: 2, panels: [{ type: 'points', group: 'all', span: 1 }, { type: 'dist', group: 'total', span: 1 }] };
  return { cols: 2, panels: [{ type: 'means', group: 'all', span: 1 }, { type: 'points', group: 'all', span: 1 }, ...dist] };
}
function layPanels(A) { return layOpt().panels ?? layoutPreset('compare', A.cats.groups).panels; }
/** Build the composite figure in language T. */
function layoutFigure(A = collectAnalyses(), T = tx(), lang = state.settings.exportLang) {
  const O = layOpt(), st = state.settings, panels = layPanels(A);
  const cols = Math.max(1, Math.min(4, O.cols)), gap = O.font * 1.2;
  const ax = [T('endo').toUpperCase(), T('meso').toUpperCase(), T('ecto').toUpperCase()];
  const num = (v, d) => fmtNum(v, lang, d);
  const spans = panels.map(p => Math.min(cols, p.span || 1));
  const distMax = Math.max(1e-9, ...panels.filter(p => p.type === 'dist').map(p => { const P = zonePanels(A.cats, p.group === 'all' ? 'total' : p.group)[0]; return P.n ? Math.max(...[...P.counts.values()].map(n => 100 * n / P.n)) : 0; }));
  const groupName = g => g === 'all' ? T('lay_all_groups') : g === 'total' ? T('zm_total_lbl') : g;
  const svgs = panels.map((p, i) => {
    const w = panelWidthCm(O.cm, cols, spans[i], gap);
    if (p.type === 'points' || p.type === 'means') {
      const pts = A.chart.points.filter(r => p.group === 'all' || r.group === p.group);
      const means = A.chart.means.filter(m => p.group === 'all' || m.group === p.group);
      const stats = O.meanLabels && pts.length ? formatChartStats(chartStats(pts, { mc: { monteCarlo: false } }), { meanLabels: true }, { t: T, num, dec: dec() }) : null;
      return somatochartSVG({ points: p.type === 'points' ? pts : [], means, circles: [] }, { widthCm: w, t: T, ...axisOpt(T, O.axis), showPoints: p.type === 'points', showMeans: true,
        showZones: O.zones, showLabels: false, meanMode: st.meanMode, grey: st.grey, legend: [], fontPt: O.font, stats });
    }
    const key = p.group === 'all' ? 'total' : p.group;
    const P = zonePanels(A.cats, key)[0];
    if (p.type === 'shaded') return zoneMapSVG(A.cats, { panel: key, labels: 'pct_n', showEmpty: O.empty, grey: st.grey, t: T, num, pctDec: catOpt().dec, widthCm: w, fontPt: O.font,
      ...axisOpt(T, O.axis), totalLabel: T('zm_total_lbl'), scaleLabel: T('zm_scale') });
    return distributionSVG(P, { widthCm: w, fontPt: O.font, num, pctDec: catOpt().dec, showEmpty: O.empty, shade: O.shade, max: distMax, grey: st.grey,
      legend: { style: key === 'total' ? null : styleOf(key), label: `${groupName(key)} (n = ${P.n})` } });
  });
  const withSymbols = panels.some(p => p.type === 'points' || p.type === 'means');
  const legend = O.legend && withSymbols ? A.chart.means.map(m => ({ style: m.style, label: `${m.group} (n = ${m.n})` })) : null;
  const fig = composeLayout(svgs, { widthCm: O.cm, cols, spans, gapPt: gap, letters: O.letters, fontPt: O.font, legend, grey: st.grey, title: T('lay_title') });
  // caption: one clause per panel, then the selection rules
  const v = st.visit;
  const sel = v === 'first' ? T('cap_sel_first') : v === 'last' ? T('cap_sel_last') : v === 'all' ? T('cap_sel_all') : T('cap_sel_visit', { n: v });
  const clauses = panels.map((p, i) => T('lay_cap_' + p.type, { l: letterText(i, O.letters === 'none' ? 'A' : O.letters), g: groupName(p.type === 'dist' || p.type === 'shaded' ? (p.group === 'all' ? 'total' : p.group) : p.group) }));
  const notes = [];
  if (withSymbols) notes.push(T('lay_cap_sel_chart', { sel }));
  if (panels.some(p => p.type === 'dist' || p.type === 'shaded')) notes.push(T('lay_cap_sel_cats', { r: rulesLabel(T, A.rule) }), classRuleNote(T));
  fig.caption = `${clauses.join('; ')}. ${notes.join(' ')}`;
  return fig;
}
function renderLayout() {
  if ($('panel-layout').hidden) return;
  const O = layOpt();
  $('lay-axis').value = O.axis; $('lay-cols').value = O.cols; $('lay-cm').value = O.cm; $('lay-font').value = O.font; $('lay-letters').value = O.letters;
  for (const [id, k] of [['lay-legend', 'legend'], ['lay-meanlabels', 'meanLabels'], ['lay-zones', 'zones'], ['lay-shade', 'shade'], ['lay-empty', 'empty']]) $(id).checked = !!O[k];
  if (!state.records.length) { $('lay-panels').innerHTML = ''; $('lay-preview').innerHTML = `<p class="note">${esc(t('none_yet'))}</p>`; return; }
  const A = collectAnalyses(), panels = layPanels(A);
  const G = [...new Set([...A.cats.groups, ...A.chart.means.map(m => m.group)])].sort((a, b) => a.localeCompare(b));
  const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
  $('lay-panels').innerHTML = panels.map((p, i) => {
    const gOpts = (p.type === 'dist' || p.type === 'shaded' ? [['total', t('zm_total_lbl')]] : [['all', t('lay_all_groups')]]).concat(G.map(g => [g, g]));
    const cur = (p.type === 'dist' || p.type === 'shaded') && p.group === 'all' ? 'total' : (p.type === 'points' || p.type === 'means') && p.group === 'total' ? 'all' : p.group;
    return `<div class="lay-row" data-i="${i}"><span class="lt">${esc(letterText(i, O.letters === 'none' ? 'A' : O.letters))}</span>
      <select data-k="type" aria-label="${esc(t('lay_type'))}">${LAY_TYPES.map(k => opt(k, t('lay_t_' + k), p.type)).join('')}</select>
      <select data-k="group" aria-label="${esc(t('group'))}">${gOpts.map(([v, l]) => opt(v, l, cur)).join('')}</select>
      <label class="inline"><span class="note">${esc(t('lay_span'))}</span><input type="number" data-k="span" min="1" max="4" value="${p.span || 1}"></label>
      <button type="button" class="ghost mini" data-act="up" aria-label="↑">↑</button><button type="button" class="ghost mini" data-act="down" aria-label="↓">↓</button>
      <button type="button" class="ghost mini danger" data-act="del" aria-label="${esc(t('lay_del'))}">✕</button></div>`;
  }).join('');
  const fig = layoutFigure(A);
  $('lay-preview').innerHTML = fig.svg.replace(/^<svg([^>]*?) width="[^"]*" height="[^"]*"/, '<svg$1');
  const E = expOpt();
  $('lay-size').textContent = t('lay_size', { cm: fmtNum(O.cm, state.settings.lang, 1), h: fmtNum(fig.heightPt / 72 * 2.54, state.settings.lang, 1), w: pxForCm(O.cm, E.dpi), d: E.dpi });
  $('lay-cap').value = fig.caption;
  state.lastLayout = fig;
}
const layPanelsMut = fn => { const A = collectAnalyses(); const P = layPanels(A).map(p => ({ ...p })); fn(P); setLay({ panels: P }); };
$('lay-panels').addEventListener('change', e => {
  const row = e.target.closest('.lay-row'), k = e.target.dataset.k; if (!row || !k) return;
  layPanelsMut(P => { const p = P[+row.dataset.i]; p[k] = k === 'span' ? Math.max(1, Math.min(4, Math.round(+e.target.value || 1))) : e.target.value; });
});
$('lay-panels').addEventListener('click', e => {
  const b = e.target.closest('button[data-act]'), row = e.target.closest('.lay-row'); if (!b || !row) return;
  const i = +row.dataset.i;
  layPanelsMut(P => {
    if (b.dataset.act === 'del') P.splice(i, 1);
    if (b.dataset.act === 'up' && i > 0) [P[i - 1], P[i]] = [P[i], P[i - 1]];
    if (b.dataset.act === 'down' && i < P.length - 1) [P[i + 1], P[i]] = [P[i], P[i + 1]];
  });
});
$('lay-add').addEventListener('click', () => layPanelsMut(P => P.push({ type: 'dist', group: 'total', span: 1 })));
$('lay-apply').addEventListener('click', () => { const A = collectAnalyses(); setLay(layoutPreset($('lay-preset').value, A.cats.groups)); });
$('lay-cols').addEventListener('change', e => setLay({ cols: Math.max(1, Math.min(4, Math.round(+e.target.value || 2))) }));
$('lay-cm').addEventListener('change', e => setLay({ cm: Math.max(6, Math.min(30, +e.target.value || 17)) }));
$('lay-font').addEventListener('change', e => setLay({ font: Math.max(5, Math.min(12, +e.target.value || 8)) }));
$('lay-letters').addEventListener('change', e => setLay({ letters: e.target.value }));
$('lay-axis').addEventListener('change', e => setLay({ axis: e.target.value }));
for (const [id, k] of [['lay-legend', 'legend'], ['lay-meanlabels', 'meanLabels'], ['lay-zones', 'zones'], ['lay-shade', 'shade'], ['lay-empty', 'empty']])
  $(id).addEventListener('change', e => setLay({ [k]: e.target.checked }));
$('lay-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('lay-cap').value); } catch { $('lay-cap').select(); document.execCommand('copy'); }
  $('lay-copy').textContent = t('copied');
});
document.querySelector('#panel-layout .actions').addEventListener('click', async e => {
  const b = e.target.closest('button[data-lay]'); if (!b) return;
  const f = await makeFigure('layout', b.dataset.lay);
  download(f.name, f.bytes, MIME[b.dataset.lay]);
});

// manuscript bundle --------------------------------------------------
async function manuscriptZip() {
  const A = collectAnalyses(), T = tx(), E = expOpt();
  const tabs = selectedTables(A);
  const figs = [];
  for (const [k, fmts] of [['2d', ['svg', 'png', 'tiff']], ['3d', ['png', 'tiff']], ['bars', ['svg', 'png']], ['zones', ['svg', 'png']], ['layout', ['svg', 'png', 'tiff']]]) for (const fm of fmts) {
    if ((k === 'bars' || k === 'zones') && !A.cats.N) continue;
    figs.push(await makeFigure(k, fm, A));
  }
  const manifest = await buildManifest({ version: VERSION, lang: state.settings.exportLang, settings: state.settings, records: A.compare.selection?.rows ?? A.R,
    allCount: state.records.length, groups: A.compare.groups.map(g => g.group), rule: A.rule, selection: A.compare.selection, chi: A.chi, dec: dec(), classRule: getClassificationRule(),
    figure: { width_cm: E.cm, dpi: E.dpi, width_px: pxForCm(E.cm, E.dpi), files: figs.map(f => ({ name: f.name, width_px: f.w ?? null, height_px: f.h ?? null })) } });
  manifest.tables = tabs.map(tb => ({ id: tb.id, label: tb.label, title: tb.title }));
  const methods = methodsText(T, { version: VERSION, dec: dec(), ruleLabel: rulesLabel(T, A.rule), dfRule: state.settings.dfRule ?? 'carter', chi: A.chi, fingerprint: manifest.data.fingerprint_sha256, classNote: classRuleNote(T) });
  const methodsDocx = await buildDocx([{ type: 'heading', text: T('exp_methods_heading'), level: 1 }, ...methods.map(p => ({ type: 'para', text: p })), { type: 'para', text: T('exp_ref'), italic: true }],
    { lang: state.settings.exportLang === 'en' ? 'en-US' : 'es-CL' });
  const files = [
    ['manifest.json', JSON.stringify(manifest, null, 2)],
    ['metodos.txt', methods.join('\n\n') + '\n\n' + T('exp_ref') + '\n'],
    ['metodos.docx', methodsDocx],
    ['tablas.docx', await tablesDOCX(tabs)],
    ['tablas.xlsx', await tablesXLSX(tabs)],
    ['tablas.csv', tablesCSV(tabs)],
    ...figs.map(f => [`figuras/${f.name}`, f.bytes]),
    [T('cap_file'), captionText(A.chart.points, T, state.settings.exportLang) + '\n'],
    [T('lay_cap_file'), (figs.find(f => f.caption)?.caption ?? '') + '\n'],
  ];
  return { bytes: await zip(files), manifest, files: files.map(f => f[0]) };
}
$('btn-manuscript').addEventListener('click', async () => {
  $('exp-status').textContent = '…';
  try {
    const z = await manuscriptZip(); state.lastManuscript = z;
    const name = `manuscrito_somatotipo_${stamp()}.zip`;
    download(name, z.bytes, 'application/zip');
    $('exp-status').textContent = t('exp_done', { f: name });
  } catch (err) { $('exp-status').textContent = t('project_error', { e: err.message }); }
});

// expose for automated browser tests / debugging
window.__somatotipo = { state, filtered, chartData, VERSION, chart2d, chart3d, makeFigure, manuscriptZip, collectAnalyses, exportTables };

// ---------------------------------------------------------------- classification rule
function applyClassificationRule() {
  setClassificationRule({ precision: state.settings.classPrecision === '1' || state.settings.classPrecision === 1 ? 1 : 'full', precedence: state.settings.classPrecedence ?? 'manual' });
  for (const r of state.records) r.category = classify(r.endo, r.meso, r.ecto);
}
$('cat-precision').addEventListener('change', e => { state.settings.classPrecision = e.target.value; applyClassificationRule(); persist(); renderRecords(); renderCats(); renderChart(); });
$('cat-precedence').addEventListener('change', e => { state.settings.classPrecedence = e.target.value; applyClassificationRule(); persist(); renderRecords(); renderCats(); renderChart(); });

// ---------------------------------------------------------------- start
(async () => {
  const stored = await loadStored();
  if (stored) {
    try { const p = parseProject(stored); state.records = p.records; Object.assign(state.settings, p.settings); persist(); }
    catch { /* unreadable storage: start empty */ }
  }
  state.settings.reviewOnly = false;
  $('opt-review-only').checked = false;
  applyClassificationRule();
  applyI18n();
})();
