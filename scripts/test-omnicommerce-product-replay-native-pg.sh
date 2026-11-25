#!/usr/bin/env bash
# Disposable local PostgreSQL only. No production connection.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_product_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
createdb "$db"
trap 'rc=$?; if [[ $rc != 0 ]]; then cat "$tmp/a" "$tmp/b" "$tmp/denied" 2>/dev/null || true; fi; dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q(){ psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q -c 'SELECT version();'
q -f src/test/fixtures/omnicommerce-merchant-native-bootstrap.sql >/dev/null
q -c 'CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;' >/dev/null
q -f supabase/migrations/20261017092000_store_safe_delete_and_audit.sql >/dev/null
q -f supabase/migrations/20261124223400_omnicommerce_product_replay_binding.sql >/dev/null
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
