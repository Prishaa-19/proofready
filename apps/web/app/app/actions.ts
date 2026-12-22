"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { onboardingSchema, type FormState } from "@/lib/form-validation";
import { requireSession } from "@/lib/session";

export async function completeOnboarding(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = onboardingSchema.safeParse({ taxYear: formData.get("taxYear"), regime: formData.get("regime") });
  if (!parsed.success) return { status: "error", message: "Choose Tax Year 2026–27 and either old or new regime." };
  const { supabase } = await requireSession();
  try {
    const result = await supabase.rpc("complete_onboarding", { selected_year: parsed.data.taxYear, selected_regime: parsed.data.regime });
    if (result.error || !result.data) return { status: "error", message: "Your workspace could not be saved. Please try again." };
  } catch {
    return { status: "error", message: "Your workspace could not be saved. Please try again." };
  }
  revalidatePath("/app", "layout");
  redirect("/app");
}

export async function signOut() {
  const { supabase } = await requireSession();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) redirect("/app?error=signout");
  revalidatePath("/", "layout");
  redirect("/login");
}
