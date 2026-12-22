import Link from "next/link";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-slate-50 px-6 text-slate-900">
      <h1 className="text-center text-3xl font-semibold tracking-tight sm:text-4xl">
        ProofReady – coming soon
      </h1>
      <Link href="/login" className="rounded-lg bg-emerald-800 px-5 py-3 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">Sign in to your workspace</Link>
    </main>
  );
}
