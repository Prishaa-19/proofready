# Rules package agent instructions

Follow the [root instructions](../../AGENTS.md) and these stricter requirements for `packages/rules`:

- No network calls in this package or its tests; rule evaluation must work offline.
- No database access or database clients in this package or its tests.
- Every rule change needs a matching table-test change covering the changed behaviour.
- Every rule must cite the applicable section of the Income-tax Act, 2025 or rule of the Income-tax Rules, 2026, with an official source link. Old-Act aliases cannot replace the new-law citation.
