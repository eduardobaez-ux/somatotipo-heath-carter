// Minimal ZIP reader/writer (stored or deflate) using the platform's (De)CompressionStream.
// Enough for OOXML (XLSX, DOCX). No third-party code. SPDX-License-Identifier: MIT

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}
const inflateRaw = b => pipe(b, new DecompressionStream('deflate-raw'));
const deflateRaw = b => pipe(b, new CompressionStream('deflate-raw'));

const enc = new TextEncoder(), dec = new TextDecoder();

/**
 * Read a ZIP archive. @param {Uint8Array} buf @returns {Promise<Map<string, Uint8Array>>}
 */
export async function unzip(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip_eocd_not_found');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = new Map();
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('zip_bad_central_directory');
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
    const lnl = dv.getUint16(local + 26, true), lxl = dv.getUint16(local + 28, true);
    const data = buf.subarray(local + 30 + lnl + lxl, local + 30 + lnl + lxl + csize);
    if (!name.endsWith('/')) {
      if (method === 0) out.set(name, data.slice());
      else if (method === 8) out.set(name, await inflateRaw(data));
      else throw new Error(`zip_unsupported_method_${method}`);
    }
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

/**
 * Write a ZIP archive. @param {[string, Uint8Array|string][]} files (order preserved)
 * @returns {Promise<Uint8Array>}
 */
export async function zip(files, { compress = true } = {}) {
  const parts = [], central = [];
  let offset = 0;
  const date = 0x5B7A, time = 0x0000; // fixed timestamp (2025-11-26) for reproducible output
  for (const [name, content] of files) {
    const raw = typeof content === 'string' ? enc.encode(content) : content;
    const crc = crc32(raw);
    const comp = compress ? await deflateRaw(raw) : raw;
    const method = compress ? 8 : 0;
    const nameB = enc.encode(name);
    const lh = new Uint8Array(30 + nameB.length), lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, method, true);
    lv.setUint16(10, time, true); lv.setUint16(12, date, true); lv.setUint32(14, crc, true);
    lv.setUint32(18, comp.length, true); lv.setUint32(22, raw.length, true); lv.setUint16(26, nameB.length, true);
    lh.set(nameB, 30);
    const ch = new Uint8Array(46 + nameB.length), cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true); cv.setUint16(12, time, true); cv.setUint16(14, date, true); cv.setUint32(16, crc, true);
    cv.setUint32(20, comp.length, true); cv.setUint32(24, raw.length, true); cv.setUint16(28, nameB.length, true);
    cv.setUint32(42, offset, true); ch.set(nameB, 46);
    parts.push(lh, comp); central.push(ch);
    offset += lh.length + comp.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
  let q = 0; for (const a of all) { out.set(a, q); q += a.length; }
  return out;
}

export const text = bytes => dec.decode(bytes);
