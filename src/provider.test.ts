import { describe, expect, it } from "vitest";
import {
  CLAUDE_NATIVE_BASE_URL,
  CLAUDE_NATIVE_DEFAULT_MODEL_REF,
  CLAUDE_NATIVE_PROVIDER_ID,
} from "./constants.js";
import { buildClaudeNativeProvider, getClaudeNativeModelDefinition } from "./provider.js";

describe("buildClaudeNativeProvider", () => {
  it.each(["claude-opus-5-5", "claude-haiku-5-5"])("publishes latest verified native selector %s without changing its route", async modelId => {
    const provider = buildClaudeNativeProvider();
    const catalog = await provider.staticCatalog!.run({} as never);
    const definition = catalog && "provider" in catalog ? catalog.provider.models.find(model => model.id === modelId) : undefined;
    expect(definition).toMatchObject({ id: modelId, api: "anthropic-messages", input: ["text", "image"], reasoning: true });
    const profile = provider.resolveThinkingProfile?.({ provider: CLAUDE_NATIVE_PROVIDER_ID, modelId });
    expect(profile?.levels.map(level => level.id)).toEqual(["low", "medium", "high", "xhigh", "max"]);
    expect(profile?.levels.some(level => level.id === "off")).toBe(false);
    expect(provider.resolveThinkingProfile?.({ provider: "anthropic", modelId })).toBeUndefined();
  });

  it.each(["claude-opus-5", "claude-fable-5", "claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"])("uses a supported adaptive default for %s", modelId => {
    const profile = buildClaudeNativeProvider().resolveThinkingProfile?.({ provider: CLAUDE_NATIVE_PROVIDER_ID, modelId, reasoning: true });
    expect(profile?.defaultLevel).toBe("high");
    expect(profile?.levels.map(level => level.id)).toEqual(["low", "medium", "high", "xhigh", "max"]);
  });
  it.each(["claude-opus-5", "claude-fable-5", "claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"])("publishes current-runtime model %s", async modelId => {
    const provider = buildClaudeNativeProvider();
    const catalog = await provider.staticCatalog!.run({} as never);
    expect(catalog && "provider" in catalog ? catalog.provider.models : []).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: modelId, input: ["text", "image"], contextWindow: 1_000_000, maxTokens: 128_000 }),
    ]));
  });
  it("keeps the selector inventory exact, including the retained legacy model", async () => {
    const catalog = await buildClaudeNativeProvider().staticCatalog!.run({} as never);
    expect(catalog && "provider" in catalog ? catalog.provider.models.map(model => model.id) : []).toEqual([
      "claude-sonnet-4-6", "claude-opus-5", "claude-fable-5", "claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5",
    ]);
  });
  it("shares a detached canonical model definition with native catalog publication", async () => {
    const definition = getClaudeNativeModelDefinition();
    const catalog = await buildClaudeNativeProvider().staticCatalog!.run({} as never);
    expect(definition).toEqual(catalog && "provider" in catalog ? catalog.provider.models[0] : undefined);
    definition.input.splice(0); definition.name = "mutated fixture";
    expect(getClaudeNativeModelDefinition()).toMatchObject({ name: "Claude Sonnet 4.6 (subscription)", input: ["text", "image"] });
  });
  it("advertises implemented Sonnet image and thinking support with an off default", async () => {
    const provider = buildClaudeNativeProvider();
    const catalog = await provider.staticCatalog!.run({} as never);
    expect(catalog && "provider" in catalog ? catalog.provider.models : undefined).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "claude-sonnet-4-6", input: ["text", "image"], reasoning: true }),
    ]));
    const profile = provider.resolveThinkingProfile?.({ provider: CLAUDE_NATIVE_PROVIDER_ID, modelId: "claude-sonnet-4-6", reasoning: true });
    expect(profile?.defaultLevel).toBe("off");
    expect(profile?.levels.map(level => level.id)).toEqual(["off", "minimal", "low", "medium", "high", "max", "adaptive"]);
    expect(profile?.levels.find(level => level.id === "minimal")?.label).toBe("minimal (low compatibility alias)");
    for (const modelId of ["claude-sonnet-4-60", "claude-opus-4-6", "claude-sonnet-4-6-unknown", "claude-opus-5-50", "claude-haiku-5-50", "opus", "haiku", "claude-fable-5-1", "claude-fable-5-2"]) {
      expect(provider.resolveThinkingProfile?.({ provider: CLAUDE_NATIVE_PROVIDER_ID, modelId })).toBeUndefined();
    }
    expect(provider.resolveThinkingProfile?.({ provider: "anthropic", modelId: "claude-sonnet-4-6" })).toBeUndefined();
  });
  it("uses an isolated synthetic route instead of the Anthropic API provider", async () => {
    const provider = buildClaudeNativeProvider();
    const catalog = await provider.staticCatalog?.run({} as never);
    expect(provider.id).toBe(CLAUDE_NATIVE_PROVIDER_ID);
    expect(catalog && "provider" in catalog ? catalog.provider : undefined).toEqual(
      expect.objectContaining({
        baseUrl: CLAUDE_NATIVE_BASE_URL,
        api: "anthropic-messages",
      }),
    );
    expect(catalog && "provider" in catalog ? catalog.provider.apiKey : undefined).toBeUndefined();
    expect(catalog && "provider" in catalog ? catalog.provider.auth : undefined).toBeUndefined();
    expect(provider.resolveSyntheticAuth).toBeUndefined();
    expect(provider.prepareSyntheticAuth).toBeUndefined();
    expect(CLAUDE_NATIVE_BASE_URL.endsWith(".invalid")).toBe(true);
  });

  it("onboards without creating an API-key profile", async () => {
    const provider = buildClaudeNativeProvider();
    const result = await provider.auth[0]?.run({} as never);
    expect(result).toEqual({ profiles: [], defaultModel: CLAUDE_NATIVE_DEFAULT_MODEL_REF });
  });
});
