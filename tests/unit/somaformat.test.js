// SOMATOTYPE-structure import (processed outputs, with or without raw measures). Fictitious data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeXlsx } from '../../src/io/xlsx.js';
import { readInput, serializeProject, parseProject } from '../../src/io/project.js';
import { SOMA_HEADERS, convertSomaEntries, isSomaHeader } from '../../src/io/somaformat.js';
import { somatotype, round } from '../../src/core/somatotype.js';
import { classify } from '../../src/core/classify.js';
import { compareGroups } from '../../src/core/compare.js';
import { toCSV } from '../../src/io/csv.js';

const K = ['height_cm', 'mass_kg', 'triceps_mm', 'subscapular_mm', 'supraspinale_mm', 'calf_skinfold_mm', 'arm_girth_flexed_cm', 'calf_girth_cm', 'humerus_breadth_cm', 'femur_breadth_cm'];
const M573 = [178.5, 69.2, 6.4, 7.1, 4.6, 5.2, 33.9, 37.6, 7.20, 9.85];
const MTALL = [178.5, 72.0, 6.4, 7.1, 4.6, 5.2, 34.4, 37.6, 7.20, 9.85];
const M2 = [178.5, 71.0, 6.0, 6.5, 4.2, 5.0, 34.5, 37.8, 7.20, 9.85];
function row(first, last, date, meas, { sport = 'Sub-17', country = 'Chile', noHC = false, comps, y } = {}) {
  let c = comps, hwr = '';
  if (meas) { const s = somatotype(Object.fromEntries(K.map((k, i) => [k, meas[i]])), { heightCorrected: !noHC }); c = [s.endo, s.meso, s.ecto].map(v => round(v, 1)); hwr = round(s.hwr, 2); }
  const cat = classify(...c).replace(/_/g, ' ');
  const [d, m, yr] = date;
  return [first, last, d, m, yr, 5, 3, 2008, 16.2, 'Male', country, '', '', sport, 'high', 'x', 'x', 'x',
    ...(meas ?? Array(10).fill('')), ...c, hwr, cat, round(c[2] - c[0], 1), y ?? round(2 * c[1] - c[0] - c[2], 1), '', ''];
}
async function workbook() {
  const rows = [[...SOMA_HEADERS, 'Column 1', 'Column 2'],
    row('Ana', 'Uno', [10, 1, 2013], M573),
    row('Bea', 'Dos', [10, 1, 2013], MTALL, { noHC: true, sport: 'Sub-15' }),
    row('Cris', 'Tres', [12, 1, 2013], null, { comps: [2.5, 5.0, 2.0], sport: 'Sub-15' }),
    row('Dora', 'Cuatro', [12, 1, 2013], M573, { y: 82.86, country: '' }),
    row('Ana', 'Uno', [10, 6, 2013], M2),
    row('Eva', 'Cinco', ['', '', ''], M573)];
  return writeXlsx([{ name: 'Datos', rows }]);
}

test('SOMATOTYPE structure is detected (xlsx with extra empty columns, and CSV)', async () => {
  const x = await readInput('Estudio.xlsx', await workbook());
  assert.equal(x.kind, 'somatotype'); assert.equal(x.entries.length, 6); assert.equal(x.sheet, 'Datos');
  assert.deepEqual(x.unknown, ['Column 1', 'Column 2']);
  assert.ok(x.sources.some(s => s.key === 'sport' && s.distinct === 2));
  assert.ok(isSomaHeader(SOMA_HEADERS) && !isSomaHeader(['athlete_id', 'group']));
  const c = await readInput('e.csv', new TextEncoder().encode(toCSV([SOMA_HEADERS, row('Ana', 'Uno', [1, 2, 2013], M573).slice(0, 35)])));
  assert.equal(c.kind, 'somatotype');
});

test('recompute mode: measures → Carter (2002); processed-only rows fall back to stored components; checks and visits', async () => {
  const x = await readInput('Estudio.xlsx', await workbook());
  const { results, agreement } = await convertSomaEntries(x.entries, { group: 'sport', components: 'recompute' });
  const ok = results.filter(r => r.ok), bad = results.filter(r => !r.ok);
  assert.equal(ok.length, 5); assert.equal(bad.length, 1); assert.equal(bad[0].errors[0].field, 'date');
  const by = n => ok.find(r => r.record.athlete_id === n && r.record.visit === 1).record;
  assert.equal(by('Ana Uno').componentSource, 'computed'); assert.deepEqual([round(by('Ana Uno').endo), round(by('Ana Uno').meso)], [1.6, 5.4]);
  const cris = ok.find(r => r.record.athlete_id === 'Cris Tres');
  assert.equal(cris.record.componentSource, 'stored'); assert.equal(cris.record.measures, null);
  assert.ok(cris.warnings.some(w => w.code === 'stored_components_fallback'));
  assert.deepEqual([cris.record.endo, cris.record.meso, cris.record.ecto], [2.5, 5.0, 2.0]);
  assert.ok(ok.find(r => r.record.athlete_id === 'Dora Cuatro').warnings.some(w => w.code === 'stored_xy_mismatch'));
  assert.deepEqual(ok.filter(r => r.record.athlete_id === 'Ana Uno').map(r => r.record.visit).sort(), [1, 2]);
  assert.equal(by('Ana Uno').extra.age, 16.2); assert.equal(by('Ana Uno').extra.birth_date, '2008-03-05');
  // engine vs stored on entries with complete measures (5, incl. the undated one); Bea stored without height correction
  assert.equal(agreement.comparable, 5);
  assert.equal(agreement.per.meso.agree, 5); assert.equal(agreement.per.endo.disc, 1); assert.equal(agreement.per.endo.noHeightCorr, 1);
});

test('stored mode keeps SOMATOTYPE ratings exactly; group by country; pseudonymised IDs are stable and hide names', async () => {
  const x = await readInput('Estudio.xlsx', await workbook());
  const { results } = await convertSomaEntries(x.entries, { group: 'country', components: 'stored', idMode: 'pseudonym', salt: 's3cret' });
  const ok = results.filter(r => r.ok);
  assert.ok(ok.every(r => r.record.componentSource === 'stored'));
  const bea = ok.find(r => r.raw._row === 3).record;
  assert.equal(bea.endo, 1.7);                                   // stored (uncorrected) value kept, not recomputed (1.6)
  assert.ok(ok.every(r => /^A[0-9a-f]{10}$/.test(r.record.athlete_id)));
  const ana = ok.filter(r => r.raw._row === 2 || r.raw._row === 6).map(r => r.record.athlete_id);
  assert.equal(ana[0], ana[1]);
  assert.ok(!JSON.stringify(ok.map(r => r.record)).match(/Ana|Uno|Bea/));
  assert.ok(ok.some(r => r.record.group === 'Chile'));
  assert.equal(results.find(r => r.raw._row === 5).ok, false);  // Dora: empty country → group missing
});

test('component-only records flow through comparisons and projects', async () => {
  const x = await readInput('Estudio.xlsx', await workbook());
  const { results } = await convertSomaEntries(x.entries, { group: 'sport', components: 'recompute' });
  const recs = results.filter(r => r.ok).map((r, i) => ({ ...r.record, uid: 'u' + i }));
  const c = compareGroups(recs, { rule: 'first' });
  assert.equal(c.groups.length, 2); assert.ok(Number.isFinite(c.sanova.F));
  const p = parseProject(serializeProject({ records: recs, settings: {}, appVersion: 't' }));
  assert.equal(p.records.length, recs.length); assert.equal(p.problems.length, 0);
  const cris = p.records.find(r => r.athlete_id === 'Cris Tres');
  assert.equal(cris.componentSource, 'stored'); assert.equal(cris.meso, 5.0);
});

test('label unification: typos, plural, case, "SIN DATO", common prefix — never merges short codes', async () => {
  const { labelNormalizer } = await import('../../src/io/somaformat.js');
  const r = labelNormalizer(['Defensas_L', 'Defensas_L', 'Defensa_L', 'Dfensas_L', 'Delanteros', 'Delenteros', 'SIN DATO', 'Defensas_c', 'Defensas_C', 'Defensas_C', 'Arqueros']);
  assert.equal(r.map.get('Defensa_L'), 'Defensas_L'); assert.equal(r.map.get('Dfensas_L'), 'Defensas_L');
  assert.equal(r.map.get('Delenteros'), 'Delanteros'); assert.equal(r.map.get('SIN DATO'), '');
  assert.equal(r.map.get('Defensas_c'), 'Defensas_C'); assert.equal(r.map.get('Defensas_C'), 'Defensas_C');   // C ≠ L
  const g = labelNormalizer(['FUTBOL Sub 15', 'FUTBOL Sub 17', 'FUTBOL P.A', 'FUTBOL P.B']);
  assert.deepEqual([...g.map.values()], ['Sub 15', 'Sub 17', 'P.A', 'P.B']);                                  // 15 ≠ 17, A ≠ B
});

test('Sport split into category (group) and position', async () => {
  const x = await readInput('Estudio.xlsx', await writeXlsx([{ name: 'Datos', rows: [SOMA_HEADERS,
    row('Ana', 'Uno', [1, 2, 2013], M573, { sport: 'FUTBOL Sub 20_Volantes' }).slice(0, 35),
    row('Bea', 'Dos', [1, 2, 2013], M2, { sport: 'FUTBOL Sub 17_Defensa_L' }).slice(0, 35),
    row('Cris', 'Tres', [1, 2, 2013], MTALL, { sport: 'FUTBOL Sub 17_Defensas_L' }).slice(0, 35)] }]));
  assert.ok(x.sources.some(s => s.key === 'sport_part1' && s.distinct === 2));
  const { results, merges } = await convertSomaEntries(x.entries, { group: 'sport_part1', position: 'sport_part2' });
  assert.deepEqual(results.map(r => [r.record.group, r.record.position]), [['Sub 20', 'Volantes'], ['Sub 17', 'Defensas_L'], ['Sub 17', 'Defensas_L']]);
  assert.ok(merges.position.some(m => m.from === 'Defensa_L' && m.rule === 'singular_plural'));
  const raw = await convertSomaEntries(x.entries, { group: 'sport_part1', position: 'sport_part2', normalize: false });
  assert.equal(raw.results[1].record.position, 'Defensa_L'); assert.equal(raw.results[0].record.group, 'FUTBOL Sub 20');
});
