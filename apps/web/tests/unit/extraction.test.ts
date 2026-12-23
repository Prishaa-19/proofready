import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sealPan, sealText, openText } from "@/lib/extraction/encryption";
import { extractDocument, confirmField } from "@/lib/extraction/service";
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
  vi.stubEnv("OPENAI_API_KEY", ""); expect((await extractDocument({ ...request, consent: true })).ok).toBe(false); expect(mocks.service).not.toHaveBeenCalled();
});
