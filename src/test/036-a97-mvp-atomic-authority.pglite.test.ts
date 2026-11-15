// @vitest-environment node
/** Disposable PostgreSQL (PGlite) integration proof for the real Spec036
 * A97 database migrations. No production accounts/ballots/XP are modified. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
const session = "11111111-1111-4111-8111-111111111111";
const host = "22222222-2222-4222-8222-222222222222";
const joined = "33333333-3333-4333-8333-333333333333";
const waitlisted = "44444444-4444-4444-8444-444444444444";
let db: PGlite;
const migr = (name: string) => readFileSync("supabase/migrations/" + name, "utf8");
const role = (name: string) => db.query("select set_config('test.role',$1,false)", [name]);
const count = async (table: string) => Number((await db.query<{ n: number }>("select count(*)::int n from " + table)).rows[0].n);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT coalesce(nullif(current_setting('test.role',true), ''),'service_role') $$;
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY, host_id uuid NOT NULL,
      status text NOT NULL DEFAULT 'scheduled',
      end_at timestamptz NOT NULL,
      mvp_voting_closes_at timestamptz,
      mvp_resolved_at timestamptz,
      mvp_user_id uuid
    );
    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id uuid REFERENCES public.sessions(id),
      user_id uuid NOT NULL,
      status text NOT NULL,
      UNIQUE (session_id,user_id)
    );
    CREATE TABLE public.session_mvp_awards (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id uuid NOT NULL REFERENCES public.sessions(id),
      user_id uuid NOT NULL,
      awarded_by uuid NOT NULL,
      category text NOT NULL,
      UNIQUE(session_id,category)
    );
    CREATE TABLE public.session_mvp_votes (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id uuid NOT NULL REFERENCES public.sessions(id),
      voter_user_id uuid NOT NULL,
      nominee_user_id uuid NOT NULL,
      game_number integer,
      created_at timestamptz DEFAULT now()
    );
    CREATE TABLE public.notifications (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      type text NOT NULL,
      link text
    );
    ALTER TABLE public.session_mvp_votes ENABLE ROW LEVEL SECURITY;
    CREATE POLICY mvp_vote_attendee_write ON public.session_mvp_votes
      FOR ALL TO authenticated USING (true) WITH CHECK (true);
    CREATE POLICY mvp_vote_read ON public.session_mvp_votes
      FOR SELECT TO authenticated USING (true);
    GRANT USAGE ON SCHEMA public, auth TO anon,authenticated,service_role;
    GRANT SELECT,INSERT,UPDATE,DELETE ON public.session_mvp_votes TO authenticated;
    GRANT ALL ON public.session_mvp_votes TO service_role;
  `);
  await db.exec(migr("20261113054700_spec036_mvp_system_atomic_settlement.sql"));
  await db.exec(migr("20261115173000_spec036_mvp_host_joined_nominee.sql"));
  await db.exec(migr("20261113055500_spec036_mvp_ballot_server_write_only.sql"));
  await db.exec(migr("20261113061000_spec036_mvp_session_fields_system_only.sql"));
  await db.exec(migr("20261113075500_spec036_mvp_winner_bell_idempotence.sql"));
});
beforeEach(async () => {
  await role("service_role");
  await db.exec("TRUNCATE public.notifications,public.session_mvp_votes,public.session_mvp_awards,public.session_participants,public.sessions CASCADE;");
  await db.query(
    `INSERT INTO public.sessions(id,host_id,status,end_at,mvp_voting_closes_at)
     VALUES($1,$2,'completed',now()-interval '4 days',now()-interval '2 days')`, [session,host]);
  await db.query(
    `INSERT INTO public.session_participants(session_id,user_id,status)
     VALUES($1,$2,'joined'),($1,$3,'joined'),($1,$4,'waitlist')`,
    [session,host,joined,waitlisted]);
});
afterAll(async () => { await db?.close(); });

describe("Spec036 A97 live-equivalent PostgreSQL MVP authority", () => {
  it("removes direct authenticated ballot writes but preserves scoped read and service writes",async()=>{
    const r=await db.query<{ name:string; can_insert:boolean; can_update:boolean; can_delete:boolean; can_select:boolean }>(`
      SELECT rolname::text name,
      has_table_privilege(rolname,'public.session_mvp_votes','INSERT') can_insert,
      has_table_privilege(rolname,'public.session_mvp_votes','UPDATE') can_update,
      has_table_privilege(rolname,'public.session_mvp_votes','DELETE') can_delete,
      has_table_privilege(rolname,'public.session_mvp_votes','SELECT') can_select
      FROM pg_roles WHERE rolname IN ('authenticated','anon','service_role') ORDER BY rolname`);
    for(const x of r.rows){
      if(x.name==="service_role") expect(x.can_insert).toBe(true);
      else {expect(x.can_insert).toBe(false);expect(x.can_update).toBe(false);expect(x.can_delete).toBe(false);}
      if(x.name==="authenticated") expect(x.can_select).toBe(true);
    }
  });
  it("rejects authenticated attempts to forge MVP winner or voting close date",async()=>{
    await role("authenticated");
    await expect(db.query("UPDATE public.sessions SET mvp_user_id=$1 WHERE id=$2",[joined,session]))
      .rejects.toThrow(/session_mvp_system_owned/);
    await expect(db.query("UPDATE public.sessions SET mvp_voting_closes_at=now()+interval '9 days' WHERE id=$1",[session]))
      .rejects.toThrow(/session_mvp_system_owned/);
    await expect(db.query("UPDATE public.sessions SET status='completed' WHERE id=$1",[session])).resolves.toBeTruthy();
  });
  it("denies legacy authenticated manual award creation but allows other honour categories",async()=>{
    await role("authenticated");
    await expect(db.query(
      "INSERT INTO public.session_mvp_awards(session_id,user_id,awarded_by,category) VALUES ($1,$2,$3,'mvp')",
      [session,joined,host]))
      .rejects.toThrow(/session_mvp_system_vote_only/);
    await db.query(
      "INSERT INTO public.session_mvp_awards(session_id,user_id,awarded_by,category) VALUES ($1,$2,$3,'sportsmanship')",
      [session,joined,host]);
    expect(await count("public.session_mvp_awards")).toBe(1);
  });
  it("requires service role and a closed window; refuses waitlisted nominees",async()=>{
    await role("authenticated");
    await expect(db.query("SELECT * FROM public.settle_session_mvp_atomic($1,$2)",[session,joined]))
      .rejects.toThrow(/service_role_required/);
    await role("service_role");
    await expect(db.query("SELECT * FROM public.settle_session_mvp_atomic($1,$2)",[session,waitlisted]))
      .rejects.toThrow(/invalid_mvp_nominee/);
    await db.query("UPDATE public.sessions SET mvp_voting_closes_at=now()+interval '2 days' WHERE id=$1",[session]);
    await expect(db.query("SELECT * FROM public.settle_session_mvp_atomic($1,$2)",[session,host]))
      .rejects.toThrow(/mvp_voting_not_closed/);
    expect(await count("public.session_mvp_awards")).toBe(0);
  });
  it("atomically resolves the joined non-host winner exactly once and preserves existing award",async()=>{
    const a=await db.query<{ settled:boolean; award_inserted:boolean; final_winner_user_id:string }>(
      "SELECT * FROM public.settle_session_mvp_atomic($1,$2)",[session,joined]);
    expect(a.rows[0]).toMatchObject({settled:true,award_inserted:true,final_winner_user_id:joined});
    expect(await count("public.session_mvp_awards")).toBe(1);
    const b=await db.query<{settled:boolean;award_inserted:boolean}>(
      "SELECT * FROM public.settle_session_mvp_atomic($1,$2)",[session,joined]);
    expect(b.rows[0]).toMatchObject({settled:false,award_inserted:false});
    expect(await count("public.session_mvp_awards")).toBe(1);
  });
  it("allows a joined playing host to win the same atomic system MVP award",async()=>{
    const result=await db.query<{ settled:boolean; award_inserted:boolean; final_winner_user_id:string }>(
      "SELECT * FROM public.settle_session_mvp_atomic($1,$2)",[session,host]);
    expect(result.rows[0]).toMatchObject({settled:true,award_inserted:true,final_winner_user_id:host});
    const award=await db.query<{user_id:string}>(
      "SELECT user_id FROM public.session_mvp_awards WHERE session_id=$1 AND category='mvp'",[session]);
    expect(award.rows).toEqual([{user_id:host}]);
    expect(await count("public.session_mvp_awards")).toBe(1);
  });
  it("still rejects an organiser-only host without joined or attended participation",async()=>{
    await db.query("DELETE FROM public.session_participants WHERE session_id=$1 AND user_id=$2",[session,host]);
    await expect(db.query("SELECT * FROM public.settle_session_mvp_atomic($1,$2)",[session,host]))
      .rejects.toThrow(/invalid_mvp_nominee/);
    expect(await count("public.session_mvp_awards")).toBe(0);
  });

  it("uniquely stores one official MVP bell per winner/session without affecting other notifications",async()=>{
    const link = "/sessions/" + session + "/review";
    const q = "INSERT INTO public.notifications(user_id,type,link) VALUES($1,$2,$3)";
    await db.query(q,[joined,"session_mvp_awarded",link]);
    await expect(db.query(q,[joined,"session_mvp_awarded",link]))
      .rejects.toThrow(/duplicate key/);
    await db.query(q,[joined,"session_mvp_awarded","/sessions/other/review"]);
    await db.query(q,[joined,"session_open",link]);
    await db.query(q,[host,"session_mvp_awarded",link]);
    expect(await count("public.notifications")).toBe(4);
  });
  it("rolls back the session resolved flag if inserting the award fails",async()=>{
    await db.exec(`
      CREATE OR REPLACE FUNCTION public.reject_test_mvp_award()
      RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.category='mvp' THEN RAISE EXCEPTION 'test_award_storage_failure'; END IF;
      RETURN NEW; END $$;
      CREATE TRIGGER reject_test_mvp_award BEFORE INSERT ON public.session_mvp_awards
      FOR EACH ROW EXECUTE FUNCTION public.reject_test_mvp_award();`);
    try {
      await expect(db.query("SELECT * FROM public.settle_session_mvp_atomic($1,$2)",[session,joined]))
        .rejects.toThrow(/test_award_storage_failure/);
      const row=await db.query<{mvp_resolved_at:string|null;mvp_user_id:string|null}>(
        "SELECT mvp_resolved_at,mvp_user_id FROM public.sessions WHERE id=$1",[session]);
      expect(row.rows[0]).toMatchObject({mvp_resolved_at:null,mvp_user_id:null});
      expect(await count("public.session_mvp_awards")).toBe(0);
    } finally {await db.exec("DROP TRIGGER IF EXISTS reject_test_mvp_award ON public.session_mvp_awards; DROP FUNCTION IF EXISTS public.reject_test_mvp_award()");}
  });
  it("refuses a pre-existing inconsistent award instead of rewriting historical winners",async()=>{
    await db.query(
      "INSERT INTO public.session_mvp_awards(session_id,user_id,awarded_by,category) VALUES($1,$2,$3,'mvp')",
      [session,waitlisted,host]);
    await expect(db.query("SELECT * FROM public.settle_session_mvp_atomic($1,$2)",[session,joined]))
      .rejects.toThrow(/legacy_mvp_award_conflict/);
    const r=await db.query<{resolved:boolean}>("SELECT mvp_resolved_at IS NOT NULL AS resolved FROM public.sessions WHERE id=$1",[session]);
    expect(r.rows[0].resolved).toBe(false);
  });
});
