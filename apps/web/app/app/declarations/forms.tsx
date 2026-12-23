"use client";
import { useActionState, useId, useState } from "react";
import { categoryLabels, isMetro, metroCities, metroSource, paiseToRupees, type SaveResult } from "@/lib/declarations/validation";
import { submitDeclaration, submitLandlord, deleteDeclaration } from "./actions";

const initial: SaveResult = { ok: false, message: "" };
const inputClass = "mt-1 block w-full rounded-md border border-slate-400 bg-white p-2 focus-visible:outline-2 focus-visible:outline-emerald-700";
export type LandlordView = { id: string; name: string; address: string; relationship: string; panLast4: string | null; revision: number };
export type DeclarationView = { id: string; revision: number; category: keyof typeof categoryLabels; amount: number | null; monthlyRent: number | null; salary: number | null; start: string | null; end: string | null; landlordId: string | null; details: Record<string, string | boolean>; };

export function DeclarationForm({ regime, landlords, saved }: { regime: string; landlords: LandlordView[]; saved?: DeclarationView }) {
  const [state, action, pending] = useActionState(submitDeclaration, initial);
  const [category, setCategory] = useState<keyof typeof categoryLabels>(saved?.category ?? (regime === "new" ? "employer_nps" : "hra"));
  const [city, setCity] = useState(String(saved?.details.city ?? ""));
  const prefix = useId();
  function field(name: string, label: string, type = "text", defaultValue = "", required = true) {
    return <label className="block" htmlFor={`${prefix}-${name}`}>{label}<input id={`${prefix}-${name}`} name={name} type={type} defaultValue={defaultValue} required={required} maxLength={type === "text" ? 100 : undefined} className={inputClass} /></label>;
  }
  function choice(name: string, label: string, options: readonly (readonly [string, string])[], defaultValue?: string) {
    return <label className="block" htmlFor={`${prefix}-${name}`}>{label}<select id={`${prefix}-${name}`} name={name} required defaultValue={defaultValue ?? options[0]?.[0]} className={inputClass}>{options.map(([key, text]) => <option value={key} key={key}>{text}</option>)}</select></label>;
  }
  function yesNo(name: string, label: string, value: boolean) { return choice(name, label, [["yes", "Yes"], ["no", "No"]], value ? "yes" : "no"); }
  const detail = (name: string) => String(saved?.details[name] ?? "");
  return <form action={action} className="space-y-4 rounded-xl border border-slate-300 bg-white p-5">
    <h2 className="text-xl font-semibold">{saved ? "Edit declaration" : "Add declaration"}</h2>
    <fieldset disabled={pending} className="space-y-4">
      {saved && <><input type="hidden" name="id" value={saved.id} /><input type="hidden" name="revision" value={saved.revision} /></>}
      <label className="block" htmlFor={`${prefix}-category`}>Claim area<select id={`${prefix}-category`} name="category" value={category} onChange={(event) => setCategory(event.target.value as keyof typeof categoryLabels)} disabled={Boolean(saved)} className={inputClass}>
        {Object.entries(categoryLabels).filter(([key]) => regime === "old" || key === "employer_nps").map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      {saved && <input name="category" type="hidden" value={category} />}
      <p className="text-sm text-slate-600">All amounts are in rupees, without commas; up to two decimals. Saved as a draft, not automatically confirmed for rules.</p>
      {field("amount", category === "employer_nps" ? "Employer contribution declared (₹)" : "Amount declared to employer (₹)", "text", saved?.amount != null ? paiseToRupees(saved.amount) : "")}
      {category === "hra" && <>
        {field("monthlyRent", "Monthly rent (₹)", "text", saved?.monthlyRent != null ? paiseToRupees(saved.monthlyRent) : "")}
        {field("fromMonth", "From month", "month", saved?.start?.slice(0, 7))}{field("toMonth", "To month", "month", saved?.end?.slice(0, 7))}
        <label htmlFor={`${prefix}-city`}>Residential city<input id={`${prefix}-city`} name="city" required maxLength={100} list={`${prefix}-cities`} value={city} onChange={(event) => setCity(event.target.value)} className={inputClass} /></label>
        <datalist id={`${prefix}-cities`}>{metroCities.map((name) => <option key={name} value={name} />)}</datalist>
        <p role="status">Metro under Rule 279: {city ? isMetro(city) ? "Yes (50%)" : "No (40%)" : "Enter a city"}. <a className="underline" href={metroSource} target="_blank" rel="noreferrer">Official city list</a></p>
        {choice("landlordId", "Landlord", landlords.map((landlord) => [landlord.id, landlord.name] as const), saved?.landlordId ?? undefined)}
        {!landlords.length && <p role="alert">Save a landlord below before adding HRA.</p>}
      </>}
      {category === "section_123" && <>
        {choice("item", "Investment/payment", [["ppf", "PPF"], ["elss", "ELSS"], ["life_insurance", "LIC / life insurance"], ["tuition", "Tuition fees"], ["epf", "EPF"], ["home_principal", "Home-loan principal (not interest)"], ["five_year_deposit", "Qualifying five-year deposit"], ["other", "Other — eligibility needs review"]], detail("investment_category") || undefined)}
        {field("paymentDate", "Payment date", "date", saved?.start ?? "")}
      </>}
      {category === "section_126" && <>
        {choice("beneficiary", "Category", [["self_family", "Self / spouse / dependent children"], ["parents", "Parents"]], detail("beneficiary") || undefined)}
        {yesNo("senior", "Is the beneficiary a qualifying senior citizen?", saved?.details.senior_citizen === true)}
        {choice("kind", "Payment type", [["insurance", "Health insurance premium"], ["checkup", "Preventive check-up"], ["medical", "Uninsured senior medical expenditure — eligibility needs review"]], detail("health_kind") || undefined)}
        {choice("mode", "Actual payment mode", [["non_cash", "Non-cash"], ["cash", "Cash"]], detail("payment_mode") || undefined)}
        {field("paymentDate", "Payment date", "date", saved?.start ?? "")}
      </>}
      {category === "home_loan_interest" && <>{yesNo("selfOccupied", "Self-occupied house?", detail("property_use") !== "let_out")}{yesNo("certificate", "Lender interest certificate available?", saved?.details.lender_certificate === true)}</>}
      {category === "lta" && <>{field("journeyDate", "Journey date", "date", saved?.start ?? "")}{field("destination", "Destination (no personal identifiers)", "text", detail("destination"))}{yesNo("domestic", "Journey within India?", saved?.details.domestic !== false)}</>}
      {category === "employer_nps" && <>{field("salary", "Section 124 salary incl. qualifying DA, excluding other allowances (₹)", "text", saved?.salary != null ? paiseToRupees(saved.salary) : "")}{yesNo("government", "Central or State Government employer?", detail("employer_type") === "government")}<p className="text-sm">Employer contribution only; do not include your own NPS payments.</p></>}
      <button type="submit" disabled={category === "hra" && !landlords.length} className="rounded-lg bg-emerald-800 px-4 py-2 text-white">{pending ? "Saving…" : "Save declaration"}</button>
    </fieldset>
    <p role="status" aria-live="polite">{state.message}</p>
  </form>;
}

export function LandlordForm({ saved }: { saved?: LandlordView }) {
  const [state, action, pending] = useActionState(submitLandlord, initial); const prefix = useId();
  return <form action={action} className="space-y-3 rounded-xl border border-slate-300 bg-white p-5">
    <h2 className="text-xl font-semibold">{saved ? "Edit landlord" : "Add landlord"}</h2>
    <fieldset disabled={pending} className="space-y-3">
      {saved && <><input name="id" type="hidden" value={saved.id} /><input name="revision" type="hidden" value={saved.revision} /></>}
      <label className="block" htmlFor={`${prefix}-name`}>Name<input id={`${prefix}-name`} name="name" required maxLength={200} defaultValue={saved?.name} className={inputClass} /></label>
      <label className="block" htmlFor={`${prefix}-address`}>Postal address<input id={`${prefix}-address`} name="address" required maxLength={400} defaultValue={saved?.address} className={inputClass} /></label>
      <label className="block" htmlFor={`${prefix}-relationship`}>Relationship<select id={`${prefix}-relationship`} name="relationship" defaultValue={saved?.relationship ?? "none"} className={inputClass}><option value="none">None</option><option value="parent">Parent</option><option value="spouse">Spouse</option><option value="other">Other</option></select></label>
      <label className="block" htmlFor={`${prefix}-pan`}>PAN (optional on drafts){saved?.panLast4 && <span className="ml-2">Saved: ******{saved.panLast4}</span>}<input id={`${prefix}-pan`} name="pan" type="password" autoComplete="off" maxLength={10} className={inputClass} /></label>
      <p className="text-sm text-slate-600">Never enter Aadhaar. PAN is encrypted before saving; only the last four characters are displayed. Leave PAN blank when editing to keep the existing one.</p>
      <button className="rounded-lg bg-emerald-800 px-4 py-2 text-white">{pending ? "Saving…" : "Save landlord"}</button>
    </fieldset><p role="status" aria-live="polite">{state.message}</p>
  </form>;
}
export function DeleteDeclarationForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(deleteDeclaration, initial);
  return <form action={action}><input name="id" type="hidden" value={id} /><button disabled={pending} className="text-red-800 underline">Delete declaration</button><p role="status">{state.message}</p></form>;
}
