import "server-only";
import { env } from "node:process";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { assertPrivateText, formatPaise, maskPan, normalizeValue, pagesSchema, RuleExtractor, rupeesToPaise, specsFor, type TextPage } from "@proofready/extract";
import { minimizeAiText, OpenAIExtractor } from "@proofready/extract/openai";
import { readPdfText } from "@proofready/extract/pdf-server";
import { requireSession } from "@/lib/session";
import { ownedDocument } from "@/lib/documents/service";
import { decryptProof } from "@/lib/documents/encryption";
import { createServiceClient } from "@/lib/supabase/admin";
import type { Json, Tables } from "@/lib/database.types";
import { openText, sealPan, sealText } from "./encryption";
const unavailable = { ok: false as const, message: "Document reading could not complete. Retry, enter a password if required, or use manual review." };
const inputSchema = z.strictObject({ documentId: z.uuid(), revision: z.number().int().positive(), pages: pagesSchema, password: z.string().max(128).optional(), extractor: z.enum(["rules", "openai"]), consent: z.boolean(), approvedDigest: z.string().regex(/^[a-f0-9]{64}$/).optional() });
const ready = (status: string) => ["uploaded", "needs_review", "ready", "awaiting_consent"].includes(status);
export const canStartReading = (status: string, updatedAt: string, now = Date.now()) => ready(status) || (status === "extracting" && now - Date.parse(updatedAt) > 120000);
export const aiConfigured = () => Boolean(Reflect.get(env, "OPENAI_API_KEY"));
const context = (owner: string, year: string, document: string) => `${owner}/${year}/${document}`;
const panContext = (row: Tables<"extracted_fields">) => `${context(row.user_id, row.tax_year_id, row.document_id!)}/${row.logical_field_id}`;
type FieldView = { id: string; revision: number; key: string; type: string; value: string; confidence: string; page: number | null; confirmed: boolean };
export async function readReview(documentId: string) {
  const session = await requireSession(); const doc = await ownedDocument(documentId, session);
  if (!ready(doc.status) && doc.status !== "extracting") throw new Error("Unavailable document.");
  const rows = await session.supabase.from("extracted_fields").select("*").eq("document_id", doc.id).eq("user_id", session.userId).eq("tax_year_id", doc.tax_year_id)
    .is("superseded_at", null).is("invalidated_at", null).eq("source_revision", doc.revision).order("created_at");
  if (rows.error) throw new Error("Fields unavailable.");
  const fields: FieldView[] = rows.data.map((row) => {
    const confirmed = row.review_status === "confirmed"; const value = confirmed ? row.confirmed_value : row.suggested_value; const amount = confirmed ? row.confirmed_amount_paise : row.suggested_amount_paise;
    const page = row.source_location && typeof row.source_location === "object" && !Array.isArray(row.source_location) && typeof row.source_location.page === "number" ? row.source_location.page : null;
    const suffix = value && typeof value === "object" && !Array.isArray(value) && typeof value.last4 === "string" ? value.last4 : "";
    return { id: row.id, revision: row.revision, key: row.field_key, type: row.value_type, value: row.value_type === "pan" ? suffix ? `******${suffix}` : "" : row.value_type === "amount_paise" ? amount === null ? "" : formatPaise(amount) : typeof value === "string" ? maskPan(value) : "", confidence: row.confidence ?? "low", page, confirmed };
  });
  let preview: TextPage[] = [];
  if (doc.text_envelope) { const text = openText(doc.text_envelope, context(session.userId, doc.tax_year_id, doc.id), "extraction-text-v1"); preview = pagesSchema.parse(JSON.parse(text)).map((page) => ({ ...page, text: maskPan(page.text) })); }
  return { document: { id: doc.id, kind: doc.kind, mime: doc.mime_type, revision: doc.revision, aiConsentActive: Boolean(doc.ai_consent) }, fields, preview, aiEnabled: aiConfigured() };
}
export async function extractDocument(raw: unknown) {
  const session = await requireSession(); const parsed = inputSchema.safeParse(raw); if (!parsed.success) return unavailable;
  const input = parsed.data; let run: string | undefined;
  try {
    const doc = await ownedDocument(input.documentId, session); if (!canStartReading(doc.status, doc.updated_at) || doc.revision !== input.revision) return unavailable;
    const useAi = input.extractor === "openai" && Object.keys(specsFor(doc.kind)).length > 0;
    if (useAi && session.isDemo) return { ok: false as const, message: "The demo uses offline extraction only; no external AI request is sent." };
    if (useAi && (!input.consent || !aiConfigured() || !input.approvedDigest)) return { ok: false as const, message: "AI requires configured access and approval of this document's text." };
    const stored = await createServiceClient().storage.from("documents").download(doc.storage_path);
    if (stored.error || !stored.data) return unavailable;
    const bytes = decryptProof(new Uint8Array(await stored.data.arrayBuffer()), doc.file_envelope, doc.storage_path);
    let pages = input.pages;
    try {
      if (createHash("sha256").update(bytes).digest("hex") !== doc.content_digest) return unavailable;
      if (doc.mime_type === "application/pdf") {
        const embedded = await readPdfText(bytes, input.password);
        if (embedded.length !== input.pages.length) return unavailable;
        pages = embedded.map((page, index) => (page.text.match(/[a-z]/gi)?.length ?? 0) < 40 ? { ...input.pages[index]!, method: "local_ocr" } : page);
      } else if (input.pages.length !== 1) return unavailable;
      else pages = input.pages.map((page) => ({ ...page, method: "local_ocr" }));
    } finally { input.password = undefined; bytes.fill(0); }
    pages.forEach((page) => assertPrivateText(page.text));
    const digest = createHash("sha256").update(JSON.stringify(useAi ? minimizeAiText(doc.kind, pages) : pages)).digest("hex");
    if (useAi && input.approvedDigest !== digest) return { ok: false as const, message: "The source text changed. Read it again and approve its current AI text preview." };
    const started = await session.supabase.rpc("begin_document_extraction", { p_document_id: doc.id, p_revision: doc.revision, p_digest: digest, p_ai: useAi });
    if (started.error || !started.data) return unavailable; run = started.data;
    // Recheck immediately before an external call, never rely on a render-time consent.
    const current = await ownedDocument(doc.id, session);
    const consent = current.ai_consent && typeof current.ai_consent === "object" && !Array.isArray(current.ai_consent) ? current.ai_consent : null;
    if (current.status !== "extracting" || current.extraction_run_id !== run || (useAi && (!consent || consent.text_digest !== digest || consent.document_revision !== doc.revision || consent.revoked_at))) return unavailable;
    const model = useAi ? String(Reflect.get(env, "OPENAI_MODEL") || "gpt-4o-mini") : null;
    const extractor = useAi ? new OpenAIExtractor({ apiKey: String(Reflect.get(env, "OPENAI_API_KEY")), consent: input.consent, model: model! }) : new RuleExtractor();
    const proposals = await extractor.extract(doc.kind, pages);
    const fields: Json[] = Object.entries(proposals).map(([key, field]) => {
      const id = randomUUID(); const spec = specsFor(doc.kind)[key]!;
      return { id, key, type: spec.type, value: field.value === null || spec.type === "amount_paise" ? null : spec.type === "pan" ? sealPan(field.value, `${context(session.userId, doc.tax_year_id, doc.id)}/${id}`) : field.value,
        amount: spec.type === "amount_paise" && field.value !== null ? rupeesToPaise(field.value) : null, confidence: field.confidence, page: field.page };
    });
    const saved = await session.supabase.rpc("finish_document_extraction", { p_document_id: doc.id, p_revision: doc.revision, p_run: run, p_fields: fields,
      p_text: sealText(JSON.stringify(pages), context(session.userId, doc.tax_year_id, doc.id), "extraction-text-v1"), p_method: pages.some((page) => page.method === "local_ocr") ? "local_ocr" : "pdf_text", p_model: model, p_pages: pages.length });
    if (saved.error || !saved.data) throw new Error("extraction_commit_failed");
    return { ok: true as const, message: Object.keys(proposals).length ? "Suggestions saved. Confirm each field separately." : "Encrypted text saved. Statement interpretation is reserved for the next task." };
  } catch (error) {
    if (run) { try { await createServiceClient().from("documents").update({ status: "uploaded", error_code: "extraction_failed" }).eq("id", input.documentId).eq("user_id", session.userId).eq("extraction_run_id", run).eq("status", "extracting"); } catch { /* Never log source/provider/password data. */ } }
    return error instanceof Error && error.message === "PDF_PASSWORD_REQUIRED" ? { ok: false as const, message: "Enter the correct PDF password and read again. It is not saved." } : unavailable;
  } finally { input.password = undefined; }
}
export async function confirmField(raw: unknown) {
  const session = await requireSession();
  const parsed = z.strictObject({ id: z.uuid(), revision: z.number().int().positive(), value: z.string().max(500) }).safeParse(raw); if (!parsed.success) return unavailable;
  try {
    const row = await session.supabase.from("extracted_fields").select("*").eq("id", parsed.data.id).eq("user_id", session.userId).maybeSingle();
    if (row.error || !row.data || !row.data.document_id) return unavailable;
    const field = row.data; const doc = await ownedDocument(field.document_id!, session); const spec = specsFor(doc.kind)[field.field_key]; if (!spec) return unavailable;
    const keep = spec.type === "pan" && parsed.data.value === "";
    const value = keep ? null : normalizeValue(spec, parsed.data.value);
    const saved = await session.supabase.rpc("confirm_document_field", { p_field_id: field.id, p_revision: parsed.data.revision, p_keep: keep,
      p_amount: spec.type === "amount_paise" && value !== null ? rupeesToPaise(value) : null,
      p_value: value === null || spec.type === "amount_paise" ? null : spec.type === "pan" ? sealPan(value, panContext(field)) : value });
    return saved.error || !saved.data ? unavailable : { ok: true as const, message: "This field is confirmed. Other fields are unchanged." };
  } catch { return unavailable; }
}
/** The only document-fact read intended for the future rules adapter. */
export async function confirmedDocumentFields(documentId: string) {
  const session = await requireSession(); const doc = await ownedDocument(documentId, session); if (!ready(doc.status)) return [];
  const result = await session.supabase.from("extracted_fields").select("id,field_key,value_type,confirmed_amount_paise,confirmed_value,source_revision")
    .eq("user_id", session.userId).eq("tax_year_id", doc.tax_year_id).eq("document_id", doc.id).eq("review_status", "confirmed").eq("confirmed_by", session.userId)
    .eq("source_revision", doc.revision).is("superseded_at", null).is("invalidated_at", null);
  if (result.error) throw new Error("Confirmed values unavailable.");
  return result.data.map((row) => ({ id: row.id, key: row.field_key, type: row.value_type, amountPaise: row.confirmed_amount_paise, value: row.value_type === "pan" ? Boolean(row.confirmed_value) : row.confirmed_value }));
}
export async function revokeDocumentAi(documentId: unknown) {
  const session = await requireSession(); const id = z.uuid().safeParse(documentId); if (!id.success) return unavailable;
  const result = await session.supabase.rpc("revoke_document_ai", { p_document_id: id.data });
  return result.error ? unavailable : { ok: true as const, message: "AI permission revoked. A request already sent to the provider cannot be recalled." };
}
