// Offline packaging regression against a specified, already-built core checkout.
// Source-only test fixture: no installed hashed imports, installation, auth, or inference.
import assert from 'node:assert/strict';
import { isAllowedPackageFile } from './package-files.mjs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync, renameSync, cpSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const core = process.env.OPENCLAW_CORE_SOURCE;
assert.ok(core, 'Set OPENCLAW_CORE_SOURCE to the inspected core source checkout');
if (!process.env.OPENCLAW_PACKAGE_TEST_CHILD) {
  const temp = mkdtempSync(join(tmpdir(), 'claude-package-regression-'));
  try {
    let archive = process.argv[2];
    if (!archive) {
      const packed = JSON.parse(execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', temp], { cwd: repo, encoding: 'utf8' }));
      archive = join(temp, packed[0].filename);
    }
    execFileSync(process.execPath, ['--import', pathToFileURL(resolve(core, 'node_modules/tsx/dist/loader.mjs')).href, fileURLToPath(import.meta.url), resolve(archive)], {
      cwd: core, stdio: 'inherit', env: { ...process.env, OPENCLAW_PACKAGE_TEST_CHILD: '1' },
    });
  } finally { rmSync(temp, { recursive: true, force: true }); }
} else {
  const native = async (file) => import(pathToFileURL(resolve(core, file)).href);
  const runtime = await native('src/plugins/install.runtime.ts');
  const { validatePackagePluginInstallSource } = await native('src/plugins/install-installed-package.ts');
  const { validateOpenClawPackageInstallCompatibility } = await native('src/plugins/package-compat.ts');
  const { PLUGIN_INSTALL_ERROR_CODE } = await native('src/plugins/install-types.ts');
  const { parseMinHostVersionRequirement, checkMinHostVersion } = await native('src/plugins/min-host-version.ts');
  const { validatePackageExtensionEntriesForInstall, resolvePackageRuntimeExtensions } = await native('src/plugins/package-entry-resolution.ts');
  const { withExtractedArchiveRoot } = await native('src/infra/install-flow.ts');
  const hostVersion = JSON.parse(readFileSync(resolve(core, 'package.json'))).version;
  assert.equal(hostVersion, '2026.12.3');
  assert.equal(runtime.resolveCompatibilityHostVersion(), hostVersion);
  assert.equal(parseMinHostVersionRequirement('2026.12.3'), null);
  assert.equal(checkMinHostVersion({ currentVersion: hostVersion, minHostVersion: '2026.12.3' }).kind, 'invalid');
  assert.equal(checkMinHostVersion({ currentVersion: hostVersion, minHostVersion: '>=2026.12.3' }).ok, true);
  assert.equal(checkMinHostVersion({ currentVersion: '2026.12.2', minHostVersion: '>=2026.12.3' }).kind, 'incompatible');
  let fileCount = 0;
  const messages = [];
  const result = await withExtractedArchiveRoot({
    archivePath: process.argv[2], tempDirPrefix: 'claude-package-admission-', timeoutMs: 60000,
    rootMarkers: ['package.json', 'openclaw.plugin.json'],
    onExtracted: async (packageDir) => {
      const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json')));
      assert.equal(manifest.openclaw.install.minHostVersion, '>=2026.12.3');
      assert.equal(manifest.openclaw.compat.pluginApi, hostVersion);
      assert.equal(manifest.openclaw.build.openclawVersion, hostVersion);
      assert.equal(manifest.peerDependencies.openclaw, hostVersion);
      assert.deepEqual(manifest.dependencies, { '@anthropic-ai/claude-agent-sdk': '0.3.328', '@modelcontextprotocol/sdk': '1.29.0' });
      assert.deepEqual(manifest.openclaw.extensions, ['./index.ts']);
      assert.equal(existsSync(join(packageDir, 'index.ts')), false);
      for (const required of ['dist/index.js', 'dist/provider-discovery.js', 'dist/provider-policy-api.js', 'dist/src/host-turn.js', 'dist/src/sdk-transport.js', 'openclaw.plugin.json']) assert.ok(existsSync(join(packageDir, required)), required);
      const walk = (dir, prefix = '') => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const relative = join(prefix, entry.name);
          if (entry.isDirectory()) walk(join(dir, entry.name), relative);
          else {
            assert.ok(entry.isFile(), `Only regular files allowed: ${relative}`);
            assert.ok(isAllowedPackageFile(relative), relative);
            assert.deepEqual(readFileSync(join(packageDir, relative)), readFileSync(join(repo, relative)), `Archive/source bytes: ${relative}`);
            fileCount++;
          }
        }
      };
      walk(packageDir);
      const diagnostics = [];
      const resolved = resolvePackageRuntimeExtensions({ packageDir, manifest, extensions: manifest.openclaw.extensions, origin: 'global', requireBuiltRuntimeEntry: true, sourceLabel: 'packaging regression archive', diagnostics });
      assert.deepEqual(diagnostics, []);
      assert.deepEqual(resolved, [{ entryPath: './index.ts', source: join(packageDir, 'dist/index.js') }]);
      // Actual cold producer and manifest discovery: no fake loader or registry fixture.
      const { prepareImplicitProviderStaticCatalog } = await native('src/agents/models-config.providers.implicit.ts');
      const { loadManifestMetadataSnapshot } = await native('src/plugins/manifest-contract-eligibility.ts');
      const { getPluginRuntimeGenerationRegistry } = await native('src/plugins/runtime/generation-scope.ts');
      assert.equal(getPluginRuntimeGenerationRegistry(), undefined, 'Must exercise production entries-only cold branch');
      const pluginManifest = JSON.parse(readFileSync(join(packageDir, 'openclaw.plugin.json')));
      assert.equal(pluginManifest.providerCatalogEntry, './dist/provider-discovery.js');
      // Verify the complete compiled import closure: no SDK, auth, or runtime packages.
      const visited = new Set();
      const visit = (file) => {
        if (visited.has(file)) return;
        visited.add(file);
        const code = readFileSync(file, 'utf8');
        assert.doesNotMatch(code, /(?:\bimport\s*\(|\brequire\s*\()/, 'No dynamic discovery imports');
        for (const match of code.matchAll(/(?:from\s*|import\s*)["']([^"']+)["']/g)) {
          assert.ok(match[1].startsWith('.'), 'No runtime package imports from discovery');
          visit(resolve(dirname(file), match[1]));
        }
      };
      visit(join(packageDir, pluginManifest.providerCatalogEntry));
      assert.deepEqual([...visited].map(file => file.slice(packageDir.length + 1)).sort(),
        ['dist/provider-discovery.js', 'dist/src/constants.js', 'dist/src/provider.js']);
      const coldRoot = mkdtempSync(join(tmpdir(), 'claude-real-cold-producer-'));
      try {
        for (const hasEntry of [false, true]) {
          const root = join(coldRoot, hasEntry ? 'positive' : 'negative');
          const fixture = join(root, 'plugin');
          cpSync(packageDir, fixture, { recursive: true });
          // Match installed dependency presence using existing pinned local packages; no install.
          symlinkSync(join(repo, 'node_modules'), join(fixture, 'node_modules'), 'dir');
          const fixtureManifest = structuredClone(pluginManifest);
          if (!hasEntry) delete fixtureManifest.providerCatalogEntry;
          writeFileSync(join(fixture, 'openclaw.plugin.json'), JSON.stringify(fixtureManifest));
          // Any full registration/SDK/native-preflight import must fail visibly.
          for (const path of ['dist/index.js', 'dist/src/sdk-transport.js', 'dist/src/sdk-preflight.js']) {
            writeFileSync(join(fixture, path), 'globalThis.__claudeColdForbiddenLoads = (globalThis.__claudeColdForbiddenLoads ?? 0) + 1; throw Error("Forbidden cold runtime load");');
          }
          mkdirSync(join(root, 'empty-bundled'), { recursive: true });
          const env = { HOME: root, OPENCLAW_STATE_DIR: join(root, 'state'), OPENCLAW_BUNDLED_PLUGINS_DIR: join(root, 'empty-bundled') };
          const config = { plugins: { allow: ['ansai-claude-native'], load: { paths: [fixture] }, entries: { 'ansai-claude-native': { enabled: true } } } };
          const snapshot = loadManifestMetadataSnapshot({ config, env });
          const record = snapshot.manifestRegistry.plugins.find(plugin => plugin.id === 'ansai-claude-native');
          assert.ok(record, 'Native manifest discovery must find the archived plugin');
          assert.equal(Boolean(record.providerDiscoverySource), hasEntry);
          const prepared = await prepareImplicitProviderStaticCatalog({ config, env, pluginMetadataSnapshot: snapshot,
            providerDiscoveryProviderIds: ['ansai-claude-native'], staticCatalogProviderIds: ['ansai-claude-native'] });
          const rows = prepared.entries.flatMap(entry => entry.providerConfigs['ansai-claude-native']?.models ?? []);
          assert.equal(rows.some(model => model.id === 'claude-sonnet-4-6'), hasEntry,
            'Exact Sonnet must appear only with catalog entry, before full registration');
          assert.equal(globalThis.__claudeColdForbiddenLoads, undefined, 'No full entry/SDK/native-auth load');
          console.log('PASS: real cold producer ' + (hasEntry ? 'positive exact Sonnet present' : 'negative missing-entry catalog absent') + ', full registration/SDK/native-auth loads=0');
        }
      } finally { rmSync(coldRoot, { recursive: true, force: true }); }
      const policy = await import(pathToFileURL(join(packageDir, 'dist/provider-policy-api.js')).href);
      const route = { provider: 'ansai-claude-native', modelId: 'claude-sonnet-4-6', requestTransportOverrides: 'none' };
      assert.equal(policy.resolveModelRoutes(route).kind, 'routes');
      assert.equal(policy.resolveModelRoutes({ ...route, requestTransportOverrides: 'custom' }).kind, 'incompatible');
      const bad = structuredClone(manifest);
      bad.openclaw.install.minHostVersion = '2026.12.3';
      const rejected = await validatePackagePluginInstallSource({ runtime, packageDir, manifest: bad, requirePluginManifest: true, expectedPluginId: 'ansai-claude-native', logger: {}, mode: 'install' });
      assert.equal(rejected.ok, false);
      assert.equal(rejected.code, PLUGIN_INSTALL_ERROR_CODE.INVALID_MIN_HOST_VERSION);
      assert.equal(validateOpenClawPackageInstallCompatibility({ currentHostVersion: hostVersion, pluginId: 'ansai-claude-native', packageMetadata: manifest.openclaw }), null);
      const entry = join(packageDir, 'dist/index.js');
      renameSync(entry, `${entry}.held`);
      try {
        const missing = await validatePackageExtensionEntriesForInstall({ packageDir, manifest, extensions: manifest.openclaw.extensions });
        assert.equal(missing.ok, false);
        assert.match(missing.error, /requires compiled runtime output/);
      } finally { renameSync(`${entry}.held`, entry); }
      // Real native pre-install validator INCLUDING the default source security scan.
      // No policy override, warning acknowledgement, trusted-official flag, or install call.
      return await validatePackagePluginInstallSource({
        runtime, packageDir, requirePluginManifest: true, expectedPluginId: 'ansai-claude-native',
        logger: { info: (s) => messages.push(s), warn: (s) => messages.push(s) }, mode: 'install',
        installPolicyRequest: { kind: 'plugin-archive', requestedSpecifier: process.argv[2], source: { kind: 'archive', authority: 'user', mutable: true, network: false } },
      });
    },
  });
  console.log(JSON.stringify({ result, messages, fileCount, archiveSha256: createHash('sha256').update(readFileSync(process.argv[2])).digest('hex'), hostVersion }, null, 2));
  assert.equal(result.ok, true, 'Native offline package admission must pass without policy bypass');
  assert.equal(result.plugin.pluginId, 'ansai-claude-native');
  assert.equal(result.plugin.hasRuntimeDependencies, true);
  assert.deepEqual(result.plugin.peerDependencies, { openclaw: hostVersion });
  console.log('PASS: native parser, old-floor rejection, current-floor admission, lower-host rejection, actual archive metadata/manifest/entry/security scan, missing-runtime rejection, all archive bytes match. Dependency resolution/post-install scan and operator confirmation remain live-installer gates.');
}
