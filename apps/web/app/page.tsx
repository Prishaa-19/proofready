import Link from "next/link";
import { tryDemo } from "./demo/actions";
export default async function HomePage({ searchParams }: { searchParams: Promise<{ demo?: string }> }) {
  const params = await searchParams;
  return <main className="mx-auto flex min-h-[75vh] max-w-3xl flex-col justify-center px-6 py-16 text-slate-900"><p className="text-sm font-semibold uppercase tracking-widest text-emerald-800">Salaried in India · TY 2026–27</p><h1 className="mt-4 text-5xl font-semibold tracking-tight">Get your proofs ready.</h1>
    <div className="mt-7 space-y-3 text-lg leading-8"><p>Keep employer declarations and investment proofs together.</p><p>Confirm the facts, then see missing documents and differences against cited tax rules.</p><p>Prepare for Form 16/Form 130, AIS and 26AS/Form 168 matching — matching is coming later.</p></div>
    <div className="mt-9 flex flex-wrap items-center gap-5"><form action={tryDemo}><button className="rounded-lg bg-emerald-800 px-6 py-3 font-semibold text-white">Try the demo</button></form><Link href="/login" className="rounded-lg border border-emerald-800 px-6 py-3 font-semibold text-emerald-900">Log in</Link></div>
    <p className="mt-5 text-sm text-slate-600">No email needed for the shared, resetting demo. Synthetic SAMPLE documents only.</p>{params.demo === "unavailable" && <p role="alert" className="mt-4 rounded bg-amber-50 p-3">The demo is temporarily unavailable. Please try later or log in to your own account.</p>}
  </main>;
}
