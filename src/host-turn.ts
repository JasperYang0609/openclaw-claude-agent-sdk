import { buildEmbeddedAttemptToolRunContext, buildAgentHookContextChannelFields, resolveAgentDir, isSubagentSessionKey, applyEmbeddedAttemptToolsAllow, getPluginToolMeta } from "openclaw/plugin-sdk/agent-harness-runtime";
import type { AgentHarnessAttemptParams } from "./host-types.js";
import { isSupportedClaudeNativeModel } from "./provider.js";
import { prepareClaudeHostToolBridge, type HostToolSurfaceOptions } from "./host-tool-bridge.js";

export function supportsHostConfiguredMcp(host: AgentHarnessAttemptParams["hostCapabilities"] | undefined): boolean {
 return !!host && "supportsConfiguredMcpTools" in host && host.supportsConfiguredMcpTools === true &&
  typeof host.createToolSurfaceAsync === "function";
}

/** The host creates/wraps the full surface. No local/native substitute or tool exclusion. */
export async function prepareHostTurnBridge(params: AgentHarnessAttemptParams, signal: AbortSignal,
 registerCleanup: (cleanup: (reason: string) => Promise<void>) => void) {
 const host = params.hostCapabilities;
 if (!host.invokeTool) throw Error("Typed host invocation/settlement capability unavailable");
 const invokeTool = host.invokeTool;
 const forceMessageTool = params.disableMessageTool !== true && (params.forceMessageTool === true || params.sourceReplyDeliveryMode === "message_tool_only");
 const runContext = buildEmbeddedAttemptToolRunContext({ ...params, forceMessageTool });
 const policySessionKey = params.sandboxSessionKey ?? params.sessionKey;
 const candidate: { [K in keyof HostToolSurfaceOptions]?: HostToolSurfaceOptions[K] | undefined } = {
 ...runContext, agentId: params.agentId, policyAgentId: params.sandboxAgentId ?? params.agentId,
 sessionKey: policySessionKey, runSessionKey: params.sessionKey !== policySessionKey ? params.sessionKey : undefined,
 sessionId: params.sessionId, runId: params.runId, config: params.config,
 agentDir: params.agentDir ?? (params.agentId ? resolveAgentDir(params.config ?? {}, params.agentId) : undefined),
 workspaceDir: params.workspaceDir, cwd: params.cwd ?? params.workspaceDir,
 requireWorkspaceOnly: params.requireWorkspaceOnly,
 sessionPermissionPolicy: params.permissionMode ? { mode: params.permissionMode, root: params.sessionRoot ?? params.workspaceDir } : undefined,
 exec: { ...params.execOverrides, ...(params.config ? { config: params.config } : {}), ...(params.bashElevated ? { elevated: params.bashElevated } : {}) },
 spawnWorkspaceDir: params.workspaceDir, preparedModelRuntime: params.preparedModelRuntime, skillsSnapshot: params.skillsSnapshot,
 authProfileStore: params.toolAuthProfileStore ?? params.authProfileStore,
 messageProvider: params.messageChannel ?? params.messageProvider, messageChannel: params.messageChannel,
 toolPolicyMessageProvider: params.messageProvider ?? params.messageChannel, channelContext: params.channelContext,
 hookChannelId: buildAgentHookContextChannelFields({ ...params, sessionKey: policySessionKey ?? null }).channelId,
 inboundEventKind: params.currentInboundEventKind,
 requireExplicitMessageTarget: params.requireExplicitMessageTarget ?? (params.sessionKey !== undefined && isSubagentSessionKey(params.sessionKey)),
 disableMessageTool: params.disableMessageTool, forceMessageTool, forceHeartbeatTool: params.forceHeartbeatTool, enableHeartbeatTool: params.enableHeartbeatTool,
 ...(params.onToolResult ? { questionPrompt: { send: params.onToolResult, ...(params.messageChannel ? { messageChannel: params.messageChannel } : {}) } } : {}),
 inputProvenance: params.inputProvenance, trustedInternalHandoff: params.trustedInternalHandoff,
 delegationCapability: params.delegationCapability, allowGatewaySubagentBinding: params.allowGatewaySubagentBinding,
 githubPublicationAvailable: params.githubPublicationAvailable, abortSignal: signal,
 onToolOutcome: params.onToolOutcome, isTurnTainted: params.isTurnTainted, allocateToolOutcomeOrdinal: params.allocateToolOutcomeOrdinal,
 registerRunCleanup: registerCleanup, oneShotCliRun: params.oneShotCliRun,
 modelProvider: params.model.provider, modelId: params.modelId, modelApi: params.model.api, modelCompat: params.model.compat,
 modelContextWindowTokens: params.contextTokenBudget ?? params.model.contextWindow,
 modelHasVision: isSupportedClaudeNativeModel(params.modelId) && params.model.input?.includes("image") === true,
 includeConfiguredMcp: supportsHostConfiguredMcp(host) ? true : undefined,
 includeToolSearchControls: false, suppressManagedWebSearch: false, webSearchEnabled: params.toolOverrides?.webSearch !== false,
 };
 const options: HostToolSurfaceOptions = {};
 // The candidate is fully checked against the public contract; omit undefined keys.
 for (const [key, value] of Object.entries(candidate)) if (value !== undefined) Reflect.set(options, key, value);
 return prepareClaudeHostToolBridge(host, options, async request => {
  const settled = await invokeTool(request);
  // MCP presentation only. Canonical media/delivery/spawn evidence remains in host snapshot.
  const content = settled.result.content;
  return { content, isError: settled.isError };
 }, signal, tools => applyEmbeddedAttemptToolsAllow(tools, runContext.runtimeToolAllowlist, { toolMeta: getPluginToolMeta }));
}
