# Verification scope

## Current matched 0.1.5 / Host35632c9 (2026-12-07)

This section supersedes historical statements that the current host has no live acceptance. Evidence is bounded to the stated checks, not all users/features.

- Exact host `35632c9775f39912bcbccb3cdc353367c4c2fa44`; unchanged native-produced archive SHA256 `e50cdb08dfa45baa18a0cf9632822d283efbe346465f9b68a415e9174ad11fa4`.
- Complete 45-file patch from upstream `c690870c055d6fa0c7b421b5e95ed207b2f79704`; isolated-index forward application equals the exact host tree and reverse returns to upstream. Patch SHA256 `d11164a6aeabab87aa4c3fba930c09d80bcaa8fcdae09d960e4bec9fc1c30bb7`.
- Native catalog readiness previously left a structural placeholder model in the final selector. The producer now projects only the concrete prepared api/baseUrl into its run-local model; strict routing/auth/transport guards remain intact. The successful-catalog outer-entry regression now reaches the intentionally blocked SDK boundary.
- Earlier exact host validation: 248 affected core tests pass; one inherited selector expectation also fails on the untouched original and is not attributed to this diff. Plugin guards, type/lint/format, build/package/import-graph and compiled smoke passed. Independent review found no new P0/P1.
- Real native Sonnet4.6 first reply plus same-session continuation passed, with a nonce not repeated in the second prompt; no fallback or retry.
- Local plugin runtime source `ca6d01f9af9df24511a9b9aca925c4a2499bc549` adds exact Opus5.5/Haiku5.5; real Opus5.5/Sonnet5.5/Haiku5.5 short replies each passed once with correct native provider/model/API. Fable5.2 was not enabled or tested.
- Public packaging preserves those runtime sources and dependencies. Release/install scope is separately verified; repackaged documentation does not by itself require another paid canary.
- Independently recreated native package preparation from the complete fixed archive: Node24.22.3/npm11.19.1, empty npmrcs, offline/no-lifecycle lock generation, no seeded or copied live lock. package.json and full package-lock.json matched the actual native installation exactly. Pins are in scripts/native-prepared-0.1.5.json.

- Release entry/build/package fixtures: 104 Node cases covered: the final 96 installer cases (including 59 guided-setup cases) plus 8 unchanged passing build/public-metadata cases; 9 Python archive-reader tests also pass. The final broad unit run passed 525/526; the remaining legacy test incorrectly treated the now-supported Opus5.5 as unknown. It was changed to a truly unknown ID and expanded to cover all three 5.5 models on cold route/thinking/modified-route paths; the affected file passes all 36 tests. This yields 532 covered unit cases across the unchanged 14 passing files and updated file. No runtime code changed for this correction. Independent final source review confirmed the endpoint-binding P1 closed, with no remaining blocker in the reviewed scope.
- Strict plugin typecheck against the exact serving public host declarations and git diff checks pass. Readiness distinguishes active Gateway runtime and unique available menu rows; pending activation/account returns exit2, never successful exit0.
- Guided setup fixtures cover first install, old/same-version exact replacement, source decline, disabled plugin, inherited/per-agent policy, replace/old catalog, stale config, wrong serving target/build, CLI-only runtime state and unknown native outcomes. Native --expect-url assertions bind the final default-view models.list RPC in the same call, including selectors loaded from global dotenv. Wrong endpoint is independently rejected by the real native CLI; the three actual default-view Claude refs each read back uniquely available with zero inference. Most install/consent cases are isolated deterministic fixtures, not fresh-machine login or inference. A separate real-native read-only setup preflight reached explicit decline with zero mutations, covering PATH-versus-managed-service discovery and the existing canonical authored runtime object.
- Final archive identities and source commit are recorded by the immutable release.json/SHA256SUMS. Publication readback is maintained in the GitHub release receipt; no universal clean-machine guarantee is implied.

## Historical local 0.1.4 scoped native-catalog repair (2026-12-06)

This section supersedes the 0.1.3 artifact identities and synthetic-auth
interpretation below. It is offline release evidence, not live acceptance.

- Exact Host commit: `0a0458c34d79b1c3e3edebf0b08811d4e4c6c6f2`.
- Native-built archive SHA-256:
  `387a91dc3162cb74cf121399f61592111721ea23cc4666235df2794730cee409`.
- Patch SHA-256: `918c70671fe09bb4f35aa50b948e043a0a74efa311d77db0848fc885edcff02a`;
  43 changed paths; exact forward tree and reverse restoration verified using
  an isolated Git index without resetting the source worktree.
- Producer-chain diagnosis reproduced the constant synthetic routing marker
  being classified as an API key and rejected before native readiness. The
  adapter no longer publishes that credential. It does not replace it with
  synthetic nativeAuth or a second readiness owner.
- Host admission requires an explicit matching native runtime, one compatible
  subscription route, no declared/pre-filter account intent, full strict support
  facts, and the current catalog observation. Account failures remain binding.
- Real prepareModelChoice counterexamples cover empty order, expired and
  config-only missing profiles, a captured auth-rejected outcome, and a valid
  host profile unsupported by the strict native runtime. All were reproduced
  before their narrow fixes; native row metadata alone no longer admits them.
- Borrowed acquisition uses discovery observationConfig identity; a real
  borrowed-generation regression reproduced the old mismatch. Existing lease,
  generation, currentness and disposal fences remain unchanged.
- Scoped Host regression: 118 tests across five files (27 lifecycle/config-stamp
  and 91 catalog/admission tests). The 91 affected tests and test types passed
  again after final input deduplication and fixture construction cleanup.
  Production lint (six files), production/test scoped types and diff checks pass.
- Plugin unit safety/recovery suite: 519 tests in 15 files. Independent read-only
  review found no remaining blocking auth, custody or regression issue.
- The environment-specific cross-check uses the real compiled plugin provider,
  harness and catalog with only SDK preflight replaced; cold/reuse/TTL/renewal,
  scope mismatch, denial and disposal are exercised without inference. This
  local diagnostic is archived separately, not shipped in the Host patch.
  It complements portable Host owner/lease tests; it is not a real-account test.
- Native Host build/package and official tarball integrity passed in 396.8 s.
- Final 0.1.4 release gate passed in 96.9 s: 31 Node entry/package tests,
  9 Python archive tests, strict plugin typecheck/build, the real outer entry
  with blocked SDK preflight, cold discovery and native archive admission.
  All 90 archive files matched source bytes, and all patch checksums passed.
  This does not substitute for native dependency/install consent or live tests.

Evidence labels: `20261206_221846_claude-native-final-boundary-regression`,
`20261206_222616_claude-plugin-catalog-full-unit`,
`20261206_222901_claude-native-commit-gate` (production lint/types pass;
subsequent test fixture type failure corrected),
`20261206_223128_claude-native-test-contract-green`, and
`20261206_223308_claude-catalog-host-fixed-artifact`, and
`20261206_224218_claude-014-final-release-gate`.

No live Claude reply, no-fallback receipt, same-session nonce recall, account
eligibility or vendor-induced failure is claimed. The prior 0.1.3 artifacts
remain rollback inputs. Installation/activation must be approved for the new
exact artifacts; an old one-time overwrite approval does not transfer.

## Historical local 0.1.3 authored-route repair candidate (2026-12-06)

This section supersedes historical artifact identities below. This is local
release evidence, not GitHub publication or live acceptance.

- Host commit: `f08985f59b346c33662ba9ee6bcdb5eb68d41b0e`.
- Native-built host archive SHA-256:
  `30886ec3f733b445f6eeb7a3e728cda377d93170ff6ed32d3918e320b60f1f3e`.
- Patch SHA-256: `57ccd5ed70650c6d07b4f17b8c8dd8f2544f892410274336e38884dbb4155b69`;
  34 changed paths, exact forward/reverse Git-tree restoration verified.
- Host focused regressions: 134 passed; plugin baseline: 517 passed across
  15 files, plus two focused 500/previous_message_id recovery counterexamples.
- Final release gate: 31 Node release tests, 9 Python archive-reader tests,
  strict plugin typecheck/build, real outer entry and native archive admission
  passed. The corrected entry uses the genuine canonical recorder/admission
  receipt and verifies the current user exists exactly once in the isolated DB.
- Exact boundary receipt is catalog denial followed by one transport preflight
  denial. The older unattributed receipt was a false positive and is withdrawn.
  No consume/verify/spawn or inference occurs; raw SDK errors remain sanitized.
  Strict runtime, empty fallbacks and the host refusal log establish no
  embedded fallback, not the receipt alone.
- Host native build/package and official tarball integrity passed in 548.5 s.
  Independent read-only review accepted production guards, corrected fixture
  composition, exact host pins and all inventory paths.

Evidence labels: `20261206_124813_claude-plugin-regression-green`,
`20261206_124829_claude-host-final-regression`,
`20261206_125503_claude-next-turn-chain-recovery`,
`20261206_125212_claude-host-fixed-artifact`, and
`20261206_130933_claude-013-release-gate-resume` (all exit 0).
The initial final-gate attempt failed a stale 0.1.2 URL assertion; the corrected
0.1.3 assertion passed without changing production behavior. No successful live
Claude reply, nonce recall or vendor-induced fault is claimed here. Prior 0.1.2
artifacts remain rollback inputs. See SECURITY_DELTA_20261205.md for scope.


## 0.1.1 release-entry verification (offline, not deployment)

The adapter package/manifest move together to **0.1.1**; plugin/host runtime code,
SDK/native pins and the compatibility patch are unchanged. Existing 515 unit and
host integration receipts below remain the runtime baseline, not rerun counts.

- New standalone-entry fixtures: **18/18**; public metadata/package cases:
  **4/4**. Python synthetic-archive fixtures: **5/5**. All pass with Node
  **24.22.3**, pnpm **11.24.0** and Python 3.
- Wrong plugin hash, wrong host version, same-version stock host, unsupported
  platform/Node, missing confirmation/non-TTY, source mutation during the prompt,
  symlinked/unsafe host paths, malformed manifest, unsafe redirects, HTTP failure
  and uncertain native result all stop or preserve truthful non-success.
- An actual harmless fixture child process receives exactly native
  `plugins install npm-pack:<verified-archive> --no-enable`; no live host CLI
  executes. Another fixture executes the generated shell one-liner with a fake
  curl and proves wrong hash blocks code execution while the correct hash passes.
- The host-manifest reader checks the supplied complete native host package,
  without extracting or executing it. It finds **18,734** core runtime/public-declaration and selected root files,
  with real runtime/declaration capability surfaces. The exact inventory is
  recorded in release.json.
- Plugin typecheck and production build pass against the real patched host
  declarations (8.9 seconds combined), with no fake types or runtime changes.
- Native 0.1.1 archive admission passes: **90 files**, all bytes match; current
  compatibility/entry checks and the default pre-install source security scan
  pass with no bypass. Cold catalog positive/negative controls retain zero
  native SDK/auth loads. Dependency resolution, post-install scan and operator
  consent remain native live-install gates (not exercised here).
- Release artifacts bind the source commit and exact host package SHA-256
  `2310bac06a6c3a82c52cea444dbb5c9cf88404416c01b82b40872251b350b38f`.
  Build/published checksums belong to the generated release, not the historical
  0.1.0 archive hash below.

The entry does not establish serving-process identity, native dependency install
success, activation, account entitlement, live inference or production recovery.
Those remain the parent/operator's separate deployment and acceptance scope.
No install, host replacement, config/model/login action, push or release is part
of these offline fixtures. See [RELEASING.md](RELEASING.md) for build/publication
inputs and [INSTALL.md](../INSTALL.md) for native updater/installer boundaries.

## Historical OpenClaw 2026.12.3 host-port evidence (0.1.2 baseline)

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

## Maintainer observation: bare tool names (2026-12-08)

One live turn on the matched host ended with "Claude could not complete this
turn" after tool calls. The operator diagnosis was that bare display labels were
used instead of the prefixed MCP names. After the model was instructed to use
the exact names from the tool menu, later turns that called prefixed tools ran
normally.

This is a maintainer observation, not a test result. It was not reproduced with
an offline fixture, and the system prompt of the failing turn was not captured.
See the troubleshooting section in `COMPATIBILITY.md`.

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

## Final 0.1.1 packaging follow-up

- Full portable gate: 515 adapter runtime tests, 30 Node release/package tests
  and 9 Python archive tests pass; real patched-host public typecheck passes.
- Independent release review found one launcher-forwarding P1 and three packaging/
  filesystem P2s. Follow-up rejects forwarding/Git roots, checks trusted ancestor
  custody and hardlinks, compiles only into fresh private staging, and hashes/
  parses/publishes a single private host snapshot. Regression details are in the
  security delta. No live admission guard is bypassed.
- The actual 18,734-file relocated host core passes the hardened read-only entry;
  adding a forwarding marker or selecting the unmodified stock host rejects.
- Native host candidate validation passed, but local service-owner reconciliation
  refused activation. The prior host remains serving. No real-account inference,
  successful production promotion or exercised production rollback is claimed.
- Public assets must be rebuilt from the final clean commit, then pass native
  archive admission and fixed-URL download verification before publication is
  considered complete. A GitHub prerelease is not production acceptance.

## 0.1.2 public-bootstrap correction

The 0.1.1 public-download smoke caught a real macOS temporary-directory alias
issue: Node canonicalized the module URL but the entry guard compared a lexical
argv path, silently skipping the CLI. That release was withdrawn to draft, not
replaced under its old tag/hash. Version 0.1.2 canonicalizes argv before the main
comparison. A real Node child through a symlinked directory first reproduced the
failure; the regression now requires the actual CLI help output. Existing host,
consent, provenance and native-installer guards are unchanged. A correct checksum
or exit zero alone is never accepted as evidence that the bootstrap ran.
