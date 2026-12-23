import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database, TablesInsert, TablesUpdate } from "../../lib/database.types";
import { CookieJar, nativeForm, startApplication } from "./http-helpers";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const secretKey = process.env.SUPABASE_SECRET_KEY ?? "";
const credentialsPresent = Boolean(url && publishableKey && secretKey);
type TableName = keyof Database["public"]["Tables"];
type TestUser = { id: string; token: string; refreshToken: string; client: SupabaseClient<Database> };
type Fixture = { table: TableName; id: string; body: Record<string, unknown>; patch: Record<string, unknown> };

function fixture<T extends TableName>(table: T, body: TablesInsert<T> & { id: string }, patch: TablesUpdate<T>): Fixture {
  return { table, id: body.id, body, patch };
}

// Real remote tests, synthetic users/data only. Missing credentials skip in CI, not locally.
describe.skipIf(!credentialsPresent && Boolean(process.env.CI))("integration: owner and storage isolation", () => {
  let admin: SupabaseClient<Database> | undefined;
  let userA: TestUser;
  let userB: TestUser;
  let yearB: string;
  let fixtures: Fixture[] = [];
  const createdUserIds: string[] = [];
  const objectPaths = new Set<string>();
  const runId = randomUUID();
  const yearA = randomUUID();
  const pathFor = (owner: string, year: string, name: string) => `${owner}/${year}/${runId}/${name}.bin`;

  function client(key: string) {
    return createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  async function createTestUser(): Promise<TestUser> {
    if (!admin) throw new Error("Integration admin is unavailable.");
    const email = `proofready-isolation-${randomUUID()}@example.com`;
    const created = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (created.error || !created.data.user) throw new Error("Synthetic test user creation failed. Check the local secret key.");
    createdUserIds.push(created.data.user.id);
    // generateLink does not send email. Verify the one-time token with an ordinary user client.
    const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (link.error || !link.data.properties.hashed_token) throw new Error("Synthetic magic-link creation failed.");
    const userClient = client(publishableKey);
    const verified = await userClient.auth.verifyOtp({ type: "email", token_hash: link.data.properties.hashed_token });
    if (verified.error || !verified.data.session) throw new Error("Synthetic user sign-in failed.");
    return { id: created.data.user.id, token: verified.data.session.access_token,
      refreshToken: verified.data.session.refresh_token, client: userClient };
  }

  async function request(table: TableName, method: string, user?: TestUser, body?: Record<string, unknown>, id?: string) {
    const endpoint = new URL(`/rest/v1/${table}`, url);
    endpoint.searchParams.set("select", "*");
    if (id) endpoint.searchParams.set("id", `eq.${id}`);
    const headers: Record<string, string> = {
      apikey: publishableKey, "Content-Type": "application/json", Prefer: "return=representation",
    };
    if (user) headers.Authorization = `Bearer ${user.token}`;
    const response = await fetch(endpoint, { method, headers, body: body ? JSON.stringify(body) : undefined });
    // Never expose request headers, tokens or raw provider errors in assertion output.
    const payload: unknown = await response.json();
    return { ok: response.ok, status: response.status, payload };
  }

  async function ownerRow(item: Fixture) {
    const result = await request(item.table, "GET", userA, undefined, item.id);
    expect(result.ok, `Owner read failed for ${item.table}`).toBe(true);
    expect(Array.isArray(result.payload) ? result.payload.length : -1).toBe(1);
    return (result.payload as Record<string, unknown>[])[0];
  }

  function assertAuthorizationDenied(result: { ok: boolean; payload: unknown }, label: string) {
    const error = result.payload && typeof result.payload === "object" ? result.payload as Record<string, unknown> : {};
    const denied = error.code === "42501" || (typeof error.message === "string" && /row.level security/i.test(error.message));
    expect(result.ok, label).toBe(false);
    expect(denied, `${label}: expected an authorization failure, not an unrelated constraint`).toBe(true);
  }

  function freshForeignBody(item: Fixture) {
    const body: Record<string, unknown> = { ...item.body, id: randomUUID() };
    if (item.table === "documents") body.storage_path = pathFor(userA.id, yearA, randomUUID());
    if (item.table === "rule_runs") { body.idempotency_key = randomUUID(); body.confirmed_field_refs = []; }
    if (item.table === "findings") { body.subject_key = randomUUID(); body.evidence_refs = []; }
    if (item.table === "reconciliations") { body.document_ids = []; body.confirmed_field_ids = []; }
    if (item.table === "reminders") body.delivery_key = randomUUID();
    if (item.table === "extracted_fields") body.logical_field_id = randomUUID();
    return body;
  }

  beforeAll(async () => {
    if (!credentialsPresent) throw new Error("Set the three Supabase credentials in apps/web/.env.local to run integration tests.");
    admin = client(secretKey);
    userA = await createTestUser();
    userB = await createTestUser();
    const onboardB = await userB.client.rpc("complete_onboarding", { selected_regime: "new", selected_year: "2026-27" });
    if (onboardB.error || !onboardB.data) throw new Error("Synthetic user B onboarding failed.");
    yearB = onboardB.data;

    // A has no profile yet: a foreign INSERT cannot be masked by a duplicate-key error.
    const forgedProfile = await request("profiles", "POST", userB, { id: userA.id });
    assertAuthorizationDenied(forgedProfile, "B must not create A's profile");

    const now = new Date().toISOString();
    const landlordId = randomUUID();
    const declarationId = randomUUID();
    const documentId = randomUUID();
    const fieldId = randomUUID();
    const run = randomUUID();
    const findingId = randomUUID();
    const scope = { user_id: userA.id, tax_year_id: yearA };
    const documentPath = pathFor(userA.id, yearA, "proof");
    objectPaths.add(documentPath);
    fixtures = [
      fixture("profiles", { id: userA.id }, { display_name: "Synthetic changed profile" }),
      fixture("tax_years", { id: yearA, user_id: userA.id, label: "2026-27", starts_on: "2026-04-01",
        ends_on: "2027-03-31", regime: "old", regime_confirmed_at: now, ruleset_version: "synthetic-only" },
      { ruleset_version: "synthetic-changed" }),
      fixture("landlords", { ...scope, id: landlordId, name: "Synthetic landlord", address: {} }, { relationship: "none" }),
      fixture("declarations", { ...scope, id: declarationId, category: "hra", label: "Synthetic declaration",
        declared_amount_paise: 150025, landlord_id: landlordId }, { label: "Synthetic changed declaration" }),
      fixture("documents", { ...scope, id: documentId, kind: "supporting_proof", origin: "uploaded",
        display_name: "Synthetic proof", storage_path: documentPath, mime_type: "application/pdf", size_bytes: 4,
        page_count: 1, content_digest: "synthetic-only", classification_confirmed_at: now, status: "ready",
        file_envelope: { version: 1, algorithm: "AES-256-GCM", nonce: "synthetic-fixture", tag: "synthetic-fixture",
          wrapped_key: "synthetic-fixture-not-a-real-key", wrapping_key_version: "synthetic-only" } },
      { display_name: "Synthetic changed proof" }),
      fixture("extracted_fields", { ...scope, id: fieldId, field_key: "declared_amount", source_kind: "manual",
        source_revision: 1, declaration_id: declarationId, document_id: documentId, value_type: "amount_paise",
        suggested_amount_paise: 150025, confirmed_amount_paise: 150025, review_status: "confirmed",
        confirmed_at: now, confirmed_by: userA.id }, { confidence: "low" }),
      fixture("rule_runs", { ...scope, id: run, ruleset_version: "synthetic-only", ruleset_digest: "synthetic-only",
        engine_version: "synthetic-only", input_revision: 1, regime: "old", idempotency_key: run,
        confirmed_field_refs: [{ field_id: fieldId, revision: 1 }] }, { engine_version: "synthetic-changed" }),
      fixture("findings", { ...scope, id: findingId, rule_run_id: run, rule_id: "synthetic.isolation",
        subject_key: "synthetic", outcome: "needs_review", severity: "info", message: "Synthetic finding",
        fix: "Synthetic test only, not tax advice", source_url: "https://www.incometaxindia.gov.in/",
        source_reference: "Isolation fixture, not a tax rule", evidence_refs: [{ field_id: fieldId, revision: 1 }] },
      { message: "Synthetic changed finding" }),
      fixture("reconciliations", { ...scope, id: randomUUID(), matcher_version: "synthetic-only", input_revision: 1,
        document_ids: [documentId], confirmed_field_ids: [fieldId], period_start: "2026-04-01", period_end: "2027-03-31",
        metric: "tds_deducted", certificate_amount_paise: 150025, status: "missing_source" },
      { user_explanation: "Synthetic explanation" }),
      fixture("reminders", { ...scope, id: randomUUID(), channel: "ics", title: "Review tax documents",
        scheduled_at: now, delivery_key: randomUUID() }, { status: "cancelled" }),
      fixture("audit_log", { ...scope, id: randomUUID(), actor_type: "user", actor_user_id: userA.id,
        event_type: "onboarding_completed", entity_type: "profile", entity_id: userA.id }, { metadata: { count: 1 } }),
    ];
    for (const item of fixtures) {
      if (item.table === "tax_years") {
        // A's profile exists, but its one supported tax year does not. This
        // cannot fail merely because (user_id, label) already exists.
        assertAuthorizationDenied(await request("tax_years", "POST", userB, freshForeignBody(item)), "B cannot insert A's year");
      }
      if (item.table === "documents") {
        const inserted = await admin.from("documents").insert(item.body as TablesInsert<"documents">);
        if (inserted.error) throw new Error("Server-owned document fixture insertion failed.");
        continue;
      }
      const result = await request(item.table, "POST", userA, item.body);
      if (!result.ok) throw new Error(`Synthetic fixture insertion failed for ${item.table} (HTTP ${result.status}).`);
    }
    const uploaded = await admin.storage.from("documents").upload(documentPath,
      new Uint8Array([10, 20, 30, 40]), { contentType: "application/octet-stream" });
    if (uploaded.error) throw new Error("Synthetic storage fixture upload failed.");
  });

  afterAll(async () => {
    if (!admin) return;
    let failures = 0;
    try {
      if (objectPaths.size) {
        const removed = await admin.storage.from("documents").remove([...objectPaths]);
        if (removed.error) failures++;
      }
    } finally {
      // Always attempt every deletion, even if setup or a preceding cleanup operation failed.
      for (const id of createdUserIds.reverse()) {
        const removed = await admin.auth.admin.deleteUser(id);
        if (removed.error) failures++;
      }
    }
    if (failures) throw new Error(`Synthetic integration cleanup had ${failures} failures; rerun cleanup before using real data.`);
  });

  const tables: TableName[] = ["profiles", "tax_years", "landlords", "declarations", "documents", "extracted_fields",
    "rule_runs", "findings", "reconciliations", "reminders", "audit_log"];

  it.each(tables)("denies B and anonymous CRUD on A's %s rows", async (table) => {
    const item = fixtures.find((candidate) => candidate.table === table);
    if (!item) throw new Error("Missing table fixture.");
    const original = await ownerRow(item);
    for (const method of ["GET", "PATCH", "DELETE"]) {
      const result = await request(table, method, userB, method === "PATCH" ? item.patch : undefined, item.id);
      if (table === "documents" && method !== "GET") assertAuthorizationDenied(result, `B ${method} documents`);
      else {
        expect(result.ok, `B ${method} unexpectedly failed outside RLS for ${table}`).toBe(true);
        expect(result.payload).toEqual([]);
      }
      const anonymous = await request(table, method, undefined, method === "PATCH" ? item.patch : undefined, item.id);
      assertAuthorizationDenied(anonymous, `Anonymous ${method} ${table}`);
    }
    if (table !== "profiles" && table !== "tax_years") {
      const forged = await request(table, "POST", userB, freshForeignBody(item));
      assertAuthorizationDenied(forged, `B cannot insert A-owned ${table}`);
    }
    const anonymousInsert = await request(table, "POST", undefined, freshForeignBody(item));
    assertAuthorizationDenied(anonymousInsert, `Anonymous INSERT ${table}`);
    expect(await ownerRow(item)).toEqual(original);
  });

  it("rejects foreign workspaces, parent IDs and reference-list elements", async () => {
    const declaration = fixtures.find((item) => item.table === "declarations");
    const document = fixtures.find((item) => item.table === "documents");
    const run = fixtures.find((item) => item.table === "rule_runs");
    if (!declaration || !document || !run) throw new Error("Missing relationship fixtures.");
    const forgedParent = await request("declarations", "POST", userB,
      { ...declaration.body, id: randomUUID(), user_id: userB.id, tax_year_id: yearA, landlord_id: null });
    expect(forgedParent.ok).toBe(false);
    const forgedLandlord = await request("declarations", "POST", userB,
      { ...declaration.body, id: randomUUID(), user_id: userB.id, tax_year_id: yearB });
    expect(forgedLandlord.ok).toBe(false);
    const forgedArray = await request("declarations", "POST", userB,
      { ...declaration.body, id: randomUUID(), user_id: userB.id, tax_year_id: yearB, landlord_id: null,
        evidence_document_ids: [document.id] });
    expect(forgedArray.ok).toBe(false);
    const forgedJson = await request("rule_runs", "POST", userB,
      { ...run.body, id: randomUUID(), user_id: userB.id, tax_year_id: yearB, idempotency_key: randomUUID() });
    expect(forgedJson.ok).toBe(false);
    const changedOwner = await request("declarations", "PATCH", userA, { user_id: userB.id }, declaration.id);
    expect(changedOwner.ok).toBe(false);
  });

  it("stores whole paise and rejects negative/fractional amounts or unconfirmed confirmed values", async () => {
    const declaration = fixtures.find((item) => item.table === "declarations");
    if (!declaration) throw new Error("Missing monetary fixture.");
    expect((await ownerRow(declaration))?.declared_amount_paise).toBe(150025);
    for (const amount of [-1, "150025.5"]) {
      expect((await request("declarations", "POST", userA,
        { ...declaration.body, id: randomUUID(), declared_amount_paise: amount })).ok).toBe(false);
    }
    expect((await request("extracted_fields", "POST", userA, { id: randomUUID(), user_id: userA.id,
      tax_year_id: yearA, field_key: "declared_amount", source_kind: "manual", source_revision: 1,
      value_type: "amount_paise", review_status: "pending", confirmed_amount_paise: 150025 })).ok).toBe(false);
  });

  it("makes onboarding atomic, owner-bound and retry-safe", async () => {
    for (const regime of ["old", "new"]) {
      const result = await userB.client.rpc("complete_onboarding", { selected_regime: regime });
      expect(Boolean(result.error)).toBe(false);
      expect(result.data).toBe(yearB);
    }
    const invalid = await userB.client.rpc("complete_onboarding", { selected_regime: "invalid" });
    expect(Boolean(invalid.error)).toBe(true);
    const anonymous = client(publishableKey);
    const denied = await anonymous.rpc("complete_onboarding", { selected_regime: "old" });
    expect(Boolean(denied.error)).toBe(true);
  });

  it("rejects malformed encrypted identifier envelopes, including JSON null members", async () => {
    const malformed = { version: 1, algorithm: null, ciphertext: null, nonce: null, tag: null, key_version: null, last4: null };
    const inserted = await request("extracted_fields", "POST", userA, { id: randomUUID(), user_id: userA.id,
      tax_year_id: yearA, field_key: "landlord_pan", source_kind: "manual", source_revision: 1,
      value_type: "pan", review_status: "pending", suggested_value: malformed });
    expect(inserted.ok).toBe(false);
  });

  it("denies direct storage access even to authenticated owners", async () => {
    const path = pathFor(userA.id, yearA, "proof");
    for (const direct of [userA.client, userB.client, client(publishableKey)]) {
      const bucket = direct.storage.from("documents");
      expect(Boolean((await bucket.download(path)).error)).toBe(true);
      expect((await bucket.list(`${userA.id}/${yearA}/${runId}`)).data ?? []).toEqual([]);
      expect(Boolean((await bucket.createSignedUrl(path, 60)).error)).toBe(true);
      expect(Boolean((await bucket.createSignedUploadUrl(pathFor(userA.id, yearA, randomUUID()))).error)).toBe(true);
      const directPath = pathFor(userA.id, yearA, randomUUID()); objectPaths.add(directPath);
      expect(Boolean((await bucket.upload(directPath, new Uint8Array([99]), { contentType: "application/octet-stream" })).error)).toBe(true);
      expect(Boolean((await bucket.update(path, new Uint8Array([99]), { contentType: "application/octet-stream" })).error)).toBe(true);
      expect((await bucket.remove([path])).data ?? []).toEqual([]);
      expect(Boolean((await bucket.move(path, directPath)).error)).toBe(true);
    }
    const foreignRead = await userB.client.storage.from("documents").download(path);
    expect(Boolean(foreignRead.error)).toBe(true);
    const foreignList = await userB.client.storage.from("documents").list(`${userA.id}/${yearA}/${runId}`);
    expect(foreignList.data ?? []).toEqual([]);
    const foreignSign = await userB.client.storage.from("documents").createSignedUrl(path, 60);
    expect(Boolean(foreignSign.error)).toBe(true);
    const foreignUpdate = await userB.client.storage.from("documents").update(path, new Uint8Array([99]),
      { contentType: "application/octet-stream" });
    expect(Boolean(foreignUpdate.error)).toBe(true);
    const forgedPath = pathFor(userA.id, yearA, "foreign-write");
    objectPaths.add(forgedPath);
    const foreignInsert = await userB.client.storage.from("documents").upload(forgedPath,
      new Uint8Array([99]), { contentType: "application/octet-stream" });
    expect(Boolean(foreignInsert.error)).toBe(true);
    const movePath = pathFor(userB.id, yearB, "foreign-move");
    objectPaths.add(movePath);
    const foreignMove = await userB.client.storage.from("documents").move(path, movePath);
    expect(Boolean(foreignMove.error)).toBe(true);
    const foreignDelete = await userB.client.storage.from("documents").remove([path]);
    expect(foreignDelete.data ?? []).toEqual([]);
    const anon = client(publishableKey);
    expect(Boolean((await anon.storage.from("documents").download(path)).error)).toBe(true);
    const anonWrite = pathFor(userA.id, yearA, "anonymous-write");
    objectPaths.add(anonWrite);
    expect(Boolean((await anon.storage.from("documents").upload(anonWrite, new Uint8Array([99]),
      { contentType: "application/octet-stream" })).error)).toBe(true);
    const publicResponse = await fetch(userA.client.storage.from("documents").getPublicUrl(path).data.publicUrl);
    expect(publicResponse.ok).toBe(false);
    const unchanged = await admin!.storage.from("documents").download(path);
    expect(unchanged.data ? [...new Uint8Array(await unchanged.data.arrayBuffer())] : []).toEqual([10, 20, 30, 40]);
  });

  it("serves protected pages and runs onboarding/sign-out through real HTTP Server Actions", async () => {
    const app = await startApplication();
    try {
      const loggedOut = await fetch(`${app.origin}/app/start`, { redirect: "manual" });
      expect(new URL(loggedOut.headers.get("location") ?? "/", app.origin).pathname).toBe("/login");
      expect(loggedOut.headers.get("cache-control")).toContain("no-store");
      const invalidLink = await fetch(`${app.origin}/auth/callback?next=https://attacker.example`, { redirect: "manual" });
      expect(invalidLink.headers.get("location")).toBe(`${app.origin}/login?error=invalid-link`);

      // Reset only this synthetic user's workspace, to exercise a first login.
      expect((await request("profiles", "DELETE", userB, undefined, userB.id)).ok).toBe(true);
      const jar = new CookieJar();
      const ssr = createServerClient<Database>(url, publishableKey, { cookies: {
        getAll: () => jar.getAll(), setAll: (values) => { for (const { name, value } of values) jar.set(name, value); },
      } });
      const session = await ssr.auth.setSession({ access_token: userB.token, refresh_token: userB.refreshToken });
      if (session.error) throw new Error("Synthetic HTTP session setup failed.");
      const browser = async (path: string, body?: FormData) => {
        const response = await fetch(`${app.origin}${path}`, {
          method: body ? "POST" : "GET", body, redirect: "manual",
          headers: { Cookie: jar.header(), ...(body ? { Origin: app.origin } : {}) },
        });
        jar.absorb(response);
        return response;
      };
      const first = await browser("/app");
      expect(new URL(first.headers.get("location") ?? "/", app.origin).pathname).toBe("/app/start");
      const start = await browser("/app/start");
      expect(start.status).toBe(200);
      const declaration = nativeForm(await start.text(), 'name="taxYear"');
      declaration.set("taxYear", "2026-27"); declaration.set("regime", "new");
      declaration.set("user_id", userA.id); // This untrusted field must be ignored.
      const saved = await browser("/app/start", declaration);
      expect(saved.status).toBe(303);
      expect(new URL(saved.headers.get("location") ?? "/", app.origin).pathname).toBe("/app");
      const workspace = await browser("/app");
      expect(workspace.status).toBe(200);
      const html = await workspace.text();
      expect(html.includes("What still applies")).toBe(true);
      expect(html.includes("Employer NPS contributions")).toBe(true);
      const persisted = await userB.client.from("tax_years").select("user_id,regime").eq("user_id", userB.id).single();
      expect(Boolean(persisted.error)).toBe(false);
      expect(persisted.data?.regime).toBe("new");
      const signedOut = await browser("/app", nativeForm(html, "Sign out"));
      expect(signedOut.status).toBe(303);
      expect(new URL(signedOut.headers.get("location") ?? "/", app.origin).pathname).toBe("/login");
      const afterSignOut = await browser("/app");
      expect(new URL(afterSignOut.headers.get("location") ?? "/", app.origin).pathname).toBe("/login");
    } finally { await app.stop(); }
  }, 60_000);

  it("keeps document verification server-owned while allowing other owner CRUD", async () => {
    for (const item of fixtures) {
      if (item.table === "documents") {
        assertAuthorizationDenied(await request("documents", "PATCH", userA, { status: "uploaded", uploaded_at: new Date().toISOString() }, item.id), "Owner cannot self-verify a document");
        assertAuthorizationDenied(await request("documents", "DELETE", userA, undefined, item.id), "Owner cannot bypass server document deletion");
        continue;
      }
      // Declaration edits now invalidate dependent facts. A reconciliation must
      // drop its stale fact references before it can be edited/recomputed.
      const patch = item.table === "reconciliations" ? { ...item.patch, confirmed_field_ids: [] } : item.patch;
      const updated = await request(item.table, "PATCH", userA, patch, item.id);
      expect(updated.ok, `Owner update failed for ${item.table}`).toBe(true);
      expect(Array.isArray(updated.payload) ? updated.payload.length : -1).toBe(1);
    }
    for (const item of [...fixtures].reverse()) {
      if (item.table === "documents") {
        const removed = await admin!.from("documents").delete().eq("id", item.id).eq("user_id", userA.id);
        expect(Boolean(removed.error)).toBe(false);
        continue;
      }
      const removed = await request(item.table, "DELETE", userA, undefined, item.id);
      expect(removed.ok, `Owner delete failed for ${item.table}`).toBe(true);
      expect(Array.isArray(removed.payload) ? removed.payload.length : -1).toBe(1);
    }
  });
});
