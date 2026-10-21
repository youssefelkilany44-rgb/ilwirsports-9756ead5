// @vitest-environment node
// 021 T061 / FR-047 (CLB-FR-07 official honours come only from recorded rows; PIP 04:C1.6). Runs the shipped
// 20260904030700_club_honours.sql on PGlite: the table, the public-read policy and the REVOKE of INSERT, UPDATE and DELETE
// from anon and authenticated. Stubs: clubs and league_seasons (FK targets), roles. ASSUMPTION (flagged): the Supabase
// default grants (ALL on public tables to anon, authenticated, service_role) are applied before the shipped REVOKE, and
// service_role bypasses RLS. Evidence class: LOCAL_RUNTIME_PROVEN on shipped SQL text. Live state UNVERIFIED.
// Not covered here: a runtime award path. No code or migration writes club_honours (only the read at
// src/lib/clubs.functions.ts), so award idempotency is BLOCKED, not passed.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const MIGRATIONS = new URL("../../supabase/migrations/", import.meta.url);
const migration = (file: string) => readFileSync(new URL(file, MIGRATIONS), "utf8").replace(/^﻿/, "");
function shippedStatement(file: string, header: string): string {
  const match = new RegExp(`${header}[\\s\\S]*?;`, "i").exec(migration(file));
  if (!match) throw new Error(`shipped statement not found in ${file}: ${header}`);
  return match[0];
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CLUB = id(100);
const HONOUR = id(500);
const OWNER = id(1);

let db: PGlite;

async function as(role: "anon" | "authenticated" | "service_role", uid: string, sql: string): Promise<any[]> {
  await db.exec(`SELECT set_config('test.uid', '${uid}', false);`);
  await db.exec(`SET ROLE ${role};`);
  try {
    return (await db.query(sql)).rows as any[];
  } finally {
    await db.exec("RESET ROLE;");
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TABLE public.clubs (id uuid PRIMARY KEY);
    CREATE TABLE public.league_seasons (id uuid PRIMARY KEY);
  `);
  await db.exec(migration("20260904030700_club_honours.sql"));
  // Supabase default grants on a new public table, applied before the shipped REVOKE is re-run (the file already ran it once).
  await db.exec(`GRANT ALL ON public.club_honours TO anon, authenticated, service_role;`);
  await db.exec(shippedStatement("20260904030700_club_honours.sql", "REVOKE INSERT, UPDATE, DELETE ON TABLE public\\.club_honours"));
}, 60_000);

beforeEach(async () => {
  await db.exec(`DELETE FROM public.club_honours; DELETE FROM public.clubs;`);
  await db.exec(`INSERT INTO public.clubs (id) VALUES ('${CLUB}');`);
  await db.exec(`INSERT INTO public.club_honours (id, club_id, kind, ref_type) VALUES ('${HONOUR}', '${CLUB}', 'league_champion', 'league');`);
});
afterAll(async () => { await db?.close(); });

describe("VER clubs T061 — official honours come only from recorded rows (CLB-FR-07)", () => {
  it("anon and authenticated read the recorded honour (public-read policy and SELECT grant)", async () => {
    expect(await as("anon", "", "SELECT id FROM public.club_honours;")).toEqual([{ id: HONOUR }]);
    expect(await as("authenticated", OWNER, "SELECT id FROM public.club_honours;")).toEqual([{ id: HONOUR }]);
  });

  it("no client session can write an honour: the owner's authenticated session and anon are refused on insert, update and delete", async () => {
    for (const role of ["anon", "authenticated"] as const) {
      const uid = role === "authenticated" ? OWNER : "";
      await expect(as(role, uid, `INSERT INTO public.club_honours (club_id, kind, ref_type) VALUES ('${CLUB}', 'owner_story', 'story');`))
        .rejects.toThrow(/permission denied/);
      await expect(as(role, uid, `UPDATE public.club_honours SET kind = 'owner_story' WHERE id = '${HONOUR}';`))
        .rejects.toThrow(/permission denied/);
      await expect(as(role, uid, `DELETE FROM public.club_honours WHERE id = '${HONOUR}';`))
        .rejects.toThrow(/permission denied/);
    }
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.club_honours;`)).rows[0].n).toBe(1);
  });

  it("the system role is the only writer that succeeds (positive control for the refusals above)", async () => {
    await as("service_role", "", `INSERT INTO public.club_honours (club_id, kind, ref_type) VALUES ('${CLUB}', 'league_champion', 'league');`);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.club_honours;`)).rows[0].n).toBe(2);
  });
});
