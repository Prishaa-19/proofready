"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { confirmDeclaration, runReport, saveReportFact, markNotClaimed } from "@/lib/report/service";
export async function runChecks() {
  const result = await runReport(); revalidatePath("/app/report"); redirect(`/app/report?result=${result.ok ? "saved" : "failed"}`);
}
export async function confirmClaim(data: FormData) {
  const result = await confirmDeclaration({ id: data.get("id"), revision: Number(data.get("revision")), documents: data.getAll("documents"), acknowledge: data.get("acknowledge") === "on" });
  revalidatePath("/app/report"); revalidatePath("/app/declarations"); redirect(`/app/report?result=${result.ok ? "confirmed" : "failed"}`);
}
export async function confirmFact(data: FormData) {
  const result = await saveReportFact({ id: data.get("id"), revision: Number(data.get("revision")), key: data.get("key"), value: data.get("value") });
  revalidatePath("/app/report"); redirect(`/app/report?result=${result.ok ? "fact" : "failed"}`);
}
export async function notClaimed(data: FormData) {
  const result = await markNotClaimed({ category: data.get("category"), acknowledge: data.get("acknowledge") === "on" });
  revalidatePath("/app/report"); redirect(`/app/report?result=${result.ok ? "confirmed" : "failed"}`);
}
