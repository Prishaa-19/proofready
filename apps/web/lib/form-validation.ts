import { z } from "zod";

export const emailSchema = z.string().trim().max(254).pipe(z.email());
export const onboardingSchema = z.object({ taxYear: z.literal("2026-27"), regime: z.enum(["old", "new"]) });
export type FormState = {
  status: "idle" | "success" | "error";
  message?: string;
  errors?: Partial<Record<"email" | "taxYear" | "regime", string>>;
};
