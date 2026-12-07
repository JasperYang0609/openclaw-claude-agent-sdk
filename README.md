# OpenClaw × Claude Agent SDK

[繁體中文](README.zh-TW.md) · [Installation](INSTALL.md) ·
[Compatibility](docs/COMPATIBILITY.md) · [Architecture](docs/ARCHITECTURE.md)

An **experimental, source-first native harness** connecting a patched OpenClaw
host to the official Claude Agent SDK. OpenClaw keeps ownership of sessions,
canonical history, tools, permissions, approval and final delivery.

**Not a drop-in plugin for stock OpenClaw. Not an official Anthropic or OpenClaw
project. Not a claim that all features have passed live acceptance.**

> **Authentication / terms:** this implementation uses an existing native
> subscription login and is not an approved third-party subscription-login
> product. Anthropic restricts offering claude.ai login/rate limits in third-party
> products without approval. Read [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
> before live use. No credentials, account sharing, extra-credit purchase or
> vendor binaries are supplied by this repository.

## What is included

- Native provider/catalog and harness registration (`ansai-claude-native`).
- A host-only in-process MCP tool bridge; native built-in tools are disabled.
- Canonical history projection and account/source/policy-bound resume checks.
- Thinking-effort mapping separate from public reasoning-summary presentation.
- Bounded current-image projection, error handling and cancellation/cleanup.
- A version-specific OpenClaw compatibility patch, deterministic unit tests and
  explicit host integration fixtures.

## Source 0.1.5 catalog update

The source catalog adds exact Opus 5.5 and Haiku 5.5 alongside the existing
Sonnet 5.5 entry, retaining legacy IDs. No SDK/runtime dependency or security
boundary changed. Latest Fable is deliberately not added because catalog
presence does not establish included usage or billing consent.

The fixed **0.1.4** release assets and their installer remain historical,
immutable artifacts. They do not install 0.1.5. For an operator-authorized local
0.1.5 artifact, follow the documented source build and native installation path;
do not rewrite the old installer pins or run its version-bound release builder.
This source change does not constitute a public release or universal live acceptance.

## Easier installation: pinned release entry

The unpublished local **0.1.4** candidate adapter and checksum-pinned one-line entry are prepared for
[`v0.1.4-openclaw-2026.12.3`](https://github.com/JasperYang0609/openclaw-claude-agent-sdk/releases/tag/v0.1.4-openclaw-2026.12.3).
After publication, use the release notes/`INSTALL-ONE-LINER.txt`, not a `latest` script.
The entry verifies downloads, platform and the exact patched host, then delegates
to OpenClaw's interactive native plugin installer with `--no-enable`.

**It will stop on stock OpenClaw.** Host installation remains an operator/native
updater step; there is no automatic host replacement, model/config editing,
login or restart. Existing enabled plugin policy is preserved, not disabled.
Follow the [three-stage installation guide](INSTALL.md#prebuilt-release-three-deliberate-stages)
and keep all native trust/capability prompts. Prebuilt does not mean fully live-accepted.

## Start with offline tests

Use Node `>=24.16.0 <25` or `>=26.1.0`, pnpm `11.24.0`, and Python 3 for release/archive fixtures.

```sh
git clone https://github.com/JasperYang0609/openclaw-claude-agent-sdk.git
cd openclaw-claude-agent-sdk
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
```

These tests use synthetic fixtures. They do not log in, launch a Gateway, call a
model or activate paid usage. Run them in a clean development environment, with
no Anthropic/provider credential overrides exported.

The npm-distributed OpenClaw development dependency supports ordinary test
imports; it does **not** contain the added host capabilities needed to build or
run this adapter. Follow [INSTALL.md](INSTALL.md) for the patched host workflow.

## Supported boundary

- Host: patched OpenClaw **2026.12.3**, with the included public host contract.
- Live platform: **macOS Apple Silicon only**.
- SDK: **0.3.328**; bundled native runtime: **2.1.328**, hash-pinned.
- Live auth: an eligible, already-authenticated native account; no API-key mode
  is implemented by this adapter.
- No npm publication, auto-install, service restart or automatic model call is
  performed by cloning or testing this repository.

The OpenClaw 2026.12.3 compatibility repair retains the SDK 0.3.328/native
2.1.328 privacy and runtime guards. This is an offline candidate; live account,
conversation and tool acceptance is still pending. Earlier live evidence does
not transfer automatically. See [verification evidence](docs/VERIFICATION.md).

Model catalog entries are not guarantees of account entitlement. Fable remains
unaccepted/credit-constrained; long-context, restart, full UI approval/cancel,
raw-image transport and every reasoning presentation mode are not fully
live-validated. See the complete [limitations](docs/COMPATIBILITY.md).

## Development

```sh
# After preparing the matching patched host, not the stock npm dependency:
OPENCLAW_HOST_ROOT=/absolute/path/to/patched-openclaw pnpm typecheck
OPENCLAW_HOST_ROOT=/absolute/path/to/patched-openclaw pnpm build
```

[CONTRIBUTING.md](CONTRIBUTING.md) describes the offline-first workflow.
[SECURITY.md](SECURITY.md) explains safe reporting. CI runs the portable offline
suite; it is not a live account, Gateway or production-readiness certification.

## License

Original project code: [MIT](LICENSE). OpenClaw patches preserve the upstream
MIT notice. Anthropic's SDK/native client and other dependencies retain their
separate licenses and terms; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
