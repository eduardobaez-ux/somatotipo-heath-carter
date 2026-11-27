import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartStats, formatChartStats, figureCaption } from '../../src/export/figstats.js';
import { zoneMapSVG, zonePanels, rampColor, zonePoints } from '../../src/export/zonemap.js';
import { somatochartSVG } from '../../src/export/svg2d.js';
import { categoryTable } from '../../src/core/categories.js';
import { toXY } from '../../src/core/geometry.js';
import { mulberry32 } from '../../src/core/synthetic.js';

// synthetic records: two groups around different mean somatotypes
function sample(seed = 7) {
  const rnd = mulberry32(seed), out = [];
  const mu = { A: [2, 5, 2.5], B: [3.5, 4, 1.5] };
  for (const g of ['A', 'B']) for (let i = 0; i < 30; i++) {
    const [en, me, ec] = mu[g].map(m => Math.max(0.1, m + (rnd() - 0.5) * 2));
    out.push({ athlete_id: `${g}${i}`, group: g, endo: en, meso: me, ecto: ec, ...toXY(en, me, ec) });
  }
  return out;
}
const num = (v, d) => v.toFixed(d);
const t = (k, p) => p ? `${k}:${JSON.stringify(p)}` : k;
const dec = { mean: 1, sd: 1, stat: 2, p: 3 };
const styleOf = () => ({ shape: 'circle', filled: true, fill: '#336699', stroke: '#336699', size: 7, lineWidth: 1 });

test('chart statistics: SAM in the legend, tests only in the caption text', () => {
  const R = sample();
  const S = chartStats(R, { mc: { monteCarlo: false } });
  assert.equal(S.groups.length, 2);
  assert.equal(S.repeated, 0);
  assert.ok(S.sanova && S.sanova.df1 === 1 && S.sanova.df2 === 58);
  const F = formatChartStats(S, { sam: true, sanova: true, chi: true, meanLabels: true }, { t, num, dec });
  assert.match(F.legend.get('A'), /^A \(n = 30\); SAM = \d\.\d$/);
  assert.equal(F.lines.length, 2);
  assert.match(F.lines[0], /^fs_sanova/);
  assert.equal(F.meanLabels.length, 2);
  assert.match(F.meanLabels[0].text, /^A: \d\.\d–\d\.\d–\d\.\d$/);
  const cap = figureCaption(F, { t, selection: 'x' });
  assert.ok(cap.startsWith('cap_2d') && cap.includes('cap_sam') && cap.includes('fs_sanova'));
  const noSam = formatChartStats(S, {}, { t, num, dec });
  assert.equal(noSam.legend.get('A'), 'A (n = 30)');
});

test('tests are withheld when an athlete appears more than once', () => {
  const R = sample(); R.push({ ...R[0] });
  const S = chartStats(R);
  assert.equal(S.sanova, null); assert.equal(S.chi, null);
  const F = formatChartStats(S, { sanova: true, chi: true }, { t, num, dec });
  assert.equal(F.lines.length, 1); assert.match(F.lines[0], /^fs_need_one/);
});

test('somatochart SVG: SAM legend and mean labels inside, no test lines; diagonal axis labels', () => {
  const R = sample();
  const F = formatChartStats(chartStats(R, { mc: { monteCarlo: false } }), { sam: true, sanova: true, meanLabels: true }, { t, num, dec });
  const means = F.meanLabels.map(m => ({ ...m, style: styleOf() }));
  const data = { points: R.map(r => ({ ...r, style: styleOf() })), means, circles: [] };
  const legend = means.map(m => ({ group: m.group, n: 30, style: styleOf(), label: F.legend.get(m.group) }));
  const { svg } = somatochartSVG(data, { widthCm: 8.5, stats: F, legend, axisLabels: ['ENDOMORFIA', 'MESOMORFIA', 'ECTOMORFIA'] });
  for (const s of [F.meanLabels[0].text, 'SAM = ']) assert.ok(svg.includes(s), s);
  assert.ok(!svg.includes('fs_sanova'));
  assert.match(svg, /text-anchor="end"[^>]*rotate\(-30 [^>]*>ENDOMORFIA</);
  assert.match(svg, /text-anchor="start"[^>]*rotate\(30 [^>]*>ECTOMORFIA</);
  assert.ok(/^<svg[^>]*width="8.5cm"/.test(svg));
});

test('category map shades zones by percentage with a shared scale', () => {
  const R = sample();
  const tab = categoryTable(R);
  const P = zonePanels(tab, 'groups');
  assert.equal(P.length, 2);
  assert.equal([...P[0].counts.values()].reduce((a, b) => a + b, 0), 30);
  const total = zonePanels(tab, 'total')[0];
  assert.equal(total.n, 60);
  const z = zoneMapSVG(tab, { panel: 'groups', num, labels: 'pct_n', points: zonePoints(R) });
  const maxExpected = Math.max(...tab.pct.flat().filter(Number.isFinite));
  assert.ok(Math.abs(z.max - maxExpected) < 1e-9);
  assert.equal((z.svg.match(/data-zone=/g) ?? []).length, 2 * 13);
  // empty zones are white, the most frequent zone gets the darkest ramp step
  assert.ok(z.svg.includes(`fill="${rampColor(1)}"`));
  assert.ok(z.svg.includes('fill="#ffffff"'));
  assert.equal((z.svg.match(/<circle /g) ?? []).length, 60);
  // ramp is monotone in lightness
  const lum = h => parseInt(h.slice(1, 3), 16) + parseInt(h.slice(3, 5), 16) + parseInt(h.slice(5, 7), 16);
  assert.ok(lum(rampColor(0)) > lum(rampColor(0.5)) && lum(rampColor(0.5)) > lum(rampColor(1)));
  assert.equal(rampColor(1, true), '#1c1c1c');
});

test('mean labels never overlap', async () => {
  const { placeLabels } = await import('../../src/export/figstats.js');
  const items = [{ x: 100, y: 100, r: 5 }, { x: 104, y: 103, r: 5 }, { x: 98, y: 108, r: 5 }, { x: 300, y: 100, r: 5 }, { x: 102, y: 120, r: 5 }];
  const P = placeLabels(items, { h: 12, w: 40, gap: 4 });
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++)
    if (Math.abs(P[i].lx - P[j].lx) < 40) assert.ok(Math.abs(P[i].ly - P[j].ly) >= 12 - 1e-9, `${i}-${j}`);
  assert.equal(P[3].leader, false);
});

test('zone label anchors fall inside their own category', async () => {
  const { zoneAnchors } = await import('../../src/export/zonemap.js');
  const { classifyXY } = await import('../../src/core/classify.js');
  const A = zoneAnchors();
  assert.equal(A.size, 13);
  for (const [k, p] of A) assert.equal(classifyXY(p.X, p.Y), k, k);
});
