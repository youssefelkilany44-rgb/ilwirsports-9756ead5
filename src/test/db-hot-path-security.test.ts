import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readMyHonoursTotal } from "@/lib/xp-total";

const ROOT = process.cwd();
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

describe("db hot-path security (23 Dec audit)", () => {
  it("server-side honours aggregate uses the RPC instead of loading xp_events rows", async () => {
    const rpc = vi.fn(async () => ({ data: 45, error: null }));
    await expect(readMyHonoursTotal({ rpc })).resolves.toBe(45);
    expect(rpc).toHaveBeenCalledWith("get_my_honours_total");
  });

  it("get_my_honours_total migration is invoker-scoped and authenticated-only", () => {
    const sql = read("supabase/migrations/20261223200000_get_my_honours_total.sql");
    expect(sql).toContain("SECURITY INVOKER");
    expect(sql).toContain("auth.uid()");
    expect(sql).toContain("flex_honours");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.get_my_honours_total() FROM PUBLIC");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.get_my_honours_total() TO authenticated");
  });

  it("profile read paths no longer scan xp_events with a 50k row limit", () => {
    const src = read("src/lib/profile.functions.ts");
    expect(src).not.toContain(".limit(50000)");
    expect(src).toContain("readMyTotalXp");
    expect(src).toContain("readMyHonoursTotal");
  });

  it("account-kind scope caches the classification read instead of scanning per request", () => {
    const src = read("src/lib/account-kind-scope.server.ts");
    expect(src).toContain("REAL_IDS_TTL_MS");
    expect(src).toContain("cachedRealIds");
    expect(src).toContain("inflightRealIds");
    expect(src).toContain("export async function realAccountUserIds(): Promise<Set<string> | null>");
  });

  it("auth-failure audit endpoint drops caller free text and is rate-limited", () => {
    const src = read("src/lib/admin-articles.functions.ts");
    const start = src.indexOf("export const logCreateFirstArticleAuthFailure");
    const end = src.indexOf("export const createFirstArticle");
    expect(start).toBeGreaterThan(-1);
    const block = src.slice(start, end);
    expect(block).toContain("allowAuthFailureAudit");
    expect(block).toContain("AUTH_FAILURE_AUDIT_LIMIT");
    const handler = block.slice(block.indexOf(".handler("));
    expect(handler).not.toContain("errorMessage");
    expect(handler).not.toContain("requestedFrom");
    expect(handler).toContain("trace_id: data.clientAttemptId");
  });

  it("seed-smoke endpoint requires a secret before touching the service-role client", () => {
    const src = read("src/routes/api/public/seed-smoke.ts");
    const guard = src.indexOf("seedSmokeAuthorized(request)");
    const adminImport = src.indexOf('import("@/integrations/supabase/client.server")');
    expect(guard).toBeGreaterThan(-1);
    expect(adminImport).toBeGreaterThan(guard);
    expect(src).toContain("SEED_SMOKE_SECRET");
    expect(src).toContain("timingSafeEqual");
  });
});
