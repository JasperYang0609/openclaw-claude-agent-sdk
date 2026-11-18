import { isDeepStrictEqual } from "node:util";
import { createSdkMcpServer, type Options } from "@anthropic-ai/claude-agent-sdk";
import { CallToolRequestSchema, ListToolsRequestSchema, ToolSchema, type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { applyEmbeddedAttemptToolsAllow, getPluginToolMeta } from "openclaw/plugin-sdk/agent-harness-runtime";
import type { AnyAgentTool } from "openclaw/plugin-sdk/agent-harness-runtime";
import type { AgentHarnessAttemptParams } from "./host-types.js";

type Host = AgentHarnessAttemptParams["hostCapabilities"];
// Optional core extension: older 2026.10.5 hosts remain base-only. The caller
// sends this flag only when the host advertises the matching MCP capability.
export type HostToolSurfaceOptions = Parameters<NonNullable<Host["createToolSurfaceAsync"]>>[0] & {
  includeConfiguredMcp?: boolean;
};
// A future public host invocation/settlement capability supplies this callback.
// It must return canonical normalized facts, not reconstructed untrusted JSON.
export type InvokeHostTool = (request: { tool: AnyAgentTool; input: Record<string, unknown>; signal: AbortSignal; requestId: string }) => Promise<CallToolResult>;
export const HOST_MCP_SERVER = "openclaw_host";

/** tools:[] disables ALL native builtins; only these exact in-process MCP tools exist. */
export async function prepareClaudeHostToolBridge(host: Host, options: HostToolSurfaceOptions,
  invoke: InvokeHostTool, signal: AbortSignal, selectTools: (tools: AnyAgentTool[]) => AnyAgentTool[] = tools => tools) {
  const assertCurrent = () => { host.assertActive(); signal.throwIfAborted(); };
  assertCurrent();
  if (!host.createToolSurfaceAsync) throw Error("Host async tool surface unavailable");
  const tools = selectTools(await host.createToolSurfaceAsync(options));
  assertCurrent();
  const catalog = new Map<string, AnyAgentTool>();
  const schemas = tools.map(tool => {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(tool.name) || catalog.has(tool.name)) throw Error("Unsupported or duplicate exact host tool name");
    const inputSchema = ToolSchema.shape.inputSchema.parse(tool.parameters);
    if (!isDeepStrictEqual(JSON.parse(JSON.stringify(inputSchema)), JSON.parse(JSON.stringify(tool.parameters)))) throw Error("MCP schema projection would be lossy");
    catalog.set(tool.name, tool);
    return { name: tool.name, description: tool.description, inputSchema };
  });
  const server = createSdkMcpServer({ name: HOST_MCP_SERVER, version: "1.0.0", tools: [] });
  server.instance.server.registerCapabilities({ tools: {} });
  // Public raw MCP handlers accept JSONSchema unchanged; SDK tool()'s Zod-only
  // input is deliberately not used and no unsafe schema casts are required.
  const call = async (name: string, input: Record<string, unknown>, requestId: string, requestSignal?: AbortSignal) => {
    assertCurrent();
    requestSignal?.throwIfAborted();
    const tool = catalog.get(name);
    if (!tool) throw Error("Tool is not in this admitted host surface");
    const linked = requestSignal ? AbortSignal.any([signal, requestSignal]) : signal;
    const result = await invoke({ tool, input, signal: linked, requestId });
    assertCurrent(); linked.throwIfAborted();
    return result;
  };
  server.instance.server.setRequestHandler(ListToolsRequestSchema, async () => { assertCurrent(); return { tools: schemas }; });
  server.instance.server.setRequestHandler(CallToolRequestSchema, async (request, extra) =>
    call(request.params.name, request.params.arguments ?? {}, String(extra.requestId), extra.signal));
  const allowedTools = schemas.map(tool => "mcp__" + HOST_MCP_SERVER + "__" + tool.name);
  const exact = new Set(allowedTools);
  const canUseTool: NonNullable<Options["canUseTool"]> = async (name, input, request) => {
    assertCurrent(); request.signal.throwIfAborted();
    return exact.has(name) ? { behavior: "allow", updatedInput: input } : { behavior: "deny", message: "Only exact host MCP tools are admitted" };
  };
  return { server, allowedTools, canUseTool, call, schemas,
    restrict: (allow: string[]) => {
      const keep = new Set(applyEmbeddedAttemptToolsAllow([...catalog.values()], allow, { toolMeta: getPluginToolMeta }).map(tool => tool.name));
      for (const name of catalog.keys()) if (!keep.has(name)) catalog.delete(name);
      for (let i = schemas.length - 1; i >= 0; i--) if (!keep.has(schemas[i]!.name)) schemas.splice(i, 1);
      allowedTools.splice(0, allowedTools.length, ...schemas.map(tool => "mcp__" + HOST_MCP_SERVER + "__" + tool.name));
      exact.clear(); for (const name of allowedTools) exact.add(name);
    }, close: () => server.instance.close() };
}
