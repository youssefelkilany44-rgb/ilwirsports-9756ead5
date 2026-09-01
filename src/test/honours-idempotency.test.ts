import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * 004/T164 — Honours award idempotency.
 *
 * READ THIS BEFORE ADDING ASSERTIONS HERE.
 *
 * Honours are awarded inside the SECURITY DEFINER function
 * public.flex_confirm_result, which calls:
 *   award_xp(user, amount, 'flex_honours', 'flex_match_result', <result_id>, meta)
 * Idempotency is enforced by the partial unique index xp_events_dedupe_idx on
 * (user_id, reason, ref_type, ref_id) WHERE ref_id IS NOT NULL.
 *
 * That guarantee lives in Postgres. Vitest mocks Supabase, and a mock cannot
 * reject a duplicate insert — so NO test in this file can prove idempotency at
 * runtime. The previous version of this file asserted that a migration file
 * contained certain strings and was ticked as proof; a file containing the right
 * text is not evidence that a second award is refused.
 *
 * The real runtime proof is supabase/verify/honours-idempotency.sql. It awards
 * twice on the same stable key inside a transaction, asserts exactly one row
 * survives with the original amount, and rolls back. It must be run against the
 * live database and its NOTICE output recorded.
 *
 * What this file legitimately covers: the structural preconditions that make the
 * database guarantee possible, and the fact that the runtime proof exists.
 */
describe("004/T164: Honours idempotency preconditions", () => {
  const migrations = resolve(__dirname, "../../supabase/migrations");

  it("keys the dedupe index on the same tuple the award call uses", () => {
    const base = readFileSync(
      resolve(migrations, "20260512084657_2b18b425-64d1-4dba-bef0-23168a40d0a9.sql"),
      "utf8",
    );
    // Control: if this file stops containing the xp_events DDL the test is
    // meaningless, so fail loudly rather than silently passing on nothing.
    expect(base).toContain("CREATE TABLE public.xp_events");

    expect(base).toContain("CREATE UNIQUE INDEX xp_events_dedupe_idx");
    expect(base).toMatch(/ON public\.xp_events\(user_id, reason, ref_type, ref_id\)/);
    expect(base).toMatch(/WHERE ref_id IS NOT NULL/);

    // The award must therefore pass a non-null ref_id, or the partial index does
    // not apply and every replay would insert a fresh row.
    const flex = readFileSync(
      resolve(migrations, "20260824160000_flex_match_deuce_and_verify.sql"),
      "utf8",
    );
    expect(flex).toContain("'flex_honours', 'flex_match_result', p_result_id");
  });

  it("keeps the Honours ledger on the same stable key as the XP dedupe", () => {
    const ledger = readFileSync(resolve(migrations, "20260904030000_honours_ledger.sql"), "utf8");
    expect(ledger).toContain("CREATE TABLE IF NOT EXISTS public.honours_ledger");
    expect(ledger).toContain("UNIQUE (user_id, ref_type, ref_id, reason)");
  });

  it("ships a runtime proof that actually double-awards against Postgres", () => {
    const proof = readFileSync(
      resolve(__dirname, "../../supabase/verify/honours-idempotency.sql"),
      "utf8",
    );
    // Two awards on one key, a count assertion, and a rollback so it is safe to run.
    expect(proof.match(/PERFORM public\.award_xp/g)?.length).toBe(2);
    expect(proof).toContain("IDEMPOTENCY FAILED");
    expect(proof).toContain("ROLLBACK");
  });
});
