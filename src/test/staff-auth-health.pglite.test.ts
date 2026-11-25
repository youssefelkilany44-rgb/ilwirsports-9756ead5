import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

describe("Proposed staff auth evidence aggregate", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      CREATE SCHEMA auth;
      CREATE TABLE auth.identities(provider text, last_sign_in_at timestamptz, email text);
      INSERT INTO auth.identities VALUES
        ('google', now() - interval '1 hour', 'private@example.invalid'),
        ('google', now() - interval '2 hours', 'second@example.invalid'),
        ('google', now() - interval '25 hours', 'old@example.invalid'),
        ('apple', now() + interval '2 hours', 'future@example.invalid'),
        ('email', now() - interval '3 hours', 'email@example.invalid'),
        ('phone', now(), 'excluded@example.invalid');
    `);
    await db.exec(
      readFileSync("supabase/migrations/20261126065000_staff_auth_method_signin_summary.sql", "utf8"),
    );
  }, 30000);
  afterAll(async () => {
    await db?.close();
  });
  it("denies anon and authenticated, grants only the service role", async () => {
    const result = await db.query(
      `select role, has_function_privilege(role, 'public.staff_auth_method_signin_summary()', 'EXECUTE') as allowed from (values ('anon'), ('authenticated'), ('service_role')) as roles(role) order by role`,
    );
    expect(result.rows).toEqual([
      { role: "anon", allowed: false },
      { role: "authenticated", allowed: false },
      { role: "service_role", allowed: true },
    ]);
    for (const role of ["anon", "authenticated"]) {
      await db.exec("SET ROLE " + role);
      try {
        await expect(
          db.query("select * from public.staff_auth_method_signin_summary()"),
        ).rejects.toThrow(/permission denied/i);
      } finally {
        await db.exec("RESET ROLE");
      }
    }
  });
  it("returns bounded aggregate counts and timestamps, not identities or contacts", async () => {
    await db.exec("SET ROLE service_role");
    try {
      const result = await db.query(
        "select * from public.staff_auth_method_signin_summary() order by provider",
      );
      const rows = result.rows as Array<{
        provider: string;
        recent_identities: string | number;
        last_sign_in_at: unknown;
      }>;
      expect(rows.map((r) => [r.provider, Number(r.recent_identities)])).toEqual([
        ["apple", 0],
        ["email", 1],
        ["google", 2],
      ]);
      expect(rows[0].last_sign_in_at).toBeNull();
      expect(Object.keys(rows[2]).sort()).toEqual([
        "last_sign_in_at",
        "provider",
        "recent_identities",
      ]);
      expect(JSON.stringify(rows)).not.toContain("@");
    } finally {
      await db.exec("RESET ROLE");
    }
  });
});
