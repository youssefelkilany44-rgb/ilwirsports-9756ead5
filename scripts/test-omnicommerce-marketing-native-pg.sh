#!/usr/bin/env bash
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_marketing_$$"
createdb "$db"
tmp="$(mktemp -d)"
trap 'dropdb --force --if-exists "$db"; rm -rf "$tmp"' EXIT
q(){ psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
CREATE TABLE suppressed_emails(email text PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
CREATE TABLE user_roles(user_id uuid,role text);
CREATE TYPE broadcast_status AS ENUM ('draft','queued','sending','sent','cancelled','failed');
CREATE TABLE notification_campaigns(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL,body text,link text,audience jsonb NOT NULL DEFAULT '{}',category text NOT NULL DEFAULT 'general',campaign_type text NOT NULL DEFAULT 'general',status broadcast_status NOT NULL DEFAULT 'draft',scheduled_for timestamptz,recipient_count int NOT NULL DEFAULT 0,sent_count int NOT NULL DEFAULT 0,skipped_count int NOT NULL DEFAULT 0,error text,created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,started_at timestamptz,finished_at timestamptz,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
CREATE TABLE profiles_private(id uuid PRIMARY KEY,notif_promos boolean,notif_drops boolean,notif_minimal_mode boolean,notif_quiet_start time,notif_quiet_end time,reminder_timezone text);
CREATE TABLE push_campaigns(id uuid PRIMARY KEY,deep_link_target jsonb);
CREATE TYPE notification_category AS ENUM('promo','admin_broadcast');
CREATE TABLE notification_history(id uuid DEFAULT gen_random_uuid(),user_id uuid,category text,status text,created_at timestamptz,dedupe_key text,campaign_id uuid);
CREATE TABLE notification_deliveries(id uuid DEFAULT gen_random_uuid(),user_id uuid,category notification_category,skipped_reason text,sent_at timestamptz,dedup_key text,campaign_id uuid);
SQL
# Actual consent and dedup migrations (local fixture auth schema).
q -f supabase/migrations/20261026130300_marketing_email_consent.sql >/dev/null
old="$(find supabase/migrations -maxdepth 1 -name '20261029120000*' | head -1)"
q -f "$old" >/dev/null
# Apply the exact preexisting shared promo reservation authority, excluding
# unrelated product metadata and enqueue changes with other dependencies.
sed '/^-- Keep the legacy enqueue path/,$d' supabase/migrations/20261102170000_s040_atomic_promo_reservations_and_product_metadata.sql > "$tmp/promo.sql"
q -f "$tmp/promo.sql" >/dev/null
q -f supabase/migrations/20261022099000_mcp_confirm_token_uses.sql >/dev/null
q -f supabase/migrations/20261124224300_omnicommerce_marketing_email_campaign.sql >/dev/null
admin=00000000-0000-4000-8000-000000000001
u=00000000-0000-4000-8000-000000000002
v=00000000-0000-4000-8000-000000000003
w=00000000-0000-4000-8000-000000000004
q -c "INSERT INTO auth.users VALUES('$admin','admin@example.invalid',now()),('$u','user@example.invalid',now()),('$v','other@example.invalid',now()),('$w','third@example.invalid',now()); INSERT INTO user_roles VALUES('$admin','admin'); INSERT INTO marketing_email_consent(user_id,opted_in,opted_in_at) VALUES('$u',true,now()),('$v',true,now()),('$w',true,now())" >/dev/null
mk(){ q -c "SELECT omni_create_marketing_email_campaign('$admin','Kit launch','New kit','https://ilwirsports.app/store','{\"type\":\"all\"}','en',ARRAY[$1]::uuid[],now(),left(replace(gen_random_uuid()::text,'-',''),22),repeat('a',64),ARRAY[$1]::uuid[])->>'campaign_id'"; }
if mk "'$u'" >"$tmp/disabled" 2>&1;then exit 1;fi
grep -q marketing_campaign_disabled "$tmp/disabled"
q -c 'UPDATE omni_marketing_email_policy SET enabled=true' >/dev/null
if q -c "SET ROLE authenticated; SELECT omni_marketing_email_claim_next('$u')" >"$tmp/acl" 2>&1;then exit 1;fi
grep -q 'permission denied' "$tmp/acl"
if q -c "SELECT omni_create_marketing_email_campaign('$u','Title','Body',NULL,'{}','en',ARRAY['$u']::uuid[],now(),repeat('a',22),repeat('a',64),ARRAY['$u']::uuid[])" >"$tmp/role" 2>&1;then exit 1;fi
grep -q campaign_admin_required "$tmp/role"
a="$(mk "'$u','$v'")"
b="$(mk "'$u'")"
c="$(mk "'$w'")"
if q -c "UPDATE notification_campaigns SET campaign_type='general' WHERE id='$a'" >"$tmp/channel" 2>&1;then exit 1;fi
grep -q marketing_campaign_immutable "$tmp/channel"
if q -c "UPDATE notification_campaigns SET body='changed' WHERE id='$a'" >"$tmp/body" 2>&1;then exit 1;fi
grep -q marketing_campaign_immutable "$tmp/body"
test "$(q -c "SELECT count(*) FROM omni_marketing_email_approvals")" = 3
test "$(q -c "SELECT count(*) FROM mcp_confirm_token_uses")" = 3
test "$(q -c "SELECT omni_create_marketing_email_campaign(actor_id,approved_payload->>'title',approved_payload->>'body',approved_payload->>'link',approved_payload->'audience',approved_payload->>'locale',approved_users,scheduled_for,approval_nonce,approval_fingerprint,approved_users)->>'campaign_id' FROM omni_marketing_email_approvals WHERE campaign_id='$a'")" = "$a"
if q -c "SELECT omni_create_marketing_email_campaign(actor_id,'Changed',approved_payload->>'body',approved_payload->>'link',approved_payload->'audience',approved_payload->>'locale',approved_users,scheduled_for,approval_nonce,approval_fingerprint,approved_users) FROM omni_marketing_email_approvals WHERE campaign_id='$a'" >"$tmp/nonce" 2>&1;then exit 1;fi
grep -q marketing_approval_replay_mismatch "$tmp/nonce"
test "$(q -c "SELECT jsonb_array_length(omni_marketing_email_preview(ARRAY['$u','$v','$w']::uuid[])->'eligible_user_ids')")" = 3
# Shared suppression table must exclude even a globally opted-in account.
q -c "INSERT INTO suppressed_emails VALUES('USER@EXAMPLE.INVALID')" >/dev/null
test "$(q -c "SELECT omni_marketing_email_preview(ARRAY['$u']::uuid[])->>'other_suppressed'")" = 1
if mk "'$u'" >"$tmp/suppressed" 2>&1;then exit 1;fi
grep -q marketing_audience_changed "$tmp/suppressed"
q -c "DELETE FROM suppressed_emails" >/dev/null
# An admin-inserted but unapproved channel row must not enter dispatch.
q -c "INSERT INTO notification_campaigns(title,campaign_type,category,status,scheduled_for) VALUES('Unapproved','marketing_email','promos','queued',now())" >/dev/null
test "$(q -c "SELECT jsonb_array_length(omni_marketing_email_due_campaigns(10))")" = 3
q -c "GRANT SELECT,UPDATE ON notification_campaigns TO authenticated" >/dev/null
if q -c "SET ROLE authenticated; UPDATE notification_campaigns SET status='sent' WHERE id='$a'" >"$tmp/direct" 2>&1;then exit 1;fi
grep -q marketing_campaign_service_authority_required "$tmp/direct"
# Test production clock gate exactly first; deterministic daytime test modifies only
# time-of-day expressions in a disposable database, not the candidate file.
local_hour="$(q -c "SELECT extract(hour FROM clock_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::int")"
if ((local_hour<8||local_hour>=22));then
 test "$(q -c "SELECT omni_marketing_email_claim_next('$a')->>'state'")" = quiet_hours
fi
q -c "SELECT pg_get_functiondef('omni_marketing_email_claim_next(uuid)'::regprocedure)" | sed "s/t=(now_at AT TIME ZONE 'Asia\/Kuala_Lumpur')::time;/t=time '12:00';/" > "$tmp/claim.sql"
q -c "SELECT pg_get_functiondef('omni_marketing_email_validate_lease(uuid,uuid,uuid,text)'::regprocedure)" | sed -e "s/t=(clock_timestamp() AT TIME ZONE 'Asia\/Kuala_Lumpur')::time;/t=time '12:00';/g" -e "s/(send_clock.started_at AT TIME ZONE 'Asia\/Kuala_Lumpur')::time/time '12:00'/g" > "$tmp/begin.sql"
grep -q "t=time '12:00'" "$tmp/claim.sql"
grep -q "t=time '12:00'" "$tmp/begin.sql"
q -f "$tmp/claim.sql" >/dev/null
q -f "$tmp/begin.sql" >/dev/null
# Cross-campaign recipient concurrency: exactly one ready and one skipped.
q -c "SELECT omni_marketing_email_claim_next('$a')" > "$tmp/a" & pa=$!
q -c "SELECT omni_marketing_email_claim_next('$b')" > "$tmp/b" & pb=$!
wait "$pa";wait "$pb"
test "$(grep -l '"state": "ready"' "$tmp/a" "$tmp/b" | wc -l)" = 1
test "$(grep -l '"state": "skipped"' "$tmp/a" "$tmp/b" | wc -l)" = 1
if grep -q '"state": "ready"' "$tmp/a";then winner="$a";else winner="$b";fi
tok="$(q -c "SELECT lease_token FROM omni_marketing_email_approvals WHERE campaign_id='$winner'")"
test -n "$tok"
test "$(q -c "SELECT omni_marketing_email_validate_lease('$winner','$tok','$u','wrong@example.invalid')")" = f
if q -c "SELECT omni_marketing_email_settle('$winner','$tok','$u','accepted','fake')" >"$tmp/no_start" 2>&1;then exit 1;fi
grep -q marketing_send_not_started "$tmp/no_start"
q -c "INSERT INTO suppressed_emails VALUES('USER@EXAMPLE.INVALID')" >/dev/null
test "$(q -c "SELECT omni_marketing_email_validate_lease('$winner','$tok','$u','user@example.invalid')")" = f
test "$(q -c "SELECT send_started_at IS NULL FROM omni_marketing_email_approvals WHERE campaign_id='$winner'")" = t
q -c "DELETE FROM suppressed_emails" >/dev/null
test "$(q -c "SELECT omni_marketing_email_validate_lease('$winner','$tok','$u','user@example.invalid')")" = t
test "$(q -c "SELECT omni_marketing_email_validate_lease('$winner','$tok','$u','user@example.invalid')")" = f
test "$(q -c "SELECT omni_marketing_email_settle('$winner','$tok','$u','accepted','fixture-provider-id')->>'provider_accepted'")" = true
# Actual FCM reservation RPC shares the same lock and refuses a new push after
# an email consumed the promotional window.
q -c "INSERT INTO profiles_private VALUES('$u',true,true,false,NULL,NULL,'Asia/Kuala_Lumpur'),('$w',true,true,false,NULL,NULL,'Asia/Kuala_Lumpur')" >/dev/null
test "$(q -c "SET request.jwt.claim.role='service_role'; SELECT reserve_promo_delivery_slots(ARRAY['$u']::uuid[],'push:after-email','campaign_dispatch')->0->>'reason'" | tail -1)" = cap_reached
if q -c "SELECT omni_marketing_email_settle('$winner','$tok','$u','accepted','again')" >"$tmp/replay" 2>&1;then exit 1;fi
grep -q marketing_lease_lost "$tmp/replay"
q -c "UPDATE marketing_email_consent SET opted_in=false,unsubscribed_at=now() WHERE user_id='$v'" >/dev/null
test "$(q -c "SELECT omni_marketing_email_claim_next('$a')->>'reason'")" = consent_withdrawn
test "$(q -c "SELECT omni_marketing_email_claim_next('$a')->>'state'")" = done
test "$(q -c "SELECT omni_marketing_email_claim_next('$b')->>'state'")" = done
# Cancellation between claim and provider start: no provider allowed.
lease="$(q -c "SELECT omni_marketing_email_claim_next('$c')->>'lease_token'")"
test -n "$lease"
test "$(q -c "SELECT omni_cancel_marketing_email_campaign('$c','$admin',(SELECT updated_at FROM notification_campaigns WHERE id='$c'))->>'state'")" = cancelled
test "$(q -c "SELECT omni_marketing_email_validate_lease('$c','$lease','$w','third@example.invalid')")" = f
if q -c "SELECT omni_marketing_email_settle('$c','$lease','$w','skipped',NULL)" >"$tmp/cancelled" 2>&1;then exit 1;fi
grep -q marketing_lease_lost "$tmp/cancelled"
test "$(q -c "SELECT skipped FROM omni_marketing_email_approvals WHERE campaign_id='$c'")" = 1
test "$(q -c "SELECT count(*) FROM promo_delivery_reservations")" = 2
# Push first -> email cannot claim. Cancelled expired pre-send lease is reconciled.
q -c "UPDATE promo_delivery_reservations SET reserved_at=now()-interval '2 days' WHERE user_id='$w'" >/dev/null
d="$(mk "'$w'")"
test "$(q -c "SET request.jwt.claim.role='service_role'; SELECT reserve_promo_delivery_slots(ARRAY['$w']::uuid[],'push:first','campaign_dispatch')->0->>'allowed'" | tail -1)" = true
test "$(q -c "SELECT omni_marketing_email_claim_next('$d')->>'reason'")" = frequency_cap
q -c "UPDATE promo_delivery_reservations SET reserved_at=now()-interval '2 days' WHERE user_id='$w'" >/dev/null
e="$(mk "'$w'")"
et="$(q -c "SELECT omni_marketing_email_claim_next('$e')->>'lease_token'")"
test -n "$et"
test "$(q -c "SELECT omni_marketing_email_validate_lease('$e','$et','$w','third@example.invalid')")" = t
q -c "UPDATE omni_marketing_email_approvals SET lease_until=now()-interval '1 second' WHERE campaign_id='$e'" >/dev/null
test "$(q -c "SELECT omni_marketing_email_claim_next('$e')->>'state'")" = done
test "$(q -c "SELECT ambiguous FROM omni_marketing_email_approvals WHERE campaign_id='$e'")" = 1
test "$(q -c "SELECT status FROM notification_campaigns WHERE id='$e'")" = failed
test "$(q -c "SELECT omni_marketing_email_claim_next('$e')->>'state'")" = idle
# Confirm must reject a now-ineligible signed recipient and leave nonce unspent.
if q -c "SELECT omni_create_marketing_email_campaign('$admin','Title','Body',NULL,'{}','en',ARRAY['$v']::uuid[],now(),repeat('z',22),repeat('b',64),ARRAY['$v']::uuid[])" >"$tmp/stale" 2>&1;then exit 1;fi
grep -q marketing_audience_changed "$tmp/stale"
test "$(q -c "SELECT count(*) FROM mcp_confirm_token_uses WHERE nonce=repeat('z',22)")" = 0
# Cancellation after the provider starts: retain pending lease; expiry settles uncertainty.
q -c "UPDATE promo_delivery_reservations SET reserved_at=now()-interval '2 days' WHERE user_id='$w'" >/dev/null
g="$(mk "'$w'")"
gt="$(q -c "SELECT omni_marketing_email_claim_next('$g')->>'lease_token'")"
test "$(q -c "SELECT omni_marketing_email_validate_lease('$g','$gt','$w','third@example.invalid')")" = t
test "$(q -c "SELECT omni_cancel_marketing_email_campaign('$g','$admin',(SELECT updated_at FROM notification_campaigns WHERE id='$g'))->>'in_flight_outcome_pending'")" = true
q -c "UPDATE omni_marketing_email_approvals SET lease_until=now()-interval '1 second' WHERE campaign_id='$g'" >/dev/null
test "$(q -c "SELECT omni_marketing_email_claim_next('$g')->>'state'")" = cancelled
test "$(q -c "SELECT ambiguous FROM omni_marketing_email_approvals WHERE campaign_id='$g'")" = 1
test "$(q -c "SELECT error_code FROM marketing_email_deliveries WHERE campaign_id='$g'")" = provider_outcome_unknown
if q -c "SELECT omni_marketing_email_settle('$g','$gt','$w','accepted','late')" >"$tmp/late" 2>&1;then exit 1;fi
grep -q marketing_lease_lost "$tmp/late"
test "$(q -c "SELECT count(*) FROM marketing_email_deliveries WHERE status='sent'")" = 1
# A provider-start check must not survive a blocking consent read past expiry.
# The worker uses real clock_timestamp() for the lease; only time-of-day policy
# checks above are overridden inside the disposable fixture.
expiry_user=00000000-0000-4000-8000-000000000005
q -c "INSERT INTO auth.users VALUES('$expiry_user','expiry@example.invalid',now()); INSERT INTO marketing_email_consent(user_id,opted_in,opted_in_at) VALUES('$expiry_user',true,now())" >/dev/null
expiry_campaign="$(mk "'$expiry_user'")"
expiry_token="$(q -c "SELECT omni_marketing_email_claim_next('$expiry_campaign')->>'lease_token'")"
test -n "$expiry_token"
wait_native_count(){
 local statement="$1" expected="$2" actual=''
 for ((attempt=0;attempt<120;attempt++));do
  actual="$(q -c "$statement")"
  if [[ "$actual" == "$expected" ]];then printf '%s' "$actual";return 0;fi
  sleep .01
 done
 echo "native observation failed: expected=$expected actual=$actual" >&2
 return 1
}
mkfifo "$tmp/expiry-consent"
PGAPPNAME=omni_marketing_expiry_holder q -q <"$tmp/expiry-consent" >"$tmp/expiry-holder" & expiry_holder=$!
exec 3>"$tmp/expiry-consent"
printf "BEGIN;\nSELECT user_id FROM public.marketing_email_consent WHERE user_id='%s' FOR UPDATE;\n" "$expiry_user" >&3
wait_native_count "SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND application_name='omni_marketing_expiry_holder' AND state='idle in transaction' AND query LIKE 'SELECT user_id FROM public.marketing_email_consent%'" 1 >/dev/null
q -c "UPDATE omni_marketing_email_approvals SET lease_until=clock_timestamp()+interval '1 second' WHERE campaign_id='$expiry_campaign'" >/dev/null
PGAPPNAME=omni_marketing_expiry_check q -c "SELECT omni_marketing_email_validate_lease('$expiry_campaign','$expiry_token','$expiry_user','expiry@example.invalid')" >"$tmp/expiry-result" & expiry_check=$!
expiry_blocked="$(wait_native_count "SELECT count(*) FROM pg_stat_activity waiter JOIN pg_stat_activity holder ON holder.pid=ANY(pg_blocking_pids(waiter.pid)) WHERE waiter.datname=current_database() AND waiter.application_name='omni_marketing_expiry_check' AND waiter.wait_event_type='Lock' AND holder.application_name='omni_marketing_expiry_holder'" 1)"
wait_native_count "SELECT (clock_timestamp()>lease_until)::int FROM omni_marketing_email_approvals WHERE campaign_id='$expiry_campaign'" 1 >/dev/null
printf 'COMMIT;\n\\q\n' >&3
exec 3>&-
wait "$expiry_holder";wait "$expiry_check"
test "$(cat "$tmp/expiry-result")" = f
test "$(q -c "SELECT send_started_at IS NULL FROM omni_marketing_email_approvals WHERE campaign_id='$expiry_campaign'")" = t
test "$(q -c "SELECT omni_marketing_email_claim_next('$expiry_campaign')->>'state'")" = done
test "$(q -c "SELECT failed||':'||ambiguous FROM omni_marketing_email_approvals WHERE campaign_id='$expiry_campaign'")" = 1:0
test "$(q -c "SELECT error_code FROM marketing_email_deliveries WHERE campaign_id='$expiry_campaign'")" = reservation_expired_before_send
echo "PASS observed consent lock crosses lease expiry: blocked=$expiry_blocked validation=false send_started_at=null expiry_reconciled=failed"
echo 'PASS native consent/dedupe + email candidate: disabled policy, role/ACL, immutable approved copy/channel, actual clock gate, concurrent shared recipient, wrong address, single provider-start fence, receipt replay, opt-out, cancellation. Provider ID fixture only.'
