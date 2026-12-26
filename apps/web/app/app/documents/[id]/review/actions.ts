"use server";
import { revalidatePath } from "next/cache";
import { extractDocument, confirmField, revokeDocumentAi } from "@/lib/extraction/service";
import type { SaveResult } from "@/lib/declarations/validation";
export async function extractProof(input: unknown) { const result = await extractDocument(input); revalidatePath("/app/documents", "layout"); return result; }
export async function revokeAi(documentId: unknown) { const result = await revokeDocumentAi(documentId); revalidatePath("/app/documents", "layout"); return result; }
export async function confirmProofField(_previous: SaveResult, data: FormData): Promise<SaveResult> {
  const result = await confirmField({ id: data.get("id"), revision: Number(data.get("revision")), value: data.get("value") });
  revalidatePath("/app/documents", "layout"); return result;
}
