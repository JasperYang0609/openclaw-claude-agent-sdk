# Third-party notices and authentication terms

The MIT license in `LICENSE` covers this repository's original adapter code and
documentation. It does not relicense dependencies, vendor binaries, trademarks
or hosted services. Dependency packages retain their own license files.

## OpenClaw

OpenClaw is MIT-licensed, copyright 2026 OpenClaw Foundation. The host patch is a
derivative of OpenClaw; its license notice is retained in
`patches/OPENCLAW-LICENSE`. Rebuilding the host does not remove its own
`THIRD_PARTY_NOTICES.md` or dependency notices.

Upstream: https://github.com/openclaw/openclaw

## Claude Agent SDK and native runtime

`@anthropic-ai/claude-agent-sdk@0.3.328` and its bundled native executable are
**not covered by this project's MIT license**. Their package license states:

> © Anthropic PBC. All rights reserved. Use is subject to the Legal Agreements
> outlined here: https://code.claude.com/docs/en/legal-and-compliance.

They are referenced as official dependencies, not vendored in this repository.
No OAuth tokens, credential stores or modified vendor binaries are distributed.
The prebuilt adapter tarball also excludes these vendor packages; its declared
SDK dependencies are resolved by the native OpenClaw installer from their own
package sources. The separate complete OpenClaw host archive retains upstream
and dependency notices under its native packaging rules. Publishing either
artifact does not broaden the vendor permissions described below.

**Publishing this source is not a claim of Anthropic approval.** Anthropic's
Agent SDK documentation says third-party developers may not offer claude.ai
login or rate limits for their products without prior approval. Its legal page
separately discusses an end user's own login to the unmodified Claude Code
binary. Those distinctions are not interchangeable. This adapter's technical
ability to use native subscription login does not establish permission to offer
it as a product, route customer usage or resell access.

Check the current terms for your specific use case before any live use. For
customer-facing products, follow Anthropic's documented API-key/cloud-provider
routes or obtain explicit approval; this subscription-only experimental adapter
is not a substitute for that approval.

- https://code.claude.com/docs/en/agent-sdk/overview
- https://code.claude.com/docs/en/legal-and-compliance
- https://www.anthropic.com/legal/commercial-terms

## Other direct dependencies and development tools

- `@modelcontextprotocol/sdk`: MIT.
- OpenClaw, Vitest and `@types/node`: MIT.
- TypeScript: Apache-2.0.

See each installed package's license and the lockfile for the full transitive
set. The entries above are not a claim that every transitive dependency is MIT.
