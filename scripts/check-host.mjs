// Validate against an already installed host; never install packages or touch Gateway config.
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
if (!process.env.OPENCLAW_HOST_ROOT?.trim()) throw Error('Set OPENCLAW_HOST_ROOT to the matching patched and built OpenClaw source/package; see INSTALL.md');
const host = resolve(process.env.OPENCLAW_HOST_ROOT);
const version = JSON.parse(readFileSync(resolve(host, 'package.json'), 'utf8')).version;
if (version !== '2026.12.3') throw Error('Only the inspected host 2026.12.3 is validated; use the matching compatibility patch in INSTALL.md');
const config = '.tsconfig.host.generated.json';
writeFileSync(config, JSON.stringify({ extends: process.argv.includes('--build') ? './tsconfig.build.json' : './tsconfig.json', compilerOptions: { baseUrl: '.', paths: { 'openclaw/plugin-sdk/*': [resolve(host, 'dist/plugin-sdk/*.d.ts')] } } }));
try { execFileSync('./node_modules/.bin/tsc', ['-p', config, ...(process.argv.includes('--build') ? [] : ['--noEmit'])], { stdio: 'inherit' }); }
finally { unlinkSync(config); }
console.log('Installed public host contract: ' + version + ' PASS');
