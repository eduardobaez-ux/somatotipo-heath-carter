// Raster figure encoders with print resolution metadata. No third-party code.
//   * PNG: insert/replace the pHYs chunk (pixels per metre) in a PNG produced by the browser.
//   * TIFF: baseline RGB, uncompressed, strip-based, with XResolution/YResolution in dpi.
// SPDX-License-Identifier: MIT
import { crc32 } from './zip.js';

/** Pixel size for a print width in cm at a given dpi (rounded to whole pixels). */
export const pxForCm = (cm, dpi) => Math.round(cm / 2.54 * dpi);

const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const put32 = (b, o, v) => { b[o] = v >>> 24 & 255; b[o + 1] = v >>> 16 & 255; b[o + 2] = v >>> 8 & 255; b[o + 3] = v & 255; };

/** @returns {{width:number,height:number,dpiX?:number,dpiY?:number,chunks:string[]}} */
export function readPngInfo(png) {
  if (u32(png, 0) !== 0x89504E47) throw new Error('not_png');
  const info = { width: u32(png, 16), height: u32(png, 20), chunks: [] };
  for (let p = 8; p < png.length;) {
    const len = u32(png, p), type = String.fromCharCode(...png.subarray(p + 4, p + 8));
    info.chunks.push(type);
    if (type === 'pHYs') {
      const ppx = u32(png, p + 8), ppy = u32(png, p + 12), unit = png[p + 16];
      if (unit === 1) { info.dpiX = ppx * 0.0254; info.dpiY = ppy * 0.0254; }
    }
    p += 12 + len;
  }
  return info;
}

/** Return a copy of `png` with a pHYs chunk for `dpi` (existing pHYs removed). */
export function setPngDpi(png, dpi) {
  const ppm = Math.round(dpi / 0.0254);
  const parts = [png.subarray(0, 8)];
  let inserted = false;
  for (let p = 8; p < png.length;) {
    const len = u32(png, p), type = String.fromCharCode(...png.subarray(p + 4, p + 8));
    const chunk = png.subarray(p, p + 12 + len);
    if (type !== 'pHYs') parts.push(chunk);
    if (type === 'IHDR' && !inserted) {
      const c = new Uint8Array(21);
      put32(c, 0, 9); c.set([0x70, 0x48, 0x59, 0x73], 4); put32(c, 8, ppm); put32(c, 12, ppm); c[16] = 1;
      put32(c, 17, crc32(c.subarray(4, 17)));
      parts.push(c); inserted = true;
    }
    p += 12 + len;
  }
  const out = new Uint8Array(parts.reduce((s, a) => s + a.length, 0));
  let q = 0; for (const a of parts) { out.set(a, q); q += a.length; }
  return out;
}

/**
 * Encode RGBA pixels as a baseline RGB TIFF (little-endian, uncompressed) composited on white.
 * @param {Uint8ClampedArray|Uint8Array} rgba @param {number} w @param {number} h @param {number} dpi
 */
export function encodeTiff(rgba, w, h, dpi, { software = 'somatotipo-heath-carter' } = {}) {
  const n = 13; // IFD entries (sorted by tag id)
  const sw = new TextEncoder().encode(software + '\0');
  const ifdOff = 8, ifdSize = 2 + n * 12 + 4;
  const bpsOff = ifdOff + ifdSize, xresOff = bpsOff + 6, yresOff = xresOff + 8, swOff = yresOff + 8;
  const dataOff = swOff + sw.length + (sw.length % 2);
  const dataLen = w * h * 3;
  const buf = new Uint8Array(dataOff + dataLen), dv = new DataView(buf.buffer);
  buf.set([0x49, 0x49]); dv.setUint16(2, 42, true); dv.setUint32(4, ifdOff, true);
  dv.setUint16(ifdOff, n, true);
  let e = ifdOff + 2;
  const tag = (id, type, count, value) => { dv.setUint16(e, id, true); dv.setUint16(e + 2, type, true); dv.setUint32(e + 4, count, true);
    if (type === 3 && count === 1) dv.setUint16(e + 8, value, true); else dv.setUint32(e + 8, value, true); e += 12; };
  tag(256, 4, 1, w);              // ImageWidth
  tag(257, 4, 1, h);              // ImageLength
  tag(258, 3, 3, bpsOff);         // BitsPerSample 8,8,8
  tag(259, 3, 1, 1);              // Compression: none
  tag(262, 3, 1, 2);              // Photometric: RGB
  tag(273, 4, 1, dataOff);        // StripOffsets
  tag(277, 3, 1, 3);              // SamplesPerPixel
  tag(278, 4, 1, h);              // RowsPerStrip
  tag(279, 4, 1, dataLen);        // StripByteCounts
  tag(282, 5, 1, xresOff);        // XResolution
  tag(283, 5, 1, yresOff);        // YResolution
  tag(296, 3, 1, 2);              // ResolutionUnit: inch
  tag(305, 2, sw.length, swOff);  // Software
  dv.setUint32(e, 0, true);       // next IFD
  [8, 8, 8].forEach((v, i) => dv.setUint16(bpsOff + 2 * i, v, true));
  dv.setUint32(xresOff, Math.round(dpi), true); dv.setUint32(xresOff + 4, 1, true);
  dv.setUint32(yresOff, Math.round(dpi), true); dv.setUint32(yresOff + 4, 1, true);
  buf.set(sw, swOff);
  for (let i = 0, o = dataOff; i < w * h; i++) {
    const a = rgba[4 * i + 3] / 255;
    buf[o++] = Math.round(rgba[4 * i] * a + 255 * (1 - a));
    buf[o++] = Math.round(rgba[4 * i + 1] * a + 255 * (1 - a));
    buf[o++] = Math.round(rgba[4 * i + 2] * a + 255 * (1 - a));
  }
  return buf;
}

/** Minimal TIFF reader for verification: width, height, dpi, compression, samples. */
export function readTiffInfo(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const le = b[0] === 0x49;
  const g16 = o => dv.getUint16(o, le), g32 = o => dv.getUint32(o, le);
  if (g16(2) !== 42) throw new Error('not_tiff');
  const ifd = g32(4), n = g16(ifd), t = {};
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12, id = g16(e), type = g16(e + 2), cnt = g32(e + 4);
    if (type === 3 && cnt === 1) t[id] = g16(e + 8);
    else if (type === 5) { const o = g32(e + 8); t[id] = g32(o) / g32(o + 4); }
    else t[id] = g32(e + 8);
  }
  return { width: t[256], height: t[257], compression: t[259], samples: t[277], dpiX: t[282], dpiY: t[283], unit: t[296] };
}
