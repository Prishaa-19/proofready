# PR #1 security review and decisions

Date: 22 December 2026. Branch: `feat/auth-and-database`. Reviewer surface: Codex app. Effort: High. Original reviewed head: `f22df93`.

No confirmed high-severity cross-user row-read bypass was found in the original review. The following design/coverage findings were addressed according to the project owner's decisions, not treated as blanket approval for real-document use.

| Finding | Severity | Decision | Reason / implementation | Fix or decision commit |
|---|---|---|---|---|
| Direct Storage access bypasses the server-only transfer boundary | Medium | accepted | Remove the owner `FOR ALL` allow policy and add a restrictive deny fence for direct anonymous/authenticated Storage calls, including owners. Server actions create an owned pending row and exact `userId/taxYearId/documentId.ext` URL with Supabase's two-hour upload lifetime and no upsert. Protect document writes; verify actual type signature, size up to 10 MB and SHA-256 hash before marking uploaded. Only verified owned downloads receive 60-second signed URLs. File encryption is preserved; ADRs/AGENTS are aligned. | `11777ba`, `00c17f9`; regression tests `8aef21f` |
| Issued access JWT remains valid after logout | Medium | partly accepted | Explicitly accept the expiry-bounded replay window; do not build session tracking/revocation tables. Record it in the threat model and align the sign-out specification. Recommend the hosted Supabase **JWT expiry limit = 900 seconds (15 minutes)**. The owner will change the dashboard; no hosted expiry change is claimed. Existing tokens retain their original expiry. | `9f3ca81` (threat-model decision); specification alignment in this review-record commit |
| Magic-link endpoint lacks abuse protection | Medium | partly accepted | Add atomic Postgres sliding windows: 3 requests/email/15 minutes and 10/IP/hour, keyed HMAC identifiers, private RLS-enabled storage, service-only RPC and fail-closed handling. Trust only Vercel `x-real-ip` when `VERCEL=1`; otherwise use a shared fallback budget without trusting forwarded headers. Return a friendly throttle message. CAPTCHA remains deferred; distributed abuse/direct provider-endpoint and shared-IP risks are recorded. | `11777ba`, `9f3ca81`; regression tests `8aef21f` |
| Foreign INSERT tests can fail for uniqueness rather than authorization | Low | accepted | Refresh unique IDs, paths, subject/idempotency/delivery keys and logical field IDs. Empty reference lists in the forged candidates so a validation trigger cannot mask RLS. Test foreign profile/year insertion before the owner's unique row exists. Require SQLSTATE 42501 or an RLS error, not any failure. | `8aef21f` |

## Verification

- `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck` and `pnpm build` pass.
- `pnpm test`: **85 tests pass** (84 web tests plus the rules placeholder).
- `pnpm test:integration`: **27 tests pass**, including real owner/cross-owner/anonymous API calls, server-owned document status, exact-path signed uploads, no overwrite, invalid type/size/hash/encryption rejection, concurrent limiter consumption and actual signed-download expiry after 60 seconds.
- Both new migrations were applied with `npx supabase db push --remote`; `SUPABASE_DB_PASSWORD` was read privately from `apps/web/.env.local` into the CLI environment, never printed or passed as a command argument.
- Credential-free CI simulation skips all 27 hosted tests. No real emails or personal documents were used; synthetic Auth users and object paths are cleaned up. Private synthetic limiter hashes follow lazy expiry.
- Review tracked diffs and scan branch history against local credential values before push. Keep `.env.local`, CLI state and unrelated `.vscode/` files uncommitted.

## Residual decisions / merge gate

See [the threat model](../security/threat-model.md) for accepted token/URL validity windows, deferred CAPTCHA, direct Supabase Auth endpoint risk, trusted-IP assumptions, lazy limiter retention, application-key rotation and real-document release prerequisites. These changes add server file-transport primitives, not a real-document upload UI or complete privacy-screening/deletion pipeline.

Post the decision summary on PR #1, wait for CI to pass for the final head, then merge using a merge commit (not squash). Do not bypass checks or change the hosted JWT expiry on the owner's behalf.
