import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const migration = readFileSync("supabase/migrations/20261113194000_spec036_split_halves_new_only.sql", "utf8");
const attestationMigration = readFileSync("supabase/migrations/20261113230000_spec036_split_halves_trusted_qr_attestation.sql", "utf8");
const HOST = "00000000-0000-4000-8000-000000000001";
const PLAYER = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000003";
const PLAYER2 = "00000000-0000-4000-8000-000000000004";
const FOOTBALL = "00000000-0000-4000-8000-000000000011";
const BADMINTON = "00000000-0000-4000-8000-000000000012";
const LEGACY = "00000000-0000-4000-8000-000000000099";
const EDITABLE = "00000000-0000-4000-8000-000000000088";

// A minimal stand-in for the pre-existing canonical RPCs and data types. The
// migration itself runs unmodified against disposable PostgreSQL/PGlite.
const fixture = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA storage;
CREATE TABLE storage.objects(bucket_id text NOT NULL,name text NOT NULL);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('test.user_id',true),'')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'authenticated'::text $$;
CREATE TYPE public.session_visibility AS ENUM ('public','private','club','unlisted');
CREATE TYPE public.session_status AS ENUM ('scheduled','live','cancelled','ended');
CREATE TYPE public.participant_status AS ENUM ('joined','waitlist','left','kicked','attended');
CREATE TYPE public.skill_level AS ENUM ('beginner','intermediate','advanced','pro');
CREATE TYPE public.app_role AS ENUM ('admin','super_admin');
CREATE TABLE public.sports(id uuid PRIMARY KEY,name text NOT NULL);
CREATE TABLE public.sessions(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),host_id uuid NOT NULL,
  title text NOT NULL DEFAULT 'Game',sport_id uuid REFERENCES public.sports(id),
  fee_cents integer NOT NULL DEFAULT 0,currency text NOT NULL DEFAULT 'MYR',
  visibility public.session_visibility NOT NULL DEFAULT 'public',
  status public.session_status NOT NULL DEFAULT 'scheduled',capacity int NOT NULL DEFAULT 24,
  start_at timestamptz NOT NULL DEFAULT '2099-11-25T14:00:00+08:00',
  recurrence_rule text,payment_qr_url text);
CREATE TABLE public.feature_flags(key text PRIMARY KEY,enabled boolean NOT NULL DEFAULT false);
INSERT INTO public.feature_flags(key,enabled) VALUES ('split_halves_hosting',false);
CREATE TABLE public.session_lineup_settings(
  session_id uuid PRIMARY KEY REFERENCES public.sessions(id),enabled boolean DEFAULT true);
CREATE TABLE public.session_participants(
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,status public.participant_status NOT NULL DEFAULT 'joined',
  PRIMARY KEY(session_id,user_id));
CREATE TABLE public.participant_payments(
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,amount_cents integer,method text NOT NULL DEFAULT 'upload',
  status text NOT NULL DEFAULT 'pending',PRIMARY KEY(session_id,user_id));
CREATE FUNCTION public.can_view_session(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public._place_lineup_spot(uuid,uuid,integer,text,text,boolean)
RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('ok',true) $$;
CREATE FUNCTION public.create_session_with_host_participant(
  _title text,_description text DEFAULT NULL,_sport_id uuid DEFAULT NULL,
  _club_id uuid DEFAULT NULL,_start_at timestamptz DEFAULT NULL,_end_at timestamptz DEFAULT NULL,
  _venue_name text DEFAULT NULL,_venue_address text DEFAULT NULL,
  _venue_type text DEFAULT 'outdoor',_lat double precision DEFAULT NULL,
  _lng double precision DEFAULT NULL,_capacity integer DEFAULT 10,
  _fee_cents integer DEFAULT 0,_currency text DEFAULT 'MYR',
  _visibility public.session_visibility DEFAULT 'public',_access text DEFAULT 'open',
  _min_skill public.skill_level DEFAULT NULL,_recurrence_rule text DEFAULT NULL,
  _game_template text DEFAULT NULL,_min_games_per_team integer DEFAULT NULL,
  _include_host boolean DEFAULT true,_gender text DEFAULT NULL,_play_format text DEFAULT NULL,
  _photographer boolean DEFAULT false,_payment_qr_url text DEFAULT NULL,
  _payment_qr_verified boolean DEFAULT false,_sport_settings jsonb DEFAULT '{}'
) RETURNS public.sessions LANGUAGE plpgsql AS $$
DECLARE v public.sessions;
BEGIN
  INSERT INTO public.sessions(host_id,title,sport_id,capacity,fee_cents,currency,visibility,start_at,payment_qr_url)
  VALUES (auth.uid(),_title,_sport_id,_capacity,_fee_cents,_currency,_visibility,
          coalesce(_start_at,'2099-11-25T14:00:00+08:00'::timestamptz),_payment_qr_url)
  RETURNING * INTO v;
  IF _include_host THEN INSERT INTO public.session_participants(session_id,user_id)
    VALUES (v.id,auth.uid()); END IF;
  RETURN v;
END; $$;
CREATE FUNCTION public.join_session(_session_id uuid) RETURNS public.participant_status
LANGUAGE plpgsql AS $$
DECLARE v_uid uuid:=auth.uid();v_status public.participant_status;v_cap int;v_count int;
BEGIN
  SELECT capacity INTO v_cap FROM public.sessions WHERE id=_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_NOT_FOUND'; END IF;
  SELECT status INTO v_status FROM public.session_participants
   WHERE session_id=_session_id AND user_id=v_uid;
  IF v_status::text='kicked' THEN RAISE EXCEPTION 'KICKED'; END IF;
  IF v_status::text IN ('joined','attended','waitlist') THEN RETURN v_status; END IF;
  SELECT count(*) INTO v_count FROM public.session_participants WHERE
    session_id=_session_id AND status='joined';
  v_status := CASE WHEN v_count < v_cap THEN 'joined'::public.participant_status
                   ELSE 'waitlist'::public.participant_status END;
  INSERT INTO public.session_participants(session_id,user_id,status)
    VALUES (_session_id,v_uid,v_status)
    ON CONFLICT(session_id,user_id) DO UPDATE SET status=excluded.status;
  RETURN v_status;
END; $$;
INSERT INTO public.sports(id,name) VALUES
 ('00000000-0000-4000-8000-000000000011','Football'),
 ('00000000-0000-4000-8000-000000000012','Badminton');
SELECT set_config('test.user_id','00000000-0000-4000-8000-000000000001',false);
INSERT INTO public.sessions(id,host_id,title,sport_id,fee_cents)
 VALUES ('00000000-0000-4000-8000-000000000099',
         '00000000-0000-4000-8000-000000000001',
         'Legacy','00000000-0000-4000-8000-000000000011',1800);
INSERT INTO public.sessions(id,host_id,title,sport_id,fee_cents,payment_qr_url)
 VALUES ('00000000-0000-4000-8000-000000000088',
         '00000000-0000-4000-8000-000000000001',
         'Editable','00000000-0000-4000-8000-000000000011',1800,
         'https://example.com/reusable-static-qr.png');
INSERT INTO public.session_lineup_settings(session_id)
 VALUES ('00000000-0000-4000-8000-000000000088');
INSERT INTO public.session_participants(session_id,user_id)
 VALUES ('00000000-0000-4000-8000-000000000088',
         '00000000-0000-4000-8000-000000000001');
`;

const newSessionData = {
  title:"A102 QA",sport_id:FOOTBALL,start_at:"2099-11-25T14:00:00+08:00",
  end_at:"2099-11-25T15:30:00+08:00",
  capacity:24,fee_cents:1800,currency:"MYR",visibility:"public",
  include_host:true,payment_qr_url:"https://example.com/host-qr.png",
};
const tiers3 = {"1":700,"2":1300,"3":1800};
function createCertificateRequest(p_data: typeof newSessionData = newSessionData): string {
  return JSON.stringify({
    p_data,p_halves_count:3,p_segment_minutes_note:25,p_tiers_cents:tiers3,
  });
}
function editCertificateRequest(session: string): string {
  return JSON.stringify({
    p_session_id:session,p_halves_count:3,p_segment_minutes_note:25,p_tiers_cents:tiers3,
  });
}
let db: PGlite;
let sessionId = "";

describe("A102 migration — disposable PostgreSQL, no production writes", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(fixture);
    await db.exec(migration);
    await db.exec(attestationMigration);
  }, 60_000);
  afterAll(async () => { await db?.close(); });

  it("keeps raw create/edit denied but permits authenticated package joining only after QR attestation migration", async () => {
    for (const signature of [
      "public.create_session_with_split_halves(jsonb,smallint,smallint,jsonb)",
      "public.update_session_split_halves(uuid,smallint,smallint,jsonb)",
    ]) {
      const r = await db.query(
        "SELECT has_function_privilege('authenticated',$1,'EXECUTE') AS allowed",[signature]);
      expect(r.rows[0]).toEqual({allowed:false});
    }
    for (const signature of [
      "public.join_session_split_halves(uuid,smallint)",
      "public.join_and_claim_split_halves_spot(uuid,integer,text,smallint)",
    ]) {
      const permitted = await db.query(
        "SELECT has_function_privilege('authenticated',$1,'EXECUTE') AS allowed", [signature]);
      const anon = await db.query(
        "SELECT has_function_privilege('anon',$1,'EXECUTE') AS allowed", [signature]);
      expect(permitted.rows[0]).toEqual({allowed:true});
      expect(anon.rows[0]).toEqual({allowed:false});
    }
    const r = await db.query(
      "SELECT has_function_privilege('authenticated','public.get_session_split_halves_badges(uuid)','EXECUTE') AS allowed");
    expect(r.rows[0]).toEqual({allowed:true});
  });
  it("never backfills or reprices existing football sessions", async () => {
    const config = await db.query("SELECT count(*)::int AS total FROM public.session_split_halves");
    expect(config.rows[0]).toEqual({total:0});
    const old = await db.query("SELECT fee_cents FROM public.sessions WHERE id=$1", [LEGACY]);
    expect(old.rows[0]).toEqual({fee_cents:1800});
  });
  it("rejects missing-full, duplicate-like keys, mixed free/paid, fractional and negative prices", async () => {
    for (const tiers of [
      {"1":700},{"1":0,"3":1800},{"1":700,"3":1800.5},
      {"1":-1,"3":1800},{"1":700,"9":1800},
    ]) {
      const r=await db.query("SELECT public.validate_split_halves_tiers(3,$1::jsonb) AS valid",[JSON.stringify(tiers)]);
      expect(r.rows[0]).toEqual({valid:false});
    }
    const okay=await db.query("SELECT public.validate_split_halves_tiers(3,$1::jsonb) AS valid",
      [JSON.stringify({"1":700,"2":1300,"3":1800})]);
    expect(okay.rows[0]).toEqual({valid:true});
  });
  it("only creates Football/Futsal mode; sets host full-match selection atomically", async () => {
    await expect(db.query(
      "SELECT (public.create_session_with_split_halves($1::jsonb,3::smallint,25::smallint,$2::jsonb)).id",
      [JSON.stringify(newSessionData),JSON.stringify({"1":700,"2":1300,"3":1800})],
    )).rejects.toThrow(/SPLIT_HALVES_HOSTING_DISABLED/);
    await db.query("UPDATE public.feature_flags SET enabled=true WHERE key='split_halves_hosting'");
    await expect(db.query("SELECT (public.create_session_with_split_halves($1::jsonb,3::smallint,25::smallint,$2::jsonb)).id",[
      JSON.stringify({...newSessionData,sport_id:BADMINTON}),JSON.stringify({"1":700,"2":1300,"3":1800}),
    ])).rejects.toThrow(/SPORT_NOT_SUPPORTED/);
    const created=await db.query<{id:string}>(
      "SELECT (public.create_session_with_split_halves($1::jsonb,3::smallint,25::smallint,$2::jsonb)).id AS id",[
        JSON.stringify(newSessionData),JSON.stringify({"1":700,"2":1300,"3":1800}),
    ]);
    sessionId=created.rows[0].id;
    await db.query("INSERT INTO public.session_lineup_settings(session_id) VALUES ($1)",[sessionId]);
    const full=await db.query("SELECT halves_selected,amount_cents_snapshot FROM public.session_split_halves_bookings WHERE session_id=$1",[sessionId]);
    expect(full.rows[0]).toMatchObject({halves_selected:3,amount_cents_snapshot:1800});
  });
  it("locks verified host QR upload bytes during pending proof and after a session uses them", async () => {
    const filePath = HOST + "/qr-1763040000000.png";
    const url = "https://project.supabase.co/storage/v1/object/sign/manual-payments/" + filePath + "?token=example";
    const before = await db.query("SELECT public.split_halves_qr_path_is_locked($1) AS locked",[filePath]);
    expect(before.rows[0]).toEqual({locked:false});
    await db.query(
      "INSERT INTO public.session_split_halves_attestations(actor_user_id,action,payment_qr_url,full_amount_cents,verified_qr_sha256,request_args) VALUES ($1,'create',$2,1800,$3,'{}')",
      [HOST,url,"a".repeat(64)],
    );
    const during = await db.query("SELECT public.split_halves_qr_path_is_locked($1) AS locked",[filePath]);
    expect(during.rows[0]).toEqual({locked:true});
    const unrelated = await db.query("SELECT public.split_halves_qr_path_is_locked($1) AS locked",[HOST+"/receipt.png"]);
    expect(unrelated.rows[0]).toEqual({locked:false});
    const policies=await db.query(
      "SELECT policyname,permissive FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'split halves verified qr%' ORDER BY policyname");
    expect(policies.rows).toHaveLength(2);
    expect(policies.rows.every((row:any)=> row.permissive==='RESTRICTIVE')).toBe(true);
  });
  it("denies authenticated certificate writes and old unverified RPC access", async () => {
    const noInsert = await db.query(
      "SELECT has_table_privilege('authenticated','public.session_split_halves_attestations','INSERT') AS granted"
    );
    expect(noInsert.rows[0]).toEqual({granted:false});
    const noSelect = await db.query(
      "SELECT has_table_privilege('authenticated','public.session_split_halves_attestations','SELECT') AS granted"
    );
    expect(noSelect.rows[0]).toEqual({granted:false});
    const checkedCreate = await db.query(
      "SELECT has_function_privilege('authenticated','public.create_session_with_split_halves_attested(jsonb,smallint,smallint,jsonb,uuid)','EXECUTE') AS granted"
    );
    expect(checkedCreate.rows[0]).toEqual({granted:true});
    const checkedEdit = await db.query(
      "SELECT has_function_privilege('authenticated','public.update_session_split_halves_attested(uuid,smallint,smallint,jsonb,uuid)','EXECUTE') AS granted"
    );
    expect(checkedEdit.rows[0]).toEqual({granted:true});
  });
  it("requires a matching host/action/URL/price certificate and consumes it once", async () => {
    const tiers = JSON.stringify({"1":700,"2":1300,"3":1800});
    const cert = await db.query<{id:string}>(
      "INSERT INTO public.session_split_halves_attestations(actor_user_id,action,payment_qr_url,full_amount_cents,verified_qr_sha256,request_args) VALUES ($1,'create',$2,1800,$3,$4::jsonb) RETURNING id",
      [HOST,newSessionData.payment_qr_url,"a".repeat(64),createCertificateRequest()],
    );
    const id=cert.rows[0].id;
    await db.query("SELECT set_config('test.user_id',$1,false)",[OTHER]);
    await expect(db.query(
      "SELECT (public.create_session_with_split_halves_attested($1::jsonb,3::smallint,25::smallint,$2::jsonb,$3::uuid)).id",
      [JSON.stringify(newSessionData),tiers,id],
    )).rejects.toThrow(/SPLIT_HALVES_QR_ATTESTATION_REQUIRED/);
    await db.query("SELECT set_config('test.user_id',$1,false)",[HOST]);
    await expect(db.query(
      "SELECT (public.create_session_with_split_halves_attested($1::jsonb,3::smallint,25::smallint,$2::jsonb,$3::uuid)).id",
      [JSON.stringify({...newSessionData,payment_qr_url:"https://wrong.example/qr.png"}),tiers,id],
    )).rejects.toThrow(/SPLIT_HALVES_QR_ATTESTATION_REQUIRED/);
    await expect(db.query(
      "SELECT (public.create_session_with_split_halves_attested($1::jsonb,3::smallint,25::smallint,$2::jsonb,$3::uuid)).id",
      [JSON.stringify(newSessionData),JSON.stringify({"1":700,"2":1300,"3":1900}),id],
    )).rejects.toThrow(/SPLIT_HALVES_QR_ATTESTATION_REQUIRED/);
    // A valid QR certificate is not permission to alter other creation
    // fields after server host-limit/hooks validation has completed.
    await expect(db.query(
      "SELECT (public.create_session_with_split_halves_attested($1::jsonb,3::smallint,25::smallint,$2::jsonb,$3::uuid)).id",
      [JSON.stringify({...newSessionData,title:"Bypass server checks"}),tiers,id],
    )).rejects.toThrow(/SPLIT_HALVES_QR_ATTESTATION_REQUIRED/);
    const made = await db.query<{id:string}>(
      "SELECT (public.create_session_with_split_halves_attested($1::jsonb,3::smallint,25::smallint,$2::jsonb,$3::uuid)).id AS id",
      [JSON.stringify(newSessionData),tiers,id],
    );
    expect(made.rows[0].id).toMatch(/^[0-9a-f-]{36}$/);
    const consumed = await db.query("SELECT count(*)::int AS n FROM public.session_split_halves_attestations WHERE id=$1",[id]);
    expect(consumed.rows[0]).toEqual({n:0});
    await expect(db.query(
      "SELECT (public.create_session_with_split_halves_attested($1::jsonb,3::smallint,25::smallint,$2::jsonb,$3::uuid)).id",
      [JSON.stringify(newSessionData),tiers,id],
    )).rejects.toThrow(/SPLIT_HALVES_QR_ATTESTATION_REQUIRED/);
  });
  it("expires certificates; failed canonical create rolls consumption back atomically", async () => {
    const tiers=JSON.stringify({"1":700,"2":1300,"3":1800});
    const expired = await db.query<{id:string}>(
      "INSERT INTO public.session_split_halves_attestations(actor_user_id,action,payment_qr_url,full_amount_cents,verified_qr_sha256,request_args,expires_at) VALUES ($1,'create',$2,1800,$3,$4::jsonb,now()-interval '1 second') RETURNING id",
      [HOST,newSessionData.payment_qr_url,"b".repeat(64),createCertificateRequest()],
    );
    await expect(db.query(
      "SELECT (public.create_session_with_split_halves_attested($1::jsonb,3::smallint,25::smallint,$2::jsonb,$3::uuid)).id",
      [JSON.stringify(newSessionData),tiers,expired.rows[0].id],
    )).rejects.toThrow(/SPLIT_HALVES_QR_ATTESTATION_REQUIRED/);
    const badData = {...newSessionData,sport_id:BADMINTON};
    const cert=await db.query<{id:string}>(
      "INSERT INTO public.session_split_halves_attestations(actor_user_id,action,payment_qr_url,full_amount_cents,verified_qr_sha256,request_args) VALUES ($1,'create',$2,1800,$3,$4::jsonb) RETURNING id",
      [HOST,newSessionData.payment_qr_url,"c".repeat(64),createCertificateRequest(badData)],
    );
    await expect(db.query(
      "SELECT (public.create_session_with_split_halves_attested($1::jsonb,3::smallint,25::smallint,$2::jsonb,$3::uuid)).id",
      [JSON.stringify(badData),tiers,cert.rows[0].id],
    )).rejects.toThrow(/SPLIT_HALVES_SPORT_NOT_SUPPORTED/);
    const afterFailure=await db.query("SELECT count(*)::int AS n FROM public.session_split_halves_attestations WHERE id=$1",[cert.rows[0].id]);
    expect(afterFailure.rows[0]).toEqual({n:1});
    await expect(db.query(
      "SELECT (public.create_session_with_split_halves_attested($1::jsonb,3::smallint,25::smallint,$2::jsonb,$3::uuid)).id",
      [JSON.stringify(badData),tiers,cert.rows[0].id],
    )).rejects.toThrow(/SPLIT_HALVES_SPORT_NOT_SUPPORTED/);
    const afterRetry=await db.query("SELECT count(*)::int AS n FROM public.session_split_halves_attestations WHERE id=$1",[cert.rows[0].id]);
    expect(afterRetry.rows[0]).toEqual({n:1});
  });
  it("allows safe existing-session enable/edit/disable before a player joins", async () => {
    const tiers = JSON.stringify({"1":700,"2":1300,"3":1800});
    const on = await db.query(
      "SELECT public.update_session_split_halves($1::uuid,3::smallint,25::smallint,$2::jsonb) AS enabled",
      [EDITABLE,tiers]);
    expect(on.rows[0]).toEqual({enabled:true});
    const chosen = await db.query("SELECT halves_selected,amount_cents_snapshot FROM public.session_split_halves_bookings WHERE session_id=$1",[EDITABLE]);
    expect(chosen.rows[0]).toMatchObject({halves_selected:3,amount_cents_snapshot:1800});
    const price = await db.query("SELECT fee_cents FROM public.sessions WHERE id=$1",[EDITABLE]);
    expect(price.rows[0]).toEqual({fee_cents:1800});
    await db.query(
      "SELECT public.update_session_split_halves($1::uuid,4::smallint,20::smallint,$2::jsonb)",
      [EDITABLE,JSON.stringify({"1":700,"2":1200,"3":1500,"4":1900})]);
    const changed = await db.query("SELECT fee_cents FROM public.sessions WHERE id=$1",[EDITABLE]);
    expect(changed.rows[0]).toEqual({fee_cents:1900});
    const off = await db.query("SELECT public.update_session_split_halves($1::uuid,NULL,NULL,NULL) AS enabled",[EDITABLE]);
    expect(off.rows[0]).toEqual({enabled:false});
    const untouched = await db.query("SELECT fee_cents FROM public.sessions WHERE id=$1",[EDITABLE]);
    // Disabling restores the original full-match flat fee rather than changing price.
    expect(untouched.rows[0]).toEqual({fee_cents:1900});
  });
  it("attested edits bind host/session/QR/fee and leave legacy editor ungranted", async () => {
    await db.query("SELECT set_config('test.user_id',$1,false)",[HOST]);
    const tierText=JSON.stringify({"1":700,"2":1300,"3":1800});
    const check=await db.query(
      "SELECT has_function_privilege('authenticated','public.update_session_split_halves(uuid,smallint,smallint,jsonb)','EXECUTE') AS granted");
    expect(check.rows[0]).toEqual({granted:false});
    const issue=async (session:string, amount:number) => {
      const cert=await db.query<{id:string}>(
        "INSERT INTO public.session_split_halves_attestations(actor_user_id,action,session_id,payment_qr_url,full_amount_cents,verified_qr_sha256,request_args) VALUES ($1,'edit',$2,$3,$4,$5,$6::jsonb) RETURNING id",
        [HOST,session,"https://example.com/reusable-static-qr.png",amount,"f".repeat(64),editCertificateRequest(session)],
      );
      return cert.rows[0].id;
    };
    const wrong=await issue(LEGACY,1800);
    await expect(db.query(
      "SELECT public.update_session_split_halves_attested($1::uuid,3::smallint,25::smallint,$2::jsonb,$3::uuid)",
      [EDITABLE,tierText,wrong],
    )).rejects.toThrow(/SPLIT_HALVES_QR_ATTESTATION_REQUIRED/);
    const good=await issue(EDITABLE,1800);
    const changed=await db.query(
      "SELECT public.update_session_split_halves_attested($1::uuid,3::smallint,25::smallint,$2::jsonb,$3::uuid) AS enabled",
      [EDITABLE,tierText,good],
    );
    expect(changed.rows[0]).toEqual({enabled:true});
    const certConsumed=await db.query("SELECT count(*)::int AS n FROM public.session_split_halves_attestations WHERE id=$1",[good]);
    expect(certConsumed.rows[0]).toEqual({n:0});
    const guest = await db.query(
      "SELECT fee_cents FROM public.sessions WHERE id=$1",[EDITABLE]);
    expect(guest.rows[0]).toEqual({fee_cents:1800});
  });
  it("blocks unpriced legacy join; snapshots a 2H choice and prevents switching after joining", async () => {
    await db.query("SELECT set_config('test.user_id',$1,false)",[PLAYER]);
    await expect(db.query("SELECT public.join_session($1::uuid)",[sessionId])).rejects.toThrow(/SPLIT_HALVES_CHOICE_REQUIRED/);
    const joined=await db.query("SELECT public.join_session_split_halves($1::uuid,2::smallint) AS status",[sessionId]);
    expect(joined.rows[0]).toEqual({status:"joined"});
    const selected=await db.query("SELECT halves_selected,amount_cents_snapshot FROM public.session_split_halves_bookings WHERE session_id=$1 AND user_id=$2",[sessionId,PLAYER]);
    expect(selected.rows[0]).toMatchObject({halves_selected:2,amount_cents_snapshot:1300});
    await expect(db.query("SELECT public.join_session_split_halves($1::uuid,1::smallint)",[sessionId])).rejects.toThrow(/CHOICE_LOCKED/);
    const repeat=await db.query("SELECT public.join_session_split_halves($1::uuid,2::smallint) AS status",[sessionId]);
    expect(repeat.rows[0]).toEqual({status:"joined"});
  });
  it("executes the canonical split package join as authenticated JWT role, never anonymous", async () => {
    await db.query("SELECT set_config('test.user_id',$1,false)",[PLAYER2]);
    await db.exec("SET ROLE authenticated;");
    try {
      const joined=await db.query(
        "SELECT public.join_session_split_halves($1::uuid,1::smallint) AS status",[sessionId]);
      expect(joined.rows[0]).toEqual({status:"joined"});
    } finally {
      await db.exec("RESET ROLE;");
    }
    const booking=await db.query(
      "SELECT halves_selected, amount_cents_snapshot FROM public.session_split_halves_bookings WHERE session_id=$1 AND user_id=$2",
      [sessionId,PLAYER2]);
    expect(booking.rows[0]).toEqual({halves_selected:1, amount_cents_snapshot:700});
    // Keep this fixture isolated: clean up the test-only fourth player
    // so the following private-roster assertions retain their original scope.
    await db.query("DELETE FROM public.session_participants WHERE session_id=$1 AND user_id=$2",
      [sessionId,PLAYER2]);
    // An anonymous JWT has no EXECUTE privilege on either player join RPC.
    for(const signature of [
      "public.join_session_split_halves(uuid,smallint)",
      "public.join_and_claim_split_halves_spot(uuid,integer,text,smallint)",
    ]) {
      const acl=await db.query("SELECT has_function_privilege('anon',$1,'EXECUTE') AS ok",[signature]);
      expect(acl.rows[0]).toEqual({ok:false});
    }
  });

  it("locks package prices after joining but allows information-only minutes changes", async () => {
    await db.query("SELECT set_config('test.user_id',$1,false)",[HOST]);
    await expect(db.query(
      "SELECT public.update_session_split_halves($1::uuid,3::smallint,25::smallint,$2::jsonb)",
      [sessionId,JSON.stringify({"1":800,"2":1300,"3":1800})],
    )).rejects.toThrow(/SPLIT_HALVES_LOCKED_AFTER_JOIN_OR_PAYMENT/);
    await expect(db.query(
      "SELECT public.update_session_split_halves($1::uuid,NULL,NULL,NULL)",[sessionId],
    )).rejects.toThrow(/SPLIT_HALVES_LOCKED_AFTER_JOIN_OR_PAYMENT/);
    const notes = await db.query(
      "SELECT public.update_session_split_halves($1::uuid,3::smallint,30::smallint,$2::jsonb) AS enabled",
      [sessionId,JSON.stringify({"1":700,"2":1300,"3":1800})]);
    expect(notes.rows[0]).toEqual({enabled:true});
    const oldFee = await db.query("SELECT fee_cents FROM public.sessions WHERE id=$1",[sessionId]);
    expect(oldFee.rows[0]).toEqual({fee_cents:1800});
    await db.query("SELECT set_config('test.user_id',$1,false)",[PLAYER]);
  });
  it("rejects bypass attempts through standard session fee and QR editors", async () => {
    await db.query("SELECT set_config('test.user_id',$1,false)",[HOST]);
    await expect(db.query(
      "UPDATE public.sessions SET fee_cents=999 WHERE id=$1",[sessionId]
    )).rejects.toThrow(/SPLIT_HALVES_EDIT_PACKAGES_INSTEAD/);
    await expect(db.query(
      "UPDATE public.sessions SET payment_qr_url='https://evil.example.com/qr' WHERE id=$1",[sessionId]
    )).rejects.toThrow(/SPLIT_HALVES_QR_LOCKED_UNTIL_DISABLED/);
    const settled = await db.query("SELECT fee_cents,payment_qr_url FROM public.sessions WHERE id=$1",[sessionId]);
    expect(settled.rows[0]).toMatchObject({
      fee_cents:1800,payment_qr_url:newSessionData.payment_qr_url,
    });
    // The same legacy edit remains allowed: no mode row exists there.
    await db.query("UPDATE public.sessions SET fee_cents=1700 WHERE id=$1",[LEGACY]);
    const old = await db.query("SELECT fee_cents FROM public.sessions WHERE id=$1",[LEGACY]);
    expect(old.rows[0]).toEqual({fee_cents:1700});
  });
  it("overrides fake amounts on receipt insert and update using the committed package", async () => {
    const inserted=await db.query("INSERT INTO public.participant_payments(session_id,user_id,amount_cents) VALUES ($1,$2,9999) RETURNING amount_cents",[sessionId,PLAYER]);
    expect(inserted.rows[0]).toEqual({amount_cents:1300});
    const updated=await db.query("UPDATE public.participant_payments SET amount_cents=1 WHERE session_id=$1 AND user_id=$2 RETURNING amount_cents",[sessionId,PLAYER]);
    expect(updated.rows[0]).toEqual({amount_cents:1300});
  });
  it("keeps public session player identities private from strangers and guests", async () => {
    await db.query("SELECT set_config('test.user_id',$1,false)",[OTHER]);
    const strangers = await db.query("SELECT user_id,halves_selected FROM public.get_session_split_halves_badges($1::uuid)", [sessionId]);
    expect(strangers.rows).toEqual([]);
    await db.query("SELECT set_config('test.user_id','',false)");
    const guests = await db.query("SELECT user_id,halves_selected FROM public.get_session_split_halves_badges($1::uuid)", [sessionId]);
    expect(guests.rows).toEqual([]);
    await db.query("SELECT set_config('test.user_id',$1,false)",[PLAYER]);
    const joined = await db.query("SELECT user_id,halves_selected FROM public.get_session_split_halves_badges($1::uuid)", [sessionId]);
    expect(joined.rows).toHaveLength(2);
  });
  it("keeps old standard-join and flat-fee payment behavior unchanged", async () => {
    await db.query("SELECT set_config('test.user_id',$1,false)",[OTHER]);
    const joined=await db.query("SELECT public.join_session($1::uuid) AS status",[LEGACY]);
    expect(joined.rows[0]).toEqual({status:"joined"});
    const paid=await db.query("INSERT INTO public.participant_payments(session_id,user_id,amount_cents) VALUES ($1,$2,1234) RETURNING amount_cents",[LEGACY,OTHER]);
    expect(paid.rows[0]).toEqual({amount_cents:1234});
  });
});
