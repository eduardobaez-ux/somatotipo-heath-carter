import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distributionSVG, outlineRadius } from '../../src/export/distchart.js';
import { composeLayout, gridPlan, panelWidthCm, letterText, CM2PT } from '../../src/export/layout.js';
import { zonePanels } from '../../src/export/zonemap.js';
import { categoryTable } from '../../src/core/categories.js';
import { somatochartSVG } from '../../src/export/svg2d.js';
import { toXY } from '../../src/core/geometry.js';
import { mulberry32 } from '../../src/core/synthetic.js';

function sample() {
  const rnd = mulberry32(3), out = [];
  for (const [g, mu] of [['Backs', [2, 5, 2.5]], ['Forwards', [3.5, 5.5, 1.2]]]) for (let i = 0; i < 40; i++) {
    const [en, me, ec] = mu.map(m => Math.max(0.1, m + (rnd() - 0.5) * 2));
    out.push({ athlete_id: g + i, group: g, endo: en, meso: me, ecto: ec, ...toXY(en, me, ec) });
  }
  return out;
}
const num = (v, d) => v.toFixed(d);

test('outline radius: vertices at 12 (top) and on the Reuleaux arcs elsewhere', () => {
  assert.ok(Math.abs(outlineRadius(Math.PI / 2) - 12) < 1e-6);
  assert.ok(Math.abs(outlineRadius(-Math.PI / 2) - (Math.hypot(6 * Math.sqrt(3), 18) - 12)) < 1e-6); // bottom of the lower arc
});

test('distribution panel: one label per non-empty category plus central, percentages sum to 100', () => {
  const tab = categoryTable(sample());
  const P = zonePanels(tab, 'Backs')[0];
  const { svg } = distributionSVG(P, { num, legend: { style: null, label: 'Backs (n = 40)' } });
  const labels = [...svg.matchAll(/>(\d+) % \((\d+)\)</g)].map(m => [+m[1], +m[2]]);
  const nonEmpty = [...P.counts.entries()].filter(([k, n]) => n || k === 'central').length;
  assert.equal(labels.length, nonEmpty);
  assert.equal(labels.reduce((a, [, n]) => a + n, 0), 40);
  assert.ok(svg.includes('Backs (n = 40)'));
  assert.equal((svg.match(/stroke-dasharray/g) ?? []).length, 3);
});

test('grid plan wraps rows and clamps spans', () => {
  assert.deepEqual(gridPlan([2, 1, 1, 1], 2).map(r => r.map(c => [c.i, c.col, c.span])), [[[0, 0, 2]], [[1, 0, 1], [2, 1, 1]], [[3, 0, 1]]]);
  assert.deepEqual(gridPlan([5], 3)[0][0].span, 3);
  assert.equal(letterText(2, 'A'), 'C'); assert.equal(letterText(0, '(A)'), '(A)'); assert.equal(letterText(1, 'a'), 'b'); assert.equal(letterText(1, 'none'), '');
});

test('composite figure: panels nested at their cell width, letters and shared legend', () => {
  const R = sample(), tab = categoryTable(R), cols = 2, gap = 9.6, cm = 17;
  const w = panelWidthCm(cm, cols, 1, gap);
  assert.ok(Math.abs((2 * w * CM2PT + gap) - cm * CM2PT) < 1e-9);
  const style = { shape: 'circle', filled: true, fill: '#000', stroke: '#000', size: 7, lineWidth: 1 };
  const pts = R.map(r => ({ ...r, style }));
  const panels = [somatochartSVG({ points: pts, means: [], circles: [] }, { widthCm: w }),
    ...tab.groups.map(g => distributionSVG(zonePanels(tab, g)[0], { widthCm: w, num }))];
  const fig = composeLayout(panels, { widthCm: cm, cols, gapPt: gap, letters: 'A', legend: [{ style, label: 'Backs (n = 40)' }] });
  assert.match(fig.svg, /^<svg[^>]*width="17cm"/);
  assert.equal((fig.svg.match(/<svg /g) ?? []).length, 4);   // outer + 3 panels
  for (const L of ['>A<', '>B<', '>C<']) assert.ok(fig.svg.includes(L), L);
  assert.ok(!fig.svg.slice(1).match(/<svg[^>]*width="[\d.]+cm"/)); // nested panels sized in points
  assert.ok(fig.svg.includes('Backs (n = 40)'));
});

test('axis label modes: words, abbreviations, silhouettes; shorter labels give a larger chart', async () => {
  const { axisSVG, axisExtent, ICONS } = await import('../../src/export/axislabels.js');
  const Pv = [[10, 100], [50, 10], [90, 100]];
  assert.match(axisSVG('short', ['ENDO', 'MESO', 'ECTO'], Pv, 8), />ENDO<.*rotate|rotate.*>ENDO</);
  const ic = axisSVG('icons', null, Pv, 8);
  assert.equal((ic.match(/data-axis=/g) ?? []).length, 3);
  assert.equal((ic.match(/<path /g) ?? []).length, ICONS.endo.length + ICONS.meso.length + ICONS.ecto.length);
  assert.ok(axisSVG('icons_short', ['ENDO', 'MESO', 'ECTO'], Pv, 8).includes('>MESO<'));
  assert.equal(axisSVG('none', null, Pv, 8), '');
  const full = axisExtent('full', ['ENDOMORPHY', 'MESOMORPHY', 'ECTOMORPHY'], 8), short = axisExtent('short', ['ENDO', 'MESO', 'ECTO'], 8);
  assert.ok(short.x < full.x / 2);
  // in a narrow panel the outline is drawn larger with abbreviations than with full words
  const R = sample(), style = { shape: 'circle', filled: true, fill: '#000', stroke: '#000', size: 7, lineWidth: 1 };
  const data = { points: R.map(r => ({ ...r, style })), means: [], circles: [] };
  const arcR = svg => +/ A([\d.]+) /.exec(svg)[1];
  const a = somatochartSVG(data, { widthCm: 6, axisMode: 'full', axisLabels: ['ENDOMORFIA', 'MESOMORFIA', 'ECTOMORFIA'] }).svg;
  const b = somatochartSVG(data, { widthCm: 6, axisMode: 'icons' }).svg;
  assert.ok(arcR(b) > arcR(a));
});
