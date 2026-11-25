#!/usr/bin/env bash
# Disposable native PostgreSQL only; actual quote finalizers and reservation/release functions.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_welcome_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
createdb "$db"
trap 'rc=$?; if [[ $rc != 0 ]]; then cat "$tmp/a" "$tmp/b" "$tmp/denied" 2>/dev/null || true; fi; dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q(){ psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q -c 'SELECT version();'
q -f src/test/fixtures/spec037-gift-native-bootstrap.sql >/dev/null
q <<'SQL'
ALTER TABLE orders ADD COLUMN payment_mode text, ADD COLUMN total_cents int, ADD COLUMN subtotal_cents int,
 ADD COLUMN shipping_cents int, ADD COLUMN member_discount_cents int DEFAULT 0, ADD COLUMN signup_discount_cents int DEFAULT 0,
 ADD COLUMN volume_discount_cents int DEFAULT 0, ADD COLUMN bundle_discount_cents int DEFAULT 0, ADD COLUMN discount_code_id uuid,
 ADD COLUMN reward_amount_cents int DEFAULT 0, ADD COLUMN reward_shipping_discount_cents int DEFAULT 0,
 ADD COLUMN member_shipping_discount_cents int DEFAULT 0, ADD COLUMN barakah_contribution_cents int DEFAULT 0,
 ADD COLUMN reward_free_shipping boolean DEFAULT false,
 ADD COLUMN reward_code text, ADD COLUMN updated_at timestamptz DEFAULT now();
ALTER TABLE order_items ADD COLUMN line_key text NOT NULL DEFAULT '', ADD COLUMN customer_input_snapshot jsonb;
ALTER TABLE commerce_welcome_claims ADD UNIQUE(order_id);
CREATE TABLE free_claims(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL REFERENCES orders(id),product_id uuid NOT NULL REFERENCES products(id),variant_id uuid NOT NULL REFERENCES product_variants(id),user_id uuid,email_hash text, CHECK ((user_id IS NOT NULL) <> (email_hash IS NOT NULL)));
-- Match the role claim in a request even inside SECURITY DEFINER functions.
CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
SELECT set_config('request.jwt.claim.role','service_role',false);
CREATE TABLE order_entitlements(order_id uuid PRIMARY KEY);
CREATE TABLE payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL);
CREATE TABLE discount_codes(id uuid PRIMARY KEY,used_count int,status text,code text,starts_at timestamptz,ends_at timestamptz,min_subtotal_cents int,max_uses int);
GRANT USAGE ON SCHEMA public TO service_role,authenticated,anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO service_role;
SQL
# These are the existing actual functions, not stubbed success.
for fn in reserve_commerce_quote_stock orders_release_reservation orders_decrement_stock_on_paid; do
 sed -n "/^CREATE OR REPLACE FUNCTION public.${fn}(/,/^END \$\$;/p" supabase/migrations/20260906112000_commerce_inventory_scope.sql | q >/dev/null
done
q -c 'CREATE TRIGGER a_native_paid BEFORE UPDATE OF status ON orders FOR EACH ROW EXECUTE FUNCTION orders_decrement_stock_on_paid(); CREATE TRIGGER b_native_release BEFORE UPDATE OF status ON orders FOR EACH ROW EXECUTE FUNCTION orders_release_reservation();' >/dev/null
q -f supabase/migrations/20261123233000_spec037_gift_campaign_claims.sql >/dev/null
q -f supabase/migrations/20261124224100_omnicommerce_welcome_eligibility.sql >/dev/null
q -f supabase/migrations/20261124224500_omnicommerce_welcome_money_integrity.sql >/dev/null
u=00000000-0000-4000-8000-000000000001
other=00000000-0000-4000-8000-000000000002
p=00000000-0000-4000-8000-000000000003
v=00000000-0000-4000-8000-000000000004
free=00000000-0000-4000-8000-000000000005
a=00000000-0000-4000-8000-000000000006
b=00000000-0000-4000-8000-000000000007
c=00000000-0000-4000-8000-000000000008
q -c "INSERT INTO products(id) VALUES('$p'); INSERT INTO product_variants(id,product_id,stock,price_cents) VALUES('$v','$p',20,1000);
INSERT INTO orders(id,user_id,status,payment_mode,total_cents,subtotal_cents,shipping_cents) VALUES('$free','$u','paid','free',0,0,0);
INSERT INTO order_items(order_id,variant_id,quantity,unit_price_cents) VALUES('$free','$v',1,0);
INSERT INTO free_claims(order_id,product_id,variant_id,user_id) VALUES('$free','$p','$v','$u');" >/dev/null
blocked(){ q -c "SET ROLE service_role; SELECT count(*) FROM commerce_welcome_blocking_orders_v1 WHERE user_id='$u';" | tail -1; }
[[ "$(blocked)" = 0 ]]
q -c "UPDATE free_claims SET user_id='$other';" >/dev/null
[[ "$(blocked)" = 1 ]]
q -c "UPDATE free_claims SET user_id='$u'; INSERT INTO payments(order_id) VALUES('$free');" >/dev/null
[[ "$(blocked)" = 1 ]]
q -c "DELETE FROM payments; INSERT INTO order_entitlements VALUES('$free');" >/dev/null
[[ "$(blocked)" = 1 ]]
q -c "DELETE FROM order_entitlements; UPDATE orders SET payment_mode=NULL WHERE id='$free';" >/dev/null
[[ "$(blocked)" = 1 ]]
q -c "UPDATE orders SET payment_mode='free' WHERE id='$free'; UPDATE order_items SET unit_price_cents=1 WHERE order_id='$free';" >/dev/null
[[ "$(blocked)" = 1 ]]
q -c "UPDATE order_items SET unit_price_cents=0 WHERE order_id='$free';" >/dev/null
[[ "$(blocked)" = 0 ]]
for column in subtotal_cents shipping_cents member_discount_cents signup_discount_cents volume_discount_cents bundle_discount_cents reward_amount_cents reward_shipping_discount_cents member_shipping_discount_cents barakah_contribution_cents; do
 q -c "UPDATE orders SET $column=1 WHERE id='$free'" >/dev/null
 [[ "$(blocked)" = 1 ]]
 q -c "UPDATE orders SET $column=NULL WHERE id='$free'" >/dev/null
 [[ "$(blocked)" = 1 ]]
 q -c "UPDATE orders SET $column=0 WHERE id='$free'" >/dev/null
 [[ "$(blocked)" = 0 ]]
done
echo 'PASS only verified owned zero-value claim excluded; mismatched, mixed, unknown and contradictory records remain blocking'
if q -c "SET ROLE authenticated; SELECT * FROM commerce_welcome_blocking_orders_v1;" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q 'permission denied' "$tmp/denied"
echo 'PASS private view denies customer role'
# Build exact money snapshots and actual persisted item identities (normal and personalized).
q -c "INSERT INTO orders(id,user_id,payment_mode,total_cents) VALUES('$a','$u','sandbox',900),('$b','$u','sandbox',900),('$c','$u','sandbox',900);
INSERT INTO order_items(order_id,variant_id,quantity,unit_price_cents) VALUES('$a','$v',1,1000),('$c','$v',1,1000);
INSERT INTO order_items(order_id,variant_id,quantity,unit_price_cents,line_key,customer_input_snapshot) VALUES('$b','$v',1,1000,repeat('b',64),'{\"schema_version\":1,\"restock_policy\":\"blank_only_v1\"}');" >/dev/null
quote(){ local personal="$1"; q -c "SELECT jsonb_build_object('quote_version',CASE WHEN $personal THEN '2026-09-27.2' ELSE '2026-09-06.1' END,'quote_hash',repeat('a',64),'currency','MYR','lines',jsonb_build_array(jsonb_build_object('variant_id','$v','product_id','$p','quantity',1,'unit_price_cents',1000,'inventory_policy','stock','product_kind','physical','preorder',false,'base_line_cents',1000,'product_discount_cents',0,'eligible_line_cents',1000)||CASE WHEN $personal THEN jsonb_build_object('line_key',repeat('b',64),'customization','{\"schema_version\":1,\"restock_policy\":\"blank_only_v1\"}'::jsonb) ELSE '{}'::jsonb END),'order_discounts','[{\"source\":\"welcome\",\"amount_cents\":100}]'::jsonb,'product_discounts','[]'::jsonb,'shipping_discounts','[]'::jsonb,'base_subtotal_cents',1000,'eligible_order_subtotal_cents',1000,'shipping_cents',0,'shipping_discount_cents',0,'tax_cents',0,'grand_total_cents',900,'payable_shipping_cents',0,'merchandise_total_cents',900,'membership_snapshot','{\"tier\":\"free\",\"welcome_eligible\":true}'::jsonb);"; }
normal="$(quote false)"; personal="$(quote true)"
call(){ printf "SELECT public.%s('%s','%s'::jsonb);" "$1" "$2" "$3"; }
service="SET ROLE service_role; SET request.jwt.claim.role='service_role';"
for fn in finalize_commerce_quote finalize_personalized_commerce_quote; do
 for role in anon authenticated; do
  if q -c "SET ROLE $role; $(call "$fn" "$a" "$normal")" >"$tmp/denied" 2>&1; then exit 1; fi
  grep -q 'permission denied' "$tmp/denied"
 done
 # Simulate a service client with missing/wrong JWT role: runtime guard must refuse.
 if q -c "SET ROLE service_role; SET request.jwt.claim.role='authenticated'; $(call "$fn" "$a" "$normal")" >"$tmp/denied" 2>&1; then exit 1; fi
 grep -q COMMERCE_QUOTE_SERVER_ONLY "$tmp/denied"
done
[[ "$(q -c "SELECT count(*) FROM commerce_welcome_claims")" = 0 ]]
echo 'PASS both finalizers deny anonymous/authenticated ACL and mismatched request role'
PGAPPNAME="${db}_a" q -c "BEGIN; $service $(call finalize_commerce_quote "$a" "$normal") SELECT pg_sleep(3); COMMIT;" >"$tmp/a" 2>&1 & x=$!
for i in {1..100}; do [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_a' AND wait_event='PgSleep'")" = 1 ]] && break; sleep .03; done
PGAPPNAME="${db}_b" q -c "$service $(call finalize_personalized_commerce_quote "$b" "$personal")" >"$tmp/b" 2>&1 & y=$!
waiting=0
for i in {1..80}; do if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_b' AND wait_event_type='Lock'")" = 1 ]]; then waiting=1; break; fi; sleep .03; done
wait "$x"; if wait "$y"; then exit 1; fi
[[ "$waiting" = 1 ]]; grep -q COMMERCE_WELCOME_ALREADY_USED "$tmp/b"
[[ "$(q -c "SELECT count(*) FROM commerce_welcome_claims WHERE user_id='$u' AND order_id='$a'")" = 1 ]]
[[ "$(q -c "SELECT reserved FROM product_variants WHERE id='$v'")" = 1 ]]
echo 'PASS concurrent standard and personalized quote share one reservation; second refused'
q -c "$service $(call finalize_commerce_quote "$a" "$normal")" >/dev/null
[[ "$(q -c "SELECT reserved FROM product_variants WHERE id='$v'")" = 1 ]]
echo 'PASS exact order snapshot replay does not reserve twice'
q -c "UPDATE orders SET status='cancelled' WHERE id='$a'" >/dev/null
[[ "$(q -c "SELECT count(*) FROM commerce_welcome_claims WHERE user_id='$u'")" = 0 ]]
[[ "$(q -c "SELECT reserved FROM product_variants WHERE id='$v'")" = 0 ]]
q -c "$service $(call finalize_personalized_commerce_quote "$b" "$personal")" >/dev/null
[[ "$(q -c "SELECT count(*) FROM commerce_welcome_claims WHERE order_id='$b'")" = 1 ]]
echo 'PASS cancelled reservation releases benefit; personalized retry succeeds'
q -c "UPDATE orders SET status='paid' WHERE id='$b'" >/dev/null
[[ "$(blocked)" = 1 ]]
if q -c "$service $(call finalize_commerce_quote "$c" "$normal")" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q COMMERCE_WELCOME_ALREADY_USED "$tmp/denied"
[[ "$(q -c "SELECT count(*) FROM commerce_welcome_claims WHERE user_id='$u' AND order_id='$b'")" = 1 ]]
echo 'PASS paid order retains benefit consumption; subsequent checkout refuses'
