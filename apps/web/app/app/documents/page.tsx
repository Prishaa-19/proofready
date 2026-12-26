import { currentWorkspace } from "@/lib/declarations/service";
import Link from "next/link";
import { cleanupDocumentUploads } from "./actions";
import { documentKinds } from "@/lib/documents/validation";
import { DocumentButtons, UploadForm } from "./document-controls";

export default async function DocumentsPage() {
  const { supabase, userId, year, isDemo } = await currentWorkspace();
  const result = await supabase.from("documents").select("id,kind,created_at,status,mime_type,uploaded_at")
    .eq("user_id", userId).eq("tax_year_id", year.id).order("created_at", { ascending: false });
  if (result.error) throw new Error("Your documents could not be loaded. Please retry.");
  return <section className="space-y-7"><h1 className="text-3xl font-semibold">My documents</h1><p>Tax Year 2026–27 · private, application-encrypted proofs. Downloads expire after 60 seconds; upload links last two hours.</p>
    {isDemo ? <p>Use the provided SAMPLE files. Real-file upload is disabled in the demo.</p> : <UploadForm taxYearId={year.id} />}
    <form action={cleanupDocumentUploads}><button className="text-sm underline">Remove expired upload reservations</button><p className="text-sm">Removes up to 20 expired pending, failed or deleted reservations and their private objects. Verified documents are untouched.</p></form>
    <h2 className="text-2xl font-semibold">Saved documents</h2>{!result.data.length && <p>No documents yet.</p>}
    <ul className="space-y-4">{result.data.map((document) => <li key={document.id} className="rounded-xl border border-slate-300 bg-white p-4">
      <p className="font-semibold">{documentKinds[document.kind as keyof typeof documentKinds] ?? "Proof document"}</p>
      <p>Added {new Date(document.created_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })} · {document.status === "deleting" ? "Deleted — reservation kept until upload URL expiry" : document.status.replaceAll("_", " ")}</p>
      <DocumentButtons id={document.id} mime={document.mime_type} downloadable={Boolean(document.uploaded_at) && ["uploaded", "awaiting_consent", "extracting", "needs_review", "ready"].includes(document.status)} />
      {document.uploaded_at && !["failed", "deleting", "pending_upload"].includes(document.status) && <Link className="mt-3 inline-block underline" href={`/app/documents/${document.id}/review`}>Read and confirm</Link>}
    </li>)}</ul>
  </section>;
}
