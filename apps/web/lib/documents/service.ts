import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { requireSession } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { decryptProof, unwrapFileKey, wrapFileKey } from "./encryption";
import { extensions, MAX_PROOF_BYTES, mimeSchema, sniffProofType, uploadSchema } from "./validation";

const unavailable = { ok: false as const, message: "That document is unavailable. Please try again." };

export async function ownedDocument(documentId: unknown, session: Awaited<ReturnType<typeof requireSession>>) {
  const id = z.uuid().parse(documentId);
  const result = await session.supabase.from("documents").select("*")
    .eq("id", id).eq("user_id", session.userId).maybeSingle();
  if (result.error || !result.data) throw new Error("Document unavailable.");
  const row = result.data;
  const mime = mimeSchema.parse(row.mime_type);
  const path = `${session.userId}/${row.tax_year_id}/${row.id}.${extensions[mime]}`;
  if (row.storage_bucket !== "documents" || row.storage_path !== path || row.origin !== "uploaded") throw new Error("Document unavailable.");
  return row;
}

export async function prepareDocumentUpload(input: unknown) {
  const session = await requireSession();
  if (session.isDemo) return { ok: false as const, message: "Demo mode accepts only the seeded synthetic documents. Real-file uploads are disabled." };
  const parsed = uploadSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: "Choose a PDF, PNG or JPEG up to 10 MB with valid upload metadata." };
  const data = parsed.data;
  try {
    // User-scoped RLS proves both ownership and active-account status before any
    // service-role operation. No owner ID or object path is accepted from input.
    const year = await session.supabase.from("tax_years").select("id")
      .eq("id", data.taxYearId).eq("user_id", session.userId).maybeSingle();
    if (year.error || !year.data) return unavailable;
    const id = randomUUID();
    const path = `${session.userId}/${year.data.id}/${id}.${extensions[data.mimeType]}`;
    const key = Buffer.from(data.fileKey, "base64");
    let envelope;
    try { envelope = wrapFileKey(key, data.nonce, data.tag, path); }
    finally { key.fill(0); }
    const service = createServiceClient();
    const pending = await service.from("documents").insert({ id, user_id: session.userId, tax_year_id: year.data.id,
      kind: data.kind, origin: "uploaded", display_name: "Proof document", storage_path: path,
      mime_type: data.mimeType, size_bytes: data.sizeBytes, content_digest: data.sha256, file_envelope: envelope,
      status: "pending_upload", upload_expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString() });
    if (pending.error) return pending.error.code === "23505" ? { ok: false as const, message: "This file is already reserved or uploaded in your tax year." } : unavailable;
    const signed = await service.storage.from("documents").createSignedUploadUrl(path, { upsert: false });
    if (signed.error || !signed.data) {
      await service.from("documents").delete().eq("id", id).eq("user_id", session.userId).eq("status", "pending_upload");
      return unavailable;
    }
    // Record expiry AFTER signing, with clock/network margin. Cleanup must never
    // remove a tombstone while the actual Storage bearer token is still live.
    const deadline = await service.from("documents").update({ upload_expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000 + 60_000).toISOString() })
      .eq("id", id).eq("user_id", session.userId).eq("status", "pending_upload").select("id").maybeSingle();
    if (deadline.error || !deadline.data) return unavailable;
    return { ok: true as const, documentId: id, path, signedUrl: signed.data.signedUrl, expiresIn: 7200 as const };
  } catch { return unavailable; }
}

export async function verifyDocumentUpload(documentId: unknown) {
  const session = await requireSession();
  let row: Awaited<ReturnType<typeof ownedDocument>> | undefined;
  try {
    row = await ownedDocument(documentId, session);
    if (row.uploaded_at && row.status === "uploaded") return { ok: true as const, documentId: row.id };
    if (row.status !== "pending_upload" || !row.upload_expires_at || Date.parse(row.upload_expires_at) <= Date.now()) return unavailable;
    const service = createServiceClient();
    const stored = await service.storage.from("documents").download(row.storage_path);
    if (stored.error || !stored.data) return unavailable; // Transfer may still be running.
    if (stored.data.size !== row.size_bytes || stored.data.size > MAX_PROOF_BYTES) throw new Error("Invalid proof size.");
    const plaintext = decryptProof(new Uint8Array(await stored.data.arrayBuffer()), row.file_envelope, row.storage_path);
    try {
      if (sniffProofType(plaintext) !== row.mime_type || plaintext.length !== row.size_bytes
        || createHash("sha256").update(plaintext).digest("hex") !== row.content_digest) throw new Error("Invalid proof.");
    } finally { plaintext.fill(0); }
    // Re-read via RLS immediately before changing state: a deleting account or
    // removed workspace must not be finalised using the privileged client.
    await ownedDocument(row.id, session);
    const updated = await service.from("documents").update({ status: "uploaded", uploaded_at: new Date().toISOString() })
      .eq("id", row.id).eq("user_id", session.userId).eq("status", "pending_upload").select("id").maybeSingle();
    if (updated.error || !updated.data) return unavailable;
    return { ok: true as const, documentId: row.id };
  } catch {
    if (row?.status === "pending_upload") {
      // Quarantine failures; do not delete/reopen the same path while its signed
      // upload URL is still valid. Expired pending/failed objects need cleanup.
      try { await createServiceClient().from("documents").update({ status: "failed", error_code: "upload_validation_failed" })
        .eq("id", row.id).eq("user_id", session.userId).eq("status", "pending_upload"); } catch { /* No diagnostics containing secrets. */ }
    }
    return unavailable;
  }
}

export async function signDocumentDownload(documentId: unknown) {
  const session = await requireSession();
  try {
    const row = await ownedDocument(documentId, session);
    if (!row.uploaded_at || !["uploaded", "awaiting_consent", "extracting", "needs_review", "ready"].includes(row.status)) return unavailable;
    const { envelope, key } = unwrapFileKey(row.file_envelope, row.storage_path);
    try {
      const signed = await createServiceClient().storage.from("documents").createSignedUrl(row.storage_path, 60);
      if (signed.error || !signed.data) return unavailable;
      // Only the authorised owner receives the per-file decryption material.
      // It is never a project/server key and must stay in volatile client memory.
      return { ok: true as const, signedUrl: signed.data.signedUrl, expiresIn: 60 as const,
        decryption: { algorithm: "AES-GCM" as const, key: key.toString("base64"), nonce: envelope.nonce, tag: envelope.tag } };
    } finally { key.fill(0); }
  } catch { return unavailable; }
}

export async function deleteDocument(documentId: unknown) {
  const session = await requireSession();
  try {
    const row = await ownedDocument(documentId, session);
    const service = createServiceClient();
    // Revoke new downloads/finalisation before touching Storage. Keep a tombstone
    // until the upload URL expires: an old upload token cannot resurrect access.
    const changed = await service.from("documents").update({ status: "deleting", error_code: null })
      .eq("id", row.id).eq("user_id", session.userId).select("id").maybeSingle();
    if (changed.error || !changed.data) return unavailable;
    const removed = await service.storage.from("documents").remove([row.storage_path]);
    if (removed.error) return { ok: false as const, message: "Access revoked. Storage removal needs a retry; select Delete again." };
    if (!row.upload_expires_at || Date.parse(row.upload_expires_at) <= Date.now()) {
      const deleted = await service.from("documents").delete().eq("id", row.id).eq("user_id", session.userId).eq("status", "deleting");
      if (deleted.error) return { ok: false as const, message: "File removed. Metadata cleanup needs a retry; select Delete again." };
    }
    return { ok: true as const, message: "Document deleted. Its reservation may remain until the old upload URL expires." };
  } catch { return unavailable; }
}

/** Opportunistic owner-scoped cleanup; background account/retention jobs remain separate. */
export async function purgeExpiredDocuments(taxYearId: string) {
  const session = await requireSession();
  const now = new Date().toISOString();
  const expired = await session.supabase.from("documents").select("id")
    .eq("user_id", session.userId).eq("tax_year_id", z.uuid().parse(taxYearId))
    .in("status", ["pending_upload", "failed", "deleting"]).lt("upload_expires_at", now).limit(20);
  if (expired.error) return;
  for (const row of expired.data) await deleteDocument(row.id); // Re-authenticates, canonicalises, checks RLS again.
}
