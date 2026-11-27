// Reader for SOMATOTYPE (Carter & Goulding) documents (.soma).
// SPDX-License-Identifier: MIT
//
// Format observed (reverse-engineered, verified against the program's own tab-delimited export):
//   * the file is a LiveCode/Revolution stack (magic "REVO2700");
//   * custom property `cFileData` holds the profiles as text: name '\0', uint16 big-endian length,
//     then `length` bytes of ISO-8859-1 text, one profile per LF-terminated line, 35 comma-separated fields.
//   * `cFileMean` holds summary means (not used here).
// Fields (same order as the program's "Export" text file):
export const SOMA_FIELDS = [
  'first_name', 'last_name', 'test_day', 'test_month', 'test_year', 'birth_day', 'birth_month', 'birth_year',
  'age', 'gender', 'country', 'zip', 'comments', 'sport', 'frequency', 'intensity', 'history', 'duration',
  'height_cm', 'mass_kg', 'triceps_mm', 'subscapular_mm', 'supraspinale_mm', 'calf_skinfold_mm',
  'arm_girth_flexed_cm', 'calf_girth_cm', 'humerus_breadth_cm', 'femur_breadth_cm',
  'ref_endo', 'ref_meso', 'ref_ecto', 'ref_hwr', 'ref_category', 'ref_x', 'ref_y',
];

function findProp(bytes, name) {
  const key = new TextEncoder().encode(name);
  outer: for (let i = 0; i + key.length + 3 < bytes.length; i++) {
    for (let j = 0; j < key.length; j++) if (bytes[i + j] !== key[j]) continue outer;
    if (bytes[i + key.length] !== 0) continue;
    const p = i + key.length + 1;
    const len = (bytes[p] << 8) | bytes[p + 1];
    return bytes.subarray(p + 2, p + 2 + len);
  }
  return null;
}

const latin1 = b => Array.from(b, c => String.fromCharCode(c)).join('');

/**
 * Parse a .soma document.
 * @param {Uint8Array} bytes
 * @returns {{magic:string, rows:object[], fieldCounts:number[]}}
 */
export function parseSoma(bytes) {
  const magic = latin1(bytes.subarray(0, 8));
  if (!magic.startsWith('REVO')) throw new Error('not_a_soma_document');
  const data = findProp(bytes, 'cFileData');
  if (!data) throw new Error('cFileData_not_found');
  const lines = latin1(data).split(/\r?\n/).filter(l => l.trim() !== '');
  const rows = lines.map((line, i) => {
    const f = line.split(',');
    const o = { _line: i + 1, _nfields: f.length };
    SOMA_FIELDS.forEach((k, j) => { o[k] = f[j] ?? ''; });
    return o;
  });
  return { magic, rows, fieldCounts: [...new Set(rows.map(r => r._nfields))] };
}

/** Parse the program's tab-delimited export (header row, ISO-8859-1). */
export function parseSomaExportText(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim() !== '');
  return lines.slice(1).map((line, i) => {
    const f = line.split('\t');
    const o = { _line: i + 2 };
    SOMA_FIELDS.forEach((k, j) => { o[k] = (f[j] ?? '').trim(); });
    return o;
  });
}
