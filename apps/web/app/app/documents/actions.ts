"use server";

import { prepareDocumentUpload, signDocumentDownload, verifyDocumentUpload } from "@/lib/documents/service";

export async function createDocumentUpload(input: unknown) { return prepareDocumentUpload(input); }
export async function finalizeDocumentUpload(documentId: unknown) { return verifyDocumentUpload(documentId); }
export async function createDocumentDownload(documentId: unknown) { return signDocumentDownload(documentId); }
