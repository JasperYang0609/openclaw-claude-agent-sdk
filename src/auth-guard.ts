import type { AgentHarnessAttemptParams } from "./host-types.js";
import {
  CLAUDE_NATIVE_AUTH_MARKER,
  CLAUDE_NATIVE_BASE_URL,
  CLAUDE_NATIVE_MODEL_API,
  CLAUDE_NATIVE_PROVIDER_ID,
} from "./constants.js";
import { ClaudeNativeError } from "./errors.js";

const DISALLOWED_CREDENTIAL_ENV_VARS = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
] as const;

const RUNTIME_ENV_ALLOWLIST = new Set([
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "TMP",
  "TEMP",
  "LANG",
  "LC_ALL",
  "TERM",
  "COLORTERM",
  "NO_COLOR",
  "FORCE_COLOR",
  "CI",
  "USERPROFILE",
  "SYSTEMROOT",
  "COMSPEC",
  "PATHEXT",
  "CLAUDE_CODE_OAUTH_TOKEN",
]);

const AUTH_HEADER_NAMES = new Set([
  "authorization",
  "x-api-key",
  "api-key",
  "anthropic-api-key",
]);

export type ClaudeSubscriptionCredentialSource = "native-login" | "oauth-token";

export function assertSubscriptionOAuthEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): ClaudeSubscriptionCredentialSource {
  const blocked = DISALLOWED_CREDENTIAL_ENV_VARS.filter((name) => {
    const value = env[name];
    return typeof value === "string" && value.trim() !== "";
  });
  if (blocked.length > 0) {
    throw new ClaudeNativeError({
      code: "api_credential_detected",
      message: `Claude native OAuth route blocked by credential override: ${blocked.join(", ")}`,
      preDispatch: true,
    });
  }
  return typeof env.CLAUDE_CODE_OAUTH_TOKEN === "string" &&
    env.CLAUDE_CODE_OAUTH_TOKEN.trim() !== ""
    ? "oauth-token"
    : "native-login";
}

export function buildClaudeRuntimeEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  assertSubscriptionOAuthEnvironment(env);
  return Object.fromEntries(
    Object.entries(env).filter(
      ([name, value]) => RUNTIME_ENV_ALLOWLIST.has(name) && typeof value === "string",
    ),
  );
}

export function assertClaudeOAuthAttemptBoundary(params: AgentHarnessAttemptParams): void {
  const resolvedApiKey = params.resolvedApiKey?.trim();
  if (resolvedApiKey && resolvedApiKey !== CLAUDE_NATIVE_AUTH_MARKER) {
    throw new ClaudeNativeError({
      code: "api_credential_detected",
      message: "Claude native OAuth route rejected a non-synthetic resolved credential",
      preDispatch: true,
    });
  }
  if (params.authProfileId?.trim()) {
    throw new ClaudeNativeError({
      code: "api_credential_detected",
      message: "Claude native OAuth route does not accept OpenClaw auth profiles",
      preDispatch: true,
    });
  }
  if (
    params.model.provider !== CLAUDE_NATIVE_PROVIDER_ID ||
    params.model.api !== CLAUDE_NATIVE_MODEL_API ||
    params.model.baseUrl !== CLAUDE_NATIVE_BASE_URL
  ) {
    throw new ClaudeNativeError({
      code: "version_mismatch",
      message: "Claude native OAuth route rejected a modified model transport",
      preDispatch: true,
    });
  }
  const hasAuthHeader = Object.keys(params.model.headers ?? {}).some((name) =>
    AUTH_HEADER_NAMES.has(name.trim().toLowerCase()),
  );
  if (params.model.authHeader === true || hasAuthHeader) {
    throw new ClaudeNativeError({
      code: "api_credential_detected",
      message: "Claude native OAuth route rejected model-level credential headers",
      preDispatch: true,
    });
  }
}
