// Minimal DOCX (WordprocessingML) writer: headings, paragraphs and three-line tables.
// No third-party code. SPDX-License-Identifier: MIT
import { zip } from './zip.js';
import { escapeXml as x } from './xlsx.js';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const run = (text, { b = false, i = false, sz } = {}) =>
  `<w:r><w:rPr>${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}${sz ? `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` : ''}</w:rPr><w:t xml:space="preserve">${x(text)}</w:t></w:r>`;
const para = (text, { style, b, i, sz, align, keepNext, spacingAfter } = {}) =>
  `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${keepNext ? '<w:keepNext/>' : ''}${spacingAfter != null ? `<w:spacing w:after="${spacingAfter}"/>` : ''}${align ? `<w:jc w:val="${align}"/>` : ''}</w:pPr>${run(text, { b, i, sz })}</w:p>`;

/** Rich caption: bold label ("Table 1.") followed by the title in italics (APA-like). */
const caption = (label, title) => `<w:p><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="60"/></w:pPr>${run(label, { b: true })}${run(' ')}${run(title, { i: true })}</w:p>`;

function table(t, { fontSz = 18, numericFrom = 1 } = {}) {
  const ncol = t.head.length;
  const border = (pos, sz) => `<w:${pos} w:val="single" w:sz="${sz}" w:space="0" w:color="000000"/>`;
  const cell = (text, { top, bottom, bold, right, italic } = {}) =>
    `<w:tc><w:tcPr><w:tcBorders>${top ? border('top', top) : ''}${bottom ? border('bottom', bottom) : ''}</w:tcBorders></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="20" w:after="20"/>${right ? '<w:jc w:val="right"/>' : ''}</w:pPr>${run(String(text ?? ''), { b: bold, i: italic, sz: fontSz })}</w:p></w:tc>`;
  const rows = [];
  rows.push(`<w:tr><w:trPr><w:tblHeader/></w:trPr>${t.head.map((h, j) => cell(h, { top: 12, bottom: 6, bold: true, right: j >= numericFrom })).join('')}</w:tr>`);
  t.rows.forEach((r, i) => {
    const last = i === t.rows.length - 1;
    rows.push(`<w:tr>${Array.from({ length: ncol }, (_, j) => cell(r[j], { bottom: last ? 12 : 0, right: j >= numericFrom, bold: t.boldRows?.includes(i) })).join('')}</w:tr>`);
  });
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders><w:tblLook w:val="0000"/></w:tblPr>` +
    `<w:tblGrid>${Array.from({ length: ncol }, () => `<w:gridCol w:w="${Math.floor(9000 / ncol)}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
}

/**
 * @param {object[]} blocks {type:'heading',text,level} | {type:'para',text,italic?} |
 *   {type:'table', label, title, head, rows, note?, numericFrom?} | {type:'pagebreak'}
 * @param {{landscape?:boolean, lang?:string, font?:string}} opt
 * @returns {Promise<Uint8Array>}
 */
export async function buildDocx(blocks, { landscape = false, lang = 'es-CL', font = 'Times New Roman' } = {}) {
  const body = blocks.map(b => {
    if (b.type === 'heading') return para(b.text, { style: `Heading${b.level ?? 1}`, keepNext: true });
    if (b.type === 'para') return para(b.text, { i: b.italic, sz: b.sz });
    if (b.type === 'pagebreak') return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    if (b.type === 'table') return caption(b.label ?? '', b.title ?? '') + table(b, { numericFrom: b.numericFrom ?? 1 }) +
      (b.note ? para(b.note, { sz: 18, spacingAfter: 240 }) : para('', { spacingAfter: 120 }));
    return '';
  }).join('');
  const [pw, ph] = landscape ? [16838, 11906] : [11906, 16838];
  const sect = `<w:sectPr><w:pgSz w:w="${pw}" w:h="${ph}"${landscape ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>`;
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${W}><w:body>${body}${sect}</w:body></w:document>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles ${W}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${x(font)}" w:hAnsi="${x(font)}" w:cs="${x(font)}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="${x(lang)}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>
</w:styles>`;
  return zip([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['word/document.xml', doc],
    ['word/styles.xml', styles],
  ]);
}
