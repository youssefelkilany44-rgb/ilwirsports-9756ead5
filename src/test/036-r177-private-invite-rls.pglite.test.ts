import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const migration = readFileSync("supabase/migrations/20261116231000_spec036_r177_private_invite_rls.sql","utf8");
const U = {
 host: "00000000-0000-4000-8000-000000000101",
 requester: "00000000-0000-4000-8000-000000000102",
 approved: "00000000-0000-4000-8000-000000000103",
 joined: "00000000-0000-4000-8000-000000000104",
 invitee: "00000000-0000-4000-8000-000000000105",
 outsider: "00000000-0000-4000-8000-000000000106",
 redeemer: "00000000-0000-4000-8000-000000000107",
 tokenGuest: "00000000-0000-4000-8000-000000000108",
};
const S = {
 private: "00000000-0000-4000-8000-000000000201",
 public: "00000000-0000-4000-8000-000000000202",
};
const privateId=S.private, hostId=U.host;
const setup = `
CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT NULLIF(current_setting('test.user_id',true),'')::uuid $$;
CREATE TYPE public.app_role AS ENUM('admin','member');
CREATE TYPE public.session_visibility AS ENUM('public','private');
CREATE TYPE public.session_status AS ENUM('scheduled','cancelled');
CREATE TABLE public.sessions(
 id uuid PRIMARY KEY,host_id uuid NOT NULL,visibility session_visibility NOT NULL,status session_status NOT NULL
);
CREATE TABLE public.session_participants(session_id uuid,user_id uuid,status text,PRIMARY KEY(session_id,user_id));
CREATE TABLE public.session_access_requests(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 session_id uuid NOT NULL REFERENCES public.sessions(id),
 user_id uuid NOT NULL,status text NOT NULL DEFAULT 'pending',
 message text,decided_at timestamptz,decided_by uuid,
 UNIQUE(session_id,user_id)
);
CREATE TABLE public.session_invites(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),session_id uuid NOT NULL REFERENCES public.sessions(id),
 created_by uuid NOT NULL, invited_user_id uuid,
 token text,expires_at timestamptz,revoked_at timestamptz,
 used_count int NOT NULL DEFAULT 0,last_used_at timestamptz,revoked_by uuid
);
CREATE TABLE public.session_invite_joins(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),invite_id uuid NOT NULL REFERENCES public.session_invites(id),
 session_id uuid NOT NULL REFERENCES public.sessions(id),user_id uuid NOT NULL,
 UNIQUE(invite_id,user_id)
);
CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT false $$;
CREATE FUNCTION public.is_session_host(_sid uuid,_uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public
AS $$ SELECT EXISTS(SELECT 1 FROM public.sessions WHERE id=_sid AND host_id=_uid) $$;
CREATE FUNCTION public.is_session_participant(_sid uuid,_uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public
AS $$ SELECT EXISTS(SELECT 1 FROM public.session_participants
 WHERE session_id=_sid AND user_id=_uid AND status IN('joined','waitlist','attended')) $$;
CREATE FUNCTION public.has_session_invite(_sid uuid,_uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public
AS $$ SELECT EXISTS(SELECT 1 FROM public.session_invites
 WHERE session_id=_sid AND invited_user_id=_uid AND revoked_at IS NULL
 AND (expires_at IS NULL OR expires_at>now())) $$;
CREATE FUNCTION public.can_view_session(_session_id uuid,_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.sessions s WHERE s.id=_session_id AND (
 (s.visibility='public'::public.session_visibility AND s.status<>'cancelled'::public.session_status)
 OR s.host_id=_user_id OR public.is_session_participant(s.id,_user_id)
 OR public.has_session_invite(s.id,_user_id)
 OR EXISTS(SELECT 1 FROM public.session_access_requests ar WHERE ar.session_id=s.id
 AND ar.user_id=_user_id AND ar.status IN('pending','approved')))) $$;
INSERT INTO public.sessions VALUES
 ('${privateId}','${hostId}','private','scheduled'),
 ('${S.public}','${hostId}','public','scheduled');
INSERT INTO public.session_access_requests(session_id,user_id,status) VALUES
 ('${privateId}','${U.requester}','pending'),
 ('${privateId}','${U.approved}','approved');
INSERT INTO public.session_participants VALUES ('${privateId}','${U.joined}','joined');
INSERT INTO public.session_invites(session_id,created_by,invited_user_id,token)
VALUES ('${privateId}','${hostId}','${U.invitee}',NULL),
('${privateId}','${hostId}',NULL,'host-issued-token');
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_access_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_invite_joins ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.sessions,public.session_participants,public.session_access_requests,
 public.session_invites,public.session_invite_joins TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public,auth TO authenticated;
CREATE POLICY "sessions read authenticated" ON public.sessions FOR SELECT TO authenticated
USING(public.can_view_session(id,auth.uid()));
CREATE POLICY "access_requests read relevant" ON public.session_access_requests FOR SELECT TO authenticated
USING(user_id=auth.uid() OR public.is_session_host(session_id,auth.uid()));
CREATE POLICY "access_requests insert own" ON public.session_access_requests FOR INSERT TO authenticated
WITH CHECK(user_id=auth.uid());
CREATE POLICY "access_requests update requester or host" ON public.session_access_requests FOR UPDATE TO authenticated
USING(user_id=auth.uid() OR public.is_session_host(session_id,auth.uid()) OR public.has_role(auth.uid(),'admin'::public.app_role))
WITH CHECK(user_id=auth.uid() OR public.is_session_host(session_id,auth.uid()) OR public.has_role(auth.uid(),'admin'::public.app_role));
CREATE POLICY "session_invites read relevant" ON public.session_invites FOR SELECT TO authenticated
USING(invited_user_id=auth.uid() OR public.is_session_host(session_id,auth.uid()));
CREATE POLICY "session_invites insert host" ON public.session_invites FOR INSERT TO authenticated
WITH CHECK(public.is_session_host(session_id,auth.uid()) OR invited_user_id=auth.uid() OR public.has_role(auth.uid(),'admin'::public.app_role));
CREATE POLICY "session_invites update host" ON public.session_invites FOR UPDATE TO authenticated
USING(public.is_session_host(session_id,auth.uid()) OR invited_user_id=auth.uid() OR public.has_role(auth.uid(),'admin'::public.app_role))
WITH CHECK(public.is_session_host(session_id,auth.uid()) OR invited_user_id=auth.uid() OR public.has_role(auth.uid(),'admin'::public.app_role));
CREATE POLICY "sij_insert_self" ON public.session_invite_joins FOR INSERT TO authenticated
WITH CHECK(auth.uid()=user_id);
-- Model the current production SECURITY DEFINER redeem RPC to prove it still
-- bypasses ordinary client INSERT restrictions after verified token redemption.
CREATE FUNCTION public.redeem_session_invite(_token text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE
 _sid uuid;
 _iid uuid;
 _uid uuid := auth.uid();
BEGIN
 IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
 SELECT id,session_id INTO _iid,_sid FROM public.session_invites
 WHERE token=_token AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())
 LIMIT 1;
 IF _sid IS NULL THEN RAISE EXCEPTION 'Invalid or expired invite'; END IF;
 INSERT INTO public.session_invites(session_id,created_by,invited_user_id)
 VALUES(_sid,_uid,_uid) ON CONFLICT DO NOTHING;
 UPDATE public.session_invites SET used_count=used_count+1,last_used_at=now() WHERE token=_token;
 INSERT INTO public.session_invite_joins(invite_id,session_id,user_id)
 VALUES(_iid,_sid,_uid) ON CONFLICT (invite_id,user_id) DO NOTHING;
 RETURN _sid;
END
$fn$;
`;

let db:PGlite;
async function asUser<T>(uid:string,run:()=>Promise<T>):Promise<T> {
 await db.query("SELECT set_config('test.user_id',$1,false)",[uid]);
 await db.exec("SET ROLE authenticated");
 try { return await run(); } finally { await db.exec("RESET ROLE"); }
}
async function rows(sql:string) {return (await db.query<Record<string,unknown>>(sql)).rows;}
describe("R177 actual Postgres RLS private session authorization",()=>{
 beforeAll(async()=>{
  db=new PGlite();
  await db.exec(setup);
  await db.exec(migration);
 },60000);
 afterAll(async()=>{await db?.close();});

 it("does not treat a pending request as permission, while host/approved/real joined/valid invite remain allowed",async()=>{
  const query=(u:string,s=S.private)=>asUser(u,()=>rows(`SELECT public.can_view_session('${s}'::uuid,auth.uid()) AS allowed`));
  expect((await query(U.requester))[0].allowed).toBe(false);
  expect((await query(U.outsider))[0].allowed).toBe(false);
  expect((await query(U.approved))[0].allowed).toBe(true);
  expect((await query(U.joined))[0].allowed).toBe(true);
  expect((await query(U.invitee))[0].allowed).toBe(true);
  expect((await query(U.host))[0].allowed).toBe(true);
  expect((await query(U.outsider,S.public))[0].allowed).toBe(true);
 });
 it("rejects a requester-provided preapproved INSERT but permits a normal pending request",async()=>{
  const insert=(status:string)=>asUser(U.outsider,()=>db.query<{status:string}>(
   "INSERT INTO public.session_access_requests(session_id,user_id,status) VALUES($1,$2,$3) RETURNING status",
   [S.private,U.outsider,status]));
  await expect(insert("approved")).rejects.toThrow(/row-level security|policy/i);
  expect((await insert("pending")).rows[0].status).toBe("pending");
 });
 it("requester cannot approve self; requester may cancel pending and re-request",async()=>{
  const update=(status:string)=>asUser(U.outsider,()=>db.query<{status:string}>(
   "UPDATE public.session_access_requests SET status=$1 WHERE user_id=$2 RETURNING status",
   [status,U.outsider]));
  await expect(update("approved")).rejects.toThrow(/row-level security|policy/i);
  expect((await update("cancelled")).rows[0].status).toBe("cancelled");
  expect((await update("pending")).rows[0].status).toBe("pending");
 });
 it("keeps host decision authority and prevents guest status edits",async()=>{
  const changed=await asUser(U.host,()=>db.query<{status:string}>(
    "UPDATE public.session_access_requests SET status='approved' WHERE user_id=$1 RETURNING status",
    [U.requester]));
  expect(changed.rows[0].status).toBe("approved");
  const unauthorized=await asUser(U.outsider,()=>db.query(
    "UPDATE public.session_access_requests SET status='rejected' WHERE user_id=$1 RETURNING status",
    [U.requester]));
  expect(unauthorized.rows).toHaveLength(0);
 });
 it("rejects self-created personal invite grants, even when caller supplies own created_by",async()=>{
  await expect(asUser(U.outsider,()=>db.query(
    "INSERT INTO public.session_invites(session_id,created_by,invited_user_id) VALUES($1,$2,$2)",
    [S.private,U.outsider]))).rejects.toThrow(/row-level security|policy/i);
  const records=await asUser(U.host,()=>db.query(
    "INSERT INTO public.session_invites(session_id,created_by,invited_user_id) VALUES($1,$2,$3) RETURNING id",
    [S.private,U.host,U.redeemer]));
  expect(records.rows).toHaveLength(1);
 });
 it("does not allow an invited recipient to un-revoke or change their own invite",async()=>{
  await db.query("UPDATE public.session_invites SET revoked_at=now() WHERE invited_user_id=$1",[U.invitee]);
  const attempted=await asUser(U.invitee,()=>db.query(
    "UPDATE public.session_invites SET revoked_at=NULL WHERE invited_user_id=$1 RETURNING id",[U.invitee]));
  expect(attempted.rows).toHaveLength(0);
  expect((await asUser(U.invitee,()=>rows(`SELECT public.has_session_invite('${S.private}'::uuid,auth.uid()) AS allowed`)))[0].allowed).toBe(false);
 });
 it("prevents client-spoofed redemption audit rows",async()=>{
  const inviteId=(await db.query<{id:string}>("SELECT id FROM public.session_invites WHERE token='host-issued-token'")).rows[0].id;
  await expect(asUser(U.outsider,()=>db.query(
    "INSERT INTO public.session_invite_joins(invite_id,session_id,user_id) VALUES($1,$2,$3)",
    [inviteId,S.private,U.outsider]))).rejects.toThrow(/row-level security|policy/i);
 });
 it("still accepts a real host-issued token through the audited SECURITY DEFINER redemption function",async()=>{
  const redeemed=await asUser(U.tokenGuest,()=>db.query<{redeem_session_invite:string}>(
    "SELECT public.redeem_session_invite('host-issued-token') AS redeem_session_invite"));
  expect(redeemed.rows[0].redeem_session_invite).toBe(S.private);
  const access=await asUser(U.tokenGuest,()=>rows(
    `SELECT public.can_view_session('${S.private}'::uuid,auth.uid()) AS allowed`));
  expect(access[0].allowed).toBe(true);
  const audit=await db.query<{count:string}>(
    "SELECT count(*)::text AS count FROM public.session_invite_joins WHERE user_id=$1",[U.tokenGuest]);
  expect(audit.rows[0].count).toBe("1");
 });
});
