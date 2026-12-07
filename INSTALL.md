# Complete matched-release installation

## Release boundary

Use **0.1.5** with exact OpenClaw **2026.12.3 / 35632c9775f39912bcbccb3cdc353367c4c2fa44**. The prebuilt release contains all required host fixes; supported users do not need to apply patches or debug JavaScript. A stock or differently built host with the same version number is not equivalent.

Read [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). This is a community integration using an existing native login, not an approved third-party subscription-login product. Keep the original working host/plugin and native configuration/state backup. Do not share credentials or remove organizational policy.

## Prebuilt release: three deliberate stages

Release: [v0.1.5-openclaw-2026.12.3](https://github.com/JasperYang0609/openclaw-claude-agent-sdk/releases/tag/v0.1.5-openclaw-2026.12.3). Use its complete asset set, not old installers or a mutable `latest` URL.

### A. Prepare the exact host through the native updater

Supported live platform is **macOS Apple Silicon**. The validated native installation toolchain is **Node 24.22.3 / npm 11.19.1**. Runtime compatibility with other allowed Node versions does not prove npm produces the same prepared inventory. End users need Node, npm, curl and shasum, not pnpm, Python or a compiler. An already-configured local OpenClaw and an eligible existing native Claude Pro/Max login are prerequisites.

Download `openclaw-2026.12.3-ansai-claude-35632c9.tgz` from the fixed release. In its download directory:

```sh
node --version
npm --version
printf '%s  %s\n' e50cdb08dfa45baa18a0cf9632822d283efbe346465f9b68a415e9174ad11fa4 openclaw-2026.12.3-ansai-claude-35632c9.tgz | shasum -a 256 -c -
openclaw gateway status --deep --require-rpc --json
openclaw update --tag "$PWD/openclaw-2026.12.3-ansai-claude-35632c9.tgz" --dry-run --json
```

The installation owner reviews the plan and, when ready, runs:

```sh
openclaw update --tag "$PWD/openclaw-2026.12.3-ansai-claude-35632c9.tgz"
```

Preserve all native prompts and rollback/admission checks. No `--yes`, raw npm replacement, manual installed-file edits or service-owner bypass. This can restart the Gateway. A dry run does not stage the candidate or certify final plugin availability.

After completion or interruption, **inspect before retrying**:

```sh
openclaw update status --json
openclaw gateway status --deep --require-rpc --json
```

Require the actual serving build to identify `35632c9` and native update to settle. The setup entry also checks actual service/RPC identity; file presence or a matching version alone is insufficient. If another service/profile or a remote Gateway is selected, choose the intended installation through its owner rather than changing files to pass a check.

### B. Install, activate and check the model menu

Use the exact release notes / `INSTALL-ONE-LINER.txt`: it downloads a version-bound installer, verifies its fixed SHA-256 **before executing it**, and enters interactive setup. No path guessing or source compilation is required on a recognized local serving installation. Do not replace it with `curl | sh`. Retain reviewed hashes independently; same-publisher checksums provide integrity, not an independent signature.

For an already downloaded, checksum-verified asset set:

```sh
shasum -a 256 -c SHA256SUMS
node install.mjs --setup --assets-dir "$PWD"
```

On multiple-agent installations, explicitly choose the intended existing agent:

```sh
node install.mjs --setup --agent YOUR_AGENT_ID --assets-dir "$PWD"
```

Setup retains full host/core/public-declaration and plugin hashes, including the independently reproduced native package.json/package-lock.json representation. Mixed or altered representations fail closed. It preserves custody/owner/link/writability protections and native source/capability/install-policy consent.

Setup is intentionally local: exported Gateway URL/PORT overrides, remote mode and ambiguous profiles stop before mutation. A named profile needs an explicit matching port. The selected native CLI must confirm the same endpoint using --expect-url after its own dotenv loading; the final catalog read carries that assertion in the same RPC. PATH/managed-package drift is accepted only as an initial discovery hint, followed by complete file verification and a drift-free read from that exact serving package. No environment selector is silently cleared or changed.

The setup mode explicitly confirms installation and activation. If replacing an older version, it asks separately before the one native exact-archive replacement; it never retries a failed mutation with force. Enabling can add this plugin to a plugin allowlist/remove its deny entry, as disclosed by confirmation. On the selected agent, any necessary model-menu changes keep existing entries and use the native conditional configuration writer. Default models, fallbacks, other providers, login and credits are not silently changed.

The native installer may need network access for dependencies; this is not an air-gapped dependency bundle. Do not run the setup from an agent turn whose active work would block the same plugin’s reload. Use the owner’s interactive terminal. An interrupted/accepted operation can still finish; inspect state before any retry.

The legacy inspection-only entry remains available for maintainers:

```sh
node install.mjs --host-root /absolute/installed/openclaw --assets-dir "$PWD" --check-only
```

That explicit-root check executes no host CLI and proves bytes only. The legacy install path without `--setup` retains `--no-enable`; it is not the recommended complete setup flow.

### C. Select Claude and distinguish readiness from inference

Setup requires real Gateway runtime activation and the selected agent’s actual default-view model menu through a bound native models.list RPC, not merely CLI discovery or a provider-wide catalog. It never sends an automatic model probe. After setup reports ready, select a model in your intended chat:

```text
/model ansai-claude-native/claude-sonnet-5-5 -s
```

The `-s` flag selects only this session even when your normal selection scope is agent/global. Opus 5.5 and Haiku 5.5 are also included. A normal user message is the final account-specific live check and can consume subscription quota.

If setup reports an account/login, source-policy, entitlement, network or ownership prerequisite, it has **not** certified Claude ready. Complete only the stated legitimate prerequisite and inspect before rerunning. No token should be pasted into an issue, terminal argument or this repository. See the current first-party Claude login instructions for a missing native login; the installer does not launch login or switch accounts.

Readback commands (no paid probe):

```sh
openclaw plugins inspect ansai-claude-native --runtime --json
openclaw models list --agent YOUR_AGENT_ID --json
```

Require plugin version `0.1.5`, `gatewayRuntime.state: active`, and available exact Claude refs in the unfiltered target-agent list. `inspectionScope: cli` and `models status --check` by themselves are not proof of this Claude route.

### Recovery

Keep previous immutable release assets and the native updater backup. The installer does not roll back or replay unknown accepted operations automatically. For any failure, retain the printed operation/artifact receipt and inspect native status; never weaken guards, forge build identity, change permissions or hand-edit fingerprints. Report a redacted diagnostic and exact version to the maintainer.

---

The sections below are for developers only. Normal users of the matched prebuilt release do not need them.
## 1. Plugin dependencies and offline tests

Prerequisites:

- Git, Python 3 (release/archive fixtures), Node `>=24.16.0 <25` or `>=26.1.0` (repair validation used 24.22.3).
- pnpm `11.24.0` for this plugin; the host pins pnpm `12.15.0`.
- Live native execution only: macOS Apple Silicon and the separately licensed,
  matching native SDK/client. Linux CI verifies offline fixtures only.

```sh
git clone https://github.com/JasperYang0609/openclaw-claude-agent-sdk.git
cd openclaw-claude-agent-sdk
export PLUGIN_ROOT="$(pwd)"
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
```

Use a clean shell without Anthropic/provider credential overrides. The lockfile
retains SDK `0.3.328` and direct MCP SDK `1.29.0`; do not upgrade dependencies to
silence compatibility errors. Lifecycle scripts stay disabled. The release-age
exceptions cover only the two exact requested official OpenClaw 2026.12.3
packages, not arbitrary versions or providers.

## 2. Reconstruct the exact host source

Use a disposable worktree of an existing upstream checkout, never the serving
installation. If no checkout exists, obtain upstream separately first.

```sh
cd "$PLUGIN_ROOT"
shasum -a 256 -c patches/SHA256SUMS
# UPSTREAM_ROOT is an existing https://github.com/openclaw/openclaw checkout.
git -C "$UPSTREAM_ROOT" worktree add --detach ../openclaw-claude-host \
  c690870c055d6fa0c7b421b5e95ed207b2f79704
export OPENCLAW_HOST_ROOT="$(cd "$UPSTREAM_ROOT/../openclaw-claude-host" && pwd)"
git -C "$OPENCLAW_HOST_ROOT" apply --check \
  "$PLUGIN_ROOT/patches/openclaw-2026.12.3.patch"
git -C "$OPENCLAW_HOST_ROOT" apply \
  "$PLUGIN_ROOT/patches/openclaw-2026.12.3.patch"
```

Do not force this patch onto another release or apply the retired 2026.10.5
patch. `patches/changed-files.txt` and `changed-file-hashes.json` bind the exact
45 changed paths and resulting bytes. No private Git history, local config,
credentials or maintenance overrides are included.

## 3. Build using native host tooling

```sh
cd "$OPENCLAW_HOST_ROOT"
pnpm install --frozen-lockfile
pnpm build
cd "$PLUGIN_ROOT"
OPENCLAW_HOST_ROOT="$OPENCLAW_HOST_ROOT" pnpm typecheck
OPENCLAW_HOST_ROOT="$OPENCLAW_HOST_ROOT" pnpm build
```

The native host build generates real public declarations and runtime outputs.
For a declaration-only developer check the host also provides
`node --import ./scripts/tsx.mjs scripts/write-plugin-sdk-entry-dts.ts`; that alone
is insufficient for the integration fixtures below. Do not fabricate declarations,
import private host bundles in plugin runtime code, or disable capability guards.
Plugin `dist/` is generated and not committed.

## 4. Offline host integration fixtures

```sh
OPENCLAW_CORE_SOURCE="$OPENCLAW_HOST_ROOT" pnpm test:package
OPENCLAW_CORE_SOURCE="$OPENCLAW_HOST_ROOT" pnpm test:registration
OPENCLAW_CORE_SOURCE="$OPENCLAW_HOST_ROOT" pnpm test:selection
```

These use the fully built exact host and isolated fixture state. They exercise
actual archive admission/security scanning, cold catalog/registration and the
prepared auth/model selector. They do not install a plugin, launch a Gateway,
read a live Claude account or perform inference. The native installer must still
verify dependency resolution, post-install scan and operator consent on a real
target; fixture admission is not installation approval.

## 5. Promotion remains a separate action

If promotion is approved, build a full host distribution with the host-owned
`node scripts/package-openclaw-for-docker.mjs --allow-unreleased-changelog
--output-dir <artifact-directory>`, not plain root `pnpm pack`. A complete host archive can be distributed as described above; that artifact
alone does not establish installation or live acceptance.

In the built plugin checkout, `npm pack --ignore-scripts` produces its archive.
Use the target host native installer without overriding source, capability or
dependency checks. Source-build installation is separate from the explicitly confirmed release setup flow. Neither route may bypass native consent, log in, restart a service or call a paid model automatically.

Before promotion, retain the previous host/plugin artifacts and configuration,
then verify loading, approved host-tool invocation, retained context, cancellation
and ordinary replies using the selected account/model. Bounded maintainer live evidence is in docs/VERIFICATION.md; broader UI/tool checks remain incomplete. Offline success does not establish vendor permission or every account’s entitlement.

## 6. Rollback boundary

For a disposable source checkout containing only this uncommitted patch:

```sh
git -C "$OPENCLAW_HOST_ROOT" apply --reverse --check \
  "$PLUGIN_ROOT/patches/openclaw-2026.12.3.patch"
git -C "$OPENCLAW_HOST_ROOT" apply --reverse \
  "$PLUGIN_ROOT/patches/openclaw-2026.12.3.patch"
```

Forward application, all resulting file digests and reverse restoration of the
exact upstream tree are verified in an isolated Git index. A dirty or committed
checkout needs its normal reviewed Git workflow instead; never reset unrelated
work. A future deployment must restore the prior host/plugin through its
supported installation owner. Do not erase canonical sessions, history, databases
or credentials as rollback. The offline checks did not change a live installation. Release deployment
and recovery evidence must be recorded separately by its operator.
