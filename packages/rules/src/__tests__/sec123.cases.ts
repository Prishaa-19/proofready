import type { Investment } from "../types";
import { claim, confirmed, input, investment, rs, type RuleCase } from "./helpers";

const investmentsInput = (investments: readonly Investment[] | undefined, declared = rs(150000)) => input({
  claims: [claim("sec123", declared)], sec123: { claimId: "sec123", investments },
});
export const sec123Cases: readonly RuleCase[] = [
  ...[
    { amount: rs(149999), allowed: rs(149999), status: "satisfied" as const },
    { amount: rs(150000), allowed: rs(150000), status: "satisfied" as const },
    { amount: rs(150001), allowed: rs(150000), status: "issue" as const },
    { amount: rs(150000) + 1, allowed: rs(150000), status: "issue" as const },
    { amount: 0, allowed: 0, status: "satisfied" as const },
  ].map(({ amount, allowed, status }): RuleCase => ({ name: `whole-paise boundary ${amount}`, ruleId: "sec123.cap", input: investmentsInput([investment(amount)], amount), subjectId: "sec123", status, allowed, declared: amount, proved: amount })),
  { name: "aggregate two different qualifying investments", ruleId: "sec123.cap", input: investmentsInput([investment(rs(100000)), investment(rs(60000), { id: "investment-2", evidenceId: "evidence-2" })], rs(160000)), subjectId: "sec123", status: "issue", allowed: rs(150000) },
  { name: "do not increase declaration to larger evidence amount", ruleId: "sec123.cap", input: investmentsInput([investment(rs(150000))], rs(100000)), subjectId: "sec123", status: "satisfied", allowed: rs(100000) },
  { name: "confirmed ineligible investment excluded", ruleId: "sec123.cap", input: investmentsInput([investment(rs(150000), { scheduleXVEligible: confirmed(false) })]), subjectId: "sec123", status: "issue", allowed: 0 },
  { name: "missing amount prevents final allowance", ruleId: "sec123.cap", input: investmentsInput([investment(rs(100000), { amount: undefined })]), subjectId: "sec123", status: "needs_information" },
  { name: "no investment facts are not zero", ruleId: "sec123.cap", input: investmentsInput(undefined), subjectId: "sec123", status: "needs_information" },
  { name: "explicit empty investments prove nothing", ruleId: "sec123.cap", input: investmentsInput([]), subjectId: "sec123", status: "issue", allowed: 0 },
  { name: "eligibility confirmed", ruleId: "sec123.eligibility", input: investmentsInput([investment(rs(10000))]), subjectId: "investment-1", status: "satisfied" },
  { name: "eligibility false", ruleId: "sec123.eligibility", input: investmentsInput([investment(rs(10000), { scheduleXVEligible: confirmed(false) })]), subjectId: "investment-1", status: "issue" },
  { name: "scheme name is not confirmed eligibility", ruleId: "sec123.eligibility", input: investmentsInput([investment(rs(10000), { scheduleXVEligible: undefined })]), subjectId: "investment-1", status: "needs_information" },
  { name: "unique evidence", ruleId: "sec123.distinct-evidence", input: investmentsInput([investment(rs(10000)), investment(rs(20000), { id: "investment-2", evidenceId: "evidence-2" })]), subjectId: "sec123", status: "satisfied" },
  { name: "same evidence must not double count", ruleId: "sec123.distinct-evidence", input: investmentsInput([investment(rs(10000)), investment(rs(20000), { id: "investment-2" })]), subjectId: "sec123", status: "needs_review" },
];
