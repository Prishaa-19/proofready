/** Non-negative safe integers only; runtime validation is part of the future engine. */
export type Paise = number;
/** Calendar date, YYYY-MM-DD; no implicit timezone or ambient clock. */
export type ISODate = string;
export type Regime = "old" | "new";
export type Area = "regime" | "hra" | "sec123" | "sec126" | "home-loan" | "lta" | "employer-nps" | "proofs";
export type ClaimArea = Exclude<Area, "regime" | "proofs">;
export type Severity = "blocker" | "warning" | "info";
export type FindingStatus = "satisfied" | "issue" | "needs_information" | "needs_review" | "not_applicable";

/** Constructed by the application adapter after individual field confirmation.
 * No draft, extracted, rejected or stale values belong in this boundary.
 * reference identifies the confirmed field revision, not document text or PII.
 */
export interface Confirmed<T> {
  readonly state: "confirmed";
  readonly value: T;
  readonly reference: string;
}
export type Facts<T> = { readonly [K in keyof T]?: Confirmed<T[K]> };

export interface Claim extends Facts<{ declared: Paise; proved: Paise }> {
  readonly id: string;
  readonly area: ClaimArea;
}

export interface HraPeriod extends Facts<{
  month: string; // YYYY-MM, one row per occupied month; periods must not overlap.
  salary: Paise; // Rule 279 salary for this period, including qualifying DA only.
  hraReceived: Paise;
  rentPaid: Paise;
  city: string; // Residential location, not employer headquarters.
  occupied: boolean;
  ownedByEmployee: boolean;
  receiptPresent: boolean;
  paymentProofPresent: boolean;
}> { readonly id: string }

export interface Landlord extends Facts<{
  panPresent: boolean;
  panValid: boolean;
  relationship: "none" | "parent" | "spouse" | "other";
}> { readonly id: string }

export interface HraFacts extends Facts<{
  annualRentPaid: Paise; // Entire tax year's aggregate, not only uploaded receipts.
  rentAgreementPresent: boolean;
}> {
  readonly claimId: string;
  readonly periods?: readonly HraPeriod[];
  readonly landlords?: readonly Landlord[];
}

export interface Investment extends Facts<{
  amount: Paise;
  scheduleXVEligible: boolean; // Conditions must be confirmed, not inferred by AI.
}> { readonly id: string; readonly evidenceId: string }
export interface Sec123Facts {
  readonly claimId: string;
  readonly investments?: readonly Investment[];
}

export type HealthCategory = "self_family" | "parents";
export interface HealthPayment extends Facts<{
  amount: Paise; // Confirmed amount attributable to this tax year; not a multi-year total.
  category: HealthCategory;
  kind: "insurance" | "cghs" | "checkup" | "medical";
  mode: "cash" | "non_cash";
  beneficiarySeniorCitizen: boolean; // Confirmed statutory status, not guessed from age alone.
  beneficiaryUninsured: boolean;
  eligibleBeneficiary: boolean; // Self/spouse/dependent children or parents, as applicable.
  eligibleScheme: boolean;
  attributionConfirmed: boolean; // Multi-year premiums need confirmed section 126(8) allocation.
}> { readonly id: string; readonly beneficiaryId: string }
export interface Sec126Facts {
  readonly claimId: string;
  readonly payments?: readonly HealthPayment[];
}

export interface HomeLoan extends Facts<{
  selfOccupied: boolean;
  purpose: "acquisition" | "construction" | "repair" | "renewal" | "reconstruction";
  borrowedOn: ISODate;
  completedOn: ISODate;
  lenderCertificatePresent: boolean;
  currentInterest: Paise;
  eligiblePreCompletionInstalment: Paise; // One confirmed instalment, not the whole pool.
}> { readonly id: string }
export interface HomeLoanFacts { readonly claimId: string; readonly loans?: readonly HomeLoan[] }

export interface Journey extends Facts<{
  date: ISODate;
  domestic: boolean;
  eligibleTravellers: boolean; // Includes dependency, children and exception checks.
  travelCost: Paise;
  nonTravelCost: Paise;
  shortestRouteFareCap: Paise;
  fareBasisSupported: boolean;
  priorBlockCarryover: boolean;
}> { readonly id: string }
export interface LtaFacts extends Facts<{
  allowanceReceived: Paise;
  priorBlockUnused: boolean;
}> {
  readonly claimId: string;
  /** Complete confirmed journey/claim history for calendar 2026-29, not just this TY. */
  readonly journeys?: readonly Journey[];
}

export interface EmployerNpsFacts extends Facts<{
  salary: Paise; // Section 124 salary incl. qualifying DA; excludes other allowances/perquisites.
  employer: "central_government" | "state_government" | "other";
  contribution: Paise; // Employer only; never combine with employee contributions.
  notifiedScheme: boolean;
}> { readonly claimId: string }

export interface Proof extends Facts<{
  eventDate: ISODate; // Relevant payment/occupation/travel date, not certificate issue date.
  issuedOn: ISODate;
  amount: Paise;
  attribution: "current_year" | "statutory_allocation";
}> { readonly id: string; readonly claimId: string }

export interface RulesInput {
  readonly taxYear?: Confirmed<string>;
  readonly regime?: Confirmed<Regime>;
  readonly claims: readonly Claim[];
  readonly hra?: HraFacts;
  readonly sec123?: Sec123Facts;
  readonly sec126?: Sec126Facts;
  readonly homeLoan?: HomeLoanFacts;
  readonly lta?: LtaFacts;
  readonly employerNps?: EmployerNpsFacts;
  readonly proofs?: readonly Proof[];
}

export type Operation = "input_contract" | "old_regime_only" | "both_regimes" |
  "hra_exemption" | "landlord_pan" | "monthly_evidence" | "landlord_relationship" |
  "rent_agreement" | "investment_cap" | "investment_eligibility" | "evidence_uniqueness" |
  "health_category_caps" | "health_checkup_cap" | "health_payment_mode" |
  "health_medical_eligibility" | "self_occupied_interest" | "lender_certificate" |
  "lta_journey_count" | "lta_travel_cost" | "lta_eligibility" | "employer_nps_cap" |
  "proof_tax_year" | "proof_shortfall";
export type DataValue = string | number | boolean | null | readonly DataValue[] | { readonly [key: string]: DataValue };
export interface RuleDefinition {
  readonly id: string;
  readonly section: string;
  readonly category: Area;
  readonly regimes: readonly Regime[];
  readonly required_facts: readonly string[];
  readonly check: {
    readonly operation: Operation;
    readonly description: string;
    readonly parameters: Readonly<Record<string, DataValue>>;
  };
  readonly severity: Severity;
  readonly message: string;
  readonly fix: string;
  readonly source: string;
  readonly tax_years: readonly string[];
}
export interface Ruleset {
  readonly tax_year: string;
  readonly period_start: ISODate;
  readonly period_end: ISODate;
  readonly version: string;
  readonly schema_version: number;
  readonly rules: readonly RuleDefinition[];
}
export interface Finding {
  readonly ruleId: string;
  readonly subjectId: string; // Claim/period/proof ID or "input"; never raw PII.
  readonly status: FindingStatus;
  readonly severity: Severity;
  readonly message: string;
  readonly fix: string;
  readonly source: string;
  readonly amounts: {
    readonly declared: Paise | null;
    readonly proved: Paise | null;
    readonly allowed: Paise | null;
  };
  readonly missingFacts: readonly string[];
}
export interface RulesOutput {
  readonly rulesetVersion: string;
  readonly findings: readonly Finding[];
}
/** Pure: validated rules + confirmed facts in, deterministic findings out; no I/O. */
export type RulesEngine = (ruleset: Ruleset, input: RulesInput) => RulesOutput;
