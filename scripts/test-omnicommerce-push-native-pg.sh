#!/usr/bin/env bash
set -Eeuo pipefail
trap 'rc=$?; printf "FAIL at line %s: %s\n" "$LINENO" "$BASH_COMMAND" >&2; exit "$rc"' ERR
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_push_v2_$$"
tmp="$(mktemp -d)"
createdb "$db"
trap 'dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q(){ psql -X -q -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q -f scripts/fixtures/omnicommerce-push-native-schema.sql >/dev/null
q -f specs/omnicommerce-agent04-growth/push-delivery-receipts.sql >"$tmp/migration.log"
q -f specs/omnicommerce-agent04-growth/support-fcm-uncertainty.sql >>"$tmp/migration.log"
q -c "SELECT version()"
u=00000000-0000-4000-8000-000000000001
v=00000000-0000-4000-8000-000000000002
q -c "INSERT INTO profiles VALUES('$u','Fixture User','fixture'),('$v','Other User','other'); INSERT INTO profiles_private(id) VALUES('$u'),('$v'); INSERT INTO fcm_tokens(user_id,token) VALUES('$u','fixture-token-one'),('$u','fixture-token-two');" >/dev/null
mk(){ q -c "WITH c AS (INSERT INTO push_campaigns(title,body,url,audience,category,status) VALUES('Fixture','No network','/notifications','{\"type\":\"tokens\",\"user_ids\":[\"$u\"]}','messages','queued') RETURNING id),a AS (INSERT INTO fixture_approved_users SELECT id,'$u'::uuid FROM c) SELECT id FROM c"; }
prep(){ q -c "SELECT prepare_push_campaign_snapshot('$1')" >"$tmp/snapshot"; q -c "SELECT prepare_push_campaign_recipients('$1',preparation_token,ARRAY(SELECT registration_id FROM push_delivery_attempts WHERE campaign_id='$1'),category,CASE WHEN category='promos' THEN 'campaign:'||id::text END) FROM push_campaigns WHERE id='$1'" >/dev/null; }
claims(){ q -c "SELECT claim_push_delivery_batch('$1')" >"$tmp/claims"; }
start(){ q -c "SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE campaign_id='$1' AND state='claimed'" >/dev/null; }
receipt(){ q -c "SELECT record_push_tracking_receipt(id,notification_id,campaign_id,recipient_id,registration_id,registration_version,now()+interval '1 day','$2') FROM push_delivery_attempts WHERE id='$1'"; }
contended_pair(){
 local label="$1" first_sql="$2" second_sql="$3" ready=0 blocked=0
 mkfifo "$tmp/$label-input"
 PGAPPNAME="$label-first" psql -X -q -v ON_ERROR_STOP=1 -At -d "$db" <"$tmp/$label-input" >"$tmp/$label-first.log" 2>&1 & local first_pid=$!
 exec 3>"$tmp/$label-input"
 printf 'BEGIN;\n%s;\n' "$first_sql" >&3
 for _ in $(seq 1 100); do
  if test "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='$label-first' AND state='idle in transaction'")" = 1; then ready=1;break;fi
  sleep 0.02
 done
 test "$ready" = 1
 PGAPPNAME="$label-second" psql -X -q -v ON_ERROR_STOP=1 -At -d "$db" -c "$second_sql" >"$tmp/$label-second.log" 2>&1 & local second_pid=$!
 for _ in $(seq 1 100); do
  if test "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='$label-second' AND wait_event_type='Lock' AND cardinality(pg_blocking_pids(pid))>0")" = 1; then blocked=1;break;fi
  sleep 0.02
 done
 printf 'COMMIT;\n' >&3
 exec 3>&-
 wait "$first_pid";wait "$second_pid"
 test "$blocked" = 1
 printf '%s\n' "Observed contention: $label first transaction held; second connection waited on its lock."
}

# Native roles cannot forge evidence or invoke service-only mutation functions.
if q -c "SET ROLE authenticated; SELECT claim_push_delivery_batch(gen_random_uuid())" >"$tmp/acl" 2>&1;then exit 1;fi
grep -q 'permission denied' "$tmp/acl"
if q -c "SET ROLE authenticated; SELECT * FROM push_tracking_receipts" >"$tmp/acl2" 2>&1;then exit 1;fi
if q -c "SET ROLE authenticated; INSERT INTO push_campaigns(title,body,audience,provider_accepted_count) VALUES('Fake','Fake','{}',1)" >"$tmp/forge" 2>&1;then exit 1;fi
grep -q push_evidence_service_only "$tmp/forge"
c="$(mk)";prep "$c";claims "$c"
# Queued snapshot age must not invalidate a fresh provider-start capability.
q -c "UPDATE push_delivery_attempts SET created_at=now()-interval '9 days' WHERE campaign_id='$c'" >/dev/null
start "$c"
test "$(q -c "SELECT delivered_count||','||received_count||','||provider_accepted_count FROM push_campaigns WHERE id='$c'")" = '0,0,0'
test "$(q -c "SELECT count(*) FROM notification_history WHERE campaign_id='$c' AND delivered_at IS NULL")" = 1
test "$(q -c "SELECT count(*) FROM push_delivery_attempts WHERE campaign_id='$c'")" = 2
first="$(q -c "SELECT id FROM push_delivery_attempts WHERE campaign_id='$c' ORDER BY id LIMIT 1")"
second="$(q -c "SELECT id FROM push_delivery_attempts WHERE campaign_id='$c' ORDER BY id DESC LIMIT 1")"

# A valid receipt may beat the provider HTTP response. Settlement cannot demote it.
receipt "$first" clicked >/dev/null
q -c "SELECT settle_push_delivery(id,claim_token,'accepted','projects/fixture/messages/'||id::text) FROM push_delivery_attempts WHERE campaign_id='$c'" >/dev/null
test "$(q -c "SELECT provider_accepted_count||','||received_count||','||opened_count||','||clicked_count||','||displayed_count FROM push_campaigns WHERE id='$c'")" = '2,1,1,1,0'
test "$(q -c "SELECT push_state FROM notification_history WHERE campaign_id='$c'")" = clicked
q -c "SELECT settle_push_delivery(id,claim_token,'accepted','projects/fixture/messages/'||id::text) FROM push_delivery_attempts WHERE campaign_id='$c'" >/dev/null
test "$(q -c "SELECT provider_accepted_count FROM push_campaigns WHERE id='$c'")" = 2

# Independent database sessions race different device receipts for one recipient.
contended_pair push-receipt-devices \
 "SELECT record_push_tracking_receipt(id,notification_id,campaign_id,recipient_id,registration_id,registration_version,now()+interval '1 day','displayed') FROM push_delivery_attempts WHERE id='$first'" \
 "SELECT record_push_tracking_receipt(id,notification_id,campaign_id,recipient_id,registration_id,registration_version,now()+interval '1 day','displayed') FROM push_delivery_attempts WHERE id='$second'"
receipt "$first" displayed >/dev/null
test "$(q -c "SELECT received_count||','||displayed_count||','||opened_count||','||clicked_count FROM push_campaigns WHERE id='$c'")" = '1,1,1,1'
test "$(q -c "SELECT count(*) FROM push_tracking_receipts WHERE delivery_id IN('$first','$second')")" = 3
if q -c "SELECT record_push_tracking_receipt(id,notification_id,campaign_id,'$v',registration_id,registration_version,now()+interval '1 day','received') FROM push_delivery_attempts WHERE id='$first'" >"$tmp/binding" 2>&1;then exit 1;fi
grep -q push_receipt_binding_invalid "$tmp/binding"
if q -c "SELECT record_push_tracking_receipt(id,notification_id,campaign_id,recipient_id,registration_id,registration_version,now()-interval '1 second','received') FROM push_delivery_attempts WHERE id='$first'" >"$tmp/expiry" 2>&1;then exit 1;fi

# Inbox reads remain writable but cannot forge or change push counters.
q -c "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$u',false); UPDATE notification_history SET opened_at=now(),clicked_at=now() WHERE campaign_id='$c'" >/dev/null
if q -c "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$u',false); UPDATE notification_history SET push_received_at=now() WHERE campaign_id='$c'" >"$tmp/columnacl" 2>&1;then exit 1;fi
test "$(q -c "SELECT received_count FROM push_campaigns WHERE id='$c'")" = 1

# A receipt transaction rolls back together with its aggregate changes.
q -c "BEGIN; SELECT record_push_tracking_receipt(id,notification_id,campaign_id,recipient_id,registration_id,registration_version,now()+interval '1 day','received') FROM push_delivery_attempts WHERE id='$second'; ROLLBACK" >/dev/null
test "$(q -c "SELECT count(*) FROM push_tracking_receipts WHERE delivery_id='$second' AND event_type='received'")" = 0

# The tester projects current signed receipts and provider attempts, never another
# administrator's test or an old manual event as device evidence.
q -c "INSERT INTO user_roles VALUES('$u','admin'),('$v','admin'); UPDATE push_campaigns SET is_test=true,created_by='$u' WHERE id='$c'; INSERT INTO deep_link_test_events(admin_id,target_type,event) VALUES('$u','notifications','delivered'),('$v','store','delivered')" >/dev/null
test "$(q -c "SELECT count(*) FROM jsonb_array_elements(read_push_self_test_events('$u',100)->'rows') e WHERE e->>'evidence'='signed_receipt' AND e->>'event'='clicked'")" = 1
test "$(q -c "SELECT count(*) FROM jsonb_array_elements(read_push_self_test_events('$u',100)->'rows') e WHERE e->>'evidence'='provider_attempt' AND e->>'event'='provider_accepted'")" = 2
test "$(q -c "SELECT count(*) FROM jsonb_array_elements(read_push_self_test_events('$u',100)->'rows') e WHERE e->>'evidence'='legacy_unverified'")" = 1
test "$(q -c "SELECT count(*) FROM jsonb_array_elements(read_push_self_test_events('$v',100)->'rows') e WHERE e->>'evidence'<>'legacy_unverified'")" = 0
test "$(q -c "SELECT read_push_self_test_events('$u',1)->>'complete'")" = false
if q -c "SELECT read_push_self_test_events(gen_random_uuid())" >"$tmp/testeracl" 2>&1;then exit 1;fi
grep -q push_admin_required "$tmp/testeracl"
if q -c "SET ROLE authenticated; SELECT read_push_self_test_events('$u')" >"$tmp/testerrole" 2>&1;then exit 1;fi

# Distinct notifications race without losing either person's increment.
q -c "INSERT INTO fcm_tokens(user_id,token) VALUES('$v','fixture-other-user')" >/dev/null
distinct="$(q -c "WITH c AS (INSERT INTO push_campaigns(title,body,audience,category,status) VALUES('Two people','Fixture','{\"type\":\"tokens\",\"user_ids\":[\"$u\",\"$v\"]}','messages','queued') RETURNING id),a AS (INSERT INTO fixture_approved_users SELECT c.id,x.user_id FROM c CROSS JOIN (VALUES('$u'::uuid),('$v'::uuid))x(user_id)) SELECT id FROM c")"
prep "$distinct";claims "$distinct";start "$distinct"
distinct_u="$(q -c "SELECT id FROM push_delivery_attempts WHERE campaign_id='$distinct' AND recipient_id='$u' ORDER BY id LIMIT 1")"
distinct_v="$(q -c "SELECT id FROM push_delivery_attempts WHERE campaign_id='$distinct' AND recipient_id='$v' ORDER BY id LIMIT 1")"
contended_pair push-receipt-people \
 "SELECT record_push_tracking_receipt(id,notification_id,campaign_id,recipient_id,registration_id,registration_version,now()+interval '1 day','received') FROM push_delivery_attempts WHERE id='$distinct_u'" \
 "SELECT record_push_tracking_receipt(id,notification_id,campaign_id,recipient_id,registration_id,registration_version,now()+interval '1 day','received') FROM push_delivery_attempts WHERE id='$distinct_v'"
test "$(q -c "SELECT received_count FROM push_campaigns WHERE id='$distinct'")" = 2

# Refresh/transfer races: stale cleanup cannot remove a new registration or topic.
q -c "INSERT INTO fcm_topic_subscriptions(user_id,token,topic) VALUES('$u','fixture-token-one','fixture'); CREATE TABLE fixture_old_registration AS SELECT * FROM fcm_tokens WHERE token='fixture-token-one'; UPDATE fcm_tokens SET last_seen_at=now() WHERE token='fixture-token-one'" >/dev/null
test "$(q -c "SELECT delete_stale_fcm_registration(id,user_id,token,registration_version) FROM fixture_old_registration")" = f
test "$(q -c "SELECT count(*) FROM fcm_topic_subscriptions WHERE topic='fixture'")" = 1
q -c "UPDATE fcm_tokens SET user_id='$v' WHERE token='fixture-token-one'" >/dev/null
test "$(q -c "SELECT count(*) FROM fcm_topic_subscriptions WHERE topic='fixture'")" = 0
q -c "INSERT INTO fcm_topic_subscriptions(user_id,token,topic) VALUES('$v','fixture-token-one','new-owner')" >/dev/null
test "$(q -c "SELECT delete_stale_fcm_registration(id,user_id,token,registration_version) FROM fixture_old_registration")" = f
test "$(q -c "SELECT count(*) FROM fcm_topic_subscriptions WHERE topic='new-owner'")" = 1
test "$(q -c "SELECT delete_stale_fcm_registration(id,user_id,token,registration_version) FROM fcm_tokens WHERE token='fixture-token-one'")" = t
test "$(q -c "SELECT count(*) FROM fcm_topic_subscriptions WHERE topic='new-owner'")" = 0

# Claim lease recovery is restricted to calls before the durable provider start.
c2="$(mk)";prep "$c2";claims "$c2"
oldclaim="$(q -c "SELECT claim_token FROM push_delivery_attempts WHERE campaign_id='$c2'")"
q -c "UPDATE push_delivery_attempts SET lease_until=now()-interval '1 second' WHERE campaign_id='$c2'" >/dev/null
claims "$c2"
test "$(q -c "SELECT claim_token<>'$oldclaim'::uuid FROM push_delivery_attempts WHERE campaign_id='$c2'")" = t
start "$c2"
q -c "UPDATE push_delivery_attempts SET lease_until=now()-interval '1 second' WHERE campaign_id='$c2'" >/dev/null
test "$(q -c "SELECT claim_push_delivery_batch('$c2')")" = '[]'
test "$(q -c "SELECT status||','||uncertain_count FROM push_campaigns WHERE id='$c2'")" = 'failed,1'
test "$(q -c "SELECT claim_push_delivery_batch('$c2')")" = '[]'

# Cancellation and a rotated registration are checked after the claim.
c3="$(mk)";prep "$c3";claims "$c3"
q -c "UPDATE push_campaigns SET status='cancelled',cancelled_at=now() WHERE id='$c3'" >/dev/null
test "$(q -c "SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE campaign_id='$c3'")" = f
c4="$(mk)";prep "$c4";claims "$c4"
q -c "UPDATE fcm_tokens SET last_seen_at=now() WHERE token='fixture-token-two'" >/dev/null
test "$(q -c "SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE campaign_id='$c4'")" = f
test "$(q -c "SELECT state FROM push_delivery_attempts WHERE campaign_id='$c4'")" = skipped

# Fresh shared caps at provider start: old preparation reservations cannot age
# out and permit a resumed campaign to overrun another channel's current cap.
mkpromo(){ local recipient="$1"; q -c "WITH c AS (INSERT INTO push_campaigns(title,body,audience,category,status) VALUES('Cap fixture','No network','{\"type\":\"tokens\",\"user_ids\":[\"$recipient\"]}','promos','queued') RETURNING id),a AS (INSERT INTO fixture_approved_users SELECT id,'$recipient'::uuid FROM c) SELECT id FROM c"; }
cap_a=00000000-0000-4000-8000-000000000801
cap_b=00000000-0000-4000-8000-000000000802
cap_c=00000000-0000-4000-8000-000000000803
cap_d=00000000-0000-4000-8000-000000000804
cap_race=00000000-0000-4000-8000-000000000805
q -c "INSERT INTO profiles SELECT x,'Cap fixture','cap-'||right(x::text,3) FROM unnest(ARRAY['$cap_a'::uuid,'$cap_b','$cap_c','$cap_d','$cap_race'])x; INSERT INTO profiles_private(id) SELECT id FROM profiles WHERE id IN('$cap_a','$cap_b','$cap_c','$cap_d','$cap_race'); INSERT INTO fcm_tokens(user_id,token) SELECT id,'cap-fixture-'||id FROM profiles WHERE id IN('$cap_a','$cap_b','$cap_c','$cap_d','$cap_race')" >/dev/null
ca="$(mkpromo "$cap_a")";prep "$ca";claims "$ca"
q -c "INSERT INTO promo_delivery_reservations(user_id,event_key,source,campaign_id,reserved_at) VALUES('$cap_a','campaign:$ca','campaign_dispatch','$ca',now()-interval '2 days'),('$cap_a','other-one','campaign_dispatch',NULL,now())" >/dev/null
start "$ca"
test "$(q -c "SELECT provider_started_count FROM push_campaigns WHERE id='$ca'")" = 1
test "$(q -c "SELECT (initial_reserved_at<now()-interval '1 day' AND reserved_at>now()-interval '1 minute') FROM promo_delivery_reservations WHERE user_id='$cap_a' AND event_key='campaign:$ca'")" = t
test "$(q -c "SELECT count(*) FROM promo_delivery_reservations WHERE user_id='$cap_a' AND event_key='campaign:$ca'")" = 1

cb="$(mkpromo "$cap_b")";prep "$cb";claims "$cb"
q -c "INSERT INTO promo_delivery_reservations(user_id,event_key,source,campaign_id,reserved_at) VALUES('$cap_b','campaign:$cb','campaign_dispatch','$cb',now()-interval '2 days'),('$cap_b','other-one','campaign_dispatch',NULL,now()),('$cap_b','other-two','enqueue_notification',NULL,now())" >/dev/null
start "$cb"
test "$(q -c "SELECT state||','||error_code FROM push_delivery_attempts WHERE campaign_id='$cb'")" = skipped,promotional_policy_changed
test "$(q -c "SELECT initial_reserved_at IS NULL AND reserved_at<now()-interval '1 day' FROM promo_delivery_reservations WHERE user_id='$cap_b' AND event_key='campaign:$cb'")" = t

cc="$(mkpromo "$cap_c")";prep "$cc";claims "$cc"
q -c "INSERT INTO promo_delivery_reservations(user_id,event_key,source,campaign_id,reserved_at) VALUES('$cap_c','campaign:$cc','campaign_dispatch','$cc',now()-interval '2 days'),('$cap_c','email-one','marketing_email',NULL,now())" >/dev/null
start "$cc"
test "$(q -c "SELECT provider_started_count FROM push_campaigns WHERE id='$cc'")" = 0

cd="$(mkpromo "$cap_d")";prep "$cd"
q -c "INSERT INTO promo_delivery_reservations(user_id,event_key,source,campaign_id) VALUES('$cap_d','campaign:$cd','campaign_dispatch','$cd'); UPDATE profiles_private SET notif_quiet_start=((now() AT TIME ZONE 'Asia/Kuala_Lumpur')-interval '1 hour')::time,notif_quiet_end=((now() AT TIME ZONE 'Asia/Kuala_Lumpur')+interval '1 hour')::time WHERE id='$cap_d'" >/dev/null
claims "$cd";start "$cd"
test "$(q -c "SELECT state||','||error_code FROM push_delivery_attempts WHERE campaign_id='$cd'")" = skipped,promotional_policy_changed

# Two separate campaigns contend on one user's cap; exactly one may refresh
# an aged reservation when only one current shared slot remains.
race_a="$(mkpromo "$cap_race")";race_b="$(mkpromo "$cap_race")"
prep "$race_a";prep "$race_b";claims "$race_a";claims "$race_b"
q -c "INSERT INTO promo_delivery_reservations(user_id,event_key,source,campaign_id,reserved_at) VALUES('$cap_race','campaign:$race_a','campaign_dispatch','$race_a',now()-interval '2 days'),('$cap_race','campaign:$race_b','campaign_dispatch','$race_b',now()-interval '2 days'),('$cap_race','current-other','enqueue_notification',NULL,now()); UPDATE notification_history SET created_at=now()-interval '2 days' WHERE campaign_id IN('$race_a','$race_b')" >/dev/null
contended_pair push-shared-cap \
 "SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE campaign_id='$race_a'" \
 "SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE campaign_id='$race_b'"
test "$(q -c "SELECT sum(provider_started_count) FROM push_campaigns WHERE id IN('$race_a','$race_b')")" = 1
test "$(q -c "SELECT count(*) FROM push_delivery_attempts WHERE campaign_id IN('$race_a','$race_b') AND error_code='promotional_policy_changed'")" = 1

# Stable audience pages outlive token changes, additions and service row caps.
q -c "INSERT INTO fcm_tokens(user_id,token) SELECT '$u','fixture-page-'||n FROM generate_series(1,501)n" >/dev/null
c5="$(mk)";q -c "SELECT prepare_push_campaign_snapshot('$c5')" >/dev/null
test "$(q -c "SELECT audience_device_count FROM push_campaigns WHERE id='$c5'")" = 502
test "$(q -c "SELECT jsonb_array_length(read_push_campaign_snapshot_page('$c5')->'items')")" = 500
cursor="$(q -c "SELECT (read_push_campaign_snapshot_page('$c5')->'items'->499->>'registration_id')")"
q -c "INSERT INTO fcm_tokens(user_id,token) VALUES('$u','fixture-late-token'); DELETE FROM fcm_tokens WHERE token='fixture-page-1'" >/dev/null
test "$(q -c "SELECT jsonb_array_length(read_push_campaign_snapshot_page('$c5','$cursor')->'items')")" = 2
test "$(q -c "SELECT read_push_campaign_snapshot_page('$c5')->>'total'")" = 502

# Full-count readers use verified stamps; old default-delivered rows stay unknown.
legacy="$(q -c "INSERT INTO push_campaigns(title,body,audience,status,sent_count,delivered_count,opened_count) VALUES('Legacy','Old','{}','sent',999,999,999) RETURNING id")"
q -c "INSERT INTO notification_history(user_id,campaign_id,title,body,status,delivered_at,opened_at,clicked_at) SELECT '$u','$legacy','Old','Old','delivered',now(),now(),now() FROM generate_series(1,1500)" >/dev/null
test "$(q -c "SELECT read_push_campaign_metrics('$legacy')->'campaign'->>'proof_state'")" = legacy_ambiguous
test "$(q -c "SELECT (read_push_campaign_metrics('$legacy')->'campaign'->'received_count')='null'::jsonb")" = t
test "$(q -c "SELECT read_push_campaign_metrics('$legacy')->'historyAggregates'->>'total'")" = 1500
test "$(q -c "SELECT sum(value::integer) FROM jsonb_array_elements_text(read_push_campaign_monitoring()->'trend24h')")" = 3
test "$(q -c "SELECT read_push_campaign_deliveries('$legacy','all',NULL,500)->>'matched'")" = 1500
test "$(q -c "SELECT read_push_campaign_deliveries('$legacy','all',NULL,500)->>'complete'")" = false
test "$(q -c "SELECT read_push_campaign_deliveries('$c','clicked',NULL,500)->'totals'->>'received'")" = 1

# Stale support push leases cannot retry an ambiguous provider submission.
q -c "INSERT INTO support_delivery_jobs(channel,status,lease_until) VALUES('push','sending',now()-interval '1 second'),('email','sending',now()-interval '1 second')" >/dev/null
test "$(q -c "SELECT count(*) FROM claim_support_deliveries()")" = 1
test "$(q -c "SELECT status||','||last_error FROM support_delivery_jobs WHERE channel='push'")" = failed,support_fcm_outcome_uncertain

# Explicit refusal rolls the over-limit snapshot back; no partial campaign send.
q -c "INSERT INTO fcm_tokens(user_id,token) SELECT '$u','fixture-limit-'||n FROM generate_series(1,20001)n" >/dev/null
large="$(mk)"
if q -c "SELECT prepare_push_campaign_snapshot('$large')" >"$tmp/limit" 2>&1;then exit 1;fi
grep -q push_audience_exceeds_20000_devices "$tmp/limit"
test "$(q -c "SELECT count(*) FROM push_delivery_attempts WHERE campaign_id='$large'")" = 0
test "$(q -c "SELECT status FROM push_campaigns WHERE id='$large'")" = queued
printf '%s\n' 'PASS: native PG atomic receipts, replay, recipient concurrency, ACL, rollback, registration CAS, stable pages, cancellation, lease uncertainty, truthful aggregates and explicit audience bound.'
