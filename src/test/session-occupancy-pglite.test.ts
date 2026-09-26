import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let db: PGlite;
async function asCaller(role: "anon" | "authenticated", user: number | null, sql: string) {
  await db.exec(`SELECT set_config('test.uid','${user === null ? "" : id(user)}',false); SET ROLE ${role};`);
  try { return (await db.query(sql)).rows; } finally { await db.exec("RESET ROLE;"); }
}
const countSql = (ids = [1, 2, 3, 4]) =>
  `SELECT * FROM public.get_session_occupancy(ARRAY[${ids.map((n) => `'${id(n)}'::uuid`).join(",")}]) ORDER BY session_id`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    CREATE TYPE public.app_role AS ENUM ('admin');
    CREATE TYPE public.session_visibility AS ENUM ('public','private','club');
    CREATE TYPE public.session_status AS ENUM ('scheduled','cancelled');
    CREATE TYPE public.participant_status AS ENUM ('joined','attended','left','kicked','waitlist');
    CREATE TABLE public.sessions(id uuid PRIMARY KEY, host_id uuid, visibility session_visibility, status session_status, capacity integer, include_host boolean);
    CREATE TABLE public.session_participants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid, user_id uuid, status participant_status);
    CREATE TABLE public.session_access_requests(session_id uuid, user_id uuid, status text);
    CREATE TABLE public.session_invites(session_id uuid, user_id uuid);
    CREATE FUNCTION public.has_role(u uuid,r app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT u='${id(99)}'::uuid $$;
    CREATE FUNCTION public.has_session_invite(s uuid,u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.session_invites WHERE session_id=s AND user_id=u) $$;
    ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
    ALTER TABLE session_participants ENABLE ROW LEVEL SECURITY;
    INSERT INTO sessions VALUES
      ('${id(1)}','${id(10)}','public','scheduled',14,true),
      ('${id(2)}','${id(10)}','private','scheduled',14,false),
      ('${id(3)}','${id(10)}','public','cancelled',14,false),
      ('${id(4)}','${id(10)}','public','scheduled',14,false);
    INSERT INTO session_participants(session_id,user_id,status) VALUES
      ('${id(1)}','${id(10)}','joined'),
      ('${id(1)}','${id(20)}','left'),
      ('${id(1)}','${id(21)}','kicked'),
      ('${id(1)}','${id(22)}','waitlist'),
      ('${id(2)}','${id(20)}','attended');
  `);
  const helpers = readFileSync("supabase/migrations/20260603053807_3f530cbf-6b92-49ae-98d3-e955d6b4cd6d.sql", "utf8");
  for (const name of ["is_session_participant", "can_view_session"]) {
    const body = helpers.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\$\\$;`))?.[0];
    if (!body) throw new Error(`Missing real visibility helper ${name}`);
    await db.exec(body);
  }
  const migration = readFileSync("supabase/migrations/20260926120000_session_occupancy_aggregate.sql", "utf8");
  await db.exec(migration);
  await db.exec(migration); // Replay must not broaden permissions or duplicate objects.
}, 30_000);
afterAll(async () => { await db?.close(); });

describe("occupancy privacy boundary (actual migration)", () => {
  it("returns one persisted host place out of 14 and true zero, never the private/cancelled rows", async () => {
    expect(await asCaller("anon", null, countSql())).toEqual([
      { session_id: id(1), joined_count: 1 }, { session_id: id(4), joined_count: 0 },
    ]);
    await expect(asCaller("anon", null, "SELECT * FROM session_participants")).rejects.toThrow(/permission denied/);
  });
  it("ordinary unrelated users cannot see private counts; members and hosts retain access", async () => {
    expect(await asCaller("authenticated", 30, countSql([2]))).toEqual([]);
    expect(await asCaller("authenticated", 20, countSql([2]))).toEqual([{ session_id: id(2), joined_count: 1 }]);
    expect(await asCaller("authenticated", 10, countSql([3]))).toEqual([{ session_id: id(3), joined_count: 0 }]);
    expect(await asCaller("authenticated", 99, countSql([2]))).toEqual([{ session_id: id(2), joined_count: 1 }]);
  });
  it("honors invitation/access-request visibility without returning roster identities", async () => {
    await db.exec(`INSERT INTO session_invites VALUES('${id(2)}','${id(31)}'); INSERT INTO session_access_requests VALUES('${id(2)}','${id(32)}','pending');`);
    for (const user of [31,32]) expect(await asCaller("authenticated", user, countSql([2]))).toEqual([{ session_id: id(2), joined_count: 1 }]);
  });
  it("recounts attendance and privacy changes immediately without inventing a host", async () => {
    await db.exec(`INSERT INTO session_participants(session_id,user_id,status) VALUES('${id(4)}','${id(30)}','attended');`);
    expect(await asCaller("anon", null, countSql([4]))).toEqual([{ session_id: id(4), joined_count: 1 }]);
    await db.exec(`UPDATE sessions SET visibility='private' WHERE id='${id(4)}';`);
    expect(await asCaller("anon", null, countSql([4]))).toEqual([]);
  });
  it("bounds input and revokes implicit public execution", async () => {
    await expect(asCaller("anon", null, `SELECT * FROM get_session_occupancy(array_fill('${id(1)}'::uuid, ARRAY[101]))`)).rejects.toThrow(/At most 100/);
    const grants = await db.query<{ acl: string }>("SELECT proacl::text AS acl FROM pg_proc WHERE proname='get_session_occupancy'");
    expect(grants.rows[0].acl).not.toMatch(/[{,]=X/);
  });
});
