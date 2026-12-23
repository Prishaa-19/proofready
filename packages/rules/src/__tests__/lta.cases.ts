import type { Journey, LtaFacts } from "../types";
import { claim, confirmed, input, journey, rs, type RuleCase } from "./helpers";

const ltaInput = (journeys: readonly Journey[] | undefined, changes: Partial<LtaFacts> = {}, declared = rs(10000)) => input({
  claims: [claim("lta", declared)], lta: { claimId: "lta", journeys, allowanceReceived: confirmed(declared), priorBlockUnused: confirmed(false), ...changes },
});
const two = [journey(), journey({ id: "trip-2", date: confirmed("2026-08-01") })];
const three = [...two, journey({ id: "trip-3", date: confirmed("2027-01-01") })];
export const ltaCases: readonly RuleCase[] = [
  { name: "one journey", ruleId: "lta.journey-limit", input: ltaInput([journey()]), subjectId: "lta", status: "satisfied" },
  { name: "exactly two regular journeys", ruleId: "lta.journey-limit", input: ltaInput(two), subjectId: "lta", status: "satisfied" },
  { name: "third regular journey is a gap", ruleId: "lta.journey-limit", input: ltaInput(three), subjectId: "lta", status: "issue" },
  { name: "new calendar year does not reset four-year block", ruleId: "lta.journey-limit", input: ltaInput([...two, journey({ id: "trip-3", date: confirmed("2028-01-01") })]), subjectId: "lta", status: "issue" },
  { name: "January-March 2026 history counts even outside this TY", ruleId: "lta.journey-limit", input: ltaInput([journey({ date: confirmed("2026-01-01") }), ...two.map((trip, index) => ({ ...trip, id: `later-${index}` }))]), subjectId: "lta", status: "issue" },
  { name: "eligible 2026 carryover plus two regular journeys", ruleId: "lta.journey-limit", input: ltaInput([journey({ date: confirmed("2026-01-01"), priorBlockCarryover: confirmed(true) }), journey({ id: "trip-2", date: confirmed("2026-08-01") }), journey({ id: "trip-3", date: confirmed("2027-01-01") })], { priorBlockUnused: confirmed(true) }), subjectId: "lta", status: "satisfied" },
  { name: "carryover in calendar 2027 is not automatically eligible", ruleId: "lta.journey-limit", input: ltaInput([journey({ date: confirmed("2027-01-01"), priorBlockCarryover: confirmed(true) })], { priorBlockUnused: confirmed(true) }), subjectId: "lta", status: "needs_review" },
  { name: "claimed carryover conflicts with used prior block", ruleId: "lta.journey-limit", input: ltaInput([journey({ priorBlockCarryover: confirmed(true) })]), subjectId: "lta", status: "needs_review" },
  { name: "carryover must be first journey in succeeding block", ruleId: "lta.journey-limit", input: ltaInput([journey({ date: confirmed("2026-01-01") }), journey({ id: "trip-2", date: confirmed("2026-08-01"), priorBlockCarryover: confirmed(true) })], { priorBlockUnused: confirmed(true) }), subjectId: "lta", status: "needs_review" },
  { name: "missing block history needs information", ruleId: "lta.journey-limit", input: ltaInput(undefined), subjectId: "lta", status: "needs_information" },
  { name: "missing prior-block status needs information", ruleId: "lta.journey-limit", input: ltaInput([journey()], { priorBlockUnused: undefined }), subjectId: "lta", status: "needs_information" },
  { name: "actual supported fare", ruleId: "lta.travel-cost", input: ltaInput([journey()]), subjectId: "lta", status: "satisfied", allowed: rs(10000) },
  { name: "hotels and meals are excluded", ruleId: "lta.travel-cost", input: ltaInput([journey({ nonTravelCost: confirmed(rs(8000)) })], {}, rs(18000)), subjectId: "lta", status: "issue", allowed: rs(10000) },
  { name: "fare capped to confirmed shortest-route class entitlement", ruleId: "lta.travel-cost", input: ltaInput([journey({ travelCost: confirmed(rs(15000)), shortestRouteFareCap: confirmed(rs(10000)) })], {}, rs(15000)), subjectId: "lta", status: "issue", allowed: rs(10000) },
  { name: "actual allowance is lower than fare", ruleId: "lta.travel-cost", input: ltaInput([journey()], { allowanceReceived: confirmed(rs(8000)) }), subjectId: "lta", status: "issue", allowed: rs(8000) },
  { name: "missing travel fare is not zero", ruleId: "lta.travel-cost", input: ltaInput([journey({ travelCost: undefined })]), subjectId: "lta", status: "needs_information" },
  { name: "unconfirmed fare cap needs information", ruleId: "lta.travel-cost", input: ltaInput([journey({ shortestRouteFareCap: undefined })]), subjectId: "lta", status: "needs_information" },
  { name: "unsupported fare basis needs review", ruleId: "lta.travel-cost", input: ltaInput([journey({ fareBasisSupported: confirmed(false) })]), subjectId: "lta", status: "needs_review" },
  { name: "prior-TY history consumes slots but not this TY allowance", ruleId: "lta.travel-cost", input: ltaInput([journey({ id: "history", date: confirmed("2026-03-31") }), journey()], {}, rs(20000)), subjectId: "lta", status: "issue", allowed: rs(10000) },
  { name: "domestic eligible family", ruleId: "lta.eligibility", input: ltaInput([journey()]), subjectId: "trip-1", status: "satisfied" },
  { name: "international journey", ruleId: "lta.eligibility", input: ltaInput([journey({ domestic: confirmed(false) })]), subjectId: "trip-1", status: "issue" },
  { name: "ineligible traveller conditions", ruleId: "lta.eligibility", input: ltaInput([journey({ eligibleTravellers: confirmed(false) })]), subjectId: "trip-1", status: "issue" },
  { name: "unknown traveller conditions", ruleId: "lta.eligibility", input: ltaInput([journey({ eligibleTravellers: undefined })]), subjectId: "trip-1", status: "needs_information" },
];
