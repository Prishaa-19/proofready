import { createDecipheriv } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { declarationSchema, landlordSchema, isMetro, metroCities, rupeesToPaise, paiseToRupees } from "@/lib/declarations/validation";
import { encryptLandlordPan } from "@/lib/declarations/pan";
import { purposeKey } from "@/lib/server-secrets";
import { acceptScreenedText } from "@/lib/documents/screening";
import { suspectedAadhaar } from "@/lib/privacy";
import { saveDeclaration, saveLandlord } from "@/lib/declarations/service";

const mocks = vi.hoisted(() => ({ session: vi.fn(), workspace: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireSession: mocks.session, getWorkspace: mocks.workspace }));
const landlordId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const oldYear = { id: landlordId, regime: "old", regime_confirmed_at: "2026-12-23" };
const fixtures = [
  { category: "hra", amount: "120000", monthlyRent: "10000.01", fromMonth: "2026-04", toMonth: "2027-03", city: "Pune", landlordId },
  { category: "section_123", amount: "150000.01", item: "ppf", paymentDate: "2026-04-01" },
  { category: "section_126", amount: "5000", beneficiary: "parents", senior: "yes", kind: "checkup", mode: "cash", paymentDate: "2027-03-31" },
  { category: "home_loan_interest", amount: "200000", selfOccupied: "yes", certificate: "no" },
  { category: "lta", amount: "9000", journeyDate: "2026-12-25", destination: "Jaipur", domestic: "yes" },
  { category: "employer_nps", amount: "140000", salary: "1000000", government: "no" },
];
beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv("PAN_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  mocks.session.mockResolvedValue({ userId: landlordId, supabase: { from: mocks.from } });
  mocks.workspace.mockResolvedValue(oldYear);
});
afterEach(() => vi.unstubAllEnvs());

describe("declaration decimal conversion and strict schemas", () => {
  it.each([["0", 0], ["0.01", 1], ["1.10", 110], ["150000.01", 15000001], ["90071992547409.91", Number.MAX_SAFE_INTEGER]] as const)("parses %s exactly into whole paise", (input, output) => {
    expect(rupeesToPaise(input)).toBe(output); expect(rupeesToPaise(paiseToRupees(output))).toBe(output);
  });
  it.each(["", "1,000", "-1", "1.001", "1e5", "NaN", "Infinity", "00.1", "90071992547409.92"])("rejects invalid or unsafe rupees %s", (value) => expect(() => rupeesToPaise(value)).toThrow());
  it.each([0.1, -1, Number.MAX_SAFE_INTEGER + 1, NaN])("rejects invalid stored paise", (value) => expect(() => paiseToRupees(value)).toThrow());
  it.each(fixtures)("accepts a draft $category without applying deduction caps", (input) => {
    const result = declarationSchema.parse(input); expect(result.amount).toBe(rupeesToPaise(input.amount));
  });
  it.each(metroCities)("derives %s from Rule 279", (city) => expect(isMetro(` ${city.toLowerCase()} `)).toBe(true));
  it.each(["Jaipur", "Mumbai suburbs", "", "New Delhi"])("does not infer a metro from an unmatched name", (city) => expect(isMetro(city)).toBe(false));
  it.each([{ fromMonth: "2026-03" }, { toMonth: "2027-04" }, { fromMonth: "2027-03", toMonth: "2026-04" }, { city: "ABCDE1234F" }, { city: "1234 5678 9012" }, { metro: true }, { revision: 2 }])("rejects an unsafe HRA patch", (patch) => expect(declarationSchema.safeParse({ ...fixtures[0], ...patch }).success).toBe(false));
  it.each(["2026-03-31", "2027-04-01", "2026-02-30"])("rejects dates outside the supported income year", (paymentDate) => expect(declarationSchema.safeParse({ ...fixtures[1], paymentDate }).success).toBe(false));
  it("rejects unknown keys and identifiers in generic landlord fields", () => {
    const safe = { name: "Synthetic Landlord", address: "Synthetic Road", relationship: "none", pan: "ABCDE1234F" };
    expect(landlordSchema.safeParse(safe).success).toBe(true);
    for (const patch of [{ aadhaar: "rejected" }, { address: "ABCDE1234F" }, { name: "Aadhaar" }, { revision: 2 }]) expect(landlordSchema.safeParse({ ...safe, ...patch }).success).toBe(false);
  });
});

describe("PAN encryption and server regime boundary", () => {
  it("stores only a fresh authenticated envelope and suffix, never plaintext", () => {
    const pan = "ABCDE1234F"; const context = "synthetic-owner/year/landlord";
    const protectedPan = encryptLandlordPan(pan, context);
    expect(JSON.stringify(protectedPan)).not.toContain(pan);
    expect(protectedPan.pan_last4).toBe("234F");
    expect(encryptLandlordPan(pan, context).pan_ciphertext).not.toBe(protectedPan.pan_ciphertext);
    const bytes = Buffer.from(protectedPan.pan_ciphertext.slice(2), "hex");
    expect(bytes.length).toBe(39); expect(bytes[0]).toBe(1);
    const key = purposeKey("landlord-pan-v1");
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(1, 13));
      decipher.setAAD(Buffer.from(context)); decipher.setAuthTag(bytes.subarray(13, 29));
      expect(Buffer.concat([decipher.update(bytes.subarray(29)), decipher.final()]).equals(Buffer.from(pan))).toBe(true);
    } finally { key.fill(0); }
  });
  it.each(fixtures.filter((value) => value.category !== "employer_nps"))("blocks a forged new-regime $category save before database writes", async (input) => {
    mocks.workspace.mockResolvedValue({ ...oldYear, regime: "new" });
    expect((await saveDeclaration(input)).ok).toBe(false); expect(mocks.from).not.toHaveBeenCalled();
  });
  it("blocks landlord writes under the new regime and authenticates before parsing", async () => {
    mocks.workspace.mockResolvedValue({ ...oldYear, regime: "new" });
    expect((await saveLandlord({ name: "Synthetic", address: "Road", relationship: "none", pan: "" })).ok).toBe(false);
    expect(mocks.from).not.toHaveBeenCalled();
    mocks.session.mockRejectedValue(new Error("REDIRECT:/login"));
    await expect(saveDeclaration({})).rejects.toThrow("REDIRECT:/login");
  });
});

describe("fail-closed local privacy screening", () => {
  it.each(["Aadhaar number", "1234 5678 9012", "१२३४-५६७८-९०१२", "आधार"])("rejects suspected identifier text", (text) => { expect(suspectedAadhaar(text)).toBe(true); expect(() => acceptScreenedText(text, 99)).toThrow(); });
  it.each([["", 100], ["Insurance premium receipt", 74], ["हिंदी दस्तावेज़", 99]] as const)("rejects unreadable or unsupported screening results", (text, confidence) => expect(() => acceptScreenedText(text, confidence)).toThrow());
  it("accepts legible synthetic English without transmitting its text", () => expect(acceptScreenedText("Synthetic premium receipt paid", 90)).toBeUndefined());
  it("does not mistake standard 14-digit PDF creation timestamps for an identifier", () => expect(suspectedAadhaar("D:20261223140500Z")).toBe(false));
});
