import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { createClaudeNativeHarness, type CreateClaudeNativeHarnessOptions } from "./src/harness.js";
import { buildClaudeNativeProvider, getClaudeNativeModelDefinitions } from "./src/provider.js";
import { createSdkTransport } from "./src/sdk-transport.js";
import { createClaudeNativeModelCatalog } from "./src/native-catalog.js";
import { bundledExecutable } from "./src/sdk-preflight.js";
import { CLAUDE_NATIVE_DEFAULT_MODEL_ID } from "./src/constants.js";
import type { ClaudeSessionBinding, ClaudeSessionBindingStore } from "./src/session-binding.js";

// Explicit injection for isolated verification; never reads a plugin setting to enable execution.
export function createPlugin(options: Omit<CreateClaudeNativeHarnessOptions, "sessionStore"> = {}) {
  return definePluginEntry({
    id: "ansai-claude-native", name: "ansai Claude native runtime",
    description: "Fail-closed Claude Agent SDK harness using subscription OAuth.",
    register(api) {
      api.registerProvider(buildClaudeNativeProvider());
      if (api.registrationMode !== "full" && api.registrationMode !== "discovery") return;
      // Prepared agent generations deliberately use discovery registration. Register
      // the callable harness there too, but open durable state only on invocation.
      let openedStore: ClaudeSessionBindingStore | undefined;
      const openStore = () => (openedStore ??= api.runtime.state.openSyncKeyedStore<ClaudeSessionBinding>({
        namespace: "claude-native-sessions", maxEntries: 5_000,
        defaultTtlMs: 90 * 24 * 60 * 60 * 1_000,
      }));
      const sessionStore: ClaudeSessionBindingStore = {
        lookup: (key) => openStore().lookup(key),
        register: (key, value) => openStore().register(key, value),
        delete: (key) => openStore().delete(key),
      };
      const transport = options.transport ?? createSdkTransport({ executable: bundledExecutable(), model: CLAUDE_NATIVE_DEFAULT_MODEL_ID, models: getClaudeNativeModelDefinitions().map(model => model.id) });
      const modelCatalog = options.modelCatalog ?? createClaudeNativeModelCatalog({
        ...(options.env !== undefined ? { env: options.env } : {}),
        ...(options.now !== undefined ? { now: options.now } : {}),
      });
      api.registerAgentHarness(createClaudeNativeHarness({ ...options, transport, modelCatalog, sessionStore }));
    },
  });
}
// Source entry requires explicit host load, exact selection and live admission; not installed by this repository.
export default createPlugin();
