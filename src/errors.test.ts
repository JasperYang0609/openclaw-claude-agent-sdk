import { describe, expect, it } from "vitest";
import { ClaudeNativeError, isSafePreDispatchFallback } from "./errors.js";

describe("isSafePreDispatchFallback", () => {
  it("allows only typed pre-dispatch failures without side effects", () => {
    expect(
      isSafePreDispatchFallback(
        new ClaudeNativeError({ code: "not_logged_in", message: "login", preDispatch: true }),
      ),
    ).toBe(true);
  });

  it("rejects failures after dispatch or possible side effects", () => {
    expect(
      isSafePreDispatchFallback(
        new ClaudeNativeError({
          code: "network",
          message: "disconnected",
          preDispatch: false,
          sideEffectsStarted: true,
        }),
      ),
    ).toBe(false);
  });

  it("rejects untyped errors", () => {
    expect(isSafePreDispatchFallback(new Error("unknown"))).toBe(false);
  });
});
