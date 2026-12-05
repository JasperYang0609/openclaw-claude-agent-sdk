# Build the 0.1.1 release candidate (maintainers)

This is one bounded packaging command, not a deployment service. It never pushes,
publishes, installs a host/plugin, logs in, edits Gateway config or restarts anything.
Read [INSTALL.md](../INSTALL.md) and [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

## Inputs and checks

- Reviewed, clean Git checkout; package and plugin manifest version **0.1.1**.
- Node **24.22.3**, pnpm **11.24.0**, Python 3 and existing locked dependencies.
- The genuinely built patched host and its complete native-produced package.
- Host source commit: `29cd8209971f4400a7d7548b9a461e2563b2b75c`.
- Host archive: `openclaw-2026.12.3-ansai-claude-29cd820.tgz`.
- Host SHA-256: `2310bac06a6c3a82c52cea444dbb5c9cf88404416c01b82b40872251b350b38f`.
- Parent/operator owns host-package licensing, native package validation,
  promotion, GitHub push/release, CI and live acceptance. Packaging is not consent.

Run the changed-scope offline checks, commit the reviewed source, then build:

```sh
pnpm test:release
node scripts/build-release.mjs \
  --host-archive /absolute/artifacts/openclaw-2026.12.3-ansai-claude-29cd820.tgz \
  --host-root /absolute/built/patched-openclaw \
  --out /absolute/artifacts/new-release-directory
```

The output directory must not already exist and should be outside the checkout.
The builder makes a private snapshot and verifies its fixed hash **before parsing
it**; Python hashes and parses the same captured bytes. The same verified snapshot
is published, so swapping the input pathname cannot substitute its inventory.
Python tarfile reads bounded regular core entries without extracting/executing them. It checks
exact host/build identity and that all seven required canonical-turn/configured-MCP
surface names exist in both runtime and real declarations. Those presence checks
are not semantic certification: the pinned host's integration evidence is in
[VERIFICATION.md](VERIFICATION.md). The builder checks the supplied compiler
declarations against the package, compiles to a new private staging directory,
then runs `npm pack --ignore-scripts` there and enforces the archive policy.
Existing source-checkout `dist` is never copied, moved or deleted; ignored/stale
private files cannot enter a release through old compiler output.
The dependency lock and pinned SDK/native guards are unchanged.

## Outputs and publication gate

Publish all six assets under **v0.1.1-openclaw-2026.12.3** only after validating the
exact final commit/CI and native package admission:

- `ansai-openclaw-claude-native-0.1.1.tgz`
- `openclaw-2026.12.3-ansai-claude-29cd820.tgz`
- `install.mjs`
- `release.json`
- `INSTALL-ONE-LINER.txt`
- `SHA256SUMS`

`release.json` records the plugin source commit, immutable content hashes, exact
host source/patch pins and relocatable core-file inventory. The installer embeds
that inventory and the plugin digest; it does not trust a downloaded replacement
manifest. The inventory covers packed root JS/JSON and all `dist/` files. It does
not fingerprint installed third-party dependencies or determine which process
is serving; the native installer, runtime guards and operator keep that authority.
A separately rebuilt host can legitimately differ and is deliberately rejected
by this convenience entry instead of weakening its pin.

Copy the generated one-liner **verbatim** into the release notes, alongside its
installer SHA-256, exact source commit and the staged installation/remaining-live-
acceptance warnings. Do not publish an unchecked placeholder or substitute
`latest`. The one-liner is tied to installer bytes, so do not edit an asset after
checksum generation. Retain reviewed hashes independently; SHA256SUMS downloaded
from the same publisher is not a signature. No npm publication is authorized.

If the builder fails, the output may be partial: do not publish it. Correct the
source/input, commit, and use a new output directory. SHA256SUMS is written only
after final source/host/installer checks. A complete build still needs the native
archive-admission regression and an operator's publication decision.

## Failure and recovery

The installer has no host-update/replacement mode, no unattended consent flags
and no automatic retry. A mismatched host stops before plugin handoff. The native
plugin command retains prompts and uses `--no-enable`, which preserves existing
activation rather than disabling it. Keep the returned archive after native
handoff until state readback is settled; an interrupted/lost result is not proof
that nothing happened. Restore a deployed version only through its installation
owner and documented native recovery, retaining canonical sessions and credentials.
