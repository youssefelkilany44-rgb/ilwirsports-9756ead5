#!/usr/bin/env bash
# Local disposable PostgreSQL only; never use production.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_variant_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
createdb "$db"
trap 'dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q() { psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q -c 'SELECT version();'
q -f src/test/fixtures/omnicommerce-merchant-native-bootstrap.sql >/dev/null
q -c "ALTER TABLE product_variants ADD COLUMN sku text UNIQUE, ADD COLUMN size text, ADD COLUMN color text, ALTER COLUMN id SET DEFAULT gen_random_uuid();" >/dev/null
q -f supabase/migrations/20261124183000_omnicommerce_variant_reservation_fence.sql >/dev/null
a=00000000-0000-4000-8000-000000000001
p=00000000-0000-4000-8000-000000000002
v=00000000-0000-4000-8000-000000000003
q -c "INSERT INTO user_roles VALUES ('$a','admin'); INSERT INTO products(id,price_cents) VALUES ('$p',1000); INSERT INTO product_variants(id,product_id,price_cents,stock,sku) VALUES ('$v','$p',1000,5,'QA');" >/dev/null
before="$(q -c "SELECT jsonb_agg(to_jsonb(v) ORDER BY id) FROM product_variants v WHERE product_id='$p'")"
req='[{"id":"'"$v"'","sku":"QA","stock":7,"price_cents":1000}]'
changed='[{"id":"'"$v"'","sku":"QA","stock":9,"price_cents":1000}]'
call() { printf "SELECT public.confirm_store_variant_set('%s','%s','store_set_variants','%s'::jsonb,'%s'::jsonb,%s,'%s');" "$p" "$a" "$1" "$2" "$3" "$4"; }
service='SET ROLE service_role;'
PGAPPNAME="${db}_a" q -c "BEGIN; $service $(call "$before" "$req" false key-a) SELECT pg_sleep(3); COMMIT;" >"$tmp/a" 2>&1 & x=$!
wait_a=0
for i in {1..100}; do
 if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_a' AND wait_event='PgSleep'")" = 1 ]]; then wait_a=1; break; fi
 sleep .03
done
[[ "$wait_a" = 1 ]]
PGAPPNAME="${db}_b" q -c "$service $(call "$before" "$changed" false key-a)" >"$tmp/b" 2>&1 & y=$!
waiting=0
for i in {1..70}; do
 if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_b' AND wait_event_type='Lock'")" = 1 ]]; then waiting=1; break; fi
 sleep .03
done
wait "$x"
if wait "$y"; then cat "$tmp/b"; exit 1; fi
[[ "$waiting" = 1 ]]
grep -q idempotency_conflict "$tmp/b"
[[ "$(q -c "SELECT stock FROM product_variants WHERE id='$v'")" = 7 ]]
[[ "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='key-a'")" = 1 ]]
echo 'PASS changed concurrent payload rejected after observed lock; exactly one stock mutation'
q -c "$service $(call "$before" "$req" false key-a)" | grep -q '"changed": false'
echo 'PASS identical retry returns original receipt'
for sql in "$(call '[]' "$req" false key-a)" "$(call "$before" "$req" true key-a)"; do
 if q -c "$service $sql" >"$tmp/denied" 2>&1; then exit 1; fi
 grep -q idempotency_conflict "$tmp/denied"
done
echo 'PASS snapshot and clear flag mismatch denied'
q -c "UPDATE store_audit_log SET omni_variant_request=null WHERE idempotency_key='key-a'" >/dev/null
if q -c "$service $(call "$before" "$req" false key-a)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q idempotency_conflict "$tmp/denied"
[[ "$(q -c "SELECT stock FROM product_variants WHERE id='$v'")" = 7 ]]
echo 'PASS legacy unbound receipt refused without side effects'
echo '4/4 native variant replay checks passed'
