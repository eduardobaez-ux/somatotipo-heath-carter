// Synthetic SOMATOTYPE documents (fictitious names) to test the .soma reader and the audit tool in CI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseSoma, parseSomaExportText, SOMA_FIELDS } from '../../src/io/soma.js';
import { somatotype, round } from '../../src/core/somatotype.js';
import { classify } from '../../src/core/classify.js';

const M573 = [178.5, 69.2, 6.4, 7.1, 4.6, 5.2, 33.9, 37.6, 7.20, 9.85];
const MB188 = [170.7, 52.6, 15.0, 8.8, 6.0, 12.4, 24.9, 33.1, 6.10, 8.65];
// Tall profile: height-corrected and uncorrected endomorphy round differently (1.6 vs 1.7)
const MTALL = [178.5, 72.0, 6.4, 7.1, 4.6, 5.2, 34.4, 37.6, 7.20, 9.85];
const keys = ['height_cm', 'mass_kg', 'triceps_mm', 'subscapular_mm', 'supraspinale_mm', 'calf_skinfold_mm', 'arm_girth_flexed_cm', 'calf_girth_cm', 'humerus_breadth_cm', 'femur_breadth_cm'];

/** One SOMATOTYPE profile line (35 fields) with components as the program stores them (1 decimal). */
function line(first, last, [d, m, y], meas, { country = 'Chile', sport = 'BJJ guardero', noHeightCorr = false } = {}) {
  const o = Object.fromEntries(keys.map((k, i) => [k, meas[i]]));
  const s = somatotype(o, { heightCorrected: !noHeightCorr });
  const c = [s.endo, s.meso, s.ecto].map(v => round(v, 1));
  return [first, last, d, m, y, '01', '1', '1990', '25.0', 'Male', country, '', '', sport, '', '', '', '', ...meas,
    ...c, round(s.hwr, 2), classify(...c).replace(/_/g, ' ').replace('mesomorph endomorph', 'mesomorph-endomorph'), round(c[2] - c[0], 1), round(2 * c[1] - c[0] - c[2], 1)].join(',');
}
/** Minimal LiveCode-like container: magic + custom property cFileData (name\0, uint16 BE length, latin-1 text). */
function somaBytes(lines) {
  const text = Buffer.from(lines.join('\n') + '\n', 'latin1');
  const head = Buffer.from('REVO2700\0\x02\0\0', 'latin1'), name = Buffer.from('\x09cFileData\0', 'latin1');
  const len = Buffer.from([text.length >> 8, text.length & 255]);
  return new Uint8Array(Buffer.concat([head, name, len, text, Buffer.from('\x08cFileMean\0\0\x00', 'latin1')]));
}

test('.soma reader: 35 fields, latin-1 names, matches the tab-delimited export', () => {
  const L = [line('Íñigo', 'Pérez', ['10', '4', '1980'], M573), line('Ana', 'Ñuñez', ['11', '4', '1980'], MB188, { sport: 'BJJ pasador' })];
  const { rows, fieldCounts, magic } = parseSoma(somaBytes(L));
  assert.equal(magic, 'REVO2700'); assert.deepEqual(fieldCounts, [35]); assert.equal(rows.length, 2);
  assert.equal(rows[0].first_name, 'Íñigo'); assert.equal(rows[0].height_cm, '178.5'); assert.equal(rows[0].ref_meso, '5.4');
  const txt = [SOMA_FIELDS.join('\t'), ...L.map(l => l.split(',').join('\t'))].join('\r\n');
  const t = parseSomaExportText(txt);
  assert.deepEqual(t.map(r => SOMA_FIELDS.map(k => r[k])), rows.map(r => SOMA_FIELDS.map(k => r[k])));
});

test('audit tool on synthetic documents: reconciled counts, duplicate classes, agreement and causes, no names in outputs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soma-audit-'));
  const src = path.join(dir, 'src'), out = path.join(dir, 'out');
  fs.mkdirSync(src);
  const g = [line('Ana', 'Uno', ['10', '1', '2024'], M573), line('Bea', 'Dos', ['10', '1', '2024'], MTALL, { noHeightCorr: true }),
    line('Cris', 'Tres', ['', '', ''], M573), line('Dora', 'Cuatro', ['5', '2', '2024'], [175, 300, 8, 10, 7, 6, 35, 37, 7.1, 10])];
  const p = [line('Ana', 'Uno', ['10', '1', '2024'], M573),                                   // exact copy in another document
    line('Bea', 'Dos', ['10', '7', '2024'], MTALL, { noHeightCorr: true, sport: 'BJJ pasador' }), // identical measures, other date
    line('Ana', 'Uno', ['10', '6', '2024'], [178.5, 70.5, 6.0, 7.0, 4.5, 5.0, 34.5, 37.8, 7.20, 9.85])]; // real follow-up
  fs.writeFileSync(path.join(src, 'A.soma'), somaBytes(g));
  fs.writeFileSync(path.join(src, 'B.soma'), somaBytes(p));
  execFileSync(process.execPath, [fileURLToPath(new URL('../../tools/audit.mjs', import.meta.url)), src, '--out', out], { stdio: 'pipe' });
  const r = JSON.parse(fs.readFileSync(path.join(out, 'report.json'), 'utf8'));
  assert.equal(r.counts.rows_read, 7);
  assert.equal(r.counts.rejected, 2);                       // missing date; implausible mass
  assert.equal(r.counts.usable, 5); assert.ok(r.counts.reconciled);
  assert.deepEqual(r.counts.rejection_reasons, { 'date:missing': 1, 'mass_kg:implausible': 1 });
  assert.equal(r.duplicates.groups_exact, 1); assert.equal(r.duplicates.same_measures_other_date_groups, 1);
  assert.equal(r.counts.unique_assessments, 3); assert.equal(r.counts.athletes, 2); assert.equal(r.counts.athletes_with_follow_up, 1);
  const E = r.agreement_unique_assessments.per_component;
  assert.equal(E.meso.agree_1dp, 3); assert.equal(E.ecto.agree_1dp, 3);
  assert.equal(E.endo.discrepancies, 1); assert.deepEqual(E.endo.causes, { stored_endo_without_height_correction: 1 });
  for (const f of ['report.json', 'report.md', 'discrepancies.csv', 'records_unique.csv', 'records_all_rows.csv']) {
    const txt = fs.readFileSync(path.join(out, f), 'utf8');
    assert.ok(!/Ana|Bea|Uno|Dos|Cris|Dora/.test(txt), `${f} must not contain names`);
  }
  const uni = fs.readFileSync(path.join(out, 'records_unique.csv'), 'utf8').trim().split(/\r?\n/);
  assert.equal(uni.length, 1 + 3);
  fs.rmSync(dir, { recursive: true, force: true });
});
