"use server";
import { revalidatePath } from "next/cache";
import { saveDeclaration, saveLandlord, removeDeclaration } from "@/lib/declarations/service";
import type { SaveResult } from "@/lib/declarations/validation";

function fields(data: FormData): Record<string, unknown> {
  const object: Record<string, unknown> = {};
  for (const [name, value] of data) {
    if (name.startsWith("$ACTION_")) continue;
    if (name in object) throw new Error("Duplicate field.");
    object[name] = name === "revision" ? Number(value) : value;
  }
  return object;
}
export async function submitDeclaration(_previous: SaveResult, data: FormData): Promise<SaveResult> {
  let values; try { values = fields(data); } catch { return { ok: false, message: "Check the form fields." }; }
  const result = await saveDeclaration(values);
  if (result.ok) revalidatePath("/app/declarations"); return result;
}
export async function submitLandlord(_previous: SaveResult, data: FormData): Promise<SaveResult> {
  let values; try { values = fields(data); } catch { return { ok: false, message: "Check the form fields." }; }
  const result = await saveLandlord(values);
  if (result.ok) revalidatePath("/app/declarations"); return result;
}
export async function deleteDeclaration(_previous: SaveResult, data: FormData): Promise<SaveResult> {
  const result = await removeDeclaration(data.get("id"));
  if (result.ok) revalidatePath("/app/declarations"); return result;
}
