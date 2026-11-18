import type { AgentHarness } from "./host-types.js";
import { buildClaudeRuntimeEnvironment } from "./auth-guard.js";
import { CLAUDE_NATIVE_BASE_URL, CLAUDE_NATIVE_HARNESS_ID, CLAUDE_NATIVE_PROVIDER_ID } from "./constants.js";
import { getClaudeNativeModelDefinitions, isSupportedClaudeNativeModel } from "./provider.js";
import { bundledExecutable, prepareSdkPreflight } from "./sdk-preflight.js";

type Scope = Parameters<NonNullable<AgentHarness["loadModelCatalog"]>>[0];
type Selection = Parameters<NonNullable<AgentHarness["readModelCatalogReadiness"]>>[0];
export const NATIVE_CATALOG_OBSERVATION_TTL_MS = 60_000;
export type ClaudeNativeModelCatalog = {
  load: NonNullable<AgentHarness["loadModelCatalog"]>;
  read: NonNullable<AgentHarness["readModelCatalogReadiness"]>;
  dispose: () => void;
};

/** Picker metadata only. Execution still performs the full OAuth/SDK preflight. */
export function createClaudeNativeModelCatalog(options: { env?: NodeJS.ProcessEnv; now?: () => number } = {}): ClaudeNativeModelCatalog {
  type Observation = { controller: AbortController; expiresAt?: number };
  let scopes = new WeakMap<Scope["config"], Map<string, Observation>>();
  const pending = new Set<AbortController>();
  const now = options.now ?? Date.now;
  const scopeKey = (scope: Scope) => JSON.stringify([scope.agentId, scope.agentDir, scope.workspaceDir]);
  let disposed = false;
  return {
    async load(scope: Scope) {
      if (disposed) return [];
      let observations = scopes.get(scope.config);
      if (!observations) scopes.set(scope.config, observations = new Map());
      const key = scopeKey(scope);
      observations.get(key)?.controller.abort();
      const observation: Observation = { controller: new AbortController() };
      // Revoke before awaiting discovery, including failed and superseded refreshes.
      observations.set(key, observation);
      pending.add(observation.controller);
      try {
        await prepareSdkPreflight({
          executable: bundledExecutable(), cwd: scope.workspaceDir,
          env: buildClaudeRuntimeEnvironment(options.env), signal: observation.controller.signal,
        });
        if (disposed || observation.controller.signal.aborted || observations.get(key) !== observation) return [];
        const models = getClaudeNativeModelDefinitions();
        observation.expiresAt = now() + NATIVE_CATALOG_OBSERVATION_TTL_MS;
        return models.map(model => ({
          id: model.id, name: model.name, provider: CLAUDE_NATIVE_PROVIDER_ID,
          baseUrl: CLAUDE_NATIVE_BASE_URL, nativeRuntime: CLAUDE_NATIVE_HARNESS_ID,
          ...(model.api !== undefined ? { api: model.api } : {}),
          ...(model.contextWindow !== undefined ? { contextWindow: model.contextWindow } : {}),
          ...(model.reasoning !== undefined ? { reasoning: model.reasoning } : {}),
          ...(model.input !== undefined ? { input: model.input } : {}),
        }));
      } catch {
        // Do not expose native account/status/error bodies or infer API readiness.
        if (observations.get(key) === observation) observations.delete(key);
        return [];
      } finally {
        pending.delete(observation.controller);
      }
    },
    read(selection: Selection) {
      const observation = scopes.get(selection.config)?.get(scopeKey(selection));
      const remaining = (observation?.expiresAt ?? 0) - now();
      return !disposed && selection.provider === CLAUDE_NATIVE_PROVIDER_ID &&
        isSupportedClaudeNativeModel(selection.modelId) &&
        observation?.expiresAt !== undefined && !observation.controller.signal.aborted &&
        remaining > 0 && remaining <= NATIVE_CATALOG_OBSERVATION_TTL_MS
        ? { accountType: "subscription", authMode: "oauth" }
        : undefined;
    },
    dispose() {
      disposed = true;
      for (const controller of pending) controller.abort();
      pending.clear();
      scopes = new WeakMap();
    },
  };
}
