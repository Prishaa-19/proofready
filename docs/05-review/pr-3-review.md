# PR 3: Declarations and document upload security review

23 December 2026. Branch: `feat/declarations-and-upload`, compared with `main`.
Strict self-review, not an independent penetration test or approval for real financial documents.
Locations below identify the corrected code or the affected boundary; findings were addressed during implementation. Six findings were accepted and fixed; the broader privacy-release assurance item remains explicitly deferred. No cross-user access defect remains demonstrated by the live tests.

## Findings and decisions

| ID | Severity | File and line | Finding | Decision, reason and fix | Commit |
|---|---|---|---|---|---|
| R1 | Medium | `apps/web/app/app/declarations/page.tsx:12` | Hiding old-regime landlord controls alone would still serialize their props to new-regime clients. | Accepted. Send an empty landlord projection in the new regime; server also rejects all non-NPS declaration and landlord saves. Existing old-regime rows are preserved. | `69ff552` |
| R2 | Medium | `apps/web/app/app/declarations/page.tsx:14` | Coalescing an unknown declaration amount to zero fabricates a monetary fact. | Accepted. Keep null as unknown, display that explicitly and leave the edit amount blank. Draft saves never create confirmed rule inputs. | `69ff552` |
| R3 | Medium | `supabase/migrations/20261223090100_declaration_privacy_guards.sql:3` | Server text validation alone does not protect against direct owner-JWT metadata writes containing plaintext identifiers. | Accepted. Add database checks for common PAN/Aadhaar representations in landlord name/address/relationship and declaration label/details; cap draft paise to safe integers. Tests assert SQLSTATE 23514. This is defence in depth, not detection of every possible PII encoding. | Upload/security build commit below |
| R4 | Medium | `apps/web/lib/documents/service.ts:53` | Recording the cleanup deadline before signing could release a deleted path while its two-hour upload token remained live. | Accepted. Record the deadline after signing, with a 60-second margin. Delete first marks the row `deleting`, blocking finalisation and new downloads; retain the tombstone through expiry. Owner-authorised POST cleanup removes expired pending/failed/deleting objects before removing metadata. Never erase a row after failed Storage removal. Tests cover token replay without access resurrection and cross-owner cleanup denial. | Upload/security build commit below |
| R5 | Medium | `apps/web/lib/documents/screening.ts:35` | Rendered-page/text-layer inspection alone misses PDF metadata, fields, annotations and embedded attachments. | Accepted. Inspect metadata/fields/annotations locally, reject suspected identifiers, and reject attachments, JavaScript and pure XFA. Password-protected/unreadable/uncertain files fail closed. Browser tests include an apparently clean PDF with an Aadhaar-bearing subject and assert zero upload requests. | Upload/security build commit below |
| R6 | Low | `apps/web/lib/privacy.ts:4` | A numeric substring detector would mistake standard 14-digit PDF creation timestamps for 12-digit Aadhaar. | Accepted. Match a bounded 12-digit sequence, retain Unicode normalization and identifier-label detection, and add a timestamp regression. No confidence score certifies a file is identifier-free. | Upload/security build commit below |
| R7 | Medium | `apps/web/lib/documents/screening.ts:5` | Browser OCR and user review cannot guarantee that every file, image metadata item or deliberately encoded identifier is Aadhaar-free; a modified client can bypass local checks. | Deferred release assurance, not claimed fixed. Keep readable-English-only, fail-closed screening and explicit pre-redaction/user-inspection requirements. No remote OCR/AI. Expand representative coverage and resolve hidden metadata/abuse handling before enabling real financial-document use; the threat model retains that launch gate. | This review record |

Upload/security build commit: `589df91` (`feat(upload): add locally screened encrypted document management [stage:build]`).

## Boundaries checked

- All six declaration schemas validate server-side; rupee parsing uses exact decimal/BigInt arithmetic, rejects fractional/unsafe paise and never applies deduction caps to declared intent. HRA city percentages derive only from the sourced Rule 279 list. No rule-engine inputs are created by these draft forms.
- Ordinary declaration/landlord queries carry the authenticated user's JWT, explicit owner/year filters and optimistic revisions. Composite foreign keys and existing RLS prevent foreign references. Editing sources invalidates dependent confirmations and marks rule runs stale.
- PAN uses platform AES-256-GCM with a fresh nonce, purpose-derived server key and owner/year/landlord associated data. Only ciphertext, key version and last four are saved; the page selects no ciphertext and returns no complete PAN. Blank edit PAN preserves the existing encrypted value. Raw PAN is rejected in generic text.
- No owner/anonymous direct Storage policy was added. Server operations authenticate before privileged access, validate the owned year, and construct the canonical opaque path. Only service code can reserve/verify/delete document metadata. No service grant was added to landlord/declaration tables.
- Upload is a single-path, no-upsert two-hour URL, not a single-use or instantly revocable URL. The server decrypts volatile bytes and checks actual type signature, whole-byte size and SHA-256 before `uploaded`. Deduplication is atomic per owner/year, not a cross-user existence oracle. Failed, expired and deleting states never receive download keys/URLs.
- Downloads use 60-second signed URLs plus only that owner's volatile per-file key. Browser decryption/download is explicit; original proofs can contain PAN. No preview exposes raw structured PAN. Existing URLs or saved originals cannot be recalled after logout/deletion.
- OCR/PDF workers and English language assets are copied from pinned dependencies and served from the app origin. No filename, OCR transcript or document content is sent to AI or logged. File transfers contain application ciphertext. The gate does not represent malware scanning or complete forensic metadata sanitisation.
- Cleanup is an authenticated POST, not a mutating page render. It rechecks owner/path/state for every object. It is bounded to 20 expired reservations per call; scheduled whole-account deletion and backup retention remain separate pre-launch work.

## Verification and operational limits

Local verification passed: **434 unit tests (151 web, 283 rules), 34 hosted integration/browser tests, build, lint and typecheck**. Both new migrations were applied to the linked hosted project. An exact-value private-secret scan of the branch diff and built browser JavaScript found no matches; environment files remain ignored. The pre-existing `.vscode/` directory was left untouched and uncommitted.

Run from the root: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, then `pnpm test:integration` **sequentially after the build**, not during a rebuild.
The live suite creates unsent synthetic magic links/users, exercises ordinary JWTs and real production HTTP/browser actions, then removes synthetic objects/users. CI skips live tests only when credentials are absent.
The browser fixture uses installed headless Edge on Windows; other platforms use Playwright Chromium and need it installed (`pnpm --filter @proofready/web exec playwright install chromium`).

The prior Windows CRLF-sensitive YAML test now actually removes source lines on either platform, with an assertion proving the malformed fixture changed; no tax expectation or production rules code changed. Existing live fixtures use distinct document hashes so duplicate protection does not accidentally mask unrelated assertions. Reconciliation CRUD tests now clear references invalidated by a declaration edit, rather than weakening confirmation validation.

Real-data launch is still blocked on broader privacy-screen coverage, automatic retention/account deletion and backup procedures, plus the previously recorded production Auth/SMTP configuration. The accepted one-hour JWT replay window remains unchanged. No account export/deletion UI, AI extraction, tax calculation integration or P1 matching is claimed by this PR.
