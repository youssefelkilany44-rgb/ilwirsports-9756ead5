/**
 * 022 / Phase C (MCP T025) — a signed-in user spends only THEIR OWN confirm-token nonce.
 *
 * Migrations under test: 20261022099000 (ledger) then 20261022099200 (user redeem).
 * Proves: authenticated may INSERT a nonce whose actor_id is their auth.uid(); inserting a
 * nonce for another actor is refused by RLS; a second use of the same nonce is a unique
 * violation (the "used" signal); authenticated still cannot SELECT, UPDATE or DELETE; anon
 * gets nothing; re-applying 099200 is clean.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const ledgerSql = readFileSync(join(root, "supabase/migrations/20261022099000_mcp_confirm_token_uses.sql"), "utf8");
const redeemSql = readFileSync(
  join(root, "supabase/migrations/20261022099200_mcp_confirm_token_user_redeem.sql"),
  "utf8",
);

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
  `);
  await db.exec(ledgerSql);
  await db.exec(redeemSql);
});

beforeEach(async () => {
  await db.exec("RESET ROLE;");
  await db.exec("DELETE FROM public.mcp_confirm_token_uses;");
});

async function asUser(uid: string | null, role = "authenticated") {
  await db.exec("RESET ROLE;");
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ""]);
  await db.exec(`SET ROLE ${role};`);
}

const insert = (nonce: string, actor: string) =>
  db.query(`INSERT INTO public.mcp_confirm_token_uses (nonce, actor_id, tool) VALUES ($1, $2::uuid, 'host_create_session')`, [
    nonce,
    actor,
  ]);

describe("user-scoped nonce redeem (099200)", () => {
  it("lets a signed-in user record their own nonce once; the second use is a unique violation", async () => {
    await asUser(ME);
    await expect(insert("n-own", ME)).resolves.toBeDefined();
    await expect(insert("n-own", ME)).rejects.toThrow(/duplicate key|unique/i);
  });

  it("refuses a nonce recorded under another user's id", async () => {
    await asUser(ME);
    await expect(insert("n-forged", OTHER)).rejects.toThrow(/row-level security|violates/i);
  });

  it("still refuses authenticated any SELECT, UPDATE or DELETE", async () => {
    await asUser(ME);
    await insert("n-mine", ME);
    await expect(db.query(`SELECT nonce FROM public.mcp_confirm_token_uses`)).rejects.toThrow(/permission denied/i);
    await expect(db.query(`UPDATE public.mcp_confirm_token_uses SET tool = 'x'`)).rejects.toThrow(/permission denied/i);
    await expect(db.query(`DELETE FROM public.mcp_confirm_token_uses`)).rejects.toThrow(/permission denied/i);
  });

  it("gives anon nothing", async () => {
    await asUser(null, "anon");
    await expect(insert("n-anon", ME)).rejects.toThrow(/permission denied/i);
  });

  it("re-applies cleanly", async () => {
    await db.exec("RESET ROLE;");
    await expect(db.exec(redeemSql)).resolves.toBeDefined();
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_policies WHERE tablename = 'mcp_confirm_token_uses'`,
    );
    expect(rows[0].n).toBe(1);
  });
});
