import { currentWorkspace } from "@/lib/declarations/service";
import { categoryLabels, paiseToRupees } from "@/lib/declarations/validation";
import { DeclarationForm, DeleteDeclarationForm, LandlordForm, type DeclarationView, type LandlordView } from "./forms";

export default async function DeclarationsPage() {
  const { supabase, userId, year } = await currentWorkspace();
  const [declarations, landlords] = await Promise.all([
    supabase.from("declarations").select("id,revision,status,category,declared_amount_paise,monthly_rent_paise,salary_paise,period_start,period_end,landlord_id,details").eq("user_id", userId).eq("tax_year_id", year.id).order("created_at"),
    supabase.from("landlords").select("id,name,address,relationship,pan_last4,revision").eq("user_id", userId).eq("tax_year_id", year.id).order("created_at"),
  ]);
  if (declarations.error || landlords.error) throw new Error("Unable to load declarations. Please retry.");
  const landlordViews: LandlordView[] = (year.regime === "old" ? landlords.data : []).map((row) => ({ id: row.id, name: row.name, address: typeof row.address === "object" && row.address && !Array.isArray(row.address) ? String(row.address.line1 ?? "") : "", relationship: row.relationship ?? "none", panLast4: row.pan_last4, revision: row.revision }));
  const views: DeclarationView[] = declarations.data.filter((row) => year.regime === "old" || row.category === "employer_nps").map((row) => ({ id: row.id, revision: row.revision, category: row.category as keyof typeof categoryLabels,
    amount: row.declared_amount_paise, monthlyRent: row.monthly_rent_paise, salary: row.salary_paise, start: row.period_start, end: row.period_end, landlordId: row.landlord_id,
    details: row.details as Record<string, string | boolean> }));
  return <section className="space-y-7"><h1 className="text-3xl font-semibold">Employer declarations</h1><p>TY 2026–27 · {year.regime} regime. Save what you declared, not a calculated or verified deduction.</p>
    {year.regime === "new" && <p className="rounded-lg bg-amber-50 p-4">HRA, section 123, section 126, LTA and self-occupied home-loan interest do not apply in the new regime. Employer NPS remains available. Earlier declarations are preserved but hidden here.</p>}
    <DeclarationForm regime={year.regime} landlords={landlordViews} />
    <h2 className="text-2xl font-semibold">Saved declarations</h2>
    {!views.length && <p>No declarations yet.</p>}
    {views.map((saved) => <details className="rounded-lg border border-slate-300 p-4" key={`${saved.id}-${saved.revision}`}><summary>{categoryLabels[saved.category]} · {saved.amount === null ? "Amount unknown" : `₹${paiseToRupees(saved.amount)}`} · {declarations.data.find((row) => row.id === saved.id)?.status.replaceAll("_", " ")}</summary><div className="mt-4 space-y-4"><DeclarationForm regime={year.regime} landlords={landlordViews} saved={saved} /><DeleteDeclarationForm id={saved.id} /></div></details>)}
    {year.regime === "old" && <><LandlordForm /><h2 className="text-2xl font-semibold">Landlords</h2>{landlordViews.map((saved) => <details key={`${saved.id}-${saved.revision}`} className="rounded-lg border border-slate-300 p-4"><summary>{saved.name} · PAN {saved.panLast4 ? `******${saved.panLast4}` : "not supplied"}</summary><LandlordForm saved={saved} /></details>)}</>}
  </section>;
}
