import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// Read local credentials only into the test process, never into client code or output.
const env = process.env.CI ? {} : loadEnv("test", fileURLToPath(new URL("./", import.meta.url)), "");
for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "PAN_ENCRYPTION_KEY", "DEMO_USER_EMAIL", "DEMO_USER_PASSWORD"]) {
  if (!process.env[name] && env[name]) process.env[name] = env[name];
}

export default defineConfig({
  resolve: { alias: {
    "@": fileURLToPath(new URL("./", import.meta.url)),
    "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
  } },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.integration.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
