import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Static guard tests for the session-integrity migrations.
 *
 * These run WITHOUT a database: they assert the migration SQL keeps the exact
 * invariants that prevent the two real bugs (silent loss of paid fees on
 * cancel; capacity overbook via racing waitlist promotion). If someone edits
 * either migration and drops an invariant, these fail.
 */

const MIGRATION_DIR = "supabase/migrations";

function readMigration(file: string): string {
  return readFileSync(resolve(process.cwd(), MIGRATION_DIR, file), "utf8");
}

const CANCEL_MIGRATION = "20260823190000_session_cancel_refund_ledger.sql";
const WAITLIST_MIGRATION = "20260823190500_atomic_waitlist_promotion.sql";

describe("migration: cancel_session_with_audit refund ledger", () => {
  const sql = readMigration(CANCEL_MIGRATION);

  it("re-issues the same RPC signature (uuid -> jsonb)", () => {
    expect(sql).toContain(
      "CREATE OR REPLACE FUNCTION public.cancel_session_with_audit(",
    );
    expect(sql).toContain("_session_id uuid");
    expect(sql).toContain("RETURNS jsonb");
  });

  it("keeps SECURITY DEFINER with empty search_path (no injection surface)", () => {
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = ''");
  });

  it("still revokes PUBLIC/anon and grants only authenticated", () => {
    expect(sql).toContain(
      "REVOKE ALL ON FUNCTION public.cancel_session_with_audit(uuid) FROM PUBLIC, anon",
    );
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.cancel_session_with_audit(uuid) TO authenticated",
    );
  });

  it("only writes refund ledger entries for PAID sessions", () => {
    // fee gate must wrap the ledger insert
    const feeGate = sql.indexOf("IF v_fee_cents > 0 THEN");
    const ledgerInsert = sql.indexOf(
      "INSERT INTO public.payment_refund_events",
    );
    expect(feeGate).toBeGreaterThan(-1);
    expect(ledgerInsert).toBeGreaterThan(feeGate);
  });

  it("targets only APPROVED payments (paid, not pending/rejected)", () => {
    expect(sql).toMatch(/pp\.status\s*=\s*'approved'/);
  });

  it("uses the canonical action 'session_cancelled_refund'", () => {
    expect(sql).toContain("'session_cancelled_refund'");
  });

  it("is idempotent — NOT EXISTS guard against duplicate refund rows", () => {
    expect(sql).toMatch(
      /NOT EXISTS \(\s*SELECT 1 FROM public\.payment_refund_events pre/,
    );
  });

  it("preserves host-only authorization and row lock", () => {
    expect(sql).toContain("Only the host can cancel this session");
    expect(sql.match(/FOR UPDATE/g)?.length).toBeGreaterThanOrEqual(1);
  });

  it("does NOT move money or flip payment status (admin funnel stays authority)", () => {
    expect(sql).not.toMatch(/UPDATE public\.participant_payments/);
    expect(sql).not.toContain("'refunded'");
  });
});

describe("migration: promote_next_waitlist_player atomic RPC", () => {
  const sql = readMigration(WAITLIST_MIGRATION);

  it("creates the RPC with uuid parameter returning promoted user id", () => {
    expect(sql).toMatch(
      /CREATE OR REPLACE FUNCTION public\.promote_next_waitlist_player\(\s*p_session_id uuid\s*\)/,
    );
    expect(sql).toContain("RETURNS uuid");
  });

  it("row-locks the session FOR UPDATE before evaluating capacity (race killer)", () => {
    const lock = sql.indexOf("FROM public.sessions");
    const count = sql.indexOf("SELECT count(*) INTO v_active");
    expect(lock).toBeGreaterThan(-1);
    expect(count).toBeGreaterThan(lock);
    expect(sql).toContain("FOR UPDATE");
  });

  it("recounts active participants from source of truth (no counter column fork)", () => {
    expect(sql).toContain(
      "SELECT count(*) INTO v_active\n  FROM public.session_participants",
    );
    expect(sql).toMatch(/status = 'joined'/);
  });

  it("refuses to promote when active >= capacity", () => {
    expect(sql).toMatch(/IF v_active >= v_capacity THEN\s*RETURN NULL/);
  });

  it("promotes the EARLIEST waitlister (FIFO by joined_at)", () => {
    expect(sql).toMatch(/ORDER BY sp\.joined_at ASC/);
    expect(sql).toMatch(/status = 'waitlist'/);
  });

  it("promotion UPDATE is guarded on status='waitlist' (no double-promote)", () => {
    const updateBlock = sql.slice(sql.indexOf("UPDATE public.session_participants"));
    expect(updateBlock).toMatch(/AND status = 'waitlist'/);
  });

  it("handles empty waitlist gracefully (returns NULL, no exception)", () => {
    expect(sql).toMatch(/IF v_promoted IS NULL THEN\s*RETURN NULL/);
  });

  it("keeps least privilege — revoked from PUBLIC/anon", () => {
    expect(sql).toContain(
      "REVOKE ALL ON FUNCTION public.promote_next_waitlist_player(uuid) FROM PUBLIC, anon",
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.promote_next_waitlist_player\(uuid\) TO authenticated/,
    );
  });

  it("SECURITY DEFINER with empty search_path", () => {
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = ''");
  });
});
