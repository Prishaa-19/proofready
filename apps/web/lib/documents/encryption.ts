import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import { purposeKey } from "@/lib/server-secrets";
import { base64Bytes } from "./validation";

const envelopeSchema = z.object({
  version: z.literal(1), algorithm: z.literal("AES-256-GCM"),
  nonce: base64Bytes(12), tag: base64Bytes(16), wrapped_key: base64Bytes(32),
  wrapping_key_version: z.literal("v1"), wrapping_algorithm: z.literal("AES-256-GCM"),
  wrapping_nonce: base64Bytes(12), wrapping_tag: base64Bytes(16),
}).strict();

export function wrapFileKey(key: Buffer, nonce: string, tag: string, path: string) {
  const wrappingKey = purposeKey("document-wrapping-v1");
  const wrappingNonce = randomBytes(12);
  try {
    const cipher = createCipheriv("aes-256-gcm", wrappingKey, wrappingNonce);
    cipher.setAAD(Buffer.from(path));
    const wrapped = Buffer.concat([cipher.update(key), cipher.final()]);
    return { version: 1 as const, algorithm: "AES-256-GCM" as const, nonce, tag,
      wrapped_key: wrapped.toString("base64"), wrapping_key_version: "v1" as const,
      wrapping_algorithm: "AES-256-GCM" as const, wrapping_nonce: wrappingNonce.toString("base64"),
      wrapping_tag: cipher.getAuthTag().toString("base64") };
  } finally { wrappingKey.fill(0); }
}

export function unwrapFileKey(value: unknown, path: string) {
  const envelope = envelopeSchema.parse(value);
  const wrappingKey = purposeKey("document-wrapping-v1");
  try {
    const decipher = createDecipheriv("aes-256-gcm", wrappingKey, Buffer.from(envelope.wrapping_nonce, "base64"));
    decipher.setAAD(Buffer.from(path));
    decipher.setAuthTag(Buffer.from(envelope.wrapping_tag, "base64"));
    return { envelope, key: Buffer.concat([decipher.update(Buffer.from(envelope.wrapped_key, "base64")), decipher.final()]) };
  } finally { wrappingKey.fill(0); }
}

export function decryptProof(bytes: Uint8Array, value: unknown, path: string) {
  const { envelope, key } = unwrapFileKey(value, path);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.nonce, "base64"));
    decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
    return Buffer.concat([decipher.update(bytes), decipher.final()]);
  } finally { key.fill(0); }
}
