import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { packFreshPlugin, sha256File, snapshotHostArchive } from './build-release.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'claude-release-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const options = Object.fromEntries(['sourceRoot', 'workspace', 'out'].map(name => [name, join(directory, name)]));
  for (const path of Object.values(options)) mkdirSync(path, { mode: 0o700 });
  const stale = join(options.sourceRoot, 'dist/private.json');
  mkdirSync(dirname(stale));
  writeFileSync(stale, 'synthetic private data: must stay local');
  writeFileSync(join(options.sourceRoot, '.gitignore'), 'dist/\n.env\n');
  writeFileSync(join(options.sourceRoot, '.env'), 'SYNTHETIC_PRIVATE=not-for-publication');
  writeFileSync(join(options.sourceRoot, 'package.json'), JSON.stringify({
    name: '@ansai/openclaw-claude-native', version: '0.1.5', private: true,
    type: 'module', files: ['dist', 'README.md'], main: 'dist/index.js',
  }));
  writeFileSync(join(options.sourceRoot, 'README.md'), 'Synthetic packaging fixture.');
  writeFileSync(join(options.sourceRoot, 'index.ts'), 'export const answer: number = 42;');
  writeFileSync(join(options.sourceRoot, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { target: 'ES2022', module: 'ESNext', types: [], declaration: true, rootDir: '.' },
    include: ['index.ts'],
  }));
  return { ...options, stale };
}

test('fresh compiler output excludes stale ignored private dist artifacts and preserves them locally', t => {
  const options = fixture(t);
  const staleBytes = readFileSync(options.stale);
  const [unsafe] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], { cwd: options.sourceRoot, encoding: 'utf8' }));
  assert.ok(unsafe.files.some(file => file.path === 'dist/private.json'), 'control: npm allowlist alone admits ignored stale data');
  const packed = packFreshPlugin(options, outDir => {
    assert.equal(existsSync(outDir), false, 'compiler output must start absent');
    execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', join(options.sourceRoot, 'tsconfig.json'), '--outDir', outDir], {
      encoding: 'utf8', timeout: 30_000,
    });
  });
  assert.ok(packed.files.some(file => file.path === 'dist/index.js'));
  assert.ok(packed.files.some(file => file.path === 'dist/index.d.ts'));
  assert.equal(packed.files.some(file => /private|\.env|tsconfig|index\.ts/.test(file.path)), false);
  const archive = join(options.out, packed.filename);
  const members = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' });
  assert.doesNotMatch(members, /private|\.env|tsconfig|index\.ts/);
  const output = execFileSync('tar', ['-xOzf', archive, 'package/dist/index.js'], { encoding: 'utf8' });
  assert.match(output, /export const answer = 42/);
  assert.deepEqual(readFileSync(options.stale), staleBytes);
  assert.deepEqual(readdirSync(join(options.sourceRoot, 'dist')), ['private.json']);
});

test('compiler failure never packs partial output or removes existing user dist files', t => {
  const options = fixture(t);
  assert.throws(() => packFreshPlugin(options, outDir => {
    mkdirSync(outDir);
    writeFileSync(join(outDir, 'index.js'), 'partial output');
    throw new Error('synthetic compiler failure');
  }), /synthetic compiler failure/);
  assert.deepEqual(readdirSync(options.out), []);
  assert.equal(readFileSync(options.stale, 'utf8'), 'synthetic private data: must stay local');
});

test('host snapshot remains the verified publish source after original pathname changes', async t => {
  const options = fixture(t);
  const source = join(options.sourceRoot, 'host.tgz');
  const original = Buffer.from('synthetic exact host archive A');
  writeFileSync(source, original);
  const snapshot = await snapshotHostArchive(source, options.workspace, digest(original));
  writeFileSync(source, 'unverified replacement B');
  assert.deepEqual(readFileSync(snapshot), original);
  const published = join(options.out, 'host.tgz');
  copyFileSync(snapshot, published);
  assert.equal(await sha256File(published), digest(original));
  assert.notEqual(await sha256File(source), digest(original));
});

test('wrong host snapshot digest fails closed without modifying source or publishing', async t => {
  const options = fixture(t);
  const source = join(options.sourceRoot, 'host.tgz');
  writeFileSync(source, 'synthetic wrong archive');
  await assert.rejects(snapshotHostArchive(source, options.workspace, '0'.repeat(64)), /Wrong host artifact/);
  assert.equal(readFileSync(source, 'utf8'), 'synthetic wrong archive');
  assert.deepEqual(readdirSync(options.out), []);
});
