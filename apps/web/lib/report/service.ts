import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { rules202627 } from "@proofready/rules";
import { currentWorkspace } from "@/lib/declarations/service";
import { categories, categoryLabels } from "@/lib/declarations/validation";
import { createServiceClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/database.types";
import { buildInput, calculateReport, cardsSchema, categoryArea, type Snapshot } from "./model";
import { parseReportFact } from "./facts";
const failed = { ok: false, message: "Unable to save. Refresh and check the declaration, evidence and current workspace." };
export async function reportWorkspace() {
  const session = await currentWorkspace(); const { supabase, userId, year } = session;
  const revision = await supabase.from("tax_years").select("content_revision").eq("id", year.id).eq("user_id", userId).single();
  if (revision.error) throw new Error("Workspace revision unavailable.");
  const [declarations, documents, landlords, fields] = await Promise.all([
    supabase.from("declarations").select("*").eq("user_id", userId).eq("tax_year_id", year.id).order("created_at"),
    supabase.from("documents").select("*").eq("user_id", userId).eq("tax_year_id", year.id),
    supabase.from("landlords").select("*").eq("user_id", userId).eq("tax_year_id", year.id),
    supabase.from("extracted_fields").select("*").eq("user_id", userId).eq("tax_year_id", year.id).eq("review_status", "confirmed").eq("confirmed_by", userId).is("invalidated_at", null).is("superseded_at", null),
  ]);
  if (declarations.error || documents.error || landlords.error || fields.error) throw new Error("Report inputs could not be loaded.");
  // Revision is captured before all row reads. Never stamp a mixed snapshot with
  // a later revision: the atomic save compares this original revision again.
  const first = await supabase.from("tax_years").select("content_revision").eq("id", year.id).eq("user_id", userId).single();
  if (first.error || first.data.content_revision !== revision.data.content_revision) throw new Error("Workspace changed. Refresh before checking.");
  const snapshot: Snapshot = { userId, year: { ...year, content_revision: revision.data.content_revision }, declarations: declarations.data, documents: documents.data, landlords: landlords.data, fields: fields.data };
  return { ...session, snapshot };
}
export async function runReport() {
  const { supabase, year, snapshot } = await reportWorkspace();
  try {
    const report = calculateReport(snapshot); const digest = createHash("sha256").update(JSON.stringify(rules202627)).digest("hex");
    const refs = report.fields.map((field) => ({ field_id: field.id, revision: field.revision }));
    const findings = report.output.findings.map((finding) => ({ rule_id: finding.ruleId, subject_key: finding.subjectId,
      outcome: finding.status === "satisfied" ? "pass" : finding.status === "issue" ? "gap" : finding.status, severity: finding.severity === "blocker" ? "error" : finding.severity,
      message: finding.message, fix: finding.fix, source_url: finding.source, source_reference: rules202627.rules.find((rule) => rule.id === finding.ruleId)!.section,
      observed_amount_paise: finding.amounts.proved, limit_amount_paise: finding.amounts.allowed,
      difference_amount_paise: finding.amounts.declared === null || finding.amounts.proved === null ? null : finding.amounts.declared - finding.amounts.proved }));
    const saved = await supabase.rpc("save_gap_report", { p_year: year.id, p_revision: snapshot.year.content_revision, p_version: report.output.rulesetVersion, p_digest: digest,
      p_refs: refs, p_cards: report.cards, p_findings: findings });
    return saved.error ? { ok: false, message: "Report could not be saved, or inputs changed. Refresh and run again." } : { ok: true, message: "Report saved from your current confirmed facts." };
  } catch { return { ok: false, message: "Checks could not complete. Review missing facts or unsupported amounts; no successful report was saved." }; }
}
export async function savedReport(snapshot: Snapshot) {
  const { supabase, userId } = await currentWorkspace();
  const run = await supabase.from("rule_runs").select("*").eq("user_id", userId).eq("tax_year_id", snapshot.year.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (run.error) throw new Error("Saved report could not be loaded.");
  if (!run.data) return { stale: false, report: null };
  const digest = createHash("sha256").update(JSON.stringify(rules202627)).digest("hex");
  if (run.data.status !== "completed" || run.data.input_revision !== snapshot.year.content_revision || run.data.regime !== snapshot.year.regime || run.data.ruleset_digest !== digest) return { stale: true, report: null };
  const cards = cardsSchema.safeParse(run.data.report_cards); if (!cards.success) return { stale: true, report: null };
  const findings = await supabase.from("findings").select("*").eq("user_id", userId).eq("tax_year_id", snapshot.year.id).eq("rule_run_id", run.data.id).order("created_at");
  if (findings.error) throw new Error("Findings could not be loaded.");
  return { stale: false, report: { run: run.data, cards: cards.data, findings: findings.data } };
}
export async function confirmDeclaration(raw: unknown) {
  const { supabase, userId, year } = await currentWorkspace();
  const parsed = z.strictObject({ id: z.uuid(), revision: z.number().int().positive(), documents: z.array(z.uuid()).max(100), acknowledge: z.literal(true) }).safeParse(raw);
  if (!parsed.success) return failed; const data = parsed.data;
  const row = await supabase.from("declarations").select("id,category").eq("id", data.id).eq("revision", data.revision).eq("user_id", userId).eq("tax_year_id", year.id).maybeSingle();
  if (row.error || !row.data || (year.regime === "new" && row.data.category !== "employer_nps")) return failed;
  if (data.documents.length) {
    const docs = await supabase.from("documents").select("id").in("id", data.documents).eq("user_id", userId).eq("tax_year_id", year.id).in("status", ["uploaded", "ready", "needs_review", "awaiting_consent"]);
    if (docs.error || docs.data.length !== new Set(data.documents).size) return failed;
    const classification = await createServiceClient().from("documents").update({ classification_confirmed_at: new Date().toISOString() }).in("id", data.documents).eq("user_id", userId).eq("tax_year_id", year.id);
    if (classification.error) return failed;
  }
  const saved = await supabase.from("declarations").update({ status: "confirmed", confirmed_at: new Date().toISOString(), evidence_document_ids: [...new Set(data.documents)] }).eq("id", data.id).eq("revision", data.revision).eq("user_id", userId).eq("tax_year_id", year.id).select("id").maybeSingle();
  return saved.error || !saved.data ? failed : { ok: true, message: "Declaration and evidence association confirmed. Document fields still need individual confirmation." };
}
export async function markNotClaimed(raw: unknown) {
  const { supabase, userId, year } = await currentWorkspace();
  const parsed = z.strictObject({ category: z.enum(categories), acknowledge: z.literal(true) }).safeParse(raw); if (!parsed.success) return failed;
  const category = parsed.data.category; if (year.regime === "new" && category !== "employer_nps") return failed;
  const existing = await supabase.from("declarations").select("id,status").eq("user_id", userId).eq("tax_year_id", year.id).eq("category", category);
  if (existing.error || existing.data.some((row) => row.status !== "not_applicable")) return failed;
  if (existing.data.length) return { ok: true, message: "This section is explicitly not claimed." };
  const saved = await supabase.from("declarations").insert({ user_id: userId, tax_year_id: year.id, category, label: categoryLabels[category], declared_amount_paise: 0, status: "not_applicable", confirmed_at: null });
  return saved.error ? failed : { ok: true, message: "This section is explicitly not claimed." };
}
export async function saveReportFact(raw: unknown) {
  const { supabase, userId, year } = await currentWorkspace();
  const parsed = z.strictObject({ id: z.uuid(), revision: z.number().int().positive(), key: z.string(), value: z.string().max(100) }).safeParse(raw); if (!parsed.success) return failed;
  const data = parsed.data; const declaration = await supabase.from("declarations").select("*").eq("id", data.id).eq("revision", data.revision).eq("status", "confirmed").eq("user_id", userId).eq("tax_year_id", year.id).maybeSingle();
  if (declaration.error || !declaration.data || (year.regime === "new" && declaration.data.category !== "employer_nps")) return failed;
  try {
    const { spec, value } = parseReportFact(categoryArea[declaration.data.category]!, data.key, data.value);
    const saved = await supabase.rpc("confirm_report_fact", { p_declaration: data.id, p_revision: data.revision, p_key: data.key, p_type: spec.type, p_amount: spec.type === "amount_paise" ? value as number : null, p_value: spec.type === "amount_paise" ? null : value as Json });
    return saved.error ? failed : { ok: true, message: "This fact is confirmed. Other facts are unchanged." };
  } catch { return failed; }
}
export { buildInput };
