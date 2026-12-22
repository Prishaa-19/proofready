import { afterEach, describe, expect, it, vi } from "vitest";
import { getAppOrigin, getSupabaseConfig } from "@/lib/auth-config";
import { emailSchema, onboardingSchema } from "@/lib/form-validation";

afterEach(() => vi.unstubAllEnvs());

describe("authentication input and configuration", () => {
  it.each(["alice@example.com", " alice@example.com "])("accepts and trims a valid email", (email) => {
    expect(emailSchema.parse(email)).toBe("alice@example.com");
  });
  it.each(["", "not-an-email", "a".repeat(255) + "@example.com", null])("rejects invalid email input", (email) => {
    expect(emailSchema.safeParse(email).success).toBe(false);
  });
  it.each(["old", "new"])("allows the supported year and %s regime", (regime) => {
    expect(onboardingSchema.safeParse({ regime, taxYear: "2026-27" }).success).toBe(true);
  });
  it.each([{ regime: "unsure", taxYear: "2026-27" }, { regime: "old", taxYear: "2025-26" },
    { regime: null, taxYear: "2026-27" }])("rejects unsupported or unconfirmed onboarding input", (input) => {
    expect(onboardingSchema.safeParse(input).success).toBe(false);
  });
  it("rejects missing credentials with a sanitised error", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    expect(getSupabaseConfig).toThrow("Server authentication configuration is incomplete.");
  });
  it("never substitutes the elevated key for a publishable key", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_secret_synthetic_invalid_for_client");
    expect(getSupabaseConfig).toThrow("Server authentication configuration is incomplete.");
  });
  it.each(["javascript:alert(1)", "https://user:password@example.com", "http://external.example", "https://example.com/path"])("rejects unsafe app origins", (origin) => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", origin);
    expect(getAppOrigin).toThrow();
  });
  it("does not derive magic-link redirects from untrusted request headers", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://proofready.example/");
    expect(getAppOrigin()).toBe("https://proofready.example");
  });
  it("requires an explicit production origin", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    expect(getAppOrigin).toThrow();
  });
});
