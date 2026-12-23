import { claim, confirmed, input, proof, rs, type RuleCase } from "./helpers";

export const proofsCases: readonly RuleCase[] = [
  ...[
    { date: "2026-04-01", status: "satisfied" },
    { date: "2027-03-31", status: "satisfied" },
    { date: "2026-03-31", status: "issue" },
    { date: "2027-04-01", status: "issue" },
    { date: "2026-12-15", status: "satisfied" },
  ].map(({ date, status }): RuleCase => ({ name: `inclusive tax-year event date ${date}`, ruleId: "proofs.tax-year", input: input({ claims: [claim("sec123")], proofs: [proof({ eventDate: confirmed(date) })] }), subjectId: "proof-1", status: status as "satisfied" | "issue" })),
  { name: "certificate issued after year-end for in-year event is accepted", ruleId: "proofs.tax-year", input: input({ claims: [claim("sec123")], proofs: [proof({ eventDate: confirmed("2027-03-31"), issuedOn: confirmed("2027-04-15") })] }), subjectId: "proof-1", status: "satisfied" },
  { name: "missing proof event date", ruleId: "proofs.tax-year", input: input({ claims: [claim("sec123")], proofs: [proof({ eventDate: undefined })] }), subjectId: "proof-1", status: "needs_information" },
  { name: "prior-year statutory allocation requires review, not blanket rejection", ruleId: "proofs.tax-year", input: input({ claims: [claim("sec126")], proofs: [proof({ claimId: "sec126", eventDate: confirmed("2025-04-01"), attribution: confirmed("statutory_allocation") })] }), subjectId: "proof-1", status: "needs_review" },
  { name: "invalid leap date is not normalised into March", ruleId: "regime.input-contract", input: input({ claims: [claim("sec123")], proofs: [proof({ eventDate: confirmed("2027-02-29") })] }), subjectId: "input", status: "needs_review" },
  ...[
    { declared: rs(150000), proved: rs(150000), status: "satisfied" },
    { declared: rs(150000), proved: rs(149999), status: "issue" },
    { declared: rs(150000), proved: rs(150000) - 1, status: "issue" },
    { declared: rs(100000), proved: rs(150000), status: "satisfied" },
    { declared: rs(10000), proved: 0, status: "issue" },
    { declared: 0, proved: 0, status: "satisfied" },
  ].map(({ declared, proved, status }): RuleCase => ({ name: `declared ${declared}, proved ${proved} paise`, ruleId: "proofs.shortfall", input: input({ claims: [claim("sec123", declared, proved)] }), subjectId: "sec123", status: status as "satisfied" | "issue", declared, proved, allowed: null })),
  { name: "unconfirmed evidence total is unknown, not zero", ruleId: "proofs.shortfall", input: input({ claims: [{ ...claim("sec123"), proved: undefined }] }), subjectId: "sec123", status: "needs_information", declared: rs(10000), proved: null, allowed: null },
  { name: "unconfirmed declaration total is unknown", ruleId: "proofs.shortfall", input: input({ claims: [{ ...claim("sec123"), declared: undefined }] }), subjectId: "sec123", status: "needs_information", declared: null, proved: rs(10000), allowed: null },
  { name: "new-regime employer NPS still needs proofs", ruleId: "proofs.shortfall", input: input({ regime: confirmed("new"), claims: [claim("employer-nps", rs(10000), 0)] }), subjectId: "employer-nps", status: "issue", declared: rs(10000), proved: 0, allowed: null },
];
