import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, lstatSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
const root = fileURLToPath(new URL("../../../", import.meta.url));
const file = fileURLToPath(new URL("../.env.local", import.meta.url));
if (!lstatSync(file).isFile()) throw new Error("Expected the existing ignored local environment file.");
const ignored = spawnSync("git", ["-c", `safe.directory=${root.replaceAll("\\", "/").replace(/\/$/, "")}`, "check-ignore", "--quiet", "apps/web/.env.local"], { cwd: root });
if (ignored.status !== 0) throw new Error("The local environment file must be ignored before generating credentials.");
let text = readFileSync(file, "utf8"); let changed = false;
for (const [name, generate] of [["DEMO_USER_EMAIL", () => `proofready-demo-${randomUUID()}@example.com`], ["DEMO_USER_PASSWORD", () => randomBytes(32).toString("base64url")]]) {
  const expression = new RegExp(`^${name}=(.*)$`, "gm"); const matches = [...text.matchAll(expression)];
  if (matches.length > 1) throw new Error("Duplicate demo environment variable; fix the ignored file locally.");
  if (matches.length && matches[0][1].trim().replace(/^['"]|['"]$/g, "")) continue;
  const line = `${name}=${generate()}`;
  text = matches.length ? text.replace(expression, line) : `${text.trimEnd()}\n${line}\n`; changed = true;
}
// Generated secret output, never a tracked source file or console payload.
if (changed) writeFileSync(file, text, { encoding: "utf8", mode: 0o600 });
process.stdout.write("Demo credentials configured in the ignored local environment file; values not displayed.\n");
