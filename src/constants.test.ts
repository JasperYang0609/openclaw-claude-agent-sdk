import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLAUDE_AGENT_SDK_VERSION } from "./constants.js";

describe("pinned compatibility versions", () => {
  it("keeps the session compatibility constant aligned with package.json", () => {
    const manifest = JSON.parse(readFileSync("package.json", "utf8")) as {
      dependencies?: Record<string, string>;
    };
    expect(manifest.dependencies?.["@anthropic-ai/claude-agent-sdk"]).toBe(
      CLAUDE_AGENT_SDK_VERSION,
    );
  });
});
