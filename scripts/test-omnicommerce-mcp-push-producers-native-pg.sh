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
  if test "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='producer-$label-second' AND wait_event_type='Lock' AND cardinality(pg_blocking_pids(pid))>0")" = 1; then blocked=1;break;fi
  sleep 0.02
 done
 printf '%s\n' "$release_sql" >&3
 exec 3>&-
 wait "$first_pid";wait "$second_pid"
 test "$blocked" = 1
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
printf 'PASS actual old RPC + canonical approval/delivery + atomic draft patch: ACL, audit/nonce rollback, replay, stale source, delayed fresh cap, concurrent admissions, provider-start revocation and late evidence. No provider/network sends.\n'
