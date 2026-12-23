import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { redirect } from "next/navigation";
import { requireSession, getWorkspace } from "@/lib/session";
import type { TablesInsert, Json } from "@/lib/database.types";
import { categoryLabels, declarationSchema, landlordSchema, type SaveResult } from "./validation";
import { encryptLandlordPan } from "./pan";

export const unavailable = { ok: false, message: "Unable to save. Check the fields and current workspace, then try again." };
export async function currentWorkspace() {
  const session = await requireSession();
  const year = await getWorkspace();
  if (!year || !year.regime_confirmed_at || !["old", "new"].includes(year.regime)) redirect("/app/start");
  return { ...session, year };
}
export async function saveDeclaration(raw: unknown): Promise<SaveResult> {
  const { supabase, userId, year } = await currentWorkspace();
  const result = declarationSchema.safeParse(raw);
  if (!result.success) return { ok: false, message: result.error.issues[0]?.message ?? "Check the declaration fields." };
  const data = result.data;
  if (year.regime === "new" && data.category !== "employer_nps") return { ok: false, message: "Only employer NPS applies to declarations in the new regime." };
  const details: Record<string, Json> = {};
  let start: string | null = null; let end: string | null = null;
  if (data.category === "hra") {
    details.city = data.city; // Metro is always derived from the sourced city list, never trusted input.
    start = `${data.fromMonth}-01`;
    const [endYear, month] = data.toMonth.split("-").map(Number);
    end = new Date(Date.UTC(endYear!, month!, 0)).toISOString().slice(0, 10);
    const landlord = await supabase.from("landlords").select("id").eq("id", data.landlordId).eq("user_id", userId).eq("tax_year_id", year.id).maybeSingle();
    if (landlord.error || !landlord.data) return unavailable;
  } else if (data.category === "section_123") { details.investment_category = data.item; start = end = data.paymentDate; }
  else if (data.category === "section_126") {
    Object.assign(details, { beneficiary: data.beneficiary, senior_citizen: data.senior, health_kind: data.kind, payment_mode: data.mode }); start = end = data.paymentDate;
  } else if (data.category === "home_loan_interest") Object.assign(details, { property_use: data.selfOccupied ? "self_occupied" : "let_out", lender_certificate: data.certificate });
  else if (data.category === "lta") { Object.assign(details, { journey_start: data.journeyDate, destination: data.destination, domestic: data.domestic }); start = end = data.journeyDate; }
  else details.employer_type = data.government ? "government" : "other";
  const body: TablesInsert<"declarations"> = { user_id: userId, tax_year_id: year.id, category: data.category,
    label: categoryLabels[data.category], declared_amount_paise: data.amount, details, period_start: start, period_end: end,
    monthly_rent_paise: data.category === "hra" ? data.monthlyRent : null,
    salary_paise: data.category === "employer_nps" ? data.salary : null,
    landlord_id: data.category === "hra" ? data.landlordId : null, status: "draft", confirmed_at: null };
  const saved = data.id
    ? await supabase.from("declarations").update(body).eq("id", data.id).eq("user_id", userId).eq("tax_year_id", year.id).eq("revision", data.revision!).select("id").maybeSingle()
    : await supabase.from("declarations").insert(body).select("id").single();
  if (saved.error || !saved.data) return unavailable;
  return { ok: true, message: "Declaration saved as a draft. Field-by-field confirmation is separate; this is not a verified tax claim." };
}
export async function saveLandlord(raw: unknown): Promise<SaveResult> {
  const { supabase, userId, year } = await currentWorkspace();
  const parsed = landlordSchema.safeParse(raw);
  if (!parsed.success || year.regime !== "old") return unavailable;
  const data = parsed.data; const id = data.id ?? randomUUID();
  if (data.id) {
    const owner = await supabase.from("landlords").select("id").eq("id", id).eq("user_id", userId).eq("tax_year_id", year.id).eq("revision", data.revision ?? 0).maybeSingle();
    if (owner.error || !owner.data) return unavailable;
  }
  try {
    const protectedPan = data.pan ? encryptLandlordPan(data.pan, `${userId}/${year.id}/${id}`) : data.id ? {} : { pan_ciphertext: null, pan_last4: null, pan_key_version: null };
    const body = { user_id: userId, tax_year_id: year.id, name: data.name, address: { line1: data.address }, relationship: data.relationship, ...protectedPan };
    const saved = data.id ? await supabase.from("landlords").update(body).eq("id", id).eq("user_id", userId).eq("tax_year_id", year.id).eq("revision", data.revision ?? 0).select("id").maybeSingle()
      : await supabase.from("landlords").insert({ ...body, id }).select("id").single();
    if (saved.error || !saved.data) return unavailable;
    return { ok: true, message: "Landlord saved. Only the PAN's last four characters are displayed." };
  } catch { return unavailable; }
}
export async function removeDeclaration(id: unknown): Promise<SaveResult> {
  const { supabase, userId, year } = await currentWorkspace();
  const parsed = z.uuid().safeParse(id); if (!parsed.success) return unavailable;
  const result = await supabase.from("declarations").delete().eq("id", parsed.data).eq("user_id", userId).eq("tax_year_id", year.id).select("id").maybeSingle();
  return result.error || !result.data ? unavailable : { ok: true, message: "Declaration removed." };
}
