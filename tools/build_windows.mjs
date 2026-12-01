#!/usr/bin/env node
// Builds the Windows installer (Somatotipo-Heath-Carter-Setup-<version>.exe).
// 1. Bundles the ES modules of src/ into one classic script, so the app runs from file://
//    (no local server and no Python on the user's computer).
// 2. Copies an allow-list of files (private/, tests/ and tools/ are never copied) to dist/windows/app.
// 3. Compiles tools/windows/somatotipo.nsi with makensis (NSIS 3; set MAKENSIS to override the path).
// Usage: node tools/build_windows.mjs [--no-installer]   SPDX-License-Identifier: MIT
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const dist = path.join(root, 'dist', 'windows');
const app = path.join(dist, 'app');
const entry = path.join(root, 'src', 'ui', 'app.js');

// ---------- 1. bundle ----------
const IMPORT_RE = /^\s*import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]\s*;?/gm;
const EXPORT_RE = /^(\s*)export\s+(async\s+function\s*\*?|function\s*\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm;
const mods = new Map(); // abs path -> { id, deps, code, exports }
const order = [];
const load = (file, stack = []) => {
  if (mods.has(file)) { if (!order.includes(file)) throw new Error(`import cycle: ${[...stack, file].join(' -> ')}`); return; }
  const src = fs.readFileSync(file, 'utf8');
  if (/^\s*export\s+(default|\*|\{)/m.test(src) || /(^|[=(,;\s])import\((?!\s*[^'"`\s])|import\.meta/m.test(src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))) throw new Error(`unsupported module syntax in ${file}`);
  const m = { id: `__m${mods.size}`, deps: [] };
  mods.set(file, m);
  const imports = [];
  let code = src.replace(IMPORT_RE, (_, names, spec) => {
    const dep = path.resolve(path.dirname(file), spec);
    imports.push({ names, dep });
    return '';
  });
  for (const { dep } of imports) load(dep, [...stack, file]);
  const exports = [];
  code = code.replace(EXPORT_RE, (_, ws, kind, name) => { exports.push(name); return `${ws}${kind} ${name}`; });
  if (/^\s*export\b/m.test(code)) throw new Error(`unhandled export in ${file}`);
  const head = imports.map(({ names, dep }) => {
    const list = names.split(',').map(s => s.trim()).filter(Boolean).map(s => s.replace(/\s+as\s+/, ': ')).join(', ');
    return `const { ${list} } = ${mods.get(dep).id};`;
  }).join('\n');
  m.code = `// ---- ${path.relative(root, file).replaceAll('\\', '/')}\nconst ${m.id} = (() => {\n${head}\n${code}\nreturn { ${exports.join(', ')} };\n})();\n`;
  order.push(file);
};
load(entry);
const bundle = `/* Somatotipo Heath–Carter ${pkg.version} — bundled for offline use (file://). SPDX-License-Identifier: MIT */\n(() => {\n'use strict';\n${order.map(f => mods.get(f).code).join('\n')}\n})();\n`;

// ---------- 2. app folder ----------
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(app, 'src', 'ui'), { recursive: true });
fs.writeFileSync(path.join(app, 'app.bundle.js'), bundle);
fs.copyFileSync(path.join(root, 'src', 'ui', 'styles.css'), path.join(app, 'src', 'ui', 'styles.css'));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const tag = '<script type="module" src="src/ui/app.js"></script>';
if (!html.includes(tag)) throw new Error('index.html: module script tag not found');
fs.writeFileSync(path.join(app, 'index.html'), html.replace(tag, '<script defer src="app.bundle.js"></script>'));
const DENY = /(^|[\\/])(private|tests|tools|node_modules|\.git)([\\/]|$)|\.(soma|somaproj)$/i;
const copy = (rel) => {
  if (DENY.test(rel)) throw new Error(`refusing to package ${rel}`);
  const src = path.join(root, rel), dst = path.join(app, rel);
  if (fs.statSync(src).isDirectory()) { fs.mkdirSync(dst, { recursive: true }); for (const f of fs.readdirSync(src)) copy(path.join(rel, f)); }
  else fs.copyFileSync(src, dst);
};
for (const p of ['templates', 'docs', 'examples', 'assets', 'LICENSE', 'README.md', 'README.en.md', 'CITATION.cff']) copy(p);
console.log(`bundle: ${order.length} modules, ${(bundle.length / 1024).toFixed(0)} KB → ${path.relative(root, app)}`);

// ---------- 3. installer ----------
if (process.argv.includes('--no-installer')) process.exit(0);
const nsi = path.join(root, 'tools', 'windows', 'somatotipo.nsi');
const out = path.join(dist, `Somatotipo-Heath-Carter-Setup-${pkg.version}.exe`);
execFileSync(process.env.MAKENSIS || 'makensis', ['-V2', `-DVERSION=${pkg.version}`, `-DAPPDIR=${app}`, `-DOUTFILE=${out}`, `-DICON=${path.join(root, 'assets', 'icono.ico')}`, nsi], { stdio: 'inherit' });
console.log(`installer: ${path.relative(root, out)} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB)`);
