"use server";

import { getAppOrigin } from "@/lib/auth-config";
import { emailSchema, type FormState } from "@/lib/form-validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { consumeMagicLinkBudget } from "@/lib/magic-link-rate-limit";

export async function sendMagicLink(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { status: "error", errors: { email: "Enter a valid email address." } };
  try {
    if (!await consumeMagicLinkBudget(parsed.data)) return { status: "error", message: "Too many requests, try again later." };
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: parsed.data,
      options: { shouldCreateUser: true, emailRedirectTo: `${getAppOrigin()}/auth/callback` },
    });
    if (error) return { status: "error", message: "We could not send a link. Please try again shortly." };
    // The same response for existing and new email addresses; never query account existence.
    return { status: "success", message: "Check your email for a sign-in link. Open it in this browser. You can close this tab after signing in." };
  } catch {
    return { status: "error", message: "Sign-in is temporarily unavailable. Please try again shortly." };
  }
}
