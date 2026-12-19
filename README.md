# OpenClaw × Claude Agent SDK

> **OpenClaw 2026.12.15:** see the [matched source candidate](compat/2026.12.15/README.md). It requires a patched host. The 0.1.5 release and installer below are for 2026.12.3 only.

[繁體中文](README.zh-TW.md) · [Install](INSTALL.md) · [Compatibility](docs/COMPATIBILITY.md) · [Verification](docs/VERIFICATION.md)

A community native harness connecting **patched OpenClaw 2026.12.3** to the official Claude Agent SDK. OpenClaw owns canonical history, tools, permissions, approvals and final delivery.

**Not an official Anthropic/OpenClaw product or a drop-in plugin for arbitrary OpenClaw releases.**

## Install the matched 0.1.5 release

Use [v0.1.5-openclaw-2026.12.3](https://github.com/JasperYang0609/openclaw-claude-agent-sdk/releases/tag/v0.1.5-openclaw-2026.12.3): the complete prebuilt host, plugin and checksum-pinned installer belong together. No source patches, compiler or manual JavaScript edits are needed for the supported path. Do not mix the historical 0.1.2/0.1.4 installer or host with this release.

- **Supported live platform:** macOS Apple Silicon. Linux, Windows and Intel Mac are not supported live targets.
- **Host:** exact patched `2026.12.3` / `35632c9775f39912bcbccb3cdc353367c4c2fa44`. Stock 2026.12.3 and unreviewed newer versions are not equivalent.
- **Validated install toolchain:** Node `24.22.3`, npm `11.19.1`. The SDK runtime admits a broader Node range, but that is not a promise of identical native package preparation on every npm release.
- **SDK/native:** `0.3.328` / `2.1.328`, pinned; an eligible existing native Claude Pro/Max login is required. No API-key mode or bundled credentials.

Follow the [complete installation path](INSTALL.md#prebuilt-release-three-deliberate-stages):

- Review and promote the fixed host archive through the native OpenClaw updater. Keep its ownership, backup, admission and restart confirmations.
- Run the release’s checksum-pinned **setup** entry in a terminal. It verifies the actual serving host, confirms installation/activation and any exact-version replacement, preserves native consent, and checks the target agent’s model menu.
- Select the Claude model in your chat. Default models and fallback settings are not silently changed. A missing login, account access or native-policy refusal is a prerequisite to resolve, never a reason to patch code or bypass a guard.

The installer does not replace the host, log in, purchase credits or call a model automatically. Host promotion and user login remain explicit steps. Use the exact release’s `INSTALL-ONE-LINER.txt`; never `curl | sh` or a mutable `latest` script.

## What is verified

The maintained environment has real no-fallback Sonnet 4.6 first-reply/continuation evidence and real short replies from **Opus 5.5, Sonnet 5.5 and Haiku 5.5** on the matched host. The 0.1.5 catalog retains legacy IDs; Fable 5.2 is deliberately not added or tested. Catalog metadata is not account entitlement.

Release/install tests, actual artifact checks and known limits are recorded in [VERIFICATION.md](docs/VERIFICATION.md). These do not certify every machine, approval/cancel UI, image path, long-context conversation or future vendor change.

## Authentication and terms

This uses an existing native subscription login and is **not an approved third-party subscription-login product**. Anthropic restricts offering claude.ai login/rate limits in third-party products without approval. Read [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) before live use. No accounts, tokens, extra-credit purchase or commercial-integration approval are supplied.

## Development

For source development only, use Node 24.22.3, pnpm 11.24.0 and Python 3:

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
# Use the matching patched host, not the stock npm dev dependency:
OPENCLAW_HOST_ROOT=/absolute/patched-openclaw pnpm typecheck
```

Offline fixtures do not log in or call a model. [INSTALL.md](INSTALL.md) documents the source build; [CONTRIBUTING.md](CONTRIBUTING.md) and [RELEASING.md](docs/RELEASING.md) describe maintenance. No npm publication or runtime activation occurs by cloning/testing.

## License

Original code: [MIT](LICENSE). OpenClaw patches retain upstream MIT notices. SDK/native client and dependencies retain their own licenses and terms.
