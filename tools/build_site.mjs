#!/usr/bin/env node
// Builds the static demo into _site/ from an explicit ALLOW-LIST (private/, tests/ and tools/ are never copied).
// Usage: node tools/build_site.mjs [outDir]   SPDX-License-Identifier: MIT
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] ?? path.join(root, '_site'));
const ALLOW = ['index.html', 'src', 'templates', 'docs', 'LICENSE', 'README.md', 'README.en.md', 'CITATION.cff'];
const DENY = /(^|[\\/])(private|tests|tools|node_modules|\.git)([\\/]|$)|\.(soma|somaproj)$/i;
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
let n = 0;
const copy = (src, dst) => {
  const rel = path.relative(root, src);
  if (DENY.test(rel)) throw new Error(`refusing to publish ${rel}`);
  if (fs.statSync(src).isDirectory()) { fs.mkdirSync(dst, { recursive: true }); for (const f of fs.readdirSync(src)) copy(path.join(src, f), path.join(dst, f)); }
  else { fs.copyFileSync(src, dst); n++; }
};
for (const p of ALLOW) copy(path.join(root, p), path.join(out, p));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log(`static demo: ${n} files → ${out}`);
