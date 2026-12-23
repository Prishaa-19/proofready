import type { Claim, Confirmed, Finding, FindingStatus, RuleDefinition } from "./types.js";

export class InformationRequired extends Error {
  constructor(readonly facts: readonly string[]) { super("Required confirmed facts missing"); }
}
export class ReviewRequired extends Error {}
export const value = <T>(fact: Confirmed<T> | undefined, path: string): T => {
  if (!fact) throw new InformationRequired([path]);
  return fact.value;
};
export function list<T>(items: readonly T[] | undefined, path: string): readonly T[] {
  if (!items) throw new InformationRequired([path]);
  return items;
}
export function sum(items: readonly number[]): number {
  const exact = items.reduce((total, item) => total + BigInt(item), 0n);
  return whole(exact);
}
export function whole(numerator: bigint, denominator = 1n): number {
  if (numerator < 0n || numerator % denominator !== 0n || numerator / denominator > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new ReviewRequired("Unrepresentable whole-paise result");
  }
  return Number(numerator / denominator);
}
export const min = (...values: bigint[]): bigint => values.reduce((a, b) => a < b ? a : b);
export const missing = (path: string): never => { throw new InformationRequired([path]); };
export type Result = { status: FindingStatus; allowed?: number | null; missingFacts?: readonly string[] };
export const satisfied = (): Result => ({ status: "satisfied" });
export const flag = (condition: boolean): Result => ({ status: condition ? "satisfied" : "issue" });
export function allowance(claim: Claim, allowed: number, excess = false): Result {
  const declared = value(claim.declared, "claims.declared");
  return { status: declared > allowed || excess ? "issue" : "satisfied", allowed: Math.min(declared, allowed) };
}
export function finding(rule: RuleDefinition, subjectId: string, claim: Claim | undefined, evaluate: () => Result): Finding {
  let result: Result;
  try { result = evaluate(); }
  catch (error) {
    if (error instanceof InformationRequired) result = { status: "needs_information", missingFacts: error.facts };
    else if (error instanceof ReviewRequired) result = { status: "needs_review" };
    else throw error;
  }
  return { ruleId: rule.id, subjectId, severity: rule.severity, message: rule.message, fix: rule.fix, source: rule.source,
    status: result.status, amounts: { declared: claim?.declared?.value ?? null, proved: claim?.proved?.value ?? null, allowed: result.allowed ?? null },
    missingFacts: result.missingFacts ?? [] };
}
