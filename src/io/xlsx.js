// Minimal XLSX (Office Open XML spreadsheet) reader and writer. No third-party code.
// Reader: all worksheets → arrays of cell values (numbers, strings, booleans, ISO dates for date-formatted cells).
// Writer: inline strings, numbers, bold header row, column widths, frozen header.
// SPDX-License-Identifier: MIT
import { unzip, zip, text } from './zip.js';

const XML_ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const unescapeXml = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (XML_ENT[e] ?? m));
export const escapeXml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

const attr = (tag, name) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m ? unescapeXml(m[1]) : null; };
/** Concatenate all <t> texts inside a fragment (handles rich text runs). */
const allT = frag => [...frag.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m => unescapeXml(m[1])).join('');
const colIndex = ref => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

const BUILTIN_DATE_FMTS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
const isDateCode = code => /(^|[^"\\])[dmyhs]/i.test(code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, ''));

export function serialToISO(v, date1904 = false) {
  const ms = Math.round((v + (date1904 ? 1462 : 0)) * 86400000) + Date.UTC(1899, 11, 30);
  const d = new Date(ms);
  return d.toISOString().slice(0, 10);
}

/**
 * @param {Uint8Array} bytes
 * @returns {Promise<{sheets:{name:string, rows:any[][]}[]}>}
 */
export async function readXlsx(bytes) {
  const files = await unzip(bytes);
  const get = p => { const f = files.get(p); return f ? text(f) : null; };
  const wb = get('xl/workbook.xml');
  if (!wb) throw new Error('xlsx_workbook_not_found');
  const date1904 = /date1904="(1|true)"/.test(wb);
  const rels = get('xl/_rels/workbook.xml.rels') ?? '';
  const relMap = Object.fromEntries([...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => [attr(m[0], 'Id'), attr(m[0], 'Target')]));
  const shared = [];
  const sst = get('xl/sharedStrings.xml');
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(allT(m[1]));
  // styles → which xf indexes are dates
  const dateXf = new Set();
  const st = get('xl/styles.xml');
  if (st) {
    const custom = Object.fromEntries([...st.matchAll(/<numFmt\b[^>]*>/g)].map(m => [+attr(m[0], 'numFmtId'), attr(m[0], 'formatCode') ?? '']));
    const xfs = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(st);
    if (xfs) [...xfs[1].matchAll(/<xf\b[^>]*\/?>/g)].forEach((m, i) => {
      const id = +(attr(m[0], 'numFmtId') ?? 0);
      if (BUILTIN_DATE_FMTS.has(id) || (custom[id] && isDateCode(custom[id]))) dateXf.add(i);
    });
  }
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = attr(m[0], 'name'), rid = attr(m[0], 'r:id');
    let target = relMap[rid] ?? '';
    target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
    const xml = get(target);
    if (!xml) continue;
    const rows = [];
    for (const r of xml.matchAll(/<row\b([^>]*?)(?<!\/)>([\s\S]*?)<\/row>|<row\b([^>]*?)\/>/g)) {
      const rAttr = r[1] ?? r[3];
      const ri = +(attr(`<x${rAttr}>`, 'r') ?? rows.length + 1) - 1;
      const row = [];
      for (const c of (r[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const tag = `<c${c[1]}>`, body = c[2] ?? '';
        const ref = attr(tag, 'r'), t = attr(tag, 't') ?? 'n', s = +(attr(tag, 's') ?? 0);
        const ci = ref ? colIndex(ref) : row.length;
        const vm = /<v>([\s\S]*?)<\/v>/.exec(body);
        const v = vm ? unescapeXml(vm[1]) : null;
        let val = null;
        if (t === 's') val = v != null ? shared[+v] : null;
        else if (t === 'inlineStr') val = allT(body);
        else if (t === 'str') val = v;
        else if (t === 'b') val = v === '1';
        else if (t === 'e') val = null;
        else if (v != null) { const num = Number(v); val = dateXf.has(s) ? serialToISO(num, date1904) : num; }
        row[ci] = val;
      }
      rows[ri] = row;
    }
    sheets.push({ name, rows: Array.from(rows, r => Array.from(r ?? [], x => x ?? null)) });
  }
  return { sheets };
}

/** Named cell styles for {v, s} cells: three-line tables. */
export const STYLE_IDS = { bold: 1, head: 2, last: 3, title: 4, note: 5, lastBold: 6, date: 7, wrap: 8 };

const colName = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

/**
 * @param {{name:string, rows:any[][], boldHeader?:boolean, widths?:number[], freeze?:boolean, hidden?:boolean,
 *   colStyles?:Object<number,string>, validations?:{sqref:string, list:string, prompt?:string, title?:string}[]}[]} sheets
 *   colStyles: default style of whole columns (e.g. 'date' so typed dates are stored and read as dates);
 *   validations: drop-down lists (formula, e.g. Listas!$A$2:$A$9), shown as a warning so pasted values still enter
 * @returns {Promise<Uint8Array>}
 */
export async function writeXlsx(sheets) {
  const sheetXml = sh => {
    const ncols = Math.max(sh.widths?.length ?? 0, ...Object.keys(sh.colStyles ?? {}).map(k => +k + 1));
    const cols = ncols ? `<cols>${Array.from({ length: ncols }, (_, i) => { const w = sh.widths?.[i] ?? 12, st = sh.colStyles?.[i]; return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${st ? ` style="${STYLE_IDS[st]}"` : ''}/>`; }).join('')}</cols>` : '';
    const dv = sh.validations?.length ? `<dataValidations count="${sh.validations.length}">${sh.validations.map(v => `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorStyle="warning" sqref="${v.sqref}"${v.title ? ` promptTitle="${escapeXml(v.title.slice(0, 32))}"` : ''}${v.prompt ? ` prompt="${escapeXml(v.prompt.slice(0, 255))}"` : ''}><formula1>${escapeXml(v.list)}</formula1></dataValidation>`).join('')}</dataValidations>` : '';
    const pane = sh.freeze !== false && sh.boldHeader !== false
      ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
    const rows = sh.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((cell, ci) => {
      let v = cell, sid = ri === 0 && sh.boldHeader !== false ? 1 : 0;
      if (cell && typeof cell === 'object' && 'v' in cell) { v = cell.v; sid = STYLE_IDS[cell.s] ?? 0; if (v == null || v === '') v = sid ? '' : null; }
      if (v == null || (v === '' && !sid)) return '';
      const ref = colName(ci) + (ri + 1), s = sid ? ` s="${sid}"` : '';
      if (v === '') return `<c r="${ref}"${s}/>`;
      if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
      if (typeof v === 'boolean') return `<c r="${ref}"${s} t="b"><v>${v ? 1 : 0}</v></c>`;
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}${cols}<sheetData>${rows}</sheetData>${dv}</worksheet>`;
  };
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name.slice(0, 31))}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><i/><sz val="10"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="4"><border/><border><top style="medium"/><bottom style="thin"/></border><border><bottom style="medium"/></border><border><top style="medium"/><bottom style="medium"/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="9"><xf fontId="0"/><xf fontId="1" applyFont="1"/><xf fontId="1" borderId="1" applyFont="1" applyBorder="1"/><xf fontId="0" borderId="2" applyBorder="1"/><xf fontId="1" applyFont="1"/><xf fontId="2" applyFont="1" applyAlignment="1"><alignment wrapText="0"/></xf><xf fontId="1" borderId="2" applyFont="1" applyBorder="1"/><xf fontId="0" numFmtId="14" applyNumberFormat="1"/><xf fontId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ];
  return zip(files);
}
