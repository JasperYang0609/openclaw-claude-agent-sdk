import { describe, expect, it } from "vitest";
import type { AgentMessage } from "openclaw/plugin-sdk/agent-harness-runtime";
import { buildClaudeHostContext, projectCanonicalHistory } from "./host-context.js";
import { hostContextDependencies, testHostCapabilities } from "./test-host-context.js";
import { MAX_IMAGE_BYTES, MAX_CURRENT_IMAGE_BYTES, MAX_CURRENT_IMAGES, projectCurrentImages } from "./current-images.js";

const params = { sessionId: "image-projection", workspaceDir: "/fixture", prompt: "Current request", hostCapabilities: testHostCapabilities };
describe("bounded current-image wire projection", () => {
  it("replaces historical image bytes with an explicit limitation without changing canonical history", async () => {
    const history: AgentMessage[] = [{ role: "user", timestamp: 1, content: [
      { type: "text", text: "Before image" }, { type: "image", data: "UFJJVkFURV9ISVNUT1JJQ0FM", mimeType: "image/png" },
      { type: "text", text: "After image" },
    ] }];
    const original = structuredClone(history); const checkpoint = projectCanonicalHistory(history).checkpoint;
    const context = await buildClaudeHostContext(params, history, hostContextDependencies);
    for (const text of [context.turnInput, context.fullTurnInput]) {
      expect(text).not.toContain("UFJJVkFURV9ISVNUT1JJQ0FM");
      expect(text).toContain("Historical image omitted");
      expect(text.indexOf("Before image")).toBeLessThan(text.indexOf("Historical image omitted"));
      expect(text.indexOf("Historical image omitted")).toBeLessThan(text.indexOf("After image"));
    }
    expect(history).toEqual(original); expect(context.checkpoint).toEqual(checkpoint);
  });
  it("accepts the exact byte bound without recursive base64 parsing", () => {
    const image = { type: "image" as const, mimeType: "image/png", data: Buffer.alloc(MAX_IMAGE_BYTES).toString("base64") };
    expect(projectCurrentImages({ images: [image] })).toHaveLength(1);
    expect(projectCurrentImages({ images: Array.from({ length: MAX_CURRENT_IMAGE_BYTES / MAX_IMAGE_BYTES }, () => image) })).toHaveLength(4);
  });
  it("bounds count, individual bytes and aggregate bytes", () => {
    const small = { type: "image" as const, mimeType: "image/png", data: "YQ==" };
    const big = { ...small, data: Buffer.alloc(MAX_IMAGE_BYTES).toString("base64") };
    for (const images of [Array.from({ length: MAX_CURRENT_IMAGES + 1 }, () => small),
      [{ ...small, data: Buffer.alloc(MAX_IMAGE_BYTES + 1).toString("base64") }], [big, big, big, big, small]]) {
      expect(() => projectCurrentImages({ images })).toThrow();
    }
  });
});
