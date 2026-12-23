import type { HealthPayment } from "../types";
import { claim, confirmed, health, input, rs, type RuleCase } from "./helpers";

const healthInput = (payments: readonly HealthPayment[] | undefined, declared = rs(100000)) => input({
  claims: [claim("sec126", declared)], sec126: { claimId: "sec126", payments },
});
export const sec126Cases: readonly RuleCase[] = [
  ...(["self_family", "parents"] as const).flatMap((category): RuleCase[] => [
    { name: `${category} exact Rs 25,000`, ruleId: "sec126.category-limits", input: healthInput([health(rs(25000), { category: confirmed(category) })], rs(25000)), subjectId: "sec126", status: "satisfied", allowed: rs(25000) },
    { name: `${category} Rs 25,001`, ruleId: "sec126.category-limits", input: healthInput([health(rs(25001), { category: confirmed(category) })], rs(25001)), subjectId: "sec126", status: "issue", allowed: rs(25000) },
    { name: `${category} senior insured exact Rs 50,000`, ruleId: "sec126.category-limits", input: healthInput([health(rs(50000), { category: confirmed(category), beneficiarySeniorCitizen: confirmed(true) })], rs(50000)), subjectId: "sec126", status: "satisfied", allowed: rs(50000) },
    { name: `${category} senior insured Rs 50,001`, ruleId: "sec126.category-limits", input: healthInput([health(rs(50001), { category: confirmed(category), beneficiarySeniorCitizen: confirmed(true) })], rs(50001)), subjectId: "sec126", status: "issue", allowed: rs(50000) },
  ]),
  { name: "two ordinary category limits are separate", ruleId: "sec126.category-limits", input: healthInput([health(rs(25000)), health(rs(25000), { id: "parents", beneficiaryId: "parent", category: confirmed("parents") })], rs(50000)), subjectId: "sec126", status: "satisfied", allowed: rs(50000) },
  { name: "both senior-insured categories total Rs 1,00,000", ruleId: "sec126.category-limits", input: healthInput([health(rs(50000), { beneficiarySeniorCitizen: confirmed(true) }), health(rs(50000), { id: "parents", beneficiaryId: "parent", category: confirmed("parents"), beneficiarySeniorCitizen: confirmed(true) })]), subjectId: "sec126", status: "satisfied", allowed: rs(100000) },
  { name: "unused parents limit cannot increase family limit", ruleId: "sec126.category-limits", input: healthInput([health(rs(40000))], rs(40000)), subjectId: "sec126", status: "issue", allowed: rs(25000) },
  { name: "checkup inside category not added on top", ruleId: "sec126.category-limits", input: healthInput([health(rs(25000)), health(rs(5000), { id: "checkup", kind: confirmed("checkup") })], rs(30000)), subjectId: "sec126", status: "issue", allowed: rs(25000) },
  { name: "senior checkup alone does not raise insurance ceiling", ruleId: "sec126.category-limits", input: healthInput([health(rs(24000)), health(rs(5000), { id: "checkup", beneficiaryId: "senior", kind: confirmed("checkup"), beneficiarySeniorCitizen: confirmed(true) })], rs(29000)), subjectId: "sec126", status: "issue", allowed: rs(25000) },
  { name: "unknown senior status prevents guessed limit", ruleId: "sec126.category-limits", input: healthInput([health(rs(50000), { beneficiarySeniorCitizen: undefined })], rs(50000)), subjectId: "sec126", status: "needs_information" },
  { name: "unknown payments are not zero", ruleId: "sec126.category-limits", input: healthInput(undefined), subjectId: "sec126", status: "needs_information" },
  { name: "confirmed no payments allow zero", ruleId: "sec126.category-limits", input: healthInput([]), subjectId: "sec126", status: "issue", allowed: 0 },
  { name: "multi-year premium requires confirmed attribution", ruleId: "sec126.category-limits", input: healthInput([health(rs(30000), { attributionConfirmed: confirmed(false) })], rs(30000)), subjectId: "sec126", status: "needs_review" },
  { name: "unconfirmed scheme eligibility needs information", ruleId: "sec126.category-limits", input: healthInput([health(rs(20000), { eligibleScheme: undefined })], rs(20000)), subjectId: "sec126", status: "needs_information" },
  { name: "ineligible beneficiary is excluded", ruleId: "sec126.category-limits", input: healthInput([health(rs(20000), { eligibleBeneficiary: confirmed(false) })], rs(20000)), subjectId: "sec126", status: "issue", allowed: 0 },
  ...[
    { amount: rs(4999), status: "satisfied" as const, allowed: rs(4999) },
    { amount: rs(5000), status: "satisfied" as const, allowed: rs(5000) },
    { amount: rs(5001), status: "issue" as const, allowed: rs(5000) },
    { amount: rs(5000) + 1, status: "issue" as const, allowed: rs(5000) },
  ].map(({ amount, status, allowed }): RuleCase => ({ name: `check-up sublimit ${amount} paise`, ruleId: "sec126.checkup-cap", input: healthInput([health(amount, { kind: confirmed("checkup") })], amount), subjectId: "sec126", status, allowed })),
  { name: "one check-up cap across family AND parents", ruleId: "sec126.checkup-cap", input: healthInput([health(rs(3000), { kind: confirmed("checkup") }), health(rs(3000), { id: "parents-checkup", beneficiaryId: "parent", kind: confirmed("checkup"), category: confirmed("parents") })], rs(6000)), subjectId: "sec126", status: "issue", allowed: rs(5000) },
  { name: "no check-ups have zero check-up allowance", ruleId: "sec126.checkup-cap", input: healthInput([health(rs(20000))], rs(20000)), subjectId: "sec126", status: "satisfied", allowed: 0 },
  { name: "missing check-up amount needs information", ruleId: "sec126.checkup-cap", input: healthInput([health(rs(5000), { kind: confirmed("checkup"), amount: undefined })]), subjectId: "sec126", status: "needs_information" },
  ...(["insurance", "cghs", "checkup", "medical"] as const).flatMap((kind): RuleCase[] => [
    { name: `${kind} non-cash`, ruleId: "sec126.payment-mode", input: healthInput([health(rs(1000), { kind: confirmed(kind) })]), subjectId: "payment-1", status: "satisfied" },
    { name: `${kind} cash`, ruleId: "sec126.payment-mode", input: healthInput([health(rs(1000), { kind: confirmed(kind), mode: confirmed("cash") })]), subjectId: "payment-1", status: kind === "checkup" ? "satisfied" : "issue" },
  ]),
  { name: "payment mode missing", ruleId: "sec126.payment-mode", input: healthInput([health(rs(1000), { mode: undefined })]), subjectId: "payment-1", status: "needs_information" },
  { name: "cash insurance contributes no allowed amount", ruleId: "sec126.category-limits", input: healthInput([health(rs(20000), { mode: confirmed("cash") })], rs(20000)), subjectId: "sec126", status: "issue", allowed: 0 },
  { name: "eligible uninsured senior medical spend", ruleId: "sec126.medical-eligibility", input: healthInput([health(rs(50000), { kind: confirmed("medical"), beneficiarySeniorCitizen: confirmed(true), beneficiaryUninsured: confirmed(true) })], rs(50000)), subjectId: "payment-1", status: "satisfied" },
  { name: "insured senior medical spend excluded", ruleId: "sec126.medical-eligibility", input: healthInput([health(rs(50000), { kind: confirmed("medical"), beneficiarySeniorCitizen: confirmed(true) })], rs(50000)), subjectId: "payment-1", status: "issue" },
  { name: "non-senior medical spend excluded", ruleId: "sec126.medical-eligibility", input: healthInput([health(rs(20000), { kind: confirmed("medical"), beneficiaryUninsured: confirmed(true) })], rs(20000)), subjectId: "payment-1", status: "issue" },
  { name: "unknown uninsured status", ruleId: "sec126.medical-eligibility", input: healthInput([health(rs(50000), { kind: confirmed("medical"), beneficiarySeniorCitizen: confirmed(true), beneficiaryUninsured: undefined })]), subjectId: "payment-1", status: "needs_information" },
  { name: "medical and insurance for different beneficiaries share category ceiling", ruleId: "sec126.category-limits", input: healthInput([health(rs(25000)), health(rs(50000), { id: "senior-medical", beneficiaryId: "senior-spouse", kind: confirmed("medical"), beneficiarySeniorCitizen: confirmed(true), beneficiaryUninsured: confirmed(true) })], rs(75000)), subjectId: "sec126", status: "issue", allowed: rs(50000) },
];
