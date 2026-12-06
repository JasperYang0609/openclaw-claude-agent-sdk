import type {
  AgentHarness,
  AgentHarnessAttemptParams,
  AgentHarnessResetParams,
} from "./host-types.js";
import {
  assertClaudeOAuthAttemptBoundary,
  buildClaudeRuntimeEnvironment,
} from "./auth-guard.js";
import {
  CLAUDE_NATIVE_BASE_URL,
  CLAUDE_NATIVE_HARNESS_ID,
  CLAUDE_NATIVE_MODEL_API,
  CLAUDE_NATIVE_PLUGIN_ID,
  CLAUDE_NATIVE_PROVIDER_ID,
} from "./constants.js";
import { ClaudeNativeError } from "./errors.js";
import { isSupportedClaudeNativeModel } from "./provider.js";
import type { ClaudeNativeModelCatalog } from "./native-catalog.js";
import {
  computeSessionCompatKey,
  normalizeSessionBinding,
  type ClaudeSessionCompatibility,
  type ClaudeSessionBindingStore,
} from "./session-binding.js";
import {
  createDisabledClaudeTransport,
  type ClaudeRuntimeTransport,
} from "./transport.js";

export type CreateClaudeNativeHarnessOptions = {
  transport?: ClaudeRuntimeTransport;
  modelCatalog?: ClaudeNativeModelCatalog;
  sessionStore?: ClaudeSessionBindingStore;
  env?: NodeJS.ProcessEnv;
  now?: () => number;
  resolveSessionCompatibility?: (
    params: AgentHarnessAttemptParams,
  ) => ClaudeSessionCompatibility | undefined;
};

type ActiveAttempt = {
  generation: number;
  done: Promise<void>;
  finish: () => void;
};

export function createClaudeNativeHarness(
  options: CreateClaudeNativeHarnessOptions = {},
): AgentHarness {
  const transport = options.transport ?? createDisabledClaudeTransport();
  const activeAttempts = new Map<string, ActiveAttempt>();
  const sessionGenerations = new Map<string, number>();
  const resetPromises = new Map<string, Promise<void>>();
  const now = options.now ?? Date.now;
  let disposed = false;

  function currentGeneration(sessionId: string): number {
    return sessionGenerations.get(sessionId) ?? 0;
  }

  async function performReset(sessionId: string): Promise<void> {
    sessionGenerations.set(sessionId, currentGeneration(sessionId) + 1);
    const binding = normalizeSessionBinding(options.sessionStore?.lookup(sessionId));
    options.sessionStore?.delete(sessionId);
    transport.resetSession?.(sessionId);
    const active = activeAttempts.get(sessionId);
    if (active) {
      let cancelError: unknown;
      try {
        await transport.cancel(sessionId);
      } catch (error) {
        cancelError = error;
      }
      await active.done;
      if (cancelError !== undefined) {
        throw cancelError;
      }
      return;
    }
    if (binding) {
      await transport.reset(binding.nativeSessionId);
    }
  }

  async function reset(params: AgentHarnessResetParams): Promise<void> {
    const sessionId = params.sessionId?.trim();
    if (!sessionId) {
      return;
    }
    const existing = resetPromises.get(sessionId);
    if (existing) {
      await existing;
      return;
    }
    const resetting = performReset(sessionId);
    resetPromises.set(sessionId, resetting);
    try {
      await resetting;
    } finally {
      resetPromises.delete(sessionId);
      sessionGenerations.delete(sessionId);
    }
  }

  return {
    id: CLAUDE_NATIVE_HARNESS_ID,
    label: "ansai Claude native runtime",
    executionEnvironment: "host-only",
    authBootstrap: "harness",
    ...(options.modelCatalog ? {
      loadModelCatalog: options.modelCatalog.load,
      readModelCatalogReadiness: options.modelCatalog.read,
    } : {}),
    ...(transport.conversationToolPolicySupport ? { conversationToolPolicySupport: transport.conversationToolPolicySupport } : {}),
    ...(transport.nativeModelPolicySupport ? { nativeModelPolicySupport: transport.nativeModelPolicySupport } : {}),

    supports(ctx) {
      if (ctx.requestedRuntime !== CLAUDE_NATIVE_HARNESS_ID) {
        return { supported: false, reason: "Claude native runtime is opt-in only" };
      }
      if (ctx.provider.trim().toLowerCase() !== CLAUDE_NATIVE_PROVIDER_ID) {
        return {
          supported: false,
          reason: `provider must be ${CLAUDE_NATIVE_PROVIDER_ID}`,
        };
      }
      if (!isSupportedClaudeNativeModel(ctx.modelId)) return { supported: false, reason: "Supported exact Claude model required" };
      if (
        ctx.providerOwnerStatus !== "owned" ||
        ctx.providerOwnerPluginIds?.length !== 1 ||
        ctx.providerOwnerPluginIds[0] !== CLAUDE_NATIVE_PLUGIN_ID
      ) {
        return { supported: false, reason: "Claude native provider ownership is not exclusive" };
      }
      if (
        ctx.modelProvider?.api !== CLAUDE_NATIVE_MODEL_API ||
        ctx.modelProvider.baseUrl !== CLAUDE_NATIVE_BASE_URL ||
        ctx.modelProvider.requestTransportOverrides !== "none" ||
        // The host reports authored endpoints as present even when setup copied
        // this provider's canonical catalog. Presence is not a changed route:
        // the exact API/base URL above and owned prepared policy below remain
        // mandatory. Unknown provenance still fails closed.
        (ctx.modelProvider.endpointOverrides !== "none" &&
          ctx.modelProvider.endpointOverrides !== "present") ||
        ctx.modelProvider.preparedAuth?.source !== "harness" ||
        ctx.modelProvider.preparedAuth?.requirement !== "subscription" ||
        !ctx.modelProvider.runtimePolicy?.compatibleIds.includes(CLAUDE_NATIVE_HARNESS_ID) ||
        ctx.modelProvider.request?.auth !== undefined ||
        ctx.modelProvider.request?.proxy !== undefined ||
        ctx.modelProvider.request?.tls !== undefined ||
        ctx.modelProvider.request?.allowPrivateNetwork !== undefined
      ) {
        return { supported: false, reason: "Claude native provider transport was modified" };
      }
      return { supported: true, priority: 100 };
    },

    async runAttempt(params: AgentHarnessAttemptParams) {
      if (disposed) throw new ClaudeNativeError({ code: "not_ready", message: "Harness disposed", preDispatch: true });
      const runtimeEnv = buildClaudeRuntimeEnvironment(options.env);
      assertClaudeOAuthAttemptBoundary(params);
      const sessionId = params.sessionId?.trim();
      if (!sessionId) {
        throw new ClaudeNativeError({
          code: "not_ready",
          message: "OpenClaw sessionId is required for Claude native execution",
          preDispatch: true,
        });
      }
      if (resetPromises.has(sessionId) || activeAttempts.has(sessionId)) {
        throw new ClaudeNativeError({
          code: "busy",
          message: "A Claude native attempt is already active for this OpenClaw session",
          preDispatch: true,
          retryable: true,
        });
      }

      const generation = currentGeneration(sessionId);
      let finishAttempt = () => {};
      const done = new Promise<void>((resolve) => {
        finishAttempt = resolve;
      });
      const active: ActiveAttempt = { generation, done, finish: finishAttempt };
      activeAttempts.set(sessionId, active);
      let resumeNativeSessionId: string | undefined;
      let outputNativeSessionId: string | undefined;
      try {
        const compatKey = computeSessionCompatKey(
          params,
          options.resolveSessionCompatibility?.(params),
        );
        const stored = normalizeSessionBinding(options.sessionStore?.lookup(sessionId));
        resumeNativeSessionId =
          compatKey && stored?.compatKey === compatKey ? stored.nativeSessionId : undefined;
        const output = await transport.runAttempt({
          params,
          env: runtimeEnv,
          ...(resumeNativeSessionId ? { resumeNativeSessionId } : {}),
        });
        outputNativeSessionId = output.nativeSessionId?.trim() || undefined;
        if (
          !disposed && currentGeneration(sessionId) === generation &&
          compatKey &&
          outputNativeSessionId
        ) {
          options.sessionStore?.register(sessionId, {
            schemaVersion: 1,
            nativeSessionId: outputNativeSessionId,
            compatKey,
            updatedAt: now(),
          });
        }
        return output.result;
      } finally {
        try {
          if (currentGeneration(sessionId) !== generation) {
            const staleNativeSessionId = outputNativeSessionId ?? resumeNativeSessionId;
            if (staleNativeSessionId) {
              await transport.reset(staleNativeSessionId);
            }
          }
        } finally {
          if (activeAttempts.get(sessionId) === active) {
            activeAttempts.delete(sessionId);
          }
          active.finish();
        }
      }
    },

    reset,

    async dispose() {
      disposed = true;
      options.modelCatalog?.dispose();
      if (transport.dispose) await transport.dispose();
      else await Promise.all([...activeAttempts.keys()].map(sessionId => transport.cancel(sessionId)));
      await Promise.all([...activeAttempts.values()].map(active => active.done));
      await Promise.all(resetPromises.values());
      sessionGenerations.clear();
    },
  };
}
