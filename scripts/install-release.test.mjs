import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { chmod, copyFile, link, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { BASE_URL, CAPABILITIES, HOST_ASSET, HOST_COMMIT, HOST_SHA256, HOST_VERSION, PATCH_SHA256, PLUGIN_ASSET, TAG, checkDownloadUrl, checkEnvironment, downloadPlugin, installRelease, parseArgs, validateRelease, verifyHost } from './install-release.mjs';
import { bootstrapCommand } from './build-release.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
async function fixture(t, cli = '// synthetic CLI: never imports OpenClaw or calls a model') {
  const root = await mkdtemp(join(tmpdir(), 'claude-installer-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const host = join(root, 'host'); const assets = join(root, 'assets');
  await mkdir(host); await mkdir(assets);
  const content = {
    'package.json': JSON.stringify({ name: 'openclaw', version: HOST_VERSION }),
    'openclaw.mjs': cli,
    'dist/build-info.json': JSON.stringify({ version: HOST_VERSION, commit: HOST_COMMIT }),
    'dist/plugin-sdk/agent-harness-runtime.js': '// synthetic ' + CAPABILITIES.join(' '),
    'dist/plugin-sdk/agent-harness-runtime.d.ts': '// synthetic declarations',
    'dist/plugin-sdk/agent-harness.d.ts': '// synthetic ' + CAPABILITIES.join(' '),
  };
  for (const [path, bytes] of Object.entries(content)) { await mkdir(dirname(join(host, path)), { recursive: true }); await writeFile(join(host, path), bytes); }
  const plugin = Buffer.from('synthetic archive bytes; no executable dependencies');
  await writeFile(join(assets, PLUGIN_ASSET), plugin);
  const release = {
    schema: 1, tag: TAG, plugin: { name: PLUGIN_ASSET, version: '0.1.4', bytes: plugin.length, sha256: digest(plugin) },
    host: { name: HOST_ASSET, sha256: HOST_SHA256, version: HOST_VERSION, commit: HOST_COMMIT, patchSha256: PATCH_SHA256, capabilities: CAPABILITIES, files: Object.entries(content).map(([path, bytes]) => [path, digest(bytes), Buffer.byteLength(bytes)]) },
  };
  const options = { hostRoot: host, assetsDir: assets };
  let calls = 0;
  const dependencies = { environment: ['darwin', 'arm64', '24.22.3'], log: () => {}, isTTY: true, confirm: async () => true, runNative: async (_root, archive) => { calls++; t.after(() => rm(dirname(archive), { recursive: true, force: true })); return { code: 0 }; } };
  return { root, host, assets, release, options, dependencies, calls: () => calls };
}

test('verified local release reaches native handoff exactly once; no host bytes change', async t => {
  const f = await fixture(t);
  const before = await readFile(join(f.host, 'openclaw.mjs'));
  const result = await installRelease(f.options, f.release, f.dependencies);
  assert.equal(result.installed, true); assert.equal(f.calls(), 1);
  assert.deepEqual(await readFile(join(f.host, 'openclaw.mjs')), before);
});

test('check-only verifies package and host but does not prompt or execute', async t => {
  const f = await fixture(t);
  const result = await installRelease({ ...f.options, checkOnly: true }, f.release, { ...f.dependencies, isTTY: false, confirm: () => assert.fail('No prompt expected') });
  assert.deepEqual(result, { checked: true }); assert.equal(f.calls(), 0);
});

test('wrong plugin hash never invokes native command', async t => {
  const f = await fixture(t); const bytes = await readFile(join(f.assets, PLUGIN_ASSET)); bytes[0] ^= 1; await writeFile(join(f.assets, PLUGIN_ASSET), bytes);
  await assert.rejects(installRelease(f.options, f.release, f.dependencies), /SHA256.*size mismatch/); assert.equal(f.calls(), 0);
});

test('wrong host version is rejected before download and no replacement occurs', async t => {
  const f = await fixture(t); const old = JSON.stringify({ name: 'openclaw', version: '2026.10.5' });
  await writeFile(join(f.host, 'package.json'), old);
  await assert.rejects(installRelease(f.options, f.release, { ...f.dependencies, download: () => assert.fail('No download') }), /Wrong host/);
  assert.equal(await readFile(join(f.host, 'package.json'), 'utf8'), old); assert.equal(f.calls(), 0);
});

test('same-version stock capability bytes are rejected, not patched in place', async t => {
  const f = await fixture(t); const path = join(f.host, 'dist/plugin-sdk/agent-harness-runtime.js');
  await writeFile(path, '// stock');
  await assert.rejects(installRelease(f.options, f.release, f.dependencies), /fingerprint mismatch/);
  assert.equal(await readFile(path, 'utf8'), '// stock'); assert.equal(f.calls(), 0);
});

test('unsupported platform, architecture and Node reject before any command', () => {
  for (const env of [['linux', 'arm64', '24.22.3'], ['win32', 'x64', '24.22.3'], ['darwin', 'x64', '24.22.3'], ['darwin', 'arm64', '22.23.1'], ['darwin', 'arm64', '24.15.0'], ['darwin', 'arm64', '25.1.0'], ['darwin', 'arm64', '26.0.0']]) assert.throws(() => checkEnvironment(...env));
  for (const version of ['24.16.0', '24.22.3', '26.1.0']) assert.doesNotThrow(() => checkEnvironment('darwin', 'arm64', version));
});

test('noninteractive and declined confirmation cannot install or replace a working host', async t => {
  const f = await fixture(t); const before = await readFile(join(f.host, 'openclaw.mjs'));
  await assert.rejects(installRelease(f.options, f.release, { ...f.dependencies, isTTY: false }), /Interactive terminal required/);
  await assert.rejects(installRelease(f.options, f.release, { ...f.dependencies, confirm: async () => false }), /Declined/);
  assert.equal(f.calls(), 0); assert.deepEqual(await readFile(join(f.host, 'openclaw.mjs')), before);
});

test('host changes during human confirmation refuse execution', async t => {
  const f = await fixture(t);
  await assert.rejects(installRelease(f.options, f.release, { ...f.dependencies, confirm: async () => { await writeFile(join(f.host, 'openclaw.mjs'), 'changed'); return true; } }), /fingerprint mismatch/);
  assert.equal(f.calls(), 0);
});

test('host symlinked file and intermediate directory are rejected', async t => {
  const f = await fixture(t); const cli = join(f.host, 'openclaw.mjs');
  await rename(cli, cli + '.saved'); await symlink(cli + '.saved', cli);
  await assert.rejects(verifyHost(f.host, f.release));
  await rm(cli); await rename(cli + '.saved', cli);
  await rename(join(f.host, 'dist'), join(f.host, 'dist-saved')); await symlink(join(f.host, 'dist-saved'), join(f.host, 'dist'));
  await assert.rejects(verifyHost(f.host, f.release), /[Ll]inked|group.world writable/);
});

test('writable host directory, missing host root and incomplete manifest reject', async t => {
  const f = await fixture(t);
  await assert.rejects(verifyHost(undefined, f.release), /explicit absolute/);
  const incomplete = structuredClone(f.release); incomplete.host.files.pop();
  assert.throws(() => validateRelease(incomplete), /inventory/);
  await chmod(f.host, 0o777); await assert.rejects(verifyHost(f.host, f.release), /group.world writable/);
});

test('native failure and unknown outcome are not retried; archive remains for readback', async t => {
  const f = await fixture(t); let calls = 0; let retained;
  await assert.rejects(installRelease(f.options, f.release, { ...f.dependencies, runNative: async (_root, archive) => { calls++; retained = archive; return { code: null, signal: 'SIGTERM' }; } }), /Inspect plugin state before any retry/);
  assert.equal(calls, 1); assert.ok(await readFile(retained));
  t.after(() => rm(dirname(retained), { recursive: true, force: true }));
});

test('real child-process seam receives only native npm-pack install and --no-enable', async t => {
  const f = await fixture(t, "import {writeFileSync} from 'node:fs'; writeFileSync(process.env.CLAUDE_FIXTURE_ARGS, JSON.stringify(process.argv.slice(2)));");
  const capture = join(f.root, 'argv.json'); const saved = process.env.CLAUDE_FIXTURE_ARGS;
  process.env.CLAUDE_FIXTURE_ARGS = capture;
  try {
    const dependencies = { ...f.dependencies }; delete dependencies.runNative;
    const result = await installRelease(f.options, f.release, dependencies);
    t.after(() => rm(dirname(result.archive), { recursive: true, force: true }));
    assert.deepEqual(JSON.parse(await readFile(capture)), ['plugins', 'install', 'npm-pack:' + result.archive, '--no-enable']);
  } finally { if (saved === undefined) delete process.env.CLAUDE_FIXTURE_ARGS; else process.env.CLAUDE_FIXTURE_ARGS = saved; }
});

test('CLI exposes no host update, noninteractive force or consent override', () => {
  for (const flag of ['--update-host', '--replace-host', '--force', '--yes', '--accept-capabilities', '--acknowledge-install-policy-warning', '--manifest', '--platform']) assert.throws(() => parseArgs([flag]), /Unknown or duplicate/);
  assert.throws(() => parseArgs(['--host-root']));
  assert.throws(() => parseArgs(['--host-root', '/a', '--host-root', '/b']));
  assert.deepEqual(parseArgs(['--host-root', '/a', '--check-only']), { hostRoot: '/a', checkOnly: true });
});

test('manifest traversal and duplicate records reject', async t => {
  const f = await fixture(t);
  for (const path of ['../openclaw.mjs', '/openclaw.mjs', 'dist/../outside', 'dist//x', 'dist/./x', 'dist/evil\\x']) {
    const release = structuredClone(f.release); release.host.files.push([path, 'a'.repeat(64), 0]); assert.throws(() => validateRelease(release), /Invalid host file/);
  }
  f.release.host.files.push(f.release.host.files[0]); assert.throws(() => validateRelease(f.release), /Invalid host file/);
});

test('release download permits fixed HTTPS GitHub/CDN and blocks latest, HTTP and foreign redirects', async () => {
  for (const url of ['http://github.com/a', BASE_URL.replace(TAG, 'latest') + '/a', 'https://evil.example/a', 'https://github.com.evil.example/a', 'https://u:p@github.com/a']) assert.throws(() => checkDownloadUrl(url));
  assert.doesNotThrow(() => checkDownloadUrl(BASE_URL + '/' + PLUGIN_ASSET));
  let calls = 0;
  await assert.rejects(downloadPlugin(BASE_URL + '/' + PLUGIN_ASSET, async () => { calls++; return new Response(null, { status: 302, headers: { location: 'https://evil.example/plugin' } }); }), /untrusted/);
  assert.equal(calls, 1);
  const data = await downloadPlugin(BASE_URL + '/' + PLUGIN_ASSET, async url => url.startsWith(BASE_URL) ? new Response(null, { status: 302, headers: { location: 'https://release-assets.githubusercontent.com/example' } }) : new Response('fixture'));
  assert.equal(data.toString(), 'fixture');
});

test('download error, redirect loop and oversized payload fail without retry', async () => {
  let calls = 0;
  await assert.rejects(downloadPlugin(BASE_URL + '/' + PLUGIN_ASSET, async () => { calls++; return new Response('rate limited', { status: 429 }); }), /HTTP 429/);
  assert.equal(calls, 1);
  await assert.rejects(downloadPlugin(BASE_URL + '/' + PLUGIN_ASSET, async () => new Response(null, { status: 302, headers: { location: BASE_URL + '/again' } })), /Too many/);
  await assert.rejects(downloadPlugin(BASE_URL + '/' + PLUGIN_ASSET, async () => new Response('x', { headers: { 'content-length': String(21 * 1024 * 1024) } })), /size limit/);
});

test('published one-liner verifies hash before executing downloaded bytes (offline fake curl)', async t => {
  const f = await fixture(t); const bin = join(f.root, 'bin'); await mkdir(bin);
  const download = join(f.root, 'download'); const marker = join(f.root, 'executed'); const bytes = 'offline fixture';
  await writeFile(download, bytes);
  await writeFile(join(bin, 'curl'), '#!/bin/sh\nwhile [ "$#" -gt 0 ]; do if [ "$1" = "-o" ]; then cp "$FIXTURE_DOWNLOAD" "$2"; exit; fi; shift; done\nexit 9\n', { mode: 0o755 });
  await writeFile(join(bin, 'node'), '#!/bin/sh\nprintf executed > "$FIXTURE_MARKER"\n', { mode: 0o755 });
  const env = { ...process.env, PATH: bin + ':' + process.env.PATH, FIXTURE_DOWNLOAD: download, FIXTURE_MARKER: marker };
  const wrong = spawnSync('/bin/sh', ['-c', bootstrapCommand('0'.repeat(64))], { env, encoding: 'utf8', timeout: 10000 });
  assert.notEqual(wrong.status, 0); await assert.rejects(readFile(marker));
  const correct = spawnSync('/bin/sh', ['-c', bootstrapCommand(digest(bytes))], { env, encoding: 'utf8', timeout: 10000 });
  assert.equal(correct.status, 0, correct.stderr); assert.equal(await readFile(marker, 'utf8'), 'executed');
  assert.match(bootstrapCommand(digest(bytes)), /releases\/download\/v0\.1\.4-openclaw-2026\.12\.3/);
});


test('additional unverified runtime or root JS cannot piggyback on the pinned host', async t => {
  const f = await fixture(t);
  for (const relative of ['dist/unreviewed.mjs', 'unreviewed.js']) {
    const path = join(f.host, relative);
    await writeFile(path, '// unverified extra');
    await assert.rejects(installRelease(f.options, f.release, f.dependencies), /inventory mismatch/);
    assert.equal(f.calls(), 0);
    await rm(path);
  }
});

test("forwarding selectors cannot redirect the verified host", async t => {
  const f = await fixture(t);
  for (const relative of [".openclaw-launcher", ".git/openclaw-launcher"]) {
    const selector = join(f.host, relative);
    await mkdir(dirname(selector), { recursive: true });
    await writeFile(selector, join(f.root, "unverified-launcher.mjs"));
    await assert.rejects(installRelease(f.options, f.release, f.dependencies), /forwarding|launcher marker/i);
    assert.equal(f.calls(), 0);
    await rm(selector);
  }
});

test("unsafe replaceable ancestors and multiply-linked core files refuse execution", async t => {
  const f = await fixture(t);
  await chmod(f.root, 0o777);
  await assert.rejects(installRelease(f.options, f.release, f.dependencies), /ancestor|custody/i);
  await chmod(f.root, 0o700);
  await link(join(f.host, "openclaw.mjs"), join(f.root, "entry-hardlink"));
  await assert.rejects(installRelease(f.options, f.release, f.dependencies), /regular file|hard.link/i);
  assert.equal(f.calls(), 0);
});

test("forwarding selector inserted during confirmation is rejected", async t => {
  const f = await fixture(t);
  await assert.rejects(installRelease(f.options, f.release, { ...f.dependencies, confirm: async () => {
    await writeFile(join(f.host, ".openclaw-launcher"), join(f.root, "other.mjs")); return true;
  } }), /forwarding|launcher marker/i);
  assert.equal(f.calls(), 0);
});

test("unsafe temporary staging ancestor is refused without native execution", async t => {
  const f = await fixture(t); const parent = join(f.root, "unsafe-tmp");
  await mkdir(parent, { mode: 0o777 }); await chmod(parent, 0o777);
  const saved = process.env.TMPDIR; process.env.TMPDIR = parent;
  try { await assert.rejects(installRelease(f.options, f.release, f.dependencies), /ancestor|custody/i); }
  finally { if (saved === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = saved; }
  assert.equal(f.calls(), 0);
});

test('real CLI main executes through a symlinked temporary directory', async t => {
  const f = await fixture(t);
  await copyFile(new URL('./install-release.mjs', import.meta.url), join(f.root, 'install.mjs'));
  await symlink(f.root, join(f.root, 'alias'), 'dir');
  const result = spawnSync(process.execPath, [join(f.root, 'alias/install.mjs'), '--help'], {
    encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Usage: node install\.mjs/);
});
