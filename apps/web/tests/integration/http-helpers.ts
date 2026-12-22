import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

export class CookieJar {
  private values = new Map<string, string>();
  getAll() { return [...this.values].map(([name, value]) => ({ name, value })); }
  set(name: string, value: string) {
    if (value) this.values.set(name, value);
    else this.values.delete(name);
  }
  header() { return this.getAll().map(({ name, value }) => `${name}=${value}`).join("; "); }
  absorb(response: Response) {
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(";")[0] ?? "";
      const separator = pair.indexOf("=");
      if (separator > 0) this.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
  }
}

export async function startApplication() {
  const directory = fileURLToPath(new URL("../../", import.meta.url));
  if (!existsSync(new URL("../../.next/BUILD_ID", import.meta.url))) {
    throw new Error("Run pnpm build before the live HTTP integration tests.");
  }
  const reservation = createServer();
  await new Promise<void>((resolve, reject) => {
    reservation.once("error", reject);
    reservation.listen(0, "127.0.0.1", resolve);
  });
  const address = reservation.address();
  if (!address || typeof address === "string") throw new Error("Could not allocate a local test port.");
  const port = address.port;
  await new Promise<void>((resolve, reject) => reservation.close((error) => error ? reject(error) : resolve()));
  const origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [fileURLToPath(import.meta.resolve("next/dist/bin/next")),
    "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: directory, windowsHide: true,
    env: { ...process.env, NODE_ENV: "production", NEXT_PUBLIC_APP_URL: origin, NEXT_TELEMETRY_DISABLED: "1" },
    // Deliberately discard runtime diagnostics; they must not disclose credentials or codes.
    stdio: "ignore",
  });
  let failed = false;
  child.once("error", () => { failed = true; });
  const stop = async () => {
    if (child.exitCode !== null || failed) return;
    const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
    child.kill();
    await Promise.race([exited, delay(5000)]);
  };
  try {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline && !failed && child.exitCode === null) {
      try {
        const response = await fetch(`${origin}/login`, { signal: AbortSignal.timeout(2000) });
        if (response.ok) return { origin, stop };
      } catch { /* A newly spawned server is not ready yet. */ }
      await delay(150);
    }
    throw new Error("The production application did not become ready for HTTP tests.");
  } catch (error) {
    await stop();
    throw error;
  }
}

function decodeAttribute(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|quot|amp|lt|gt|apos);/gi, (entity, key: string) => {
    if (key.startsWith("#x")) return String.fromCodePoint(Number.parseInt(key.slice(2), 16));
    if (key.startsWith("#")) return String.fromCodePoint(Number.parseInt(key.slice(1), 10));
    return ({ quot: '"', amp: "&", lt: "<", gt: ">", apos: "'" } as Record<string, string>)[key] ?? entity;
  });
}

// Submit the actual rendered progressive-enhancement form, including React's
// signed/bound Server Action metadata. No action identifiers are hard-coded.
export function nativeForm(html: string, marker: string) {
  const form = html.match(/<form\b[^>]*>[\s\S]*?<\/form>/g)?.find((candidate) => candidate.includes(marker));
  if (!form) throw new Error("Expected application form was not rendered.");
  const data = new FormData();
  for (const tag of form.match(/<input\b[^>]*>/g) ?? []) {
    const attributes = Object.fromEntries([...tag.matchAll(/([\w:$.-]+)="([^"]*)"/g)]
      .map((match) => [match[1], decodeAttribute(match[2] ?? "")]));
    if (attributes.type === "hidden" && attributes.name) data.append(attributes.name, attributes.value ?? "");
  }
  return data;
}
