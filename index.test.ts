import type { OpenClawPluginApi } from "openclaw/plugin-sdk/plugin-entry";
import { describe, expect, it, vi } from "vitest";
import plugin from "./index.js";
import { prepareSdkPreflight } from "./src/sdk-preflight.js";

vi.mock("./src/sdk-preflight.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("./src/sdk-preflight.js")>(),
  bundledExecutable: () => "/offline/never-spawn-claude",
  prepareSdkPreflight: vi.fn(async () => Object.freeze({})),
}));

function makeApi(registrationMode: OpenClawPluginApi["registrationMode"]) {
  const registerProvider = vi.fn();
  const registerAgentHarness = vi.fn();
  const openSyncKeyedStore = vi.fn(() => {
    const values = new Map<string, unknown>();
    return {
      lookup: (key: string) => values.get(key),
      register: (key: string, value: unknown) => values.set(key, value),
      delete: (key: string) => values.delete(key),
    };
  });
  const api = {
    registrationMode,
    registerProvider,
    registerAgentHarness,
    runtime: { state: { openSyncKeyedStore } },
  } as unknown as OpenClawPluginApi;
  return { api, registerProvider, registerAgentHarness, openSyncKeyedStore };
}

describe("plugin entry", () => {
  it.each(["claude-opus-5", "claude-fable-5", "claude-sonnet-5-5"])("admits current-runtime model %s through the published entry", async modelId => {
    const fixture = makeApi("discovery"); plugin.register?.(fixture.api);
    const harness = fixture.registerAgentHarness.mock.calls[0]![0];
    const scope = { config: {}, agentId: "fixture", agentDir: "/fixture/agent", workspaceDir: "/fixture/workspace" };
    const selection = { ...scope, provider: "ansai-claude-native", modelId };
    expect(harness.readModelCatalogReadiness(selection)).toBeUndefined();
    const rows = await harness.loadModelCatalog(scope);
    expect(rows).toEqual(expect.arrayContaining([expect.objectContaining({ id: modelId, nativeRuntime: "ansai-claude-native" })]));
    expect(harness.readModelCatalogReadiness(selection)).toEqual({ accountType: "subscription", authMode: "oauth" });
    expect(harness.supports({ provider: "ansai-claude-native", modelId, requestedRuntime: "ansai-claude-native",
      providerOwnerStatus: "owned", providerOwnerPluginIds: ["ansai-claude-native"],
      modelProvider: { api: "anthropic-messages", baseUrl: "https://claude-native.invalid", requestTransportOverrides: "none", endpointOverrides: "none",
        preparedAuth: { source: "harness", requirement: "subscription" }, runtimePolicy: { compatibleIds: ["ansai-claude-native"] } },
    })).toEqual({ supported: true, priority: 100 });
    expect(fixture.openSyncKeyedStore).not.toHaveBeenCalled();
    await harness.dispose(); expect(harness.readModelCatalogReadiness(selection)).toBeUndefined();
  });
  it("publishes scoped native OAuth readiness only after a lazy native preflight", async () => {
    vi.mocked(prepareSdkPreflight).mockClear();
    const fixture = makeApi("full");
    plugin.register?.(fixture.api);
    const harness = fixture.registerAgentHarness.mock.calls[0]![0];
    const scope = { config: {}, agentId: "fixture", agentDir: "/fixture/agent", workspaceDir: "/fixture/workspace" };
    const selection = { ...scope, provider: "ansai-claude-native", modelId: "claude-sonnet-4-6" };
    expect(typeof harness.loadModelCatalog).toBe("function");
    expect(typeof harness.readModelCatalogReadiness).toBe("function");
    expect(harness.readModelCatalogReadiness(selection)).toBeUndefined();
    expect(prepareSdkPreflight).not.toHaveBeenCalled();
    const rows = await harness.loadModelCatalog(scope);
    expect(rows).toEqual(expect.arrayContaining([expect.objectContaining({
      id: "claude-sonnet-4-6", provider: "ansai-claude-native", nativeRuntime: "ansai-claude-native",
    })]));
    expect(prepareSdkPreflight).toHaveBeenCalledOnce();
    expect(harness.readModelCatalogReadiness(selection)).toEqual({ accountType: "subscription", authMode: "oauth" });
    expect(prepareSdkPreflight).toHaveBeenCalledOnce();
    expect(fixture.openSyncKeyedStore).not.toHaveBeenCalled();
    await harness.dispose();
    expect(harness.readModelCatalogReadiness(selection)).toBeUndefined();
  });

  it.each(["full", "discovery"] as const)("registers a callable harness without opening state in %s", async (mode) => {
    const fixture = makeApi(mode);
    plugin.register?.(fixture.api);
    expect(fixture.openSyncKeyedStore).not.toHaveBeenCalled();
    expect(fixture.registerProvider).toHaveBeenCalledOnce();
    expect(fixture.registerAgentHarness).toHaveBeenCalledOnce();
    const harness = fixture.registerAgentHarness.mock.calls[0]![0];
    await harness.reset({ sessionId: "offline-lazy-state" });
    await harness.reset({ sessionId: "offline-lazy-state" });
    expect(fixture.openSyncKeyedStore).toHaveBeenCalledOnce();
  });

  it.each(["cli-metadata", "tool-discovery", "setup-only", "setup-runtime"] as const)("does not activate a harness in %s", (mode) => {
    const fixture = makeApi(mode);
    plugin.register?.(fixture.api);
    expect(fixture.registerProvider).toHaveBeenCalledOnce();
    expect(fixture.registerAgentHarness).not.toHaveBeenCalled();
    expect(fixture.openSyncKeyedStore).not.toHaveBeenCalled();
  });
});
