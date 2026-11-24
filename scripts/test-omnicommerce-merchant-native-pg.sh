#!/usr/bin/env bash
# Native local PostgreSQL only. No URL, credentials or remote connections accepted.
# Run in WSL as postgres: bash scripts/test-omnicommerce-merchant-native-pg.sh
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
root="$PWD"
db="omnicommerce_agent02_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
cleanup() {
  dropdb --if-exists "$db" >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
createdb "$db"
trap cleanup EXIT
psqlq() { psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
psqlq -c 'SELECT version();'
psqlq -f "$root/src/test/fixtures/omnicommerce-merchant-native-bootstrap.sql" >/dev/null
psqlq -f "$root/supabase/migrations/20261108170000_mcp_merchant_price_shipping_transaction.sql" >/dev/null
psqlq -f "$root/supabase/migrations/20261124180000_omnicommerce_merchant_replay_payload.sql" >/dev/null
actor=11111111-1111-4111-8111-111111111111
product=22222222-2222-4222-8222-222222222222
key="$(printf 'a%.0s' {1..64})"
key2="$(printf 'b%.0s' {1..64})"
shipkey="$(printf 'c%.0s' {1..64})"
target='{"signal-jersey":3500,"match-kit":7500,"complete-player-system":11000}'
different='{"signal-jersey":3600,"match-kit":7500,"complete-player-system":11000}'
seed() {
  psqlq >/dev/null <<SQL
DELETE FROM public.store_audit_log;
DELETE FROM public.product_variants;
DELETE FROM public.product_packages;
DELETE FROM public.products;
DELETE FROM public.user_roles;
DELETE FROM public.shipping_rates;
INSERT INTO public.user_roles VALUES ('$actor','admin');
INSERT INTO public.products(id,price_cents,is_active,status,requires_package)
VALUES ('$product',7900,true,'published',true);
INSERT INTO public.product_packages(id,product_id,code,price_cents) VALUES
 ('33333333-3333-4333-8333-333333333331','$product','signal-jersey',7900),
 ('33333333-3333-4333-8333-333333333332','$product','match-kit',11900),
 ('33333333-3333-4333-8333-333333333333','$product','complete-player-system',14900);
INSERT INTO public.product_variants(id,product_id,package_id,price_cents,stock)
SELECT gen_random_uuid(),'$product',p.id,p.price_cents,3
FROM public.product_packages p CROSS JOIN generate_series(1,10);
INSERT INTO public.shipping_rates(region,label,currency,rate_cents,free_above_cents)
VALUES ('MY','Malaysia','MYR',1000,NULL),('SG','Singapore','MYR',2200,NULL);
SQL
  expected="$(psqlq -c "SELECT jsonb_build_object('product_price',7900,'packages',(SELECT jsonb_object_agg(code,price_cents) FROM public.product_packages),'variants',(SELECT jsonb_object_agg(id,price_cents) FROM public.product_variants));")"
  rates="$(psqlq -c "SELECT jsonb_agg(jsonb_build_object('id',id,'region',region,'label',label,'currency',currency,'rate_cents',rate_cents,'free_above_cents',free_above_cents) ORDER BY region,id) FROM public.shipping_rates;")"
}
kit() { printf "SELECT public.mcp_confirm_merch_kit_prices('%s','%s','%s'::jsonb,'%s'::jsonb,'%s');" "$actor" "$product" "$expected" "$1" "$2"; }
shipping() { printf "SELECT public.mcp_confirm_shipping_rate('%s','%s'::jsonb,'%s',%s,NULL,'%s');" "$actor" "$rates" "$1" "$2" "$3"; }
count() { psqlq -c 'SELECT count(*) FROM public.store_audit_log'; }
assert_count() { test "$(count)" = "$1"; }
# Wait for the first backend to be sleeping inside the transaction, then
# start the competing backend and observe an actual PostgreSQL lock wait.
race() {
  local name="$1" first="$2" second="$3" end="$4" expected_second="$5"
  local a b i waiting=0
  PGAPPNAME="${db}_a" psqlq -c "BEGIN; SET LOCAL statement_timeout='15s'; $first SELECT pg_sleep(2); $end;" >"$tmp/a" 2>&1 &
  a=$!
  for i in {1..80}; do
    if test "$(psqlq -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_a' AND wait_event='PgSleep'")" = 1; then waiting=1; break; fi
    sleep .05
  done
  if test "$waiting" != 1; then cat "$tmp/a"; wait "$a" || true; return 1; fi
  PGAPPNAME="${db}_b" psqlq -c "SET statement_timeout='15s'; $second" >"$tmp/b" 2>&1 &
  b=$!
  waiting=0
  for i in {1..60}; do
    if test "$(psqlq -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_b' AND wait_event_type='Lock'")" = 1; then waiting=1; break; fi
    sleep .05
  done
  wait "$a"
  if wait "$b"; then code=0; else code=$?; fi
  test "$waiting" = 1 || { echo "FAIL $name: no observed overlapping lock wait"; cat "$tmp/a" "$tmp/b"; return 1; }
  if test "$expected_second" = 'changed'; then
    test "$code" = 0 && grep -q '"changed": true' "$tmp/b"
  elif test "$expected_second" = 'replay'; then
    test "$code" = 0 && grep -q '"already_applied": true' "$tmp/b"
  else
    test "$code" != 0 && grep -q "$expected_second" "$tmp/b"
  fi || { echo "FAIL $name"; cat "$tmp/a" "$tmp/b"; return 1; }
  echo "PASS $name (two backends, observed lock wait)"
}
seed
# Negative control: reproduce original race, not a mocked failure.
race 'old SQL same-key loses retry' "$(kit "$target" "$key")" "$(kit "$target" "$key")" COMMIT MERCHANT_STALE_PRODUCT_PRICE
assert_count 1
psqlq -f "$root/supabase/migrations/20261124181000_omnicommerce_merchant_replay_lock.sql" >/dev/null
seed
race 'identical kit confirms share one audit' "$(kit "$target" "$key")" "$(kit "$target" "$key")" COMMIT replay
assert_count 1
test "$(psqlq -c "SELECT count(*) FROM public.product_variants WHERE stock=3")" = 30
seed
race 'different kit payload same key rejected' "$(kit "$target" "$key")" "$(kit "$different" "$key")" COMMIT MERCHANT_IDEMPOTENCY_CONFLICT
assert_count 1
seed
race 'interrupted transaction rolls back and retry applies' "$(kit "$target" "$key")" "$(kit "$target" "$key")" ROLLBACK changed
assert_count 1
seed
race 'different keys stale snapshot rejected' "$(kit "$target" "$key")" "$(kit "$different" "$key2")" COMMIT MERCHANT_STALE_PRODUCT_PRICE
assert_count 1
seed
race 'identical shipping confirms share one audit' "$(shipping MY 0 "$shipkey")" "$(shipping MY 0 "$shipkey")" COMMIT replay
assert_count 1
seed
race 'different shipping payload same key rejected' "$(shipping MY 0 "$shipkey")" "$(shipping SG 500 "$shipkey")" COMMIT MERCHANT_IDEMPOTENCY_CONFLICT
assert_count 1
seed
race 'cross-tool key conflict rejected' "$(kit "$target" "$key")" "$(shipping MY 0 "$key")" COMMIT MERCHANT_IDEMPOTENCY_CONFLICT
assert_count 1
seed
test "$(psqlq -c "SELECT has_function_privilege('anon','public.mcp_confirm_merch_kit_prices(uuid,uuid,jsonb,jsonb,text)','EXECUTE') OR has_function_privilege('authenticated','public.mcp_confirm_merch_kit_prices(uuid,uuid,jsonb,jsonb,text)','EXECUTE') OR has_function_privilege('anon','public.mcp_confirm_shipping_rate(uuid,jsonb,text,integer,integer,text)','EXECUTE') OR has_function_privilege('authenticated','public.mcp_confirm_shipping_rate(uuid,jsonb,text,integer,integer,text)','EXECUTE')")" = f
test "$(psqlq -c "SELECT has_function_privilege('service_role','public.mcp_confirm_merch_kit_prices(uuid,uuid,jsonb,jsonb,text)','EXECUTE') AND has_function_privilege('service_role','public.mcp_confirm_shipping_rate(uuid,jsonb,text,integer,integer,text)','EXECUTE')")" = t
echo 'PASS role grants'
echo 'NATIVE MERCHANT: 1 negative control + 8 acceptance checks passed'


psqlq -f "$root/supabase/migrations/20261124182000_omnicommerce_inventory_adjustment_v1.sql" >/dev/null
# Extract the actual existing reservation and paid-settlement functions, not copies.
for fn in reserve_commerce_quote_stock orders_decrement_stock_on_paid; do
  awk -v fn="$fn" 'index($0,"CREATE OR REPLACE FUNCTION public." fn "(")==1 {p=1} p {print} p && /^END \$\$;/ {exit}' "$root/supabase/migrations/20260906112000_commerce_inventory_scope.sql" | psqlq >/dev/null
done
psqlq -c "CREATE TRIGGER native_paid BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.orders_decrement_stock_on_paid()" >/dev/null
snapshot() {
  variant="$(psqlq -c 'SELECT id FROM public.product_variants ORDER BY id LIMIT 1')"
  version="$(psqlq -c "SELECT xmin::text FROM public.product_variants WHERE id='$variant'")"
  old_stock="$(psqlq -c "SELECT stock FROM public.product_variants WHERE id='$variant'")"
  held="$(psqlq -c "SELECT reserved FROM public.product_variants WHERE id='$variant'")"
}
adjust() { printf "SELECT public.store_confirm_inventory_adjustment_v1('%s','%s','%s','%s',%s,%s,%s,'count_correction','%s');" "$actor" "$variant" "$product" "$version" "$old_stock" "$held" "$1" "$2"; }
seed; snapshot
race 'identical stock adjustments one receipt' "$(adjust 5 "$key")" "$(adjust 5 "$key")" COMMIT replay
assert_count 1
test "$(psqlq -c "SELECT stock FROM public.product_variants WHERE id='$variant'")" = 5
seed; snapshot
race 'different stock payload same key denied' "$(adjust 5 "$key")" "$(adjust 6 "$key")" COMMIT INVENTORY_IDEMPOTENCY_CONFLICT
assert_count 1
seed; snapshot
race 'stale stock adjustment denied' "$(adjust 5 "$key")" "$(adjust 6 "$key2")" COMMIT INVENTORY_STALE_PREVIEW
assert_count 1
seed; snapshot
race 'rolled-back stock adjustment retry succeeds' "$(adjust 5 "$key")" "$(adjust 5 "$key")" ROLLBACK changed
assert_count 1
seed; snapshot
psqlq -c "UPDATE public.product_variants SET stock=1 WHERE id='$variant'; INSERT INTO public.orders(id) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');" >/dev/null
snapshot
quote="$(psqlq -c "SELECT jsonb_build_object('lines',jsonb_build_array(jsonb_build_object('variant_id','$variant','quantity',1,'inventory_policy','stock')));")"
reserve() { printf "SELECT public.reserve_commerce_quote_stock('%s','%s'::jsonb);" "$1" "$quote"; }
race 'concurrent last-unit reservation cannot oversell' "$(reserve aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa)" "$(reserve bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb)" COMMIT INSUFFICIENT_STOCK
test "$(psqlq -c "SELECT reserved FROM public.product_variants WHERE id='$variant'")" = 1
psqlq -c "UPDATE public.orders SET commerce_quote='$quote'::jsonb WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; INSERT INTO public.order_items VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','$variant',1);" >/dev/null
paid="UPDATE public.orders SET status='paid' WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';"
psqlq -c "$paid $paid" >/dev/null
test "$(psqlq -c "SELECT stock||':'||reserved FROM public.product_variants WHERE id='$variant'")" = '0:0'
echo 'PASS repeated paid transition consumes hold once (existing trigger)'
seed; snapshot
psqlq -c "DELETE FROM public.orders; INSERT INTO public.orders(id) VALUES ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');" >/dev/null
quote="$(psqlq -c "SELECT jsonb_build_object('lines',jsonb_build_array(jsonb_build_object('variant_id','$variant','quantity',1,'inventory_policy','stock')));")"
race 'reservation invalidates earlier inventory preview' "$(reserve cccccccc-cccc-4ccc-8ccc-cccccccccccc)" "$(adjust 2 "$key")" COMMIT INVENTORY_STALE_PREVIEW
assert_count 0
snapshot
if psqlq -c "$(adjust 0 "$key")" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q INVENTORY_INVALID_ADJUSTMENT "$tmp/denied"
echo 'PASS held stock floor'
psqlq -c "UPDATE public.products SET product_kind='digital_download' WHERE id='$product'" >/dev/null
if psqlq -c "SELECT public.store_inventory_adjustment_snapshot_v1('$actor','$variant')" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q INVENTORY_UNSUPPORTED_KIND "$tmp/denied"
echo 'PASS virtual product refused'
test "$(psqlq -c "SELECT has_function_privilege('authenticated','public.store_confirm_inventory_adjustment_v1(uuid,uuid,uuid,text,integer,integer,integer,text,text)','EXECUTE')")" = f
echo 'PASS adjustment RPC role grants'
echo 'NATIVE INVENTORY: 10 checks passed'
