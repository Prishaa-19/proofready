# ADR 0003: Privacy and control of tax documents

Status: Accepted. Date: 21 December 2026.

## Context

Proofs contain financial details and identifiers belonging to employees, landlords and lenders. The [specification](../02-plan/spec.md) requires private files, PAN protection, no Aadhaar collection, explicit AI processing information and data export/deletion. Form 124 asks for landlord Aadhaar; ProofReady deliberately omits that field and produces a preparation summary with the omission explained.

Privacy controls must cover database rows, files, extracted values, reports, jobs, logs and third-party processing. Encryption and row-level security protect different boundaries.

## Decision

### Owner access and row-level security

Enable row-level security (RLS) on **every application table**, including profiles, year workspaces and audit records. Deny anonymous access. Read/write policies enforce the authenticated owner, and `WITH CHECK` prevents changing ownership or inserting references to someone else's workspace. Apply matching policies to Supabase Storage objects. Workers with elevated credentials must independently enforce owner/year membership and account status; those credentials never reach the browser. [Supabase RLS documentation](https://supabase.com/docs/guides/database/postgres/row-level-security).

PR #1 review decision, 22 December 2026: metadata reads/writes, signing, listing, deletion and finalisation remain server-only. File bytes may travel using server-authorised signed URLs. Direct authenticated-user Storage API operations are denied, including owners' calls. Before any privileged Storage operation, the server verifies the logged-in user, active account, owned tax year and document state; a service key bypassing RLS is never a substitute for these checks.

### PAN encryption and display

The application encrypts PAN before saving it. Use authenticated encryption through established platform APIs, with a fresh nonce and a versioned encryption envelope; keep the application encryption key in server-managed secrets outside the database. Store ciphertext plus only the **last 4 characters** for display, including for employee, landlord, lender and extracted PAN. Do not expose full PAN in ordinary UI, generated summaries, findings, audit metadata or AI text. PAN is never a plaintext field inside a general JSON payload.

Use the same envelope approach for evidence files so a PAN embedded in a PDF/photo cannot bypass application encryption. The browser encrypts an accepted file with a fresh file key; an authenticated server operation wraps that key under the server-managed application key. Store only the wrapped key and encryption metadata beside the private object. On authorised viewing/export, unwrap the file key only after checking ownership and account status. Clear local plaintext/file keys on sign-out. Keys are not placed in signed URLs.

Application previews mask PAN; an explicitly requested export of original proofs can contain their original identifiers and is private to the owner. This does not authorise exposing full structured PAN in the app. Rotating application keys must retain access to required old versions until ciphertext or wrapped keys are migrated. Use standard cryptographic APIs; do not design a custom cipher.

### Aadhaar and PDF passwords

**Aadhaar is never collected or stored.** No form, database column, AI input, OCR persistence, logs or exports accepts it. Inspect PDFs/images locally before transmission; reject suspected Aadhaar and files that cannot be screened, and request an externally redacted copy or offer manual entry. Temporary inspection stays in browser memory. Detection coverage must be validated; consent is not an exception to the Aadhaar rule.

**PDF passwords are never stored** in the database, storage, logs, URLs, browser storage or job payloads. PR #4 request, 23 December 2026, explicitly supersedes the earlier blanket rejection: ask for the user-supplied password in a browser password input, use it locally for pre-upload privacy inspection, then once in the authenticated server reading request. Never guess passwords or bypass protection. Clear the input after the request, destroy PDF readers in `finally`, retain no password for retries, and disable body/error tracing. JavaScript strings cannot be securely zeroed; references are released rather than promising physical memory erasure. A later reading requires re-entry. An incorrect password or failed privacy check offers a replacement/manual route. The original protected PDF remains application-encrypted; no server-unlocked PDF is persisted.

### Private files, pending uploads and signed downloads

Private objects have no public URLs. The server creates a `pending_upload` documents row before issuing an upload-only bearer URL for exactly `userId/taxYearId/documentId.ext`. Supabase signed upload URLs last **two hours**, with upsert disabled; they are single-path, not promised to be single-use or immediately revocable. The pending row contains expected type, whole-byte size, SHA-256 hash, wrapped-key metadata and upload expiry. Only server code can create/change document verification state. Never log, persist, email or put signed URLs in analytics/referrers. After expiry request fresh authenticated authorisation.

Before marking a reservation `uploaded`, the server rechecks owner/year/account state and pending expiry, reads and decrypts the object into volatile memory, and verifies actual type signature (PDF, PNG or JPEG), size up to 10 MB (10,485,760 bytes) and SHA-256 hash. Pending, expired and failed uploads cannot be downloaded. Signature validation is not malware scanning or full document parsing; the local Aadhaar/password/privacy gate still precedes transmission. Failed objects remain quarantined while their upload URL can still be valid; cleanup must remove expired pending/failed rows/objects after that window. This replaces the earlier S3/60-second upload prescription. [Supabase upload lifetime](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl).

Downloads use server-generated signed URLs valid **60 seconds**, issued only after owner/year/active-account checks and successful upload verification. Encrypted object bytes stay encrypted in Storage; only the authorised owner receives the per-file decryption material in volatile client memory, never the application wrapping key. URLs grant bearer access until expiry without another RLS check; sign-out does not revoke an already issued URL or a saved file. Do not cache private responses or promise download revocation. [Signed download API](https://supabase.com/docs/reference/javascript/storage-from-createsignedurl), [Storage signed-URL access](https://supabase.com/docs/guides/storage/security/access-control).

### AI consent and minimisation

AI receives **only the text needed for extraction, and only after the user agrees**. Use local PDF reading/OCR from ADR 0001. Show the text scope, provider and processing notice before each document version's extraction; strip identifiers and unrelated content, preserve local source references and do not send image bytes, complete PDFs, signed URLs or storage credentials. The server rechecks consent and revision immediately before dispatch. Declining consent leaves manual entry available. Changed source/payload versions require fresh consent.

Use `store: false` and avoid persistent AI conversations/files. Disclose the actual provider retention policy: this flag does not itself eliminate abuse-monitoring retention, and Zero Data Retention requires separate eligibility/approval. Never opt this project into training-data sharing. Record consent version/time and processing metadata, not raw prompts/responses in audit logs. A revoked consent stops new calls; it cannot undo a completed external request. [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data).

PR #4 adds offline `RuleExtractor` as the default. Optional OpenAI extraction requires both server configuration and the unchecked per-document consent control. Its strict schema is identical to the local extractor's output schema. No tools, file/image inputs, links, PAN or passwords are supplied. PAN is always handled locally, including the PAN field itself, then application-encrypted; the request's permission to handle that field does not require disclosing it externally. Model output is untrusted, grounded against labelled source facts and remains unconfirmed regardless of confidence. Ambiguous/missing/unsupported values require user review.

For the requested later Form 16/AIS/26AS work, PR #4 retains page text only inside an application-encrypted `documents.text_envelope`; the same envelope stores the other document types' source text for review. This is an explicit exception to the earlier preference not to retain full OCR transcripts. Aadhaar-bearing text is rejected, PAN remains encrypted at rest, and previews mask PAN. No raw text enters ordinary JSON, logs, audit metadata or model tracing. All document text/field rows are private under existing owner/year RLS; deletion revokes reading and removes them with the owning document. Broader retention/account-deletion launch requirements remain unchanged.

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
- Consent, two-hour upload path binding, 60-second download expiry, masked PAN and export/deletion behaviour need observable acceptance tests using synthetic data.
- Test direct owner/cross-owner/anonymous Storage denial, signed-path confinement, no upsert, invalid type/size/hash rejection, protected document state and verified-only downloads. Browser access is limited to signed file transfers, not general Storage or database clients.
