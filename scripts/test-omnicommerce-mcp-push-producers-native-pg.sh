#!/usr/bin/env bash
set -Eeuo pipefail
trap 'rc=$?; printf "FAIL at line %s: %s\n" "$LINENO" "$BASH_COMMAND" >&2; exit "$rc"' ERR
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_push_producers_$$"
tmp="$(mktemp -d)"
createdb "$db"
trap 'dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q(){ PGOPTIONS='-c request.jwt.claim.role=service_role -c TimeZone=UTC' psql -X -qAt -v ON_ERROR_STOP=1 -d "$db" "$@"; }
q -f scripts/fixtures/omnicommerce-push-native-schema.sql >/dev/null
q -f specs/omnicommerce-agent04-growth/push-delivery-receipts.sql >"$tmp/migrations.log"
q -f scripts/fixtures/omnicommerce-mcp-push-producer-schema.sql >>"$tmp/migrations.log"
q -f supabase/migrations/20261102160000_product_launch_campaign_atomic_queue.sql >>"$tmp/migrations.log"
q -f specs/omnicommerce-agent04-growth/push-campaign-approval.sql >>"$tmp/migrations.log"
q <<'SQL'
SELECT version();
SELECT test_error($q$SELECT admin_queue_product_launch_campaign(
 '00000000-0000-4000-8000-000000000001',repeat('o',22),'00000000-0000-4000-8000-000000000010',
 'Training Tee — New Drop','Fixture copy only','/product/training-tee','{"type":"all"}','all_athletes',NULL,
 'Fixture reviewed draft','["push"]','[]')$q$,'push_campaign_approval_required');
SELECT test_assert((SELECT count(*)=0 FROM push_campaigns) AND (SELECT count(*)=0 FROM mcp_confirm_token_uses)
 AND (SELECT count(*)=0 FROM store_audit_log),'real old RPC plus new guard rolls back entirely');
SELECT 'PASS negative control: original product-launch RPC is incompatible with canonical draft guard';
SQL
q -f specs/omnicommerce-agent04-growth/mcp-push-producer-drafts.sql >>"$tmp/migrations.log"
q <<'SQL'
SELECT test_error($q$SELECT admin_queue_product_launch_campaign(
 '00000000-0000-4000-8000-000000000001',repeat('o',22),'00000000-0000-4000-8000-000000000010',
 'Training Tee — New Drop','Fixture copy only','/product/training-tee','{"type":"all"}','all_athletes',NULL,
 'Fixture reviewed draft','["push"]','[]')$q$,'PRODUCT_LAUNCH_CANONICAL_DRAFT_REQUIRED');
SELECT test_assert((SELECT count(*)=0 FROM mcp_confirm_token_uses),'legacy refusal consumes no token');
SQL
q -f scripts/fixtures/omnicommerce-mcp-push-producer-cases.sql

# Each competitor uses a real independent backend. Observe an actual lock wait
# before releasing the first transaction; no timing-only concurrency assertion.
contend(){
 local label="$1" first_sql="$2" second_sql="$3" release_sql="${4:-COMMIT;}"
 mkfifo "$tmp/$label-input"
 PGOPTIONS='-c request.jwt.claim.role=service_role -c TimeZone=UTC' PGAPPNAME="producer-$label-first" psql -X -qAt -v ON_ERROR_STOP=1 -d "$db" <"$tmp/$label-input" >"$tmp/$label-first.log" 2>&1 & first_pid=$!
 exec 3>"$tmp/$label-input"
 printf 'BEGIN; %s\n' "$first_sql" >&3
 ready=0
 for _ in $(seq 1 100); do
  if test "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='producer-$label-first' AND state='idle in transaction'")" = 1; then ready=1;break;fi
  sleep 0.02
 done
 test "$ready" = 1
 PGOPTIONS='-c request.jwt.claim.role=service_role -c TimeZone=UTC' PGAPPNAME="producer-$label-second" psql -X -qAt -v ON_ERROR_STOP=1 -d "$db" -c "$second_sql" >"$tmp/$label-second.log" 2>&1 & second_pid=$!
 blocked=0
 for _ in $(seq 1 100); do
  if test "$(q -c "SELECT count(*) FROM pg_stat_activity waiter WHERE application_name='producer-$label-second' AND wait_event_type='Lock' AND EXISTS(SELECT 1 FROM pg_stat_activity owner WHERE owner.application_name='producer-$label-first' AND owner.pid=ANY(pg_blocking_pids(waiter.pid)))")" = 1; then blocked=1;break;fi
  sleep 0.02
 done
 if test "$blocked" = 1; then printf 'OBSERVED independent-session lock wait: %s\n' "$label"; fi
 printf '%s\n' "$release_sql" >&3
 exec 3>&-
 if ! wait "$first_pid"; then cat "$tmp/$label-first.log"; return 1; fi
 if ! wait "$second_pid"; then cat "$tmp/$label-second.log"; return 1; fi
 test "$blocked" = 1
 if [[ "$label" == history-* ]]; then cat "$tmp/$label-first.log" "$tmp/$label-second.log"; fi
 printf 'PASS observed independent-session contention: %s\n' "$label"
}
contend nonce \
 "SELECT fixture_save_draft(repeat('u',22));" \
 "SELECT test_assert((fixture_save_draft(repeat('u',22))->>'replayed')::boolean,'waiting same-token request reconciles');"
q -c "SELECT test_assert((SELECT count(*)=1 FROM omni_mcp_push_draft_receipts WHERE nonce=repeat('u',22)),'one receipt for concurrent same token');"

contend delayed-approval \
 "SELECT fixture_approve_draft(campaign_id,repeat('v',22)) FROM fixture_saved WHERE name='delayed-first';" \
 "SELECT test_error(format('SELECT fixture_approve_draft(%L,repeat(''w'',22))',campaign_id),'mcp_product_launch_cap_reached') FROM fixture_saved WHERE name='delayed-second';"
q <<'SQL'
SELECT test_assert((SELECT count(*)=1 FROM omni_mcp_product_launch_admissions WHERE campaign_id IN (SELECT campaign_id FROM fixture_saved)),'only one concurrent old draft receives fresh approval admission');
SELECT test_assert(NOT EXISTS(SELECT 1 FROM mcp_confirm_token_uses WHERE nonce=repeat('w',22)),'losing canonical nonce unspent');
SELECT fixture_cancel_drafts();
SQL
contend draft-cap \
 "SELECT fixture_save_draft(repeat('x',22),'00000000-0000-4000-8000-000000000010');" \
 "SELECT test_error('SELECT fixture_save_draft(repeat(''y'',22),''00000000-0000-4000-8000-000000000010'')','mcp_product_launch_cap_reached');"
q <<'SQL'
SELECT test_assert(NOT EXISTS(SELECT 1 FROM mcp_confirm_token_uses WHERE nonce=repeat('y',22)),'competing draft loses without consuming nonce');
SELECT fixture_cancel_drafts();
SQL
contend source-revoke \
 "SELECT id FROM products WHERE id='00000000-0000-4000-8000-000000000010' FOR UPDATE;" \
 "SELECT test_error('SELECT fixture_save_draft(repeat(''z'',22),''00000000-0000-4000-8000-000000000010'')','mcp_product_launch_source_invalid');" \
 "UPDATE products SET is_active=false WHERE id='00000000-0000-4000-8000-000000000010'; COMMIT;"
q <<'SQL'
SELECT test_assert(NOT EXISTS(SELECT 1 FROM mcp_confirm_token_uses WHERE nonce=repeat('z',22)),'revoked source refuses a waiting draft transaction');
SELECT test_assert(NOT EXISTS(SELECT 1 FROM push_campaigns WHERE status='draft'),'no campaign remains from revoked source race');
SELECT test_assert((SELECT count(*) FROM store_audit_log)=(SELECT count(*) FROM omni_mcp_push_draft_receipts),'every committed draft has exactly one required audit');
SELECT test_assert((SELECT tgenabled='O' FROM pg_trigger WHERE tgrelid='omni_mcp_push_draft_receipts'::regclass AND tgname='omni_mcp_push_draft_evidence_guard'),'fixture clock control restored immutable evidence trigger');
UPDATE products SET is_active=true WHERE id='00000000-0000-4000-8000-000000000010';
INSERT INTO fixture_saved VALUES('expiring-promo',(fixture_save_draft(repeat('A',22))->>'campaign_id')::uuid);
SELECT fixture_approve_draft(campaign_id,repeat('B',22)) FROM fixture_saved WHERE name='expiring-promo';
SQL
# Expiration is set relative to the observed waiter's actual statement start,
# then allowed to pass before releasing its product lock. A pre-wait timestamp
# would count this promo and incorrectly refuse the otherwise eligible draft.
contend waited-cap \
 "SELECT id FROM products WHERE id='00000000-0000-4000-8000-000000000010' FOR UPDATE;" \
 "SELECT test_assert(fixture_save_draft(repeat('C',22),'00000000-0000-4000-8000-000000000010')->>'campaign_status'='draft','fresh cap time after source wait');" \
 "UPDATE push_campaigns SET created_at=(SELECT query_start FROM pg_stat_activity WHERE application_name='producer-waited-cap-second')-interval '24 hours'+interval '50 milliseconds' WHERE id=(SELECT campaign_id FROM fixture_saved WHERE name='expiring-promo'); SELECT pg_sleep(0.1); COMMIT;"
q -c "SELECT test_assert(EXISTS(SELECT 1 FROM mcp_confirm_token_uses WHERE nonce=repeat('C',22)),'post-wait cap admits exactly the newly eligible draft');"

# Keep the real source row unchanged while the real canonical start RPC waits.
# The attempt has a shortened fixture lease, with its original claimed token;
# all production start functions and clocks remain unmodified.
q -c "SELECT fixture_prepare_start_wait('start-lease',repeat('D',22),repeat('E',22),'lease');"
contend start-lease \
 "SELECT id FROM products WHERE id='00000000-0000-4000-8000-000000000010' FOR UPDATE;" \
 "SELECT test_error(format('SELECT start_push_delivery(%L,%L)',d.id,d.claim_token),'push_claim_expired_before_provider') FROM push_delivery_attempts d JOIN fixture_start_waits w ON w.attempt_id=d.id WHERE w.name='start-lease';" \
 "SELECT test_assert((SELECT query_start FROM pg_stat_activity WHERE application_name='producer-start-lease-second')<(SELECT boundary_at FROM fixture_start_waits WHERE name='start-lease'),'start began with unexpired fixture claim'); SELECT pg_sleep(greatest(0,extract(epoch FROM ((SELECT boundary_at FROM fixture_start_waits WHERE name='start-lease')-clock_timestamp())))+0.05); COMMIT;"
q <<'SQL'
SELECT test_assert(d.state='claimed' AND d.provider_started_at IS NULL AND c.provider_started_count=0
 AND r.reserved_at=w.reserved_at AND r.initial_reserved_at IS NULL,'expired product waiter has no start or cap-retime evidence')
FROM fixture_start_waits w JOIN push_delivery_attempts d ON d.id=w.attempt_id JOIN push_campaigns c ON c.id=w.campaign_id
JOIN promo_delivery_reservations r ON r.campaign_id=c.id AND r.user_id=w.user_id WHERE w.name='start-lease';
SELECT fixture_prepare_start_wait('start-quiet',repeat('F',22),repeat('G',22),'quiet');
SQL

# Quiet hours are fixed before preview/claim so preferences_at_claim remains
# exact. The source lock is released after that real UTC boundary has passed.
contend start-quiet \
 "SELECT id FROM products WHERE id='00000000-0000-4000-8000-000000000010' FOR UPDATE;" \
 "SELECT test_assert(NOT start_push_delivery(d.id,d.claim_token),'quiet boundary after unchanged product wait refuses provider start') FROM push_delivery_attempts d JOIN fixture_start_waits w ON w.attempt_id=d.id WHERE w.name='start-quiet';" \
 "SELECT test_assert((SELECT query_start FROM pg_stat_activity WHERE application_name='producer-start-quiet-second')<(SELECT boundary_at FROM fixture_start_waits WHERE name='start-quiet'),'start began before custom quiet hours'); SELECT pg_sleep(greatest(0,extract(epoch FROM ((SELECT boundary_at FROM fixture_start_waits WHERE name='start-quiet')-clock_timestamp())))+0.05); COMMIT;"
q <<'SQL'
SELECT test_assert(d.state='skipped' AND d.error_code='promotional_policy_changed' AND d.provider_started_at IS NULL
 AND c.provider_started_count=0 AND r.reserved_at=w.reserved_at AND r.initial_reserved_at IS NULL,
 'quiet product waiter leaves no provider start or cap retime')
FROM fixture_start_waits w JOIN push_delivery_attempts d ON d.id=w.attempt_id JOIN push_campaigns c ON c.id=w.campaign_id
JOIN promo_delivery_reservations r ON r.campaign_id=c.id AND r.user_id=w.user_id WHERE w.name='start-quiet';
SELECT fixture_prepare_start_wait('start-prefs-quiet',repeat('L',22),repeat('M',22),'quiet');
SQL
# A separate unchanged preference-row wait proves the promo clock is sampled
# after reservation/preference locking, not merely after the product hook.
contend start-prefs-quiet \
 "SELECT id FROM profiles_private WHERE id=(SELECT user_id FROM fixture_start_waits WHERE name='start-prefs-quiet') FOR UPDATE;" \
 "SELECT test_assert(NOT start_push_delivery(d.id,d.claim_token),'quiet boundary after unchanged preference wait refuses provider start') FROM push_delivery_attempts d JOIN fixture_start_waits w ON w.attempt_id=d.id WHERE w.name='start-prefs-quiet';" \
 "SELECT test_assert((SELECT query_start FROM pg_stat_activity WHERE application_name='producer-start-prefs-quiet-second')<(SELECT boundary_at FROM fixture_start_waits WHERE name='start-prefs-quiet'),'preference waiter began before custom quiet hours'); SELECT pg_sleep(greatest(0,extract(epoch FROM ((SELECT boundary_at FROM fixture_start_waits WHERE name='start-prefs-quiet')-clock_timestamp())))+0.05); COMMIT;"
q <<'SQL'
SELECT test_assert(d.state='skipped' AND d.error_code='promotional_policy_changed' AND d.provider_started_at IS NULL
 AND c.provider_started_count=0 AND r.reserved_at=w.reserved_at AND r.initial_reserved_at IS NULL,
 'quiet preference waiter leaves no provider start or cap retime')
FROM fixture_start_waits w JOIN push_delivery_attempts d ON d.id=w.attempt_id JOIN push_campaigns c ON c.id=w.campaign_id
JOIN promo_delivery_reservations r ON r.campaign_id=c.id AND r.user_id=w.user_id WHERE w.name='start-prefs-quiet';
SELECT fixture_prepare_start_wait('start-current',repeat('H',22),repeat('I',22),'current');
SQL
contend start-current \
 "SELECT id FROM products WHERE id='00000000-0000-4000-8000-000000000010' FOR UPDATE;" \
 "SELECT test_assert(start_push_delivery(d.id,d.claim_token),'unchanged source inside current lease remains sendable') FROM push_delivery_attempts d JOIN fixture_start_waits w ON w.attempt_id=d.id WHERE w.name='start-current';"
q <<'SQL'
SELECT test_assert(d.state='provider_started' AND c.provider_started_count=1
 AND r.initial_reserved_at=w.reserved_at AND r.reserved_at>=d.claimed_at,'allowed product wait records one start using the same reservation')
FROM fixture_start_waits w JOIN push_delivery_attempts d ON d.id=w.attempt_id JOIN push_campaigns c ON c.id=w.campaign_id
JOIN promo_delivery_reservations r ON r.campaign_id=c.id AND r.user_id=w.user_id WHERE w.name='start-current';
SELECT fixture_prepare_start_wait('start-missing-hook',repeat('J',22),repeat('K',22),'current');
ALTER FUNCTION public.omni_mcp_push_producer_source_allowed(uuid) RENAME TO fixture_missing_producer_hook;
SELECT test_assert(NOT start_push_delivery(d.id,d.claim_token),'installed producer table with missing exact source hook fails closed')
FROM push_delivery_attempts d JOIN fixture_start_waits w ON w.attempt_id=d.id WHERE w.name='start-missing-hook';
SELECT test_assert(d.provider_started_at IS NULL AND c.provider_started_count=0
 AND r.reserved_at=w.reserved_at AND r.initial_reserved_at IS NULL,'missing hook cannot start or retime a reservation')
FROM fixture_start_waits w JOIN push_delivery_attempts d ON d.id=w.attempt_id JOIN push_campaigns c ON c.id=w.campaign_id
JOIN promo_delivery_reservations r ON r.campaign_id=c.id AND r.user_id=w.user_id WHERE w.name='start-missing-hook';
ALTER FUNCTION public.fixture_missing_producer_hook(uuid) RENAME TO omni_mcp_push_producer_source_allowed;
SELECT 'PASS product/preference-lock lease/quiet fences, current lease positive control and missing-hook refusal';
SQL

# A real authenticated inbox update holds only the exact history row. Its
# permitted opened_at/clicked_at mutation occurs under the actual RLS policy
# and column grants, then remains uncommitted while provider-start waits.
# Keep observations for all cases before asserting the old-vs-fixed outcome.
for spec in 'lease N O opened_at' 'quiet P Q clicked_at' 'current R S opened_at'; do
 read -r history_kind draft_nonce approval_nonce history_column <<<"$spec"
 history_name="history-$history_kind"
 q -c "SELECT fixture_prepare_start_wait('$history_name',repeat('$draft_nonce',22),repeat('$approval_nonce',22),'$history_kind');"
 read -r history_user history_id <<<"$(q -F ' ' -c "SELECT user_id,history_id FROM fixture_start_waits WHERE name='$history_name'")"
 history_lock="SET LOCAL request.jwt.claim.role='authenticated'; SET LOCAL request.jwt.claim.sub='$history_user'; SET LOCAL ROLE authenticated;
 WITH changed AS (UPDATE public.notification_history SET $history_column=coalesce($history_column,clock_timestamp()) WHERE id='$history_id' AND user_id=auth.uid() RETURNING id)
 SELECT test_assert(current_user='authenticated' AND auth.role()='authenticated' AND (SELECT count(*) FROM changed)=1,'authenticated inbox mutation holds exact history'),
 jsonb_build_object('case','$history_name','mutation_role',current_user,'jwt_role',auth.role(),'updated_rows',(SELECT count(*) FROM changed));
 RESET ROLE; SET LOCAL request.jwt.claim.role='service_role';"
 history_release='COMMIT;'
 if test "$history_kind" != current; then
  history_release="SELECT test_assert((SELECT query_start FROM pg_stat_activity WHERE application_name='producer-$history_name-second')<(SELECT boundary_at FROM fixture_start_waits WHERE name='$history_name'),'history provider call began before boundary'); SELECT pg_sleep(greatest(0,extract(epoch FROM ((SELECT boundary_at FROM fixture_start_waits WHERE name='$history_name')-clock_timestamp())))+0.05); COMMIT;"
 fi
 contend "$history_name" "$history_lock" "SELECT fixture_history_start_result('$history_name');" "$history_release"
done
q <<'SQL'
SELECT fixture_assert_history_waits();
SELECT 'PASS authenticated history waits: expired lease rollback, quiet refusal and valid provider-start control';
SQL
printf 'PASS actual old RPC + canonical approval/delivery + atomic draft patch: ACL, audit/nonce rollback, replay, stale source, delayed fresh cap, concurrent admissions, product-lock timing, provider-start revocation and late evidence. No provider/network sends.\n'
