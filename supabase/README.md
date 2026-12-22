# ProofReady database

The migrations implement the eleven tables in `docs/02-plan/data-model.md`. Amounts use whole-paise `bigint` columns. Composite foreign keys and validated reference lists enforce owner/year scope. Every table enables RLS before authenticated grants are installed; `anon` and `PUBLIC` receive no application-table privileges. A restrictive profile policy denies anonymous Auth guests, which otherwise share the `authenticated` role. Workspace/document RLS depends on the visible active profile; server Storage authorisation uses those owner-scoped reads.

Owner-scoped CRUD remains on the business tables, including findings/audit records, except **documents**: PR #1 review makes its verification writes service-only. Owner SELECT is still under RLS. The initial owner-CRUD request overrides the planning document's proposed immutable result/audit policies for now; do not trust those rows as an immutable audit trail before narrowing their writes.

The `documents` bucket is private. The review migration removes the owner Storage allow policy and adds a restrictive fence denying direct `anon`/`authenticated` calls, even for owners. Server actions authorise owner/year membership before creating a pending document and an exact `userId/taxYearId/documentId.ext` upload URL. Encrypted bytes use `application/octet-stream`; Supabase's upload token lasts two hours and disables upsert. The server decrypts into volatile memory and verifies type signature, size up to 10,485,760 bytes and SHA-256 hash before marking uploaded. Verified downloads use 60-second signed URLs and per-file decryption material delivered only to the owner. Never log URLs or keys. There is no real-document upload UI yet; the local privacy gate, OCR, expiry cleanup and full document/deletion workflows remain release prerequisites.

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

Integration tests create synthetic Auth users and unsent sign-in links, then clean up users and object paths even on failure. Ordinary sessions test RLS and direct Storage denial; the service role sets up protected document fixtures, invokes the limiter and exercises the authorised file service after the test session is verified. Tests use encrypted synthetic bytes only, check actual signed-download expiry, and assert SQLSTATE 42501/RLS errors for fresh forged inserts. Synthetic limiter digests follow the same lazy one-hour pruning as other events. The HTTP test starts/stops its own compiled Next.js process on an ephemeral loopback port for real onboarding/sign-out forms. No email is sent. Missing credentials skip in CI and fail locally; CI never loads `.env.local`. No keys, URLs, raw provider errors or real documents enter test diagnostics.

Keep `.temp/`, `.branches/` and every `.env.local` untracked. Local config uses explicit grants too; do not push the entire local config to the hosted project as a substitute for applying migrations.

## Magic-link setup and verification

1. Set `NEXT_PUBLIC_SUPABASE_URL` to the project API origin and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to its publishable key in `apps/web/.env.local`. Do not put the secret key in either public variable. Ordinary database access uses the verified user's session. Server-only document/Storage operations and the login limiter additionally require `SUPABASE_SECRET_KEY` and the 32-byte base64 `PAN_ENCRYPTION_KEY`; the latter derives separate file-wrapping and HMAC-digest keys. `SUPABASE_DB_PASSWORD` is CLI-only, loaded privately into the migration process environment, never a command argument.
2. Set `NEXT_PUBLIC_APP_URL` to the exact trusted app origin. Development falls back to `http://localhost:3000`; production requires an explicit value. Server configuration is read at request time, not frozen into a build. Do not derive redirects from request headers or accept a `next` URL.
3. In the hosted Supabase dashboard, enable Email sign-in. Set Auth → URL Configuration → Site URL to the app origin and add its exact `/auth/callback` URL to the redirect allowlist (including `http://localhost:3000/auth/callback` for local development). Keep anonymous sign-in off. Local `supabase/config.jsonc` does not update these hosted settings.
4. Keep the default magic-link `ConfirmationURL` email template for the PKCE flow. Open the email in the same browser that requested it: the HttpOnly verifier cookie binds the exchange to that browser. A raw `token_hash` callback fallback is intentionally unsupported. Expired/used links offer a retry without exposing provider error text.
5. Run `pnpm dev`, open `/login`, request a link to your own email, sign in, choose the year/regime, refresh the workspace, then sign out and try `/app/start` again. For production email delivery, configure and verify custom SMTP and provider rate limits. Real email delivery/PKCE navigation needs this manual smoke test; synthetic tests do not prove inbox delivery.

The proxy refreshes session cookies and prevents caching; the server data layer re-verifies the user before private reads and actions. Session cookies are HttpOnly, SameSite=Lax and Secure in production. Built-in request/Server Action development logging is disabled to avoid recording email addresses, PKCE codes or action inputs. Configure deployment/proxy monitoring to redact callback query strings and never log request bodies, cookies, authorization headers or keys.

Magic-link requests consume atomic Postgres budgets before Auth is contacted: 3/email/15 minutes and 10/IP/hour. Only Vercel's `x-real-ip` is trusted when `VERCEL=1`; other/missing IPs share one conservative fallback budget. Failure is closed, and throttling says "Too many requests, try again later." CAPTCHA and token-revocation tracking are deliberately not added. See [the threat model](../docs/security/threat-model.md) for residual risks and the recommended hosted **JWT expiry limit: 900 seconds**, an operator dashboard change not performed by migrations.

This slice implements magic link only (not Google), year/regime onboarding, sourced new-regime guidance and server encrypted-file primitives. It does not expose a proof-upload UI, PAN entry, extraction, checks, matching, reminders, export or account-deletion UI. Do not accept real documents before local privacy screening, retention and deletion are implemented and verified.
