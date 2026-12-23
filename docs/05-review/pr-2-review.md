# PR 2: TY 2026-27 rules-engine correctness review

23 December 2026. Branch: `feat/rules-engine`. Scope: branch versus `main`,
checked against [rules-research.md](../01-understand/rules-research.md) and its
official Act/Rules links. Initial implementation: `78f0bf5`; original tests: `309c245`.
This is a strict self-review, not an independent tax professional's sign-off.

Outcome: **7 accepted findings fixed (3 high, 4 medium); no findings rejected.**
No original test expectations or statutory limits changed. New regression tests
cover the fixes. Locations below refer to `78f0bf5`, before correction.

## Findings and decisions

| ID | Severity | File and line | Finding | Decision | Reason and fix |
|---|---|---|---|---|---|
| R1 | High | `packages/rules/src/input.ts:34` | Different claim IDs could repeat an area and receive its ceiling independently. | Accepted | Reject duplicate areas before evaluation in either regime. One aggregate declaration per area prevents resetting section 123/126 and other caps; investments/payments remain child facts. |
| R2 | High | `packages/rules/src/claims.ts:55` | Pre-completion interest could be included after its five-year instalment window. | Accepted | Section 22(1)(c) allows the completion year and four following years. Check the completion tax year; contradictory expired instalments need review. Test both the fifth eligible year and first expired year. |
| R3 | Medium | `packages/rules/src/health.ts:64` | Full categories could cause a spurious check-up allocation review even when every allocation produced the same allowance. | Accepted | Compare extrema of possible allocations within section 126 ceilings. Require review only if allocation changes the result; never add the check-up sublimit on top. |
| R4 | Medium | `packages/rules/src/health.ts:9` | Medical eligibility could pass despite insurance payments for the same supposedly uninsured beneficiary. | Accepted | Apply beneficiary-specific insurance-conflict checks to item eligibility as well as category totals. Conflicting facts require review; insurance for a different beneficiary is not a conflict. |
| R5 | Medium | `packages/rules/src/startup.ts:10` | The exported startup ruleset was mutable despite its version label. | Accepted | Deep-freeze the loaded snapshot and nested parameters, preventing accidental silent limit changes. Caller-supplied rulesets are validated separately on every evaluation. |
| R6 | High | `packages/rules/src/engine.ts:75` | A low annual-rent total could hide the PAN threshold even when confirmed monthly rent already exceeded it. | Accepted | Known current-year period payments are a lower bound. Do not edit the annual declaration, double-count duplicate months or include other years. Keep the strictly-greater-than comparison. |
| R7 | Medium | `packages/rules/src/lta.ts:15` | Arbitrary ID sorting could decide which same-day journey was first for carryover. | Accepted | Rule 278 requires the first qualifying journey, not the first ID. Same-day carryover chronology needs review; test IDs on either side of the regular journey. |

Fix commit message: `fix(rules): close tax correctness review gaps [stage:review]`.
Tests: [review-regressions.test.ts](../../packages/rules/src/__tests__/review-regressions.test.ts).

## Every-rule comparison with the research

The [Act](https://www.incometaxindia.gov.in/documents/d/guest/income_tax_act_2025_as_amended_by_fa_act_2026-pdf)
and [Rules](https://www.incometaxindia.gov.in/documents/d/guest/en-notified-it-rules-2026-20-03-2026-pdf)
below are the official sources already linked in the research and YAML. All
rupee limits are represented as whole paise in YAML. Evidence readiness checks
are product checks, not invented independent statutory eligibility requirements.

| Rule ID | Research / new-law reference | Verified handling |
|---|---|---|
| `regime.input-contract` | TY context; section 202 | Only TY 2026-27. Missing context remains unknown. Reject invalid/unconfirmed envelopes, dates, duplicate areas and negative/fractional/unsafe monetary values. No year fallback. |
| `regime.old-only` | Section 202(2) | New regime excludes HRA, section 123, section 126, LTA and self-occupied interest. Allowed zero; no downstream proof demands for those claims. |
| `regime.employer-nps` | Sections 124(1)-(2), 202(2) | Employer contribution retained in both regimes. Availability alone is not a calculated deduction. |
| `hra.exemption` | Section 11, Schedule III Sl. No. 11; rule 279 | Least of actual HRA, rent less 10% of qualifying salary, and city percentage of the same period's salary; floor zero. 50%: Mumbai, Kolkata, Delhi, Chennai, Hyderabad, Pune, Ahmedabad, Bengaluru. 40% elsewhere, including neighbouring cities. Salary/qualifying DA is confirmed, not gross pay. |
| `hra.landlord-pan` | Rule 205; Form 124 note 3 | Required strictly above Rs 1,00,000 = 10,000,000 paise, not at equality. Test one rupee/paise above, multiple landlords and contradictory totals. Read presence/validity flags, not raw PAN. |
| `hra.monthly-proofs` | Rule 205; product readiness policy | Receipt OR payment proof for each claimed month. Unknown facts remain unknown. Another month's evidence cannot fill the gap; no promise of employer acceptance. |
| `hra.landlord-relationship` | Rule 205 / Form 124 | Explicit relationship or none; family relationship alone does not deny HRA. No Aadhaar fact is accepted. |
| `hra.rent-agreement` | Form 124 annexures | Separate evidence gap, not a mathematical alteration to exemption. |
| `sec123.cap` | Section 123 / Schedule XV | One aggregate Rs 1,50,000 = 15,000,000 paise ceiling, also constrained by qualifying amounts and declaration. Equality passes; one rupee/paise above is capped and flagged. |
| `sec123.eligibility` | Section 123 / Schedule XV | Scheme-specific eligibility must be confirmed. Unknown is not a pass; false eligibility is excluded. A scheme name is insufficient. |
| `sec123.distinct-evidence` | Section 123; duplicate safeguard | Reused evidence requires review and cannot yield a final double-counted allowance. |
| `sec126.category-limits` | Section 126(2)-(8) | Separate Rs 25,000 family and parents ceilings; Rs 50,000 where qualifying insurance covers a senior citizen in that category. Both higher categories can total Rs 1,00,000. Uninsured-senior medical spend shares the respective Rs 50,000 ceiling, not an extra allowance. |
| `sec126.checkup-cap` | Section 126(3)-(4) | One Rs 5,000 = 500,000 paise combined sublimit inside the category limits; not per category or on top. Unconfirmed allocation requires review only when it affects the result. |
| `sec126.payment-mode` | Section 126(9) | Cash permitted for preventive check-ups only. Cash insurance, CGHS and medical expenditure are excluded from category allowance. |
| `sec126.medical-eligibility` | Section 126(2)(c)-(d), (4), (7) | Confirmed uninsured senior citizen; beneficiary-specific conflict checks and shared category ceiling. |
| `home-loan.self-occupied-limit` | Sections 21(6), 22(1)(b)-(c), (2), (5) | Rs 2,00,000 qualifying aggregate or Rs 30,000 fallback. Higher cap needs acquisition/construction, completion within five years from borrowing tax-year end and certificate. Exact deadline included; next day excluded. Pre-completion instalment stays within the cap and its five-year window. Multiple fallback loans do not reset Rs 30,000. |
| `home-loan.lender-certificate` | Section 22(2)(a)(ii), (4); rule 205 | Known absence raises an evidence gap and selects the researched fallback; unknown status needs information, not an assumed fallback. Let-out property is unsupported here, not a self-occupied fallback. |
| `lta.journey-limit` | Rule 278(2)-(4) | Two regular journeys in calendar 2026-29, not per tax year. Confirmed qualifying carryover must be the first journey in calendar 2026 and does not consume a regular slot. Ambiguous chronology is not guessed. |
| `lta.travel-cost` | Rule 278(1) | Actual eligible travel fare, capped by confirmed shortest-route/class fare, actual allowance and declaration. Exclude hotels, meals and sightseeing. Earlier-TY journeys consume block slots without adding this TY's fare. |
| `lta.eligibility` | Schedule III Sl. No. 8 / Note 2; rule 278(1), (5)-(6) | India travel and eligible travellers must be confirmed, including dependency and child exceptions. Missing facts need information. |
| `employer-nps.cap` | Sections 124(1)-(2), (13)(b), 202(2) | Other employers: 10% old / 14% new. Central/State Government: 14% both. Cap by actual employer contribution and declaration; do not add employee contributions. Salary includes qualifying DA, not other allowances/perquisites. |
| `proofs.tax-year` | Rule 205; claim payment/period conditions | Inclusive event dates 1 April 2026 through 31 March 2027. Later certificate issue date does not invalidate an in-year payment. Statutory prior-year allocations need review, not blanket rejection. |
| `proofs.shortfall` | Rule 205; product readiness comparison | Proved strictly below declared is a gap, including one paise. Unknown is not zero. Evidence support differs from legal allowance; this comparison calculates no deduction. |

## Rounding, purity and scope

- Percentages use exact BigInt numerators over 100. Sum exact HRA period results
  before conversion; never round each period. A remaining fraction affecting the
  allowance needs review, not invented rounding. An unbinding fractional cap
  does not require rounding.
- Non-negative safe integer paise are required. BigInt avoids intermediate
  precision loss; an unrepresentable number result needs review.
- Startup reads local YAML. The separate evaluator entry point has no file,
  network, database or ambient-clock access. Zod rejects missing/unofficial
  source links, unsupported operations, invalid parameters and wrong contracts.
- This is draft proof-readiness logic, not an ITR/tax-liability calculator.
  Scheme eligibility, statutory senior status, qualifying salary, multi-year
  premium allocation and LTA fare/traveller conditions must already be individually
  confirmed. Missing/unsupported facts are never presented as successful checks.
- HRA currently uses non-overlapping calendar months; intra-month splits need
  review. More than two loan records need property-allocation review because
  this input cannot identify which loans belong to the selected houses. These
  are unsupported cases, not new statutory disqualifications.
- Findings are not additive deductions: never add the check-up sublimit again
  to the section 126 category allowance. Evidence gaps remain separate and visible.

## Verification

- Original 246 rules tests: unchanged from `309c245` and passing.
- 21 startup tests and 16 review regressions: passing.
- Rules: 283 tests; existing web package: 84; total: 367 passing.
- Workspace typecheck, lint and production build: passing.
- Rules tests use synthetic facts and no hosted credentials or real documents.
  Existing hosted Supabase integration tests are unrelated to these package-only
  changes; CI exercises their credential-free skip path.
