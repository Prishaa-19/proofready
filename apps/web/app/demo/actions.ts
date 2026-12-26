"use server";
import { redirect } from "next/navigation";
import { demoCredentials } from "@/lib/demo/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
export async function tryDemo() {
  const credentials = demoCredentials(); if (!credentials) redirect("/?demo=unavailable");
  const supabase = await createSupabaseServerClient();
  const result = await supabase.auth.signInWithPassword(credentials);
  if (result.error || !result.data.user || result.data.user.app_metadata.proofready_demo !== true) {
    if (result.data.session) await supabase.auth.signOut();
    redirect("/?demo=unavailable");
  }
  redirect("/app/report");
}
