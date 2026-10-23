/**
 * 022 / Phase C — single-use MCP confirm-token ledger, executed against PGlite.
 *
 * Migration under test: supabase/migrations/20261022099000_mcp_confirm_token_uses.sql.
 * Proves: a nonce can be recorded once (primary key), browser roles have no access,
 * service_role can write, the used_at index exists, RLS is on with no policies, and
 * the migration re-runs without touching existing rows.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const MIGRATION = "supabase/migrations/20261022099000_mcp_confirm_token_uses.sql";
const sql = readFileSync(join(root, MIGRATION), "utf8");

const ACTOR = "11111111-1111-4111-8111-111111111111";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
  `);
  await db.exec(sql);
});

beforeEach(async () => {
  await db.exec("RESET ROLE;");
  await db.exec(`DELETE FROM public.mcp_confirm_token_uses;`);
});

async function asRole(role: string) {
  await db.exec("RESET ROLE;");
  await db.exec(`SET ROLE ${role};`);
}

describe("mcp_confirm_token_uses — single-use nonce ledger", () => {
  it("records a nonce once and refuses a second use of the same nonce", async () => {
    await asRole("service_role");
    await db.query(
      `INSERT INTO public.mcp_confirm_token_uses (nonce, actor_id, tool) VALUES ('n-1', $1::uuid, 'store_refund_order')`,
      [ACTOR],
    );
    await expect(
      db.query(
        `INSERT INTO public.mcp_confirm_token_uses (nonce, actor_id, tool) VALUES ('n-1', $1::uuid, 'store_refund_order')`,
        [ACTOR],
      ),
    ).rejects.toThrow(/duplicate key|unique/i);
  });

  it("stamps used_at by default and requires actor_id and tool", async () => {
    await asRole("service_role");
    await db.query(
      `INSERT INTO public.mcp_confirm_token_uses (nonce, actor_id, tool) VALUES ('n-2', $1::uuid, 'store_refund_order')`,
      [ACTOR],
    );
    await expect(
      db.query(`INSERT INTO public.mcp_confirm_token_uses (nonce, tool) VALUES ('n-3', 'x')`),
    ).rejects.toThrow(/null value|not-null|violates/i);
    await expect(
      db.query(`INSERT INTO public.mcp_confirm_token_uses (nonce, actor_id) VALUES ('n-4', $1::uuid)`, [ACTOR]),
    ).rejects.toThrow(/null value|not-null|violates/i);
    await db.exec("RESET ROLE;");
    const { rows } = await db.query<{ used_at: Date | null }>(
      `SELECT used_at FROM public.mcp_confirm_token_uses WHERE nonce = 'n-2'`,
    );
    expect(rows[0].used_at).toBeInstanceOf(Date);
  });

  it.each(["anon", "authenticated"])("refuses %s any read or write", async (role) => {
    await asRole(role);
    await expect(db.query(`SELECT nonce FROM public.mcp_confirm_token_uses`)).rejects.toThrow(/permission denied/i);
    await expect(
      db.query(
        `INSERT INTO public.mcp_confirm_token_uses (nonce, actor_id, tool) VALUES ('n-x', $1::uuid, 'x')`,
        [ACTOR],
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("enables RLS with no policies, and has an index on used_at", async () => {
    await db.exec("RESET ROLE;");
    const rls = await db.query<{ relrowsecurity: boolean }>(
      `SELECT relrowsecurity FROM pg_class WHERE oid = 'public.mcp_confirm_token_uses'::regclass`,
    );
    expect(rls.rows[0].relrowsecurity).toBe(true);
    const policies = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mcp_confirm_token_uses'`,
    );
    expect(policies.rows[0].n).toBe(0);
    const idx = await db.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'mcp_confirm_token_uses'`,
    );
    expect(idx.rows.map((r) => r.indexname)).toContain("mcp_confirm_token_uses_used_at_idx");
  });

  it("re-applies cleanly and keeps rows already recorded", async () => {
    await asRole("service_role");
    await db.query(
      `INSERT INTO public.mcp_confirm_token_uses (nonce, actor_id, tool) VALUES ('n-keep', $1::uuid, 'store_refund_order')`,
      [ACTOR],
    );
    await db.exec("RESET ROLE;");
    await expect(db.exec(sql)).resolves.toBeDefined();
    const { rows } = await db.query<{ nonce: string }>(
      `SELECT nonce FROM public.mcp_confirm_token_uses WHERE nonce = 'n-keep'`,
    );
    expect(rows).toHaveLength(1);
  });

  it("never truncates or deletes in the migration (SQL comments excluded)", () => {
    const code = sql.replace(/--[^\n]*/g, "");
    expect(code).not.toMatch(/\bTRUNCATE\b/i);
    expect(code).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(code).toMatch(/REVOKE ALL ON TABLE public\.mcp_confirm_token_uses FROM PUBLIC, anon, authenticated/);
    expect(code).toMatch(/GRANT ALL ON TABLE public\.mcp_confirm_token_uses TO service_role/);
  });
});
