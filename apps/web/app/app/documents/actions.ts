"use server";

import { revalidatePath } from "next/cache";
import { deleteDocument, prepareDocumentUpload, signDocumentDownload, verifyDocumentUpload, purgeExpiredDocuments } from "@/lib/documents/service";
import { currentWorkspace } from "@/lib/declarations/service";

export async function createDocumentUpload(input: unknown) { return prepareDocumentUpload(input); }
export async function finalizeDocumentUpload(documentId: unknown) { const result = await verifyDocumentUpload(documentId); revalidatePath("/app/documents"); return result; }
export async function createDocumentDownload(documentId: unknown) { return signDocumentDownload(documentId); }
export async function removeDocument(documentId: unknown) { const result = await deleteDocument(documentId); revalidatePath("/app/documents"); return result; }
export async function cleanupDocumentUploads() { const { year } = await currentWorkspace(); await purgeExpiredDocuments(year.id); revalidatePath("/app/documents"); }
