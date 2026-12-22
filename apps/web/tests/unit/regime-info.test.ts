import { describe, expect, it } from "vitest";
import { getRegimeInfo, type Regime } from "@/lib/regime-info";

describe("TY 2026–27 regime display guidance (Act 2025 section 202(2))", () => {
  it.each<{ regime: Regime; available: string[]; unavailable: string[] }>([
    { regime: "old", available: ["hra", "section_123", "section_126", "home_loan_interest", "lta", "employer_nps"], unavailable: [] },
    { regime: "new", available: ["employer_nps"], unavailable: ["hra", "section_123", "section_126", "home_loan_interest", "lta"] },
  ])("shows the sourced availability for $regime regime", ({ regime, available, unavailable }) => {
    const info = getRegimeInfo(regime);
    expect(info.available.map((claim) => claim.id)).toEqual(available);
    expect(info.unavailable.map((claim) => claim.id)).toEqual(unavailable);
    expect(new URL(info.source).hostname).toBe("www.incometaxindia.gov.in");
  });
});
