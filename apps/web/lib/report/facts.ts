import { z } from "zod";
import { rupeesToPaise } from "@/lib/declarations/validation";
import type { ClaimArea } from "@proofready/rules";
type FactSpec = { key: string; label: string; type: "boolean" | "amount_paise" | "date" | "text"; choices?: readonly string[] };
export const reportFacts: Record<ClaimArea, readonly FactSpec[]> = {
  hra: [{ key: "salary", label: "Monthly Rule 279 salary (including qualifying DA only), rupees", type: "amount_paise" }, { key: "hra_received", label: "Monthly HRA received, rupees", type: "amount_paise" }, { key: "occupied", label: "I occupied this rented home throughout the declared period", type: "boolean" }, { key: "owned", label: "I own this accommodation", type: "boolean" }],
  sec123: [{ key: "eligible", label: "This payment meets the applicable Schedule XV eligibility conditions", type: "boolean" }],
  sec126: [{ key: "beneficiary_eligible", label: "The beneficiary qualifies (self, spouse, dependent children, or parents)", type: "boolean" }, { key: "scheme_eligible", label: "The insurance/scheme or expenditure qualifies under section 126", type: "boolean" }, { key: "attributed", label: "This amount is attributable to TY 2026–27 (not an unallocated multi-year premium)", type: "boolean" }, { key: "uninsured", label: "The medical-expenditure beneficiary has no health insurance", type: "boolean" }],
  "home-loan": [{ key: "purpose", label: "Borrowing purpose", type: "text", choices: ["acquisition", "construction", "repair", "renewal", "reconstruction"] }, { key: "borrowed_on", label: "Borrowing date", type: "date" }, { key: "completed_on", label: "Completion date", type: "date" }, { key: "pre_completion", label: "Eligible pre-completion interest instalment for this year, rupees (enter 0 if none)", type: "amount_paise" }],
  lta: [],
  "employer-nps": [{ key: "employer", label: "Employer type for section 124", type: "text", choices: ["central_government", "state_government", "other"] }, { key: "notified", label: "Employer contribution is to a notified qualifying NPS scheme", type: "boolean" }],
};
export function parseReportFact(area: ClaimArea, key: string, raw: string) {
  const spec = reportFacts[area].find((row) => row.key === key); if (!spec) throw new Error("Unsupported fact.");
  const value = spec.type === "boolean" ? z.enum(["yes", "no"]).parse(raw) === "yes" : spec.type === "amount_paise" ? rupeesToPaise(raw) : spec.type === "date" ? z.iso.date().parse(raw) : z.enum(spec.choices as [string, ...string[]]).parse(raw);
  return { spec, value };
}
