import type { CookieMethodsServer } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";

const mocks = vi.hoisted(() => ({ create: vi.fn(), claims: vi.fn() }));
vi.mock("@/lib/supabase/request", () => ({ createRequestClient: mocks.create }));
let cookieAdapter: CookieMethodsServer;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.create.mockImplementation((adapter: CookieMethodsServer) => {
    cookieAdapter = adapter;
    return { auth: { getClaims: mocks.claims } };
  });
  mocks.claims.mockResolvedValue({ error: null, data: { claims: { sub: "owner-a", is_anonymous: false } } });
});

describe("private-route proxy", () => {
  it.each([
    { error: null, data: null },
    { error: { message: "expired" }, data: null },
    { error: null, data: { claims: { is_anonymous: true } } },
  ])("redirects unverified sessions without preserving untrusted return URLs", async (result) => {
    mocks.claims.mockResolvedValue(result);
    const response = await proxy(new NextRequest("http://localhost:3000/app/start?next=https://attacker.example"));
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
  it("allows the public login page when no session exists", async () => {
    mocks.claims.mockResolvedValue({ error: null, data: null });
    const response = await proxy(new NextRequest("http://localhost:3000/login"));
    expect(response.headers.get("location")).toBeNull();
  });
  it("carries refreshed cookies into both the request and response, without caching", async () => {
    const request = new NextRequest("http://localhost:3000/app");
    mocks.claims.mockImplementation(async () => {
      await cookieAdapter.setAll?.([{ name: "session", value: "synthetic-refreshed", options: { httpOnly: true } }], { "Cache-Control": "private, no-store" });
      return { error: null, data: { claims: { sub: "owner-a" } } };
    });
    const response = await proxy(request);
    expect(request.cookies.get("session")?.value).toBe("synthetic-refreshed");
    expect(response.cookies.get("session")?.httpOnly).toBe(true);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("location")).toBeNull();
  });
  it("fails closed and preserves cleared cookies when refresh throws", async () => {
    mocks.claims.mockImplementation(async () => {
      await cookieAdapter.setAll?.([{ name: "session", value: "", options: { maxAge: 0 } }], {});
      throw new Error("synthetic-provider-error");
    });
    const response = await proxy(new NextRequest("http://localhost:3000/app"));
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(response.cookies.get("session")?.maxAge).toBe(0);
    expect(response.headers.get("pragma")).toBe("no-cache");
  });
});
