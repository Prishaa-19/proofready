import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const requireSession = cache(async () => {
  const supabase = await createSupabaseServerClient();
  // A server-verified user record, never the unverified user from getSession().
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || data.user.is_anonymous || !data.user.email_confirmed_at) redirect("/login");
  return { supabase, userId: data.user.id, isDemo: data.user.app_metadata?.proofready_demo === true };
});

export async function getWorkspace() {
  const { supabase, userId } = await requireSession();
  const result = await supabase.from("tax_years")
    .select("id,label,starts_on,ends_on,regime,regime_confirmed_at,ruleset_version")
    .eq("user_id", userId).eq("label", "2026-27").maybeSingle();
  if (result.error) throw new Error("Your workspace could not be loaded. Please try again.");
  return result.data;
}
