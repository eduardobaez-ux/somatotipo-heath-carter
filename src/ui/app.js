// Application controller. SPDX-License-Identifier: MIT
import { MEASURES } from '../core/somatotype.js';
import { COLUMNS, REQUIRED, validateRecord, newUid, RANGES } from '../core/model.js';
import { makeIndex, check } from '../core/duplicates.js';
import { onePerAthlete } from '../core/select.js';
import { compareGroups } from '../core/compare.js';
import { masterComparison } from '../core/master.js';
import { describeFull, profileVsGroup } from '../core/describe.js';
import { categoryTable, categoryChiSquare } from '../core/categories.js';
import { CAT_COLOR } from './catcolors.js';
import { meanSomatotype } from '../core/stats.js';
import { toXY } from '../core/geometry.js';
import { classify, setClassificationRule, getClassificationRule } from '../core/classify.js';
import { syntheticSample } from '../core/synthetic.js';
import { toCSV } from '../io/csv.js';
import { writeXlsx } from '../io/xlsx.js';
import { readTabular, readInput, serializeProject, parseProject, problemRows, validateTable } from '../io/project.js';
import { decimalAge, AGE_TOLERANCE } from '../core/age.js';
import { addPreset, makeField, moveField, sortedDefs, isCategorical, labelOf, findOption, ensureOption, migrateProject, enrich, applyFilters, regroup,
  crossTab, athleteConflicts, setAthleteValue, athleteProfile, athleteKeys, categoryOf, parseFieldValue, MISSING, PREFER_NOT } from '../core/fields.js';
import { TARGET_KEYS, mapHeader } from '../core/headers.js';
import { buildMasterTemplate, templateColumns, optionalColumns, defaultTemplateCfg } from '../io/template.js';
import { convertSomaEntries, GROUP_SOURCES } from '../io/somaformat.js';
import { loadStored, saveStored } from './storage.js';
import { makeT, fmtNum, fmtDate, fmtSoma } from './i18n.js';
import { defaultStyle, drawSymbol, drawMean, SHAPES, CLOSED, PALETTE } from './symbols.js';
import { overlapAnalysis } from '../core/overlap.js';
import { trajectory, allTrajectories, transitionMatrix } from '../core/longitudinal.js';
import { buildTables, tableToRows, tableToSheet, masterTable, describeTable, profileTable } from '../export/tables.js';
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

export const VERSION = '0.13.1';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- state
const state = {
  records: [],
  settings: { lang: 'es', exportLang: 'es', view: '2d', groupsOff: [], visit: 'all',
    showPoints: true, showMeans: true, showZones: false, showLabels: false, styles: {},
    showCircles: false, circleOpacity: 0.12, interOpacity: 0.35, meanMode: 'size_ring', grey: false,
    classPrecision: 'full', classPrecedence: 'manual', fieldDefs: [], filters: {}, groupBy: 'group' },
  editing: null, pendingImport: null, rev: 0,
};
state.settings.reviewOnly = false;
const persist = () => { state.rev++; saveStored(serializeProject({ records: state.records, settings: state.settings, appVersion: VERSION })); };
/** Project field definitions (stable ids; see core/fields.js). */
const defs = () => (state.settings.fieldDefs ??= []);
const activeDefs = () => sortedDefs(defs(), { activeOnly: true });
const catDefs = () => activeDefs().filter(isCategorical);
/** Derived values (decimal age, position alias) for every record. */
function refreshDerived() { for (const r of state.records) enrich(r, defs()); }
/** Is the current grouping a sensitive field (aggregated categories only, no individual labels)? */
const sensitiveGrouping = () => !!defs().find(d => d.id === state.settings.groupBy && d.sensitive);
let scopeCache = null;
/** Records used by every analysis: characteristic filters, then grouping by a field (the group filter is applied by each view). */
function scoped() {
  const key = `${state.rev}|${state.records.length}|${state.settings.lang}|${JSON.stringify([state.settings.filters, state.settings.groupBy])}`;
  if (scopeCache?.key === key) return scopeCache.rows;
  const rows = regroup(applyFilters(state.records, state.settings.filters ?? {}, defs()), state.settings.groupBy, defs(), t('missing_value'));
  scopeCache = { key, rows };
  return rows;
}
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
  renderMeasureFields(); renderFieldInputs(); renderPreview(); renderFieldsCard(); renderTemplateCfg(); renderExportCols(); renderRecords(); renderFilters(); renderChart(); renderGroups(); renderCats(); renderLong();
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
  for (const k of [...COLUMNS, 'birth_date']) { const el = form.elements[k]; if (el) o[k] = el.value; }
  for (const el of form.querySelectorAll('[data-field]')) o['f:' + el.dataset.field] = el.value;
  return o;
}
/** Inputs of the active project fields (athlete-level fields are marked). Values are kept across re-renders. */
function renderFieldInputs() {
  const keep = Object.fromEntries([...form.querySelectorAll('[data-field]')].map(el => [el.dataset.field, el.value]));
  const known = id => [...new Set(state.records.map(r => r.fields?.[id]).filter(v => v != null && v !== ''))].sort((a, b) => String(a).localeCompare(String(b)));
  $('field-inputs').innerHTML = activeDefs().map(d => {
    const lab = `${esc(d.name)}${d.scope === 'athlete' ? ` <span class="note">(${esc(t('scope_athlete_s'))})</span>` : ''}`;
    const id = `fi-${d.id}`;
    const input = d.type === 'select'
      ? `<select id="${id}" data-field="${esc(d.id)}" aria-describedby="m-f:${esc(d.id)}"><option value="">—</option>${d.options.map(o => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join('')}</select>`
      : d.type === 'number' ? `<input id="${id}" data-field="${esc(d.id)}" inputmode="decimal" aria-describedby="m-f:${esc(d.id)}">`
      : `<input id="${id}" data-field="${esc(d.id)}" list="dl-${esc(d.id)}" aria-describedby="m-f:${esc(d.id)}"><datalist id="dl-${esc(d.id)}">${known(d.id).map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;
    return `<label for="${id}"><span>${lab}</span>${input}<span class="field-msg" id="m-f:${esc(d.id)}"></span></label>`;
  }).join('');
  for (const [k, v] of Object.entries(keep)) { const el = form.querySelector(`[data-field="${CSS.escape(k)}"]`); if (el) el.value = v; }
}
/** Live decimal age (birth date + assessment date), or the reason it cannot be calculated. */
function renderAgePreview() {
  const b = form.elements.birth_date.value, d = form.elements.date.value, L = state.settings.lang;
  const a = decimalAge(b, d);
  $('age-preview').textContent = a == null ? (b || d ? t('age_needs_both') : '') : Number.isNaN(a) ? t('err_invalid_date') : a < 0 ? t('err_birth_after_eval') : t('age_preview', { a: fmtNum(a, L, 2) });
  $('age-preview').className = 'note age-preview' + (Number.isFinite(a) && a < 0 || Number.isNaN(a) ? ' field-msg' : '');
}
/** When the ID belongs to a known athlete: fill birth date and athlete-level fields, suggest the next visit. */
function prefillAthlete() {
  if (state.editing) return;
  const id = form.elements.athlete_id.value.trim(); if (!id) return;
  const mine = state.records.filter(r => r.athlete_id === id); if (!mine.length) return;
  const prof = athleteProfile(state.records, id, defs());
  const filled = [];
  if (prof.birth_date && !form.elements.birth_date.value) { form.elements.birth_date.value = prof.birth_date; filled.push(t('birth_date')); }
  for (const [k, v] of Object.entries(prof)) if (k.startsWith('f:')) {
    const el = form.querySelector(`[data-field="${CSS.escape(k.slice(2))}"]`); if (el && !el.value) { el.value = v; filled.push(defs().find(d => d.id === k.slice(2))?.name ?? k); }
  }
  if (form.elements.visit.value === '1' || !form.elements.visit.value) form.elements.visit.value = String(Math.max(...mine.map(r => r.visit)) + 1);
  if (!form.elements.group.value) form.elements.group.value = mine[mine.length - 1].group;
  $('form-status').textContent = t('athlete_known', { n: mine.length, f: filled.join(', ') || '—' });
  renderPreview();
}
form.elements.athlete_id.addEventListener('change', prefillAthlete);
function fieldMessages(v, { showMissing }) {
  for (const el of form.querySelectorAll('[data-field]')) {
    const k = 'f:' + el.dataset.field, err = v.errors.find(e => e.field === k), msg = $(`m-${k}`);
    el.setAttribute('aria-invalid', err ? 'true' : 'false');
    if (msg) msg.textContent = err ? t('err_' + err.code) : '';
  }
  for (const k of [...COLUMNS, 'birth_date']) {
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
  renderAgePreview();
  const v = validateRecord(readForm(), { fieldDefs: defs() });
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
  const v = validateRecord(readForm(), { fieldDefs: defs() });
  fieldMessages(v, { showMissing: true });
  if (!v.ok) { const first = form.querySelector('[aria-invalid="true"]'); first?.focus(); $('form-status').textContent = ''; return; }
  const rec = { ...v.record, uid: state.editing ?? newUid(), source: state.editing ? (state.records.find(r => r.uid === state.editing)?.source ?? 'manual') : 'manual' };
  // athlete-level values (birth date, athlete fields): one value per athlete, kept on every visit
  const others = state.records.filter(r => r.athlete_id === rec.athlete_id && r.uid !== rec.uid);
  const prof = athleteProfile(others, rec.athlete_id, defs());
  const sync = [];
  for (const k of athleteKeys(defs())) {
    const mine = k === 'birth_date' ? rec.birth_date : rec.fields?.[k.slice(2)];
    const theirs = prof[k];
    if ((mine == null || mine === '') && theirs != null) { if (k === 'birth_date') rec.birth_date = theirs; else rec.fields[k.slice(2)] = theirs; continue; }
    if (mine == null || mine === '' || theirs == null || String(mine) === String(theirs)) { if (mine != null && mine !== '' && others.length) sync.push([k, mine]); continue; }
    const name = k === 'birth_date' ? t('birth_date') : defs().find(d => d.id === k.slice(2))?.name;
    const show = x => k === 'birth_date' ? fmtDate(x, state.settings.lang) : labelOf(defs().find(d => d.id === k.slice(2)), x);
    if (confirm(t('confirm_athlete_value', { f: name, id: rec.athlete_id, old: show(theirs), new: show(mine), n: others.length }))) sync.push([k, mine]);
    else if (k === 'birth_date') rec.birth_date = theirs; else rec.fields[k.slice(2)] = theirs;
  }
  for (const [k, val] of sync) setAthleteValue(others, rec.athlete_id, k, val);
  enrich(rec, defs());
  const dup = check(makeIndex(state.records, r => r.uid), rec, { ignoreRef: rec.uid });
  rec.review = dup ? [dup.code] : []; rec.reviewed = false;
  if (state.editing) state.records = state.records.map(r => r.uid === rec.uid ? rec : r);
  else state.records.push(rec);
  const msg = (state.editing ? t('updated_ok') : t('saved_ok')) + (dup ? ` ⚠ ${t(dup.code)} (${t('dup_existing')}).` : '');
  state.editing = null; setEditMode(false);
  refreshDerived(); persist(); renderRecords(); renderFilters(); renderChart(); renderFieldInputs();
  if (next) {
    for (const k of ['athlete_id', 'birth_date', ...MEASURES.map(m => m.key)]) form.elements[k].value = '';
    for (const el of form.querySelectorAll('[data-field]')) el.value = '';
    form.elements.visit.value = '1';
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
  for (const k of ['athlete_id', 'group', 'date', 'visit', 'birth_date']) form.elements[k].value = r[k] ?? '';
  for (const m of MEASURES) form.elements[m.key].value = r.measures?.[m.key] ?? '';
  for (const el of form.querySelectorAll('[data-field]')) el.value = r.fields?.[el.dataset.field] ?? '';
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
  const AD = activeDefs();
  const ageCell = r => Number.isFinite(r.age) ? `${fmtNum(r.age, L, 2)}${r.ageSource === 'reported' ? ` <span class="flag" title="${esc(t('age_reported_title'))}">${esc(t('age_reported_badge'))}</span>` : ''}${r.ageIssue === 'age_mismatch' ? ` <span class="flag" title="${esc(t('age_mismatch_title', { r: fmtNum(r.age_reported, L, 2), tol: fmtNum(AGE_TOLERANCE, L, 1) }))}">≠</span>` : ''}` : '';
  $('records').innerHTML = `<table><thead><tr><th>${esc(t('athlete_id'))}</th><th>${esc(t('group'))}</th><th>${esc(t('date'))}</th><th>${esc(t('visit'))}</th><th>${esc(t('age_col'))}</th>${AD.map(d => `<th>${esc(d.name)}</th>`).join('')}
    <th>${esc(t('endo_s'))}</th><th>${esc(t('meso_s'))}</th><th>${esc(t('ecto_s'))}</th><th>${esc(t('category'))}</th><th></th></tr></thead><tbody>
    ${shown.map(r => `<tr class="${(r.review?.length && !r.reviewed) || r.flags?.some(f => f.endsWith('le_zero')) ? 'warn' : ''}">
      <td>${esc(r.athlete_id)}</td><td>${esc(r.group)}</td><td>${esc(fmtDate(r.date, L))}</td><td class="num">${r.visit}</td><td class="num">${ageCell(r)}</td>${AD.map(d => `<td>${esc(labelOf(d, r.fields?.[d.id]))}</td>`).join('')}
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

// ---------------------------------------------------------------- project fields
/** Records with a value for field `id`. */
const usage = id => state.records.filter(r => r.fields?.[id] != null && r.fields[id] !== '').length;
/** Athletes whose visits hold different values for an athlete-level field. */
const athleteDisagreements = id => { const m = new Map(); for (const r of state.records) { const v = r.fields?.[id]; if (v == null || v === '') continue; if (!m.has(r.athlete_id)) m.set(r.athlete_id, new Set()); m.get(r.athlete_id).add(String(v)); } return [...m.values()].filter(x => x.size > 1).length; };
function renderFieldsCard() {
  const D = sortedDefs(defs());
  $('pf-list').innerHTML = D.length ? D.map((d, i) => {
    const n = usage(d.id), dis = d.scope === 'athlete' ? athleteDisagreements(d.id) : 0;
    const typeLocked = n > 0 && d.type === 'number';
    const types = ['select', 'text', 'number'].filter(x => !n || x === d.type || (d.type !== 'number' && x !== 'number'));
    return `<div class="pf-item${d.active === false ? ' off' : ''}" data-id="${esc(d.id)}">
      <div class="pf-row">
        <input data-k="name" value="${esc(d.name)}" aria-label="${esc(t('pf_name'))}">
        <select data-k="type" aria-label="${esc(t('pf_type'))}" ${typeLocked ? 'disabled' : ''}>${types.map(x => `<option value="${x}" ${x === d.type ? 'selected' : ''}>${esc(t('ft_' + x))}</option>`).join('')}</select>
        <select data-k="scope" aria-label="${esc(t('pf_scope'))}">${['visit', 'athlete'].map(x => `<option value="${x}" ${x === d.scope ? 'selected' : ''}>${esc(t('scope_' + x))}</option>`).join('')}</select>
        <label class="inline-check"><input type="checkbox" data-k="active" ${d.active !== false ? 'checked' : ''}> ${esc(t('pf_active'))}</label>
        <label class="inline-check" title="${esc(t('pf_sensitive_help'))}"><input type="checkbox" data-k="sensitive" ${d.sensitive ? 'checked' : ''}> ${esc(t('pf_sensitive'))}</label>
        <span class="actions"><button type="button" class="ghost mini" data-act="up" aria-label="${esc(t('move_up'))}" ${i ? '' : 'disabled'}>↑</button><button type="button" class="ghost mini" data-act="down" aria-label="${esc(t('move_down'))}" ${i < D.length - 1 ? '' : 'disabled'}>↓</button><button type="button" class="ghost mini danger" data-act="del">${esc(t('delete'))}</button></span>
      </div>
      <p class="note">${esc(t('pf_meta', { id: d.id, n }))}${d.active === false ? ' ' + esc(t('pf_inactive_note')) : ''}${dis ? ' ' + esc(t('pf_disagree', { n: dis })) : ''}</p>
      ${d.type === 'select' ? `<div class="pf-options">${d.options.map(o => `<span class="pf-opt"><input data-opt="${esc(o.id)}" value="${esc(o.label)}" aria-label="${esc(t('pf_option'))}"${o.id === PREFER_NOT ? ` title="${esc(t('pf_prefer_not_help'))}"` : ''}><button type="button" class="ghost mini" data-delopt="${esc(o.id)}" aria-label="${esc(t('delete'))} ${esc(o.label)}">✕</button></span>`).join('')}
        <span class="pf-opt"><input data-newopt placeholder="${esc(t('pf_new_option'))}"><button type="button" class="ghost mini" data-act="addopt">${esc(t('pf_add_option'))}</button></span></div>` : ''}
    </div>`;
  }).join('') : `<p class="note">${esc(t('pf_none'))}</p>`;
}
function fieldsChanged(msg) { refreshDerived(); persist(); renderFieldsCard(); renderFieldInputs(); renderTemplateCfg(); renderExportCols(); renderRecords(); renderFilters(); renderChart(); if (msg) $('pf-status').textContent = msg; }
/** Change a field's type between text and list without losing values. */
function changeType(d, type) {
  if (type === d.type) return;
  for (const r of state.records) {
    const v = r.fields?.[d.id]; if (v == null || v === '') continue;
    if (d.type === 'select' && type === 'text') r.fields[d.id] = labelOf(d, v);
    else if (d.type === 'text' && type === 'select') r.fields[d.id] = ensureOption(d, v).id;
  }
  d.type = type; if (type === 'select') d.options ??= [];
}
$('pf-presets').addEventListener('click', e => {
  const b = e.target.closest('[data-preset]'); if (!b) return;
  const d = addPreset(defs(), b.dataset.preset, t);
  fieldsChanged(t('pf_preset_added', { f: d.name }));
});
$('pf-new').addEventListener('submit', e => {
  e.preventDefault();
  const F = e.target.elements, name = F.name.value.trim(); if (!name) return;
  if (defs().some(d => d.name.trim().toLowerCase() === name.toLowerCase())) { $('pf-status').textContent = t('pf_exists'); return; }
  const d = makeField(defs(), { name, type: F.type.value, scope: F.scope.value, sensitive: false });
  F.name.value = '';
  fieldsChanged(t('pf_added', { f: d.name }));
});
$('pf-list').addEventListener('change', e => {
  const item = e.target.closest('.pf-item'); if (!item) return;
  const d = defs().find(x => x.id === item.dataset.id); if (!d) return;
  const k = e.target.dataset.k;
  if (k === 'name' && e.target.value.trim()) d.name = e.target.value.trim();
  else if (k === 'type') changeType(d, e.target.value);
  else if (k === 'scope') d.scope = e.target.value;
  else if (k === 'active') d.active = e.target.checked;
  else if (k === 'sensitive') d.sensitive = e.target.checked;
  else if (e.target.dataset.opt) { const o = d.options.find(x => x.id === e.target.dataset.opt); if (o && e.target.value.trim()) o.label = e.target.value.trim(); }
  else return;
  fieldsChanged(k === 'active' ? t(d.active ? 'pf_reactivated' : 'pf_deactivated', { f: d.name }) : '');
});
$('pf-list').addEventListener('click', e => {
  const item = e.target.closest('.pf-item'); if (!item) return;
  const d = defs().find(x => x.id === item.dataset.id); if (!d) return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.act === 'up' || b.dataset.act === 'down') { moveField(defs(), d.id, b.dataset.act === 'up' ? -1 : 1); fieldsChanged(); return; }
  if (b.dataset.act === 'addopt') {
    const inp = item.querySelector('[data-newopt]'), v = inp.value.trim(); if (!v) return;
    ensureOption(d, v); fieldsChanged(); return;
  }
  if (b.dataset.delopt) {
    const id = b.dataset.delopt, n = state.records.filter(r => r.fields?.[d.id] === id).length;
    if (n && !confirm(t('pf_confirm_delopt', { o: labelOf(d, id), n }))) return;
    d.options = d.options.filter(o => o.id !== id);
    for (const r of state.records) if (r.fields?.[d.id] === id) delete r.fields[d.id];
    fieldsChanged(); return;
  }
  if (b.dataset.act === 'del') {
    const n = usage(d.id);
    if (!confirm(t('pf_confirm_delete', { f: d.name, n }))) return;
    state.settings.fieldDefs = defs().filter(x => x.id !== d.id);
    for (const r of state.records) if (r.fields) delete r.fields[d.id];
    if (state.settings.filters?.f) delete state.settings.filters.f[d.id];
    if (state.settings.groupBy === d.id) state.settings.groupBy = 'group';
    fieldsChanged(t('pf_deleted', { f: d.name }));
  }
});

// ---------------------------------------------------------------- master template (configurable per project)
const tplCfg = () => (state.settings.templateCfg ??= defaultTemplateCfg(defs()));
const colLabel = (k, T = t) => k.startsWith('f:') ? (defs().find(d => d.id === k.slice(2))?.name ?? k) : T(k);
function renderTemplateCfg() {
  const cfg = tplCfg(), avail = optionalColumns(defs());
  const chosen = cfg.optional.filter(k => avail.includes(k)), rest = avail.filter(k => !chosen.includes(k));
  const unit = k => MEASURES.find(m => m.key === k)?.unit;
  $('tpl-cols').innerHTML = `<p class="note"><strong>${esc(t('tpl_required'))}</strong> ${REQUIRED.map(k => `${esc(t(k))}${unit(k) ? ` (${unit(k)})` : ''}`).join(' · ')}</p>
    <ol class="tpl-list">${chosen.map((k, i) => `<li data-k="${esc(k)}"><label class="inline-check"><input type="checkbox" checked> ${esc(colLabel(k))}</label>
      <span class="actions"><button type="button" class="ghost mini" data-mv="-1" ${i ? '' : 'disabled'} aria-label="${esc(t('move_up'))}">↑</button><button type="button" class="ghost mini" data-mv="1" ${i < chosen.length - 1 ? '' : 'disabled'} aria-label="${esc(t('move_down'))}">↓</button></span></li>`).join('')}
    ${rest.map(k => `<li data-k="${esc(k)}" class="off"><label class="inline-check"><input type="checkbox"> ${esc(colLabel(k))}</label></li>`).join('')}</ol>`;
}
$('tpl-cols').addEventListener('change', e => {
  const li = e.target.closest('li[data-k]'); if (!li) return;
  const cfg = tplCfg(), k = li.dataset.k;
  cfg.optional = e.target.checked ? [...cfg.optional.filter(x => x !== k), k] : cfg.optional.filter(x => x !== k);
  persist(); renderTemplateCfg();
});
$('tpl-cols').addEventListener('click', e => {
  const b = e.target.closest('[data-mv]'), li = e.target.closest('li[data-k]'); if (!b || !li) return;
  const cfg = tplCfg(), avail = optionalColumns(defs()), list = cfg.optional.filter(k => avail.includes(k));
  const i = list.indexOf(li.dataset.k), j = i + +b.dataset.mv; if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]]; cfg.optional = list; persist(); renderTemplateCfg();
});
$('btn-master-template').addEventListener('click', async () => {
  const T = tx();
  const bytes = await writeXlsx(buildMasterTemplate(tplCfg(), defs(), T));
  download(`plantilla_maestra_${stamp()}.xlsx`, bytes, XLSX_TYPE);
});

// ---------------------------------------------------------------- exported data columns (individual data)
/** Columns of individual-data exports. Birth date and sensitive fields (e.g. ethnicity) are off by default. */
function exportColDefaults() {
  return { birth_date: false, age: true, age_source: true, ...Object.fromEntries(defs().map(d => ['f:' + d.id, !d.sensitive])) };
}
const exportCols = () => ({ ...exportColDefaults(), ...(state.settings.exportCols ?? {}) });
function renderExportCols() {
  const C = exportCols();
  const keys = ['age', 'age_source', 'birth_date', ...sortedDefs(defs()).map(d => 'f:' + d.id)];
  $('export-cols').innerHTML = keys.map(k => `<label><input type="checkbox" data-xc="${esc(k)}" ${C[k] ? 'checked' : ''}> ${esc(k === 'age' ? t('age_col') : k === 'age_source' ? t('age_source_col') : colLabel(k))}${k === 'birth_date' || defs().find(d => 'f:' + d.id === k)?.sensitive ? ` <span class="note">(${esc(t('xc_sensitive'))})</span>` : ''}</label>`).join('')
    + `<label><input type="checkbox" id="xc-zip" ${state.settings.exportIndividual ? 'checked' : ''}> ${esc(t('xc_zip'))}</label>`;
}
$('export-cols').addEventListener('change', e => {
  if (e.target.id === 'xc-zip') state.settings.exportIndividual = e.target.checked;
  else if (e.target.dataset.xc) state.settings.exportCols = { ...exportCols(), [e.target.dataset.xc]: e.target.checked };
  persist();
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
    const res = await readInput(f.name, new Uint8Array(await f.arrayBuffer()), state.records, { format: $('import-format').value, fieldDefs: defs() });
    state.pendingImport = { name: f.name, ...res, ...newImportState() };
    if (res.kind === 'somatotype') {
      const split = res.sources.find(x => x.key === 'sport_part2') && res.entries.filter(e => String(e.sport ?? '').includes('_')).length > res.entries.length / 2;
      const best = split ? { key: 'sport_part1' } : res.sources.find(x => x.key === 'sport' && x.distinct > 1) ?? res.sources.find(x => x.distinct > 1) ?? { key: 'file' };
      state.pendingImport.opts = { group: best.key, position: split ? 'sport_part2' : 'none', normalize: true, idMode: state.settings.somaIdMode ?? 'name', components: state.settings.somaComp ?? 'recompute', fileLabel: f.name.replace(/\.[^.]+$/, '') };
      await convertPending();
    } else revalidate();
  } catch (err) { state.pendingImport = { name: f.name, error: String(err.message ?? err), results: [] }; }
  renderImportPreview();
});
/** Per-import working state: field definitions are edited on a copy until the import is confirmed. */
const newImportState = () => ({ defs: structuredClone(defs()), mapping: {}, valueMap: {}, decisions: {}, dupPolicy: 'flag' });
/** Re-validate a template import with the current column assignment and option decisions. */
function revalidate() {
  const P = state.pendingImport; if (!P || P.kind !== 'template' || !P.table) return;
  const H0 = mapHeader(P.table[0] ?? [], { fieldDefs: P.defs, mapping: P.mapping });
  const table = P.table.map((row, ri) => ri === 0 ? row : (row ?? []).map((v, ci) => {
    const k = H0.keys[ci]; if (!k?.startsWith('f:') || v == null) return v;
    const vm = P.valueMap[k.slice(2)], key = String(v).trim();
    return vm && key in vm ? vm[key] : v;
  }));
  const r = validateTable(table, state.records, { fieldDefs: P.defs, mapping: P.mapping });
  P.header = r.header; P.results = r.results;
  afterValidation(P);
}
/** Shared by template and SOMATOTYPE imports: derived ages, unknown options, athlete-level conflicts. */
function afterValidation(P) {
  for (const x of P.results) if (x.ok) {
    const rec = x.record; rec.fields ??= {};
    if (!rec.birth_date && rec.extra?.birth_date) rec.birth_date = rec.extra.birth_date;
    if (rec.age_reported == null && Number.isFinite(rec.extra?.age)) rec.age_reported = rec.extra.age;
    enrich(rec, P.defs);
  }
  P.unknown = {};
  for (const x of P.results) for (const w of x.warnings) if (w.code === 'field_unknown_option') {
    const id = w.field.slice(2); (P.unknown[id] ??= new Map()).set(w.value, (P.unknown[id].get(w.value) ?? 0) + 1);
  }
  P.conflicts = athleteConflicts(P.results.filter(x => x.ok).map(x => x.record), state.records, P.defs);
  for (const c of P.conflicts) { const k = `${c.athlete_id}|${c.key}`; if (!(k in P.decisions)) P.decisions[k] = c.existing != null ? 'keep' : ''; }
}

/** (Re)convert SOMATOTYPE entries with the options chosen in the preview. */
async function convertPending() {
  const P = state.pendingImport; if (!P || P.kind !== 'somatotype') return;
  if (!state.settings.salt) { state.settings.salt = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); persist(); }
  const c = await convertSomaEntries(P.entries, { ...P.opts, salt: state.settings.salt }, state.records);
  P.results = c.results; P.agreement = c.agreement; P.merges = c.merges;
  afterValidation(P);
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
  const fieldName = k => k.startsWith('f:') ? ((state.pendingImport?.defs ?? defs()).find(d => d.id === k.slice(2))?.name ?? k) : T(k);
  const body = problemRows(results).map(p => [p.row, p.athlete_id, T('level_' + p.level), fieldName(p.field), msg(p),
    p.ref_row ? `${T('row')} ${p.ref_row}` : typeof p.value === 'number' ? fmtNum(p.value, lang, 2) : p.value,
    p.level === 'review' ? [T(p.where), p.group ? `${T('group')}: ${p.group}` : ''].filter(Boolean).join(' · ') : p.code]);
  return [head, ...body];
}

/** Column assignment of a template import (source header → key, project field or new field). */
function mappingHTML(P) {
  const head = P.table?.[0] ?? []; if (!head.length) return '';
  const sample = ci => { for (const row of P.table.slice(1)) { const v = row?.[ci]; if (v != null && String(v).trim() !== '') return String(v); } return ''; };
  const opts = [['', t('map_ignore')], ...TARGET_KEYS.map(k => [k, t(k)]), ...sortedDefs(P.defs).map(d => ['f:' + d.id, `${t('map_field')}: ${d.name}${d.active === false ? ` (${t('pf_inactive_s')})` : ''}`]),
    ['new:select', t('map_new_select')], ['new:text', t('map_new_text')], ['new:number', t('map_new_number')]];
  return `<details class="map-box" ${P.header?.missing.length || P.header?.unknown.length ? 'open' : ''}><summary>${esc(t('map_title'))}</summary><p class="note">${esc(t('map_help'))}</p>
    <div class="table-wrap" style="max-height:260px"><table><thead><tr><th>${esc(t('map_col'))}</th><th>${esc(t('map_example'))}</th><th>${esc(t('map_target'))}</th></tr></thead><tbody>
    ${head.map((h, ci) => { const cur = P.header?.keys[ci] ?? ''; return `<tr><td>${esc(h ?? '')}</td><td>${esc(sample(ci))}</td><td><select data-map="${ci}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td></tr>`; }).join('')}
    </tbody></table></div></details>`;
}
/** Unknown list values found in the file: assign to an option, add as a new option, or leave empty. */
function unknownHTML(P) {
  const ids = Object.keys(P.unknown ?? {}); if (!ids.length) return '';
  return `<div class="card-sunk"><p><strong>${esc(t('uo_title'))}</strong></p><p class="note">${esc(t('uo_help'))}</p>
    ${ids.map(id => { const d = P.defs.find(x => x.id === id); return [...P.unknown[id]].map(([v, n]) => `<label class="uo"><span>${esc(d?.name ?? id)}: «${esc(v)}» (${n})</span>
      <select data-uo="${esc(id)}" data-v="${esc(v)}"><option value="">${esc(t('uo_empty'))}</option><option value="__add__">${esc(t('uo_add'))}</option>${(d?.options ?? []).map(o => `<option value="${esc(o.id)}">${esc(t('uo_map', { o: o.label }))}</option>`).join('')}</select></label>`).join(''); }).join('')}</div>`;
}
/** Athlete-level conflicts: an explicit decision is required before anything is overwritten. */
function conflictsHTML(P) {
  if (!P.conflicts?.length) return '';
  const L = state.settings.lang, show = (k, v) => v == null ? '—' : k === 'birth_date' ? fmtDate(v, L) : labelOf(P.defs.find(d => d.id === k.slice(2)), v);
  const name = k => k === 'birth_date' ? t('birth_date') : (P.defs.find(d => d.id === k.slice(2))?.name ?? k);
  return `<div class="card-sunk"><p><strong>${esc(t('cf_conf_title', { n: P.conflicts.length }))}</strong></p><p class="note">${esc(t('cf_conf_help'))}</p>
    <div class="table-wrap" style="max-height:240px"><table><thead><tr><th>${esc(t('athlete_id'))}</th><th>${esc(t('col_field'))}</th><th>${esc(t('cf_conf_existing'))}</th><th>${esc(t('cf_conf_incoming'))}</th><th>${esc(t('cf_conf_decision'))}</th></tr></thead><tbody>
    ${P.conflicts.map(c => { const k = `${c.athlete_id}|${c.key}`, dcur = P.decisions[k] ?? '';
      const opts = [...(c.existing != null ? [['keep', t('cf_keep', { v: show(c.key, c.existing) })]] : [['', t('cf_choose')]]), ...c.incoming.filter(v => v !== c.existing).map(v => ['v:' + v, t('cf_use', { v: show(c.key, v) })])];
      return `<tr class="${dcur ? '' : 'warn'}"><td>${esc(c.athlete_id)}</td><td>${esc(name(c.key))}</td><td>${esc(c.existingAll?.map(v => show(c.key, v)).join(' / ') || '—')}</td><td>${esc(c.incoming.map(v => show(c.key, v)).join(' / '))}</td>
        <td><select data-dec="${esc(k)}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === dcur ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td></tr>`; }).join('')}
    </tbody></table></div></div>`;
}
function renderImportPreview() {
  const P = state.pendingImport, L = state.settings.lang; if (!P) { $('import-preview').innerHTML = ''; return; }
  if (P.error) { $('import-preview').innerHTML = `<p class="field-msg">${esc(t('project_error', { e: P.error }))}</p>`; return; }
  const R = P.results, valid = R.filter(r => r.ok);
  const invalid = R.filter(r => !r.ok), warn = valid.filter(r => r.warnings.length), dups = valid.filter(r => r.dups.length);
  const known = new Set(state.records.map(r => r.athlete_id));
  const dupEx = valid.filter(r => r.dups.some(d => d.where === 'dup_existing'));
  const newAth = new Set(valid.filter(r => !known.has(r.record.athlete_id)).map(r => r.record.athlete_id)).size;
  const newVisits = valid.filter(r => known.has(r.record.athlete_id) && !r.dups.some(d => d.where === 'dup_existing')).length;
  const H = P.header;
  const notes = [P.sheet && P.kind !== 'somatotype' ? t('header_sheet', { s: P.sheet }) : '', H?.missing.length ? t('header_missing', { c: H.missing.join(', ') }) : '', H?.unknown.length ? t('header_unknown', { c: H.unknown.join(', ') }) : ''].filter(Boolean);
  const table = problemTable(R, t, L);
  const pending = (P.conflicts ?? []).filter(c => !P.decisions[`${c.athlete_id}|${c.key}`]).length;
  $('import-preview').innerHTML = `<p><strong>${esc(P.name)}</strong> — ${esc(t('import_summary', { read: R.length, valid: valid.length, invalid: invalid.length, warn: warn.length, dups: dups.length }))}</p>
    <p class="note">${esc(t('import_breakdown', { a: newAth, v: newVisits, d: dupEx.length, c: (P.conflicts ?? []).length }))}</p>
    ${P.kind === 'somatotype' ? somaOptionsHTML(P) : mappingHTML(P)}
    ${notes.map(n => `<p class="note">${esc(n)}</p>`).join('')}
    ${P.unknown?.length ? `<p class="note">${esc(t('header_unknown', { c: P.unknown.join(', ') }))}</p>` : ''}
    ${P.kind === 'template' ? unknownHTML(P) : ''}
    ${conflictsHTML(P)}
    ${dupEx.length ? `<label class="dup-policy"><span>${esc(t('dp_label', { n: dupEx.length }))}</span><select id="dup-policy">${['flag', 'skip', 'update'].map(v => `<option value="${v}" ${P.dupPolicy === v ? 'selected' : ''}>${esc(t('dp_' + v))}</option>`).join('')}</select></label>` : ''}
    ${table.length > 1 ? `<div class="table-wrap" style="max-height:260px"><table><thead><tr>${table[0].map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${table.slice(1).map(r => `<tr class="${r[2] === t('level_error') ? 'err' : 'warn'}">${r.map((c, i) => `<td${i === 0 ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="note">${esc(t('no_errors'))}</p>`}
    ${pending ? `<p class="field-msg">${esc(t('cf_pending', { n: pending }))}</p>` : ''}
    <div class="actions"><button class="primary" id="btn-import" ${valid.length && !pending ? '' : 'disabled'}>${esc(t('import_valid'))} (${valid.length})</button>
    ${table.length > 1 ? `<button class="ghost" id="btn-err-csv">${esc(t('export_errors_csv'))}</button><button class="ghost" id="btn-err-xlsx">${esc(t('export_errors_xlsx'))}</button>` : ''}
    <button class="ghost" id="btn-import-cancel">${esc(t('clear'))}</button></div>`;
  $('btn-import').onclick = () => commitImport(P, valid);
  const base = P.name.replace(/\.[^.]+$/, '');
  if ($('btn-err-csv')) $('btn-err-csv').onclick = () => download(`${base}_problemas.csv`, toCSV(problemTable(R, tx(), state.settings.exportLang)));
  if ($('btn-err-xlsx')) $('btn-err-xlsx').onclick = async () => download(`${base}_problemas.xlsx`, await writeXlsx([{ name: 'problemas', rows: problemTable(R, tx(), state.settings.exportLang), widths: [8, 14, 12, 26, 40, 12, 30] }]), XLSX_TYPE);
  $('btn-import-cancel').onclick = () => { state.pendingImport = null; renderImportPreview(); };
  if ($('dup-policy')) $('dup-policy').onchange = e => { P.dupPolicy = e.target.value; };
  const box = $('import-preview');
  box.querySelectorAll('[data-map]').forEach(el => el.addEventListener('change', () => {
    let v = el.value;
    if (v.startsWith('new:')) { const d = makeField(P.defs, { name: String(P.table[0][+el.dataset.map] ?? '').replace(/\s*\[[^\]]*\]\s*$/, '').trim() || t('pf_new_default'), type: v.slice(4), scope: 'visit' }); v = 'f:' + d.id; }
    P.mapping[+el.dataset.map] = v || null; revalidate(); renderImportPreview();
  }));
  box.querySelectorAll('[data-uo]').forEach(el => el.addEventListener('change', () => {
    const d = P.defs.find(x => x.id === el.dataset.uo); if (!d) return;
    const raw = el.dataset.v; (P.valueMap[d.id] ??= {});
    if (el.value === '__add__') { ensureOption(d, raw); delete P.valueMap[d.id][raw]; }
    else if (el.value) P.valueMap[d.id][raw] = d.options.find(o => o.id === el.value)?.label ?? '';
    else P.valueMap[d.id][raw] = '';
    revalidate(); renderImportPreview();
  }));
  box.querySelectorAll('[data-dec]').forEach(el => el.addEventListener('change', () => { P.decisions[el.dataset.dec] = el.value; renderImportPreview(); }));
  box.querySelectorAll('[data-o]').forEach(el => el.addEventListener('change', async () => {
    P.opts[el.dataset.o] = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.o === 'idMode') state.settings.somaIdMode = el.value;
    if (el.dataset.o === 'components') state.settings.somaComp = el.value;
    await convertPending(); renderImportPreview();
  }));
}
/** Confirm an import: field definitions, new records, duplicate policy and athlete-level decisions. */
function commitImport(P, valid) {
  state.settings.fieldDefs = P.defs;
  let added = 0, skipped = 0, updated = 0;
  for (const r of valid) {
    const ex = r.dups.find(d => d.where === 'dup_existing');
    if (ex && P.dupPolicy === 'skip') { skipped++; continue; }
    if (ex && P.dupPolicy === 'update') {
      const tgt = state.records.find(x => x.uid === ex.ref);
      if (tgt) { if (r.record.birth_date) tgt.birth_date = r.record.birth_date; if (r.record.age_reported != null) tgt.age_reported = r.record.age_reported; tgt.fields = { ...(tgt.fields ?? {}), ...r.record.fields }; updated++; continue; }
    }
    state.records.push({ ...r.record, uid: newUid(), source: P.name, review: r.dups.map(d => d.code), reviewed: false });
    added++;
  }
  const typed = (key, v) => { const d = key.startsWith('f:') ? defs().find(x => x.id === key.slice(2)) : null; return d?.type === 'number' ? Number(v) : v; };
  for (const c of P.conflicts ?? []) {
    const dec = P.decisions[`${c.athlete_id}|${c.key}`];
    const val = dec === 'keep' ? c.existing : dec?.startsWith('v:') ? dec.slice(2) : null;
    if (val != null) setAthleteValue(state.records, c.athlete_id, c.key, typed(c.key, val));
  }
  for (const id of new Set(valid.map(r => r.record.athlete_id))) for (const [k, v] of Object.entries(athleteProfile(state.records, id, defs()))) setAthleteValue(state.records, id, k, v);
  migrateProject(state.records, state.settings, { positionName: t('position_field') });
  state.pendingImport = null; refreshDerived(); persist();
  $('import-preview').innerHTML = `<p class="status">${esc(t('imported_ok', { n: added }))}${skipped ? ' ' + esc(t('import_skipped', { n: skipped })) : ''}${updated ? ' ' + esc(t('import_updated', { n: updated })) : ''}</p>`;
  renderFieldsCard(); renderFieldInputs(); renderTemplateCfg(); renderExportCols(); renderRecords(); renderFilters(); renderChart();
}
$('btn-demo').addEventListener('click', async () => {
  const raws = syntheticSample({ n: 40, groups: ['Equipo A', 'Equipo B'], visits: 1 })
    .concat(syntheticSample({ n: 1, groups: ['Equipo A'], visits: 3, seed: 7 }).map(r => ({ ...r, athlete_id: 'T0001' })));
  const bytes = new TextEncoder().encode(toCSV([COLUMNS, ...raws.map(r => COLUMNS.map(k => r[k]))]));
  state.pendingImport = { name: 'ejemplo_sintetico.csv', kind: 'template', ...(await readTabular('ejemplo_sintetico.csv', bytes, state.records, { fieldDefs: defs() })), ...newImportState() };
  revalidate(); renderImportPreview();
});

// ---------------------------------------------------------------- project and data export
const DERIVED = ['endo', 'meso', 'ecto', 'hwr', 'X', 'Y', 'category', 'component_source', 'stored_endo', 'stored_meso', 'stored_ecto', 'sex', 'flags', 'review', 'reviewed', 'source'];
/** Individual data with the columns chosen in «Columnas de los datos exportados» (birth date and sensitive fields off by default). */
function dataTable(records = state.records, T = t) {
  const C = exportCols(), L = state.settings.lang;
  const fdefs = sortedDefs(defs()).filter(d => C['f:' + d.id]);
  const base = COLUMNS.filter(k => k !== 'position');
  const head = [...base, ...(C.birth_date ? ['birth_date'] : []), ...(C.age ? ['age_decimal'] : []), ...(C.age_source ? ['age_source', 'age_reported'] : []), ...fdefs.map(d => d.name), ...DERIVED];
  return [head, ...records.map(r => [
    ...base.map(k => MEASURES.some(m => m.key === k) ? r.measures?.[k] ?? '' : r[k]),
    ...(C.birth_date ? [r.birth_date ?? ''] : []), ...(C.age ? [Number.isFinite(r.age) ? r.age : ''] : []), ...(C.age_source ? [r.ageSource ?? '', r.age_reported ?? ''] : []),
    ...fdefs.map(d => labelOf(d, r.fields?.[d.id])),
    r.endo, r.meso, r.ecto, r.hwr ?? '', r.X, r.Y, r.category, r.componentSource ?? 'computed', r.stored?.endo ?? '', r.stored?.meso ?? '', r.stored?.ecto ?? '', r.extra?.sex ?? '', (r.flags ?? []).join('|'), (r.review ?? []).join('|'), r.reviewed ? 1 : 0, r.source ?? ''])];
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
    const p = parseProject(await f.text(), { positionName: t('position_field') });
    loadProject(p);
    $('project-status').textContent = t('project_loaded', { n: p.records.length }) + (p.problems.length ? ' ' + t('project_problems', { n: p.problems.length }) : '');
  } catch (err) { $('project-status').textContent = t('project_error', { e: err.message }); }
});
$('btn-project-new').addEventListener('click', () => {
  if (state.records.length && !confirm(t('confirm_new'))) return;
  loadProject({ records: [], settings: { styles: {}, groupsOff: [], visit: 'all', fieldDefs: [], filters: {}, groupBy: 'group', templateCfg: null, exportCols: null, layout: null } });
  $('project-status').textContent = '';
});
function loadProject(p) {
  state.records = p.records;
  Object.assign(state.settings, { fieldDefs: [], filters: {}, groupBy: 'group', templateCfg: null, exportCols: null }, p.settings);
  migrateProject(state.records, state.settings, { positionName: t('position_field') });
  refreshDerived();
  state.pendingImport = null; state.editing = null;
  persist(); applyI18n();
}

// ---------------------------------------------------------------- chart
const groupsAll = () => [...new Set(scoped().map(r => r.group))].sort((a, b) => a.localeCompare(b));
function styleOf(g) {
  const S = state.settings.styles;
  if (!S[g]) S[g] = defaultStyle(groupsAll().indexOf(g) >= 0 ? groupsAll().indexOf(g) : Object.keys(S).length);
  return S[g];
}
function filtered() {
  const off = new Set(state.settings.groupsOff);
  let R = scoped().filter(r => !off.has(r.group));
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
  renderCharFilters();
}
/** Grouping selector and characteristic filters (age range [min, max), list values, numeric ranges). */
function renderCharFilters() {
  const F = state.settings.filters ?? {}, L = state.settings.lang;
  const gb = catDefs().some(d => d.id === state.settings.groupBy) ? state.settings.groupBy : 'group';
  $('group-by').innerHTML = [['group', t('group')], ...catDefs().map(d => [d.id, d.name])].map(([v, l]) => `<option value="${esc(v)}" ${v === gb ? 'selected' : ''}>${esc(l)}</option>`).join('');
  $('group-by-note').textContent = sensitiveGrouping() ? t('gb_sensitive') : gb !== 'group' ? t('gb_note', { f: defs().find(d => d.id === gb)?.name ?? '' }) : '';
  if (document.activeElement?.id !== 'cf-age-min') $('cf-age-min').value = F.ageMin ?? '';
  if (document.activeElement?.id !== 'cf-age-max') $('cf-age-max').value = F.ageMax ?? '';
  const withAge = state.records.filter(r => Number.isFinite(r.age)).length;
  $('cf-age-min').title = $('cf-age-max').title = t('cf_age_title', { n: withAge, N: state.records.length });
  $('cf-fields').innerHTML = activeDefs().map(d => {
    const sel = F.f?.[d.id];
    if (d.type === 'number') return `<fieldset class="cf-field"><legend>${esc(d.name)}</legend><div class="fields">
      <label><span>${esc(t('cf_min'))}</span><input type="number" step="any" data-cfn="${esc(d.id)}" data-b="min" value="${sel?.min ?? ''}"></label>
      <label><span>${esc(t('cf_max'))}</span><input type="number" step="any" data-cfn="${esc(d.id)}" data-b="max" value="${sel?.max ?? ''}"></label></div></fieldset>`;
    const vals = d.type === 'select' ? d.options.map(o => [o.id, o.label]) : [...new Set(state.records.map(r => r.fields?.[d.id]).filter(v => v != null && v !== ''))].sort().map(v => [String(v), String(v)]);
    const count = v => state.records.filter(r => (r.fields?.[d.id] == null || r.fields[d.id] === '' ? MISSING : String(r.fields[d.id])) === v).length;
    const on = new Set(Array.isArray(sel) ? sel : []);
    return `<details class="cf-field" ${on.size ? 'open' : ''}><summary>${esc(d.name)}${on.size ? ` · ${on.size}` : ''}${d.sensitive ? ` <span class="note">(${esc(t('xc_sensitive'))})</span>` : ''}</summary><div class="checks">
      ${[...vals, [MISSING, t('missing_value')]].map(([v, l]) => `<label><input type="checkbox" data-cf="${esc(d.id)}" value="${esc(v)}" ${on.has(v) ? 'checked' : ''}> ${esc(l)} <span class="note">(${count(v)})</span></label>`).join('')}
      </div></details>`;
  }).join('');
  const active = (Number.isFinite(F.ageMin) || Number.isFinite(F.ageMax) ? 1 : 0) + Object.values(F.f ?? {}).filter(v => Array.isArray(v) ? v.length : v && (Number.isFinite(v.min) || Number.isFinite(v.max))).length;
  $('cf-clear').disabled = !active;
  $('cfilters').querySelector('summary').textContent = t('cf_title') + (active ? ` · ${t('cf_active', { n: active })}` : '');
}
const filtersChanged = () => { persist(); renderFilters(); renderChart(); renderGroups(); renderCats(); renderLong(); renderLayout(); };
$('group-by').addEventListener('change', e => { state.settings.groupBy = e.target.value; state.settings.groupsOff = []; filtersChanged(); });
for (const id of ['cf-age-min', 'cf-age-max']) $(id).addEventListener('change', e => {
  const v = e.target.value === '' ? null : parseFloat(String(e.target.value).replace(',', '.'));
  state.settings.filters = { ...(state.settings.filters ?? {}), [id === 'cf-age-min' ? 'ageMin' : 'ageMax']: Number.isFinite(v) ? v : null };
  filtersChanged();
});
$('cf-fields').addEventListener('change', e => {
  const F = (state.settings.filters ??= {}); F.f ??= {};
  if (e.target.dataset.cf) { const id = e.target.dataset.cf, cur = new Set(Array.isArray(F.f[id]) ? F.f[id] : []); e.target.checked ? cur.add(e.target.value) : cur.delete(e.target.value); F.f[id] = [...cur]; }
  else if (e.target.dataset.cfn) { const id = e.target.dataset.cfn, v = e.target.value === '' ? null : Number(e.target.value); F.f[id] = { ...(Array.isArray(F.f[id]) ? {} : F.f[id] ?? {}), [e.target.dataset.b]: Number.isFinite(v) ? v : null }; }
  else return;
  filtersChanged();
});
$('cf-clear').addEventListener('click', () => { state.settings.filters = {}; filtersChanged(); });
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
  if (!p.isMean && sensitiveGrouping()) { box.innerHTML = `<p class="note">${esc(t('gb_sensitive_sel', { g: p.group }))}</p>`; return; }
  const rows = p.isMean
    ? [[t('group'), p.group], [t('n'), p.n]]
    : [[t('athlete_id'), p.alias || p.athlete_id], [t('group'), p.team ?? p.group], [t('date'), fmtDate(p.date, L)], [t('visit'), p.visit],
       ...(Number.isFinite(p.age) ? [[t('age_col'), `${fmtNum(p.age, L, 2)}${p.ageSource === 'reported' ? ` (${t('age_reported_badge')})` : ''}`]] : []),
       ...activeDefs().filter(d => !d.sensitive && p.fields?.[d.id] != null).map(d => [d.name, labelOf(d, p.fields[d.id])])];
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
  const recs = scoped().filter(r => !off.has(r.group));
  if (!recs.length) { out.innerHTML = `<section class="card"><p class="note">${esc(t('none_yet'))}</p></section>`; return; }
  const c = compareGroups(recs, { rule, df: state.settings.dfRule ?? 'carter' });
  state.lastComparison = c;
  const MO = masterOpt(), byOpts = masterByOptions(t);
  $('mt-by').innerHTML = byOpts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  $('mt-by').value = byOpts.some(o => o[0] === MO.by) ? MO.by : 'group'; $('mt-alpha').value = String(MO.alpha); $('mt-min').value = MO.minN;
  const MT = masterTable(masterData(recs, rule), { t, lang: L, dec: D, byLabel: masterByLabel(t), ruleNote: rule === 'all' ? '' : t('note_rule_short', { r: rules.find(r => r[0] === rule)[1] }) });
  const m = v => fmtNum(v, L, D.mean), sdv = v => fmtNum(v, L, D.sd), st = v => fmtNum(v, L, D.stat), pv = v => fmtP(v, L, D.p);
  const soma = x => [x.endo, x.meso, x.ecto].map(m).join('–');
  const comp = (g, k) => `${m(g.mean[k])} ± ${sdv(g.sd[k])}`;
  let html = `<section class="card master"><div class="row-between"><h3 class="cap">${esc(MT.title)}</h3><button type="button" class="ghost mini" id="btn-copy-master">${esc(t('copy_table'))}</button></div>
    <div class="table-wrap plain"><table class="tbl3" id="master-table"><thead><tr>${MT.head.map((h, i) => `<th${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${MT.rows.map(r => `<tr>${r.map((v, i) => `<td${i ? ' class="num"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="note" id="master-note">${esc(MT.note)}</p></section>`;
  state.lastMaster = MT;
  html += descCardHTML(recs, rule) + profileCardHTML(recs, rule);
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
  $('btn-copy-desc')?.addEventListener('click', () => copyTable(state.lastDesc, $('btn-copy-desc')));
  $('btn-copy-pv')?.addEventListener('click', () => copyTable(state.lastProfile, $('btn-copy-pv')));
  out.insertAdjacentHTML('beforeend', crossHTML(recs, rule));
}
// Full descriptive statistics and athlete-versus-group comparison (SOMATOTYPE "Describe" and "Compare a profile" reports).
const selRows = (recs, rule) => rule === 'all' ? recs : onePerAthlete(recs, rule).rows;
const byChrono = (a, b) => a.date.localeCompare(b.date) || a.visit - b.visit;
/** Descriptive statistics of the whole sample or one group, with the per-athlete rule of the Groups tab. */
function describeData(recs, rule, T = t) {
  const rows = selRows(recs, rule);
  const groups = [...new Set(rows.map(r => r.group))].sort((a, b) => a.localeCompare(b));
  const scope = groups.includes(state.settings.descScope) ? state.settings.descScope : '';
  return { D: describeFull(scope ? rows.filter(r => r.group === scope) : rows), groups, scope, label: scope || T('zm_total_lbl') };
}
/** One assessment of the chosen athlete against their group (or the whole sample) without that athlete. */
function profileData(recs, rule, T = t) {
  if (sensitiveGrouping()) return { blocked: true };
  const P = state.settings.profile ?? {};
  const athletes = [...new Set(recs.map(r => r.athlete_id))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!athletes.includes(P.athlete)) return { athletes };
  const own = recs.filter(r => r.athlete_id === P.athlete).sort(byChrono);
  const rec = own.find(r => r.uid === P.uid) ?? own[own.length - 1];
  const refKind = P.ref === 'total' ? 'total' : 'group';
  const refAll = selRows(recs.filter(r => r.athlete_id !== P.athlete), rule);
  const ref = refKind === 'total' ? refAll : refAll.filter(r => r.group === rec.group);
  const refLabel = refKind === 'total' ? T('pv_ref_label_total') : T('pv_ref_label_group', { g: rec.group });
  const athleteLabel = `${rec.athlete_id} (${T('visit').toLowerCase()} ${rec.visit}, ${fmtDate(rec.date, T === t ? state.settings.lang : state.settings.exportLang)})`;
  return { athletes, own, rec, refKind, refLabel, athleteLabel, result: ref.length ? profileVsGroup(rec, ref) : null };
}
const rulesNoteShort = (T, rule) => rule === 'all' ? '' : T('note_rule_short', { r: rulesLabel(T, rule) });
function descCardHTML(recs, rule) {
  const X = describeData(recs, rule), L = state.settings.lang;
  const tb = state.lastDesc = describeTable(X.D, { t, lang: L, dec: dec(), scopeLabel: X.label, ruleNote: rulesNoteShort(t, rule) });
  const opts = [['', t('zm_total_lbl')], ...X.groups.map(g => [g, g])].map(([v, l]) => `<option value="${esc(v)}" ${v === X.scope ? 'selected' : ''}>${esc(l)}</option>`).join('');
  return `<section class="card"><div class="row-between"><h3 class="cap">${esc(t('dt_title'))}</h3><button type="button" class="ghost mini" id="btn-copy-desc">${esc(t('copy_table'))}</button></div>
    <label class="inline"><span>${esc(t('dt_scope'))}</span> <select id="dt-scope">${opts}</select></label>
    <div class="table-wrap plain"><table class="tbl3"><caption>${esc(tb.title)}</caption><thead><tr>${tb.head.map((h, i) => `<th${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${tb.rows.map(r => `<tr>${r.map((v, i) => `<td${i ? ' class="num"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="note">${esc(tb.note)}</p></section>`;
}
function profileCardHTML(recs, rule) {
  const X = profileData(recs, rule), L = state.settings.lang, P = state.settings.profile ?? {};
  state.lastProfile = null;
  const head = `<div class="row-between"><h3 class="cap">${esc(t('pv_title'))}</h3>${X.result ? `<button type="button" class="ghost mini" id="btn-copy-pv">${esc(t('copy_table'))}</button>` : ''}</div>`;
  if (X.blocked) return `<section class="card">${head}<p class="note">${esc(t('pv_sensitive'))}</p></section>`;
  const sel = (id, label, options, value) => `<label><span>${esc(label)}</span><select id="${id}">${options.map(([v, l]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  let html = `<section class="card">${head}<div class="fields">`
    + sel('pv-athlete', t('pv_athlete'), [['', '—'], ...X.athletes.map(a => [a, a])], X.rec ? X.rec.athlete_id : '')
    + (X.rec ? sel('pv-assess', t('pv_assess'), X.own.map(r => [r.uid, `${t('visit')} ${r.visit} · ${fmtDate(r.date, L)} · ${r.group}`]), X.rec.uid) : '')
    + sel('pv-ref', t('pv_ref'), [['group', t('pv_ref_group')], ['total', t('pv_ref_total')]], P.ref === 'total' ? 'total' : 'group') + '</div>';
  if (!X.rec) return html + `<p class="note">${esc(t('pv_choose'))}</p></section>`;
  if (!X.result) return html + `<p class="note">${esc(t('pv_none_ref'))}</p></section>`;
  const tb = state.lastProfile = profileTable(X.result, { t, lang: L, dec: dec(), athleteLabel: X.athleteLabel, refLabel: X.refLabel, ruleNote: rulesNoteShort(t, rule) });
  return html + `<div class="table-wrap plain"><table class="tbl3"><caption>${esc(tb.title)}</caption><thead><tr>${tb.head.map((h, i) => `<th${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${tb.rows.map(r => `<tr>${r.map((v, i) => `<td${i ? ' class="num"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="note">${esc(tb.note)}</p></section>`;
}
$('cmp-out').addEventListener('change', e => {
  const id = e.target.id, v = e.target.value;
  if (id === 'dt-scope') state.settings.descScope = v;
  else if (id === 'pv-athlete') state.settings.profile = { ...(state.settings.profile ?? {}), athlete: v, uid: null };
  else if (id === 'pv-assess') state.settings.profile = { ...(state.settings.profile ?? {}), uid: v };
  else if (id === 'pv-ref') state.settings.profile = { ...(state.settings.profile ?? {}), ref: v };
  else return;
  persist(); renderGroups();
});
const masterOpt = () => ({ by: 'group', alpha: 0.05, minN: 2, ...(state.settings.master ?? {}) });
/** Factors of the master table: the current grouping, each categorical field and grouping × field. Legacy 'position' maps to the position field. */
function masterByOptions(T) {
  const g = state.settings.groupBy !== 'group' ? defs().find(d => d.id === state.settings.groupBy)?.name ?? T('mt_by_group') : T('mt_by_group');
  return [['group', g], ...catDefs().filter(d => d.id !== state.settings.groupBy).flatMap(d => [['field:' + d.id, d.name.toLowerCase()], ['group_field:' + d.id, `${g} × ${d.name.toLowerCase()}`]])];
}
function masterBy() {
  const by = masterOpt().by, pos = defs().find(d => d.role === 'position');
  if (by === 'position' && pos) return 'field:' + pos.id;
  if (by === 'group_position' && pos) return 'group_field:' + pos.id;
  return masterByOptions(t).some(o => o[0] === by) ? by : 'group';
}
const masterByLabel = T => masterByOptions(T).find(o => o[0] === masterBy())?.[1];
function masterData(recs, rule) {
  const O = catOpt();
  return masterComparison(recs, { by: masterBy(), rule, df: state.settings.dfRule ?? 'carter', alpha: masterOpt().alpha, minN: masterOpt().minN, defs: defs(),
    mc: { monteCarlo: O.mc === 'always' ? true : O.mc === 'never' ? false : 'auto', B: O.B, seed: O.seed } });
}
/** Cross table of two categorical keys (group or fields) with n, denominators, column % and missing values. */
function crossHTML(recs, rule) {
  const keys = [['group', state.settings.groupBy !== 'group' ? (defs().find(d => d.id === state.settings.groupBy)?.name ?? t('group')) : t('group')], ...catDefs().filter(d => d.id !== state.settings.groupBy).map(d => [d.id, d.name])];
  const a = keys.some(k => k[0] === state.settings.xtA) ? state.settings.xtA : keys[1]?.[0] ?? 'group';
  const b = keys.some(k => k[0] === state.settings.xtB) ? state.settings.xtB : 'group';
  $('xt-a').innerHTML = keys.map(([v, l]) => `<option value="${esc(v)}" ${v === a ? 'selected' : ''}>${esc(l)}</option>`).join('');
  $('xt-b').innerHTML = keys.map(([v, l]) => `<option value="${esc(v)}" ${v === b ? 'selected' : ''}>${esc(l)}</option>`).join('');
  if (keys.length < 2 || a === b) return `<section class="card"><h3 class="cap">${esc(t('xt_title'))}</h3><p class="note">${esc(t(keys.length < 2 ? 'xt_need' : 'xt_same'))}</p></section>`;
  const rows = rule === 'all' ? recs : onePerAthlete(recs, rule).rows;
  const X = crossTab(rows, a, b, defs()), L = state.settings.lang, dp = catOpt().dec;
  const name = k => keys.find(x => x[0] === k)?.[1] ?? k;
  const sens = [a, b].some(k => defs().find(d => d.id === k)?.sensitive);
  const head = [`${name(a)} \\ ${name(b)}`, ...X.cols.map((c, j) => `${c} (n = ${X.colTotals[j]})`), `${t('total')} (n = ${X.N})`];
  const body = X.rows.map((r, i) => [r, ...X.cols.map((_, j) => `${X.counts[i][j]} (${fmtNum(X.colTotals[j] ? 100 * X.counts[i][j] / X.colTotals[j] : NaN, L, dp)} %)`), `${X.rowTotals[i]} (${fmtNum(X.N ? 100 * X.rowTotals[i] / X.N : NaN, L, dp)} %)`]);
  const note = [t('xt_note', { a: name(a), b: name(b) }), t('xt_missing', { a: X.missing.a, b: X.missing.b, c: X.missing.both, total: X.total }), rule === 'all' ? '' : t('note_rule_short', { r: rulesLabel(t, rule) }), sens ? t('xt_sensitive') : ''].filter(Boolean).join(' ');
  state.lastCross = { title: t('xt_title_ab', { a: name(a), b: name(b) }), head, rows: body, note };
  return table(state.lastCross.title, head, body, note);
}
$('xt-a').addEventListener('change', e => { state.settings.xtA = e.target.value; persist(); renderGroups(); });
$('xt-b').addEventListener('change', e => { state.settings.xtB = e.target.value; persist(); renderGroups(); });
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
  const R = scoped().filter(r => !off.has(r.group));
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
const lchart2d = new Chart2D($('l2d'), { onPick: showVisit }), lchart3d = new Chart3D($('l3d'), {});
/** Details of a clicked visit in Seguimiento. */
function showVisit(p) {
  const box = $('long-sel'), L = state.settings.lang;
  if (!p?.isVisit) { box.innerHTML = ''; return; }
  const rows = [[t('athlete_id'), p.athlete_id], [t('visit'), p.visit], [t('date'), fmtDate(p.date, L)], ...(Number.isFinite(p.age) ? [[t('age_col'), fmtNum(p.age, L, 2)]] : []),
    [t('endo'), fmtNum(p.endo, L)], [t('meso'), fmtNum(p.meso, L)], [t('ecto'), fmtNum(p.ecto, L)], [t('category'), t('cat_' + classify(p.endo, p.meso, p.ecto))]];
  box.innerHTML = `<strong>${esc(t('lg_visit_sel'))}</strong><dl>${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`;
}
/** Legend of the trajectory markers (also used in captions). */
const trackLegendText = T => T('lg_legend') + (state.settings.longNumbers ? ' ' + T('lg_legend_numbers') : '');
function renderLong() {
  if ($('panel-long').hidden) return;
  const L = state.settings.lang, D = dec(), f = v => fmtNum(v, L, D.mean), st = v => fmtNum(v, L, D.stat);
  const sgn = v => (v > 0 ? '+' : '') + fmtNum(v, L, D.mean);
  const off = new Set(state.settings.groupsOff);
  const R = scoped().filter(r => !off.has(r.group));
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
  const full = id ? trajectory(R, id) : null;
  const vlist = full?.visits ?? [];
  const opts = vlist.map(v => `<option value="${v.visit}">${esc(`${t('visit')} ${v.visit} · ${fmtDate(v.date, L)}`)}</option>`).join('');
  $('long-from').innerHTML = opts; $('long-to').innerHTML = opts;
  const lf = vlist.some(v => String(v.visit) === String(state.settings.longFrom)) ? state.settings.longFrom : vlist[0]?.visit;
  const lt = vlist.some(v => String(v.visit) === String(state.settings.longTo)) ? state.settings.longTo : vlist[vlist.length - 1]?.visit;
  if (vlist.length) { $('long-from').value = String(lf); $('long-to').value = String(lt); }
  $('long-numbers').checked = !!state.settings.longNumbers; $('long-progression').checked = !!state.settings.longProgression; $('long-age').checked = !!state.settings.longAge;
  $('long-legend').innerHTML = `<p class="note">${esc(trackLegendText(t))}</p>`;
  const tr = id ? trajectory(R, id, { from: lf, to: lt }) : null;
  const tracks = tr && tr.n ? [{ athlete_id: id, style: styleOf(tr.visits[0].group), visits: tr.visits.map(v => ({ ...v, ...toXY(v.endo, v.meso, v.ecto) })) }] : [];
  $('lfit').checked = state.settings.lfit !== false; $('lfit-wrap').hidden = is3d;
  const opt = { fitTracks: state.settings.lfit !== false, showPoints: false, showMeans: false, grey: state.settings.grey, t, trackNumbers: !!state.settings.longNumbers, trackProgression: !!state.settings.longProgression,
    axisLabels: is3d ? [t('endo'), t('meso'), t('ecto')] : [t('endo').toUpperCase(), t('meso').toUpperCase(), t('ecto').toUpperCase()] };
  (is3d ? lchart3d : lchart2d).set({ points: [], means: [], tracks }, opt);
  let html = '';
  if (!tr || !tr.n) html += `<section class="card"><p class="note">${esc(t('long_none'))}</p></section>`;
  else {
    const ageOn = !!state.settings.longAge;
    const mv = (x, d) => Number.isFinite(x) ? fmtNum(x, L, d) : '–';
    html += table(t('t_visits', { id }), [t('visit'), t('date'), ...(ageOn ? [t('age_col')] : []), t('group'), t('mv_height_cm'), t('mv_mass_kg'), t('hwr'), t('endo_s'), t('meso_s'), t('ecto_s'), t('category')],
      tr.visits.map(v => [v.visit, fmtDate(v.date, L), ...(ageOn ? [Number.isFinite(v.age) ? fmtNum(v.age, L, 2) : ''] : []), v.team ?? v.group,
        mv(v.measures?.height_cm, 1), mv(v.measures?.mass_kg, 1), mv(v.hwr, 2), f(v.endo), f(v.meso), f(v.ecto), t('cat_' + v.category)]),
      [tr.ties ? t('long_ties', { n: tr.ties }) : '', tr.n < tr.nAll ? t('lg_interval_note', { a: tr.interval.from, b: tr.interval.to, n: tr.n, N: tr.nAll }) : ''].filter(Boolean).join(' '));
    if (tr.steps.length) {
      html += table(t('t_steps'), [t('col_from_to'), t('col_days'), t('col_d_endo'), t('col_d_meso'), t('col_d_ecto'), t('col_sad')],
        tr.steps.map(s => [`V${s.from} → V${s.to}`, s.days, sgn(s.dEndo), sgn(s.dMeso), sgn(s.dEcto), st(s.sad)]));
      html += table(t('t_long_sum', { id }), [t('col_n_visits'), t('col_first'), t('col_last'), t('col_period_days'), t('col_d_endo'), t('col_d_meso'), t('col_d_ecto'), t('col_md'), t('col_net')],
        [[tr.n, fmtDate(tr.first, L), fmtDate(tr.last, L), tr.periodDays, sgn(tr.total.dEndo), sgn(tr.total.dMeso), sgn(tr.total.dEcto), st(tr.md), st(tr.net)]], `${t('lg_md_def')} ${t('lg_net_def', { a: tr.interval.from, b: tr.interval.to })}`);
      state.lastTrack = { id, from: tr.interval.from, to: tr.interval.to, md: tr.md, net: tr.net };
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
$('long-id').addEventListener('change', e => { state.settings.longId = e.target.value.trim(); state.settings.longFrom = state.settings.longTo = null; persist(); $('long-sel').innerHTML = ''; renderLong(); });
$('trans-a').addEventListener('change', e => { state.settings.transA = e.target.value; persist(); renderLong(); });
$('trans-b').addEventListener('change', e => { state.settings.transB = e.target.value; persist(); renderLong(); });
$('lview-2d').addEventListener('click', () => { state.settings.lview = '2d'; persist(); renderLong(); });
$('lview-3d').addEventListener('click', () => { state.settings.lview = '3d'; persist(); renderLong(); });
$('lreset-view').addEventListener('click', () => lchart3d.reset());
$('lfit').addEventListener('change', e => { state.settings.lfit = e.target.checked; persist(); renderLong(); });
for (const [id, k] of [['long-numbers', 'longNumbers'], ['long-progression', 'longProgression'], ['long-age', 'longAge']]) $(id).addEventListener('change', e => { state.settings[k] = e.target.checked; persist(); renderLong(); });
$('long-from').addEventListener('change', e => { state.settings.longFrom = +e.target.value; persist(); renderLong(); });
$('long-to').addEventListener('change', e => { state.settings.longTo = +e.target.value; persist(); renderLong(); });
$('long-out').addEventListener('click', e => {
  const tr = e.target.closest('tr'); const cell = tr?.querySelector('td'); if (!cell) return;
  const id = cell.textContent; if (allTrajectories(state.records).some(x => x.athlete_id === id)) { state.settings.longId = id; state.settings.longFrom = state.settings.longTo = null; persist(); renderLong(); $('long-id').focus(); }
});

// ---------------------------------------------------------------- export
const expOpt = () => ({ cm: 8.5, dpi: 300, ...(state.settings.exp ?? {}) });
const rulesLabel = (T, rule) => rule.startsWith('visit:') ? T('rule_visit', { n: rule.slice(6) }) : T('rule_' + rule);
/** All analyses on the same filtered set used on screen (group filter + per-athlete rule). */
function collectAnalyses() {
  const off = new Set(state.settings.groupsOff);
  const R = scoped().filter(r => !off.has(r.group));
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
  const T = tx(), DS = describeData(R, rule, T), PV = profileData(R, rule, T);
  return { R, rule, master, describe: DS.D, describeScope: DS.label, profile: PV.result ?? null, profileAthlete: PV.athleteLabel, profileRef: PV.refLabel, compare, cats, catRows: rows, chi, longAll, trans, ta, tb, overlap: state.settings.showCircles ? { pairs: cd.pairs } : null, chart: cd };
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
  const off = exportOffSet();
  if (document.activeElement?.closest?.('#exp-tables')) return;
  $('exp-tables').innerHTML = tabs.map(tb => `<div class="exp-table" data-id="${tb.id}">
    <label class="head"><input type="checkbox" data-k="include" ${off.has(tb.id) ? '' : 'checked'}> ${esc(tb.label)} ${esc(tb.title)}</label>
    <label><span class="note">${esc(t('exp_edit_title'))}</span><input data-k="title" value="${esc(tb.title)}"></label>
    <label><span class="note">${esc(t('exp_edit_note'))}</span><textarea data-k="note">${esc(tb.note ?? '')}</textarea></label></div>`).join('');
}
$('exp-tables').addEventListener('change', e => {
  const box = e.target.closest('.exp-table'), k = e.target.dataset.k; if (!box || !k) return;
  const id = box.dataset.id;
  if (k === 'include' && OPT_IN_TABLES.has(id)) { const on = new Set(state.settings.exportOn ?? []); e.target.checked ? on.add(id) : on.delete(id); state.settings.exportOn = [...on]; }
  else if (k === 'include') { const off = new Set(state.settings.exportOff ?? []); e.target.checked ? off.delete(id) : off.add(id); state.settings.exportOff = [...off]; }
  else { state.settings.exportEdits = { ...(state.settings.exportEdits ?? {}), [id]: { ...(state.settings.exportEdits?.[id] ?? {}), [k]: e.target.value } }; }
  persist(); e.target.blur(); renderExport();
});
$('exp-cm').addEventListener('change', e => { state.settings.exp = { ...expOpt(), cm: Math.max(4, Math.min(30, +e.target.value || 8.5)) }; persist(); renderExport(); });
$('exp-dpi').addEventListener('change', e => { state.settings.exp = { ...expOpt(), dpi: +e.target.value }; persist(); renderExport(); });
/** Tables with individual data are exported only when ticked (opt-in); the others unless unticked. */
const OPT_IN_TABLES = new Set(['profile']);
const exportOffSet = () => new Set([...(state.settings.exportOff ?? []), ...[...OPT_IN_TABLES].filter(id => !(state.settings.exportOn ?? []).includes(id))]);
const selectedTables = A => { const off = exportOffSet(); return exportTables(A).filter(tb => !off.has(tb.id)); };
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
const LAY_DEFAULT = { cols: 2, cm: 17, font: 8, letters: 'A', axis: 'short', legend: true, meanLabels: true, zones: false, shade: false, empty: false, circles: false, names: {}, panels: null };
const layOpt = () => ({ ...LAY_DEFAULT, ...(state.settings.layout ?? {}) });
const setLay = patch => { state.settings.layout = { ...layOpt(), ...patch }; persist(); renderLayout(); };
const LAY_TYPES = ['points', 'means', 'dist', 'shaded', 'track'];
/** Default settings of a trajectory panel: athlete shown in Seguimiento (or the first with ≥ 2 visits), whole period, neutral alias. */
function trackDefaults(A, i) {
  const ids = A.longAll.map(x => x.athlete_id);
  return { athlete: ids.includes(state.settings.longId) ? state.settings.longId : ids[0] ?? '', from: null, to: null, alias: '', numbers: !!state.settings.longNumbers, fit: true, dist: 'panel' };
}
/** Trajectory of a panel: the same function and records as Seguimiento, so the distances match. */
const panelTrajectory = (A, p) => trajectory(A.R, p.athlete, { from: p.from, to: p.to });
const panelAlias = (p, i, T) => p.alias?.trim() || `${T('lay_alias_default')} ${i + 1}`;
/** Ready-made layouts; `groups` are the groups currently analysed. */
function layoutPreset(kind, groups) {
  const g = groups.slice(0, 12), dist = g.map(x => ({ type: 'dist', group: x, span: 1 }));
  if (kind === 'overview') return { cols: Math.min(3, Math.max(2, g.length)), panels: [{ type: 'points', group: 'all', span: 3 }, ...dist] };
  if (kind === 'dist') return { cols: Math.max(1, Math.min(3, g.length)), panels: dist };
  if (kind === 'single') return { cols: 2, panels: [{ type: 'points', group: 'all', span: 1 }, { type: 'dist', group: 'total', span: 1 }] };
  return { cols: 2, panels: [{ type: 'means', group: 'all', span: 1 }, { type: 'points', group: 'all', span: 1 }, ...dist] };
}
function layPanels(A) { return layOpt().panels ?? layoutPreset('compare', A.cats.groups).panels; }
const isChartPanel = p => p.type === 'points' || p.type === 'means';
/** Mean-label mode of a somatochart panel: 'both' (group: value), 'value', 'group' or 'none'. Older layouts used one switch for all panels. */
const panelLabels = p => p.labels ?? (layOpt().meanLabels ? 'both' : 'none');
const panelCircles = p => p.circles ?? !!layOpt().circles;
/** Name of a group in the figure: the alias typed in «Nombres de los grupos en la figura», else the name in the data. */
const figName = g => layOpt().names?.[g]?.trim() || g;
/** Build the composite figure in language T. */
function layoutFigure(A = collectAnalyses(), T = tx(), lang = state.settings.exportLang) {
  const O = layOpt(), st = state.settings, panels = layPanels(A);
  const cols = Math.max(1, Math.min(4, O.cols)), gap = O.font * 1.2;
  const ax = [T('endo').toUpperCase(), T('meso').toUpperCase(), T('ecto').toUpperCase()];
  const num = (v, d) => fmtNum(v, lang, d);
  const spans = panels.map(p => Math.min(cols, p.span || 1));
  const distMax = Math.max(1e-9, ...panels.filter(p => p.type === 'dist').map(p => { const P = zonePanels(A.cats, p.group === 'all' ? 'total' : p.group)[0]; return P.n ? Math.max(...[...P.counts.values()].map(n => 100 * n / P.n)) : 0; }));
  const groupName = g => g === 'all' ? T('lay_all_groups') : g === 'total' ? T('zm_total_lbl') : figName(g);
  const svgs = panels.map((p, i) => {
    const w = panelWidthCm(O.cm, cols, spans[i], gap);
    if (p.type === 'points' || p.type === 'means') {
      const pts = A.chart.points.filter(r => p.group === 'all' || r.group === p.group);
      const means = A.chart.means.filter(m => p.group === 'all' || m.group === p.group);
      const lm = panelLabels(p), withCircles = panelCircles(p);
      const soma = m => [m.endo, m.meso, m.ecto].map(v => num(v, 1)).join('–');
      const meanLabels = lm === 'none' ? [] : means.map(m => ({ group: m.group, X: m.X, Y: m.Y, text: lm === 'group' ? figName(m.group) : lm === 'value' ? soma(m) : `${figName(m.group)}: ${soma(m)}` }));
      const stats = meanLabels.length ? { meanLabels, lines: [], legend: new Map(), sam: false } : null;
      // dispersion circles (radius = SDM) and their pairwise intersections, from the panel's own points
      const by = new Map(); if (withCircles) for (const r of pts) { if (!by.has(r.group)) by.set(r.group, []); by.get(r.group).push(r); }
      const circles = withCircles ? overlapAnalysis(by).circles.map(c => ({ ...c, style: styleOf(c.group) })) : [];
      return somatochartSVG({ points: p.type === 'points' ? pts : [], means, circles }, { widthCm: w, t: T, ...axisOpt(T, O.axis), showPoints: p.type === 'points', showMeans: true,
        showZones: O.zones, showLabels: false, meanMode: st.meanMode, grey: st.grey, legend: [], fontPt: O.font, stats,
        showCircles: withCircles, circleOpacity: st.circleOpacity, interOpacity: st.interOpacity });
    }
    if (p.type === 'track') {
      const tr = panelTrajectory(A, p), L = lang, dd = dec().stat;
      const tracks = tr.n ? [{ athlete_id: p.athlete, alias: panelAlias(p, i, T), style: styleOf(tr.visits[0].group), visits: tr.visits.map(v => ({ ...v, ...toXY(v.endo, v.meso, v.ecto) })) }] : [];
      const note = [panelAlias(p, i, T) + (tr.n ? ` · ${T('lay_track_visits', { a: tr.interval.from, b: tr.interval.to, n: tr.n })}` : ` · ${T('long_none')}`)];
      if (tr.n > 1 && p.dist === 'panel') note.push(`${T('col_md')}: ${fmtNum(tr.md, L, dd)} · ${T('col_net')}: ${fmtNum(tr.net, L, dd)}`);
      return somatochartSVG({ points: [], means: [], circles: [], tracks }, { widthCm: w, t: T, ...axisOpt(T, O.axis), showPoints: false, showMeans: false, showZones: O.zones, showLabels: false,
        grey: st.grey, legend: [], fontPt: O.font, fitTracks: p.fit !== false, trackNumbers: !!p.numbers, trackProgression: !!st.longProgression, trackNote: note });
    }
    const key = p.group === 'all' ? 'total' : p.group;
    const P = zonePanels(A.cats, key)[0];
    if (p.type === 'shaded') return zoneMapSVG(A.cats, { panel: key, labels: 'pct_n', showEmpty: O.empty, grey: st.grey, t: T, num, pctDec: catOpt().dec, widthCm: w, fontPt: O.font,
      ...axisOpt(T, O.axis), totalLabel: T('zm_total_lbl'), scaleLabel: T('zm_scale') });
    return distributionSVG(P, { widthCm: w, fontPt: O.font, num, pctDec: catOpt().dec, showEmpty: O.empty, shade: O.shade, max: distMax, grey: st.grey,
      legend: { style: key === 'total' ? null : styleOf(key), label: `${key === 'total' ? groupName(key) : figName(key)} (n = ${P.n})` } });
  });
  const withSymbols = panels.some(p => p.type === 'points' || p.type === 'means');
  const legend = O.legend && withSymbols ? A.chart.means.map(m => ({ style: m.style, label: `${figName(m.group)} (n = ${m.n})` })) : null;
  const fig = composeLayout(svgs, { widthCm: O.cm, cols, spans, gapPt: gap, letters: O.letters, fontPt: O.font, legend, grey: st.grey, title: T('lay_title') });
  // caption: one clause per panel, then the selection rules
  const v = st.visit;
  const sel = v === 'first' ? T('cap_sel_first') : v === 'last' ? T('cap_sel_last') : v === 'all' ? T('cap_sel_all') : T('cap_sel_visit', { n: v });
  const clauses = panels.map((p, i) => {
    const l = letterText(i, O.letters === 'none' ? 'A' : O.letters);
    if (p.type === 'track') {
      const tr = panelTrajectory(A, p);
      return T('lay_cap_track', { l, a: panelAlias(p, i, T), x: tr.interval.from ?? '–', y: tr.interval.to ?? '–', n: tr.n })
        + (tr.n > 1 && p.dist === 'caption' ? ` (${T('col_md').toLowerCase()} = ${fmtNum(tr.md, lang, dec().stat)}; ${T('col_net')} = ${fmtNum(tr.net, lang, dec().stat)})` : '');
    }
    return T('lay_cap_' + p.type, { l, g: groupName(p.type === 'dist' || p.type === 'shaded' ? (p.group === 'all' ? 'total' : p.group) : p.group) });
  });
  const notes = [];
  if (panels.some(p => p.type === 'track')) notes.push(T('lg_legend') + (panels.some(p => p.type === 'track' && p.numbers) ? ' ' + T('lg_legend_numbers') : ''), T('lg_md_def'), T('lay_cap_net'));
  if (withSymbols) notes.push(T('lay_cap_sel_chart', { sel }));
  const circleLetters = panels.map((p, i) => isChartPanel(p) && panelCircles(p) ? letterText(i, O.letters === 'none' ? 'A' : O.letters) : null).filter(Boolean);
  if (circleLetters.length) notes.push(T('lay_cap_circles_in', { l: circleLetters.join(', ') }));
  if (panels.some(p => p.type === 'dist' || p.type === 'shaded')) notes.push(T('lay_cap_sel_cats', { r: rulesLabel(T, A.rule) }), classRuleNote(T));
  fig.caption = `${clauses.join('; ')}. ${notes.join(' ')}`;
  return fig;
}
function renderLayout() {
  if ($('panel-layout').hidden) return;
  const O = layOpt();
  $('lay-axis').value = O.axis; $('lay-cols').value = O.cols; $('lay-cm').value = O.cm; $('lay-font').value = O.font; $('lay-letters').value = O.letters;
  for (const [id, k] of [['lay-legend', 'legend'], ['lay-zones', 'zones'], ['lay-shade', 'shade'], ['lay-empty', 'empty']]) $(id).checked = !!O[k];
  if (!state.records.length) { $('lay-panels').innerHTML = ''; $('lay-preview').innerHTML = `<p class="note">${esc(t('none_yet'))}</p>`; return; }
  const A = collectAnalyses(), panels = layPanels(A);
  const G = [...new Set([...A.cats.groups, ...A.chart.means.map(m => m.group)])].sort((a, b) => a.localeCompare(b));
  const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
  const tids = A.longAll.map(x => x.athlete_id);
  $('lay-panels').innerHTML = panels.map((p, i) => {
    if (p.type === 'track') {
      const vis = p.athlete ? trajectory(A.R, p.athlete).visits : [];
      const vsel = (k, cur) => `<select data-k="${k}" aria-label="${esc(t(k === 'from' ? 'lg_from' : 'lg_to'))}">${opt('', t(k === 'from' ? 'lay_first' : 'lay_last'), cur == null ? '' : String(cur))}${vis.map(v => opt(String(v.visit), `${t('visit')} ${v.visit}`, cur == null ? '' : String(cur))).join('')}</select>`;
      return `<div class="lay-row" data-i="${i}"><span class="lt">${esc(letterText(i, O.letters === 'none' ? 'A' : O.letters))}</span>
        <select data-k="type" aria-label="${esc(t('lay_type'))}">${LAY_TYPES.map(k => opt(k, t('lay_t_' + k), p.type)).join('')}</select>
        <select data-k="athlete" aria-label="${esc(t('athlete_id'))}">${tids.map(id => opt(id, id, p.athlete)).join('')}</select>
        <label class="inline"><span class="note">${esc(t('lay_span'))}</span><input type="number" data-k="span" min="1" max="4" value="${p.span || 1}"></label>
        <button type="button" class="ghost mini" data-act="up" aria-label="↑">↑</button><button type="button" class="ghost mini" data-act="down" aria-label="↓">↓</button>
        <button type="button" class="ghost mini danger" data-act="del" aria-label="${esc(t('lay_del'))}">✕</button>
        <div class="lay-sub">${vsel('from', p.from)} ${vsel('to', p.to)}
          <label class="inline"><span class="note">${esc(t('lay_alias'))}</span><input data-k="alias" value="${esc(p.alias ?? '')}" placeholder="${esc(panelAlias({}, i, t))}"></label>
          <label class="inline-check"><input type="checkbox" data-k="numbers" ${p.numbers ? 'checked' : ''}> ${esc(t('lg_numbers'))}</label>
          <label class="inline-check"><input type="checkbox" data-k="fit" ${p.fit !== false ? 'checked' : ''}> ${esc(t('fit_track'))}</label>
          <select data-k="dist" aria-label="${esc(t('lay_dist'))}">${['panel', 'caption', 'none'].map(v => opt(v, t('lay_dist_' + v), p.dist ?? 'panel')).join('')}</select></div></div>`;
    }
    const gOpts = (p.type === 'dist' || p.type === 'shaded' ? [['total', t('zm_total_lbl')]] : [['all', t('lay_all_groups')]]).concat(G.map(g => [g, g]));
    const cur = (p.type === 'dist' || p.type === 'shaded') && p.group === 'all' ? 'total' : (p.type === 'points' || p.type === 'means') && p.group === 'total' ? 'all' : p.group;
    return `<div class="lay-row" data-i="${i}"><span class="lt">${esc(letterText(i, O.letters === 'none' ? 'A' : O.letters))}</span>
      <select data-k="type" aria-label="${esc(t('lay_type'))}">${LAY_TYPES.map(k => opt(k, t('lay_t_' + k), p.type)).join('')}</select>
      <select data-k="group" aria-label="${esc(t('group'))}">${gOpts.map(([v, l]) => opt(v, l, cur)).join('')}</select>
      <label class="inline"><span class="note">${esc(t('lay_span'))}</span><input type="number" data-k="span" min="1" max="4" value="${p.span || 1}"></label>
      <button type="button" class="ghost mini" data-act="up" aria-label="↑">↑</button><button type="button" class="ghost mini" data-act="down" aria-label="↓">↓</button>
      <button type="button" class="ghost mini danger" data-act="del" aria-label="${esc(t('lay_del'))}">✕</button>
      ${isChartPanel(p) ? `<div class="lay-sub"><label class="inline"><span class="note">${esc(t('lay_lbl'))}</span><select data-k="labels">${['both', 'value', 'group', 'none'].map(v => opt(v, t('lay_lbl_' + v), panelLabels(p))).join('')}</select></label>
        <label class="inline-check"><input type="checkbox" data-k="circles" ${panelCircles(p) ? 'checked' : ''}> ${esc(t('lay_circles'))}</label></div>` : ''}</div>`;
  }).join('');
  const names = layOpt().names ?? {};
  $('lay-names').innerHTML = G.map(g => `<label><span>${esc(g)}</span><input data-g="${esc(g)}" value="${esc(names[g] ?? '')}" placeholder="${esc(g)}"></label>`).join('');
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
  layPanelsMut(P => {
    const p = P[+row.dataset.i], el = e.target;
    if (k === 'type' && el.value === 'track' && p.type !== 'track') Object.assign(p, trackDefaults(collectAnalyses(), +row.dataset.i));
    if (k === 'athlete') { p.from = null; p.to = null; }
    p[k] = k === 'span' ? Math.max(1, Math.min(4, Math.round(+el.value || 1))) : el.type === 'checkbox' ? el.checked : (k === 'from' || k === 'to') ? (el.value === '' ? null : +el.value) : el.value;
  });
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
$('lay-names').addEventListener('change', e => { const g = e.target.dataset.g; if (g == null) return; setLay({ names: { ...(layOpt().names ?? {}), [g]: e.target.value.trim() } }); });
$('lay-add').addEventListener('click', () => layPanelsMut(P => P.push({ type: 'dist', group: 'total', span: 1 })));
$('lay-apply').addEventListener('click', () => { const A = collectAnalyses(); setLay(layoutPreset($('lay-preset').value, A.cats.groups)); });
$('lay-cols').addEventListener('change', e => setLay({ cols: Math.max(1, Math.min(4, Math.round(+e.target.value || 2))) }));
$('lay-cm').addEventListener('change', e => setLay({ cm: Math.max(6, Math.min(30, +e.target.value || 17)) }));
$('lay-font').addEventListener('change', e => setLay({ font: Math.max(5, Math.min(12, +e.target.value || 8)) }));
$('lay-letters').addEventListener('change', e => setLay({ letters: e.target.value }));
$('lay-axis').addEventListener('change', e => setLay({ axis: e.target.value }));
for (const [id, k] of [['lay-legend', 'legend'], ['lay-zones', 'zones'], ['lay-shade', 'shade'], ['lay-empty', 'empty']])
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
    ...(state.settings.exportIndividual ? [[T('xc_file'), toCSV(dataTable(A.R, T), csvDelim())]] : []),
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
    try { const p = parseProject(stored, { positionName: t('position_field') }); state.records = p.records; Object.assign(state.settings, p.settings); migrateProject(state.records, state.settings, { positionName: t('position_field') }); refreshDerived(); persist(); }
    catch { /* unreadable storage: start empty */ }
  }
  state.settings.reviewOnly = false;
  $('opt-review-only').checked = false;
  applyClassificationRule();
  applyI18n();
})();
