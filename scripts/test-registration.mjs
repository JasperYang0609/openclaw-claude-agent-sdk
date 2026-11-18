// Bounded offline source integration: real core loader/planner, never SDK query/auth.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, cpSync, readFileSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const core = process.env.OPENCLAW_CORE_SOURCE;
assert.ok(core, 'Set OPENCLAW_CORE_SOURCE to the inspected core checkout');
if (!process.env.OPENCLAW_REGISTRATION_TEST_CHILD) {
  const root = mkdtempSync(join(tmpdir(), 'claude-registration-'));
  try {
    mkdirSync(join(root, 'bundled'));
    execFileSync(process.execPath, ['--conditions=import', '--import', pathToFileURL(resolve(core, 'node_modules/tsx/dist/loader.mjs')).href, fileURLToPath(import.meta.url), root], {
      cwd: core, stdio: 'inherit', timeout: 120_000, env: { ...process.env, HOME: root, OPENCLAW_HOME: root,
        OPENCLAW_COMPATIBILITY_HOST_VERSION: JSON.parse(readFileSync(resolve(core, 'package.json'))).version,
        OPENCLAW_STATE_DIR: join(root, 'state'), OPENCLAW_CONFIG_PATH: join(root, 'config.json'),
        OPENCLAW_BUNDLED_PLUGINS_DIR: join(root, 'bundled'), OPENCLAW_REGISTRATION_TEST_CHILD: '1' },
    });
  } finally { rmSync(root, { recursive: true, force: true }); }
} else {
  const root = process.argv[2];
  const native = file => import(pathToFileURL(resolve(core, file)).href);
  const { loadPluginRegistryHandle } = await native('src/plugins/loader.ts');
  const { loadAgentRuntimePluginRegistryHandle } = await native('src/agents/runtime-plugins.ts');
  const { loadPluginMetadataSnapshot } = await native('src/plugins/plugin-metadata-snapshot.ts');
  const { resolveAgentRuntimePluginLoadPlan } = await native('src/agents/harness/runtime-plugin-load-plan.ts');
  const { ensureSelectedAgentHarnessPlugin } = await native('src/agents/harness/runtime-plugin.ts');
  const { setPluginRuntimeLoadContext, getPluginRuntimeLoadContext } = await native('src/plugins/runtime/load-context.ts');
  const { disposePluginRegistryInstances } = await native('src/plugins/runtime.ts');
  const id = 'ansai-claude-native';
  for (const legacy of [true, false]) {
    const dir = join(root, legacy ? 'legacy' : 'fixed');
    mkdirSync(dir);
    for (const file of ['dist', 'package.json', 'openclaw.plugin.json']) cpSync(join(repo, file), join(dir, file), { recursive: true });
    symlinkSync(join(repo, 'node_modules'), join(dir, 'node_modules'), 'dir');
    if (legacy) {
      const entry = join(dir, 'dist/index.js');
      const before = readFileSync(entry, 'utf8');
      const after = before.replace('api.registrationMode !== "full" && api.registrationMode !== "discovery"', 'api.registrationMode !== "full"');
      assert.notEqual(after, before, 'Counterexample must restore original full-only gate');
      writeFileSync(entry, after);
    }
    // Construction may resolve a packaged native path, but any preflight/SDK dispatch is forbidden.
    writeFileSync(join(dir, 'dist/src/sdk-preflight.js'), 'export const bundledExecutable=()=>"/offline/never-spawn"; const deny=()=>{throw Error("Native preflight forbidden")}; export {deny as prepareSdkPreflight,deny as consumeSdkPreflight,deny as verifySdkPreflightAccount,deny as verifiedSdkSpawn,deny as verifiedNativeAccountIdentityFingerprint};');
    const config = { plugins: { allow: [id], entries: { [id]: { enabled: true } }, load: { paths: [dir] }, slots: { memory: 'none' } } };
    const metadataSnapshot = loadPluginMetadataSnapshot({ config, env: process.env, workspaceDir: root });
    const selections = [{ provider: id, modelId: 'claude-sonnet-4-6', runtime: id }];
    const plan = resolveAgentRuntimePluginLoadPlan({ config, workspaceDir: root, basePluginIds: [], selections, metadataSnapshot });
    assert.ok(plan.pluginIds.includes(id), 'Real onAgentHarnesses planner must select owner: ' + JSON.stringify({ plan, plugins: metadataSnapshot.plugins.filter(p => p.id === id).map(p => ({ id:p.id, activation:p.activation, origin:p.origin })), diagnostics:metadataSnapshot.manifestRegistry.diagnostics }));
    const initial = loadPluginRegistryHandle({ config, env: process.env, workspaceDir: root, onlyPluginIds: [id], cache: false, pluginSdkResolution: 'dist' });
    let selected;
    try {
      assert.equal(initial.plugins.find(p => p.id === id)?.status, 'loaded', JSON.stringify(initial.diagnostics));
      assert.equal(initial.agentHarnesses.some(r => r.harness.id === id), !legacy);
      selected = loadAgentRuntimePluginRegistryHandle({ config, env: process.env, workspaceDir: root, metadataSnapshot, basePluginIds: [], selections, reusableRegistry: initial });
      assert.equal(selected, initial, 'Exercise the existing lightweight registry reuse path');
      setPluginRuntimeLoadContext(selected, { ...getPluginRuntimeLoadContext(selected), config, activationSourceConfig: config, env: process.env, workspaceDir: root, metadataSnapshot });
      const check = () => ensureSelectedAgentHarnessPlugin({ provider: id, modelId: 'claude-sonnet-4-6', agentHarnessId: id, workspaceDir: root, config, pluginRegistry: selected });
      if (legacy) await assert.rejects(check, /loaded but did not register agent harness/);
      else await check();
      console.log('PASS real onAgentHarnesses planner + existing discovery registry: ' + (legacy ? 'original full-only gate reproduces loaded/no-harness' : 'fixed default entry passes selected harness admission'));
    } finally {
      if (selected && selected !== initial) await disposePluginRegistryInstances(selected);
      await disposePluginRegistryInstances(initial);
    }
  }
  console.log('PASS no production state/config, auth/preflight, native process or model invocation; offline registration only');
}
