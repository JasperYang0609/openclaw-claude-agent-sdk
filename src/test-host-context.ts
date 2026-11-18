import type { AgentHarnessAttemptParams } from "./host-types.js";
import type { HostContextDependencies } from "./host-context.js";
export const hostContextDependencies: HostContextDependencies = {
  buildAgentHookContextChannelFields() { return {}; },
  async prepareAgentWorkspaceContext() { return {
    bootstrapFiles: [], contextFiles: [], instructionSnapshot: { files: [], instructions: "Fixture workspace instructions" },
    personaFiles: [], promptContextFiles: [], memoryReferenceFiles: [], memoryToolRoutedBootstrapFiles: [],
  }; },
  buildTemporalContextText() { return "Fixture current turn"; },
  async resolveAgentHarnessBeforePromptBuildResult(input) { return { prompt: input.prompt, developerInstructions: typeof input.developerInstructions === "string" ? input.developerInstructions : input.developerInstructions.build({ hasToolRestrictions: false }) ?? "" }; },
};

export const testHostCapabilities: AgentHarnessAttemptParams["hostCapabilities"] = {
 kind: "agent-harness-host-capability", version: 1, assertActive() {}, bindToolSurface: tools => tools,
 runBeforeToolCall: async () => ({ blocked: true, kind: "veto", reason: "Fixture has no policy grant" }),
 requestApproval: async () => undefined, waitForApproval: async () => undefined,
};
