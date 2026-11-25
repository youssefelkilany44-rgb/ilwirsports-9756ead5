#!/usr/bin/env bash
# Disposable, local native PostgreSQL publication-authority regression.
# No provider calls, real customer fixtures, production URL or credential input.
# Existing migrations are loaded unchanged; only missing fixture tables are added.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGPASSFILE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."

db="omni_publish_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
declare -A session_pids=() session_fds=()
checks=0
createdb "$db"
cleanup() {
  local rc=$? session
  trap - EXIT
  set +e
  for session in "${!session_pids[@]}"; do
    kill "${session_pids[$session]}" 2>/dev/null
    wait "${session_pids[$session]}" 2>/dev/null
  done
  if (( rc != 0 )); then
    for log in "$tmp"/*.log; do
      [[ -f "$log" ]] && { printf '\nFailure evidence: %s\n' "$(basename "$log")"; tail -n 45 "$log"; }
    done
  fi
  dropdb --if-exists --force "$db" >/dev/null 2>&1
  rm -rf "$tmp"
  exit "$rc"
}
trap cleanup EXIT
q() { psql -X -q -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }
pass() { checks=$((checks + 1)); printf 'PASS %s\n' "$*"; }
assert_eq() { [[ "$1" == "$2" ]] || fail "$3 (expected $2; got $1)"; }
if command -v rg >/dev/null 2>&1; then matcher=(rg -q); else matcher=(grep -Eq); fi

q -c 'SELECT version();'
q -f src/test/fixtures/omnicommerce-merchant-native-bootstrap.sql >/dev/null
q <<'SQL'
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
-- Exercise the SQL service-role check instead of the bootstrap's constant claim.
CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon')
$$;
SQL
q -f supabase/migrations/20261017092000_store_safe_delete_and_audit.sql >/dev/null
q -f supabase/migrations/20261124223400_omnicommerce_product_replay_binding.sql >/dev/null
q -f supabase/migrations/20261022099000_mcp_confirm_token_uses.sql >/dev/null
q <<'SQL'
ALTER TABLE products
  ADD COLUMN payment_rails jsonb NOT NULL DEFAULT '{"hitpay":true,"whatsapp":true,"duitnow":true}',
  ADD COLUMN delivery_method text,
  ADD COLUMN catalog_visible boolean NOT NULL DEFAULT false,
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN draft_of uuid REFERENCES products(id),
  ADD COLUMN billing_model text NOT NULL DEFAULT 'one_time',
  ADD COLUMN publish_at timestamptz,
  ADD COLUMN title text NOT NULL DEFAULT 'Publication authority QA',
  ADD COLUMN slug text NOT NULL DEFAULT 'publication-authority-qa',
  ADD COLUMN description text NOT NULL DEFAULT 'Disposable native PostgreSQL publication-authority fixture.',
  ADD COLUMN currency text NOT NULL DEFAULT 'MYR',
  ADD COLUMN compare_at_price_cents integer,
  ADD COLUMN metadata jsonb NOT NULL DEFAULT '{}';
-- Match real, nondeferrable FK protection; the shared bootstrap omits these.
ALTER TABLE product_variants ADD CONSTRAINT qa_variants_product_fk
  FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE product_packages ADD CONSTRAINT qa_packages_product_fk
  FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE;
CREATE TABLE product_images(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url text NOT NULL, alt text, position integer NOT NULL DEFAULT 0
);
CREATE TABLE hitpay_settings(
  id int PRIMARY KEY, mode text NOT NULL,
  hitpay_enabled boolean NOT NULL, whatsapp_enabled boolean NOT NULL,
  duitnow_enabled boolean NOT NULL, domain_rules jsonb NOT NULL,
  whatsapp_number text, duitnow_qr_image_url text, duitnow_qr_verified_at timestamptz
);
CREATE TABLE hitpay_secret_meta(slot text PRIMARY KEY, set_at timestamptz);
INSERT INTO hitpay_settings VALUES(1,'sandbox',true,true,true,'{}',NULL,NULL,NULL);
ALTER TABLE orders ADD COLUMN refund_of_order_id uuid,
  ADD COLUMN currency text, ADD COLUMN total_cents integer;
SQL
# Extract the original asset table and its current-version uniqueness unchanged.
sed -n '/^CREATE TABLE IF NOT EXISTS public.product_digital_assets (/,/^);/p' \
  supabase/migrations/20261003101000_product_entitlements.sql | q >/dev/null
sed -n '/^CREATE UNIQUE INDEX IF NOT EXISTS product_digital_assets_current_uniq/,/;$/p' \
  supabase/migrations/20261003101000_product_entitlements.sql | q >/dev/null
q -c 'GRANT SELECT, INSERT, UPDATE, DELETE ON product_images, product_digital_assets TO service_role;' >/dev/null
# Reuse the exact revision function; do not mock a successful revision response.
sed -n '/^CREATE FUNCTION public.hitpay_config_revision_v1()/,/^GRANT EXECUTE ON FUNCTION public.hitpay_config_revision_v1()/p' \
  docs/agentic/omnicommerce/payment-config-revision-candidate.sql | q >/dev/null
q -f supabase/migrations/20261101102500_store_product_rails_audit_atomic.sql >/dev/null
q -f docs/agentic/omnicommerce/product-rail-confirmation-candidate.sql >/dev/null
q -f supabase/migrations/20261003103000_publish_visibility.sql >/dev/null
# The real canonical producer is a publication dependency, not a mocked success.
# Reuse only the missing peripheral tables from its existing disposable fixture.
sed -n -E '/^CREATE TABLE (payments|refund_requests|product_entitlements)\(/p' \
  src/test/fixtures/omnicommerce-event-native-bootstrap.sql | q >/dev/null
q -f docs/agentic/omnicommerce/canonical-event-producer-candidate.sql >/dev/null
q -f docs/agentic/omnicommerce/publication-rail-gate-candidate.sql >/dev/null
assert_eq "$(q -c "SELECT count(*) FROM pg_trigger WHERE tgrelid='public.products'::regclass
  AND tgname='omni_product_events_v1' AND tgenabled IN ('O','A') AND NOT tgisinternal;")" 1 'real canonical publication trigger is enabled'

a=00000000-0000-4000-8000-000000000001
other=00000000-0000-4000-8000-000000000003
other_admin=00000000-0000-4000-8000-000000000004
q -c "INSERT INTO user_roles VALUES ('$a','admin'),('$other','player'),('$other_admin','admin');" >/dev/null
svc="SET ROLE service_role; SET request.jwt.claim.role='service_role';"
on='{"hitpay":true,"whatsapp":false,"duitnow":false}'
off='{"hitpay":false,"whatsapp":false,"duitnow":false}'
product_sequence=100
operation_sequence=0

seed() {
  local saved_rails="${1:-}"
  [[ -n "$saved_rails" ]] || saved_rails='{"hitpay":true,"whatsapp":true,"duitnow":true}'
  product_sequence=$((product_sequence + 10))
  printf -v p '00000000-0000-4000-8000-%012d' "$product_sequence"
  printf -v v '00000000-0000-4000-8000-%012d' "$((product_sequence + 1))"
  printf -v image_id '00000000-0000-4000-8000-%012d' "$((product_sequence + 2))"
  printf -v asset_id '00000000-0000-4000-8000-%012d' "$((product_sequence + 3))"
  q -c "INSERT INTO products(id,price_cents,is_active,status,payment_rails) VALUES('$p',1000,false,'draft','$saved_rails'::jsonb);
    INSERT INTO product_variants(id,product_id,price_cents,stock) VALUES('$v','$p',1000,1);
    INSERT INTO product_images(id,product_id,url,alt) VALUES('$image_id','$p','https://example.invalid/qa.webp','QA image');" >/dev/null
}
proof() {
  IFS='|' read -r r c u < <(q -c "SELECT concat_ws('|',s->>'revision',s->>'configuration_revision',s->>'publication_revision') FROM (SELECT public.admin_product_publication_snapshot_v1('$p') s) t;")
  [[ "$r" =~ ^[a-f0-9]{32}$ && "$c" =~ ^[a-f0-9]{32}$ && "$u" =~ ^[a-f0-9]{32}$ ]] || fail 'snapshot shape'
}
operation() {
  operation_sequence=$((operation_sequence + 1))
  printf -v key '%064x' "$operation_sequence"
  printf -v nonce '%022d' "$operation_sequence"
  printf -v fingerprint '%064x' "$((operation_sequence + 1000))"
  expires="$(q -c 'SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint + 900000;')"
  confirmation="'{\"nonce\":\"$nonce\",\"tool\":\"store_publish_product_with_confirmation\",\"fingerprint\":\"$fingerprint\",\"expires_at\":$expires}'::jsonb"
}
rpc() {
  local actor="${1:-'$a'}" effective="${2:-$on}" conf="${3:-$confirmation}"
  printf "SELECT public.publish_product_atomic('%s',%s,'%s','%s','%s','%s'::jsonb,'%s',%s);" \
    "$p" "$actor" "$r" "$c" "$u" "$effective" "$key" "$conf"
}
baseline() {
  before_row="$(q -c "SELECT to_jsonb(p)::text FROM products p WHERE id='$p';")"
  before_audits="$(q -c "SELECT count(*) FROM store_audit_log WHERE entity_id='$p';")"
  before_nonce="$(q -c "SELECT count(*) FROM mcp_confirm_token_uses WHERE nonce='$nonce';")"
  before_events="$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE aggregate_id='$p' OR payload->>'product_id'='$p';")"
}
unchanged() {
  assert_eq "$(q -c "SELECT to_jsonb(p)::text FROM products p WHERE id='$p';")" "$before_row" 'product unchanged on refusal'
  assert_eq "$(q -c "SELECT count(*) FROM store_audit_log WHERE entity_id='$p';")" "$before_audits" 'no extra audit on refusal'
  assert_eq "$(q -c "SELECT count(*) FROM mcp_confirm_token_uses WHERE nonce='$nonce';")" "$before_nonce" 'nonce unchanged on refusal'
  assert_eq "$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE aggregate_id='$p' OR payload->>'product_id'='$p';")" "$before_events" 'no extra canonical event on refusal'
}
expect_error() {
  local pattern="$1" sql="$2"
  if q -c "$sql" >"$tmp/last-error.log" 2>&1; then fail "expected SQL refusal: $pattern"; fi
  "${matcher[@]}" -- "$pattern" "$tmp/last-error.log" || fail "unexpected SQL refusal, wanted: $pattern"
}
expect_result() {
  local pattern="$1" sql="$2" output
  output="$(q -c "$sql")"
  [[ "$output" == *"$pattern"* ]] || fail "expected result $pattern; got $output"
}

# Long-running sessions stay open through FIFOs. READY output is an acknowledgment
# of completed SQL; pg_stat_activity proves an opposing operation actually waited.
start_session() {
  local name="$1" fd
  mkfifo "$tmp/$name.in"
  psql -X -q -v ON_ERROR_STOP=1 -At -d "$db" <"$tmp/$name.in" >"$tmp/$name.log" 2>&1 &
  session_pids[$name]=$!
  exec {fd}>"$tmp/$name.in"
  session_fds[$name]=$fd
  printf "SET application_name='qa_%s'; SET statement_timeout='12s';\n" "$name" >&"$fd"
}
send_session() { local fd="${session_fds[$1]}"; printf '%s\n' "$2" >&"$fd"; }
wait_ready() {
  local name="$1" marker="$2" deadline=$((SECONDS + 8))
  until "${matcher[@]}" -- "^${marker}$" "$tmp/$name.log"; do
    kill -0 "${session_pids[$name]}" 2>/dev/null || fail "$name exited before $marker"
    (( SECONDS < deadline )) || fail "$name did not acknowledge $marker"
    sleep 0.05
  done
}
wait_locked() {
  local name="$1" deadline=$((SECONDS + 7))
  until [[ "$(q -c "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND application_name='qa_$name' AND wait_event_type='Lock');")" == t ]]; do
    kill -0 "${session_pids[$name]}" 2>/dev/null || fail "$name exited before a lock wait was observed"
    (( SECONDS < deadline )) || fail "$name never entered a lock wait"
    sleep 0.05
  done
}
finish_session() {
  local name="$1" fd="${session_fds[$1]}" pid="${session_pids[$1]}"
  printf '\\q\n' >&"$fd"
  exec {fd}>&-
  wait "$pid" || fail "session $name failed"
  unset 'session_pids[$name]' 'session_fds[$name]'
}

seed; proof; operation; baseline
expect_result payment_rail_unavailable "$svc $(rpc "'$a'" "$off")"
unchanged
pass 'unconfigured service provider proof leaves paid product and nonce unchanged'

q -c 'UPDATE hitpay_settings SET hitpay_enabled=false;' >/dev/null
baseline
expect_result publication_preview_stale "$svc $(rpc)"
unchanged
proof; baseline
expect_result payment_rail_unavailable "$svc $(rpc)"
unchanged
pass 'stale payment revision and globally disabled method both refuse publication'

q -c "UPDATE hitpay_settings SET hitpay_enabled=true, domain_rules='{\"store\":{\"hitpay\":false}}';" >/dev/null
proof; baseline
expect_result payment_rail_unavailable "$svc $(rpc)"
unchanged
q -c "UPDATE hitpay_settings SET domain_rules='{\"store\":{\"hitpay\":\"true\"}}';" >/dev/null
proof; baseline
expect_result payment_rail_unavailable "$svc $(rpc)"
unchanged
q -c "UPDATE hitpay_settings SET domain_rules='{}';" >/dev/null
pass 'denied and malformed domain preferences cannot be promoted by supplied effective flags'

seed '{"hitpay":false,"whatsapp":true,"duitnow":true}'
proof; operation; baseline
expect_result payment_rail_unavailable "$svc $(rpc)"
unchanged
pass 'product method preference narrows the globally usable payment methods'

seed
proof; operation
q -c "UPDATE product_variants SET price_cents=1100 WHERE id='$v';" >/dev/null
baseline
expect_result publication_preview_stale "$svc $(rpc)"
unchanged
pass 'changed variant invalidates exact publication proof'

proof; operation; baseline
expect_error PRODUCT_STAFF_REQUIRED "$svc $(rpc "'$other'")"
unchanged
expect_error 'permission denied' "SET ROLE authenticated; $(rpc)"
unchanged
expect_error 'permission denied' "$svc SELECT public.publish_product_atomic('$p','$a');"
unchanged
expect_error PRODUCT_STAFF_REQUIRED "SET ROLE service_role; SET request.jwt.claim.role='authenticated'; $(rpc)"
unchanged
expect_error 'permission denied' "SET ROLE authenticated; SELECT public.admin_product_publication_snapshot_v1('$p');"
pass 'staff permission, service claim, legacy RPC and publication snapshot ACLs fail closed'

successful_call="$(rpc)"
successful_key="$key"
successful_nonce="$nonce"
successful_confirmation="$confirmation"
expect_result '"changed": true' "$svc $successful_call"
assert_eq "$(q -c "SELECT count(*) FROM products WHERE id='$p' AND is_active AND catalog_visible AND status='published';")" 1 'all visibility flags committed'
assert_eq "$(q -c "SELECT count(*) FROM store_audit_log WHERE entity_id='$p' AND action='product.publish';")" 1 'one underlying publish audit'
assert_eq "$(q -c "SELECT count(*) FROM store_audit_log WHERE entity_id='$p' AND action='store.product_publish' AND idempotency_key='$key';")" 1 'one canonical receipt'
assert_eq "$(q -c "SELECT count(*) FROM mcp_confirm_token_uses WHERE nonce='$nonce' AND actor_id='$a';")" 1 'nonce committed with receipt'
assert_eq "$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE aggregate_kind='product' AND aggregate_id='$p' AND event_type='product.published';")" 1 'one durable publication event'
assert_eq "$(q -c "SELECT count(*) FROM store_omni_events_v1 e JOIN store_audit_log a ON a.idempotency_key='$key'
  WHERE e.aggregate_kind='product' AND e.aggregate_id='$p' AND e.event_type='product.published'
  AND e.transaction_identity::numeric % 4294967296 = a.xmin::text::numeric;")" 1 'publication event and receipt belong to the same transaction'
pass 'usable paid rail atomically publishes flags, receipt, nonce and canonical event'

baseline
expect_result '"replayed": true' "$svc $successful_call"
unchanged
expect_error operation_key_conflict "$svc $(rpc "'$other_admin'")"
unchanged
old_fingerprint="$fingerprint"
confirmation="'{\"nonce\":\"$nonce\",\"tool\":\"store_publish_product_with_confirmation\",\"fingerprint\":\"$(printf '%064x' 999999)\",\"expires_at\":$expires}'::jsonb"
expect_error operation_key_conflict "$svc $(rpc)"
unchanged
pass 'exact replay returns one receipt; different actor or approval payload cannot reuse it'

proof
key="$(printf '%064x' 999999)"
confirmation="$successful_confirmation"
baseline
expect_error confirm_token_used "$svc $(rpc)"
unchanged
pass 'one consumed nonce cannot authorize another operation key'

proof; operation; baseline
before_revision="$u"
expect_result '"changed": false' "$svc $(rpc)"
assert_eq "$(q -c "SELECT public.admin_product_publication_snapshot_v1('$p')->>'publication_revision';")" "$before_revision" 'no-op does not update product'
assert_eq "$(q -c "SELECT count(*) FROM store_audit_log WHERE entity_id='$p' AND action='product.publish';")" 1 'no-op does not rerun old publisher'
assert_eq "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='$key' AND omni_product_request->'changed'='false'::jsonb;")" 1 'no-op has durable receipt'
assert_eq "$(q -c "SELECT count(*) FROM mcp_confirm_token_uses WHERE nonce='$nonce';")" 1 'no-op has one nonce'
assert_eq "$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE aggregate_id='$p' OR payload->>'product_id'='$p';")" "$before_events" 'no-op emits no duplicate canonical event'
pass 'already-published product records a truthful no-op without another visibility write'

q -c "UPDATE products SET is_active=false,catalog_visible=false,status='draft' WHERE id='$p';" >/dev/null
baseline
expect_result '"replayed": true' "$svc $successful_call"
unchanged
assert_eq "$(q -c "SELECT (a.omni_product_request->>'after_revision') IS DISTINCT FROM (public.admin_product_publication_snapshot_v1('$p')->>'publication_revision') FROM store_audit_log a WHERE idempotency_key='$successful_key';")" t 'old receipt identifies superseded current state'
assert_eq "$(q -c "SELECT count(*) FROM mcp_confirm_token_uses WHERE nonce='$successful_nonce';")" 1 'superseded replay preserves original nonce'
pass 'replay after unpublication preserves current draft and exposes a superseded receipt revision'

seed
q -c "UPDATE products SET billing_model='free',price_cents=0,publish_at=clock_timestamp()-interval '1 minute' WHERE id='$p';" >/dev/null
proof; operation; baseline
expect_result free_price_not_zero "$svc $(rpc NULL "$off" NULL)"
unchanged
q -c "UPDATE product_variants SET price_cents=0 WHERE id='$v'; UPDATE hitpay_settings SET hitpay_enabled=false,whatsapp_enabled=false,duitnow_enabled=false;" >/dev/null
proof; operation
expect_result '"changed": true' "$svc $(rpc NULL "$off" NULL)"
assert_eq "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='$key' AND actor IS NULL;")" 1 'scheduled receipt actor'
assert_eq "$(q -c "SELECT count(*) FROM mcp_confirm_token_uses WHERE nonce='$nonce';")" 0 'scheduler uses no fabricated staff nonce'
q -c 'UPDATE hitpay_settings SET hitpay_enabled=true,whatsapp_enabled=true,duitnow_enabled=true;' >/dev/null
pass 'due free publication needs no provider and contradictory paid children refuse'

seed; proof; operation; baseline
expect_result publication_not_due "$svc $(rpc NULL "$on" NULL)"
unchanged
q -c "UPDATE products SET publish_at=clock_timestamp()+interval '1 day' WHERE id='$p';" >/dev/null
proof; baseline
expect_result publication_not_due "$svc $(rpc NULL "$on" NULL)"
unchanged
pass 'null actor is restricted to actually due scheduled products'

q -c "UPDATE products SET archived_at=clock_timestamp(),status='archived' WHERE id='$p';" >/dev/null
proof; operation; baseline
expect_result archived_or_revision_draft "$svc $(rpc)"
unchanged
q -c "UPDATE products SET archived_at=NULL,status='draft',draft_of='$p' WHERE id='$p';" >/dev/null
proof; baseline
expect_result archived_or_revision_draft "$svc $(rpc)"
unchanged
pass 'archived records and revision drafts cannot publish directly'

seed; proof; operation
q -c "UPDATE product_images SET alt='Changed after preview' WHERE id='$image_id';" >/dev/null
baseline
expect_result publication_preview_stale "$svc $(rpc)"
unchanged
proof
q -c "INSERT INTO product_digital_assets(id,product_id,storage_path,filename) VALUES('$asset_id','$p','qa/original.pdf','original.pdf');" >/dev/null
baseline
expect_result publication_preview_stale "$svc $(rpc)"
unchanged
proof
q -c "UPDATE product_digital_assets SET storage_path='qa/replacement.pdf' WHERE id='$asset_id';" >/dev/null
baseline
expect_result publication_preview_stale "$svc $(rpc)"
unchanged
pass 'image and private digital-source changes invalidate publication approval'

proof; operation; baseline
saved_r="$r"; r=malformed
expect_error invalid_publication_proof "$svc $(rpc)"
unchanged; r="$saved_r"
expect_error invalid_publication_proof "$svc $(rpc "'$a'" '{"hitpay":"true","whatsapp":false,"duitnow":false}')"
unchanged
expect_error invalid_publication_proof "$svc $(rpc "'$a'" '{"hitpay":true,"whatsapp":false,"duitnow":false,"extra":false}')"
unchanged
expect_error publication_confirmation_required "$svc $(rpc "'$a'" "$on" NULL)"
unchanged
expect_error publication_confirmation_required "$svc $(rpc "'$a'" "$on" "'{\"nonce\":\"$nonce\"}'::jsonb")"
unchanged
pass 'malformed revisions, flags and incomplete confirmation refuse before writes'

expired="$(q -c 'SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint - 1;')"
expired_confirmation="'{\"nonce\":\"$nonce\",\"tool\":\"store_publish_product_with_confirmation\",\"fingerprint\":\"$fingerprint\",\"expires_at\":$expired}'::jsonb"
expect_error confirm_token_expired "$svc $(rpc "'$a'" "$on" "$expired_confirmation")"
unchanged
pass 'expired approval cannot consume a nonce or mutate the product'

# A canonical receipt error must roll back the older publisher's audit and update,
# not merely report that an already-committed publication could not be audited.
q <<'SQL'
CREATE FUNCTION public.qa_reject_publication_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.action='store.product_publish' AND NEW.idempotency_key=current_setting('ilwir.qa.reject_key',true) THEN
    RAISE EXCEPTION 'QA_RECEIPT_FAILURE';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER qa_reject_publication_receipt BEFORE INSERT ON store_audit_log
FOR EACH ROW EXECUTE FUNCTION qa_reject_publication_receipt();
SQL
proof; operation; baseline
expect_error QA_RECEIPT_FAILURE "$svc SET ilwir.qa.reject_key='$key'; $(rpc)"
unchanged
expect_result '"changed": true' "$svc $(rpc)"
assert_eq "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='$key';")" 1 'same-operation retry succeeds after rollback'
assert_eq "$(q -c "SELECT count(*) FROM mcp_confirm_token_uses WHERE nonce='$nonce';")" 1 'rolled-back nonce remains usable'
assert_eq "$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE aggregate_kind='product' AND aggregate_id='$p' AND event_type='product.published';")" 1 'rolled-back event is emitted exactly once by retry'
pass 'receipt failure rolls back publication, audit, nonce and event; same approval safely retries'

# Missing/disabled canonical producer must fail in the same transaction, before
# the caller could mistake an unauditable downstream signal for publication.
seed; proof; operation; baseline
q -c 'ALTER TABLE products DISABLE TRIGGER omni_product_events_v1;' >/dev/null
expect_error publication_event_missing "$svc $(rpc)"
unchanged
q -c 'ALTER TABLE products ENABLE TRIGGER omni_product_events_v1;' >/dev/null
expect_result '"changed": true' "$svc $(rpc)"
assert_eq "$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE aggregate_kind='product' AND aggregate_id='$p' AND event_type='product.published';")" 1 'same approval succeeds once durable producer is restored'
assert_eq "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='$key';")" 1 'one receipt after producer repair'
assert_eq "$(q -c "SELECT count(*) FROM mcp_confirm_token_uses WHERE nonce='$nonce';")" 1 'one nonce after producer repair'
pass 'disabled event producer rolls back publication and permits the same approval after repair'

seed; proof; operation; baseline
start_session media_writer
send_session media_writer "BEGIN; UPDATE product_images SET alt='Uncommitted replacement' WHERE id='$image_id'; SELECT 'MEDIA_LOCKED';"
wait_ready media_writer MEDIA_LOCKED
expect_error 'could not obtain lock' "$svc $(rpc)"
unchanged
send_session media_writer 'ROLLBACK;'
finish_session media_writer
unchanged
pass 'independent media writer prevents publication; rejected attempt preserves nonce and audits'

seed; proof; operation; baseline
start_session role_revoker
send_session role_revoker "BEGIN; DELETE FROM user_roles WHERE user_id='$a' AND role='admin'; SELECT 'ROLE_LOCKED';"
wait_ready role_revoker ROLE_LOCKED
expect_error 'could not obtain lock' "$svc $(rpc)"
unchanged
send_session role_revoker 'COMMIT;'
finish_session role_revoker
expect_error PRODUCT_STAFF_REQUIRED "$svc $(rpc)"
unchanged
q -c "INSERT INTO user_roles VALUES('$a','admin');" >/dev/null
pass 'in-flight and committed role revocation both prevent previously approved publication'

seed; proof; operation
duplicate_call="$(rpc)"
start_session duplicate_first
send_session duplicate_first "BEGIN; SELECT pg_advisory_xact_lock(hashtextextended('$key',0)); SELECT 'OPERATION_LOCKED';"
wait_ready duplicate_first OPERATION_LOCKED
start_session duplicate_second
send_session duplicate_second "$svc BEGIN; $duplicate_call SELECT 'SECOND_FINISHED'; COMMIT;"
wait_locked duplicate_second
send_session duplicate_first "$svc $duplicate_call SELECT 'FIRST_FINISHED'; COMMIT;"
wait_ready duplicate_first FIRST_FINISHED
wait_ready duplicate_second SECOND_FINISHED
finish_session duplicate_first
finish_session duplicate_second
"${matcher[@]}" '"replayed": false' "$tmp/duplicate_first.log" || fail 'first duplicate did not commit normally'
"${matcher[@]}" '"replayed": true' "$tmp/duplicate_second.log" || fail 'second duplicate did not replay'
assert_eq "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='$key';")" 1 'concurrent canonical receipt count'
assert_eq "$(q -c "SELECT count(*) FROM store_audit_log WHERE entity_id='$p' AND action='product.publish';")" 1 'concurrent underlying mutation count'
assert_eq "$(q -c "SELECT count(*) FROM mcp_confirm_token_uses WHERE nonce='$nonce';")" 1 'concurrent nonce count'
assert_eq "$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE aggregate_kind='product' AND aggregate_id='$p' AND event_type='product.published';")" 1 'concurrent canonical publication event count'
pass 'two sessions visibly wait on one operation key and commit exactly one publication receipt'

seed; proof; operation
printf -v new_image '00000000-0000-4000-8000-%012d' "$((product_sequence + 4))"
start_session pending_publish
send_session pending_publish "$svc BEGIN; $(rpc) SELECT 'PUBLISH_PENDING';"
wait_ready pending_publish PUBLISH_PENDING
start_session child_inserter
send_session child_inserter "BEGIN; INSERT INTO product_images(id,product_id,url,alt) VALUES('$new_image','$p','https://example.invalid/later.webp','Later image'); SELECT 'CHILD_INSERTED'; COMMIT;"
wait_locked child_inserter
assert_eq "$(q -c "SELECT count(*) FROM product_images WHERE id='$new_image';")" 0 'new media remains uncommitted while parent is locked'
assert_eq "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='$key';")" 0 'pending publication receipt remains uncommitted'
assert_eq "$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE aggregate_kind='product' AND aggregate_id='$p' AND event_type='product.published';")" 0 'pending publication event remains uncommitted'
send_session pending_publish 'COMMIT;'
finish_session pending_publish
wait_ready child_inserter CHILD_INSERTED
finish_session child_inserter
assert_eq "$(q -c "SELECT count(*) FROM product_images WHERE id='$new_image';")" 1 'media insert proceeds only after publication commits'
assert_eq "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='$key';")" 1 'publication has one committed receipt'
assert_eq "$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE aggregate_kind='product' AND aggregate_id='$p' AND event_type='product.published';")" 1 'publication has one committed canonical event'
assert_eq "$(q -c "SELECT (omni_product_request->>'after_revision') IS DISTINCT FROM (public.admin_product_publication_snapshot_v1('$p')->>'publication_revision') FROM store_audit_log WHERE idempotency_key='$key';")" t 'later media insertion supersedes the committed publication snapshot'
pass 'real FK blocks an independent new media row until publication releases its parent lock'

printf 'Native publication authority: %d checks passed.\n' "$checks"
