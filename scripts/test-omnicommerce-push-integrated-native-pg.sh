#!/usr/bin/env bash
set -Eeuo pipefail
trap 'rc=$?; printf "FAIL at line %s: %s\n" "$LINENO" "$BASH_COMMAND" >&2; exit "$rc"' ERR
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_push_integrated_$$"
tmp="$(mktemp -d)"
createdb "$db"
trap 'dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q(){ PGOPTIONS='-c request.jwt.claim.role=service_role' psql -X -qAt -v ON_ERROR_STOP=1 -d "$db" "$@"; }
q -f scripts/fixtures/omnicommerce-push-native-schema.sql >/dev/null
q -f specs/omnicommerce-agent04-growth/push-delivery-receipts.sql >"$tmp/migration.log"
q <<'SQL' >/dev/null
DROP FUNCTION public.omni_push_campaign_approved_users(uuid);
DROP TABLE fixture_approved_users;
CREATE TABLE mcp_confirm_token_uses(nonce text PRIMARY KEY,actor_id uuid,tool text);
CREATE FUNCTION test_assert(ok boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'assertion failed: %',label; END IF; END $$;
CREATE FUNCTION test_error(command text,expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN BEGIN EXECUTE command; EXCEPTION WHEN OTHERS THEN IF position(expected in SQLERRM)>0 THEN RETURN; END IF; RAISE; END;
 RAISE EXCEPTION 'Expected error %, command succeeded',expected; END $$;
SQL
q -f specs/omnicommerce-agent04-growth/push-campaign-approval.sql >>"$tmp/migration.log"
q <<'SQL'
SELECT version();
INSERT INTO profiles VALUES('00000000-0000-4000-8000-000000000001','Admin fixture','admin-fixture'),('00000000-0000-4000-8000-000000000002','Recipient fixture','recipient-fixture');
INSERT INTO profiles_private(id) SELECT id FROM profiles;
INSERT INTO user_roles VALUES('00000000-0000-4000-8000-000000000001','admin');
INSERT INTO fcm_tokens(user_id,token) VALUES('00000000-0000-4000-8000-000000000001','admin-one'),('00000000-0000-4000-8000-000000000001','admin-two'),('00000000-0000-4000-8000-000000000002','recipient-one');
CREATE FUNCTION test_campaign(a jsonb DEFAULT '{"type":"tokens","user_ids":["00000000-0000-4000-8000-000000000001"]}',is_self_test boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE c uuid;
BEGIN INSERT INTO push_campaigns(title,body,url,audience,category,is_test,created_by)
 VALUES('Bound test','Fixture only','/notifications',a,'messages',is_self_test,'00000000-0000-4000-8000-000000000001') RETURNING id INTO c; RETURN c; END $$;
CREATE FUNCTION test_approve(c uuid,nonce text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE p jsonb; users uuid[];
BEGIN p:=omni_preview_push_campaign_approval('00000000-0000-4000-8000-000000000001',c,NULL);
 SELECT array_agg(value::uuid ORDER BY value::uuid) INTO users FROM jsonb_array_elements_text(p->'approved_users');
 PERFORM omni_confirm_push_campaign_approval('00000000-0000-4000-8000-000000000001',c,(p->>'revision')::bigint,p->'payload',users,NULL,nonce,repeat('f',64)); END $$;
CREATE FUNCTION test_prepare(c uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM prepare_push_campaign_snapshot(c);
 PERFORM prepare_push_campaign_recipients(c,preparation_token,ARRAY(SELECT registration_id FROM push_delivery_attempts WHERE campaign_id=c),'messages',NULL) FROM push_campaigns WHERE id=c;
 PERFORM claim_push_delivery_batch(c); END $$;
DO $$
DECLARE c uuid; first_id uuid; second_id uuid; r jsonb; registration uuid; actor uuid:='00000000-0000-4000-8000-000000000001';
BEGIN
 c:=test_campaign();
 PERFORM test_error(format('SELECT test_approve(%L,repeat(''a'',22))',c),'push_approval_activation_disabled');
 PERFORM test_error(format('UPDATE push_campaigns SET status=''queued'' WHERE id=%L',c),'push_campaign_approval_required');
 UPDATE omni_push_campaign_policy SET enabled=true;
 PERFORM test_approve(c,repeat('a',22));
 PERFORM test_prepare(c);
 PERFORM test_assert((SELECT audience_device_count=2 AND audience_recipient_count=1 FROM push_campaigns WHERE id=c),'actual canonical snapshot counts devices and people');
 SELECT id INTO first_id FROM push_delivery_attempts WHERE campaign_id=c ORDER BY id LIMIT 1;
 SELECT id INTO second_id FROM push_delivery_attempts WHERE campaign_id=c ORDER BY id DESC LIMIT 1;
 PERFORM test_assert((SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE id=first_id),'first device authorized');
 DELETE FROM user_roles WHERE user_id=actor;
 PERFORM test_error(format('SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE id=%L',second_id),'push_approver_revoked');
 PERFORM settle_push_delivery(id,claim_token,'accepted','projects/fixture/messages/accepted') FROM push_delivery_attempts WHERE id=first_id;
 PERFORM record_push_tracking_receipt(id,notification_id,campaign_id,recipient_id,registration_id,registration_version,now()+interval '1 day','clicked') FROM push_delivery_attempts WHERE id=first_id;
 PERFORM test_assert((SELECT provider_started_count=1 AND provider_accepted_count=1 AND received_count=1 AND clicked_count=1 FROM push_campaigns WHERE id=c),'revocation does not erase already-started provider/device evidence');
 UPDATE push_campaigns SET status='failed' WHERE id=c;
 PERFORM reconcile_expired_push_deliveries(20,c);
 PERFORM test_assert((SELECT state='skipped' FROM push_delivery_attempts WHERE id=second_id),'failed campaign stops only unstarted work');
 INSERT INTO user_roles VALUES(actor,'admin');

 c:=test_campaign();PERFORM test_approve(c,repeat('b',22));PERFORM test_prepare(c);
 SELECT id INTO first_id FROM push_delivery_attempts WHERE campaign_id=c ORDER BY id LIMIT 1;
 PERFORM start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE id=first_id;
 r:=cancel_push_campaign_v2(c,actor);
 PERFORM test_assert((r->>'cancelled')::boolean,'inflight campaign cancellation');
 PERFORM settle_push_delivery(id,claim_token,'unknown',NULL,'provider_timeout') FROM push_delivery_attempts WHERE id=first_id;
 PERFORM test_assert((SELECT status='cancelled' AND uncertain_count=1 AND provider_started_count=1 FROM push_campaigns WHERE id=c),'cancelled inflight uncertainty retained without resurrection');
 PERFORM record_push_tracking_receipt(id,notification_id,campaign_id,recipient_id,registration_id,registration_version,now()+interval '1 day','received') FROM push_delivery_attempts WHERE id=first_id;
 PERFORM test_assert((SELECT received_count=1 FROM push_campaigns WHERE id=c),'late signed receipt remains valid after cancellation');

 c:=test_campaign();PERFORM test_approve(c,repeat('c',22));PERFORM test_prepare(c);
 SELECT id INTO first_id FROM push_delivery_attempts WHERE campaign_id=c ORDER BY id LIMIT 1;
 PERFORM start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE id=first_id;
 PERFORM cancel_push_campaign_v2(c,actor);
 UPDATE push_delivery_attempts SET lease_until=now()-interval '1 second' WHERE id=first_id;
 r:=reconcile_expired_push_deliveries(20,c);
 PERFORM test_assert((r->>'uncertain')::int=1,'cancelled expired provider start is reconciled');
 PERFORM test_assert((SELECT status='cancelled' AND uncertain_count=1 FROM push_campaigns WHERE id=c),'cancelled status preserved during recovery');
 PERFORM test_assert((reconcile_expired_push_deliveries(20,c)->>'uncertain')::int=0,'recovery does not double increment');
 PERFORM test_assert(claim_push_delivery_batch(c)='[]'::jsonb,'recovery never resends cancellation');

 SELECT id INTO registration FROM fcm_tokens WHERE token='admin-one';
 c:=test_campaign(jsonb_build_object('type','tokens','user_ids',jsonb_build_array(actor),'registration_ids',jsonb_build_array(registration)),true);
 PERFORM test_approve(c,repeat('d',22));PERFORM test_prepare(c);
 PERFORM test_assert((SELECT audience_device_count=1 FROM push_campaigns WHERE id=c),'selected self-test excludes the other own device');
 PERFORM test_assert((SELECT bool_and(registration_id=registration AND recipient_id=actor) FROM push_delivery_attempts WHERE campaign_id=c),'registration subset stays exact');

 c:=test_campaign('{"type":"all"}');PERFORM test_approve(c,repeat('e',22));
 INSERT INTO profiles VALUES('00000000-0000-4000-8000-000000000003','Late member','late');
 INSERT INTO profiles_private(id) VALUES('00000000-0000-4000-8000-000000000003');
 INSERT INTO fcm_tokens(user_id,token) VALUES('00000000-0000-4000-8000-000000000003','late-token');
 PERFORM test_prepare(c);
 PERFORM test_assert((SELECT audience_recipient_count=2 AND audience_device_count=3 FROM push_campaigns WHERE id=c),'new members cannot enlarge frozen approval through actual canonical selector');
 UPDATE omni_push_campaign_policy SET enabled=false;
 SELECT id INTO first_id FROM push_delivery_attempts WHERE campaign_id=c ORDER BY id LIMIT 1;
 PERFORM test_error(format('SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE id=%L',first_id),'push_approval_activation_disabled');
END $$;
SQL
echo 'PASS actual combined push approval + canonical audience + delivery receipt chain: activation/role authority, immutable selected registration, frozen users, revocation after start, cancellation with uncertainty/late receipt, terminal lease recovery and replay. No provider sends.'
