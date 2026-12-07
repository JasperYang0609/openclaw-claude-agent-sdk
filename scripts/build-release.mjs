#!/usr/bin/env node
// Offline artifact assembly only. No upload, host install, config, login or service action.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { constants, createReadStream, copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAllowedPackageFile } from './package-files.mjs';
import { BASE_URL, CAPABILITIES, HOST_ASSET, HOST_COMMIT, HOST_SHA256, HOST_VERSION, PATCH_SHA256, PLUGIN_ASSET, TAG, validateRelease } from './install-release.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const marker = 'const EMBEDDED_RELEASE = null; // @release-manifest@';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const shellQuote = value => "'" + value.replaceAll("'", "'\\''") + "'";

export function bootstrapCommand(hash) {
  assert.match(hash, /^[a-f0-9]{64}$/);
  const script = 'set -eu; d=$(mktemp -d); trap ' + shellQuote('rm -rf "$d"') + ' 0; ' +
    'curl --fail --silent --show-error --location --proto "=https" --proto-redir "=https" --max-time 120 --max-filesize 8388608 ' + BASE_URL + '/install.mjs -o "$d/install.mjs"; ' +
    'printf "%s  %s\\n" ' + hash + ' "$d/install.mjs" | shasum -a 256 -c -; ' +
    'node "$d/install.mjs" --setup "$@"';
  return 'sh -c ' + shellQuote(script) + ' sh';
}

export async function sha256File(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

// Only compiler output from this invocation may enter the archive. Never move,
// clean or copy the caller's existing dist/ (it can contain ignored private data).
export function packFreshPlugin({ sourceRoot, workspace, out, env = process.env }, compile) {
  const stage = join(workspace, 'package');
  mkdirSync(stage, { mode: 0o700 });
  for (const name of readdirSync(sourceRoot)) {
    if (!isAllowedPackageFile(name)) continue;
    assert.ok(lstatSync(join(sourceRoot, name)).isFile(), 'Package metadata must be a regular file: ' + name);
    copyFileSync(join(sourceRoot, name), join(stage, name), constants.COPYFILE_EXCL);
  }
  compile(join(stage, 'dist'));
  const [packed] = JSON.parse(execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', out], {
    cwd: stage, env, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  }));
  assert.ok(packed.files.some(file => file.path === 'dist/index.js'));
  for (const file of packed.files) assert.ok(isAllowedPackageFile(file.path), 'Disallowed package file: ' + file.path);
  return packed;
}

export async function snapshotHostArchive(source, workspace, expectedSha256) {
  assert.match(expectedSha256, /^[a-f0-9]{64}$/);
  const snapshot = join(workspace, 'host.tgz');
  copyFileSync(source, snapshot, constants.COPYFILE_EXCL);
  assert.equal(await sha256File(snapshot), expectedSha256, 'Wrong host artifact; no extraction or execution permitted.');
  return snapshot;
}

function args(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = { '--host-archive': 'hostArchive', '--host-root': 'hostRoot', '--out': 'out' }[argv[i]];
    assert.ok(key && !result[key] && argv[i + 1] && !argv[i + 1].startsWith('--'), 'Usage: node scripts/build-release.mjs --host-archive <exact.tgz> --host-root <built-host> --out <new-directory>');
    result[key] = resolve(argv[i + 1]);
  }
  assert.ok(result.hostArchive && result.hostRoot && result.out, 'All three explicit paths are required.');
  return result;
}

export async function buildRelease(options) {
  assert.equal(process.versions.node, '24.22.3', 'Use the validated release builder Node 24.22.3.');
  const run = (command, argv, extra = {}) => execFileSync(command, argv, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...extra });
  const git = argv => run('git', argv).trim();
  assert.equal(git(['status', '--porcelain']), '', 'Commit/review source before building release assets.');
  const sourceCommit = git(['rev-parse', 'HEAD']);
  assert.match(sourceCommit, /^[a-f0-9]{40}$/);
  const pkg = JSON.parse(readFileSync(join(root, 'package.json')));
  assert.equal(pkg.version, '0.1.5');
  assert.equal(pkg.private, true);
  assert.equal(pkg.peerDependencies.openclaw, HOST_VERSION);
  assert.equal(pkg.dependencies['@anthropic-ai/claude-agent-sdk'], '0.3.328');
  assert.equal(pkg.dependencies['@modelcontextprotocol/sdk'], '1.29.0');
  // node_modules is already required for the compiler and ignored by source checks.
  // mkdtemp creates an owner-only directory; no caller-owned output is removed.
  const workspace = mkdtempSync(join(root, 'node_modules/.release-'));
  try {
    const hostSnapshot = await snapshotHostArchive(options.hostArchive, workspace, HOST_SHA256);
    const files = JSON.parse(run('python3', ['scripts/release-host-manifest.py', hostSnapshot]));
    assert.equal(await sha256File(hostSnapshot), HOST_SHA256, 'Host snapshot changed while reading its manifest.');
    // Build uses genuine public declarations in the explicitly selected, matching host.
    // A source checkout package.json can differ from its packed metadata, so compare
    // only the release's dist declarations used by the compiler here, not live state.
    for (const [path, hash] of files.filter(([path]) => path.startsWith('dist/') && path.endsWith('.d.ts'))) {
      assert.equal(digest(readFileSync(join(options.hostRoot, path))), hash, 'Host declaration drift: ' + path);
    }
    const env = { ...process.env, PATH: dirname(process.execPath) + ':' + process.env.PATH, OPENCLAW_HOST_ROOT: options.hostRoot };
    assert.equal(run('corepack', ['pnpm','--version'], { env }).trim(), '11.24.0');
    assert.equal(JSON.parse(readFileSync(join(options.hostRoot, 'package.json'))).version, HOST_VERSION, 'Wrong compiler host version.');
    const packed = packFreshPlugin({ sourceRoot: root, workspace, out: workspace, env }, outDir => {
      // Compile tracked source in the same package-relative layout, preserving
      // deterministic source-map paths without copying any existing dist output.
      const stageRoot = dirname(outDir);
      const sources = git(['ls-files', '--', '*.ts']).split('\n').filter(path =>
        (['index.ts', 'provider-discovery.ts', 'provider-policy-api.ts'].includes(path) || path.startsWith('src/')) &&
        !path.endsWith('.test.ts') && path !== 'src/test-host-context.ts');
      const stagedSources = sources.map(path => {
        const target = join(stageRoot, path);
        assert.ok(lstatSync(join(root, path)).isFile(), 'Tracked source must be a regular file: ' + path);
        mkdirSync(dirname(target), { recursive: true });
        copyFileSync(join(root, path), target, constants.COPYFILE_EXCL);
        return target;
      });
      const config = join(workspace, 'tsconfig.json');
      writeFileSync(config, JSON.stringify({
        extends: join(root, 'tsconfig.build.json'), files: stagedSources, include: [], exclude: [],
        compilerOptions: { rootDir: stageRoot, baseUrl: root, paths: { 'openclaw/plugin-sdk/*': [join(options.hostRoot, 'dist/plugin-sdk/*.d.ts')] }, outDir },
      }), { flag: 'wx', mode: 0o600 });
      run(join(root, 'node_modules/.bin/tsc'), ['-p', config], { env, stdio: 'inherit' });
    });
    assert.equal(packed.filename, PLUGIN_ASSET);
    const pluginBytes = readFileSync(join(workspace, PLUGIN_ASSET));
    const release = validateRelease({
      schema: 1, tag: TAG,
      source: { repository: 'JasperYang0609/openclaw-claude-agent-sdk', commit: sourceCommit },
      plugin: { name: PLUGIN_ASSET, version: pkg.version, bytes: pluginBytes.length, sha256: digest(pluginBytes) },
      host: { name: HOST_ASSET, version: HOST_VERSION, commit: HOST_COMMIT, upstream: 'c690870c055d6fa0c7b421b5e95ed207b2f79704', sha256: HOST_SHA256, patchSha256: PATCH_SHA256, capabilities: CAPABILITIES, files, nativePrepared: JSON.parse(readFileSync(join(root, 'scripts/native-prepared-0.1.5.json'))) },
    });
    const template = readFileSync(join(root, 'scripts/install-release.mjs'), 'utf8');
    assert.equal(template.split(marker).length, 2, 'Release embedding marker must be unique.');
    const installer = template.replace(marker, 'const EMBEDDED_RELEASE = ' + JSON.stringify(release) + ';');
    // Publish only verified staged files; never append to an existing directory.
    mkdirSync(options.out, { mode: 0o700 });
    copyFileSync(join(workspace, PLUGIN_ASSET), join(options.out, PLUGIN_ASSET), constants.COPYFILE_EXCL);
    const save = (name, content) => writeFileSync(join(options.out, name), content, { flag: 'wx', mode: 0o644 });
    save('install.mjs', installer);
    save('release.json', JSON.stringify(release, null, 2) + '\n');
    copyFileSync(hostSnapshot, join(options.out, HOST_ASSET), constants.COPYFILE_EXCL);
    save('INSTALL-ONE-LINER.txt', bootstrapCommand(digest(installer)) + '\n');
    const names = [PLUGIN_ASSET, HOST_ASSET, 'install.mjs', 'release.json', 'INSTALL-ONE-LINER.txt'];
    const sums = [];
    for (const name of names) sums.push(await sha256File(join(options.out, name)) + '  ' + name);
    assert.equal(git(['rev-parse', 'HEAD']), sourceCommit, 'Source changed during packaging.');
    assert.equal(git(['status', '--porcelain']), '', 'Source changed during packaging.');
    run(process.execPath, ['--check', join(options.out, 'install.mjs')]);
    assert.equal(await sha256File(join(options.out, HOST_ASSET)), HOST_SHA256, 'Host archive changed during packaging.');
    save('SHA256SUMS', sums.join('\n') + '\n');
    console.log(JSON.stringify({ tag: TAG, sourceCommit, hostCoreFiles: files.length, pluginSha256: release.plugin.sha256, installerSha256: digest(installer), assets: [...names, 'SHA256SUMS'] }, null, 2));
    return release;
  } finally { rmSync(workspace, { recursive: true, force: true }); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await buildRelease(args(process.argv.slice(2))); }
  catch (error) { console.error('Release build refused: ' + error.message); process.exitCode = 1; }
}
