import { describe, expect, it } from "vitest";
import { evaluateRules, rules202627 } from "../index";
import { claim, confirmed, health, input, investment, journey, landlord, loan, nps, period, rs, type RuleCase, runTable } from "./helpers";

describe("PR 2 tax-correctness review regressions", () => {
  it.each(["old", "new"] as const)("rejects duplicate claim areas in %s regime instead of resetting caps", (regime) => {
    const facts = input({ regime: confirmed(regime), claims: [claim("sec123"), { ...claim("sec123"), id: "second-sec123" }], sec123: { claimId: "sec123", investments: [investment(rs(150000))] } });
    const findings = evaluateRules(rules202627, facts).findings;
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ ruleId: "regime.input-contract", status: "needs_review", amounts: { declared: null, proved: null, allowed: null } });
  });
  const cases: readonly RuleCase[] = [
    { name: "expired pre-completion instalment is not included", ruleId: "home-loan.self-occupied-limit", input: input({ claims: [claim("home-loan", rs(150000))], homeLoan: { claimId: "home-loan", loans: [loan({ borrowedOn: confirmed("2016-04-01"), completedOn: confirmed("2021-03-31"), currentInterest: confirmed(rs(100000)), eligiblePreCompletionInstalment: confirmed(rs(50000)) })] } }), subjectId: "home-loan", status: "needs_review" },
    { name: "fifth pre-completion instalment is still inside window", ruleId: "home-loan.self-occupied-limit", input: input({ claims: [claim("home-loan", rs(150000))], homeLoan: { claimId: "home-loan", loans: [loan({ borrowedOn: confirmed("2018-04-01"), completedOn: confirmed("2023-03-31"), currentInterest: confirmed(rs(100000)), eligiblePreCompletionInstalment: confirmed(rs(50000)) })] } }), subjectId: "home-loan", status: "satisfied", allowed: rs(150000) },
    { name: "fully capped health categories have known allowance despite check-up allocation", ruleId: "sec126.category-limits", input: input({ claims: [claim("sec126", rs(70000))], sec126: { claimId: "sec126", payments: [
      health(rs(25000)), health(rs(25000), { id: "parents-premium", beneficiaryId: "parent", category: confirmed("parents") }),
      health(rs(10000), { id: "family-checkup", kind: confirmed("checkup") }), health(rs(10000), { id: "parents-checkup", beneficiaryId: "parent", category: confirmed("parents"), kind: confirmed("checkup") }),
    ] } }), subjectId: "sec126", status: "issue", allowed: rs(50000) },
    { name: "medical eligibility notices same-beneficiary insurance conflict", ruleId: "sec126.medical-eligibility", input: input({ claims: [claim("sec126", rs(60000))], sec126: { claimId: "sec126", payments: [
      health(rs(10000), { beneficiarySeniorCitizen: confirmed(true) }),
      health(rs(50000), { id: "medical", kind: confirmed("medical"), beneficiarySeniorCitizen: confirmed(true), beneficiaryUninsured: confirmed(true) }),
    ] } }), subjectId: "medical", status: "needs_review" },
  ];
  runTable(cases);
  it("startup rules and nested limits are immutable", () => {
    expect(Object.isFrozen(rules202627)).toBe(true);
    expect(Object.isFrozen(rules202627.rules)).toBe(true);
    expect(Object.isFrozen(rules202627.rules[0]?.check.parameters)).toBe(true);
  });
});

describe("independent boundary and regime cross-checks", () => {
  const cases: readonly RuleCase[] = [
    { name: "two fallback loans share Rs 30,000 aggregate", ruleId: "home-loan.self-occupied-limit", input: input({ claims: [claim("home-loan", rs(50000))], homeLoan: { claimId: "home-loan", loans: [loan({ purpose: confirmed("repair"), currentInterest: confirmed(rs(25000)) }), loan({ id: "second", purpose: confirmed("repair"), currentInterest: confirmed(rs(25000)) })] } }), subjectId: "home-loan", status: "issue", allowed: rs(30000) },
    { name: "employer cap fractions do not need rounding when actual contribution is lower", ruleId: "employer-nps.cap", input: input({ regime: confirmed("new"), claims: [claim("employer-nps", 1)], employerNps: nps({ salary: confirmed(101), contribution: confirmed(1) }) }), subjectId: "employer-nps", status: "satisfied", allowed: 1 },
    { name: "HRA sums exact half-paise periods before converting the final whole-paise allowance", ruleId: "hra.exemption", input: input({ claims: [claim("hra", 200)], hra: { claimId: "hra", periods: [period({ salary: confirmed(101), hraReceived: confirmed(100), rentPaid: confirmed(100) }), period({ id: "may", month: confirmed("2026-05"), salary: confirmed(101), hraReceived: confirmed(100), rentPaid: confirmed(100) })] } }), subjectId: "hra", status: "issue", allowed: 101 },
    { name: "unsafe investment aggregates require review rather than lossy addition", ruleId: "sec123.cap", input: input({ claims: [claim("sec123", rs(150000))], sec123: { claimId: "sec123", investments: [investment(Number.MAX_SAFE_INTEGER), investment(1, { id: "second", evidenceId: "second" })] } }), subjectId: "sec123", status: "needs_review" },
    { name: "known monthly rent cannot be hidden by a lower annual total", ruleId: "hra.landlord-pan", input: input({ claims: [claim("hra")], hra: { claimId: "hra", annualRentPaid: confirmed(rs(100000)), landlords: [landlord({ panPresent: confirmed(false) })], periods: [period({ rentPaid: confirmed(rs(100001)) })] } }), subjectId: "landlord-1", status: "issue" },
    { name: "duplicate months cannot falsely double the PAN rent floor", ruleId: "hra.landlord-pan", input: input({ claims: [claim("hra")], hra: { claimId: "hra", annualRentPaid: confirmed(rs(80000)), landlords: [landlord({ panPresent: confirmed(false) })], periods: [period(), period({ id: "duplicate" })] } }), subjectId: "landlord-1", status: "satisfied" },
    { name: "prior-year period cannot falsely raise current annual rent", ruleId: "hra.landlord-pan", input: input({ claims: [claim("hra")], hra: { claimId: "hra", annualRentPaid: confirmed(rs(80000)), landlords: [landlord({ panPresent: confirmed(false) })], periods: [period({ month: confirmed("2025-04"), rentPaid: confirmed(rs(200000)) })] } }), subjectId: "landlord-1", status: "satisfied" },
    ...["a-carryover", "z-carryover"].map((id): RuleCase => ({ name: `same-day carryover chronology is not decided by ID ${id}`, ruleId: "lta.journey-limit", input: input({ claims: [claim("lta")], lta: { claimId: "lta", priorBlockUnused: confirmed(true), journeys: [journey({ id, priorBlockCarryover: confirmed(true) }), journey({ id: "middle-regular" })] } }), subjectId: "lta", status: "needs_review" })),
  ];
  runTable(cases);
});
