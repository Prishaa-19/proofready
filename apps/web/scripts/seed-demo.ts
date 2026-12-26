import { randomBytes, randomUUID, createHash, createCipheriv } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { RuleExtractor, rupeesToPaise, specsFor } from "@proofready/extract";
import { readPdfText } from "@proofready/extract/pdf-server";
import { createServiceClient } from "../lib/supabase/admin";
import { getSupabaseConfig } from "../lib/auth-config";
import { demoCredentials } from "../lib/demo/config";
import { encryptLandlordPan } from "../lib/declarations/pan";
import { wrapFileKey } from "../lib/documents/encryption";
import { sealPan, sealText } from "../lib/extraction/encryption";
import { calculateReport, type Snapshot } from "../lib/report/model";
import { parseReportFact } from "../lib/report/facts";
import type { Database, Tables, TablesInsert } from "../lib/database.types";
import { generateDemoFixtures } from "./demo-fixtures";

async function seed() {
  const credentials = demoCredentials(); if (!credentials) throw new Error("Configure the ignored demo credentials first.");
  const admin = createServiceClient(); const config = getSupabaseConfig(); const marker = createHash("sha256").update(credentials.email).digest("hex");
  const matches: { id: string }[] = []; let collision = false;
  for (let page = 1; page <= 100; page++) {
    const result = await admin.auth.admin.listUsers({ page, perPage: 100 }); if (result.error) throw new Error("Demo identity lookup failed.");
    for (const user of result.data.users) { if (user.app_metadata.proofready_demo === true && user.app_metadata.demo_key === marker) matches.push({ id: user.id }); else if (user.email === credentials.email) collision = true; }
    if (result.data.users.length < 100) break;
    if (page === 100) throw new Error("Demo identity lookup exceeds the supported bound.");
  }
  if (matches.length > 1 || collision) throw new Error("Refusing to reset an unmarked or ambiguous account.");
  const attributes = { ...credentials, email_confirm: true, app_metadata: { proofready_demo: true, demo_key: marker }, user_metadata: { display_name: "ProofReady Demo" } };
  const identity = matches[0] ? await admin.auth.admin.updateUserById(matches[0].id, attributes) : await admin.auth.admin.createUser(attributes);
  if (identity.error || !identity.data.user) throw new Error("Demo account setup failed.");
  const userId = identity.data.user.id;
  const user = createClient<Database>(config.url, config.publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  if ((await user.auth.signInWithPassword(credentials)).error) throw new Error("Demo sign-in failed.");
  const onboarding = await user.rpc("complete_onboarding", { selected_regime: "old" }); if (onboarding.error || !onboarding.data) throw new Error("Demo workspace failed."); const yearId = onboarding.data;
  // Destructive reset is scoped to this administrator-marked synthetic identity.
  const objects = await admin.from("documents").select("storage_path").eq("user_id", userId); if (objects.error) throw new Error("Demo reset lookup failed.");
  const paths = objects.data.map((row) => row.storage_path);
  if (paths.some((path) => !path.startsWith(`${userId}/`) || path.includes(".."))) throw new Error("Unexpected demo object path; reset stopped.");
  for (let i = 0; i < paths.length; i += 100) { if ((await admin.storage.from("documents").remove(paths.slice(i, i + 100))).error) throw new Error("Demo file cleanup failed."); }
  for (const table of ["reminders", "reconciliations", "findings", "rule_runs", "extracted_fields", "declarations", "landlords", "documents", "audit_log"] as const) {
    const client = table === "documents" ? admin : user;
    if ((await client.from(table).delete().eq("user_id", userId)).error) throw new Error("Demo row cleanup failed.");
  }
  await generateDemoFixtures(); const now = new Date().toISOString();
  const scope = { user_id: userId, tax_year_id: yearId };
  const landlordId = randomUUID();
  if ((await user.from("landlords").insert({ ...scope, id: landlordId, name: "Mira Sample", address: { line1: "SAMPLE Road, Bengaluru" }, relationship: "none", ...encryptLandlordPan("ABCDE1234F", `${userId}/${yearId}/${landlordId}`) })).error) throw new Error("Demo landlord failed.");
  async function upload(name: string, kind: string) {
    const bytes = await readFile(new URL(`../../../samples/synthetic/${name}.pdf`, import.meta.url)); const id = randomUUID(); const path = `${userId}/${yearId}/${id}.pdf`;
    const key = randomBytes(32); const nonce = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", key, nonce); const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
    const envelope = wrapFileKey(key, nonce.toString("base64"), cipher.getAuthTag().toString("base64"), path); key.fill(0);
    if ((await admin.storage.from("documents").upload(path, body, { contentType: "application/octet-stream", upsert: false })).error) throw new Error("Demo file failed.");
    const pages = await readPdfText(bytes); const proposals = await new RuleExtractor().extract(kind, pages);
    if ((await admin.from("documents").insert({ ...scope, id, kind, origin: "uploaded", display_name: `SAMPLE ${name}`, storage_path: path, mime_type: "application/pdf", size_bytes: bytes.length,
      content_digest: createHash("sha256").update(bytes).digest("hex"), file_envelope: envelope, uploaded_at: now, status: "ready", classification_confirmed_at: now, text_envelope: sealText(JSON.stringify(pages), `${userId}/${yearId}/${id}`, "extraction-text-v1") })).error) throw new Error("Demo document failed.");
    const fields: TablesInsert<"extracted_fields">[] = Object.entries(proposals).filter(([, field]) => field.value !== null).map(([key, field]) => {
      const fieldId = randomUUID(); const spec = specsFor(kind)[key]!;
      return { ...scope, id: fieldId, logical_field_id: fieldId, document_id: id, field_key: key, source_kind: "pdf_text", source_revision: 1, source_location: { page: field.page }, value_type: spec.type,
        review_status: "confirmed", confirmed_at: now, confirmed_by: userId, confidence: field.confidence,
        ...(spec.type === "amount_paise" ? { confirmed_amount_paise: rupeesToPaise(field.value!) } : { confirmed_value: spec.type === "pan" ? sealPan(field.value!, `${userId}/${yearId}/${id}/${fieldId}`) : field.value }) };
    });
    if (fields.length && (await user.from("extracted_fields").insert(fields)).error) throw new Error("Demo confirmations failed.");
    return id;
  }
  const originalRent = await upload("rent-receipt", "rent_receipt"); // Preserved, confirmed and intentionally not counted twice.
  const insurance = await upload("insurance-receipt", "insurance_premium"); const home = await upload("home-loan-certificate", "home_loan_certificate");
  const rent = await upload("demo-rent-ledger", "rent_receipt"); const cash = await upload("demo-cash-insurance", "insurance_premium"); const investment = await upload("demo-section123", "section_123_proof"); const agreement = await upload("demo-rent-agreement", "rent_agreement");
  async function declaration(body: Omit<TablesInsert<"declarations">, "user_id" | "tax_year_id">, facts: Record<string, string> = {}) {
    const id = randomUUID(); const inserted = await user.from("declarations").insert({ ...scope, id, status: "confirmed", confirmed_at: now, ...body }).select("revision,category").single(); if (inserted.error) throw new Error("Demo declaration failed.");
    const { categoryArea } = await import("../lib/report/model");
    for (const [key, raw] of Object.entries(facts)) { const { spec, value } = parseReportFact(categoryArea[inserted.data.category]!, key, raw);
      if ((await user.from("extracted_fields").insert({ ...scope, declaration_id: id, field_key: `report.${key}`, source_kind: "manual", source_revision: inserted.data.revision,
        value_type: spec.type, review_status: "confirmed", confirmed_at: now, confirmed_by: userId, ...(spec.type === "amount_paise" ? { confirmed_amount_paise: value as number } : { confirmed_value: value }) })).error) throw new Error("Demo eligibility fact failed."); }
  }
  await declaration({ category: "hra", label: "SAMPLE Bengaluru rent", declared_amount_paise: 36000000, monthly_rent_paise: 3000000, period_start: "2026-04-01", period_end: "2027-03-31", landlord_id: landlordId, details: { city: "Bengaluru" }, evidence_document_ids: [rent, agreement] }, { salary: "60000", hra_received: "30000", occupied: "yes", owned: "no" });
  await declaration({ category: "section_123", label: "SAMPLE aggregate qualifying investments", declared_amount_paise: 18000000, period_start: "2026-06-15", period_end: "2026-06-15", details: { investment_category: "other" }, evidence_document_ids: [investment] }, { eligible: "yes" });
  const healthFacts = { beneficiary_eligible: "yes", scheme_eligible: "yes", attributed: "yes", uninsured: "no" };
  await declaration({ category: "section_126", label: "SAMPLE parents premium", declared_amount_paise: 2500050, period_start: "2026-06-15", period_end: "2026-06-15", details: { beneficiary: "parents", senior_citizen: true, health_kind: "insurance", payment_mode: "non_cash" }, evidence_document_ids: [insurance] }, healthFacts);
  await declaration({ category: "section_126", label: "SAMPLE cash premium", declared_amount_paise: 2500000, period_start: "2026-06-15", period_end: "2026-06-15", details: { beneficiary: "self_family", senior_citizen: false, health_kind: "insurance", payment_mode: "cash" }, evidence_document_ids: [cash] }, healthFacts);
  await declaration({ category: "home_loan_interest", label: "SAMPLE self-occupied house", declared_amount_paise: 18000050, details: { property_use: "self_occupied", lender_certificate: true }, evidence_document_ids: [home] }, { purpose: "acquisition", borrowed_on: "2024-04-01", completed_on: "2025-04-01", pre_completion: "0" });
  for (const category of ["lta", "employer_nps"]) await declaration({ category, label: "SAMPLE explicitly not claimed", declared_amount_paise: 0, status: "not_applicable", confirmed_at: null });
  const [year, declarations, documents, landlords, fields] = await Promise.all([user.from("tax_years").select("*").eq("id", yearId).single(), user.from("declarations").select("*").eq("tax_year_id", yearId), user.from("documents").select("*").eq("tax_year_id", yearId), user.from("landlords").select("*").eq("tax_year_id", yearId), user.from("extracted_fields").select("*").eq("tax_year_id", yearId)]);
  if (!year.data || !declarations.data || !documents.data || !landlords.data || !fields.data) throw new Error("Demo verification snapshot unavailable.");
  const snapshot: Snapshot = { userId, year: year.data, declarations: declarations.data as Tables<"declarations">[], documents: documents.data, landlords: landlords.data, fields: fields.data };
  const report = calculateReport(snapshot);
  if (report.output.findings.filter((finding) => finding.ruleId === "hra.monthly-proofs" && finding.status === "issue").length !== 2 || report.output.findings.some((finding) => finding.ruleId === "hra.landlord-pan" && finding.status !== "satisfied") || !report.output.findings.some((finding) => finding.ruleId === "sec123.cap" && finding.status === "issue") || !report.output.findings.some((finding) => finding.ruleId === "sec126.payment-mode" && finding.status === "issue")) throw new Error("Demo scenario did not produce its intended findings.");
  void originalRent; await user.auth.signOut({ scope: "local" });
  process.stdout.write("Demo reset complete: old regime, synthetic confirmed evidence, two missing rent months, over-cap section 123 and a cash premium. No credentials displayed. Run checks in the demo to save its report.\n");
}
seed().catch((error: unknown) => { const reason = error instanceof Error && /^(Demo |Refusing |Unexpected demo |Configure the ignored)/.test(error.message) ? error.message : "Unexpected runtime failure (details suppressed).";
  process.stderr.write(`Demo seed stopped: ${reason} No credentials or provider response details are printed. Rerun resets only the marked synthetic account.\n`); process.exitCode = 1; });
