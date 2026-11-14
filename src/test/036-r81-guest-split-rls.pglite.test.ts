import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  "supabase/migrations/20261114093000_spec036_split_halves_guest_read_rls.sql",
  "utf8",
);
const PUBLIC = "00000000-0000-4000-8000-000000000001";
const PRIVATE = "00000000-0000-4000-8000-000000000002";
const CANCELLED = "00000000-0000-4000-8000-000000000003";
const HOST = "00000000-0000-4000-8000-000000000004";

// SQL security behavior under database roles, not mocked permission strings.
const before = `
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT NULLIF(current_setting('test.user_id',true),'')::uuid $$;
CREATE TYPE public.session_visibility AS ENUM ('public','private');
CREATE TYPE public.session_status AS ENUM ('scheduled','cancelled');
CREATE TABLE public.sessions(
  id uuid PRIMARY KEY, host_id uuid NOT NULL,
  visibility public.session_visibility NOT NULL,
  status public.session_status NOT NULL
);
CREATE TABLE public.session_split_halves(
  session_id uuid PRIMARY KEY REFERENCES public.sessions(id),
  halves_count smallint NOT NULL, tiers_cents jsonb NOT NULL
);
CREATE FUNCTION public.can_view_session(_session_id uuid,_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path='public'
AS $$ SELECT EXISTS(
  SELECT 1 FROM public.sessions s
  WHERE s.id=_session_id AND s.host_id=_user_id
) $$;
REVOKE ALL ON FUNCTION public.can_view_session(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_view_session(uuid,uuid) TO authenticated;
ALTER TABLE public.session_split_halves ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA public,auth TO anon,authenticated;
GRANT SELECT ON public.sessions,public.session_split_halves TO anon,authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated;
INSERT INTO public.sessions VALUES
 ('${PUBLIC}','${HOST}','public','scheduled'),
 ('${PRIVATE}','${HOST}','private','scheduled'),
 ('${CANCELLED}','${HOST}','public','cancelled');
INSERT INTO public.session_split_halves VALUES
 ('${PUBLIC}',3,'{"1":700,"2":1300,"3":1800}'),
 ('${PRIVATE}',3,'{"1":700,"2":1300,"3":1800}'),
 ('${CANCELLED}',3,'{"1":700,"2":1300,"3":1800}');
CREATE POLICY split_halves_session_visibility
ON public.session_split_halves FOR SELECT TO anon,authenticated
USING (EXISTS(
 SELECT 1 FROM public.sessions s WHERE s.id=session_id
 AND ((s.visibility='public'::public.session_visibility
       AND s.status<>'cancelled'::public.session_status)
      OR (auth.uid() IS NOT NULL AND
        (s.host_id=auth.uid() OR public.can_view_session(s.id,auth.uid()))))
));
`;

let db: PGlite;
const read = () => db.query<{session_id:string}>(
  "SELECT session_id FROM public.session_split_halves ORDER BY session_id",
);
async function asRole<T>(role: "anon" | "authenticated", run: () => Promise<T>) {
  await db.exec(`SET ROLE ${role}`);
  try { return await run(); }
  finally { await db.exec("RESET ROLE"); }
}

describe("Spec036 R81 — split-halves guest RLS migration", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(before);
  }, 60_000);
  afterAll(async () => { await db?.close(); });

  it("starts with denied anonymous function and failing original policy", async () => {
    const grant = await db.query<{allowed:boolean}>(
      "SELECT has_function_privilege('anon','public.can_view_session(uuid,uuid)','EXECUTE') AS allowed",
    );
    expect(grant.rows[0].allowed).toBe(false);
    await expect(asRole("anon", read)).rejects.toThrow(/permission denied for function can_view_session/i);
  });

  it("migrates to scoped public guest policy without granting the helper", async () => {
    await db.exec(migration);
    const grant = await db.query<{allowed:boolean}>(
      "SELECT has_function_privilege('anon','public.can_view_session(uuid,uuid)','EXECUTE') AS allowed",
    );
    expect(grant.rows[0].allowed).toBe(false);
    const rows = await asRole("anon", read);
    expect(rows.rows.map(r=>r.session_id)).toEqual([PUBLIC]);
    const policies = await db.query<{policyname:string,roles:string[]}>(
      "SELECT policyname,roles FROM pg_policies WHERE tablename='session_split_halves' ORDER BY policyname",
    );
    expect(policies.rows).toEqual([
      {policyname:"split_halves_authenticated_read",roles:["authenticated"]},
      {policyname:"split_halves_public_anon_read",roles:["anon"]},
    ]);
  });

  it("preserves host access to private/cancelled sessions and excludes them for ordinary members", async () => {
    await db.exec(`SELECT set_config('test.user_id','${HOST}',false)`);
    const ownerRows = await asRole("authenticated", read);
    // The pre-existing policy intentionally allows a host to see cancelled
    // sessions they own; do not alter that authorization in this repair.
    expect(ownerRows.rows.map(r=>r.session_id)).toEqual([PUBLIC,PRIVATE,CANCELLED]);
    await db.exec("SELECT set_config('test.user_id','00000000-0000-4000-8000-000000000005',false)");
    const memberRows = await asRole("authenticated", read);
    expect(memberRows.rows.map(r=>r.session_id)).toEqual([PUBLIC]);
  });
});
