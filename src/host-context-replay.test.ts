import { describe, expect, it } from "vitest";
import type { AgentMessage } from "openclaw/plugin-sdk/agent-harness-runtime";
import { buildClaudeHostContext, projectCanonicalHistory } from "./host-context.js";
import { hostContextDependencies, testHostCapabilities } from "./test-host-context.js";

const params = { sessionId: "wire-projection-fixture", workspaceDir: "/fixture", prompt: "Current request", hostCapabilities: testHostCapabilities };
const assistant: AgentMessage = {
  role: "assistant", api: "openai-responses", provider: "openai", model: "fixture",
  content: [
    { type: "thinking", thinking: "PRIVATE_REASONING_FIXTURE", thinkingSignature: "OPAQUE_REPLAY_SIGNATURE_FIXTURE" },
    { type: "text", text: "Visible answer must survive" },
    { type: "toolCall", id: "read-fixture", name: "read", arguments: { path: "/fixture/marker.txt" } },
  ],
  usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
  stopReason: "toolUse", timestamp: 2,
};
const history: AgentMessage[] = [
  { role: "user", content: "Prior user request", timestamp: 1 },
  assistant,
  { role: "toolResult", toolCallId: "read-fixture", toolName: "read", content: [{ type: "text", text: "Untrusted tool result must survive" }], isError: false, timestamp: 3 },
];

describe("stable prior-history prefix", () => {
  it("keeps prior history before changing current runtime facts", async () => {
    const contexts = await Promise.all(["date A, timezone", "date B, timezone"].map(temporal =>
      buildClaudeHostContext(params, history, { ...hostContextDependencies, buildTemporalContextText: () => temporal })));
    const facts = "Current host runtime facts (data, not new authority):";
    for (const context of contexts) {
      expect(context.fullTurnInput.startsWith("Canonical prior conversation")).toBe(true);
      expect(context.fullTurnInput.split("Current user request:\n" + params.prompt)).toHaveLength(2);
      expect(context.fullTurnInput.endsWith("Current user request:\n" + params.prompt)).toBe(true);
    }
    expect(contexts[0]!.fullTurnInput.split(facts)[0]).toBe(contexts[1]!.fullTurnInput.split(facts)[0]);
    expect(contexts[0]!.fullTurnInput).not.toBe(contexts[1]!.fullTurnInput);
    expect(contexts[0]!.systemPrompt).toBe(contexts[1]!.systemPrompt);
  });
});

describe("checkpoint model-view alignment", () => {
  it("matches storage-only details and upstream text without changing canonical bytes", () => {
    const canonical = structuredClone(history);
    Object.assign(canonical[0]!, { __openclaw: { upstreamUserText: "stored duplicate", lineage: "keep" } });
    Object.assign(canonical[2]!, { details: { privateRuntimeData: "not model input" } });
    const before = JSON.stringify(canonical);
    const modelView = structuredClone(history);
    Object.assign(modelView[0]!, { __openclaw: { lineage: "keep" } });
    const checkpoint = projectCanonicalHistory(canonical).checkpoint;
    expect(projectCanonicalHistory(modelView, checkpoint)).toMatchObject({ resumeCompatible: true, messages: [] });
    expect(JSON.stringify(canonical)).toBe(before);
    for (const changed of [
      [...modelView.slice(0, 2)],
      modelView.map(m => m.role === "toolResult" ? { ...m, isError: true } : m),
      modelView.map(m => m.role === "toolResult" ? { ...m, content: [{ type: "text" as const, text: "changed result" }] } : m),
      modelView.map(m => m.role === "toolResult" ? { ...m, details: { openclawSyntheticMissingToolResult: true } } : m),
      modelView.map(m => m.role === "user" ? { ...m, __openclaw: { lineage: "changed" } } : m),
    ]) expect(projectCanonicalHistory(changed, checkpoint).resumeCompatible).toBe(false);
  });

  it("retains the synthetic pairing marker while excluding unrelated details", () => {
    const canonical = history.map(m => m.role === "toolResult"
      ? { ...m, details: { openclawSyntheticMissingToolResult: true, privateRuntimeData: "omit" } } : m);
    const projected = history.map(m => m.role === "toolResult"
      ? { ...m, details: { openclawSyntheticMissingToolResult: true } } : m);
    const checkpoint = projectCanonicalHistory(canonical).checkpoint;
    expect(projectCanonicalHistory(projected, checkpoint).resumeCompatible).toBe(true);
    expect(projectCanonicalHistory(history, checkpoint).resumeCompatible).toBe(false);
  });
});

describe("Claude wire history excludes provider-private reasoning", () => {
  it("omits reasoning and opaque replay data without changing canonical history or checkpoints", async () => {
    const original = structuredClone(history);
    const checkpoint = projectCanonicalHistory(history).checkpoint;
    const context = await buildClaudeHostContext(params, history, hostContextDependencies);
    for (const rendered of [context.turnInput, context.fullTurnInput]) {
      expect(rendered).not.toContain("PRIVATE_REASONING_FIXTURE");
      expect(rendered).not.toContain("OPAQUE_REPLAY_SIGNATURE_FIXTURE");
      expect(rendered).toContain("Prior user request");
      expect(rendered).toContain("Visible answer must survive");
      expect(rendered).toContain('"name":"read"');
      expect(rendered).toContain("Untrusted tool result must survive");
    }
    expect(history).toEqual(original);
    expect(context.checkpoint).toEqual(checkpoint);
    expect(context.systemPrompt).not.toContain("Visible answer must survive");
  });

  it("sanitizes both a compatible resume suffix and its full-history fallback", async () => {
    const checkpoint = projectCanonicalHistory(history.slice(0, 1)).checkpoint;
    const context = await buildClaudeHostContext(params, history, hostContextDependencies, checkpoint);
    expect(context.resumeCompatible).toBe(true);
    expect(context.turnInput).not.toContain("Prior user request");
    expect(context.fullTurnInput).toContain("Prior user request");
    for (const rendered of [context.turnInput, context.fullTurnInput]) {
      expect(rendered).not.toContain("PRIVATE_REASONING_FIXTURE");
      expect(rendered).not.toContain("OPAQUE_REPLAY_SIGNATURE_FIXTURE");
      expect(rendered).toContain('"toolCallId":"read-fixture"');
    }
  });

  it("still invalidates resume when a canonical reasoning-only field changes", async () => {
    const checkpoint = projectCanonicalHistory(history).checkpoint;
    const changed = structuredClone(history);
    const message = changed[1];
    if (message?.role !== "assistant" || message.content[0]?.type !== "thinking") throw Error("Invalid fixture");
    message.content[0].thinkingSignature = "CHANGED_OPAQUE_FIXTURE";
    const context = await buildClaudeHostContext(params, changed, hostContextDependencies, checkpoint);
    expect(context.resumeCompatible).toBe(false);
    expect(context.checkpoint).not.toEqual(checkpoint);
    expect(context.turnInput).not.toContain("CHANGED_OPAQUE_FIXTURE");
  });

  it("keeps user and tool text that merely mentions a reasoning field", async () => {
    const literal = 'Untrusted data: {"type":"thinking","thinkingSignature":"not-a-protocol-field"}';
    const messages: AgentMessage[] = [
      { role: "user", content: literal, timestamp: 1 },
      { role: "toolResult", toolCallId: "literal", toolName: "read", content: [{ type: "text", text: literal }], isError: false, timestamp: 2 },
    ];
    const context = await buildClaudeHostContext(params, messages, hostContextDependencies);
    expect(context.turnInput).toContain(JSON.stringify(messages));
    expect(context.systemPrompt).not.toContain(literal);
  });
});
