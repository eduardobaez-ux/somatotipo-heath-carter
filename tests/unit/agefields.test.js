import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decimalAge, ageInfo, ageMismatch, dayNumber, AGE_TOLERANCE } from '../../src/core/age.js';
import { addPreset, makeField, parseFieldValue, migrateProject, applyFilters, regroup, crossTab, athleteConflicts, setAthleteValue, athleteProfile, enrich, labelOf, moveField, sortedDefs, MISSING, PREFER_NOT } from '../../src/core/fields.js';
import { validateRecord } from '../../src/core/model.js';
import { mapHeader } from '../../src/core/headers.js';
import { serializeProject, parseProject } from '../../src/io/project.js';
import { makeT } from '../../src/ui/i18n.js';

const T = makeT('es');
const M = { height_cm: 178, mass_kg: 72, triceps_mm: 8, subscapular_mm: 9, supraspinale_mm: 7, calf_skinfold_mm: 6, arm_girth_flexed_cm: 33, calf_girth_cm: 37, humerus_breadth_cm: 7, femur_breadth_cm: 9.6 };

test('decimal age: calendar days / 365.25, leap years, UTC days', () => {
  assert.equal(decimalAge('2000-02-29', '2001-03-01'), 366 / 365.25);        // leap birthday
  assert.equal(decimalAge('2004-02-28', '2004-03-01'), 2 / 365.25);          // crosses 29 Feb 2004
  assert.equal(decimalAge('1999-12-31', '2000-01-01'), 1 / 365.25);
  assert.equal(dayNumber('2024-02-29') - dayNumber('2024-02-28'), 1);
  assert.equal(decimalAge('2008-05-10', '2026-05-10').toFixed(2), '18.00');
  assert.equal(decimalAge(null, '2026-01-01'), null);
  assert.equal(decimalAge('2008-01-01', ''), null);
  assert.ok(Number.isNaN(decimalAge('2008-02-30', '2026-01-01')));            // invalid calendar date
  assert.ok(decimalAge('2010-01-01', '2009-12-31') < 0);
});

test('age info: calculated has priority; reported used when a date is missing; mismatch tolerance', () => {
  assert.deepEqual(ageInfo({ birth_date: '2008-01-01', date: '2026-01-01', age_reported: null }).source, 'calculated');
  const rep = ageInfo({ birth_date: null, date: '2026-01-01', age_reported: 17.4 });
  assert.equal(rep.source, 'reported'); assert.equal(rep.age, 17.4);
  assert.equal(ageInfo({ birth_date: '2008-01-01', date: '2026-01-01', age_reported: 18.05 }).issue, null);           // within 0.1 y
  assert.equal(ageInfo({ birth_date: '2008-01-01', date: '2026-01-01', age_reported: 18.4 }).issue, 'age_mismatch');
  assert.equal(ageInfo({ birth_date: '2008-03-01', date: '2026-01-01', age_reported: 17 }).issue, null);              // completed years
  assert.equal(ageInfo({ birth_date: '2008-03-01', date: '2026-01-01', age_reported: 18 }).issue, 'age_mismatch');
  assert.equal(ageInfo({ birth_date: '2027-01-01', date: '2026-01-01' }).issue, 'birth_after_eval');
  assert.equal(AGE_TOLERANCE, 0.1); assert.equal(ageMismatch(10, NaN), false);
});

test('two visits of the same athlete have different ages', () => {
  const a = enrich({ birth_date: '2009-06-15', date: '2025-03-01', fields: {} }), b = enrich({ birth_date: '2009-06-15', date: '2026-03-01', fields: {} });
  assert.ok(b.age - a.age > 0.99 && b.age - a.age < 1.01);
  assert.equal(a.age.toFixed(2), '15.71');
});

test('validator: birth date errors, reported age, row stays valid without them', () => {
  const base = { athlete_id: 'A', group: 'G', date: '2026-03-01', visit: 1, ...M };
  assert.ok(validateRecord(base).ok);
  const bad = validateRecord({ ...base, birth_date: '31/02/2008' });
  assert.equal(bad.ok, false); assert.equal(bad.errors[0].code, 'invalid_date');
  const before = validateRecord({ ...base, birth_date: '2027-01-01' });
  assert.equal(before.errors[0].code, 'birth_after_eval');
  const ok = validateRecord({ ...base, birth_date: '15/06/2009', age_reported: '16,7' });
  assert.equal(ok.record.birth_date, '2009-06-15'); assert.equal(ok.record.age_reported, 16.7);
  assert.equal(validateRecord({ ...base, birth_date: 39978 }).record.birth_date, '2009-06-14'); // Excel serial
});

test('fields: presets, stable ids on rename, unknown options, numbers, deactivate keeps values', () => {
  const defs = [];
  const pos = addPreset(defs, 'football_position', T);
  assert.equal(pos.id, 'position'); assert.deepEqual(pos.options.map(o => o.id), ['goalkeeper', 'defender', 'midfielder', 'forward']);
  addPreset(defs, 'football_position', T); assert.equal(defs.length, 1);  // never duplicated
  const eth = addPreset(defs, 'ethnicity', T); assert.ok(eth.sensitive && eth.options.some(o => o.id === PREFER_NOT));
  const num = makeField(defs, { name: 'Años de práctica', type: 'number', scope: 'athlete' });
  assert.match(num.id, /^f_/);
  const v = validateRecord({ athlete_id: 'A', group: 'G', date: '2026-03-01', visit: 1, ...M, 'f:position': 'defensa', [`f:${num.id}`]: 'x' }, { fieldDefs: defs });
  assert.equal(v.ok, false); assert.equal(v.errors[0].code, 'field_not_numeric');
  const w = validateRecord({ athlete_id: 'A', group: 'G', date: '2026-03-01', visit: 1, ...M, 'f:position': 'Lateral' }, { fieldDefs: defs });
  assert.ok(w.ok); assert.equal(w.warnings[0].code, 'field_unknown_option'); assert.equal(w.record.fields.position, undefined);
  const r = validateRecord({ athlete_id: 'A', group: 'G', date: '2026-03-01', visit: 1, ...M, 'f:position': 'DEFENSA' }, { fieldDefs: defs }).record;
  assert.equal(r.fields.position, 'defender');
  pos.options.find(o => o.id === 'defender').label = 'Zaguero';         // rename option
  assert.equal(labelOf(pos, r.fields.position), 'Zaguero');
  pos.active = false; assert.equal(r.fields.position, 'defender');       // value kept while inactive
  moveField(defs, num.id, -1); assert.equal(sortedDefs(defs)[1].id, num.id);
  assert.equal(parseFieldValue(eth, 'Prefiere no responder').value, PREFER_NOT);
});

test('migration of a legacy project with «position»: no duplicate field, reopen keeps values', () => {
  const recs = [{ athlete_id: 'A', group: 'G', date: '2025-01-01', visit: 1, position: 'Defensa', fields: {} }, { athlete_id: 'B', group: 'G', date: '2025-01-01', visit: 1, position: 'Delantero', fields: {} }];
  const settings = {};
  migrateProject(recs, settings, { positionName: 'Posición' });
  migrateProject(recs, settings);
  assert.equal(settings.fieldDefs.length, 1);
  assert.equal(settings.fieldDefs[0].id, 'position');
  assert.deepEqual(recs.map(r => labelOf(settings.fieldDefs[0], r.fields.position)), ['Defensa', 'Delantero']);
  addPreset(settings.fieldDefs, 'football_position', T);                 // football preset reuses it
  assert.equal(settings.fieldDefs.length, 1);
});

test('project v1 with position opens, saves as v2 and reopens unchanged', () => {
  const v1 = JSON.stringify({ format: 'somatotipo-project', version: 1, settings: {}, records: [
    { uid: 'u1', athlete_id: 'A', group: 'G', date: '2025-01-01', visit: 1, position: 'Arquero', measures: M },
    { uid: 'u2', athlete_id: 'A', group: 'G', date: '2026-01-01', visit: 2, position: 'Arquero', measures: M, extra: { birth_date: '2008-01-01', age: 17.9 } }] });
  const p = parseProject(v1);
  assert.equal(p.problems.length, 0);
  assert.equal(p.settings.fieldDefs[0].role, 'position');
  assert.equal(p.records[1].birth_date, '2008-01-01'); assert.equal(p.records[1].age_reported, 17.9);
  p.settings.fieldDefs[0].options[0].label = 'Portero';                // rename after migration
  const again = parseProject(serializeProject({ records: p.records, settings: p.settings, appVersion: 'x' }));
  assert.equal(again.settings.fieldDefs.length, 1);
  assert.equal(again.settings.fieldDefs[0].options.length, 1);
  assert.equal(labelOf(again.settings.fieldDefs[0], again.records[0].fields.position), 'Portero');
});

test('filters combine (Defensa + age 17 to <19), grouping, cross table with missing', () => {
  const defs = []; addPreset(defs, 'football_position', T); addPreset(defs, 'nationality', T);
  const mk = (id, pos, birth, nat) => enrich({ athlete_id: id, group: 'G', date: '2026-01-01', birth_date: birth, fields: { ...(pos ? { position: pos } : {}), ...(nat ? { nationality: nat } : {}) } }, defs);
  const R = [mk('a', 'defender', '2008-06-01', 'Chilena'), mk('b', 'defender', '2006-01-01', 'Chilena'), mk('c', 'forward', '2008-01-01', 'Argentina'), mk('d', null, '2008-01-01', null), mk('e', 'defender', null, 'Chilena')];
  const f = applyFilters(R, { ageMin: 17, ageMax: 19, f: { position: ['defender'] } }, defs);
  assert.deepEqual(f.map(r => r.athlete_id), ['a']);
  assert.deepEqual(applyFilters(R, { f: { position: [MISSING] } }, defs).map(r => r.athlete_id), ['d']);
  const g = regroup(R, 'position', defs, 'Sin dato');
  assert.deepEqual(g.map(r => r.group), ['Defensa', 'Defensa', 'Delantero', 'Sin dato', 'Defensa']);
  assert.equal(g[0].team, 'G');
  const X = crossTab(R, 'position', 'nationality', defs);
  assert.deepEqual(X.rows, ['Defensa', 'Delantero']); assert.deepEqual(X.cols, ['Argentina', 'Chilena']);
  assert.deepEqual(X.counts, [[0, 3], [1, 0]]); assert.equal(X.N, 4); assert.deepEqual(X.missing, { a: 0, b: 0, both: 1 });
});

test('athlete-level conflicts and propagation', () => {
  const defs = []; addPreset(defs, 'nationality', T);
  const ex = [{ athlete_id: 'A', birth_date: '2008-01-01', fields: { nationality: 'Chilena' } }, { athlete_id: 'A', birth_date: '2008-01-01', fields: {} }];
  const inc = [{ athlete_id: 'A', birth_date: '2008-01-02', fields: {} }, { athlete_id: 'B', birth_date: '2009-01-01', fields: {} }, { athlete_id: 'B', birth_date: '2009-02-01', fields: {} }];
  const C = athleteConflicts(inc, ex, defs);
  assert.deepEqual(C.map(c => [c.athlete_id, c.key]), [['A', 'birth_date'], ['B', 'birth_date']]);
  assert.deepEqual(C[1].incoming, ['2009-01-01', '2009-02-01']);
  setAthleteValue(ex, 'A', 'f:nationality', 'Peruana');
  assert.deepEqual(ex.map(r => r.fields.nationality), ['Peruana', 'Peruana']);
  assert.deepEqual(athleteProfile(ex, 'A', defs), { birth_date: '2008-01-01', 'f:nationality': 'Peruana' });
});

test('headers: [key] suffix of app templates, aliases and manual mapping', () => {
  const defs = [{ id: 'f_ab12', name: 'Estilo de lucha', type: 'select', scope: 'visit', options: [] }];
  const H = mapHeader(['ID del atleta [athlete_id]', 'Fecha de nacimiento', 'Edad', 'Estilo de lucha', 'Columna rara', 'Otra [f_ab12]'], { fieldDefs: defs });
  assert.deepEqual(H.keys, ['athlete_id', 'birth_date', 'age_reported', 'f:f_ab12', null, 'f:f_ab12']);
  const M2 = mapHeader(['ID', 'x'], { mapping: { 1: 'birth_date', 0: null } });
  assert.deepEqual(M2.keys, [null, 'birth_date']);
});
