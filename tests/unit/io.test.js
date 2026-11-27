import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { zip, unzip, crc32 } from '../../src/io/zip.js';
import { readXlsx, writeXlsx, serialToISO } from '../../src/io/xlsx.js';
import { parseCSV, toCSV } from '../../src/io/csv.js';
import { mapHeader } from '../../src/core/headers.js';
import { readTabular, serializeProject, parseProject, problemRows } from '../../src/io/project.js';
import { validateRecord, COLUMNS, parseDate } from '../../src/core/model.js';
import { onePerAthlete } from '../../src/core/select.js';
import { screenBatch } from '../../src/core/duplicates.js';
import { round } from '../../src/core/somatotype.js';

const fx = p => new Uint8Array(fs.readFileSync(new URL(`../fixtures/${p}`, import.meta.url)));
const enc = new TextEncoder();

test('crc32 known value', () => { assert.equal(crc32(enc.encode('123456789')), 0xCBF43926); });

test('zip round trip (deflate and stored)', async () => {
  for (const compress of [true, false]) {
    const z = await zip([['a.txt', 'hola ñ'], ['dir/b.bin', new Uint8Array([0, 1, 2, 255])]], { compress });
    const m = await unzip(z);
    assert.equal(new TextDecoder().decode(m.get('a.txt')), 'hola ñ');
    assert.deepEqual([...m.get('dir/b.bin')], [0, 1, 2, 255]);
  }
});

test('xlsx write → read round trip keeps strings, numbers, booleans, accents and XML specials', async () => {
  const rows = [['athlete_id', 'group', 'n', 'flag'], ['Ñ&<1>', 'Equipo "A"', 178.5, true], ['x', '', 0.1, false]];
  const bytes = await writeXlsx([{ name: 'Datos', rows }, { name: 'Otra', rows: [['k'], [1]] }]);
  const { sheets } = await readXlsx(bytes);
  assert.deepEqual(sheets.map(s => s.name), ['Datos', 'Otra']);
  assert.deepEqual(sheets[0].rows, [['athlete_id', 'group', 'n', 'flag'], ['Ñ&<1>', 'Equipo "A"', 178.5, true], ['x', null, 0.1, false]]);
});

test('xlsx made by LibreOffice: shared strings, date cells, Spanish headers', async () => {
  const { sheets } = await readXlsx(fx('libreoffice_fixture.xlsx'));
  const r = sheets[0].rows;
  assert.equal(r[1][1], 'Muñoz & Cía');
  assert.equal(r[1][2], '1980-04-10');            // date-formatted serial → ISO
  assert.equal(r[1][5], 178.5);
  const h = mapHeader(r[0]);
  assert.deepEqual(h.missing, []);
  assert.deepEqual(h.unknown, []);
});

test('readTabular XLSX (LibreOffice) → Carter examples through the normal validator', async () => {
  const t = await readTabular('libreoffice_fixture.xlsx', fx('libreoffice_fixture.xlsx'));
  assert.equal(t.format, 'xlsx');
  assert.equal(t.results.length, 2);
  const [a, b] = t.results.map(r => r.record);
  assert.deepEqual([round(a.endo), round(a.meso), round(a.ecto)], [1.6, 5.4, 3.2]);
  assert.deepEqual([round(b.endo), round(b.meso), round(b.ecto)], [3.0, 2.1, 4.8]);
  assert.equal(b.position, 'pívot');
});

test('readTabular CSV with semicolons, decimal commas, errors and duplicates', async () => {
  const t = await readTabular('import_mixed_semicolon.csv', fx('import_mixed_semicolon.csv'));
  const ok = t.results.filter(r => r.ok), bad = t.results.filter(r => !r.ok);
  assert.equal(t.results.length, 11); assert.equal(ok.length, 6); assert.equal(bad.length, 5);
  const codes = Object.fromEntries(t.results.map(r => [r.row, r.errors.map(e => e.code).concat(r.dups.map(d => d.code))]));
  assert.deepEqual(codes[4], ['dup_same_key']);          // same athlete/date/visit, other group
  assert.deepEqual(codes[5], ['not_numeric']);
  assert.deepEqual(codes[6], ['invalid_date']);
  assert.deepEqual(codes[7], ['invalid_visit']);
  assert.deepEqual(codes[8], ['implausible']);
  assert.deepEqual(codes[9], ['missing']);
  assert.deepEqual(codes[10], []);                       // X001 visit 2 on another date: legitimate follow-up
  assert.deepEqual(codes[11], ['dup_exact']);
  assert.equal(t.results.find(r => r.row === 4).dups[0].group, 'Equipo A');
  const pr = problemRows(t.results);
  assert.equal(pr.filter(p => p.level === 'error').length, 5);
  assert.equal(pr.filter(p => p.level === 'review').length, 2);
  assert.deepEqual(pr.filter(p => p.level === 'review').map(p => p.ref_row), [3, 3]);
});

test('XLSX and CSV templates import identically', async () => {
  const rows = [COLUMNS, ['A1', 'G', '2026-03-15', 1, '', 178.5, 69.2, 6.4, 7.1, 4.6, 5.2, 33.9, 37.6, 7.2, 9.85]];
  const x = await readTabular('t.xlsx', await writeXlsx([{ name: 'evaluaciones', rows }]));
  const c = await readTabular('t.csv', enc.encode(toCSV(rows, ',')));
  assert.deepEqual(x.results[0].record, c.results[0].record);
});

test('duplicate classes: same date different visit; existing records; legitimate follow-up', () => {
  const mk = (id, group, date, visit, h = 178.5) => validateRecord({ athlete_id: id, group, date, visit, height_cm: h, mass_kg: 69.2, triceps_mm: 6.4, subscapular_mm: 7.1, supraspinale_mm: 4.6, calf_skinfold_mm: 5.2, arm_girth_flexed_cm: 33.9, calf_girth_cm: 37.6, humerus_breadth_cm: 7.2, femur_breadth_cm: 9.85 }).record;
  const saved = [{ ...mk('A', 'G1', '2025-01-01', 1), uid: 'u1' }];
  const batch = [mk('A', 'G2', '2025-01-01', 1, 179), mk('A', 'G1', '2025-01-01', 2), mk('A', 'G1', '2025-06-01', 3), mk('A', 'G1', '2025-01-01', 1), mk('A', 'G1', '2025-09-01', 4, 181)]
    .map((r, i) => ({ ...r, _row: i + 2 }));
  const s = screenBatch(batch, saved).map(h => h.map(x => `${x.code}@${x.where}`));
  assert.deepEqual(s[0], ['dup_same_key@dup_existing']);
  assert.deepEqual(s[1], ['dup_same_date@dup_existing', 'dup_same_date@dup_file']);
  assert.deepEqual(s[2], ['dup_same_measures@dup_existing', 'dup_same_measures@dup_file']); // identical measures on another date
  assert.deepEqual(s[3], ['dup_exact@dup_existing', 'dup_same_key@dup_file']);
  assert.deepEqual(s[4], []);                                                                // new date, new measures: legitimate follow-up
});

test('one row per athlete: first, last, visit N, ties and multi-group', () => {
  const R = [
    { athlete_id: 'A', group: 'G1', date: '2025-01-01', visit: 1 },
    { athlete_id: 'A', group: 'G1', date: '2025-06-01', visit: 2 },
    { athlete_id: 'A', group: 'G2', date: '2025-09-01', visit: 3 },
    { athlete_id: 'B', group: 'G1', date: '2025-02-01', visit: 2 },
    { athlete_id: 'C', group: 'G2', date: '2025-03-01', visit: 1 },
    { athlete_id: 'C', group: 'G2', date: '2025-03-01', visit: 1 },
  ];
  const f = onePerAthlete(R, 'first');
  assert.deepEqual(f.rows.map(r => r.date), ['2025-01-01', '2025-02-01', '2025-03-01']);
  assert.deepEqual(f.ties, ['C']); assert.deepEqual(f.multiGroup, ['A']);
  assert.deepEqual(onePerAthlete(R, 'last').rows.map(r => r.visit), [3, 2, 1]);
  const v1 = onePerAthlete(R, 'visit:1');
  assert.deepEqual(v1.rows.map(r => r.athlete_id), ['A', 'C']);
  assert.deepEqual(v1.excluded, [{ athlete_id: 'B', reason: 'no_such_visit' }]);
});

test('project save/load keeps original measurements and recomputes components', () => {
  const r = validateRecord({ athlete_id: '573', group: 'M', date: '1980-04-10', visit: 1, height_cm: '178,5', mass_kg: 69.2, triceps_mm: 6.4, subscapular_mm: 7.1, supraspinale_mm: 4.6, calf_skinfold_mm: 5.2, arm_girth_flexed_cm: 33.9, calf_girth_cm: 37.6, humerus_breadth_cm: '7.20', femur_breadth_cm: 9.85 }).record;
  const txt = serializeProject({ records: [{ ...r, uid: 'u1', review: ['dup_same_key'] }], settings: { lang: 'en', styles: { M: { shape: 'square' } } }, appVersion: '0.2.0' });
  const o = JSON.parse(txt);
  assert.equal(o.records[0].endo, undefined);           // derived values are not stored
  assert.equal(o.records[0].measures.height_cm, 178.5);
  const p = parseProject(txt);
  assert.equal(p.records[0].endo, r.endo);
  assert.deepEqual(p.records[0].review, ['dup_same_key']);
  assert.equal(p.settings.styles.M.shape, 'square');
  assert.throws(() => parseProject('{"format":"x"}'), /project_wrong_format/);
});

test('date parsing: ISO, D/M/Y, Excel serial, invalid', () => {
  assert.equal(parseDate('2025-03-01'), '2025-03-01');
  assert.equal(parseDate('1/3/2025'), '2025-03-01');
  assert.equal(parseDate(45717), '2025-03-01');
  assert.equal(serialToISO(29321), '1980-04-10');
  assert.equal(parseDate('2025-02-30'), null);
  assert.equal(parseDate('03/15/2025'), null);           // US order rejected (month 15)
});
