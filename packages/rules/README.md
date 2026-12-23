# TY 2026-27 rules: intentional red phase

The eight YAML areas under `rules/2026-27/` share schema version 1 and ruleset
version `1.0.0-draft`. They are not released or ready to calculate tax. Sources
come from `docs/01-understand/rules-research.md`; checks are offline.

`src/types.ts` defines the proposed contract. `evaluateRules` is only a throwing
API placeholder so Vitest can collect and fail each behaviour test individually.
There is **no engine implementation**, production YAML loader or rule evaluator.
The test-only YAML adapter validates file shape with Zod; production validation
of known facts, typed operation parameters and runtime inputs remains future work.

Run from the repository root:

```sh
pnpm --filter @proofready/rules test
pnpm --filter @proofready/rules typecheck
```

Behaviour tests must fail at the placeholder. Catalogue/schema and compile-time
contract checks can pass. Do not skip or invert the behaviour assertions to make
this red-phase commit green.

## Contract conventions

- Every field used by a rule has a `state: confirmed` envelope and a field-revision
  reference. Missing facts remain absent. No PAN/Aadhaar strings, document text,
  model suggestions, sessions or database handles enter this package.
- Monetary inputs/results are non-negative safe integer paise. Fractions produced
  by percentage calculations require review until an applicable rounding rule is
  sourced; never silently round. The future runtime must reject unsafe inputs and
  unsafe intermediate sums.
- Emit one result per applicable rule/subject, including satisfied checks.
  `severity` is the rule's configured issue priority; `status` distinguishes a
  successful check from an unresolved issue. Context/aggregate subjects use the
  claim ID, item checks use the item ID, input validation uses `input`.
- `declared` and `proved` report the relevant confirmed claim totals where known;
  `allowed` is the amount established by that specific check, not a sum of findings.
  Check-up sublimit results report the check-up allowance only. Evidence and regime
  availability checks do not themselves calculate a deduction (`allowed: null`).
  Excluded new-regime claims have `allowed: 0` and no downstream proof demands.
- Unknown/unsupported results have `allowed: null`, not zero. Missing required
  facts use `needs_information`; unsupported, conflicting or invalid inputs use
  `needs_review`. Known missing evidence is `issue`.
- Missing loan-certificate status is unknown; confirmed absence selects the stated
  fallback and separately raises an evidence gap. Purpose and completion dates also
  determine the higher limit. Let-out property is not a self-occupied fallback.
- Proof dates mean the relevant payment/event, not the certificate's issue date.
  Statutory allocations and LTA block history can legitimately involve other years.
  Readiness checks do not invent employer acceptance requirements or tax law.
- Section 123 eligibility, section 126 beneficiary/scheme/allocation facts and LTA
  traveller/fare eligibility must be individually confirmed before this boundary.
  These initial rules do not infer those complex conditions from scheme names or
  OCR text. LTA's two regular slots allow only a separately confirmed qualifying
  carryover in the first calendar year of the following block.

This tool is not tax advice.
