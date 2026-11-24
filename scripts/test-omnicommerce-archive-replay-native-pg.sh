#!/usr/bin/env bash
# Disposable local PostgreSQL only. No production connection.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_archive_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
createdb "$db"
trap 'rc=$?; if [[ $rc != 0 ]]; then cat "$tmp/a" "$tmp/b" "$tmp/denied" 2>/dev/null || true; fi; dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q(){ psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q -c 'SELECT version();'
q -f src/test/fixtures/omnicommerce-merchant-native-bootstrap.sql >/dev/null
q -c 'CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;' >/dev/null
q -f supabase/migrations/20261017092000_store_safe_delete_and_audit.sql >/dev/null
q -f supabase/migrations/20261124223400_omnicommerce_product_replay_binding.sql >/dev/null
q -c "ALTER TABLE products ADD COLUMN archived_at timestamptz, ADD COLUMN catalog_visible boolean, ADD COLUMN slug text, ADD COLUMN payment_rails jsonb;" >/dev/null
q -f supabase/migrations/20261124224200_omnicommerce_archive_replay.sql >/dev/null
q -f supabase/migrations/20261124224400_omnicommerce_visibility_intent.sql >/dev/null

a=00000000-0000-4000-8000-000000000001
p=00000000-0000-4000-8000-000000000002
other=00000000-0000-4000-8000-000000000003
q -c "INSERT INTO user_roles VALUES ('$a','admin'),('$other','admin'); INSERT INTO products(id,price_cents) VALUES ('$p',1000);" >/dev/null
snapshot(){ q -c "SELECT to_jsonb(p) FROM products p WHERE id='$p'"; }
before="$(snapshot)"
req='{"price_cents":1200}'; changed='{"price_cents":1300}'
call(){ printf "SELECT public.confirm_store_product_mutation('%s','%s','store_update_product_draft','%s'::jsonb,'%s'::jsonb,'%s');" "$p" "$1" "$2" "$3" "$4"; }
service='SET ROLE service_role;'
PGAPPNAME="${db}_a" q -c "BEGIN; $service $(call "$a" "$before" "$req" key-a) SELECT pg_sleep(3); COMMIT;" >"$tmp/a" 2>&1 & x=$!
waiting=0
for i in {1..100}; do
 if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_a' AND wait_event='PgSleep'")" = 1 ]]; then waiting=1; break; fi
 sleep .03
done
[[ "$waiting" = 1 ]]
PGAPPNAME="${db}_b" q -c "$service $(call "$a" "$before" "$changed" key-a)" >"$tmp/b" 2>&1 & y=$!
waiting=0
for i in {1..70}; do
 if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_b' AND wait_event_type='Lock'")" = 1 ]]; then waiting=1; break; fi
 sleep .03
done
wait "$x"
if wait "$y"; then exit 1; fi
[[ "$waiting" = 1 ]]
grep -q idempotency_conflict "$tmp/b"
[[ "$(q -c "SELECT price_cents FROM products WHERE id='$p'")" = 1200 ]]
[[ "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='key-a'")" = 1 ]]
echo 'PASS concurrent changed payload refused under observed lock'
q -c "$service $(call "$a" "$before" "$req" key-a)" | grep -q '"changed": false'
echo 'PASS identical retry returns original receipt'
for sql in "$(call "$other" "$before" "$req" key-a)" "$(call "$a" "$(snapshot)" "$req" key-a)"; do
 if q -c "$service $sql" >"$tmp/denied" 2>&1; then exit 1; fi
 grep -q idempotency_conflict "$tmp/denied"
done
echo 'PASS actor and snapshot mismatch refused'
before2="$(snapshot)"
q -c "BEGIN; $service $(call "$a" "$before2" "$changed" key-b) ROLLBACK;" >/dev/null
[[ "$(snapshot)" = "$before2" ]]
[[ "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='key-b'")" = 0 ]]
q -c "$service $(call "$a" "$before2" "$changed" key-b)" | grep -q '"changed": true'
echo 'PASS rollback and exact retry'
q -c "$service $(call "$a" "$(snapshot)" "$changed" key-noop)" | grep -q '"changed": false'
if q -c "$service $(call "$a" "$(snapshot)" "$req" key-noop)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q idempotency_conflict "$tmp/denied"
echo 'PASS no-op binds key'
q -c "UPDATE store_audit_log SET omni_product_request=null WHERE idempotency_key='key-a'" >/dev/null
if q -c "$service $(call "$a" "$before" "$req" key-a)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q idempotency_conflict "$tmp/denied"
echo 'PASS legacy unbound receipts refused'
[[ "$(q -c "SELECT has_function_privilege('authenticated','public.confirm_store_product_mutation(uuid,uuid,text,jsonb,jsonb,text)','EXECUTE')")" = f ]]
echo 'PASS service-only ACL'
echo '7/7 native generic product replay checks passed'

# Identical archive commands must share the database-generated timestamp.
q -c "UPDATE products SET is_active=true,status='published',catalog_visible=true,slug='kit' WHERE id='$p'" >/dev/null
arc_before="$(snapshot)"
archive='{"is_active":false,"status":"archived","catalog_visible":false}'
arc_call(){ printf "SELECT public.confirm_store_product_mutation('%s','%s','store_set_product_active','%s'::jsonb,'%s'::jsonb,'%s');" "$p" "$a" "$1" "$2" "$3"; }
PGAPPNAME="${db}_a" q -c "BEGIN; $service $(arc_call "$arc_before" "$archive" archive-key) SELECT pg_sleep(3); COMMIT;" >"$tmp/a" 2>&1 & x=$!
waiting=0
for i in {1..100}; do if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_a' AND wait_event='PgSleep'")" = 1 ]]; then waiting=1; break; fi; sleep .03; done
[[ "$waiting" = 1 ]]
PGAPPNAME="${db}_b" q -c "$service $(arc_call "$arc_before" "$archive" archive-key)" >"$tmp/b" 2>&1 & y=$!
waiting=0
for i in {1..70}; do if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_b' AND wait_event_type='Lock'")" = 1 ]]; then waiting=1; break; fi; sleep .03; done
wait "$x"; wait "$y"; [[ "$waiting" = 1 ]]
grep -q '"changed": false' "$tmp/b"
[[ "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='archive-key'")" = 1 ]]
[[ "$(q -c "SELECT archived_at IS NOT NULL AND status='archived' AND NOT is_active AND NOT catalog_visible FROM products WHERE id='$p'")" = t ]]
[[ "$(q -c "SELECT NOT (omni_product_request?'archived_at') FROM store_audit_log WHERE idempotency_key='archive-key'")" = t ]]
echo 'PASS identical concurrent archive intents return one receipt and one database timestamp'
stamp="$(q -c "SELECT archived_at FROM products WHERE id='$p'")"
q -c "$service $(arc_call "$(snapshot)" "$archive" archive-noop)" | grep -q '"changed": false'
[[ "$(q -c "SELECT archived_at FROM products WHERE id='$p'")" = "$stamp" ]]
echo 'PASS archived no-op keeps original timestamp'
bad='{"is_active":false,"status":"archived","catalog_visible":false,"archived_at":"2000-01-01T00:00:00Z"}'
if q -c "$service $(arc_call "$(snapshot)" "$bad" archive-forged)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q archive_timestamp_server_owned "$tmp/denied"
echo 'PASS caller-supplied archive timestamp refused'
# Model the pre-fix receipt: stored request includes its exact committed timestamp.
q -c "UPDATE store_audit_log SET omni_product_request=omni_product_request||jsonb_build_object('archived_at',after->'archived_at') WHERE idempotency_key='archive-key';" >/dev/null
q -c "$service $(arc_call "$arc_before" "$archive" archive-key)" | grep -q '"changed": false'
q -c "UPDATE store_audit_log SET omni_product_request=omni_product_request||jsonb_build_object('archived_at','2000-01-01T00:00:00Z') WHERE idempotency_key='archive-key';" >/dev/null
if q -c "$service $(arc_call "$arc_before" "$archive" archive-key)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q idempotency_conflict "$tmp/denied"
q -c "UPDATE store_audit_log SET omni_product_request=omni_product_request||jsonb_build_object('archived_at',after->'archived_at'),after=after||'{\"is_active\":true}'::jsonb WHERE idempotency_key='archive-key';" >/dev/null
if q -c "$service $(arc_call "$arc_before" "$archive" archive-key)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q idempotency_conflict "$tmp/denied"
echo 'PASS legacy archive receipt requires matching actual timestamp and archived hidden/inactive result'
if q -c "$service $(call "$a" "$(snapshot)" '{"payment_rails":{"hitpay":false}}' rails-bypass)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q protected_field "$tmp/denied"
echo 'PASS generic product mutation cannot bypass dedicated rail authority'

# Restore must be an explicit intent, with server-approved slug and cleared timestamp.
for bad in '{"is_active":true,"status":"published","catalog_visible":true}' '{"is_active":false,"status":"draft","catalog_visible":false}' '{"is_active":false,"status":"draft","catalog_visible":false,"archived_at":null,"slug":"wrong"}'; do
 if q -c "$service $(arc_call "$(snapshot)" "$bad" "bad-restore-$RANDOM")" >"$tmp/denied" 2>&1; then exit 1; fi
 grep -q restore_required "$tmp/denied"
done
# Production has products_slug_key; this legacy fixture intentionally models a duplicate to exercise the collision branch.
q -c "INSERT INTO products(id,price_cents,slug) VALUES('$other',1000,'kit')" >/dev/null
if q -c "$service $(arc_call "$(snapshot)" '{"is_active":false,"status":"draft","catalog_visible":false,"archived_at":null}' restore-collision-omitted)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q restore_required "$tmp/denied"
restore_before="$(snapshot)"
restore='{"is_active":false,"status":"draft","catalog_visible":false,"archived_at":null,"slug":"kit-000000"}'
q -c "CREATE UNIQUE INDEX qa_restore_suffix_unique ON products(slug) WHERE slug LIKE 'kit-%'; UPDATE products SET slug='kit-000000' WHERE id='$other'; INSERT INTO products(id,price_cents,slug) VALUES('00000000-0000-4000-8000-000000000004',1000,'kit');" >/dev/null
if q -c "$service $(arc_call "$restore_before" "$restore" restore-suffix-conflict)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q stale_preview "$tmp/denied"
[[ "$(snapshot)" = "$restore_before" ]]
[[ "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='restore-suffix-conflict'")" = 0 ]]
q -c "DELETE FROM products WHERE id='$other'" >/dev/null
echo 'PASS occupied restore suffix refuses atomically without audit'
q -c "$service $(arc_call "$restore_before" "$restore" restore-one)" | grep -q '"changed": true'
[[ "$(q -c "SELECT status='draft' AND NOT is_active AND NOT catalog_visible AND archived_at IS NULL AND slug='kit-000000' FROM products WHERE id='$p'")" = t ]]
q -c "$service $(arc_call "$restore_before" "$restore" restore-one)" | grep -q '"changed": false'
[[ "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='restore-one'")" = 1 ]]
echo 'PASS explicit restore clears archive timestamp, uses approved suffix, exact replay stays one audit'
if q -c "$service $(arc_call "$(snapshot)" '{"is_active":true,"status":"published","catalog_visible":true}' bypass-publish)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q invalid_visibility_intent "$tmp/denied"
echo 'PASS direct visibility RPC cannot bypass publish authority'
