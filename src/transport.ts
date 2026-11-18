import type {
  AgentHarnessAttemptParams,
  AgentHarnessAttemptResult,
} from "./host-types.js";
import { ClaudeNativeError } from "./errors.js";

export type ClaudeTransportAttempt = {
  params: AgentHarnessAttemptParams;
  env: NodeJS.ProcessEnv;
  resumeNativeSessionId?: string;
};

export type ClaudeTransportResult = {
  result: AgentHarnessAttemptResult;
  nativeSessionId?: string;
};

export interface ClaudeRuntimeTransport {
  readonly nativeModelPolicySupport?: "exact";
  readonly conversationToolPolicySupport?: "exact";
  runAttempt(input: ClaudeTransportAttempt): Promise<ClaudeTransportResult>;
  cancel(openClawSessionId: string): Promise<void> | void;
  resetSession?(openClawSessionId: string): void;
  reset(nativeSessionId: string): Promise<void> | void;
  dispose?(): Promise<void> | void;
}

export function createDisabledClaudeTransport(): ClaudeRuntimeTransport {
  return {
    async runAttempt() {
      throw new ClaudeNativeError({
        code: "not_ready",
        message:
          "Claude live transport is disabled until subscription OAuth validation is approved",
        preDispatch: true,
      });
    },
    cancel() {},
    reset() {},
  };
}
