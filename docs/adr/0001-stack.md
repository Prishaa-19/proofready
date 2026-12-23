# ADR 0001: Application stack

Status: Accepted. Date: 21 December 2026.

## Context

The [product specification](../02-plan/spec.md) requires a web app with authenticated user/year workspaces, private proofs, PDF and image extraction, confirmed fields, deterministic checks and downloadable outputs. P0 includes both email magic links and Google login. The initial release supports TY 2026–27; later matching must recognise the correct Form 130/Form 168 equivalents of Form 16/Form 26AS.

The stack must support scans and photos while respecting [ADR 0003](0003-privacy.md): the external AI receives only necessary text after consent. Reading a PDF text layer and recognising text in a photographed page are separate operations.

## Decision

| Responsibility | Choice |
|---|---|
| Web UI and application boundary | Next.js App Router with TypeScript, deployed on Vercel. All metadata reads/writes go through server code. File bytes use server-issued single-path upload URLs (Supabase's two-hour lifetime) or download URLs valid for 60 seconds. Direct user-JWT Storage operations are denied. Client components handle interactive review and local document processing. |
| Identity | Supabase Auth for email magic links and Google sign-in, preserving both P0 methods. |
| Database | Supabase Postgres, with owner/year constraints and row-level security as specified in ADR 0003. |
| Evidence files | Supabase private Storage, with application encryption and authorised access. File metadata lives in Postgres. |
| PDF reading | pdf.js for embedded text, page positions, previews and rendering scanned PDF pages for local OCR. |
| Scans and photos | Local OCR in a browser worker, using Tesseract.js on images or pages rendered by pdf.js. Its text becomes the input to the same field-extraction flow as text PDFs. |
| AI field extraction | OpenAI API Structured Outputs with a strict schema. The server sends the user-approved, minimised text and validates the response before saving unconfirmed suggestions. |
| Offline field extraction | PR #4: `RuleExtractor` is the default, with anchored receipt labels/regex, explicit unknowns and the same per-type schema as optional `OpenAIExtractor`. English local OCR supplies text for images and almost-textless pages. |
| Generated PDFs | pdf-lib for rent receipts and the Form 124 preparation summary. |
| Calendar reminders | Downloadable .ics files with stable event identifiers and explicit time zones. |
| Tests | Vitest for schemas, rules, amounts and application logic; Playwright for browser flows, isolation, consent and download behaviour. |

Browser processing uses the selected file in memory. Local OCR and preview do not require AI consent because they send no document content to an external service. The separate upload/privacy gate still applies. Tesseract.js does not read PDFs directly; pdf.js renders scanned pages before OCR. [PDF.js API](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib-PDFPageProxy.html), [Tesseract.js project documentation](https://github.com/naptha/tesseract.js).

PR #1 review decision, 22 December 2026: signed file transfers are narrow exceptions to server-only data access:

1. After local privacy checks, the browser asks the server to authorise an upload. The server verifies the user is logged in, the account is active and the target tax-year workspace/storage folder belongs to that user.
2. The server creates a `pending_upload` documents row and chooses the exact `userId/taxYearId/documentId.ext` object path. It issues a single-path signed upload URL using Supabase's **two-hour** lifetime, with upsert disabled. The reservation records expected MIME type, whole-byte size, SHA-256 hash, expiry and the wrapped file-key envelope. Document writes/status changes are server-only, so the user cannot forge verification.
3. The browser application-encrypts the accepted file and uploads its bytes directly to private Supabase Storage using that URL. An expired URL requires a fresh authenticated authorisation request.
4. The browser asks the server to finalise the upload. The server rechecks ownership/account status and the live pending reservation, decrypts into volatile memory and checks actual file-type signature, size up to 10 MB (10,485,760 bytes) and SHA-256 hash. Only a successful verification marks it `uploaded`; pending/failed files cannot be downloaded. Signature checks are not malware scanning or a complete document parse. Local privacy screening remains required before transmission.

5. The server authorises each download against the active owner/year and verified state, then generates a signed URL valid **60 seconds**. The owner also receives only that file's decryption material for volatile client use. Listing, deletion, finalisation and database operations remain server-only; no general Storage client/credential is exposed. Signed URLs are bearer credentials, not a login session.

This supersedes the previous S3-presigning/60-second-upload decision. Supabase's standard helper has a **two-hour** lifetime; the accepted controls are path binding, a pending row, no upsert and server verification, not an artificial browser countdown. Upload tokens are not described as single-use or instantly revocable. Rejected/expired reservations and objects need cleanup after token expiry. [Supabase upload URL lifetime](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl), [signed downloads](https://supabase.com/docs/reference/javascript/storage-from-createsignedurl).

Use foreground Responses API requests with Structured Outputs and `store: false`; do not create persistent AI conversations or upload evidence to the OpenAI Files API. Handle refusal, incomplete output, timeout and validation failure as extraction failures with retry/manual entry. Schema compliance does not establish factual correctness: every suggested field still requires individual user confirmation. The model identifier and schema/prompt version are configuration recorded with extraction metadata. [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

Text sent to the AI excludes PAN, Aadhaar, passwords and unrelated names/contact details; replace identifiers with local placeholders where context is needed. Consequently, scanned-image support means local OCR followed by AI extraction from text, rather than transmitting page images. This resolves the image-input requirement within the text-only privacy decision.

PR #4's explicit password request supersedes the earlier rejection of protected PDFs: inspect with the supplied password locally before upload, use it once for the authenticated PDF.js server text read, never persist/log it, and require re-entry on later reads. Preserve the original application-encrypted file; do not persist a decrypted PDF copy. Page text is retained application-encrypted for private masked preview and later statement matching. Statement interpretation remains deferred. Each proposed field has confidence and page (or an explicit unknown source) and must be individually confirmed; high confidence does not confer confirmation. Confirmation appends a field revision and uses a transaction against the current owned source. See [ADR 0003](0003-privacy.md) for the amended privacy boundary.

Use [pdf-lib](https://pdf-lib.js.org/) for generated documents; creating the proof ZIP is a separate archive operation, not a pdf-lib capability. An .ics download does not deliver reminder emails. P1 email reminders additionally need a transactional mail adapter and durable dispatch/retry processing before release.

Service credentials, OpenAI keys and application encryption keys remain on the server. Ordinary database requests carry the authenticated user's identity so RLS applies. A narrowly used service client signs Storage URLs and writes protected document state only after owner/year checks; it also invokes the service-only login limiter before authentication. Since service credentials bypass RLS, these checks are mandatory. Demo mode uses isolated synthetic fixtures and makes no real AI, email or private-storage calls.

## Alternatives considered

| Alternative | Reason not selected |
|---|---|
| React SPA plus a separately deployed API | Adds another deployment and authentication boundary without a current product need. |
| Self-managed authentication, Postgres and object storage | Adds operations and access-control work to the initial project. |
| Remote OCR or direct vision extraction from PDFs/images | Sends document content beyond the selected text-only AI boundary. Local OCR keeps scanned-input support. |
| Regular expressions alone for all field extraction | Useful for deterministic identifiers/validation but insufficient for varied proof layouts. |
| Arbitrary JSON returned by a model | Requires more format recovery; strict Structured Outputs plus validation gives a clearer failure boundary. |
| A calendar-service integration | Requires calendar account access; .ics export meets the planned calendar requirement. |

## Consequences

- One TypeScript application and a managed backend reduce the initial deployment surface; Vercel, Supabase and OpenAI introduce provider costs and deployment dependencies.
- Local PDF/OCR workers add browser resource use. Poor OCR must fall back to manual entry and cannot become a confirmed fact automatically.
- Encryption, consent and user/year checks are implementation requirements, not services supplied automatically by the stack.
- Upload authorisation must deny unauthenticated/cross-owner requests; pending-state, verification, no-upsert/path binding and 60-second download expiry need tests. Direct user-JWT Storage reads/writes and client verification edits must be denied.
- Vitest covers pure rules and validation; Playwright must also exercise real authorised/denied requests against a test backend. Mock-only checks cannot demonstrate RLS isolation.
- The architecture narrows the spec's open provider questions. AI retention controls, mail delivery and measured OCR performance still need verification before their respective releases.
