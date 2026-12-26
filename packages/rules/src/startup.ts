/** Local startup adapter only. Evaluation in engine.ts performs no I/O. */
import { readFileSync } from "node:fs";
import { fileURLToPath, URL as NodeURL } from "node:url";
import { areas, loadYamlRules } from "./ruleset.js";

const yamlFiles = Object.fromEntries(areas.map((area) => [area,
  readFileSync(fileURLToPath(new NodeURL(`../rules/2026-27/${area}.yaml`, import.meta.url)), "utf8"),
])) as Record<(typeof areas)[number], string>;

// Eager on package startup: a broken/missing source or rules file prevents startup.
function freeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}
export const rules202627 = freeze(loadYamlRules(yamlFiles));
