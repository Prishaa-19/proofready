import "server-only";
import { env } from "node:process";
import { z } from "zod";
export function demoCredentials() {
  const parsed = z.strictObject({ email: z.email().endsWith("@example.com"), password: z.string().min(32) }).safeParse({ email: Reflect.get(env, "DEMO_USER_EMAIL"), password: Reflect.get(env, "DEMO_USER_PASSWORD") });
  return parsed.success ? parsed.data : null;
}
