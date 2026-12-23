import type { ReactNode } from "react";
import Link from "next/link";
import { requireSession } from "@/lib/session";
import { signOut } from "./actions";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireSession();
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:bg-white focus:p-4">Skip to content</a>
      <header className="border-b border-slate-200 bg-white px-4 py-4 sm:px-8">
        <nav aria-label="Workspace" className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4">
          <Link href="/app" className="text-lg font-semibold text-emerald-900">ProofReady</Link>
          <Link href="/app/declarations" className="text-sm underline">Declarations</Link>
          <Link href="/app/documents" className="text-sm underline">My documents</Link>
          <form action={signOut}>
            <button type="submit" className="rounded-lg border border-slate-400 px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">Sign out</button>
          </form>
        </nav>
      </header>
      <main id="main-content" className="mx-auto max-w-4xl px-4 py-10 sm:px-8">{children}</main>
      <footer className="mx-auto max-w-4xl px-4 pb-8 text-sm text-slate-600 sm:px-8">This tool is not tax advice.</footer>
    </div>
  );
}
