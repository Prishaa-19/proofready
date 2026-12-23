import { readDocument } from "@proofready/extract/browser";
export { MAX_IMAGE_PIXELS, MAX_PDF_PAGES, acceptScreenedText } from "@proofready/extract/browser";
export async function screenDocument(file: File, signal: AbortSignal, progress: (message: string) => void, password?: string) {
  await readDocument(file, { signal, progress, password, privacyOnly: true });
}
