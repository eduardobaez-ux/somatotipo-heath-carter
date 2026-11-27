import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pxForCm, setPngDpi, readPngInfo, encodeTiff, readTiffInfo } from '../../src/io/raster.js';
import { crc32, unzip } from '../../src/io/zip.js';
import { buildDocx } from '../../src/io/docx.js';
import { writeXlsx, readXlsx } from '../../src/io/xlsx.js';
import { buildTables, tableToRows, tableToSheet } from '../../src/export/tables.js';
import { buildManifest, methodsText } from '../../src/export/methods.js';
import { somatochartSVG } from '../../src/export/svg2d.js';
import { readTabular } from '../../src/io/project.js';
import { compareGroups } from '../../src/core/compare.js';
import { categoryTable, categoryChiSquare } from '../../src/core/categories.js';
import { overlapAnalysis } from '../../src/core/overlap.js';
import { meanSomatotype } from '../../src/core/stats.js';
import { toXY } from '../../src/core/geometry.js';
import { makeT } from '../../src/ui/i18n.js';
import { defaultStyle } from '../../src/ui/symbols.js';

const close = (a, b, tol, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} expected ${b} ± ${tol}, got ${a}`);

async function tinyPng(w, h) { // valid RGBA PNG built from scratch (zlib via CompressionStream)
  const be = n => [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255];
  const chunk = (type, data) => { const td = new Uint8Array([...new TextEncoder().encode(type), ...data]); return [...be(data.length), ...td, ...be(crc32(td))]; };
  const raw = new Uint8Array(h * (1 + 4 * w)); // filter byte 0 + transparent pixels
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  return new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, ...chunk('IHDR', [...be(w), ...be(h), 8, 6, 0, 0, 0]), ...chunk('IDAT', [...z]), ...chunk('IEND', [])]);
}

test('pixel size for print width: 8.5 cm at 300 and 600 dpi; 17 cm at 600 dpi', () => {
  assert.equal(pxForCm(8.5, 300), 1004); assert.equal(pxForCm(8.5, 600), 2008); assert.equal(pxForCm(17, 600), 4016);
});

test('PNG pHYs inserted after IHDR, replaced if present, dpi read back', async () => {
  const png = await tinyPng(5, 3);
  const a = setPngDpi(png, 300), info = readPngInfo(a);
  assert.deepEqual([info.width, info.height], [5, 3]);
  assert.deepEqual(info.chunks.slice(0, 2), ['IHDR', 'pHYs']);
  close(info.dpiX, 300, 0.01); close(info.dpiY, 300, 0.01);
  const b = readPngInfo(setPngDpi(a, 600));
  assert.equal(b.chunks.filter(c => c === 'pHYs').length, 1); close(b.dpiX, 600, 0.01);
});

test('TIFF: dimensions, uncompressed RGB, resolution in dpi, white compositing', () => {
  const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 255, 128, 10, 20, 30, 255, 0, 0, 0, 255, 255, 255, 255, 255]);
  const t = encodeTiff(rgba, 3, 2, 600), i = readTiffInfo(t);
  assert.deepEqual(i, { width: 3, height: 2, compression: 1, samples: 3, dpiX: 600, dpiY: 600, unit: 2 });
  const off = t.length - 18;
  assert.deepEqual([...t.subarray(off, off + 9)], [255, 0, 0, 255, 255, 255, 127, 127, 255]); // transparent → white; 50 % blue on white
});

test('DOCX: three-line table, caption, note, page orientation', async () => {
  const bytes = await buildDocx([{ type: 'heading', text: 'Resultados', level: 1 }, { type: 'para', text: 'Texto & más' },
    { type: 'table', label: 'Tabla 1.', title: 'Somatotipo', head: ['Grupo', 'n'], rows: [['A', 3], ['B', 4]], note: 'Nota.' }], { landscape: true });
  const files = await unzip(bytes);
  const doc = new TextDecoder().decode(files.get('word/document.xml'));
  assert.ok(files.has('word/styles.xml') && files.has('[Content_Types].xml'));
  assert.match(doc, /<w:tbl>/); assert.match(doc, /<w:tblHeader\/>/);
  assert.equal((doc.match(/w:sz="12"/g) ?? []).length, 2 + 2);       // top of 2 header cells + bottom of 2 last-row cells
  assert.match(doc, /Texto &amp; más/); assert.match(doc, /Tabla 1\./); assert.match(doc, /w:orient="landscape"/);
});

async function fixtureAnalyses() {
  const bytes = new Uint8Array(fs.readFileSync(new URL('../fixtures/synthetic_three_groups.csv', import.meta.url)));
  const recs = (await readTabular('s.csv', bytes)).results.map(r => r.record);
  const compare = compareGroups(recs, { rule: 'first' });
  const cats = categoryTable(compare.selection.rows);
  const chi = categoryChiSquare(cats, { monteCarlo: true, B: 2000, seed: 1 });
  const by = new Map(); for (const r of recs) { if (!by.has(r.group)) by.set(r.group, []); by.get(r.group).push(r); }
  return { recs, by, a: { compare, cats, chi, overlap: overlapAnalysis(by) } };
}

test('table models: numbering, decimals, export language, edits; CSV and XLSX three-line sheet', async () => {
  const { a } = await fixtureAnalyses();
  const dec = { mean: 2, sd: 2, stat: 2, p: 3 };
  const es = buildTables(a, { t: makeT('es'), lang: 'es', dec, pctDec: 1, edits: { sanova: { title: 'Mi título', note: 'Mi nota' } } });
  assert.deepEqual(es.map(t => t.id), ['descriptive', 'sad_matrix', 'sanova', 'anova', 'pairs', 'categories', 'chi_square', 'overlap']);
  assert.equal(es[0].label, 'Tabla 1.'); assert.equal(es[2].title, 'Mi título'); assert.equal(es[2].note, 'Mi nota');
  assert.match(es[0].rows[0][2], /^\d,\d\d ± \d,\d\d$/);                      // decimal comma in Spanish
  const en = buildTables(a, { t: makeT('en'), lang: 'en', dec: { ...dec, mean: 1 }, pctDec: 0 });
  assert.equal(en[0].label, 'Table 1.'); assert.match(en[0].rows[0][2], /^\d\.\d ± \d\.\d\d$/);
  assert.equal(en[0].rows.length, 4);                                            // 3 groups + total
  const csv = tableToRows(es[2]);
  assert.equal(csv[0][0], 'Tabla 3. Mi título'); assert.equal(csv.at(-1)[0], 'Mi nota');
  const bytes = await writeXlsx([tableToSheet(es[0], 'T1')]);
  const files = await unzip(bytes);
  const sheet = new TextDecoder().decode(files.get('xl/worksheets/sheet1.xml'));
  assert.match(sheet, /s="2"/); assert.match(sheet, /s="6"/);                    // header style; last (total, bold) row style
  const back = await readXlsx(bytes);
  assert.equal(back.sheets[0].rows[1][0], es[0].head[0]);
});

test('manifest and methods note: parameters, filters and data fingerprint', async () => {
  const { a, recs } = await fixtureAnalyses();
  const dec = { mean: 2, sd: 2, stat: 2, p: 3 };
  const m = await buildManifest({ version: '0.7.0', lang: 'es', settings: { dfRule: 'carter', groupsOff: [] }, records: a.compare.selection.rows, allCount: recs.length,
    groups: a.compare.groups.map(g => g.group), rule: 'first', selection: a.compare.selection, chi: a.chi, dec });
  assert.equal(m.data.assessments_used, 45); assert.match(m.data.fingerprint_sha256, /^[0-9a-f]{64}$/);
  assert.equal(m.method.chi_square.monte_carlo.seed, 1); assert.equal(m.method.sanova_df, 'carter');
  const m2 = await buildManifest({ version: '0.7.0', lang: 'es', settings: {}, records: a.compare.selection.rows.slice().reverse(), allCount: 45, groups: [], rule: 'first', dec });
  assert.equal(m2.data.fingerprint_sha256, m.data.fingerprint_sha256);           // order-independent
  const txt = methodsText(makeT('en'), { version: '0.7.0', dec, ruleLabel: 'first', dfRule: 'carter', chi: a.chi, fingerprint: m.data.fingerprint_sha256 });
  assert.ok(txt.some(s => /Carter \(2002\)/.test(s))); assert.ok(txt.some(s => /B = 2000; seed 1/.test(s)));
});

test('SVG somatochart: physical width, one marker per point, circles and intersection, legend', async () => {
  const { by } = await fixtureAnalyses();
  const styles = Object.fromEntries([...by.keys()].map((g, i) => [g, defaultStyle(i)]));
  const points = [...by.values()].flat().map(r => ({ ...r, style: styles[r.group] }));
  const means = [...by].map(([g, rs]) => { const m = meanSomatotype(rs); return { ...m, ...toXY(m.endo, m.meso, m.ecto), group: g, style: styles[g] }; });
  const ov = overlapAnalysis(by);
  const { svg, widthPt } = somatochartSVG({ points, means, circles: ov.circles.map(c => ({ ...c, style: styles[c.group] })) },
    { widthCm: 8.5, showCircles: true, showZones: true, showLabels: true, t: makeT('es'), legend: means.map(m => ({ group: m.group, n: by.get(m.group).length, style: m.style })) });
  assert.match(svg, /^<svg[^>]+width="8.5cm"/); close(widthPt, 8.5 / 2.54 * 72, 1e-9);
  const markers = (svg.match(/<(circle|polygon|path) [^>]*stroke-width="0.94"/g) ?? []).length; // individual markers: lineWidth 1.25 × 0.75
  assert.ok(markers >= points.length, `markers ${markers}`);
  assert.equal((svg.match(/clip-path="url\(#sc\d+_circ/g) ?? []).length, 3);           // 3 pairwise intersections
  assert.ok(svg.includes('Equipo A (n = 15)'));
  assert.ok(!/NaN|undefined/.test(svg));
});
