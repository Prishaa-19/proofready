# ADR 0002: Versioned rules as data

Status: Accepted. Date: 21 December 2026.

## Context

Tax rules depend on the income period, regime and confirmed facts. They must remain traceable to [the official-source research](../01-understand/rules-research.md), and a saved gap report must identify the exact rules and inputs that produced it. Model suggestions and incomplete facts must not silently determine eligibility.

The [specification](../02-plan/spec.md) requires reproducible checks, actionable findings and honest handling of missing or unsupported information.

## Decision

Store tax rules as versioned YAML files per tax year under `packages/rules`. The initial draft uses `packages/rules/rules/2026-27/` with eight area files: `regime.yaml`, `hra.yaml`, `sec123.yaml`, `sec126.yaml`, `home-loan.yaml`, `lta.yaml`, `employer-nps.yaml` and `proofs.yaml`. All files share the same version, schema version and period. This supersedes the originally planned single `tax-years/2026-27/v1.yaml` layout. The original failing-first commit added data, types and tests; the subsequent implementation keeps that contract and its expectations unchanged.

The package entry point loads local YAML eagerly through a separate startup adapter and fails loudly on invalid data or missing official source links. The evaluator itself remains I/O-free; consumers needing an I/O-free import use the `@proofready/rules/engine` subpath with a preloaded ruleset. Both startup and evaluation validate operation contracts and input boundaries with Zod.

Validate parsed YAML with Zod before it can be used. The ruleset records its tax-year label, period, immutable version and schema version. Validate unique rule IDs, known fact paths and supported operations, integer monetary limits, regime applicability and required source URLs. An invalid or unsupported ruleset fails closed instead of falling back to another year's rules. [Zod documentation](https://zod.dev/).

Every rule has the following contract:

| Field | Purpose |
|---|---|
| `id` | Stable identity, unique within the ruleset; retain identity across revisions when the rule means the same check. |
| `category` | HRA, section 123, section 126, home-loan interest, LTA or employer NPS. |
| `regimes` | Explicit applicability to old and/or new regime. |
| `required_facts` | Named confirmed inputs needed to evaluate the rule. |
| `check` | An allowlisted operation and typed parameters, such as a cap, date condition or evidence requirement. |
| `message` | Plain-language explanation of the result or problem. |
| `fix` | The next action, such as confirming a field or adding a certificate; never an automatic alteration of a claim. |
| `source` | HTTPS link to the official Act, Rules or CBDT source (the field originally called `source_url`). Validate the host against approved official government domains, not a substring match. |
| `section` | New Act section and relevant rule/schedule/paragraph (the field originally called `source_reference`). |
| `severity`, `tax_years` | Explicit issue priority (`blocker`, `warning`, `info`) and supported tax-year labels. |

The engine is pure TypeScript. Its input is a validated ruleset plus a typed collection of values the user has confirmed; its output is a collection of findings. It performs no database, file, network or model calls and reads no ambient clock. Dates, regime, relevant periods and evidence associations needed by a check must be explicitly confirmed inputs. The persisted `rule_runs` layer supplies version and provenance metadata outside the engine.

An application adapter builds confirmed inputs from current field revisions. It excludes unconfirmed/rejected/stale suggestions and draft declaration values. PAN-related facts are confirmed presence/validity flags, not decrypted PAN values. A missing fact remains absent; the engine emits `needs_information` or `needs_review`, never a guessed zero or a pass. Report completeness can identify absent expected facts without reading their unconfirmed contents.

Monetary values are whole paise and use integer arithmetic. Percentages use rational/integer arithmetic; retain an exact result until applying an explicitly sourced rounding rule. If an official rounding requirement has not been established and affects a result, return `needs_review` rather than inventing it. Display formatting is separate from calculation.

YAML is declarative data. It cannot contain executable JavaScript, `eval`, arbitrary expressions or custom constructors. Select from explicitly implemented operations. Any genuinely new operation requires a reviewed engine change and tests as well as new data.

A released ruleset version is immutable. Corrections create a new version with reviewed source changes and regression fixtures. Each run stores the ruleset version/content digest, confirmed input references and workspace revision. Editing a relevant fact or selecting a new ruleset marks prior conclusions stale without rewriting their historical findings.

## Alternatives considered

| Alternative | Reason not selected |
|---|---|
| Tax conditions embedded throughout UI components | Makes independent review, reuse and tax-year versioning harder. |
| Database-editable rules | Adds editing permissions, release controls and migration concerns before there is an administrative product requirement. |
| AI deciding claim eligibility | Cannot provide deterministic results or replace the official-source rules and confirmation boundary. |
| A separate rules service | Adds runtime/network dependence for calculations that can run as a pure package. |

## Consequences

- Rule changes are reviewable alongside their messages, fixes and official sources; data-driven rules still require a correctly implemented engine.
- UI wording can reuse rule messages, but messages and findings must never interpolate PAN or other sensitive raw document contents.
- Vitest fixtures must cover the spec's caps, exact landlord-PAN threshold, city list, calendar blocks, regime exclusions, employer NPS differences, missing facts and replay of old rulesets.
- YAML/schema validation is a release gate. A passing schema check validates shape, not the legal interpretation; source review remains necessary.
- `rule_runs` and `findings` store results and provenance; the database is not the source of executable tax rules.
