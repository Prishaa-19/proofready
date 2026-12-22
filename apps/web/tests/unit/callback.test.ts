import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/auth/callback/route";

const mocks = vi.hoisted(() => ({ exchange: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({ auth: { exchangeCodeForSession: mocks.exchange } }) }));

beforeEach(() => {
  mocks.exchange.mockReset();
  mocks.exchange.mockResolvedValue({ error: null, data: { user: { id: "user-a", is_anonymous: false } } });
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://proofready.example");
});
afterEach(() => vi.unstubAllEnvs());

describe("PKCE callback", () => {
  it("exchanges a code and ignores attacker-controlled redirect parameters and Host", async () => {
    const result = await GET(new NextRequest("https://attacker.example/auth/callback?code=synthetic-code&next=https://attacker.example"));
    expect(mocks.exchange).toHaveBeenCalledWith("synthetic-code");
    expect(result.headers.get("location")).toBe("https://proofready.example/app");
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(result.headers.get("referrer-policy")).toBe("no-referrer");
  });
  it.each(["", "?token_hash=synthetic-token&type=email", "?error_description=private-provider-detail"])("rejects a request without a PKCE code", async (query) => {
    const result = await GET(new NextRequest(`https://proofready.example/auth/callback${query}`));
    expect(mocks.exchange).not.toHaveBeenCalled();
    expect(result.headers.get("location")).toBe("https://proofready.example/login?error=invalid-link");
  });
  it("rejects expired/reused codes without leaking provider messages", async () => {
    mocks.exchange.mockResolvedValue({ error: { message: "private-provider-detail" }, data: { user: null } });
    const result = await GET(new NextRequest("https://proofready.example/auth/callback?code=expired"));
    expect(result.headers.get("location")).toBe("https://proofready.example/login?error=invalid-link");
  });
  it("fails closed on provider errors or anonymous sessions", async () => {
    mocks.exchange.mockRejectedValueOnce(new Error("private-provider-detail"));
    const first = await GET(new NextRequest("https://proofready.example/auth/callback?code=synthetic"));
    expect(first.headers.get("location")).toContain("/login?error=invalid-link");
    mocks.exchange.mockResolvedValueOnce({ error: null, data: { user: { is_anonymous: true } } });
    const second = await GET(new NextRequest("https://proofready.example/auth/callback?code=synthetic"));
    expect(second.headers.get("location")).toContain("/login?error=invalid-link");
  });
});
