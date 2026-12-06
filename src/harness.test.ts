import type {
  AgentHarnessAttemptParams,
  AgentHarnessAttemptResult,
} from "./host-types.js";
import { describe, expect, it, vi } from "vitest";
import {
  CLAUDE_NATIVE_AUTH_MARKER,
  CLAUDE_NATIVE_BASE_URL,
  CLAUDE_NATIVE_HARNESS_ID,
  CLAUDE_NATIVE_MODEL_API,
  CLAUDE_NATIVE_PLUGIN_ID,
  CLAUDE_NATIVE_PROVIDER_ID,
} from "./constants.js";
import { ClaudeNativeError } from "./errors.js";
import { createClaudeNativeHarness } from "./harness.js";
import type { ClaudeSessionBinding, ClaudeSessionBindingStore } from "./session-binding.js";
import type { ClaudeRuntimeTransport } from "./transport.js";

function makeParams(overrides: Partial<AgentHarnessAttemptParams> = {}): AgentHarnessAttemptParams {
  return {
    provider: CLAUDE_NATIVE_PROVIDER_ID,
    modelId: "claude-sonnet-4-6",
    resolvedApiKey: CLAUDE_NATIVE_AUTH_MARKER,
    model: {
      id: "claude-sonnet-4-6",
      name: "Claude subscription default",
      api: CLAUDE_NATIVE_MODEL_API,
      provider: CLAUDE_NATIVE_PROVIDER_ID,
      baseUrl: CLAUDE_NATIVE_BASE_URL,
      reasoning: true,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 200_000,
      maxTokens: 64_000,
    } as AgentHarnessAttemptParams["model"],
    sessionId: "openclaw-session-1",
    workspaceDir: "/workspace",
    ...overrides,
  } as AgentHarnessAttemptParams;
}

function compatibleSession() {
  return { accountIdentityEpoch: "account-a", permissionPolicyFingerprint: "policy-a" };
}

function transportWith(
  runAttempt: ClaudeRuntimeTransport["runAttempt"],
  overrides: Partial<ClaudeRuntimeTransport> = {},
): ClaudeRuntimeTransport {
  return {
    runAttempt,
    cancel: vi.fn(),
    reset: vi.fn(),
    ...overrides,
  };
}

function makeStore(): ClaudeSessionBindingStore & { values: Map<string, ClaudeSessionBinding> } {
  const values = new Map<string, ClaudeSessionBinding>();
  return {
    values,
    lookup: (key) => values.get(key),
    register: (key, value) => values.set(key, value),
    delete: (key) => {
      values.delete(key);
    },
  };
}

describe("createClaudeNativeHarness", () => {
  it("claims only the exact provider and runtime pair", () => {
    const harness = createClaudeNativeHarness({ env: {} });
    expect(
      harness.supports({
        provider: CLAUDE_NATIVE_PROVIDER_ID,
        modelId: "claude-sonnet-4-6",
        requestedRuntime: CLAUDE_NATIVE_HARNESS_ID,
        providerOwnerStatus: "owned",
        providerOwnerPluginIds: [CLAUDE_NATIVE_PLUGIN_ID],
        modelProvider: { api: CLAUDE_NATIVE_MODEL_API, baseUrl: CLAUDE_NATIVE_BASE_URL, requestTransportOverrides: "none", endpointOverrides: "none", preparedAuth: { source: "harness", requirement: "subscription" }, runtimePolicy: { compatibleIds: [CLAUDE_NATIVE_HARNESS_ID] } },
      }),
    ).toEqual({ supported: true, priority: 100 });
    expect(
      harness.supports({
        provider: "anthropic-api",
        modelId: "claude",
        requestedRuntime: CLAUDE_NATIVE_HARNESS_ID,
      }),
    ).toEqual({
      supported: false,
      reason: `provider must be ${CLAUDE_NATIVE_PROVIDER_ID}`,
    });
    expect(
      harness.supports({
        provider: CLAUDE_NATIVE_PROVIDER_ID,
        modelId: "claude-sonnet-4-6",
        requestedRuntime: "embedded",
      }),
    ).toEqual({ supported: false, reason: "Claude native runtime is opt-in only" });
  });

  it("rejects ambiguous ownership and modified provider transports", () => {
    const harness = createClaudeNativeHarness({ env: {} });
    expect(
      harness.supports({
        provider: CLAUDE_NATIVE_PROVIDER_ID,
        modelId: "claude-sonnet-4-6",
        requestedRuntime: CLAUDE_NATIVE_HARNESS_ID,
        providerOwnerStatus: "ambiguous",
        providerOwnerPluginIds: [CLAUDE_NATIVE_PLUGIN_ID, "other"],
        modelProvider: { api: CLAUDE_NATIVE_MODEL_API, baseUrl: CLAUDE_NATIVE_BASE_URL, requestTransportOverrides: "none", endpointOverrides: "none", preparedAuth: { source: "harness", requirement: "subscription" }, runtimePolicy: { compatibleIds: [CLAUDE_NATIVE_HARNESS_ID] } },
      }),
    ).toEqual({ supported: false, reason: "Claude native provider ownership is not exclusive" });
    expect(
      harness.supports({
        provider: CLAUDE_NATIVE_PROVIDER_ID,
        modelId: "claude-sonnet-4-6",
        requestedRuntime: CLAUDE_NATIVE_HARNESS_ID,
        providerOwnerStatus: "owned",
        providerOwnerPluginIds: [CLAUDE_NATIVE_PLUGIN_ID],
        modelProvider: { api: CLAUDE_NATIVE_MODEL_API, baseUrl: "https://api.anthropic.com" },
      }),
    ).toEqual({ supported: false, reason: "Claude native provider transport was modified" });
  });

  it("accepts only exact canonical endpoints, including explicitly authored setup metadata", () => {
    const harness = createClaudeNativeHarness({ env: {} });
    const context = {
      provider: CLAUDE_NATIVE_PROVIDER_ID,
      modelId: "claude-sonnet-4-6",
      requestedRuntime: CLAUDE_NATIVE_HARNESS_ID,
      providerOwnerStatus: "owned" as const,
      providerOwnerPluginIds: [CLAUDE_NATIVE_PLUGIN_ID],
      modelProvider: {
        api: CLAUDE_NATIVE_MODEL_API,
        baseUrl: CLAUDE_NATIVE_BASE_URL,
        requestTransportOverrides: "none" as const,
        endpointOverrides: "present" as const,
        preparedAuth: { source: "harness" as const, requirement: "subscription" as const },
        runtimePolicy: { compatibleIds: [CLAUDE_NATIVE_HARNESS_ID] },
      },
    };
    expect(harness.supports(context).supported).toBe(true);
    expect(harness.supports({ ...context, modelProvider: {
      ...context.modelProvider, endpointOverrides: "none",
    } }).supported).toBe(true);
    for (const key of ["api", "baseUrl", "endpointOverrides", "preparedAuth", "runtimePolicy"] as const) {
      const incomplete: NonNullable<Parameters<typeof harness.supports>[0]["modelProvider"]> = { ...context.modelProvider };
      delete incomplete[key];
      expect(harness.supports({ ...context, modelProvider: incomplete }).supported).toBe(false);
    }
    for (const patch of [
      { api: "openai-responses" },
      { baseUrl: "https://api.anthropic.com" },
      { baseUrl: "https://claude-native.invalid/" },
      { baseUrl: "https://claude-native.invalid.attacker.example" },
      { requestTransportOverrides: "present" as const },
      { preparedAuth: { source: "profile" as const, requirement: "subscription" as const } },
      { preparedAuth: { source: "harness" as const, requirement: "api-key" as const } },
      { runtimePolicy: { compatibleIds: [] } },
      { request: { auth: { mode: "none" } } }, { request: { proxy: {} } },
      { request: { tls: {} } }, { request: { allowPrivateNetwork: false } },
    ]) {
      expect(harness.supports({ ...context, modelProvider: {
        ...context.modelProvider, ...patch,
      } }).supported).toBe(false);
    }
  });

  it("fails closed before dispatch when live transport is not wired", async () => {
    const harness = createClaudeNativeHarness({ env: {} });
    await expect(harness.runAttempt(makeParams())).rejects.toEqual(
      expect.objectContaining<Partial<ClaudeNativeError>>({
        code: "not_ready",
        preDispatch: true,
        sideEffectsStarted: false,
      }),
    );
  });

  it.each([
    { resolvedApiKey: "real-api-key" },
    { authProfileId: "stored-profile" },
    {
      model: {
        ...makeParams().model,
        baseUrl: "https://api.anthropic.com",
      } as AgentHarnessAttemptParams["model"],
    },
    {
      model: {
        ...makeParams().model,
        headers: { Authorization: "Bearer configured" },
      } as AgentHarnessAttemptParams["model"],
    },
  ])("rejects API/config credential route %# before transport dispatch", async (override) => {
    const runAttempt = vi.fn<ClaudeRuntimeTransport["runAttempt"]>();
    const harness = createClaudeNativeHarness({
      env: {},
      transport: transportWith(runAttempt),
    });

    await expect(harness.runAttempt(makeParams(override))).rejects.toEqual(
      expect.objectContaining<Partial<ClaudeNativeError>>({ preDispatch: true }),
    );
    expect(runAttempt).not.toHaveBeenCalled();
  });

  it("persists and resumes a compatible native session", async () => {
    const store = makeStore();
    const result = { text: "ok" } as unknown as AgentHarnessAttemptResult;
    const runAttempt = vi
      .fn<ClaudeRuntimeTransport["runAttempt"]>()
      .mockResolvedValueOnce({ result, nativeSessionId: "native-1" })
      .mockResolvedValueOnce({ result, nativeSessionId: "native-1" });
    const harness = createClaudeNativeHarness({
      env: {},
      now: () => 123,
      sessionStore: store,
      resolveSessionCompatibility: compatibleSession,
      transport: transportWith(runAttempt),
    });

    await expect(harness.runAttempt(makeParams())).resolves.toBe(result);
    await expect(harness.runAttempt(makeParams())).resolves.toBe(result);

    expect(runAttempt).toHaveBeenNthCalledWith(
      1,
      expect.not.objectContaining({ resumeNativeSessionId: expect.anything() }),
    );
    expect(runAttempt).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ resumeNativeSessionId: "native-1" }),
    );
    expect(store.values.get("openclaw-session-1")).toEqual(
      expect.objectContaining({ nativeSessionId: "native-1", updatedAt: 123 }),
    );
  });

  it("does not resume a binding after compatibility inputs change", async () => {
    const store = makeStore();
    const result = {} as AgentHarnessAttemptResult;
    const runAttempt = vi
      .fn<ClaudeRuntimeTransport["runAttempt"]>()
      .mockResolvedValue({ result, nativeSessionId: "native-1" });
    const harness = createClaudeNativeHarness({
      env: {},
      sessionStore: store,
      resolveSessionCompatibility: compatibleSession,
      transport: transportWith(runAttempt),
    });

    await harness.runAttempt(makeParams());
    await harness.runAttempt(makeParams({ modelId: "different-model" }));

    expect(runAttempt).toHaveBeenNthCalledWith(
      2,
      expect.not.objectContaining({ resumeNativeSessionId: expect.anything() }),
    );
  });

  it("rejects concurrent attempts for the same OpenClaw session", async () => {
    let release: (() => void) | undefined;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const result = {} as AgentHarnessAttemptResult;
    const transport: ClaudeRuntimeTransport = {
      async runAttempt() {
        await pending;
        return { result };
      },
      cancel: vi.fn(),
      reset: vi.fn(),
    };
    const harness = createClaudeNativeHarness({ env: {}, transport });
    const first = harness.runAttempt(makeParams());

    await expect(harness.runAttempt(makeParams())).rejects.toEqual(
      expect.objectContaining<Partial<ClaudeNativeError>>({ code: "busy", preDispatch: true }),
    );
    release?.();
    await expect(first).resolves.toBe(result);
  });

  it("resets the native session before deleting its binding", async () => {
    const store = makeStore();
    store.register("openclaw-session-1", {
      schemaVersion: 1,
      nativeSessionId: "native-1",
      compatKey: "compat",
      updatedAt: 1,
    });
    const reset = vi.fn();
    const harness = createClaudeNativeHarness({
      env: {},
      sessionStore: store,
      transport: {
        runAttempt: vi.fn(),
        cancel: vi.fn(),
        reset,
      },
    });

    await harness.reset?.({ sessionId: "openclaw-session-1", reason: "reset" });

    expect(reset).toHaveBeenCalledWith("native-1");
    expect(store.values.has("openclaw-session-1")).toBe(false);
  });

  it("does not recreate a binding when reset races an active attempt", async () => {
    const store = makeStore();
    let release: (() => void) | undefined;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const result = {} as AgentHarnessAttemptResult;
    const cancel = vi.fn();
    const reset = vi.fn();
    const harness = createClaudeNativeHarness({
      env: {},
      sessionStore: store,
      resolveSessionCompatibility: compatibleSession,
      transport: transportWith(
        async () => {
          await pending;
          return { result, nativeSessionId: "native-raced" };
        },
        { cancel, reset },
      ),
    });

    const attempt = harness.runAttempt(makeParams());
    const resetting = harness.reset?.({ sessionId: "openclaw-session-1", reason: "reset" });
    expect(cancel).toHaveBeenCalledWith("openclaw-session-1");
    release?.();
    await expect(attempt).resolves.toBe(result);
    await resetting;

    expect(store.values.has("openclaw-session-1")).toBe(false);
    expect(reset).toHaveBeenCalledWith("native-raced");
  });

  it("does not resume after the OAuth account epoch or permission policy changes", async () => {
    const store = makeStore();
    const result = {} as AgentHarnessAttemptResult;
    const runAttempt = vi
      .fn<ClaudeRuntimeTransport["runAttempt"]>()
      .mockResolvedValue({ result, nativeSessionId: "native-1" });
    let accountIdentityEpoch = "account-a";
    let permissionPolicyFingerprint = "policy-a";
    const harness = createClaudeNativeHarness({
      env: {},
      sessionStore: store,
      resolveSessionCompatibility: () => ({ accountIdentityEpoch, permissionPolicyFingerprint }),
      transport: transportWith(runAttempt),
    });

    await harness.runAttempt(makeParams());
    accountIdentityEpoch = "account-b";
    await harness.runAttempt(makeParams());
    permissionPolicyFingerprint = "policy-b";
    await harness.runAttempt(makeParams());

    expect(runAttempt).toHaveBeenNthCalledWith(
      2,
      expect.not.objectContaining({ resumeNativeSessionId: expect.anything() }),
    );
    expect(runAttempt).toHaveBeenNthCalledWith(
      3,
      expect.not.objectContaining({ resumeNativeSessionId: expect.anything() }),
    );
  });

  it("does not persist a resumable binding without account and policy fingerprints", async () => {
    const store = makeStore();
    const result = {} as AgentHarnessAttemptResult;
    const runAttempt = vi
      .fn<ClaudeRuntimeTransport["runAttempt"]>()
      .mockResolvedValue({ result, nativeSessionId: "native-1" });
    const harness = createClaudeNativeHarness({
      env: {},
      sessionStore: store,
      transport: transportWith(runAttempt),
    });

    await harness.runAttempt(makeParams());
    await harness.runAttempt(makeParams());

    expect(store.values.size).toBe(0);
    expect(runAttempt).toHaveBeenNthCalledWith(
      2,
      expect.not.objectContaining({ resumeNativeSessionId: expect.anything() }),
    );
  });
});

it("dispose retains the active lane until transport cleanup finishes, then forbids reentry", async () => {
  let resolveAttempt!: (value: Awaited<ReturnType<ClaudeRuntimeTransport["runAttempt"]>>) => void;
  let finishDrain!: () => void;
  const drained = new Promise<void>(resolve => { finishDrain = resolve; });
  let started!: () => void; const ready = new Promise<void>(resolve => { started = resolve; });
  const store = makeStore();
  const transport = transportWith(() => { started(); return new Promise(resolve => { resolveAttempt = resolve; }); }, { dispose: () => drained });
  const harness = createClaudeNativeHarness({ transport, sessionStore: store, env: {}, resolveSessionCompatibility: compatibleSession });
  const attempt = harness.runAttempt(makeParams()); await ready;
  let disposed = false; const disposing = Promise.resolve(harness.dispose!()).then(() => { disposed = true; });
  await expect(harness.runAttempt(makeParams())).rejects.toThrow("disposed");
  await Promise.resolve(); expect(disposed).toBe(false);
  finishDrain(); await Promise.resolve(); expect(disposed).toBe(false);
  resolveAttempt({ nativeSessionId: "native-disposed", result: { assistantTexts: ["OK"] } as AgentHarnessAttemptResult });
  await attempt; await disposing;
  expect(disposed).toBe(true); expect(store.values.size).toBe(0);
});

it("does not certify exact model policy or conversation policy from a fixture", () => {
  const harness = createClaudeNativeHarness({ env: {} });
  expect(harness.executionEnvironment).toBe("host-only");
  expect(harness.nativeModelPolicySupport).toBeUndefined();
  expect(harness.conversationToolPolicySupport).toBeUndefined();
});
