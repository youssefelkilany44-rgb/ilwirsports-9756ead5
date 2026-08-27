import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";

/**
 * The four migrations that failed the production SQL pass were reported as
 * "rewritten to be 100% resilient and idempotent". On audit, three of the four
 * rewrites were NOT present in the files — the COMMENT was still there, the
 * position sanitisation did not exist, and the organizer resolver still read
 * user_roles only.
 *
 * These tests assert the resilience properties themselves, so a claim can never
 * again outrun the file.
 */
const dir = resolve(process.cwd(), "supabase/migrations");
const read = (f: string) => readFileSync(resolve(dir, f), "utf8");

const M1 = "20260823170000_products_thumb_url.sql";
const M2 = "20260824090000_restock_order_items.sql";
const M3 = "20260824161000_session_participant_positions.sql";
const M4 = "20260825030000_seed_kv_flex_season1.sql";

describe("pending migrations — files exist", () => {
  for (const f of [M1, M2, M3, M4]) {
    it(`${f} exists`, () => {
      expect(existsSync(resolve(dir, f))).toBe(true);
    });
  }
});

describe("M1 products_thumb_url — parser-safe", () => {
  const sql = read(M1);

  it("carries no executable COMMENT ON statement (web SQL editor parser)", () => {
    // Only the commented-out mention may remain; no live statement.
    const live = sql
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n");
    expect(live).not.toMatch(/COMMENT\s+ON/i);
  });

  it("adds the column idempotently", () => {
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS thumb_url/i);
  });
});

describe("M2 restock_order_items — idempotent + latched", () => {
  const sql = read(M2);

  it("adds the latch column idempotently", () => {
    expect(sql).toMatch(/add column if not exists stock_restored/i);
  });

  it("never double-restocks (idempotency latch returns early)", () => {
    expect(sql).toMatch(/if _already then\s*return 0;/i);
  });

  it("does not join product_packages (the join that broke the pass)", () => {
    expect(sql).not.toMatch(/product_packages/i);
  });
});

describe("M3 session_participant_positions — sanitises before constraining", () => {
  const sql = read(M3);

  it("adds the column idempotently and drops the constraint first", () => {
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS position/i);
    expect(sql).toMatch(/DROP CONSTRAINT IF EXISTS session_participants_position_check/i);
  });

  it("NULLs out non-canonical values BEFORE adding the CHECK", () => {
    const sanitiseAt = sql.search(/SET position = NULL/i);
    const constraintAt = sql.search(/ADD CONSTRAINT session_participants_position_check/i);
    expect(sanitiseAt).toBeGreaterThan(-1);
    expect(constraintAt).toBeGreaterThan(-1);
    // Order matters: ADD CONSTRAINT validates existing rows.
    expect(sanitiseAt).toBeLessThan(constraintAt);
  });

  it("normalises case/whitespace rather than discarding recoverable values", () => {
    expect(sql).toMatch(/upper\(btrim\(position\)\)/i);
  });
});

describe("M4 seed_kv_flex_season1 — 3-way organizer fallback", () => {
  const sql = read(M4);

  it("resolves the organizer through user_roles -> profiles -> auth.users", () => {
    const fnAt = sql.search(/_seed_resolve_organizer/);
    expect(fnAt).toBeGreaterThan(-1);
    const fnBody = sql.slice(fnAt, sql.indexOf("$fn$;", fnAt));
    expect(fnBody).toMatch(/public\.user_roles/);
    expect(fnBody).toMatch(/public\.profiles/);
    expect(fnBody).toMatch(/auth\.users/);
  });

  it("no per-league block re-reads user_roles directly any more", () => {
    expect(sql).not.toMatch(
      /v_org uuid := \(SELECT ur\.user_id FROM public\.user_roles/,
    );
  });

  it("still fails loudly only when the instance has literally no users", () => {
    expect(sql).toMatch(/seed_requires_admin_user/);
    expect(sql).toMatch(/_seed_resolve_organizer\(\) IS NULL/);
  });
});

describe("incident migrations still present", () => {
  it("guest checkout fix (reserve_order_stock) exists", () => {
    const f = "20260823160000_reserve_order_stock_guest_fix.sql";
    expect(existsSync(resolve(dir, f))).toBe(true);
    expect(read(f)).toMatch(/IF NOT FOUND THEN\s*RAISE EXCEPTION 'ORDER_NOT_FOUND'/);
  });

  it("amount/free-shipping promo migration exists and excludes the member percent", () => {
    const f = "20260818160000_amount_freeship_promo.sql";
    expect(existsSync(resolve(dir, f))).toBe(true);
    const sql = read(f);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS reward_amount_cents/i);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS reward_free_shipping/i);
    // Mirrors computeStoreOrderTotals: an amount/free-ship code zeroes memberPct.
    expect(sql).toMatch(/IF _reward_amount > 0 OR _reward_free_ship THEN/i);
  });
});
