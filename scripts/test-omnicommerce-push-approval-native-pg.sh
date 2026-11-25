#!/usr/bin/env bash
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_push_approval_$$"
createdb "$db"
tmp="$(mktemp -d)"
trap 'dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q(){ PGOPTIONS='-c request.jwt.claim.role=service_role' psql -X -qAt -v ON_ERROR_STOP=1 -d "$db" "$@"; }
q <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
CREATE TABLE user_roles(user_id uuid,role text);
CREATE TABLE profiles_private(id uuid PRIMARY KEY,notif_promos boolean,notif_drops boolean,notif_minimal_mode boolean,notif_messages boolean);
CREATE TABLE fcm_tokens(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,token text);
CREATE TABLE push_campaigns(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),title text NOT NULL,body text NOT NULL,url text,icon_url text,image_url text,
 audience jsonb NOT NULL,category text,deep_link_target jsonb,is_test boolean NOT NULL DEFAULT false,created_by uuid,
 status text NOT NULL DEFAULT 'draft',scheduled_at timestamptz,sent_count integer DEFAULT 0
);
CREATE TABLE mcp_confirm_token_uses(nonce text PRIMARY KEY,actor_id uuid,tool text);
-- Fixture selector; root's production canonical selector is tested separately.
CREATE FUNCTION push_campaign_audience_users(a jsonb) RETURNS SETOF uuid LANGUAGE plpgsql STABLE AS $$
BEGIN
 IF a->>'type'='all' THEN RETURN QUERY SELECT id FROM auth.users;
 ELSIF a->>'type'='tokens' THEN RETURN QUERY SELECT value::uuid FROM jsonb_array_elements_text(a->'user_ids');
 ELSE RAISE EXCEPTION 'unsupported_audience'; END IF;
END $$;
CREATE FUNCTION test_assert(ok boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'assertion failed: %',label; END IF; END $$;
CREATE FUNCTION test_error(command text,expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 BEGIN EXECUTE command; EXCEPTION WHEN OTHERS THEN
  IF position(expected in SQLERRM)>0 THEN RETURN; END IF; RAISE;
 END;
 RAISE EXCEPTION 'Expected error %, command succeeded',expected;
END $$;
INSERT INTO auth.users VALUES('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
INSERT INTO user_roles VALUES('00000000-0000-4000-8000-000000000001','admin');
INSERT INTO profiles_private VALUES('00000000-0000-4000-8000-000000000001',true,true,false,true),('00000000-0000-4000-8000-000000000002',true,true,false,true);
INSERT INTO fcm_tokens(user_id,token) SELECT id,'fixture:'||id FROM auth.users;
CREATE FUNCTION test_campaign(a jsonb DEFAULT '{"type":"tokens","user_ids":["00000000-0000-4000-8000-000000000002"]}',test boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE id uuid;
BEGIN
 INSERT INTO push_campaigns(title,body,url,audience,category,deep_link_target,is_test,created_by)
 VALUES('Training update','View the current store.','/store',a,'promos','{"type":"store","id":null}',test,'00000000-0000-4000-8000-000000000001') RETURNING push_campaigns.id INTO id;
 RETURN id;
END $$;
SQL
q -f specs/omnicommerce-agent04-growth/push-campaign-approval.sql >/dev/null
q <<'SQL'
CREATE FUNCTION test_preview(id uuid,schedule timestamptz DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
 SELECT omni_preview_push_campaign_approval('00000000-0000-4000-8000-000000000001',id,schedule)
$$;
CREATE FUNCTION test_confirm(id uuid,nonce text,snapshot jsonb DEFAULT NULL,schedule timestamptz DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE p jsonb; users uuid[];
BEGIN
 p:=coalesce(snapshot,test_preview(id,schedule));
 SELECT coalesce(array_agg(value::uuid ORDER BY value::uuid),'{}'::uuid[]) INTO users FROM jsonb_array_elements_text(p->'approved_users');
 RETURN omni_confirm_push_campaign_approval('00000000-0000-4000-8000-000000000001',id,(p->>'revision')::bigint,p->'payload',users,schedule,nonce,repeat('a',64));
END $$;
CREATE TABLE test_state(name text PRIMARY KEY,id uuid,p jsonb);
DO $$
DECLARE c uuid; d uuid; p jsonb; r jsonb; n int; schedule timestamptz; t text;
BEGIN
 c:=test_campaign();
 p:=test_preview(c);
 PERFORM test_assert((p->>'policy_enabled')::boolean=false,'default policy off');
 PERFORM test_assert((p->>'eligible_recipients')::int=1,'exact opted-in account');
 PERFORM test_error(format('SELECT test_confirm(%L,repeat(''a'',22))',c),'push_approval_activation_disabled');
 PERFORM test_error(format('UPDATE push_campaigns SET status=''queued'' WHERE id=%L',c),'push_campaign_approval_required');
 PERFORM test_error('INSERT INTO push_campaigns(title,body,audience,status) VALUES(''x'',''x'',''{}'',''queued'')','push_campaign_approval_required');
 PERFORM test_error(format('SELECT omni_preview_push_campaign_approval(''00000000-0000-4000-8000-000000000002'',%L,NULL)',c),'push_approval_forbidden');
 UPDATE omni_push_campaign_policy SET enabled=true;
 r:=test_confirm(c,repeat('a',22),p);
 PERFORM test_assert(r->>'campaign_status'='queued','confirmed queue status');
 PERFORM test_assert((SELECT count(*)=1 FROM omni_push_campaign_approved_users(c)),'approved frozen set');
 PERFORM test_assert((test_confirm(c,repeat('a',22),p)->>'replayed')::boolean,'same nonce replay');
 PERFORM test_assert((SELECT count(*)=1 FROM mcp_confirm_token_uses),'one nonce');
 PERFORM test_error(format('UPDATE push_campaigns SET body=''changed'' WHERE id=%L',c),'push_approved_campaign_immutable');
 PERFORM test_error(format('UPDATE push_campaigns SET icon_url=''https://other.invalid/icon'' WHERE id=%L',c),'push_approved_campaign_immutable');
 PERFORM test_error(format('UPDATE push_campaigns SET image_url=''https://other.invalid/image'' WHERE id=%L',c),'push_approved_campaign_immutable');
 PERFORM test_error(format('UPDATE push_campaigns SET scheduled_at=now()+interval ''1 hour'' WHERE id=%L',c),'push_approved_campaign_immutable');
 UPDATE push_campaigns SET sent_count=1 WHERE id=c;
 PERFORM test_assert((SELECT count(*)=1 FROM omni_push_campaign_approved_users(c)),'metric update does not stale immutable approval');
 UPDATE push_campaigns SET status='cancelled' WHERE id=c;
 PERFORM test_error(format('UPDATE push_campaigns SET status=''sending'' WHERE id=%L',c),'push_campaign_terminal_or_invalid_transition');
 PERFORM test_error(format('UPDATE push_campaigns SET status=''queued'' WHERE id=%L',c),'push_campaign_terminal_or_invalid_transition');
 PERFORM test_error(format('SELECT * FROM omni_push_campaign_approved_users(%L)',c),'push_campaign_approval_stale');

 c:=test_campaign();p:=test_preview(c);
 UPDATE push_campaigns SET body='new draft copy' WHERE id=c;
 PERFORM test_assert((SELECT approval_revision=2 FROM push_campaigns WHERE id=c),'draft revision increments');
 PERFORM test_error(format('SELECT test_confirm(%L,repeat(''b'',22),%L::jsonb)',c,p),'push_campaign_changed');
 PERFORM test_assert((SELECT count(*)=0 FROM mcp_confirm_token_uses WHERE nonce=repeat('b',22)),'stale nonce not consumed');

 c:=test_campaign();p:=test_preview(c);
 UPDATE profiles_private SET notif_promos=false WHERE id='00000000-0000-4000-8000-000000000002';
 PERFORM test_error(format('SELECT test_confirm(%L,repeat(''c'',22),%L::jsonb)',c,p),'push_campaign_preview_changed');
 PERFORM test_assert((SELECT count(*)=0 FROM mcp_confirm_token_uses WHERE nonce=repeat('c',22)),'withdrawn consent cannot spend nonce');
 UPDATE profiles_private SET notif_promos=true WHERE id='00000000-0000-4000-8000-000000000002';

 c:=test_campaign('{"type":"all"}');p:=test_preview(c);
 PERFORM test_assert((p->>'eligible_recipients')::int=2,'missing preference row excluded');
 INSERT INTO profiles_private VALUES('00000000-0000-4000-8000-000000000003',true,true,false,true);
 PERFORM test_error(format('SELECT test_confirm(%L,repeat(''d'',22),%L::jsonb)',c,p),'push_campaign_preview_changed');
 p:=test_preview(c);PERFORM test_confirm(c,repeat('d',22),p);
 INSERT INTO auth.users VALUES('00000000-0000-4000-8000-000000000004');
 INSERT INTO profiles_private VALUES('00000000-0000-4000-8000-000000000004',true,true,false,true);
 INSERT INTO fcm_tokens(user_id,token) VALUES('00000000-0000-4000-8000-000000000004','fixture:new');
 PERFORM test_assert((SELECT count(*)=3 FROM omni_push_campaign_approved_users(c)),'new segment member cannot enlarge approval');
 DELETE FROM user_roles;
 PERFORM test_error(format('SELECT * FROM omni_push_campaign_approved_users(%L)',c),'push_approver_revoked');
 INSERT INTO user_roles VALUES('00000000-0000-4000-8000-000000000001','admin');

 c:=test_campaign();schedule:=clock_timestamp()+interval '1 hour';
 PERFORM set_config('TimeZone','UTC',false);p:=test_preview(c,schedule);
 PERFORM set_config('TimeZone','Asia/Kuala_Lumpur',false);
 r:=test_confirm(c,repeat('e',22),p,schedule);
 PERFORM test_assert(r->>'campaign_status'='scheduled','schedule approval across TimeZone');
 PERFORM test_error(format('UPDATE push_campaigns SET status=''queued'' WHERE id=%L',c),'push_campaign_terminal_or_invalid_transition');
 UPDATE push_campaigns SET status='sending' WHERE id=c;
 PERFORM test_assert((SELECT status='sending' FROM push_campaigns WHERE id=c),'scheduled campaign enters canonical sending without queued promotion');
 PERFORM set_config('TimeZone','America/New_York',false);
 PERFORM test_assert((SELECT count(*)=1 FROM omni_push_campaign_approved_users(c)),'worker compares canonical UTC');
 FOR t IN SELECT unnest(ARRAY['sent','failed']) LOOP
  d:=test_campaign();PERFORM test_confirm(d,CASE WHEN t='sent' THEN repeat('f',22) ELSE repeat('g',22) END);
  EXECUTE format('UPDATE push_campaigns SET status=%L WHERE id=%L',t,d);
  PERFORM test_error(format('UPDATE push_campaigns SET status=''sending'' WHERE id=%L',d),'push_campaign_terminal_or_invalid_transition');
 END LOOP;
 c:=test_campaign('{"type":"tokens","user_ids":["00000000-0000-4000-8000-000000000002"]}',true);
 PERFORM test_error(format('SELECT test_preview(%L)',c),'push_test_self_only');
 c:=test_campaign('{"type":"tokens","user_ids":["00000000-0000-4000-8000-000000000001"]}',true);
 PERFORM test_assert((test_preview(c)->>'eligible_recipients')::int=1,'explicit self-test uses same authority');
 INSERT INTO test_state VALUES('concurrent',test_campaign(),NULL);
 UPDATE test_state SET p=test_preview(id) WHERE name='concurrent';
END $$;
SQL
if q -c "SET ROLE authenticated; SELECT omni_preview_push_campaign_approval('00000000-0000-4000-8000-000000000001',(SELECT id FROM test_state LIMIT 1),NULL)" >"$tmp/acl" 2>&1; then exit 1; fi
grep -q 'permission denied' "$tmp/acl"
# Two callers confirming the exact same reviewed capability create one receipt.
q -c "SELECT test_confirm(id,repeat('h',22),p)->>'replayed' FROM test_state WHERE name='concurrent'" >"$tmp/one" & one=$!
q -c "SELECT test_confirm(id,repeat('h',22),p)->>'replayed' FROM test_state WHERE name='concurrent'" >"$tmp/two" & two=$!
wait "$one"; wait "$two"
test "$(cat "$tmp/one" "$tmp/two" | sort | tr '\n' ' ')" = "false true "
test "$(q -c "SELECT count(*) FROM omni_push_campaign_approvals WHERE approval_nonce=repeat('h',22)")" = 1
test "$(q -c "SELECT count(*) FROM mcp_confirm_token_uses WHERE nonce=repeat('h',22)")" = 1
echo 'PASS isolated push approval candidate: default-off, strict role/ACL, single-use atomic confirmation, concurrent replay, frozen audience, consent/revision drift, media/schedule immutability, terminal resurrection denial, cross-TimeZone approval, explicit self-test. No provider sends; canonical selector fixture only.'
