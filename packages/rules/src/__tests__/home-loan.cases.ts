import type { HomeLoan } from "../types";
import { claim, confirmed, input, loan, rs, type RuleCase } from "./helpers";

const homeInput = (loans: readonly HomeLoan[] | undefined, declared = rs(250000)) => input({
  claims: [claim("home-loan", declared)], homeLoan: { claimId: "home-loan", loans },
});
export const homeLoanCases: readonly RuleCase[] = [
  ...[
    { amount: 200000, allowed: 200000, status: "satisfied" as const },
    { amount: 200001, allowed: 200000, status: "issue" as const },
    { amount: 100000, allowed: 100000, status: "satisfied" as const },
  ].map(({ amount, allowed, status }): RuleCase => ({ name: `qualifying interest Rs ${amount}`, ruleId: "home-loan.self-occupied-limit", input: homeInput([loan({ currentInterest: confirmed(rs(amount)) })], rs(amount)), subjectId: "home-loan", status, allowed: rs(allowed) })),
  ...(["repair", "renewal", "reconstruction"] as const).map((purpose): RuleCase => ({ name: `${purpose} is fallback`, ruleId: "home-loan.self-occupied-limit", input: homeInput([loan({ purpose: confirmed(purpose) })]), subjectId: "home-loan", status: "issue", allowed: rs(30000) })),
  { name: "fallback exact Rs 30,000", ruleId: "home-loan.self-occupied-limit", input: homeInput([loan({ purpose: confirmed("repair"), currentInterest: confirmed(rs(30000)) })], rs(30000)), subjectId: "home-loan", status: "satisfied", allowed: rs(30000) },
  { name: "fallback Rs 30,001", ruleId: "home-loan.self-occupied-limit", input: homeInput([loan({ purpose: confirmed("repair"), currentInterest: confirmed(rs(30001)) })], rs(30001)), subjectId: "home-loan", status: "issue", allowed: rs(30000) },
  { name: "completion exactly five years after borrowing tax-year end", ruleId: "home-loan.self-occupied-limit", input: homeInput([loan({ borrowedOn: confirmed("2021-04-01"), completedOn: confirmed("2027-03-31") })]), subjectId: "home-loan", status: "issue", allowed: rs(200000) },
  { name: "one day late completion uses fallback", ruleId: "home-loan.self-occupied-limit", input: homeInput([loan({ borrowedOn: confirmed("2020-04-01"), completedOn: confirmed("2026-04-01") })]), subjectId: "home-loan", status: "issue", allowed: rs(30000) },
  { name: "confirmed absent certificate uses fallback, with separate evidence gap", ruleId: "home-loan.self-occupied-limit", input: homeInput([loan({ lenderCertificatePresent: confirmed(false) })]), subjectId: "home-loan", status: "issue", allowed: rs(30000) },
  { name: "unknown certificate does not choose fallback", ruleId: "home-loan.self-occupied-limit", input: homeInput([loan({ lenderCertificatePresent: undefined })]), subjectId: "home-loan", status: "needs_information" },
  { name: "unknown completion date does not choose fallback", ruleId: "home-loan.self-occupied-limit", input: homeInput([loan({ completedOn: undefined })]), subjectId: "home-loan", status: "needs_information" },
  { name: "missing loan facts", ruleId: "home-loan.self-occupied-limit", input: homeInput(undefined), subjectId: "home-loan", status: "needs_information" },
  { name: "let-out property is not self-occupied fallback", ruleId: "home-loan.self-occupied-limit", input: homeInput([loan({ selfOccupied: confirmed(false) })]), subjectId: "home-loan", status: "needs_review" },
  { name: "two qualifying homes share aggregate limit", ruleId: "home-loan.self-occupied-limit", input: homeInput([loan({ currentInterest: confirmed(rs(150000)) }), loan({ id: "loan-2", currentInterest: confirmed(rs(150000)) })], rs(300000)), subjectId: "home-loan", status: "issue", allowed: rs(200000) },
  { name: "one fifth pre-completion instalment stays inside overall cap", ruleId: "home-loan.self-occupied-limit", input: homeInput([loan({ currentInterest: confirmed(rs(180000)), eligiblePreCompletionInstalment: confirmed(rs(30000)) })], rs(210000)), subjectId: "home-loan", status: "issue", allowed: rs(200000) },
  { name: "certificate present", ruleId: "home-loan.lender-certificate", input: homeInput([loan()]), subjectId: "loan-1", status: "satisfied" },
  { name: "certificate absent", ruleId: "home-loan.lender-certificate", input: homeInput([loan({ lenderCertificatePresent: confirmed(false) })]), subjectId: "loan-1", status: "issue" },
  { name: "certificate status unknown", ruleId: "home-loan.lender-certificate", input: homeInput([loan({ lenderCertificatePresent: undefined })]), subjectId: "loan-1", status: "needs_information" },
];
