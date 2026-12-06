import type {
  OpenClawConfig,
  ProviderPlugin,
} from "openclaw/plugin-sdk/plugin-entry";
import {
  CLAUDE_NATIVE_AUTH_MARKER,
  CLAUDE_NATIVE_BASE_URL,
  CLAUDE_NATIVE_DEFAULT_MODEL_ID,
  CLAUDE_NATIVE_DEFAULT_MODEL_REF,
  CLAUDE_NATIVE_MODEL_API,
  CLAUDE_NATIVE_PROVIDER_ID,
} from "./constants.js";

const providerConfig: NonNullable<NonNullable<OpenClawConfig["models"]>["providers"]>[string] = {
  baseUrl: CLAUDE_NATIVE_BASE_URL,
  // Native login owns auth. Authored catalog credentials would be classified
  // as a direct credential route; only resolveSyntheticAuth supplies the marker.
  api: CLAUDE_NATIVE_MODEL_API,
  models: [
    {
      id: CLAUDE_NATIVE_DEFAULT_MODEL_ID,
      name: "Claude Sonnet 4.6 (subscription)",
      api: CLAUDE_NATIVE_MODEL_API,
      reasoning: true,
      input: ["text", "image"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 200_000,
      maxTokens: 64_000,
    },
    ...([
      ["claude-opus-5", "Claude Opus 5"],
      ["claude-fable-5", "Claude Fable 5"],
      ["claude-sonnet-5-5", "Claude Sonnet 5.5"],
    ] as const).map(([id, name]): (typeof providerConfig.models)[number] => ({
      id, name: `${name} (subscription)`, api: CLAUDE_NATIVE_MODEL_API,
      reasoning: true, input: ["text", "image"] as ("text" | "image")[],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 1_000_000, maxTokens: 128_000,
    })),
  ],
};

/** One detached exact-model definition for both provider and native catalogs. */
export function getClaudeNativeModelDefinition(): (typeof providerConfig.models)[number] {
  return structuredClone(providerConfig.models[0]!);
}

export function getClaudeNativeModelDefinitions(): typeof providerConfig.models {
  return structuredClone(providerConfig.models);
}

export function isSupportedClaudeNativeModel(modelId: string | undefined): boolean {
  return providerConfig.models.some(model => model.id === modelId);
}

export function getClaudeNativeThinkingProfile(modelId: string): ReturnType<NonNullable<ProviderPlugin["resolveThinkingProfile"]>> {
  if (!isSupportedClaudeNativeModel(modelId)) return undefined;
  if (modelId === CLAUDE_NATIVE_DEFAULT_MODEL_ID) return { defaultLevel: "off", levels: [
    { id: "off" }, { id: "minimal", label: "minimal (low compatibility alias)" },
    { id: "low" }, { id: "medium" }, { id: "high" }, { id: "max" }, { id: "adaptive" },
  ] };
  // This pinned SDK path exposes the verified adaptive effort surface only.
  return { defaultLevel: "high", levels: [{ id: "low" }, { id: "medium" }, { id: "high" }, { id: "xhigh" }, { id: "max" }] };
}

export function buildClaudeNativeProvider(): ProviderPlugin {
  return {
    id: CLAUDE_NATIVE_PROVIDER_ID,
    label: "ansai Claude native OAuth",
    resolveThinkingProfile: ({ provider, modelId }) =>
      provider === CLAUDE_NATIVE_PROVIDER_ID ? getClaudeNativeThinkingProfile(modelId) : undefined,
    auth: [
      {
        id: "subscription-oauth",
        label: "Claude subscription OAuth",
        hint: "Uses the Claude Code native credential store; no API key is accepted.",
        kind: "custom",
        wizard: {
          choiceId: CLAUDE_NATIVE_PROVIDER_ID,
          choiceLabel: "Claude subscription OAuth",
          choiceHint: "Requires a Claude Pro or Max subscription.",
          groupId: CLAUDE_NATIVE_PROVIDER_ID,
          groupLabel: "ansai Claude native",
          onboardingScopes: ["text-inference"],
        },
        run: async () => ({
          profiles: [],
          defaultModel: CLAUDE_NATIVE_DEFAULT_MODEL_REF,
        }),
      },
    ],
    staticCatalog: {
      order: "late",
      run: async () => ({ provider: providerConfig }),
    },
    catalog: {
      order: "late",
      run: async () => ({ provider: providerConfig }),
    },
    resolveSyntheticAuth: () => ({
      apiKey: CLAUDE_NATIVE_AUTH_MARKER,
      source: "claude-subscription-oauth",
      mode: "token",
    }),
  };
}
