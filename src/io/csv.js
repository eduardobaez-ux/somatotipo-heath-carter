// CSV parsing/serialisation (RFC 4180 quoting; ',' ';' or tab delimiters auto-detected).
// SPDX-License-Identifier: MIT

export function detectDelimiter(text) {
  const first = text.split(/\r?\n/).find(l => l.trim() !== '') ?? '';
  const count = ch => first.split(ch).length - 1;
  const cands = [[';', count(';')], ['\t', count('\t')], [',', count(',')]];
  cands.sort((a, b) => b[1] - a[1]);
  return cands[0][1] > 0 ? cands[0][0] : ',';
}

/** @returns {string[][]} */
export function parseCSV(text, delim = detectDelimiter(text)) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"' && field === '') q = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}

/** Rows (array of arrays) → objects keyed by normalised header. */
export function rowsToObjects(rows) {
  const [head, ...body] = rows;
  const keys = head.map(h => h.trim().toLowerCase().replace(/\s+/g, '_'));
  return body.map((r, i) => {
    const o = { _row: i + 2 };
    keys.forEach((k, j) => { o[k] = r[j] ?? ''; });
    return o;
  });
}

const esc = (v, d) => {
  const s = v == null ? '' : String(v);
  return /["\r\n]/.test(s) || s.includes(d) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCSV(rows, delim = ',') {
  return '﻿' + rows.map(r => r.map(v => esc(v, delim)).join(delim)).join('\r\n') + '\r\n';
}
