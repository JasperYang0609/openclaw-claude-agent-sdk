# Architecture

```text
OpenClaw channel / session admission
  -> native harness selection and public host capabilities
  -> canonical context preparation + admitted host tool objects
  -> Claude Agent SDK query (native built-in tools disabled)
  -> in-process MCP bridge for exactly the admitted host tools
  -> host-owned validation / approval / invocation / settlement
  -> canonical transcript and terminal reply
```

## Ownership

- **OpenClaw owns** channel admission, model/runtime selection, canonical
  conversation history, policy and approvals, tool execution, external MCP
  ownership, cancellation scope and final user-visible delivery.
- **The adapter owns** a bounded projection into the SDK, exact admitted tool
  names, runtime/account/source compatibility checks and lifecycle cleanup.
- **Anthropic's SDK/native client owns** its vendor transport and credential
  handling under its separate terms. This repository does not contain an OAuth
  server, token extractor, proxy service or alternative payment path.

The SDK receives an empty native built-in tool set and an exact allowlist for
an in-process MCP server. The bridge is transport, not a second permission
system. Unknown tools fail closed. Native errors must not create a second
attempt after host tools may already have produced side effects.

## History and identity

Canonical host history is retained. Outgoing SDK wire projection omits private
reasoning/signatures and historical image bytes without rewriting the stored
conversation. Current images must already be admitted by the host; the plugin
does not fetch arbitrary image URLs or local paths.

Resume compatibility includes account, host source authority, model, effort,
public-summary policy, tools and canonical history. Hash projection may remove
host storage-only decoration, never content or authority distinctions.

## Entry points

- `index.ts`: provider and native harness registration.
- `provider-discovery.ts`: lightweight static catalog without SDK/auth startup.
- `provider-policy-api.ts`: route compatibility, not execution authorization.
- `src/harness.ts` and `src/host-turn.ts`: admitted attempt and host settlement.
- `src/sdk-transport.ts`: SDK request, streaming, tool bridge and cleanup.
- `src/sdk-preflight.ts`: pinned native runtime, policy and account validation.
- `src/session-binding.ts`: durable binding through host-owned keyed storage.

Inspect actual source and tests for the precise contract. This document does
not expand the supported platform or live-verification claims.
