import "server-only";
import { cookies } from "next/headers";
import { createRequestClient } from "./request";

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  return createRequestClient({
    getAll: () => cookieStore.getAll(),
    setAll(values) {
      try {
        for (const { name, value, options } of values) cookieStore.set(name, value, options);
      } catch {
        // Server Components cannot set cookies. Proxy refreshes them before rendering;
        // Server Actions and the callback route have a writable cookie store.
      }
    },
  });
}
