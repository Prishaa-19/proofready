import { expect, it } from "vitest";
import { evaluateRules } from "../index";
import type {
  Claim, ClaimArea, Confirmed, EmployerNpsFacts, FindingStatus, HealthPayment, HomeLoan,
  HraPeriod, Investment, Journey, Landlord, Proof, RulesInput,
} from "../types";
import { ruleset } from "./catalogue";

export const confirmed = <T>(value: T): Confirmed<T> => ({ state: "confirmed", value, reference: "synthetic/manual/field-v1" });
/** Synthetic fixtures only. Each value is individually enveloped as confirmed. */
export function fields<T extends object>(values: T): { [K in keyof T]: Confirmed<T[K]> } {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, confirmed(value)])) as { [K in keyof T]: Confirmed<T[K]> };
}
export const rs = (rupees: number): number => rupees * 100;
export const claim = (area: ClaimArea, declared = rs(10000), proved: number | undefined = declared): Claim => ({
  id: area, area, declared: confirmed(declared), ...(proved === undefined ? {} : { proved: confirmed(proved) }),
});
export const input = (overrides: Partial<RulesInput> = {}): RulesInput => ({
  taxYear: confirmed("2026-27"), regime: confirmed("old"), claims: [], ...overrides,
});
export const period = (overrides: Partial<HraPeriod> = {}): HraPeriod => ({
  id: "apr", ...fields({ month: "2026-04", salary: rs(100000), hraReceived: rs(60000), rentPaid: rs(80000),
    city: "Mumbai", occupied: true, ownedByEmployee: false, receiptPresent: true, paymentProofPresent: false }), ...overrides,
});
export const landlord = (overrides: Partial<Landlord> = {}): Landlord => ({
  id: "landlord-1", ...fields({ panPresent: true, panValid: true, relationship: "none" as const }), ...overrides,
});
export const investment = (amount: number, overrides: Partial<Investment> = {}): Investment => ({
  id: "investment-1", evidenceId: "evidence-1", ...fields({ amount, scheduleXVEligible: true }), ...overrides,
});
export const health = (amount: number, overrides: Partial<HealthPayment> = {}): HealthPayment => ({
  id: "payment-1", beneficiaryId: "person-1", ...fields({ amount, category: "self_family" as const, kind: "insurance" as const,
    mode: "non_cash" as const, beneficiarySeniorCitizen: false, beneficiaryUninsured: false,
    eligibleBeneficiary: true, eligibleScheme: true, attributionConfirmed: true }), ...overrides,
});
export const loan = (overrides: Partial<HomeLoan> = {}): HomeLoan => ({
  id: "loan-1", ...fields({ selfOccupied: true, purpose: "construction" as const, borrowedOn: "2021-04-01",
    completedOn: "2026-03-31", lenderCertificatePresent: true, currentInterest: rs(250000),
    eligiblePreCompletionInstalment: 0 }), ...overrides,
});
export const journey = (overrides: Partial<Journey> = {}): Journey => ({
  id: "trip-1", ...fields({ date: "2026-05-01", domestic: true, eligibleTravellers: true,
    travelCost: rs(10000), nonTravelCost: 0, shortestRouteFareCap: rs(10000),
    fareBasisSupported: true, priorBlockCarryover: false }), ...overrides,
});
export const nps = (overrides: Partial<EmployerNpsFacts> = {}): EmployerNpsFacts => ({
  claimId: "employer-nps", ...fields({ salary: rs(1000000), employer: "other" as const,
    contribution: rs(140000), notifiedScheme: true }), ...overrides,
});
export const proof = (overrides: Partial<Proof> = {}): Proof => ({
  id: "proof-1", claimId: "sec123", ...fields({ eventDate: "2026-06-01", issuedOn: "2026-06-02",
    amount: rs(10000), attribution: "current_year" as const }), ...overrides,
});

export interface RuleCase {
  readonly name: string;
  readonly ruleId: string;
  readonly input: RulesInput;
  readonly subjectId: string;
  readonly status: FindingStatus;
  readonly allowed?: number | null;
  readonly declared?: number | null;
  readonly proved?: number | null;
  readonly missingFacts?: readonly string[];
  readonly absentRules?: readonly string[];
}

export function runTable(cases: readonly RuleCase[]): void {
  it.each(cases)("$ruleId: $name", (testCase) => {
    const output = evaluateRules(ruleset, testCase.input);
    expect(output.rulesetVersion).toBe(ruleset.version);
    const definition = ruleset.rules.find((rule) => rule.id === testCase.ruleId);
    expect(definition).toBeDefined();
    const matches = output.findings.filter((finding) => finding.ruleId === testCase.ruleId && finding.subjectId === testCase.subjectId);
    expect(matches).toHaveLength(1);
    const finding = matches[0]!;
    expect(finding).toMatchObject({
      ruleId: testCase.ruleId, subjectId: testCase.subjectId, status: testCase.status,
      severity: definition!.severity, message: definition!.message, fix: definition!.fix, source: definition!.source,
    });
    expect(Object.keys(finding.amounts).sort()).toEqual(["allowed", "declared", "proved"]);
    for (const amount of Object.values(finding.amounts)) {
      expect(amount === null || (Number.isSafeInteger(amount) && amount >= 0)).toBe(true);
    }
    for (const key of ["declared", "proved", "allowed"] as const) {
      if (testCase[key] !== undefined) expect(finding.amounts[key]).toBe(testCase[key]);
    }
    if (testCase.status === "needs_information" || testCase.status === "needs_review") {
      expect(finding.amounts.allowed).toBeNull();
    }
    if (testCase.missingFacts) expect(finding.missingFacts).toEqual(expect.arrayContaining([...testCase.missingFacts]));
    for (const ruleId of testCase.absentRules ?? []) {
      expect(output.findings.filter((result) => result.ruleId === ruleId)).toEqual([]);
    }
  });
}
