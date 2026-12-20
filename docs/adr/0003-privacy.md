# ADR 0003: Privacy and control of tax documents

Status: Accepted. Date: 21 December 2026.

## Context

Proofs contain financial details and identifiers belonging to employees, landlords and lenders. The [specification](../02-plan/spec.md) requires private files, PAN protection, no Aadhaar collection, explicit AI processing information and data export/deletion. Form 124 asks for landlord Aadhaar; ProofReady deliberately omits that field and produces a preparation summary with the omission explained.

Privacy controls must cover database rows, files, extracted values, reports, jobs, logs and third-party processing. Encryption and row-level security protect different boundaries.

## Decision

### Owner access and row-level security

Enable row-level security (RLS) on **every application table**, including profiles, year workspaces and audit records. Deny anonymous access. Read/write policies enforce the authenticated owner, and `WITH CHECK` prevents changing ownership or inserting references to someone else's workspace. Apply matching policies to Supabase Storage objects. Workers with elevated credentials must independently enforce owner/year membership and account status; those credentials never reach the browser. [Supabase RLS documentation](https://supabase.com/docs/guides/database/postgres/row-level-security).

All data reads and writes go through server code, with one narrow exception for file-upload bytes. The server must verify that the user is logged in and owns the target storage folder/workspace before issuing a signed upload URL valid for **60 seconds**. It selects one new exact file path inside that user's folder; the browser uploads only to that URL. All other operations, including database changes, file reads/downloads, listing, deletes and upload finalisation, remain server-only.

### PAN encryption and display

The application encrypts PAN before saving it. Use authenticated encryption through established platform APIs, with a fresh nonce and a versioned encryption envelope; keep the application encryption key in server-managed secrets outside the database. Store ciphertext plus only the **last 4 characters** for display, including for employee, landlord, lender and extracted PAN. Do not expose full PAN in ordinary UI, generated summaries, findings, audit metadata or AI text. PAN is never a plaintext field inside a general JSON payload.

Use the same envelope approach for evidence files so a PAN embedded in a PDF/photo cannot bypass application encryption. The browser encrypts an accepted file with a fresh file key; an authenticated server operation wraps that key under the server-managed application key. Store only the wrapped key and encryption metadata beside the private object. On authorised viewing/export, unwrap the file key only after checking ownership and account status. Clear local plaintext/file keys on sign-out. Keys are not placed in signed URLs.

Application previews mask PAN; an explicitly requested export of original proofs can contain their original identifiers and is private to the owner. This does not authorise exposing full structured PAN in the app. Rotating application keys must retain access to required old versions until ciphertext or wrapped keys are migrated. Use standard cryptographic APIs; do not design a custom cipher.

### Aadhaar and PDF passwords

**Aadhaar is never collected or stored.** No form, database column, AI input, OCR persistence, logs or exports accepts it. Inspect PDFs/images locally before transmission; reject suspected Aadhaar and files that cannot be screened, and request an externally redacted copy or offer manual entry. Temporary inspection stays in browser memory. Detection coverage must be validated; consent is not an exception to the Aadhaar rule.

**PDF passwords are never stored** in the database, storage, logs, URLs, browser storage or job payloads. P0 keeps the spec's rejection of password-protected PDFs and requests an unlocked, redacted copy. A future local-unlock feature would hold a password only in volatile browser memory and require a separate decision before shipping; this ADR does not add password cracking or server-side unlock processing.

### Private files and 60-second upload URLs

Private objects have no public URLs. The upload URL is an upload-only bearer credential bound to the server-selected object path and expires 60 seconds after issuance. Never log, persist, email or include it in analytics/referrers. After expiry, obtain fresh authenticated authorisation; the storage endpoint must reject new requests using the expired URL. Do not promise single-use or immediate revocation merely because a URL is signed. Server finalisation revalidates the uploaded object and account state before accepting it as evidence.

Use the S3-compatible presigning route in ADR 0001: Supabase's ordinary upload-signing helper has a two-hour lifetime. Generated S3 signing keys bypass RLS, so keep them server-only and explicitly enforce the authenticated user, owned workspace and exact object path before signing. The browser receives the constrained URL, never the signing secret or a general storage credential. [Supabase upload URL lifetime](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl), [Supabase S3 authentication](https://supabase.com/docs/guides/storage/s3/authentication).

File reads and exports are served through authenticated server code, not browser-facing signed download URLs. Recheck ownership/account status before reading storage or unwrapping file keys, and prevent caching private responses. Any short-lived storage read URL needed internally remains on the server. Downloads already saved by the user cannot be recalled.

### AI consent and minimisation

AI receives **only the text needed for extraction, and only after the user agrees**. Use local PDF reading/OCR from ADR 0001. Show the text scope, provider and processing notice before each document version's extraction; strip identifiers and unrelated content, preserve local source references and do not send image bytes, complete PDFs, signed URLs or storage credentials. The server rechecks consent and revision immediately before dispatch. Declining consent leaves manual entry available. Changed source/payload versions require fresh consent.

Use `store: false` and avoid persistent AI conversations/files. Disclose the actual provider retention policy: this flag does not itself eliminate abuse-monitoring retention, and Zero Data Retention requires separate eligibility/approval. Never opt this project into training-data sharing. Record consent version/time and processing metadata, not raw prompts/responses in audit logs. A revoked consent stops new calls; it cannot undo a completed external request. [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data).

### Export and deletion

Users can export all their application records and original private files and delete their account. P1 supplies self-service controls after reauthentication; P0 provides the support deletion route already required by the spec. Exports include a readable index, year labels, confirmed-field provenance and privacy-preserving PAN representations; they exclude secrets and other users' data.

Deletion immediately disables access, revokes sessions/key access and cancels pending extraction/reminder jobs. Remove private objects and active application/Auth records within 24 hours; ensure the chosen backup configuration expires deleted data within 30 days. If the providers cannot meet that backup window, resolve the deployment configuration before real-data launch. File cleanup is explicit: deleting a database row alone does not remove its Storage object. A protected operational deletion manifest retains only the owner ID and deletion timestamps until affected backups expire, at most 30 days, then is purged. Restore procedures use it to reapply deletions before user access resumes.

Audit records are server-appended, limited to event identifiers, consent versions, timestamps and status codes. They are part of the user's data and are removed during account deletion; do not retain an undeclared permanent copy of tax records as an audit trail.

## Alternatives considered

| Alternative | Reason not selected |
|---|---|
| Application filters without RLS | A missed filter could expose another user's rows; enforce ownership at both boundaries. |
| Database/storage encryption alone for PAN | Does not meet the requirement to encrypt PAN in the application before saving. |
| Public file links or long expiry | Extends exposure after a link is copied or shared. |
| Upload first and redact Aadhaar on the server | Collects the identifier before rejection and risks intermediates, logs or backups. |
| Default-on AI or direct image/PDF submission | Conflicts with consent and the minimum-text boundary. |
| Retaining PDF passwords for retries | Creates a reusable secret store with no P0 requirement. |

## Consequences

- Per-table RLS, cross-owner reference tests, key management, encrypted-file transfers and deletion jobs are required implementation work.
- Previews, generic JSON and audit metadata need explicit sensitive-data validation; protecting a single profile column is insufficient.
- Local OCR can fail. A failed privacy check blocks upload and offers manual entry rather than allowing an unreviewed external transfer.
- Consent, 60-second link expiry, masked PAN and export/deletion behaviour require observable acceptance tests using synthetic data.
- Test that upload authorisation rejects anonymous/cross-owner requests, URLs cannot target another path, and new uploads fail after 60 seconds. Check that browser code has no direct read/write path beyond the authorised file upload.
