"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { documentKinds, MAX_PROOF_BYTES } from "@/lib/documents/validation";
import { screenDocument } from "@/lib/documents/screening";
import { encryptUpload, decryptDownload } from "@/lib/documents/browser-crypto";
import { createDocumentDownload, createDocumentUpload, finalizeDocumentUpload, removeDocument } from "./actions";

export function UploadForm({ taxYearId }: { taxYearId: string }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [message, setMessage] = useState("");
  const [kind, setKind] = useState<keyof typeof documentKinds>("rent_receipt");
  const selection = useRef<HTMLInputElement>(null); const request = useRef<AbortController | null>(null);
  const password = useRef<HTMLInputElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  return <form className="space-y-4 rounded-xl border border-slate-300 bg-white p-5" onSubmit={(event) => {
    event.preventDefault(); const file = selection.current?.files?.[0]; if (!file) return;
    if (!file.size || file.size > MAX_PROOF_BYTES || !["application/pdf", "image/png", "image/jpeg"].includes(file.type)) { setMessage("Choose a PDF, JPEG or PNG up to 10 MB."); return; }
    const controller = new AbortController(); request.current = controller;
    start(async () => {
      let plaintext: Uint8Array<ArrayBuffer> | undefined;
      try {
        setMessage("Checking this copy locally. No document data has been sent…");
        await screenDocument(file, controller.signal, setMessage, password.current?.value || undefined);
        controller.signal.throwIfAborted();
        plaintext = new Uint8Array(await file.arrayBuffer());
        const encrypted = await encryptUpload(plaintext); plaintext.fill(0); plaintext = undefined;
        controller.signal.throwIfAborted();
        const reservation = await createDocumentUpload({ taxYearId, kind, mimeType: file.type, sizeBytes: file.size,
          sha256: encrypted.sha256, fileKey: encrypted.fileKey, nonce: encrypted.nonce, tag: encrypted.tag });
        if (!reservation.ok) { setMessage(reservation.message); return; }
        controller.signal.throwIfAborted(); setMessage("Uploading encrypted file bytes…");
        const response = await fetch(reservation.signedUrl, { method: "PUT", headers: { "Content-Type": "application/octet-stream", "x-upsert": "false" },
          body: encrypted.body, signal: controller.signal, referrerPolicy: "no-referrer", cache: "no-store" });
        encrypted.body.fill(0);
        if (!response.ok) throw new Error("transfer");
        controller.signal.throwIfAborted();
        const result = await finalizeDocumentUpload(reservation.documentId);
        setMessage(result.ok ? "Uploaded and verified. No AI processing has been requested." : result.message);
        if (selection.current) selection.current.value = "";
        router.refresh();
      } catch (error) {
        if (!controller.signal.aborted) setMessage(error instanceof Error && /redacted|screen|pages|large|Aadhaar/i.test(error.message) ? error.message : "Upload could not complete. Password-protected, unreadable or unsupported files are not accepted. Use manual entry or an unlocked, externally redacted copy.");
      } finally { plaintext?.fill(0); request.current = null; if (password.current) password.current.value = ""; }
    });
  }}>
    <h2 className="text-xl font-semibold">Upload an Aadhaar-free copy</h2>
    <fieldset disabled={pending} className="space-y-4">
      <label className="block" htmlFor="document-kind">Document type<select id="document-kind" value={kind} onChange={(event) => setKind(event.target.value as keyof typeof documentKinds)} className="mt-1 block w-full rounded-md border border-slate-400 p-2">{Object.entries(documentKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <p className="text-sm">TY 2026–27 uses Form 130 and Form 168. Legacy Form 16/26AS copies may be kept, but are not automatically evidence for this year.</p>
      <label className="block" htmlFor="document-file">PDF, JPEG or PNG · up to 10 MB and 30 PDF pages<input ref={selection} id="document-file" type="file" accept="application/pdf,image/jpeg,image/png" required className="mt-2 block w-full" /></label>
      <label className="block" htmlFor="upload-password">PDF password, if protected<input id="upload-password" ref={password} type="password" autoComplete="off" maxLength={128} className="mt-1 block w-full rounded border p-2" /></label>
      <label className="flex gap-2"><input type="checkbox" required /><span>I have inspected this readable English copy and removed all Aadhaar information externally. I understand that local screening can miss content and does not replace this check.</span></label>
      <p className="text-sm text-slate-600">PDF text reading and OCR run locally, using assets from this site. A failed/uncertain privacy check blocks upload. No passwords, OCR text or original filenames are saved, and no document content goes to AI.</p>
      <button type="submit" className="rounded-lg bg-emerald-800 px-4 py-2 text-white">{pending ? "Screening / uploading…" : "Screen locally and upload"}</button>
    </fieldset><p role="status" aria-live="polite">{message}</p>
  </form>;
}

export function DocumentButtons({ id, mime, downloadable }: { id: string; mime: string; downloadable: boolean }) {
  const [pending, start] = useTransition(); const [message, setMessage] = useState(""); const router = useRouter();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  return <div className="mt-3 space-y-2"><div className="flex flex-wrap gap-4">
    {downloadable && <button disabled={pending} className="text-emerald-900 underline" onClick={() => start(async () => {
      const controller = new AbortController(); request.current = controller; let plaintext: Uint8Array | undefined;
      try {
        const result = await createDocumentDownload(id); controller.signal.throwIfAborted();
        if (!result.ok) { setMessage(result.message); return; }
        const response = await fetch(result.signedUrl, { signal: controller.signal, cache: "no-store", referrerPolicy: "no-referrer" });
        if (!response.ok) throw new Error("unavailable");
        plaintext = await decryptDownload(new Uint8Array(await response.arrayBuffer()), result.decryption); controller.signal.throwIfAborted();
        const copy = new Uint8Array(plaintext); const url = URL.createObjectURL(new Blob([copy], { type: mime }));
        try { const link = document.createElement("a"); link.href = url; link.download = `proof.${mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : "jpg"}`; link.click(); }
        finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
      } catch { if (!controller.signal.aborted) setMessage("Download unavailable. Please retry."); }
      finally { plaintext?.fill(0); request.current = null; }
    })}>Download original (may contain PAN)</button>}
    <button disabled={pending} className="text-red-800 underline" onClick={() => {
      if (!window.confirm("Delete this document? Access will be revoked and the private file removed.")) return;
      start(async () => { const result = await removeDocument(id); setMessage(result.message); router.refresh(); });
    }}>Delete</button>
  </div><p role="status" aria-live="polite">{message}</p></div>;
}
