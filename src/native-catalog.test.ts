import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClaudeNativeModelCatalog, NATIVE_CATALOG_OBSERVATION_TTL_MS } from "./native-catalog.js";
import { prepareSdkPreflight } from "./sdk-preflight.js";
import { getClaudeNativeModelDefinition, getClaudeNativeModelDefinitions } from "./provider.js";
import * as providerModule from "./provider.js";

vi.mock("./sdk-preflight.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("./sdk-preflight.js")>(),
  bundledExecutable: () => "/offline/never-spawn-claude",
  prepareSdkPreflight: vi.fn(async () => Object.freeze({})),
}));
const scope = () => ({ config: {}, agentId: "fixture", agentDir: "/fixture/agent", workspaceDir: "/fixture/workspace" });
const selection = (s: ReturnType<typeof scope>) => ({ ...s, provider: "ansai-claude-native", modelId: "claude-sonnet-4-6" });
const ready = { accountType: "subscription", authMode: "oauth" };
const preflight = vi.mocked(prepareSdkPreflight);
beforeEach(() => { preflight.mockReset(); preflight.mockResolvedValue(Object.freeze({}) as never); });
afterEach(() => vi.restoreAllMocks());

describe("scoped native catalog observations", () => {
  it("publishes the actual provider capabilities, not a divergent second catalog", async () => {
    const s = scope(); const catalog = createClaudeNativeModelCatalog({ env: {} });
    expect(await catalog.load(s)).toEqual(getClaudeNativeModelDefinitions().map(model => ({
      id: model.id, name: model.name, api: model.api, input: model.input,
      reasoning: model.reasoning, contextWindow: model.contextWindow,
      provider: "ansai-claude-native",
      baseUrl: "https://claude-native.invalid", nativeRuntime: "ansai-claude-native",
    })));
    expect(preflight.mock.calls[0]![0]).toEqual(expect.objectContaining({ cwd: s.workspaceDir, signal: expect.any(AbortSignal) }));
    expect(catalog.read(selection(s))).toEqual(ready);
    expect(catalog.read(selection(s))).toEqual(ready);
    expect(preflight).toHaveBeenCalledOnce();
  });

  it("omits undefined optional catalog fields rather than publishing config-only shape", async () => {
    const s = scope(); const catalog = createClaudeNativeModelCatalog({ env: {} });
    const definitions = getClaudeNativeModelDefinitions();
    vi.spyOn(providerModule, "getClaudeNativeModelDefinitions").mockReturnValueOnce([
      { ...getClaudeNativeModelDefinition(), api: undefined, contextWindow: undefined }, ...definitions.slice(1),
    ]);
    const result = await catalog.load(s);
    expect(Array.isArray(result)).toBe(true);
    if (!Array.isArray(result)) throw Error("Expected native catalog rows");
    expect(result).toHaveLength(definitions.length);
    expect(Object.hasOwn(result[0]!, "api")).toBe(false);
    expect(Object.hasOwn(result[0]!, "contextWindow")).toBe(false);
    expect(Object.hasOwn(result[0]!, "cost")).toBe(false);
    expect(Object.hasOwn(result[0]!, "maxTokens")).toBe(false);
    expect(result[0]).toMatchObject({ id: "claude-sonnet-4-6", reasoning: true, input: ["text", "image"] });
  });

  it.each([
    { config: {} }, { agentId: "other" }, { agentDir: "/other" }, { workspaceDir: "/other" },
    { provider: "anthropic" }, { modelId: "claude-opus-4-6" },
    { modelId: "claude-opus-5-50" }, { modelId: "claude-haiku-5-50" }, { modelId: "claude-fable-5-1" }, { modelId: "claude-fable-5-2" },
  ])("does not transfer readiness across scope or model %j", async (delta) => {
    const s = scope(); const catalog = createClaudeNativeModelCatalog({ env: {} });
    await catalog.load(s);
    expect(catalog.read({ ...selection(s), ...delta })).toBeUndefined();
    expect(catalog.read(selection(s))).toEqual(ready);
    expect(preflight).toHaveBeenCalledOnce();
  });

  it("expires observations and rejects a backwards clock without running I/O", async () => {
    let clock = 1_000; const s = scope();
    const catalog = createClaudeNativeModelCatalog({ env: {}, now: () => clock });
    await catalog.load(s);
    clock += NATIVE_CATALOG_OBSERVATION_TTL_MS - 1;
    expect(catalog.read(selection(s))).toEqual(ready);
    clock += 1;
    expect(catalog.read(selection(s))).toBeUndefined();
    clock = 999;
    expect(catalog.read(selection(s))).toBeUndefined();
    expect(preflight).toHaveBeenCalledOnce();
  });

  it("revokes before refresh and stays unavailable after native denial", async () => {
    const s = scope(); const catalog = createClaudeNativeModelCatalog({ env: {} });
    await catalog.load(s);
    preflight.mockRejectedValueOnce(new Error("synthetic private status must not escape"));
    const refreshing = catalog.load(s);
    expect(catalog.read(selection(s))).toBeUndefined();
    expect(await refreshing).toEqual([]);
    expect(catalog.read(selection(s))).toBeUndefined();
  });

  it("prevents an old successful refresh from republishing after a newer failure", async () => {
    const s = scope(); const catalog = createClaudeNativeModelCatalog({ env: {} });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    preflight.mockImplementationOnce(async () => { await gate; return Object.freeze({}) as never; });
    const stale = catalog.load(s);
    const oldSignal = preflight.mock.calls[0]![0].signal!;
    preflight.mockRejectedValueOnce(new Error("fixture denial"));
    expect(await catalog.load(s)).toEqual([]);
    expect(oldSignal.aborted).toBe(true);
    release();
    expect(await stale).toEqual([]);
    expect(catalog.read(selection(s))).toBeUndefined();
  });

  it("disposal aborts pending discovery and prevents late publication or new discovery", async () => {
    const s = scope(); const catalog = createClaudeNativeModelCatalog({ env: {} });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    preflight.mockImplementationOnce(async () => { await gate; return Object.freeze({}) as never; });
    const loading = catalog.load(s);
    const signal = preflight.mock.calls[0]![0].signal!;
    catalog.dispose();
    expect(signal.aborted).toBe(true);
    release();
    expect(await loading).toEqual([]);
    expect(await catalog.load(s)).toEqual([]);
    expect(catalog.read(selection(s))).toBeUndefined();
    expect(preflight).toHaveBeenCalledOnce();
  });

  it("keeps another exact agent scope ready while one refresh is denied", async () => {
    const a = scope(), b = { ...a, agentId: "peer" };
    const catalog = createClaudeNativeModelCatalog({ env: {} });
    await catalog.load(a); await catalog.load(b);
    preflight.mockRejectedValueOnce(new Error("fixture denial"));
    await catalog.load(a);
    expect(catalog.read(selection(a))).toBeUndefined();
    expect(catalog.read(selection(b))).toEqual(ready);
  });

  it("does not turn an explicit API credential environment into subscription readiness", async () => {
    const s = scope();
    const catalog = createClaudeNativeModelCatalog({ env: { ANTHROPIC_API_KEY: "synthetic-test-only-not-a-credential" } });
    expect(await catalog.load(s)).toEqual([]);
    expect(catalog.read(selection(s))).toBeUndefined();
    expect(preflight).not.toHaveBeenCalled();
  });
});
