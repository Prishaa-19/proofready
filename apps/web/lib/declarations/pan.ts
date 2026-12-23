import "server-only";
import { createCipheriv, randomBytes } from "node:crypto";
import { purposeKey } from "@/lib/server-secrets";

/** Standard AES-GCM envelope, bound to owner/year/landlord, never returned to UI. */
export function encryptLandlordPan(pan: string, context: string) {
  if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) throw new Error("Invalid PAN.");
  const key = purposeKey("landlord-pan-v1");
  const nonce = randomBytes(12);
  try {
    const cipher = createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(Buffer.from(context));
    const ciphertext = Buffer.concat([cipher.update(pan, "utf8"), cipher.final()]);
    // Binary envelope: version(1), nonce(12), authentication tag(16), ciphertext.
    return { pan_ciphertext: `\\x${Buffer.concat([Buffer.from([1]), nonce, cipher.getAuthTag(), ciphertext]).toString("hex")}`,
      pan_last4: pan.slice(-4), pan_key_version: "landlord-pan-v1" };
  } finally { key.fill(0); }
}
