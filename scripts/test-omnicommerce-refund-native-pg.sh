#!/usr/bin/env bash
# Local disposable PostgreSQL only. Run as local postgres in WSL.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omnicommerce_refund_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
createdb "$db"
trap 'dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q() { psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q -c 'SELECT version();'
q -f src/test/fixtures/omnicommerce-refund-native-bootstrap.sql >/dev/null
q -f supabase/migrations/20260923093000_restock_purchase_snapshot_repair.sql >/dev/null
awk '/^CREATE OR REPLACE FUNCTION public.create_order_refund_reversal\(/ {p=1} /^CREATE OR REPLACE FUNCTION public.create_registration_refund_reversal\(/ {p=0} p {print}' supabase/migrations/20260621035513_3b4550bc-e884-435f-8953-ea563c237f67.sql | q >/dev/null
q -f supabase/migrations/20260926102000_refund_local_settlement.sql >/dev/null
o=00000000-0000-4000-8000-000000000030
p=00000000-0000-4000-8000-000000000031
product=00000000-0000-4000-8000-000000000032
variant=00000000-0000-4000-8000-000000000033
seed() {
 q >/dev/null <<SQL
TRUNCATE refund_requests,payments,order_items,orders,product_variants,products,notifications;
INSERT INTO products VALUES ('$product','physical',false);
INSERT INTO product_variants VALUES ('$variant','$product',8);
INSERT INTO orders(id,status,total_cents,currency) VALUES ('$o','paid',1000,'MYR');
INSERT INTO payments(id,order_id,status,amount_cents,provider_ref) VALUES ('$p','$o','succeeded',1000,'QA-ONLY');
INSERT INTO order_items VALUES ('$o','$variant',2);
SQL
}
claim() { printf "INSERT INTO refund_requests(order_id,payment_id,idempotency_key,rail_id,amount_cents,status,restock_requested) VALUES ('%s','%s','%s','hitpay-online',%s,'processing',%s);" "$o" "$p" "$1" "$2" "$3"; }
settle() { printf "SELECT public.settle_order_refund('%s');" "$1"; }
snapshot() { printf "SELECT public.record_hitpay_refund_snapshot('%s',%s);" "$p" "$1"; }
service="SET ROLE service_role; SET request.jwt.claim.role='service_role';"
race() {
 local label="$1" first="$2" second="$3" end="$4" expected="$5" a b waiting=0 code=0
 PGAPPNAME="${db}_a" q -c "BEGIN; $service SET LOCAL statement_timeout='15s'; $first SELECT pg_sleep(3); $end;" >"$tmp/a" 2>&1 & a=$!
 for i in {1..100}; do
  if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_a' AND wait_event='PgSleep'")" = 1 ]]; then waiting=1; break; fi
  sleep .03
 done
 if [[ "$waiting" != 1 ]]; then cat "$tmp/a"; wait "$a" || true; return 1; fi
 PGAPPNAME="${db}_b" q -c "$service SET statement_timeout='15s'; $second" >"$tmp/b" 2>&1 & b=$!
 waiting=0
 for i in {1..70}; do
  if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_b' AND wait_event_type='Lock'")" = 1 ]]; then waiting=1; break; fi
  sleep .03
 done
 wait "$a"; wait "$b" || code=$?
 [[ "$waiting" = 1 ]] || { cat "$tmp/a" "$tmp/b"; return 1; }
 if [[ "$expected" = success ]]; then [[ "$code" = 0 ]]; else [[ "$code" != 0 ]] && grep -q "$expected" "$tmp/b"; fi || { cat "$tmp/a" "$tmp/b"; return 1; }
 echo "PASS $label (observed two-backend lock wait)"
}
verify_full() {
 [[ "$(q -c "SELECT sum(amount_cents)||':'||count(*) FILTER (WHERE settled_at IS NULL) FROM refund_requests")" = '1000:0' ]]
 [[ "$(q -c "SELECT count(*) FROM orders WHERE refund_of_order_id='$o'")" = 1 ]]
 [[ "$(q -c 'SELECT status FROM payments')" = refunded ]]
 [[ "$(q -c 'SELECT stock FROM product_variants')" = "$1" ]]
}
seed
race 'competing refund claims cannot exceed capture' "$(claim claim-a 700 false)" "$(claim claim-b 700 false)" COMMIT REFUND_ALREADY_IN_FLIGHT
[[ "$(q -c 'SELECT count(*) FROM refund_requests')" = 1 ]]
seed
race 'rolled-back claim permits same-key recovery' "$(claim retry 1000 true)" "$(claim retry 1000 true)" ROLLBACK success
q -c "UPDATE refund_requests SET status='refunded',provider_ref='QA-REFUND'" >/dev/null
race 'concurrent settlement restores stock and reversal once' "$(settle retry)" "$(settle retry)" COMMIT success
grep -q '"already": true' "$tmp/b"
verify_full 10
seed
q -c "$service $(claim partial 400 false)" >/dev/null
q -c "UPDATE refund_requests SET status='refunded',provider_ref='QA-PARTIAL'; $service $(settle partial)" >/dev/null
race 'same cumulative webhook twice records only the delta' "$(snapshot 1000)" "$(snapshot 1000)" COMMIT success
verify_full 8
[[ "$(q -c 'SELECT count(*) FROM refund_requests')" = 2 ]]
seed
race 'out of order lower cumulative webhook cannot reverse ledger' "$(snapshot 1000)" "$(snapshot 400)" COMMIT success
grep -q '"stale": true' "$tmp/b"
verify_full 8
seed
q -c "$service $(claim recovery 1000 true)" >/dev/null
q -c "UPDATE refund_requests SET status='refunded',provider_ref='QA-REFUND'" >/dev/null
race 'interrupted settlement recovers atomically' "$(settle recovery)" "$(settle recovery)" ROLLBACK success
verify_full 10
seed
q -c "$service $(claim pending 700 false)" >/dev/null
if q -c "$service $(settle pending)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q refund_provider_confirmation_required "$tmp/denied"
if q -c "$service $(snapshot 1000)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q refund_app_outcome_requires_reconciliation "$tmp/denied"
echo 'PASS unsettled provider result cannot be fabricated or double-counted'
[[ "$(q -c "SELECT has_function_privilege('authenticated','public.settle_order_refund(text)','EXECUTE') OR has_function_privilege('anon','public.record_hitpay_refund_snapshot(uuid,integer)','EXECUTE')")" = f ]]
if q -c "SET ROLE authenticated; $(claim forged 10 false)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q 'permission denied' "$tmp/denied"
echo 'PASS client role cannot forge refund or settle'
echo 'NATIVE REFUND: 8 acceptance checks passed'
