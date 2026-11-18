import type { AgentHarnessAttemptParams } from "./host-types.js";
import {
  CLAUDE_AGENT_SDK_VERSION,
  CLAUDE_NATIVE_PLUGIN_ID,
  CLAUDE_NATIVE_SESSION_PROTOCOL_VERSION,
} from "./constants.js";

export type ClaudeSessionBinding = {
  schemaVersion: 1;
  nativeSessionId: string;
  compatKey: string;
  updatedAt: number;
};

export type ClaudeSessionBindingStore = {
  lookup(key: string): ClaudeSessionBinding | undefined;
  register(key: string, value: ClaudeSessionBinding): void;
  delete(key: string): void;
};

export type ClaudeSessionCompatibility = {
  accountIdentityEpoch?: string;
  permissionPolicyFingerprint?: string;
};

export function computeSessionCompatKey(
  params: AgentHarnessAttemptParams,
  compatibility: ClaudeSessionCompatibility | undefined,
): string | undefined {
  const accountIdentityEpoch = compatibility?.accountIdentityEpoch?.trim();
  const permissionPolicyFingerprint = compatibility?.permissionPolicyFingerprint?.trim();
  if (!accountIdentityEpoch || !permissionPolicyFingerprint) {
    return undefined;
  }
  return JSON.stringify({
    pluginId: CLAUDE_NATIVE_PLUGIN_ID,
    sessionProtocolVersion: CLAUDE_NATIVE_SESSION_PROTOCOL_VERSION,
    claudeAgentSdkVersion: CLAUDE_AGENT_SDK_VERSION,
    accountIdentityEpoch,
    permissionPolicyFingerprint,
    provider: params.provider,
    modelId: params.modelId,
    workspaceDir: params.workspaceDir ?? null,
    agentDir: params.agentDir ?? null,
    authProfileId: params.authProfileId ?? null,
  });
}

export function normalizeSessionBinding(
  value: ClaudeSessionBinding | undefined,
): ClaudeSessionBinding | undefined {
  if (
    value?.schemaVersion !== 1 ||
    typeof value.nativeSessionId !== "string" ||
    value.nativeSessionId.trim() === "" ||
    typeof value.compatKey !== "string" ||
    value.compatKey.trim() === "" ||
    typeof value.updatedAt !== "number" ||
    !Number.isFinite(value.updatedAt)
  ) {
    return undefined;
  }
  return {
    schemaVersion: 1,
    nativeSessionId: value.nativeSessionId.trim(),
    compatKey: value.compatKey,
    updatedAt: value.updatedAt,
  };
}
