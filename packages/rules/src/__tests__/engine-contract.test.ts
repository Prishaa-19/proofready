import { expect, expectTypeOf, it } from "vitest";
import { evaluateRules } from "../index";
import type { Confirmed, RulesInput } from "../types";
import { ruleset } from "./catalogue";
import { claim, confirmed, input, investment, rs } from "./helpers";

it("the input type cannot accept a raw number or draft suggestion", () => {
  expectTypeOf<number>().not.toExtend<Confirmed<number>>();
  expectTypeOf<{ state: "draft"; value: number; reference: string }>().not.toExtend<Confirmed<number>>();
});

it("replays deterministically without mutating confirmed input or rules", () => {
  const facts = input({ claims: [claim("sec123", rs(150000))], sec123: { claimId: "sec123", investments: [investment(rs(150000))] } });
  const beforeFacts = structuredClone(facts);
  const beforeRules = structuredClone(ruleset);
  const first = evaluateRules(ruleset, facts);
  expect(first).toEqual(evaluateRules(ruleset, facts));
  expect(facts).toEqual(beforeFacts);
  expect(ruleset).toEqual(beforeRules);
});

it.each(["draft", "suggested", "rejected", "stale"])("rejects runtime-forged %s values without reading their amounts", (state) => {
  // Deliberately cross the typed boundary to specify validation of untrusted persisted input.
  const facts = input({ claims: [{ ...claim("sec123"), declared: { ...confirmed(rs(10000)), state } as unknown as Confirmed<number> }] });
  const output = evaluateRules(ruleset, facts);
  expect(output.findings).toContainEqual(expect.objectContaining({ ruleId: "regime.input-contract", status: "needs_review", amounts: { declared: null, proved: null, allowed: null } }));
  expect(output.findings.filter((finding) => finding.ruleId === "sec123.cap")).toEqual([]);
});

it("does not read the ambient clock or need a current date input", () => {
  expectTypeOf<RulesInput>().not.toHaveProperty("now");
  const output = evaluateRules(ruleset, input());
  expect(output.rulesetVersion).toBe("1.0.0-draft");
});
