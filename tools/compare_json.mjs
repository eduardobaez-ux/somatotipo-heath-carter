#!/usr/bin/env node
// Numeric comparison of two JSON files (relative tolerance 1e-9). Usage: compare_json.mjs a.json b.json [--ignore k1,k2]
// SPDX-License-Identifier: MIT
import fs from 'node:fs';
const [a, b] = process.argv.slice(2, 4).map(f => JSON.parse(fs.readFileSync(f, 'utf8')));
const i = process.argv.indexOf('--ignore'), ignore = new Set(i > 0 ? process.argv[i + 1].split(',') : []);
const errs = [];
(function cmp(x, y, p) {
  if (typeof x === 'number' && typeof y === 'number') { if (Math.abs(x - y) > 1e-9 * Math.max(1, Math.abs(x))) errs.push(`${p}: ${x} ≠ ${y}`); return; }
  if (x && typeof x === 'object') { for (const k of new Set([...Object.keys(x), ...Object.keys(y ?? {})])) if (!ignore.has(k)) cmp(x[k], y?.[k], `${p}.${k}`); return; }
  if (x !== y) errs.push(`${p}: ${x} ≠ ${y}`);
})(a, b, '$');
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log('identical within tolerance');
