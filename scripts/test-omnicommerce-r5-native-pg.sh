#!/usr/bin/env bash
# Isolated PostgreSQL fixture. No production credentials or connection.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_r5_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
createdb "$db"
trap 'rc=$?; if [[ $rc != 0 ]]; then cat "$tmp/a" "$tmp/b" "$tmp/denied" 2>/dev/null || true; fi; dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q(){ psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q -c 'SELECT version();'
q -f src/test/fixtures/omnicommerce-merchant-native-bootstrap.sql >/dev/null
q -c 'CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;' >/dev/null
q -f supabase/migrations/20261017092000_store_safe_delete_and_audit.sql >/dev/null
q -f supabase/migrations/20261124223400_omnicommerce_product_replay_binding.sql >/dev/null
q -c "ALTER TABLE products ADD COLUMN payment_rails jsonb DEFAULT '{\"hitpay\":true,\"whatsapp\":true,\"duitnow\":true}', ADD COLUMN delivery_method text; CREATE TABLE hitpay_settings(id int PRIMARY KEY,mode text,hitpay_enabled boolean,whatsapp_enabled boolean,duitnow_enabled boolean,domain_rules jsonb); CREATE TABLE hitpay_secret_meta(slot text,set_at timestamptz); INSERT INTO hitpay_settings VALUES(1,'sandbox',true,true,true,'{}');" >/dev/null
# Reuse the exact Round4 revision function, not a fake return value.
sed -n '/^CREATE FUNCTION public.hitpay_config_revision_v1()/,/^GRANT EXECUTE ON FUNCTION public.hitpay_config_revision_v1()/p' docs/agentic/omnicommerce/payment-config-revision-candidate.sql | q >/dev/null
q -f supabase/migrations/20261101102500_store_product_rails_audit_atomic.sql >/dev/null
q -f supabase/migrations/20261124223700_omnicommerce_product_rail_confirmation.sql >/dev/null
a=00000000-0000-4000-8000-000000000001
p=00000000-0000-4000-8000-000000000002
other=00000000-0000-4000-8000-000000000003
q -c "INSERT INTO user_roles VALUES ('$a','admin'),('$other','player'); INSERT INTO products(id,price_cents,is_active) VALUES ('$p',1000,true);" >/dev/null
rev(){ q -c "SELECT public.admin_product_rail_snapshot_v1('$p')->>'revision'"; }
cfg(){ q -c 'SELECT public.hitpay_config_revision_v1()'; }
r="$(rev)"; c="$(cfg)"; k1="$(printf 'a%.0s' {1..64})"; k2="$(printf 'b%.0s' {1..64})"
on='{"hitpay":true,"whatsapp":false,"duitnow":false}'; off='{"hitpay":false,"whatsapp":false,"duitnow":false}'; alt='{"hitpay":false,"whatsapp":true,"duitnow":false}'
call(){ printf "SELECT public.admin_confirm_product_payment_rails_v1('%s','%s','%s'::jsonb,'%s','%s','%s','%s'::jsonb);" "$1" "$p" "$2" "$3" "$4" "$5" "$6"; }
service='SET ROLE service_role;'
PGAPPNAME="${db}_a" q -c "BEGIN; $service $(call "$a" "$on" "$r" "$c" "$k1" "$on") SELECT pg_sleep(3); COMMIT;" >"$tmp/a" 2>&1 & x=$!
for i in {1..100}; do
 [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_a' AND wait_event='PgSleep'")" = 1 ]] && break
 sleep .03
done
PGAPPNAME="${db}_b" q -c "$service $(call "$a" "$alt" "$r" "$c" "$k2" "$alt")" >"$tmp/b" 2>&1 & y=$!
waiting=0
for i in {1..70}; do
 if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_b' AND wait_event_type='Lock'")" = 1 ]]; then waiting=1; break; fi
 sleep .03
done
wait "$x"; if wait "$y"; then exit 1; fi
[[ "$waiting" = 1 ]]; grep -q stale_preview "$tmp/b"
echo 'PASS observed competing product confirmations serialize'
q -c "$service $(call "$a" "$on" "$r" "$c" "$k1" "$on")" | grep -q '"replayed": true'
if q -c "$service $(call "$a" "$alt" "$r" "$c" "$k1" "$alt")" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q operation_key_conflict "$tmp/denied"
echo 'PASS exact replay and changed payload refusal'
r="$(rev)"; c="$(cfg)"
if q -c "$service $(call "$a" "$off" "$r" "$c" "$k2" "$off")" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q product_needs_effective_rail "$tmp/denied"
echo 'PASS active paid product cannot lose every usable rail'
q -c 'UPDATE hitpay_settings SET hitpay_enabled=false' >/dev/null
if q -c "$service $(call "$a" "$on" "$r" "$c" "$k2" "$on")" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q stale_preview "$tmp/denied"
c="$(cfg)"
if q -c "$service $(call "$a" "$on" "$r" "$c" "$k2" "$on")" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q product_needs_effective_rail "$tmp/denied"
echo 'PASS global revision and disabled master checked inside transaction'
if q -c "$service $(call "$other" "$alt" "$r" "$c" "$k2" "$alt")" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q PRODUCT_STAFF_REQUIRED "$tmp/denied"
echo 'PASS staff role required'
q -c "BEGIN; $service $(call "$a" "$alt" "$r" "$c" "$k2" "$alt") ROLLBACK;" >/dev/null
[[ "$(rev)" = "$r" ]]
[[ "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='product-rails:v1:$k2'")" = 0 ]]
echo 'PASS rollback removes mutation and durable receipt'
q -c "ALTER TABLE orders ADD COLUMN payment_mode text, ADD COLUMN total_cents int; CREATE TABLE free_claims(id uuid PRIMARY KEY,user_id uuid,email_hash text,order_id uuid); CREATE TABLE order_entitlements(order_id uuid); CREATE TABLE product_entitlements(id uuid PRIMARY KEY,status text,free_claim_id uuid,order_id uuid); CREATE TABLE product_download_events(entitlement_id uuid,allowed boolean);" >/dev/null
q -f supabase/migrations/20261124223800_omnicommerce_free_claim_report.sql >/dev/null
q -c "INSERT INTO orders(id,payment_mode,total_cents,status) VALUES('$p','free',0,'paid'),('$other','live',1000,'paid'); INSERT INTO order_items(order_id) VALUES('$p'),('$other'); INSERT INTO free_claims VALUES('$p','$a',NULL,'$p'),('$other',NULL,'hash','$other'); INSERT INTO product_entitlements VALUES('$p','active','$p','$p'); INSERT INTO product_download_events VALUES('$p',true),('$p',false);" >/dev/null
report="$(q -c "$service SELECT public.admin_free_claim_summary_v1('$a');")"
echo "$report"
[[ "$(q -c "SELECT (public.admin_free_claim_summary_v1('$a')->>'verified_free_claims')::int=1 AND (public.admin_free_claim_summary_v1('$a')->>'review_claim_records')::int=1 AND (public.admin_free_claim_summary_v1('$a')->>'allowed_download_attempts')::int=1;")" = t ]]
echo 'PASS free claims exclude contradictory paid records and count attempts separately'

if q -c "$service SELECT public.admin_set_product_payment_rails_atomic('$a','$p','$alt'::jsonb);" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q 'permission denied' "$tmp/denied"
if q -c "$service UPDATE public.products SET payment_rails='$alt'::jsonb WHERE id='$p';" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q product_rail_confirmation_required "$tmp/denied"
echo 'PASS old unfenced RPC and direct table preference update refused'
