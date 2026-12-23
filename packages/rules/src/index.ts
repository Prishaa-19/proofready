import type { RulesEngine } from "./types";

export type * from "./types";

/** Red-phase API placeholder, not a rules implementation. Never returns a report. */
export const evaluateRules: RulesEngine = () => {
  throw new Error("Rules engine not implemented (intentional red phase).");
};
