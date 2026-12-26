import { URL as NodeURL } from "node:url";
import { afterEach, expect, it, vi } from "vitest";
afterEach(() => vi.unstubAllGlobals());
it("uses a native filesystem path even when a framework replaces the ambient URL constructor", async () => {
  class FrameworkURL extends NodeURL {
    constructor(value: string | URL, base?: string | URL) { if (String(value).endsWith(".yaml")) throw new Error("Framework URL cannot be a filesystem argument"); super(value, base); }
  }
  vi.stubGlobal("URL", FrameworkURL); vi.resetModules();
  const { rules202627 } = await import("../startup.js");
  expect(rules202627.tax_year).toBe("2026-27"); expect(rules202627.rules.length).toBe(23);
});
