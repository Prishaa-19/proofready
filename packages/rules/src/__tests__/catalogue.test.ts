import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allCases } from "./cases";
import { areas, files, ruleSchema, ruleset } from "./catalogue";

const research = readFileSync(new URL("../../../../docs/01-understand/rules-research.md", import.meta.url), "utf8");
describe("offline YAML catalogue contract (not the engine)", () => {
  it("has exactly the eight requested areas with consistent version and period", () => {
    expect(files).toHaveLength(8);
    expect(files.map((file) => file.rules[0]!.category)).toEqual([...areas]);
    for (const file of files) {
      expect(file).toMatchObject({ tax_year: "2026-27", period_start: "2026-04-01", period_end: "2027-03-31", version: "1.0.0-draft", schema_version: 1 });
    }
  });
  it("has unique rule IDs and no orphan test rule IDs", () => {
    const ids = ruleset.rules.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const testCase of allCases) expect(ids).toContain(testCase.ruleId);
  });
  it.each(ruleset.rules)("$id has a new-law citation, researched official URL and positive/negative table cases", (rule) => {
    expect(ruleSchema.safeParse(rule).success).toBe(true);
    expect(rule.section).toContain("Income-tax Act 2025");
    expect(research).toContain(`(${rule.source})`);
    const cases = allCases.filter((testCase) => testCase.ruleId === rule.id);
    expect(cases.length).toBeGreaterThanOrEqual(2);
    expect(cases.some((testCase) => testCase.status === "satisfied")).toBe(true);
    if (rule.id !== "regime.employer-nps") {
      expect(cases.some((testCase) => testCase.status !== "satisfied")).toBe(true);
    }
  });
  it.each([
    "https://www.incometaxindia.gov.in.evil.example/rule",
    "https://evil.example/?official=www.incometaxindia.gov.in",
    "http://www.incometaxindia.gov.in/rule",
  ])("rejects unofficial source %s", (source) => {
    expect(ruleSchema.safeParse({ ...ruleset.rules[0], source }).success).toBe(false);
  });
  it("rejects unknown/executable operations", () => {
    expect(ruleSchema.safeParse({ ...ruleset.rules[0], check: { operation: "eval", description: "bad", parameters: {} } }).success).toBe(false);
  });
  it("every numeric YAML parameter uses non-negative safe integers", () => {
    const inspect = (value: unknown): void => {
      if (typeof value === "number") expect(Number.isSafeInteger(value) && value >= 0).toBe(true);
      else if (Array.isArray(value)) value.forEach(inspect);
      else if (value !== null && typeof value === "object") Object.values(value).forEach(inspect);
    };
    ruleset.rules.forEach((rule) => inspect(rule.check.parameters));
  });
});
