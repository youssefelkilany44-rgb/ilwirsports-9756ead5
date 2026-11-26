#!/usr/bin/env bash
# Proposed integration target: scripts/test-omnicommerce-free-reward-native-pg.sh
# Disposable native PostgreSQL only. No production database or external services.
# Baseline: lane 32d766e20c508871114c1cca63f6844662af1a5c; original harness blob
# 31dd0c87d231de920ec86184d51254cf28543087. Load the unchanged core, stage actual
# historical grants/orders, then apply the separate issued-terms follow-up.
# XP/membership/entitlement helpers remain scoped fixtures; stock, welcome,
# configuration, grant issuance and both checkout finalizers are real functions.
set -euo pipefail
[[ "${ILWIR_ISOLATED_PG_APPROVED:-}" == 1 ]] || { echo "Requires explicit isolated disposable PostgreSQL approval." >&2; exit 1; }
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGPASSFILE PGSERVICE PGSERVICEFILE PGOPTIONS PGAPPNAME
cd "$(dirname "$0")/.."
command -v timeout >/dev/null 2>&1 || { echo 'GNU timeout is required for bounded worker sessions' >&2; exit 1; }

for required in \
  src/test/fixtures/spec037-gift-native-bootstrap.sql \
  supabase/migrations/20260906112000_commerce_inventory_scope.sql \
  supabase/migrations/20261123233000_spec037_gift_campaign_claims.sql \
  supabase/migrations/20261127100300_omnicommerce_welcome_eligibility.sql \
  supabase/migrations/20261127100400_omnicommerce_welcome_money_integrity.sql \
  supabase/migrations/20261127100500_omnicommerce_free_reward_core.sql \
  supabase/migrations/20261127100600_omnicommerce_free_reward_issued_terms.sql \
  supabase/migrations/20261127100700_omnicommerce_free_reward_scope.sql \
  scripts/test-omnicommerce-free-reward-scope-native.additions.sh
do
  [[ -f "$required" ]] || { echo "Missing integration dependency: $required" >&2; exit 1; }
done

db="omni_free_reward_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
created=false
checks=0
declare -A session_pids=() session_fds=()
cleanup() {
  local rc=$? name task_fd
  trap - EXIT
  for name in "${!session_fds[@]}"; do
    task_fd=${session_fds[$name]}
    exec {task_fd}>&- || true
  done
  for name in "${!session_pids[@]}"; do
    kill "${session_pids[$name]}" 2>/dev/null || true
  done
  for name in "${!session_pids[@]}"; do
    wait "${session_pids[$name]}" 2>/dev/null || true
  done
  if (( rc != 0 )); then
    for name in "$tmp"/*.log; do
      [[ ! -f "$name" ]] || { echo "Diagnostic: $name" >&2; cat "$name" >&2; }
    done
  fi
  if [[ "$created" == true && "$db" == omni_free_reward_qa_* ]]; then
    dropdb --if-exists "$db" || rc=1
  fi
  rm -rf "$tmp"
  exit "$rc"
}
trap cleanup EXIT
createdb "$db"
created=true
q() { psql -X -q -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
fail() { echo "FAIL: $*" >&2; exit 1; }
pass() { checks=$((checks+1)); echo "PASS $checks: $*"; }
assert_eq() { [[ "$1" == "$2" ]] || fail "$3 (expected $2; observed $1)"; }
matches() {
  if command -v rg >/dev/null 2>&1; then rg -q -- "$1" "$2"; else grep -Eq -- "$1" "$2"; fi
}
q -c "ALTER DATABASE \"$db\" SET statement_timeout='15s'; ALTER DATABASE \"$db\" SET lock_timeout='10s'; ALTER DATABASE \"$db\" SET timezone='UTC';" >/dev/null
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
q -f supabase/migrations/20261127100300_omnicommerce_welcome_eligibility.sql >/dev/null
q -f supabase/migrations/20261127100400_omnicommerce_welcome_money_integrity.sql >/dev/null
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
q -f supabase/migrations/20261127100500_omnicommerce_free_reward_core.sql >/dev/null

# Every denied mutation below compares complete reward/order fixture rows,
# including all policy audit entries and stock/ledger values.
# A matching error by itself is insufficient.
db_state() {
  q -c "SELECT jsonb_build_object(
    'orders',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM orders t),
    'items',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY order_id,variant_id),'[]') FROM order_items t),
    'variants',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM product_variants t),
    'products',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM products t),
    'claims',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM free_claims t),
    'grants',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY user_id),'[]') FROM commerce_free_reward_grants t),
    'policies',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY source_product_id),'[]') FROM commerce_free_reward_policies t),
    'welcome',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY user_id),'[]') FROM commerce_welcome_claims t),
    'audits',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM store_audit_log t),
    'entitlements',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM product_entitlements t),
    'order_entitlements',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY order_id),'[]') FROM order_entitlements t),
    'payments',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM payments t),
    'discount_codes',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM discount_codes t));"
}
expect_error() {
  local pattern=$1 sql=$2 before
  before="$(db_state)"
  if q -v VERBOSITY=verbose -c "$sql" >"$tmp/denied.log" 2>&1; then
    fail "statement unexpectedly succeeded; expected $pattern"
  fi
  matches "$pattern" "$tmp/denied.log" || fail "wrong refusal; expected $pattern"
  assert_eq "$(db_state)" "$before" "denied statement changed fixture rows or audit"
}
grant_row() { q -c "SELECT to_jsonb(g) FROM commerce_free_reward_grants g WHERE user_id='$1';"; }
order_row() { q -c "SELECT to_jsonb(o) FROM orders o WHERE id='$1';"; }
stock() { q -c "SELECT stock FROM product_variants WHERE id='$v';"; }
reserved() { q -c "SELECT reserved FROM product_variants WHERE id='$v';"; }
audit_count() { q -c 'SELECT count(*) FROM store_audit_log;'; }
assert_quote() {
  local task_user=$1 status=$2 amount=$3 task_lines=$4 task_currency=$5
  assert_eq "$(q -c "$service SELECT (r->>'status')||'|'||(r->>'amount_cents') FROM (SELECT commerce_free_reward_quote_v1('$task_user',$task_lines,$task_currency) r) x;")" \
    "$status|$amount" "reward quote for $task_user"
}
assert_original_terms() {
  assert_eq "$(grant_row "$u")" "$issued_original" "merchant edit changed issued grant"
  assert_quote "$u" available 100 "'$lines'::jsonb" "'MYR'"
  assert_eq "$(q -c "$service SELECT (r->>'policy_revision')=(r->>'effective_policy_revision') AND r->>'policy_revision'='$issued_revision' FROM (SELECT commerce_free_reward_quote_v1('$u','$lines','MYR') r) x;")" \
    t "effective revision drifted from issued revision"
}
claim_account() {
  q -c "SET ROLE authenticated; SET request.jwt.claim.role='authenticated'; SET request.jwt.claim.sub='$1'; SELECT claim_free_product('$src','$sv',null,'{}','$2');"
}
set_policy() {
  local payload=$1 label=$2 revision
  revision="$(q -c "SELECT revision FROM commerce_free_reward_policies WHERE source_product_id='$src';")"
  [[ -n "$revision" ]] || fail "set_policy requires an existing policy"
  q -c "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$revision','$payload'::jsonb,repeat(md5('$label'),2));" >/dev/null
}
reward_quote() {
  # The receipt comes from the real RPC. No current-policy revision is injected
  # into a quote. The hash is a format fixture, not a TS hash-validation claim.
  q -c "$service WITH r AS (SELECT commerce_free_reward_quote_v1('$1','$lines','MYR') j)
  SELECT jsonb_build_object(
    'quote_version','2026-09-06.1','quote_hash',repeat('a',64),'currency','MYR',
    'lines','$normal_lines'::jsonb,
    'order_discounts',jsonb_build_array(jsonb_build_object('rule_id','welcome:free-claim:'||(j->>'grant_id'),'source','welcome','amount_cents',(j->>'amount_cents')::int)),
    'product_discounts','[]'::jsonb,'shipping_discounts','[]'::jsonb,
    'base_subtotal_cents',1000,'eligible_order_subtotal_cents',1000,'shipping_cents',0,
    'shipping_discount_cents',0,'tax_cents',0,'grand_total_cents',1000-(j->>'amount_cents')::int,
    'payable_shipping_cents',0,'merchandise_total_cents',1000-(j->>'amount_cents')::int,
    'membership_snapshot',jsonb_build_object('tier','free','welcome_eligible',false),
    'free_reward',jsonb_build_object('grant_id',j->'grant_id','policy_revision',j->'policy_revision',
      'effective_policy_revision',j->'effective_policy_revision','percent',j->'percent','code',j->'code'))
  FROM r WHERE j->>'status'='available' AND (j->>'amount_cents')::int>0;"
}
new_order() {
  local task_order=$1 task_user=$2 quote=$3
  q -c "INSERT INTO orders(id,user_id,payment_mode,total_cents,currency)
    VALUES('$task_order','$task_user','sandbox',('$quote'::jsonb->>'grand_total_cents')::int,'$quote'::jsonb->>'currency');
    INSERT INTO order_items(order_id,variant_id,quantity,unit_price_cents,line_key,customer_input_snapshot)
    SELECT '$task_order',(x->>'variant_id')::uuid,(x->>'quantity')::int,(x->>'unit_price_cents')::int,
      coalesce(x->>'line_key',''),x->'customization' FROM jsonb_array_elements('$quote'::jsonb->'lines') x;" >/dev/null
}
finalize() { q -c "$service SELECT finalize_commerce_quote('$1','$2'::jsonb);"; }

# Separate sessions use FIFO barriers, bounded statement/lock timeouts, and
# actual pg_stat_activity/pg_blocking_pids evidence. No timing-only contention.
session_open() {
  local name=$1 task_fd
  mkfifo "$tmp/$name.in"
  (
    trap - EXIT
    for task_fd in "${session_fds[@]}"; do exec {task_fd}>&-; done
    # A session can be idle at a FIFO barrier, where statement_timeout does not
    # apply. Bound its entire lifetime as well as each database statement.
    exec timeout --signal=TERM --kill-after=2s 25s psql -X -q -v ON_ERROR_STOP=1 -At -d "$db"
  ) <"$tmp/$name.in" >"$tmp/$name.log" 2>&1 &
  session_pids[$name]=$!
  exec {task_fd}>"$tmp/$name.in"
  session_fds[$name]=$task_fd
  printf "SET application_name='free_reward_qa_%s';\n" "$name" >&"$task_fd"
}
session_send() {
  local name=$1 sql=$2 task_fd
  task_fd=${session_fds[$name]}
  printf '%s\n' "$sql" >&"$task_fd"
}
wait_marker() {
  local name=$1 marker=$2 deadline=$((SECONDS+8))
  while ! matches "^$marker$" "$tmp/$name.log"; do
    kill -0 "${session_pids[$name]}" 2>/dev/null || fail "$name exited before $marker"
    (( SECONDS < deadline )) || fail "$name did not reach $marker within eight seconds"
    sleep 0.05
  done
}
wait_advisory_lock() {
  local waiter=$1 holder=$2 deadline=$((SECONDS+7)) observed
  while :; do
    observed="$(q -c "SELECT EXISTS(SELECT 1 FROM pg_stat_activity w JOIN pg_stat_activity h ON h.datname=w.datname
      WHERE w.datname=current_database() AND w.application_name='free_reward_qa_$waiter'
      AND h.application_name='free_reward_qa_$holder' AND w.wait_event_type='Lock' AND w.wait_event='advisory'
      AND h.pid=ANY(pg_blocking_pids(w.pid)) AND h.state='idle in transaction');")"
    [[ "$observed" == t ]] && break
    kill -0 "${session_pids[$waiter]}" 2>/dev/null || fail "$waiter exited before observed advisory wait"
    (( SECONDS < deadline )) || fail "missing observed advisory wait: $waiter blocked by $holder"
    sleep 0.05
  done
}
session_finish() {
  local name=$1 task_fd rc=0
  task_fd=${session_fds[$name]}
  exec {task_fd}>&-
  unset 'session_fds[$name]'
  wait "${session_pids[$name]}" || rc=$?
  unset 'session_pids[$name]'
  (( rc == 0 )) || fail "$name exited $rc"
}
session_refusal() {
  local name=$1 pattern=$2 task_fd rc=0
  task_fd=${session_fds[$name]}
  exec {task_fd}>&-
  unset 'session_fds[$name]'
  wait "${session_pids[$name]}" || rc=$?
  unset 'session_pids[$name]'
  # A scripted psql SQL refusal is exit 3. A connection failure or timeout must
  # not pass merely because its log happens to contain an earlier error string.
  (( rc == 3 )) || fail "$name expected psql refusal exit 3; observed $rc"
  matches "$pattern" "$tmp/$name.log" || fail "$name did not refuse with $pattern"
}

u=00000000-0000-4000-8000-000000000001
admin=00000000-0000-4000-8000-000000000002
p=00000000-0000-4000-8000-000000000003
v=00000000-0000-4000-8000-000000000004
src=00000000-0000-4000-8000-000000000005
sv=00000000-0000-4000-8000-000000000006
p2=00000000-0000-4000-8000-000000000007
v2=00000000-0000-4000-8000-000000000008
usd_product=00000000-0000-4000-8000-000000000009
usd_variant=00000000-0000-4000-8000-000000000010
historic=00000000-0000-4000-8000-000000000011
expired=00000000-0000-4000-8000-000000000012
malformed=00000000-0000-4000-8000-000000000013
disabled_user=00000000-0000-4000-8000-000000000014
fresh=00000000-0000-4000-8000-000000000015
expensive=00000000-0000-4000-8000-000000000016
race_user=00000000-0000-4000-8000-000000000017
policy_user=00000000-0000-4000-8000-000000000018
legacy_user=00000000-0000-4000-8000-000000000019
a=00000000-0000-4000-8000-000000000101
b=00000000-0000-4000-8000-000000000102
c=00000000-0000-4000-8000-000000000103
historic_order=00000000-0000-4000-8000-000000000104
expired_order=00000000-0000-4000-8000-000000000105
race_a=00000000-0000-4000-8000-000000000106
race_b=00000000-0000-4000-8000-000000000107
policy_order=00000000-0000-4000-8000-000000000108
legacy_a=00000000-0000-4000-8000-000000000109
legacy_b=00000000-0000-4000-8000-000000000110
service="SET ROLE service_role; SET request.jwt.claim.role='service_role';"
account="SET ROLE authenticated; SET request.jwt.claim.role='authenticated'; SET request.jwt.claim.sub='$u';"

q -c "INSERT INTO auth.users VALUES('$u'),('$admin'),('$historic'),('$expired'),('$malformed'),('$disabled_user'),('$fresh'),('$expensive'),('$race_user'),('$policy_user'),('$legacy_user');
  INSERT INTO user_roles VALUES('$admin','admin');
  INSERT INTO products(id,billing_model,product_kind,price_cents,currency)
    VALUES('$p','one_time','physical',1000,'MYR'),('$p2','one_time','physical',1000,'MYR'),
      ('$usd_product','one_time','physical',1000,'USD'),('$src','free','digital_download',0,'MYR');
  INSERT INTO product_variants(id,product_id,stock,price_cents)
    VALUES('$v','$p',100,1000),('$v2','$p2',100,1000),('$usd_variant','$usd_product',100,1000),('$sv','$src',0,0);" >/dev/null

policy="$(q -c "SELECT jsonb_build_object('enabled',true,'percent',10,'expiry_days',30,'currency','MYR','min_margin_bps',1000,
  'targets',jsonb_build_array(jsonb_build_object('variant_id','$v','unit_cost_cents',500)),'cost_evidence','fixture approved cost only');")"
lines="$(q -c "SELECT jsonb_build_array(jsonb_build_object('variant_id','$v','product_id','$p','quantity',1,'unit_price_cents',1000,'currency','MYR'));")"
normal_lines="$(q -c "SELECT jsonb_build_array(('$lines'::jsonb->0)||jsonb_build_object('inventory_policy','stock','product_kind','physical','preorder',false,'base_line_cents',1000,'product_discount_cents',0,'eligible_line_cents',1000));")"
lines2="$(q -c "SELECT jsonb_set(jsonb_set('$lines'::jsonb,'{0,variant_id}',to_jsonb('$v2'::text)),'{0,product_id}',to_jsonb('$p2'::text));")"
usd_lines="$(q -c "SELECT jsonb_set(jsonb_set(jsonb_set('$lines'::jsonb,'{0,variant_id}',to_jsonb('$usd_variant'::text)),'{0,product_id}',to_jsonb('$usd_product'::text)),'{0,currency}',to_jsonb('USD'::text));")"

config="SELECT configure_commerce_free_reward_v1('$admin','$src',null,'$policy'::jsonb,repeat('a',64));"
receipt="$(q -c "$service $config")"
assert_eq "$(q -c "SELECT ('$receipt'::jsonb->>'replayed')::boolean;")" f "initial config receipt"
before="$(db_state)"
replay="$(q -c "$service $config")"
assert_eq "$(q -c "SELECT '$receipt'::jsonb-'replayed'='$replay'::jsonb-'replayed' AND ('$replay'::jsonb->>'replayed')::boolean;")" t "exact config replay receipt"
assert_eq "$(db_state)" "$before" "config replay mutated rows"
pass 'exact policy CAS receipt and idempotent retry'
expect_error FREE_REWARD_FORBIDDEN "$service SELECT configure_commerce_free_reward_v1('$u','$src',null,'$policy',repeat('b',64));"
expect_error FREE_REWARD_STALE_POLICY "$service SELECT configure_commerce_free_reward_v1('$admin','$src',null,'$policy',repeat('c',64));"
pass 'non-staff and stale-revision configuration refuse with zero row/audit mutation'

first_claim="$(claim_account "$u" free-reward-fixture)"
before="$(db_state)"
assert_eq "$(claim_account "$u" free-reward-fixture)" "$first_claim" "free claim retry receipt"
assert_eq "$(db_state)" "$before" "free claim retry changed fixture state"
assert_eq "$(q -c "SELECT count(*) FROM commerce_free_reward_grants WHERE user_id='$u';")" 1 "one account-bound grant"
issued_original="$(grant_row "$u")"
issued_revision="$(q -c "SELECT policy_revision FROM commerce_free_reward_grants WHERE user_id='$u';")"
old_preview="$(reward_quote "$u")"
[[ -n "$old_preview" ]] || fail 'initial quote unavailable'
pass 'real free claim issues one account-bound grant and exact retry is inert'

before_grants="$(q -c 'SELECT count(*) FROM commerce_free_reward_grants;')"
q -c "$service SELECT claim_free_product('$src','$sv','guest@example.invalid','{}','guest-fixture');" >/dev/null
assert_eq "$(q -c 'SELECT count(*) FROM commerce_free_reward_grants;')" "$before_grants" 'guest issued a grant'
expect_error 'permission denied' "$account SELECT commerce_free_reward_quote_v1('$admin',null,null);"
expect_error 'permission denied' "$service SELECT issue_commerce_free_reward_v1((SELECT id FROM free_claims WHERE user_id='$u'));"
expect_error FREE_REWARD_FORBIDDEN "SET ROLE service_role; SET request.jwt.claim.role='authenticated'; SELECT commerce_free_reward_quote_v1('$u',null,null);"
pass 'guest receives no grant; customer/private-issue and wrong-role paths refuse'

# Upgrade fixtures come from real claims. Their deliberately aged or malformed
# terms are staged only before the new immutable trigger exists.
claim_account "$historic" historic-fixture >/dev/null
claim_account "$expired" expired-fixture >/dev/null
claim_account "$malformed" malformed-history-fixture >/dev/null
expired_preview="$(reward_quote "$expired")"
q -c "UPDATE commerce_free_reward_grants SET issued_at=now()-interval '31 days',expires_at=now()-interval '1 day' WHERE user_id='$expired';
  UPDATE commerce_free_reward_grants SET issued_targets=jsonb_build_array(jsonb_build_object('variant_id','$v')) WHERE user_id='$malformed';" >/dev/null
newpolicy="$(q -c "SELECT jsonb_set(jsonb_set('$policy'::jsonb,'{percent}','5'),'{expiry_days}','21');")"
set_policy "$newpolicy" before-upgrade-policy-edit
stale_preview="$(reward_quote "$u")"
historic_quote="$(reward_quote "$historic")"
assert_eq "$(q -c "SELECT '$historic_quote'::jsonb->'free_reward'->>'effective_policy_revision' IS DISTINCT FROM '$historic_quote'::jsonb->'free_reward'->>'policy_revision';")" t "baseline history must bind a later live policy revision"
new_order "$historic_order" "$historic" "$historic_quote"
finalize "$historic_order" "$historic_quote" >/dev/null
before_upgrade="$(db_state)"
q -f supabase/migrations/20261127100600_omnicommerce_free_reward_issued_terms.sql >/dev/null
assert_eq "$(db_state)" "$before_upgrade" 'issued-terms migration rewrote existing data'
assert_original_terms
pass 'forward upgrade preserves every existing grant/order row and restores issued revision binding'

before="$(db_state)"
assert_eq "$(finalize "$historic_order" "$historic_quote")" "$historic_quote" 'historical committed quote replay changed payload'
assert_eq "$(db_state)" "$before" 'historical replay changed reservation, ledger or other rows'
changed_historic="$(q -c "SELECT jsonb_set('$historic_quote'::jsonb,'{free_reward,effective_policy_revision}',to_jsonb('$issued_revision'::text));")"
expect_error COMMERCE_QUOTE_IMMUTABLE "$service SELECT finalize_commerce_quote('$historic_order','$changed_historic');"
pass 'pre-upgrade committed quote replays exactly; a rewritten replay refuses'

new_order "$a" "$u" "$old_preview"
expect_error COMMERCE_FREE_REWARD_UNAVAILABLE "$service SELECT finalize_commerce_quote('$a','$stale_preview');"
assert_eq "$(reward_quote "$u")" "$old_preview" 'refresh did not restore original issued-bound quote'
pass 'unfinalized later-policy preview refuses; issued-bound old preview remains valid'

assert_quote "$expired" expired 0 NULL NULL
new_order "$expired_order" "$expired" "$expired_preview"
expect_error COMMERCE_FREE_REWARD_UNAVAILABLE "$service SELECT finalize_commerce_quote('$expired_order','$expired_preview');"
assert_quote "$malformed" source_unavailable 0 "'$lines'::jsonb" "'MYR'"
pass 'historical expiry is server-clock enforced and unknown historical cost fails closed'

assert_quote "$u" available 100 "'$lines'::jsonb" "'MYR'"
assert_quote "$u" ineligible_cart 0 "'$lines'::jsonb" "'USD'"
assert_quote "$admin" none 0 "'$lines'::jsonb" "'MYR'"
assert_quote "$u" ineligible_cart 0 "'{}'::jsonb" "'MYR'"
assert_quote "$u" ineligible_cart 0 "'null'::jsonb" "'MYR'"
pass 'account/currency and malformed-cart checks keep bounded, exact responses'

low="$(q -c "SELECT jsonb_set('$lines'::jsonb,'{0,unit_price_cents}','500');")"
assert_quote "$u" ineligible_cart 0 "'$low'::jsonb" "'MYR'"
q -c "UPDATE product_variants SET price_cents=500 WHERE id='$v';" >/dev/null
assert_quote "$u" ineligible_cart 0 "'$low'::jsonb" "'MYR'"
assert_quote "$u" available 0 NULL NULL
q -c "UPDATE product_variants SET price_cents=1000 WHERE id='$v'; UPDATE products SET draft_of='$src' WHERE id='$p';" >/dev/null
assert_quote "$u" ineligible_cart 0 "'$lines'::jsonb" "'MYR'"
q -c "UPDATE products SET draft_of=NULL,archived_at=now() WHERE id='$p';" >/dev/null
assert_quote "$u" ineligible_cart 0 "'$lines'::jsonb" "'MYR'"
q -c "UPDATE products SET archived_at=NULL WHERE id='$p';" >/dev/null
assert_original_terms
pass 'live price, issued retained-margin floor, draft and archive gates still apply'

# Every accepted edit below is a real configuration RPC. Full grant equality
# covers percent, absolute expiry, scope, cost, margin, identity and provenance.
longer="$(q -c "SELECT jsonb_set('$newpolicy'::jsonb,'{expiry_days}','90');")"
set_policy "$longer" expiry-change
assert_original_terms
assert_eq "$(q -c "SELECT percent=10 AND expires_at-issued_at=interval '30 days' FROM commerce_free_reward_grants WHERE user_id='$u';")" t 'issued percent or duration changed'
pass 'future percent/expiry edits preserve exact issued percent and absolute timestamps'

highercost="$(q -c "SELECT jsonb_set('$newpolicy'::jsonb,'{targets,0,unit_cost_cents}','950');")"
set_policy "$highercost" higher-cost
assert_original_terms
higherfloor="$(q -c "SELECT jsonb_set('$newpolicy'::jsonb,'{min_margin_bps}','9900');")"
set_policy "$higherfloor" higher-margin-floor
assert_original_terms
pass 'later approved cost and margin-floor changes cannot alter issued cost scope'

added="$(q -c "SELECT jsonb_set('$newpolicy'::jsonb,'{targets}',('$newpolicy'::jsonb->'targets')||jsonb_build_array(jsonb_build_object('variant_id','$v2','unit_cost_cents',500)));")"
set_policy "$added" target-added
assert_original_terms
assert_quote "$u" ineligible_cart 0 "'$lines2'::jsonb" "'MYR'"
removed="$(q -c "SELECT jsonb_set('$newpolicy'::jsonb,'{targets}',jsonb_build_array(jsonb_build_object('variant_id','$v2','unit_cost_cents',500)));")"
set_policy "$removed" target-removed
assert_original_terms
assert_quote "$u" ineligible_cart 0 "'$lines2'::jsonb" "'MYR'"
pass 'target additions do not expand old grants; target removal does not narrow them'

usd_policy="$(q -c "SELECT jsonb_set(jsonb_set('$newpolicy'::jsonb,'{currency}',to_jsonb('USD'::text)),'{targets}',jsonb_build_array(jsonb_build_object('variant_id','$usd_variant','unit_cost_cents',500)));")"
set_policy "$usd_policy" currency-change
assert_original_terms
assert_quote "$u" ineligible_cart 0 "'$usd_lines'::jsonb" "'USD'"
pass 'valid policy currency change leaves the issued grant currency unchanged'

disabled="$(q -c "SELECT jsonb_set('$newpolicy'::jsonb,'{enabled}','false');")"
set_policy "$disabled" disable-future-issuance
assert_original_terms
disabled_claim="$(claim_account "$disabled_user" disabled-claim)"
assert_eq "$(q -c "SELECT count(*) FROM commerce_free_reward_grants WHERE user_id='$disabled_user';")" 0 'disabled policy issued a new grant'
set_policy "$newpolicy" reenable-future-issuance
before="$(db_state)"
assert_eq "$(claim_account "$disabled_user" disabled-claim)" "$disabled_claim" 'disabled-period claim retry receipt'
assert_eq "$(db_state)" "$before" 'reenabling retroactively issued a grant on exact claim retry'
assert_original_terms
pass 'disable stops future grants while preserving old ones; reenabling does not retroactively reissue'

bad_cost="$(q -c "SELECT '$newpolicy'::jsonb #- '{targets,0,unit_cost_cents}';")"
revision="$(q -c "SELECT revision FROM commerce_free_reward_policies WHERE source_product_id='$src';")"
expect_error FREE_REWARD_INVALID_TARGET "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$revision','$bad_cost',repeat('d',64));"
bad_cost="$(q -c "SELECT jsonb_set('$newpolicy'::jsonb,'{targets,0,unit_cost_cents}','null');")"
expect_error FREE_REWARD_INVALID_TARGET "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$revision','$bad_cost',repeat('e',64));"
assert_original_terms
pass 'missing/null costs block only the attempted policy update with zero audit or grant mutation'

claim_account "$fresh" new-five-percent >/dev/null
issued_fresh="$(grant_row "$fresh")"
assert_quote "$fresh" available 50 "'$lines'::jsonb" "'MYR'"
assert_eq "$(q -c "SELECT percent=5 AND expires_at-issued_at=interval '21 days' AND policy_revision='$revision' FROM commerce_free_reward_grants WHERE user_id='$fresh';")" t 'new claim did not copy the approved future terms'
set_policy "$highercost" future-cost-950
assert_eq "$(grant_row "$fresh")" "$issued_fresh" 'newer grant changed after another policy edit'
assert_quote "$fresh" available 50 "'$lines'::jsonb" "'MYR'"
claim_account "$expensive" costly-policy-claim >/dev/null
assert_quote "$expensive" ineligible_cart 0 "'$lines'::jsonb" "'MYR'"
assert_eq "$(q -c "SELECT issued_targets->0->>'unit_cost_cents'='950' FROM commerce_free_reward_grants WHERE user_id='$expensive';")" t 'future grant did not copy new cost'
assert_original_terms
pass 'new grants copy revised 5 percent/21-day/cost terms; earlier grants retain approved cost'

# Exercise the trigger as the fixture owner, not via an already-denied ACL.
for field in id user_id source_claim_id source_product_id policy_revision issued_targets issued_min_margin_bps percent currency issued_at expires_at; do
  case "$field" in
    id|user_id|source_claim_id|source_product_id|policy_revision) replacement="'ffffffff-ffff-4fff-8fff-ffffffffffff'::uuid" ;;
    issued_targets) replacement="'[]'::jsonb" ;;
    issued_min_margin_bps) replacement=9000 ;;
    percent) replacement=5 ;;
    currency) replacement="'USD'" ;;
    issued_at) replacement="issued_at-interval '1 day'" ;;
    expires_at) replacement="expires_at+interval '1 day'" ;;
  esac
  expect_error FREE_REWARD_ISSUED_TERMS_IMMUTABLE "UPDATE commerce_free_reward_grants SET $field=$replacement WHERE user_id='$u';"
  matches '42501' "$tmp/denied.log" || fail "wrong SQLSTATE for immutable $field"
done
expect_error 'permission denied' "$service UPDATE commerce_free_reward_grants SET percent=5 WHERE user_id='$u';"
before="$(db_state)"
q -c "UPDATE commerce_free_reward_grants SET percent=percent WHERE user_id='$u';" >/dev/null
assert_eq "$(db_state)" "$before" 'same-value owner update changed grant'
pass 'all eleven identity/term fields reject owner rewrites; ACL and harmless no-op remain correct'

new_order "$b" "$u" "$old_preview"
legacy="$(q -c "SELECT jsonb_set('$old_preview'::jsonb-'free_reward','{order_discounts,0,rule_id}',to_jsonb('welcome:first-purchase'::text));")"
expect_error COMMERCE_FREE_REWARD_UNAVAILABLE "$service SELECT finalize_commerce_quote('$a','$legacy');"
for wrong in grant_id policy_revision effective_policy_revision code percent; do
  bad="$(q -c "SELECT jsonb_set('$old_preview'::jsonb,'{free_reward,$wrong}',to_jsonb('wrong'::text));")"
  expect_error COMMERCE_FREE_REWARD_UNAVAILABLE "$service SELECT finalize_commerce_quote('$a','$bad');"
done
pass 'legacy welcome and each forged reward binding refuse without stock, ledger or audit mutation'

prior_reserved="$(reserved)"
assert_eq "$(finalize "$a" "$old_preview")" "$old_preview" 'old preview changed during finalization'
assert_eq "$(reserved)" "$((prior_reserved+1))" 'old-preview reservation delta'
assert_eq "$(q -c "SELECT count(*)=1 AND min(order_id::text)='$a' FROM commerce_welcome_claims WHERE user_id='$u';")" t 'first reward reservation ledger'
assert_eq "$(q -c "SELECT commerce_quote='$old_preview'::jsonb AND signup_discount_pct=10 FROM orders WHERE id='$a';")" t 'old quote or issued percent not stored'
before="$(db_state)"
assert_eq "$(finalize "$a" "$old_preview")" "$old_preview" 'exact normal-finalizer replay receipt'
assert_eq "$(db_state)" "$before" 'normal-finalizer replay reserved twice'
expect_error COMMERCE_FREE_REWARD_UNAVAILABLE "$service SELECT finalize_commerce_quote('$b','$old_preview');"
assert_eq "$(grant_row "$u")" "$issued_original" 'redemption rewrote terms'
pass 'original issued-bound preview finalizes after all edits; exact retry reserves once and second order refuses'

q -c "UPDATE orders SET status='cancelled' WHERE id='$a';" >/dev/null
assert_eq "$(reserved)" "$prior_reserved" 'cancel did not release exactly one reservation'
assert_eq "$(q -c "SELECT count(*) FROM commerce_welcome_claims WHERE user_id='$u';")" 0 'cancel retained welcome reservation'
assert_quote "$u" available 100 "'$lines'::jsonb" "'MYR'"
finalize "$b" "$old_preview" >/dev/null
assert_eq "$(reserved)" "$((prior_reserved+1))" 'replacement order did not reserve once'
prior_stock="$(stock)"
q -c "UPDATE orders SET status='paid' WHERE id='$b';" >/dev/null
assert_eq "$(stock)" "$((prior_stock-1))" 'paid order did not decrement stock once'
assert_eq "$(reserved)" "$prior_reserved" 'paid order did not release reserved stock once'
assert_eq "$(q -c "SELECT count(*)=1 AND min(order_id::text)='$b' FROM commerce_welcome_claims WHERE user_id='$u';")" t 'payment lost shared welcome consumption'
assert_quote "$u" redeemed 0 NULL NULL
before="$(db_state)"
q -c "UPDATE orders SET status='paid' WHERE id='$b';" >/dev/null
assert_eq "$(db_state)" "$before" 'same paid status consumed stock again'
pass 'cancel/retry releases then reserves correctly; payment consumes exactly once'

# Status fixtures prove reward/ledger semantics, not provider refund execution.
prior_stock="$(stock)"
prior_reserved="$(reserved)"
for refund_status in refund_requested refunded; do
  q -c "UPDATE orders SET status='$refund_status' WHERE id='$b';" >/dev/null
  assert_quote "$u" redeemed 0 NULL NULL
  assert_eq "$(q -c "SELECT count(*) FROM commerce_welcome_claims WHERE user_id='$u';")" 1 'refund status restored welcome benefit'
  assert_eq "$(stock)" "$prior_stock" 'refund status fixture unexpectedly changed stock'
  assert_eq "$(reserved)" "$prior_reserved" 'refund status fixture unexpectedly changed reservations'
done
before="$(db_state)"
assert_eq "$(finalize "$b" "$old_preview")" "$old_preview" 'refunded order exact replay changed its stored quote'
assert_eq "$(db_state)" "$before" 'refunded order exact replay changed stock or consumption'
new_order "$c" "$u" "$old_preview"
expect_error COMMERCE_FREE_REWARD_UNAVAILABLE "$service SELECT finalize_commerce_quote('$c','$old_preview');"
expect_error PAID_ORDER_REQUIRES_REFUND_FLOW "UPDATE orders SET status='cancelled' WHERE id='$b';"
assert_eq "$(grant_row "$u")" "$issued_original" 'payment/refund changed issued terms'
pass 'refund-requested/refunded retain consumption and refuse reuse or paid-order cancellation'

# Race 1: different orders for one issued grant must meet on the USER advisory
# lock, not the order row. Observe the wait before allowing the winner to commit.
set_policy "$newpolicy" restore-before-concurrency
claim_account "$race_user" race-grant >/dev/null
race_terms="$(grant_row "$race_user")"
race_quote="$(reward_quote "$race_user")"
new_order "$race_a" "$race_user" "$race_quote"
new_order "$race_b" "$race_user" "$race_quote"
loser_before="$(order_row "$race_b")"
prior_reserved="$(reserved)"
prior_stock="$(stock)"
prior_audits="$(audit_count)"
before="$(db_state)"
session_open reward_winner
session_send reward_winner "BEGIN; $service SELECT finalize_commerce_quote('$race_a','$race_quote'); SELECT 'REWARD_HELD';"
wait_marker reward_winner REWARD_HELD
session_open reward_loser
session_send reward_loser "$service SELECT finalize_commerce_quote('$race_b','$race_quote');"
wait_advisory_lock reward_loser reward_winner
assert_eq "$(db_state)" "$before" 'uncommitted reward winner became externally visible'
session_send reward_winner "COMMIT; SELECT 'REWARD_COMMITTED';"
wait_marker reward_winner REWARD_COMMITTED
session_refusal reward_loser COMMERCE_FREE_REWARD_UNAVAILABLE
session_finish reward_winner
assert_eq "$(q -c "SELECT count(*)=1 AND min(order_id::text)='$race_a' FROM commerce_welcome_claims WHERE user_id='$race_user';")" t 'race did not yield exactly one winning ledger'
assert_eq "$(q -c "SELECT commerce_quote='$race_quote'::jsonb FROM orders WHERE id='$race_a';")" t 'winner quote not persisted exactly'
assert_eq "$(order_row "$race_b")" "$loser_before" 'losing order changed'
assert_eq "$(reserved)" "$((prior_reserved+1))" 'concurrent grant reserved more than once'
assert_eq "$(stock)" "$prior_stock" 'reservation race changed physical stock'
assert_eq "$(audit_count)" "$prior_audits" 'checkout race unexpectedly wrote policy audit'
assert_eq "$(grant_row "$race_user")" "$race_terms" 'checkout race rewrote grant terms'
before="$(db_state)"
finalize "$race_a" "$race_quote" >/dev/null
assert_eq "$(db_state)" "$before" 'winning exact retry changed state'
pass 'observed same-user advisory contention yields one reward reservation and an inert retry'

# Race 2: a real uncommitted policy write must not block redemption of an
# already-issued grant. Releasing the policy writer first would miss this bug.
claim_account "$policy_user" policy-lock-grant >/dev/null
policy_terms="$(grant_row "$policy_user")"
policy_quote="$(reward_quote "$policy_user")"
new_order "$policy_order" "$policy_user" "$policy_quote"
revision="$(q -c "SELECT revision FROM commerce_free_reward_policies WHERE source_product_id='$src';")"
prior_reserved="$(reserved)"
prior_stock="$(stock)"
prior_audits="$(audit_count)"
session_open policy_writer
session_send policy_writer "BEGIN; $service SELECT configure_commerce_free_reward_v1('$admin','$src','$revision','$disabled',repeat(md5('held-policy-writer'),2)); SELECT 'POLICY_HELD';"
wait_marker policy_writer POLICY_HELD
session_open policy_redeemer
session_send policy_redeemer "SET lock_timeout='1s'; SET statement_timeout='4s'; $service SELECT finalize_commerce_quote('$policy_order','$policy_quote'); SELECT 'REDEEMED_WHILE_POLICY_HELD';"
wait_marker policy_redeemer REDEEMED_WHILE_POLICY_HELD
assert_eq "$(q -c "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND application_name='free_reward_qa_policy_writer' AND state='idle in transaction');")" t 'policy writer was released before redemption completed'
assert_eq "$(q -c "SELECT revision='$revision' AND enabled FROM commerce_free_reward_policies WHERE source_product_id='$src';")" t 'policy write committed before independent redemption'
assert_eq "$(q -c "SELECT commerce_quote='$policy_quote'::jsonb FROM orders WHERE id='$policy_order';")" t 'redemption did not commit while policy writer remained open'
session_finish policy_redeemer
session_send policy_writer "COMMIT; SELECT 'POLICY_COMMITTED';"
wait_marker policy_writer POLICY_COMMITTED
session_finish policy_writer
assert_eq "$(q -c "SELECT NOT enabled AND revision<>'$revision' FROM commerce_free_reward_policies WHERE source_product_id='$src';")" t 'held policy edit did not commit'
assert_eq "$(reserved)" "$((prior_reserved+1))" 'independent redemption reservation delta'
assert_eq "$(stock)" "$prior_stock" 'independent redemption changed physical stock'
assert_eq "$(audit_count)" "$((prior_audits+1))" 'policy edit did not write exactly one audit'
assert_eq "$(grant_row "$policy_user")" "$policy_terms" 'uncommitted policy edit rewrote issued terms'
assert_quote "$policy_user" reserved 0 NULL NULL
pass 'issued redemption completes while merchant policy row/source locks remain held'

# Race 3 preserves the shared welcome ledger across the real normal and
# personalized finalizers. This is a legacy no-grant user: customized reward
# eligibility is intentionally not introduced by the issued-terms repair.
personal="$(q -c "SELECT jsonb_set(jsonb_set(jsonb_set('$legacy'::jsonb,'{quote_version}',to_jsonb('2026-09-27.2'::text)),'{lines,0,line_key}',to_jsonb(repeat('b',64))),'{lines,0,customization}',jsonb_build_object('schema_version',1,'restock_policy','blank_only_v1'));")"
new_order "$legacy_a" "$legacy_user" "$legacy"
new_order "$legacy_b" "$legacy_user" "$personal"
loser_before="$(order_row "$legacy_b")"
prior_reserved="$(reserved)"
prior_stock="$(stock)"
prior_audits="$(audit_count)"
before="$(db_state)"
session_open normal_welcome
session_send normal_welcome "BEGIN; $service SELECT finalize_commerce_quote('$legacy_a','$legacy'); SELECT 'WELCOME_HELD';"
wait_marker normal_welcome WELCOME_HELD
session_open personal_welcome
session_send personal_welcome "$service SELECT finalize_personalized_commerce_quote('$legacy_b','$personal');"
wait_advisory_lock personal_welcome normal_welcome
assert_eq "$(db_state)" "$before" 'uncommitted welcome reservation became externally visible'
session_send normal_welcome "COMMIT; SELECT 'WELCOME_COMMITTED';"
wait_marker normal_welcome WELCOME_COMMITTED
session_refusal personal_welcome COMMERCE_WELCOME_ALREADY_USED
session_finish normal_welcome
assert_eq "$(q -c "SELECT count(*)=1 AND min(order_id::text)='$legacy_a' FROM commerce_welcome_claims WHERE user_id='$legacy_user';")" t 'cross-finalizer race issued two welcome benefits'
assert_eq "$(order_row "$legacy_b")" "$loser_before" 'personalized loser changed rows'
assert_eq "$(reserved)" "$((prior_reserved+1))" 'cross-finalizer race stock reservation delta'
assert_eq "$(stock)" "$prior_stock" 'welcome race changed physical stock'
assert_eq "$(audit_count)" "$prior_audits" 'welcome race changed policy audit'
q -c "UPDATE orders SET status='cancelled' WHERE id='$legacy_a';" >/dev/null
assert_eq "$(reserved)" "$prior_reserved" 'legacy cancellation did not release one unit'
assert_eq "$(q -c "$service SELECT finalize_personalized_commerce_quote('$legacy_b','$personal');")" "$personal" 'personalized retry returned another quote'
assert_eq "$(q -c "SELECT count(*)=1 AND min(order_id::text)='$legacy_b' FROM commerce_welcome_claims WHERE user_id='$legacy_user';")" t 'personalized retry did not acquire released ledger'
assert_eq "$(reserved)" "$((prior_reserved+1))" 'personalized retry did not reserve once'
before="$(db_state)"
q -c "$service SELECT finalize_personalized_commerce_quote('$legacy_b','$personal');" >/dev/null
assert_eq "$(db_state)" "$before" 'personalized exact retry changed rows'
assert_eq "$(q -c "SELECT count(*) FROM commerce_free_reward_grants WHERE user_id='$legacy_user';")" 0 'legacy checkout fabricated reward grant'
pass 'observed normal/personalized advisory contention retains one shared welcome benefit and cancel/retry behavior'

assert_eq "$(grant_row "$u")" "$issued_original" 'original grant changed during the suite'
assert_eq "$(grant_row "$fresh")" "$issued_fresh" 'later grant changed during the suite'
source scripts/test-omnicommerce-free-reward-scope-native.additions.sh
echo "PASS: $checks native free-reward groups completed in disposable database $db"
