import { allowance, min, ReviewRequired, sum, value, whole, list, type Result } from "./evaluation.js";
import { parameters, type ValidatedRule } from "./ruleset.js";
import type { Claim, RulesInput } from "./types.js";

export function hraExemption(rules: readonly ValidatedRule[], input: RulesInput, claim: Claim): Result {
  const cfg = parameters(rules, "hra_exemption");
  const periods = list(input.hra?.periods, "hra.periods");
  const seen = new Set<string>();
  let total = 0n;
  for (const period of periods) {
    const month = value(period.month, `hra.periods.${period.id}.month`);
    if (seen.has(month) || month < "2026-04" || month > "2027-03") throw new ReviewRequired("Overlapping or wrong-year period");
    seen.add(month);
    const occupied = value(period.occupied, `hra.periods.${period.id}.occupied`);
    const own = value(period.ownedByEmployee, `hra.periods.${period.id}.ownedByEmployee`);
    if (!occupied || own) continue;
    const salary = BigInt(value(period.salary, `hra.periods.${period.id}.salary`));
    const hra = BigInt(value(period.hraReceived, `hra.periods.${period.id}.hraReceived`));
    const rent = BigInt(value(period.rentPaid, `hra.periods.${period.id}.rentPaid`));
    const city = value(period.city, `hra.periods.${period.id}.city`).trim().toLowerCase();
    const rate = cfg.metro_cities.some((metro) => metro.toLowerCase() === city) ? cfg.metro_percent : cfg.other_percent;
    const rentLessSalary = rent * 100n - salary * BigInt(cfg.rent_salary_percent);
    total += rentLessSalary > 0n ? min(hra * 100n, rentLessSalary, salary * BigInt(rate)) : 0n;
  }
  const declared = value(claim.declared, "claims.declared");
  return allowance(claim, whole(min(total, BigInt(declared) * 100n), 100n));
}

export function investmentCap(rules: readonly ValidatedRule[], input: RulesInput, claim: Claim): Result {
  const cfg = parameters(rules, "investment_cap");
  const investments = list(input.sec123?.investments, "sec123.investments");
  if (new Set(investments.map((item) => item.evidenceId)).size !== investments.length) throw new ReviewRequired("Duplicate evidence");
  const eligible = investments.filter((item) => value(item.scheduleXVEligible, `sec123.investments.${item.id}.scheduleXVEligible`));
  const total = sum(eligible.map((item) => value(item.amount, `sec123.investments.${item.id}.amount`)));
  return allowance(claim, Math.min(total, cfg.limit_paise), total > cfg.limit_paise);
}

export function homeInterest(rules: readonly ValidatedRule[], input: RulesInput, claim: Claim): Result {
  const cfg = parameters(rules, "self_occupied_interest");
  const loans = list(input.homeLoan?.loans, "homeLoan.loans");
  if (loans.length > 2) throw new ReviewRequired("Property allocation for more than two loan records needs review");
  const high: number[] = [];
  const fallback: number[] = [];
  for (const loan of loans) {
    const path = `homeLoan.loans.${loan.id}`;
    if (!value(loan.selfOccupied, `${path}.selfOccupied`)) throw new ReviewRequired("Not a self-occupied property");
    const borrowed = value(loan.borrowedOn, `${path}.borrowedOn`);
    const completed = value(loan.completedOn, `${path}.completedOn`);
    const purpose = value(loan.purpose, `${path}.purpose`);
    const certificate = value(loan.lenderCertificatePresent, `${path}.lenderCertificatePresent`);
    if (completed < borrowed || completed > "2027-03-31") throw new ReviewRequired("Unsupported completion chronology");
    const borrowingYear = Number(borrowed.slice(0, 4));
    const endOfBorrowingYear = borrowed.slice(5) >= "04-01" ? borrowingYear + 1 : borrowingYear;
    const deadline = `${endOfBorrowingYear + cfg.completion_years_after_borrowing_year}-03-31`;
    const instalment = value(loan.eligiblePreCompletionInstalment, `${path}.eligiblePreCompletionInstalment`);
    const completedYear = Number(completed.slice(0, 4));
    const endOfCompletionYear = completed.slice(5) >= "04-01" ? completedYear + 1 : completedYear;
    if (instalment > 0 && 2027 > endOfCompletionYear + cfg.pre_completion_instalments - 1) {
      throw new ReviewRequired("Pre-completion instalment is outside its statutory five-year window");
    }
    const interest = sum([value(loan.currentInterest, `${path}.currentInterest`), instalment]);
    const qualifies = (purpose === "acquisition" || purpose === "construction") && completed <= deadline && certificate;
    (qualifies ? high : fallback).push(interest);
  }
  const allowed = Math.min(cfg.higher_limit_paise, sum([sum(high), Math.min(sum(fallback), cfg.fallback_limit_paise)]));
  return allowance(claim, allowed);
}

export function employerNps(rules: readonly ValidatedRule[], input: RulesInput, claim: Claim): Result {
  const cfg = parameters(rules, "employer_nps_cap");
  const facts = input.employerNps;
  const salary = value(facts?.salary, "employerNps.salary");
  const employer = value(facts?.employer, "employerNps.employer");
  const contribution = value(facts?.contribution, "employerNps.contribution");
  if (!value(facts?.notifiedScheme, "employerNps.notifiedScheme")) return allowance(claim, 0);
  const regime = value(input.regime, "regime");
  const percent = regime === "new" ? cfg.new_all_percent : employer === "other" ? cfg.old_other_percent : cfg.old_government_percent;
  const declared = value(claim.declared, "claims.declared");
  const allowed = whole(min(BigInt(salary) * BigInt(percent), BigInt(contribution) * 100n, BigInt(declared) * 100n), 100n);
  return allowance(claim, allowed);
}
