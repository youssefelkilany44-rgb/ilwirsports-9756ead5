/** Baseline only: execute the old committed-claim sequence, not the new migration. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

describe("legacy claim followed by target failure", () => {
  it("documents the old committed claim swallowing a retry after a target failure", async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
        CREATE SCHEMA auth;
        CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT 'service_role'::text $$;
        CREATE TYPE order_status AS ENUM ('pending','paid','shipped','delivered','cancelled','refunded','packed','pending_review','failed','abandoned','refund_requested');
        CREATE TABLE orders (id uuid PRIMARY KEY, status order_status NOT NULL);
        CREATE TABLE league_divisions (id uuid PRIMARY KEY);
        CREATE TABLE flex_players (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), season_id uuid NOT NULL, user_id uuid NOT NULL,
          division_id uuid REFERENCES league_divisions(id), UNIQUE(season_id,user_id));
        INSERT INTO orders VALUES ('00000000-0000-4000-8000-000000000001','paid');
      `);
      await db.exec(readFileSync(join(process.cwd(), "supabase/migrations/20260923090000_order_entitlements_fulfilment_binding.sql"), "utf8"));
      await db.exec(`INSERT INTO order_entitlements(order_id,kind,target_id,division_code,user_id,amount_cents,currency)
        VALUES ('00000000-0000-4000-8000-000000000001','flex_entry','00000000-0000-4000-8000-000000000002','C','00000000-0000-4000-8000-000000000003',3000,'MYR')`);
      const claim = await db.query<{ result: { ok: boolean } }>(`SELECT fulfil_order_entitlement('00000000-0000-4000-8000-000000000001') AS result`);
      expect(claim.rows[0].result.ok).toBe(true);
      await expect(db.exec(`INSERT INTO flex_players(season_id,user_id,division_id)
        VALUES ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004')`)).rejects.toThrow(/foreign key/i);
      const retry = await db.query<{ result: { ok: boolean; reason?: string } }>(`SELECT fulfil_order_entitlement('00000000-0000-4000-8000-000000000001') AS result`);
      // This is the observed historical defect. The repaired RPC is tested
      // separately for rollback and successful activation on retry.
      expect(retry.rows[0].result).toMatchObject({ ok: false, reason: "already_fulfilled" });
    } finally { await db.close(); }
  }, 30000);
});
