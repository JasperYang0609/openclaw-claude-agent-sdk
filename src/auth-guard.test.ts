import { describe, expect, it } from "vitest";
import {
  assertSubscriptionOAuthEnvironment,
  buildClaudeRuntimeEnvironment,
} from "./auth-guard.js";
import { ClaudeNativeError } from "./errors.js";

describe("assertSubscriptionOAuthEnvironment", () => {
  it("allows native login when no credential override is present", () => {
    expect(assertSubscriptionOAuthEnvironment({})).toBe("native-login");
  });

  it("allows the explicit Claude Code OAuth token route", () => {
    expect(assertSubscriptionOAuthEnvironment({ CLAUDE_CODE_OAUTH_TOKEN: "oauth" })).toBe(
      "oauth-token",
    );
  });

  it.each([
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "ANTHROPIC_BASE_URL",
    "CLAUDE_CODE_USE_BEDROCK",
    "CLAUDE_CODE_USE_VERTEX",
    "CLAUDE_CODE_USE_FOUNDRY",
  ])("rejects %s before dispatch", (name) => {
    expect(() => assertSubscriptionOAuthEnvironment({ [name]: "configured" })).toThrowError(
      expect.objectContaining<Partial<ClaudeNativeError>>({
        code: "api_credential_detected",
        preDispatch: true,
        sideEffectsStarted: false,
      }),
    );
  });

  it("passes only operational variables and the subscription OAuth token to runtime", () => {
    expect(
      buildClaudeRuntimeEnvironment({
        PATH: "/bin",
        HOME: "/home/test",
        CLAUDE_CODE_OAUTH_TOKEN: "oauth",
        AWS_ACCESS_KEY_ID: "cloud-credential",
        UNRELATED_SECRET: "private",
      }),
    ).toEqual({
      PATH: "/bin",
      HOME: "/home/test",
      CLAUDE_CODE_OAUTH_TOKEN: "oauth",
    });
  });
});
