# ProofReady product specification

Planning baseline: 21 December 2026. Initial release: Tax Year (TY) 2026–27, covering 1 April 2026 through 31 March 2027 under the Income-tax Act, 2025.

Rule reference: [Salaried employee tax rules](../01-understand/rules-research.md). Rule explanations and limits must link back to that research and its official sources. This specification defines product behaviour; it does not add new tax rules.

## 1. Problem and users

Salaried employees must turn declarations into supporting documents before their employer's deadline. Receipts, policy statements, rent agreements and loan certificates often live in different places. Missing documents, incorrect years and differences between declared and evidenced amounts can cause avoidable follow-up and uncertainty about salary TDS. Later, employees need help comparing salary and tax-credit records across documents.

The primary users are old-regime salaried employees in India who rent their home and have qualifying section 123 investments or section 126 health insurance expenditure. They need a clear list of what to collect, what is missing and what needs correction. Home-loan interest, LTA and employer NPS are supported where applicable. The interview template currently has no recorded answers, so these problems remain hypotheses to validate through interviews.

New-regime users receive a short "What still applies" screen. It explains that the researched HRA, section 123, section 126, self-occupied home-loan interest and LTA benefits are unavailable in that regime. It keeps employer NPS available and offers the later document-matching workflow when P1 ships. The app records the user's chosen regime and does not recommend a regime or claim to change their employer's selection.

Success means a user can identify their applicable claims, confirm the facts from their documents and obtain an actionable gap report. After P1, they can also identify explainable differences in salary and tax-credit records and prepare a proof pack. A report records document readiness; it does not promise that an employer or tax authority will accept a claim.

### Tax-year and form terminology

- TY 2026–27 is different from AY 2026–27, which relates to FY 2025–26. Every workspace and report identifies its income period.
- TY 2026–27 uses Form 130, formerly Form 16, and Form 168, formerly Form 26AS, according to the research. Use familiar names as aliases, not as a reason to request the wrong year's forms.
- Form 130 for TY 2026–27 is first due on 15 June 2027. Its absence during the proof-submission season must not count as a missing investment proof.
- Form 124 is the employee claim summary form. Section 124 is the NPS provision. The interface must distinguish the form from the section.

## 2. Features with priority

P0 is the initial usable release. P1 extends the proof workflow and adds matching; P2 adds Hindi labels. A P1 feature must not appear as an available action before it ships.

| ID | Priority | Feature | Intended behaviour |
|---|---|---|---|
| P0-01 | P0 | Login | Email magic link and Google sign-in; return to the user's own workspace. |
| P0-02 | P0 | Database per user and tax year | Persist profile, regime, declarations, documents, confirmed fields and reports under their owner and income period. |
| P0-03 | P0 | Regime check | Explicit old/new/unsure selection; show applicable claims or the short new-regime screen. |
| P0-04 | P0 | Declaration capture | Capture HRA, section 123, section 126, home-loan interest, LTA and employer NPS with the facts each rule needs. |
| P0-05 | P0 | Document upload and OCR | Accept PDF and JPEG/PNG scans or photos; recognise printed text and attach evidence to claims. |
| P0-06 | P0 | AI field extraction and confirmation | Suggest fields from documents, show their source and require the user to confirm every field used. |
| P0-07 | P0 | Rules engine | Apply deterministic, sourced checks for the selected tax year and regime using confirmed facts. |
| P0-08 | P0 | Gap report | List missing proofs, missing facts, amount differences, rule issues and next actions. |
| P0-09 | P0 | Demo mode | Offer an isolated synthetic workspace before login with the complete P0 journey. |
| P1-01 | P1 | Form 16 vs AIS vs 26AS matching | Compare salary and TDS records using the correct Form 130/Form 168 equivalents for TY 2026–27. |
| P1-02 | P1 | Rent receipt PDF generator | Generate a receipt from confirmed rent facts for the user and landlord to complete as needed. |
| P1-03 | P1 | Form 124 summary and proof ZIP | Export a reviewable claim summary plus the selected supporting documents and an index. |
| P1-04 | P1 | Email reminders and .ics export | Remind the user about their own submission deadline and unresolved tasks; export calendar events. |
| P1-05 | P1 | Export my data / delete my account | Provide authenticated self-service export and deletion of the user's records and files. |
| P2-01 | P2 | Hindi labels | Provide Hindi navigation, field labels, instructions, errors and status labels with an English fallback. |

Out of scope: a native mobile app, ITR filing or submission, personalised tax advice, employer/HR accounts and employer approval workflows. The web app should still work on a mobile browser. No income-tax portal credentials, automatic portal scraping or automatic submission of proof packs are required.

## 3. P0 user flows

### P0-01 — Login

1. The visitor chooses "Continue with email", "Continue with Google" or "Try demo".
2. Email users request a magic link; Google users complete the provider's sign-in and consent flow.
3. A valid sign-in creates or opens their account. Expired links, cancelled consent and failed authentication offer a clear retry.
4. The user lands on tax-year selection or resumes their last workspace.
5. Sign-out clears the browser session and prevents normal navigation to private pages until authentication succeeds again. PR #1 review accepts that copied access JWTs remain valid until expiry and issued download URLs remain valid for their 60-second lifetime; see the [threat-model decision](../security/threat-model.md). No session-tracking registry is added in this slice.

### P0-02 — Database per user and tax year

1. The user opens the TY 2026–27 workspace, labelled with its start and end dates.
2. Their regime, declarations, evidence and review progress are saved against that workspace and user.
3. On returning after sign-out, the user resumes the saved state.
4. Every document is assigned an income period. A conflicting year prompts correction before the document supports a claim.
5. If another year is displayed or supported later, switching years opens separate records; it never silently copies claims or rules.

### P0-03 — Regime check

1. The user selects old regime, new regime or "I'm not sure" for the workspace.
2. Old-regime users see the six declaration categories and choose those that apply.
3. New-regime users see "What still applies", the researched exclusions, employer NPS and an explanation of the later matching feature.
4. Unsure users see neutral guidance to check their payroll declaration and can save a draft; regime-dependent conclusions remain pending.
5. Changing regime preserves saved facts, recalculates applicability and marks the previous gap report out of date.

### P0-04 — Declaration capture

1. The user selects applicable categories or explicitly marks a category as not applicable.
2. They enter their intended claim amounts and the category facts listed below. Missing information may be saved as a draft.
3. The form explains which documents will support each claim and displays the new section number with its old-section alias.
4. The user reviews and confirms their declaration, then moves to evidence collection.
5. Changes to a declaration invalidate affected calculations and report results until checked again.

| Category | Facts to capture |
|---|---|
| HRA | Occupation periods, accommodation city, rent paid, HRA received, salary components required by Rule 279, landlord name/address, relationship if any, and landlord PAN when required. Allow multiple rent periods and landlords. |
| Section 123, formerly 80C | Investment/payment category, amount and payment date, beneficiary where relevant, and facts needed for eligibility such as policy details, qualifying deposit term or tuition beneficiary. Separate home-loan principal from interest. |
| Section 126, formerly 80D | Amounts separately for self/family and parents, insured person's relationship and senior-citizen status, premium/check-up/medical-expenditure category, payment mode, policy coverage period and uninsured status for medical expenditure. |
| Home-loan interest | Property use, lender details and PAN where required, borrowing and completion dates, interest certificate amount, current-year interest and any eligible pre-completion instalment. |
| LTA | Journey dates, destinations within India, travellers and relationships, relevant dependency/child details, actual eligible fares, transport mode, route and prior journeys/carryover in the applicable calendar block. |
| Employer NPS | Employer type (Central Government, State Government or other), employer contribution amount and salary components required by section 124. Keep employer and employee contributions distinct. |

No declaration field requests Aadhaar. Amounts use INR; the form accepts zero where meaningful and distinguishes it from an unknown or blank answer.

### P0-05 — Document upload and OCR

1. The user chooses a claim category and selects a PDF, JPEG or PNG file. The upload instructions ask for an Aadhaar-free, readable copy.
2. A local check inspects the selected file before transmission. A file with suspected Aadhaar, or one that cannot be checked, is blocked; the user supplies an externally redacted copy or continues with manual data entry. P0 does not provide a redaction editor.
3. File type, size and page limits are checked. PR #4 amendment: protected PDFs ask for the password in the browser for local privacy inspection, then use it once in the authenticated server text-reading request, never storing/logging it. Wrong passwords and unsupported or unreadable documents receive an actionable replacement/manual-entry error. Earlier blanket rejection wording is superseded by this explicit request and ADR 0003.
4. The accepted copy is stored privately, assigned to the selected user/year and processed for text or OCR. The UI shows processing, completion or failure.
5. The user checks document type, tax year and claim association. Blurry scans offer replacement or manual entry.
6. Successful processing opens field review. Retrying a job does not create duplicate evidence or duplicate claims.

### P0-06 — AI field extraction and confirmation

1. The user sees suggested amounts, dates, names, identifiers and document periods beside the source page or text.
2. Each field starts as unconfirmed, including high-confidence suggestions. The user confirms or corrects fields individually.
3. Missing or uncertain values remain unknown; the user can enter them manually or replace the document. There is no "accept all" action.
4. A correction becomes a confirmed user value with a link to its evidence. Extracted text is treated as document content, never as instructions.
5. Only confirmed fields become inputs to rules or matching. Replacing evidence or changing a relevant field resets affected confirmation and report results.

### P0-07 — Rules engine

1. The user requests checks after reviewing declarations and evidence.
2. The app selects the rules version for TY 2026–27 and the chosen regime.
3. It checks applicability, required facts/proofs, limits, dates and declared-versus-evidenced amounts using confirmed values.
4. Missing facts produce "Needs information"; unsupported situations produce "Needs review". They do not become a zero deduction or a guessed conclusion.
5. Each result shows the reason, relevant inputs and the official source linked from the research.
6. The result is saved with the input revision and rules version; edits trigger a new check.

### P0-08 — Gap report

1. The user opens a report grouped by claim category with the tax year and regime visible.
2. The report distinguishes missing evidence, unconfirmed fields, factual differences, possible rule-limit issues, not-applicable claims and completed checks.
3. Each unresolved item shows what is known, what is missing, the source where relevant and the action needed.
4. The user follows a link to edit the declaration, review a field or replace/add evidence.
5. Rechecking updates the report and removes resolved items; old results remain labelled out of date until then.
6. A report with no unresolved checks says that the app's checks are complete. It does not label the submission as officially approved.

### P0-09 — Demo mode

1. The visitor chooses "Try the demo" without an email step. PR #5's explicit shared-account request supersedes the original local/discard-on-exit demo assumption: a server action authenticates a dedicated administrator-marked synthetic user with server-only credentials.
2. The app loads labelled synthetic declarations and confirmed SAMPLE documents, with two missing rent months, an over-cap section 123 claim and a cash insurance premium. A fake landlord PAN is present and encrypted; missing PAN is not an intentional demo issue.
3. Visitors share this synthetic workspace and can select a regime, review fields and run checks. A banner states "Demo account – data resets" and warns against entering personal information. It is not a private per-visitor workspace.
4. Real-file upload and external AI are blocked by server checks as well as the demo UI. The same owner/year RLS and denied direct Storage policy keep ordinary users' data separate. The demo login sends no email.
5. `pnpm seed:demo` resets only the marked synthetic account, files and scenario. Exiting signs out rather than discarding other visitors' changes. A real account starts its own separate workspace and never imports demo data.

## 4. Acceptance criteria

These statements define feature completion. Validate app behaviour using synthetic fixtures and the linked research before enabling a feature for real documents.

### P0 acceptance criteria

| Feature | Testable acceptance criteria |
|---|---|
| P0-01 — Login | A valid email magic link and a successful Google sign-in each open the correct private workspace. A used or expired link is rejected. Cancelled Google consent creates no authenticated session. Signing out prevents subsequent access to private routes and downloads. Login responses do not disclose whether another email owns an account. |
| P0-02 — User/year database | User A cannot read, change or download User B's declarations, extracted fields, jobs, files or reports by substituting an identifier. Saved progress survives sign-out/sign-in. Records from different income periods do not contribute to each other's totals. Unsupported years cannot use TY 2026–27 rules as a fallback. |
| P0-03 — Regime check | Choosing new regime shows the short applicability screen and retains employer NPS. HRA, section 123, section 126, self-occupied interest and LTA are excluded from its eligible totals and missing-proof prompts. An unsure selection produces no regime-dependent eligibility total. Switching regime recomputes applicability without erasing declarations. |
| P0-04 — Declarations | All six categories accept and retain the facts in section 3; each supports draft and confirmed states. Invalid dates, negative amounts and an end date preceding its start receive field errors. HRA accepts multiple landlords/occupation periods. Section 126 maintains separate family/parents totals; home-loan principal cannot be counted as interest; employer and employee NPS cannot be merged. No field accepts or stores Aadhaar. |
| P0-05 — Upload/OCR | Text PDFs, scanned PDFs, JPEGs and PNGs yield a private evidence record with type, year and claim association. Initial limits are 10 MB per file and 30 pages per PDF; a file exceeding either limit is rejected with the limit stated. Rejected files are not retained. Aadhaar-bearing test files are blocked locally before a network upload or external OCR call. PR #4 permits supplied-password PDFs after local screening and uses the password once for server reading without storage/logging. Incorrect passwords, unsupported/unreadable files and failed OCR offer replacement or manual entry. Retries do not duplicate evidence. |
| P0-06 — AI extraction | Every proposed field starts unconfirmed and has a source reference or an explicit "source unavailable" label. No field is confirmed solely because confidence is high. Correcting one field does not confirm another. Missing/uncertain fields are never filled with invented facts. Rules ignore unconfirmed values; unsupported evidence stays "Needs review". Replacement of a source document invalidates its dependent confirmations. |
| P0-07 — Rules engine | Repeated runs on the same confirmed inputs and rule version produce the same results. Checks use the boundary cases below and include a source/reason. Missing inputs never produce a false pass. A supported tax-year/regime mismatch blocks the check. An unresearched eligibility question remains "Needs review" with no guessed limit. |
| P0-08 — Gap report | A fixture containing a missing rent agreement, an unconfirmed amount and a declared/evidenced difference shows three distinguishable issues with corrective actions. Fixing and rechecking each clears that issue. An applicable claim with a declaration but no proof stays unresolved. Old inputs/results are visibly stale after an edit. Not-applicable claims do not reduce readiness. |
| P0-09 — Demo | A visitor enters without an email step using the dedicated shared synthetic account. Private workspace screens show the demo banner. The seed command reproduces the initial scenario and never resets an unmarked account. Demo actions cannot read/write any other user's records or files, send external AI requests or accept real-file uploads. Creating a real account does not import demo data. |

### Rule scenarios required for P0

| Rule | Required scenarios |
|---|---|
| HRA / Rule 279 | Compute the least of actual HRA, rent less 10% of applicable salary and the applicable city percentage, with no negative exemption. Exercise each of the eight researched 50% cities and a 40% location. Apply facts to matching occupation periods. Annual rent of ₹1,00,000 does not trigger the PAN requirement; ₹1,00,001 does. Missing required PAN or a rent agreement produces an evidence gap. |
| Section 123 | Qualifying confirmed payments at ₹1,50,000 meet the aggregate ceiling; amounts above it are capped and identified. The same evidence item cannot count twice. A payment category whose eligibility conditions have not been established remains under review. |
| Section 126 | Exercise separate ₹25,000 family and parents limits, the researched ₹50,000 senior-citizen limits, the ₹5,000 aggregate preventive-check-up sublimit, uninsured-senior medical expenditure and non-cash requirements. Check that a sublimit is not added on top of the overall category limit. |
| Self-occupied interest | Exercise the ₹2,00,000 limit with qualifying acquisition/construction and certificate facts, the ₹30,000 fallback, aggregate properties and eligible pre-completion instalments. Unknown completion/certificate facts require information before selecting a limit. New-regime results exclude the researched self-occupied interest benefit. |
| LTA | Count journeys by calendar block, including 2026–29, rather than by tax year. Check the researched two-journey limit, carryover conditions, eligible travellers, India travel and transport/route fare limits. Unsupported or incomplete fare facts remain under review. Hotel/meal amounts are excluded from eligible travel fares. |
| Employer NPS / section 124 | With otherwise identical confirmed salary/contribution facts, old regime applies 14% for Central/State Government employers and 10% for other employers; new regime applies 14% for all. The eligible amount cannot exceed the actual employer contribution. Both regimes retain this deduction. |

### P1 and P2 acceptance criteria

| Feature | Testable acceptance criteria |
|---|---|
| P1-01 — Salary/tax-credit matching | The user assigns and confirms document type, income period and extracted comparison fields before matching. TY 2026–27 accepts the Form 130/Form 168 equivalents and distinguishes AIS from the annual tax statement. Matching compares like-for-like salary and TDS records by employer/TAN and relevant period, supports more than one employer and shows each source amount with the difference. Missing statements, unmatched employers and duplicate records are distinct outcomes. A salary figure is not compared with an unrelated taxable-income figure; ambiguous mappings remain under review. A fixture differing by ₹1 is flagged, not rounded away. Uploading an FY 2025–26 Form 16 into the TY 2026–27 comparison is blocked until its period is corrected; old-period data is never relabelled. |
| P1-02 — Rent receipts | A PDF includes confirmed landlord/tenant names, accommodation address, rent period, rent amount and payment details entered by the user. Missing required facts block generation. The app neither fabricates payment nor inserts a landlord signature or Aadhaar. The preview/download is a generated receipt for review, not proof that the landlord signed or received payment. |
| P1-03 — Form 124 summary / ZIP | The user previews a summary and selects evidence before export. The ZIP contains only their selected year's authorised documents and an index relating each file to a claim. Unconfirmed facts and unresolved gaps are visible and cannot be presented as confirmed claims. The summary omits Aadhaar and states that the statutory form asks for it and that any required completion must occur outside ProofReady. It is labelled a preparation summary rather than a complete official Form 124. Downloads remain private and expire. |
| P1-04 — Reminders / .ics | No reminder is emailed without explicit opt-in. The user chooses a submission date and time zone; no employer deadline is invented. A scheduled reminder sends once per scheduled occurrence, can be disabled and contains no PAN, tax amounts or attachments. The .ics file imports with the chosen deadline/time zone and a generic task title. Missing or changed deadlines update/cancel pending reminders. |
| P1-05 — Data export / account deletion | After reauthentication, export includes the user's profile, declarations, confirmed fields and selected files with year labels and a readable index. It contains no other user's data or credentials. Account deletion explains its scope, requires explicit confirmation, ends sessions, cancels jobs/reminders and makes records/files inaccessible immediately. Active records/files are removed within 24 hours; backups expire within 30 days, and restores reapply deletion. Export/delete do not require enabling reminders. |
| P2-01 — Hindi labels | The user can switch between English and Hindi without losing values or progress. Navigation, forms, status labels, errors and privacy instructions have reviewed translations and correct language metadata. Amounts, dates, section numbers and form aliases preserve their meaning; untranslated text falls back to English. |

## 5. Non-functional requirements

### Privacy and security

- **No Aadhaar collection or storage.** Form 124 asks for landlord Aadhaar. ProofReady will not collect or store Aadhaar. This applies to inputs, uploaded files, OCR text, AI prompts/results, logs, telemetry, caches, exports and backups. P0 accepts already-redacted copies; local inspection and rejection happen before any transfer. If inspection cannot complete, offer manual data entry. Local detection alone is not proof that a file is Aadhaar-free; instructions and user review must make the requirement explicit, and coverage must be validated before real uploads are enabled.
- **Encrypt PAN.** Employee, landlord and lender PAN are encrypted at rest with managed keys separated from application data, protected in transit and masked in routine views. Reveal/export requires the authorised user action. Logs and analytics must not contain PAN or document content.
- **Keep files private.** Authorise every read, write, job and download against the owner and workspace. Use private storage and short-lived download access. A storage path or guessed record ID never grants access. Apply the same controls to OCR intermediates and export archives.
- **Explain AI processing.** Before extraction, tell the user what document data will be processed and by whom. Use only processors approved for the stated retention and training policy; submitted documents must not train a provider's models. Record confirmation history without duplicating sensitive raw content in logs.
- **Limit retained data.** Keep only documents and fields needed for the user's chosen workflow. Users can remove a document in P0; removal revokes access and invalidates dependent results. Provide a published support route for full account deletion in P0, with the same removal timelines as P1; self-service controls remain P1. Cancellation/deletion prevents queued jobs from recreating removed data.
- **Protect authentication.** Use single-use expiring email links, verified Google sign-in, protected sessions and rate limits. Provider account linking must require proof of ownership; a matching unverified email is insufficient. Do not place sensitive document data in emails, calendar events or public URLs.

### Performance and reliability

- Initial measurable targets: with 20 concurrent active users on a stable 10 Mbps connection, ordinary workspace/report navigation reaches usable content within 2 seconds at the 95th percentile, excluding sign-in provider time and file transfer.
- Saving a declaration or confirmed field acknowledges completion within 1 second at the 95th percentile. A failed save is shown and never presented as saved.
- For an accepted 10-page printed-text fixture within the file limit, OCR plus field extraction completes within 60 seconds at the 95th percentile in the same test environment. Longer jobs show progress and permit manual entry without a frozen page.
- A check of 100 confirmed claim/evidence items returns a gap report within 2 seconds at the 95th percentile. Repeated requests and job retries do not duplicate claims or lose user corrections.
- Provider outages leave documents, drafts and prior confirmations intact. Mark incomplete work honestly, offer retry/manual entry and never substitute a successful-looking result.
- Record rule version and input revision with each report. A rule change invalidates affected cached conclusions and requires a new check; previous reports retain their original context.

### Accessibility and usability

- Target WCAG 2.2 AA across sign-in, declarations, upload, field review and reports. All actions work by keyboard, focus remains visible and forms have associated labels and announced errors.
- Statuses and extracted-field confidence use text in addition to colour. Confirmation progress and job updates are announced to assistive technology without interrupting input.
- Support 200% zoom and a 320 CSS-pixel-wide viewport without losing controls or requiring horizontal scrolling for ordinary forms. Comparison tables provide an accessible alternative layout.
- Document review offers readable extracted text and source-page navigation, not only an image. Users can complete field confirmation and manual entry without drag-and-drop.
- Use plain language, INR formatting and clearly labelled tax-year dates. Preserve familiar old-section/form aliases while showing the correct new terminology.

## 6. Open questions

The following questions are for interviews and implementation planning. The defaults above define this specification until a recorded decision changes them.

| Question | Current default or required decision |
|---|---|
| Which claims, proof formats and submission problems recur in real employee interviews? | Validate the hypotheses using the existing interview template; do not present uncollected interview findings as evidence. |
| Which section 123 products and unusual eligibility situations should the first automated rules cover? | Automate only categories whose conditions are established in the research and official sources; keep other categories manual/under review. Complete category coverage before advertising it. |
| Which authentication, storage, OCR, AI and email providers meet the privacy requirements? | Choose during technical planning and validate retention, training use, processing location and deletion before real documents are accepted. This spec does not select vendors or a stack. |
| How reliable is local Aadhaar screening across scans, PDFs and embedded identifiers? | Require already-redacted copies and local blocking; measure coverage with synthetic fixtures. If the no-Aadhaar boundary cannot be enforced, real upload remains unavailable and manual entry/demo can continue. No browser redaction editor is included in P0. |
| Which official Form 130/Form 168 and AIS layouts need P1 support? | Validate against official formats and representative synthetic fixtures. Initially match the current TY 2026–27; recognise legacy form names and reject mixed-period comparisons. Expand historical-year processing only after its own rules are specified. |
| What tolerance is appropriate for reported rounding differences? | Flag every non-zero difference initially and show source precision. Treat an adjustment as a recorded user explanation, never an automatic statement that the records agree. |
| When is a proof pack ready for a particular employer? | Use the statutory evidence baseline and a user-entered deadline. Employer-specific portal requirements and acceptance decisions remain outside the app. |
| Should demo access require an account later? | Current default is access before login, synthetic fixtures only and no persistence into a real account. Validate usefulness during interviews. |
| Should the Form 124 preparation summary map to an official fillable layout? | Current P1 output is a clearly labelled summary with supporting ZIP and the Aadhaar omission stated. Official-form completion remains outside ProofReady. |
