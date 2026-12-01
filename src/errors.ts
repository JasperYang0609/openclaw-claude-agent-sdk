export type ClaudeNativeErrorCode =
  | "not_ready"
  | "api_credential_detected"
  | "not_logged_in"
  | "subscription_unavailable"
  | "account_on_hold"
  | "verification_required"
  | "cloud_credential_error"
  | "rate_limited"
  | "usage_limited"
  | "usage_window_limited"
  | "usage_credits_required"
  | "context_overflow"
  | "invalid_request"
  | "model_not_found"
  | "server_error"
  | "output_limited"
  | "runtime_missing"
  | "version_mismatch"
  | "session_lost"
  | "approval_denied"
  | "timeout"
  | "cancelled"
  | "network"
  | "busy"
  | "unknown";

export type ClaudeNativeErrorOptions = {
  code: ClaudeNativeErrorCode;
  message: string;
  preDispatch: boolean;
  sideEffectsStarted?: boolean;
  retryable?: boolean;
  cause?: unknown;
};

export class ClaudeNativeError extends Error {
  readonly code: ClaudeNativeErrorCode;
  readonly preDispatch: boolean;
  readonly sideEffectsStarted: boolean;
  readonly retryable: boolean;

  constructor(options: ClaudeNativeErrorOptions) {
    super(options.message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "ClaudeNativeError";
    this.code = options.code;
    this.preDispatch = options.preDispatch;
    this.sideEffectsStarted = options.sideEffectsStarted ?? false;
    this.retryable = options.retryable ?? false;
  }
}

export function isSafePreDispatchFallback(error: unknown): boolean {
  // Phase 0 helper only. This is not wired to OpenClaw fallback classification;
  // a future transport must also supply host-observed replay/side-effect evidence.
  return (
    error instanceof ClaudeNativeError &&
    error.preDispatch &&
    !error.sideEffectsStarted
  );
}
