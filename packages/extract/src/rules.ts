import { assertPrivateText } from "./privacy";
import { normalizeValue, pagesSchema, specsFor, type Extractor, type ProposedField, type Proposals, type TextPage } from "./schema";

export const missingField = (): ProposedField => ({ value: null, confidence: "low", page: null });
/** Anchored labels, never executable document instructions. Conflicts stay unknown. */
export class RuleExtractor implements Extractor {
  async extract(kind: string, rawPages: TextPage[]): Promise<Proposals> {
    const pages = pagesSchema.parse(rawPages); pages.forEach((page) => assertPrivateText(page.text));
    return Object.fromEntries(Object.entries(specsFor(kind)).map(([key, spec]) => {
      const candidates: ProposedField[] = [];
      const expression = new RegExp(`^(?:${spec.labels.join("|")})\\s*[:=\\-]\\s*(.+)$`, "i");
      for (const page of pages) for (const line of page.text.split(/\r?\n/)) {
        const match = expression.exec(line.trim()); if (!match?.[1]) continue;
        try { candidates.push({ value: normalizeValue(spec, match[1]), confidence: page.method === "local_ocr" ? "medium" : "high", page: page.page }); } catch { /* Unknown, not a guessed correction. */ }
      }
      if (!candidates.length || new Set(candidates.map((field) => field.value)).size !== 1) return [key, missingField()];
      return [key, candidates[0]!];
    }));
  }
}
