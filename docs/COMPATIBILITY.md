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

## Version-bound 0.1.5 release

SDK `0.3.328` / native `2.1.328` remains pinned. The matched host has bounded maintainer-environment live acceptance, not universal platform/account certification. The host integration is based on exact
OpenClaw `2026.12.3` commit `c690870c055d6fa0c7b421b5e95ed207b2f79704`.
The 0.1.5 catalog adds exact Opus5.5/Haiku5.5 alongside Sonnet5.5. Runtime permissions, source authority and retry policy remain unchanged; retired heartbeat-tool options are not forwarded. No extra usage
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
not treated as entitlement. Maintainer current-account first-reply and continuation evidence is now available; broader host-tool/UI acceptance remains incomplete. Offline account fixtures remain synthetic.

## Catalog versus actual acceptance

The 0.1.5 registry declares `claude-sonnet-4-6`, `claude-opus-5`,
`claude-fable-5`, `claude-sonnet-5-5`, `claude-opus-5-5` and
`claude-haiku-5-5`. These are version-bound registry entries,
not a promise that every account or native client can execute each one.

The exact patched host `35632c9` passed real Sonnet4.6 first reply and same-session nonce recall. The local 0.1.5 runtime passed one real short reply each from Opus5.5, Sonnet5.5 and Haiku5.5, all native with no fallback. These bounded checks do not establish all models, accounts or features. Fable remains unaccepted and credit-constrained; no additional usage was purchased or enabled.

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

## Troubleshooting: tool-name mismatch ("Claude could not complete this turn")

Host instructions, history and channel prompts refer to tools by bare display
labels such as `exec` or `process`. The Claude SDK only accepts the exact
admitted MCP names, which carry the `mcp__openclaw_host__` prefix. The adapter
appends an "SDK tool routing" section to the system prompt listing those exact
names, but this is a prompt-level instruction, not an enforced check.

Symptom: a turn ends with "Claude could not complete this turn" right after tool
calls were attempted.

Likely cause (operator diagnosis, not reproduced offline): the model called a
bare label instead of the exact prefixed name, so the call never reached the
host tool bridge.

What to do:
- Do not blindly resend the previous command. Some actions of the failed turn
  may already have run (for example a status message or a background command).
  Check what completed first.
- Verify with a read-only action, choosing tools only from the names in the
  current turn's tool menu.
- A channel-level reminder to use the full prefixed names can help as a second
  layer. It is advisory only and does not guarantee the model will comply.
- If the problem repeats, check the system prompt actually delivered for the
  failing turn to confirm that the SDK tool routing section was present.

Known gap: the exact prompt of the original failing turn was not captured, so it
is not established whether the routing section was present in that turn. A
host-side guard that rejects bare names with the list of valid names, or maps
them automatically, would be a code change with tests and is not part of this
documentation update.

**繁體中文摘要：** 主機歷史與頻道說明使用裸標籤（如 `exec`），但 SDK 只接受帶
`mcp__openclaw_host__` 前綴的完整名稱。若回合以「Claude could not complete this
turn」中斷，先確認上一個動作是否已執行，不要直接重送；再用唯讀動作驗證，並只從當下
工具選單挑完整名稱。頻道層提醒只是輔助，不是強制檢查。根因尚未在離線測試重現。

## Complete setup versus universal compatibility
The prebuilt path ships the matched host and plugin; users do not compile or apply patches. The installer uses fixed artifact/core digests and the exact independently reproduced native npm representation. Node24.22.3/npm11.19.1 is the verified installation toolchain. Other native lock resolutions, remote/mismatched service targets, managed auth/policy environments and unsupported OS/architectures are not silently admitted. A refusal is not permission to modify guards.

Setup activation/menu changes are explicit and preserve default/fallback models. A missing native login, vendor entitlement or operator permission still requires its owner. Ready readback means active Gateway runtime plus available target-agent menu entries, not a model request or permanent account eligibility. Use a normal user-authorized message for the final live check.
