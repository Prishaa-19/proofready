import { assertPrivateText, suspectedAadhaar } from "./privacy";
import { pagesSchema, type TextPage } from "./schema";
export const MAX_PDF_PAGES = 30;
export const MAX_IMAGE_PIXELS = 20_000_000;
export function acceptScreenedText(text: string, confidence: number) {
  assertPrivateText(text);
  if (confidence < 75 || !/[A-Za-z]{3}/.test(text) || text.trim().length < 8) throw new Error("Could not reliably screen this page. Use a clearer English, Aadhaar-free copy or manual entry.");
}
export const almostNoText = (text: string) => (text.match(/[a-z]/gi)?.length ?? 0) < 40;
export async function readDocument(file: File, options: { signal: AbortSignal; password?: string; progress?: (message: string) => void; privacyOnly?: boolean }): Promise<TextPage[]> {
  const { signal, progress = () => {} } = options; signal.throwIfAborted();
  if (!file.size || file.size > 10485760) throw new Error("File is too large or empty.");
  const origin = window.location.origin;
  let worker: Awaited<ReturnType<typeof import("tesseract.js").createWorker>> | undefined;
  let stopping: Promise<unknown> | undefined;
  const stop = () => worker ? stopping ??= worker.terminate() : Promise.resolve();
  const abort = () => { void stop(); }; signal.addEventListener("abort", abort, { once: true });
  async function recognize(canvas: HTMLCanvasElement) {
    signal.throwIfAborted();
    if (!worker) {
      const { createWorker, OEM } = await import("tesseract.js");
      worker = await createWorker("eng", OEM.LSTM_ONLY, { workerPath: `${origin}/vendor/ocr-worker.min.js`, corePath: `${origin}/vendor`, langPath: `${origin}/vendor`, workerBlobURL: false, cacheMethod: "none", logger: () => {}, errorHandler: () => {} });
    }
    signal.throwIfAborted(); const { data } = await worker.recognize(canvas); acceptScreenedText(data.text, data.confidence); return data.text;
  }
  const pages: TextPage[] = [];
  try {
    if (file.type === "application/pdf") {
      const pdfjs = await import("pdfjs-dist"); pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.mjs";
      const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password: options.password, stopAtErrors: true, disableFontFace: true, useSystemFonts: false, verbosity: 0,
        cMapUrl: `${origin}/vendor/cmaps/`, standardFontDataUrl: `${origin}/vendor/standard_fonts/`, wasmUrl: `${origin}/vendor/wasm/` });
      const abortPdf = () => { void task.destroy(); }; signal.addEventListener("abort", abortPdf, { once: true });
      try {
        const pdf = await task.promise;
        if (pdf.numPages > MAX_PDF_PAGES) throw new Error("PDFs may contain at most 30 pages.");
        const metadata = await pdf.getMetadata();
        if (suspectedAadhaar(JSON.stringify([metadata.info, metadata.metadata?.getRaw()]))) throw new Error("Suspected Aadhaar in PDF metadata. Supply an externally redacted copy.");
        if (pdf.isPureXfa || await pdf.getAttachments() || await pdf.getJSActions()) throw new Error("Active forms or embedded PDF attachments cannot be screened. Supply a flattened copy or use manual entry.");
        assertPrivateText(JSON.stringify(await pdf.getFieldObjects()));
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
          signal.throwIfAborted(); progress(`Reading page ${pageNumber} of ${pdf.numPages} locally…`);
          const page = await pdf.getPage(pageNumber);
          try {
            const content = await page.getTextContent();
            const text = content.items.map((item) => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("");
            assertPrivateText(text); assertPrivateText(JSON.stringify(await page.getAnnotations()));
            let ocr: string | undefined;
            if (options.privacyOnly || almostNoText(text)) {
              const viewport = page.getViewport({ scale: 2 });
              if (viewport.width * viewport.height > MAX_IMAGE_PIXELS) throw new Error("Page is too large to screen safely.");
              const canvas = document.createElement("canvas"); canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
              try { await page.render({ canvas, viewport }).promise; ocr = await recognize(canvas); } finally { canvas.width = canvas.height = 0; }
            }
            pages.push({ page: pageNumber, text: almostNoText(text) ? ocr ?? "" : text, method: almostNoText(text) ? "local_ocr" : "pdf_text" });
          } finally { page.cleanup(); }
        }
      } catch (error) {
        if (error instanceof Error && error.name === "PasswordException") {
          // eslint-disable-next-line preserve-caught-error -- Do not retain parser diagnostics/source secrets.
          throw new Error("PDF_PASSWORD_REQUIRED");
        } throw error;
      } finally { signal.removeEventListener("abort", abortPdf); await task.destroy(); }
    } else if (["image/png", "image/jpeg"].includes(file.type)) {
      const image = await createImageBitmap(file);
      try {
        if (image.width * image.height > MAX_IMAGE_PIXELS) throw new Error("Image is too large to screen safely.");
        const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
        try { canvas.getContext("2d")!.drawImage(image, 0, 0); pages.push({ page: 1, text: await recognize(canvas), method: "local_ocr" }); } finally { canvas.width = canvas.height = 0; }
      } finally { image.close(); }
    } else throw new Error("Unsupported file type.");
    signal.throwIfAborted(); return pagesSchema.parse(pages);
  } finally { options.password = undefined; signal.removeEventListener("abort", abort); await stop(); }
}
