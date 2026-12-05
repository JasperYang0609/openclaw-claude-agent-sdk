# Verification scope

## Current OpenClaw 2026.12.3 host-port candidate (not deployed)

Exact host base: `c690870c055d6fa0c7b421b5e95ed207b2f79704`. Validation uses
Node 24.22.3, plugin pnpm 11.24.0 and host pnpm 12.15.0. Earlier SDK-only or
2026.10.5 receipts below are historical, not current-host acceptance.

- Portable plugin suite: **515/515**, 15 files; public metadata/archive policy
  and explicit host selection: **4/4**. SDK/native/privacy behavior is retained.
- Real host registration, cold static catalog, model setup, prepared auth and
  final native harness selection pass; **21** malformed transport/auth/policy
  negative controls remain rejected. No native preflight or inference runs.
- Native package admission passes, including actual extraction, all archive-byte
  comparisons, current-version checks, missing runtime rejection, cold discovery
  isolation and the default pre-install source security scan. **90** files were
  checked without consent or policy bypass. This is not an actual installation.
- Stock 2026.12.3 declarations reject the required canonical host APIs. A direct
  typed probe produces exactly five missing-property diagnostics, one for each
  required method, while the same probe compiles against the genuine final
  patched declarations. The full plugin typecheck also passes against that host;
  stock-host inference cascades are not silently ignored. The retired heartbeat
  fixture was corrected to cron, not restored in production.
- Ten-file host integration set before mechanical cleanup: **215/215**, zero
  skipped, including
  configured MCP **39/39**, source/workspace/policy boundaries, native route
  selection and bounded incomplete-turn presentation.
- Cancellation safety: real defect RED **3** cases; publication-authority RED
  **1** case; corrected canonical boundary **12/12** and revoked-selection
  **3/3**. Existing abort/runtime and bound-tool consumers **20/20** also pass.
- Source and test typechecking use native strict configurations with real
  repository ambient types; no stub declarations, casts or skipped guards.
- Patch forward/check application, every resulting file digest and reverse
  restoration of the pristine upstream tree pass in an isolated Git index.
  `patches/SHA256SUMS` and `changed-file-hashes.json` identify the delivered bytes.

Final closeout (30 changed paths):

- **22** changed source files pass native lint and format; scoped source and
  test typechecks pass. No disabled rules, unsafe casts or fake declarations.
- Cleanup-affected tests: **95/95** across eight files plus **4/4** selected
  regressions. The latter intentionally filters 137 unrelated cases; this is
  not a full run of those two files. Unchanged provider proof is retained above.
- Native `pnpm build` passes once on the frozen production sources (**304.5
  seconds**); the then-current 29 SHA-256 fingerprints and exact base HEAD
  remained unchanged during the build. Native UI/build caches were reused where
  valid. TS7 reports an experimental-API warning, not a failed typecheck.
- The commit hook required a coherent test-only split afterward: all nine
  revocation cases moved under the same selection fixture hooks; **9/9** pass
  (87 unrelated cases intentionally filtered), along with native format, lint,
  test types and the staged line-cap ratchet. No runtime source changed, and all
  22 built production-file fingerprints still match the delivered commit.
- Host source commit: `29cd8209971f4400a7d7548b9a461e2563b2b75c`; its tree is
  exactly the forward-applied patch tree, and the host checkout is clean.
- Plugin `pnpm typecheck && pnpm build`, all four public-package cases, real
  registration, prepared selection and native archive admission pass against
  that final host. No earlier source-invalidated run is counted as GREEN.
- Patch SHA-256: `dfda468fc5e8c3cad95e8eab9084fbfda14b0d3dd53b316bce60e3e12015eae0`
  (169,669 bytes). Forward application, all 30 resulting file hashes and reverse
  restoration of the exact upstream tree pass.
- Validated plugin archive SHA-256:
  `0fb080f8c2cd0735924a4305d3af09a89ce9be3a3a07d824783df77eb3335946`.

No installed host/plugin, Gateway config, login, model pin, production session or
service was changed. No live inference, deployment, npm publication or remote CI
success is claimed. Host dependency validation used the existing isolated locked
checkout, not an independent from-empty installation on every platform.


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
