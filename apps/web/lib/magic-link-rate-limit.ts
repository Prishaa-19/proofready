import "server-only";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { purposeKey } from "@/lib/server-secrets";
import { createServiceClient } from "@/lib/supabase/admin";

export function trustedClientIp(values: Pick<Headers, "get">, onVercel: boolean) {
  const value = onVercel ? values.get("x-real-ip")?.trim() : undefined;
  if (!value || !isIP(value)) return "unknown-client";
  // Canonicalise IPv6 so alternate spellings cannot create separate budgets.
  return isIP(value) === 6 ? new URL(`http://[${value}]`).hostname.slice(1, -1) : value;
}

export function rateLimitDigests(email: string, ip: string) {
  const key = purposeKey("magic-link-limits-v1");
  const digest = (label: string, value: string) => createHmac("sha256", key).update(`${label}:${value}`).digest("hex");
  try { return { email_digest: digest("email", email.trim().toLowerCase()), ip_digest: digest("ip", ip) }; }
  finally { key.fill(0); }
}

export async function consumeMagicLinkBudget(email: string) {
  const ip = trustedClientIp(await headers(), process.env.VERCEL === "1");
  const result = await createServiceClient().rpc("consume_magic_link_budget", rateLimitDigests(email, ip));
  if (result.error || typeof result.data !== "boolean") throw new Error("Sign-in protection is temporarily unavailable.");
  return result.data;
}
