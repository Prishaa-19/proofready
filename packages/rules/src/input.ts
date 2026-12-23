import { z } from "zod";

export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day || month > 12) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
}
const text = z.string().trim().min(1);
const date = z.string().refine(validDate, "Invalid calendar date");
const money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const bool = z.boolean();
const fact = <T extends z.ZodType>(value: T) => z.strictObject({ state: z.literal("confirmed"), value, reference: text }).optional();
const claimArea = z.enum(["hra", "sec123", "sec126", "home-loan", "lta", "employer-nps"]);
const unique = <T extends z.ZodType<{ id: string }>>(schema: T) => z.array(schema).refine((items) => new Set(items.map((item) => item.id)).size === items.length, "Duplicate IDs");
const claim = z.strictObject({ id: text, area: claimArea, declared: fact(money), proved: fact(money) });
const period = z.strictObject({ id: text, month: fact(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)), salary: fact(money), hraReceived: fact(money), rentPaid: fact(money), city: fact(text), occupied: fact(bool), ownedByEmployee: fact(bool), receiptPresent: fact(bool), paymentProofPresent: fact(bool) });
const landlord = z.strictObject({ id: text, panPresent: fact(bool), panValid: fact(bool), relationship: fact(z.enum(["none", "parent", "spouse", "other"])) });
const investment = z.strictObject({ id: text, evidenceId: text, amount: fact(money), scheduleXVEligible: fact(bool) });
const health = z.strictObject({ id: text, beneficiaryId: text, amount: fact(money), category: fact(z.enum(["self_family", "parents"])), kind: fact(z.enum(["insurance", "cghs", "checkup", "medical"])), mode: fact(z.enum(["cash", "non_cash"])), beneficiarySeniorCitizen: fact(bool), beneficiaryUninsured: fact(bool), eligibleBeneficiary: fact(bool), eligibleScheme: fact(bool), attributionConfirmed: fact(bool) });
const loan = z.strictObject({ id: text, selfOccupied: fact(bool), purpose: fact(z.enum(["acquisition", "construction", "repair", "renewal", "reconstruction"])), borrowedOn: fact(date), completedOn: fact(date), lenderCertificatePresent: fact(bool), currentInterest: fact(money), eligiblePreCompletionInstalment: fact(money) });
const journey = z.strictObject({ id: text, date: fact(date), domestic: fact(bool), eligibleTravellers: fact(bool), travelCost: fact(money), nonTravelCost: fact(money), shortestRouteFareCap: fact(money), fareBasisSupported: fact(bool), priorBlockCarryover: fact(bool) });
const proof = z.strictObject({ id: text, claimId: text, eventDate: fact(date), issuedOn: fact(date), amount: fact(money), attribution: fact(z.enum(["current_year", "statutory_allocation"])) });
export const inputSchema = z.strictObject({
  taxYear: fact(text), regime: fact(z.enum(["old", "new"])), claims: unique(claim),
  hra: z.strictObject({ claimId: text, annualRentPaid: fact(money), rentAgreementPresent: fact(bool), periods: unique(period).optional(), landlords: unique(landlord).optional() }).optional(),
  sec123: z.strictObject({ claimId: text, investments: unique(investment).optional() }).optional(),
  sec126: z.strictObject({ claimId: text, payments: unique(health).optional() }).optional(),
  homeLoan: z.strictObject({ claimId: text, loans: unique(loan).optional() }).optional(),
  lta: z.strictObject({ claimId: text, allowanceReceived: fact(money), priorBlockUnused: fact(bool), journeys: unique(journey).optional() }).optional(),
  employerNps: z.strictObject({ claimId: text, salary: fact(money), employer: fact(z.enum(["central_government", "state_government", "other"])), contribution: fact(money), notifiedScheme: fact(bool) }).optional(),
  proofs: unique(proof).optional(),
}).superRefine((input, context) => {
  if (new Set(input.claims.map((claim) => claim.area)).size !== input.claims.length) {
    context.addIssue({ code: "custom", message: "Use one aggregate claim per area; duplicate areas cannot reset a ceiling" });
  }
  const claims = new Map(input.claims.map((claim) => [claim.id, claim.area]));
  const sections = [input.hra, input.sec123, input.sec126, input.homeLoan, input.lta, input.employerNps];
  const areas = ["hra", "sec123", "sec126", "home-loan", "lta", "employer-nps"];
  sections.forEach((section, index) => {
    if (section && claims.get(section.claimId) !== areas[index]) context.addIssue({ code: "custom", message: "Claim/area mismatch" });
  });
  if (input.proofs?.some((proof) => !claims.has(proof.claimId))) context.addIssue({ code: "custom", message: "Orphan proof" });
});
