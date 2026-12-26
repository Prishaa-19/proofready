import { assertPrivateText } from "./privacy";
import { type TextPage } from "./schema";

/** Standard PDF.js reading using a supplied password, once, without caching. */
export async function readPdfText(bytes: Uint8Array, password?: string): Promise<TextPage[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), password, stopAtErrors: true, useSystemFonts: false, verbosity: 0 });
  try {
    const document = await task.promise;
    if (document.numPages > 30) throw new Error("Page limit.");
    const metadata = await document.getMetadata(); assertPrivateText(JSON.stringify([metadata.info, metadata.metadata?.getRaw()]));
    if (document.isPureXfa || await document.getAttachments() || await document.getJSActions()) throw new Error("Unsupported PDF.");
    const pages: TextPage[] = [];
    for (let page = 1; page <= document.numPages; page++) {
      const source = await document.getPage(page); const content = await source.getTextContent();
      const text = content.items.map((item) => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("");
      assertPrivateText(text); if (text.length > 12000) throw new Error("Text limit.");
      pages.push({ page, text, method: "pdf_text" }); source.cleanup();
    }
    if (pages.reduce((sum, page) => sum + page.text.length, 0) > 120000) throw new Error("Text limit.");
    return pages;
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException") {
      // eslint-disable-next-line preserve-caught-error -- Never retain parser/source diagnostics in a password error.
      throw new Error("PDF_PASSWORD_REQUIRED");
    }
    // eslint-disable-next-line preserve-caught-error -- Exclude potentially sensitive parser diagnostics.
    throw new Error("PDF cannot be read safely. Use a readable, externally redacted copy.");
  } finally { await task.destroy(); }
}
