# Source, build and installation guide

## Release boundary

This is an **experimental source distribution**, not a one-click production
installer. The portable plugin tests and build against real patched-host public
declarations have been exercised. The new public-base patch has passed clean
application and scoped host type/declaration checks, **not a full host runtime
suite, fresh full-host package installation or live Gateway acceptance**.

Do not replace a working production Gateway merely to try this repository.
The SDK `0.3.328` candidate has not been deployed or live-accepted; the original
public-export host reconstruction evidence below is historical. See
`docs/VERIFICATION.md` for the separate SDK-only offline checks.
Use a disposable checkout and test profile. Read the authentication restrictions
in `THIRD_PARTY_NOTICES.md` before any live account use.

## 1. Plugin dependencies and offline tests

Prerequisites:

- Git, Node `>=24.16.0 <25` or `>=26.1.0`.
- pnpm `11.24.0` for this plugin; the host separately pins pnpm `12.9.0`.
- For live native execution only: macOS Apple Silicon and the separately
  licensed, matching native SDK/client. Linux CI verifies offline fixtures only.

```sh
git clone https://github.com/JasperYang0609/openclaw-claude-agent-sdk.git
cd openclaw-claude-agent-sdk
export PLUGIN_ROOT="$(pwd)"
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
```

Use a clean shell without Anthropic/provider credential overrides. The fixed
lockfile keeps SDK `0.3.328` and direct MCP SDK `1.29.0`; do not run an upgrade
command to silence a compatibility failure. Dependency install scripts are
intentionally disabled in this plugin workflow.

## 2. Reconstruct the matching host source

Run from the plugin checkout. Choose a new sibling directory, not your installed
OpenClaw or an existing working checkout:

```sh
shasum -a 256 -c patches/SHA256SUMS
git clone --filter=blob:none --no-checkout   https://github.com/openclaw/openclaw.git ../openclaw-claude-host
git -C ../openclaw-claude-host checkout --detach   1b58cb9a1b4f4353e1add63c8506db4d890962e8
export OPENCLAW_HOST_ROOT="$(cd ../openclaw-claude-host && pwd)"
git -C "$OPENCLAW_HOST_ROOT" apply --check   "$PLUGIN_ROOT/patches/openclaw-2026.10.5.patch"
git -C "$OPENCLAW_HOST_ROOT" apply   "$PLUGIN_ROOT/patches/openclaw-2026.10.5.patch"
```

The patch is tied to that exact public upstream commit. Do not force it onto
another release. `patches/changed-files.txt` inventories the changes. No private
Git history, maintenance overrides or unrelated raw-provider modifications are
part of this patch.

## 3. Build against real host public declarations

Follow the pinned host checkout's dependency setup using **pnpm 12.9.0**, then
use its native declaration generator. A representative developer setup is:

```sh
cd "$OPENCLAW_HOST_ROOT"
pnpm install --frozen-lockfile
node --import ./scripts/tsx.mjs scripts/write-plugin-sdk-entry-dts.ts
cd "$PLUGIN_ROOT"
OPENCLAW_HOST_ROOT="$OPENCLAW_HOST_ROOT" pnpm typecheck
OPENCLAW_HOST_ROOT="$OPENCLAW_HOST_ROOT" pnpm build
```

The scoped host check/declaration generator and the two plugin commands above
were actually run for this export. Host dependencies for that verification were
isolated copies of an existing frozen installation; a **fresh full host dependency
installation was not re-executed**. Plugin dependencies were freshly materialized
from the corrected lockfile. These are different reproducibility claims.

The plugin checker requires an explicit host root and the exact host version;
the compiler then checks the actual patched public declarations. A stock npm
`openclaw@2026.10.5` is not enough. Never fabricate declarations or disable the
capability guards. Plugin `dist/` contains the compiled result; it is not committed.

## 4. Optional host integration fixtures

The source includes deeper offline regression entrypoints:

```sh
OPENCLAW_CORE_SOURCE="$OPENCLAW_HOST_ROOT" pnpm test:package
OPENCLAW_CORE_SOURCE="$OPENCLAW_HOST_ROOT" pnpm test:registration
OPENCLAW_CORE_SOURCE="$OPENCLAW_HOST_ROOT" pnpm test:selection
```

They need the **fully built** matching host, including its real runtime outputs
and dependencies, not only declaration files. Use a disposable HOME/state and no
provider credentials. They are not part of the portable CI suite and are not
claimed as newly passed for the public-base export. `test:package` validates
native archive admission; it is not an actual install or Gateway launch.

## 5. Production installation is a separate acceptance step

A full host distribution must be built with the host's own packaging owner,
`node scripts/package-openclaw-for-docker.mjs --allow-unreleased-changelog
--output-dir <artifact-directory>`, not a plain root `pnpm pack`. That owner
prepares the self-contained workspace dependency closure. This export has not
validated the full new-host archive/install/live sequence.

After a matching host has separately passed its checks, `npm pack --ignore-scripts`
in the built plugin checkout creates the plugin archive. The target host's native
plugin installer must still validate its source, compatibility, capability consent
and dependencies. Do not bypass those checks or automatically enable the plugin,
change models, restart a service, log in, or call a paid model from a setup script.

Before promotion, require real tests for loading, approved tool invocation,
retained context, cancellation, ordinary replies, and the user's selected
model/account. Preserve existing configuration/history and a verified rollback
point. Uninstall/disable through the host's supported native commands; never
remove canonical session databases or credentials as cleanup.
