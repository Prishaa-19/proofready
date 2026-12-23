import { allowance, flag, list, ReviewRequired, sum, value, type Result } from "./evaluation.js";
import { parameters, type ValidatedRule } from "./ruleset.js";
import type { Claim, HealthCategory, HealthPayment, RulesInput } from "./types.js";

export function paymentMode(payment: HealthPayment): Result {
  const kind = value(payment.kind, `sec126.payments.${payment.id}.kind`);
  return flag(value(payment.mode, `sec126.payments.${payment.id}.mode`) === "non_cash" || kind === "checkup");
}
export function medicalEligibility(payment: HealthPayment, allPayments: readonly HealthPayment[] = [payment]): Result {
  if (value(payment.kind, `sec126.payments.${payment.id}.kind`) !== "medical") return { status: "satisfied" };
  const senior = value(payment.beneficiarySeniorCitizen, `sec126.payments.${payment.id}.beneficiarySeniorCitizen`);
  const uninsured = value(payment.beneficiaryUninsured, `sec126.payments.${payment.id}.beneficiaryUninsured`);
  if (uninsured) {
    for (const other of allPayments.filter((item) => item.beneficiaryId === payment.beneficiaryId)) {
      if (value(other.kind, `sec126.payments.${other.id}.kind`) === "insurance" && value(other.amount, `sec126.payments.${other.id}.amount`) > 0) {
        throw new ReviewRequired("Conflicting insured/uninsured facts for one beneficiary");
      }
    }
  }
  return flag(senior && uninsured);
}
export function checkupAllowance(rules: readonly ValidatedRule[], input: RulesInput): Result {
  const cfg = parameters(rules, "health_checkup_cap");
  const payments = list(input.sec126?.payments, "sec126.payments");
  const total = sum(payments.filter((payment) => value(payment.kind, `sec126.payments.${payment.id}.kind`) === "checkup")
    .map((payment) => value(payment.amount, `sec126.payments.${payment.id}.amount`)));
  return { status: total > cfg.aggregate_checkup_limit_paise ? "issue" : "satisfied", allowed: Math.min(total, cfg.aggregate_checkup_limit_paise) };
}
export function healthAllowance(rules: readonly ValidatedRule[], input: RulesInput, claim: Claim): Result {
  const cfg = parameters(rules, "health_category_caps");
  const checkupCfg = parameters(rules, "health_checkup_cap");
  const payments = list(input.sec126?.payments, "sec126.payments");
  const buckets = new Map<HealthCategory, { premium: number[]; medical: number[]; checkup: number[]; seniorInsured: boolean }>();
  buckets.set("self_family", { premium: [], medical: [], checkup: [], seniorInsured: false });
  buckets.set("parents", { premium: [], medical: [], checkup: [], seniorInsured: false });
  for (const payment of payments) {
    const path = `sec126.payments.${payment.id}`;
    const amount = value(payment.amount, `${path}.amount`);
    const category = value(payment.category, `${path}.category`);
    const kind = value(payment.kind, `${path}.kind`);
    const senior = value(payment.beneficiarySeniorCitizen, `${path}.beneficiarySeniorCitizen`);
    const eligible = value(payment.eligibleBeneficiary, `${path}.eligibleBeneficiary`);
    const scheme = value(payment.eligibleScheme, `${path}.eligibleScheme`);
    if (!value(payment.attributionConfirmed, `${path}.attributionConfirmed`)) throw new ReviewRequired("Unconfirmed tax-year attribution");
    const mode = value(payment.mode, `${path}.mode`);
    if (!eligible || !scheme || (kind !== "checkup" && mode === "cash")) continue;
    const bucket = buckets.get(category)!;
    if (kind === "medical") {
      if (medicalEligibility(payment, payments).status === "satisfied") bucket.medical.push(amount);
    } else if (kind === "checkup") bucket.checkup.push(amount);
    else {
      bucket.premium.push(amount);
      if (kind === "insurance" && senior && amount > 0) bucket.seniorInsured = true;
    }
  }
  const categories = [...buckets.values()].map((bucket) => {
    const premium = sum(bucket.premium);
    const medical = sum(bucket.medical);
    const cap = bucket.seniorInsured ? cfg.senior_paise : cfg.normal_paise;
    const base = Math.min(cfg.senior_paise, sum([Math.min(cap, premium), medical]));
    const room = Math.max(0, Math.min(cap - Math.min(cap, premium), cfg.senior_paise - base));
    return { base, checkup: sum(bucket.checkup), room };
  });
  const checkupTotal = sum(categories.map((category) => category.checkup));
  const capped = Math.min(checkupCfg.aggregate_checkup_limit_paise, checkupTotal);
  const [family, parents] = categories;
  // Allocate a capped total between the two categories only if every legal
  // allocation produces the same result. This piecewise-linear function has
  // extrema at the interval ends or its two room breakpoints; no paise iteration.
  const lower = Math.max(0, capped - parents!.checkup);
  const upper = Math.min(family!.checkup, capped);
  const clamp = (amount: number) => Math.max(lower, Math.min(upper, amount));
  const contributions = [lower, upper, clamp(family!.room), clamp(capped - parents!.room)]
    .map((familyAllocation) => Math.min(familyAllocation, family!.room) + Math.min(capped - familyAllocation, parents!.room));
  if (Math.min(...contributions) !== Math.max(...contributions)) throw new ReviewRequired("Ambiguous check-up allocation");
  const checkups = contributions[0]!;
  const allowed = Math.min(cfg.maximum_combined_paise, sum([...categories.map((category) => category.base), checkups]));
  return allowance(claim, allowed);
}
