import { allowance, flag, list, ReviewRequired, sum, value, type Result } from "./evaluation.js";
import { parameters, type ValidatedRule } from "./ruleset.js";
import type { Claim, Journey, RulesInput } from "./types.js";

export function journeyEligibility(journey: Journey): Result {
  const domestic = value(journey.domestic, `lta.journeys.${journey.id}.domestic`);
  const travellers = value(journey.eligibleTravellers, `lta.journeys.${journey.id}.eligibleTravellers`);
  return flag(domestic && travellers);
}
export function journeyCount(rules: readonly ValidatedRule[], input: RulesInput): Result {
  const cfg = parameters(rules, "lta_journey_count");
  const journeys = list(input.lta?.journeys, "lta.journeys");
  const unused = value(input.lta?.priorBlockUnused, "lta.priorBlockUnused");
  const ordered = [...journeys].map((journey) => ({ journey, date: value(journey.date, `lta.journeys.${journey.id}.date`) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.journey.id.localeCompare(b.journey.id));
  let carryover = 0;
  let regular = 0;
  for (const [index, { journey, date }] of ordered.entries()) {
    if (date < cfg.block_start || date > cfg.block_end) throw new ReviewRequired("Wrong calendar block");
    if (value(journey.priorBlockCarryover, `lta.journeys.${journey.id}.priorBlockCarryover`)) {
      if (ordered.some((other) => other.journey.id !== journey.id && other.date === date)) throw new ReviewRequired("Same-day chronology cannot establish the first carryover journey");
      if (!unused || index !== 0 || Number(date.slice(0, 4)) !== cfg.carryover_year || ++carryover > 1) throw new ReviewRequired("Ineligible carryover");
    } else regular += 1;
  }
  return flag(regular <= cfg.regular_journeys);
}
export function travelAllowance(rules: readonly ValidatedRule[], input: RulesInput, claim: Claim): Result {
  const journeys = list(input.lta?.journeys, "lta.journeys");
  const count = journeyCount(rules, input);
  if (count.status !== "satisfied") throw new ReviewRequired("Journey allocation exceeds block allowance");
  const costs: number[] = [];
  for (const journey of journeys) {
    const date = value(journey.date, `lta.journeys.${journey.id}.date`);
    if (date < "2026-04-01" || date > "2027-03-31") continue;
    if (journeyEligibility(journey).status !== "satisfied") continue;
    const cost = value(journey.travelCost, `lta.journeys.${journey.id}.travelCost`);
    const cap = value(journey.shortestRouteFareCap, `lta.journeys.${journey.id}.shortestRouteFareCap`);
    if (!value(journey.fareBasisSupported, `lta.journeys.${journey.id}.fareBasisSupported`)) throw new ReviewRequired("Unsupported fare basis");
    costs.push(Math.min(cost, cap));
  }
  const allowanceReceived = value(input.lta?.allowanceReceived, "lta.allowanceReceived");
  return allowance(claim, Math.min(sum(costs), allowanceReceived));
}
