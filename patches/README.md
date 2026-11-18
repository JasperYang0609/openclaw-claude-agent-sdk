# OpenClaw compatibility patch

- Upstream: https://github.com/openclaw/openclaw
- Base: `1b58cb9a1b4f4353e1add63c8506db4d890962e8` (`v2026.10.5`).
- Patch: `openclaw-2026.10.5.patch` (squashed content, no private commit history).
- License: upstream MIT notice in `OPENCLAW-LICENSE`.

The patch adds canonical host-turn capabilities, exact-object tool settlement,
captured settlement after revocation, native authentication/selection/catalog
handoffs, optional configured-MCP ownership, attachment replay and bounded
terminal/context-capacity contracts. It also includes their regression tests.
The complete changed-path inventory is `changed-files.txt`.

Verify `SHA256SUMS` from the repository root and follow `../INSTALL.md`.
The patch applied cleanly to pristine public upstream without conflict resolution.
All changed TypeScript files passed a scoped native host typecheck, and the native
SDK declaration build and public type-consumer checks passed.

This is a new public-base compatibility candidate. These checks do not establish
that a complete newly packaged host, every runtime test or a live Gateway turn
has passed. Do not substitute the earlier maintainer deployment's results for
this candidate's missing live acceptance.
