import { testHostCapabilities } from "./test-host-context.js";
import { describe, it, expect, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { AnyAgentTool } from "openclaw/plugin-sdk/agent-harness-runtime";
import type { AgentHarnessAttemptParams } from "./host-types.js";
import { prepareClaudeHostToolBridge, type InvokeHostTool } from "./host-tool-bridge.js";
const schema = { type: "object", additionalProperties: false, properties: { value: { anyOf: [{ type: "string", minLength: 1 }, { type: "integer", minimum: 0 }] } }, required: ["value"], $defs: { nested: { type: "object" } } };
const tool = { name: "host_echo", label: "Host echo", description: "Host admitted echo", parameters: schema,
  execute: async () => ({ content: [{ type: "text", text: "unused" }], details: {} }) } as AnyAgentTool;
function setup(invoke: InvokeHostTool = async () => ({ content: [{ type: "text", text: "host-result" }] })) {
  const controller = new AbortController(); const assertActive = vi.fn(); const createToolSurfaceAsync = vi.fn(async () => [tool]);
  const host: AgentHarnessAttemptParams["hostCapabilities"] = { ...testHostCapabilities, kind: "agent-harness-host-capability", version: 1, assertActive, createToolSurfaceAsync };
  return { controller, host, assertActive, createToolSurfaceAsync, make: () => prepareClaudeHostToolBridge(host, {}, invoke, controller.signal) };
}
describe("lossless host-only in-process MCP bridge", () => {
  it("uses actual SDK MCP server and raw MCP schema without Zod conversion", async () => {
    const s = setup(); const bridge = await s.make(); const client = new Client({ name: "fixture", version: "1" });
    const [c, server] = InMemoryTransport.createLinkedPair();
    await bridge.server.instance.connect(server); await client.connect(c);
    try { expect((await client.listTools()).tools[0]?.inputSchema).toEqual(schema);
      expect(await client.callTool({ name: "host_echo", arguments: { value: "x" } })).toMatchObject({ content: [{ type: "text", text: "host-result" }] });
      expect(s.createToolSurfaceAsync).toHaveBeenCalledOnce();
    } finally { await client.close(); await bridge.close(); }
  });
  it("only grants exact host MCP permissions, never Bash/Read or another server", async () => {
    const bridge = await setup().make(); const options = { signal: new AbortController().signal } as Parameters<typeof bridge.canUseTool>[2];
    try { expect(await bridge.canUseTool("mcp__openclaw_host__host_echo", {}, options)).toMatchObject({ behavior: "allow" });
      for (const name of ["Bash", "Read", "mcp__other__host_echo", "mcp__openclaw_host__unknown"]) expect(await bridge.canUseTool(name, {}, options)).toMatchObject({ behavior: "deny" });
      await expect(bridge.call("unknown", {}, "x")).rejects.toThrow("not in this admitted");
    } finally { await bridge.close(); }
  });
  it("preserves exact tool, args and host normalized result facts", async () => {
    const result = { content: [{ type: "text" as const, text: "accepted" }], _meta: { acceptedSpawns: ["fixture-child"], media: ["fixture-artifact"], usage: { output: 1 } } };
    const invoke = vi.fn<InvokeHostTool>(async () => result); const bridge = await setup(invoke).make();
    try { expect(await bridge.call("host_echo", { value: 1 }, "call-1")).toBe(result);
      expect(invoke).toHaveBeenCalledWith(expect.objectContaining({ tool, input: { value: 1 }, requestId: "call-1" }));
    } finally { await bridge.close(); }
  });
  it("narrows list, exact SDK permission and invocation together after a host prompt restriction", async () => {
    const invoke = vi.fn<InvokeHostTool>(); const bridge = await setup(invoke).make();
    try { bridge.restrict([]); expect(bridge.schemas).toEqual([]); expect(bridge.allowedTools).toEqual([]);
      expect(await bridge.canUseTool("mcp__openclaw_host__host_echo", {}, { signal: new AbortController().signal, toolUseID: "restricted", requestId: "permission-restricted" })).toMatchObject({ behavior: "deny" });
      await expect(bridge.call("host_echo", {}, "restricted")).rejects.toThrow("not in this admitted"); expect(invoke).not.toHaveBeenCalled();
    } finally { await bridge.close(); }
  });
  it("never invokes after cancellation", async () => {
    const invoke = vi.fn<InvokeHostTool>(); const s = setup(invoke); const bridge = await s.make();
    try { s.controller.abort(); await expect(bridge.call("host_echo", {}, "cancelled")).rejects.toThrow(); expect(invoke).not.toHaveBeenCalled(); }
    finally { await bridge.close(); }
  });
  it("forwards active request cancellation and does not settle stale output", async () => {
    const request = new AbortController(); const invoke = vi.fn<InvokeHostTool>(async ({ signal }) => { request.abort(); signal.throwIfAborted(); return { content: [] }; });
    const bridge = await setup(invoke).make();
    try { await expect(bridge.call("host_echo", {}, "cancelled", request.signal)).rejects.toThrow(); expect(invoke).toHaveBeenCalledOnce(); }
    finally { await bridge.close(); }
  });
  it("propagates host approval denial rather than bypassing it", async () => {
    const invoke = vi.fn<InvokeHostTool>(async () => { throw Error("host approval denied"); }); const bridge = await setup(invoke).make();
    try { await expect(bridge.call("host_echo", {}, "deny")).rejects.toThrow("host approval denied"); }
    finally { await bridge.close(); }
  });
  it("checks active host after surface preparation", async () => {
    const s = setup(); s.host = { ...s.host, createToolSurfaceAsync: async () => { s.assertActive.mockImplementation(() => { throw Error("revoked"); }); return [tool]; } };
    await expect(prepareClaudeHostToolBridge(s.host, {}, async () => ({ content: [] }), s.controller.signal)).rejects.toThrow("revoked");
  });
});
