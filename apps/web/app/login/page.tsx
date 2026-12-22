import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  let signedIn = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    signedIn = !error && Boolean(data.user && !data.user.is_anonymous && data.user.email_confirmed_at);
  } catch {
    // Keep login public and fail safely if configuration/provider availability is incomplete.
  }
  if (signedIn) redirect("/app");
  const params = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 text-slate-900">
      <section aria-labelledby="login-title" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <Link href="/" className="text-sm font-semibold text-emerald-800 underline underline-offset-4">ProofReady</Link>
        <h1 id="login-title" className="mt-6 text-3xl font-semibold tracking-tight">Your proofs, in one place.</h1>
        <p className="mt-3 leading-7 text-slate-600">Sign in with a one-time email link. No password needed.</p>
        {params.error && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">That link could not be used. Request a new one and open it in the same browser.</p>}
        <LoginForm />
        <p className="mt-7 text-xs leading-5 text-slate-500">This tool is not tax advice. Never share your sign-in link or upload Aadhaar.</p>
      </section>
    </main>
  );
}
