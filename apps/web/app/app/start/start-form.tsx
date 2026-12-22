"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/form-validation";
import { completeOnboarding } from "../actions";

const initial: FormState = { status: "idle" };

export function StartForm({ currentRegime }: { currentRegime?: "old" | "new" }) {
  const [state, action, pending] = useActionState(completeOnboarding, initial);
  return (
    <form action={action} className="mt-8 space-y-6">
      <div>
        <label htmlFor="taxYear" className="block font-medium">Tax year</label>
        <select id="taxYear" name="taxYear" required disabled={pending}
          className="mt-2 w-full rounded-lg border border-slate-400 bg-white p-3 focus-visible:outline-2 focus-visible:outline-emerald-700">
          <option value="2026-27">2026–27 · 1 April 2026 to 31 March 2027</option>
        </select>
        <p className="mt-2 text-sm text-slate-600">This is the income tax year, not Assessment Year 2026–27.</p>
      </div>
      <fieldset disabled={pending} className="space-y-3">
        <legend className="mb-3 font-medium">Which regime have you chosen for this tax year?</legend>
        {(["old", "new"] as const).map((regime) => (
          <label key={regime} className="flex cursor-pointer gap-3 rounded-lg border border-slate-300 bg-white p-4">
            <input type="radio" name="regime" value={regime} required defaultChecked={currentRegime === regime}
              className="mt-1 accent-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-700" />
            <span><span className="block font-medium">{regime === "old" ? "Old regime" : "New regime"}</span>
              <span className="text-sm text-slate-600">{regime === "old" ? "Prepare eligible investment and rent proofs." : "See what still applies under the new regime."}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm leading-6 text-slate-600">Not sure? Check your payroll declaration before continuing. ProofReady records your choice; it does not choose a regime or change your employer’s declaration.</p>
      <button type="submit" disabled={pending}
        className="rounded-lg bg-emerald-800 px-5 py-3 font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-60">
        {pending ? "Saving…" : "Save and continue"}
      </button>
      {state.message && <p role="alert" aria-live="polite" className="text-sm text-red-800">{state.message}</p>}
    </form>
  );
}
