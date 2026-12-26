"use client";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { maskPan, minimizeAiText, specsFor, type TextPage } from "@proofready/extract";
import { readDocument } from "@proofready/extract/browser";
import type { readReview } from "@/lib/extraction/service";
import { createDocumentDownload } from "../../actions";
import { decryptDownload } from "@/lib/documents/browser-crypto";
import { extractProof, confirmProofField, revokeAi } from "./actions";
type Data = Awaited<ReturnType<typeof readReview>>;
const inputClass = "mt-1 block w-full rounded-md border border-slate-400 p-2";
function Field({ field, kind }: { field: Data["fields"][number]; kind: string }) {
  const [state, action, pending] = useActionState(confirmProofField, { ok: false, message: "" }); const id = useId();
  const spec = specsFor(kind)[field.key];
  return <form action={action} className={`space-y-2 rounded-xl border p-4 ${field.confidence === "low" ? "border-amber-500 bg-amber-50" : "border-slate-300 bg-white"}`}>
    <input type="hidden" name="id" value={field.id} /><input type="hidden" name="revision" value={field.revision} />
    <label className="block" htmlFor={id}>{spec?.label ?? field.key}{field.type === "amount_paise" ? " (₹)" : ""}
      <input id={id} name="value" maxLength={500} type={field.type === "pan" ? "password" : field.type === "date" ? "date" : "text"} autoComplete="off" defaultValue={field.type === "pan" ? "" : field.value} required={field.type !== "pan"} className={inputClass} /></label>
    {field.type === "pan" && <p>PAN: {field.value || "not found"}. Leave blank to confirm the saved value, or enter a correction; only its last four are displayed.</p>}
    <p className="text-sm">Confidence: {field.confidence} · {field.page ? `Page ${field.page}` : "Source unavailable — manual review required"} · {field.confirmed ? "Confirmed" : "Unconfirmed"}</p>
    <button disabled={pending} className="rounded-lg bg-emerald-800 px-3 py-2 text-white">{pending ? "Saving…" : field.confirmed ? "Confirm correction" : "Confirm this field"}</button><p role="status">{state.message}</p>
  </form>;
}
export function ReviewScreen({ data }: { data: Data }) {
  const router = useRouter(); const [pages, setPages] = useState<TextPage[] | null>(null); const [page, setPage] = useState(1);
  const [message, setMessage] = useState(""); const [pending, start] = useTransition(); const [method, setMethod] = useState("rules"); const [consent, setConsent] = useState(false);
  const password = useRef<HTMLInputElement>(null); const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const preview = pages ?? data.preview; const specs = specsFor(data.document.kind);
  return <section className="space-y-6"><h1 className="text-3xl font-semibold">Read and confirm</h1>
    <p>Document type: {data.document.kind.replaceAll("_", " ")} · Tax Year 2026–27</p>
    <p>Review every field separately. Suggestions, including high-confidence ones, are never tax facts until you confirm them. No “accept all” action.</p>
    <div className="space-y-4 rounded-xl border border-slate-300 bg-white p-5">
      <label className="block" htmlFor="pdf-password">PDF password (only if protected)<input id="pdf-password" ref={password} type="password" maxLength={128} autoComplete="off" className={inputClass} /></label>
      <p className="text-sm">Used locally to read this copy, then once by the server when extracting. Never saved, logged, sent to AI or put in a URL. Enter it again for a later reading.</p>
      <button disabled={pending} className="rounded-lg border border-slate-500 px-4 py-2" onClick={() => start(async () => {
        const controller = new AbortController(); request.current = controller; let bytes: Uint8Array<ArrayBuffer> | undefined;
        try {
          setMessage("Reading privately in this browser…"); const download = await createDocumentDownload(data.document.id);
          if (!download.ok) { setMessage(download.message); return; }
          const response = await fetch(download.signedUrl, { cache: "no-store", referrerPolicy: "no-referrer", signal: controller.signal }); if (!response.ok) throw new Error("unavailable");
          bytes = await decryptDownload(new Uint8Array(await response.arrayBuffer()), download.decryption);
          const result = await readDocument(new File([bytes], "proof", { type: data.document.mime }), { signal: controller.signal, password: password.current?.value || undefined, progress: setMessage });
          setPages(result); setPage(1); setMessage("Read locally. Check the masked text preview, then extract proposed fields.");
        } catch (error) { setMessage(error instanceof Error && error.message === "PDF_PASSWORD_REQUIRED" ? "Enter the correct PDF password and read again." : "Reading failed safely. Use a clearer English, externally redacted copy or manual entry."); }
        finally { bytes?.fill(0); request.current = null; }
      })}>Read locally</button>
      <label className="block" htmlFor="extractor">Extractor<select id="extractor" value={method} onChange={(event) => { setMethod(event.target.value); setConsent(false); }} className={inputClass}><option value="rules">Rule-based (offline, default)</option><option value="openai" disabled={!data.aiEnabled || !Object.keys(specs).length}>OpenAI (optional)</option></select></label>
      {!data.aiEnabled && <p className="text-sm">No OpenAI key is configured. Rule-based extraction works without one.</p>}
      {method === "openai" && <><label className="flex gap-2"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>Allow AI to read the text of this document</span></label>
        <p className="text-sm">Only relevant labelled text, with PAN masked, is sent to OpenAI. No images, PDFs or passwords. PAN is extracted locally. Application storage is disabled for the API request; provider abuse-monitoring retention may still apply. <a className="underline" href="https://developers.openai.com/api/docs/guides/your-data" target="_blank" rel="noreferrer">Provider data controls</a>. Consent is for this document reading only.</p></>}
      {method === "openai" && pages && <details><summary>AI text for approval</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-sm">{JSON.stringify(minimizeAiText(data.document.kind, pages), null, 2)}</pre></details>}
      {data.document.aiConsentActive && <button disabled={pending} className="block underline" onClick={() => start(async () => { setMessage((await revokeAi(data.document.id)).message); setConsent(false); router.refresh(); })}>Revoke AI permission</button>}
      <button disabled={pending || !pages || (method === "openai" && !consent)} className="rounded-lg bg-emerald-800 px-4 py-2 text-white" onClick={() => start(async () => {
        if (!pages) return;
        try {
          const digest = method === "openai" ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(minimizeAiText(data.document.kind, pages))))), (byte) => byte.toString(16).padStart(2, "0")).join("") : undefined;
          const result = await extractProof({ documentId: data.document.id, revision: data.document.revision, pages, password: password.current?.value || undefined, extractor: method, consent, approvedDigest: digest }); setMessage(result.message); if (result.ok) { setPages(null); router.refresh(); }
        }
        finally { if (password.current) password.current.value = ""; setConsent(false); }
      })}>{pending ? "Working…" : "Extract proposed fields"}</button>
      <p className="text-sm">Extracting again supersedes previous suggestions and resets their confirmations, even if processing later fails. Stored historical values are not automatically reused.</p>
      <p role="status" aria-live="polite">{message}</p>
    </div>
    <div className="grid gap-6 md:grid-cols-2"><aside className="min-w-0 space-y-3"><h2 className="text-xl font-semibold">Text preview (PAN masked)</h2>
      {!!preview.length && <label htmlFor="preview-page">Source page<select id="preview-page" value={page} onChange={(event) => setPage(Number(event.target.value))} className={inputClass}>{preview.map((item) => <option key={item.page} value={item.page}>Page {item.page} · {item.method}</option>)}</select></label>}
      <pre className="max-h-[44rem] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-100 p-4 text-sm">{maskPan(preview.find((item) => item.page === page)?.text ?? "Read the document to see its text. Scanned pages use local English OCR.")}</pre>
    </aside><div className="space-y-4"><h2 className="text-xl font-semibold">Proposed fields</h2>
      {data.fields.map((field) => <Field key={`${field.id}-${field.revision}`} field={field} kind={data.document.kind} />)}
      {!data.fields.length && <p>{Object.keys(specs).length ? "No suggestions saved yet. Read and extract to begin." : "Only encrypted raw text is retained for this type. Form 16/AIS/26AS interpretation and matching come in the next task."}</p>}
    </div></div></section>;
}
