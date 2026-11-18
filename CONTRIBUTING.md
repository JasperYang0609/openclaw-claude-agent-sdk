# Contributing

Please keep contributions small and reproducible. Read `README.md`,
`INSTALL.md` and `docs/COMPATIBILITY.md` before changing runtime behavior.

1. Create a branch from `main`.
2. Add an offline regression before changing behavior. Tests must not call a
   model, read real credentials or touch a running Gateway.
3. Run the documented test/build commands for the matching patched host.
4. State exactly what was tested, what was not tested, and any required host
   patch. Never label a mocked SDK result as live end-to-end acceptance.
5. Submit a pull request with the regression, rationale and compatibility impact.

Keep host permissions, approvals, canonical transcripts and tool ownership with
OpenClaw. Do not create a second permission or external-MCP control plane inside
the adapter. Preserve exact account/source identity and cancellation behavior.

Do not submit private deployment logs, account data or machine-specific paths.
Use clearly synthetic fixtures. Contributions are licensed under this project's
MIT license; third-party notices and dependency licenses remain applicable.
