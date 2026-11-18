# Security

This is an experimental adapter, not a security boundary replacing OpenClaw or
Anthropic policy. It deliberately rejects unsupported authentication, policy,
runtime, source-identity and permission states instead of guessing.

## Reporting a vulnerability

Use this repository's **Security → Report a vulnerability** feature when it is
available. Do not put credentials, conversation contents, account identifiers,
customer data or exploitable secrets in a public issue. If private reporting is
unavailable, open a minimal issue requesting a private reporting channel without
including the vulnerability details.

## Operational boundaries

- Never upload `.env`, OAuth tokens, cookies, native credential stores, session
  databases, conversation transcripts or production configuration.
- The SDK/native executable is installed from its original package source; it is
  not vendored or relicensed by this repository.
- No background model calls, account changes, paid-credit activation, Gateway
  restarts or production writes belong in the offline test suite.
- Do not bypass the pinned SDK/native hashes, host capability checks, managed
  policy rejection, exact tool admission or cleanup/cancellation guards to make
  an unsupported configuration work.
- Review the [compatibility and limitations](docs/COMPATIBILITY.md) before using
  the adapter. A passing unit suite is not a production security certification.
