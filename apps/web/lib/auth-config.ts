import "server-only";
import { env as serverEnvironment } from "node:process";
import { z } from "zod";

function readServerEnvironment(name: string): string | undefined {
  // Reflective lookup deliberately prevents NEXT_PUBLIC_* build-time substitution.
  // Turbopack follows aliases, including named node:process env imports.
  const value: unknown = Reflect.get(serverEnvironment, name);
  return typeof value === "string" ? value : undefined;
}

function safeHttpUrl(value: string) {
  try {
    const parsed = new URL(value);
    return !parsed.username && !parsed.password && !parsed.search && !parsed.hash
      && (parsed.protocol === "https:" || (parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname)));
  } catch {
    return false;
  }
}

const configSchema = z.object({
  url: z.string().trim().refine(safeHttpUrl),
  publishableKey: z.string().trim().min(1).refine((key) => !key.startsWith("sb_secret_")),
});

export function getSupabaseConfig() {
  // Read at request time: these values are used only by server code, not bundled clients.
  const result = configSchema.safeParse({
    url: readServerEnvironment("NEXT_PUBLIC_SUPABASE_URL"),
    publishableKey: readServerEnvironment("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
  });
  if (!result.success) throw new Error("Server authentication configuration is incomplete.");
  return result.data;
}

export function getAppOrigin() {
  const configured = readServerEnvironment("NEXT_PUBLIC_APP_URL")?.trim();
  const value = configured || (process.env.NODE_ENV !== "production" ? "http://localhost:3000" : "");
  if (!value || !safeHttpUrl(value)) throw new Error("Configure the application origin before sending sign-in links.");
  const parsed = new URL(value);
  if (parsed.pathname !== "/") throw new Error("The application URL must be an origin without a path.");
  return parsed.origin;
}
