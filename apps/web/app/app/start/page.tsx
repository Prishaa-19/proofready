import { getWorkspace } from "@/lib/session";
import { StartForm } from "./start-form";

export default async function StartPage() {
  const workspace = await getWorkspace();
  const regime = workspace?.regime;
  return (
    <section aria-labelledby="start-title" className="max-w-2xl">
      <p className="text-sm font-medium uppercase tracking-wide text-emerald-800">Your workspace</p>
      <h1 id="start-title" className="mt-3 text-3xl font-semibold tracking-tight">Start with your tax year and regime.</h1>
      <p className="mt-4 leading-7 text-slate-600">Your data stays separate by account and tax year. You can update your regime choice later.</p>
      <StartForm currentRegime={regime === "old" || regime === "new" ? regime : undefined} />
    </section>
  );
}
