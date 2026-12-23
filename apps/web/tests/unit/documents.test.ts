import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareDocumentUpload, signDocumentDownload, verifyDocumentUpload, deleteDocument } from "@/lib/documents/service";
import { decryptProof, unwrapFileKey, wrapFileKey } from "@/lib/documents/encryption";
import { MAX_PROOF_BYTES, sniffProofType } from "@/lib/documents/validation";

const mocks = vi.hoisted(() => ({ session: vi.fn(), userFrom: vi.fn(), service: vi.fn(),
  from: vi.fn(), insert: vi.fn(), update: vi.fn(), remove: vi.fn(), eq: vi.fn(), select: vi.fn(), single: vi.fn(),
  signUpload: vi.fn(), signDownload: vi.fn(), download: vi.fn(), userSingle: vi.fn(), storageRemove: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireSession: mocks.session }));
vi.mock("@/lib/supabase/admin", () => ({ createServiceClient: mocks.service }));

const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const taxYearId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const documentId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const path = `${userId}/${taxYearId}/${documentId}.pdf`;
const bytes = Buffer.from("%PDF-1.7\nSynthetic proof only\n%%EOF\n");

function fixture() {
  const key = randomBytes(32); const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
  const tag = cipher.getAuthTag().toString("base64");
  const input = { taxYearId, kind: "supporting_proof", mimeType: "application/pdf", sizeBytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"), fileKey: key.toString("base64"), nonce: nonce.toString("base64"), tag };
  const row = { id: documentId, user_id: userId, tax_year_id: taxYearId, mime_type: "application/pdf", storage_path: path,
    storage_bucket: "documents", origin: "uploaded", status: "pending_upload", uploaded_at: null,
    upload_expires_at: new Date(Date.now() + 7200000).toISOString(), size_bytes: bytes.length,
    content_digest: input.sha256, file_envelope: wrapFileKey(key, input.nonce, tag, path) };
  key.fill(0);
  return { input, row, encrypted };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("PAN_ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
  const userQuery = { select: vi.fn(), eq: vi.fn(), maybeSingle: mocks.userSingle };
  userQuery.select.mockReturnValue(userQuery); userQuery.eq.mockReturnValue(userQuery);
  mocks.userFrom.mockReturnValue(userQuery);
  mocks.userSingle.mockResolvedValue({ error: null, data: { id: taxYearId } });
  mocks.session.mockResolvedValue({ userId, supabase: { from: mocks.userFrom } });
  const query = { insert: mocks.insert, update: mocks.update, delete: mocks.remove, eq: mocks.eq,
    select: mocks.select, maybeSingle: mocks.single };
  mocks.from.mockReturnValue(query);
  for (const method of [mocks.update, mocks.remove, mocks.eq, mocks.select]) method.mockReturnValue(query);
  mocks.insert.mockResolvedValue({ error: null });
  mocks.single.mockResolvedValue({ error: null, data: { id: documentId } });
  mocks.signUpload.mockResolvedValue({ error: null, data: { signedUrl: "https://storage.example/upload?synthetic" } });
  mocks.signDownload.mockResolvedValue({ error: null, data: { signedUrl: "https://storage.example/download?synthetic" } });
  mocks.storageRemove.mockResolvedValue({ error: null });
  mocks.service.mockReturnValue({ from: mocks.from, storage: { from: () => ({ createSignedUploadUrl: mocks.signUpload,
    createSignedUrl: mocks.signDownload, download: mocks.download, remove: mocks.storageRemove }) } });
});
afterEach(() => vi.unstubAllEnvs());

describe("server-authorised encrypted document transport", () => {
  it("creates pending metadata before signing one server-chosen path with no upsert", async () => {
    const { input } = fixture();
    const result = await prepareDocumentUpload(input);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected upload reservation.");
    const expected = `${userId}/${taxYearId}/${result.documentId}.pdf`;
    expect(result.path).toBe(expected); expect(result.expiresIn).toBe(7200);
    expect(mocks.signUpload).toHaveBeenCalledWith(expected, { upsert: false });
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: userId, tax_year_id: taxYearId,
      storage_path: expected, status: "pending_upload", content_digest: input.sha256 }));
    expect(mocks.insert.mock.invocationCallOrder[0]).toBeLessThan(mocks.signUpload.mock.invocationCallOrder[0]!);
    expect(JSON.stringify(mocks.insert.mock.calls)).not.toContain(input.fileKey);
  });
  it("authenticates before privileged access and rejects foreign workspaces", async () => {
    mocks.session.mockRejectedValueOnce(new Error("REDIRECT:/login"));
    await expect(prepareDocumentUpload(fixture().input)).rejects.toThrow("REDIRECT:/login");
    expect(mocks.service).not.toHaveBeenCalled();
    mocks.userSingle.mockResolvedValue({ error: null, data: null });
    expect((await prepareDocumentUpload(fixture().input)).ok).toBe(false);
    expect(mocks.service).not.toHaveBeenCalled();
  });
  it.each([{ sizeBytes: MAX_PROOF_BYTES + 1 }, { sizeBytes: -1 }, { mimeType: "application/zip" },
    { sha256: "invalid" }, { fileKey: "invalid" }, { userId: "forged-owner" }])("rejects unsafe upload metadata before storage access", async (patch) => {
    expect((await prepareDocumentUpload({ ...fixture().input, ...patch })).ok).toBe(false);
    expect(mocks.service).not.toHaveBeenCalled();
  });
  it("does not return a URL unless reservation and signing both succeed", async () => {
    mocks.insert.mockResolvedValueOnce({ error: { message: "private" } });
    expect((await prepareDocumentUpload(fixture().input)).ok).toBe(false);
    expect(mocks.signUpload).not.toHaveBeenCalled();
    mocks.signUpload.mockResolvedValueOnce({ error: { message: "private" }, data: null });
    expect((await prepareDocumentUpload(fixture().input)).ok).toBe(false);
    expect(mocks.remove).toHaveBeenCalled();
  });
  it("decrypts and verifies actual type, size and hash before marking uploaded", async () => {
    const { row, encrypted } = fixture();
    mocks.userSingle.mockResolvedValue({ error: null, data: row });
    mocks.download.mockResolvedValue({ error: null, data: new Blob([encrypted]) });
    expect((await verifyDocumentUpload(documentId)).ok).toBe(true);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ status: "uploaded" }));
  });
  it.each(["hash", "type", "size", "envelope", "path", "expired"])("never marks a bad %s uploaded or signs its download", async (fault) => {
    const { row, encrypted } = fixture();
    const altered = { ...row, content_digest: fault === "hash" ? "0".repeat(64) : row.content_digest,
      mime_type: fault === "type" ? "image/png" : row.mime_type,
      size_bytes: fault === "size" ? row.size_bytes + 1 : row.size_bytes,
      storage_path: fault === "type" ? path.replace(/pdf$/, "png") : fault === "path" ? `other-user/${path}` : path,
      upload_expires_at: fault === "expired" ? "2000-01-01T00:00:00Z" : row.upload_expires_at,
      file_envelope: fault === "envelope" ? {} : row.file_envelope };
    mocks.userSingle.mockResolvedValue({ error: null, data: altered });
    mocks.download.mockResolvedValue({ error: null, data: new Blob([encrypted]) });
    expect((await verifyDocumentUpload(documentId)).ok).toBe(false);
    expect(mocks.update).not.toHaveBeenCalledWith(expect.objectContaining({ status: "uploaded" }));
    expect((await signDocumentDownload(documentId)).ok).toBe(false);
    expect(mocks.signDownload).not.toHaveBeenCalled();
  });
  it("only signs verified owned downloads, for exactly 60 seconds", async () => {
    const { row, input } = fixture();
    mocks.userSingle.mockResolvedValueOnce({ error: null, data: null });
    expect((await signDocumentDownload(documentId)).ok).toBe(false);
    expect(mocks.service).not.toHaveBeenCalled();
    mocks.userSingle.mockResolvedValue({ error: null, data: { ...row, status: "uploaded", uploaded_at: new Date().toISOString() } });
    const result = await signDocumentDownload(documentId);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected download.");
    expect(result.expiresIn).toBe(60);
    expect(result.decryption.key).toBe(input.fileKey);
    expect(mocks.signDownload).toHaveBeenCalledWith(path, 60);
  });
  it("wraps file keys with path binding and rejects altered envelopes", () => {
    const { row, input, encrypted } = fixture();
    const unwrapped = unwrapFileKey(row.file_envelope, path); expect(unwrapped.key.toString("base64")).toBe(input.fileKey);
    unwrapped.key.fill(0);
    expect(decryptProof(encrypted, row.file_envelope, path)).toEqual(bytes);
    expect(() => unwrapFileKey(row.file_envelope, `${path}.other`)).toThrow();
    expect(() => unwrapFileKey({ ...row.file_envelope, wrapping_tag: Buffer.alloc(16).toString("base64") }, path)).toThrow();
  });
  it("recognises supported signatures rather than trusting client MIME", () => {
    expect(sniffProofType(bytes)).toBe("application/pdf");
    expect(sniffProofType(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))).toBe("image/png");
    expect(sniffProofType(new Uint8Array([255, 216, 255, 224]))).toBe("image/jpeg");
    expect(sniffProofType(Buffer.from("not a PDF"))).toBeNull();
  });
  it("refuses duplicates without issuing another signed URL", async () => {
    mocks.insert.mockResolvedValue({ error: { code: "23505" } });
    expect((await prepareDocumentUpload(fixture().input)).ok).toBe(false);
    expect(mocks.signUpload).not.toHaveBeenCalled();
  });
  it("rechecks ownership before privileged deletion and keeps live-token tombstones", async () => {
    mocks.userSingle.mockResolvedValueOnce({ error: null, data: null });
    expect((await deleteDocument(documentId)).ok).toBe(false); expect(mocks.service).not.toHaveBeenCalled();
    const { row } = fixture(); mocks.userSingle.mockResolvedValue({ error: null, data: row });
    expect((await deleteDocument(documentId)).ok).toBe(true);
    expect(mocks.update).toHaveBeenCalledWith({ status: "deleting", error_code: null });
    expect(mocks.storageRemove).toHaveBeenCalledWith([path]); expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.update.mock.invocationCallOrder[0]).toBeLessThan(mocks.storageRemove.mock.invocationCallOrder[0]!);
  });
  it("retains a blocked row and reports a failed Storage removal honestly", async () => {
    mocks.userSingle.mockResolvedValue({ error: null, data: fixture().row });
    mocks.storageRemove.mockResolvedValue({ error: { message: "private details" } });
    const result = await deleteDocument(documentId); expect(result.ok).toBe(false);
    expect(result.message).not.toContain("private details"); expect(mocks.remove).not.toHaveBeenCalled();
  });
});
