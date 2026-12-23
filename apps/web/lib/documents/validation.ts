import { z } from "zod";

export const MAX_PROOF_BYTES = 10 * 1024 * 1024;
export const extensions = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg" } as const;
export const mimeSchema = z.enum(["application/pdf", "image/png", "image/jpeg"]);
export const documentKinds = { rent_receipt: "Rent receipt", rent_agreement: "Rent agreement", insurance_premium: "Insurance premium receipt",
  section_123_proof: "Section 123 proof (PPF, ELSS, LIC, tuition, etc.)", home_loan_certificate: "Home loan interest certificate",
  lta_proof: "LTA travel proof", form_130: "Form 130 (current TY Form 16)", form_16: "Form 16 (legacy)", ais: "AIS", form_168: "Form 168 (current TY Form 26AS)", form_26as: "Form 26AS (legacy)", supporting_proof: "Other supporting proof" } as const;
export const kindSchema = z.enum(Object.keys(documentKinds) as [keyof typeof documentKinds, ...(keyof typeof documentKinds)[]]);
export function base64Bytes(length: number) {
  return z.string().max(256).refine((value) => {
    const decoded = Buffer.from(value, "base64");
    return decoded.length === length && decoded.toString("base64") === value;
  });
}
export const uploadSchema = z.object({
  taxYearId: z.uuid(), kind: kindSchema, mimeType: mimeSchema,
  sizeBytes: z.number().int().min(1).max(MAX_PROOF_BYTES),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  fileKey: base64Bytes(32), nonce: base64Bytes(12), tag: base64Bytes(16),
}).strict();

// Signature checks establish the accepted file type, not malware safety or a
// complete PDF/image parse. Local privacy screening remains a prerequisite.
export function sniffProofType(bytes: Uint8Array) {
  const buffer = Buffer.from(bytes);
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (buffer.length >= 4 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return "image/jpeg";
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-" && buffer.subarray(-2048).includes(Buffer.from("%%EOF"))) return "application/pdf";
  return null;
}
