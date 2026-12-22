# ProofReady threat model

Review decision: 22 December 2026, PR #1. Scope: authentication, user/year isolation, server-authorised encrypted file transport and magic-link abuse prevention. This is not approval to accept real financial documents yet.

## Assets, actors and boundaries

Protect tax documents, PAN ciphertext, user-confirmed facts, session cookies, per-file keys, application/service keys and email/storage capacity. Consider an unauthenticated bot, a malicious authenticated user, a holder of a copied token/URL and accidental operator misconfiguration. Trusted infrastructure is the Next.js server on Vercel and the configured Supabase project. A user ID supplied by a caller never authorises access.

- Verify sessions on the server; ordinary database access carries the user's JWT and uses owner/year RLS and composite foreign keys. Anonymous users and Auth guests are denied.
- Service credentials bypass RLS. Use them only for the service-only login limiter and document/Storage operations after user, active-account, owner/year, canonical-path and state checks. Never accept a caller's user ID or Storage path.
- No direct user-JWT Storage access, including owners. Metadata verification writes are server-owned. File-transfer URLs are constrained bearer credentials, not general Storage credentials.
- Application and file keys, signed URLs, PDF passwords, raw financial text and authentication inputs must not enter logs or committed files. No Aadhaar collection, remote OCR or image/PDF delivery to AI is authorised.

## Decisions and residual risks

| Threat | Controls / decision | Remaining risk |
|---|---|---|
| Cross-user row/file access | RLS on all application tables, matching owner/year foreign keys, a restrictive Storage deny fence, and authenticated server ownership checks before privileged operations. Test ordinary authenticated/anonymous requests and cross-owner signing/finalisation. | Service credentials bypass RLS; every new privileged entry point requires review and tests. Owner-writable findings/audit rows from the earlier request remain untrusted, not an immutable audit trail. |
| Upload bypass or file substitution | **Accepted fix.** Create a pending document row before issuing an exact-path `userId/taxYearId/documentId.ext` upload URL. Supabase's upload lifetime is two hours, not 60 seconds; upsert is disabled. Server decrypts and checks actual type signature, original size up to 10,485,760 bytes and SHA-256 hash before marking uploaded. Users cannot edit verification state. | A copied upload URL is usable for its one path until expiry. No promise of single-use or instant revocation. Signature checks do not prove malware safety/full parsing. Pending/failed files are never downloadable; expired objects/rows require an operational cleanup job before real-data launch. |
| Download URL leakage | Issue only for an owned, verified file after a fresh server check; encrypted Storage bytes use a signed URL valid 60 seconds. Return only that owner's per-file decryption material, never the application wrapping key. | A URL is valid until expiry without another RLS check. Sign-out does not revoke issued URLs or copies already downloaded; per-file keys already delivered cannot be recalled. Keep URL/key only in volatile client memory. |
| Copied access token after logout | **Partly accepted. No session tracking or revocation registry will be built in this slice.** Sign-out clears browser cookies and revokes the current refresh session. Accept that an issued access JWT remains valid until its own expiry. | A copied, unexpired access token can still authorise permitted operations. Cookie clearing, `getUser()` and local/global sign-out are not an immediate per-token revocation guarantee. Shorter JWT lifetime bounds this window, not eliminates it. |
| Magic-link spam / shared email quota exhaustion | **Partly accepted.** Atomic Postgres sliding windows permit at most 3 valid requests per normalised email in 15 minutes and 10 per trusted IP in one hour. Both budgets are consumed together before contacting Auth, including attempts that later fail at the provider. Denied attempts send no email. Limiter failure fails closed. | CAPTCHA is **deferred** by decision. Distributed bots, email aliases, shared NATs and direct Supabase Auth endpoints remain risks; the app limiter does not intercept direct provider `/otp` requests. Supabase's own limits and monitoring still apply. Enable provider-enforced CAPTCHA if abuse warrants it. |
| Spoofed client IP | Read only `x-real-ip` when server environment `VERCEL=1`, validate a single IP and canonicalise IPv6. Do not trust `x-forwarded-for` or a caller's platform header. Outside Vercel or with a missing/invalid IP, use one shared `unknown-client` budget (10/hour), not caller-selected identifiers. | The fallback conservatively shares capacity across local/non-Vercel clients; it is not true per-client identification. NAT users can share a legitimate budget. A future non-Vercel deployment needs a reviewed trusted-IP source. |
| PII in abuse counters | Store keyed HMAC digests of normalised email and IP, using a purpose-derived key; store no raw email/IP in the private RLS-enabled table. Only a service-role RPC can consume budgets. Expired entries are pruned on each limiter call after one hour. | Cleanup is lazy: hashes can remain during an idle period until another call. Rotating the master key resets the effective budgets. Provider Auth logs have their own retention. Synthetic test counters use random digests and the same expiry. |
| False-positive isolation tests | **Accepted fix.** Use non-conflicting INSERT candidates and test foreign profile/year insertion before the owner's unique row exists. Assert SQLSTATE 42501 or an RLS error, not just any failed request. | Credential-free CI skips hosted tests; offline contracts do not replace running the live suite against each deployment. |

## JWT expiry setting: operator action

In the hosted Supabase project's **Authentication settings**, change **JWT expiry limit** (the access-token expiry, in seconds). This is separate from email OTP expiry, refresh-token rotation and session inactivity/time-box settings. The local CLI counterpart is `auth.jwt_expiry`; applying migrations does not change the hosted Auth setting.

**Recommendation: 900 seconds (15 minutes).** This reduces the default one-hour replay window while balancing refresh load and clock-skew tolerance. This is a ProofReady recommendation, not a claim that Supabase requires 15 minutes. Supabase advises against very short lifetimes below five minutes. The project owner will change this in the dashboard; this task does not change it. Existing tokens retain their original `exp` until they expire; the new value applies to newly issued tokens.

Official references: [JWT expiry limit setting](https://supabase.com/docs/reference/javascript/auth), [sessions, JWT lifetime tradeoffs and post-logout validity](https://supabase.com/docs/guides/auth/sessions), [sign-out limitations](https://supabase.com/docs/guides/auth/signout).

## Before accepting real financial documents

- Ship and validate the local Aadhaar/password/privacy gate and local OCR. The current work adds server transport actions and synthetic tests, **not a real-document upload UI or a complete privacy-screening pipeline**.
- Add expiry cleanup for pending/failed objects and complete deletion/export/backup-retention procedures. Reconcile the planned immutable audit model before trusting audit or rule-result records.
- Configure hosted Auth callback URLs, production app origin, SMTP, capacity limits and monitoring. Verify real inbox delivery/PKCE navigation; tests use unsent synthetic links.
- Never rotate the application wrapping key without preserving required old key versions or rewrapping files first. This slice uses wrapping version `v1`.

References: [Supabase signed upload lifetime](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl), [Storage access rules and signed URLs](https://supabase.com/docs/guides/storage/security/access-control), [Vercel request headers](https://vercel.com/docs/headers/request-headers), [Supabase Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits).
