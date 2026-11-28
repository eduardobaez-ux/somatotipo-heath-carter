#!/usr/bin/env node
// Synthetic example projects (football and BJJ) written as completed master templates, used by the
// tests and the documentation. No real athletes. Usage: node tools/examples.mjs [outdir]
// SPDX-License-Identifier: MIT
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addPreset } from '../src/core/fields.js';
import { buildMasterTemplate, templateColumns } from '../src/io/template.js';
import { writeXlsx } from '../src/io/xlsx.js';
import { makeT } from '../src/ui/i18n.js';
import { mulberry32 } from '../src/core/synthetic.js';

const T = makeT('es');
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
/** Measures around a profile; `k` moves from the base towards a leaner, more muscular profile. */
function measures(base, k = 0, rnd = () => 0.5, noise = 1) {
  const e = () => (rnd() - 0.5) * noise;
  return {
    height_cm: r1(base.h + e() * 0.4), mass_kg: r1(base.m + k * 1.8 + e()),
    triceps_mm: r1(Math.max(3, base.tri - k * 2.2 + e() * 0.8)), subscapular_mm: r1(Math.max(4, base.sub - k * 1.8 + e() * 0.8)),
    supraspinale_mm: r1(Math.max(3, base.sup - k * 2 + e() * 0.8)), calf_skinfold_mm: r1(Math.max(3, base.calf - k * 1.2 + e() * 0.6)),
    arm_girth_flexed_cm: r1(base.arm + k * 1.6 + e() * 0.4), calf_girth_cm: r1(base.cg + k * 0.5 + e() * 0.3),
    humerus_breadth_cm: r2(base.hum), femur_breadth_cm: r2(base.fem),
  };
}
const BASE = [
  { h: 176, m: 70, tri: 9, sub: 9, sup: 7, calf: 7, arm: 31, cg: 36.5, hum: 7.0, fem: 9.7 },
  { h: 183, m: 78, tri: 8, sub: 10, sup: 8, calf: 7, arm: 33, cg: 38, hum: 7.3, fem: 10.0 },
  { h: 170, m: 66, tri: 10, sub: 10, sup: 9, calf: 8, arm: 30.5, cg: 36, hum: 6.8, fem: 9.4 },
  { h: 179, m: 72, tri: 7, sub: 8, sup: 6, calf: 6, arm: 31.5, cg: 37, hum: 7.1, fem: 9.8 },
];

/** Football: field definitions (position per visit, nationality per athlete) and assessments. */
export function footballProject() {
  const defs = []; addPreset(defs, 'football_position', T); addPreset(defs, 'nationality', T);
  const cfg = { optional: ['birth_date', 'f:nationality', 'f:position'] };
  const rnd = mulberry32(17), pos = ['Arquero', 'Defensa', 'Mediocampista', 'Delantero'], nat = ['Chilena', 'Chilena', 'Argentina', 'Peruana'];
  const rows = [];
  for (let i = 0; i < 16; i++) {
    const id = `F${String(i + 1).padStart(3, '0')}`, birth = `${2007 + (i % 3)}-${String(1 + (i * 5) % 12).padStart(2, '0')}-${String(1 + (i * 7) % 27).padStart(2, '0')}`;
    const visits = 1 + (i % 3), base = BASE[i % 4];
    for (let v = 1; v <= visits; v++) {
      const date = `${2024 + v - 1}-0${3 + (i % 4)}-15`;
      rows.push({ athlete_id: id, group: i % 2 ? 'Sub 17' : 'Sub 20', date, visit: v, birth_date: birth, 'f:nationality': nat[i % 4], 'f:position': pos[i % 4], ...measures(base, (v - 1) * 0.6, rnd) });
    }
  }
  rows.push({ athlete_id: 'F999', group: 'Sub 17', date: '2024-03-15', visit: 1, birth_date: '2025-01-01', 'f:nationality': 'Chilena', 'f:position': 'Lateral', ...measures(BASE[0], 0, rnd) }); // invalid: born after the assessment; unknown option
  return { name: 'futbol', defs, cfg, rows };
}

/**
 * BJJ: fighting style per visit (one athlete changes style), nationality and ethnicity per athlete.
 * BJJ-01 has 9 visits over seven years at irregular intervals: two visits almost on the same point,
 * a move away from the initial profile and a final stretch back towards it.
 */
export function bjjProject() {
  const defs = []; addPreset(defs, 'bjj_style', T); addPreset(defs, 'nationality', T); addPreset(defs, 'ethnicity', T);
  defs.find(d => d.id === 'ethnicity').options.push({ id: 'mapuche', label: 'Mapuche' }, { id: 'none', label: 'Ninguna' });
  const cfg = { optional: ['birth_date', 'f:nationality', 'f:ethnicity', 'f:bjj_style'] };
  const rnd = mulberry32(23), rows = [];
  const long = [['2018-03-10', 0, 'Guardero'], ['2018-11-02', 0.7, 'Guardero'], ['2019-02-20', 0.72, 'Guardero'], ['2020-09-15', 1.4, 'Mixto'], ['2021-05-01', 2.0, 'Pasador'],
    ['2022-08-19', 2.4, 'Pasador'], ['2023-01-30', 1.5, 'Pasador'], ['2024-06-12', 0.8, 'Mixto'], ['2025-04-04', 0.3, 'Mixto']];
  long.forEach(([date, k, style], i) => rows.push({ athlete_id: 'BJJ-01', group: 'Adulto', date, visit: i + 1, birth_date: '1996-07-21', 'f:nationality': 'Chilena', 'f:ethnicity': 'Mapuche', 'f:bjj_style': style, ...measures(BASE[0], k, rnd, i === 2 ? 0.05 : 0.6) }));
  const others = [['BJJ-02', 'Brasileña', 'Prefiere no responder', 'Pasador', 1], ['BJJ-03', 'Chilena', '', 'Guardero', 2], ['BJJ-04', 'Chilena', 'Ninguna', 'Mixto', 3], ['BJJ-05', 'Argentina', 'Ninguna', 'Guardero', 1]];
  others.forEach(([id, nat, eth, style, b], j) => { for (let v = 1; v <= 3; v++) rows.push({ athlete_id: id, group: j % 2 ? 'Adulto' : 'Máster', date: `${2022 + v}-0${2 + j}-10`, visit: v, birth_date: `${1988 + j * 3}-0${1 + j}-15`, 'f:nationality': nat, 'f:ethnicity': eth, 'f:bjj_style': style, ...measures(BASE[b], v * 0.4, rnd) }); });
  rows.push({ athlete_id: 'BJJ-06', group: 'Adulto', date: '2024-02-30', visit: 1, birth_date: '1999-01-01', 'f:nationality': 'Chilena', 'f:ethnicity': '', 'f:bjj_style': 'Guardero', ...measures(BASE[1], 0, rnd) }); // invalid date
  return { name: 'bjj', defs, cfg, rows };
}

/** Completed master template: header from the project configuration, one row per assessment. */
export async function filledTemplate({ defs, cfg, rows }) {
  const sheets = buildMasterTemplate(cfg, defs, T);
  const cols = templateColumns(cfg, defs);
  sheets[0].rows.push(...rows.map(r => cols.map(c => r[c.key] ?? '')));
  return writeXlsx(sheets);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const out = process.argv[2] ?? fileURLToPath(new URL('../examples/', import.meta.url));
  fs.mkdirSync(out, { recursive: true });
  for (const P of [footballProject(), bjjProject()]) {
    fs.writeFileSync(path.join(out, `plantilla_${P.name}_completada.xlsx`), await filledTemplate(P));
    fs.writeFileSync(path.join(out, `plantilla_${P.name}_vacia.xlsx`), await writeXlsx(buildMasterTemplate(P.cfg, P.defs, T)));
  }
  console.log('examples written to', out);
}
