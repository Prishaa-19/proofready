import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { chromium, type Browser } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { RuleExtractor, type TextPage } from "@proofready/extract";
import type { Database } from "../../lib/database.types";
import { prepareDocumentUpload, verifyDocumentUpload, deleteDocument } from "../../lib/documents/service";
import { extractDocument, readReview, confirmField, confirmedDocumentFields, revokeDocumentAi } from "../../lib/extraction/service";
import { CookieJar, startApplication } from "./http-helpers";

const mocks = vi.hoisted(() => ({ session: vi.fn() })); vi.mock("@/lib/session", () => ({ requireSession: mocks.session }));
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""; const pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ""; const secret = process.env.SUPABASE_SECRET_KEY ?? "";
const configured = Boolean(url && pub && secret && process.env.PAN_ENCRYPTION_KEY);
type Owner = { id: string; year: string; client: SupabaseClient<Database>; session: Session };
const localPages: TextPage[] = [{ page: 1, text: "SAMPLE browser reading; server must prefer the actual PDF text", method: "pdf_text" }];
const sample = (name: string) => readFileSync(new URL(`../../../../samples/synthetic/${name}`, import.meta.url));

describe.skipIf(!configured && Boolean(process.env.CI))("integration: extraction and explicit field confirmation", () => {
  let admin: SupabaseClient<Database> | undefined; let a: Owner; let b: Owner; const users: string[] = [];
  let receiptId = ""; let scanId = "";
  const client = (key: string) => createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const as = (owner: Owner) => mocks.session.mockResolvedValue({ userId: owner.id, supabase: owner.client });
  async function owner(): Promise<Owner> {
    const email = `proofready-extract-${randomUUID()}@example.com`;
    const created = await admin!.auth.admin.createUser({ email, email_confirm: true }); if (created.error || !created.data.user) throw new Error("Synthetic user failed.");
    users.push(created.data.user.id); const link = await admin!.auth.admin.generateLink({ type: "magiclink", email }); if (link.error) throw new Error("Synthetic link failed.");
    const ordinary = client(pub); const login = await ordinary.auth.verifyOtp({ type: "email", token_hash: link.data.properties.hashed_token });
    if (login.error || !login.data.session) throw new Error("Synthetic sign-in failed.");
    const year = await ordinary.rpc("complete_onboarding", { selected_regime: "old" }); if (year.error || !year.data) throw new Error("Synthetic year failed.");
    return { id: created.data.user.id, year: year.data, client: ordinary, session: login.data.session };
  }
  async function upload(name: string, kind: string, mime = "application/pdf") {
    as(a); const bytes = sample(name); const key = randomBytes(32); const nonce = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", key, nonce);
    const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
    const reserved = await prepareDocumentUpload({ taxYearId: a.year, kind, mimeType: mime, sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), fileKey: key.toString("base64"), nonce: nonce.toString("base64"), tag: cipher.getAuthTag().toString("base64") }); key.fill(0);
    if (!reserved.ok) throw new Error("Synthetic upload reservation failed.");
    if (!(await fetch(reserved.signedUrl, { method: "PUT", body, headers: { "Content-Type": "application/octet-stream" } })).ok || !(await verifyDocumentUpload(reserved.documentId)).ok) throw new Error("Synthetic upload failed.");
    return reserved.documentId;
  }
  async function extract(id: string, password?: string) { const doc = await a.client.from("documents").select("revision").eq("id", id).single(); if (!doc.data) throw new Error("Synthetic source missing.");
    return extractDocument({ documentId: id, revision: doc.data.revision, pages: localPages, extractor: "rules", consent: false, password }); }
  beforeAll(async () => { if (!configured) throw new Error("Configure local integration credentials."); admin = client(secret); a = await owner(); b = await owner(); });
  afterAll(async () => {
    if (!admin) return; let failures = 0;
    try { for (const id of users) { const rows = await admin.from("documents").select("storage_path").eq("user_id", id); if (rows.error) failures++; else if (rows.data.length && (await admin.storage.from("documents").remove(rows.data.map((row) => row.storage_path))).error) failures++; } }
    finally { for (const id of users.reverse()) if ((await admin.auth.admin.deleteUser(id)).error) failures++; }
    if (failures) throw new Error("Synthetic extraction cleanup failed.");
  });

  it("reads the real uploaded PDF, encrypts text/PAN and creates no confirmed facts", async () => {
    receiptId = await upload("rent-receipt.pdf", "rent_receipt"); as(a); expect((await extract(receiptId)).ok).toBe(true);
    const review = await readReview(receiptId); expect(review.fields.length).toBe(6); expect(review.fields.find((field) => field.key === "amount")?.value).toBe("20000.25");
    expect(JSON.stringify(review)).not.toContain("ABCDE1234F"); expect(review.preview[0]?.text).toContain("******234F");
    const fields = await a.client.from("extracted_fields").select("*").eq("document_id", receiptId);
    expect(JSON.stringify(fields.data)).not.toContain("ABCDE1234F"); expect(fields.data?.every((field) => field.review_status === "pending" && field.confirmed_value === null && field.confirmed_amount_paise === null)).toBe(true);
    expect(await confirmedDocumentFields(receiptId)).toEqual([]);
    const doc = await a.client.from("documents").select("text_envelope,revision").eq("id", receiptId).single();
    expect(Boolean(doc.data?.text_envelope)).toBe(true); expect(JSON.stringify(doc.data)).not.toContain("Mira Sample");
  });
  it("denies B's read, extraction and confirmation, including direct RPC calls", async () => {
    as(a); const review = await readReview(receiptId); const field = review.fields[0]!; as(b);
    await expect(readReview(receiptId)).rejects.toThrow();
    expect((await extractDocument({ documentId: receiptId, revision: review.document.revision, pages: localPages, extractor: "rules", consent: false })).ok).toBe(false);
    expect((await confirmField({ id: field.id, revision: field.revision, value: "Forged" })).ok).toBe(false);
    expect((await b.client.rpc("confirm_document_field", { p_field_id: field.id, p_revision: field.revision, p_value: "Forged", p_amount: null, p_keep: false })).error?.code).toBe("42501");
    expect((await b.client.rpc("begin_document_extraction", { p_document_id: receiptId, p_revision: review.document.revision, p_digest: "0".repeat(64), p_ai: false })).error?.code).toBe("42501");
    expect((await b.client.from("extracted_fields").select("id").eq("document_id", receiptId)).data).toEqual([]);
    expect((await client(pub).rpc("confirm_document_field", { p_field_id: field.id, p_revision: field.revision, p_value: "Forged", p_amount: null, p_keep: false })).error?.code).toBe("42501");
  });
  it("confirms only clicked fields, appends corrected revisions and rejects stale confirmation", async () => {
    as(a); const review = await readReview(receiptId); const amount = review.fields.find((field) => field.key === "amount")!;
    expect((await confirmField({ id: amount.id, revision: amount.revision, value: "20001.25" })).ok).toBe(true);
    expect((await confirmField({ id: amount.id, revision: amount.revision, value: "1" })).ok).toBe(false);
    const confirmed = await confirmedDocumentFields(receiptId); expect(confirmed.length).toBe(1); expect(confirmed[0]?.amountPaise).toBe(2000125);
    for (const field of review.fields.filter((field) => field.key !== "amount")) expect((await confirmField({ id: field.id, revision: field.revision, value: field.type === "pan" ? "" : field.value })).ok).toBe(true);
    expect((await confirmedDocumentFields(receiptId)).length).toBe(6);
    const finished = await readReview(receiptId); expect(finished.fields.every((field) => field.confirmed)).toBe(true);
    expect(finished.document.revision).toBe(review.document.revision); // status transitions cannot stale confirmations
    const pan = finished.fields.find((field) => field.key === "landlord_pan")!;
    expect((await confirmField({ id: pan.id, revision: pan.revision, value: "PQRST5678U" })).ok).toBe(true);
    const corrected = (await readReview(receiptId)).fields.find((field) => field.key === "landlord_pan")!;
    expect(corrected.value).toBe("******678U");
    expect((await confirmField({ id: corrected.id, revision: corrected.revision, value: "" })).ok).toBe(true);
    expect((await readReview(receiptId)).fields.find((field) => field.key === "landlord_pan")?.value).toBe("******678U");
  });
  it("re-extraction invalidates confirmations; deletion prevents rules from seeing them", async () => {
    as(a); expect((await extract(receiptId)).ok).toBe(true); expect(await confirmedDocumentFields(receiptId)).toEqual([]);
    const fields = await readReview(receiptId); expect(fields.fields.every((field) => !field.confirmed)).toBe(true);
    expect((await deleteDocument(receiptId)).ok).toBe(true); expect(await confirmedDocumentFields(receiptId)).toEqual([]);
    expect((await a.client.from("extracted_fields").select("id").eq("document_id", receiptId)).data).toEqual([]);
  });
  it("records consent safely, revokes future work and rejects a late generation", async () => {
    const id = await upload("insurance-receipt.pdf", "insurance_premium"); as(a);
    const doc = await a.client.from("documents").select("revision").eq("id", id).single(); if (!doc.data) throw new Error("Synthetic source missing.");
    const started = await a.client.rpc("begin_document_extraction", { p_document_id: id, p_revision: doc.data.revision, p_digest: "0".repeat(64), p_ai: true }); expect(Boolean(started.error)).toBe(false);
    if (!started.data) throw new Error("Synthetic generation missing.");
    as(b); expect((await revokeDocumentAi(id)).ok).toBe(false);
    as(a); expect((await revokeDocumentAi(id)).ok).toBe(true);
    const late = await a.client.rpc("finish_document_extraction", { p_document_id: id, p_revision: doc.data.revision, p_run: started.data, p_fields: [], p_text: {}, p_method: "pdf_text", p_model: "synthetic-model", p_pages: 1 });
    expect(late.error?.code).toBe("23514"); expect(late.error?.message).toBe("stale_or_invalid_extraction");
    const audit = await a.client.from("audit_log").select("event_type,metadata").eq("entity_id", id).order("created_at");
    expect(audit.data?.map((row) => row.event_type)).toEqual(["consent_granted", "consent_revoked"]);
    expect(JSON.stringify(audit.data)).not.toContain("sample-password"); expect(JSON.stringify(audit.data)).not.toContain("ABCDE1234F");
  });
  it("rejects ordinary text identifier writes at the database boundary", async () => {
    for (const value of ["ABCDE1234F", "1234 5678 9012", "आधार"]) {
      const inserted = await a.client.from("extracted_fields").insert({ user_id: a.id, tax_year_id: a.year, field_key: "synthetic_text", source_kind: "manual", source_revision: 1, value_type: "text", suggested_value: value });
      expect(inserted.error?.code).toBe("23514");
    }
  });
  it("uses a PDF password once on the server and retains only encrypted statement text", async () => {
    const id = await upload("protected-sample.pdf", "ais"); as(a);
    expect((await extract(id)).ok).toBe(false); expect((await extract(id, "sample-password")).ok).toBe(true);
    const review = await readReview(id); expect(review.fields).toEqual([]); expect(review.preview[0]?.text).toContain("SAMPLE");
    const doc = await a.client.from("documents").select("*").eq("id", id).single(); expect(JSON.stringify(doc.data)).not.toContain("sample-password");
    expect((await extract(id)).ok).toBe(false); // no saved password on retry
  });
  it("golden scanned image uses real local OCR and browser confirm controls", async () => {
    scanId = await upload("rent-receipt-scan.png", "rent_receipt", "image/png");
    const app = await startApplication(); let browser: Browser | undefined;
    try {
      browser = await chromium.launch({ ...(process.platform === "win32" ? { channel: "msedge" } : {}), headless: true });
      const jar = new CookieJar(); const ssr = createServerClient<Database>(url, pub, { cookies: { getAll: () => jar.getAll(), setAll: (values) => values.forEach(({ name, value }) => jar.set(name, value)) } });
      if ((await ssr.auth.setSession({ access_token: a.session.access_token, refresh_token: a.session.refresh_token })).error) throw new Error("Synthetic browser sign-in failed.");
      const context = await browser.newContext(); await context.addCookies(jar.getAll().map(({ name, value }) => ({ name, value, url: app.origin, httpOnly: true, sameSite: "Lax" as const })));
      const page = await context.newPage(); await page.goto(`${app.origin}/app/documents/${scanId}/review`);
      await page.getByRole("button", { name: "Read locally", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "Read locally. Check" }).waitFor({ timeout: 90000 });
      expect((await page.content()).includes("ABCDE1234F")).toBe(false);
      await page.getByRole("button", { name: "Extract proposed fields", exact: true }).click();
      await page.getByLabel("Rent paid (₹)", { exact: true }).waitFor({ timeout: 30000 });
      expect(await page.getByLabel("Rent paid (₹)", { exact: true }).inputValue()).toBe("20000.25");
      const form = page.locator("form").filter({ has: page.getByLabel("Rent paid (₹)", { exact: true }) });
      await form.getByLabel("Rent paid (₹)", { exact: true }).fill("20002.34"); await form.getByRole("button", { name: "Confirm this field" }).click();
      await page.getByRole("button", { name: "Confirm correction" }).waitFor({ timeout: 30000 });
      as(a); const confirmed = await confirmedDocumentFields(scanId); expect(confirmed.length).toBe(1); expect(confirmed[0]?.amountPaise).toBe(2000234);
      const preview = await readReview(scanId); const golden = await new RuleExtractor().extract("rent_receipt", preview.preview);
      expect(golden.landlord_name?.value).toBe("Mira Sample"); expect(preview.fields.find((field) => field.key === "payment_date")?.value).toBe("2026-04-05");
      expect((await page.content()).includes("ABCDE1234F")).toBe(false);
      const textPdfId = await upload("rent-receipt.pdf", "rent_receipt");
      await page.goto(`${app.origin}/app/documents/${textPdfId}/review`);
      await page.getByRole("button", { name: "Read locally", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "Read locally. Check" }).waitFor({ timeout: 30000 });
      await page.getByRole("button", { name: "Extract proposed fields", exact: true }).click();
      await page.getByLabel("Rent paid (₹)", { exact: true }).waitFor({ timeout: 30000 });
      expect(await page.getByLabel("Rent paid (₹)", { exact: true }).inputValue()).toBe("20000.25");
      expect((await page.content()).includes("ABCDE1234F")).toBe(false);
      await context.close();
    } finally { await browser?.close(); await app.stop(); }
  }, 180000);
});
