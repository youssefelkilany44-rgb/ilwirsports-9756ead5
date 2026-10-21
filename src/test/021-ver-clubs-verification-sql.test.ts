// @vitest-environment node
// 021 T061 / FR-047 (CLB-FR-06 verification only through the staff-controlled audited workflow; PIP 04:C1.x, FR list).
// Runs the shipped 20260904030500_clubs_verified_and_audit.sql unmodified on PGlite, and the shipped club UPDATE policy
// "clubs update owner/admin" and "clubs read" (20260603053807 lines 240-251, the latest clubs policies), with the shipped
// is_club_member (20260510100008) and is_club_admin (20260616212848) bodies. Stubs: roles, auth.uid(), auth.users, profiles, app_role, has_role (returns false,
// so the site-admin branch is NOT exercised), clubs, club_members. ASSUMPTION (flagged): the clubs UPDATE grant to
// authenticated. The migrations never revoke it, and it predates 20260704045941 (which removed future-object defaults only),
// so the stub grants it explicitly. The live grant is UNVERIFIED. Evidence class: LOCAL_RUNTIME_PROVEN on shipped text.
// DEFECT DC2 (it.fails below): RLS admits the owner's direct write of clubs.verified, with no audit row. The intended rule
// (CLB-FR-06) is that only the staff-controlled audited workflow grants a verified flag. Deferred follow-up: owner.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const MIGRATIONS = new URL("../../supabase/migrations/", import.meta.url);
const migration = (file: string) => readFileSync(new URL(file, MIGRATIONS), "utf8").replace(/^﻿/, "");

// One shipped statement from its header through the first ";" (policies and functions in these files contain no inner ";").
function shippedStatement(file: string, header: string): string {
  const match = new RegExp(`${header}[\\s\\S]*?;`, "i").exec(migration(file));
  if (!match) throw new Error(`shipped statement not found in ${file}: ${header}`);
  return match[0];
}

// One shipped function statement from its header through the closing "$$;".
function shippedFunction(file: string, header: string): string {
  const match = new RegExp(`${header}[\\s\\S]*?\\$\\$;`, "i").exec(migration(file));
  if (!match) throw new Error(`shipped function not found in ${file}: ${header}`);
  return match[0];
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const OWNER = id(1);
const ADMIN = id(3);
const MEMBER = id(2);
const OUTSIDER = id(5);
const CLUB = id(100);

let db: PGlite;

async function as(uid: string, sql: string): Promise<any[]> {
  await db.exec(`SELECT set_config('test.uid', '${uid}', false);`);
  await db.exec("SET ROLE authenticated;");
  try {
    return (await db.query(sql)).rows as any[];
  } finally {
    await db.exec("RESET ROLE;");
  }
}

async function verifiedOf(): Promise<boolean> {
  return (await db.query<{ verified: boolean }>(`SELECT verified FROM public.clubs WHERE id = '${CLUB}';`)).rows[0].verified;
}
async function auditCount(): Promise<number> {
  return (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.club_verification_audit;`)).rows[0].n;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE TABLE public.profiles (id uuid PRIMARY KEY);
    CREATE TYPE public.app_role AS ENUM ('admin', 'super_admin', 'user');
    CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    CREATE TYPE public.club_role AS ENUM ('owner', 'admin', 'member');
    CREATE TABLE public.clubs (
      id uuid PRIMARY KEY,
      owner_id uuid NOT NULL REFERENCES auth.users(id),
      name text NOT NULL DEFAULT 'club',
      is_public boolean NOT NULL DEFAULT false
    );
    CREATE TABLE public.club_members (
      club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      role public.club_role NOT NULL DEFAULT 'member',
      UNIQUE (club_id, user_id)
    );
    ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
  `);
  await db.exec(shippedFunction("20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql", "create or replace function public\\.is_club_member\\("));
  await db.exec(shippedFunction("20260616212848_10f2d18e-e7d8-480f-ae64-d87f683b1c0a.sql", "CREATE OR REPLACE FUNCTION public\\.is_club_admin\\("));
  // The SELECT policy is required: without it the owner's own row is invisible to the UPDATE scan and the write is a silent no-op.
  await db.exec(shippedStatement("20260603053807_3f530cbf-6b92-49ae-98d3-e955d6b4cd6d.sql", 'CREATE POLICY "clubs read"'));
  await db.exec(shippedStatement("20260603053807_3f530cbf-6b92-49ae-98d3-e955d6b4cd6d.sql", 'CREATE POLICY "clubs update owner/admin"'));
  await db.exec(migration("20260904030500_clubs_verified_and_audit.sql"));
  // Flagged assumption: the clubs UPDATE grant to authenticated (see header). SELECT on the audit table for clients is
  // the Supabase default and is needed for the read path; INSERT/UPDATE/DELETE stay revoked by the shipped migration.
  await db.exec(`
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.clubs TO authenticated;
    GRANT SELECT ON public.club_verification_audit TO authenticated;
  `);
}, 60_000);

beforeEach(async () => {
  await db.exec(`
    DELETE FROM public.club_verification_audit; DELETE FROM public.club_members; DELETE FROM public.clubs;
    DELETE FROM public.profiles; DELETE FROM auth.users;
    INSERT INTO auth.users (id) VALUES ('${OWNER}'), ('${ADMIN}'), ('${MEMBER}'), ('${OUTSIDER}');
    INSERT INTO public.profiles (id) VALUES ('${OWNER}'), ('${ADMIN}'), ('${MEMBER}'), ('${OUTSIDER}');
    INSERT INTO public.clubs (id, owner_id, name) VALUES ('${CLUB}', '${OWNER}', 'Night Club');
    INSERT INTO public.club_members (club_id, user_id, role) VALUES
      ('${CLUB}', '${OWNER}', 'owner'), ('${CLUB}', '${ADMIN}', 'admin'), ('${CLUB}', '${MEMBER}', 'member');
  `);
});
afterAll(async () => { await db?.close(); });

describe("VER clubs T061 — the verified flag and its audit trail (CLB-FR-06)", () => {
  it("the shipped flag defaults to false, and clients cannot write the audit trail", async () => {
    expect(await verifiedOf()).toBe(false);
    await expect(as(ADMIN, `INSERT INTO public.club_verification_audit (club_id, granted_by) VALUES ('${CLUB}', '${ADMIN}');`))
      .rejects.toThrow(/permission denied/);
    expect(await auditCount()).toBe(0);
  });

  it("a plain member's and an outsider's writes to verified match no row, so the flag stays false", async () => {
    await as(MEMBER, `UPDATE public.clubs SET verified = true WHERE id = '${CLUB}';`);
    await as(OUTSIDER, `UPDATE public.clubs SET verified = true WHERE id = '${CLUB}';`);
    expect(await verifiedOf()).toBe(false);
  });

  // Observed (pass). The owner's own direct write goes through and leaves no audit row.
  it("observed: the owner's direct write sets verified and writes no audit row", async () => {
    await as(OWNER, `UPDATE public.clubs SET verified = true WHERE id = '${CLUB}';`);
    expect(await verifiedOf()).toBe(true);
    expect(await auditCount()).toBe(0);
  });

  // DEFECT DC2, intended assertion: a verified flag is granted only through the audited staff workflow, so the owner's
  // direct write must not set it. Observed: the write persists (see the test above).
  it.fails("DEFECT DC2 (CLB-FR-06): the owner's direct write must not set the verified flag", async () => {
    await as(OWNER, `UPDATE public.clubs SET verified = true WHERE id = '${CLUB}';`);
    expect(await verifiedOf()).toBe(false);
  });

  // DEFECT DC2, second face: every grant must leave an audit row. A club admin's direct write leaves none.
  it.fails("DEFECT DC2 (CLB-FR-06): a grant of verified must leave an audit row", async () => {
    await as(ADMIN, `UPDATE public.clubs SET verified = true WHERE id = '${CLUB}';`);
    expect(await auditCount()).toBeGreaterThan(0);
  });
});
