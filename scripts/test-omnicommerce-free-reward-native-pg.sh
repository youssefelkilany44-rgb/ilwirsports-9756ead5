#!/usr/bin/env bash
# Disposable native PostgreSQL only; actual quote finalizers and reservation/release functions.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_free_reward_qa_${BASHPID}_$(date +%s)"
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
q -f docs/agentic/omnicommerce/welcome-eligibility-candidate.sql >/dev/null
q -f docs/agentic/omnicommerce/welcome-money-integrity-candidate.sql >/dev/null
q <<'SQL'
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TYPE app_role AS ENUM('admin','super_admin','store_manager','player');
CREATE TABLE user_roles(user_id uuid,role app_role);
CREATE FUNCTION has_role(u uuid,r app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=u AND role=r) $$;
CREATE TABLE store_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor uuid,action text,entity text,entity_id uuid,before jsonb,after jsonb,idempotency_key text UNIQUE,omni_product_request jsonb);
ALTER TABLE products ADD COLUMN billing_model text, ADD COLUMN currency text DEFAULT 'MYR', ADD COLUMN title text DEFAULT 'Test', ADD COLUMN price_cents int DEFAULT 0, ADD COLUMN catalog_visible boolean DEFAULT true, ADD COLUMN metadata jsonb DEFAULT '{}', ADD COLUMN free_claim_limit int DEFAULT 1, ADD COLUMN archived_at timestamptz, ADD COLUMN draft_of uuid;
ALTER TABLE product_variants ADD COLUMN size text, ADD COLUMN color text;
ALTER TABLE orders ALTER COLUMN id SET DEFAULT gen_random_uuid(), ADD COLUMN signup_discount_pct int, ADD COLUMN shipping_name text, ADD COLUMN shipping_phone text, ADD COLUMN shipping_address text, ADD COLUMN shipping_city text, ADD COLUMN shipping_postcode text, ADD COLUMN shipping_country text, ADD COLUMN guest_email text, ADD COLUMN guest_token uuid, ADD COLUMN guest_expires_at timestamptz;
ALTER TABLE order_items ADD COLUMN product_title text, ADD COLUMN variant_label text;
ALTER TABLE free_claims ADD COLUMN idempotency_key text UNIQUE, ADD COLUMN created_at timestamptz DEFAULT now();
CREATE TABLE product_entitlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid);
-- Scope fixtures only: unrelated XP/membership/digital side effects are not acceptance claims.
CREATE FUNCTION get_active_membership_tier(uuid) RETURNS text LANGUAGE sql AS $$ SELECT 'free'::text $$;
CREATE FUNCTION activate_xp_boosts_for_order(uuid) RETURNS void LANGUAGE plpgsql AS $$ BEGIN NULL; END $$;
CREATE FUNCTION grant_product_entitlements_for_order(uuid) RETURNS void LANGUAGE sql AS $$ INSERT INTO product_entitlements(order_id) VALUES($1) $$;
SQL
q -f docs/agentic/omnicommerce/free-reward-core-candidate.sql >/dev/null
u=00000000-0000-4000-8000-000000000001
other=00000000-0000-4000-8000-000000000002
p=00000000-0000-4000-8000-000000000003
v=00000000-0000-4000-8000-000000000004
src=00000000-0000-4000-8000-000000000005
sv=00000000-0000-4000-8000-000000000006
q -c "INSERT INTO auth.users VALUES('$u'),('$other'); INSERT INTO user_roles VALUES('$other','admin'); INSERT INTO products(id,billing_model,product_kind,price_cents) VALUES('$p','one_time','physical',1000),('$src','free','digital_download',0); INSERT INTO product_variants(id,product_id,stock,price_cents) VALUES('$v','$p',20,1000),('$sv','$src',0,0);" >/dev/null
service="SET ROLE service_role; SET request.jwt.claim.role='service_role';"
policy="$(q -c "SELECT jsonb_build_object('enabled',true,'percent',10,'expiry_days',30,'currency','MYR','min_margin_bps',1000,'targets',jsonb_build_array(jsonb_build_object('variant_id','$v','unit_cost_cents',500)),'cost_evidence','fixture approved cost only')")"
config="SELECT configure_commerce_free_reward_v1('$other','$src',null,'$policy'::jsonb,repeat('a',64));"
q -c "$service $config" | grep -q '"replayed": false'
q -c "$service $config" | grep -q '"replayed": true'
echo 'PASS exact policy CAS receipt and retry'
if q -c "$service SELECT configure_commerce_free_reward_v1('$u','$src',null,'$policy'::jsonb,repeat('b',64));" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q FREE_REWARD_FORBIDDEN "$tmp/denied"
echo 'PASS non-staff config refused'
claim="SELECT claim_free_product('$src','$sv',null,'{}','free-reward-fixture');"
account="SET ROLE authenticated; SET request.jwt.claim.role='authenticated'; SET request.jwt.claim.sub='$u';"
q -c "$account $claim" >/dev/null
q -c "$account $claim" >/dev/null
[[ "$(q -c "SELECT count(*) FROM commerce_free_reward_grants WHERE user_id='$u'")" = 1 ]]
echo 'PASS real free claim issues one account-bound grant and exact retry'
q -c "$service SELECT claim_free_product('$src','$sv','guest@example.invalid','{}','guest-fixture');" >/dev/null
[[ "$(q -c 'SELECT count(*) FROM commerce_free_reward_grants')" = 1 ]]
echo 'PASS guest gets no grant'
if q -c "$account SELECT commerce_free_reward_quote_v1('$other',null,null);" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q 'permission denied' "$tmp/denied"
echo 'PASS direct customer grant read denied'
lines="$(q -c "SELECT jsonb_build_array(jsonb_build_object('variant_id','$v','product_id','$p','quantity',1,'unit_price_cents',1000,'currency','MYR'))")"
q -c "$service SELECT commerce_free_reward_quote_v1('$u','$lines','MYR');" | grep -q '"amount_cents": 100'
q -c "$service SELECT commerce_free_reward_quote_v1('$u','$lines','USD');" | grep -q '"status": "ineligible_cart"'
q -c "$service SELECT commerce_free_reward_quote_v1('$other','$lines','MYR');" | grep -q '"status": "none"'
echo 'PASS exact account/currency/margin quote'
low="$(q -c "SELECT jsonb_set('$lines'::jsonb,'{0,unit_price_cents}','500')")"
q -c "$service SELECT commerce_free_reward_quote_v1('$u','$low','MYR');" | grep -q '"status": "ineligible_cart"'
q -c "UPDATE product_variants SET price_cents=500 WHERE id='$v';" >/dev/null
q -c "$service SELECT commerce_free_reward_quote_v1('$u','$low','MYR');" | grep -q '"status": "ineligible_cart"'
q -c "$service SELECT commerce_free_reward_quote_v1('$u',null,null);" | grep -q '"status": "available"'
q -c "UPDATE product_variants SET price_cents=1000 WHERE id='$v'; UPDATE products SET draft_of='$src' WHERE id='$p';" >/dev/null
q -c "$service SELECT commerce_free_reward_quote_v1('$u','$lines','MYR');" | grep -q '"status": "ineligible_cart"'
q -c "UPDATE products SET draft_of=NULL,archived_at=now() WHERE id='$p';" >/dev/null
q -c "$service SELECT commerce_free_reward_quote_v1('$u','$lines','MYR');" | grep -q '"status": "ineligible_cart"'
q -c "UPDATE products SET archived_at=NULL WHERE id='$p';" >/dev/null
echo 'PASS live price, retained margin, draft and archive gates; receipt remains available'
if q -c "$service SELECT configure_commerce_free_reward_v1('$other','$src',null,'$policy'::jsonb,repeat('c',64));" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q FREE_REWARD_STALE_POLICY "$tmp/denied"
echo 'PASS stale policy revision refused'
q -c "$service SELECT commerce_free_reward_quote_v1('$u','{}'::jsonb,'MYR');" | grep -q '"status": "ineligible_cart"'
q -c "$service SELECT commerce_free_reward_quote_v1('$u','null'::jsonb,'MYR');" | grep -q '"status": "ineligible_cart"'
echo 'PASS malformed quote inputs return bounded ineligible status'
rev="$(q -c "SELECT revision FROM commerce_free_reward_policies WHERE source_product_id='$src'")"
newpolicy="$(q -c "SELECT jsonb_set(jsonb_set('$policy'::jsonb,'{percent}','5'),'{expiry_days}','21')")"
q -c "$service SELECT configure_commerce_free_reward_v1('$other','$src','$rev','$newpolicy',repeat('d',64));" >/dev/null
q -c "$service SELECT commerce_free_reward_quote_v1('$u','$lines','MYR');" | grep -q '"amount_cents": 100'
[[ "$(q -c "SELECT percent FROM commerce_free_reward_grants WHERE user_id='$u'")" = 10 ]]
echo 'PASS edited future policy preserves original issued terms'
rev="$(q -c "SELECT revision FROM commerce_free_reward_policies WHERE source_product_id='$src'")"
disabled="$(q -c "SELECT jsonb_set('$newpolicy'::jsonb,'{enabled}','false')")"
q -c "$service SELECT configure_commerce_free_reward_v1('$other','$src','$rev','$disabled',repeat('e',64));" >/dev/null
q -c "$service SELECT commerce_free_reward_quote_v1('$u','$lines','MYR');" | grep -q '"status": "policy_changed"'
rev="$(q -c "SELECT revision FROM commerce_free_reward_policies WHERE source_product_id='$src'")"
q -c "$service SELECT configure_commerce_free_reward_v1('$other','$src','$rev','$newpolicy',repeat('f',64));" >/dev/null
q -c "$service SELECT commerce_free_reward_quote_v1('$u','$lines','MYR');" | grep -q '"amount_cents": 100'
echo 'PASS explicit suspension reversible without second grant'



a=00000000-0000-4000-8000-000000000007
b=00000000-0000-4000-8000-000000000008
q -c "INSERT INTO orders(id,user_id,payment_mode,total_cents) VALUES('$a','$u','sandbox',900),('$b','$u','sandbox',900); INSERT INTO order_items(order_id,variant_id,quantity,unit_price_cents) VALUES('$a','$v',1,1000),('$b','$v',1,1000);" >/dev/null
normal="$(q -c "SELECT jsonb_build_object('quote_version','2026-09-06.1','quote_hash',repeat('a',64),'currency','MYR','lines',jsonb_build_array(jsonb_build_object('variant_id','$v','product_id','$p','quantity',1,'unit_price_cents',1000,'currency','MYR','inventory_policy','stock','product_kind','physical','preorder',false,'base_line_cents',1000,'product_discount_cents',0,'eligible_line_cents',1000)),'order_discounts',jsonb_build_array(jsonb_build_object('rule_id','welcome:free-claim:'||g.id,'source','welcome','amount_cents',100)),'product_discounts','[]'::jsonb,'shipping_discounts','[]'::jsonb,'base_subtotal_cents',1000,'eligible_order_subtotal_cents',1000,'shipping_cents',0,'shipping_discount_cents',0,'tax_cents',0,'grand_total_cents',900,'payable_shipping_cents',0,'merchandise_total_cents',900,'membership_snapshot',jsonb_build_object('tier','free','welcome_eligible',false),'free_reward',jsonb_build_object('grant_id',g.id,'policy_revision',g.policy_revision,'effective_policy_revision',(SELECT revision FROM commerce_free_reward_policies WHERE source_product_id=g.source_product_id),'percent',g.percent,'code','IFR-'||upper(replace(g.id::text,'-','')))) FROM commerce_free_reward_grants g WHERE user_id='$u'")"
legacy="$(q -c "SELECT jsonb_set('$normal'::jsonb-'free_reward','{order_discounts,0,rule_id}',to_jsonb('welcome:first-purchase'::text))")"
if q -c "$service SELECT finalize_commerce_quote('$a','$legacy'::jsonb);" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q COMMERCE_FREE_REWARD_UNAVAILABLE "$tmp/denied"
for wrong in grant_id policy_revision effective_policy_revision code percent; do
 bad="$(q -c "SELECT jsonb_set('$normal'::jsonb,'{free_reward,$wrong}',to_jsonb('wrong'::text))")"
 if q -c "$service SELECT finalize_commerce_quote('$a','$bad'::jsonb);" >"$tmp/denied" 2>&1; then exit 1; fi
 grep -q COMMERCE_FREE_REWARD_UNAVAILABLE "$tmp/denied"
done
[[ "$(q -c "SELECT count(*) FROM commerce_welcome_claims")" = 0 ]]
echo 'PASS forged grant bindings refuse without reserving stock or consumption'
q -c "$service SELECT finalize_commerce_quote('$a','$normal'::jsonb);" >/dev/null
q -c "$service SELECT finalize_commerce_quote('$a','$normal'::jsonb);" >/dev/null
[[ "$(q -c "SELECT reserved FROM product_variants WHERE id='$v'")" = 1 ]]
if q -c "$service SELECT finalize_commerce_quote('$b','$normal'::jsonb);" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q COMMERCE_FREE_REWARD_UNAVAILABLE "$tmp/denied"
echo 'PASS real finalizer reserves once, rejects legacy welcome and second order'
q -c "UPDATE orders SET status='cancelled' WHERE id='$a'" >/dev/null
q -c "$service SELECT finalize_commerce_quote('$b','$normal'::jsonb);" >/dev/null
q -c "UPDATE orders SET status='paid' WHERE id='$b'" >/dev/null
q -c "$service SELECT commerce_free_reward_quote_v1('$u',null,null);" | grep -q '"status": "redeemed"'
echo 'PASS real cancellation releases reservation and paid order consumes shared ledger'

u2=00000000-0000-4000-8000-000000000009
q -c "INSERT INTO auth.users VALUES('$u2');" >/dev/null
account2="SET ROLE authenticated; SET request.jwt.claim.role='authenticated'; SET request.jwt.claim.sub='$u2';"
q -c "$account2 SELECT claim_free_product('$src','$sv',null,'{}','free-reward-5-percent');" >/dev/null
q -c "$service SELECT commerce_free_reward_quote_v1('$u2','$lines','MYR');" | grep -q '"amount_cents": 50'
[[ "$(q -c "SELECT percent=5 AND expires_at-issued_at=interval '21 days' FROM commerce_free_reward_grants WHERE user_id='$u2'")" = t ]]
echo 'PASS newly issued 5 percent 21-day reward uses revised policy'
rev="$(q -c "SELECT revision FROM commerce_free_reward_policies WHERE source_product_id='$src'")"
highercost="$(q -c "SELECT jsonb_set('$newpolicy'::jsonb,'{targets,0,unit_cost_cents}','950')")"
q -c "$service SELECT configure_commerce_free_reward_v1('$other','$src','$rev','$highercost',repeat('1',64));" >/dev/null
q -c "$service SELECT commerce_free_reward_quote_v1('$u2','$lines','MYR');" | grep -q '"status": "ineligible_cart"'
echo 'PASS current increased cost protects older grant margin'
q -c "UPDATE commerce_free_reward_grants SET issued_at=now()-interval '22 days',expires_at=now()-interval '1 day' WHERE user_id='$u2';" >/dev/null
q -c "$service SELECT commerce_free_reward_quote_v1('$u2',null,null);" | grep -q '"status": "expired"'
echo 'PASS expiry is server-clock enforced'
