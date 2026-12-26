import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { chromium, type Browser } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database, Tables } from "../../lib/database.types";
import { reportWorkspace, runReport, savedReport, saveReportFact, confirmDeclaration, markNotClaimed } from "../../lib/report/service";
import { prepareDocumentUpload } from "../../lib/documents/service";
import { startApplication } from "./http-helpers";
const mocks = vi.hoisted(() => ({ session: vi.fn(), workspace: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireSession: mocks.session, getWorkspace: mocks.workspace }));
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""; const pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ""; const key = process.env.SUPABASE_SECRET_KEY ?? "";
const configured = Boolean(url && pub && key && process.env.PAN_ENCRYPTION_KEY);
type Owner = { id: string; client: SupabaseClient<Database>; year: Tables<"tax_years"> };
describe.skipIf(!configured && Boolean(process.env.CI))("integration: gap report and shared synthetic demo isolation", () => {
  let admin: SupabaseClient<Database> | undefined; let a: Owner; let b: Owner; let demo: Owner; let declarationId = ""; let declarationRevision = 1; let runId = ""; const users: string[] = [];
  const client = (secret: string) => createClient<Database>(url, secret, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  async function owner(): Promise<Owner> {
    const email = `proofready-report-${randomUUID()}@example.com`; const created = await admin!.auth.admin.createUser({ email, email_confirm: true }); if (created.error || !created.data.user) throw new Error("Synthetic user failed.");
    users.push(created.data.user.id); const link = await admin!.auth.admin.generateLink({ type: "magiclink", email }); if (link.error) throw new Error("Synthetic link failed.");
    const ordinary = client(pub); if ((await ordinary.auth.verifyOtp({ type: "email", token_hash: link.data.properties.hashed_token })).error) throw new Error("Synthetic sign-in failed.");
    const onboard = await ordinary.rpc("complete_onboarding", { selected_regime: "old" }); if (onboard.error) throw new Error("Synthetic onboarding failed.");
    const year = await ordinary.from("tax_years").select("*").eq("id", onboard.data!).single(); if (year.error) throw new Error("Synthetic year failed.");
    return { id: created.data.user.id, client: ordinary, year: year.data };
  }
  async function as(owner: Owner, isDemo = false) { const year = await owner.client.from("tax_years").select("*").eq("id", owner.year.id).single(); if (year.error) throw new Error("Synthetic current year unavailable."); mocks.session.mockResolvedValue({ userId: owner.id, supabase: owner.client, isDemo }); mocks.workspace.mockResolvedValue(year.data); }
  beforeAll(async () => {
    if (!configured) throw new Error("Configure local integration credentials."); admin = client(key); a = await owner(); b = await owner();
    const email = process.env.DEMO_USER_EMAIL; const password = process.env.DEMO_USER_PASSWORD; if (!email || !password) throw new Error("Run pnpm seed:demo before the local integration suite.");
    const ordinary = client(pub); const login = await ordinary.auth.signInWithPassword({ email, password }); if (login.error || !login.data.user || login.data.user.app_metadata.proofready_demo !== true) throw new Error("Seeded synthetic demo unavailable.");
    const year = await ordinary.from("tax_years").select("*").eq("label", "2026-27").single(); if (year.error) throw new Error("Seeded demo year unavailable."); demo = { id: login.data.user.id, client: ordinary, year: year.data };
    const inserted = await a.client.from("declarations").insert({ user_id: a.id, tax_year_id: a.year.id, category: "section_123", label: "SAMPLE report isolation", declared_amount_paise: 18000000, status: "confirmed", confirmed_at: new Date().toISOString() }).select("id,revision").single(); if (inserted.error) throw new Error("Synthetic declaration failed."); declarationId = inserted.data.id; declarationRevision = inserted.data.revision;
  });
  afterAll(async () => { for (const id of users) { if ((await admin?.auth.admin.deleteUser(id))?.error) throw new Error("Synthetic report-user cleanup failed."); } await demo?.client.auth.signOut({ scope: "local" }); });
  it("persists an owned run and its official findings atomically", async () => {
    await as(a); expect((await runReport()).ok).toBe(true); const { snapshot } = await reportWorkspace(); const saved = await savedReport(snapshot); expect(saved.stale).toBe(false); expect(Boolean(saved.report)).toBe(true);
    if (!saved.report) throw new Error("Synthetic report missing."); runId = saved.report.run.id; expect(saved.report.run.user_id).toBe(a.id); expect(saved.report.cards).toHaveLength(6); expect(saved.report.findings.length).toBeGreaterThan(0); expect(saved.report.findings.every((row) => row.source_url.startsWith("https://www.incometaxindia.gov.in/"))).toBe(true);
  });
  it("denies B and demo access to A's runs/findings and new RPCs", async () => {
    for (const actor of [b, demo]) {
      expect((await actor.client.from("rule_runs").select("id").eq("id", runId)).data).toEqual([]);
      expect((await actor.client.from("findings").select("id").eq("rule_run_id", runId)).data).toEqual([]);
      expect((await actor.client.from("rule_runs").update({ status: "failed" }).eq("id", runId).select("id")).data).toEqual([]);
      expect((await actor.client.from("rule_runs").delete().eq("id", runId).select("id")).data).toEqual([]);
      const denied = await actor.client.rpc("save_gap_report", { p_year: a.year.id, p_revision: 1, p_version: "synthetic", p_digest: "0".repeat(64), p_refs: [], p_cards: [], p_findings: [] }); expect(denied.error?.code).toBe("42501");
      const fact = await actor.client.rpc("confirm_report_fact", { p_declaration: declarationId, p_revision: declarationRevision, p_key: "eligible", p_type: "boolean", p_value: true, p_amount: null }); expect(fact.error?.code).toBe("42501");
    }
    const forged = await demo.client.from("rule_runs").insert({ user_id: a.id, tax_year_id: a.year.id, input_revision: 987654, regime: "old", ruleset_version: "synthetic", ruleset_digest: "0".repeat(64), engine_version: "synthetic", idempotency_key: randomUUID() }); expect(forged.error?.code).toBe("42501");
  });
  it("appends confirmed facts and immediately invalidates the prior report", async () => {
    await as(a); expect((await saveReportFact({ id: declarationId, revision: declarationRevision, key: "eligible", value: "yes" })).ok).toBe(true);
    const old = await a.client.from("rule_runs").select("status").eq("id", runId).single(); expect(old.data?.status).toBe("stale");
    expect((await saveReportFact({ id: declarationId, revision: declarationRevision, key: "eligible", value: "no" })).ok).toBe(true);
    const history = await a.client.from("extracted_fields").select("revision,superseded_at,confirmed_value").eq("declaration_id", declarationId).eq("field_key", "report.eligible").order("revision"); expect(history.data).toHaveLength(2); expect(Boolean(history.data?.[0]?.superseded_at)).toBe(true); expect(history.data?.[1]?.confirmed_value).toBe(false);
    const { snapshot } = await reportWorkspace(); expect(await savedReport(snapshot)).toEqual({ stale: true, report: null });
    const stale = await a.client.rpc("save_gap_report", { p_year: a.year.id, p_revision: 1, p_version: "synthetic", p_digest: "0".repeat(64), p_refs: [], p_cards: [], p_findings: [] }); expect(stale.error?.code).toBe("23514");
    expect((await runReport()).ok).toBe(true); const fresh = (await savedReport((await reportWorkspace()).snapshot)).report; if (!fresh) throw new Error("Synthetic current report missing.");
    const active = await a.client.from("extracted_fields").select("id").eq("declaration_id", declarationId).is("superseded_at", null).single(); if (active.error) throw new Error("Synthetic current field missing.");
    expect((await a.client.from("extracted_fields").delete().eq("id", active.data.id)).error).toBeNull();
    expect((await a.client.from("rule_runs").select("status").eq("id", fresh.run.id).single()).data?.status).toBe("stale");
  });
  it("requires declaration reconfirmation after landlord changes", async () => {
    const landlord = await a.client.from("landlords").insert({ user_id: a.id, tax_year_id: a.year.id, name: "SAMPLE landlord", address: {}, relationship: "none" }).select("id").single(); if (landlord.error) throw new Error("Synthetic landlord failed.");
    const row = await a.client.from("declarations").insert({ user_id: a.id, tax_year_id: a.year.id, category: "hra", label: "SAMPLE", status: "confirmed", confirmed_at: new Date().toISOString(), landlord_id: landlord.data.id }).select("id").single(); if (row.error) throw new Error("Synthetic linked claim failed.");
    expect((await a.client.from("landlords").update({ relationship: "parent" }).eq("id", landlord.data.id)).error).toBeNull();
    expect((await a.client.from("declarations").select("status").eq("id", row.data.id).single()).data?.status).toBe("draft");
  });
  it("rejects forged evidence associations and demo uploads before privileged access", async () => {
    await as(b); expect((await confirmDeclaration({ id: declarationId, revision: declarationRevision, documents: [], acknowledge: true })).ok).toBe(false);
    await as(demo, true); expect((await prepareDocumentUpload({})).ok).toBe(false);
    const direct = await demo.client.storage.from("documents").upload(`${demo.id}/${demo.year.id}/${randomUUID()}.pdf`, new Uint8Array([1])); expect(Boolean(direct.error)).toBe(true);
    const anon = client(pub); expect((await anon.rpc("save_gap_report", { p_year: a.year.id, p_revision: 1, p_version: "synthetic", p_digest: "0".repeat(64), p_refs: [], p_cards: [], p_findings: [] })).error?.code).toBe("42501");
  });
  it("new-regime report contains only NPS without old-regime findings", async () => {
    await a.client.rpc("complete_onboarding", { selected_regime: "new" }); await as(a); expect((await runReport()).ok).toBe(true); const { snapshot } = await reportWorkspace(); const saved = await savedReport(snapshot); expect(saved.report?.cards.map((row) => row.area)).toEqual(["employer-nps"]); expect(saved.report?.findings.some((row) => row.rule_id.startsWith("sec123.") || row.rule_id.startsWith("hra."))).toBe(false);
  });
  it("classifies only owned evidence through the server and records explicit non-claims", async () => {
    const id = randomUUID(); const now = new Date().toISOString();
    const inserted = await admin!.from("documents").insert({ id, user_id: a.id, tax_year_id: a.year.id, kind: "section_123_proof", origin: "uploaded", display_name: "SAMPLE metadata association", storage_path: `${a.id}/${a.year.id}/${id}.pdf`, mime_type: "application/pdf", size_bytes: 1, content_digest: randomUUID(), file_envelope: {}, status: "uploaded", uploaded_at: now });
    expect(inserted.error).toBeNull();
    // Return A to old regime for its investment claim, then positively exercise
    // server-only document metadata writes (ordinary JWT writes remain revoked).
    await a.client.rpc("complete_onboarding", { selected_regime: "old" }); await as(a);
    const claim = await a.client.from("declarations").select("revision").eq("id", declarationId).single(); if (claim.error) throw new Error("Synthetic declaration unavailable.");
    expect((await confirmDeclaration({ id: declarationId, revision: claim.data.revision, documents: [id], acknowledge: true })).ok).toBe(true);
    expect(Boolean((await a.client.from("documents").select("classification_confirmed_at").eq("id", id).single()).data?.classification_confirmed_at)).toBe(true);
    await as(b); const own = await b.client.from("declarations").insert({ user_id: b.id, tax_year_id: b.year.id, category: "section_123", label: "SAMPLE B draft", declared_amount_paise: 0 }).select("id,revision").single(); if (own.error) throw new Error("Synthetic B claim unavailable.");
    expect((await confirmDeclaration({ id: own.data.id, revision: own.data.revision, documents: [id], acknowledge: true })).ok).toBe(false);
    expect((await markNotClaimed({ category: "lta", acknowledge: true })).ok).toBe(true);
    expect((await b.client.from("declarations").select("status,declared_amount_paise").eq("category", "lta").single()).data).toEqual({ status: "not_applicable", declared_amount_paise: 0 });
  });
  it("opens the no-email demo, renders real findings and keeps secrets out of HTML", async () => {
    const app = await startApplication(); let browser: Browser | undefined;
    try {
      browser = await chromium.launch({ ...(process.platform === "win32" ? { channel: "msedge" } : {}), headless: true }); const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.goto(app.origin); expect(await page.getByRole("button", { name: "Try the demo" }).isVisible()).toBe(true);
      await page.getByRole("button", { name: "Try the demo" }).click(); await page.waitForURL("**/app/report");
      expect(await page.getByText("Demo account – data resets.", { exact: false }).isVisible()).toBe(true); await page.getByRole("button", { name: "Run checks and save report" }).click(); await page.waitForURL("**/app/report?result=saved");
      expect(await page.getByRole("heading", { name: /blockers, .*warnings/ }).isVisible()).toBe(true);
      expect(await page.getByText("₹3,60,000.00", { exact: true }).count()).toBeGreaterThan(0); expect(await page.getByText("₹2,88,000.00", { exact: true }).count()).toBeGreaterThan(0);
      expect(await page.getByText("sec123.cap", { exact: false }).count()).toBeGreaterThan(0); expect(await page.getByText("sec126.payment-mode", { exact: false }).count()).toBeGreaterThan(0);
      const html = await page.content(); for (const name of ["DEMO_USER_EMAIL", "DEMO_USER_PASSWORD", "SUPABASE_SECRET_KEY", "PAN_ENCRYPTION_KEY"]) { const value = process.env[name]; expect(Boolean(value && html.includes(value))).toBe(false); }
      expect(html.includes("ABCDE1234F")).toBe(false); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(await page.getByText("ProofReady checks documents against the cited rules. It is not tax advice.", { exact: true }).count()).toBe(1);
    } finally { await browser?.close(); await app.stop(); }
  }, 120000);
});
