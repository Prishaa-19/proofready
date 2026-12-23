import type { EmployerNpsFacts, Regime } from "../types";
import { claim, confirmed, input, nps, rs, type RuleCase } from "./helpers";

const npsInput = (regime: Regime, changes: Partial<EmployerNpsFacts> = {}, declared = rs(140000)) => input({
  regime: confirmed(regime), claims: [claim("employer-nps", declared)], employerNps: nps(changes),
});
export const employerNpsCases: readonly RuleCase[] = [
  ...([
    { regime: "old", employer: "other", allowed: 100000, status: "issue" },
    { regime: "new", employer: "other", allowed: 140000, status: "satisfied" },
    { regime: "old", employer: "central_government", allowed: 140000, status: "satisfied" },
    { regime: "old", employer: "state_government", allowed: 140000, status: "satisfied" },
    { regime: "new", employer: "central_government", allowed: 140000, status: "satisfied" },
    { regime: "new", employer: "state_government", allowed: 140000, status: "satisfied" },
  ] as const).map(({ regime, employer, allowed, status }): RuleCase => ({ name: `${regime} regime, ${employer}`, ruleId: "employer-nps.cap", input: npsInput(regime, { employer: confirmed(employer) }), subjectId: "employer-nps", status, allowed: rs(allowed) })),
  ...([
    { regime: "old", amount: 100000, allowed: 100000, status: "satisfied" },
    { regime: "old", amount: 100001, allowed: 100000, status: "issue" },
    { regime: "new", amount: 140000, allowed: 140000, status: "satisfied" },
    { regime: "new", amount: 140001, allowed: 140000, status: "issue" },
  ] as const).map(({ regime, amount, allowed, status }): RuleCase => ({ name: `${regime} exact salary-percentage boundary Rs ${amount}`, ruleId: "employer-nps.cap", input: npsInput(regime, { contribution: confirmed(rs(amount)) }, rs(amount)), subjectId: "employer-nps", status, allowed: rs(allowed) })),
  { name: "actual employer contribution below ceiling", ruleId: "employer-nps.cap", input: npsInput("new", { contribution: confirmed(rs(50000)) }, rs(50000)), subjectId: "employer-nps", status: "satisfied", allowed: rs(50000) },
  { name: "declaration cannot exceed actual contribution", ruleId: "employer-nps.cap", input: npsInput("new", { contribution: confirmed(rs(50000)) }), subjectId: "employer-nps", status: "issue", allowed: rs(50000) },
  { name: "declaration is not increased to actual contribution", ruleId: "employer-nps.cap", input: npsInput("new", {}, rs(100000)), subjectId: "employer-nps", status: "satisfied", allowed: rs(100000) },
  { name: "zero employer contribution", ruleId: "employer-nps.cap", input: npsInput("new", { contribution: confirmed(0) }, 0), subjectId: "employer-nps", status: "satisfied", allowed: 0 },
  { name: "salary missing", ruleId: "employer-nps.cap", input: npsInput("old", { salary: undefined }), subjectId: "employer-nps", status: "needs_information" },
  { name: "employer type missing is not assumed private", ruleId: "employer-nps.cap", input: npsInput("old", { employer: undefined }), subjectId: "employer-nps", status: "needs_information" },
  { name: "contribution missing is not zero", ruleId: "employer-nps.cap", input: npsInput("new", { contribution: undefined }), subjectId: "employer-nps", status: "needs_information" },
  { name: "scheme not notified", ruleId: "employer-nps.cap", input: npsInput("new", { notifiedScheme: confirmed(false) }), subjectId: "employer-nps", status: "issue", allowed: 0 },
  { name: "no invented rounding for 14% of 101 paise", ruleId: "employer-nps.cap", input: npsInput("new", { salary: confirmed(101), contribution: confirmed(100) }, 100), subjectId: "employer-nps", status: "needs_review" },
];
