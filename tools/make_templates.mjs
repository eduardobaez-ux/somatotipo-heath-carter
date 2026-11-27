#!/usr/bin/env node
// Regenerates templates/plantilla_somatotipo.csv and .xlsx (with bilingual data dictionary sheet).
// Usage: node tools/make_templates.mjs   SPDX-License-Identifier: MIT
import fs from 'node:fs';
import { COLUMNS, REQUIRED, RANGES } from '../src/core/model.js';
import { MEASURES } from '../src/core/somatotype.js';
import { toCSV } from '../src/io/csv.js';
import { writeXlsx } from '../src/io/xlsx.js';
import { makeT } from '../src/ui/i18n.js';

const EXAMPLE = ['A001', 'Equipo A', '2026-03-15', 1, 'defensa', 178.5, 69.2, 6.4, 7.1, 4.6, 5.2, 33.9, 37.6, 7.20, 9.85];
const es = makeT('es'), en = makeT('en');
const unit = k => MEASURES.find(m => m.key === k)?.unit ?? (k === 'date' ? 'YYYY-MM-DD' : '');
const dict = [['column', 'descripción (es)', 'description (en)', 'unit', 'required', 'rejected outside', 'review outside'],
  ...COLUMNS.map(k => [k, es(k), en(k), unit(k), REQUIRED.includes(k) ? 'yes' : 'no',
    RANGES[k] ? `${RANGES[k].hard[0]}–${RANGES[k].hard[1]}` : '', RANGES[k] ? `${RANGES[k].soft[0]}–${RANGES[k].soft[1]}` : ''])];
const url = p => new URL(`../templates/${p}`, import.meta.url);
fs.writeFileSync(url('plantilla_somatotipo.csv'), toCSV([COLUMNS, EXAMPLE]));
fs.writeFileSync(url('plantilla_somatotipo.xlsx'), await writeXlsx([
  { name: 'evaluaciones', rows: [COLUMNS, EXAMPLE], widths: COLUMNS.map(c => Math.max(12, c.length + 2)) },
  { name: 'diccionario', rows: dict, widths: [22, 44, 44, 12, 10, 16, 16] },
]));
console.log('templates written');
