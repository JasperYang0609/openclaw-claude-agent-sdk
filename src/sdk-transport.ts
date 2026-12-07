import { createHash } from "node:crypto";
import { getClaudeNativeModelDefinitions, isSupportedClaudeNativeModel } from "./provider.js";
import { resolveClaudeThinking, SdkReasoningPresentation } from "./claude-thinking.js";
import { assertProjectedTextMedia, currentTurnContent, projectCurrentImages } from "./current-images.js";
import { prepareHostTurnBridge, supportsHostConfiguredMcp } from "./host-turn.js";
import { query, resolveSettings, type Options, type Query, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { prepareSdkPreflight, consumeSdkPreflight, verifySdkPreflightAccount, verifiedSdkSpawn, verifiedNativeAccountIdentityFingerprint, type VerifiedSdkPreflight } from "./sdk-preflight.js";
import { hasPinnedPrivacyPlugin, NATIVE_ISOLATION_SETTINGS } from "./native-isolation.js";
import { buildClaudeHostContext, projectCanonicalHistory, type HistoryCheckpoint, type HostContextDependencies } from "./host-context.js";
import { ClaudeNativeError } from "./errors.js";
import { ClaudeNativeSdkError, ClaudeNativeSettledError, sdkAssistantFailure, sdkIteratorFailure, sdkResultFailure, type ClaudeSdkFailureCode } from "./sdk-errors.js";
import { assertClaudeOAuthAttemptBoundary, buildClaudeRuntimeEnvironment } from "./auth-guard.js";
import type { AgentHarnessAttemptResult } from "./host-types.js";
import type { ClaudeRuntimeTransport, ClaudeTransportResult } from "./transport.js";

export type SdkTransportOptions = {
  executable: string;
  model: string;
  models?: readonly string[];
  contextDependencies?: HostContextDependencies;
  fixtureAccountIdentity?: string;
  // Explicit code-owned offline fixture seams, NOT admission or isolation evidence.
  query?: typeof query;
  resolveSettings?: typeof resolveSettings;
};
function blocked(message: string, preDispatch = true): ClaudeNativeError {
  return new ClaudeNativeError({ code: "approval_denied", message, preDispatch, sideEffectsStarted: !preDispatch });
}

/** The resolver has no env parameter; never compare a different parent's cascade. */
export function assertSettingsEnvironmentMatches(child: NodeJS.ProcessEnv, parent: NodeJS.ProcessEnv = process.env): void {
  const names = new Set([...Object.keys(parent), ...Object.keys(child)]);
  for (const name of names) {
    if (/^(CLAUDE_|ANTHROPIC_|USE_)/.test(name) || ["HOME", "USERPROFILE", "USER", "LOGNAME", "PATH", "TMPDIR", "TMP", "TEMP", "SYSTEMROOT", "LOCALAPPDATA", "APPDATA", "PROGRAMDATA", "XDG_CONFIG_HOME"].includes(name)) {
      if (parent[name] !== child[name]) throw blocked("Settings resolver and child environment/config root differ");
    }
  }
}

export function isKnownSubscription(value: unknown): boolean {
  return typeof value === "string" && new Set(["pro", "max", "team", "enterprise", "claude pro", "claude max", "claude team", "claude enterprise"]).has(value.trim().toLowerCase());
}

/** Real SDK transport; full transcript/tool turns remain gated on typed host primitives. */
export function createSdkTransport(config: SdkTransportOptions): ClaudeRuntimeTransport {
  if (!/^claude-[a-z0-9.-]+$/.test(config.model) || !config.executable.startsWith("/")) {
    throw blocked("An absolute executable and concrete Claude model are required");
  }
  if (config.models && (!Array.isArray(config.models) || !config.models.length || config.models.some(id => !isSupportedClaudeNativeModel(id)))) {
    throw blocked("Only verified exact Claude models may be admitted");
  }
  const admittedModels = new Set(config.models ?? [config.model]);
  type Active = { cancel: () => void; done: Promise<void> };
  const active = new Map<string, Active>();
  let disposed = false;
  let cleanupUncertain = false;
  const resumeStates = new Map<string, { nativeId: string; identity: string; source: object; policy: string; history: HistoryCheckpoint }>();
  const resetEpochs = new Map<string, number>();
  return {
    nativeModelPolicySupport: "exact",
    conversationToolPolicySupport: "exact",
    async runAttempt({ params, env, resumeNativeSessionId }): Promise<ClaudeTransportResult> {
      const model = params.modelId;
      assertClaudeOAuthAttemptBoundary(params);
      let safeEnv = buildClaudeRuntimeEnvironment(env);
      const fixture = !!config.query && config.query !== query && !!config.resolveSettings && config.resolveSettings !== resolveSettings;
      if (fixture) assertSettingsEnvironmentMatches(safeEnv);
      if (disposed || active.has(params.sessionId)) throw blocked("Transport unavailable or busy");
      if (params.provider !== params.model.provider) throw blocked("Provider mismatch");
      const modelDefinition = getClaudeNativeModelDefinitions().find(entry => entry.id === model);
      if (!admittedModels.has(model) || params.model.id !== model || !modelDefinition?.contextWindow) throw blocked("Exact model mismatch");
      const thinking = resolveClaudeThinking(params, model);
      // Unsupported modalities/runtime features reject before creating a native process.
      const currentImages = projectCurrentImages(params);
      if (currentImages.length && !isSupportedClaudeNativeModel(model)) throw blocked("Image input is unsupported for this native model");
      assertProjectedTextMedia(params.media);
      const canonical = !!params.hostCapabilities?.prepareTranscript && !!params.hostCapabilities?.appendAssistantMessage && !!params.hostCapabilities?.readTurnSnapshot;
      // OpenClaw 2026.12.3 supplies its pass-through legacy engine on normal
      // durable turns. Canonical host APIs still own persistence and history;
      // custom engines remain unsupported rather than silently ignored.
      if (params.sandbox || params.continuation ||
          (params.contextEngine && (params.contextEngine.info.id !== "legacy" || !canonical)) || params.explicitSkillSelections?.length ||
          (params.fastMode !== undefined && params.fastMode !== false) || params.streamParams !== undefined ||
          params.clientTools?.length || params.swarmOutputSchema ||
          params.sessionManager || params.contextWindow !== undefined ||
          (params.transcriptPrompt !== undefined && params.transcriptPrompt !== params.prompt)) {
        throw blocked("Unsupported thinking, request parameters, media or context-engine mode");
      }
      if (Object.keys(params.toolOverrides?.skills ?? {}).length) {
        throw blocked("Session skill override projection is unsupported");
      }
      if ((Object.keys(params.config?.mcp?.servers ?? {}).length || Object.keys(params.toolOverrides?.mcpServers ?? {}).length ||
          Object.keys(params.toolOverrides?.mcpToolsDeny ?? {}).length) && !supportsHostConfiguredMcp(params.hostCapabilities)) {
        throw blocked("Host-owned configured MCP capability unavailable");
      }
      if (canonical && !params.hostCapabilities.readSettledTurnSnapshot) throw blocked("Typed host captured settlement capability required");
      if (params.sessionFile && !canonical && !fixture) throw blocked("Typed host canonical transcript capability unavailable; refusing to drop history");
      if (!params.disableTools && (!canonical || !params.hostCapabilities.invokeTool)) throw blocked("Typed host full-turn capability required for tools");
      if ((config.contextDependencies || config.fixtureAccountIdentity) && !fixture) throw blocked("Context dependency injection is offline-fixture only");
      if (typeof params.prompt !== "string" || params.prompt.length > 1_000_000 || params.prompt.trimStart().startsWith("/")) {
        throw blocked("Invalid native prompt");
      }
      const host = params.hostCapabilities;
      if (!host || host.kind !== "agent-harness-host-capability" || host.version !== 1 || !host.bindModelExecution) {
        throw blocked("Current host model authority is required");
      }
      host.assertActive();
      const epoch = resetEpochs.get(params.sessionId) ?? 0;
      const retainedSource = host.retainSourceAuthority?.();
      const binding = (() => { try { return host.bindModelExecution!({ provider: params.provider, model }); }
        catch (error) { retainedSource?.release(); throw error; } })();
      // Undefined is the documented no-operator-source branch; assertCurrent still gates dispatch.
      const controller = new AbortController();
      const assertCurrent = () => {
        try { host.assertActive(); retainedSource?.assertCurrent(); binding?.assertCurrent(); if (controller.signal.aborted || signals.some(signal => signal.aborted)) throw Error("inactive"); }
        catch { throw blocked("Host model authority no longer current", !dispatched); }
      };
      let sdk: Query | undefined;
      let dispatched = false;
      let successful = false;
      let pendingResume: Parameters<typeof resumeStates.set>[1] | undefined;
      let bridge: Awaited<ReturnType<typeof prepareHostTurnBridge>> | undefined;
      const settleFailure = async (error: unknown): Promise<ClaudeTransportResult> => {
          const interrupted = controller.signal.aborted || signals.some(signal => signal.aborted);
          controller.abort(); // Fence new model/tool activity before draining captured settlement.
          const snapshot = await host.readSettledTurnSnapshot!();
          // The abort above is our own fence, not evidence of interruption.
          // External signals and the deadline can still win while custody drains.
          const terminal = interrupted || timedOut || signals.some(signal => signal.aborted)
            ? timedOut ? { kind: "timeout" as const, source: "runtime" as const, phase: "prompt" as const, aborted: true as const }
              : { kind: "aborted" as const, source: params.abortSignal?.aborted ? "external" as const : "runtime" as const }
            : { kind: "failed" as const, source: "prompt" as const, error: new ClaudeNativeSettledError(error) };
          const result: AgentHarnessAttemptResult & { errorPresentation?: { message: string } } = Object.assign(snapshot, {
            terminal, sessionIdUsed: params.sessionId, agentHarnessId: "ansai-claude-native",
            runtimeModelSelection: { provider: params.provider, model },
            assistantTexts: [], lastAssistant: undefined, currentAttemptAssistant: undefined,
            cloudCodeAssistFormatError: false,
            replayMetadata: { replaySafe: false, hadPotentialSideEffects: true },
            itemLifecycle: { startedCount: 1, completedCount: 0, activeCount: 0 },
          });
          // Final presentation only: diagnostic Error stays neutral for retry classifiers.
          // A captured snapshot may be reused when cancellation wins during cleanup.
          if (terminal.kind === "failed") result.errorPresentation = { message: terminal.error.nativeFailure.message };
          else delete result.errorPresentation;
          return { result };
      };
      const cleanups: ((reason: string) => Promise<void>)[] = [];
      let timedOut = false;
      let cancellationRequested = false;
      let rejectAbort!: (reason: Error) => void;
      const abortPromise = new Promise<never>((_, reject) => { rejectAbort = reject; });
      void abortPromise.catch(() => {});
      const cancel = () => {
        cancellationRequested = true;
        controller.abort();
        // Public close() returns void. It only initiates asynchronous cleanup.
        try { sdk?.close(); } catch { /* the bounded drain below determines cleanup */ }
        rejectAbort(new ClaudeNativeError({ code: timedOut ? "timeout" : "cancelled", message: timedOut ? "SDK attempt timed out" : "SDK attempt cancelled", preDispatch: !dispatched, sideEffectsStarted: dispatched }));
      };
      const race = async <T>(p: Promise<T>): Promise<T> => {
        const value = await Promise.race([p, abortPromise]);
        assertCurrent();
        return value;
      };
      const signals = [params.abortSignal, binding?.signal, retainedSource?.signal].filter((s): s is AbortSignal => !!s);
      let finish!: () => void;
      const done = new Promise<void>(resolve => { finish = resolve; });
      active.set(params.sessionId, { cancel, done });
      for (const signal of signals) signal.addEventListener("abort", cancel, { once: true });
      // Respect the admitted host deadline; clamp only to Node's timer range.
      const timeout = Number.isFinite(params.timeoutMs) && params.timeoutMs > 0 ? Math.min(params.timeoutMs, 2_147_483_647) : 60_000;
      const timer = setTimeout(() => { timedOut = true; cancel(); }, timeout);
      try {
        if (signals.some(s => s.aborted)) { cancel(); await abortPromise; }
        assertCurrent();
        const prior = resumeStates.get(params.sessionId);
        const transcript = canonical ? await race(host.prepareTranscript!()) : undefined;
        if (!params.disableTools) bridge = await race(prepareHostTurnBridge(params, controller.signal, cleanup => cleanups.push(cleanup)));
        const finalizedParams = params.finalizePromptForResolvedTools ? { ...params, prompt: params.finalizePromptForResolvedTools({ prompt: params.prompt, messageToolAvailable: !!bridge?.schemas.some(tool => tool.name === "message") }) } : params;
        let context = await race(buildClaudeHostContext(finalizedParams, transcript ? transcript.messages.slice(0, transcript.prePromptMessageCount) : [], config.contextDependencies, prior?.history, bridge?.schemas.map(tool => tool.name)));
        if (context.toolsAllow) bridge?.restrict(context.toolsAllow);
        // Host history uses bare labels; the SDK requires the exact admitted MCP names.
        if (bridge) context.systemPrompt = [context.systemPrompt,
          "SDK tool routing: host tool names in instructions/history are labels, not callable SDK names. Call only the exact names below (mcp__openclaw_host__ prefix included). Do not call bare host tool names or native tools. Available SDK tool names: " + JSON.stringify(bridge.allowedTools),
        ].filter(Boolean).join("\n\n");
        let proof: VerifiedSdkPreflight | undefined;
        const scope = { executable: config.executable, cwd: params.workspaceDir, env };
        if (fixture) {
          const settings = await race(config.resolveSettings!({ cwd: params.workspaceDir, settingSources: [] }));
          if (Object.keys(settings.effective).length || settings.sources.some(source => Object.keys(source.settings).length)) throw blocked("Ambient managed settings are unsupported");
        } else {
          if (config.query || config.resolveSettings) throw blocked("Mixed real/fixture SDK dependencies are unsupported");
          proof = await race(prepareSdkPreflight({ ...scope, signal: controller.signal }));
          safeEnv = consumeSdkPreflight(proof, scope);
        }
        const policy = createHash("sha256").update(JSON.stringify({ system: context.systemPrompt, schemas: bridge?.schemas ?? [],
          model, thinking: thinking.options, reasoning: thinking.mode,
          config: params.config, workspace: params.workspaceDir, agent: params.agentId, sessionKey: params.sessionKey, sessionFile: params.sessionFile,
          disableTools: params.disableTools, toolBindings: params.toolBindings, exec: params.execOverrides, toolAllow: params.toolsAllow, conversationToolPolicy: params.conversationToolPolicy, permissionMode: params.permissionMode, sessionRoot: params.sessionRoot, toolOverrides: params.toolOverrides, requireWorkspaceOnly: params.requireWorkspaceOnly })).digest("hex");
        const identity = proof ? verifiedNativeAccountIdentityFingerprint(proof) : fixture ? config.fixtureAccountIdentity : undefined;
        const source = retainedSource?.sourceIdentity;
        const projection = transcript ? projectCanonicalHistory(transcript.messages.slice(0, transcript.prePromptMessageCount), prior?.history) : undefined;
        const compatible = !!prior && !!identity && !!source && prior.identity === identity && prior.source === source && prior.policy === policy && projection?.resumeCompatible;
        const nativeResume = canonical ? (compatible ? prior.nativeId : undefined) : resumeNativeSessionId;
        if (!compatible) context.turnInput = context.fullTurnInput;
        let releasePrompt!: () => void;
        const promptGate = new Promise<void>(resolve => { releasePrompt = resolve; });
        async function* prompt(): AsyncGenerator<SDKUserMessage> {
          await race(promptGate);
          assertCurrent();
          params.userTurnTranscriptRecorder?.markSentToProvider?.();
          dispatched = true;
          yield { type: "user", session_id: "", parent_tool_use_id: null, message: { role: "user", content: currentTurnContent(context.turnInput, currentImages) } };
        }
        const options: Options = {
          pathToClaudeCodeExecutable: config.executable,
          ...(proof ? { extraArgs: { "safe-mode": null, "disable-slash-commands": null }, spawnClaudeCodeProcess: verifiedSdkSpawn(proof, scope, assertCurrent) } : {}),
          model, cwd: params.workspaceDir, env: safeEnv,
          settingSources: [], settings: NATIVE_ISOLATION_SETTINGS,
          tools: [], allowedTools: bridge?.allowedTools ?? [],
          ...(bridge ? {} : { disallowedTools: ["*"] }),
          mcpServers: bridge ? { openclaw_host: bridge.server } : {}, strictMcpConfig: true,
          skills: [], plugins: [], hooks: {}, agents: {}, permissionMode: bridge ? "default" : "dontAsk",
          canUseTool: bridge?.canUseTool ?? (async () => ({ behavior: "deny", message: "Zero-tool boundary" })),
          maxTurns: bridge ? 32 : 1, ...thinking.options, includePartialMessages: true, abortController: controller,
          systemPrompt: context.systemPrompt,
          ...(nativeResume ? { resume: nativeResume } : {}),
        };
        if (fixture) assertSettingsEnvironmentMatches(safeEnv);
        assertCurrent(); // Immediately before the SDK can spawn a process.
        sdk = (config.query ?? query)({ prompt: prompt(), options });
        const account = await race(sdk.accountInfo());
        if (proof) verifySdkPreflightAccount(proof, account);
        else if (account.apiKeySource !== "none" || account.apiProvider !== "firstParty" || !isKnownSubscription(account.subscriptionType)) {
          throw blocked("SDK account is not a verified first-party subscription OAuth route");
        }
        assertCurrent(); releasePrompt();
        let sessionId: string | undefined;
        let text = "";
        const streamReasoning = thinking.mode === "stream" && thinking.options.thinking?.type !== "disabled" &&
          !params.suppressLiveStreamOutput && !!params.onReasoningStream;
        const reasoning = new SdkReasoningPresentation(thinking.includeSummary,
          streamReasoning ? payload => { assertCurrent(); return race(Promise.resolve(params.onReasoningStream!(payload))); } : undefined,
          streamReasoning ? () => { assertCurrent(); return race(Promise.resolve(params.onReasoningEnd?.())); } : undefined);
        let contextUsage: NonNullable<NonNullable<AgentHarnessAttemptResult["lastAssistant"]>["usage"]["contextUsage"]> = { state: "unavailable" };
        let init = false;
        let assistantFailure: ClaudeSdkFailureCode | undefined;
        let result: Extract<Awaited<ReturnType<Query["next"]>>["value"], { type: "result" }> | undefined;
        const iterator = sdk[Symbol.asyncIterator]();
        for (;;) {
          const next = await race(iterator.next().catch(error => { throw sdkIteratorFailure(error); })); // includes the final EOF authority check
          if (next.done) break;
          const msg = next.value;
          if (msg.type === "assistant" && msg.parent_tool_use_id === null) assistantFailure = sdkAssistantFailure(msg, sessionId);
          if (msg.type === "stream_event" && msg.parent_tool_use_id == null && msg.event.type === "message_start") assistantFailure = undefined;
          if ((msg.type === "assistant" || msg.type === "stream_event") && !init) throw blocked("SDK stream arrived before initialization", false);
          // SDK error assistants are diagnostics, not public reasoning. Keep
          // consuming: native retries can still produce a valid final success.
          if (msg.type !== "assistant" || msg.error === undefined) await race(reasoning.observe(msg));
          if (msg.type === "assistant" && msg.parent_tool_use_id == null) {
            // SDK result usage is cumulative across tool/model iterations. Only the
            // final provider message is evidence of the current context window.
            contextUsage = { state: "unavailable" };
            const usage = msg.message.usage;
            if (usage) {
              const counters = [usage.input_tokens, usage.output_tokens,
                usage.cache_read_input_tokens ?? 0, usage.cache_creation_input_tokens ?? 0];
              if (!counters.every(value => Number.isSafeInteger(value) && value >= 0)) throw blocked("Invalid SDK context usage", false);
              const promptTokens = counters[0]! + counters[2]! + counters[3]!;
              const totalTokens = promptTokens + counters[1]!;
              if (!Number.isSafeInteger(totalTokens)) throw blocked("Invalid SDK context usage", false);
              contextUsage = { state: "available", promptTokens, totalTokens };
            }
          }
          if (msg.type === "system" && msg.subtype === "init") {
            if (msg.apiKeySource !== "none" || msg.model !== model || msg.tools.some((name: string) => !bridge?.allowedTools.includes(name)) ||
                (bridge ? msg.mcp_servers.length !== 1 || msg.mcp_servers[0]?.name !== "openclaw_host" || msg.mcp_servers[0]?.status !== "connected" : msg.mcp_servers.length !== 0) || !hasPinnedPrivacyPlugin(msg.plugins) || msg.skills.length) throw blocked("SDK initialization violated isolation or model route: " + JSON.stringify({ sourceNone: msg.apiKeySource === "none", modelMatches: msg.model === model, tools: msg.tools.length, mcp: msg.mcp_servers.length, plugins: Array.isArray(msg.plugins) ? msg.plugins.length : null, skills: msg.skills.length }), !dispatched);
            sessionId = msg.session_id; init = true;
          } else if (msg.type === "stream_event" && msg.event.type === "message_start") {
            if (!init) throw blocked("SDK stream arrived before initialization", false);
            text = "";
            if (!params.suppressLiveStreamOutput) await race(Promise.resolve(params.onAssistantMessageStart?.()));
          } else if (msg.type === "stream_event" && msg.event.type === "content_block_delta" && msg.event.delta.type === "text_delta") {
            if (!init) throw blocked("SDK stream arrived before initialization", false);
            text += msg.event.delta.text;
            if (text.length > 32_000) throw blocked("SDK output exceeded bound", false);
            if (!params.suppressLiveStreamOutput && !thinking.includeSummary) await race(Promise.resolve(params.onPartialReply?.({ text })));
          } else if (msg.type === "assistant" && msg.message.content.some((b: { type: string }) => b.type === "tool_use" || b.type === "server_tool_use")) {
            for (const block of msg.message.content) {
              if (block.type === "server_tool_use" || (block.type === "tool_use" && !bridge?.allowedTools.includes(block.name))) throw blocked("Unexpected SDK tool activity", false);
            }
          } else if (msg.type === "result") {
            result = msg;
          }
        }
        assertCurrent();
        if (!init || !sessionId || !result || result.subtype !== "success" || result.is_error !== false ||
          (result.terminal_reason !== undefined && result.terminal_reason !== "completed") || result.session_id !== sessionId) {
          throw sdkResultFailure(result, init ? sessionId : undefined, assistantFailure);
        }
        text = reasoning.finalText(result.result);
        if (text.length > 32_000) throw blocked("SDK output exceeded bound", false);
        const input = result.usage.input_tokens, output = result.usage.output_tokens;
        const cacheRead = result.usage.cache_read_input_tokens ?? 0, cacheWrite = result.usage.cache_creation_input_tokens ?? 0;
        if (![input, output, cacheRead, cacheWrite].every(value => Number.isSafeInteger(value) && value >= 0)) throw blocked("Invalid SDK usage", false);
        host.reportOutputTokens?.(output);
        assertCurrent();
        const timestamp = Date.now();
        const tokenUsage = { input, output, cacheRead, cacheWrite,
          total: input + output + cacheRead + cacheWrite, contextUsage };
        const assistant: NonNullable<AgentHarnessAttemptResult["lastAssistant"]> = {
          role: "assistant", content: [{ type: "text", text }], api: params.model.api,
          provider: params.provider, model, stopReason: "stop", timestamp,
          usage: { input, output, cacheRead, cacheWrite, contextUsage, totalTokens: tokenUsage.total,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
        };
        const assistantId = "final";
        if (canonical) {
          const request = { id: assistantId, text, tokenUsage };
          await race(host.appendAssistantMessage!(request));
        }
        const snapshot = canonical ? await race(host.readTurnSnapshot!()) : undefined;
        const canonicalAssistant = snapshot ? [...snapshot.messagesSnapshot].reverse().find(message => message.role === "assistant") : undefined;
        if (canonical && (!canonicalAssistant || canonicalAssistant.role !== "assistant")) throw blocked("Canonical assistant append missing from snapshot", false);
        if (snapshot && identity && source && (resetEpochs.get(params.sessionId) ?? 0) === epoch) {
          pendingResume = { nativeId: sessionId, identity, source, policy, history: projectCanonicalHistory(snapshot.messagesSnapshot).checkpoint };
        }
        successful = true;
        return { nativeSessionId: sessionId, result: Object.assign(snapshot ?? {
          messagesSnapshot: [{ role: "user" as const, content: params.prompt, timestamp }, assistant],
          toolMetas: [], didSendViaMessagingTool: false, messagingToolSentTexts: [], messagingToolSentMediaUrls: [], messagingToolSentTargets: [],
        }, {
          terminal: { kind: "ok" as const }, sessionIdUsed: params.sessionId,
          agentHarnessId: "ansai-claude-native", runtimeModelSelection: { provider: params.provider, model },
          contextTokens: modelDefinition.contextWindow, contextTokensSource: "resolved-v1" as const,
          // Canonical host snapshot and assistant custody take precedence over fixture fallback.
          assistantTexts: [text], lastAssistant: canonicalAssistant?.role === "assistant" ? canonicalAssistant : assistant,
          ...(canonical ? { assistantTranscriptOwned: true, assistantTranscriptIdempotencyKey: "harness:" + params.runId + ":assistant:" + assistantId } : {}),
          cloudCodeAssistFormatError: false,
          replayMetadata: { replaySafe: false, hadPotentialSideEffects: true },
          itemLifecycle: { startedCount: 1, completedCount: 1, activeCount: 0 },
          attemptUsage: tokenUsage,
        }) };
      } catch (error) {
        resumeStates.delete(params.sessionId);
        if (dispatched && canonical && host.readSettledTurnSnapshot) return await settleFailure(error);
        if (error instanceof ClaudeNativeSdkError) throw new ClaudeNativeSettledError(error);
        if (error instanceof ClaudeNativeError) throw error;
        throw new ClaudeNativeError({ code: "unknown", message: "SDK attempt failed (details withheld)", preDispatch: !dispatched, sideEffectsStarted: dispatched });
      } finally {
        clearTimeout(timer);
        for (const signal of signals) signal.removeEventListener("abort", cancel);
        rejectAbort(blocked("SDK attempt closed", !dispatched));
        let drained = !sdk;
        try {
          if (sdk) {
            try { sdk.close(); } catch { /* still attempt the authoritative public drain */ }
            // Query.return(), unlike its iterator's return(), awaits SDK cleanup.
            // SDK itself bounds subprocess waitForExit at 2s; that is NOT proof of exit.
            let drainTimer: ReturnType<typeof setTimeout> | undefined;
            try {
              await Promise.race([
                sdk.return(undefined).catch(() => { throw blocked("SDK cleanup drain uncertain", !dispatched); }),
                new Promise<never>((_, reject) => { drainTimer = setTimeout(() => reject(blocked("SDK cleanup drain uncertain", !dispatched)), 3000); }),
              ]);
              drained = true;
            } finally { clearTimeout(drainTimer); }
          }
          if (bridge || cleanups.length) {
            drained = false;
            let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
            try {
              await Promise.race([
                (async () => { if (bridge) await bridge.close(); for (const cleanup of cleanups.reverse()) await cleanup(successful ? "completed" : "failed"); })(),
                new Promise<never>((_, reject) => { cleanupTimer = setTimeout(() => reject(blocked("Host MCP cleanup uncertain", !dispatched)), 3000); }),
              ]);
              drained = true;
            } finally { clearTimeout(cleanupTimer); }
          }
          if (!successful && dispatched && canonical && (cancellationRequested || signals.some(signal => signal.aborted))) {
            return await settleFailure(undefined);
          }
          if (successful) {
            try { assertCurrent(); } catch (error) {
              successful = false; resumeStates.delete(params.sessionId);
              if (canonical && host.readSettledTurnSnapshot) return await settleFailure(error);
              throw error;
            } // no stale success after awaited settlement
            if (pendingResume && (resetEpochs.get(params.sessionId) ?? 0) === epoch) {
              if (!resumeStates.has(params.sessionId) && resumeStates.size >= 5000) { const oldest = resumeStates.keys().next().value; if (oldest) resumeStates.delete(oldest); }
              resumeStates.set(params.sessionId, pendingResume);
            }
          }
        } finally {
          controller.abort();
          try {
            if (drained) { active.delete(params.sessionId); resetEpochs.delete(params.sessionId); binding?.release(); retainedSource?.release(); }
            else { cleanupUncertain = true; disposed = true; } // retain lock/binding, prohibit reentry
          } finally { finish(); }
        }
      }
    },
    cancel(sessionId) { active.get(sessionId)?.cancel(); },
    resetSession(id) { resumeStates.delete(id); if (active.has(id)) resetEpochs.set(id, (resetEpochs.get(id) ?? 0) + 1); else resetEpochs.delete(id); },
    reset(nativeId) {
      for (const [id, state] of resumeStates) if (state.nativeId === nativeId) { resumeStates.delete(id); resetEpochs.set(id, (resetEpochs.get(id) ?? 0) + 1); }
    },
    async dispose() {
      disposed = true;
      resumeStates.clear();
      const running = [...active.values()];
      for (const entry of running) entry.cancel();
      await Promise.all(running.map(entry => entry.done));
      if (cleanupUncertain) throw blocked("SDK cleanup drain uncertain; transport quarantined");
    },
  };
}
