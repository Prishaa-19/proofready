import { assertPrivateText } from "./privacy";
import { normalizeDate, normalizeValue, pagesSchema, specsFor, type Extractor, type ProposedField, type Proposals, type TextPage } from "./schema";

function rentPeriod(line: string, key: string): string | undefined {
  if (key !== "period_start" && key !== "period_end") return;
  const period = line.match(/^(?:rent(?:al)? )?period\s*:\s*(.+?)\s+to\s+(.+)$/i);
  if (period) return normalizeDate(period[key === "period_start" ? 1 : 2]!);
  const month = line.match(/^(?:rent )?month\s*:\s*(.+)$/i); if (!month) return;
  const iso = month[1]!.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  const named = month[1]!.match(/^([a-z]+)\s+(\d{4})$/i);
  const names = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const monthIndex = named ? names.findIndex((name) => name === named[1]!.toLowerCase() || name.slice(0, 3) === named[1]!.toLowerCase()) + 1 : Number(iso?.[2]);
  const year = iso?.[1] ?? named?.[2];
  if (!year || !monthIndex) throw new Error("Unknown rent month.");
  const start = `${year}-${String(monthIndex).padStart(2, "0")}-01`;
  const leap = Number(year) % 400 === 0 || (Number(year) % 4 === 0 && Number(year) % 100 !== 0);
  const last = monthIndex === 2 ? leap ? 29 : 28 : [4, 6, 9, 11].includes(monthIndex) ? 30 : 31;
  return normalizeDate(key === "period_start" ? start : `${year}-${String(monthIndex).padStart(2, "0")}-${last}`);
}

export const missingField = (): ProposedField => ({ value: null, confidence: "low", page: null });
/** Anchored labels, never executable document instructions. Conflicts stay unknown. */
export class RuleExtractor implements Extractor {
  async extract(kind: string, rawPages: TextPage[]): Promise<Proposals> {
    const pages = pagesSchema.parse(rawPages); pages.forEach((page) => assertPrivateText(page.text));
    return Object.fromEntries(Object.entries(specsFor(kind)).map(([key, spec]) => {
      const candidates: ProposedField[] = [];
      let invalid = false;
      const expression = new RegExp(`^(?:${spec.labels.join("|")})\\s*[:=\\-]\\s*(.+)$`, "i");
      for (const page of pages) for (const line of page.text.normalize("NFKC").split(/\r?\n/)) {
        try {
          const match = expression.exec(line.trim());
          const value = match?.[1] ?? (kind === "rent_receipt" ? rentPeriod(line.trim(), key) : undefined); if (!value) continue;
          candidates.push({ value: normalizeValue(spec, value), confidence: page.method === "local_ocr" ? "medium" : "high", page: page.page });
        } catch { invalid = true; }
      }
      if (invalid || !candidates.length || new Set(candidates.map((field) => field.value)).size !== 1) return [key, missingField()];
      return [key, candidates[0]!];
    }));
  }
}
