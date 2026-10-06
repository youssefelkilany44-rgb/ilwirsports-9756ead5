/**
 * Spec 017 — Phase D v2 launch blockers. Each block names the Phase D defect.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// Live payment_status enum (pg_enum, verified 2026-10-06).
const PAYMENT_STATUS_ENUM = ["pending", "succeeded", "failed", "refunded", "pending_review"];

describe("D-030 refund finds the captured payment", () => {
  it("filters payments only by real payment_status labels", async () => {
    const { CAPTURED_PAYMENT_STATUSES } = await import("@/lib/refund/refund-order");
    for (const s of CAPTURED_PAYMENT_STATUSES) expect(PAYMENT_STATUS_ENUM).toContain(s);
    const src = strip(read("src/lib/refund/refund-order.ts"));
    expect(src).toContain(".in(\"status\", [...CAPTURED_PAYMENT_STATUSES])");
    expect(src).not.toMatch(/\.in\("status", \["paid"/);
  });
  it("a read error is reported as a read error, not 'no payment'", () => {
    const src = read("src/lib/refund/refund-order.ts");
    expect(src).toContain("ORDER_PAYMENT_READ_FAILED");
  });
});

describe("D-030 HitPay refund posts the PAYMENT id, not the payment-request id", () => {
  const REQ = "a2eab472-0c92-4c66-9041-85e0c1d9bf57";
  const CHARGE = "a2eab474-24d7-4477-9b08-8ef9281a1062";

  it("resolves the charge from the payment request, then refunds it", async () => {
    const { HitpayOnlineRefundAdapter } = await import("@/lib/refund/adapters/hitpay-online");
    const calls: Array<{ url: string; init: any }> = [];
    const fetchFn = vi.fn(async (url: string, init: any) => {
      calls.push({ url, init });
      if (url.endsWith(`/v1/payment-requests/${REQ}`)) {
        return new Response(JSON.stringify({ payments: [{ id: CHARGE, status: "succeeded" }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: "refund-1", status: "succeeded" }), { status: 200 });
    });
    const a = new HitpayOnlineRefundAdapter({ mode: "sandbox", apiKey: "k", fetchFn: fetchFn as any });
    const r = await a.refund({ provider_ref: REQ } as any, 7110, "idem-1");
    expect(calls[0].url).toBe(`https://api.sandbox.hit-pay.com/v1/payment-requests/${REQ}`);
    expect(calls[1].url).toBe("https://api.sandbox.hit-pay.com/v1/refund");
    expect(JSON.parse(calls[1].init.body)).toEqual({ payment_id: CHARGE, amount: "71.10" });
    expect(r.providerRef).toBe("refund-1");
  });

  it("refuses when the request has no single succeeded payment", async () => {
    const { HitpayOnlineRefundAdapter } = await import("@/lib/refund/adapters/hitpay-online");
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ payments: [{ id: "x", status: "failed" }] }), { status: 200 }),
    );
    const a = new HitpayOnlineRefundAdapter({ mode: "sandbox", apiKey: "k", fetchFn: fetchFn as any });
    await expect(a.refund({ provider_ref: REQ } as any, 100, "idem-2")).rejects.toThrow(/AMBIGUOUS/);
    expect(fetchFn).toHaveBeenCalledTimes(1); // never posted a refund
  });

  it("live mode uses the live host", async () => {
    const { HitpayOnlineRefundAdapter } = await import("@/lib/refund/adapters/hitpay-online");
    const urls: string[] = [];
    const fetchFn = vi.fn(async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ payments: [{ id: CHARGE, status: "succeeded" }], id: "r" }), { status: 200 });
    });
    const a = new HitpayOnlineRefundAdapter({ mode: "live", apiKey: "k", fetchFn: fetchFn as any });
    await a.refund({ provider_ref: REQ } as any, 100, "idem-3");
    expect(urls.every((u) => u.startsWith("https://api.hit-pay.com/"))).toBe(true);
  });
});

describe("D-042 Flex division codes are per league", () => {
  const src = read("src/lib/flex-leagues.functions.ts");
  it("no z.enum of tennis codes guards joins or checkout", () => {
    expect(strip(src)).not.toMatch(/division_code: z\.enum\(\[\.\.\.DIV_CODES/);
    expect((src.match(/division_code: DIVISION_CODE_INPUT/g) ?? []).length).toBe(2);
  });
  it("accepts padel/badminton/pickleball codes and smart placement; rejects junk", async () => {
    const { z } = await import("zod");
    const DIVISION_CODE_INPUT = z.union([
      z.literal("smart_placement"),
      z.string().trim().regex(/^[A-Za-z0-9_-]{1,24}$/),
    ]);
    for (const c of ["CHALLENGER", "PREMIER", "TIER1", "NOVICE", "OPEN", "C", "smart_placement"]) {
      expect(DIVISION_CODE_INPUT.safeParse(c).success, c).toBe(true);
    }
    for (const c of ["", "x'; drop", "A".repeat(30)]) {
      expect(DIVISION_CODE_INPUT.safeParse(c).success, c).toBe(false);
    }
    expect(src).toContain('z.string().trim().regex(/^[A-Za-z0-9_-]{1,24}$/');
  });
  it("smart placement falls back to the entry division for non-tennis leagues", () => {
    const body = src.slice(src.indexOf("async function pickSmartDivision"), src.indexOf("export const FLEX_CLUB_NOT_MEMBER_MESSAGE"));
    expect(body).toContain('.order("sort", { ascending: false })');
  });
});

describe("D-050 voiding a Flex match reverses its effects", () => {
  const fn = read("src/lib/staff-surfaces.functions.ts");
  const mig = read("supabase/migrations/20261006120000_flex_void_reversal_and_read_scope.sql");
  it("calls the real reversal RPC and surfaces failures", () => {
    const body = strip(fn.slice(fn.indexOf("export const voidFlexMatch"), fn.indexOf("export const", fn.indexOf("export const voidFlexMatch") + 10)));
    expect(body).toContain('"flex_void_match_effects"');
    expect(body).not.toContain("recompute_flex_standings");
    expect(body).toContain("MATCH_VOID_REVERSE_FAILED");
  });
  it("the migration restores ratings, rebuilds standings, removes Honours, is service-only", () => {
    expect(mig).toContain("CREATE OR REPLACE FUNCTION public.flex_void_match_effects(_match_id uuid)");
    expect(mig).toContain("rating_before");
    expect(mig).toContain("DELETE FROM public.flex_standings WHERE season_id = m.season_id");
    expect(mig).toContain("x.reason::text = 'flex_honours'");
    expect(mig).toContain("REVOKE ALL ON FUNCTION public.flex_void_match_effects(uuid) FROM PUBLIC, anon, authenticated");
    expect(mig).toContain("rating_rewind_blocked");
  });
});

describe("D-043 Flex results are not readable by every signed-in user", () => {
  const mig = read("supabase/migrations/20261006120000_flex_void_reversal_and_read_scope.sql");
  it("drops the USING(true) policy and scopes reads to season members/organizer/admin", () => {
    expect(mig).toContain('DROP POLICY IF EXISTS "flex_match_results readable by signed in"');
    expect(mig).toContain("public.is_flex_season_member(mm.season_id, auth.uid())");
  });
});

describe("D-006 league console and registration are reachable", () => {
  it("the league route renders its child route", () => {
    const src = read("src/routes/leagues.$leagueId.tsx");
    expect(src).toContain("component: LeagueDetailRoute,");
    expect(src).toContain("if (childMatches.length > 0) return <Outlet />;");
  });
});
