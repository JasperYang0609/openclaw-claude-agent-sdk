# Source, build and installation guide

## Release boundary

This is an **experimental source distribution**, not a one-click production
installer. The current target is exactly OpenClaw **2026.12.3**, public source
commit `c690870c055d6fa0c7b421b5e95ed207b2f79704`, plus the included patch.
A matching version string without those host capabilities is insufficient.

Do not replace a working production Gateway to run these checks. All current
repair work uses isolated source/builds; installation, restart, login, paid model
calls and real-account acceptance are separate operator-authorized actions.
See `docs/VERIFICATION.md` for evidence and limits, and
`THIRD_PARTY_NOTICES.md` before any live account use.

## 1. Plugin dependencies and offline tests

Prerequisites:

- Git, Node `>=24.16.0 <25` or `>=26.1.0` (repair validation used 24.22.3).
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
30 changed paths and resulting bytes. No private Git history, local config,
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
--output-dir <artifact-directory>`, not plain root `pnpm pack`. This task does not
claim the full distribution/install/live sequence.

In the built plugin checkout, `npm pack --ignore-scripts` produces its archive.
Use the target host native installer without overriding source, capability or
dependency checks. Setup scripts must not enable plugins, change models, log in,
restart a service or call a paid model automatically.

Before promotion, retain the previous host/plugin artifacts and configuration,
then verify loading, approved host-tool invocation, retained context, cancellation
and ordinary replies using the selected account/model. These real-account and
UI checks remain pending; offline success does not establish vendor permission
or model entitlement.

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
or credentials as rollback. No live rollback was necessary because no live
installation changed.
