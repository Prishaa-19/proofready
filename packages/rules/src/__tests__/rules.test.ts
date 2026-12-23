import { describe } from "vitest";
import { tables } from "./cases";
import { runTable } from "./helpers";

// These must fail individually until a real evaluator replaces the throwing API stub.
for (const [area, cases] of Object.entries(tables)) {
  describe(`TY 2026-27 / ${area}`, () => runTable(cases));
}
