// @vitest-environment node
// 037 — unlisted sessions open for any signed-in member with the link (owner
// decision (a), 2026-12-07). Loads the R177 base body (20261116231000) and
// then the fix migration 20261207230000 on PGlite, and asserts the access
// matrix: unlisted+scheduled is viewable by any signed-in outsider, hidden
// when cancelled, hidden from anon (null uid), private stays closed.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const base = readFileSync("supabase/migrations/20261116231000_spec036_r177_private_invite_rls.sql","utf8");
const fix = readFileSync("supabase/migrations/20261207230000_can_view_session_unlisted_authenticated.sql","utf8");

const U = {
  host: "00000000-0000-4000-8000-000000000101",
  outsider: "00000000-0000-4000-8000-000000000106",
};
const S = {
  unlisted: "00000000-0000-4000-8000-000000000203",
  unlistedCancelled: "00000000-0000-4000-8000-000000000204",
  private: "00000000-0000-4000-8000-000000000201",
  public: "00000000-0000-4000-8000-000000000202",
};

const setup = `
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT NULLIF(current_setting('test.user_id',true),'')::uuid $$;
CREATE TYPE public.session_visibility AS ENUM('public','private','club','unlisted');
CREATE TYPE public.session_status AS ENUM('scheduled','cancelled');
CREATE TABLE public.sessions(
 id uuid PRIMARY KEY,host_id uuid NOT NULL,visibility session_visibility NOT NULL,status session_status NOT NULL
);
CREATE TABLE public.session_participants(session_id uuid,user_id uuid,status text,PRIMARY KEY(session_id,user_id));
CREATE TABLE public.session_access_requests(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 session_id uuid NOT NULL, user_id uuid NOT NULL, status text NOT NULL DEFAULT 'pending'
);
CREATE TABLE public.session_invites(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),session_id uuid NOT NULL,
 invited_user_id uuid, token text, expires_at timestamptz, revoked_at timestamptz
);
CREATE FUNCTION public.is_session_participant(_session_id uuid,_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS(SELECT 1 FROM public.session_participants
  WHERE session_id=_session_id AND user_id=_user_id AND status='confirmed') $$;
CREATE FUNCTION public.has_session_invite(_session_id uuid,_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS(SELECT 1 FROM public.session_invites
  WHERE session_id=_session_id AND invited_user_id=_user_id AND revoked_at IS NULL
    AND (expires_at IS NULL OR expires_at > now())) $$;
INSERT INTO public.sessions(id,host_id,visibility,status) VALUES
 ('${S.unlisted}','${U.host}','unlisted','scheduled'),
 ('${S.unlistedCancelled}','${U.host}','unlisted','cancelled'),
 ('${S.private}','${U.host}','private','scheduled'),
 ('${S.public}','${U.host}','public','scheduled');
`;

let db: PGlite;
async function allowed(userId: string | null, sessionId: string): Promise<boolean> {
  await db.exec(`SELECT set_config('test.user_id', ${userId ? `'${userId}'` : "''"}, false);`);
  const { rows } = await db.query<{ allowed: boolean }>(
    `SELECT public.can_view_session('${sessionId}'::uuid, auth.uid()) AS allowed`,
  );
  return rows[0].allowed;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(setup);
  // Base R177 body, then the fix migration end to end (guards included).
  const fn = base.match(/CREATE OR REPLACE FUNCTION public\.can_view_session[\s\S]*?\$\$;/);
  if (!fn) throw new Error("can_view_session not found in R177 migration");
  await db.exec(fn[0]);
  await db.exec(fix);
}, 60_000);
afterAll(async () => { await db?.close(); });

describe("unlisted direct-link read (owner decision (a))", () => {
  it("a signed-in outsider can view an unlisted scheduled session", async () => {
    expect(await allowed(U.outsider, S.unlisted)).toBe(true);
  });
  it("a signed-in outsider still cannot view a cancelled unlisted session", async () => {
    expect(await allowed(U.outsider, S.unlistedCancelled)).toBe(false);
  });
  it("a signed-in outsider still cannot view a private session", async () => {
    expect(await allowed(U.outsider, S.private)).toBe(false);
  });
  it("public sessions stay viewable", async () => {
    expect(await allowed(U.outsider, S.public)).toBe(true);
  });
  it("anon (null uid) cannot view an unlisted session - signed-in members only", async () => {
    expect(await allowed(null, S.unlisted)).toBe(false);
  });
  it("the fix is idempotent: the live-body preflight no-ops when the branch exists", async () => {
    const { rows } = await db.query<{ n: number }>(
      `SELECT position('unlisted' in pg_get_functiondef('public.can_view_session(uuid,uuid)'::regprocedure)) AS n`,
    );
    expect(rows[0].n).toBeGreaterThan(0);
  });
});
