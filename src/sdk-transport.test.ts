import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { testHostCapabilities } from "./test-host-context.js";
import type { AgentMessage, AnyAgentTool } from "openclaw/plugin-sdk/agent-harness-runtime";
import { hostContextDependencies as contextDependencies } from "./test-host-context.js";
import { afterAll, describe, it, expect, vi } from "vitest";
import type { AccountInfo, Query, SDKMessage, SDKSystemMessage, SDKResultSuccess, SDKResultError, SDKAssistantMessage, SDKAssistantMessageError, query, resolveSettings } from "@anthropic-ai/claude-agent-sdk";
import { AbortError } from "@anthropic-ai/claude-agent-sdk";
import type { AgentHarnessAttemptParams } from "./host-types.js";
import { buildClaudeRuntimeEnvironment } from "./auth-guard.js";
import { assertSettingsEnvironmentMatches, isKnownSubscription, createSdkTransport } from "./sdk-transport.js";
import { CLAUDE_NATIVE_BASE_URL, CLAUDE_NATIVE_PROVIDER_ID } from "./constants.js";
import { MAX_REASONING_CHARS } from "./claude-thinking.js";
// Keep offline resolver/child fixtures independent of runner SDK/config overrides.
// Production mismatch guards remain intact; only this test worker is sanitized.
for (const name of Object.keys(process.env)) {
  if (/^(CLAUDE_|ANTHROPIC_|USE_)/.test(name) || ["LOCALAPPDATA", "APPDATA", "PROGRAMDATA", "XDG_CONFIG_HOME"].includes(name)) {
    vi.stubEnv(name, undefined);
  }
}
afterAll(() => vi.unstubAllEnvs());
const env = buildClaudeRuntimeEnvironment(process.env);
const model = "claude-sonnet-4-6";
function params(extra: Partial<AgentHarnessAttemptParams> = {}): AgentHarnessAttemptParams {
  return { sessionId: "host-1", prompt: "Reply OK", modelId: model, provider: CLAUDE_NATIVE_PROVIDER_ID,
    model: { id: model, provider: CLAUDE_NATIVE_PROVIDER_ID, api: "anthropic-messages", baseUrl: CLAUDE_NATIVE_BASE_URL },
    disableTools: true, workspaceDir: "/tmp", timeoutMs: 1000,
    hostCapabilities: { kind: "agent-harness-host-capability", version: 1, assertActive() {},
      bindModelExecution: () => ({ signal: new AbortController().signal, assertCurrent() {}, release() {} }) },
    ...extra } as AgentHarnessAttemptParams;
}
// Native 2.1.328 emits source at runtime although SDKSystemMessage omits it.
const privacyPlugin = { name: "cc-plugin-privacy", path: "builtin", source: "cc-plugin-privacy@builtin" };
const init: SDKSystemMessage = { type: "system", subtype: "init", apiKeySource: "none", model,
  tools: [], mcp_servers: [], plugins: [privacyPlugin], skills: [], session_id: "native-1",
  claude_code_version: "2.1.328", cwd: "/fixture", permissionMode: "dontAsk", slash_commands: [],
  output_style: "default", uuid: "00000000-0000-4000-8000-000000000001" };
const success: SDKResultSuccess = { type: "result", subtype: "success", is_error: false, result: "OK", session_id: "native-1",
  duration_ms: 1, duration_api_ms: 1, num_turns: 1, stop_reason: "end_turn", total_cost_usd: 0,
  modelUsage: {}, permission_denials: [], uuid: "00000000-0000-4000-8000-000000000002",
  usage: { input_tokens: 2, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0,
    cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 0 },
    server_tool_use: { web_fetch_requests: 0, web_search_requests: 0 }, iterations: [],
    inference_geo: "not_available", service_tier: "standard", speed: "standard",
    output_tokens_details: { thinking_tokens: 0 }, fallback_credit: null } };
function assistantError(error: SDKAssistantMessageError): SDKAssistantMessage {
  return { type: "assistant", parent_tool_use_id: null, session_id: "native-1", error,
    uuid: "00000000-0000-4000-8000-000000000003", message: {
      id: "msg-fixture", type: "message", role: "assistant", model,
      content: [{ type: "text", text: "PRIVATE_PROVIDER_BODY", citations: null }],
      usage: success.usage, container: null, context_management: null, diagnostics: null,
      stop_details: null, stop_reason: "end_turn", stop_sequence: null,
    } };
}
const summaryEvents = () => [
  { type: "stream_event", parent_tool_use_id: null, event: { type: "message_start" } },
  { type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } } },
  { type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "Public" } } },
  { type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: " summary" } } },
  { type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "PRIVATE_SIGNATURE" } } },
  { type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_stop", index: 0 } },
  { type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "OK" } } },
  { type: "stream_event", parent_tool_use_id: null, event: { type: "message_stop" } },
  { type: "assistant", parent_tool_use_id: null, message: { content: [{ type: "thinking", thinking: "Public summary", signature: "PRIVATE_SIGNATURE" }, { type: "text", text: "OK" }] } },
];
function fixture(messages: unknown[] = [init, { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "OK" } } }, success], account: AccountInfo = { apiKeySource: "none", apiProvider: "firstParty", subscriptionType: "pro" }, invoke?: (options: NonNullable<Parameters<typeof query>[0]["options"]>) => Promise<void>, models?: readonly string[]) {
  let submitted = 0; const submittedInputs: unknown[] = [];
  let options: Parameters<typeof query>[0]["options"];
  const close = vi.fn();
  const q = vi.fn(({ prompt, options: o }: Parameters<typeof query>[0]) => {
    options = o;
    const iterator = (async function* () {
      for await (const input of prompt as AsyncIterable<unknown>) { submitted++; submittedInputs.push(input); }
      if (invoke && o) await invoke(o);
      yield* messages as SDKMessage[];
    })();
    return Object.assign(iterator, { accountInfo: async () => account, close, return: async () => ({ done: true, value: undefined }) }) as unknown as Query;
  });
  const transport = createSdkTransport({ executable: "/test/claude", model, ...(models ? { models } : {}), fixtureAccountIdentity: "fixture-account-equality", contextDependencies, query: q, resolveSettings: vi.fn(async () => ({ effective: {}, sources: [], provenance: {} })) });
  return { transport, q, close, submitted: () => submitted, submittedInputs, options: () => options };
}
describe("pinned native plugin isolation", () => {
  it("supplies only fixed three-off privacy-on settings at the query boundary", async () => {
    // An empty stream isolates query-option ownership from init admission.
    const f = fixture([]);
    await expect(f.transport.runAttempt({ params: params(), env })).rejects.toMatchObject({ preDispatch: false });
    expect(f.options()?.settings).toEqual({ disableAllHooks: true, autoMemoryEnabled: false,
      enabledPlugins: {
        "cc-plugin-agents-md@builtin": false,
        "cc-plugin-telemetry@builtin": false,
        "cc-plugin-plugin-authoring@builtin": false,
        "cc-plugin-privacy@builtin": true,
      } });
  });
  it("keeps code-owned settings and plugin decisions immutable", async () => {
    const f = fixture([]);
    await expect(f.transport.runAttempt({ params: params(), env })).rejects.toMatchObject({ preDispatch: false });
    const settings = f.options()?.settings;
    expect(typeof settings).toBe("object");
    expect(Object.isFrozen(settings)).toBe(true);
    expect(Object.isFrozen((settings as { enabledPlugins: object }).enabledPlugins)).toBe(true);
  });
  it("accepts exactly the pinned privacy singleton through terminal settlement", async () => {
    const f = fixture([init, success]);
    const out = await f.transport.runAttempt({ params: params(), env });
    expect(out.result).toMatchObject({ terminal: { kind: "ok" }, assistantTexts: ["OK"] });
    expect(f.close).toHaveBeenCalledOnce();
  });
  it.each([
    ["empty", []], ["missing", undefined], ["null", null],
    ["non-array object", { 0: privacyPlugin, length: 1 }], ["non-array string", "privacy"],
    ["sparse array", new Array(1)], ["null record", [null]], ["primitive record", ["privacy"]], ["array record", [[]]],
    ["missing name", [{ path: "builtin", source: "cc-plugin-privacy@builtin" }]],
    ["missing path", [{ name: "cc-plugin-privacy", source: "cc-plugin-privacy@builtin" }]],
    ["missing source", [{ name: "cc-plugin-privacy", path: "builtin" }]],
    ["wrong name", [{ ...privacyPlugin, name: "cc-plugin-telemetry" }]],
    ["wrong path", [{ ...privacyPlugin, path: "/foreign" }]],
    ["wrong source", [{ ...privacyPlugin, source: "cc-plugin-privacy@foreign" }]],
    ["malformed source", [{ ...privacyPlugin, source: null }]],
    ["extra field", [{ ...privacyPlugin, version: "foreign" }]],
    ["inherited identity", [Object.create(privacyPlugin)]],
    ["other builtin", [{ name: "cc-plugin-telemetry", path: "builtin", source: "cc-plugin-telemetry@builtin" }]],
    ["unknown builtin", [{ name: "future-plugin", path: "builtin", source: "future-plugin@builtin" }]],
    ["duplicate privacy", [privacyPlugin, privacyPlugin]],
    ["extra foreign", [privacyPlugin, { name: "foreign", path: "/foreign", source: "foreign@market" }]],
    ["previous four builtins", [privacyPlugin, ...["agents-md", "telemetry", "plugin-authoring"].map(name => ({ name: `cc-plugin-${name}`, path: "builtin", source: `cc-plugin-${name}@builtin` }))]],
  ])("rejects plugin inventory drift: %s", async (label, plugins) => {
    const frame: Record<string, unknown> = { ...init, plugins };
    if (label === "missing") delete frame.plugins;
    const partial = vi.fn(); const start = vi.fn();
    const f = fixture([frame, success]);
    await expect(f.transport.runAttempt({ params: params({ onPartialReply: partial, onAssistantMessageStart: start }), env }))
      .rejects.toMatchObject({ code: "approval_denied", preDispatch: false, sideEffectsStarted: true });
    expect(partial).not.toHaveBeenCalled(); expect(start).not.toHaveBeenCalled();
    expect(f.close).toHaveBeenCalledOnce();
  });
  it.each([
    ["route", { apiKeySource: "foreign" }], ["model", { model: "claude-opus-5" }],
    ["native tool", { tools: ["Bash"] }], ["deferred tool", { tools: ["DeferredToolPlaceholder"] }],
    ["foreign MCP", { mcp_servers: [{ name: "foreign", status: "connected" }] }],
    ["skill", { skills: ["foreign"] }],
  ])("does not let the privacy singleton excuse %s drift", async (_label, delta) => {
    const f = fixture([{ ...init, ...(delta as object) }, success]);
    await expect(f.transport.runAttempt({ params: params(), env }))
      .rejects.toMatchObject({ code: "approval_denied", preDispatch: false });
  });
});

describe("current-runtime multi-model execution", () => {
  const ids = ["claude-sonnet-4-6", "claude-opus-5", "claude-fable-5", "claude-sonnet-5-5"];
  it.each(ids.slice(1))("executes %s through the exact host tool bridge and image projection", async selected => {
    const h = fullHost(); const create = vi.fn(h.host.createToolSurfaceAsync!);
    h.host = { ...h.host, createToolSurfaceAsync: create };
    const f = fixture([{ ...init, model: selected, tools: ["mcp__openclaw_host__host_echo"], mcp_servers: [{ name: "openclaw_host", status: "connected" }] }, success],
      undefined, async options => { expect(await invokeBridge(options)).toMatchObject({ isError: false }); }, ids);
    const p = params({ modelId: selected, thinkLevel: "high", disableTools: false, hostCapabilities: h.host,
      images: [{ type: "image", mimeType: "image/png", data: "YQ==" }],
      model: { ...params().model, id: selected, input: ["text", "image"] } });
    const out = await f.transport.runAttempt({ params: p, env });
    expect(out.result).toMatchObject({ terminal: { kind: "ok" }, runtimeModelSelection: { model: selected } });
    expect(f.options()).toMatchObject({ model: selected, effort: "high", thinking: { type: "adaptive", display: "omitted" } });
    expect(f.options()?.systemPrompt).toContain("SDK tool routing:");
    expect(f.options()?.systemPrompt).toContain('Available SDK tool names: ["mcp__openclaw_host__host_echo"]');
    expect(f.options()?.systemPrompt).toContain("Do not call bare host tool names or native tools.");
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ modelId: selected, modelHasVision: true }));
    expect(f.submittedInputs).toEqual([expect.objectContaining({ message: expect.objectContaining({ content: expect.arrayContaining([
      { type: "image", source: { type: "base64", media_type: "image/png", data: "YQ==" } },
    ]) }) })]);
    expect(h.invokeTool).toHaveBeenCalledOnce(); expect(f.q).toHaveBeenCalledOnce();
  });
  it.each(["host_echo", "Bash"])("still rejects an unadmitted SDK tool name %s", async name => {
    const h = fullHost();
    const f = fixture([{ ...init, model: "claude-fable-5", tools: ["mcp__openclaw_host__host_echo"],
      mcp_servers: [{ name: "openclaw_host", status: "connected" }] },
      { type: "assistant", parent_tool_use_id: null, message: { content: [{ type: "tool_use", name, id: "unadmitted", input: {} }] } }, success],
      undefined, undefined, ids);
    const out = await f.transport.runAttempt({ params: params({ modelId: "claude-fable-5", thinkLevel: "low",
      model: { ...params().model, id: "claude-fable-5" }, disableTools: false, hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed" } });
    expect(h.invokeTool).not.toHaveBeenCalled(); expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
    expect(f.q).toHaveBeenCalledOnce(); expect(f.close).toHaveBeenCalled();
  });
  it("does not carry native resume across a model change with identical effort", async () => {
    const h = fullHost(); const messages = [{ ...init, model: "claude-opus-5" }, success];
    const f = fixture(messages, undefined, undefined, ids);
    const p = params({ modelId: "claude-opus-5", thinkLevel: "high", hostCapabilities: h.host,
      model: { ...params().model, id: "claude-opus-5" }, runId: "model-resume-1", sessionFile: "/fixture/transcript" });
    await f.transport.runAttempt({ params: p, env });
    h.history.push({ role: "user", content: "followup", timestamp: 5 });
    messages[0] = { ...init, model: "claude-fable-5" };
    await f.transport.runAttempt({ params: { ...p, modelId: "claude-fable-5", model: { ...p.model, id: "claude-fable-5" },
      runId: "model-resume-2", prompt: "followup" }, env });
    expect(f.options()?.model).toBe("claude-fable-5"); expect(f.options()?.resume).toBeUndefined();
    expect(f.q).toHaveBeenCalledTimes(2);
  });
});

describe("producer-shaped checkpoint resume", () => {
  it.each([false, true])("uses model-view history and excludes the admitted current request (newSource=%s)", async newSource => {
    const h = fullHost();
    Object.assign(h.history[0]!, { __openclaw: { upstreamUserText: "stored duplicate", lineage: "keep" } });
    h.host = { ...h.host, prepareTranscript: async () => {
      // Core prepare excludes the current admitted user and removes only storage metadata.
      const messages = h.history.slice(0, -1).map(message => {
        const metadata = Reflect.get(message, "__openclaw");
        if (!metadata || typeof metadata !== "object") return message;
        const projected = { ...metadata }; delete projected.upstreamUserText;
        return { ...message, __openclaw: projected };
      });
      const currentUserMessage = h.history.at(-1);
      if (currentUserMessage?.role !== "user") throw Error("Expected current user fixture");
      return { messages, currentUserMessage, prePromptMessageCount: messages.length };
    } };
    const f = fixture([init, success]);
    const p = params({ hostCapabilities: h.host, runId: "checkpoint-first", sessionFile: "/fixture/transcript" });
    await f.transport.runAttempt({ params: p, env });
    const firstBytes = JSON.stringify(h.history);
    h.history.push({ role: "user", content: "checkpoint next unique request", timestamp: 5 });
    if (newSource) {
      const source = {};
      h.host = { ...h.host, retainSourceAuthority: () => ({ sourceIdentity: source, assertCurrent() {}, release() {} }) };
    }
    await f.transport.runAttempt({ params: { ...p, hostCapabilities: h.host, runId: "checkpoint-next", prompt: "checkpoint next unique request" }, env });
    expect(f.options()?.resume).toBe(newSource ? undefined : "native-1");
    const secondInput = JSON.stringify(f.submittedInputs[1]);
    expect(secondInput.split("checkpoint next unique request")).toHaveLength(2);
    expect(secondInput.includes("Older canonical request")).toBe(newSource);
    expect(JSON.stringify(h.history.slice(0, -2))).toBe(firstBytes);
    expect(f.q).toHaveBeenCalledTimes(2);
    await f.transport.dispose?.();
  });
});

describe("native exact-model context capacity", () => {
  it.each([
    ["claude-sonnet-4-6", 200_000, true], ["claude-opus-5", 1_000_000, true],
    ["claude-fable-5", 1_000_000, true], ["claude-sonnet-5-5", 1_000_000, true],
    ["claude-sonnet-4-6", 200_000, false], ["claude-opus-5", 1_000_000, false],
    ["claude-fable-5", 1_000_000, false], ["claude-sonnet-5-5", 1_000_000, false],
  ] as const)("publishes %s catalog capacity %s (canonical=%s)", async (selected, capacity, canonical) => {
    const h = fullHost();
    const f = fixture([{ ...init, model: selected }, success], undefined, undefined,
      ["claude-sonnet-4-6", "claude-opus-5", "claude-fable-5", "claude-sonnet-5-5"]);
    const p = params({ modelId: selected, thinkLevel: "low",
      model: { ...params().model, id: selected, contextWindow: 123 },
      ...(canonical ? { hostCapabilities: h.host } : {}) });
    const out = await f.transport.runAttempt({ params: p, env });
    expect(out.result).toMatchObject({ terminal: { kind: "ok" },
      contextTokens: capacity, contextTokensSource: "resolved-v1" });
    if (canonical) expect(out.result).toBe(h.snapshots.at(-1));
    expect(f.q).toHaveBeenCalledOnce();
    await f.transport.dispose?.();
  });
});

describe("SDK terminal failure classification", () => {
  it.each(["success", "timeout", "abort"])("honors the host deadline beyond one minute (%s)", async mode => {
    vi.useFakeTimers();
    let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
    let enter!: () => void; const entered = new Promise<void>(resolve => { enter = resolve; });
    const h = fullHost(); const abort = new AbortController();
    const f = fixture([init, success], undefined, async () => { enter(); await gate; });
    try {
      const pending = f.transport.runAttempt({ params: params({ hostCapabilities: h.host,
        timeoutMs: 120_000, abortSignal: abort.signal }), env });
      await entered;
      await vi.advanceTimersByTimeAsync(60_001);
      expect(f.close).not.toHaveBeenCalled();
      if (mode === "timeout") await vi.advanceTimersByTimeAsync(59_999);
      if (mode === "abort") abort.abort();
      release(); const out = await pending;
      expect(out.result).toMatchObject({ terminal: { kind: mode === "success" ? "ok" : mode === "abort" ? "aborted" : "timeout" } });
      expect(f.q).toHaveBeenCalledOnce(); expect(f.close).toHaveBeenCalled();
    } finally { release(); await f.transport.dispose?.(); vi.useRealTimers(); }
  });
  it("removes failure presentation when late cancellation reuses the settled snapshot", async () => {
    const h = fullHost(); const snapshot = await h.host.readTurnSnapshot!(); const abort = new AbortController();
    const settled = vi.fn(async () => snapshot); h.host = { ...h.host, readSettledTurnSnapshot: settled };
    const q = vi.fn(({ prompt }: Parameters<typeof query>[0]) => Object.assign((async function* () {
      for await (const _ of prompt as AsyncIterable<unknown>) {}
      yield init as SDKMessage; yield { ...success, is_error: true, terminal_reason: "blocking_limit" } as SDKMessage;
    })(), { accountInfo: async () => ({ apiKeySource: "none", apiProvider: "firstParty", subscriptionType: "pro" }),
      close() {}, return: async () => {
        expect(snapshot).toHaveProperty("errorPresentation.message",
          "Claude subscription usage is unavailable. Check the subscription allowance before another attempt.");
        abort.abort(); return { done: true as const, value: undefined };
      } }) as unknown as Query);
    const t = createSdkTransport({ executable: "/test/claude", model, contextDependencies, query: q,
      resolveSettings: async () => ({ effective: {}, sources: [], provenance: {} }) });
    const out = await t.runAttempt({ params: params({ hostCapabilities: h.host, abortSignal: abort.signal }), env });
    expect(out.result).toBe(snapshot);
    expect(out.result).toMatchObject({ terminal: { kind: "aborted", source: "external" },
      replayMetadata: { replaySafe: false, hadPotentialSideEffects: true } });
    expect(out.result).not.toHaveProperty("errorPresentation");
    expect(settled).toHaveBeenCalledTimes(2); expect(q).toHaveBeenCalledOnce();
    expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
  });
  it("publishes safe classified copy separately from diagnostics and canonical custody", async () => {
    const h = fullHost();
    const f = fixture([init, { ...success, is_error: true, terminal_reason: "prompt_too_long",
      errors: ["PRIVATE_PROVIDER_BODY"], result: "PRIVATE_PROVIDER_BODY" }]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toHaveProperty("errorPresentation", {
      message: "Claude's context capacity was exceeded. Reduce the input or start a new conversation; verify completed actions before retrying.",
    });
    expect(out.result).toBe(h.snapshots.at(-1));
    expect(out.result).toHaveProperty("terminal.error.message", "SDK attempt failed after dispatch (details withheld)");
    expect(out.result).not.toHaveProperty("terminal.error.code");
    expect(out.result).not.toHaveProperty("terminal.error.cause");
    expect(out.result).toMatchObject({ terminal: { kind: "failed", source: "prompt" },
      replayMetadata: { replaySafe: false, hadPotentialSideEffects: true } });
    expect(JSON.stringify(out)).not.toContain("PRIVATE_PROVIDER_BODY");
    expect(f.q).toHaveBeenCalledOnce(); expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
  });
  it.each([42, {}, [], null, ""].map(session_id => ({ session_id })))("keeps malformed native session identity $session_id out of error classification", async ({ session_id }) => {
    const h = fullHost(); const f = fixture([{ ...init, session_id }, { ...success, session_id, is_error: true, terminal_reason: "prompt_too_long" }]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: { nativeFailure: { code: "unknown" } } }, assistantTexts: [] });
    expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
  });
  it("recognizes the SDK AbortError brand without publishing its message or cause", async () => {
    const h = fullHost(); const f = fixture([], undefined, async () => { throw new AbortError("PRIVATE_PROVIDER_BODY"); });
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: { nativeFailure: { code: "cancelled" } } },
      replayMetadata: { replaySafe: false, hadPotentialSideEffects: true } });
    expect(JSON.stringify(out)).not.toContain("PRIVATE_PROVIDER_BODY");
  });
  it("honors direct transport cancellation while a classified failure drains", async () => {
    const h = fullHost(); let start!: () => void; const draining = new Promise<void>(resolve => { start = resolve; });
    let release!: () => void; const drained = new Promise<void>(resolve => { release = resolve; });
    const q = vi.fn(({ prompt }: Parameters<typeof query>[0]) => Object.assign((async function* () {
      for await (const _ of prompt as AsyncIterable<unknown>) {}
      yield init as SDKMessage; yield { ...success, is_error: true, terminal_reason: "blocking_limit" } as SDKMessage;
    })(), { accountInfo: async () => ({ apiKeySource: "none", apiProvider: "firstParty", subscriptionType: "pro" }),
      close() {}, return: async () => { start(); await drained; return { done: true as const, value: undefined }; } }) as unknown as Query);
    const t = createSdkTransport({ executable: "/test/claude", model, contextDependencies, query: q,
      resolveSettings: async () => ({ effective: {}, sources: [], provenance: {} }) });
    const pending = t.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    await draining; await t.cancel("host-1"); release(); const out = await pending;
    expect(out.result).toMatchObject({ terminal: { kind: "aborted", source: "runtime" }, assistantTexts: [],
      replayMetadata: { replaySafe: false, hadPotentialSideEffects: true } });
    expect(out.result).not.toHaveProperty("errorPresentation");
    expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
  });
  it("does not expose retry-classifiable errors on the noncanonical postdispatch path", async () => {
    const f = fixture([init, { ...success, is_error: true, terminal_reason: "blocking_limit" }]);
    const error = await f.transport.runAttempt({ params: params(), env }).then(() => { throw Error("Expected failure"); }, error => error);
    expect(error).toMatchObject({ name: "ClaudeNativeSettledError", nativeFailure: { code: "usage_limited" },
      preDispatch: false, sideEffectsStarted: true, retryable: false });
    expect(error).not.toHaveProperty("code"); expect(error).not.toHaveProperty("cause");
    expect(error).not.toHaveProperty("errorPresentation");
    expect(error.message).toBe("SDK attempt failed after dispatch (details withheld)");
    expect(f.q).toHaveBeenCalledOnce();
  });
  it("lets external cancellation during failure cleanup outrank the provider failure", async () => {
    const h = fullHost(); const abort = new AbortController(); const release = vi.fn();
    h.host = { ...h.host, bindModelExecution: () => ({ signal: abort.signal, assertCurrent() {}, release }) };
    const q = vi.fn(({ prompt }: Parameters<typeof query>[0]) => Object.assign((async function* () {
      for await (const _ of prompt as AsyncIterable<unknown>) {}
      yield init as SDKMessage; yield { ...success, is_error: true, terminal_reason: "blocking_limit" } as SDKMessage;
    })(), { accountInfo: async () => ({ apiKeySource: "none", apiProvider: "firstParty", subscriptionType: "pro" }),
      close() {}, return: async () => { abort.abort(); return { done: true as const, value: undefined }; } }) as unknown as Query);
    const t = createSdkTransport({ executable: "/test/claude", model, contextDependencies, query: q,
      resolveSettings: async () => ({ effective: {}, sources: [], provenance: {} }) });
    const out = await t.runAttempt({ params: params({ hostCapabilities: h.host, abortSignal: abort.signal }), env });
    expect(out.result).toBe(h.snapshots.at(-1));
    expect(out.result).toMatchObject({ terminal: { kind: "aborted", source: "external" }, assistantTexts: [],
      replayMetadata: { replaySafe: false, hadPotentialSideEffects: true } });
    expect(out.result).not.toHaveProperty("errorPresentation");
    expect(release).toHaveBeenCalledOnce(); expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
  });
  it("withholds raw SDK cleanup errors while quarantining the unreleased authority", async () => {
    const h = fullHost(); const release = vi.fn();
    h.host = { ...h.host, bindModelExecution: () => ({ signal: new AbortController().signal, assertCurrent() {}, release }) };
    const q = vi.fn(({ prompt }: Parameters<typeof query>[0]) => Object.assign((async function* () {
      for await (const _ of prompt as AsyncIterable<unknown>) {}
      yield init as SDKMessage; yield { ...success, is_error: true, terminal_reason: "blocking_limit" } as SDKMessage;
    })(), { accountInfo: async () => ({ apiKeySource: "none", apiProvider: "firstParty", subscriptionType: "pro" }),
      close() {}, return: async () => { throw new Error("PRIVATE_PROVIDER_BODY", { cause: { private: "PRIVATE_PROVIDER_BODY" } }); } }) as unknown as Query);
    const t = createSdkTransport({ executable: "/test/claude", model, contextDependencies, query: q,
      resolveSettings: async () => ({ effective: {}, sources: [], provenance: {} }) });
    const error = await t.runAttempt({ params: params({ hostCapabilities: h.host }), env }).catch(error => error);
    expect(error).toMatchObject({ message: "SDK cleanup drain uncertain", preDispatch: false, sideEffectsStarted: true });
    expect(error).not.toHaveProperty("cause"); expect(String(error)).not.toContain("PRIVATE_PROVIDER_BODY");
    expect(release).not.toHaveBeenCalled(); expect(h.snapshots).toHaveLength(1);
    await expect(t.dispose!()).rejects.toThrow("quarantined");
    await expect(t.runAttempt({ params: params({ sessionId: "other", hostCapabilities: h.host }), env })).rejects.toThrow("unavailable");
  });
  it.each([
    ["ECONNRESET", "network"], ["ECONNREFUSED", "network"], ["EPIPE", "network"],
    ["ENOTFOUND", "network"], ["EAI_AGAIN", "network"], ["ETIMEDOUT", "timeout"],
    ["future_transport_error", "unknown"], [429, "unknown"],
  ])("sanitizes structured SDK iterator exception %s", async (code, expectedCode) => {
    const h = fullHost(); const error = Object.assign(new Error("PRIVATE_PROVIDER_BODY", {
      cause: Object.assign(new Error("PRIVATE_PROVIDER_BODY"), { code: "ETIMEDOUT" }),
    }), { code, status: 401, stderr: "PRIVATE_PROVIDER_BODY", email: "private@example.invalid" });
    const f = fixture([], undefined, async () => { throw error; });
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: { nativeFailure: { code: expectedCode }, retryable: false } },
      replayMetadata: { replaySafe: false, hadPotentialSideEffects: true } });
    expect(JSON.stringify(out)).not.toMatch(/PRIVATE_PROVIDER_BODY|private@example/);
    expect(h.host.appendAssistantMessage).not.toHaveBeenCalled(); expect(f.close).toHaveBeenCalled();
  });
  it("does not classify raw provider prose, status or nested causes", async () => {
    const h = fullHost(); const f = fixture([], undefined, async () => {
      throw Object.assign(new Error("rate limit; prompt too long; authentication failed; PRIVATE_PROVIDER_BODY", {
        cause: Object.assign(new Error("PRIVATE_PROVIDER_BODY"), { code: "ECONNRESET" }),
      }), { status: 429, error: { code: "authentication_failed" } });
    });
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: { nativeFailure: { code: "unknown" } } } });
    expect(JSON.stringify(out)).not.toContain("PRIVATE_PROVIDER_BODY");
  });
  it.each([
    ['cancel', 'blocking_limit'], ['timeout', 'blocking_limit'],
    ['cancel', 'api_error'], ['timeout', 'api_error'],
  ] as const)("lets %s during captured settlement outrank classified %s", async (mode, terminal_reason) => {
    vi.useFakeTimers();
    try {
      const h = fullHost(); const abort = new AbortController(); const read = h.host.readSettledTurnSnapshot!;
      let enter!: () => void; const entered = new Promise<void>(resolve => { enter = resolve; });
      let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
      h.host = { ...h.host, readSettledTurnSnapshot: async () => { enter(); await gate; return read(); } };
      const failure: SDKResultError = { ...success, subtype: 'error_during_execution', is_error: true, terminal_reason, errors: [] };
      const f = fixture([init, assistantError('account_on_hold'), failure]);
      const pending = f.transport.runAttempt({ params: params({ hostCapabilities: h.host, abortSignal: abort.signal, timeoutMs: 10 }), env });
      await entered;
      if (mode === "cancel") abort.abort(); else await vi.advanceTimersByTimeAsync(11);
      release(); const out = await pending;
      expect(out.result).toMatchObject({ terminal: mode === "cancel" ? { kind: "aborted", source: "external" }
        : { kind: "timeout", source: "runtime", phase: "prompt", aborted: true },
        assistantTexts: [], replayMetadata: { replaySafe: false, hadPotentialSideEffects: true } });
      expect(out.result).not.toHaveProperty("errorPresentation");
      expect(f.close).toHaveBeenCalled(); expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it.each(["allowed", "allowed_warning", "rejected"])("lets native recovery succeed after %s rate notices without publishing error bodies", async status => {
    const h = fullHost(); const stream = vi.fn();
    const f = fixture([init,
      { type: "rate_limit_event", session_id: "native-1", rate_limit_info: { status, resetsAt: 123, errorCode: "credits_required" } },
      { type: "assistant", parent_tool_use_id: null, session_id: "native-1", error: "rate_limit",
        message: { role: "assistant", content: [{ type: "thinking", thinking: "PRIVATE_PROVIDER_BODY", signature: "PRIVATE_SIGNATURE" }] } },
      { type: "system", subtype: "api_retry", error: "authentication_failed", error_status: 401 }, success]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host,
      thinkLevel: "high", reasoningLevel: "on", onReasoningStream: stream }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "ok" }, assistantTexts: ["OK"] });
    expect(out.result).not.toHaveProperty("errorPresentation");
    expect(stream).not.toHaveBeenCalled(); expect(f.q).toHaveBeenCalledOnce(); expect(f.submitted()).toBe(1);
    expect(JSON.stringify(out)).not.toMatch(/PRIVATE_PROVIDER_BODY|PRIVATE_SIGNATURE/);
  });
  it.each([
    { is_error: undefined }, { is_error: null }, { is_error: "false" },
    { terminal_reason: "future_reason" }, { terminal_reason: { code: "prompt_too_long" } },
    { terminal_reason: "prompt_too_long" },
  ])("rejects malformed or contradictory successful terminal shape %j", async patch => {
    const h = fullHost(); const f = fixture([init, { ...success, ...patch }]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: { nativeFailure: { code: "unknown" } } }, assistantTexts: [] });
    expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
  });
  it.each([
    { error: "future_error" }, { error: { code: "rate_limit" } }, { error: null },
    { parent_tool_use_id: "child" }, { session_id: "different-session" }, { session_id: undefined },
    { parent_tool_use_id: undefined }, { message: { role: "user", content: [] } },
  ])("does not infer native causes from malformed or non-root assistant shape %j", async patch => {
    const h = fullHost(); const f = fixture([init,
      { type: "assistant", parent_tool_use_id: null, session_id: "native-1", error: "rate_limit",
        message: { role: "assistant", content: [] }, ...patch },
      { ...success, is_error: true, errors: ["rate limit; 401 auth; PRIVATE_PROVIDER_BODY"],
        result: "prompt too long; PRIVATE_PROVIDER_BODY", api_error_status: 429 }]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: { nativeFailure: { code: "unknown" } } } });
    expect(JSON.stringify(out)).not.toContain("PRIVATE_PROVIDER_BODY");
  });
  it.each([
    { type: "stream_event", parent_tool_use_id: null, event: { type: "message_start" } },
    { type: "assistant", parent_tool_use_id: null, session_id: "native-1", message: { role: "assistant", content: [] } },
  ])("does not carry a recovered assistant failure into a later unrelated failure %j", async recovered => {
    const h = fullHost(); const f = fixture([init,
      { type: "assistant", parent_tool_use_id: null, session_id: "native-1", error: "rate_limit", message: { role: "assistant", content: [] } },
      recovered, { ...success, is_error: true }]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: { nativeFailure: { code: "unknown" } } } });
  });
  it.each([
    [], [{ type: "rate_limit_event", rate_limit_info: { status: "rejected", errorCode: "credits_required" } }],
    [{ type: "system", subtype: "api_retry", error: "rate_limit", error_status: 429 }],
    [{ type: "assistant", parent_tool_use_id: null, session_id: "native-1", error: "rate_limit", message: { role: "assistant", content: [] } }],
  ])("keeps EOF without a terminal result unknown rather than promoting transient notices %j", async (...notices) => {
    const h = fullHost(); const f = fixture([init, ...notices]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: { nativeFailure: { code: "unknown" } } } });
  });
  it.each([
    ["account_on_hold", "account_on_hold", "Claude reports that the account is on hold. Review the account status before another attempt; verify completed actions first."],
    ["verification_required", "verification_required", "Claude requires account verification. Complete verification through the native account flow before another attempt; verify completed actions first."],
    ["cloud_credential_error", "cloud_credential_error", "Claude reported a cloud credential failure on a subscription-only route. Review the native account and provider configuration; verify completed actions first."],
    ["authentication_failed", "not_logged_in", "Claude subscription authentication failed. Check the native login before another attempt."],
    ["oauth_org_not_allowed", "subscription_unavailable", "The current organization does not permit this Claude subscription route."],
    ["billing_error", "usage_limited", "Claude subscription usage is unavailable. Check the subscription allowance before another attempt."],
    ["rate_limit", "rate_limited", "Claude temporarily limited requests. Wait before another attempt; verify completed actions first."],
    ["overloaded", "busy", "Claude is temporarily busy. Wait before another attempt; verify completed actions first."],
    ["invalid_request", "invalid_request", "Claude rejected the input. Review the request before another attempt."],
    ["model_not_found", "model_not_found", "The selected native Claude model is unavailable. Review the model selection."],
    ["server_error", "server_error", "Claude encountered a service failure. Verify completed actions before another attempt."],
    ["max_output_tokens", "output_limited", "Claude reached its output limit before completing the turn. Verify completed actions before continuing."],
    ["unknown", "unknown", "Claude could not complete this turn. Verify completed actions before retrying."],
  ])("classifies final root assistant enum %s without copying diagnostics", async (error, code, message) => {
    const h = fullHost();
    const f = fixture([init, { type: "assistant", parent_tool_use_id: null, session_id: "native-1", error,
      message: { role: "assistant", content: [{ type: "text", text: "PRIVATE_PROVIDER_BODY" }] } },
      { ...success, subtype: "error_during_execution", is_error: true, terminal_reason: "model_error",
        errors: ["PRIVATE_PROVIDER_BODY"], result: "PRIVATE_PROVIDER_BODY" }]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: { nativeFailure: { code, message },
      preDispatch: false, sideEffectsStarted: true, retryable: false } }, assistantTexts: [],
      replayMetadata: { replaySafe: false, hadPotentialSideEffects: true }, errorPresentation: { message } });
    expect(JSON.stringify(out)).not.toContain("PRIVATE_PROVIDER_BODY");
    expect(h.host.appendAssistantMessage).not.toHaveBeenCalled(); expect(f.q).toHaveBeenCalledOnce();
  });
  it.each([
    ["account_on_hold", "account_on_hold"], ["verification_required", "verification_required"],
    ["cloud_credential_error", "cloud_credential_error"], ["authentication_failed", "not_logged_in"],
    ["rate_limit", "rate_limited"],
  ] as const)("preserves final api_error assistant classification %s without host retry signals", async (error, code) => {
    const h = fullHost();
    const terminal: SDKResultError = { ...success, subtype: "error_during_execution", is_error: true,
      terminal_reason: "api_error", errors: ["PRIVATE_PROVIDER_BODY"] };
    const f = fixture([init, assistantError(error), terminal]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: {
      nativeFailure: { code }, preDispatch: false, sideEffectsStarted: true, retryable: false,
    } }, assistantTexts: [], replayMetadata: { replaySafe: false, hadPotentialSideEffects: true } });
    if (!("terminal" in out.result) || out.result.terminal.kind !== "failed") throw Error("Expected failure");
    expect(String(out.result.terminal.error)).toBe("ClaudeNativeSettledError: SDK attempt failed after dispatch (details withheld)");
    expect(out.result.terminal.error).not.toHaveProperty("code");
    expect(out.result.terminal.error).not.toHaveProperty("status");
    expect(out.result.terminal.error).not.toHaveProperty("cause");
    expect(JSON.stringify(out)).not.toContain("PRIVATE_PROVIDER_BODY");
    expect(f.q).toHaveBeenCalledOnce(); expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
  });
  it.each(["api_error", "future_reason"])("keeps unclassified terminal %s unknown", async terminal_reason => {
    const h = fullHost();
    const f = fixture([init, ...(terminal_reason === "future_reason" ? [assistantError("account_on_hold")] : []),
      { ...success, subtype: "error_during_execution", is_error: true, terminal_reason, errors: [] }]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: { nativeFailure: { code: "unknown" } } } });
  });
  it.each(["account_on_hold", "verification_required", "cloud_credential_error"] as const)("permits SDK recovery after transient %s", async error => {
    const h = fullHost(); const f = fixture([init, assistantError(error), success]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "ok" }, assistantTexts: ["OK"] });
    expect(out.result).not.toHaveProperty("errorPresentation"); expect(f.q).toHaveBeenCalledOnce();
    expect(JSON.stringify(out)).not.toContain("PRIVATE_PROVIDER_BODY");
  });
  it.each([
    ["Fable 5 requires usage credits. Run /usage-credits to continue or switch models with /model.", "usage_credits_required"],
    ["You've hit your session limit · resets 6:20pm (Asia/Taipei)", "usage_window_limited"],
  ])("distinguishes bounded quota diagnostics without publishing raw text: %s", async (diagnostic, code) => {
    const h = fullHost();
    const f = fixture([init, { type: "assistant", parent_tool_use_id: null, session_id: "native-1", error: "rate_limit",
      message: { role: "assistant", content: [{ type: "text", text: diagnostic }] } },
      { ...success, subtype: "error_during_execution", is_error: true, terminal_reason: "model_error" }]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: { nativeFailure: { code },
      preDispatch: false, sideEffectsStarted: true, retryable: false } }, replayMetadata: { replaySafe: false } });
    expect(JSON.stringify(out)).not.toContain(diagnostic);
    expect(f.q).toHaveBeenCalledOnce(); expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
  });
  it.each([
    { prefix: "PRIVATE_PROVIDER_BODY ", error: "rate_limit", recovered: false },
    { prefix: "", error: "unknown", recovered: false },
    { prefix: "", error: "rate_limit", recovered: true },
  ])("keeps quota diagnostic recognition scoped to matching final failures %j", async ({ prefix, error, recovered }) => {
    const h = fullHost();
    const f = fixture([init, { type: "assistant", parent_tool_use_id: null, session_id: "native-1", error,
      message: { role: "assistant", content: [{ type: "text", text: prefix + "Fable 5 requires usage credits. Run /usage-credits to continue or switch models with /model." }] } },
      recovered ? success : { ...success, subtype: "error_during_execution", is_error: true, terminal_reason: "model_error" }]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject(recovered ? { terminal: { kind: "ok" } } : { terminal: { kind: "failed", error: {
      nativeFailure: { code: error === "rate_limit" ? "rate_limited" : "unknown" }, retryable: false } } });
    expect(JSON.stringify(out)).not.toContain("PRIVATE_PROVIDER_BODY"); expect(f.q).toHaveBeenCalledOnce();
  });
  it.each([
    ["blocking_limit", "usage_limited"], ["rapid_refill_breaker", "unknown"],
    ["image_error", "invalid_request"], ["aborted_streaming", "cancelled"],
    ["aborted_tools", "cancelled"], ["model_error", "unknown"],
  ])("classifies root terminal reason %s without inventing a provider cause", async (terminal_reason, code) => {
    const h = fullHost(); const f = fixture([init, { ...success, is_error: true, terminal_reason }]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toMatchObject({ terminal: { kind: "failed", error: { nativeFailure: { code } } },
      replayMetadata: { replaySafe: false, hadPotentialSideEffects: true } });
  });
  it("retains classified quota failure after real host bridge tool settlement and source cleanup", async () => {
    const h = fullHost(); const read = h.host.readTurnSnapshot!;
    const bindingRelease = vi.fn(); const sourceRelease = vi.fn(); const cleanup = vi.fn();
    const create = h.host.createToolSurfaceAsync!;
    h.host = { ...h.host,
      bindModelExecution: () => ({ signal: new AbortController().signal, assertCurrent() {}, release: bindingRelease }),
      retainSourceAuthority: () => ({ sourceIdentity: {}, assertCurrent() {}, release: sourceRelease }),
      createToolSurfaceAsync: async options => { options.registerRunCleanup?.(cleanup); return create(options); },
      readTurnSnapshot: vi.fn(() => { throw Error("Active snapshot must not replace captured settlement"); }),
      readSettledTurnSnapshot: vi.fn(async () => Object.assign(await read(), {
        toolMediaUrls: ["/fixture/settled.png"], acceptedSessionSpawns: [{ runId: "child", childSessionKey: "agent:main:child", expectsCompletionMessage: true }],
      })),
    };
    const f = fixture([{ ...init, tools: ["mcp__openclaw_host__host_echo"], mcp_servers: [{ name: "openclaw_host", status: "connected" }] },
      { ...success, subtype: "error_during_execution", is_error: true, terminal_reason: "blocking_limit", errors: ["PRIVATE_PROVIDER_BODY"] }],
      undefined, async options => { await invokeBridge(options); });
    const out = await f.transport.runAttempt({ params: params({ disableTools: false, hostCapabilities: h.host }), env });
    expect(out.result).toBe(h.snapshots.at(-1));
    expect(out.result).toMatchObject({ terminal: { kind: "failed", source: "prompt", error: { nativeFailure: { code: "usage_limited" } } },
      assistantTexts: [], messagingToolSentTexts: ["trusted host fact"], toolMediaUrls: ["/fixture/settled.png"], acceptedSessionSpawns: [{ runId: "child" }],
      replayMetadata: { replaySafe: false, hadPotentialSideEffects: true },
      errorPresentation: { message: "Claude subscription usage is unavailable. Check the subscription allowance before another attempt." } });
    expect(h.invokeTool).toHaveBeenCalledOnce(); expect(h.history.some(message => message.role === "toolResult")).toBe(true);
    expect(h.host.readTurnSnapshot).not.toHaveBeenCalled(); expect(h.host.readSettledTurnSnapshot).toHaveBeenCalledOnce();
    expect(h.host.appendAssistantMessage).not.toHaveBeenCalled(); expect(out.result.currentAttemptAssistant).toBeUndefined();
    expect(out.result.lastAssistant).toBeUndefined(); expect(f.q).toHaveBeenCalledOnce();
    expect(bindingRelease).toHaveBeenCalledOnce(); expect(sourceRelease).toHaveBeenCalledOnce();
    expect(cleanup).toHaveBeenCalledExactlyOnceWith("failed"); expect(f.close).toHaveBeenCalled();
    expect(JSON.stringify(out)).not.toContain("PRIVATE_PROVIDER_BODY");
  });
  it("retains root prompt_too_long as bounded classification in canonical settlement", async () => {
    const h = fullHost();
    const settled = vi.fn(h.host.readSettledTurnSnapshot!);
    h.host = { ...h.host, readSettledTurnSnapshot: settled };
    const f = fixture([init, { ...success, is_error: true, terminal_reason: "prompt_too_long",
      result: "PRIVATE_PROVIDER_BODY", errors: ["PRIVATE_PROVIDER_BODY"], status: 429,
      cause: { message: "PRIVATE_PROVIDER_BODY" } }]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
    expect(out.result).toBe(h.snapshots.at(-1));
    expect(out.result).toMatchObject({ terminal: { kind: "failed", source: "prompt", error: {
      nativeFailure: { code: "context_overflow", message: "Claude's context capacity was exceeded. Reduce the input or start a new conversation; verify completed actions before retrying." },
      preDispatch: false, sideEffectsStarted: true, retryable: false,
    } }, assistantTexts: [], replayMetadata: { replaySafe: false, hadPotentialSideEffects: true },
      itemLifecycle: { startedCount: 1, completedCount: 0, activeCount: 0 } });
    if (!("terminal" in out.result)) throw Error("Expected canonical terminal result");
    const terminal = out.result.terminal;
    if (terminal.kind !== "failed") throw Error("Expected canonical failure");
    expect(terminal.error).toBeInstanceOf(Error);
    expect(terminal.error).not.toHaveProperty("cause");
    expect(terminal.error).not.toHaveProperty("code"); // Host retry classifiers must not consume native copy.
    expect(terminal.error).not.toHaveProperty("status");
    expect(String(terminal.error)).toBe("ClaudeNativeSettledError: SDK attempt failed after dispatch (details withheld)");
    expect(JSON.stringify(out)).not.toContain("PRIVATE_PROVIDER_BODY");
    expect(out.result.lastAssistant).toBeUndefined(); expect(out.result.currentAttemptAssistant).toBeUndefined();
    expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
    expect(settled).toHaveBeenCalledOnce(); expect(f.q).toHaveBeenCalledOnce();
    expect(f.submitted()).toBe(1); expect(f.close).toHaveBeenCalled();
  });
});

describe("isolated real SDK transport boundary", () => {
  it.each([
    { images: null }, { images: new Array(1) }, { imageOrder: null },
    { images: [{ type: "image", data: "YQ==", mimeType: "image/png" }], imageOrder: new Array(1) },
    { thinkLevel: null }, { reasoningLevel: null },
    { thinkLevel: "ultra" }, { reasoningLevel: "raw" },
    { images: [{ type: "image", data: "YQ==", mimeType: "image/svg+xml" }] },
    { images: [{ type: "image", data: "https://example.invalid/image.png", mimeType: "image/png" }] },
    { images: [{ type: "image", data: "data:image/png;base64,YQ==", mimeType: "image/png" }] },
    { images: [{ type: "image", data: "YQ", mimeType: "image/png" }] },
    { images: [{ type: "image", data: "YR==", mimeType: "image/png" }] },
    { images: [{ type: "image", data: "YQ==\n", mimeType: "image/png" }] },
    { images: [{ type: "image", data: "", mimeType: "image/png" }] },
    { imageOrder: ["offloaded"], media: [{ kind: "image", path: "/fixture/not-opened.png", contentType: "image/png" }] },
    { images: [{ type: "image", data: "YQ==", mimeType: "image/png" }], imageOrder: ["offloaded"] },
    { images: [{ type: "image", data: "YQ==", mimeType: "image/png" }], imageOrder: [] },
    { media: [{ kind: "image", url: "https://example.invalid/image.png", contentType: "image/png" }] },
    { media: [{ kind: "video", path: "/fixture/video.mp4", contentType: "video/mp4" }] },
    { media: [{ kind: "document", path: "/fixture/note.txt", contentType: "text/plain", data: "YQ==" }] },
  ])("rejects malformed or unresolved media and unknown modes before SDK %j", async extra => {
    const f = fixture();
    await expect(f.transport.runAttempt({ params: params(extra as unknown as Partial<AgentHarnessAttemptParams>), env }))
      .rejects.toMatchObject({ preDispatch: true, sideEffectsStarted: false });
    expect(f.q).not.toHaveBeenCalled();
  });
  it.each(["minimal", "low", "medium", "high", "max", "adaptive"] as const)("maps supported %s thinking without changing default summary privacy", async thinkLevel => {
    const f = fixture(); await f.transport.runAttempt({ params: params({ thinkLevel }), env });
    expect(f.options()).toMatchObject({ thinking: { type: "adaptive", display: "omitted" },
      effort: thinkLevel === "minimal" ? "low" : thinkLevel === "adaptive" ? "high" : thinkLevel });
  });
  it.each([
    { thinkLevel: "high", reasoningLevel: "off" },
    { thinkLevel: "off", reasoningLevel: "on" },
    { thinkLevel: "off", reasoningLevel: "stream" },
    { thinkLevel: "high", reasoningLevel: "stream", suppressLiveStreamOutput: true },
  ] as const)("keeps summaries private under disabled display policy %j", async extra => {
    const stream = vi.fn(); const end = vi.fn(); const f = fixture([init, ...summaryEvents(), success]);
    const out = await f.transport.runAttempt({ params: params({ ...extra, streamReasoningInNonStreamModes: true,
      onReasoningStream: stream, onReasoningEnd: end }), env });
    expect(stream).not.toHaveBeenCalled(); expect(end).not.toHaveBeenCalled();
    expect(out.result.assistantTexts).toEqual(["OK"]);
    expect(JSON.stringify(out)).not.toMatch(/Public summary|PRIVATE_SIGNATURE/);
  });
  it("retains opt-in final inclusion when only live output is suppressed", async () => {
    const stream = vi.fn(); const f = fixture([init, ...summaryEvents(), success]);
    const out = await f.transport.runAttempt({ params: params({ thinkLevel: "low", reasoningLevel: "on", suppressLiveStreamOutput: true, onReasoningStream: stream }), env });
    expect(out.result.assistantTexts).toEqual(["Thinking\n\n_Public summary_\n\nOK"]); expect(stream).not.toHaveBeenCalled();
  });
  it("streams a completed public summary when partial events are absent", async () => {
    const stream = vi.fn(); const end = vi.fn(); const f = fixture([init, summaryEvents().at(-1), success]);
    await f.transport.runAttempt({ params: params({ thinkLevel: "low", reasoningLevel: "stream", onReasoningStream: stream, onReasoningEnd: end }), env });
    expect(stream).toHaveBeenCalledExactlyOnceWith({ text: "Thinking\n\n_Public summary_", isReasoning: true, isReasoningSnapshot: true });
    expect(end).toHaveBeenCalledOnce();
  });
  it("does not lose a final summary after signature-only partial events", async () => {
    const events = summaryEvents(); const stream = vi.fn(); const end = vi.fn();
    const f = fixture([init, events[0], events[1], events[4], events[5], events[7], events[8], success]);
    await f.transport.runAttempt({ params: params({ thinkLevel: "low", reasoningLevel: "stream", onReasoningStream: stream, onReasoningEnd: end }), env });
    expect(stream).toHaveBeenCalledExactlyOnceWith({ text: "Thinking\n\n_Public summary_", isReasoning: true, isReasoningSnapshot: true });
    expect(end).toHaveBeenCalledOnce();
  });
  it("ignores subagent summaries and signature-only blocks", async () => {
    const stream = vi.fn(); const end = vi.fn(); const f = fixture([init,
      ...summaryEvents().map(event => ({ ...event, parent_tool_use_id: "child-private" })),
      { type: "assistant", parent_tool_use_id: null, message: { content: [
        { type: "thinking", thinking: "", signature: "PRIVATE_SIGNATURE" }, { type: "redacted_thinking", data: "PRIVATE_REPLAY" },
      ] } }, success]);
    const out = await f.transport.runAttempt({ params: params({ thinkLevel: "low", reasoningLevel: "stream", onReasoningStream: stream, onReasoningEnd: end }), env });
    expect(stream).not.toHaveBeenCalled(); expect(end).not.toHaveBeenCalled();
    expect(JSON.stringify(out)).not.toMatch(/Public summary|PRIVATE_SIGNATURE|PRIVATE_REPLAY/);
  });
  it.each(["cancel", "reject", "revoke"])("stops summary callbacks and canonical append on %s", async mode => {
    const h = fullHost(); const abort = new AbortController(); let revoked = false;
    h.host = { ...h.host, assertActive() { if (revoked) throw Error("source revoked"); } };
    const stream = vi.fn(async () => { if (mode === "cancel") abort.abort(); else if (mode === "revoke") revoked = true; else throw Error("callback rejected"); });
    const end = vi.fn(); const partial = vi.fn(); const f = fixture([init, ...summaryEvents(), success]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host, abortSignal: abort.signal,
      thinkLevel: "high", reasoningLevel: "stream", onReasoningStream: stream, onReasoningEnd: end, onPartialReply: partial }), env });
    expect(out.result.assistantTexts).toEqual([]); expect(stream).toHaveBeenCalledOnce();
    expect(end).not.toHaveBeenCalled(); expect(partial).not.toHaveBeenCalled(); expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
    expect(f.close).toHaveBeenCalled();
  });
  it("fences summary delivery when cancellation races an internal async boundary", async () => {
    const h = fullHost(); const abort = new AbortController(); let arm = false; let scheduled = false;
    h.host = { ...h.host, assertActive() {
      if (arm && !scheduled) { scheduled = true; queueMicrotask(() => abort.abort()); }
    } };
    const stream = vi.fn(); const close = vi.fn();
    const q = (({ prompt }: Parameters<typeof query>[0]) => Object.assign((async function* () {
      for await (const _ of prompt as AsyncIterable<unknown>) {}
      yield init as SDKMessage;
      arm = true;
      yield { type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_start", index: 0,
        content_block: { type: "thinking", thinking: "must not escape", signature: "private" } } } as SDKMessage;
      yield success as SDKMessage;
    })(), { accountInfo: async () => ({ apiKeySource: "none", apiProvider: "firstParty", subscriptionType: "pro" }), close,
      return: async () => ({ done: true, value: undefined }) })) as unknown as typeof query;
    const t = createSdkTransport({ executable: "/test/claude", model, query: q, contextDependencies,
      resolveSettings: async () => ({ effective: {}, sources: [], provenance: {} }) });
    const out = await t.runAttempt({ params: params({ hostCapabilities: h.host, abortSignal: abort.signal,
      thinkLevel: "high", reasoningLevel: "stream", onReasoningStream: stream }), env });
    expect(out.result.assistantTexts).toEqual([]); expect(stream).not.toHaveBeenCalled();
    expect(h.host.appendAssistantMessage).not.toHaveBeenCalled(); expect(close).toHaveBeenCalled();
  });
  it("rejects summary events before init without any callbacks", async () => {
    const stream = vi.fn(); const f = fixture([...summaryEvents(), init, success]);
    await expect(f.transport.runAttempt({ params: params({ thinkLevel: "low", reasoningLevel: "stream", onReasoningStream: stream }), env })).rejects.toMatchObject({ preDispatch: false });
    expect(stream).not.toHaveBeenCalled();
  });
  it.each(["on", "stream"] as const)("bounds oversized %s summaries before exposing them", async reasoningLevel => {
    const stream = vi.fn(); const f = fixture([init, { type: "assistant", parent_tool_use_id: null,
      message: { content: [{ type: "thinking", thinking: "x".repeat(MAX_REASONING_CHARS + 1), signature: "private" }] } }, success]);
    await expect(f.transport.runAttempt({ params: params({ thinkLevel: "high", reasoningLevel, onReasoningStream: stream }), env })).rejects.toMatchObject({ preDispatch: false });
    expect(stream).not.toHaveBeenCalled();
  });
  it("accepts a public summary exactly at the bound", async () => {
    const f = fixture([init, { type: "assistant", parent_tool_use_id: null,
      message: { content: [{ type: "thinking", thinking: "x".repeat(MAX_REASONING_CHARS), signature: "private" }] } }, success]);
    const out = await f.transport.runAttempt({ params: params({ thinkLevel: "high", reasoningLevel: "on" }), env });
    expect(out.result.assistantTexts).toEqual(["Thinking\n\n_" + "x".repeat(MAX_REASONING_CHARS) + "_\n\nOK"]);
  });
  it("streams provider summaries separately and ends before answer text without duplicate final inclusion", async () => {
    const events: unknown[] = []; const h = fullHost(); const f = fixture([init, ...summaryEvents(), success]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host,
      thinkLevel: "max", reasoningLevel: "stream", onReasoningStream: payload => { events.push(payload); },
      onReasoningEnd: () => { events.push("end"); }, onPartialReply: payload => { events.push(payload); } }), env });
    expect(f.options()).toMatchObject({ thinking: { type: "adaptive", display: "summarized" }, effort: "max" });
    expect(events).toEqual([
      { text: "Thinking\n\n_Public_", isReasoning: true, isReasoningSnapshot: true },
      { text: "Thinking\n\n_Public summary_", isReasoning: true, isReasoningSnapshot: true }, "end", { text: "OK" },
    ]);
    expect(out.result.assistantTexts).toEqual(["OK"]);
    expect(h.host.appendAssistantMessage).toHaveBeenCalledWith(expect.objectContaining({ text: "OK" }));
    expect(JSON.stringify([out, events])).not.toContain("PRIVATE_SIGNATURE");
  });
  it("includes only provider-summarized thinking in the final on-mode answer", async () => {
    const h = fullHost(); const stream = vi.fn(); const end = vi.fn(); const partial = vi.fn();
    const f = fixture([init,
      { type: "stream_event", parent_tool_use_id: null, event: { type: "message_start" } },
      { type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_delta", delta: { type: "text_delta", text: "OK" } } },
      { type: "assistant", parent_tool_use_id: null, message: { content: [
        { type: "thinking", thinking: "Public summary", signature: "PRIVATE_SIGNATURE" },
        { type: "redacted_thinking", data: "PRIVATE_REPLAY" }, { type: "text", text: "OK" },
      ] } }, success]);
    const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host,
      thinkLevel: "high", reasoningLevel: "on", onReasoningStream: stream, onReasoningEnd: end, onPartialReply: partial }), env });
    expect(f.options()).toMatchObject({ thinking: { type: "adaptive", display: "summarized" }, effort: "high" });
    const text = "Thinking\n\n_Public summary_\n\nOK";
    expect(out.result.assistantTexts).toEqual([text]);
    expect(h.host.appendAssistantMessage).toHaveBeenCalledWith(expect.objectContaining({ text }));
    expect(stream).not.toHaveBeenCalled(); expect(end).not.toHaveBeenCalled(); expect(partial).not.toHaveBeenCalled();
    expect(JSON.stringify(out)).not.toMatch(/PRIVATE_SIGNATURE|PRIVATE_REPLAY/);
    expect(out.result.attemptUsage).toMatchObject({ input: 2, output: 1 });
  });
  it("does not infer image support for an unverified concrete Claude model", async () => {
    const other = "claude-sonnet-4-60"; const q = vi.fn();
    const t = createSdkTransport({ executable: "/test/claude", model: other, query: q, contextDependencies,
      resolveSettings: async () => ({ effective: {}, sources: [], provenance: {} }) });
    const p = params({ modelId: other, images: [{ type: "image", mimeType: "image/png", data: "YQ==" }] });
    p.model = { ...p.model, id: other };
    await expect(t.runAttempt({ params: p, env })).rejects.toMatchObject({ preDispatch: true });
    expect(q).not.toHaveBeenCalled();
  });
  it("forwards host-admitted current images as ordered native blocks after prompt text", async () => {
    const images = [
      { type: "image" as const, data: "aW1hZ2UtMQ==", mimeType: "image/png" },
      { type: "image" as const, data: "aW1hZ2UtMg==", mimeType: "image/jpeg" },
    ];
    const original = structuredClone(images); const f = fixture();
    await f.transport.runAttempt({ params: params({ prompt: "Compare these in order", images, imageOrder: ["inline", "inline"] }), env });
    expect(f.submittedInputs).toEqual([{ type: "user", session_id: "", parent_tool_use_id: null,
      message: { role: "user", content: [
        { type: "text", text: expect.stringContaining("Compare these in order") },
        { type: "image", source: { type: "base64", media_type: "image/png", data: images[0]!.data } },
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: images[1]!.data } },
      ] } }]);
    const content = (f.submittedInputs[0] as { message: { content: { text?: string }[] } }).message.content;
    expect(content[0]!.text).not.toContain(images[0]!.data);
    expect(images).toEqual(original);
  });
  it("keeps host-projected text attachment metadata without fetching its source", async () => {
    const f = fixture();
    const media = [{ kind: "document" as const, contentType: "text/plain", path: "/fixture/never-read.txt", fileName: "note.txt", sizeBytes: 12 }];
    await f.transport.runAttempt({ params: params({ prompt: "Host extracted note: hello", media }), env });
    expect(JSON.stringify(f.submittedInputs)).toContain("Host extracted note: hello");
    expect(JSON.stringify(f.submittedInputs)).not.toContain("never-read");
  });
  it("maps high thinking to native adaptive effort without exposing private reasoning", async () => {
    const f = fixture();
    await f.transport.runAttempt({ params: params({ thinkLevel: "high", reasoningLevel: "off" }), env });
    expect(f.options()).toMatchObject({ thinking: { type: "adaptive", display: "omitted" }, effort: "high" });
    expect(f.options()?.tools).toEqual([]);
  });
  it("forwards native assistant-start before text for Discord typing", async () => {
    const events: string[] = [];
    const f = fixture([
      init,
      { type: "stream_event", event: { type: "message_start" } },
      { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "OK" } } },
      success,
    ]);
    await f.transport.runAttempt({ params: params({
      onAssistantMessageStart: async () => { events.push("start"); },
      onPartialReply: async () => { events.push("text"); },
    }), env });
    expect(events).toEqual(["start", "text"]);
  });
  it("emits one start for each native message, including tool-only messages", async () => {
    const start = vi.fn();
    const f = fixture([init,
      { type: "stream_event", event: { type: "message_start" } },
      { type: "stream_event", event: { type: "message_stop" } },
      { type: "stream_event", event: { type: "message_start" } },
      success]);
    await f.transport.runAttempt({ params: params({ onAssistantMessageStart: start }), env });
    expect(start).toHaveBeenCalledTimes(2);
  });
  it("suppresses live assistant-start and text together", async () => {
    const start = vi.fn(); const partial = vi.fn();
    const f = fixture([init,
      { type: "stream_event", event: { type: "message_start" } },
      { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "OK" } } },
      success]);
    await f.transport.runAttempt({ params: params({ suppressLiveStreamOutput: true,
      onAssistantMessageStart: start, onPartialReply: partial }), env });
    expect(start).not.toHaveBeenCalled(); expect(partial).not.toHaveBeenCalled();
  });
  it("does not signal typing before verified SDK initialization", async () => {
    const start = vi.fn();
    const f = fixture([{ type: "stream_event", event: { type: "message_start" } }, init, success]);
    await expect(f.transport.runAttempt({ params: params({ onAssistantMessageStart: start }), env }))
      .rejects.toMatchObject({ preDispatch: false });
    expect(start).not.toHaveBeenCalled(); expect(f.close).toHaveBeenCalled();
  });
  it.each(["cancel", "reject"])("cleans up without text after assistant-start %s", async mode => {
    const partial = vi.fn(); const controller = new AbortController();
    const f = fixture([init,
      { type: "stream_event", event: { type: "message_start" } },
      { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "late" } } },
      success]);
    await expect(f.transport.runAttempt({ params: params({ abortSignal: controller.signal,
      onAssistantMessageStart: async () => {
        if (mode === "cancel") controller.abort(); else throw Error("callback refused");
      }, onPartialReply: partial }), env })).rejects.toMatchObject({ preDispatch: false });
    expect(partial).not.toHaveBeenCalled(); expect(f.close).toHaveBeenCalled();
  });
  it("starts a fresh partial text buffer for each SDK assistant message", async () => {
    const partial = vi.fn();
    const f = fixture([init,
      { type: "stream_event", event: { type: "message_start" } },
      { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Checking" } } },
      { type: "stream_event", event: { type: "message_stop" } },
      { type: "stream_event", event: { type: "message_start" } },
      { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "OK" } } },
      success]);
    await f.transport.runAttempt({ params: params({ onPartialReply: partial }), env });
    expect(partial.mock.calls).toEqual([[{ text: "Checking" }], [{ text: "OK" }]]);
  });
  it("maps stream + terminal, forwards resume and fixes the zero tool options", async () => {
    const f = fixture(); const partial = vi.fn();
    const out = await f.transport.runAttempt({ params: params({ onPartialReply: partial }), env, resumeNativeSessionId: "native-1" });
    expect(("terminal" in out.result ? out.result.terminal : undefined)).toEqual({ kind: "ok" }); expect(out.result.assistantTexts).toEqual(["OK"]);
    expect(partial).toHaveBeenCalledWith({ text: "OK" }); expect(f.submitted()).toBe(1);
    expect(f.options()).toMatchObject({ tools: [], mcpServers: {}, strictMcpConfig: true, settingSources: [], skills: [], plugins: [], hooks: {}, maxTurns: 1, thinking: { type: "disabled" }, resume: "native-1", settings: { disableAllHooks: true }, permissionMode: "dontAsk" });
    expect(f.options()?.systemPrompt).not.toContain("SDK tool routing:");
    expect(await f.options()!.canUseTool!("Bash", {}, {} as never)).toMatchObject({ behavior: "deny" });
    expect(f.close).toHaveBeenCalled();
  });
  it.each([ { disableTools: false }, { toolOverrides: { mcpServers: { external: false } } }, { toolOverrides: { skills: { disabled: false } } }, { prompt: "/login" }, { modelId: "default" }, { resolvedApiKey: "fixture-key" }, { authProfileId: "api" }, { hostCapabilities: undefined }, { sandbox: {} }, { media: [{}] } ])("rejects unsupported host boundary %j before SDK", async extra => {
    const f = fixture(); await expect(f.transport.runAttempt({ params: params(extra as Partial<AgentHarnessAttemptParams>), env })).rejects.toMatchObject({ preDispatch: true }); expect(f.q).not.toHaveBeenCalled();
  });
  it("honors a modelPolicy denial before SDK creation", async () => {
    const f = fixture(); const p = params(); p.hostCapabilities = { ...p.hostCapabilities!, bindModelExecution: () => { throw Error("denied"); } };
    await expect(f.transport.runAttempt({ params: p, env })).rejects.toThrow("denied"); expect(f.q).not.toHaveBeenCalled();
  });
  it.each(["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY"])("rejects %s before SDK", async key => {
    const f = fixture(); await expect(f.transport.runAttempt({ params: params(), env: { [key]: "fixture" } })).rejects.toMatchObject({ preDispatch: true }); expect(f.q).not.toHaveBeenCalled();
  });
  it.each([{ apiKeySource: "apiKeyHelper", apiProvider: "firstParty", subscriptionType: "pro" }, { apiKeySource: "none", apiProvider: "bedrock", subscriptionType: "pro" }, { apiKeySource: "none", apiProvider: "firstParty", subscriptionType: "" }])("never submits prompt on invalid SDK auth", async account => {
    const f = fixture([], account as AccountInfo); await expect(f.transport.runAttempt({ params: params(), env })).rejects.toMatchObject({ preDispatch: true }); expect(f.submitted()).toBe(0); expect(f.close).toHaveBeenCalled();
  });
  it("rejects the observed optional account shape before prompt release", async () => {
    const f = fixture([], { apiProvider: "firstParty", subscriptionType: "Claude Pro" });
    await expect(f.transport.runAttempt({ params: params(), env })).rejects.toMatchObject({ preDispatch: true });
    expect(f.submitted()).toBe(0);
  });
  it("rejects managed settings without creating a subprocess", async () => {
    const q = vi.fn(); const transport = createSdkTransport({ executable: "/test/claude", model, contextDependencies, query: q, resolveSettings: (async () => ({ effective: { apiKeyHelper: "danger" }, sources: [], provenance: {} })) as typeof resolveSettings });
    await expect(transport.runAttempt({ params: params(), env })).rejects.toThrow("Ambient"); expect(q).not.toHaveBeenCalled();
  });
  it.each([[{ ...init, tools: ["Bash"] }, success], [{ ...init, model: "other" }, success], [init], [init, { ...success, is_error: true }], [init, { type: "assistant", message: { content: [{ type: "tool_use" }] } }]].map(messages => ({ messages })))("fails closed on malformed or unsafe terminal stream", async ({ messages }) => {
    const f = fixture(messages); await expect(f.transport.runAttempt({ params: params(), env })).rejects.toMatchObject({ preDispatch: false });
  });
  it("bounds a stalled SDK account preflight and closes", async () => {
    const close = vi.fn(); const transport = createSdkTransport({ executable: "/test/claude", model, contextDependencies, resolveSettings: async () => ({ effective: {}, sources: [], provenance: {} }), query: (() => ({ accountInfo: () => new Promise(() => {}), close, return: async () => ({ done: true, value: undefined }) })) as unknown as typeof query });
    await expect(transport.runAttempt({ params: params({ timeoutMs: 10 }), env })).rejects.toMatchObject({ code: "timeout", preDispatch: true }); expect(close).toHaveBeenCalled();
  });
  it("honors pre-abort with zero SDK creations", async () => {
    const f = fixture(); const c = new AbortController(); c.abort(); await expect(f.transport.runAttempt({ params: params({ abortSignal: c.signal }), env })).rejects.toMatchObject({ code: "cancelled", preDispatch: true }); expect(f.q).not.toHaveBeenCalled();
  });
  it("cancels an active stalled stream without replay", async () => {
    const close = vi.fn(); let started!: () => void; const ready = new Promise<void>(r => { started = r; });
    const q = (({ prompt }: Parameters<typeof query>[0]) => Object.assign((async function* () { for await (const _ of prompt as AsyncIterable<unknown>) {} started(); await new Promise(() => {}); })(), { accountInfo: async () => ({ apiKeySource: "none", apiProvider: "firstParty", subscriptionType: "pro" }), close, return: async () => ({ done: true, value: undefined }) })) as unknown as typeof query;
    const transport = createSdkTransport({ executable: "/test/claude", model, contextDependencies, query: q, resolveSettings: async () => ({ effective: {}, sources: [], provenance: {} }) });
    const run = transport.runAttempt({ params: params(), env }); const check = expect(run).rejects.toMatchObject({ code: "cancelled", preDispatch: false, sideEffectsStarted: true }); await ready; await transport.cancel("host-1"); await check; expect(close).toHaveBeenCalled();
  });
});

describe("review regressions", () => {
  it.each(["HOME", "CLAUDE_CONFIG_DIR", "CLAUDE_SECURESTORAGE_CONFIG_DIR", "CLAUDE_CODE_REMOTE_SETTINGS_PATH", "ANTHROPIC_BASE_URL", "XDG_CONFIG_HOME"])("rejects resolver/child %s mismatch", name => {
    expect(() => assertSettingsEnvironmentMatches({}, { [name]: "fixture" })).toThrow("environment/config root differ");
    expect(() => assertSettingsEnvironmentMatches({ [name]: "fixture" }, {})).toThrow();
  });
  it("matches the same sanitized resolver/child environment", () => {
    expect(() => assertSettingsEnvironmentMatches({ HOME: "/fixture" }, { HOME: "/fixture" })).not.toThrow();
  });
  it.each(["pro", "Claude Pro", "MAX", "Claude Max", "team", "Claude Team", "enterprise", "Claude Enterprise"])("normalizes exact known subscription %s", value => expect(isKnownSubscription(value)).toBe(true));
  it.each(["professional", "not pro", "Claude Pro trial", "max-api", "", undefined, null, 42])("does not substring-match %s", value => expect(isKnownSubscription(value)).toBe(false));
  it.each([{ thinkLevel: "xhigh" }, { streamParams: { temperature: 0 } }, { images: [{}] }, { fastMode: true }, { reasoningLevel: "raw" }, { clientTools: [{}] }, { continuation: { prompt: "old", messages: [] } }, { sessionManager: {} }, { transcriptPrompt: "different body" }, { contextWindow: "large" }, { imageOrder: [{}] }])("rejects unsupported input %j", async extra => {
    const f = fixture();
    await expect(f.transport.runAttempt({ params: params(extra as Partial<AgentHarnessAttemptParams>), env })).rejects.toMatchObject({ preDispatch: true });
    expect(f.q).not.toHaveBeenCalled();
  });
  it("accepts documented no-operator-policy source while retaining active host checks", async () => {
    const f = fixture(); const p = params();
    p.hostCapabilities = { ...p.hostCapabilities, bindModelExecution: () => undefined };
    await expect(f.transport.runAttempt({ params: p, env })).resolves.toMatchObject({ nativeSessionId: "native-1" }); expect(f.q).toHaveBeenCalledOnce();
  });
  it("produces only an attempt-local public text snapshot, not transcript ownership", async () => {
    const f = fixture(); const { result } = await f.transport.runAttempt({ params: params(), env });
    expect(result.messagesSnapshot).toHaveLength(2);
    expect(result.lastAssistant).toMatchObject({ role: "assistant", content: [{ type: "text", text: "OK" }], model });
    expect(result.messagesSnapshot[1]).toBe(result.lastAssistant);
    expect(result.assistantTranscriptOwned).toBeUndefined();
  });
  it("accepts the exact observed subscription alias only with explicit source proof", async () => {
    const f = fixture(undefined, { apiKeySource: "none", apiProvider: "firstParty", subscriptionType: "Claude Pro" });
    expect((await f.transport.runAttempt({ params: params(), env })).result.assistantTexts).toEqual(["OK"]);
  });
  it("blocks the real query even when the injected resolver returns effective {}", async () => {
    const transport = createSdkTransport({ executable: "/test/claude", model, contextDependencies, resolveSettings: async () => ({ effective: {}, sources: [], provenance: {} }) });
    await expect(transport.runAttempt({ params: params(), env })).rejects.toThrow("Context dependency injection is offline-fixture only");
  });
  it("checks nonempty raw policy sources even if effective {}", async () => {
    const q = vi.fn(); const transport = createSdkTransport({ executable: "/test/claude", model, contextDependencies, query: q, resolveSettings: async () => ({ effective: {}, provenance: {}, sources: [{ source: "managed", settings: { disableAllHooks: true } }] }) });
    await expect(transport.runAttempt({ params: params(), env })).rejects.toThrow("Ambient"); expect(q).not.toHaveBeenCalled();
  });
  it("rechecks authority after settings preparation and before query spawn", async () => {
    const q = vi.fn(); let revoked = false; const p = params(); p.hostCapabilities = { ...p.hostCapabilities, assertActive() { if (revoked) throw Error("revoked"); } };
    const transport = createSdkTransport({ executable: "/test/claude", model, contextDependencies, query: q, resolveSettings: async () => { revoked = true; return { effective: {}, sources: [], provenance: {} }; } });
    await expect(transport.runAttempt({ params: p, env })).rejects.toMatchObject({ preDispatch: true }); expect(q).not.toHaveBeenCalled();
  });
  it.each(["account", "partial", "eof", "usage", "settlement"])("never returns ok when authority revoked at %s", async stage => {
    let revoked = false; let submitted = 0; const release = vi.fn();
    const p = params({ onPartialReply: async () => { if (stage === "partial") revoked = true; } });
    p.hostCapabilities = { ...p.hostCapabilities, assertActive() { if (revoked) throw Error("revoked"); }, reportOutputTokens() { if (stage === "usage") revoked = true; }, bindModelExecution: () => ({ signal: new AbortController().signal, assertCurrent() { if (revoked) throw Error("revoked"); }, release }) };
    const q = (({ prompt }: Parameters<typeof query>[0]) => Object.assign((async function* () {
      for await (const _ of prompt as AsyncIterable<unknown>) { submitted++; }
      yield init; yield { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "OK" } } }; yield success;
      if (stage === "eof") revoked = true;
    })(), { accountInfo: async () => { if (stage === "account") revoked = true; return { apiKeySource: "none", apiProvider: "firstParty", subscriptionType: "pro" }; }, close() {}, return: async () => { if (stage === "settlement") revoked = true; return { done: true, value: undefined }; } })) as unknown as typeof query;
    const transport = createSdkTransport({ executable: "/test/claude", model, contextDependencies, query: q, resolveSettings: async () => ({ effective: {}, sources: [], provenance: {} }) });
    await expect(transport.runAttempt({ params: p, env })).rejects.toMatchObject({ preDispatch: stage === "account", sideEffectsStarted: stage !== "account" });
    expect(submitted).toBe(stage === "account" ? 0 : 1); expect(release).toHaveBeenCalledOnce();
  });
  it("waits for bounded SDK cleanup before releasing binding, reentry or dispose", async () => {
    let allowDrain!: () => void; let closing!: () => void;
    const drain = new Promise<void>(r => { allowDrain = r; }); const closeStarted = new Promise<void>(r => { closing = r; });
    const release = vi.fn(); const p = params(); p.hostCapabilities = { ...p.hostCapabilities, bindModelExecution: () => ({ signal: new AbortController().signal, assertCurrent() {}, release }) };
    const q = (({ prompt }: Parameters<typeof query>[0]) => Object.assign((async function* () { for await (const _ of prompt as AsyncIterable<unknown>) {} yield init; yield success; })(), { accountInfo: async () => ({ apiKeySource: "none", apiProvider: "firstParty", subscriptionType: "pro" }), close() { closing(); }, return: async () => { await drain; return { done: true, value: undefined }; } })) as unknown as typeof query;
    const transport = createSdkTransport({ executable: "/test/claude", model, contextDependencies, query: q, resolveSettings: async () => ({ effective: {}, sources: [], provenance: {} }) });
    const run = transport.runAttempt({ params: p, env }); const check = run.catch(e => e);
    await closeStarted; expect(release).not.toHaveBeenCalled();
    await expect(transport.runAttempt({ params: p, env })).rejects.toThrow("busy");
    let disposed = false; const disposing = Promise.resolve(transport.dispose!()).then(() => { disposed = true; });
    await Promise.resolve(); expect(disposed).toBe(false); expect(release).not.toHaveBeenCalled();
    allowDrain(); await check; await disposing; expect(release).toHaveBeenCalledOnce(); expect(disposed).toBe(true);
  });
  it("quarantines on cleanup timeout without releasing the binding", async () => {
    vi.useFakeTimers();
    try {
      let closing!: () => void; const closed = new Promise<void>(r => { closing = r; }); const release = vi.fn();
      const p = params(); p.hostCapabilities = { ...p.hostCapabilities, bindModelExecution: () => ({ signal: new AbortController().signal, assertCurrent() {}, release }) };
      const q = (({ prompt }: Parameters<typeof query>[0]) => Object.assign((async function* () { for await (const _ of prompt as AsyncIterable<unknown>) {} yield init; yield success; })(), { accountInfo: async () => ({ apiKeySource: "none", apiProvider: "firstParty", subscriptionType: "pro" }), close() { closing(); }, return: () => new Promise(() => {}) })) as unknown as typeof query;
      const transport = createSdkTransport({ executable: "/test/claude", model, contextDependencies, query: q, resolveSettings: async () => ({ effective: {}, sources: [], provenance: {} }) });
      const check = expect(transport.runAttempt({ params: p, env })).rejects.toThrow("drain uncertain"); await closed;
      await vi.advanceTimersByTimeAsync(3001); await check; expect(release).not.toHaveBeenCalled();
      await expect(transport.runAttempt({ params: params({ sessionId: "other" }), env })).rejects.toThrow("unavailable");
      await expect(transport.dispose!()).rejects.toThrow("quarantined");
    } finally { vi.useRealTimers(); }
  });
});

it("maps cache usage into the minimal public snapshot", async () => {
  const f = fixture([init, { ...success, usage: { input_tokens: 2, output_tokens: 1, cache_read_input_tokens: 4, cache_creation_input_tokens: 3 } }]);
  const { result } = await f.transport.runAttempt({ params: params({ thinkLevel: "off" }), env });
  expect(result.lastAssistant?.usage).toMatchObject({ input: 2, output: 1, cacheRead: 4, cacheWrite: 3, totalTokens: 10 });
  expect(result.attemptUsage).toMatchObject({ input: 2, output: 1, cacheRead: 4, cacheWrite: 3, total: 10 });
});
it.each([-1, NaN, 0.5])("rejects invalid usage before settlement %s", async output_tokens => {
  const f = fixture([init, { ...success, usage: { input_tokens: 2, output_tokens } }]);
  await expect(f.transport.runAttempt({ params: params(), env })).rejects.toMatchObject({ preDispatch: false });
});

function fullHost() {
 const snapshots: Awaited<ReturnType<NonNullable<AgentHarnessAttemptParams["hostCapabilities"]["readTurnSnapshot"]>>>[] = [];
 const history: AgentMessage[] = [{ role: "user", content: "Older canonical request", timestamp: 1 }, { role: "user", content: "Reply OK", timestamp: 2 }];
 const source = {};
 const invokeTool = vi.fn<NonNullable<AgentHarnessAttemptParams["hostCapabilities"]["invokeTool"]>>(async ({ tool, input, signal }) => {
   signal?.throwIfAborted();
   if (input.value === "deny") return { result: { content: [{ type: "text", text: "host approval denied" }], details: {} }, isError: true };
   const result = await tool.execute("host-call", input, signal);
   history.push({ role: "toolResult", toolCallId: "host-call", toolName: tool.name, content: result.content, details: result.details, isError: false, timestamp: 3 });
   return { result, isError: false };
 });
 const tool: AnyAgentTool = { name: "host_echo", label: "Echo", description: "Fixture admitted tool", parameters: { type: "object", properties: { value: { type: "string" } }, required: ["value"], additionalProperties: false },
  async execute() { return { content: [{ type: "text", text: "authorized host effect" }], details: {} }; } };
 const host: AgentHarnessAttemptParams["hostCapabilities"] = { ...testHostCapabilities,
  bindModelExecution: () => undefined, retainSourceAuthority: () => ({ sourceIdentity: source, assertCurrent() {}, release() {} }),
  createToolSurfaceAsync: async () => [tool], invokeTool,
  prepareTranscript: async () => ({ messages: [...history], currentUserMessage: { role: "user", content: "Reply OK", timestamp: 2 }, prePromptMessageCount: history.length - 1 }),
  appendAssistantMessage: vi.fn(async ({ text }) => { history.push({ role: "assistant", content: [{ type: "text", text }], api: "anthropic-messages", provider: CLAUDE_NATIVE_PROVIDER_ID, model, stopReason: "stop", timestamp: 4, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } }); }),
  readSettledTurnSnapshot: async () => host.readTurnSnapshot!(),
  readTurnSnapshot: async () => { const snapshot = { messagesSnapshot: [...history], toolMetas: [{ toolName: "host_echo", toolCallId: "host-call" }], didSendViaMessagingTool: true, messagingToolSentTexts: ["trusted host fact"], messagingToolSentMediaUrls: [], messagingToolSentTargets: [] }; snapshots.push(snapshot); return snapshot; },
 };
 return { host, history, invokeTool, snapshots };
}
async function invokeBridge(options: NonNullable<Parameters<typeof query>[0]["options"]>, value = "allow") {
 expect(options.tools).toEqual([]); expect(options.disallowedTools).toBeUndefined();
 expect(await options.canUseTool!("Bash", {}, { signal: new AbortController().signal, toolUseID: "native-denied", requestId: "permission-native" })).toMatchObject({ behavior: "deny" });
 const permission = await options.canUseTool!("mcp__openclaw_host__host_echo", { value }, { signal: new AbortController().signal, toolUseID: "host-allowed", requestId: "permission-host" });
 expect(permission).toMatchObject({ behavior: "allow" });
 const server = options.mcpServers?.openclaw_host;
 if (!server || server.type !== "sdk") throw Error("Actual SDK MCP server required");
 const client = new Client({ name: "offline-sdk", version: "1" }); const [a, b] = InMemoryTransport.createLinkedPair();
 await server.instance.connect(b); await client.connect(a);
 try { return await client.callTool({ name: "host_echo", arguments: { value } }); } finally { await client.close(); }
}
describe("configured MCP stays behind the host-owned bridge", () => {
 it("requests host-owned configured MCP and invokes its exact admitted tool", async () => {
  const h = fullHost(); const admitted = await h.host.createToolSurfaceAsync!({});
  const create = vi.fn(async (options: Parameters<NonNullable<AgentHarnessAttemptParams["hostCapabilities"]["createToolSurfaceAsync"]>>[0]) =>
   Reflect.get(options, "includeConfiguredMcp") === true ? admitted : []);
  h.host = Object.assign({ ...h.host, createToolSurfaceAsync: create }, { supportsConfiguredMcpTools: true as const });
  const f = fixture([{ ...init, tools: ["mcp__openclaw_host__host_echo"], mcp_servers: [{ name: "openclaw_host", status: "connected" }] }, success],
   undefined, async options => { expect(await invokeBridge(options)).toMatchObject({ isError: false }); });
  const out = await f.transport.runAttempt({ params: params({ disableTools: false, hostCapabilities: h.host,
   config: { mcp: { servers: { fixture: { command: "/fixture/never-spawned" } } } } }), env });
  expect(out.result).toMatchObject({ terminal: { kind: "ok" } });
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ includeConfiguredMcp: true }));
  expect(h.invokeTool).toHaveBeenCalledOnce(); expect(h.invokeTool.mock.calls[0]![0].tool).toBe(admitted[0]);
  expect(Object.keys(f.options()!.mcpServers!)).toEqual(["openclaw_host"]);
  expect(f.options()).toMatchObject({ tools: [], strictMcpConfig: true, settingSources: [] });
  expect(out.result).toBe(h.snapshots.at(-1));
 });
 it.each([
  { config: { mcp: { servers: { fixture: { command: "/fixture/never-spawned" } } } } },
  { toolOverrides: { mcpServers: { fixture: false } } },
  { toolOverrides: { mcpToolsDeny: { fixture: ["get_status"] } } },
 ])("rejects MCP configuration on a legacy host before binding or SDK dispatch %j", async extra => {
  const h = fullHost(); const create = vi.fn(h.host.createToolSurfaceAsync!); const bind = vi.fn(h.host.bindModelExecution!);
  h.host = { ...h.host, createToolSurfaceAsync: create, bindModelExecution: bind };
  const f = fixture();
  await expect(f.transport.runAttempt({ params: params({ ...extra, disableTools: false, hostCapabilities: h.host }), env }))
   .rejects.toMatchObject({ preDispatch: true, sideEffectsStarted: false, message: "Host-owned configured MCP capability unavailable" });
  expect(create).not.toHaveBeenCalled(); expect(bind).not.toHaveBeenCalled(); expect(f.q).not.toHaveBeenCalled();
 });
 it.each([false, "true", 1])("requires the exact boolean capability marker, not %j", async marker => {
  const h = fullHost(); Object.defineProperty(h.host, "supportsConfiguredMcpTools", { value: marker });
  const f = fixture();
  await expect(f.transport.runAttempt({ params: params({ disableTools: false, hostCapabilities: h.host,
   toolOverrides: { mcpServers: { fixture: false } } }), env })).rejects.toMatchObject({ preDispatch: true });
  expect(f.q).not.toHaveBeenCalled();
 });
 it("requires the async factory as well as the capability marker", async () => {
  const h = fullHost(); const { createToolSurfaceAsync: _factory, ...withoutFactory } = h.host;
  const host = Object.assign(withoutFactory, { supportsConfiguredMcpTools: true as const }); const f = fixture();
  await expect(f.transport.runAttempt({ params: params({ disableTools: false, hostCapabilities: host,
   toolOverrides: { mcpServers: { fixture: false } } }), env })).rejects.toMatchObject({ preDispatch: true });
  expect(f.q).not.toHaveBeenCalled();
 });
 it("preserves the legacy base-only surface when MCP is not requested", async () => {
  const h = fullHost(); const create = vi.fn(h.host.createToolSurfaceAsync!);
  h.host = { ...h.host, createToolSurfaceAsync: create };
  const f = fixture([{ ...init, tools: ["mcp__openclaw_host__host_echo"], mcp_servers: [{ name: "openclaw_host", status: "connected" }] }, success]);
  const out = await f.transport.runAttempt({ params: params({ disableTools: false, hostCapabilities: h.host }), env });
  expect(out.result).toMatchObject({ terminal: { kind: "ok" } });
  expect(create.mock.calls[0]![0]).not.toHaveProperty("includeConfiguredMcp");
 });
 it("never creates a host or native MCP surface when tools are disabled", async () => {
  const h = fullHost(); const create = vi.fn(h.host.createToolSurfaceAsync!);
  h.host = Object.assign({ ...h.host, createToolSurfaceAsync: create }, { supportsConfiguredMcpTools: true as const });
  const f = fixture();
  const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host,
   config: { mcp: { servers: { fixture: { command: "/fixture/never-spawned" } } } } }), env });
  expect(out.result).toMatchObject({ terminal: { kind: "ok" } }); expect(create).not.toHaveBeenCalled();
  expect(f.options()).toMatchObject({ tools: [], allowedTools: [], mcpServers: {}, disallowedTools: ["*"] });
 });
 it.each([
  { config: { mcp: { servers: { fixture: { command: "/fixture/never-spawned", enabled: false } } } } },
  { toolOverrides: { mcpServers: { fixture: false } } },
  { toolOverrides: { mcpToolsDeny: { fixture: ["get_status"] } } },
 ])("keeps host-filtered configured tools absent instead of opening another SDK server %j", async extra => {
  const h = fullHost(); const create = vi.fn(async () => [] as AnyAgentTool[]);
  h.host = Object.assign({ ...h.host, createToolSurfaceAsync: create }, { supportsConfiguredMcpTools: true as const });
  const f = fixture([{ ...init, mcp_servers: [{ name: "openclaw_host", status: "connected" }] }, success]);
  const out = await f.transport.runAttempt({ params: params({ ...extra, disableTools: false, hostCapabilities: h.host }), env });
  expect(out.result).toMatchObject({ terminal: { kind: "ok" } });
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ includeConfiguredMcp: true }));
  expect(f.options()!.allowedTools).toEqual([]); expect(Object.keys(f.options()!.mcpServers!)).toEqual(["openclaw_host"]);
  expect(h.invokeTool).not.toHaveBeenCalled();
 });
 it("retains session skill override rejection even with configured MCP support", async () => {
  const h = fullHost(); h.host = Object.assign({ ...h.host }, { supportsConfiguredMcpTools: true as const }); const f = fixture();
  await expect(f.transport.runAttempt({ params: params({ disableTools: false, hostCapabilities: h.host,
   toolOverrides: { skills: { fixture: false } } }), env }))
   .rejects.toMatchObject({ preDispatch: true, message: "Session skill override projection is unsupported" });
  expect(f.q).not.toHaveBeenCalled();
 });
 it("keeps the effective host allowlist narrower than the returned configured catalog", async () => {
  const h = fullHost(); h.host = Object.assign({ ...h.host }, { supportsConfiguredMcpTools: true as const });
  const f = fixture([{ ...init, mcp_servers: [{ name: "openclaw_host", status: "connected" }] }, success], undefined, async options => {
   expect(options.allowedTools).toEqual([]);
   expect(await options.canUseTool!("mcp__openclaw_host__host_echo", {}, { signal: new AbortController().signal, toolUseID: "denied", requestId: "permission-denied" }))
    .toMatchObject({ behavior: "deny" });
  });
  const out = await f.transport.runAttempt({ params: params({ disableTools: false, hostCapabilities: h.host, toolsAllow: [] }), env });
  expect(out.result).toMatchObject({ terminal: { kind: "ok" } }); expect(h.invokeTool).not.toHaveBeenCalled();
  expect(f.options()?.systemPrompt).toContain("Available SDK tool names: []");
  expect(f.options()?.systemPrompt).not.toContain("mcp__openclaw_host__host_echo");
 });
 it("does not dispatch the SDK after cancellation during configured tool preparation", async () => {
  const h = fullHost(); const abort = new AbortController(); const base = h.host.createToolSurfaceAsync!;
  let entered!: () => void; const preparing = new Promise<void>(resolve => { entered = resolve; });
  let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
  let completed!: () => void; const prepared = new Promise<void>(resolve => { completed = resolve; });
  h.host = Object.assign({ ...h.host, createToolSurfaceAsync: async (options: Parameters<typeof base>[0]) => {
   entered(); await gate; const tools = await base(options); completed(); return tools;
  } }, { supportsConfiguredMcpTools: true as const });
  const f = fixture();
  const pending = f.transport.runAttempt({ params: params({ disableTools: false, hostCapabilities: h.host, abortSignal: abort.signal }), env });
  const rejected = expect(pending).rejects.toMatchObject({ code: "cancelled", preDispatch: true });
  await preparing; abort.abort(); release(); await prepared; await rejected;
  expect(f.q).not.toHaveBeenCalled(); expect(h.invokeTool).not.toHaveBeenCalled();
 });
 it("invalidates native resume when captured MCP overrides change", async () => {
  const h = fullHost(); h.host = Object.assign({ ...h.host }, { supportsConfiguredMcpTools: true as const });
  const f = fixture([{ ...init, tools: ["mcp__openclaw_host__host_echo"], mcp_servers: [{ name: "openclaw_host", status: "connected" }] }, success]);
  const p = params({ disableTools: false, hostCapabilities: h.host, sessionFile: "/fixture/transcript", runId: "mcp-resume-1" });
  await f.transport.runAttempt({ params: p, env }); h.history.push({ role: "user", content: "followup", timestamp: 5 });
  await f.transport.runAttempt({ params: { ...p, prompt: "followup", runId: "mcp-resume-2",
   toolOverrides: { mcpToolsDeny: { fixture: ["get_status"] } } }, env });
  expect(f.options()?.resume).toBeUndefined();
 });
});

describe("full admitted host-turn wiring with mocked SDK network", () => {
 it("exposes implemented vision to the host-owned tool surface", async () => {
  const h = fullHost(); const create = vi.fn(h.host.createToolSurfaceAsync!);
  h.host = { ...h.host, createToolSurfaceAsync: create };
  const f = fixture([{ ...init, tools: ["mcp__openclaw_host__host_echo"], mcp_servers: [{ name: "openclaw_host", status: "connected" }] }, success]);
  const p = params({ disableTools: false, hostCapabilities: h.host }); p.model = { ...p.model, input: ["text", "image"] };
  await f.transport.runAttempt({ params: p, env });
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ modelHasVision: true }));
 });
 it.each([{ thinkLevel: "high" as const }, { reasoningLevel: "on" as const }, { reasoningLevel: "stream" as const }])("invalidates native resume on resolved thinking policy change %j", async patch => {
  const h = fullHost(); const f = fixture(); const p = params({ runId: "thinking-resume-1", sessionFile: "/fixture/transcript", hostCapabilities: h.host });
  await f.transport.runAttempt({ params: p, env }); h.history.push({ role: "user", content: "followup", timestamp: 5 });
  await f.transport.runAttempt({ params: { ...p, ...patch, runId: "thinking-resume-2", prompt: "followup" }, env });
  expect(f.options()?.resume).toBeUndefined();
 });
 it("reports cumulative SDK usage separately from final request context to canonical host", async () => {
  const h = fullHost();
  const f = fixture([init,
    { type: "assistant", parent_tool_use_id: null,
      message: { content: [{ type: "text", text: "OK" }],
        usage: { input_tokens: 2, output_tokens: 1,
          cache_read_input_tokens: 4, cache_creation_input_tokens: 3 } } },
    { ...success, usage: { input_tokens: 12, output_tokens: 3,
      cache_read_input_tokens: 8, cache_creation_input_tokens: 2 } },
  ]);
  const out = await f.transport.runAttempt({ params: params({ hostCapabilities: h.host }), env });
  expect(h.host.appendAssistantMessage).toHaveBeenCalledWith({ id: "final", text: "OK",
    tokenUsage: { input: 12, output: 3, cacheRead: 8, cacheWrite: 2, total: 25,
      contextUsage: { state: "available", promptTokens: 9, totalTokens: 10 } } });
  expect(out.result.attemptUsage).toMatchObject({ input: 12, output: 3, total: 25 });
 });
 it("projects canonical history and uses exact host tool settlement and snapshot", async () => {
  const h = fullHost(); const f = fixture([{ ...init, tools: ["mcp__openclaw_host__host_echo"], mcp_servers: [{ name: "openclaw_host", status: "connected" }] }, success], undefined, async options => { expect(await invokeBridge(options)).toMatchObject({ isError: false }); });
  const p = params({ disableTools: false, sessionFile: "/fixture/transcript", runId: "full-1", hostCapabilities: h.host });
  const out = await f.transport.runAttempt({ params: p, env });
  expect(h.invokeTool).toHaveBeenCalledOnce(); expect(h.host.appendAssistantMessage).toHaveBeenCalledWith(expect.objectContaining({ id: "final", text: "OK" }));
  expect(out.result).toBe(h.snapshots[0]); expect(out.result.messagesSnapshot).toEqual(h.history); expect(out.result.messagesSnapshot).toHaveLength(4);
  expect(out.result.assistantTranscriptOwned).toBe(true); expect(out.result.messagingToolSentTexts).toEqual(["trusted host fact"]);
  expect(f.options()?.systemPrompt).toContain("Fixture workspace instructions");
  expect(JSON.stringify(f.submittedInputs)).toContain("Older canonical request");
 });
 it("does not turn SDK permission into host approval", async () => {
  const h = fullHost(); const f = fixture([{ ...init, tools: ["mcp__openclaw_host__host_echo"], mcp_servers: [{ name: "openclaw_host", status: "connected" }] }, success], undefined, async options => { expect(await invokeBridge(options, "deny")).toMatchObject({ isError: true }); });
  await f.transport.runAttempt({ params: params({ disableTools: false, runId: "deny-1", hostCapabilities: h.host }), env });
  expect(h.invokeTool).toHaveBeenCalledOnce(); expect(h.history.some(m => m.role === "toolResult")).toBe(false);
 });
 it("supports compatible same-account/source native resume and resets without stale resurrection", async () => {
  const h = fullHost(); const f = fixture(); const p = params({ runId: "resume-1", sessionFile: "/fixture/transcript", hostCapabilities: h.host });
  await f.transport.runAttempt({ params: p, env }); h.history.push({ role: "user", content: "followup", timestamp: 5 });
  await f.transport.runAttempt({ params: { ...p, prompt: "followup", runId: "resume-2" }, env }); expect(f.options()?.resume).toBe("native-1");
  expect(JSON.stringify(f.submittedInputs[1])).not.toContain("Older canonical request");
  await f.transport.resetSession!(p.sessionId); h.history.push({ role: "user", content: "after-reset", timestamp: 6 });
  await f.transport.runAttempt({ params: { ...p, prompt: "after-reset", runId: "resume-3" }, env }); expect(f.options()?.resume).toBeUndefined();
 });
 it.each(["policy", "history", "source"])("invalidates native resume on %s change", async reason => {
  const h = fullHost(); const f = fixture(); const p = params({ runId: "compat-1", sessionFile: "/fixture/transcript", hostCapabilities: h.host });
  await f.transport.runAttempt({ params: p, env }); h.history.push({ role: "user", content: "followup", timestamp: 5 });
  if (reason === "policy") p.extraSystemPrompt = "Changed trusted system policy";
  if (reason === "history") h.history[0] = { role: "user", content: "rewritten history", timestamp: 1 };
  if (reason === "source") p.hostCapabilities = { ...h.host, retainSourceAuthority: () => ({ sourceIdentity: {}, assertCurrent() {}, release() {} }) };
  await f.transport.runAttempt({ params: { ...p, runId: "compat-2" }, env }); expect(f.options()?.resume).toBeUndefined();
 });
 it("quarantines uncertain host cleanup without releasing model/source authority", async () => {
  vi.useFakeTimers();
  try {
   const h = fullHost(); const release = vi.fn(); let started!: () => void; const cleaning = new Promise<void>(resolve => { started = resolve; });
   const create = h.host.createToolSurfaceAsync!;
   h.host = { ...h.host, bindModelExecution: () => ({ signal: new AbortController().signal, assertCurrent() {}, release }),
    createToolSurfaceAsync: async options => { options.registerRunCleanup?.(async () => { started(); await new Promise(() => {}); }); return create(options); } };
   const f = fixture([{ ...init, tools: ["mcp__openclaw_host__host_echo"], mcp_servers: [{ name: "openclaw_host", status: "connected" }] }, success]);
   const checked = expect(f.transport.runAttempt({ params: params({ disableTools: false, hostCapabilities: h.host }), env })).rejects.toThrow("cleanup uncertain");
   await cleaning; await vi.advanceTimersByTimeAsync(3001); await checked; expect(release).not.toHaveBeenCalled();
   await expect(f.transport.dispose!()).rejects.toThrow("quarantined");
  } finally { vi.useRealTimers(); }
 });
 it("retains a completed canonical host tool result when cancellation follows its effect", async () => {
  const h = fullHost(); const abort = new AbortController();
  const f = fixture([{ ...init, tools: ["mcp__openclaw_host__host_echo"], mcp_servers: [{ name: "openclaw_host", status: "connected" }] }, success], undefined, async options => { await invokeBridge(options); abort.abort(); });
  const out = await f.transport.runAttempt({ params: params({ disableTools: false, hostCapabilities: h.host, abortSignal: abort.signal }), env });
  expect(out.result).toBe(h.snapshots.at(-1));
  expect(out.result).toMatchObject({ terminal: { kind: "aborted", source: "external" }, replayMetadata: { replaySafe: false, hadPotentialSideEffects: true }, assistantTexts: [] });
  expect(out.result.currentAttemptAssistant).toBeUndefined();
  expect(h.history.some(message => message.role === "toolResult")).toBe(true);
  expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
 });
 it("never appends final assistant after an aborting host tool", async () => {
  const h = fullHost(); const abort = new AbortController(); h.host = { ...h.host, invokeTool: async () => { abort.abort(); throw Error("cancelled host tool"); } };
  const f = fixture([{ ...init, tools: ["mcp__openclaw_host__host_echo"], mcp_servers: [{ name: "openclaw_host", status: "connected" }] }, success], undefined, async options => { await invokeBridge(options); });
  const out = await f.transport.runAttempt({ params: params({ disableTools: false, hostCapabilities: h.host, abortSignal: abort.signal }), env });
  expect(out.result).toMatchObject({ terminal: { kind: "aborted" }, assistantTexts: [] });
  expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
 });
});

it.each(["throw", "terminal"])("retains exact settled delivery/media/spawn snapshot after SDK %s failure", async mode => {
 const h = fullHost(); const base = h.host.readTurnSnapshot!;
 h.host = { ...h.host, readSettledTurnSnapshot: async () => { const snapshot = await base(); return Object.assign(snapshot, { toolMediaUrls: ["/tmp/settled.png"], acceptedSessionSpawns: [{ runId:"child", childSessionKey:"agent:main:child", expectsCompletionMessage:true }] }); } };
 const f = fixture([{ ...init, tools:["mcp__openclaw_host__host_echo"], mcp_servers:[{name:"openclaw_host",status:"connected"}] }, { ...success, subtype:"error_during_execution", is_error:true }], undefined, async options => { await invokeBridge(options); if(mode === "throw") throw Error("SDK failed after effect"); });
 const out = await f.transport.runAttempt({ params:params({ disableTools:false, hostCapabilities:h.host }), env });
 expect(out.result).toBe(h.snapshots.at(-1));
 expect(out.result).toMatchObject({ terminal:{kind:"failed",source:"prompt"}, assistantTexts:[], messagingToolSentTexts:["trusted host fact"], toolMediaUrls:["/tmp/settled.png"], acceptedSessionSpawns:[{runId:"child"}], replayMetadata:{replaySafe:false,hadPotentialSideEffects:true} });
 expect(out.result.currentAttemptAssistant).toBeUndefined(); expect(out.result.lastAssistant).toBeUndefined(); expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
});
it("accepts disabled real host defaults but rejects enabled unsupported options", async () => {
 const f=fixture(); await f.transport.runAttempt({params:params({ fastMode:false, reasoningLevel:"off" }),env});
 for(const patch of [{fastMode:true},{reasoningLevel:"raw" as never}]) await expect(f.transport.runAttempt({params:params(patch),env})).rejects.toMatchObject({preDispatch:true});
});

it("retains canonical facts if external cancellation occurs during SDK cleanup", async () => {
 const h=fullHost(); const abort=new AbortController(); const q=vi.fn(({prompt}:Parameters<typeof query>[0])=>Object.assign((async function*(){for await(const _ of prompt as AsyncIterable<unknown>){} yield init as SDKMessage; yield success as SDKMessage;})(),{accountInfo:async()=>({apiKeySource:"none",apiProvider:"firstParty",subscriptionType:"pro"}),close(){},return:async()=>{abort.abort();return {done:true as const,value:undefined};}}) as unknown as Query);
 const t=createSdkTransport({executable:"/test/claude",model,contextDependencies,query:q,resolveSettings:async()=>({effective:{},sources:[],provenance:{}})});
 const out=await t.runAttempt({params:params({hostCapabilities:h.host,abortSignal:abort.signal}),env});
 expect(out.result).toBe(h.snapshots.at(-1)); expect(out.result).toMatchObject({terminal:{kind:"aborted",source:"external"},assistantTexts:[],replayMetadata:{replaySafe:false}}); expect(out.result.currentAttemptAssistant).toBeUndefined();
});
it("keeps SDK construction failures before dispatch thrown and preDispatch", async()=>{
 const q=vi.fn(()=>{throw Error("construction failed");});const h=fullHost();const t=createSdkTransport({executable:"/test/claude",model,contextDependencies,query:q,resolveSettings:async()=>({effective:{},sources:[],provenance:{}})});
 await expect(t.runAttempt({params:params({hostCapabilities:h.host}),env})).rejects.toMatchObject({preDispatch:true,sideEffectsStarted:false});expect(h.snapshots).toHaveLength(0);expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
});

it("rejects canonical hosts without captured settlement before model/tool dispatch", async()=>{
 const h=fullHost(); const {readSettledTurnSnapshot:_settlement,...legacy}=h.host; const f=fixture();
 await expect(f.transport.runAttempt({params:params({hostCapabilities:legacy}),env})).rejects.toMatchObject({preDispatch:true});expect(f.q).not.toHaveBeenCalled();expect(h.host.appendAssistantMessage).not.toHaveBeenCalled();
});

it("accepts only default legacy context with canonical host history", async () => {
  const engine = (id: string): NonNullable<AgentHarnessAttemptParams["contextEngine"]> => ({
    info: { id, name: "Fixture context engine" },
    ingest: async () => { throw Error("Canonical host owns history"); },
    assemble: async () => { throw Error("Canonical host owns history"); },
    compact: async () => { throw Error("Compaction is not part of this turn"); },
  });
  const h = fullHost();
  const prepareTranscript = vi.spyOn(h.host, "prepareTranscript");
  const f = fixture();
  const out = await f.transport.runAttempt({ params: params({ contextEngine: engine("legacy"), hostCapabilities: h.host }), env });
  expect(out.result).toMatchObject({ terminal: { kind: "ok" }, assistantTexts: ["OK"] });
  expect(prepareTranscript).toHaveBeenCalledOnce();
  expect(h.host.appendAssistantMessage).toHaveBeenCalledOnce();
  for (const patch of [
    { contextEngine: engine("custom"), hostCapabilities: fullHost().host },
    { contextEngine: engine("legacy") },
    { contextEngine: engine(""), hostCapabilities: fullHost().host },
  ]) {
    const rejected = fixture();
    await expect(rejected.transport.runAttempt({ params: params(patch), env })).rejects.toMatchObject({ preDispatch: true });
    expect(rejected.q).not.toHaveBeenCalled();
  }
});

it.each([
  { error: "server_error" as const, diagnostic: "API Error: 500 Internal server error" },
  { error: "invalid_request" as const, diagnostic: "diagnostics.previous_message_id: must be the id from a prior /v1/messages response" },
])("recovers next-turn canonical history after $error without automatic replay", async ({ error, diagnostic }) => {
  const h = fullHost();
  h.history[0] = { role: "user", content: "Synthetic nonce CHAIN-TEST-406", timestamp: 1 };
  const events: unknown[] = [init, success];
  const f = fixture(events);
  const p = params({ runId: "chain-1", sessionFile: "/fixture/transcript", hostCapabilities: h.host });
  await f.transport.runAttempt({ params: p, env });
  h.history.push({ role: "user", content: "first followup", timestamp: 5 });
  const failure: SDKResultError = { ...success, subtype: "error_during_execution", is_error: true,
    terminal_reason: "model_error", errors: [diagnostic] };
  events.splice(0, events.length, init, assistantError(error), failure);
  const failed = await f.transport.runAttempt({ params: { ...p, prompt: "first followup", runId: "chain-2" }, env });
  expect(f.options()?.resume).toBe("native-1");
  expect(failed.result).toMatchObject({ terminal: { kind: "failed" }, replayMetadata: { replaySafe: false, hadPotentialSideEffects: true } });
  expect(f.q).toHaveBeenCalledTimes(2);
  expect(h.host.appendAssistantMessage).toHaveBeenCalledOnce();
  expect(JSON.stringify(failed)).not.toContain(diagnostic);
  expect(JSON.stringify(h.history)).toContain("CHAIN-TEST-406");
  events.splice(0, events.length, init, success);
  h.history.push({ role: "user", content: "authorized next turn", timestamp: 6 });
  const recovered = await f.transport.runAttempt({ params: { ...p, prompt: "authorized next turn", runId: "chain-3" }, env });
  expect(recovered.result).toMatchObject({ terminal: { kind: "ok" } });
  expect(f.options()?.resume).toBeUndefined();
  expect(f.q).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(f.submittedInputs[2])).toContain("CHAIN-TEST-406");
  expect(h.host.appendAssistantMessage).toHaveBeenCalledTimes(2);
});
