# Verification scope

## SDK 0.3.328 repair candidate (not deployed)

The repair retains test-first RED/GREEN evidence for code-owned advisor/tool-search
suppression, shared three-off/privacy-on native settings, and exact-single-privacy
init admission. Negative fixtures cover missing, empty, malformed, duplicate,
foreign and unknown builtin records; privacy does not excuse route/model/tool/MCP
or skill drift. Positive fixtures now carry the exact pinned privacy record rather
than the old empty-plugin representation. Account/settings observations are
synthetic in offline tests, not native or live acceptance. Full unit/typecheck/build
results and exact source bindings belong to the retained repair evidence; the
initial upgrade counts below are historical, not totals for the expanded suite.

## Initial SDK 0.3.328 upgrade evidence

- SDK-only adaptation tested against the unchanged installed patched OpenClaw
  `2026.10.5` public declarations: complete unit suite **469/469**, full typecheck
  and production build. Public packaging/host-selection tests: **3/3**.
- Test-first failures cover the three new assistant errors, `api_error` terminal
  propagation, SDK/native repinning, the fixed session-state environment and
  failure to load machine policy. Successful SDK recovery, unknown-reason
  fallback, cancellation and timeout precedence remain covered.
- Independent SHA-256 measurements match SDK `0.3.328` / native `2.1.328` pins.
  Static import-graph and real pre-spawn checks confirm only the root `sdk.mjs`
  executes; the unused split `/core` export is not an adapter dependency.
- The real SDK's spawn request passes the actual strict adapter guard before a
  deliberate stop. Altered environment, missing safe mode and changed SDK/native
  bytes are rejected. Settings/account observations in that probe are synthetic:
  no native process, credential access or model request is involved.
- No host source/installed changes, deployment, service restart, login, model
  admission, credit activation or publication is part of this candidate.

During 2026-12-01 source synchronization, a fresh isolated
`pnpm install --frozen-lockfile --ignore-scripts` completed with pnpm 11.24.0.
Public metadata regressions passed 3/3 and the complete unit suite passed 515/515
in 15 files. Typecheck and production build passed against explicit inspected
patched-host 2026.10.5 declarations. All 84 rebuilt dist files match the existing
installed package byte-for-byte; the installed tree was not copied into source.
This reproducibly explains the earlier source/install artifact drift.
The historical broken private-cache links were not reused or repaired in place.
Host-source packaging/registration integration and live account/conversation/tool
acceptance require separate review and execution.

## Historical public export (SDK 0.3.198)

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
