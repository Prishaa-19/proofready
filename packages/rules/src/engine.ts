import { hraExemption, investmentCap, homeInterest, employerNps } from "./claims.js";
import { flag, finding, list, missing, value, type Result } from "./evaluation.js";
import { healthAllowance, checkupAllowance, paymentMode, medicalEligibility } from "./health.js";
import { inputSchema } from "./input.js";
import { journeyCount, journeyEligibility, travelAllowance } from "./lta.js";
import { parameters, validateRuleset, type RuleId } from "./ruleset.js";
import type { Claim, Finding, RulesEngine } from "./types.js";

/** Pure evaluator: no file, network, database, random or ambient-clock access. */
export const evaluateRules: RulesEngine = (suppliedRules, suppliedInput) => {
  const rules = validateRuleset(suppliedRules);
  const definition = (id: RuleId) => rules.rules.find((rule) => rule.id === id)!;
  const guard = definition("regime.input-contract");
  const parsed = inputSchema.safeParse(suppliedInput);
  if (!parsed.success) return { rulesetVersion: rules.version, findings: [finding(guard, "input", undefined, () => ({ status: "needs_review" }))] };
  const input = parsed.data;
  const missingContext = [!input.taxYear && "taxYear", !input.regime && "regime"].filter((path): path is string => Boolean(path));
  if (missingContext.length || input.taxYear!.value !== rules.tax_year) {
    return { rulesetVersion: rules.version, findings: [finding(guard, "input", undefined, () => ({
      status: missingContext.length ? "needs_information" : "needs_review", missingFacts: missingContext,
    }))] };
  }
  const findings: Finding[] = [finding(guard, "input", undefined, () => ({ status: "satisfied" }))];
  const regime = input.regime!.value;
  const oldOnly = parameters(rules.rules, "old_regime_only").old_only_areas;
  const applicable = (claim: Claim) => regime === "old" || !oldOnly.includes(claim.area as (typeof oldOnly)[number]);
  for (const rule of rules.rules) {
    if (rule.check.operation === "input_contract") continue;
    if (rule.check.operation === "old_regime_only") {
      for (const claim of input.claims.filter((claim) => oldOnly.includes(claim.area as (typeof oldOnly)[number]))) {
        findings.push(finding(rule, claim.id, claim, () => regime === "old" ? { status: "satisfied" } : { status: "not_applicable", allowed: 0 }));
      }
      continue;
    }
    if (rule.check.operation === "both_regimes") {
      for (const claim of input.claims.filter((claim) => claim.area === "employer-nps")) {
        findings.push(finding(rule, claim.id, claim, () => ({ status: "satisfied" })));
      }
      continue;
    }
    if (!rule.regimes.includes(regime)) continue;
    if (rule.check.operation === "proof_shortfall") {
      for (const claim of input.claims.filter(applicable)) findings.push(finding(rule, claim.id, claim, () => {
        const declared = value(claim.declared, "claims.declared");
        const proved = value(claim.proved, "claims.proved");
        return flag(proved >= declared);
      }));
      continue;
    }
    if (rule.check.operation === "proof_tax_year") {
      for (const proof of input.proofs ?? []) {
        const claim = input.claims.find((claim) => claim.id === proof.claimId)!;
        if (!applicable(claim)) continue;
        findings.push(finding(rule, proof.id, claim, () => {
          const date = value(proof.eventDate, `proofs.${proof.id}.eventDate`);
          const attribution = value(proof.attribution, `proofs.${proof.id}.attribution`);
          if (attribution === "statutory_allocation") return { status: "needs_review" };
          return flag(date >= rules.period_start && date <= rules.period_end);
        }));
      }
      continue;
    }
    for (const claim of input.claims.filter((claim) => claim.area === rule.category && applicable(claim))) {
      const emit = (subjectId: string, evaluate: () => Result): void => { findings.push(finding(rule, subjectId, claim, evaluate)); };
      const each = <T extends { readonly id: string }>(items: readonly T[] | undefined, path: string, evaluate: (item: T) => Result): void => {
        if (!items) emit(claim.id, () => missing(path));
        else for (const item of items) emit(item.id, () => evaluate(item));
      };
      switch (rule.check.operation) {
        case "hra_exemption": emit(claim.id, () => hraExemption(rules.rules, input, claim)); break;
        case "landlord_pan": {
          const cfg = rule.check.parameters;
          if (!input.hra?.annualRentPaid) emit(claim.id, () => missing("hra.annualRentPaid"));
          else {
            // Known period payments are a lower bound on annual rent. Never let
            // a contradictory smaller annual total hide the PAN threshold. Use
            // the maximum for duplicate months, not a potentially duplicated sum.
            const byMonth = new Map<string, bigint>();
            const periods = input.hra.periods ?? [];
            for (const period of periods) {
              if (period.month && period.rentPaid) {
                const month = period.month.value;
                if (month < rules.period_start.slice(0, 7) || month > rules.period_end.slice(0, 7)) continue;
                const amount = BigInt(period.rentPaid.value);
                if (amount > (byMonth.get(month) ?? 0n)) byMonth.set(month, amount);
              }
            }
            const knownRentFloor = [...byMonth.values()].reduce((total, amount) => total + amount, 0n);
            const required = input.hra.annualRentPaid.value > cfg.annual_rent_threshold_paise ||
              knownRentFloor > BigInt(cfg.annual_rent_threshold_paise);
            const landlords = input.hra.landlords;
            if (!landlords?.length) emit(claim.id, () => required ? missing("hra.landlords") : { status: "satisfied" });
            else each(landlords, "hra.landlords", (landlord) => required ? flag(value(landlord.panPresent, `hra.landlords.${landlord.id}.panPresent`) && value(landlord.panValid, `hra.landlords.${landlord.id}.panValid`)) : { status: "satisfied" });
          }
          break;
        }
        case "monthly_evidence": each(input.hra?.periods, "hra.periods", (period) => {
          if (period.receiptPresent?.value === true || period.paymentProofPresent?.value === true) return { status: "satisfied" };
          return flag(value(period.receiptPresent, `hra.periods.${period.id}.receiptPresent`) || value(period.paymentProofPresent, `hra.periods.${period.id}.paymentProofPresent`));
        }); break;
        case "landlord_relationship": {
          if (input.hra?.landlords?.length === 0) emit(claim.id, () => missing("hra.landlords"));
          else each(input.hra?.landlords, "hra.landlords", (landlord) => { value(landlord.relationship, `hra.landlords.${landlord.id}.relationship`); return { status: "satisfied" }; });
          break;
        }
        case "rent_agreement": emit(claim.id, () => flag(value(input.hra?.rentAgreementPresent, "hra.rentAgreementPresent"))); break;
        case "investment_cap": emit(claim.id, () => investmentCap(rules.rules, input, claim)); break;
        case "investment_eligibility": each(input.sec123?.investments, "sec123.investments", (investment) => flag(value(investment.scheduleXVEligible, `sec123.investments.${investment.id}.scheduleXVEligible`))); break;
        case "evidence_uniqueness": emit(claim.id, () => {
          const items = list(input.sec123?.investments, "sec123.investments");
          return { status: new Set(items.map((item) => item.evidenceId)).size === items.length ? "satisfied" : "needs_review" };
        }); break;
        case "health_category_caps": emit(claim.id, () => healthAllowance(rules.rules, input, claim)); break;
        case "health_checkup_cap": emit(claim.id, () => checkupAllowance(rules.rules, input)); break;
        case "health_payment_mode": each(input.sec126?.payments, "sec126.payments", paymentMode); break;
        case "health_medical_eligibility": each(input.sec126?.payments, "sec126.payments", (payment) => medicalEligibility(payment, input.sec126?.payments)); break;
        case "self_occupied_interest": emit(claim.id, () => homeInterest(rules.rules, input, claim)); break;
        case "lender_certificate": each(input.homeLoan?.loans, "homeLoan.loans", (loan) => flag(value(loan.lenderCertificatePresent, `homeLoan.loans.${loan.id}.lenderCertificatePresent`))); break;
        case "lta_journey_count": emit(claim.id, () => journeyCount(rules.rules, input)); break;
        case "lta_travel_cost": emit(claim.id, () => travelAllowance(rules.rules, input, claim)); break;
        case "lta_eligibility": each(input.lta?.journeys, "lta.journeys", journeyEligibility); break;
        case "employer_nps_cap": emit(claim.id, () => employerNps(rules.rules, input, claim)); break;
      }
    }
  }
  return { rulesetVersion: rules.version, findings };
};
