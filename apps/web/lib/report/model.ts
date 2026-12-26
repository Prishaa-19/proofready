import { z } from "zod";
import { evaluateRules, rules202627, type ClaimArea, type Confirmed, type Finding, type RulesInput } from "@proofready/rules";
import type { Tables } from "@/lib/database.types";

export const areas = ["hra", "sec123", "sec126", "home-loan", "lta", "employer-nps"] as const;
export const labels: Record<ClaimArea, string> = { hra: "HRA", sec123: "Section 123 (80C)", sec126: "Section 126 (80D)", "home-loan": "Home loan interest", lta: "LTA", "employer-nps": "Employer NPS (section 124)" };
export const categoryArea: Record<string, ClaimArea> = { hra: "hra", section_123: "sec123", section_126: "sec126", home_loan_interest: "home-loan", lta: "lta", employer_nps: "employer-nps" };
const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const cardsSchema = z.array(z.strictObject({ area: z.enum(areas), declared: money.nullable(), proved: money.nullable(), allowed: money.nullable(), shortfall: money.nullable(), status: z.enum(["OK", "shortfall", "blocked"]), notClaimed: z.boolean() })).max(6);
export type Card = z.infer<typeof cardsSchema>[number];
export const formatMoney = (value: number | null) => { if (value === null) return "Not yet known"; money.parse(value); const amount = BigInt(value); return `₹${(amount / 100n).toLocaleString("en-IN")}.${String(amount % 100n).padStart(2, "0")}`; };
export type Snapshot = { userId: string; year: Pick<Tables<"tax_years">, "id" | "label" | "regime" | "regime_confirmed_at" | "content_revision">; declarations: Tables<"declarations">[]; landlords: Tables<"landlords">[]; documents: Tables<"documents">[]; fields: Tables<"extracted_fields">[] };
export const fact = <T>(value: T, reference: string): Confirmed<T> => ({ state: "confirmed", value, reference });
export function exactSum(values: readonly number[]) {
  const total = values.reduce((sum, value) => { money.parse(value); return sum + BigInt(value); }, 0n);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amounts exceed the supported whole-paise range.");
  return Number(total);
}
const live = (doc: Tables<"documents">) => Boolean(doc.uploaded_at) && ["uploaded", "needs_review", "ready", "awaiting_consent"].includes(doc.status);
export function currentFields(snapshot: Snapshot) {
  return snapshot.fields.filter((field) => {
    if (field.user_id !== snapshot.userId || field.tax_year_id !== snapshot.year.id || field.review_status !== "confirmed" || field.confirmed_by !== snapshot.userId || !field.confirmed_at || field.invalidated_at || field.superseded_at) return false;
    if (field.document_id) { const doc = snapshot.documents.find((row) => row.id === field.document_id && row.user_id === snapshot.userId && row.tax_year_id === snapshot.year.id); return Boolean(doc && live(doc) && doc.revision === field.source_revision); }
    const declaration = snapshot.declarations.find((row) => row.id === field.declaration_id && row.user_id === snapshot.userId && row.tax_year_id === snapshot.year.id);
    return Boolean(declaration && declaration.status === "confirmed" && declaration.confirmed_at && declaration.revision === field.source_revision && field.source_kind === "manual");
  });
}
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
export function buildInput(snapshot: Snapshot): { input: RulesInput; fields: Tables<"extracted_fields">[]; drafts: Set<ClaimArea>; ambiguities: Set<ClaimArea>; notClaimed: Set<ClaimArea>; subjects: Map<string, ClaimArea> } {
  const { userId, year } = snapshot;
  if (year.label !== "2026-27" || !year.regime_confirmed_at || !["old", "new"].includes(year.regime)) throw new Error("Confirm a supported tax year and regime first.");
  const declarations = snapshot.declarations.filter((row) => row.user_id === userId && row.tax_year_id === year.id);
  const fields = currentFields(snapshot); const subjects = new Map<string, ClaimArea>(); const ambiguities = new Set<ClaimArea>();
  const activeAreas = year.regime === "new" ? ["employer-nps" as const] : [...areas];
  const drafts = new Set(declarations.filter((row) => row.status === "draft").map((row) => categoryArea[row.category]!));
  const notClaimed = new Set<ClaimArea>();
  const confirmed = declarations.filter((row) => row.status === "confirmed" && row.confirmed_at && activeAreas.some((area) => area === categoryArea[row.category]));
  const docOwners = new Map<string, Set<string>>();
  for (const row of confirmed) for (const id of row.evidence_document_ids) { const owners = docOwners.get(id) ?? new Set<string>(); owners.add(row.id); docOwners.set(id, owners); }
  const documentsFor = (row: Tables<"declarations">) => snapshot.documents.filter((doc) => {
    if (!row.evidence_document_ids.includes(doc.id)) return false;
    if ((docOwners.get(doc.id)?.size ?? 0) > 1) { ambiguities.add(categoryArea[row.category]!); return false; }
    return doc.user_id === userId && doc.tax_year_id === year.id && live(doc) && Boolean(doc.classification_confirmed_at);
  });
  function fieldValue<T>(rows: Tables<"extracted_fields">[], key: string, schema: z.ZodType<T>): Confirmed<T> | undefined {
    const candidates = rows.filter((row) => row.field_key === key);
    if (candidates.length !== 1) return;
    const row = candidates[0]!; const parsed = schema.safeParse(row.value_type === "amount_paise" ? row.confirmed_amount_paise : row.confirmed_value);
    return parsed.success ? fact(parsed.data, row.id) : undefined;
  }
  const manual = <T>(row: Tables<"declarations">, key: string, schema: z.ZodType<T>) => fieldValue(fields.filter((field) => !field.document_id && field.declaration_id === row.id), `report.${key}`, schema);
  const evidence = <T>(doc: Tables<"documents">, key: string, schema: z.ZodType<T>) => fieldValue(fields.filter((field) => field.document_id === doc.id), key, schema);
  const inCurrentYear = (doc: Tables<"documents">) => {
    const event = evidence(doc, doc.kind === "lta_proof" ? "journey_date" : doc.kind === "home_loan_certificate" ? "period_end" : "payment_date", z.iso.date());
    const start = evidence(doc, "period_start", z.iso.date()); const end = evidence(doc, "period_end", z.iso.date());
    return Boolean(event && event.value >= "2026-04-01" && event.value <= "2027-03-31" && (!start || start.value >= "2026-04-01") && (!end || end.value <= "2027-03-31"));
  };
  const evidenceAmount = (row: Tables<"declarations">, kind: string, key: string) => {
    const docs = documentsFor(row).filter((doc) => doc.kind === kind); if (!docs.length) return;
    const amounts = docs.map((doc) => evidence(doc, key, money));
    if (amounts.some((value) => !value) || docs.some((doc) => !inCurrentYear(doc))) return;
    return fact(exactSum(amounts.map((value) => value!.value)), amounts.map((value) => value!.reference).join(";"));
  };
  const ref = (row: Tables<"declarations">) => `declaration:${row.id}:${row.revision}`;
  const details = (row: Tables<"declarations">) => object(row.details);
  const declared = (row: Tables<"declarations">) => row.declared_amount_paise === null ? undefined : fact(money.parse(row.declared_amount_paise), ref(row));
  const selected = (area: ClaimArea) => confirmed.filter((row) => categoryArea[row.category] === area);
  const amountKey: Record<ClaimArea, string> = { hra: "amount", sec123: "amount", sec126: "premium", "home-loan": "interest", lta: "fare", "employer-nps": "contribution" };
  const kinds: Record<ClaimArea, readonly string[]> = { hra: ["rent_receipt"], sec123: ["section_123_proof"], sec126: ["insurance_premium"], "home-loan": ["home_loan_certificate"], lta: ["lta_proof"], "employer-nps": ["supporting_proof"] };
  const proofs: NonNullable<RulesInput["proofs"]>[number][] = [];
  const claims = activeAreas.map((area) => {
    subjects.set(area, area); const rows = selected(area);
    const absent = !rows.length && !declarations.some((row) => categoryArea[row.category] === area && row.status === "draft") && declarations.some((row) => categoryArea[row.category] === area && row.status === "not_applicable");
    if (absent) notClaimed.add(area);
    const amounts = rows.map((row) => row.declared_amount_paise);
    const docs = rows.flatMap(documentsFor).filter((doc) => kinds[area].includes(doc.kind));
    const provedAmounts: number[] = []; let unresolved = false;
    for (const doc of docs) {
      subjects.set(doc.id, area);
      const amount = evidence(doc, amountKey[area], money);
      const eventDate = evidence(doc, area === "lta" ? "journey_date" : area === "home-loan" ? "period_end" : "payment_date", z.iso.date());
      const periodStart = evidence(doc, "period_start", z.iso.date()); const periodEnd = evidence(doc, "period_end", z.iso.date());
      const inYear = Boolean(eventDate && eventDate.value >= "2026-04-01" && eventDate.value <= "2027-03-31" && (!periodStart || periodStart.value >= "2026-04-01") && (!periodEnd || periodEnd.value <= "2027-03-31"));
      proofs.push({ id: doc.id, claimId: area, eventDate, amount, attribution: fact("current_year", `mapping:${doc.id}`) });
      if (amount && inYear) provedAmounts.push(amount.value); else unresolved = true;
    }
    const total = absent ? 0 : rows.length && amounts.every((value) => value !== null) ? exactSum(amounts as number[]) : undefined;
    const proved = absent ? 0 : rows.length && !unresolved && !ambiguities.has(area) ? exactSum(provedAmounts) : undefined;
    return { id: area, area, declared: total === undefined ? undefined : fact(total, rows.map(ref).join(";") || "not-claimed"), proved: proved === undefined ? undefined : fact(proved, docs.map((doc) => `document:${doc.id}:${doc.revision}`).join(";") || "confirmed-evidence-inventory") };
  });
  const input: RulesInput = { taxYear: fact(year.label, `tax-year:${year.id}`), regime: fact(year.regime as "old" | "new", `tax-year:${year.id}`), claims: claims.filter((claim) => !notClaimed.has(claim.area)), proofs };
  const hraRows = selected("hra");
  if (hraRows.length) {
    const periods: NonNullable<NonNullable<RulesInput["hra"]>["periods"]>[number][] = [];
    for (const row of hraRows) {
      if (!row.period_start || !row.period_end || row.monthly_rent_paise === null) continue;
      const rent = money.parse(row.monthly_rent_paise); const docs = documentsFor(row).filter((doc) => doc.kind === "rent_receipt");
      for (let month = row.period_start.slice(0, 7); month <= row.period_end.slice(0, 7);) {
        const id = `${row.id}:${month}`; subjects.set(id, "hra");
        const [calendarYear, calendarMonth] = month.split("-").map(Number); const monthEnd = new Date(Date.UTC(calendarYear!, calendarMonth!, 0)).toISOString().slice(0, 10);
        const covered = docs.some((doc) => { const from = evidence(doc, "period_start", z.iso.date()); const to = evidence(doc, "period_end", z.iso.date()); const amount = evidence(doc, "amount", money); return from && to && amount && amount.value > 0 && from.value <= `${month}-01` && to.value >= monthEnd && from.value >= "2026-04-01" && to.value <= "2027-03-31"; });
        periods.push({ id, month: fact(month, ref(row)), rentPaid: fact(rent, ref(row)), city: typeof details(row).city === "string" ? fact(String(details(row).city), ref(row)) : undefined,
          salary: manual(row, "salary", money), hraReceived: manual(row, "hra_received", money), occupied: manual(row, "occupied", z.boolean()), ownedByEmployee: manual(row, "owned", z.boolean()), receiptPresent: fact(covered, `evidence-inventory:${row.id}:${month}`), paymentProofPresent: fact(false, `evidence-inventory:${row.id}:${month}`) });
        const [y, m] = month.split("-").map(Number); month = m === 12 ? `${y! + 1}-01` : `${y}-${String(m! + 1).padStart(2, "0")}`;
        if (periods.length > 120) throw new Error("Too many or invalid rent periods.");
      }
    }
    const landlords = hraRows.flatMap((row) => snapshot.landlords.filter((landlord) => landlord.id === row.landlord_id && landlord.user_id === userId && landlord.tax_year_id === year.id).map((landlord) => {
      subjects.set(landlord.id, "hra"); const pan = Boolean(landlord.pan_ciphertext && /^[0-9]{3}[A-Z]$/.test(landlord.pan_last4 ?? ""));
      const relationship = z.enum(["none", "parent", "spouse", "other"]).safeParse(landlord.relationship);
      return { id: landlord.id, panPresent: fact(pan, `landlord:${landlord.id}:${landlord.revision}`), panValid: fact(pan, `landlord:${landlord.id}:${landlord.revision}`), relationship: relationship.success ? fact(relationship.data, `landlord:${landlord.id}:${landlord.revision}`) : undefined };
    }));
    Object.assign(input, { hra: { claimId: "hra", periods, landlords: [...new Map(landlords.map((row) => [row.id, row])).values()], annualRentPaid: periods.length ? fact(exactSum(periods.map((period) => period.rentPaid!.value)), "confirmed-rent-periods") : undefined,
      rentAgreementPresent: fact(hraRows.some((row) => documentsFor(row).some((doc) => doc.kind === "rent_agreement")), "confirmed-evidence-inventory") } });
  }
  const investments = selected("sec123").map((row) => { subjects.set(row.id, "sec123"); return { id: row.id, evidenceId: documentsFor(row).find((doc) => doc.kind === "section_123_proof")?.id ?? row.id, amount: evidenceAmount(row, "section_123_proof", "amount"), scheduleXVEligible: manual(row, "eligible", z.boolean()) }; });
  if (investments.length) Object.assign(input, { sec123: { claimId: "sec123", investments } });
  const payments = selected("sec126").map((row) => {
    subjects.set(row.id, "sec126"); const detail = details(row); const docs = documentsFor(row).filter((doc) => doc.kind === "insurance_premium");
    const modes = docs.map((doc) => evidence(doc, "payment_mode", z.enum(["cash", "non_cash"])));
    const mode = modes.length && modes.every((item) => item?.value === modes[0]?.value) ? modes[0] : undefined;
    const category = z.enum(["self_family", "parents"]).safeParse(detail.beneficiary); const kind = z.enum(["insurance", "checkup", "medical"]).safeParse(detail.health_kind);
    // Confirmed receipt mode overrides the employer declaration, never the reverse.
    return { id: row.id, beneficiaryId: row.id, amount: evidenceAmount(row, "insurance_premium", "premium"), category: category.success ? fact(category.data, ref(row)) : undefined, kind: kind.success ? fact(kind.data, ref(row)) : undefined,
      mode: mode ?? (!docs.length && ["cash", "non_cash"].includes(String(detail.payment_mode)) ? fact(detail.payment_mode as "cash" | "non_cash", ref(row)) : undefined),
      beneficiarySeniorCitizen: typeof detail.senior_citizen === "boolean" ? fact(detail.senior_citizen, ref(row)) : undefined, beneficiaryUninsured: manual(row, "uninsured", z.boolean()), eligibleBeneficiary: manual(row, "beneficiary_eligible", z.boolean()), eligibleScheme: manual(row, "scheme_eligible", z.boolean()), attributionConfirmed: manual(row, "attributed", z.boolean()) };
  });
  if (payments.length) Object.assign(input, { sec126: { claimId: "sec126", payments } });
  const loans = selected("home-loan").map((row) => { subjects.set(row.id, "home-loan"); return { id: row.id, selfOccupied: ["self_occupied", "let_out"].includes(String(details(row).property_use)) ? fact(details(row).property_use === "self_occupied", ref(row)) : undefined,
    lenderCertificatePresent: fact(documentsFor(row).some((doc) => doc.kind === "home_loan_certificate"), `evidence-inventory:${row.id}`), currentInterest: evidenceAmount(row, "home_loan_certificate", "interest"), purpose: manual(row, "purpose", z.enum(["acquisition", "construction", "repair", "renewal", "reconstruction"])), borrowedOn: manual(row, "borrowed_on", z.iso.date()), completedOn: manual(row, "completed_on", z.iso.date()), eligiblePreCompletionInstalment: manual(row, "pre_completion", money) }; });
  if (loans.length) Object.assign(input, { homeLoan: { claimId: "home-loan", loans } });
  const ltaRows = selected("lta");
  if (ltaRows.length) Object.assign(input, { lta: { claimId: "lta" } }); // Full calendar-block/traveller/fare facts are not yet captured; never invent them.
  const nps = selected("employer-nps");
  if (nps.length === 1) { const row = nps[0]!; Object.assign(input, { employerNps: { claimId: "employer-nps", salary: row.salary_paise === null ? undefined : fact(money.parse(row.salary_paise), ref(row)), contribution: declared(row),
    employer: details(row).employer_type === "other" ? fact("other", ref(row)) : manual(row, "employer", z.enum(["central_government", "state_government", "other"])), notifiedScheme: manual(row, "notified", z.boolean()) } }); }
  else if (nps.length > 1) ambiguities.add("employer-nps");
  return { input, fields, drafts, ambiguities, notClaimed, subjects };
}
const allowanceRule: Record<ClaimArea, string> = { hra: "hra.exemption", sec123: "sec123.cap", sec126: "sec126.category-limits", "home-loan": "home-loan.self-occupied-limit", lta: "lta.travel-cost", "employer-nps": "employer-nps.cap" };
export const unresolved = (finding: Finding) => !["satisfied", "not_applicable"].includes(finding.status);
export function calculateReport(snapshot: Snapshot) {
  const adapted = buildInput(snapshot); const output = evaluateRules(rules202627, adapted.input);
  const cards = (snapshot.year.regime === "new" ? ["employer-nps" as const] : [...areas]).map((area): Card => {
    if (adapted.notClaimed.has(area)) return { area, declared: 0, proved: 0, allowed: 0, shortfall: 0, status: "OK", notClaimed: true };
    const claim = adapted.input.claims.find((row) => row.area === area)!;
    const findings = output.findings.filter((finding) => adapted.subjects.get(finding.subjectId) === area || finding.subjectId === "input");
    const declared = claim.declared?.value ?? null; const proved = claim.proved?.value ?? null;
    const allowance = findings.find((finding) => finding.ruleId === allowanceRule[area]);
    const allowed = allowance?.amounts.allowed ?? null;
    const shortfall = declared === null || proved === null ? null : Math.max(0, declared - proved);
    const blocked = adapted.drafts.has(area) || adapted.ambiguities.has(area) || declared === null || allowed === null || (allowed !== null && declared !== null && allowed < declared) || findings.some((finding) => unresolved(finding) && finding.ruleId !== "proofs.shortfall");
    return { area, declared, proved, allowed, shortfall, status: blocked ? "blocked" : shortfall ? "shortfall" : "OK", notClaimed: false };
  });
  return { ...adapted, output, cards: cardsSchema.parse(cards), blockers: output.findings.filter((row) => unresolved(row) && row.severity === "blocker").length, warnings: output.findings.filter((row) => unresolved(row) && row.severity === "warning").length, totalShortfall: exactSum(cards.flatMap((card) => card.shortfall === null ? [] : [card.shortfall])), incompleteShortfall: cards.some((card) => card.shortfall === null) };
}
