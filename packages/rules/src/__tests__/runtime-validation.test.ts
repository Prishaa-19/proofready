import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { evaluateRules, loadYamlRules, rules202627, validateRuleset } from "../index";
import { areas } from "../ruleset";
import { input } from "./helpers";

const files = Object.fromEntries(areas.map((area) => [area, readFileSync(new URL(`../../rules/2026-27/${area}.yaml`, import.meta.url), "utf8")])) as Record<(typeof areas)[number], string>;
describe("production startup and closed ruleset validation", () => {
  it("eagerly loads all eight YAML files and 23 rules", () => {
    expect(rules202627).toEqual(loadYamlRules(files));
    expect(rules202627.rules).toHaveLength(23);
    expect(evaluateRules(rules202627, input()).findings[0]?.status).toBe("satisfied");
  });
  it.each([undefined, "", "https://example.org/tax", "http://www.incometaxindia.gov.in/rule", "https://www.incometaxindia.gov.in.evil.example/rule", "https://user:password@www.incometaxindia.gov.in/rule"])("fails loudly for invalid/missing source %s", (source) => {
    const rules = structuredClone(rules202627.rules);
    const changed = { ...rules[0], source };
    expect(() => validateRuleset({ ...rules202627, rules: [changed, ...rules.slice(1)] })).toThrow(/source/i);
  });
  it("fails at YAML load time, not just at evaluation, for a missing source", () => {
    const malformed = { ...files, hra: files.hra.replace(/ {4}source:[^\r\n]*\r?\n/g, "") };
    expect(malformed.hra).not.toContain("    source:");
    expect(() => loadYamlRules(malformed)).toThrow(/source/);
  });
  it.each([
    { operation: "eval", description: "no", parameters: {} },
    { operation: "investment_cap", description: "bad", parameters: { limit_paise: -1 } },
    { operation: "investment_cap", description: "bad", parameters: { limit_paise: 0.5 } },
    { operation: "investment_cap", description: "bad", parameters: { limit_paise: Number.MAX_SAFE_INTEGER + 1 } },
    { operation: "investment_cap", description: "bad", parameters: { limit_paise: 15000000, executable: "arbitrary" } },
  ])("rejects unsupported or invalid operation parameters $operation", (check) => {
    const rules = rules202627.rules.map((rule) => rule.id === "sec123.cap" ? { ...rule, check } : rule);
    expect(() => validateRuleset({ ...rules202627, rules })).toThrow();
  });
  it.each([
    { required_facts: ["unconfirmed.extraction"] }, { regimes: ["old"] }, { category: "hra" }, { id: "unknown.rule" },
  ])("rejects changed operation contracts %j", (change) => {
    expect(() => validateRuleset({ ...rules202627, rules: [{ ...rules202627.rules[0], ...change }, ...rules202627.rules.slice(1)] })).toThrow();
  });
  it("refuses incomplete or duplicate rule sets", () => {
    expect(() => validateRuleset({ ...rules202627, rules: rules202627.rules.slice(1) })).toThrow(/Missing required rule/);
    expect(() => validateRuleset({ ...rules202627, rules: [...rules202627.rules, rules202627.rules[0]] })).toThrow(/duplicate/);
  });
  it.each([
    "tax_year: '2026-27'\ntax_year: '2025-26'", "!!js/function 'function () {}'", "x: &x [*x]",
  ])("rejects malformed, tagged or alias YAML", (yaml) => {
    expect(() => loadYamlRules({ ...files, hra: yaml })).toThrow();
  });
});
