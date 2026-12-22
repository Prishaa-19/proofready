# ProofReady database

The migrations implement the eleven tables in `docs/02-plan/data-model.md`. Amounts use whole-paise `bigint` columns. Composite foreign keys and validated reference lists enforce owner/year scope. Every table enables RLS before authenticated grants are installed; `anon` and `PUBLIC` receive no application-table privileges.

This build follows the current request for owner-scoped SELECT/INSERT/UPDATE/DELETE on all eleven tables, including findings and audit records. That overrides the planning document's proposed immutable/server-appended result/audit policies for now. The app exposes no result/audit editing UI. Narrower write policies must be decided before a trusted audit trail or engine results are shipped.

The `documents` bucket is private. Its policies require the signed-in user's UUID as the first folder and an owned workspace UUID as the second. Objects use opaque names and `application/octet-stream` for encrypted bytes; no real documents are uploaded by this build. Application upload, encryption, extraction, export and deletion workflows are separate future work.

`complete_onboarding` is a security-invoker transaction: identity comes from `auth.uid()`, not an input. It creates the profile and TY 2026–27 workspace and supports retries/regime changes without duplicate rows. `2026-27.unpublished` explicitly records that no tax ruleset has been released; it must not be evaluated as a published rules version.

## Commands

Run from the repository root. The installed CLI defaults database commands to local; **use `--remote` explicitly for the linked project**.

- `npx supabase login --output-format text` — interactive account login; never put an access token in Git.
- `npx supabase link --project-ref <project-ref>` — link the intended project.
- `npx supabase db push --remote --dry-run` — review pending migrations first.
- `npx supabase db push --remote` — apply the reviewed migrations.
- `npx supabase gen types --remote --lang typescript --schema public` — regenerate schema-only application types.
- `pnpm test` — offline unit/security-contract checks.
- `pnpm test:integration` — live two-user isolation tests using `apps/web/.env.local`.

Integration tests use the secret key only to create synthetic Auth users, generate unsent sign-in links and clean up. All tested application operations use ordinary user sessions or anonymous requests. They test all eleven tables plus Storage and attempt cleanup even after setup/assertion failures. Missing credentials skip these tests in CI; locally, missing credentials fail clearly. Never run with real sample documents. No credential values or provider error bodies are included in test diagnostics.

Keep `.temp/`, `.branches/` and every `.env.local` untracked. Local config uses explicit grants too; do not push the entire local config to the hosted project as a substitute for applying migrations.
