import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const tablesSql = readFileSync(new URL("../../../../supabase/migrations/20261222090000_application_tables.sql", import.meta.url), "utf8");
const policiesSql = readFileSync(new URL("../../../../supabase/migrations/20261222090100_owner_policies_and_onboarding.sql", import.meta.url), "utf8");
const guardsSql = readFileSync(new URL("../../../../supabase/migrations/20261222090200_anonymous_and_value_guards.sql", import.meta.url), "utf8");
const storageSql = readFileSync(new URL("../../../../supabase/migrations/20261222090300_server_storage_boundary.sql", import.meta.url), "utf8");
const rateSql = readFileSync(new URL("../../../../supabase/migrations/20261222090400_magic_link_rate_limits.sql", import.meta.url), "utf8");
const tables = ["profiles", "tax_years", "landlords", "declarations", "documents", "extracted_fields",
  "rule_runs", "findings", "reconciliations", "reminders", "audit_log"];

// Offline CI guardrails, not a substitute for the live two-user isolation suite.
describe("migration security contracts", () => {
  it("creates exactly the eleven planned tables with explicit RLS", () => {
    const created = [...tablesSql.matchAll(/create table public\.(\w+)/g)].map((match) => match[1]);
    expect([...created].sort()).toEqual([...tables].sort());
    for (const table of tables) {
      expect(tablesSql).toContain(`alter table public.${table} enable row level security;`);
    }
  });

  it("binds every workspace-scoped table to the same owner and tax year", () => {
    for (const match of tablesSql.matchAll(/create table public\.(\w+) \(([\s\S]*?)\n\);/g)) {
      if (match[1] === "profiles" || match[1] === "tax_years") continue;
      expect(match[2]).toContain("foreign key (tax_year_id, user_id) references public.tax_years(id, user_id)");
    }
  });

  it("grants no privileges to anonymous/public roles and scopes storage to the owner", () => {
    const grants = policiesSql.split(";").filter((statement) => /^\s*grant\s/im.test(statement));
    for (const grant of grants) {
      expect(grant).not.toMatch(/\bto\s+(anon|public|service_role)\b/i);
    }
    expect(policiesSql).toContain("for all to authenticated");
    expect(policiesSql).toContain("with check ((select auth.uid()) = user_id");
    expect(policiesSql).toContain("(storage.foldername(name))[1] = (select auth.uid())::text");
    expect(policiesSql).toContain("'documents', 'documents', false");
  });

  it("uses whole-paise bigint columns and no identifier/password collection columns", () => {
    const columns = [...tablesSql.matchAll(/^\s+(\w+_paise)\s+(\w+)/gm)];
    expect(columns.length).toBeGreaterThan(10);
    for (const column of columns) expect(column[2]).toBe("bigint");
    expect(tablesSql).not.toMatch(/^\s+\w*(aadhaar|password)\w*\s+\w+/im);
  });

  it("denies guest identities and fails closed on nullable JSON validation", () => {
    expect(guardsSql).toContain("as restrictive for all to authenticated");
    expect(guardsSql).toContain("auth.jwt())->>'is_anonymous'");
    expect(guardsSql).toContain("coalesce(proofready_private.valid_field_value(value_type, suggested_value), false)");
    expect(guardsSql).toContain("coalesce(proofready_private.valid_field_value(value_type, confirmed_value), false)");
  });
  it("removes the Storage allow policy, fences the bucket and protects upload status", () => {
    expect(storageSql).toContain("drop policy if exists documents_owner_folder on storage.objects");
    expect(storageSql).toContain("as restrictive");
    expect(storageSql).toContain("using (bucket_id <> 'documents') with check (bucket_id <> 'documents')");
    expect(storageSql).toContain("revoke insert, update, delete on public.documents from public, anon, authenticated");
  });
  it("locks both sliding-window budgets atomically in an RLS-protected private table", () => {
    expect(rateSql).toContain("alter table proofready_private.magic_link_requests enable row level security");
    expect(rateSql).toContain("from public, anon, authenticated");
    expect(rateSql).toContain("pg_advisory_xact_lock(least(email_lock, ip_lock))");
    expect(rateSql).toContain("interval '15 minutes') >= 3");
    expect(rateSql).toContain("interval '1 hour') >= 10");
    expect(rateSql).toContain("to service_role");
    expect(rateSql).not.toContain("security definer");
  });
});
