import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendMagicLink } from "@/app/login/actions";
import { completeOnboarding, signOut } from "@/app/app/actions";

const mocks = vi.hoisted(() => ({ send: vi.fn(), budget: vi.fn(), rpc: vi.fn(), signOut: vi.fn(), requireSession: vi.fn(), revalidate: vi.fn() }));
vi.mock("@/lib/magic-link-rate-limit", () => ({ consumeMagicLinkBudget: mocks.budget }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({ auth: { signInWithOtp: mocks.send } }) }));
vi.mock("@/lib/session", () => ({ requireSession: mocks.requireSession }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); } }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://proofready.example");
  mocks.send.mockResolvedValue({ error: null });
  mocks.budget.mockResolvedValue(true);
  mocks.rpc.mockResolvedValue({ error: null, data: "workspace-a" });
  mocks.signOut.mockResolvedValue({ error: null });
  mocks.requireSession.mockResolvedValue({ userId: "user-a", supabase: { rpc: mocks.rpc, auth: { signOut: mocks.signOut } } });
});
afterEach(() => vi.unstubAllEnvs());

describe("magic-link and onboarding Server Actions", () => {
  it("validates email before contacting the provider", async () => {
    const form = new FormData();
    form.set("email", "invalid");
    expect((await sendMagicLink({ status: "idle" }, form)).status).toBe("error");
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.budget).not.toHaveBeenCalled();
  });
  it("uses a fixed callback and returns the same generic sign-in response", async () => {
    const form = new FormData();
    form.set("email", " alice@example.com ");
    form.set("redirectTo", "https://attacker.example");
    const response = await sendMagicLink({ status: "idle" }, form);
    expect(mocks.send).toHaveBeenCalledWith({ email: "alice@example.com", options: {
      shouldCreateUser: true, emailRedirectTo: "https://proofready.example/auth/callback",
    } });
    expect(response.status).toBe("success");
    expect(response.message).not.toContain("alice@example.com");
  });
  it("does not return provider diagnostics or secrets", async () => {
    mocks.send.mockResolvedValue({ error: { message: "synthetic-private-provider-detail" } });
    const form = new FormData();
    form.set("email", "alice@example.com");
    const result = await sendMagicLink({ status: "idle" }, form);
    expect(result.status).toBe("error");
    expect(JSON.stringify(result)).not.toContain("synthetic-private-provider-detail");
  });
  it("shows a friendly limit message without sending an email", async () => {
    mocks.budget.mockResolvedValue(false);
    const form = new FormData(); form.set("email", "alice@example.com");
    const result = await sendMagicLink({ status: "idle" }, form);
    expect(result.message).toBe("Too many requests, try again later.");
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("fails closed if the limiter is unavailable", async () => {
    mocks.budget.mockRejectedValue(new Error("synthetic-private-details"));
    const form = new FormData(); form.set("email", "alice@example.com");
    expect((await sendMagicLink({ status: "idle" }, form)).status).toBe("error");
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("validates regime/year before any write", async () => {
    const form = new FormData();
    form.set("taxYear", "2025-26"); form.set("regime", "old");
    expect((await completeOnboarding({ status: "idle" }, form)).status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("rechecks authentication and derives ownership only inside the database function", async () => {
    const form = new FormData();
    form.set("taxYear", "2026-27"); form.set("regime", "new"); form.set("user_id", "user-b");
    await expect(completeOnboarding({ status: "idle" }, form)).rejects.toThrow("REDIRECT:/app");
    expect(mocks.requireSession).toHaveBeenCalledOnce();
    expect(mocks.rpc).toHaveBeenCalledWith("complete_onboarding", { selected_year: "2026-27", selected_regime: "new" });
  });
  it("makes no write when the user is unauthenticated", async () => {
    mocks.requireSession.mockRejectedValue(new Error("REDIRECT:/login"));
    const form = new FormData(); form.set("taxYear", "2026-27"); form.set("regime", "old");
    await expect(completeOnboarding({ status: "idle" }, form)).rejects.toThrow("REDIRECT:/login");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("does not claim an unsuccessful save succeeded", async () => {
    mocks.rpc.mockResolvedValue({ error: { message: "private-details" }, data: null });
    const form = new FormData(); form.set("taxYear", "2026-27"); form.set("regime", "old");
    const result = await completeOnboarding({ status: "idle" }, form);
    expect(result.status).toBe("error");
    expect(JSON.stringify(result)).not.toContain("private-details");
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
  it("signs out the current session and invalidates private router state", async () => {
    await expect(signOut()).rejects.toThrow("REDIRECT:/login");
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mocks.revalidate).toHaveBeenCalledWith("/", "layout");
  });
  it("does not claim a failed sign-out completed", async () => {
    mocks.signOut.mockResolvedValue({ error: { message: "synthetic failure" } });
    await expect(signOut()).rejects.toThrow("REDIRECT:/app?error=signout");
  });
});
