// Lightweight external artifact: no SDK/native process, stores or registration side effects.
import type { AgentHarnessSupportContext } from "openclaw/plugin-sdk/agent-harness-runtime";
import type { OpenClawConfig } from "openclaw/plugin-sdk/plugin-entry";
import { CLAUDE_NATIVE_BASE_URL, CLAUDE_NATIVE_DEFAULT_MODEL_ID, CLAUDE_NATIVE_HARNESS_ID, CLAUDE_NATIVE_MODEL_API, CLAUDE_NATIVE_PROVIDER_ID } from "./src/constants.js";

import { getClaudeNativeThinkingProfile, isSupportedClaudeNativeModel } from "./src/provider.js";

type ProviderConfig = NonNullable<NonNullable<OpenClawConfig["models"]>["providers"]>[string];
// The installed provider-model-types public subpath has no declarations. Use the
// actual public support/config projections (not private imports/module shims).
type Context = Pick<AgentHarnessSupportContext, "provider" | "modelId"> & {
  requestTransportOverrides?: "none" | "present";
  configuredProvider?: { api?: ProviderConfig["api"] | null; baseUrl?: unknown };
  observedRoutes?: readonly { api?: ProviderConfig["api"] | null; baseUrl?: unknown }[];
  configuredModel?: { api?: ProviderConfig["api"] | null; baseUrl?: unknown };
};
export function resolveModelRoutes(context: Context) {
  const sources = [context.configuredProvider, context.configuredModel, ...(context.observedRoutes ?? [])];
  if (context.provider !== CLAUDE_NATIVE_PROVIDER_ID || !isSupportedClaudeNativeModel(context.modelId) ||
      context.requestTransportOverrides !== "none" || sources.some(source => source &&
        ((source.api != null && source.api !== CLAUDE_NATIVE_MODEL_API) ||
         (source.baseUrl !== undefined && source.baseUrl !== CLAUDE_NATIVE_BASE_URL)))) {
    return { kind: "incompatible", code: "claude_native_route_modified", message: "Only exact unmodified supported subscription Claude routes are supported" } as const;
  }
  return { kind: "routes", defaultRuntimeId: CLAUDE_NATIVE_HARNESS_ID, preferredAuthRequirement: "subscription",
    routes: [{ api: CLAUDE_NATIVE_MODEL_API, baseUrl: CLAUDE_NATIVE_BASE_URL, authRequirement: "subscription",
      requestTransportOverrides: "none", runtimePolicy: { compatibleIds: [CLAUDE_NATIVE_HARNESS_ID] } }] } as const;
}
export function resolveThinkingProfile(context?: Pick<Context, "provider" | "modelId">) {
  if (context && context.provider !== CLAUDE_NATIVE_PROVIDER_ID) return undefined;
  if (context && context.modelId !== CLAUDE_NATIVE_DEFAULT_MODEL_ID) {
    return typeof context.modelId === "string" ? getClaudeNativeThinkingProfile(context.modelId) : undefined;
  }
  // Preserve the existing conservative cold policy for the legacy model.
  return { levels: [{ id: "off", label: "off" }], defaultLevel: "off" } as const;
}
