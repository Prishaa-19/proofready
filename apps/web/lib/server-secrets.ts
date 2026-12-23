import "server-only";
import { env } from "node:process";
import { hkdfSync } from "node:crypto";

export function getSecretKey() {
  const key: unknown = Reflect.get(env, "SUPABASE_SECRET_KEY");
  if (typeof key !== "string" || !key.startsWith("sb_secret_") || key.trim() !== key) {
    throw new Error("Server service configuration is incomplete.");
  }
  return key;
}

export function purposeKey(purpose: "document-wrapping-v1" | "magic-link-limits-v1" | "landlord-pan-v1" | "extraction-text-v1" | "extracted-pan-v1") {
  const configured: unknown = Reflect.get(env, "PAN_ENCRYPTION_KEY");
  if (typeof configured !== "string") throw new Error("Server encryption configuration is incomplete.");
  const master = Buffer.from(configured, "base64");
  if (master.length !== 32 || master.toString("base64") !== configured) {
    throw new Error("Server encryption configuration is incomplete.");
  }
  try {
    return Buffer.from(hkdfSync("sha256", master, "ProofReady", purpose, 32));
  } finally { master.fill(0); }
}
