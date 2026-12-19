# OpenClaw 2026.12.15 — matched source candidate

This is a separate **maintainer build**, not a published release or an upgrade to the 0.1.5 installer. Stock 2026.12.15 lacks the canonical turn, settled-tool and subscription-provider contracts. Do not install this adapter on that host or use the 2026.12.3 updater assets with it. The runtime source and pinned SDK dependencies come from the repository root. The root build, installer and release checks still target the prior stable pair.

From a clean plugin checkout with Node 24.22.3, npm 11.19.1 and the pinned pnpm versions available, install plugin dependencies with `pnpm install --frozen-lockfile --ignore-scripts`. Set `PLUGIN` to the absolute path of this checkout, `HOST` to a new, unused path and `OUT` to a new directory path outside both trees. Set `UPSTREAM` to an existing checkout of `openclaw/openclaw`.

```sh
set -eu
D="$PLUGIN/compat/2026.12.15"
git -C "$UPSTREAM" worktree add --detach "$HOST" 5a832c27afe8ceb5d5b6b5c215d6f2199bf7d7a8
cd "$HOST"
test "$(shasum -a 256 "$D/host.patch" | cut -d ' ' -f 1)" = "$(node -p 'require(process.argv[1]).sha256' "$D/host.json")"
git apply --check "$D/host.patch"
git apply --index "$D/host.patch"
test "$(git write-tree)" = "$(node -p 'require(process.argv[1]).tree' "$D/host.json")"
git commit -m 'fix(harness): port matched agent SDK contracts to 2026.12.15'
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
node "$D/build.mjs" "$HOST" "$OUT"
node --import ./scripts/tsx.mjs "$D/check-archive.mjs" "$OUT"
```

Review the patch and lock together. Git commit IDs can differ when applying a patch; the complete source tree must match, and the host build must identify that checkout commit. A source match is not a signature or verification of the installed files. Use a fresh, trusted build. The host delta is under the original [OpenClaw MIT license](../../patches/OPENCLAW-LICENSE).

The archive check uses the host's real preinstall validator, then runs the existing registration and prepared-selection checks with synthetic state and blocked SDK requests. It does not approve an installation or verify an account. Keep original auth, policy, tool approval, backup and recovery protections. No provision for overwriting files in a running installation, switching providers, enabling usage credits, or skipping runtime checks is included. See the repository's third-party notices before any live testing.

### Installation boundary

This source candidate is **not** a single-file `plugin_activate_artifact` bundle. The adapter resolves a pinned external SDK executable relative to its installed package. OpenClaw’s [artifact rules](https://docs.openclaw.ai/plugins/feature-plugins#approve-an-agent-built-artifact) require the normal reviewed package workflow for separate runtime files. The archive is intentionally not a self-contained deployment. Do not substitute an npm version check for verification of the matched host: stock and patched hosts share a version. The runtime also checks for the host capabilities it needs before dispatch.

Use a separate, authorized maintenance window for any host replacement. First verify the source tree, build identity, package digests, dependency provenance and rollback copy. Preserve all account bindings. Validate registration and selection before exercising an authorized first turn, same-session follow-up, and one read-only tool with a recorded result. If the result is uncertain, do not replay the turn or compensate by enabling another provider.

The compatibility runner uses the host’s default `scripts/tsx.mjs` preload rather than forcing the `import` condition on CommonJS JSON dependencies. It runs the original registration cases and both catalog-readiness variants in separate temporary homes, then awaits the host’s database shutdown. All SDK I/O remains blocked in those fixtures. The legacy sync keyed store used by the adapter remains supported on this exact target but emits a deprecation warning; do not infer compatibility with later releases.
