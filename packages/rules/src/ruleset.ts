import { parseDocument } from "yaml";
import { z } from "zod";
import type { Ruleset } from "./types.js";

export const areas = ["regime", "hra", "sec123", "sec126", "home-loan", "lta", "employer-nps", "proofs"] as const;
const text = z.string().trim().min(1);
const integer = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const positive = integer.refine((value) => value > 0);
const percent = positive.max(100);
const empty = z.strictObject({});
const check = <T extends string, S extends z.ZodRawShape>(operation: T, parameters: S) => z.strictObject({
  operation: z.literal(operation), description: text, parameters: z.strictObject(parameters),
});
export const checkSchema = z.discriminatedUnion("operation", [
  check("input_contract", { supported_year: z.literal("2026-27"), monetary_unit: z.literal("paise"), missing: z.literal("needs_information"), invalid: z.literal("needs_review") }),
  check("old_regime_only", { old_only_areas: z.tuple([z.literal("hra"), z.literal("sec123"), z.literal("sec126"), z.literal("home-loan"), z.literal("lta")]) }),
  check("both_regimes", { area: z.literal("employer-nps") }),
  check("hra_exemption", { rent_salary_percent: percent, metro_percent: percent, other_percent: percent, metro_cities: z.array(text).length(8).refine((cities) => new Set(cities).size === cities.length), minimum_paise: z.literal(0) }),
  check("landlord_pan", { annual_rent_threshold_paise: positive, comparison: z.literal("strictly_greater_than") }),
  check("monthly_evidence", { accepted_any_of: z.tuple([z.literal("receiptPresent"), z.literal("paymentProofPresent")]) }),
  check("landlord_relationship", { unrelated_value: z.literal("none") }),
  check("rent_agreement", empty.shape),
  check("investment_cap", { limit_paise: positive }),
  check("investment_eligibility", empty.shape),
  check("evidence_uniqueness", empty.shape),
  check("health_category_caps", { normal_paise: positive, senior_paise: positive, maximum_combined_paise: positive }),
  check("health_checkup_cap", { aggregate_checkup_limit_paise: positive, additional_to_category_limit: z.literal(false) }),
  check("health_payment_mode", { cash_allowed_kinds: z.tuple([z.literal("checkup")]) }),
  check("health_medical_eligibility", { medical_limit_paise: positive }),
  check("self_occupied_interest", { higher_limit_paise: positive, fallback_limit_paise: positive, completion_years_after_borrowing_year: positive, pre_completion_instalments: positive }),
  check("lender_certificate", empty.shape),
  check("lta_journey_count", { block_start: z.literal("2026-01-01"), block_end: z.literal("2029-12-31"), regular_journeys: positive, carryover_year: z.literal(2026) }),
  check("lta_travel_cost", { non_travel_allowed_paise: z.literal(0), fare_cap_required: z.literal(true) }),
  check("lta_eligibility", { within_india_only: z.literal(true) }),
  check("employer_nps_cap", { old_other_percent: percent, old_government_percent: percent, new_all_percent: percent }),
  check("proof_tax_year", { period_start: z.literal("2026-04-01"), period_end: z.literal("2027-03-31"), date_basis: z.literal("eventDate") }),
  check("proof_shortfall", { tolerance_paise: z.literal(0) }),
]);

const requiredFacts = new Set([
  "taxYear", "regime", "claims", "proofs", "hra.periods", "hra.landlords", "hra.annualRentPaid", "hra.rentAgreementPresent",
  "sec123.investments", "sec126.payments", "homeLoan.loans", "lta.journeys", "lta.priorBlockUnused", "lta.allowanceReceived",
  "employerNps.salary", "employerNps.employer", "employerNps.contribution", "employerNps.notifiedScheme",
]);
const source = z.url().refine((value) => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && url.hostname === "www.incometaxindia.gov.in" && !url.username && !url.password && !url.port;
}, "Rule must have an official HTTPS source link");
const ruleSchema = z.strictObject({
  id: text, section: text.refine((value) => value.includes("Income-tax Act 2025")), category: z.enum(areas),
  regimes: z.array(z.enum(["old", "new"])).min(1).refine((values) => new Set(values).size === values.length),
  required_facts: z.array(text.refine((value) => requiredFacts.has(value), "Unknown fact path")).min(1),
  check: checkSchema, severity: z.enum(["blocker", "warning", "info"]), message: text, fix: text, source,
  tax_years: z.tuple([z.literal("2026-27")]),
});
export type ValidatedRule = z.infer<typeof ruleSchema>;
export type ValidatedCheck = ValidatedRule["check"];
const header = {
  tax_year: z.literal("2026-27"), period_start: z.literal("2026-04-01"), period_end: z.literal("2027-03-31"),
  version: z.literal("1.0.0-draft"), schema_version: z.literal(1),
};
const fileSchema = z.strictObject({ ...header, rules: z.array(ruleSchema).min(1) });
// This registry is the interpreter's supported operation contract, not tax limits.
export const contracts = {
  "regime.input-contract": ["input_contract", "regime"], "regime.old-only": ["old_regime_only", "regime"],
  "regime.employer-nps": ["both_regimes", "regime"], "hra.exemption": ["hra_exemption", "hra"],
  "hra.landlord-pan": ["landlord_pan", "hra"], "hra.monthly-proofs": ["monthly_evidence", "hra"],
  "hra.landlord-relationship": ["landlord_relationship", "hra"], "hra.rent-agreement": ["rent_agreement", "hra"],
  "sec123.cap": ["investment_cap", "sec123"], "sec123.eligibility": ["investment_eligibility", "sec123"],
  "sec123.distinct-evidence": ["evidence_uniqueness", "sec123"], "sec126.category-limits": ["health_category_caps", "sec126"],
  "sec126.checkup-cap": ["health_checkup_cap", "sec126"], "sec126.payment-mode": ["health_payment_mode", "sec126"],
  "sec126.medical-eligibility": ["health_medical_eligibility", "sec126"], "home-loan.self-occupied-limit": ["self_occupied_interest", "home-loan"],
  "home-loan.lender-certificate": ["lender_certificate", "home-loan"], "lta.journey-limit": ["lta_journey_count", "lta"],
  "lta.travel-cost": ["lta_travel_cost", "lta"], "lta.eligibility": ["lta_eligibility", "lta"],
  "employer-nps.cap": ["employer_nps_cap", "employer-nps"], "proofs.tax-year": ["proof_tax_year", "proofs"],
  "proofs.shortfall": ["proof_shortfall", "proofs"],
} as const;
export type RuleId = keyof typeof contracts;
export const rulesetSchema = z.strictObject({ ...header, rules: z.array(ruleSchema) }).superRefine((set, context) => {
  const seen = new Set<string>();
  set.rules.forEach((rule, index) => {
    const contract = contracts[rule.id as RuleId];
    const expectedRegimes = ["regime", "proofs", "employer-nps"].includes(rule.category) ? ["old", "new"] : ["old"];
    if (!contract || contract[0] !== rule.check.operation || contract[1] !== rule.category ||
        [...rule.regimes].sort().join() !== expectedRegimes.sort().join() || seen.has(rule.id)) {
      context.addIssue({ code: "custom", path: ["rules", index], message: "Unknown, duplicate or inconsistent rule contract" });
    }
    seen.add(rule.id);
  });
  for (const id of Object.keys(contracts)) {
    if (!seen.has(id)) context.addIssue({ code: "custom", path: ["rules"], message: `Missing required rule: ${id}` });
  }
});

export function validateRuleset(value: unknown) {
  const result = rulesetSchema.safeParse(value);
  if (!result.success) {
    throw new Error(`Invalid ruleset (official source required): ${result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`);
  }
  return result.data;
}

/** Pure parsing/validation; startup supplies local file contents, not paths. */
export function loadYamlRules(files: Readonly<Record<(typeof areas)[number], string>>): Ruleset {
  const parsed = areas.map((area) => {
    const document = parseDocument(files[area], { uniqueKeys: true, customTags: [] });
    if (document.errors.length || document.warnings.length) throw new Error(`Invalid YAML: ${area}`);
    const file = fileSchema.parse(document.toJS({ maxAliasCount: 0 }));
    if (file.rules.some((rule) => rule.category !== area)) throw new Error(`Wrong area in ${area}`);
    return file;
  });
  return validateRuleset({ ...parsed[0], rules: parsed.flatMap((file) => file.rules) });
}

type ParametersByOperation = { [C in ValidatedCheck as C["operation"]]: C["parameters"] };
export function parameters<O extends keyof ParametersByOperation>(rules: readonly ValidatedRule[], operation: O): ParametersByOperation[O] {
  const rule = rules.find((candidate) => candidate.check.operation === operation);
  if (!rule) throw new Error(`Missing rule operation ${operation}`);
  return rule.check.parameters as ParametersByOperation[O];
}
