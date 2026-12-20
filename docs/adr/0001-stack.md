# ADR 0001: Application stack

Status: Accepted. Date: 21 December 2026.

## Context

The [product specification](../02-plan/spec.md) requires a web app with authenticated user/year workspaces, private proofs, PDF and image extraction, confirmed fields, deterministic checks and downloadable outputs. P0 includes both email magic links and Google login. The initial release supports TY 2026–27; later matching must recognise the correct Form 130/Form 168 equivalents of Form 16/Form 26AS.

The stack must support scans and photos while respecting [ADR 0003](0003-privacy.md): the external AI receives only necessary text after consent. Reading a PDF text layer and recognising text in a photographed page are separate operations.

## Decision

| Responsibility | Choice |
|---|---|
| Web UI and application boundary | Next.js App Router with TypeScript, deployed on Vercel. All data reads/writes go through server code, except file-upload bytes sent directly using a server-issued, owner-scoped signed upload URL valid for 60 seconds. Client components handle interactive review and local document processing. |
| Identity | Supabase Auth for email magic links and Google sign-in, preserving both P0 methods. |
| Database | Supabase Postgres, with owner/year constraints and row-level security as specified in ADR 0003. |
| Evidence files | Supabase private Storage, with application encryption and authorised access. File metadata lives in Postgres. |
| PDF reading | pdf.js for embedded text, page positions, previews and rendering scanned PDF pages for local OCR. |
| Scans and photos | Local OCR in a browser worker, using Tesseract.js on images or pages rendered by pdf.js. Its text becomes the input to the same field-extraction flow as text PDFs. |
| AI field extraction | OpenAI API Structured Outputs with a strict schema. The server sends the user-approved, minimised text and validates the response before saving unconfirmed suggestions. |
| Generated PDFs | pdf-lib for rent receipts and the Form 124 preparation summary. |
| Calendar reminders | Downloadable .ics files with stable event identifiers and explicit time zones. |
| Tests | Vitest for schemas, rules, amounts and application logic; Playwright for browser flows, isolation, consent and download behaviour. |

Browser processing uses the selected file in memory. Local OCR and preview do not require AI consent because they send no document content to an external service. The separate upload/privacy gate still applies. Tesseract.js does not read PDFs directly; pdf.js renders scanned pages before OCR. [PDF.js API](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib-PDFPageProxy.html), [Tesseract.js project documentation](https://github.com/naptha/tesseract.js).

File uploads are the sole exception to server-only data access:

1. After local privacy checks, the browser asks the server to authorise an upload. The server verifies the user is logged in, the account is active and the target tax-year workspace/storage folder belongs to that user.
2. The server chooses a new exact object path inside that user's own folder and creates a signed upload URL valid for **60 seconds**. The URL grants upload access to that one path, not general folder or bucket access. The server also manages wrapped file keys and pending document metadata.
3. The browser application-encrypts the accepted file and uploads its bytes directly to private Supabase Storage using that URL. An expired URL requires a fresh authenticated authorisation request.
4. The browser asks the server to finalise the upload. The server rechecks ownership/account status, validates the uploaded object and writes the document metadata; the browser cannot mark an upload complete by writing to the database.

This avoids sending the full 10 MB upload through a Vercel Function. All other reads and writes, including document previews/downloads, storage listing/deletion and database operations, go through authenticated server code. Do not expose storage download URLs or general storage/database clients to the browser. [Vercel function limits](https://vercel.com/docs/functions/limitations).

Implementation detail: Supabase's standard `createSignedUploadUrl` helper documents a **two-hour** lifetime, so it does not meet the 60-second requirement. Use server-side S3-compatible PUT presigning against Supabase Storage with an explicit `expiresIn: 60`, using the established AWS SDK presigner. The storage service must enforce expiry; a browser countdown is insufficient. Signing credentials stay on the server, with the ownership checks described in ADR 0003. [Supabase upload URL lifetime](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl), [Supabase S3 presigning support](https://supabase.com/docs/guides/storage/s3/compatibility), [AWS SDK presigned PUT example](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_s3_code_examples.html).

Use foreground Responses API requests with Structured Outputs and `store: false`; do not create persistent AI conversations or upload evidence to the OpenAI Files API. Handle refusal, incomplete output, timeout and validation failure as extraction failures with retry/manual entry. Schema compliance does not establish factual correctness: every suggested field still requires individual user confirmation. The model identifier and schema/prompt version are configuration recorded with extraction metadata. [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

Text sent to the AI excludes PAN, Aadhaar, passwords and unrelated names/contact details; replace identifiers with local placeholders where context is needed. Consequently, scanned-image support means local OCR followed by AI extraction from text, rather than transmitting page images. This resolves the image-input requirement within the text-only privacy decision.

Use [pdf-lib](https://pdf-lib.js.org/) for generated documents; creating the proof ZIP is a separate archive operation, not a pdf-lib capability. An .ics download does not deliver reminder emails. P1 email reminders additionally need a transactional mail adapter and durable dispatch/retry processing before release.

Service credentials, S3 signing credentials, OpenAI keys and encryption keys remain on the server. Ordinary database requests originate in server code and carry the authenticated user's identity so RLS applies. Demo mode uses isolated synthetic fixtures and makes no real AI, email or private-storage calls. Dependency versions will be pinned when implementation starts; this ADR creates no application code, dependencies or cloud resources.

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
- Upload authorisation must deny unauthenticated requests and another user's folder; expiry and path binding need integration checks. Signed uploads do not permit direct browser reads, metadata edits or deletes.
- Vitest covers pure rules and validation; Playwright must also exercise real authorised/denied requests against a test backend. Mock-only checks cannot demonstrate RLS isolation.
- The architecture narrows the spec's open provider questions. AI retention controls, mail delivery and measured OCR performance still need verification before their respective releases.
