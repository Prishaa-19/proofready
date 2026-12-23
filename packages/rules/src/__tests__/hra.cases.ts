import type { HraFacts, HraPeriod } from "../types";
import { claim, confirmed, input, landlord, period, rs, type RuleCase } from "./helpers";

const hraInput = (changes: Partial<HraFacts> = {}, declared = rs(60000)) => input({
  claims: [claim("hra", declared)],
  hra: { claimId: "hra", annualRentPaid: confirmed(rs(80000)), rentAgreementPresent: confirmed(true), periods: [period()], landlords: [landlord()], ...changes },
});
const formula = (name: string, changes: Partial<HraPeriod>, allowed: number | null, declared = rs(60000)): RuleCase => ({
  name, ruleId: "hra.exemption", input: hraInput({ periods: [period(changes)] }, declared), subjectId: "hra",
  status: allowed === null ? "needs_information" : declared > allowed ? "issue" : "satisfied", allowed,
});
export const hraCases: readonly RuleCase[] = [
  ...["Mumbai", "Kolkata", "Delhi", "Chennai", "Hyderabad", "Pune", "Ahmedabad", "Bengaluru"].map((city) => formula(`50% residential city ${city}`, { city: confirmed(city) }, rs(50000))),
  ...["Jaipur", "Gurugram", "Noida"].map((city) => formula(`40% non-metro ${city}`, { city: confirmed(city) }, rs(40000))),
  formula("actual HRA is least", { hraReceived: confirmed(rs(20000)) }, rs(20000), rs(20000)),
  formula("rent less 10% salary is least", { rentPaid: confirmed(rs(30000)) }, rs(20000), rs(20000)),
  formula("exact rent equals 10% salary", { rentPaid: confirmed(rs(10000)) }, 0),
  formula("rent below 10% never creates negative exemption", { rentPaid: confirmed(rs(9999)) }, 0),
  formula("actual rent is zero", { rentPaid: confirmed(0) }, 0),
  formula("own accommodation", { ownedByEmployee: confirmed(true) }, 0),
  formula("not occupied", { occupied: confirmed(false) }, 0),
  formula("declaration cannot be increased automatically", {}, rs(10000), rs(10000)),
  formula("missing salary is not zero", { salary: undefined }, null),
  formula("missing city is not automatically non-metro", { city: undefined }, null),
  { name: "fractional-paise formula has no invented rounding", ruleId: "hra.exemption",
    input: hraInput({ periods: [period({ salary: confirmed(101), hraReceived: confirmed(100), rentPaid: confirmed(100) })] }, 100), subjectId: "hra", status: "needs_review", allowed: null },
  { name: "city and salary change across two occupied months", ruleId: "hra.exemption", input: hraInput({ periods: [period(), period({ id: "may", month: confirmed("2026-05"), city: confirmed("Jaipur"), salary: confirmed(rs(200000)), hraReceived: confirmed(rs(120000)), rentPaid: confirmed(rs(160000)) })] }, rs(140000)), subjectId: "hra", status: "issue", allowed: rs(130000) },
  { name: "overlapping occupied months need review", ruleId: "hra.exemption", input: hraInput({ periods: [period(), period({ id: "apr-duplicate" })] }), subjectId: "hra", status: "needs_review" },
  { name: "missing occupation periods", ruleId: "hra.exemption", input: hraInput({ periods: undefined }), subjectId: "hra", status: "needs_information" },
  ...[
    { rent: 100000, pan: false, valid: false, status: "satisfied" as const },
    { rent: 100001, pan: false, valid: false, status: "issue" as const },
    { rent: 100001, pan: true, valid: true, status: "satisfied" as const },
    { rent: 100001, pan: true, valid: false, status: "issue" as const },
  ].map(({ rent, pan, valid, status }): RuleCase => ({
    name: `annual rent Rs ${rent}, PAN present ${pan}, valid ${valid}`, ruleId: "hra.landlord-pan",
    input: hraInput({ annualRentPaid: confirmed(rs(rent)), landlords: [landlord({ panPresent: confirmed(pan), panValid: confirmed(valid) })] }), subjectId: "landlord-1", status,
  })),
  { name: "one paise above PAN threshold", ruleId: "hra.landlord-pan", input: hraInput({ annualRentPaid: confirmed(rs(100000) + 1), landlords: [landlord({ panPresent: confirmed(false) })] }), subjectId: "landlord-1", status: "issue" },
  { name: "annual rent unknown", ruleId: "hra.landlord-pan", input: hraInput({ annualRentPaid: undefined }), subjectId: "hra", status: "needs_information" },
  { name: "above threshold with missing landlords", ruleId: "hra.landlord-pan", input: hraInput({ annualRentPaid: confirmed(rs(100001)), landlords: [] }), subjectId: "hra", status: "needs_information" },
  { name: "check second landlord rather than just first", ruleId: "hra.landlord-pan", input: hraInput({ annualRentPaid: confirmed(rs(120000)), landlords: [landlord(), landlord({ id: "landlord-2", panPresent: confirmed(false) })] }), subjectId: "landlord-2", status: "issue" },
  ...[
    { receipt: true, payment: false, status: "satisfied" as const },
    { receipt: false, payment: true, status: "satisfied" as const },
    { receipt: true, payment: true, status: "satisfied" as const },
    { receipt: false, payment: false, status: "issue" as const },
  ].map(({ receipt, payment, status }): RuleCase => ({ name: `receipt ${receipt}, payment proof ${payment}`, ruleId: "hra.monthly-proofs",
    input: hraInput({ periods: [period({ receiptPresent: confirmed(receipt), paymentProofPresent: confirmed(payment) })] }), subjectId: "apr", status })),
  { name: "unknown proof flags are not absent proofs", ruleId: "hra.monthly-proofs", input: hraInput({ periods: [period({ receiptPresent: undefined, paymentProofPresent: undefined })] }), subjectId: "apr", status: "needs_information" },
  { name: "a different month's receipt cannot cover May", ruleId: "hra.monthly-proofs", input: hraInput({ periods: [period(), period({ id: "may", month: confirmed("2026-05"), receiptPresent: confirmed(false) })] }), subjectId: "may", status: "issue" },
  ...(["none", "parent", "spouse", "other"] as const).map((relationship): RuleCase => ({ name: `record relationship ${relationship} without denying claim`, ruleId: "hra.landlord-relationship", input: hraInput({ landlords: [landlord({ relationship: confirmed(relationship) })] }), subjectId: "landlord-1", status: "satisfied" })),
  { name: "unknown relationship differs from none", ruleId: "hra.landlord-relationship", input: hraInput({ landlords: [landlord({ relationship: undefined })] }), subjectId: "landlord-1", status: "needs_information" },
  { name: "agreement present", ruleId: "hra.rent-agreement", input: hraInput(), subjectId: "hra", status: "satisfied" },
  { name: "agreement absent", ruleId: "hra.rent-agreement", input: hraInput({ rentAgreementPresent: confirmed(false) }), subjectId: "hra", status: "issue" },
  { name: "agreement unknown", ruleId: "hra.rent-agreement", input: hraInput({ rentAgreementPresent: undefined }), subjectId: "hra", status: "needs_information" },
];
