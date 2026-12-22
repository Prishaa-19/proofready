"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/form-validation";
import { sendMagicLink } from "./actions";

const initial: FormState = { status: "idle" };

export function LoginForm() {
  const [state, action, pending] = useActionState(sendMagicLink, initial);
  return (
    <form action={action} className="mt-8 space-y-5">
      <div>
        <label htmlFor="email" className="block text-sm font-medium">Email address</label>
        <input id="email" name="email" type="email" autoComplete="email" required maxLength={254}
          disabled={pending} aria-invalid={Boolean(state.errors?.email)}
          aria-describedby={state.errors?.email ? "email-error" : undefined}
          className="mt-2 w-full rounded-lg border border-slate-400 bg-white px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700" />
        {state.errors?.email && <p id="email-error" role="alert" className="mt-2 text-sm text-red-800">{state.errors.email}</p>}
      </div>
      <button type="submit" disabled={pending}
        className="w-full rounded-lg bg-emerald-800 px-4 py-3 font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-60">
        {pending ? "Sending…" : "Send magic link"}
      </button>
      {state.message && <p role="status" aria-live="polite" className="text-sm leading-6">{state.message}</p>}
    </form>
  );
}
