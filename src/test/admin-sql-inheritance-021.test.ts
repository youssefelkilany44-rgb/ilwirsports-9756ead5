// 021 T009 / FR-011 / FR-014 — the has_role admin superset.
// Static contract on the forward-only migration. The truth table is the contract:
// super_admin satisfies admin; every other role stays exact-match.
import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const MIG_DIR = join(ROOT, "supabase/migrations");
const MIG = "20261017090000_has_role_admin_superset.sql";

describe("021 T009 has_role admin superset", () => {
  it("the forward-only migration file exists", () => {
    expect(readdirSync(MIG_DIR)).toContain(MIG);
  });

  const sql = () => readFileSync(join(MIG_DIR, MIG), "utf8");

  it("keeps the same signature, security mode and search path", () => {
    expect(sql()).toMatch(/create or replace function public\.has_role\(_user_id uuid, _role public\.app_role\)/);
    expect(sql()).toMatch(/returns boolean/);
    expect(sql()).toMatch(/language sql stable security definer set search_path = public/);
  });

  it("grants super_admin the admin check and nothing else", () => {
    const s = sql();
    expect(s).toMatch(/_role = 'admin'::public\.app_role and role = 'super_admin'::public\.app_role/);
    // Only the admin argument has a superset; other roles keep exact match only.
    // Count occurrences in the SQL body, not in comments.
    const body = s.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
    expect(body.match(/super_admin/g)?.length).toBe(1);
  });

  it("re-asserts net grants: revoke from public, grant to anon and authenticated", () => {
    const s = sql();
    expect(s).toMatch(/revoke all on function public\.has_role\(uuid, public\.app_role\) from public;/);
    expect(s).toMatch(/grant execute on function public\.has_role\(uuid, public\.app_role\) to anon, authenticated;/);
  });

  it("is forward-only and sets a lock timeout", () => {
    expect(sql()).toMatch(/set lock_timeout = '8s';/);
    expect(sql()).not.toMatch(/drop function/i);
  });

  it("executes the 6 by 6 role matrix and preserves function privileges in PostgreSQL", async () => {
    const db = new PGlite();
    const roles = ["admin", "super_admin", "store_manager", "tournament_manager", "moderator", "user"];
    const uid = "00000000-0000-4000-8000-000000000001";
    try {
      await db.exec(`create role anon; create role authenticated;
        create type public.app_role as enum ('admin','super_admin','store_manager','tournament_manager','moderator','user');
        create table public.user_roles(user_id uuid, role public.app_role);`);
      await db.exec(sql());
      for (const held of roles) {
        await db.query("delete from public.user_roles");
        await db.query("insert into public.user_roles values ($1,$2::public.app_role)", [uid, held]);
        for (const requested of roles) {
          const result = await db.query<{ allowed: boolean }>("select public.has_role($1,$2::public.app_role) as allowed", [uid, requested]);
          expect(result.rows[0].allowed, `${held} -> ${requested}`).toBe(held === requested || (held === "super_admin" && requested === "admin"));
        }
      }
      const grants = await db.query<{ anon: boolean; authenticated: boolean; stable: boolean; definer: boolean }>(`select
        has_function_privilege('anon','public.has_role(uuid,public.app_role)','execute') as anon,
        has_function_privilege('authenticated','public.has_role(uuid,public.app_role)','execute') as authenticated,
        provolatile='s' as stable, prosecdef as definer from pg_proc where oid='public.has_role(uuid,public.app_role)'::regprocedure`);
      expect(grants.rows[0]).toEqual({ anon: true, authenticated: true, stable: true, definer: true });
    } finally { await db.close(); }
  });

  it("the earlier migration it supersedes is untouched", () => {
    const earlier = readFileSync(join(MIG_DIR, "20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql"), "utf8");
    expect(earlier).toMatch(/where user_id = _user_id and role = _role/);
  });
});
