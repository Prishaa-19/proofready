import { z } from "zod";
import { containsPan, suspectedAadhaar } from "./privacy";

export const SCHEMA_VERSION = "proof-fields-v1";
export const PROMPT_VERSION = "text-data-v1";
export const pageSchema = z.strictObject({ page: z.number().int().min(1).max(30), text: z.string().max(12000), method: z.enum(["pdf_text", "local_ocr"]) });
export const pagesSchema = z.array(pageSchema).min(1).max(30).refine((pages) => pages.reduce((sum, page) => sum + page.text.length, 0) <= 120000)
  .refine((pages) => pages.every((page, index) => page.page === index + 1));
export type TextPage = z.infer<typeof pageSchema>;
export const fieldSchema = z.strictObject({ value: z.string().max(500).nullable(), confidence: z.enum(["high", "medium", "low"]), page: z.number().int().min(1).max(30).nullable() });
export type ProposedField = z.infer<typeof fieldSchema>;
export type FieldType = "text" | "amount_paise" | "date" | "pan";
export type FieldSpec = { label: string; type: FieldType; labels: readonly string[] };
const text = (label: string, ...labels: string[]): FieldSpec => ({ label, type: "text", labels });
const amount = (label: string, ...labels: string[]): FieldSpec => ({ label, type: "amount_paise", labels });
const date = (label: string, ...labels: string[]): FieldSpec => ({ label, type: "date", labels });
export const fieldSpecs: Record<string, Record<string, FieldSpec>> = {
  rent_receipt: { landlord_name: text("Landlord name", "landlord(?: name)?", "received by"), landlord_pan: { label: "Landlord PAN", type: "pan", labels: ["landlord pan", "pan(?: of landlord)?"] },
    amount: amount("Rent paid", "rent(?:al)? amount", "rent paid", "amount(?: paid| received)?"), period_start: date("Period start", "period start", "rent from", "from date"), period_end: date("Period end", "period end", "rent to", "to date"), payment_date: date("Payment date", "payment date", "date(?: of payment)?") },
  insurance_premium: { insurer: text("Insurer", "insurer", "insurance company"), policy_holder: text("Policy holder", "policy ?holder(?: name)?"), insured_persons: text("Insured persons", "insured(?: persons?| names?)?"), premium: amount("Premium paid", "premium(?: paid| amount)?", "amount paid"), payment_mode: text("Payment mode", "payment mode", "mode(?: of payment)?"), payment_date: date("Payment date", "payment date", "date(?: of payment)?") },
  section_123_proof: { proof_type: text("Proof type", "proof type", "investment type", "scheme"), amount: amount("Amount paid", "amount(?: paid| invested)?", "contribution"), payment_date: date("Payment date", "payment date", "date"), name: text("Name", "name", "investor(?: name)?", "account holder") },
  home_loan_certificate: { lender: text("Lender", "lender(?: name)?", "bank"), interest: amount("Interest", "interest(?: paid| payable| amount)?"), principal: amount("Principal", "principal(?: paid| repaid| amount)?"), period_start: date("Period start", "period start", "from date"), period_end: date("Period end", "period end", "to date") },
  lta_proof: { traveller: text("Traveller", "travell?er(?: name)?", "passenger(?: name)?"), from: text("From", "from", "origin"), to: text("To", "to", "destination"), journey_date: date("Journey date", "journey date", "travel date", "date"), fare: amount("Travel fare", "fare(?: paid| amount)?", "travel cost") },
};
export const rawTextKinds = ["form_16", "form_130", "ais", "form_26as", "form_168", "supporting_proof", "rent_agreement"];
export const specsFor = (kind: string) => Object.hasOwn(fieldSpecs, kind) ? fieldSpecs[kind]! : {};
export function schemaFor(kind: string) { return z.strictObject(Object.fromEntries(Object.keys(specsFor(kind)).map((key) => [key, fieldSchema]))); }
export function jsonSchemaFor(kind: string) { const schema = z.toJSONSchema(schemaFor(kind)); delete schema.$schema; return schema; }
export type Proposals = Record<string, ProposedField>;
export interface Extractor { extract(kind: string, pages: TextPage[]): Promise<Proposals> }

export function rupeesToPaise(value: string): number {
  const clean = value.trim().replace(/^(?:INR|Rs\.?|₹)\s*/i, "");
  if (!/^(?:\d{1,14}|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(clean)) throw new Error("Invalid amount.");
  const [whole, fraction = ""] = clean.replaceAll(",", "").split(".");
  const paise = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (paise > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Unsafe amount."); return Number(paise);
}
export const formatPaise = (value: number) => `${BigInt(value) / 100n}.${String(BigInt(value) % 100n).padStart(2, "0")}`;
export function normalizeDate(value: string): string {
  const match = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return z.iso.date().parse(match ? `${match[3]}-${match[2]!.padStart(2, "0")}-${match[1]!.padStart(2, "0")}` : value.trim());
}
export function normalizeValue(spec: FieldSpec, value: string): string {
  const trimmed = value.trim().normalize("NFKC");
  if (suspectedAadhaar(trimmed)) throw new Error("Unsafe identifier.");
  if (spec.type === "amount_paise") return formatPaise(rupeesToPaise(trimmed));
  if (spec.type === "date") return normalizeDate(trimmed);
  if (spec.type === "pan") return z.string().regex(/^[A-Z]{5}\d{4}[A-Z]$/).parse(trimmed.toUpperCase());
  if (!trimmed || trimmed.length > 500 || containsPan(trimmed) || Array.from(trimmed).some((c) => c.charCodeAt(0) < 32)) throw new Error("Invalid field text.");
  return trimmed;
}
