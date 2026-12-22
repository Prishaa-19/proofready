import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeMagicLinkBudget, rateLimitDigests, trustedClientIp } from "@/lib/magic-link-rate-limit";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), headers: vi.fn() }));
vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/lib/supabase/admin", () => ({ createServiceClient: () => ({ rpc: mocks.rpc }) }));
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("PAN_ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
  vi.stubEnv("VERCEL", "");
  mocks.headers.mockResolvedValue(new Headers({ "x-real-ip": "192.0.2.1", "x-forwarded-for": "198.51.100.1" }));
  mocks.rpc.mockResolvedValue({ error: null, data: true });
});
afterEach(() => vi.unstubAllEnvs());

describe("magic-link rate-limit boundary", () => {
  it("ignores every forwarded header outside Vercel", () => {
    expect(trustedClientIp(new Headers({ "x-real-ip": "192.0.2.1", "x-forwarded-for": "198.51.100.1" }), false)).toBe("unknown-client");
  });
  it("trusts only a single valid Vercel x-real-ip and canonicalises IPv6", () => {
    expect(trustedClientIp(new Headers({ "x-real-ip": "192.0.2.1" }), true)).toBe("192.0.2.1");
    expect(trustedClientIp(new Headers({ "x-real-ip": "2001:0DB8:0000::1" }), true)).toBe("2001:db8::1");
    for (const value of ["garbage", "192.0.2.1, 192.0.2.2", "192.0.2.1:1234"]) {
      expect(trustedClientIp(new Headers({ "x-real-ip": value }), true)).toBe("unknown-client");
    }
    expect(trustedClientIp(new Headers({ "x-forwarded-for": "192.0.2.1" }), true)).toBe("unknown-client");
  });
  it("stores keyed digests, normalises email case and separates email/IP domains", () => {
    const digests = rateLimitDigests(" Alice@Example.com ", "192.0.2.1");
    expect(digests).toEqual(rateLimitDigests("alice@example.com", "192.0.2.1"));
    expect(Object.values(digests).every((value) => /^[a-f0-9]{64}$/.test(value))).toBe(true);
    expect(JSON.stringify(digests)).not.toMatch(/alice|192\.0\.2/i);
    expect(rateLimitDigests("same", "same").email_digest).not.toBe(rateLimitDigests("same", "same").ip_digest);
  });
  it("uses the atomic database decision, not a process-local counter", async () => {
    expect(await consumeMagicLinkBudget("alice@example.com")).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith("consume_magic_link_budget", rateLimitDigests("alice@example.com", "unknown-client"));
    mocks.rpc.mockResolvedValue({ error: null, data: false });
    expect(await consumeMagicLinkBudget("alice@example.com")).toBe(false);
  });
  it("uses x-real-ip only when the server platform flag is set", async () => {
    vi.stubEnv("VERCEL", "1");
    await consumeMagicLinkBudget("alice@example.com");
    expect(mocks.rpc).toHaveBeenCalledWith("consume_magic_link_budget", rateLimitDigests("alice@example.com", "192.0.2.1"));
  });
  it("fails closed without a valid database decision or hashing key", async () => {
    mocks.rpc.mockResolvedValue({ error: { message: "private" }, data: null });
    await expect(consumeMagicLinkBudget("alice@example.com")).rejects.toThrow("Sign-in protection is temporarily unavailable.");
    vi.stubEnv("PAN_ENCRYPTION_KEY", "invalid");
    expect(() => rateLimitDigests("alice@example.com", "unknown-client")).toThrow("Server encryption configuration is incomplete.");
  });
});
