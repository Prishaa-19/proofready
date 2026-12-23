import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import { purposeKey } from "@/lib/server-secrets";
const envelopeSchema = z.strictObject({ version: z.literal(1), algorithm: z.literal("AES-256-GCM"), ciphertext: z.string().max(800000), nonce: z.string(), tag: z.string(), key_version: z.enum(["extraction-text-v1", "extracted-pan-v1"]) });
export function sealText(text: string, context: string, purpose: "extraction-text-v1" | "extracted-pan-v1") {
  const key = purposeKey(purpose); const nonce = randomBytes(12);
  try { const cipher = createCipheriv("aes-256-gcm", key, nonce); cipher.setAAD(Buffer.from(context));
    return { version: 1, algorithm: "AES-256-GCM", ciphertext: Buffer.concat([cipher.update(text, "utf8"), cipher.final()]).toString("base64"), nonce: nonce.toString("base64"), tag: cipher.getAuthTag().toString("base64"), key_version: purpose };
  } finally { key.fill(0); }
}
export function openText(value: unknown, context: string, purpose: "extraction-text-v1" | "extracted-pan-v1"): string {
  const envelope = envelopeSchema.parse(value); if (envelope.key_version !== purpose) throw new Error("Envelope unavailable.");
  const key = purposeKey(purpose);
  try { const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.nonce, "base64")); decipher.setAAD(Buffer.from(context)); decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
    const bytes = Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, "base64")), decipher.final()]);
    try { return bytes.toString("utf8"); } finally { bytes.fill(0); }
  } finally { key.fill(0); }
}
export function sealPan(pan: string, context: string) { return { ...sealText(pan, context, "extracted-pan-v1"), last4: pan.slice(-4) }; }
