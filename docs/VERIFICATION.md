# Verification scope

## Executed for the public export

- Fresh plugin dependency materialization after reconciling the host version and
  lockfile; SDK/native pins and direct MCP SDK `1.29.0` retained.
- **435 unit-test executions / 428 unique named cases**, all passing. Repeated
  parameterized labels account for the difference; no cases were silently
  deduplicated or skipped.
- The same complete unit suite with native Darwin executable resolution blocked,
  confirming that portable fixtures do not need a real native executable.
- Public packaging-metadata and explicit-host-selection regression tests.
- Plugin `typecheck` and `build` against actual freshly generated declarations
  from the public upstream plus the included patch, both exit 0.
- Plain host `git apply --check` and `git apply`, both exit 0.
- Scoped native host typecheck including all 50 changed TypeScript files, real
  native SDK declaration generation, and positive/negative public type consumers.
- Public-export secret scanning; synthetic fixtures are not real credentials.

## Deliberately not claimed

- Full host runtime suite or a freshly installed complete patched-host package.
- A new live SDK/model/Gateway/UI acceptance run of the public-base reconstruction.
- Approval for a third-party subscription-login product, customer credential
  handling or resale; technical tests cannot establish contractual permission.
- Universal latency, every model/account, cross-platform live runtime, all image
  paths, long context or restart recovery.

GitHub Actions separately reports portable unit tests and pinned patch
application for the exact pushed commit. Check the current workflow result; this
file is not a substitute for a green remote run. CI is not a production-readiness
badge. See `COMPATIBILITY.md` for the remaining functional limits.
