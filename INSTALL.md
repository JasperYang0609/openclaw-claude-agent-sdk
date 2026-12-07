# Verified release and source installation guide

## Release boundary

This is an **experimental release candidate**, not a one-click production
activation. The prebuilt entry below installs only the adapter after its exact
patched host is already present. It never replaces a working host. The current target is exactly OpenClaw **2026.12.3**, public source
commit `c690870c055d6fa0c7b421b5e95ed207b2f79704`, plus the included patch.
A matching version string without those host capabilities is insufficient.

Do not replace a working production Gateway merely to run offline checks.
Host promotion, plugin installation, restart, login, paid model calls and
real-account acceptance remain distinct operator-authorized actions.
See `docs/VERIFICATION.md` for evidence and limits, and
`THIRD_PARTY_NOTICES.md` before any live account use.

## Prebuilt release: three deliberate stages

Local release candidate (not published): [`v0.1.4-openclaw-2026.12.3`](https://github.com/JasperYang0609/openclaw-claude-agent-sdk/releases/tag/v0.1.4-openclaw-2026.12.3).
Use it only after that exact release and its assets have been published. There
is no `latest` installer, npm publication, automatic host patch or login flow.

### A. Review the target and prepare the host (operator-owned)

- Live installation requires macOS **Apple Silicon**, Node `>=24.16.0 <25` or
  `>=26.1.0` (validated: **24.22.3**). The end-user entry needs Node, curl and
  shasum, not a compiler, pnpm or Python. Check `node --version` in this shell;
  another Node on PATH may be older than the Gateway's managed Node.
- Read [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). This release does not
  establish Anthropic approval, account eligibility or permission to offer
  third-party subscription login.
- Identify the actual installation and its service/foreground owner with the
  native `openclaw gateway status --deep --json`. Retain the previous artifacts
  and a verified, owner-supported configuration/state backup before promotion.
  Do not assume the CLI on PATH is the running Gateway.
- Stock **2026.12.3 is insufficient**. The reviewed host is source commit
  `0a0458c34d79b1c3e3edebf0b08811d4e4c6c6f2`, built from the exact upstream plus
  this repository's patch. Its complete native package is
  `openclaw-2026.12.3-ansai-claude-0a0458c.tgz` (not a root `pnpm pack`).

After downloading that host asset to the current directory, verify its fixed
SHA-256 before allowing an update:

```sh
printf '%s  %s\n' 387a91dc3162cb74cf121399f61592111721ea23cc4666235df2794730cee409 openclaw-2026.12.3-ansai-claude-0a0458c.tgz | shasum -a 256 -c -
openclaw update --tag "$PWD/openclaw-2026.12.3-ansai-claude-0a0458c.tgz" --dry-run
```

An operator who has reviewed the plan and owns this installation may run the
same native `update --tag` command **without `--dry-run`**. Preserve its prompts,
ownership, admission, backup and recovery checks. Do not use raw npm replacement,
`--yes`, manual live-file patching or stop/restart commands to evade a refusal.
Dry-run does not stage this explicit artifact or prove configured-plugin
availability. A foreground/unrecognized service may need its original operator;
this guide cannot guarantee automatic switching of every service. After an
update, read back the serving installation/health before proceeding.

### B. Verify and install the adapter (interactive)

The release supplies:

- `ansai-openclaw-claude-native-0.1.4.tgz`: prebuilt adapter, no compiler needed.
- `install.mjs`: standalone Node entry containing the exact plugin hash and
  the released host core-file fingerprints.
- `release.json`, `SHA256SUMS`, and `INSTALL-ONE-LINER.txt`.
- The separately installed complete host archive above.

Read the **checksum-pinned one-liner in that exact release's notes** (also in
`INSTALL-ONE-LINER.txt`), replace `/absolute/installed/openclaw` with the actual
installed package root, and run it in an interactive terminal. It downloads a
fixed-version `install.mjs` to private temporary storage, checks its embedded
expected SHA-256 **before executing it**, then verifies the plugin download.
Never replace it with `curl | sh`, a mutable `latest` URL, or an unreviewed hash.
GitHub assets can be replaced: the retained expected hash, not the tag spelling,
is the content pin. Hashes from the same release establish integrity, not an
independent signature or a substitute for reviewing the publisher.

For an already-downloaded, checksum-verified release, the equivalent entry is:

```sh
# First check install.mjs against the independently reviewed release-note hash.
# SHA256SUMS is also useful for checking all downloaded assets together.
shasum -a 256 -c SHA256SUMS
node install.mjs --host-root /absolute/installed/openclaw --assets-dir "$PWD" --check-only
node install.mjs --host-root /absolute/installed/openclaw --assets-dir "$PWD"
```

`--check-only` executes no host code. The entry checks OS/architecture, Node,
exact host version/build and all recorded core runtime/public-declaration bytes;
a stock, altered or independently rebuilt host fails closed. Core symlinks,
hardlinks, untrusted owners and replaceable group/world-writable ancestors are
rejected (root-owned sticky temporary ancestors are allowed). A forwarding
marker or Git checkout is rejected: select the actual installed release package
root, not a launcher frontend. Do not remove markers or change permissions just
to bypass a refusal. Canonical root aliases are resolved before verification. This
file check establishes the reviewed capability implementation is present, not
that a running Gateway uses it or that a particular account has passed live tests.
It does not inspect credentials or probe a model. Dependencies remain under the
native installer and may require network access; this is not an air-gapped bundle.

After explicit operator confirmation, the **only mutating command** is the
selected host's native equivalent of:

```sh
openclaw plugins install npm-pack:/verified/private/ansai-openclaw-claude-native-0.1.4.tgz --no-enable
```

Native source-trust, capability-consent and install-policy prompts are inherited
unchanged. No `--force`, warning acknowledgement or capability bypass is supplied.
`--no-enable` preserves authored activation policy: it **does not disable an
already-enabled plugin**, which the native installer may refresh. New installation
metadata can be recorded by OpenClaw; this wrapper does not hand-edit config or
select a model. An existing install can be refused and require a separately
reviewed native update/replacement; the wrapper does not approve that for you.

### C. Read back; activate and accept separately

Inspect `openclaw plugins inspect ansai-claude-native --runtime` and the native
install receipt. Configure/enable/login/select models only through the normal,
separately approved host workflow. The entry never performs those steps, service
restart or inference. On failure, interruption or a lost response, inspect state
**before retrying**: an accepted native mutation may still finish. The verified
archive is retained after any native handoff for readback/recovery. Delete that
reported private temporary directory only after the operation is settled.

A separately reviewed installer-only `native-prepared-1` revision supports the exact native npm-prepared representation without rebuilding either archive. See [its provenance and limitations](docs/INSTALLER_REVISION_1.md). The original fixed entry remains unchanged; do not edit its hashes or ignore its refusal.

If host fingerprints fail, stop and ask the installation owner/maintainer; do not
change manifest hashes, forge build identity or weaken the plugin runtime guards.
For a deliberately different build, use the reviewed source workflow below.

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
--output-dir <artifact-directory>`, not plain root `pnpm pack`. A complete host archive can be distributed as described above; that artifact
alone does not establish installation or live acceptance.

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
or credentials as rollback. The offline checks did not change a live installation. Release deployment
and recovery evidence must be recorded separately by its operator.
