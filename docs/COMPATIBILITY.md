# Compatibility and verification limits

## Experimental, version-bound integration

This repository is not a drop-in plugin for arbitrary OpenClaw versions. The
adapter needs custom public host capabilities in a patched **OpenClaw
2026.12.3**. A matching version string alone is insufficient. Follow `INSTALL.md`
and do not bypass a failed capability check.

- **Live runtime platform:** macOS on Apple Silicon (`darwin-arm64`) only. The
  executable resolver and preflight explicitly select that platform. Linux,
  Windows and Intel macOS live execution are unsupported by this release.
- **Claude Agent SDK:** exactly `0.3.328`.
- **Bundled native runtime:** exactly `2.1.328`, with the code-owned SHA-256 pins
  in `src/sdk-preflight.ts`. This project does not ship the native executable.
- **Authentication:** existing native Claude Pro/Max subscription login. The
  complete native preflight rejects API keys, token/provider environment
  overrides, account mismatch and unsupported managed/remote policy sources.
  A lower-level unit helper accepting a token-shaped fixture does not mean that
  route is enabled by the live preflight.
- **Policy:** do not remove organization policy files to make this adapter run.
  A managed environment is unsupported; use an approved integration instead.
- **Entitlement:** catalog presence does not establish account access. Account
  limits, required credits and vendor terms still apply. Nothing here enables
  extra usage or purchases credits.

## Version-bound compatibility candidate

SDK `0.3.328` / native `2.1.328` is an offline-verified adapter candidate, not
a deployed or live-accepted upgrade. The host integration is rebased onto exact
OpenClaw `2026.12.3` commit `c690870c055d6fa0c7b421b5e95ed207b2f79704`.
The model catalog/defaults, permissions, source authority and retry policy remain
unchanged; retired heartbeat-tool options are no longer forwarded. No extra usage
credits are enabled. This does not change a running Gateway automatically.

The root `sdk.mjs` is a self-contained bundle: its parsed import graph and an
intercepted real SDK startup load no local chunks. The separate `/core` export
has split chunks but is not used here. The root executable bytes and matching
native binary remain SHA-256 pinned; importing another entrypoint requires a new
graph audit and pins for all code it executes.

`CLAUDE_CODE_SDK_READS_SESSION_STATE=1` is adapter-owned, never a caller override.
The same sealed environment fixes `CLAUDE_CODE_DISABLE_ADVISOR_TOOL=1` and
`ENABLE_TOOL_SEARCH=false`; caller `CLAUDE_*` overrides still reject and spawn
requires exact environment equality.

Preflight and transport share code-owned flag settings that explicitly disable
`cc-plugin-agents-md@builtin`, `cc-plugin-telemetry@builtin`, and
`cc-plugin-plugin-authoring@builtin`, while keeping `cc-plugin-privacy@builtin`
enabled. Privacy adds native denials, including for MCP tools; it is not disabled
or treated as inert metadata. This does not claim all native telemetry is off.
The former empty-plugin init check is deliberately replaced by exact singleton
admission of `{name:"cc-plugin-privacy",path:"builtin",source:"cc-plugin-privacy@builtin"}`.
Missing, empty, duplicate, extra, malformed or any other builtin inventory rejects.
This is not a generic builtin allowlist; exact SDK/native pins and all other
route, tool, MCP, skill, account and policy guards remain prerequisites.

Preflight requires `machinePolicy.didNotLoad === false` as well as empty settings
and the existing independent managed-policy-source checks. Missing or failed
policy attestation fails closed; `false` alone does not prove policy absence.

Native canonical Pro/Max and SDK account equality remain mandatory. The newer
native client can return a plan display name; an unproven alias is still rejected,
not treated as entitlement. Real current-account, conversation and host-tool
acceptance remain pending. Offline account observations are synthetic.

## Catalog versus actual acceptance

The 0.1.5 registry declares `claude-sonnet-4-6`, `claude-opus-5`,
`claude-fable-5`, `claude-sonnet-5-5`, `claude-opus-5-5` and
`claude-haiku-5-5`. These are version-bound registry entries,
not a promise that every account or native client can execute each one.

Sonnet and Opus have historical maintainer-environment execution evidence with
SDK `0.3.198` / native `2.1.198`, not fresh acceptance of this candidate. Fable has **not**
passed acceptance: the observed account required additional usage credits and
further attempts were stopped. Sonnet 5.5 is not claimed as accepted on this
previously pinned native client; the upgrade does not establish acceptance.
Do not infer live availability from catalog tests.

For Sonnet 4.6 the profile exposes `off`, `minimal` (a low compatibility alias),
`low`, `medium`, `high`, `max`, and `adaptive`. Other declared models expose
`low`, `medium`, `high`, `xhigh`, and `max`, with `high` as the default and no
`off` option. Effort mapping and public reasoning-summary presentation are
separate contracts.

## What the evidence means

The offline suite covers runtime guards, host-only tool transport, canonical
history projection, image/effort mapping, error handling and cancellation
fixtures. A mocked SDK result is not a live vendor call or a fresh UI signoff.

The previous maintainer deployment also completed ordinary retained-context tool turns
without a follow-up message to wake the previous turn. This is bounded evidence,
not a universal latency benchmark, an always-warm resume guarantee, or proof
that the public export works in every environment.

Still awaiting complete live acceptance:

- typing/status visibility and every thinking/public-summary presentation mode;
- manual approval, denial and cancellation across actual user interfaces;
- raw current-image-byte transport (host image-to-text extraction is a separate
  path and must not be mistaken for proof of native vision);
- long-context behavior, process-restart recovery and cross-process continuity;
- all quota/error branches under real vendor responses;
- platform/runtime combinations beyond the exact pinned environment.

Historical images are not silently rehydrated by the adapter. Account, source,
policy and canonical-history mismatch can correctly force a cold request or a
rejection. Retaining an SDK session ID alone never grants resume authority.

The local optional reply-footer customization is not a required part of this
plugin. The adapter reports context capacity through the host contract; a host's
own UI formatter remains responsible for displaying it accurately.


### 0.1.5 latest-model catalog delta

Only Opus 5.5 and Haiku 5.5 are added; Sonnet 5.5 was already registered.
Existing exact IDs remain for retained-session compatibility. No native aliases
are admitted, and Fable 5.1/5.2 remain unsupported. Runtime/SDK pins,
authentication, transport, tool, account and source-authority guards are unchanged.

The official per-model specifications report a 1M-token context, 128K-token
normal output limit, and text/image input for all three 5.5 models. This is
metadata, not proof of an account's remaining quota or successful execution.
Fable can incur usage-credit charges without an interactive confirmation in
Agent SDK/non-interactive calls; adding it requires a separate cost decision.

Sources (checked 2026-12-07):
- https://platform.claude.com/docs/en/models/opus-5-5/overview.md
- https://platform.claude.com/docs/en/models/sonnet-5-5/overview.md
- https://platform.claude.com/docs/en/models/haiku-5-5/overview.md
- https://code.claude.com/docs/en/model-config.md
- https://support.claude.com/en/articles/12429409-manage-usage-credits-for-paid-claude-plans
