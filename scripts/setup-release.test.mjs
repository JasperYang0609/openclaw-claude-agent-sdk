import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { CAPABILITIES, HOST_ASSET, HOST_COMMIT, HOST_SHA256, HOST_VERSION, PATCH_SHA256, PLUGIN_ASSET, TAG,
  SETUP_MODELS, chooseSetupAgent, installRelease, parseArgs, planSetupConfig, servingPackage, setupProviderCatalog, setupExitCode, runInstallerCli } from './install-release.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function fixture(t, overrides = {}) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'setup-release-test-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const host = join(root, 'host'); const assets = join(root, 'assets'); await mkdir(host); await mkdir(assets);
  const buildId = HOST_VERSION + '-' + HOST_COMMIT.slice(0, 12) + '-fixture';
  const files = { 'package.json': JSON.stringify({ name: 'openclaw', version: HOST_VERSION }), 'openclaw.mjs': '// never executed',
    'dist/build-info.json': JSON.stringify({ version: HOST_VERSION, commit: HOST_COMMIT, buildId }),
    'dist/plugin-sdk/agent-harness-runtime.js': '// fixture', 'dist/plugin-sdk/agent-harness-runtime.d.ts': '// fixture', 'dist/plugin-sdk/agent-harness.d.ts': '// fixture' };
  for (const [path, bytes] of Object.entries(files)) { await mkdir(dirname(join(host, path)), { recursive: true }); await writeFile(join(host, path), bytes); }
  const bytes = Buffer.from('offline fixture, not a package'); await writeFile(join(assets, PLUGIN_ASSET), bytes);
  const release = { schema: 1, tag: TAG, plugin: { name: PLUGIN_ASSET, version: '0.1.5', bytes: bytes.length, sha256: hash(bytes) },
    host: { name: HOST_ASSET, sha256: HOST_SHA256, version: HOST_VERSION, commit: HOST_COMMIT, patchSha256: PATCH_SHA256, capabilities: CAPABILITIES,
      files: Object.entries(files).map(([path, data]) => [path, hash(data), Buffer.byteLength(data)]) } };
  const status = { service: { targetRole: 'target', loaded: true, runtime: { status: 'running' }, layout: { packageRootReal: host, packageVersion: HOST_VERSION, entrypointSourceCheckout: false } },
    rpc: { ok: true, kind: 'read', url: 'ws://127.0.0.1:18789', server: { version: HOST_VERSION, buildId } },
    config: { cli: { path: '/fixture/config.json', valid: true }, daemon: { path: '/fixture/config.json', valid: true } }, extraServices: [] };
  const config = { gateway: { mode: 'local' }, agents: { defaults: { model: { primary: 'other/default', fallbacks: ['other/backup'] }, modelPolicy: { allow: ['other/*'] } }, entries: { main: {} } }, models: {}, plugins: {}, meta: {} };
  const state = { status, config, agentRows: [{ id: 'main' }], version: null, enabled: true, runtime: 'active', available: true, calls: [], prompts: [], ...overrides };
  const inspect = () => ({ plugin: { id: 'ansai-claude-native', version: state.version, enabled: state.enabled, status: 'loaded' }, install: { source: 'npm', npmIntegrity: state.integrity ?? 'sha512-' + createHash('sha512').update(bytes).digest('base64') }, inspectionScope: 'cli', gatewayRuntime: state.runtime === null ? null : { state: state.runtime } });
  const get = path => path.split('.').reduce((value, key) => value?.[key], config);
  const json = value => ({ code: 0, stdout: JSON.stringify(value) });
  const dependencies = { env: {}, environment: ['darwin', 'arm64', '24.22.3'], isTTY: true, log: () => {}, confirmSetup: async prompt => { state.prompts.push(prompt); return true; },
    runCommand: async (selected, args, interactive = false) => {
      state.calls.push({ selected, args, interactive });
      if (args[0] === 'gateway' && args[1] === 'status') return json(state.status);
      if (args[0] === 'gateway' && args[1] === 'call') {
        assert.equal(args[args.indexOf('--expect-url')+1],status.rpc.url);
        if(state.globalDotenvTarget) return {code:1,stdout:''};
        if(args[2]==='status')return json({ok:true});
        assert.equal(args[2],'models.list');assert.deepEqual(JSON.parse(args[args.indexOf('--params')+1]),{agentId:'main',view:'default',includeDetails:true});
        if(state.switchAtCatalog)return {code:1,stdout:''};
        return json({models:SETUP_MODELS.map(ref=>({provider:ref.split('/')[0],id:ref.split('/')[1],available:state.available}))});
      }
      assert.equal(selected, host);
      if (args[0] === 'agents') return json(state.agentRows);
      if (args[0] === 'config' && args[1] === 'get') return json(get(args[2]));
      if (args[0] === 'plugins' && args[1] === 'inspect') return json(args.includes('--all') ? state.version ? [inspect()] : [] : inspect());
      if (args[0] === 'plugins' && args[1] === 'install') {
        t.after(() => rm(dirname(args[2].slice('npm-pack:'.length)), { recursive: true, force: true }));
        if (state.mutationFailure) return state.mutationFailure;
        state.version = '0.1.5'; return { code: 0 };
      }
      if (args[0] === 'plugins' && args[1] === 'enable') { state.enabled = true; state.runtime = 'active'; return { code: 0 }; }
      if (args[0] === 'config' && args[1] === 'set') {
        if (state.casFailure) return { code: 1 };
        const path = args[2]; const current = get(path);
        if (args.includes('--expect-current-absent')) assert.equal(current, undefined);
        else assert.deepEqual(current, JSON.parse(args.at(-1)));
        const parts = path.split('.'); let owner = config; for (const part of parts.slice(0, -1)) owner = owner[part] ??= {};
        owner[parts.at(-1)] = JSON.parse(args[3]); return { code: 0 };
      }

      assert.fail('Unexpected native call');
    } };
  return { root, host, assets, release, state, config, dependencies, options: { setup: true, assetsDir: assets },
    mutations: () => state.calls.filter(call => call.interactive) };
}

test('setup discovers, verifies, installs/enables and appends exact refs without changing primary/fallbacks', async t => {
  const f = await fixture(t); const before = structuredClone(f.config);
  const result = await installRelease(f.options, f.release, f.dependencies);
  assert.equal(result.state, 'catalog-ready'); assert.equal(result.ready, true);
  assert.deepEqual(f.config.agents.defaults.model, before.agents.defaults.model);
  assert.deepEqual(f.config.models, before.models);
  assert.deepEqual(f.config.agents.entries.main.modelPolicy.allow, ['other/*', ...SETUP_MODELS]);
  const installs = f.mutations().filter(call => call.args[1] === 'install'); assert.equal(installs.length, 1);
  assert.equal(installs[0].args.includes('--no-enable'), false); assert.equal(installs[0].args.includes('--force'), false);
  assert.ok(f.state.prompts[0].message.includes('SHA256')); assert.ok(f.state.prompts[0].message.includes('never broadening other agents'));
  assert.deepEqual(f.config.agents.defaults.modelPolicy.allow, before.agents.defaults.modelPolicy.allow);
  assert.equal(f.state.calls.some(call => ['login', 'auth', 'reload', 'restart', 'update', '--probe', '--accept-capabilities'].some(arg => call.args.includes(arg))), false);
});

test('setup check-only: two bound read-only discoveries; no prompts, staging, config, model or installation', async t => {
  const f = await fixture(t);
  const result = await installRelease({ ...f.options, checkOnly: true }, f.release, { ...f.dependencies, isTTY: false, confirmSetup: () => assert.fail('prompt') });
  assert.deepEqual(result, { checked: true }); assert.equal(f.state.calls.length, 2); assert.equal(f.state.calls[0].selected, null); assert.equal(f.state.calls[1].selected, f.host);
});

test('explicit root must be the serving root', async t => {
  const f = await fixture(t); await assert.rejects(installRelease({ ...f.options, hostRoot: f.assets }, f.release, f.dependencies), /actual serving/);
  assert.equal(f.mutations().length, 0);
});

for (const [name, change] of [
  ['remote RPC', s => { s.rpc.url = 'wss://example.com'; }], ['connect-only RPC', s => { s.rpc.kind = 'connect'; }],
  ['wrong target', s => { s.service.targetRole = 'diagnostic'; }],
  ['config mismatch', s => { s.config.daemon.path = '/different'; }], ['unknown runtime', s => { delete s.service.runtime; }],
  ['multiple services', s => { s.extraServices = [{}]; }], ['relative root', s => { s.service.layout.packageRootReal = './host'; }],
  ['stale server', s => { s.rpc.server.buildId = 'old'; }], ['unknown build', s => { delete s.rpc.server.buildId; }],
]) test(name + ' blocks before selected CLI or mutation', async t => {
  const f = await fixture(t); change(f.state.status);
  await assert.rejects(installRelease(f.options, f.release, f.dependencies));
  assert.equal(f.state.calls.length, 1); assert.equal(f.mutations().length, 0);
});

test('bad host fingerprint refuses selected CLI', async t => {
  const f = await fixture(t); await writeFile(join(f.host, 'openclaw.mjs'), '// tampered');
  await assert.rejects(installRelease(f.options, f.release, f.dependencies), /fingerprint/); assert.equal(f.state.calls.length, 1);
});

test('bad artifact hash refuses selected CLI', async t => {
  const f = await fixture(t); await writeFile(join(f.assets, PLUGIN_ASSET), 'bad');
  await assert.rejects(installRelease(f.options, f.release, f.dependencies), /SHA256/); assert.equal(f.state.calls.length, 1);
});

test('multiple agents require explicit selection before mutation', async t => {
  const f = await fixture(t); f.state.agentRows.push({ id: 'worker' });
  await assert.rejects(installRelease(f.options, f.release, f.dependencies), /--agent/); assert.equal(f.mutations().length, 0);
  assert.equal(chooseSetupAgent(f.state.agentRows, 'worker'), 'worker');
  assert.throws(() => chooseSetupAgent(f.state.agentRows, 'missing'));
});

test('consent declined does not mutate', async t => {
  const f = await fixture(t); await assert.rejects(installRelease(f.options, f.release, { ...f.dependencies, confirmSetup: async () => false }), /Declined/);
  assert.equal(f.mutations().length, 0);
});

test('old version requires separate replacement consent and exactly one native force', async t => {
  const f = await fixture(t, { version: '0.1.4' }); const result = await installRelease(f.options, f.release, f.dependencies);
  assert.equal(result.ready, true); assert.equal(f.state.prompts.length, 2); assert.match(f.state.prompts[1].token, /REPLACE 0.1.4 WITH 0.1.5/);
  assert.equal(f.mutations().filter(call => call.args.includes('--force')).length, 1);
});

test('declined replacement does not fall through to normal install', async t => {
  const f = await fixture(t, { version: '0.1.4' }); let n = 0;
  await assert.rejects(installRelease(f.options, f.release, { ...f.dependencies, confirmSetup: async () => ++n === 1 }), /Replacement declined/);
  assert.equal(f.mutations().length, 0);
});

test('failed accepted install is not retried and archive retained', async t => {
  const f = await fixture(t, { version: '0.1.4', mutationFailure: { code: null, signal: 'SIGTERM' } });
  await assert.rejects(installRelease(f.options, f.release, f.dependencies), /outcome unknown/);
  assert.equal(f.mutations().length, 1); const archive = f.mutations()[0].args[2].slice('npm-pack:'.length); assert.ok(await readFile(archive));
});

test('same version uses native enable if disabled, not reinstall or reload', async t => {
  const f = await fixture(t, { version: '0.1.5', enabled: false, runtime: 'disabled' });
  const result = await installRelease(f.options, f.release, f.dependencies); assert.equal(result.ready, true);
  assert.equal(f.mutations().filter(call => call.args[0] === 'plugins').length, 1);
  assert.equal(f.mutations()[0].args[1], 'enable');
});

for (const runtime of [null, 'unloaded', 'service-failed']) test('CLI loaded with Gateway ' + runtime + ' is not ready; no unconditional reload', async t => {
  const f = await fixture(t, { runtime }); const result = await installRelease(f.options, f.release, f.dependencies);
  assert.equal(result.state, 'pending-activation'); assert.equal(result.ready, false);
  assert.equal(f.state.calls.some(call => call.args[2] === 'models.list' || call.args[1] === 'set' || call.args[1] === 'reload'), false);
});

test('unavailable account/catalog is not install failure; no login or probe', async t => {
  const f = await fixture(t, { available: false }); const result = await installRelease(f.options, f.release, f.dependencies);
  assert.equal(result.state, 'pending-account-catalog'); assert.equal(result.ready, false);
  assert.equal(f.state.calls.filter(call => call.args[2] === 'models.list').length, 1);
});

test('stale consent plan aborts before install', async t => {
  const f = await fixture(t);
  await assert.rejects(installRelease(f.options, f.release, { ...f.dependencies, confirmSetup: async () => { f.config.agents.defaults.modelPolicy.allow.push('new/*'); return true; } }), /Configuration changed/);
  assert.equal(f.mutations().length, 0);
});

test('host changed during consent is rejected', async t => {
  const f = await fixture(t);
  await assert.rejects(installRelease(f.options, f.release, { ...f.dependencies, confirmSetup: async () => { await writeFile(join(f.host, 'openclaw.mjs'), 'changed'); return true; } }), /fingerprint/);
  assert.equal(f.mutations().length, 0);
});

test('failed config CAS is never retried', async t => {
  const f = await fixture(t, { version: '0.1.5', casFailure: true });
  await assert.rejects(installRelease(f.options, f.release, f.dependencies), /outcome unknown/);
  assert.equal(f.mutations().length, 1); assert.ok(f.mutations()[0].args.includes('--expect-current-absent'));
});

test('replace mode adds fixed credential-free provider using absent CAS, not mode/default change', async t => {
  const f = await fixture(t); f.config.models = { mode: 'replace', providers: { other: { models: [{ id: 'retained' }] } } };
  const result = await installRelease(f.options, f.release, f.dependencies); assert.equal(result.ready, true);
  assert.equal(f.config.models.mode, 'replace'); assert.deepEqual(f.config.models.providers.other, { models: [{ id: 'retained' }] });
  assert.deepEqual(f.config.models.providers['ansai-claude-native'], setupProviderCatalog());
  const addition = f.mutations().find(call => call.args[2] === 'models.providers.ansai-claude-native'); assert.ok(addition.args.includes('--expect-current-absent'));
  assert.equal(JSON.stringify(setupProviderCatalog()).includes('apiKey'), false);
});

test('custom same-provider catalog is blocked before install, never overwritten', async t => {
  const f = await fixture(t); f.config.models = { mode: 'replace', providers: { 'ansai-claude-native': { baseUrl: 'https://custom.example', models: [] } } };
  await assert.rejects(installRelease(f.options, f.release, f.dependencies), /same-provider/); assert.equal(f.mutations().length, 0);
});

test('unrestricted policies require no writes; per-agent exact list overrides default list', () => {
  assert.deepEqual(planSetupConfig({}, {}, {}, 'main'), []);
  assert.deepEqual(planSetupConfig({ defaults: { modelPolicy: { allow: [] } } }, {}, {}, 'main'), []);
  assert.deepEqual(planSetupConfig({ defaults: { models: { 'alias/model': {} }, modelPolicy: {} } }, {}, {}, 'main'), []);
  const agents = { defaults: { modelPolicy: { allow: ['other/default'] } }, entries: { main: { modelPolicy: { allow: ['keep/exact'] } } } };
  const before = structuredClone(agents); const [edit] = planSetupConfig(agents, {}, {}, 'main');
  assert.equal(edit.path, 'agents.entries.main.modelPolicy.allow'); assert.deepEqual(edit.value, ['keep/exact', ...SETUP_MODELS]); assert.deepEqual(agents, before);
  agents.entries.main.modelPolicy.allow = []; assert.deepEqual(planSetupConfig(agents, {}, {}, 'main'), []);
});

test('legacy policy and global disable fail closed, no quiet migration', () => {
  assert.throws(() => planSetupConfig({ defaults: { models: { 'old/ref': {} } } }, {}, {}, 'main'), /Legacy/);
  assert.throws(() => planSetupConfig({}, {}, { enabled: false }, 'main'), /globally disabled/);
});

test('new flags are explicit; old no-enable path options stay compatible', () => {
  assert.deepEqual(parseArgs(['--setup', '--agent', 'main']), { setup: true, agent: 'main' });
  assert.throws(() => parseArgs(['--agent', 'main'])); assert.throws(() => parseArgs(['--setup', '--agent', '../bad']));
  assert.deepEqual(parseArgs(['--host-root', '/host', '--check-only']), { hostRoot: '/host', checkOnly: true });
  for (const arg of ['--yes', '--force', '--accept-capabilities']) assert.throws(() => parseArgs(['--setup', arg]));
});


test('migration marker keeps models metadata unrestricted without policy writes', () => {
  assert.deepEqual(planSetupConfig({ defaults: { models: { 'old/alias': {} } } }, {}, {}, 'main', { migrations: { modelPolicyAllowlist: true } }), []);
});

test('native JSON failure is not treated as empty config or a missing plugin', async t => {
  const f = await fixture(t); const original = f.dependencies.runCommand;
  f.dependencies.runCommand = async (root, args, interactive) => args[0] === 'config' ? { code: 1, stdout: JSON.stringify({ ok: false, error: { message: 'Permission denied' } }) } : original(root, args, interactive);
  await assert.rejects(installRelease(f.options, f.release, f.dependencies), /Config read failed/); assert.equal(f.mutations().length, 0);
});

test('runtime loses actual serving identity before mutation: no native install', async t => {
  const f = await fixture(t);
  await assert.rejects(installRelease(f.options, f.release, { ...f.dependencies, confirmSetup: async () => { f.state.status.rpc.server.buildId = 'other'; return true; } }), /Stale/);
  assert.equal(f.mutations().length, 0);
});

test('same-version restrictive deny/allow policy is classified before mutation', async t => {
  const f = await fixture(t, { version: '0.1.5' }); f.config.plugins.deny = ['ansai-claude-native'];
  await assert.rejects(installRelease(f.options, f.release, f.dependencies), /blocked by policy/); assert.equal(f.mutations().length, 0);
});

test('provider catalog three definitions match release source values', () => {
  const provider = setupProviderCatalog(); assert.deepEqual(provider.models.map(row => row.name), ['Claude Haiku 5.5 (subscription)', 'Claude Sonnet 5.5 (subscription)', 'Claude Opus 5.5 (subscription)']);
  assert.deepEqual(provider.models.map(row => 'ansai-claude-native/' + row.id), SETUP_MODELS);
  for (const row of provider.models) { assert.equal(row.contextWindow, 1_000_000); assert.equal(row.maxTokens, 128_000); }
});


test('canonical older catalog rows preserved and missing three appended by CAS', async t => {
  const f = await fixture(t); const old = { id: 'claude-sonnet-4-6', name: 'Existing name', api: 'anthropic-messages', contextWindow: 200000 };
  f.config.models = { mode: 'replace', providers: { 'ansai-claude-native': { baseUrl: 'https://claude-native.invalid', api: 'anthropic-messages', models: [old] } } };
  const result = await installRelease(f.options, f.release, f.dependencies); assert.equal(result.ready, true);
  assert.deepEqual(f.config.models.providers['ansai-claude-native'].models, [old, ...setupProviderCatalog().models]);
  const edit = f.mutations().find(call => call.args[2] === 'models.providers.ansai-claude-native.models'); assert.ok(edit.args.includes('--expect-current-json'));
});

test('same version with unknown/different integrity requires explicit force replacement', async t => {
  const f = await fixture(t, { version: '0.1.5', integrity: 'sha512-different' });
  const result = await installRelease(f.options, f.release, f.dependencies); assert.equal(result.ready, true);
  assert.equal(f.state.prompts.length, 2); assert.match(f.state.prompts[1].message, /different or unknown/);
  assert.equal(f.mutations().filter(call => call.args.includes('--force')).length, 1);
});

test('pending setup is exit 2, ready/check-only are exit 0 in CLI entry wiring', async () => {
  const moduleUrl = pathToFileURL(join(import.meta.dirname, 'install-release.mjs')).href;
  for (const [result, code] of [[{ ready: false, state: 'pending-activation' }, 2], [{ ready: false, state: 'pending-account-catalog' }, 2], [{ ready: true }, 0], [{ checked: true }, 0]]) {
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', 'import {setupExitCode} from ' + JSON.stringify(moduleUrl) + '; process.exitCode = setupExitCode(' + JSON.stringify(result) + ');']);
    assert.equal(child.status, code); assert.equal(setupExitCode(result), code);
  }
  const source = await readFile(new URL('./install-release.mjs', import.meta.url), 'utf8');
  assert.match(source, /process\.exitCode = await runInstallerCli\(process\.argv\.slice\(2\), EMBEDDED_RELEASE\)/);
});


test('actual installer CLI path returns pending activation/account as nonzero', async t => {
  for (const overrides of [{ runtime: null }, { available: false }]) {
    const f = await fixture(t, overrides);
    assert.equal(await runInstallerCli(['--setup', '--assets-dir', f.assets], f.release, f.dependencies), 2);
  }
});

test('read timeout stops without prompts or mutation', async t => {
  const f = await fixture(t);
  await assert.rejects(installRelease(f.options, f.release, { ...f.dependencies, runCommand: async () => ({ code: null, signal: 'SIGKILL', timedOut: true }) }), /Host discovery failed/);
  assert.equal(f.state.prompts.length, 0); assert.equal(f.mutations().length, 0);
});

for (const key of ['OPENCLAW_GATEWAY_URL','OPENCLAW_GATEWAY_PORT']) test(key+' rejects a separate configured target before discovery', async t => {
  const f=await fixture(t); f.dependencies.env[key]=key.endsWith('URL')?'ws://127.0.0.1:19999':'19999';
  await assert.rejects(installRelease(f.options,f.release,f.dependencies),/overrides/);assert.equal(f.state.calls.length,0);
});
for(const mode of ['remote',undefined,'unknown']) test('local status cannot admit gateway mode '+mode,async t=>{
  const f=await fixture(t); f.config.gateway.mode=mode;
  await assert.rejects(installRelease(f.options,f.release,f.dependencies)); assert.equal(f.mutations().length,0);assert.equal(f.state.prompts.length,0);
});
test('PATH package drift resolves only through fully verified same serving package discovery', async t=>{
  const f=await fixture(t); const run=f.dependencies.runCommand;
  f.dependencies.runCommand=async(root,args,...rest)=>{const r=await run(root,args,...rest);if(root===null){const status=JSON.parse(r.stdout);status.service.installationDrift='PATH package differs';r.stdout=JSON.stringify(status);}return r;};
  assert.equal((await installRelease(f.options,f.release,f.dependencies)).ready,true);
});
test('persistent selected-package drift is rejected before configuration or mutations',async t=>{
  const f=await fixture(t); f.state.status.service.installationDrift='unresolved';
  await assert.rejects(installRelease(f.options,f.release,f.dependencies),/unsafe or ambiguous/);assert.equal(f.state.calls.length,2);assert.equal(f.mutations().length,0);
});
for(const change of ['rpc','config','pid']) test('same build with '+change+' target switch is rejected',async t=>{
  const f=await fixture(t);const run=f.dependencies.runCommand;
  f.dependencies.runCommand=async(root,args,...rest)=>{const r=await run(root,args,...rest);if(root&&args[0]==='gateway'&&args[1]==='status'){const status=JSON.parse(r.stdout);if(change==='rpc')status.rpc.url='ws://127.0.0.1:19999';if(change==='config')status.config.cli.path=status.config.daemon.path='/other/config.json';if(change==='pid')status.service.runtime.pid=22222;r.stdout=JSON.stringify(status);}return r;};
  await assert.rejects(installRelease(f.options,f.release,f.dependencies),/target/);assert.equal(f.mutations().length,0);
});
test('consent cannot switch configured Gateway to remote before install',async t=>{
  const f=await fixture(t); f.dependencies.confirmSetup=async()=>{f.config.gateway.mode='remote';return true;};
  await assert.rejects(installRelease(f.options,f.release,f.dependencies),/gateway.mode/);assert.equal(f.mutations().length,0);
});

for(const gateway of [{mode:'local',port:19999},{mode:'local',tls:{enabled:true}}]) test('local configured port/TLS cannot target another service '+JSON.stringify(gateway),async t=>{
  const f=await fixture(t);f.config.gateway=gateway;
  await assert.rejects(installRelease(f.options,f.release,f.dependencies),/does not match/);assert.equal(f.mutations().length,0);
});
test('named profile without explicit matching port is not guessed',async t=>{
  const f=await fixture(t); f.dependencies.env.OPENCLAW_PROFILE='work';
  await assert.rejects(installRelease(f.options,f.release,f.dependencies),/does not match/);assert.equal(f.mutations().length,0);
});

test('canonical authored native runtime is preserved while missing model rows append',()=>{
  const provider={...setupProviderCatalog(),agentRuntime:{id:'ansai-claude-native'}};provider.models=provider.models.slice(0,1);const before=structuredClone(provider);
  const edits=planSetupConfig({}, {providers:{'ansai-claude-native':provider}}, {}, 'main');assert.equal(edits.length,1);assert.deepEqual(provider,before);assert.deepEqual(edits[0].value[0],before.models[0]);
  for(const runtime of [{id:'other'},{id:'ansai-claude-native',fallback:true},'ansai-claude-native'])assert.throws(()=>planSetupConfig({}, {providers:{'ansai-claude-native':{...provider,agentRuntime:runtime}}},{},'main'),/custom catalog/);
});

test('CLI-loaded global dotenv override is refused by native endpoint assertion before consent',async t=>{
 const f=await fixture(t,{globalDotenvTarget:true});await assert.rejects(installRelease(f.options,f.release,f.dependencies),/failed/);assert.equal(f.mutations().length,0);assert.equal(f.state.prompts.length,0);
});
test('final models RPC carries endpoint assertion so changed native selection never reports ready',async t=>{
 const f=await fixture(t,{version:'0.1.5',switchAtCatalog:true});f.config.agents.defaults.modelPolicy.allow=[];
 await assert.rejects(installRelease(f.options,f.release,f.dependencies),/failed/);assert.equal(f.mutations().length,0);
 const calls=f.state.calls.filter(c=>c.args[2]==='models.list');assert.equal(calls.length,1);assert.ok(calls[0].args.includes('--expect-url'));
});
