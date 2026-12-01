import { AbortError, type SDKAssistantMessageError } from "@anthropic-ai/claude-agent-sdk";
import { ClaudeNativeError } from "./errors.js";

const failureMessages = {
  account_on_hold: "Claude reports that the account is on hold. Review the account status before another attempt; verify completed actions first.",
  verification_required: "Claude requires account verification. Complete verification through the native account flow before another attempt; verify completed actions first.",
  cloud_credential_error: "Claude reported a cloud credential failure on a subscription-only route. Review the native account and provider configuration; verify completed actions first.",
  not_logged_in: "Claude subscription authentication failed. Check the native login before another attempt.",
  subscription_unavailable: "The current organization does not permit this Claude subscription route.",
  usage_limited: "Claude subscription usage is unavailable. Check the subscription allowance before another attempt.",
  usage_window_limited: "Claude's subscription usage window is exhausted. Check the current allowance and reset time; verify completed actions before retrying.",
  usage_credits_required: "This Claude model requires usage credits, not a timed subscription reset. Switch to an eligible model; verify completed actions before continuing.",
  rate_limited: "Claude temporarily limited requests. Wait before another attempt; verify completed actions first.",
  busy: "Claude is temporarily busy. Wait before another attempt; verify completed actions first.",
  invalid_request: "Claude rejected the input. Review the request before another attempt.",
  model_not_found: "The selected native Claude model is unavailable. Review the model selection.",
  server_error: "Claude encountered a service failure. Verify completed actions before another attempt.",
  output_limited: "Claude reached its output limit before completing the turn. Verify completed actions before continuing.",
  cancelled: "The native Claude turn was interrupted. Verify completed actions before continuing.",
  timeout: "The native Claude request exceeded its time limit. Verify completed actions before another attempt.",
  network: "The native Claude connection failed. Verify completed actions before another attempt.",
  context_overflow: "Claude's context capacity was exceeded. Reduce the input or start a new conversation; verify completed actions before retrying.",
  unknown: "Claude could not complete this turn. Verify completed actions before retrying.",
} as const;
export type ClaudeSdkFailureCode = keyof typeof failureMessages;
export type ClaudeSdkFailure = Readonly<{ code: ClaudeSdkFailureCode; message: string }>;

function failure(code: ClaudeSdkFailureCode): ClaudeSdkFailure {
  return Object.freeze({ code, message: failureMessages[code] });
}

/** An internal SDK classification; never a host-owned failover instruction. */
export class ClaudeNativeSdkError extends ClaudeNativeError {
  constructor(code: ClaudeSdkFailureCode) {
    super({ code, message: failureMessages[code], preDispatch: false, sideEffectsStarted: true });
  }
}

/** Diagnostic custody, NOT a host retry/failover signal or preflight brand.
 * The host currently text-classifies prompt Error.message/code before its
 * replay gate. Keep native classification in a separate bounded projection.
 */
export class ClaudeNativeSettledError extends Error {
  readonly nativeFailure: ClaudeSdkFailure;
  readonly preDispatch = false;
  readonly sideEffectsStarted = true;
  readonly retryable = false;

  constructor(error: unknown) {
    super("SDK attempt failed after dispatch (details withheld)");
    this.name = "ClaudeNativeSettledError";
    this.nativeFailure = failure(error instanceof ClaudeNativeError &&
      Object.hasOwn(failureMessages, error.code) ? error.code as ClaudeSdkFailureCode : "unknown");
  }
}

const assistantCodes = {
  account_on_hold: "account_on_hold", verification_required: "verification_required",
  cloud_credential_error: "cloud_credential_error",
  authentication_failed: "not_logged_in", oauth_org_not_allowed: "subscription_unavailable",
  billing_error: "usage_limited", rate_limit: "rate_limited", overloaded: "busy",
  invalid_request: "invalid_request", model_not_found: "model_not_found",
  server_error: "server_error", unknown: "unknown", max_output_tokens: "output_limited",
} as const satisfies Record<SDKAssistantMessageError, ClaudeSdkFailureCode>;

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

export function sdkAssistantFailure(message: unknown, sessionId: string | undefined): ClaudeSdkFailureCode | undefined {
  const value = record(message);
  if (typeof sessionId !== "string" || !sessionId || value?.type !== "assistant" || value.parent_tool_use_id !== null ||
    value.session_id !== sessionId || record(value.message)?.role !== "assistant" ||
    !Array.isArray(record(value.message)?.content)) return undefined;
  if (value.error === undefined) return undefined;
  // Recognize only observed, bounded public quota notices from a root SDK
  // rate-limit assistant. Keep raw text out of output and retry classifiers.
  const content = record(value.message)?.content;
  if (value.error === "rate_limit" && Array.isArray(content) && content.length === 1) {
    const block = record(content[0]);
    const text = block?.type === "text" && typeof block.text === "string" && block.text.length <= 160 ? block.text : "";
    if (text === "Fable 5 requires usage credits. Run /usage-credits to continue or switch models with /model.") return "usage_credits_required";
    if (/^You've hit your session limit · resets [0-9]{1,2}:[0-9]{2}(?:am|pm) \([A-Za-z_]+\/[A-Za-z_]+\)$/.test(text)) return "usage_window_limited";
  }
  return typeof value.error === "string" && Object.hasOwn(assistantCodes, value.error)
    ? assistantCodes[value.error as SDKAssistantMessageError] : "unknown";
}

export function sdkResultFailure(result: unknown, sessionId: string | undefined, assistantCode?: ClaudeSdkFailureCode): ClaudeNativeError {
  const value = record(result);
  let code: ClaudeSdkFailureCode = "unknown";
  if (typeof sessionId === "string" && sessionId.length > 0 && value?.type === "result" && value.session_id === sessionId && value.is_error === true &&
    (value.subtype === "success" || value.subtype === "error_during_execution")) {
    switch (value.terminal_reason) {
      case "prompt_too_long": code = "context_overflow"; break;
      case "blocking_limit": code = "usage_limited"; break;
      case "image_error": code = "invalid_request"; break;
      case "aborted_streaming": case "aborted_tools": code = "cancelled"; break;
      case undefined: case "model_error": case "api_error": code = assistantCode ?? "unknown"; break;
      // A safety breaker / unfamiliar reason is not evidence of rate or quota.
    }
  }
  return new ClaudeNativeSdkError(code);
}

/** Only direct, structured transport codes from the SDK iterator are evidence.
 * Never inspect message/status/stderr, provider bodies or a nested cause.
 */
export function sdkIteratorFailure(error: unknown): ClaudeNativeError {
  const value = error instanceof Error ? record(error) : undefined;
  let code: ClaudeSdkFailureCode = error instanceof AbortError ? "cancelled" : "unknown";
  switch (value?.code) {
    case "ETIMEDOUT": code = "timeout"; break;
    case "ECONNRESET": case "ECONNREFUSED": case "EPIPE":
    case "ENOTFOUND": case "EAI_AGAIN": code = "network"; break;
  }
  return new ClaudeNativeSdkError(code);
}
