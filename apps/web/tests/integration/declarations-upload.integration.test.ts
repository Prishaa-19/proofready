import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient, type Session } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { chromium, type Browser } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "../../lib/database.types";
import { saveLandlord, saveDeclaration, removeDeclaration } from "../../lib/declarations/service";
import { prepareDocumentUpload, verifyDocumentUpload, signDocumentDownload, deleteDocument, purgeExpiredDocuments } from "../../lib/documents/service";
import { CookieJar, startApplication } from "./http-helpers";

const mocks = vi.hoisted(() => ({ session: vi.fn(), workspace: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireSession: mocks.session, getWorkspace: mocks.workspace }));
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const secret = process.env.SUPABASE_SECRET_KEY ?? "";
const configured = Boolean(url && publishable && secret && process.env.PAN_ENCRYPTION_KEY);
type Owner = { id: string; year: string; client: SupabaseClient<Database>; session: Session };
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

describe.skipIf(!configured && Boolean(process.env.CI))("integration: declarations and upload UI", () => {
  let admin: SupabaseClient<Database> | undefined; let a: Owner; let b: Owner;
  const users: string[] = []; let landlordId = ""; let declarationId = "";
  const makeClient = (key: string) => createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  async function owner(): Promise<Owner> {
    const email = `proofready-upload-${randomUUID()}@example.com`;
    const created = await admin!.auth.admin.createUser({ email, email_confirm: true });
    if (created.error || !created.data.user) throw new Error("Synthetic user creation failed.");
    users.push(created.data.user.id);
    const link = await admin!.auth.admin.generateLink({ type: "magiclink", email });
    if (link.error || !link.data.properties.hashed_token) throw new Error("Synthetic link failed.");
    const client = makeClient(publishable);
    const login = await client.auth.verifyOtp({ type: "email", token_hash: link.data.properties.hashed_token });
    if (login.error || !login.data.session) throw new Error("Synthetic sign-in failed.");
    const year = await client.rpc("complete_onboarding", { selected_regime: "old" });
    if (year.error || !year.data) throw new Error("Synthetic onboarding failed.");
    return { id: created.data.user.id, year: year.data, client, session: login.data.session };
  }
  async function asOwner(value: Owner) {
    mocks.session.mockResolvedValue({ userId: value.id, supabase: value.client });
    const year = await value.client.from("tax_years").select("*").eq("id", value.year).single();
    if (!year.data || year.error) throw new Error("Synthetic year unavailable.");
    mocks.workspace.mockResolvedValue(year.data);
  }
  function encrypted(bytes: Uint8Array) {
    const key = randomBytes(32); const nonce = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", key, nonce);
    const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
    const input = { taxYearId: a.year, kind: "rent_receipt", mimeType: "application/pdf", sizeBytes: bytes.length,
      sha256: digest(bytes), fileKey: key.toString("base64"), nonce: nonce.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
    key.fill(0); return { input, body };
  }
  beforeAll(async () => {
    if (!configured) throw new Error("Local Supabase credentials and PAN key are required.");
    admin = makeClient(secret); a = await owner(); b = await owner();
  });
  afterAll(async () => {
    if (!admin) return;
    let failures = 0;
    try {
      for (const id of users) {
        const docs = await admin.from("documents").select("storage_path").eq("user_id", id);
        if (docs.error) failures++;
        else if (docs.data.length && (await admin.storage.from("documents").remove(docs.data.map((row) => row.storage_path))).error) failures++;
      }
    } finally { for (const id of users.reverse()) if ((await admin.auth.admin.deleteUser(id)).error) failures++; }
    if (failures) throw new Error("Synthetic upload test cleanup failed.");
  });

  it("saves encrypted landlord PAN and draft paise; B cannot read, mutate or remove either row", async () => {
    await asOwner(a);
    const pan = "ABCDE1234F";
    expect((await saveLandlord({ name: "Synthetic landlord A", address: "Synthetic Road", relationship: "parent", pan })).ok).toBe(true);
    const landlord = await a.client.from("landlords").select("*").eq("user_id", a.id).single();
    if (!landlord.data || landlord.error) throw new Error("Synthetic landlord was not saved.");
    landlordId = landlord.data.id;
    expect(JSON.stringify(landlord.data).includes(pan)).toBe(false);
    expect(Buffer.from(landlord.data.pan_ciphertext!.slice(2), "hex").includes(Buffer.from(pan))).toBe(false);
    expect(landlord.data.pan_last4).toBe("234F");
    expect((await saveDeclaration({ category: "hra", amount: "120000.01", monthlyRent: "10000.01", fromMonth: "2026-04", toMonth: "2027-03", city: "Pune", landlordId })).ok).toBe(true);
    const declaration = await a.client.from("declarations").select("*").eq("user_id", a.id).single();
    if (!declaration.data) throw new Error("Synthetic declaration was not saved.");
    declarationId = declaration.data.id;
    expect(declaration.data.declared_amount_paise).toBe(12000001); expect(declaration.data.monthly_rent_paise).toBe(1000001);
    expect(declaration.data.status).toBe("draft"); expect(declaration.data.confirmed_at).toBeNull();
    for (const [table, id] of [["landlords", landlordId], ["declarations", declarationId]] as const) {
      expect((await b.client.from(table).select("id").eq("id", id)).data).toEqual([]);
      expect((await b.client.from(table).delete().eq("id", id).select("id")).data).toEqual([]);
    }
    expect((await b.client.from("landlords").update({ name: "Forged" }).eq("id", landlordId).select("id")).data).toEqual([]);
    expect((await b.client.from("declarations").update({ label: "Forged" }).eq("id", declarationId).select("id")).data).toEqual([]);
    await asOwner(b);
    expect((await removeDeclaration(declarationId)).ok).toBe(false);
    expect((await saveLandlord({ id: landlordId, revision: 1, name: "Forged", address: "Road", relationship: "none", pan: "" })).ok).toBe(false);
    expect((await saveDeclaration({ category: "hra", amount: "1", monthlyRent: "1", fromMonth: "2026-04", toMonth: "2026-04", city: "Pune", landlordId })).ok).toBe(false);
  });

  it("rejects a fake PDF by actual content, despite a matching hash and declared MIME", async () => {
    await asOwner(a); const fixture = encrypted(Buffer.from(`not a PDF ${randomUUID()}`));
    const upload = await prepareDocumentUpload(fixture.input);
    if (!upload.ok) throw new Error("Synthetic reservation failed.");
    expect((await fetch(upload.signedUrl, { method: "PUT", body: fixture.body, headers: { "Content-Type": "application/octet-stream" } })).ok).toBe(true);
    expect((await verifyDocumentUpload(upload.documentId)).ok).toBe(false);
    expect((await signDocumentDownload(upload.documentId)).ok).toBe(false);
    const row = await a.client.from("documents").select("status").eq("id", upload.documentId).single(); expect(row.data?.status).toBe("failed");
  });

  it("rejects plaintext identifiers even through direct owner metadata writes", async () => {
    for (const text of ["ABCDE1234F", "1234 5678 9012", "आधार", "१२३४-५६७८-९०१२"]) {
      const landlord = await a.client.from("landlords").insert({ user_id: a.id, tax_year_id: a.year, name: "Synthetic", address: { line1: text } });
      expect(landlord.error?.code).toBe("23514");
      const declaration = await a.client.from("declarations").insert({ user_id: a.id, tax_year_id: a.year, category: "hra", label: "Synthetic", details: { city: text } });
      expect(declaration.error?.code).toBe("23514");
    }
  });

  it("keeps optimistic edits and invalidates dependent confirmations and runs", async () => {
    await asOwner(a);
    const field = await a.client.from("extracted_fields").insert({ user_id: a.id, tax_year_id: a.year, declaration_id: declarationId,
      source_kind: "manual", source_revision: 1, field_key: "declared_amount", value_type: "amount_paise", confirmed_amount_paise: 12000001,
      review_status: "confirmed", confirmed_at: new Date().toISOString(), confirmed_by: a.id }).select("id").single();
    if (field.error || !field.data) throw new Error("Synthetic confirmed field failed.");
    const run = await a.client.from("rule_runs").insert({ user_id: a.id, tax_year_id: a.year, ruleset_version: "synthetic", ruleset_digest: "synthetic",
      engine_version: "synthetic", input_revision: 1, regime: "old", idempotency_key: randomUUID(), status: "completed",
      confirmed_field_refs: [{ field_id: field.data.id, revision: 1 }] }).select("id").single();
    if (run.error || !run.data) throw new Error("Synthetic rule run failed.");
    const input = { id: declarationId, revision: 1, category: "hra", amount: "120000.02", monthlyRent: "10000.02", fromMonth: "2026-04", toMonth: "2027-03", city: "Delhi", landlordId };
    expect((await saveDeclaration(input)).ok).toBe(true);
    expect((await saveDeclaration(input)).ok).toBe(false); // Stale tab cannot overwrite revision 2.
    expect((await a.client.from("extracted_fields").select("invalidated_at").eq("id", field.data.id).single()).data?.invalidated_at).not.toBeNull();
    expect((await a.client.from("rule_runs").select("status").eq("id", run.data.id).single()).data?.status).toBe("stale");
    expect((await saveLandlord({ id: landlordId, revision: 1, name: "Synthetic landlord A", address: "Changed synthetic Road", relationship: "parent", pan: "" })).ok).toBe(true);
    expect((await a.client.from("landlords").select("pan_last4").eq("id", landlordId).single()).data?.pan_last4).toBe("234F");
  });

  it("deduplicates atomically within owner/year and denies B's document read/delete/sign", async () => {
    const pdf = await PDFDocument.create(); pdf.addPage().drawText(`Synthetic proof ${randomUUID()}`);
    const fixture = encrypted(await pdf.save()); await asOwner(a);
    const reservations = await Promise.all([prepareDocumentUpload(fixture.input), prepareDocumentUpload(fixture.input)]);
    expect(reservations.filter((result) => result.ok).length).toBe(1);
    const upload = reservations.find((result) => result.ok);
    if (!upload?.ok) throw new Error("Synthetic duplicate fixture unavailable.");
    expect((await fetch(upload.signedUrl, { method: "PUT", body: fixture.body, headers: { "Content-Type": "application/octet-stream" } })).ok).toBe(true);
    expect((await verifyDocumentUpload(upload.documentId)).ok).toBe(true);
    await asOwner(b);
    expect((await b.client.from("documents").select("id").eq("id", upload.documentId)).data).toEqual([]);
    expect((await deleteDocument(upload.documentId)).ok).toBe(false); expect((await signDocumentDownload(upload.documentId)).ok).toBe(false);
    const ownCopy = await prepareDocumentUpload({ ...fixture.input, taxYearId: b.year }); expect(ownCopy.ok).toBe(true);
    await asOwner(a); expect((await deleteDocument(upload.documentId)).ok).toBe(true);
    expect((await signDocumentDownload(upload.documentId)).ok).toBe(false); expect((await verifyDocumentUpload(upload.documentId)).ok).toBe(false);
    // Old 2h token can recreate bytes, but never restore metadata/download permission.
    await fetch(upload.signedUrl, { method: "PUT", body: fixture.body, headers: { "Content-Type": "application/octet-stream" } });
    expect((await verifyDocumentUpload(upload.documentId)).ok).toBe(false); expect((await signDocumentDownload(upload.documentId)).ok).toBe(false);
  });

  it("cleans expired failed/deleting reservations only in the authenticated workspace", async () => {
    // Simulate expiry as a trusted test operator; real production expiry is set
    // after signing plus a 60s margin, never writable by an ordinary user.
    const expired = await admin!.from("documents").update({ upload_expires_at: "2000-01-01T00:00:00Z" }).eq("user_id", a.id);
    expect(Boolean(expired.error)).toBe(false);
    await asOwner(b); await purgeExpiredDocuments(a.year);
    expect((await a.client.from("documents").select("id").eq("user_id", a.id)).data?.length).toBeGreaterThan(0);
    await asOwner(a); await purgeExpiredDocuments(a.year);
    expect((await a.client.from("documents").select("id").eq("user_id", a.id)).data).toEqual([]);
    expect((await b.client.from("documents").select("id").eq("user_id", b.id)).data?.length).toBeGreaterThan(0);
  });

  it("runs real local PDF/image OCR before encrypted browser upload; masks PAN and scopes pages", async () => {
    const app = await startApplication();
    let browser: Browser | undefined;
    try {
      browser = await chromium.launch({ ...(process.platform === "win32" ? { channel: "msedge" } : {}), headless: true });
      const jar = new CookieJar();
      const ssr = createServerClient<Database>(url, publishable, { cookies: { getAll: () => jar.getAll(), setAll: (values) => values.forEach(({ name, value }) => jar.set(name, value)) } });
      if ((await ssr.auth.setSession({ access_token: a.session.access_token, refresh_token: a.session.refresh_token })).error) throw new Error("Browser session setup failed.");
      const context = await browser.newContext();
      await context.addCookies(jar.getAll().map(({ name, value }) => ({ name, value, url: app.origin, httpOnly: true, sameSite: "Lax" as const })));
      const page = await context.newPage();
      await page.goto(`${app.origin}/app/declarations`);
      expect((await page.content()).includes("ABCDE1234F")).toBe(false);
      expect(await page.getByText("Synthetic landlord A", { exact: false }).count()).toBeGreaterThan(0);
      const form = page.locator("form").filter({ has: page.getByRole("heading", { name: "Add declaration", exact: true }) });
      await form.getByLabel("Claim area").selectOption("employer_nps");
      await form.getByLabel("Employer contribution declared", { exact: false }).fill("1.23");
      await form.getByLabel("Section 124 salary", { exact: false }).fill("100.01");
      await form.getByRole("button", { name: "Save declaration" }).click();
      await form.getByRole("status").filter({ hasText: "Declaration saved as a draft" }).waitFor();
      const nps = await a.client.from("declarations").select("declared_amount_paise,salary_paise").eq("user_id", a.id).eq("category", "employer_nps").single();
      expect(nps.data?.declared_amount_paise).toBe(123); expect(nps.data?.salary_paise).toBe(10001);
      await page.goto(`${app.origin}/app/documents`);
      const writes: string[] = [];
      page.on("request", (request) => { if (["POST", "PUT"].includes(request.method())) writes.push(new URL(request.url()).pathname); });
      const png = await page.evaluate(() => {
        const canvas = document.createElement("canvas"); canvas.width = 1200; canvas.height = 500;
        const ctx = canvas.getContext("2d")!; ctx.fillStyle = "white"; ctx.fillRect(0, 0, 1200, 500); ctx.fillStyle = "black"; ctx.font = "36px Arial";
        ["Synthetic rent receipt", "Aadhaar 1234 5678 9012", "Do not upload this test"].forEach((text, index) => ctx.fillText(text, 60, 100 + index * 80));
        return canvas.toDataURL("image/png").split(",")[1]!;
      });
      await page.getByLabel("PDF, JPEG or PNG", { exact: false }).setInputFiles({ name: "synthetic.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
      await page.getByRole("checkbox").check(); await page.getByRole("button", { name: "Screen locally and upload" }).click();
      await page.getByRole("status").filter({ hasText: "Suspected Aadhaar" }).waitFor({ timeout: 90_000 });
      expect(writes.length).toBe(0);
      const hidden = await PDFDocument.create(); hidden.addPage().drawText("Synthetic clean looking proof"); hidden.setSubject("Aadhaar 1234 5678 9012");
      await page.getByLabel("PDF, JPEG or PNG", { exact: false }).setInputFiles({ name: "metadata.pdf", mimeType: "application/pdf", buffer: Buffer.from(await hidden.save()) });
      await page.getByRole("button", { name: "Screen locally and upload" }).click();
      await page.getByRole("status").filter({ hasText: "Suspected Aadhaar in PDF metadata" }).waitFor();
      expect(writes.length).toBe(0);
      const pdf = await PDFDocument.create(); const font = await pdf.embedFont(StandardFonts.Helvetica);
      pdf.addPage([600, 400]).drawText("Synthetic insurance premium receipt\nPayment for eligible insurance\nNo personal identifiers", { x: 40, y: 300, size: 20, font, lineHeight: 40 });
      const pdfBytes = await pdf.save();
      await page.getByLabel("PDF, JPEG or PNG", { exact: false }).setInputFiles({ name: "synthetic.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdfBytes) });
      await page.getByRole("button", { name: "Screen locally and upload" }).click();
      await page.getByRole("status").filter({ hasText: "Uploaded and verified" }).waitFor({ timeout: 90_000 });
      expect(writes.length).toBeGreaterThan(1);
      const rows = await a.client.from("documents").select("id,status").eq("user_id", a.id).eq("status", "uploaded");
      expect(rows.data?.length).toBe(1);
      const downloading = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download original", exact: false }).click();
      const download = await downloading;
      const stream = await download.createReadStream(); const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(Buffer.from(chunk));
      expect(digest(Buffer.concat(chunks))).toBe(digest(pdfBytes));
      await download.delete();
      page.once("dialog", (dialog) => { void dialog.accept(); });
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await page.getByText("Deleted — reservation kept", { exact: false }).waitFor();
      expect((await signDocumentDownload(rows.data![0]!.id)).ok).toBe(false);
      const foreignContext = await browser.newContext();
      const anonymous = await foreignContext.newPage(); await anonymous.goto(`${app.origin}/app/documents`);
      expect(new URL(anonymous.url()).pathname).toBe("/login");
      const jarB = new CookieJar();
      const ssrB = createServerClient<Database>(url, publishable, { cookies: { getAll: () => jarB.getAll(), setAll: (values) => values.forEach(({ name, value }) => jarB.set(name, value)) } });
      if ((await ssrB.auth.setSession({ access_token: b.session.access_token, refresh_token: b.session.refresh_token })).error) throw new Error("Second browser session setup failed.");
      await b.client.rpc("complete_onboarding", { selected_regime: "new" });
      await foreignContext.addCookies(jarB.getAll().map(({ name, value }) => ({ name, value, url: app.origin, httpOnly: true, sameSite: "Lax" as const })));
      await anonymous.goto(`${app.origin}/app/declarations`);
      expect((await anonymous.content()).includes("Synthetic landlord A")).toBe(false);
      expect(await anonymous.getByLabel("Monthly rent", { exact: false }).count()).toBe(0);
      expect(await anonymous.getByLabel("Claim area").locator("option").allTextContents()).toEqual(["Employer NPS (section 124)"]);
      await anonymous.goto(`${app.origin}/app/documents`);
      expect((await anonymous.content()).includes(rows.data![0]!.id)).toBe(false);
      await foreignContext.close(); await context.close();
    } finally { await browser?.close(); await app.stop(); }
  }, 240_000);
});
