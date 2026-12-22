export type Regime = "old" | "new";

// TY 2026–27 display guidance, not deduction calculation or the future rules engine.
// Income-tax Act, 2025: section 202(2), retaining section 124(1)–(2).
export const regimeSource = "https://www.incometaxindia.gov.in/documents/d/guest/income_tax_act_2025_as_amended_by_fa_act_2026-pdf#page=265";
export const claims = [
  { id: "hra", label: "HRA exemption" },
  { id: "section_123", label: "Section 123 investments (old section 80C)" },
  { id: "section_126", label: "Section 126 health insurance (old section 80D)" },
  { id: "home_loan_interest", label: "Home-loan interest for a self-occupied home" },
  { id: "lta", label: "LTA" },
  { id: "employer_nps", label: "Employer NPS contributions (section 124 / old section 80CCD(2))" },
] as const;

export function getRegimeInfo(regime: Regime) {
  return {
    available: claims.filter((claim) => regime === "old" || claim.id === "employer_nps"),
    unavailable: claims.filter((claim) => regime === "new" && claim.id !== "employer_nps"),
    source: regimeSource,
  };
}
