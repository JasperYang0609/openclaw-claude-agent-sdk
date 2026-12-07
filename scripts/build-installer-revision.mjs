#!/usr/bin/env node
// One fixed installer-only revision; never rebuild or install Host/plugin.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOST_ASSET, HOST_SHA256, PLUGIN_ASSET, validateRelease } from './install-release.mjs';
import { sha256File, snapshotHostArchive } from './build-release.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const BASE_RELEASE_SHA256 = '0fc6c00c82c5b9742932f344f9eb3bd6dc8d46fba3483df507e4c1f71d7ac421';
export const PLUGIN_SHA256 = '5dc74700fd5358c505170a65e80d198182576a696244b4e7e3dd3a1ad325045b';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const EOL = String.fromCharCode(10);
const marker = 'const EMBEDDED_RELEASE = null; // @release-manifest@';

export function bindNativeRepresentation(base, prepared, sourceCommit) {
  validateRelease(base);
  assert.equal(base.host.nativePrepared, undefined, 'Cannot revise an already revised manifest.');
  assert.match(sourceCommit, /^[a-f0-9]{40}$/);
  const release = structuredClone(base);
  release.installer = { revision: 'native-prepared-1', sourceCommit, baseReleaseSha256: BASE_RELEASE_SHA256 };
  release.host.nativePrepared = structuredClone(prepared);
  return validateRelease(release);
}

export function renderInstallerRevision(release, template) {
  validateRelease(release);
  assert.equal(template.split(marker).length, 2, 'Release embedding marker must be unique.');
  return template.replace(marker, 'const EMBEDDED_RELEASE = ' + JSON.stringify(release) + ';');
}

export async function buildInstallerRevision({ releaseDir, out }) {
  assert.equal(process.versions.node, '24.22.3');
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  assert.equal(git(['status', '--porcelain']), '', 'Commit/review source first.');
  const commit = git(['rev-parse', 'HEAD']);
  const stage = mkdtempSync(join(root, 'node_modules/.installer-revision-'));
  try {
    // Capture and hash the same bytes before parsing, copying or publishing.
    const baseBytes = readFileSync(join(releaseDir, 'release.json'));
    assert.equal(digest(baseBytes), BASE_RELEASE_SHA256, 'Wrong fixed base manifest.');
    const base = validateRelease(JSON.parse(baseBytes));
    assert.equal(base.plugin.sha256, PLUGIN_SHA256);
    const host = await snapshotHostArchive(join(releaseDir, HOST_ASSET), stage, HOST_SHA256);
    const plugin = readFileSync(join(releaseDir, PLUGIN_ASSET));
    assert.equal(plugin.length, base.plugin.bytes);
    assert.equal(digest(plugin), PLUGIN_SHA256, 'Wrong fixed plugin archive.');
    const prepared = JSON.parse(readFileSync(join(root, 'scripts/native-prepared-0.1.4.json')));
    const release = bindNativeRepresentation(base, prepared, commit);
    const installer = renderInstallerRevision(release, readFileSync(join(root, 'scripts/install-release.mjs'), 'utf8'));
    assert.equal(git(['rev-parse', 'HEAD']), commit);
    assert.equal(git(['status', '--porcelain']), '');
    // Refuse an existing output. Never alter fixed original artifacts.
    mkdirSync(out, { mode: 0o700 });
    const save = (name, bytes) => writeFileSync(join(out, name), bytes, { flag: 'wx', mode: 0o644 });
    save('install.mjs', installer);
    save('release.json', JSON.stringify(release, null, 2) + EOL);
    save(PLUGIN_ASSET, plugin);
    copyFileSync(host, join(out, HOST_ASSET), constants.COPYFILE_EXCL);
    save('INSTALL-LOCAL.txt', ['Installer-only native-prepared-1 revision; unpublished local assets.', 'Verify SHA256SUMS before use. Host/plugin archives are unchanged.', 'node install.mjs --host-root /absolute/installed/openclaw --assets-dir /absolute/this-directory --check-only', 'Native replacement consent and live acceptance remain separate; no force or policy override is added.', ''].join(EOL));
    execFileSync(process.execPath, ['--check', join(out, 'install.mjs')], { encoding: 'utf8' });
    const names = ['install.mjs', 'release.json', PLUGIN_ASSET, HOST_ASSET, 'INSTALL-LOCAL.txt'];
    const sums = [];
    for (const name of names) sums.push(await sha256File(join(out, name)) + '  ' + name);
    assert.equal(git(['status', '--porcelain']), '');
    assert.equal(git(['rev-parse', 'HEAD']), commit);
    save('SHA256SUMS', sums.join(EOL) + EOL);
    return { revision: release.installer.revision, sourceCommit: commit, pluginSha256: PLUGIN_SHA256, hostSha256: HOST_SHA256, installerSha256: digest(installer), files: names.length + 1 };
  } finally { rmSync(stage, { recursive: true, force: true }); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const argv = process.argv.slice(2);
    assert.equal(argv.length, 4, 'Use --release-dir <fixed-original-release> --out <new-directory>');
    assert.equal(argv[0], '--release-dir'); assert.equal(argv[2], '--out');
    console.log(JSON.stringify(await buildInstallerRevision({ releaseDir: resolve(argv[1]), out: resolve(argv[3]) }), null, 2));
  } catch (error) { console.error('Installer revision refused: ' + error.message); process.exitCode = 1; }
}
