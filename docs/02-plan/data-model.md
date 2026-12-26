# ProofReady data model

Status: Planned. Date: 21 December 2026.

This describes the eleven application tables for the [product specification](spec.md). It follows the decisions on [stack](../adr/0001-stack.md), [rules as data](../adr/0002-rules-as-data.md) and [privacy](../adr/0003-privacy.md). It is a data dictionary, not a migration. No tables, buckets or application code are created by this document.

## Conventions and ownership

- Postgres owns identifiers and timestamps. `uuid` is used for primary/foreign keys; `timestamptz` records instants in UTC and `date` records tax/payment/journey dates. Display uses the user's IANA time zone, initially `Asia/Kolkata`.
- `profiles.id` is the Supabase Auth user ID. Other tables carry `user_id`, referencing `profiles.id`. Every table has RLS; possession of a UUID never grants access.
- `tax_years` is an owned workspace, not a global calendar lookup. Its initial `label` is `2026-27`, with income dates 2026-04-01 through 2027-03-31. `tax_year_id` always references this workspace UUID, never an assessment-year label.
- All year-scoped tables carry both `user_id` and `tax_year_id`. Enforce `(tax_year_id, user_id)` against the unique `(id, user_id)` of `tax_years`. References between scoped tables include the same owner and year; a foreign UUID cannot link data across users or years.
- Unless stated otherwise, columns are required. `nullable` means unknown/not applicable, not zero. Mutable tables have `updated_at`; `revision` starts at 1 and increments on meaningful changes. Authoritative jobs, confirmations and encryption metadata are written through validated application operations, not arbitrary client patches.
- Every table has `id uuid` primary key and `created_at timestamptz`; `profiles.id` is also its Auth foreign key. These shared columns are additional to each table's dictionary below. Audit events and completed finding records are immutable to the user.

### Money and typed values

**Store amounts in paise as whole numbers.** Monetary columns use Postgres `bigint` with names ending in `_paise`; ₹1,500.25 is `150025`, and ₹1,50,000 is `15000000`. Use non-negative constraints for claims and limits; explicitly named difference columns may be negative. Do not use floating-point rupees, SQL `money` or formatted currency strings for persisted amounts.

TypeScript uses integer/BigInt arithmetic. API transport represents a Postgres `bigint` as a base-10 integer string where necessary to preserve precision; parsing restores an integer before calculation or persistence. User rupee input is parsed as a decimal string, not multiplied as a floating-point number. Amounts with more than two decimal places require correction rather than silent rounding.

Amounts belong in typed monetary columns, including on `extracted_fields`. General JSON metadata/details carry no monetary amounts or raw identifiers. Rule parameters are integer paise in the versioned YAML, and findings store monetary observations in their dedicated columns.

### Encrypted values and references

PAN columns store application ciphertext and a key version, plus only `pan_last4` for display. The encrypted envelope includes its algorithm, nonce and authentication tag; never store the unencrypted key. For typed extracted PAN, its JSON value is an encrypted envelope with a last-four representation, never a plaintext PAN string. No table has an Aadhaar or PDF-password column, and neither may hide in JSON/text fields.

Opaque reference arrays/JSON contain IDs, revisions and safe structural metadata only. Validate every referenced document/field in the same transaction against owner/year membership, including on deletion. Ordinary foreign keys do not enforce array-element or JSON references: implement explicit constraint validation for these lists. Composite foreign keys apply to the ordinary ID columns. This keeps the initial model to the eleven requested tables while allowing one proof to support multiple declarations.

## 1. profiles

One row per Supabase Auth user. Auth remains the source of verified email and linked Google identity; do not copy provider tokens, magic-link tokens or credentials here.

| Column | Type | Meaning / constraints |
|---|---|---|
| `display_name` | text, nullable | User's preferred display name. |
| `locale` | text | `en` initially; `hi` when P2 labels ship. |
| `timezone` | text | Valid IANA zone; default `Asia/Kolkata`. |
| `pan_ciphertext` | bytea, nullable | Employee PAN encrypted by the application before the write. |
| `pan_last4` | char(4), nullable | Only the last four characters; never a PAN lookup key. |
| `pan_key_version` | text, nullable | Identifies the server-managed encryption key version; no secret material. |
| `email_reminders_enabled` | boolean | Default false; explicit reminder opt-in. |
| `account_status` | text | `active` or `deleting`; jobs and access are denied while deleting. |
| `deletion_requested_at` | timestamptz, nullable | Account-deletion request time. |
| `purge_after` | timestamptz, nullable | Active-data removal deadline, at most 24 hours after request. |
| `updated_at` | timestamptz | Last profile change. |

PAN ciphertext, key version and last four are either all present or all null. The owner can read the safe profile projection; sensitive writes pass through the app's encryption boundary.

## 2. tax_years

One workspace per user and tax-year label. Unique `(user_id, label)` and `(id, user_id)`; the tax-year period and allowed ruleset come from the supported-year catalogue in application code, not arbitrary user input.

| Column | Type | Meaning / constraints |
|---|---|---|
| `user_id` | uuid | Workspace owner. |
| `label` | text | Income tax year, initially `2026-27`. |
| `starts_on` | date | Inclusive start of income period. |
| `ends_on` | date | Inclusive end; not before `starts_on`. |
| `regime` | text | `old`, `new` or `unsure`. |
| `regime_confirmed_at` | timestamptz, nullable | User confirmation of their selected regime; null when unsure. |
| `regime_revision` | integer | Changes when the selected regime/confirmation changes. |
| `ruleset_version` | text | Explicit selected published version, initially a released TY 2026–27 version. |
| `submission_deadline_at` | timestamptz, nullable | User-entered employer deadline; no invented default. |
| `deadline_timezone` | text, nullable | Zone in which the user supplied the deadline. |
| `content_revision` | bigint | Increments on changes affecting checks/matching; used to detect stale runs. |
| `updated_at` | timestamptz | Last workspace change. |

No fallback to current-year rules for unsupported periods. The regime confirmation also becomes a confirmed workspace fact for the pure engine; workspace metadata does not authorise reading draft claim values.

## 3. declarations

One row per claim item or occupation period, with multiple items allowed within a category. `landlords` supplies landlord identity; confirmed facts supply rule inputs.

| Column | Type | Meaning / constraints |
|---|---|---|
| `user_id`, `tax_year_id` | uuid | Owner and workspace. |
| `category` | text | `hra`, `section_123`, `section_126`, `home_loan_interest`, `lta` or `employer_nps`. |
| `label` | text | Short, sanitised user label. |
| `declared_amount_paise` | bigint, nullable | User's intended amount; non-negative. Draft values are not engine inputs. |
| `monthly_rent_paise` | bigint, nullable | HRA monthly rent; whole paise, no monetary values in JSON. |
| `salary_paise` | bigint, nullable | Section 124 qualifying salary for employer NPS; whole paise. |
| `period_start`, `period_end` | date, nullable | Occupation/payment/claim period; validate appropriate category boundaries. |
| `landlord_id` | uuid, nullable | Composite FK to a landlord of the same owner/year; only for HRA. |
| `details` | jsonb | Category schema for non-monetary facts: city, employer type, payment mode, relationship, policy/journey/completion dates, etc. No raw PAN or free-form financial payload. |
| `lender_pan_ciphertext` | bytea, nullable | Application-encrypted lender PAN for a housing claim. |
| `lender_pan_last4` | char(4), nullable | Display-only lender PAN suffix. |
| `lender_pan_key_version` | text, nullable | Encryption key version; same all-present/all-null constraint. |
| `evidence_document_ids` | uuid[] | Confirmed supporting documents; default empty. Validate every element in owner/year scope. |
| `status` | text | `draft`, `confirmed` or `not_applicable`; does not override regime eligibility. |
| `confirmed_at` | timestamptz, nullable | Completion of applicable manual-field review. |
| `revision` | integer | Source revision used by confirmations. |
| `updated_at` | timestamptz | Last declaration change. |

The adapter obtains individual confirmed manual values from `extracted_fields`; it never passes `details` or the draft amount directly to rules. HRA salary components, insurance subamounts and other monetary components each use amount fields there. The same document may appear in several evidence lists; its amounts are not automatically summed more than once.

PR #3 adds the two typed draft components above, caps them at JavaScript's safe integer range and restricts them to their corresponding categories. The server derives HRA metro classification from the Rule 279 city list; it accepts no caller-supplied metro flag. Edits use optimistic revisions, clear declaration confirmation and invalidate dependent confirmed fields/rule runs. Draft health items record beneficiary, senior status, payment kind/mode; LTA records each journey separately. No calculation or declaration save implicitly confirms a tax fact.

## 4. landlords

One landlord per owner/year identity. Occupation periods and rent amounts belong to declarations and confirmed fields, so one landlord can support several rent periods.

| Column | Type | Meaning / constraints |
|---|---|---|
| `user_id`, `tax_year_id` | uuid | Owner and workspace. |
| `name` | text | Landlord name. |
| `address` | jsonb | Typed postal-address fields only. |
| `relationship` | text, nullable | Relationship if any; distinguish unknown from a confirmed `none`. |
| `pan_ciphertext` | bytea, nullable | Application-encrypted landlord PAN. |
| `pan_last4` | char(4), nullable | Only last four characters for display. |
| `pan_key_version` | text, nullable | Encryption key version. |
| `revision` | integer | Source version; relevant edits invalidate dependent confirmations. |
| `updated_at` | timestamptz | Last landlord change. |

PAN is optional on drafts; the rule determines when it is required from confirmed rent facts. Do not infer uniqueness from the last four. There is deliberately no landlord Aadhaar column.

## 5. documents

Metadata for private encrypted evidence and generated artifacts. Supabase Storage holds encrypted bytes; no database BLOB of the PDF/image is needed. PR #4 explicitly retains page text only in an application-encrypted envelope for review and future statement matching.

| Column | Type | Meaning / constraints |
|---|---|---|
| `user_id`, `tax_year_id` | uuid | Owner and workspace. |
| `kind` | text | Supporting proof, `form_130`, `ais`, `form_168`, recognised legacy `form_16`/`form_26as`, generated receipt/summary/ZIP or data export. |
| `origin` | text | `uploaded` or `generated`; ZIP/export formats cannot enter through evidence upload. |
| `display_name` | text | Sanitised filename/label, without identifiers; object path never uses the original name. |
| `storage_bucket`, `storage_path` | text | Private bucket and opaque owner/year/document object path; unique pair. No signed URL is stored. |
| `mime_type` | text | Confirmed content type; uploaded proof accepts PDF/JPEG/PNG only. |
| `size_bytes` | bigint | Non-negative original file size; uploaded proof limit 10 MB. |
| `page_count` | integer, nullable | PDF page count, at most 30 for uploaded proof; image is one page. |
| `content_digest` | text | Digest for integrity/duplicate checks within the same user; no global deduplication lookup. |
| `file_envelope` | jsonb | Wrapped file key, wrapping-key version, algorithm, nonce/tag and envelope version. No plaintext file key. |
| `text_envelope` | jsonb, nullable | PR #4: application-encrypted page text, including local OCR; no plaintext source transcript in JSON. Bound to owner/year/document. |
| `extraction_run_id` | uuid, nullable | PR #4: generation token for preventing late/retried jobs from replacing newer results. |
| `extraction_completed_at` | timestamptz, nullable | PR #4: last successfully committed reading/extraction time. |
| `income_period_start`, `income_period_end` | date, nullable | Detected/entered period, pending confirmation; must not silently change workspace. |
| `classification_confirmed_at` | timestamptz, nullable | Confirmation of kind, income period and evidence association. |
| `status` | text | `uploading`, `awaiting_consent`, `extracting`, `needs_review`, `ready`, `failed` or `deleting`. `ready` never confirms individual fields. |
| `extraction_method` | text, nullable | `pdf_text`, `local_ocr`, `manual` or `generated`. |
| `ai_consent` | jsonb, nullable | Notice version, document revision, minimised-text digest, granted time and optional revoked time. No text or identifiers. |
| `extraction_model`, `extraction_schema_version`, `prompt_version` | text, nullable | Actual configuration used for a completed AI extraction. |
| `revision` | integer | Immutable content version; replacement creates a new revision and consent boundary. |
| `error_code` | text, nullable | Allowlisted processing error, not a raw exception/body. |
| `expires_at` | timestamptz, nullable | Cleanup deadline for generated temporary exports. |
| `upload_expires_at` | timestamptz, nullable | PR #1 review: server-owned two-hour pending-upload reservation deadline. |
| `uploaded_at` | timestamptz, nullable | PR #1 review: set only after server type/size/hash verification. |
| `updated_at` | timestamptz | Last lifecycle change. |

Reject Aadhaar-bearing or unscreenable files before upload; do not create an evidence row containing rejected contents. PR #4 permits supplied-password PDFs after local screening, then uses the password once for server reading without storing/logging it. A failed transfer may leave only safe lifecycle metadata and must clean up its orphan object/key envelope. Store the current consent on the document and historical grant/revocation events in `audit_log`. AI dispatch checks that the consent digest and revision match the actual minimised text. Extraction retries require fresh document consent.

PR #1 review supersedes the initial document-write policy: owner SELECT remains under RLS, but INSERT/UPDATE/DELETE are server-only so verification cannot be forged. Added states `pending_upload` and `uploaded` distinguish a two-hour reservation from a verified transfer; neither confirms document classification or extracted fields. The server owns the canonical path, expected type/size/hash and wrapped file key. Downloads are signed for 60 seconds after ownership and verified-state checks.

PR #3 adds uploaded kinds `rent_receipt`, `rent_agreement`, `insurance_premium`, `section_123_proof`, `home_loan_certificate` and `lta_proof`. A partial unique index enforces one active digest per owner/year, excluding failed/deleting reservations. `upload_expires_at` is recorded after signing plus a safety margin. Deletion retains a blocking tombstone until that deadline; the owner can explicitly clean expired pending/failed/deleting objects and metadata in batches. File dates in the current listing mean the labelled upload/creation date, not an inferred payment date.

Infrastructure addition: `proofready_private.magic_link_requests` stores `id uuid`, `created_at timestamptz`, `email_hash text` and `ip_hash text`, with RLS and no anonymous/authenticated table grants. Only the service-role limiter RPC can consume the atomic 3/email/15-minute and 10/IP/hour sliding windows. Digests are keyed HMACs, not raw email/IP. This is not a twelfth user-owned tax-data table; it is private abuse-control infrastructure.

## 6. extracted_fields

One revision of a typed fact, whether suggested from a document or entered manually. Only a current, individually confirmed revision may enter the rules/matching adapter. For manual declaration/landlord/workspace values, keep source references just as for AI suggestions.

| Column | Type | Meaning / constraints |
|---|---|---|
| `user_id`, `tax_year_id` | uuid | Owner and workspace. |
| `logical_field_id` | uuid | Stable identity across corrections. |
| `revision` | integer | Unique `(user_id, tax_year_id, logical_field_id, revision)`. |
| `supersedes_id` | uuid, nullable | Composite FK to previous revision of the same field. |
| `superseded_at` | timestamptz, nullable | Prior revision is no longer current. |
| `document_id` | uuid, nullable | Source document of the same owner/year; null for manual facts. |
| `declaration_id` | uuid, nullable | Associated claim item; null for standalone statement/workspace facts. |
| `landlord_id` | uuid, nullable | Related landlord where applicable, in the same scope. |
| `field_key` | text | Allowlisted semantic field such as declared amount, evidenced premium, rent period or employer NPS contribution; separates declared intent from evidence. |
| `source_kind` | text | `manual`, `pdf_text`, `local_ocr` or `ocr_ai`; not a claim of correctness. PR #4 distinguishes offline OCR from AI extraction. |
| `source_revision` | integer | Document/declaration/landlord/regime revision for this fact, selected by its field schema. |
| `source_location` | jsonb, nullable | Page number/text offsets/bounding box or manual field path; no raw snippet. |
| `value_type` | text | `amount_paise`, `text`, `date`, `boolean`, `integer` or `pan`. |
| `suggested_amount_paise`, `confirmed_amount_paise` | bigint, nullable | Separate proposed and confirmed monetary values; no monetary value in JSON. |
| `suggested_value`, `confirmed_value` | jsonb, nullable | Typed non-monetary scalar; PAN uses an encrypted envelope and last-four suffix. |
| `confidence` | text, nullable | `high`, `medium`, `low` or `unknown`; never confirms a value. |
| `review_status` | text | `pending`, `confirmed` or `rejected`. |
| `confirmed_at`, `confirmed_by` | timestamptz / uuid, nullable | Explicit review time and authenticated owner; set together. |
| `invalidated_at` | timestamptz, nullable | Source change/removal means the field cannot be used for new checks. |
| `updated_at` | timestamptz | Review/lifecycle change. |

Only the appropriate typed value columns may be populated. Confirmation requires a complete valid value and owner action; a pending field has no confirmed value. A confirmed field cannot be silently overwritten: a correction appends a new revision and supersedes the old one. References from previous runs keep the historical revision until deletion policy removes it. At most one unsuperseded revision exists for a logical field. Reject unknown JSON keys and sensitive data in ordinary text values.

## 7. rule_runs

One execution against an explicit ruleset and a fixed set of confirmed inputs. Pure engine execution is separated from persistence/job state.

| Column | Type | Meaning / constraints |
|---|---|---|
| `user_id`, `tax_year_id` | uuid | Owner and workspace. |
| `ruleset_version`, `ruleset_digest` | text | Exact released YAML version/content identity. |
| `engine_version` | text | Engine build/version used for replay. |
| `input_revision` | bigint | Workspace content revision captured at start. |
| `regime` | text | Confirmed `old`/`new` snapshot; unsure cannot produce regime-dependent results. |
| `confirmed_field_refs` | jsonb | Immutable list of field revision IDs and evidence/classification revisions used. All belong to this owner/year. No raw values or PAN copies. |
| `report_cards` | jsonb | PR #5: up to six area summaries with declared/proved/allowed/shortfall in whole paise, nullable for unknowns, plus readiness status and explicit non-claim flag. Server Zod validation rejects unsafe or fractional paise. No source text or identifiers. |
| `status` | text | `queued`, `running`, `completed`, `failed` or `stale`. |
| `idempotency_key` | text | Unique within owner/year for an intentional execution/retry. |
| `started_at`, `finished_at` | timestamptz, nullable | Execution timing. |
| `error_code` | text, nullable | Sanitised failure category. |
| `updated_at` | timestamptz | Lifecycle change only after input capture. |

The adapter reloads referenced confirmed field revisions and derives only minimum facts, such as confirmed PAN presence, for the engine. It does not decrypt PAN into a rule input. Revisions prevent later corrections from changing a historical run's meaning. A source deletion can remove historical inputs; such runs are invalidated and cannot be presented as replayable.

PR #5 saves a run, findings and a `rules_executed` audit event in one owner/RLS-scoped transaction. A workspace revision is captured before row reads, checked after reads and compared again under a database lock when saving. Confirming/correcting/deleting any extracted field invalidates previous reports. Reference lists are validated on insertion or when rewritten, not when a historical run is merely marked stale after source deletion. Cached cards are hidden when revision, regime or rules digest changes. Manual eligibility facts use individually confirmed `report.*` fields linked to the declaration revision; corrections append/supersede field revisions. Changing landlord facts resets linked declarations to draft.

## 8. findings

One immutable engine finding per rule/subject within a run. A later fix creates a new run and new findings rather than rewriting the prior result.

| Column | Type | Meaning / constraints |
|---|---|---|
| `user_id`, `tax_year_id` | uuid | Owner and workspace. |
| `rule_run_id` | uuid | Composite FK to run of the same owner/year. |
| `rule_id` | text | Stable ID from the pinned YAML ruleset. |
| `subject_key` | text | Stable category/item identifier; unique `(rule_run_id, rule_id, subject_key)`. |
| `declaration_id`, `document_id` | uuid, nullable | Affected claim/proof where applicable; same scope. |
| `outcome` | text | `pass`, `gap`, `needs_information`, `needs_review` or `not_applicable`. |
| `severity` | text | `info`, `warning` or `error`. |
| `message`, `fix` | text | Sourced explanation and next action; no sensitive interpolation. |
| `source_url`, `source_reference` | text | Official supporting link and legal locator copied from the pinned rule. |
| `observed_amount_paise`, `limit_amount_paise` | bigint, nullable | Non-negative monetary context where the check has enough confirmed facts. |
| `difference_amount_paise` | bigint, nullable | Signed difference with the comparison direction stated in the finding. |
| `evidence_refs` | jsonb | Referenced confirmed field/document IDs and revisions only. |

A gap is resolved when a fresh current run no longer reports it. A stale run's findings are visibly historical, never the current readiness state. Users cannot dismiss a numerical difference into a pass by changing a finding directly.

## 9. reconciliations

P1: one comparison row per employer, period and comparable metric, grouped into a matching run. The documents identify the correct Form 130/Form 168 versus legacy form periods; AIS is a distinct source.

| Column | Type | Meaning / constraints |
|---|---|---|
| `user_id`, `tax_year_id` | uuid | Owner and workspace. |
| `comparison_group_id` | uuid | Groups rows from one matching operation. |
| `matcher_version` | text | Comparison logic version. |
| `input_revision` | bigint | Captured workspace revision. |
| `document_ids` | uuid[] | Same-owner/year source documents, with kind and period confirmed. |
| `confirmed_field_ids` | uuid[] | Exact field revision IDs used; no unconfirmed facts. |
| `employer_tan` | text, nullable | Confirmed TAN used for employer alignment, not PAN. |
| `period_start`, `period_end` | date | Comparable income/tax period. |
| `metric` | text | `gross_salary`, `taxable_salary`, `tds_deducted` or `tds_deposited`; compare only an established equivalent on each source. |
| `certificate_amount_paise`, `ais_amount_paise`, `statement_amount_paise` | bigint, nullable | Non-negative amounts; null means source absent or not comparable, not zero. |
| `ais_difference_paise`, `statement_difference_paise` | bigint, nullable | Source amount minus certificate amount; signed. |
| `status` | text | `matched`, `mismatch`, `missing_source`, `needs_review` or `stale`. |
| `user_explanation` | text, nullable | User explanation without changing confirmed source amounts or forcing a match. |
| `updated_at` | timestamptz | Matching/review lifecycle change. |

Any non-zero confirmed difference is initially a mismatch. A missing/ambiguous employer or source mapping stays under review. Editing/replacing inputs invalidates the group. Array membership and reference revisions require the same explicit transactional validation described above.

## 10. reminders

P1: one scheduled occurrence per channel. .ics export creates an event; it does not itself send an email. Obtain the recipient from the account's verified Auth identity at dispatch.

| Column | Type | Meaning / constraints |
|---|---|---|
| `user_id`, `tax_year_id` | uuid | Owner and workspace. |
| `declaration_id`, `finding_id` | uuid, nullable | Optional task context, with same owner/year checks. |
| `channel` | text | `email` or `ics`. |
| `title` | text | Generic allowlisted task title; no PAN, claim amounts or sensitive document names. |
| `scheduled_at` | timestamptz | User-selected occurrence time, stored in UTC. |
| `timezone` | text | Event's IANA zone, retained if profile zone changes. |
| `consented_at` | timestamptz, nullable | Explicit email permission reference; email also requires current profile opt-in. |
| `status` | text | `scheduled`, `sending`, `sent`, `exported`, `cancelled` or `failed`. |
| `delivery_key` | text | Stable deduplication key, unique for this occurrence/channel. |
| `attempt_count` | integer | Non-negative delivery attempts. |
| `sent_at`, `cancelled_at` | timestamptz, nullable | Actual dispatch/cancellation times. |
| `ics_uid` | text, nullable | Stable calendar UID; contains no personal identifier. |
| `ics_sequence` | integer | Event update counter; default 0. |
| `error_code` | text, nullable | Sanitised delivery failure. |
| `updated_at` | timestamptz | Last reminder state change. |

Use a dispatch lease and stable provider idempotency key when retrying; a database status flag alone cannot guarantee exactly-once email delivery. Deadline changes cancel/reschedule unsent occurrences; consent withdrawal/account deletion stops dispatch. .ics updates reuse the UID and increment sequence.

## 11. audit_log

Server-appended events for the owner to inspect/export. RLS permits owner reads and denies direct client insertion, updates and deletion. The account-deletion process is an explicit exception to removal restrictions.

| Column | Type | Meaning / constraints |
|---|---|---|
| `user_id` | uuid | Data owner; remains required for system/worker events. |
| `tax_year_id` | uuid, nullable | Workspace context; null for account-wide events. |
| `actor_type` | text | `user`, `worker` or `system`. |
| `actor_user_id` | uuid, nullable | Verified user actor; background execution uses null and its actor type. |
| `event_type` | text | Allowlisted event, e.g. consent grant/revocation, field confirmation, rules execution, export request or deletion request. |
| `entity_type` | text | Type of affected record. |
| `entity_id` | uuid, nullable | Non-authorising reference; historical entity may later be removed. |
| `request_id` | uuid | Correlation/idempotency identifier; no session token. |
| `metadata` | jsonb | Allowlisted codes, revisions, counts and consent-notice versions only. No field values, filenames, raw OCR, prompts, PAN, Aadhaar, passwords, secrets or signed links. |

No `updated_at` is needed. Events cannot retain an undeclared copy of removed data. Account deletion removes the user's audit records along with other personal records.

## Integrity, access and lifecycle

- Add unique composite identities `(id, user_id, tax_year_id)` on scoped parent tables for child foreign keys. Index owner/year filters, pending reminder schedules and run/finding relationships; do not index decrypted PAN.
- RLS applies to all eleven tables. Owners read their rows; validated app operations govern profile/claim/file/confirmation writes. Engine results, reconciliation calculations and audit events are server-written. Administrative workers are narrowly authorised and check the owner/year/account state even if their database role bypasses RLS.
- Use a fixed, validated mapping between a field key, its source and its typed value. Unknown fields or invalid values cannot be promoted to confirmed. Updating meaningful declarations, landlord facts, regime or evidence invalidates dependent confirmations/runs and increments workspace `content_revision` transactionally.
- Deleting a document removes the private object/wrapped key, its extracted values and evidence-list references; invalidate affected runs, findings and comparisons. Retain only safe lifecycle metadata needed to complete cleanup. Foreign keys/constraints must not silently reassign evidence to another claim or year.
- A data export uses a generated `documents` artifact per workspace plus an account-level index delivered together, including profile and audit data. It includes every requested owner record/file; structured PAN remains represented by ciphertext/last four. No new permanent export job table is required for this planning model.
- Account deletion first marks the profile `deleting`, revokes sessions and disables key access. Cancel reminders/jobs, remove Storage objects/artifacts, delete owned application records and finally the Auth user. Use the spec's 24-hour active-data/30-day backup deadlines. Keep only the temporary operational deletion manifest described in ADR 0003 outside the restored dataset, so deletions can be reapplied before exposing restored data; it is purged when the affected backups expire.
- Demo data lives in isolated synthetic fixtures, not these production tables. No anonymous RLS policy grants demo visitors access to real records.

## Validation scenarios for implementation

Verify direct read/insert/update/delete attempts across two users and two workspaces, including forged parent references and array elements. Verify ₹1,500.25 round-trips as `150025` without floating-point drift; unknown is distinct from zero; only signed difference columns accept negative amounts. Verify encrypted PAN and files never leave plaintext copies in JSON/logs, UI uses last four, AI calls require matching consent, signed links expire after 60 seconds, corrected fields invalidate runs, and deletion removes Storage objects as well as rows. These are future implementation checks; no migrations or tests are introduced by this documentation commit.
