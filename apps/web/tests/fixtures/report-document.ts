import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { wrapFileKey } from "../../lib/documents/encryption";
import type { TablesInsert } from "../../lib/database.types";
/** Real SAMPLE bytes and the production envelope shape, without Storage I/O. */
export function reportDocumentFixture(userId: string, yearId: string, id: string): TablesInsert<"documents"> {
  const bytes = readFileSync(new URL("../../../../samples/synthetic/demo-section123.pdf", import.meta.url));
  const path = `${userId}/${yearId}/${id}.pdf`; const key = randomBytes(32); const nonce = randomBytes(12);
  try {
    const cipher = createCipheriv("aes-256-gcm", key, nonce); cipher.update(bytes); cipher.final();
    return { id, user_id: userId, tax_year_id: yearId, kind: "section_123_proof", origin: "uploaded", display_name: "SAMPLE metadata association", storage_path: path,
      mime_type: "application/pdf", size_bytes: bytes.length, content_digest: createHash("sha256").update(bytes).digest("hex"),
      file_envelope: wrapFileKey(key, nonce.toString("base64"), cipher.getAuthTag().toString("base64"), path), status: "uploaded", uploaded_at: new Date().toISOString() };
  } finally { key.fill(0); }
}
