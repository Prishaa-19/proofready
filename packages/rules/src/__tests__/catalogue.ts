// Test-only filesystem/YAML adapter. The future engine must not perform file I/O.
import { readFileSync } from "node:fs";
import { parseDocument } from "yaml";
import { z } from "zod";
import type { Ruleset } from "../types";

export const areas = ["regime", "hra", "sec123", "sec126", "home-loan", "lta", "employer-nps", "proofs"] as const;
const nonempty = z.string().min(1);
const source = z.url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && url.hostname === "www.incometaxindia.gov.in";
}, "Expected the exact approved official host");
const operation = z.enum([
  "input_contract", "old_regime_only", "both_regimes", "hra_exemption", "landlord_pan",
  "monthly_evidence", "landlord_relationship", "rent_agreement", "investment_cap",
  "investment_eligibility", "evidence_uniqueness", "health_category_caps", "health_checkup_cap",
  "health_payment_mode", "health_medical_eligibility", "self_occupied_interest", "lender_certificate",
  "lta_journey_count", "lta_travel_cost", "lta_eligibility", "employer_nps_cap", "proof_tax_year", "proof_shortfall",
]);
export const ruleSchema = z.strictObject({
  id: nonempty,
  section: nonempty,
  category: z.enum(areas),
  regimes: z.array(z.enum(["old", "new"])).min(1),
  required_facts: z.array(nonempty).min(1),
  check: z.strictObject({
    operation,
    description: nonempty,
    parameters: z.record(z.string(), z.json()),
  }),
  severity: z.enum(["blocker", "warning", "info"]),
  message: nonempty,
  fix: nonempty,
  source,
  tax_years: z.tuple([z.literal("2026-27")]),
});
const fileSchema = z.strictObject({
  tax_year: z.literal("2026-27"),
  period_start: z.literal("2026-04-01"),
  period_end: z.literal("2027-03-31"),
  version: z.literal("1.0.0-draft"),
  schema_version: z.literal(1),
  rules: z.array(ruleSchema).min(1),
});

export const files = areas.map((area) => {
  const document = parseDocument(readFileSync(new URL(`../../rules/2026-27/${area}.yaml`, import.meta.url), "utf8"), {
    uniqueKeys: true,
    customTags: [],
  });
  if (document.errors.length > 0) throw new Error(document.errors.map((error) => error.message).join("; "));
  return fileSchema.parse(document.toJS({ maxAliasCount: 0 }));
});
export const ruleset: Ruleset = { ...files[0]!, rules: files.flatMap((file) => file.rules) };
