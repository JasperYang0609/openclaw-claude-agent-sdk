// Offline diagnostic regression: actual cold catalog, discovery registry, model/auth/support producers.
// Exercises the actual embedded preparation chain; never invokes native/auth/model I/O.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, cpSync, readFileSync, writeFileSync, symlinkSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const core = process.env.OPENCLAW_CORE_SOURCE;
assert.ok(core, 'Set OPENCLAW_CORE_SOURCE to the inspected core checkout');
if (!process.env.OPENCLAW_PREPARED_SELECTION_TEST_CHILD) {
  for (const catalogReady of [false, true]) {
    const root = mkdtempSync(join(tmpdir(), 'claude-prepared-selection-'));
    try {
      mkdirSync(join(root, 'bundled'));
      execFileSync(process.execPath, ['--conditions=import', '--import', pathToFileURL(resolve(core, 'scripts/tsx.mjs')).href, fileURLToPath(import.meta.url), root], {
        cwd: core, stdio: 'inherit', timeout: 120_000, env: { ...process.env, HOME: root, OPENCLAW_HOME: root,
          OPENCLAW_COMPATIBILITY_HOST_VERSION: JSON.parse(readFileSync(resolve(core, 'package.json'))).version,
          OPENCLAW_STATE_DIR: join(root, 'state'), OPENCLAW_CONFIG_PATH: join(root, 'config.json'),
          OPENCLAW_BUNDLED_PLUGINS_DIR: join(root, 'bundled'), OPENCLAW_PREPARED_SELECTION_TEST_CHILD: '1',
          OPENCLAW_TEST_NATIVE_CATALOG_READY: catalogReady ? '1' : '0' },
      });
    } finally { rmSync(root, { recursive: true, force: true }); }
  }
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
  {
    const dir = join(root, 'plugin');
    mkdirSync(dir);
    for (const file of ['dist', 'package.json', 'openclaw.plugin.json']) cpSync(join(repo, file), join(dir, file), { recursive: true });
    symlinkSync(join(repo, 'node_modules'), join(dir, 'node_modules'), 'dir');
    // Only the copied catalog boundary can succeed; execution preflight and every native I/O stay blocked.
    const boundaryReceipt = join(root, 'blocked-sdk-boundary.txt');
    writeFileSync(join(dir, 'dist/src/sdk-preflight.js'), [
      'import { appendFileSync } from "node:fs";',
      'export const bundledExecutable=()=>"/offline/never-spawn";',
      'const deny=(name)=>()=>{const caller=(new Error().stack??"").split("\\n").slice(1).find(line=>!line.includes("sdk-preflight."));const tag=caller?.includes("/sdk-transport.")?"sdk-transport":caller?.includes("/native-catalog.")?"native-catalog":"unknown";appendFileSync(' + JSON.stringify(boundaryReceipt) + ',JSON.stringify({name,caller:tag})+"\\n");if(name==="prepareSdkPreflight"&&tag==="native-catalog"&&process.env.OPENCLAW_TEST_NATIVE_CATALOG_READY==="1")return Object.freeze({});throw Error("Native preflight forbidden")};',
      ...['prepareSdkPreflight','consumeSdkPreflight','verifySdkPreflightAccount','verifiedSdkSpawn','verifiedNativeAccountIdentityFingerprint'].map(name => 'export const '+name+'=deny('+JSON.stringify(name)+');'),
    ].join('\n'));
    const { default: providerDefinition } = await import(pathToFileURL(join(repo, 'dist/provider-discovery.js')).href);
    const config = { agents: { entries: { main: { workspace: root } }, defaults: { model: id + '/claude-sonnet-4-6' } }, models: { mode: 'replace', providers: { [id]: { ...(await providerDefinition.staticCatalog.run()).provider, agentRuntime: { id } } } }, plugins: { allow: [id], entries: { [id]: { enabled: true } }, load: { paths: [dir] }, slots: { memory: 'none' } } };
    const metadataSnapshot = loadPluginMetadataSnapshot({ config, env: process.env, workspaceDir: root });
    const { prepareImplicitProviderStaticCatalog } = await native('src/agents/models-config.providers.implicit.ts');
    const cold = await prepareImplicitProviderStaticCatalog({ config, env: process.env, workspaceDir: root, pluginMetadataSnapshot: metadataSnapshot, providerDiscoveryProviderIds: [id], staticCatalogProviderIds: [id] });
    assert.ok(cold.entries.some(e=>e.providerConfigs[id]?.models.some(m=>m.id==='claude-sonnet-4-6')));
    console.log('PASS real cold catalog exact row');
    const selections = [{ provider: id, modelId: 'claude-sonnet-4-6' }];
    const plan = resolveAgentRuntimePluginLoadPlan({ config, workspaceDir: root, basePluginIds: [], selections, metadataSnapshot });
    assert.ok(plan.pluginIds.includes(id), 'Real onAgentHarnesses planner must select owner: ' + JSON.stringify({ plan, plugins: metadataSnapshot.plugins.filter(p => p.id === id).map(p => ({ id:p.id, activation:p.activation, origin:p.origin })), diagnostics:metadataSnapshot.manifestRegistry.diagnostics }));
    const initial = loadPluginRegistryHandle({ config, env: process.env, workspaceDir: root, onlyPluginIds: [id], cache: false, pluginSdkResolution: 'dist' });
    let selected;
    try {
      assert.equal(initial.plugins.find(p => p.id === id)?.status, 'loaded', JSON.stringify(initial.diagnostics));
      assert.equal(initial.agentHarnesses.some(r => r.harness.id === id), true);
      selected = loadAgentRuntimePluginRegistryHandle({ config, env: process.env, workspaceDir: root, metadataSnapshot, basePluginIds: [], selections, reusableRegistry: initial });
      assert.equal(selected, initial, 'Exercise the existing lightweight registry reuse path');
      setPluginRuntimeLoadContext(selected, { ...getPluginRuntimeLoadContext(selected), config, activationSourceConfig: config, env: process.env, workspaceDir: root, metadataSnapshot });
      const check = () => ensureSelectedAgentHarnessPlugin({ provider: id, modelId: 'claude-sonnet-4-6', workspaceDir: root, config, pluginRegistry: selected });
      await check();
      const { withPluginRuntimeGenerationScope } = await native('src/plugins/runtime/generation-scope.ts');
      await withPluginRuntimeGenerationScope({ metadataSnapshot, pluginRegistry: selected }, async () => {
        const { projectPreparedModelProvider } = await native('src/agents/harness/support.ts');
        const { resolveAgentHarnessSelectionDecision } = await native('src/agents/harness/selection-decision.ts');
        const { prepareAgentRuntimeAuth } = await native('src/agents/runtime-plan/prepare-auth.ts');
        const { resolveModelAsync, createEmptyAgentDiscoveryStores } = await native('src/agents/embedded-agent-runner/model.ts');
        const harness = selected.agentHarnesses.find(r=>r.harness.id===id).harness;
        const original = harness.supports;
        const captured = [];
        harness.supports = ctx => {
          captured.push(ctx);
          const m=ctx.modelProvider;
          console.log(JSON.stringify({stage:'actual-support-producer',api:m?.api,baseUrl:m?.baseUrl,requestTransportOverrides:m?.requestTransportOverrides,endpointOverrides:m?.endpointOverrides,preparedAuth:m?.preparedAuth,runtimePolicy:m?.runtimePolicy,requestKeys:Object.keys(m?.request??{}),decision:original(ctx)}));
          return original(ctx);
        };
        assert.throws(() => resolveAgentHarnessSelectionDecision({provider:id,modelId:'claude-sonnet-4-6',config}), /Claude native provider transport was modified/);
        const early = captured.at(-1);
        assert.equal(early.modelProvider.api, 'anthropic-messages');
        assert.equal(early.modelProvider.baseUrl, 'https://claude-native.invalid');
        assert.equal(early.modelProvider.preparedAuth, undefined);
        assert.deepEqual(early.modelProvider.runtimePolicy.compatibleIds,[id]);
        assert.equal(early.modelProvider.requestTransportOverrides,'none');
        assert.equal(early.modelProvider.endpointOverrides,'present');
        assert.equal(early.modelProvider.request,undefined);
        console.log('PASS pre-auth probe still refuses absent prepared auth; canonical authored endpoints are reported as present');
        const prep=prepareAgentRuntimeAuth({provider:id,modelId:'claude-sonnet-4-6',config,env:{},workspaceDir:root,agentDir:root,metadataSnapshot,authProfileStore:{version:1,profiles:{}},harnessId:id,harnessRuntime:id,harnessAuthBootstrap:'harness',allowHarnessAuthProfileForwarding:true});
        console.log('AUTH_PRODUCER '+JSON.stringify(projectPreparedModelProvider({plan:prep.plan})));
        const { ModelRegistry } = await native('src/agents/sessions/model-registry.ts');
        const { resolvePreparedProviderStaticConfigs } = await native('src/plugins/provider-discovery.ts');
        const stores=createEmptyAgentDiscoveryStores();
        stores.modelRegistry=ModelRegistry.create(stores.authStorage,join(root,'absent-models.json'),{config,modelsJsonContents:null,pluginCatalogs:[],includePluginCatalogs:false,staticProviderConfigs:resolvePreparedProviderStaticConfigs(cold),pluginMetadataSnapshot:metadataSnapshot,workspaceDir:root});
        const resolved=await resolveModelAsync(id,'claude-sonnet-4-6',root,config,{...stores,skipAgentDiscovery:true,allowBundledStaticCatalogFallback:true,workspaceDir:root});
        console.log('MODEL_PRODUCER '+JSON.stringify({error:resolved.error,api:resolved.model?.api,baseUrl:resolved.model?.baseUrl,id:resolved.model?.id}));
        assert.ok(resolved.model, 'Actual cold catalog -> ModelRegistry -> resolveModelAsync must produce exact model');
        const decision=resolveAgentHarnessSelectionDecision({provider:id,modelId:resolved.model.id,config,preparedModelProvider:true,modelProvider:projectPreparedModelProvider({plan:prep.plan,model:resolved.model})});
        assert.equal(decision.selectedHarnessId,id);
        const prepared=captured.at(-1);
        assert.equal(prepared.modelProvider.endpointOverrides, 'present');
        assert.equal(original(prepared).supported,true);
        const negativePatches = [
          { api: undefined }, { api: 'openai-responses' },
          { baseUrl: undefined }, { baseUrl: 'https://api.anthropic.com' },
          { requestTransportOverrides: 'present' }, { endpointOverrides: undefined },
          { preparedAuth: undefined }, { preparedAuth: { source: 'none', requirement: 'subscription' } },
          { preparedAuth: { source: 'direct', requirement: 'subscription' } },
          { preparedAuth: { source: 'profile', requirement: 'subscription' } },
          { preparedAuth: { source: 'harness', requirement: 'api-key' } },
          { preparedAuth: { source: 'harness' } },
          { runtimePolicy: undefined }, { runtimePolicy: { compatibleIds: [] } },
          { request: { auth: { mode: 'none' } } }, { request: { proxy: {} } },
          { request: { tls: {} } }, { request: { allowPrivateNetwork: false } },
          { request: { allowPrivateNetwork: true } },
        ];
        for (const patch of negativePatches) assert.equal(original({...prepared,modelProvider:{...prepared.modelProvider,...patch}}).supported,false);
        assert.equal(original({...prepared,providerOwnerStatus:'ambiguous'}).supported,false);
        assert.equal(original({...prepared,modelId:'claude-opus-4-6'}).supported,false);
        console.log('PASS actual prepared model/auth/selection; 21 fail-closed negative controls retained');
        const { resolveEmbeddedRunModelSetup } = await native('src/agents/embedded-agent-runner/run/model-setup.ts');
        const { prepareEmbeddedRunTransport } = await native('src/agents/embedded-agent-runner/run/runtime-preparation.ts');
        const { prepareSystemAgentRunAdmission } = await native('src/agents/admitted-run-context.ts');
        const snapshot = {
          catalogOwner: undefined, agentId: 'main', agentDir: root, workspaceDir: root,
          activeProjectKeys: [], config, observationConfig: config, isCurrent: () => true,
          authModes: {}, metadataSnapshot, pluginRegistry: selected, allowGatewaySubagentBinding: false,
          modelCatalog: { entries: [], routeVariants: [] }, configuredRuntimeModels: [],
          findConfiguredRuntimeModel: () => undefined, inlineProviderModels: [],
          preparedStaticProviderCatalog: cold, createStores: () => stores,
        };
        const runParams = { config, agentId:'main', sessionId:'offline-preparation', runId:'offline-preparation',
          workspaceDir:root, prompt:'Synthetic preparation only', timeoutMs:1000 };
        const input = { assertCurrent:()=>{}, runParams, provider:id, modelId:'claude-sonnet-4-6',
          agentDir:root, workspaceDir:root, globalLane:'test', hookRunner:undefined,
          hookContext:{sessionId:runParams.sessionId,workspaceDir:root}, preparedModelRuntime:snapshot };
        captured.length=0;
        const setup=await resolveEmbeddedRunModelSetup({...input,onHooksResolved:()=>{}});
        assert.equal(setup.agentHarness,harness);
        assert.equal(setup.model.api,'anthropic-messages');
        assert.equal(captured.length,0,'Provisional ownership must not ask final supports on incomplete facts');
        const admission=prepareSystemAgentRunAdmission(config,runParams.runId,'main','offline-preparation');
        let runtime;
        try {
          runtime=await prepareEmbeddedRunTransport({...input,runParams:{...runParams,preparedRunAdmission:admission},
            markStartupStage:()=>{},notifyExecutionPhase:()=>{},fallbackConfigured:false});
          const actual=runtime.snapshot();
          assert.equal(actual.agentHarness,harness);
          assert.equal(actual.activePreparedAuthPlan.harnessAuthProvider,id);
          assert.ok(captured.length>0,'Actual preparation must always run final supports');
          for(const ctx of captured) {
            assert.equal(ctx.modelProvider.api,'anthropic-messages');
            assert.equal(ctx.modelProvider.baseUrl,'https://claude-native.invalid');
            assert.deepEqual(ctx.modelProvider.preparedAuth,{source:'harness',requirement:'subscription'});
            assert.equal(original(ctx).supported,true);
          }
          assert.equal(actual.thinkLevel,'off','Real default thinking must be supported');
          console.log('PASS actual model-setup -> runtime preparation -> auth plan -> final supports; default thinking off');
          for (const patch of [{api:undefined},{preparedAuth:undefined},{runtimePolicy:undefined},{requestTransportOverrides:'present'}]) {
            assert.throws(()=>resolveAgentHarnessSelectionDecision({provider:id,modelId:'claude-sonnet-4-6',config,
              agentHarnessId:id,preparedModelProvider:true,modelProvider:{...projectPreparedModelProvider({plan:actual.activePreparedAuthPlan,model:actual.effectiveModel}),...patch}}),/does not support/);
          }
          console.log('PASS final selector rejects malformed prepared API/auth/policy/overrides even with persisted pin');

        } finally { runtime?.stopRuntimeAuthRefreshTimer(); admission.close(); }

        // Exercise the real run entry, not just hand-built support facts. The
        // copied plugin blocks the external SDK boundary above; no native login,
        // process or inference can occur. Production config/state are not used.
        const { runEmbeddedAgentEntry } = await native('src/agents/embedded-agent-runner/run-entry.ts');
        const { setRuntimeConfigSnapshot } = await native('src/config/runtime-snapshot.ts');
        setRuntimeConfigSnapshot(config);
        assert.equal(existsSync(boundaryReceipt), false, 'No catalog or preparation preflight may precede the real entry');
        const { createUserTurnTranscriptRecorder, buildRunUserTurnIdempotencyKey } = await native('src/sessions/user-turn-transcript.ts');
        const { upsertSessionEntryCore, loadSessionEntry, loadTranscriptEvents } = await native('src/config/sessions/session-accessor.ts');
        const entryTarget = {agentId:'main',sessionId:'offline-native-entry',sessionKey:'agent:main:subagent:offline-native-entry',storePath:join(root,'openclaw-agent.sqlite')};
        await upsertSessionEntryCore(entryTarget, {sessionId:entryTarget.sessionId,updatedAt:1,activeWriterRunId:'offline-native-entry'});
        const recorder = createUserTurnTranscriptRecorder({
          input:{text:'Offline route boundary only',timestamp:2,idempotencyKey:buildRunUserTurnIdempotencyKey('offline-native-entry')},
          target:{...entryTarget,sessionEntry:loadSessionEntry(entryTarget)},
        });
        const fullAdmission = prepareSystemAgentRunAdmission(config,'offline-native-entry','main','offline-native-entry');
        let entryOutcome;
        try {
          entryOutcome = await runEmbeddedAgentEntry({
            preparedRunAdmission:fullAdmission,
            selection:{cfg:config,provider:id,model:'claude-sonnet-4-6',agentDir:root,fallbacksOverride:[]},
            identity:{agentId:'main',sessionId:'offline-native-entry',runId:'offline-native-entry'},
            harness:{workspaceDir:root,preparation:{kind:'direct'},resolveRuntimeOverride:()=>undefined},
            behavior:{kind:'command-rpc',hasCommittedSideEffect:()=>false},
            sessionOverride:{kind:'preserve'},
            runCandidate:async(provider,model,options)=>{
              const {runAgentAttempt}=await native('src/agents/command/attempt-execution.ts');
              const {getAgentEventLifecycleGeneration}=await native('src/infra/agent-events.ts');
              return runAgentAttempt({...options,cfg:config,providerOverride:provider,modelOverride:model,originalProvider:provider,
                sessionAgentId:'main',sessionId:entryTarget.sessionId,sessionKey:entryTarget.sessionKey,
                sessionFile:join(root,'session.jsonl'),sessionTarget:entryTarget,sessionEntry:loadSessionEntry(entryTarget),
                workspaceDir:root,agentDir:root,body:'Offline route boundary only',resolvedThinkLevel:'off',timeoutMs:10_000,
                runId:'offline-native-entry',lifecycleGeneration:getAgentEventLifecycleGeneration(),
                opts:{},runContext:{},spawnedBy:undefined,messageChannel:undefined,skillsSnapshot:undefined,
                resolvedVerboseLevel:undefined,onAgentEvent:()=>{},authProfileProvider:id,pluginsEnabled:true,metadataSnapshot,
                preparedRunAdmission:fullAdmission,userTurnTranscriptRecorder:recorder,sessionHasHistory:false});
            },
          });
        } catch (error) { entryOutcome = String(error); } finally { fullAdmission.close(); }
        console.log('REAL_ENTRY_BOUNDARY '+JSON.stringify(entryOutcome));
        // Transport correctly withholds raw SDK errors. The I/O fixture, not
        // the sanitized error text, proves the exact boundary was reached.
        assert.deepEqual(readFileSync(boundaryReceipt, 'utf8').trim().split('\n').map(line => JSON.parse(line)), [{name:'prepareSdkPreflight',caller:'native-catalog'},{name:'prepareSdkPreflight',caller:'sdk-transport'}],
          'Exactly one catalog probe and blocked execution preflight, whether catalog readiness succeeds or fails');
        assert.match(JSON.stringify(entryOutcome), /SDK attempt failed/);
        assert.equal(recorder.hasPersisted(), true, 'Canonical current input must be durably recorded before SDK admission');
        const receipt = recorder.getAdmissionReceipt();
        assert.ok(receipt, 'Native canonical admission receipt must exist');
        const events = await loadTranscriptEvents(entryTarget);
        assert.equal(events.filter(event => event.type === 'message' && event.message?.role === 'user' && event.message.content === 'Offline route boundary only').length, 1,
          'The real canonical transcript must contain the current user input exactly once');
        console.log('PASS actual embedded run entry reaches only the blocked SDK boundary; canonical receipt and exactly-once current user verified');
        harness.supports=original;
      });
      console.log('PASS preparation regression; no native dispatch or production readiness claim');
    } finally {
      if (selected && selected !== initial) await disposePluginRegistryInstances(selected);
      await disposePluginRegistryInstances(initial);
    }
  }
  console.log('PASS real command entry; catalogReady=' + process.env.OPENCLAW_TEST_NATIVE_CATALOG_READY + '; SDK preflight blocked; no production mutation or native inference');
}
