import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { isAllowedPackageFile } from './package-files.mjs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

test('npm automatically included documentation passes the real archive policy', () => {
  const result = spawnSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], {
    cwd: root, encoding: 'utf8', timeout: 30_000,
  });
  assert.equal(result.status, 0, result.stderr);
  const [archive] = JSON.parse(result.stdout);
  assert.ok(archive.files.some(file => file.path === 'README.zh-TW.md'));
  for (const file of archive.files) assert.ok(isAllowedPackageFile(file.path), file.path);
  for (const privateFile of ['.env', 'records/private.md', 'node_modules/sdk/index.js']) {
    assert.equal(isAllowedPackageFile(privateFile), false, privateFile);
  }
});

test('public metadata has one host version and preserves pinned runtime dependencies', () => {
  assert.equal(pkg.version, '0.1.2');
  assert.equal(JSON.parse(readFileSync(resolve(root, 'openclaw.plugin.json'), 'utf8')).version, pkg.version);
  assert.equal(pkg.private, true, 'GitHub export must not authorize an npm publication');
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.devDependencies.openclaw, '2026.12.3');
  assert.equal(pkg.peerDependencies.openclaw, '2026.12.3');
  assert.equal(pkg.openclaw.install.minHostVersion, '>=2026.12.3');
  assert.equal(pkg.openclaw.compat.pluginApi, '2026.12.3');
  assert.equal(pkg.openclaw.build.openclawVersion, '2026.12.3');
  assert.equal(pkg.dependencies['@anthropic-ai/claude-agent-sdk'], '0.3.328');
  assert.equal(pkg.dependencies['@modelcontextprotocol/sdk'], '1.29.0');
  assert.equal(pkg.repository.url, 'git+https://github.com/JasperYang0609/openclaw-claude-agent-sdk.git');
  assert.match(pkg.engines.node, /24\.16\.0/);
});

test('host build refuses an unspecified host rather than reading a global installation', () => {
  const env = { ...process.env };
  delete env.OPENCLAW_HOST_ROOT;
  const result = spawnSync(process.execPath, ['scripts/check-host.mjs'], {
    cwd: root, env, encoding: 'utf8', timeout: 15_000,
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Set OPENCLAW_HOST_ROOT/);
});

test('host build rejects a different release before compiling', () => {
  const host = mkdtempSync(resolve(tmpdir(), 'claude-wrong-host-'));
  try {
    writeFileSync(resolve(host, 'package.json'), JSON.stringify({ version: '2026.10.5' }));
    const result = spawnSync(process.execPath, ['scripts/check-host.mjs'], {
      cwd: root, env: { ...process.env, OPENCLAW_HOST_ROOT: host },
      encoding: 'utf8', timeout: 15_000,
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Only the inspected host 2026\.12\.3 is validated/);
    assert.doesNotMatch(result.stderr, /TS[0-9]+:/);
  } finally { rmSync(host, { recursive: true, force: true }); }
});
