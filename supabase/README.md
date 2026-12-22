# ProofReady database

The migrations implement the eleven tables in `docs/02-plan/data-model.md`. Amounts use whole-paise `bigint` columns. Composite foreign keys and validated reference lists enforce owner/year scope. Every table enables RLS before authenticated grants are installed; `anon` and `PUBLIC` receive no application-table privileges. A restrictive profile policy also denies anonymous Auth guests, which otherwise share the `authenticated` role; workspace and Storage policies depend on that visible profile.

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
- `pnpm build` — compile the application before its HTTP integration test.
- `pnpm test:integration` — live two-user isolation tests using `apps/web/.env.local`.

Integration tests use the secret key only to create synthetic Auth users, generate unsent sign-in links and clean up. All tested application operations use ordinary user sessions or anonymous requests. They test all eleven tables plus Storage and attempt cleanup even after setup/assertion failures. The HTTP test starts its own compiled Next.js process on an ephemeral loopback port, bootstraps a real synthetic session, submits the rendered onboarding/sign-out forms and stops only that process. It does not send email. Missing credentials skip these tests in CI; locally, missing credentials fail clearly. CI never reads `.env.local`. Never run with real sample documents. No credential values or provider error bodies are included in test diagnostics.

Keep `.temp/`, `.branches/` and every `.env.local` untracked. Local config uses explicit grants too; do not push the entire local config to the hosted project as a substitute for applying migrations.

## Magic-link setup and verification

1. Set `NEXT_PUBLIC_SUPABASE_URL` to the project API origin and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to its publishable key in `apps/web/.env.local`. Do not put the secret key in either public variable. The app uses request-scoped, server-only clients and the user's verified session, never the elevated secret key.
2. Set `NEXT_PUBLIC_APP_URL` to the exact trusted app origin. Development falls back to `http://localhost:3000`; production requires an explicit value. Server configuration is read at request time, not frozen into a build. Do not derive redirects from request headers or accept a `next` URL.
3. In the hosted Supabase dashboard, enable Email sign-in. Set Auth → URL Configuration → Site URL to the app origin and add its exact `/auth/callback` URL to the redirect allowlist (including `http://localhost:3000/auth/callback` for local development). Keep anonymous sign-in off. Local `supabase/config.jsonc` does not update these hosted settings.
4. Keep the default magic-link `ConfirmationURL` email template for the PKCE flow. Open the email in the same browser that requested it: the HttpOnly verifier cookie binds the exchange to that browser. A raw `token_hash` callback fallback is intentionally unsupported. Expired/used links offer a retry without exposing provider error text.
5. Run `pnpm dev`, open `/login`, request a link to your own email, sign in, choose the year/regime, refresh the workspace, then sign out and try `/app/start` again. For production email delivery, configure and verify custom SMTP and provider rate limits. Real email delivery/PKCE navigation needs this manual smoke test; synthetic tests do not prove inbox delivery.

The proxy refreshes session cookies and prevents caching; the server data layer re-verifies the user before private reads and actions. Session cookies are HttpOnly, SameSite=Lax and Secure in production. Built-in request/Server Action development logging is disabled to avoid recording email addresses, PKCE codes or action inputs. Configure deployment/proxy monitoring to redact callback query strings and never log request bodies, cookies, authorization headers or keys.

This slice implements magic link only (not Google), year/regime onboarding and the researched new-regime information screen. It does not expose proof upload, PAN entry, extraction, checks, matching, reminders, export or account-deletion UI. Do not accept real financial documents before their encryption, privacy screening, retention and deletion workflows are implemented and verified.
