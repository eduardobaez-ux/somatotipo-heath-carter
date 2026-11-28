import { test } from 'node:test';
import assert from 'node:assert/strict';
import { footballProject, bjjProject, filledTemplate } from '../../tools/examples.mjs';
import { buildMasterTemplate, templateColumns, optionalColumns } from '../../src/io/template.js';
import { readXlsx, writeXlsx } from '../../src/io/xlsx.js';
import { unzip, text } from '../../src/io/zip.js';
import { readTabular } from '../../src/io/project.js';
import { enrich, applyFilters, crossTab, labelOf, MISSING, PREFER_NOT } from '../../src/core/fields.js';
import { trajectory } from '../../src/core/longitudinal.js';
import { makeT } from '../../src/ui/i18n.js';

const T = makeT('es');

test('master template: required columns, chosen optional columns in order, dictionary, drop-down lists', async () => {
  const P = bjjProject();
  const cols = templateColumns(P.cfg, P.defs).map(c => c.key);
  assert.deepEqual(cols.slice(0, 8), ['athlete_id', 'group', 'date', 'visit', 'birth_date', 'f:nationality', 'f:ethnicity', 'f:bjj_style']);
  assert.equal(cols.length, 18);
  assert.ok(optionalColumns(P.defs).includes('age_reported'));
  const sheets = buildMasterTemplate(P.cfg, P.defs, T);
  assert.deepEqual(sheets.map(s => s.name), ['Evaluaciones', 'Diccionario', 'Listas']);
  assert.match(sheets[0].rows[0][8], /\[height_cm\]$/);
  assert.match(sheets[0].rows[0][7], /^Estilo de lucha \[bjj_style\]$/);
  const dictRow = sheets[1].rows.find(r => r[1] === 'ethnicity');
  assert.match(dictRow[6], /Prefiere no responder/);
  const files = await unzip(await writeXlsx(sheets));
  const s1 = text(files.get('xl/worksheets/sheet1.xml')), wb = text(files.get('xl/workbook.xml'));
  assert.match(s1, /<dataValidation type="list"[^>]*sqref="H2:H1001"[^>]*><formula1>Listas!\$B\$2:\$B\$4<\/formula1>/);
  assert.match(s1, /<col min="3" max="3"[^>]*style="7"/);              // date column formatted as date
  assert.match(wb, /name="Listas" sheetId="3" state="hidden"/);
});

for (const make of [footballProject, bjjProject]) test(`cycle configure → download → fill → import: ${make().name}`, async () => {
  const P = make();
  const bytes = await filledTemplate(P);
  const back = await readXlsx(bytes);
  assert.equal(back.sheets[0].rows.length, P.rows.length + 1);
  const res = await readTabular('p.xlsx', bytes, [], { fieldDefs: P.defs });
  assert.equal(res.sheet, 'Evaluaciones');
  assert.deepEqual(res.header.missing, []);
  const ok = res.results.filter(r => r.ok), bad = res.results.filter(r => !r.ok);
  assert.equal(bad.length, 1);                                      // the planted invalid row
  assert.equal(ok.length, P.rows.length - 1);
  const recs = ok.map(r => enrich(r.record, P.defs));
  assert.ok(recs.every(r => Number.isFinite(r.age) && r.ageSource === 'calculated'));
  if (P.name === 'futbol') {
    assert.equal(bad[0].errors[0].code, 'birth_after_eval');
    const def = P.defs.find(d => d.id === 'position');
    assert.deepEqual([...new Set(recs.map(r => labelOf(def, r.fields.position)))].sort(), ['Arquero', 'Defensa', 'Delantero', 'Mediocampista']);
    const sel = applyFilters(recs, { ageMin: 17, ageMax: 19, f: { position: ['defender'] } }, P.defs);
    assert.ok(sel.length > 0 && sel.every(r => r.fields.position === 'defender' && r.age >= 17 && r.age < 19));
    const two = recs.filter(r => r.athlete_id === 'F003');
    assert.equal(two.length, 3); assert.ok(two[1].age > two[0].age);
  } else {
    assert.equal(bad[0].errors[0].code, 'invalid_date');
    const X = crossTab(recs, 'bjj_style', 'nationality', P.defs);
    assert.equal(X.N, recs.length);
    assert.equal(recs.filter(r => r.fields.ethnicity === PREFER_NOT).length, 3);
    assert.equal(applyFilters(recs, { f: { ethnicity: [MISSING] } }, P.defs).length, 3);
    const tr = trajectory(recs, 'BJJ-01');
    assert.equal(tr.n, 9); assert.ok(tr.periodDays > 6 * 365);
    assert.ok(tr.net < tr.md / 2);                                   // the athlete comes back towards the start
    assert.ok(tr.steps[1].sad < 0.15);                               // two visits almost on the same point
    assert.deepEqual([...new Set(tr.visits.map(v => v.fields.bjj_style))], ['guard', 'mixed', 'passer']);
  }
});
