/**
 * Spec 015 T070 / FR-G07 — Flex rotating scan v2 (source-shape + contract).
 *
 * The database ceremony itself is proven on PGlite by
 * scripts/verify-flex-rotating-scan-migration.cjs (HMAC t/t-1, accept/review
 * geo paths, consume-once, SQL rate limit, upgrade wrapper, grants,
 * double-apply idempotency). These tests pin the source contract around it:
 * migration shape, server-fn v2 input (no app-level rate limit), and the two
 * client surfaces (issuer code display, scanner code entry + geo).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const MIGRATION = read("supabase/migrations/20261003105000_flex_rotating_scan.sql");
const SERVER = read("src/lib/flex-leagues.functions.ts");
const DETAIL = read("src/routes/flexmatch.$leagueId.$matchId.tsx");
const VERIFY = read("src/routes/match.$matchId.verify.tsx");
const AUDIT = read("src/routes/match.$matchId.scan-audit.tsx");

function bodyOf(source: string, startMarker: string, endMarker: string): string {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  expect(start, `missing ${startMarker}`).toBeGreaterThanOrEqual(0);
  expect(end, `missing ${endMarker}`).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("T070 migration — rotating-code ceremony shape", () => {
  it("derives 6-char codes from HMAC over 15 s steps, accepting t and t-1", () => {
    expect(MIGRATION).toContain("floor(extract(epoch FROM now()) / 15)::bigint");
    expect(MIGRATION).toContain("v_step - 1");
    expect(MIGRATION).toContain("extensions.hmac(");
    expect(MIGRATION).toContain("upper(substr(encode(");
  });

  it("keeps every v1 safety property", () => {
    expect(MIGRATION).toContain("issuer_cannot_self_scan");
    expect(MIGRATION).toContain("FOR UPDATE");
    expect(MIGRATION).toContain("flex_scan_consumptions");
    expect(MIGRATION).toContain("UNIQUE (match_id, step, side)");
    expect(MIGRATION).toContain("flex_scan_rate_limited");
    expect(MIGRATION).toContain("attempted_at > now() - interval '1 minute'");
  });

  it("decides accept vs review on pair distance, never accept without geo", () => {
    expect(MIGRATION).toContain("pair_distance_m");
    expect(MIGRATION).toContain("pair_too_far");
    expect(MIGRATION).toContain("issuer_geo_unavailable");
    expect(MIGRATION).toContain("scanner_geo_unavailable");
    expect(MIGRATION).toContain("kind, scanner_id, decision");
    expect(MIGRATION).toContain("'flex_scan'");
  });

  it("returns validation failures (attempt rows survive) and raises only auth/precondition failures", () => {
    const v2 = bodyOf(
      MIGRATION,
      "CREATE OR REPLACE FUNCTION public.record_flex_scan(\n  _match_id uuid,\n  _code text",
      "REVOKE ALL ON FUNCTION public.record_flex_scan(uuid, text, jsonb)",
    );
    // Returned: code problems (the attempt ledger must persist for the limiter).
    expect(v2).toContain("'reasons', jsonb_build_array('invalid_code')");
    expect(v2).toContain("'reasons', jsonb_build_array('flex_scan_already_consumed')");
    // Raised: identity, readiness, side, limiter.
    expect(v2).toContain("RAISE EXCEPTION 'flex_scan_unauthenticated'");
    expect(v2).toContain("RAISE EXCEPTION 'not_participant'");
    expect(v2).toContain("RAISE EXCEPTION 'issuer_cannot_self_scan'");
    expect(v2).toContain("RAISE EXCEPTION 'flex_scan_rate_limited'");
  });

  it("keeps the old signature as an upgrade wrapper and locks down new tables", () => {
    expect(MIGRATION).toContain("RAISE EXCEPTION 'FLEX_CODE_UPGRADE_REQUIRED'");
    expect(MIGRATION).toContain("GRANT EXECUTE ON FUNCTION public.record_flex_scan(uuid, uuid) TO authenticated");
    expect(MIGRATION).toContain("GRANT EXECUTE ON FUNCTION public.get_flex_scan_code(uuid) TO authenticated");
    for (const table of ["flex_scan_attempts", "flex_scan_consumptions"]) {
      const idx = MIGRATION.indexOf(`CREATE TABLE IF NOT EXISTS public.${table}`);
      expect(idx).toBeGreaterThanOrEqual(0);
      const tail = MIGRATION.slice(idx, idx + 1200);
      expect(tail).toContain("ENABLE ROW LEVEL SECURITY");
      expect(tail).toContain("REVOKE ALL ON public." + table + " FROM PUBLIC, anon, authenticated");
      expect(tail).toContain("GRANT ALL ON public." + table + " TO service_role");
    }
  });

  it("is idempotent and forward-only (no destructive DDL)", () => {
    expect(MIGRATION).toContain("BEGIN;");
    expect(MIGRATION).toContain("COMMIT;");
    expect(MIGRATION).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM public\./);
  });
});

describe("T070 server — scanFlexMatchQR v2 input, SQL-owned rate limit", () => {
  const scanFn = bodyOf(SERVER, "export const scanFlexMatchQR", "export const getFlexScanCode");

  it("takes a 6-char code plus optional geo, not a uuid token", () => {
    expect(scanFn).toContain("code: z");
    expect(scanFn).toContain("/^[A-Z0-9]{6}$/");
    expect(scanFn).not.toContain("qr_token: z.string().uuid()");
  });

  it("has no app-level rate-limit block (SQL owns flex_scan_attempts now)", () => {
    expect(scanFn).not.toContain("RL_THRESHOLD");
    expect(scanFn).not.toContain("recentInvalids");
    expect(scanFn).not.toContain("retry_after_seconds");
  });

  it("calls the v2 RPC shape and maps both thrown codes and returned decisions", () => {
    expect(scanFn).toContain("_code: data.code");
    expect(scanFn).toContain("_geo:");
    expect(scanFn).toContain("flex_scan_rate_limited");
    expect(scanFn).toContain("flex_scan_already_consumed");
    expect(scanFn).toContain("invalid_code");
    expect(scanFn).toContain("needsReview");
  });

  it("keeps the scanner-only attendance upsert outside the bothScanned branch", () => {
    expect(scanFn).toMatch(
      /from\("flex_match_attendance"\)\s*\.upsert\(\s*\{\s*match_id: data\.match_id, user_id: userId \}/,
    );
    const upsertAt = scanFn.indexOf('from("flex_match_attendance")');
    expect(upsertAt).toBeLessThan(scanFn.indexOf("if (bothScanned) {"));
  });

  it("exposes issuer code + geo-report server functions on side-B RPCs", () => {
    const codeFn = bodyOf(SERVER, "export const getFlexScanCode", "export const reportFlexScanGeo");
    expect(codeFn).toContain('rpc("get_flex_scan_code"');
    const geoFn = bodyOf(
      SERVER,
      "export const reportFlexScanGeo",
      "export const listMyFlexMatchScanAudit",
    );
    // listMyFlexMatchScanAudit stays adjacent (lane-a pin compatibility).
    expect(geoFn).toContain('rpc("report_flex_scan_geo"');
  });
});

describe("T070 clients — issuer code display, scanner code entry + geo", () => {
  it("shows a rotating code on the issuer side (no token QR, no reissue button)", () => {
    expect(DETAIL).toContain("RotatingCodeGate");
    expect(DETAIL).toContain("getFlexScanCode");
    expect(DETAIL).toContain("reportFlexScanGeo");
    expect(DETAIL).toContain("flex-scan-code");
    expect(DETAIL).toContain("setInterval(load, 15_000)");
    expect(DETAIL).not.toContain("QrTrustGate");
    expect(DETAIL).not.toContain("ReissueQrButton");
    expect(DETAIL).not.toContain("get_flex_match_qr_token");
  });

  it("scanner page takes a code, sends geo, and explains legacy QR links", () => {
    expect(VERIFY).toContain("flex-scan-code");
    expect(VERIFY).toContain("geo_denied");
    expect(VERIFY).toContain("legacyToken");
    expect(VERIFY).toContain("FLEX_CODE_UPGRADE_REQUIRED");
    expect(VERIFY).toContain("flex_scan_already_consumed");
    expect(VERIFY).toContain("needsReview");
    expect(VERIFY).not.toContain("qr_token: token");
  });

  it("scan history lists the v2 outcomes", () => {
    for (const outcome of ["needs_review", "invalid_code", "flex_scan_already_consumed", "flex_scan_rate_limited"]) {
      expect(AUDIT).toContain(`"${outcome}"`);
    }
  });
});
