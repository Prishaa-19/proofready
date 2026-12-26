import { assertPrivateText } from "./privacy";
import { pagesSchema, specsFor, type TextPage } from "./schema";
/** Shared with the browser approval preview; no model/client credentials. */
export function minimizeAiText(kind: string, rawPages: TextPage[]) {
  const pages = pagesSchema.parse(rawPages); const specs = Object.values(specsFor(kind));
  return pages.map((page) => {
    assertPrivateText(page.text);
    const text = page.text.normalize("NFKC").split(/\r?\n/).map((line) => line.trim())
      .filter((line) => (kind === "rent_receipt" && /^(?:(?:rent(?:al)? )?period|(?:rent )?month)\s*:/i.test(line)) || specs.some((spec) => spec.labels.some((label) => new RegExp(`^(?:${label})\\s*[:=\\-]`, "i").test(line))))
      .join("\n").replace(/[A-Z]{5}\d{4}[A-Z]/gi, "[PAN]").replace(/https?:\/\/\S+/gi, "[LINK]").replace(/[\w.+-]+@[\w.-]+\.[a-z]+/gi, "[EMAIL]");
    return { ...page, text };
  });
}
