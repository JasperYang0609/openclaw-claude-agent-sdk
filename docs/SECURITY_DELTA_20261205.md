# OpenClaw 2026.12.3 compatibility security delta

## Scope and baseline

Baseline: `SECURITY.md`, `docs/ARCHITECTURE.md`, the historical SDK-only
`SECURITY_DELTA_20261201.md`, and existing pinned native/privacy/account negative
suites. This delta targets upstream `c690870c055d6fa0c7b421b5e95ed207b2f79704`.
It ports existing host contracts to current owners; it introduces no login,
API-key fallback, model entitlement, paid-credit activation or live deployment.
Web ASVS v5.0.0 applicability and unaffected cryptographic controls are inherited;
this is a local agent integration, not a new web authentication service.

## Changed controls and negative evidence

- **A01/A02/A05 — authority and input:** canonical history stays in the native
  transcript owner. Exact host-created tool identity, schema, approval/source
  wrappers and payload-conflict rejection prevent substituted execution.
  Provisional preparation never dispatches; empty prepared routes reject.
- **A03/A08 — executable custody:** community routes require the loaded runtime
  registration winner, explicit operator trust, matching source/root/artifact
  and request plus admitted policy. Missing, escaped, symlinked and hardlinked
  artifacts reject. No official provenance, cold third-party policy execution,
  install-policy bypass or widened provider allowlist is introduced. SDK/native
  pins and privacy rules are unchanged. The lockfile updates the exact host
  dependency; release-age exceptions are limited to its two exact official
  2026.12.3 packages. Patch bytes and all changed-file hashes are recorded.
- **A06/A10 — cancellation and partial effects:** an independent review found
  that abort-raced wrappers could settle before the real tool. Private custody
  now drains the already-admitted underlying execution and preserves late
  accepted-spawn/delivery facts. Public cancellation remains separate; closed
  authority cannot call again, append, publish or reexecute a duplicate.
  A publication-error latch retains tool-specific workspace refusal, while
  ordinary execution failures keep normal error-result handling. Genuine RED
  then GREEN boundary cases cover this defect, not merely mocked wrappers.
- **A01/A07 — auth selection:** native bootstrap is allowed only for the exact
  compatible runtime route; missing bootstrap, mismatched owner, explicit pins,
  denied credentials and modified transports remain fail-closed. No credential
  is manufactured by compatibility metadata. Actual model-setup through final
  prepared selection passes with 21 negative controls.
- **A01/A10 — configured MCP:** the host captures requester/session/account and
  config, intersects tool policies, owns acquisition before it yields, and joins
  discovery/view/lease cleanup on abort and failure. Invalid schemas/collisions
  reject, and uncertain cleanup is retained rather than called successful. All
  39 configured-MCP boundary tests pass. Native ambient MCP is not substituted.
- **A05/A09/A10 — failure display:** public failure text is single-line, nonempty,
  at most 512 UTF-16 units and excludes control/line-separator characters. It
  applies only to failed non-replayable prompt display, never auth/retry/replay
  classification. Cancellation, timeout, delivered replies and effect warnings
  retain precedence. Raw provider causes, credentials and stacks are not copied.

## Review, recovery and limits

Independent source review and focused follow-up found the cancellation P1 fixed
and no additional blocking finding in MCP custody or native-auth routing.
Final test/type/build/patch evidence is in `VERIFICATION.md`; an interrupted or
source-invalidated run is not counted as GREEN. Source rollback is a verified
reverse patch to the exact upstream tree; no live rollback was exercised or
needed. Production restoration must use the actual installation owner and keep
canonical sessions and credentials intact.

The dependency archive passes the current native pre-install security scan with
no warning override or official-trust assertion. This does not prove post-install
dependency scanning, real-account policy/terms, UI approvals, live inference,
full distribution installation or production recovery. Those remain a separate
authorized acceptance step. No known scoped P0/P1 remains in the reviewed repair;
this is not a certification of the complete upstream host or vendor runtime.
