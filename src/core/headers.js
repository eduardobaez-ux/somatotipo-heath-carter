// Header normalisation: maps Spanish/English column names to the stable interchange keys.
// SPDX-License-Identifier: MIT
import { COLUMNS } from './model.js';

export const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/** Aliases (already normalised with `norm`). Interchange keys themselves are always accepted. */
const ALIASES = {
  athlete_id: ['id', 'id atleta', 'id del atleta', 'atleta id', 'athlete id', 'athlete', 'subject id', 'codigo', 'code', 'id jugador', 'jugador id'],
  group: ['grupo', 'equipo', 'grupo o equipo', 'team', 'group team'],
  date: ['fecha', 'fecha evaluacion', 'fecha de evaluacion', 'test date', 'assessment date'],
  visit: ['visita', 'n visita', 'numero de visita', 'visit number', 'session', 'sesion'],
  position: ['posicion', 'posicion deportiva', 'puesto', 'position', 'playing position'],
  height_cm: ['talla', 'estatura', 'altura', 'height', 'stature', 'talla cm', 'estatura cm', 'height cm'],
  mass_kg: ['masa', 'peso', 'masa corporal', 'body mass', 'mass', 'weight', 'masa kg', 'peso kg', 'mass kg'],
  triceps_mm: ['triceps', 'pliegue triceps', 'pliegue tricipital', 'triceps sf', 'triceps skinfold', 'triceps mm'],
  subscapular_mm: ['subescapular', 'pliegue subescapular', 'subscapular', 'subscapular sf', 'subscapular skinfold'],
  supraspinale_mm: ['supraespinal', 'supraespinale', 'pliegue supraespinal', 'supraspinale', 'supraspinale sf', 'supraspinal', 'supraspinale skinfold'],
  calf_skinfold_mm: ['pantorrilla pliegue', 'pliegue pantorrilla', 'pliegue de pantorrilla', 'pliegue pantorrilla medial', 'pliegue de pantorrilla medial', 'calf sf', 'calf skinfold', 'medial calf skinfold'],
  arm_girth_flexed_cm: ['brazo flexionado', 'perimetro brazo flexionado', 'perimetro de brazo flexionado', 'perimetro brazo flexionado y contraido', 'perimetro de brazo flexionado y contraido', 'brazo contraido', 'flexed arm g', 'arm girth', 'arm girth flexed', 'flexed arm girth'],
  calf_girth_cm: ['pantorrilla perimetro', 'perimetro pantorrilla', 'perimetro de pantorrilla', 'perimetro pantorrilla maxima', 'perimetro de pantorrilla maxima', 'calf g', 'calf girth', 'maximal calf girth'],
  humerus_breadth_cm: ['humero', 'diametro humero', 'diametro de humero', 'diametro biepicondilar humero', 'diametro biepicondilar del humero', 'humerus b', 'humerus breadth', 'biepicondylar humerus breadth'],
  femur_breadth_cm: ['femur', 'diametro femur', 'diametro de femur', 'diametro bicondilar femur', 'diametro bicondilar del femur', 'diametro biepicondilar del femur', 'femur b', 'femur breadth', 'biepicondylar femur breadth'],
};
const LOOKUP = new Map();
for (const k of COLUMNS) { LOOKUP.set(norm(k), k); LOOKUP.set(norm(k.replace(/_/g, ' ')), k); }
for (const [k, list] of Object.entries(ALIASES)) for (const a of list) LOOKUP.set(norm(a), k);

/**
 * @param {any[]} header
 * @returns {{keys:(string|null)[], unknown:string[], missing:string[], duplicated:string[]}}
 */
export function mapHeader(header) {
  const keys = header.map(h => LOOKUP.get(norm(h)) ?? null);
  const seen = new Map();
  keys.forEach((k, i) => { if (k) seen.set(k, (seen.get(k) ?? 0) + 1); });
  return {
    keys,
    unknown: header.filter((h, i) => !keys[i] && String(h ?? '').trim() !== '').map(String),
    missing: COLUMNS.filter(k => k !== 'position' && !seen.has(k)),
    duplicated: [...seen].filter(([, n]) => n > 1).map(([k]) => k),
  };
}

/** Table (first row = header) → raw objects with interchange keys and source row numbers (1-based). */
export function tableToRaw(rows) {
  const [head = [], ...body] = rows;
  const H = mapHeader(head);
  const out = [];
  body.forEach((r, i) => {
    if (!r || r.every(v => v == null || String(v).trim() === '')) return;
    const o = { _row: i + 2 };
    H.keys.forEach((k, j) => { if (k && o[k] == null) o[k] = r[j] ?? ''; });
    out.push(o);
  });
  return { raw: out, header: H };
}
