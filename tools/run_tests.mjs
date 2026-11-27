// Runs every tests/unit/*.test.js with node:test. Lists the files itself so it works on Node 20
// (whose --test does not expand glob patterns) and on Windows shells. SPDX-License-Identifier: MIT
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'unit');
const files = readdirSync(dir).filter(f => f.endsWith('.test.js')).sort().map(f => join(dir, f));
const r = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(r.status ?? 1);
