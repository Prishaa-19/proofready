import Link from "next/link";
import { redirect } from "next/navigation";
import { getWorkspace } from "@/lib/session";
import { getRegimeInfo } from "@/lib/regime-info";

export default async function WorkspacePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const workspace = await getWorkspace();
  if (!workspace || !workspace.regime_confirmed_at || (workspace.regime !== "old" && workspace.regime !== "new")) redirect("/app/start");
  const info = getRegimeInfo(workspace.regime);
  const params = await searchParams;
  return (
    <section aria-labelledby="workspace-title" className="max-w-2xl">
      <p className="text-sm font-medium uppercase tracking-wide text-emerald-800">Tax Year 2026–27 · {workspace.regime === "old" ? "Old" : "New"} regime</p>
      <h1 id="workspace-title" className="mt-3 text-3xl font-semibold tracking-tight">{workspace.regime === "new" ? "What still applies" : "Your proof workspace is ready."}</h1>
      <p className="mt-3 leading-7 text-slate-600">Income period: 1 April 2026 to 31 March 2027. Your regime selection has been saved.</p>
      {params.error === "signout" && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3">Sign-out could not complete. Please try the Sign out button again.</p>}
      <div className="mt-7 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">{workspace.regime === "new" ? "Still available, subject to its conditions" : "Claims to prepare, subject to eligibility"}</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">{info.available.map((claim) => <li key={claim.id}>{claim.label}</li>)}</ul>
        {info.unavailable.length > 0 && <>
          <h2 className="mt-6 text-lg font-semibold">Not available under the new regime</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">{info.unavailable.map((claim) => <li key={claim.id}>{claim.label}</li>)}</ul>
        </>}
        <a href={info.source} target="_blank" rel="noopener noreferrer" className="mt-5 inline-block text-sm font-medium text-emerald-800 underline underline-offset-4">Official source: Income-tax Act, 2025, section 202(2)</a>
      </div>
      <p className="mt-6 text-sm leading-6 text-slate-600">Capture your employer declarations and collect private proofs. Declarations remain drafts until a separate field-confirmation flow; no tax advice or automatic deduction calculation is provided.</p>
      <div className="mt-4 flex gap-4"><Link className="underline text-emerald-900" href="/app/declarations">Enter declarations</Link><Link className="underline text-emerald-900" href="/app/documents">My documents</Link></div>
      <Link href="/app/start" className="mt-5 inline-block font-medium text-emerald-800 underline underline-offset-4">Update tax year or regime</Link>
    </section>
  );
}
