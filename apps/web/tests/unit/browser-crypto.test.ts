import { afterEach, expect, it, vi } from "vitest";
import { encryptUpload, decryptDownload } from "@/lib/documents/browser-crypto";
import { decryptProof, wrapFileKey } from "@/lib/documents/encryption";
afterEach(() => vi.unstubAllEnvs());
it("round-trips browser encryption with the server and private download decoder", async () => {
  vi.stubEnv("PAN_ENCRYPTION_KEY", Buffer.alloc(32, 8).toString("base64"));
  const original = new TextEncoder().encode("Synthetic proof: no personal data");
  const encrypted = await encryptUpload(original);
  const key = Buffer.from(encrypted.fileKey, "base64");
  const envelope = wrapFileKey(key, encrypted.nonce, encrypted.tag, "synthetic/path"); key.fill(0);
  expect(decryptProof(encrypted.body, envelope, "synthetic/path")).toEqual(Buffer.from(original));
  expect(await decryptDownload(encrypted.body, { key: encrypted.fileKey, nonce: encrypted.nonce, tag: encrypted.tag })).toEqual(original);
  expect(encrypted.sha256).toMatch(/^[a-f0-9]{64}$/);
});
