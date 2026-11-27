// Import of data in the SOMATOTYPE program's output structure (35 columns: First Name … Y-Val),
// from .xlsx/.csv tables, the program's tab-delimited .txt export, or .soma documents.
// Rows may be "processed" (stored components) with or without the 10 raw measurements.
// SPDX-License-Identifier: MIT
import { SOMA_FIELDS } from './soma.js';
import { validateRecord, validateStored } from '../core/model.js';
import { somatotype, round, MEASURES } from '../core/somatotype.js';
import { classify } from '../core/classify.js';
import { toXY } from '../core/geometry.js';
import { screenBatch } from '../core/duplicates.js';

/** Column headers of the SOMATOTYPE export, in SOMA_FIELDS order. */
export const SOMA_HEADERS = ['First Name', 'Last Name', 'Test Day', 'Test Month', 'Test Year', 'Birth Day', 'Birth Month', 'Birth Year', 'Age', 'Gender',
  'Country', 'Zip-Postal Code', 'Comments', 'Sport', 'Frequency', 'Intensity', 'History', 'Duration', 'Height', 'Mass', 'Triceps SF', 'Subscapular SF',
  'Supraspinale SF', 'Calf SF', 'Flexed Arm G', 'Calf G', 'Humerus B', 'Femur B', 'Endomorphy', 'Mesomorphy', 'Ectomorphy', 'HWR', 'Region', 'X-Val', 'Y-Val'];
const nh = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const BY_HEADER = new Map(SOMA_HEADERS.map((h, i) => [nh(h), SOMA_FIELDS[i]]));
SOMA_FIELDS.forEach(k => BY_HEADER.set(nh(k), k));

/** True when a header row looks like the SOMATOTYPE structure. */
export function isSomaHeader(header) {
  const keys = new Set(header.map(h => BY_HEADER.get(nh(h))).filter(Boolean));
  return ['first_name', 'last_name', 'test_day', 'test_month', 'test_year', 'ref_endo', 'ref_meso', 'ref_ecto'].every(k => keys.has(k));
}

/** Table (header + rows) → entries keyed by SOMA_FIELDS. Unknown columns are listed. */
export function tableToSomaEntries(rows) {
  const [head = [], ...body] = rows;
  const keys = head.map(h => BY_HEADER.get(nh(h)) ?? null);
  const unknown = head.filter((h, i) => !keys[i] && String(h ?? '').trim() !== '').map(String);
  const entries = [];
  body.forEach((r, i) => {
    if (!r || r.every(v => v == null || String(v).trim() === '')) return;
    const o = { _row: i + 2 };
    keys.forEach((k, j) => { if (k) o[k] = r[j] ?? ''; });
    entries.push(o);
  });
  return { entries, unknown };
}

/** Rows already parsed by parseSoma / parseSomaExportText (keyed by SOMA_FIELDS). */
export const somaRowsToEntries = (rows, offset = 1) => rows.map((r, i) => ({ ...r, _row: r._line ?? i + offset }));

const S = v => (v == null ? '' : String(v).trim());
const num = v => { const s = S(v).replace(',', '.'); return s === '' ? NaN : Number(s); };
const pad = n => String(n).padStart(2, '0');
const isoDate = (d, m, y) => {
  const D = num(d), M = num(m), Y = num(y);
  if (![D, M, Y].every(Number.isInteger)) return '';
  const dt = new Date(Date.UTC(Y, M - 1, D));
  return dt.getUTCFullYear() === Y && dt.getUTCMonth() === M - 1 && dt.getUTCDate() === D ? `${Y}-${pad(M)}-${pad(D)}` : '';
};
const normName = s => S(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Fields that can define the group (or position): label → entry key. */
export const GROUP_SOURCES = ['sport', 'sport_part1', 'sport_part2', 'country', 'comments', 'gender', 'intensity', 'frequency', 'history', 'duration', 'zip', 'file'];
/** "Sport" often combines category and position ("FUTBOL Sub 20_Volantes"): split at the first "_". */
const sportPart = (e, i) => { const t = S(e.sport), k = t.indexOf('_'); return k < 0 ? (i === 1 ? t : '') : (i === 1 ? t.slice(0, k) : t.slice(k + 1)); };
const fieldValue = (e, src) => src === 'sport_part1' ? sportPart(e, 1) : src === 'sport_part2' ? sportPart(e, 2) : S(e[src]);

const MISSING = new Set(['sin dato', 'sin datos', 's d', 'sd', 'nd', 'n d', 'na', 'n a', 'no data', 'missing', 'desconocido', 'unknown']);
const key = s => S(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const sing = k => k.split(' ').map(w => w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w).join(' ');
function lev1(a, b) { // edit distance ≤ 1
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return d + (a.length - i) + (b.length - j) <= 1;
}
/** Same words except ONE pair at edit distance 1, both ≥ 5 letters and without digits (never merges codes such as C/L, 15/17, A/B). */
function typoPair(a, b) {
  const A = a.split(' '), B = b.split(' ');
  if (A.length !== B.length) return false;
  const diff = A.map((w, i) => [w, B[i]]).filter(([x, y]) => x !== y);
  return diff.length === 1 && diff[0].every(w => w.length >= 5 && !/\d/.test(w)) && lev1(diff[0][0], diff[0][1]);
}
/**
 * Unify label variants: case/accents/punctuation, singular/plural, one-letter typos (into the most
 * frequent variant), generic "no data" markers → empty, and a leading word shared by every value
 * (e.g. "FUTBOL "). Returns the mapping and the list of merges for display.
 */
export function labelNormalizer(values) {
  const count = new Map(); for (const v of values) { const t = S(v); if (t) count.set(t, (count.get(t) ?? 0) + 1); }
  const merges = [], map = new Map();
  const words = [...count.keys()].map(v => v.split(/\s+/)[0]);
  const prefix = count.size > 1 && words.every(w => w === words[0]) && [...count.keys()].every(v => /\s/.test(v)) ? words[0] : '';
  const clean = v => prefix ? v.slice(prefix.length).trim() : v;
  if (prefix) merges.push({ from: `${prefix} …`, to: '…', n: values.filter(Boolean).length, rule: 'common_prefix' });
  const groups = []; // clusters of variants
  const byFreq = [...count.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length || a[0].localeCompare(b[0])); // deterministic canonical choice
  for (const [v, n] of byFreq) {
    const k = sing(key(clean(v)));
    if (MISSING.has(key(clean(v)))) { map.set(v, ''); merges.push({ from: v, to: '', n, rule: 'missing_marker' }); continue; }
    const g = groups.find(x => x.k === k || typoPair(x.k, k));
    if (g) { g.members.push([v, n]); map.set(v, g.canon); if (clean(v) !== g.canon) merges.push({ from: v, to: g.canon, n, rule: g.k === k ? (key(clean(v)) === key(g.canon) ? 'case' : 'singular_plural') : 'typo' }); }
    else { const canon = clean(v); groups.push({ k, canon, members: [[v, n]] }); map.set(v, canon); }
  }
  return { map, merges: merges.filter(m => m.rule !== 'case' || m.from !== m.to), prefix };
}

/** Distinct values per candidate grouping field (to help the user choose). */
export function groupSourceSummary(entries) {
  return GROUP_SOURCES.filter(k => k !== 'file').map(k => ({ key: k, distinct: new Set(entries.map(e => fieldValue(e, k)).filter(Boolean)).size, empty: entries.filter(e => !fieldValue(e, k)).length }))
    .filter(x => x.distinct > 0 && !(x.key === 'sport_part2' && x.empty === entries.length));
}

async function hmacId(salt, name) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(salt), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(normName(name))));
  return 'A' + [...sig.slice(0, 5)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Convert SOMATOTYPE entries into validated app records.
 * @param {object[]} entries keyed by SOMA_FIELDS (+ _row)
 * @param {object} o { group='sport', position='none', idMode='name'|'pseudonym', components='recompute'|'stored', fileLabel, salt }
 * @param {object[]} existing records already in the project (duplicate screening, visit numbering)
 */
export async function convertSomaEntries(entries, o = {}, existing = []) {
  const opt = { group: 'sport', position: 'none', idMode: 'name', components: 'recompute', normalize: true, ...o };
  const norms = {};
  for (const f of ['group', 'position']) {
    const src = opt[f];
    norms[f] = opt.normalize && src !== 'file' && src !== 'none' ? labelNormalizer(entries.map(e => fieldValue(e, src))) : null;
  }
  const value = (e, f) => { const src = opt[f]; if (src === 'file') return opt.fileLabel ?? ''; if (src === 'none') return ''; const v = fieldValue(e, src); return norms[f] ? (norms[f].map.get(v) ?? v) : v; };
  const results = [];
  for (const e of entries) {
    const name = `${S(e.first_name)} ${S(e.last_name)}`.replace(/\s+/g, ' ').trim();
    const athlete_id = !name ? '' : opt.idMode === 'pseudonym' ? await hmacId(opt.salt ?? '', name) : name;
    const birth = isoDate(e.birth_day, e.birth_month, e.birth_year);
    const extra = { sex: S(e.gender), birth_date: birth, age: Number.isFinite(num(e.age)) ? num(e.age) : null, country: S(e.country), sport: S(e.sport) };
    const raw = { athlete_id, group: value(e, 'group'), position: value(e, 'position'), date: isoDate(e.test_day, e.test_month, e.test_year) || (S(e.test_year) ? `${S(e.test_year)}-${S(e.test_month)}-${S(e.test_day)}` : ''),
      visit: 1, extra, ...Object.fromEntries(MEASURES.map(m => [m.key, e[m.key]])) };
    const stored = { endo: e.ref_endo, meso: e.ref_meso, ecto: e.ref_ecto, hwr: e.ref_hwr };
    let v = opt.components === 'stored' ? validateStored(raw, stored) : validateRecord(raw);
    const hasStored = ['endo', 'meso', 'ecto'].every(k => Number.isFinite(num(stored[k])));
    if (!v.ok && opt.components === 'recompute' && hasStored && !v.errors.some(x => ['athlete_id', 'group', 'date', 'visit'].includes(x.field))) {
      // measures missing or invalid: fall back to the stored components and say so
      const w = validateStored(raw, stored);
      if (w.ok) { w.warnings.push({ field: 'measures', code: 'stored_components_fallback' }); v = w; }
    }
    // consistency checks of the stored output itself
    if (v.ok && hasStored) {
      const sc = ['endo', 'meso', 'ecto'].map(k => num(stored[k]));
      const xy = toXY(...sc), sx = num(e.ref_x), sy = num(e.ref_y);
      // tolerance = largest effect of rounding the three stored ratings to 0.1 (X: 0.1, Y = 2m − e − c: 0.2)
      if ((Number.isFinite(sx) && Math.abs(sx - xy.X) > 0.1 + 1e-6) || (Number.isFinite(sy) && Math.abs(sy - xy.Y) > 0.2 + 1e-6)) v.warnings.push({ field: 'Y', code: 'stored_xy_mismatch', value: `${S(e.ref_x)}; ${S(e.ref_y)}` });
      const cat = S(e.ref_category).toLowerCase().replace(/[\s-]+/g, '_');
      // compare with the category of the values actually used (unrounded engine values when measures exist)
      if (cat && cat !== v.record.category) v.warnings.push({ field: 'category', code: 'stored_category_mismatch', value: S(e.ref_category) });
      const h = num(e.ref_hwr), H = num(e.height_cm), M = num(e.mass_kg);
      if (Number.isFinite(h) && Number.isFinite(H) && Number.isFinite(M) && M > 0 && Math.abs(h - H / Math.cbrt(M)) > 0.011) v.warnings.push({ field: 'hwr', code: 'stored_hwr_mismatch', value: h });
    }
    if (v.ok) v.record.stored = hasStored ? { endo: num(stored.endo), meso: num(stored.meso), ecto: num(stored.ecto), hwr: num(stored.hwr) } : null;
    results.push({ raw: { ...raw, _row: e._row }, row: e._row, ...v });
  }
  // visit numbers: rank of distinct test dates per athlete (existing project records + this batch)
  const dates = new Map();
  for (const r of [...existing, ...results.filter(x => x.ok).map(x => x.record)]) { if (!dates.has(r.athlete_id)) dates.set(r.athlete_id, new Set()); dates.get(r.athlete_id).add(r.date); }
  for (const x of results) if (x.ok) x.record.visit = [...dates.get(x.record.athlete_id)].sort().indexOf(x.record.date) + 1;
  // duplicate screening (same rules as the template import)
  const ok = results.filter(x => x.ok);
  const d = screenBatch(ok.map(x => ({ ...x.record, _row: x.row })), existing);
  ok.forEach((x, i) => { x.dups = d[i]; });
  results.forEach(x => { x.dups ??= []; });
  return { results, agreement: agreementSummary(entries), options: opt, merges: { group: norms.group?.merges ?? [], position: norms.position?.merges ?? [] } };
}

/** Engine (height-corrected endomorphy) vs stored components, for rows with complete measures. */
export function agreementSummary(entries) {
  const out = { comparable: 0, all_three: 0, per: {} };
  for (const c of ['endo', 'meso', 'ecto']) out.per[c] = { agree: 0, maxAbs: 0, disc: 0, noHeightCorr: 0 };
  for (const e of entries) {
    const m = Object.fromEntries(MEASURES.map(k => [k.key, num(e[k.key])]));
    const st = { endo: num(e.ref_endo), meso: num(e.ref_meso), ecto: num(e.ref_ecto) };
    if (!Object.values(m).every(Number.isFinite) || !Object.values(st).every(Number.isFinite) || m.height_cm <= 0 || m.mass_kg <= 0) continue;
    out.comparable++;
    const s = somatotype(m), s0 = somatotype(m, { heightCorrected: false });
    let all = true;
    for (const c of ['endo', 'meso', 'ecto']) {
      const P = out.per[c], diff = Math.abs(s[c] - st[c]);
      P.maxAbs = Math.max(P.maxAbs, diff);
      if (round(s[c], 1) === st[c]) { P.agree++; continue; }
      all = false; P.disc++;
      if (c === 'endo' && round(s0.endo, 1) === st.endo) P.noHeightCorr++;
    }
    if (all) out.all_three++;
  }
  return out;
}
