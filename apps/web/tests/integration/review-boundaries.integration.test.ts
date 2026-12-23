import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "../../lib/database.types";
import { prepareDocumentUpload, signDocumentDownload, verifyDocumentUpload } from "../../lib/documents/service";

const mocks = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireSession: mocks.session }));
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const secret = process.env.SUPABASE_SECRET_KEY ?? "";
const configured = Boolean(url && publishable && secret && process.env.PAN_ENCRYPTION_KEY);
type TestOwner = { id: string; year: string; client: SupabaseClient<Database> };
const pdf = Buffer.from("%PDF-1.7\nSynthetic test only; no personal information\n%%EOF\n");
const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");

describe.skipIf(!configured && Boolean(process.env.CI))("integration: review security boundaries", () => {
  let admin: SupabaseClient<Database> | undefined;
  let ownerA: TestOwner; let ownerB: TestOwner;
  const userIds: string[] = []; const paths = new Set<string>();
  let expiringUrl = ""; let expiresAt = 0;
  function client(key: string) { return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }); }
  async function owner(): Promise<TestOwner> {
    if (!admin) throw new Error("Test admin unavailable.");
    const email = `proofready-review-${randomUUID()}@example.com`;
    const created = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (created.error || !created.data.user) throw new Error("Synthetic user setup failed.");
    userIds.push(created.data.user.id);
    const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (link.error || !link.data.properties.hashed_token) throw new Error("Synthetic link setup failed.");
    const ordinary = client(publishable);
    const signed = await ordinary.auth.verifyOtp({ type: "email", token_hash: link.data.properties.hashed_token });
    if (signed.error) throw new Error("Synthetic session setup failed.");
    const year = await ordinary.rpc("complete_onboarding", { selected_regime: "old" });
    if (year.error || !year.data) throw new Error("Synthetic workspace setup failed.");
    return { id: created.data.user.id, year: year.data, client: ordinary };
  }
  function asOwner(value: TestOwner) { mocks.session.mockResolvedValue({ userId: value.id, supabase: value.client }); }
  function encryptedFixture() {
    const pdf = Buffer.from(`%PDF-1.7\nSynthetic proof ${randomUUID()}\n%%EOF\n`);
    const key = randomBytes(32); const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, nonce);
    const body = Buffer.concat([cipher.update(pdf), cipher.final()]);
    const input = { taxYearId: ownerA.year, kind: "supporting_proof", mimeType: "application/pdf", sizeBytes: pdf.length,
      sha256: digest(pdf), fileKey: key.toString("base64"), nonce: nonce.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
    key.fill(0);
    return { input, body };
  }
  async function reserve(patch: Record<string, unknown> = {}) {
    asOwner(ownerA);
    const fixture = encryptedFixture();
    const result = await prepareDocumentUpload({ ...fixture.input, ...patch });
    if (!result.ok) throw new Error("Synthetic upload reservation failed.");
    paths.add(result.path);
    return { ...fixture, reservation: result };
  }
  async function put(signedUrl: string, bytes: Uint8Array, upsert = false) {
    return fetch(signedUrl, { method: "PUT", body: new Uint8Array(bytes),
      headers: { "Content-Type": "application/octet-stream", "x-upsert": String(upsert) } });
  }

  beforeAll(async () => {
    if (!configured) throw new Error("Set local Supabase credentials and PAN_ENCRYPTION_KEY for review integration tests.");
    admin = client(secret); ownerA = await owner(); ownerB = await owner();
  });
  afterAll(async () => {
    if (!admin) return;
    let failures = 0;
    try { if (paths.size && (await admin.storage.from("documents").remove([...paths])).error) failures++; }
    finally {
      for (const id of userIds.reverse()) if ((await admin.auth.admin.deleteUser(id)).error) failures++;
    }
    if (failures) throw new Error("Synthetic review test cleanup failed; resolve before using real data.");
  });

  it("reserves an owned path, validates encrypted bytes, signs a 60-second download and forbids overwrite", async () => {
    const { body, reservation } = await reserve();
    const expected = `${ownerA.id}/${ownerA.year}/${reservation.documentId}.pdf`;
    expect(reservation.path === expected).toBe(true); expect(reservation.expiresIn).toBe(7200);
    expect((await signDocumentDownload(reservation.documentId)).ok).toBe(false);
    const before = await ownerA.client.from("documents").select("status").eq("id", reservation.documentId).single();
    expect(before.data?.status).toBe("pending_upload");
    const selfVerified = await ownerA.client.from("documents").update({ status: "uploaded", uploaded_at: new Date().toISOString() }).eq("id", reservation.documentId);
    expect(selfVerified.error?.code).toBe("42501");
    const alteredId = randomUUID();
    const alteredUrl = new URL(reservation.signedUrl);
    alteredUrl.pathname = alteredUrl.pathname.replace(reservation.documentId, alteredId);
    paths.add(reservation.path.replace(reservation.documentId, alteredId));
    expect((await put(alteredUrl.toString(), body)).ok).toBe(false);
    expect((await put(reservation.signedUrl, body)).ok).toBe(true);
    expect((await verifyDocumentUpload(reservation.documentId)).ok).toBe(true);
    expect(Boolean((await ownerA.client.storage.from("documents").download(expected)).error)).toBe(true);
    const download = await signDocumentDownload(reservation.documentId);
    if (!download.ok) throw new Error("Verified synthetic download could not be authorised.");
    expect(download.expiresIn).toBe(60);
    const token = new URL(download.signedUrl).searchParams.get("token");
    const payload: unknown = JSON.parse(Buffer.from(token?.split(".")[1] ?? "", "base64url").toString("utf8"));
    if (!payload || typeof payload !== "object" || !("exp" in payload) || !("iat" in payload)
      || typeof payload.exp !== "number" || typeof payload.iat !== "number") throw new Error("Signed URL expiry metadata unavailable.");
    expect(payload.exp - payload.iat).toBe(60);
    const received = await fetch(download.signedUrl);
    expect(received.ok).toBe(true);
    expect(Buffer.from(await received.arrayBuffer()).equals(body)).toBe(true);
    expiringUrl = download.signedUrl; expiresAt = payload.exp * 1000;
    // Token permission, not a caller-supplied header, must prohibit overwrite.
    expect((await put(reservation.signedUrl, new Uint8Array([99]), true)).ok).toBe(false);
    asOwner(ownerB);
    expect((await verifyDocumentUpload(reservation.documentId)).ok).toBe(false);
    expect((await signDocumentDownload(reservation.documentId)).ok).toBe(false);
    expect((await prepareDocumentUpload(encryptedFixture().input)).ok).toBe(false);
  }, 60_000);

  it.each(["hash", "size", "type", "encryption"])("quarantines a synthetic upload with invalid %s", async (fault) => {
    const patch = fault === "hash" ? { sha256: "0".repeat(64) } : fault === "size" ? { sizeBytes: pdf.length + 1 }
      : fault === "type" ? { mimeType: "image/png" } : {};
    const { body, reservation } = await reserve(patch);
    const corrupted = Buffer.from(body); if (fault === "encryption") corrupted[0] = (corrupted[0] ?? 0) ^ 1;
    expect((await put(reservation.signedUrl, corrupted)).ok).toBe(true);
    expect((await verifyDocumentUpload(reservation.documentId)).ok).toBe(false);
    expect((await signDocumentDownload(reservation.documentId)).ok).toBe(false);
    const state = await ownerA.client.from("documents").select("status").eq("id", reservation.documentId).single();
    expect(state.data?.status).toBe("failed");
  });

  it("denies authenticated and anonymous access to the service-only limiter", async () => {
    const keys = { email_digest: digest(randomUUID()), ip_digest: digest(randomUUID()) };
    for (const ordinary of [ownerA.client, ownerB.client, client(publishable)]) {
      const result = await ordinary.rpc("consume_magic_link_budget", keys);
      expect(result.error?.code).toBe("42501");
    }
  });

  it("enforces 3/email per 15 minutes atomically under concurrent requests", async () => {
    const email_digest = digest(randomUUID());
    const results = await Promise.all(Array.from({ length: 12 }, () => admin!.rpc("consume_magic_link_budget", {
      email_digest, ip_digest: digest(randomUUID()),
    })));
    expect(results.every((result) => !result.error)).toBe(true);
    expect(results.filter((result) => result.data === true).length).toBe(3);
  });
  it("enforces 10/IP per hour atomically across different emails", async () => {
    const ip_digest = digest(randomUUID());
    const results = await Promise.all(Array.from({ length: 16 }, () => admin!.rpc("consume_magic_link_budget", {
      email_digest: digest(randomUUID()), ip_digest,
    })));
    expect(results.every((result) => !result.error)).toBe(true);
    expect(results.filter((result) => result.data === true).length).toBe(10);
  });

  it("rejects the actual server-signed download URL after its 60-second expiry", async () => {
    if (!expiringUrl || !expiresAt) throw new Error("Expiry fixture unavailable.");
    await delay(Math.max(0, expiresAt + 2000 - Date.now()));
    expect((await fetch(expiringUrl)).ok).toBe(false);
  }, 90_000);
});
