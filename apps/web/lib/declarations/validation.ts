import { z } from "zod";
import { containsPan, suspectedAadhaar } from "@/lib/privacy";

export const metroCities = ["Mumbai", "Kolkata", "Delhi", "Chennai", "Hyderabad", "Pune", "Ahmedabad", "Bengaluru"] as const;
export const metroSource = "https://www.incometaxindia.gov.in/documents/d/guest/en-notified-it-rules-2026-20-03-2026-pdf";
export const isMetro = (city: string) => metroCities.some((metro) => metro.toLowerCase() === city.trim().toLowerCase());
export function rupeesToPaise(value: string): number {
  const text = value.trim();
  if (!/^(0|[1-9]\d{0,13})(\.\d{1,2})?$/.test(text)) throw new Error("Enter non-negative rupees with at most two decimal places, without commas.");
  const [whole, fraction = ""] = text.split(".");
  const paise = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (paise > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount is too large.");
  return Number(paise);
}
export function paiseToRupees(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid paise.");
  const paise = BigInt(value);
  return `${paise / 100n}.${String(paise % 100n).padStart(2, "0")}`;
}
const money = z.string().transform((text, context) => {
  try { return rupeesToPaise(text); } catch { context.addIssue({ code: "custom", message: "Use non-negative rupees with up to two decimals and no commas." }); return z.NEVER; }
});
export const safeText = (max: number) => z.string().trim().min(1).max(max)
  .refine((text) => !suspectedAadhaar(text) && !containsPan(text) && !Array.from(text).some((character) => character.charCodeAt(0) < 32), "Remove identifiers from this field.");
const month = z.string().regex(/^202[67]-(0[1-9]|1[0-2])$/).refine((value) => value >= "2026-04" && value <= "2027-03", "Choose a month within TY 2026-27.");
const date = z.iso.date().refine((value) => value >= "2026-04-01" && value <= "2027-03-31", "Choose a date within TY 2026-27.");
const yesNo = z.enum(["yes", "no"]).transform((value) => value === "yes");
const common = { id: z.uuid().optional(), revision: z.number().int().positive().optional(), amount: money };
export const declarationSchema = z.discriminatedUnion("category", [
  z.strictObject({ ...common, category: z.literal("hra"), monthlyRent: money, fromMonth: month, toMonth: month, city: safeText(100), landlordId: z.uuid() }),
  z.strictObject({ ...common, category: z.literal("section_123"), item: z.enum(["ppf", "elss", "life_insurance", "tuition", "epf", "home_principal", "five_year_deposit", "other"]), paymentDate: date }),
  z.strictObject({ ...common, category: z.literal("section_126"), beneficiary: z.enum(["self_family", "parents"]), senior: yesNo, kind: z.enum(["insurance", "checkup", "medical"]), mode: z.enum(["cash", "non_cash"]), paymentDate: date }),
  z.strictObject({ ...common, category: z.literal("home_loan_interest"), selfOccupied: yesNo, certificate: yesNo }),
  z.strictObject({ ...common, category: z.literal("lta"), journeyDate: date, destination: safeText(100), domestic: yesNo }),
  z.strictObject({ ...common, category: z.literal("employer_nps"), salary: money, government: yesNo }),
]).superRefine((data, context) => {
  if (data.category === "hra" && data.toMonth < data.fromMonth) context.addIssue({ code: "custom", path: ["toMonth"], message: "End month must not precede start month." });
  if ((data.id && !data.revision) || (!data.id && data.revision)) context.addIssue({ code: "custom", message: "Invalid edit revision." });
});
export const landlordSchema = z.strictObject({
  id: z.uuid().optional(), revision: z.number().int().positive().optional(), name: safeText(200), address: safeText(400),
  relationship: z.enum(["none", "parent", "spouse", "other"]),
  pan: z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$|^$/, "Enter a valid PAN or leave blank."),
}).refine((data) => Boolean(data.id) === Boolean(data.revision), "Invalid edit revision.");
export type Declaration = z.output<typeof declarationSchema>;
export type DeclarationInput = z.input<typeof declarationSchema>;
export type SaveResult = { ok: boolean; message: string };
export const categories = ["hra", "section_123", "section_126", "home_loan_interest", "lta", "employer_nps"] as const;
export const categoryLabels = { hra: "HRA", section_123: "Section 123 (80C)", section_126: "Section 126 (80D)", home_loan_interest: "Home loan interest", lta: "LTA journey", employer_nps: "Employer NPS (section 124)" };
