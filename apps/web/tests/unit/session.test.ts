import { beforeEach, describe, expect, it, vi } from "vitest";
import { getWorkspace, requireSession } from "@/lib/session";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({
  auth: { getUser: mocks.getUser }, from: mocks.from,
}) }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); } }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue({ error: null, data: { user: { id: "owner-a", email_confirmed_at: "2026-12-22", is_anonymous: false } } });
  const query = { select: mocks.select, eq: mocks.eq, maybeSingle: mocks.maybeSingle };
  mocks.from.mockReturnValue(query);
  mocks.select.mockReturnValue(query);
  mocks.eq.mockReturnValue(query);
  mocks.maybeSingle.mockResolvedValue({ error: null, data: { id: "workspace-a", label: "2026-27", regime: "old" } });
});

describe("server-side session and workspace boundary", () => {
  it.each([
    { error: null, data: { user: null } },
    { error: { message: "expired" }, data: { user: { id: "a" } } },
    { error: null, data: { user: { id: "a", is_anonymous: true, email_confirmed_at: "2026-12-22" } } },
    { error: null, data: { user: { id: "a", email_confirmed_at: null } } },
  ])("rejects missing, expired, anonymous or unconfirmed sessions before data access", async (result) => {
    mocks.getUser.mockResolvedValue(result);
    await expect(getWorkspace()).rejects.toThrow("REDIRECT:/login");
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("uses a verified user response, not an untrusted stored session", async () => {
    expect((await requireSession()).userId).toBe("owner-a");
    expect(mocks.getUser).toHaveBeenCalledOnce();
  });
  it("trusts only administrator-controlled demo metadata, not user metadata", async () => {
    mocks.getUser.mockResolvedValue({ error: null, data: { user: { id: "owner-a", email_confirmed_at: "2026-12-22", app_metadata: {}, user_metadata: { proofready_demo: true } } } });
    expect((await requireSession()).isDemo).toBe(false);
    mocks.getUser.mockResolvedValue({ error: null, data: { user: { id: "owner-a", email_confirmed_at: "2026-12-22", app_metadata: { proofready_demo: true } } } });
    expect((await requireSession()).isDemo).toBe(true);
  });
  it("filters private reads by verified owner and supported tax year", async () => {
    expect((await getWorkspace())?.id).toBe("workspace-a");
    expect(mocks.from).toHaveBeenCalledWith("tax_years");
    expect(mocks.eq.mock.calls).toEqual([["user_id", "owner-a"], ["label", "2026-27"]]);
  });
  it("returns no workspace for a first login", async () => {
    mocks.maybeSingle.mockResolvedValue({ error: null, data: null });
    expect(await getWorkspace()).toBeNull();
  });
  it("does not leak database diagnostics", async () => {
    mocks.maybeSingle.mockResolvedValue({ error: { message: "synthetic-private-details" }, data: null });
    await expect(getWorkspace()).rejects.toThrow("Your workspace could not be loaded. Please try again.");
  });
});
