import type { ClaimArea } from "../types";
import { claim, confirmed, input, rs, type RuleCase } from "./helpers";

const oldOnly: readonly ClaimArea[] = ["hra", "sec123", "sec126", "home-loan", "lta"];
export const regimeCases: readonly RuleCase[] = [
  ...oldOnly.flatMap((area): RuleCase[] => [
    { name: `${area} retained in old regime`, ruleId: "regime.old-only", input: input({ claims: [claim(area)] }), subjectId: area, status: "satisfied", allowed: null },
    { name: `${area} excluded in new regime without proof demands`, ruleId: "regime.old-only",
      input: input({ regime: confirmed("new"), claims: [{ ...claim(area), proved: undefined }] }), subjectId: area, status: "not_applicable", allowed: 0,
      absentRules: ["proofs.shortfall", "proofs.tax-year", ...(area === "hra" ? ["hra.monthly-proofs", "hra.landlord-pan"] : [])] },
  ]),
  ...(["old", "new"] as const).map((regime): RuleCase => ({
    name: `employer NPS retained in ${regime} regime`, ruleId: "regime.employer-nps",
    input: input({ regime: confirmed(regime), claims: [claim("employer-nps")] }), subjectId: "employer-nps", status: "satisfied", allowed: null,
  })),
  { name: "valid supported context", ruleId: "regime.input-contract", input: input(), subjectId: "input", status: "satisfied", allowed: null },
  { name: "unsupported year is not silently relabelled", ruleId: "regime.input-contract", input: input({ taxYear: confirmed("2025-26") }), subjectId: "input", status: "needs_review", allowed: null },
  { name: "unconfirmed year remains absent", ruleId: "regime.input-contract", input: input({ taxYear: undefined }), subjectId: "input", status: "needs_information", missingFacts: ["taxYear"] },
  { name: "missing regime is not defaulted", ruleId: "regime.input-contract", input: input({ regime: undefined }), subjectId: "input", status: "needs_information", missingFacts: ["regime"] },
  ...[-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Number.POSITIVE_INFINITY].map((amount): RuleCase => ({
    name: `reject invalid whole-paise value ${amount}`, ruleId: "regime.input-contract",
    input: input({ claims: [claim("sec123", amount)] }), subjectId: "input", status: "needs_review",
  })),
  { name: "duplicate claim IDs are ambiguous", ruleId: "regime.input-contract", input: input({ claims: [claim("sec123"), claim("sec123")] }), subjectId: "input", status: "needs_review" },
  { name: "zero is a valid confirmed amount", ruleId: "regime.input-contract", input: input({ claims: [claim("sec123", 0)] }), subjectId: "input", status: "satisfied", allowed: null },
  { name: "safe integer paise are not rupees", ruleId: "regime.input-contract", input: input({ claims: [claim("sec123", rs(150001))] }), subjectId: "input", status: "satisfied", allowed: null },
];
