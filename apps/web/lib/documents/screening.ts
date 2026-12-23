import { suspectedAadhaar } from "@/lib/privacy";

export const MAX_PDF_PAGES = 30;
export const MAX_IMAGE_PIXELS = 20_000_000;
export function acceptScreenedText(text: string, confidence: number) {
  if (suspectedAadhaar(text)) throw new Error("Suspected Aadhaar. Supply an externally redacted copy or use manual entry.");
  if (confidence < 75 || !/[A-Za-z]{3}/.test(text) || text.trim().length < 8) throw new Error("Could not reliably screen this page. Use a clearer English, Aadhaar-free copy or manual entry.");
}

/** Browser-only, volatile local PDF reading/OCR. No document goes to a server. */
export async function screenDocument(file: File, signal: AbortSignal, progress: (message: string) => void) {
  const { createWorker, OEM } = await import("tesseract.js");
  signal.throwIfAborted();
  const origin = window.location.origin;
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: `${origin}/vendor/ocr-worker.min.js`, corePath: `${origin}/vendor`, langPath: `${origin}/vendor`,
    workerBlobURL: false, cacheMethod: "none", logger: () => {}, errorHandler: () => {},
  });
  const abort = () => { void worker.terminate(); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    signal.throwIfAborted();
    if (file.type === "application/pdf") {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.mjs";
      const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), stopAtErrors: true,
        disableFontFace: true, useSystemFonts: false,
        cMapUrl: `${origin}/vendor/cmaps/`, standardFontDataUrl: `${origin}/vendor/standard_fonts/`, wasmUrl: `${origin}/vendor/wasm/` });
      task.onPassword = () => { void task.destroy(); };
      const abortPdf = () => { void task.destroy(); };
      signal.addEventListener("abort", abortPdf, { once: true });
      try {
        const pdf = await task.promise;
        if (pdf.numPages > MAX_PDF_PAGES) throw new Error("PDFs may contain at most 30 pages.");
        const metadata = await pdf.getMetadata();
        if (suspectedAadhaar(JSON.stringify([metadata.info, metadata.metadata?.getRaw()]))) throw new Error("Suspected Aadhaar in PDF metadata. Supply an externally redacted, flattened copy.");
        if (pdf.isPureXfa || await pdf.getAttachments() || await pdf.getJSActions()) throw new Error("Active forms or embedded PDF attachments cannot be screened. Supply a flattened copy or use manual entry.");
        const fields = await pdf.getFieldObjects();
        if (fields && suspectedAadhaar(JSON.stringify(fields))) throw new Error("Suspected Aadhaar in PDF form fields. Supply a flattened, redacted copy.");
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
          signal.throwIfAborted(); progress(`Screening page ${pageNumber} of ${pdf.numPages} locally…`);
          const page = await pdf.getPage(pageNumber);
          const text = await page.getTextContent();
          const content = text.items.map((item) => "str" in item ? item.str : "").join(" ");
          if (suspectedAadhaar(content)) throw new Error("Suspected Aadhaar. Supply an externally redacted copy.");
          const annotations = await page.getAnnotations();
          if (suspectedAadhaar(JSON.stringify(annotations))) throw new Error("Suspected Aadhaar in PDF annotations. Supply an externally redacted copy.");
          const viewport = page.getViewport({ scale: 2 });
          if (viewport.width * viewport.height > MAX_IMAGE_PIXELS) throw new Error("Page is too large to screen safely. Supply a smaller copy.");
          const canvas = document.createElement("canvas"); canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          try {
            await page.render({ canvas, viewport }).promise;
            const { data } = await worker.recognize(canvas);
            acceptScreenedText(data.text, data.confidence);
          } finally { canvas.width = canvas.height = 0; page.cleanup(); }
        }
      } finally { signal.removeEventListener("abort", abortPdf); await task.destroy(); }
    } else {
      const image = await createImageBitmap(file);
      try {
        if (image.width * image.height > MAX_IMAGE_PIXELS) throw new Error("Image is too large to screen safely.");
        const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
        try {
          canvas.getContext("2d")!.drawImage(image, 0, 0);
          const { data } = await worker.recognize(canvas);
          acceptScreenedText(data.text, data.confidence);
        } finally { canvas.width = canvas.height = 0; }
      } finally { image.close(); }
    }
    signal.throwIfAborted();
  } finally { signal.removeEventListener("abort", abort); await worker.terminate(); }
}
