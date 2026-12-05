# SDK source synchronization security delta

Historical 2026-12-01 SDK-only evidence. The current host-port delta is
[SECURITY_DELTA_20261205.md](SECURITY_DELTA_20261205.md); this record does not
claim compatibility of the older host patch with the current release.

Baseline: SECURITY.md, docs/ARCHITECTURE.md and existing auth, host-context,
preflight and transport negative suites. SDK-only dependency delta preserves
host 2026.10.5 and the included pinned public host patch. No new login, scope,
model, paid-resource admission, live configuration or service mutation occurs.

A01/A02: host-only tool inventory, sealed environment, exact route/model/MCP,
account identity and machine-policy attestation remain fail-closed. Privacy
builtin remains enabled; missing/duplicate/foreign/malformed inventories reject.
A03/A08: exact SDK/native versions, lockfile integrity, measured executable SHA256
pins and self-contained root import graph are verified; public package file
policy rejects private files. Fresh frozen no-lifecycle dependency installation,
515 unit cases and 3 packaging-metadata cases passed. A05/A09: no raw customer
content, credentials or raw error logging introduced. A10: additional SDK error
variants preserve cancellation/timeout precedence and no retry policy changes.
Unaffected crypto/auth/web ASVS v5.0.0 baseline applicability is inherited.

Typecheck and source build pass against the explicit existing patched host. All
84 regenerated artifacts equal installed bytes; no artifact was blindly adopted.
No host/package/Gateway live acceptance or customer inference is claimed. Native
account/conversation/tool acceptance remains the documented separate gate.
Rollback is a normal source revert to the recorded prior default SHA, without
changing the installed plugin. No known scoped P0/P1 is identified by this delta.
