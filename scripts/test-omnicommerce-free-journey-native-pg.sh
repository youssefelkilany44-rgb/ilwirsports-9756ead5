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
echo 'PASS durable digital journey: exact Agent02 grant/access/quote binding, default-off/ACL, three contacts/immutable21d/DST, download dedupe, permanent consent/revocation stops, paid conversion, reward drift, cancellation/unknown no resend, actual linked push approval/start/receipts, cross-channel fresh caps, bounded enrollment without starvation, and observed concurrent starts/source-revocation fencing. No provider/network sends.'
