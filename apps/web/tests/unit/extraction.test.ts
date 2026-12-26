import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { wrapFileKey } from "@/lib/documents/encryption";
import { sealPan, sealText, openText } from "@/lib/extraction/encryption";
import { extractDocument, confirmField, canStartReading } from "@/lib/extraction/service";
const mocks = vi.hoisted(() => ({ session: vi.fn(), owned: vi.fn(), service: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireSession: mocks.session }));
vi.mock("@/lib/documents/service", () => ({ ownedDocument: mocks.owned }));
vi.mock("@/lib/supabase/admin", () => ({ createServiceClient: mocks.service }));
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("PAN_ENCRYPTION_KEY", Buffer.alloc(32, 6).toString("base64")); mocks.session.mockResolvedValue({ userId: "synthetic" }); });
afterEach(() => vi.unstubAllEnvs());
it("encrypts source text with owner/document binding and does not store its key", () => {
  const text = "Synthetic source PAN ABCDE1234F"; const protectedText = sealText(text, "owner/year/document", "extraction-text-v1");
  expect(JSON.stringify(protectedText)).not.toContain(text); expect(openText(protectedText, "owner/year/document", "extraction-text-v1")).toBe(text);
  expect(() => openText(protectedText, "other/year/document", "extraction-text-v1")).toThrow();
  expect(() => openText(protectedText, "owner/year/document", "extracted-pan-v1")).toThrow();
  const pan = sealPan("ABCDE1234F", "owner/year/document/logical-field"); expect(pan.last4).toBe("234F"); expect(JSON.stringify(pan)).not.toContain("ABCDE1234F");
});
it("authenticates before parsing source text or using privileged services", async () => {
  mocks.session.mockRejectedValue(new Error("REDIRECT:/login"));
  await expect(extractDocument({ password: "synthetic-password" })).rejects.toThrow("REDIRECT:/login");
  await expect(confirmField({})).rejects.toThrow("REDIRECT:/login"); expect(mocks.service).not.toHaveBeenCalled();
});
it("refuses forged consent/configuration and foreign documents before Storage/API calls", async () => {
  const request = { documentId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", revision: 1, pages: [{ page: 1, text: "SAMPLE receipt", method: "pdf_text" }], extractor: "openai", consent: false };
  mocks.owned.mockRejectedValueOnce(new Error("Unavailable.")); expect((await extractDocument(request)).ok).toBe(false);
  mocks.owned.mockResolvedValue({ id: request.documentId, status: "uploaded", revision: 1, kind: "rent_receipt" });
  vi.stubEnv("OPENAI_API_KEY", "synthetic-not-a-key"); expect((await extractDocument(request)).ok).toBe(false);
  expect((await extractDocument({ ...request, consent: true })).ok).toBe(false); // no approved text digest
  vi.stubEnv("OPENAI_API_KEY", ""); expect((await extractDocument({ ...request, consent: true })).ok).toBe(false); expect(mocks.service).not.toHaveBeenCalled();
});
it("allows recovery only after the two-minute processing lease, not at its boundary", () => {
  const instant = Date.parse("2026-12-23T00:00:00Z");
  expect(canStartReading("extracting", "2026-12-23T00:00:00Z", instant + 120000)).toBe(false);
  expect(canStartReading("extracting", "2026-12-23T00:00:00Z", instant + 120001)).toBe(true);
  expect(canStartReading("deleting", "2026-12-23T00:00:00Z", instant + 999999)).toBe(false);
});
it("checks the approved AI digest against authoritative PDF text before recording consent or calling AI", async () => {
  vi.stubEnv("OPENAI_API_KEY", "synthetic-not-a-key");
  const bytes = readFileSync(new URL("../../../../samples/synthetic/rent-receipt.pdf", import.meta.url));
  const key = randomBytes(32); const nonce = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]); const path = "synthetic/year/document.pdf";
  const envelope = wrapFileKey(key, nonce.toString("base64"), cipher.getAuthTag().toString("base64"), path); key.fill(0);
  const rpc = vi.fn(); mocks.session.mockResolvedValue({ userId: "synthetic", supabase: { rpc } });
  mocks.owned.mockResolvedValue({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", kind: "rent_receipt", status: "uploaded", revision: 1, updated_at: new Date().toISOString(), mime_type: "application/pdf", storage_path: path, file_envelope: envelope, content_digest: createHash("sha256").update(bytes).digest("hex") });
  mocks.service.mockReturnValue({ storage: { from: () => ({ download: vi.fn().mockResolvedValue({ error: null, data: new Blob([encrypted]) }) }) } });
  const result = await extractDocument({ documentId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", revision: 1, pages: [{ page: 1, text: "Forged approved document", method: "pdf_text" }], extractor: "openai", consent: true, approvedDigest: "0".repeat(64) });
  expect(result.ok).toBe(false); expect(result.message).toContain("source text changed"); expect(rpc).not.toHaveBeenCalled();
}, 30000); // Includes a cold, native PDF.js import; not a network/API call.
