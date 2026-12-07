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

## Release-entry / packaging delta (0.1.1)

Baseline remains the reviewed host/adapter controls above. This adds a local,
operator-invoked distribution wrapper around the same native installer, not a
new authority or background service. A compromised publisher/reviewed hash or
same-user machine compromise is outside the wrapper's guarantee; no independent
release signature is claimed. Web auth/ASVS scope is unchanged.

- **A01/A02/A06:** explicit installed host root, macOS arm64/Node admission,
  mandatory interactive confirmation and native source/capability/policy prompts.
  No host-update/replacement mode, force/yes/consent overrides, enable/model/login
  or service action. Native `--no-enable` preserves authored activation, including
  an already-enabled entry, and may write normal installation metadata.
- **A03/A04/A08:** fixed versioned release URL plus reviewed installer SHA before
  execution; embedded plugin SHA and exact host core fingerprints, not mutable
  remote manifest trust. HTTPS/CDN allowlist, bounded transfers and no retry.
  Builder accepts only the parent-reviewed complete host archive SHA, checks
  actual runtime/declaration surfaces, builds from genuine declarations and packs
  only allowed adapter files. Private/vendor credential files stay excluded.
- **A05:** argument arrays, no shell command interpolation for native invocation;
  path inventory rejects traversal/duplicates, linked core files/directories,
  unsafe writability and missing files. Host/archive are rechecked after the
  operator wait. No private host modules are imported by the wrapper.
- **A09/A10:** no credential/config/model reads or raw download body logging.
  A failed/unknown native result is not retried or called success; its verified
  archive remains available because an accepted mutation may still finish.
  No rollback deletes canonical state. Operator/native recovery owns replacement.

Changed-scope evidence: 22 Node installer fixtures, 4 fresh-build/snapshot cases,
4 public package cases and 9 Python archive fixtures, including wrong-hash bootstrap execution prevention,
wrong/stock host, unsupported platform, unconfirmed/non-TTY/host-change rejection,
no host replacement, exact native argv and no retry after uncertain outcome.
The fixture child is synthetic; native package admission and actual deployment
must retain their own evidence. Unaffected host tools, auth, quotas and runtime
security controls are not weakened or reimplemented here.

Release-entry review follow-up: the first installer review identified an
unfingerprinted native launcher forwarding marker and replaceable ancestor paths.
The entry now rejects forwarding/Git metadata, checks current-user/root ownership
and directory custody through the canonical ancestor chain (root-owned sticky
temporary ancestors only), and rejects multiply-linked files. It repeats these
checks after confirmation, including the retained private archive. Four new
regressions first failed on the original entry and pass after the fix. These
controls do not defend against a compromised current user or root.

Two packaging findings are closed by private fresh compiler output (old dist
remains untouched) and a private host snapshot whose exact bytes are hashed and
parsed together. Negative fixtures cover stale private-file exclusion, compiler
failure preservation, wrong digests and A/B/A pathname swaps.

## 0.1.2 public-bootstrap correction

The 0.1.1 public-download smoke caught a real macOS temporary-directory alias
issue: Node canonicalized the module URL but the entry guard compared a lexical
argv path, silently skipping the CLI. That release was withdrawn to draft, not
replaced under its old tag/hash. Version 0.1.2 canonicalizes argv before the main
comparison. A real Node child through a symlinked directory first reproduced the
failure; the regression now requires the actual CLI help output. Existing host,
consent, provenance and native-installer guards are unchanged. A correct checksum
or exit zero alone is never accepted as evidence that the bootstrap ran.


## 0.1.3 authored-route compatibility delta (2026-12-06)

The unchanged baseline above applies. Scope is A01/A02/A07/A08/A10: exact
canonical endpoint presence, credential intent, final prepared route authority,
and the default canonical-history adapter. No dependency, account, consent,
network, privacy, cost, tool or native-executable policy changes are included.

- An authored endpoint is accepted only for the exact API and reserved .invalid
  URL with known provenance. Unknown/missing facts and all transport overrides
  still reject; provider/model/observed-route policy checks remain unchanged.
- Static catalog no longer authors apiKey/auth. The non-secret synthetic auth
  marker remains a routing fact, never a credential. Existing installs require
  official removal of only the two old authored fields; no direct JSON edits.
- Host native bootstrap adds only a metadata-only, explicitly matching runtime,
  single subscription route with no pre-filter credential/order intent. Expired,
  missing and unavailable declared profiles cannot disappear into native login;
  valid profiles retain their source and cooldown/order/required-pin checks.
- Final prepared API/baseURL remain authoritative even when absent. Authored
  metadata cannot repair an incomplete final route after preparation.
- The adapter accepts only the host's default pass-through legacy context
  engine with canonical transcript capabilities. Custom/unknown engines or
  incomplete host history/settlement support still reject before SDK dispatch.
  No isolated completion, compaction or side-question capability is added.

Evidence: expired-profile product RED followed by focused GREEN; 134 host tests
including auth/route consumers and prompt-prefix stability; 517 plugin tests plus two focused recovery cases;
31 release-entry tests and 9 archive-reader tests; plugin strict typecheck and
host focused format/lint/typecheck. Real outer entry runs actual acquisition,
model setup, auth and final selection, persisting the current input through the native recorder before reaching one
denied transport SDK preflight, separately attributed from the denied catalog
probe in isolated state. Raw SDK errors remain sanitized; a test-only I/O
receipt proves the boundary. No diagnostic transport instrumentation ships.

Independent read-only review covered auth intent, route authority and context
ownership. Offline proof does not establish live inference, nonce recall or
chain repair. Those remain mandatory before any live-proven claim. Keep prior
0.1.2 and host artifacts; rollback uses native owners without deleting sessions.

The additional recovery acceptance fixture feeds SDK-shaped 500 and
previous_message_id failures through the actual transport consumer. It requires
no automatic replay, no failed assistant persistence, a fresh native session on
the next explicitly requested turn, and re-projection of retained canonical
nonce/history. This is controlled offline fault injection, not a claim that a
live vendor error was induced or observed. No test injection mode is shipped.


## 0.1.4 scoped native-catalog auth delta (2026-12-06)

The existing baseline applies; affected controls are A01/A02/A07/A08/A10.
This supersedes the earlier claim that discovery retained the routing marker
without influencing credential classification: the real producer classified it
as api_key. The unconditional synthetic-auth publisher is now removed, not
relabelled as nativeAuth. Account readiness remains owned by native-catalog.

The Host's narrow metadata bootstrap preserves account/profile/pin/order intent
before eligibility filtering, authoritative failures, provider ownership,
subscription-only route and strict support checks. A negative host account
cannot escape via native metadata or renewal. A positive host profile is not
blanket-banned; native-row admission obeys the same explicit runtimeChoices
support rejection as selection. Borrowed load/read use the same discovery
configuration object, with existing lifetime fences intact.

No new auth store, sidecar, fallback, secret, login, network transport, consent,
account or default-model policy is added. Reserved .invalid endpoint, proxy/TLS,
private-network checks, pinned SDK/native integrity and canonical settlement
remain unchanged. Source-only diagnostics substitute SDK preflight and forbid
inference; no diagnostic mode is shipped. Negative admission, real borrowed
scope, TTL/renewal/denial/disposal and source/package integrity evidence are
listed in VERIFICATION.md. The change introduces no billable live call.

Independent review accepted these bounded fixes. Release and live claims remain
separate: preserve previous fixed artifacts; deploy only through the native
owner after review of the exact new artifacts, then run one bounded no-fallback
first reply and same-session continuation. Unknown send/install results must be
read back, never retried blindly. No GitHub/npm publication is authorized.


## 2026-12-07 native catalog-to-attempt repair (local Host revision)

The production first reply was rejected before inference after native catalog
readiness succeeded. The Host built structural native model metadata, then its
materializer kept the placeholder API/base URL instead of the concrete prepared
route; final selection correctly refused that mismatch. A real command-entry
reproduction failed on the old Host and reached the blocked SDK boundary after
the minimal materializer correction. A failed catalog probe alone did not cover
this branch; the permanent regression now runs both catalog outcomes.

A01/A02/A07/A08/A10 delta: only prepared API/base URL are projected onto the
run-local native model. Identity, capabilities, headers and other fields remain;
wrong model/provider tuples reject, route-less native connections stay unchanged,
and model discovery is never called. Existing route provenance, auth selection,
strict final support, plugin attempt guard and per-run cache isolation remain.
The target validator is not endpoint authorization: prepared-plan provenance and
unchanged downstream guards still own that decision. Catalog rows are untouched.
No account, login, credential, dependency, tool, model policy, scheduler, quota,
installer or Plugin runtime changes are part of this revision. Other categories
and the ASVS applicability boundary inherit the baseline above.

Offline evidence: 115 support/auth/prefix tests passed; 133 ownership/auth-pin/
selection cases passed. One unrelated selection test expecting a pinned Codex
harness to accept an unsupported outer provider also fails with the original
Host source; it is recorded, not suppressed or counted as passing. Seven new
materializer cases cover projection, wrong route/model tuples, no mutation,
security fields, retries and route-less identity. Both real command entries and
21 negative support controls pass with execution SDK preflight deliberately
blocked. The unchanged Plugin guard/provider suites pass 37 cases. Focused
production/test typechecks, lint and formatting pass. This is not real inference.

Deployment must use a new immutable Host artifact and native update/trial owner,
retain the previous Host and Plugin 0.1.3/0.1.4 artifacts, and verify config,
authored schedules, channel health and exact serving build. The existing 0.1.4
installer is still pinned to its original Host and must not be bypassed or
rewritten; this Host-only repair does not reinstall the Plugin. Bounded real
first reply and same-session continuation remain required before a usability
claim. No public publication is authorized or performed.


## 2026-12-07 — 0.1.5 model-menu metadata delta

Scope: add two concrete first-party IDs (Opus 5.5 / Haiku 5.5), with the existing
Sonnet 5.5, verified against current official specifications and native inventory.
A01/A08 exact model admission remains closed: near-match IDs, bare aliases,
wrong providers and unapproved Fable 5.1/5.2 remain rejected.
A03 dependency and executable hashes, package privacy, host capabilities and
native install-policy/consent are unchanged. No new endpoint, credentials,
account selection, auto-fallback, tool privilege or billing opt-in is introduced.
Legacy IDs remain for existing sessions. Fable is not an entitlement probe
because non-interactive requests may charge credits without prompting.

Regression: provider publication and thinking profiles for the two exact IDs;
unknown-ID and cross-provider rejection; native catalog remains scoped and
revocable. The known-bad pre-change registry rejects both new entries. Release
uses a fresh source artifact, exact hash, the supported native installation
owner, retained prior plugin, and bounded per-model smoke/readback. Old 0.1.4
installer assets/pins remain unchanged, not repurposed for this local artifact.


## Public matched 0.1.5 release / guided setup (2026-12-07)

Bounded contract: publish the already accepted runtime and exact Host35632c9, include its complete45-path source patch and fixed native archive, and provide an explicit interactive supported-installation path. No new auth mechanism, provider/model runtime, SDK dependency, tool permission, paid call or automatic host updater. Existing security baseline and unchanged ASVS applicability remain authoritative. Previous public0.1.2 and local0.1.4 immutable artifacts stay recoverable.

Affected controls: A03/A08 bind current host/plugin/patch and native-prepared package/complete-lock bytes, fresh compiler output and checksum-before-execution; A01/A02 bind actual serving local target/selectedagent and native ownership, explicit install/activation/replacement consent, preserving capability/installpolicy prompts; A05/A10 fail closed on malformed/state-mismatch/unknown accepted outcomes and use conditional native model-menu writes without default/fallback edits; A09 retain bounded diagnostics/no credential dump. No generic force retry, direct config-file editing, source-trust override, login automation or model probe.

Validation covers wrong/missing/altered/mixed host representations, native-preparation independent reproduction, exactpatch forward/reverse, bootstrap integrity, source mutation during consent, no TTY/declined requests, ambiguoustarget/agent, stale config write, partial/unknown native result, CLI-only false-readiness and missing model availability. Final counts and publication proof live in VERIFICATION.md rather than duplicating a second release ledger. An unverified prerequisite remains BLOCKED, never forced success.

Independent review found and closed one target-binding P1 before publication: local service status could differ from selected model-catalog Gateway (including global dotenv). Native --expect-url checks now bind status and the final default-view models.list call without changing URL selection/auth, with same root/build/RPC/config/PID and local-mode checks. Known-bad endpoint and supported same-endpoint native readbacks pass; no model inference or production mutation was needed. Canonical authored agentRuntime:{id:ansai-claude-native} is preserved; custom runtime/credential/endpoint remains rejected.
