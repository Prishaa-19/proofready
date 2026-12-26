import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { unwrapFileKey } from "@/lib/documents/encryption";
import { reportDocumentFixture } from "../fixtures/report-document";
afterEach(() => vi.unstubAllEnvs());
it("uses a valid production envelope and SHA-256 digest for the report classification fixture", () => {
  vi.stubEnv("PAN_ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
  const owner = randomUUID(); const year = randomUUID(); const id = randomUUID(); const row = reportDocumentFixture(owner, year, id);
  expect(row.storage_path).toBe(`${owner}/${year}/${id}.pdf`); expect(row.size_bytes).toBeGreaterThan(1); expect(row.content_digest).toMatch(/^[a-f0-9]{64}$/);
  const decoded = unwrapFileKey(row.file_envelope, row.storage_path); expect(decoded.key.length).toBe(32); decoded.key.fill(0);
  expect(() => unwrapFileKey(row.file_envelope, `other/${year}/${id}.pdf`)).toThrow();
});
