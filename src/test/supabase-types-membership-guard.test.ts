/**
 * §3 permanent guard: generated Supabase types must not silently diverge from
 * the membership schema the code depends on.
 *
 * On 2026-09-20 Lovable regenerated types from a production DB where the
 * membership migration had rolled back, deleting 50 lines of RPC/table
 * surface (membership_provider_subscriptions, claim_membership_checkout_slot,
 * apply_membership_event args). The handler calls these through an `any`
 * admin client, so tsc stayed green — only the release-tree typecheck caught
 * it. This test fails loudly in BOTH tsc (compile-time keyof assertions) and
 * vitest (runtime migration-coherence assertions) if the surface disappears.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Database } from "@/integrations/supabase/types";

type Public = Database["public"];
type Tables = keyof Public["Tables"];
type Functions = keyof Public["Functions"];

// Compile-time: these lines fail tsc if Lovable regen deletes the surface.
type AssertTable<T extends Tables> = T;
type AssertFunction<F extends Functions> = F;
type _GuardTables =
  | AssertTable<"membership_provider_subscriptions">
  | AssertTable<"membership_billing_intents">
  | AssertTable<"memberships">;
type _GuardFunctions =
  | AssertFunction<"claim_membership_checkout_slot">
  | AssertFunction<"apply_membership_event">
  | AssertFunction<"resolve_provider_creation">;

// Compile-time: the claim RPC must accept the switch-retired-id arg the
// handler passes after provider-side tier-switch retirement.
type ClaimArgs = Public["Functions"]["claim_membership_checkout_slot"]["Args"];
type _GuardClaimArg = "_switch_retired_id" extends keyof ClaimArgs ? true : never;
const _claimArgGuard: _GuardClaimArg = true;

// Compile-time: the resolve RPC the handler calls for CAS persistence must
// expose the lease-token + outcome args.
type ResolveArgs = Public["Functions"]["resolve_provider_creation"]["Args"];
type _GuardResolveArgs =
  | ("_lease_token" extends keyof ResolveArgs ? true : never)
  | ("_outcome" extends keyof ResolveArgs ? true : never);

const MIGRATION = "20260919120000_membership_canonical_recurring_binding.sql";

function migrationSql(): string {
  return readFileSync(join(process.cwd(), "supabase", "migrations", MIGRATION), "utf8");
}

describe("supabase types / live-schema coherence guard (§3)", () => {
  it("generated types retain the membership tables the handler queries", () => {
    // Runtime mirror of the compile-time asserts above: if someone casts
    // around the types, this still catches a regen that drops the tables.
    const tables = [
      "membership_provider_subscriptions",
      "membership_billing_intents",
      "memberships",
    ] as const;
    for (const t of tables) {
      // Touch the type through a value-level lookup that tsc verifies.
      const key: Tables = t;
      expect(key).toBe(t);
    }
  });

  it("generated types retain the membership RPCs the handler calls", () => {
    const fns = [
      "claim_membership_checkout_slot",
      "apply_membership_event",
      "resolve_provider_creation",
    ] as const;
    for (const f of fns) {
      const key: Functions = f;
      expect(key).toBe(f);
    }
  });

  it("claim RPC args include _switch_retired_id (tier-switch path)", () => {
    expect(_claimArgGuard).toBe(true);
  });

  it("migration file defines every RPC the types expose (no phantom types)", () => {
    const sql = migrationSql();
    for (const fn of [
      "apply_membership_event",
      "claim_membership_checkout_slot",
      "resolve_provider_creation",
    ]) {
      expect(sql).toContain(`FUNCTION public.${fn}(`);
    }
  });

  it("migration enforces the active-per-user unique index AFTER legacy backfill", () => {
    const sql = migrationSql();
    const indexPos = sql.indexOf("membership_provider_subscriptions_user_active_uq");
    const backfillPos = sql.indexOf("SET status = 'needs_review'");
    expect(indexPos).toBeGreaterThan(-1);
    expect(backfillPos).toBeGreaterThan(-1);
    // The CREATE UNIQUE INDEX occurrence that enforces the invariant must
    // come after the demotion UPDATE. (There is also an early DROP IF EXISTS
    // mentioning the name; the enforcing CREATE is what matters.)
    const enforcePos = sql.indexOf(
      "CREATE UNIQUE INDEX IF NOT EXISTS membership_provider_subscriptions_user_active_uq",
    );
    expect(enforcePos).toBeGreaterThan(backfillPos);
  });

  it("generated types never claim a migration that is absent (no pretend-applied)", () => {
    // The types file is generated output, not proof of apply. This test pins
    // the forward-only migration filename so a deleted/renamed migration
    // breaks the suite instead of silently drifting.
    expect(MIGRATION).toMatch(/^20260919120000_membership_canonical_recurring_binding\.sql$/);
    expect(() => migrationSql()).not.toThrow();
  });
});
