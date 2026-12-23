/** Local startup adapter only. Evaluation in engine.ts performs no I/O. */
import { readFileSync } from "node:fs";
import { areas, loadYamlRules } from "./ruleset.js";

const yamlFiles = Object.fromEntries(areas.map((area) => [area,
  readFileSync(new URL(`../rules/2026-27/${area}.yaml`, import.meta.url), "utf8"),
])) as Record<(typeof areas)[number], string>;

// Eager on package startup: a broken/missing source or rules file prevents startup.
export const rules202627 = loadYamlRules(yamlFiles);
