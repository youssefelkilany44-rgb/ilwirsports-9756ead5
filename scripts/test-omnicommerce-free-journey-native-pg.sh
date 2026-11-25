#!/usr/bin/env bash
set -Eeuo pipefail
trap 'rc=$?; printf "FAIL at line %s: %s\n" "$LINENO" "$BASH_COMMAND" >&2; exit "$rc"' ERR
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_free_journey_$$"
tmp="$(mktemp -d)"
createdb "$db"
trap 'dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q(){ PGOPTIONS='-c request.jwt.claim.role=service_role -c TimeZone=UTC' psql -X -qAt -v ON_ERROR_STOP=1 -d "$db" "$@"; }
q -f scripts/fixtures/omnicommerce-push-native-schema.sql >/dev/null
q -f specs/omnicommerce-agent04-growth/push-delivery-receipts.sql >"$tmp/migration.log"
q -c "DROP FUNCTION public.omni_push_campaign_approved_users(uuid); DROP TABLE fixture_approved_users; CREATE TABLE mcp_confirm_token_uses(nonce text PRIMARY KEY,actor_id uuid,tool text);" >/dev/null
q -f specs/omnicommerce-agent04-growth/push-campaign-approval.sql >>"$tmp/migration.log"
q -f scripts/fixtures/omnicommerce-free-journey-native-schema.sql >>"$tmp/migration.log"
# Exact Agent02 30f7ce5 scoped quote + private shape helper, with immutable
# issued terms. Provenance/checksums are pinned in the fixture SQL; this runner
# tests the journey consumer and does not apply Agent02 issuance migrations.
q -f scripts/fixtures/omnicommerce-free-reward-quote-authority.sql >>"$tmp/migration.log"
q -f specs/omnicommerce-agent04-growth/free-product-journey.sql >>"$tmp/migration.log"
q -c "SELECT version()"
q -f scripts/fixtures/omnicommerce-free-journey-native-cases.sql
# Hold one real transaction at provider-start, observe the second connection
# blocked on the shared per-user promo lock, then prove only one may start.
mkfifo "$tmp/first-input"
PGOPTIONS='-c request.jwt.claim.role=service_role -c TimeZone=UTC' PGAPPNAME='journey-first' psql -X -qAt -v ON_ERROR_STOP=1 -d "$db" <"$tmp/first-input" >"$tmp/first.log" 2>&1 & first_pid=$!
exec 3>"$tmp/first-input"
printf "BEGIN; SELECT omni_begin_free_journey_email((lease->>'campaign_id')::uuid,(lease->>'lease_token')::uuid,(seed->>'user')::uuid,'fixture-'||(seed->>'user')||'@example.test',true) FROM test_saved WHERE name='concurrent-email';\n" >&3
ready=0
for _ in $(seq 1 100); do
 if test "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='journey-first' AND state='idle in transaction'")" = 1; then ready=1;break;fi
 sleep 0.02
done
test "$ready" = 1
PGOPTIONS='-c request.jwt.claim.role=service_role -c TimeZone=UTC' PGAPPNAME='journey-second' psql -X -qAt -v ON_ERROR_STOP=1 -d "$db" -c "SELECT omni_begin_free_journey_email((lease->>'campaign_id')::uuid,(lease->>'lease_token')::uuid,(seed->>'user')::uuid,'fixture-'||(seed->>'user')||'@example.test',true) FROM test_saved WHERE name='concurrent-email';" >"$tmp/second.log" 2>&1 & second_pid=$!
blocked=0
for _ in $(seq 1 100); do
 if test "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='journey-second' AND wait_event_type='Lock' AND cardinality(pg_blocking_pids(pid))>0")" = 1;then blocked=1;break;fi
 sleep 0.02
done
printf 'COMMIT;\n' >&3
exec 3>&-
wait "$first_pid";wait "$second_pid"
test "$blocked" = 1
grep -q '^t$' "$tmp/first.log"
grep -q '^f$' "$tmp/second.log"
q <<'SQL'
SELECT test_assert((SELECT count(*)=1 FROM promo_delivery_reservations WHERE user_id=(SELECT (seed->>'user')::uuid FROM test_saved WHERE name='concurrent-email')),'concurrent provider start reserves once');
SELECT test_assert((SELECT count(*)=1 FROM marketing_email_deliveries WHERE user_id=(SELECT (seed->>'user')::uuid FROM test_saved WHERE name='concurrent-email')),'concurrent provider start creates one email receipt');
SELECT omni_settle_free_journey_email((lease->>'campaign_id')::uuid,(lease->>'lease_token')::uuid,(seed->>'user')::uuid,'accepted','fixture-concurrent') FROM test_saved WHERE name='concurrent-email';
SQL
# Force the harder inverse order: source lock first, provider holds journey and
# waits on source, then source revokes/restores. Stop receipt must not acquire an
# implicit FK lock on journey, and final validation must see the new tombstone.
mkfifo "$tmp/revoke-input"
PGOPTIONS='-c request.jwt.claim.role=service_role -c TimeZone=UTC' PGAPPNAME='journey-source' psql -X -qAt -v ON_ERROR_STOP=1 -d "$db" <"$tmp/revoke-input" >"$tmp/revoke-first.log" 2>&1 & first_pid=$!
exec 3>"$tmp/revoke-input"
printf "BEGIN; SELECT id FROM product_entitlements WHERE id=(SELECT (seed->>'entitlement')::uuid FROM test_saved WHERE name='concurrent-revoke') FOR UPDATE;\n" >&3
ready=0
for _ in $(seq 1 100); do
 if test "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='journey-source' AND state='idle in transaction'")" = 1;then ready=1;break;fi
 sleep 0.02
done
test "$ready" = 1
PGOPTIONS='-c request.jwt.claim.role=service_role -c TimeZone=UTC' PGAPPNAME='journey-source-waiter' psql -X -qAt -v ON_ERROR_STOP=1 -d "$db" -c "SELECT omni_begin_free_journey_email((lease->>'campaign_id')::uuid,(lease->>'lease_token')::uuid,(seed->>'user')::uuid,'fixture-'||(seed->>'user')||'@example.test',true) FROM test_saved WHERE name='concurrent-revoke';" >"$tmp/revoke-second.log" 2>&1 & second_pid=$!
blocked=0
for _ in $(seq 1 100); do
 if test "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='journey-source-waiter' AND wait_event_type='Lock' AND cardinality(pg_blocking_pids(pid))>0")" = 1;then blocked=1;break;fi
 sleep 0.02
done
printf "UPDATE product_entitlements SET status='revoked' WHERE id=(SELECT (seed->>'entitlement')::uuid FROM test_saved WHERE name='concurrent-revoke'); UPDATE product_entitlements SET status='active' WHERE id=(SELECT (seed->>'entitlement')::uuid FROM test_saved WHERE name='concurrent-revoke'); COMMIT;\n" >&3
exec 3>&-
wait "$first_pid";wait "$second_pid"
test "$blocked" = 1
grep -q '^f$' "$tmp/revoke-second.log"
q <<'SQL'
SELECT test_assert((SELECT count(*)=0 FROM promo_delivery_reservations WHERE user_id=(SELECT (seed->>'user')::uuid FROM test_saved WHERE name='concurrent-revoke')),'revoked/restored source blocks before promo reservation');
SELECT test_assert((SELECT state='stopped' AND reason='access_revoked' FROM omni_free_journeys WHERE id=(SELECT (seed->>'journey')::uuid FROM test_saved WHERE name='concurrent-revoke')),'post-lock permanent stop receipt is visible');
SELECT omni_settle_free_journey_email((lease->>'campaign_id')::uuid,(lease->>'lease_token')::uuid,(seed->>'user')::uuid,'skipped') FROM test_saved WHERE name='concurrent-revoke';
SQL
# Every clock boundary is crossed only AFTER pg_stat_activity proves the
# provider connection is waiting on the held advisory/row/source lock.
q -f scripts/fixtures/omnicommerce-free-journey-lock-clock-cases.sql
for spec in 'email quiet advisory' 'email quiet source' 'push quiet journey' 'push quiet source' 'email horizon source' 'push horizon source' 'email lease source' 'email fresh_stamp source' 'push fresh_stamp source' 'push attempt_lease source' 'push quiet history' 'push attempt_lease history' 'push fresh_stamp history'; do
 read -r channel boundary held <<<"$spec"
 case_name="$channel-$boundary-$held"
 q -c "SELECT test_clock_wait_seed('$case_name','$channel','$boundary')" >/dev/null
 case "$held" in
  advisory) lock_sql="SELECT pg_advisory_xact_lock(hashtextextended('ilwir.promo_delivery:'||(seed->>'user'),0)) FROM test_saved WHERE name='$case_name'";;
  journey) lock_sql="SELECT id FROM omni_free_journeys WHERE id=(SELECT (seed->>'journey')::uuid FROM test_saved WHERE name='$case_name') FOR UPDATE";;
  source) lock_sql="SELECT id FROM product_entitlements WHERE id=(SELECT (seed->>'entitlement')::uuid FROM test_saved WHERE name='$case_name') FOR UPDATE";;
  history)
   read -r history_user history_id <<<"$(q -F ' ' -c "SELECT d.recipient_id,d.notification_id FROM push_delivery_attempts d JOIN test_saved s ON d.campaign_id=(s.lease->>'campaign_id')::uuid WHERE s.name='$case_name'")"
   lock_sql="SET LOCAL request.jwt.claim.role='authenticated'; SET LOCAL request.jwt.claim.sub='$history_user'; SET LOCAL ROLE authenticated;
    WITH changed AS (UPDATE public.notification_history SET opened_at=coalesce(opened_at,clock_timestamp()) WHERE id='$history_id' AND user_id=auth.uid() RETURNING id)
    SELECT test_assert(current_user='authenticated' AND auth.role()='authenticated' AND (SELECT count(*) FROM changed)=1,'authenticated linked inbox mutation'),
     jsonb_build_object('case','$case_name','mutation_role',current_user,'jwt_role',auth.role(),'updated_rows',(SELECT count(*) FROM changed));
    RESET ROLE; SET LOCAL request.jwt.claim.role='service_role'";;
 esac
 mkfifo "$tmp/clock-$case_name-input"
 PGOPTIONS='-c request.jwt.claim.role=service_role -c TimeZone=UTC' PGAPPNAME="clock-owner-$case_name" psql -X -qAt -v ON_ERROR_STOP=1 -d "$db" <"$tmp/clock-$case_name-input" >"$tmp/clock-$case_name-owner.log" 2>&1 & owner_pid=$!
 exec 3>"$tmp/clock-$case_name-input"
 printf 'BEGIN; %s;\n' "$lock_sql" >&3
 ready=0
 for _ in $(seq 1 100);do
  if test "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='clock-owner-$case_name' AND state='idle in transaction'")" = 1;then ready=1;break;fi
  sleep 0.02
 done
 test "$ready" = 1
 PGOPTIONS='-c request.jwt.claim.role=service_role -c TimeZone=UTC' PGAPPNAME="clock-waiter-$case_name" psql -X -qAt -v ON_ERROR_STOP=1 -d "$db" -c "SELECT test_clock_wait_start('$case_name','$channel','$boundary')" >"$tmp/clock-$case_name-waiter.log" 2>&1 & waiter_pid=$!
 blocked=0
 for _ in $(seq 1 100);do
  if test "$(q -c "SELECT count(*) FROM pg_stat_activity waiter WHERE application_name='clock-waiter-$case_name' AND wait_event_type='Lock' AND EXISTS(SELECT 1 FROM pg_stat_activity owner WHERE owner.application_name='clock-owner-$case_name' AND owner.pid=ANY(pg_blocking_pids(waiter.pid)))")" = 1;then blocked=1;break;fi
  sleep 0.02
 done
 test "$blocked" = 1
 if test "$held" = history;then
  printf 'OBSERVED authenticated history blocker: %s\n' "$case_name"
 fi
 case "$boundary" in
  quiet)
   if test "$held" = history;then
    q -c "SELECT test_assert((SELECT query_start FROM pg_stat_activity WHERE application_name='clock-waiter-$case_name')<(SELECT (seed->>'quiet_boundary')::timestamptz FROM test_saved WHERE name='$case_name'),'linked history call began before actual quiet boundary'); UPDATE test_clock SET now_at=(SELECT (seed->>'quiet_boundary')::timestamptz+interval '1 millisecond' FROM test_saved WHERE name='$case_name'); SELECT pg_sleep(greatest(0,extract(epoch FROM ((SELECT (seed->>'quiet_boundary')::timestamptz FROM test_saved WHERE name='$case_name')-clock_timestamp())))+0.05);" >/dev/null
   else q -c "UPDATE test_clock SET now_at=now_at+interval '2 seconds'" >/dev/null;fi;;
  horizon) q -c "UPDATE test_clock SET now_at=now_at+interval '2 seconds'" >/dev/null;;
  lease) q -c "UPDATE test_clock SET now_at=now_at+interval '3 minutes'" >/dev/null;;
  fresh_stamp) q -c "UPDATE test_clock SET now_at=now_at+interval '30 seconds'" >/dev/null;;
  attempt_lease) q -c "SELECT pg_sleep(greatest(0,extract(epoch FROM (lease_until-clock_timestamp()))+0.05)) FROM push_delivery_attempts WHERE campaign_id=(SELECT (lease->>'campaign_id')::uuid FROM test_saved WHERE name='$case_name')" >/dev/null;;
 esac
 printf 'COMMIT;\n' >&3
 exec 3>&-
 wait "$owner_pid"
 if test "$held" = history;then cat "$tmp/clock-$case_name-owner.log";fi
 if ! wait "$waiter_pid";then cat "$tmp/clock-$case_name-waiter.log";exit 1;fi
 if test "$boundary" = fresh_stamp;then expected=t;else expected=f;fi
 if ! grep -q "^$expected$" "$tmp/clock-$case_name-waiter.log";then
  printf 'Unexpected post-lock result: %s (expected %s)\n' "$case_name" "$expected"
  cat "$tmp/clock-$case_name-waiter.log"
  exit 1
 fi
 q -c "SELECT test_clock_wait_assert('$case_name','$channel','$boundary')" >/dev/null
 printf 'PASS observed lock boundary: %s\n' "$case_name"
done
echo 'PASS durable digital journey: exact Agent02 scoped issued-term quote binding, future-policy edit/disable preserves grants, malformed scope/source/welcome refusals, default-off/ACL, three contacts/immutable21d/DST, download dedupe, permanent consent/revocation stops, paid conversion, cancellation/unknown no resend, actual linked push approval/start/receipts, cross-channel fresh caps, bounded enrollment without starvation, and observed concurrent starts/source-revocation fencing. No provider/network sends.'
