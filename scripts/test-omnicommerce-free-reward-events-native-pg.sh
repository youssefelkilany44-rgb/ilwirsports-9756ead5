#!/usr/bin/env bash
# Proposed integration target: scripts/test-omnicommerce-free-reward-events-native-pg.sh
# Disposable native PostgreSQL only. No production database or external services.
# Actual claim/issuance, canonical producer/append and consumer functions run
# together. XP/membership helpers and the small digital-entitlement helper are
# scoped fixtures, not delivery acceptance. No provider or customer messaging.
# Runtime is intentionally NOT exercised while this remains a scratch proposal.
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
  supabase/migrations/20261124223200_omnicommerce_canonical_event_producer.sql \
  supabase/migrations/20261124223300_omnicommerce_canonical_event_consumer.sql \
  supabase/migrations/20261124183050_omnicommerce_workflows.sql \
  supabase/migrations/20261127100800_omnicommerce_free_reward_canonical_events.sql
do
  [[ -f "$required" ]] || { echo "Missing integration dependency: $required" >&2; exit 1; }
done

db="omni_reward_events_qa_${BASHPID}_$(date +%s)"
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
  if [[ "$created" == true && "$db" == omni_reward_events_qa_* ]]; then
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
ALTER TABLE free_claims ADD COLUMN idempotency_key text NOT NULL UNIQUE, ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE product_entitlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL REFERENCES orders(id),product_id uuid NOT NULL REFERENCES products(id),status text NOT NULL DEFAULT 'active',UNIQUE(order_id,product_id));
-- Scope fixtures only: unrelated XP/membership/digital side effects are not acceptance claims.
CREATE FUNCTION get_active_membership_tier(uuid) RETURNS text LANGUAGE sql AS $$ SELECT 'free'::text $$;
CREATE FUNCTION activate_xp_boosts_for_order(uuid) RETURNS void LANGUAGE plpgsql AS $$ BEGIN NULL; END $$;
CREATE FUNCTION grant_product_entitlements_for_order(uuid) RETURNS void LANGUAGE sql AS $$ INSERT INTO product_entitlements(order_id,product_id) SELECT $1,p.id FROM order_items i JOIN product_variants v ON v.id=i.variant_id JOIN products p ON p.id=v.product_id WHERE i.order_id=$1 AND p.product_kind='digital_download' ON CONFLICT(order_id,product_id) DO NOTHING $$;
SQL
q -f supabase/migrations/20261127100500_omnicommerce_free_reward_core.sql >/dev/null

q -f supabase/migrations/20261127100600_omnicommerce_free_reward_issued_terms.sql >/dev/null

# Faithful columns/FKs needed by every existing canonical trigger. Only the
# digital entitlement side effect is a scoped helper above; the producer itself
# is loaded in full and is never replaced with a successful stub.
q <<'SQL'
ALTER TABLE products ADD COLUMN compare_at_price_cents int, ADD COLUMN early_access_until timestamptz,
 ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
 ADD COLUMN slug text NOT NULL DEFAULT ('fixture-'||gen_random_uuid()::text) UNIQUE;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_of_order_id uuid REFERENCES orders(id);
ALTER TABLE payments ADD COLUMN status text NOT NULL DEFAULT 'pending', ADD COLUMN amount_cents int NOT NULL DEFAULT 0;
-- The already integrated scope authority runs too. This is the same faithful
-- collection enum/table/FK fixture used by the separately passed scope suite.
DO $$ BEGIN
 CREATE TYPE public.store_entity_status AS ENUM ('draft','scheduled','published','archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE store_collections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),slug text NOT NULL UNIQUE,title text NOT NULL,
 subtitle text,hero_url text,sort integer NOT NULL DEFAULT 0,
 status public.store_entity_status NOT NULL DEFAULT 'draft',publish_at timestamptz,
 draft_of uuid REFERENCES store_collections(id) ON DELETE SET NULL,version_id uuid,created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE store_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ADD CONSTRAINT products_collection_fk FOREIGN KEY(collection_id) REFERENCES store_collections(id) ON DELETE SET NULL;
CREATE TABLE product_packages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid NOT NULL REFERENCES products(id),price_cents int NOT NULL);
CREATE TABLE product_images(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid NOT NULL REFERENCES products(id),url text NOT NULL DEFAULT 'fixture-only',sort_order int NOT NULL DEFAULT 0);
CREATE TABLE refund_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL REFERENCES orders(id),status text NOT NULL,amount_cents int NOT NULL,provider_ref text,settled_at timestamptz);
CREATE TABLE articles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid REFERENCES products(id));
CREATE TABLE article_agent_memory(topic_key text PRIMARY KEY,kind text NOT NULL,state text NOT NULL,source_ids jsonb NOT NULL,last_action text,last_reason text);
-- Match the source claim's client-read / RPC-write boundary. Never change a
-- pre-existing cluster role's attributes to simulate service-role RLS bypass.
ALTER TABLE free_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON free_claims FROM PUBLIC,anon,authenticated;
GRANT SELECT ON free_claims TO authenticated;
GRANT ALL ON free_claims TO service_role;
CREATE POLICY "free_claims owner read" ON free_claims FOR SELECT TO authenticated USING(user_id=auth.uid());
GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
GRANT SELECT ON store_audit_log TO service_role;
CREATE POLICY qa_service_audit_read ON store_audit_log FOR SELECT TO service_role USING(true);
-- An existing permissive legacy policy must not bypass canonical restrictive RLS.
GRANT SELECT,INSERT ON store_audit_log TO authenticated;
CREATE POLICY qa_legacy_audit ON store_audit_log FOR ALL TO authenticated USING(true) WITH CHECK(true);
SQL
q -f supabase/migrations/20261127100700_omnicommerce_free_reward_scope.sql >/dev/null
q -f supabase/migrations/20261124223200_omnicommerce_canonical_event_producer.sql >/dev/null
# Load the exact current workflow table/check definitions, not its scheduler or
# control implementation. Those remain Agent04's separate compatibility gate.
awk '/^CREATE OR REPLACE FUNCTION public.omni_workflow_control_impl/{exit} {print} END {print "COMMIT;"}' \
  supabase/migrations/20261124183050_omnicommerce_workflows.sql | q >/dev/null
q -f supabase/migrations/20261124223300_omnicommerce_canonical_event_consumer.sql >/dev/null

db_state() {
  q -c "SELECT jsonb_build_object(
    'orders',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM orders t),
    'items',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY order_id,variant_id),'[]') FROM order_items t),
    'variants',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM product_variants t),
    'products',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM products t),
    'collections',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM store_collections t),
    'claims',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM free_claims t),
    'grants',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY user_id),'[]') FROM commerce_free_reward_grants t),
    'policies',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY source_product_id),'[]') FROM commerce_free_reward_policies t),
    'welcome',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY user_id),'[]') FROM commerce_welcome_claims t),
    'audits',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM store_audit_log t),
    'entitlements',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM product_entitlements t),
    'order_entitlements',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY order_id),'[]') FROM order_entitlements t),
    'payments',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM payments t),
    'discount_codes',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM discount_codes t),
    'packages',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM product_packages t),
    'media',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM product_images t),
    'refunds',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM refund_requests t),
    'deliveries',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY event_id),'[]') FROM omni_growth_event_deliveries t),
    'workflows',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM omni_workflows t),
    'runs',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM omni_workflow_runs t),
    'article_memory',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY topic_key),'[]') FROM article_agent_memory t));"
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
  printf "SET application_name='reward_events_qa_%s';\n" "$name" >&"$task_fd"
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
      WHERE w.datname=current_database() AND w.application_name='reward_events_qa_$waiter'
      AND h.application_name='reward_events_qa_$holder' AND w.wait_event_type='Lock' AND w.wait_event='advisory'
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

service="SET ROLE service_role; SET request.jwt.claim.role='service_role';"
claim_sql() {
  printf "SET ROLE authenticated; SET request.jwt.claim.role='authenticated'; SET request.jwt.claim.sub='%s'; SELECT claim_free_product('%s','%s',null,'{}','%s');" "$1" "$2" "$3" "$4"
}
claim_account() { q -c "$(claim_sql "$@")"; }
grant_row() { q -c "SELECT to_jsonb(g) FROM commerce_free_reward_grants g WHERE user_id='$1';"; }
event_count() { q -c "SELECT count(*) FROM store_omni_events_v1 WHERE event_type='$1';"; }
set_policy() {
  local source=$1 enabled=$2 label=$3 revision
  revision="$(q -c "SELECT coalesce((SELECT quote_literal(revision) FROM commerce_free_reward_policies WHERE source_product_id='$source'),'NULL');")"
  q -c "$service SELECT configure_commerce_free_reward_v1('$admin','$source',$revision,
    jsonb_set('$policy'::jsonb,'{enabled}','$enabled'::jsonb),repeat(md5('$label'),2));" >/dev/null
}
assert_claim_events() {
  local key=$1 reward_count=$2
  assert_eq "$(q -c "SELECT count(*) FROM free_claims f JOIN store_omni_events_v1 e
    ON e.aggregate_kind='free_claim' AND e.aggregate_id=f.id AND e.event_type='free_claim.created'
    WHERE f.idempotency_key='$key' AND e.schema_version=1 AND e.aggregate_revision=1
      AND e.idempotency_key='omni:v1:free_claim:'||f.id::text||':1'
      AND e.transaction_identity IS NOT NULL AND e.occurred_at IS NOT NULL
      AND e.payload=jsonb_build_object('claim_id',f.id,'order_id',f.order_id,
        'product_id',f.product_id,'variant_id',f.variant_id,'claimed_at',f.created_at);")" 1 "one minimal claim event for $key"
  assert_eq "$(q -c "SELECT count(*) FROM free_claims f JOIN commerce_free_reward_grants g ON g.source_claim_id=f.id
    JOIN store_omni_events_v1 e ON e.aggregate_kind='reward_grant' AND e.aggregate_id=g.id AND e.event_type='reward.issued'
    JOIN store_omni_events_v1 ce ON ce.aggregate_kind='free_claim' AND ce.aggregate_id=f.id AND ce.event_type='free_claim.created'
    WHERE f.idempotency_key='$key' AND e.schema_version=1 AND e.aggregate_revision=1
      AND e.idempotency_key='omni:v1:reward_grant:'||g.id::text||':1'
      AND e.transaction_identity=ce.transaction_identity
      AND e.payload=jsonb_build_object('grant_id',g.id,'source_claim_id',g.source_claim_id,
        'source_order_id',f.order_id,'source_product_id',g.source_product_id,
        'policy_revision',g.policy_revision,'issued_at',g.issued_at,'expires_at',g.expires_at);")" \
    "$reward_count" "actual-insert reward event for $key"
}
authority_state() {
  q -c "SELECT jsonb_build_object(
    'functions',(SELECT jsonb_agg(jsonb_build_array(p.oid::regprocedure::text,pg_get_functiondef(p.oid),p.proacl) ORDER BY p.oid::regprocedure::text)
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
      AND p.proname NOT IN ('omni_free_claim_created_event_v1','omni_reward_issued_event_v1')),
    'tables',(SELECT jsonb_agg(jsonb_build_array(c.relname,c.relacl,c.relrowsecurity,c.relforcerowsecurity) ORDER BY c.relname)
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','v')),
    'policies',(SELECT jsonb_agg(to_jsonb(p) ORDER BY schemaname,tablename,policyname) FROM pg_policies p WHERE schemaname='public'),
    'triggers',(SELECT jsonb_agg(pg_get_triggerdef(t.oid) ORDER BY t.oid) FROM pg_trigger t
      WHERE NOT t.tgisinternal AND t.tgname NOT IN ('omni_free_claim_created_event_v1','omni_reward_issued_event_v1')),
    'view',pg_get_viewdef('store_omni_events_v1'::regclass,true));"
}
consume_all() {
  local round remaining
  for round in {1..12}; do
    q -c "$service WITH batch AS MATERIALIZED (SELECT omni_growth_claim_events(50) j)
      SELECT omni_growth_dispatch_event((job->>'event_id')::uuid,(job->>'lease_token')::uuid)
      FROM batch CROSS JOIN LATERAL jsonb_array_elements(batch.j->'claims') job;" >>"$tmp/consume.log"
    if [[ "$(q -c "SELECT count(*) FROM omni_growth_event_deliveries WHERE state IN ('retry_wait','dead_letter');")" != 0 ]]; then
      q -c "SELECT event_type,aggregate_kind,state,last_error FROM omni_growth_event_deliveries WHERE state IN ('retry_wait','dead_letter') ORDER BY event_type,aggregate_kind;" >&2
      fail 'consumer unexpectedly entered retry or dead-letter state'
    fi
    remaining="$(q -c "SELECT count(*) FROM store_omni_events_v1 e LEFT JOIN omni_growth_event_deliveries d ON d.event_id=e.event_id WHERE d.state IS NULL OR d.state NOT IN ('completed','stale');")"
    [[ "$remaining" == 0 ]] && return
  done
  fail 'consumer did not complete the bounded fixture set within twelve batches'
}

# Every identity belongs solely to this newly created database. No deployed IDs,
# keys, contacts or credentials are used. The guest address below is .invalid.
fixture_rows="$(q -c "SELECT label,gen_random_uuid() FROM unnest(ARRAY[
 'admin','historic','user1','disabled_user','nopolicy_user','prior_user','reserved_user',
 'rollback_user','audit_claim_user','audit_reward_user','same_key_user','same_user_user',
 'delete_user','lease_user','src','sv','src2','sv2','digital','dv','disabled','disabled_v',
 'nopolicy','nopolicy_v','paid','pv','prior_order','reserved_order']) label;")"
while IFS='|' read -r label fixture_id; do declare "$label=$fixture_id"; done <<<"$fixture_rows"
q -c "INSERT INTO auth.users VALUES('$admin'),('$historic'),('$user1'),('$disabled_user'),('$nopolicy_user'),
 ('$prior_user'),('$reserved_user'),('$rollback_user'),('$audit_claim_user'),('$audit_reward_user'),
 ('$same_key_user'),('$same_user_user'),('$delete_user'),('$lease_user');
 INSERT INTO user_roles VALUES('$admin','admin');
 INSERT INTO products(id,billing_model,product_kind,price_cents,free_claim_limit,preorder)
 VALUES('$paid','one_time','physical',1000,1,false),('$src','free','physical',0,8,false),
 ('$src2','free','physical',0,8,false),('$digital','free','digital_download',0,8,false),
 ('$disabled','free','physical',0,8,false),('$nopolicy','free','physical',0,8,true);
 INSERT INTO product_variants(id,product_id,stock,price_cents) VALUES('$pv','$paid',100,1000),
 ('$sv','$src',100,0),('$sv2','$src2',100,0),('$dv','$digital',0,0),
 ('$disabled_v','$disabled',100,0),('$nopolicy_v','$nopolicy',0,0);" >/dev/null
policy="$(q -c "SELECT jsonb_build_object('enabled',true,'percent',10,'expiry_days',30,'currency','MYR',
 'min_margin_bps',1000,'targets',jsonb_build_array(jsonb_build_object('variant_id','$pv','unit_cost_cents',500)),
 'cost_evidence','fixture approved cost evidence');")"
for source in "$src" "$src2" "$digital"; do set_policy "$source" true "initial-$source"; done
set_policy "$disabled" false initial-disabled
scoped_resolution="$(q -c "$service SELECT resolve_commerce_free_reward_scope_v1('$admin','$src2',
 jsonb_build_object('version',1,'product_ids',jsonb_build_array('$paid'::text),'collection_ids','[]'::jsonb),'MYR');")"
scoped_revision="$(q -c "SELECT revision FROM commerce_free_reward_policies WHERE source_product_id='$src2';")"
q -c "$service SELECT configure_commerce_free_reward_v1('$admin','$src2','$scoped_revision',
 '$policy'::jsonb||jsonb_build_object('scope','$scoped_resolution'::jsonb->'scope'),repeat(md5('event-scoped-policy'),2));" >/dev/null

# Stage a real existing grant before installing the producer extension. The
# migration must not synthesize historical events, rewrite terms or replace RPCs.
historic_receipt="$(claim_account "$historic" "$digital" "$dv" event-historical)"
assert_eq "$(q -c "SELECT count(*) FROM commerce_free_reward_grants WHERE user_id='$historic';")" 1 'historical real grant fixture'
before="$(db_state)"
authorities_before="$(authority_state)"
q -f supabase/migrations/20261127100800_omnicommerce_free_reward_canonical_events.sql >/dev/null
assert_eq "$(db_state)" "$before" 'migration rewrote data or synthesized historical events'
assert_eq "$(authority_state)" "$authorities_before" 'migration changed existing functions, triggers, ACLs, RLS or view'
assert_eq "$(event_count free_claim.created)|$(event_count reward.issued)" '0|0' 'historical event synthesis'
assert_eq "$(q -c "SELECT count(*) FROM pg_trigger WHERE tgname IN ('omni_free_claim_created_event_v1','omni_reward_issued_event_v1') AND tgtype=5 AND tgenabled='O' AND NOT tgisinternal;")" 2 'two enabled AFTER INSERT ROW triggers'
pass 'forward installation preserves data, every existing authority/ACL and historical silence'

before_stock="$(q -c "SELECT stock FROM product_variants WHERE id='$sv';")"
first_receipt="$(claim_account "$user1" "$src" "$sv" event-account-first)"
assert_claim_events event-account-first 1
assert_eq "$(q -c "SELECT stock FROM product_variants WHERE id='$sv';")" "$((before_stock-1))" 'physical claim stock decrement'
assert_eq "$(q -c "SELECT count(*) FROM product_entitlements e JOIN free_claims f ON f.order_id=e.order_id WHERE f.idempotency_key='event-account-first';")" 0 'physical claim invented a digital entitlement'
assert_eq "$(q -c "SELECT count(*) FROM free_claims f JOIN store_omni_events_v1 e ON e.aggregate_kind='order' AND e.aggregate_id=f.order_id WHERE f.idempotency_key='event-account-first';")" 0 'free claim was mislabeled as canonical paid-order transition'
pass 'physical account claim commits exact minimal claim and grant facts in one transaction'

before="$(db_state)"
assert_eq "$(claim_account "$user1" "$src" "$sv" event-account-first)" "$first_receipt" 'lost-response replay receipt'
assert_eq "$(db_state)" "$before" 'exact replay created rows, stock movement, audit or events'
expect_error FREE_CLAIM_IDEMPOTENCY_CONFLICT "$(claim_sql "$disabled_user" "$src" "$sv" event-account-first)"
pass 'exact retry is mutation-free and another account cannot reuse its receipt key'

original_grant="$(grant_row "$user1")"
rewards_before="$(event_count reward.issued)"
claim_account "$user1" "$src" "$sv" event-account-second >/dev/null
assert_claim_events event-account-second 0
assert_eq "$(grant_row "$user1")" "$original_grant" 'second actual claim changed existing grant source or terms'
assert_eq "$(event_count reward.issued)" "$rewards_before" 'ON CONFLICT issuance no-op emitted a reward'
before="$(db_state)"
q -c "SELECT issue_commerce_free_reward_v1(id) FROM free_claims WHERE idempotency_key='event-account-second';
 INSERT INTO commerce_free_reward_grants(user_id,source_claim_id,source_product_id,policy_revision,
 issued_targets,issued_min_margin_bps,percent,currency,issued_at,expires_at)
 SELECT user_id,source_claim_id,source_product_id,policy_revision,issued_targets,issued_min_margin_bps,
 percent,currency,issued_at,expires_at FROM commerce_free_reward_grants WHERE user_id='$user1'
 ON CONFLICT(user_id) DO NOTHING;" >/dev/null
assert_eq "$(db_state)" "$before" 'explicit conflict no-op changed grant or canonical history'
pass 'new claim and existing grant remain distinct; issuer and INSERT conflict no-ops emit no reward'

# Match the app's guest boundary: its server uses supabaseAdmin with no user
# subject. The actual claim RPC deliberately denies direct anon execution.
expect_error '42501|permission denied' "SET ROLE anon; SET request.jwt.claim.role='anon'; SET request.jwt.claim.sub='';
 SELECT claim_free_product('$digital','$dv','fixture-only@example.invalid','{}','event-guest-direct-denied');"
guest_receipt="$(q -c "$service SET request.jwt.claim.sub='';
 SELECT claim_free_product('$digital','$dv','fixture-only@example.invalid','{}','event-guest');")"
assert_claim_events event-guest 0
assert_eq "$(q -c "SELECT count(*) FROM free_claims f JOIN product_entitlements pe ON pe.order_id=f.order_id
 JOIN store_omni_events_v1 ee ON ee.aggregate_kind='entitlement' AND ee.aggregate_id=pe.id AND ee.event_type='entitlement.granted'
 JOIN store_omni_events_v1 ce ON ce.aggregate_kind='free_claim' AND ce.aggregate_id=f.id
 WHERE f.idempotency_key='event-guest' AND f.user_id IS NULL AND f.email_hash IS NOT NULL
 AND ee.transaction_identity=ce.transaction_identity;")" 1 'digital guest claim and actual fixture entitlement share one transaction'
assert_eq "$(event_count reward.issued)" "$rewards_before" 'guest claim emitted a reward'
before="$(db_state)"
assert_eq "$(q -c "$service SET request.jwt.claim.sub=''; SELECT claim_free_product('$digital','$dv','fixture-only@example.invalid','{}','event-guest');")" "$guest_receipt" 'guest retry receipt'
assert_eq "$(db_state)" "$before" 'guest replay mutated rows or events'
pass 'guest digital claim emits a claim/entitlement fact without a reward or contact payload'

claim_account "$disabled_user" "$disabled" "$disabled_v" event-disabled >/dev/null
claim_account "$nopolicy_user" "$nopolicy" "$nopolicy_v" event-no-policy >/dev/null
assert_claim_events event-disabled 0
assert_claim_events event-no-policy 0
assert_eq "$(q -c "SELECT count(*) FROM commerce_free_reward_grants WHERE user_id IN ('$disabled_user','$nopolicy_user');")" 0 'disabled/missing policy granted a reward'
pass 'disabled and missing policies still permit truthful claim events without reward events'

q -c "INSERT INTO orders(id,user_id,status,payment_mode,total_cents,subtotal_cents,shipping_cents)
 VALUES('$prior_order','$prior_user','paid','sandbox',1000,1000,0),('$reserved_order','$reserved_user','pending','sandbox',1000,1000,0);
 INSERT INTO commerce_welcome_claims(user_id,order_id) VALUES('$reserved_user','$reserved_order');" >/dev/null
welcome_before="$(q -c 'SELECT jsonb_agg(to_jsonb(c) ORDER BY user_id) FROM commerce_welcome_claims c;')"
claim_account "$prior_user" "$src" "$sv" event-prior-paid >/dev/null
claim_account "$reserved_user" "$src" "$sv" event-reserved >/dev/null
assert_claim_events event-prior-paid 0
assert_claim_events event-reserved 0
assert_eq "$(q -c "SELECT count(*) FROM commerce_free_reward_grants WHERE user_id IN ('$prior_user','$reserved_user');")" 0 'blocked welcome account acquired a reward'
assert_eq "$(q -c 'SELECT jsonb_agg(to_jsonb(c) ORDER BY user_id) FROM commerce_welcome_claims c;')" "$welcome_before" 'producer changed welcome reservation'
pass 'prior paid order and existing welcome reservation produce no fabricated reward issuance'

before="$(db_state)"
q -c "BEGIN; $(claim_sql "$rollback_user" "$src" "$sv" event-rollback) ROLLBACK;" >/dev/null
assert_eq "$(db_state)" "$before" 'explicit rollback retained business rows, stock, audit or events'
pass 'explicit rollback removes claim, grant, stock effect and both event facts together'

q -c "ALTER TABLE store_audit_log ADD CONSTRAINT qa_reject_claim_event CHECK(event_type IS DISTINCT FROM 'free_claim.created') NOT VALID;" >/dev/null
expect_error qa_reject_claim_event "$(claim_sql "$audit_claim_user" "$src" "$sv" event-claim-audit-failure)"
q -c 'ALTER TABLE store_audit_log DROP CONSTRAINT qa_reject_claim_event;' >/dev/null
q -c "ALTER TABLE store_audit_log ADD CONSTRAINT qa_reject_reward_event CHECK(event_type IS DISTINCT FROM 'reward.issued') NOT VALID;" >/dev/null
expect_error qa_reject_reward_event "$(claim_sql "$audit_reward_user" "$digital" "$dv" event-reward-audit-failure)"
q -c 'ALTER TABLE store_audit_log DROP CONSTRAINT qa_reject_reward_event;' >/dev/null
pass 'claim-event and later reward-event audit failures each roll back the complete business transaction'

for role in anon authenticated service_role; do
  for fn in "omni_append_event_v1('free_claim',gen_random_uuid(),'free_claim.created','{}')" \
    'omni_free_claim_created_event_v1()' 'omni_reward_issued_event_v1()' \
    "issue_commerce_free_reward_v1((SELECT id FROM free_claims LIMIT 1))"; do
    # Use a literal for the private issuer so an unrelated claim SELECT denial
    # cannot masquerade as a function ACL test.
    [[ "$fn" != issue_commerce* ]] || fn="issue_commerce_free_reward_v1('00000000-0000-4000-8000-000000000001')"
    expect_error '42501|permission denied' "SET ROLE $role; SELECT $fn;"
  done
done
expect_error '42501|permission denied' "$service INSERT INTO commerce_free_reward_grants SELECT * FROM commerce_free_reward_grants LIMIT 0;"
for role in anon authenticated; do
  expect_error '42501|permission denied' "SET ROLE $role; SELECT * FROM store_omni_events_v1 LIMIT 1;"
done
assert_eq "$(q -c 'SET ROLE authenticated; SELECT count(*) FROM store_audit_log WHERE event_type IS NOT NULL;')" 0 'canonical rows leaked through a permissive legacy audit policy'
expect_error '42501|row-level security' "SET ROLE authenticated;
 INSERT INTO store_audit_log(action,entity,entity_id,idempotency_key,event_type,schema_version,
 aggregate_kind,aggregate_id,aggregate_revision,transaction_identity,occurred_at,event_payload)
 VALUES('omni.event.v1','free_claim','$src','omni:v1:free_claim:$src:1','free_claim.created',1,
 'free_claim','$src',1,'fixture-forgery',clock_timestamp(),'{}');"
pass 'private trigger/append/issuer ACLs and canonical client RLS stay intact'

expect_error OMNI_EVENT_IMMUTABLE "UPDATE store_audit_log SET event_payload=event_payload||'{\"contact\":\"forbidden\"}' WHERE event_type='reward.issued';"
expect_error OMNI_EVENT_IMMUTABLE "DELETE FROM store_audit_log WHERE event_type='free_claim.created';"
expect_error store_audit_omni_v1_shape "SELECT omni_append_event_v1('free_claim',gen_random_uuid(),'reward.issued','{}');"
expect_error store_audit_omni_v1_shape "SELECT omni_append_event_v1('reward_grant',gen_random_uuid(),'reward.redeemed','{}');"
expect_error FREE_REWARD_ISSUED_TERMS_IMMUTABLE "UPDATE commerce_free_reward_grants SET percent=5 WHERE user_id='$user1';"
before="$(db_state)"
q -c "UPDATE commerce_free_reward_grants SET percent=percent WHERE user_id='$user1';" >/dev/null
assert_eq "$(db_state)" "$before" 'no-op grant UPDATE emitted a creation event'
pass 'event history and issued terms are immutable; unsupported event pairs and update-based issuance refuse'

rewards_before="$(event_count reward.issued)"
set_policy "$src" false disable-after-issue
assert_eq "$(grant_row "$user1")" "$original_grant" 'policy disable changed issued terms'
assert_eq "$(q -c "$service SELECT commerce_free_reward_quote_v1('$user1',NULL,NULL)->>'status';")" available 'issued grant lost its own-account read after policy disable'
assert_eq "$(event_count reward.issued)" "$rewards_before" 'policy change or reward quote emitted an issuance event'
set_policy "$src" true reenable-before-contention
pass 'merchant policy changes and grant reads do not reissue, revoke or duplicate historical reward events'

expect_error OMNI_REWARD_EVENT_SOURCE_INVALID "INSERT INTO commerce_free_reward_grants(user_id,source_claim_id,
 source_product_id,policy_revision,issued_targets,issued_min_margin_bps,percent,currency,issued_at,expires_at)
 SELECT '$lease_user',f.id,f.product_id,p.revision,p.targets,p.min_margin_bps,p.percent,p.currency,
 clock_timestamp(),clock_timestamp()+interval '1 day' FROM free_claims f
 JOIN commerce_free_reward_policies p ON p.source_product_id=f.product_id WHERE f.idempotency_key='event-guest';"
pass 'a contradictory source-account binding cannot be advertised as an issued reward'

# Exercise all 16 existing aggregate/event pairs through the unchanged real
# triggers after extension. Quoted order/payment/refund rows here are local
# producer-shape fixtures, not checkout or provider-acceptance evidence.
control_product="$(q -c 'SELECT gen_random_uuid();')"
control_variant="$(q -c 'SELECT gen_random_uuid();')"
control_package="$(q -c 'SELECT gen_random_uuid();')"
control_order="$(q -c 'SELECT gen_random_uuid();')"
control_entitlement="$(q -c 'SELECT gen_random_uuid();')"
control_tx="$(q -c "BEGIN;
 INSERT INTO products(id,billing_model,product_kind,price_cents) VALUES('$control_product','one_time','physical',500);
 UPDATE products SET title='Changed fixture' WHERE id='$control_product';
 UPDATE products SET price_cents=600 WHERE id='$control_product';
 INSERT INTO product_variants(id,product_id,stock,price_cents) VALUES('$control_variant','$control_product',10,500);
 UPDATE product_variants SET price_cents=600,stock=11 WHERE id='$control_variant';
 INSERT INTO product_packages(id,product_id,price_cents) VALUES('$control_package','$control_product',500);
 UPDATE product_packages SET price_cents=600 WHERE id='$control_package';
 INSERT INTO product_images(product_id) VALUES('$control_product');
 UPDATE products SET status='draft' WHERE id='$control_product';
 INSERT INTO orders(id,status,payment_mode,total_cents,commerce_quote)
 VALUES('$control_order','paid','sandbox',1000,'{}');
 INSERT INTO payments(order_id,status,amount_cents) VALUES('$control_order','paid',1000);
 INSERT INTO refund_requests(order_id,status,amount_cents,provider_ref,settled_at)
 VALUES('$control_order','refunded',1000,'local-fixture-only',clock_timestamp());
 UPDATE orders SET status='refunded' WHERE id='$control_order';
 INSERT INTO product_entitlements(id,order_id,product_id,status) VALUES('$control_entitlement','$control_order','$digital','active');
 UPDATE product_entitlements SET status='revoked' WHERE id='$control_entitlement';
 SELECT pg_current_xact_id()::text;
 COMMIT;")"
assert_eq "$(q -c "WITH expected(kind,typ) AS (VALUES
 ('product','product.published'),('product','product.updated'),('product','product.unpublished'),('product','price.changed'),
 ('product_media','product.updated'),('variant','price.changed'),('variant','inventory.changed'),('variant','inventory.replenished'),
 ('product_package','price.changed'),('order','order.created'),('order','order.paid'),('order','order.refunded'),
 ('payment','payment.updated'),('refund','refund.settled'),('entitlement','entitlement.granted'),('entitlement','entitlement.revoked')),
 actual AS (SELECT DISTINCT aggregate_kind,event_type FROM store_omni_events_v1 WHERE transaction_identity='$control_tx')
 SELECT NOT EXISTS((SELECT * FROM expected EXCEPT SELECT * FROM actual) UNION ALL (SELECT * FROM actual EXCEPT SELECT * FROM expected));")" \
 t 'the extension removed or relabeled an existing canonical producer category'
pass 'all sixteen pre-existing aggregate/event pairs still emit through their real triggers'

# Drain the committed baseline before holding a new transaction open. Otherwise
# an old inventory event could correctly encounter the held aggregate lock.
consume_all
events_before="$(q -c 'SELECT count(*) FROM store_omni_events_v1;')"
rewards_before="$(event_count reward.issued)"
session_open same_key_holder
session_send same_key_holder "BEGIN; $(claim_sql "$same_key_user" "$src" "$sv" event-same-key)"
session_send same_key_holder '\echo SAME_KEY_HELD'
wait_marker same_key_holder SAME_KEY_HELD
session_open same_key_waiter
session_send same_key_waiter "$(claim_sql "$same_key_user" "$src" "$sv" event-same-key)"
session_send same_key_waiter '\echo SAME_KEY_RETURNED'
wait_advisory_lock same_key_waiter same_key_holder
assert_eq "$(q -c "SELECT count(*) FROM free_claims WHERE user_id='$same_key_user';")" 0 'uncommitted claim visible in another session'
assert_eq "$(q -c 'SELECT count(*) FROM store_omni_events_v1;')" "$events_before" 'uncommitted canonical rows visible in another session'
assert_eq "$(q -c "$service SELECT jsonb_array_length(omni_growth_claim_events(50)->'claims');")" 0 'consumer discovered an uncommitted event'
session_send same_key_holder 'COMMIT;'
session_finish same_key_holder
wait_marker same_key_waiter SAME_KEY_RETURNED
session_finish same_key_waiter
assert_eq "$(q -c "SELECT count(*) FROM free_claims WHERE user_id='$same_key_user';")" 1 'same key created more than one claim'
assert_eq "$(q -c "SELECT count(*) FROM commerce_free_reward_grants WHERE user_id='$same_key_user';")" 1 'same key created more than one grant'
assert_eq "$(event_count reward.issued)" "$((rewards_before+1))" 'same key created duplicate grant events'
assert_claim_events event-same-key 1
pass 'observed same-key lock contention emits once and hides every uncommitted fact from discovery'

rewards_before="$(event_count reward.issued)"
session_open user_holder
session_send user_holder "BEGIN; $(claim_sql "$same_user_user" "$src" "$sv" event-user-first)"
session_send user_holder '\echo USER_HELD'
wait_marker user_holder USER_HELD
session_open user_waiter
# Distinct source products/variants and idempotency keys isolate the existing
# per-account benefit lock from product/stock/idempotency contention.
session_send user_waiter "$(claim_sql "$same_user_user" "$src2" "$sv2" event-user-second)"
session_send user_waiter '\echo USER_RETURNED'
wait_advisory_lock user_waiter user_holder
session_send user_holder 'COMMIT;'
session_finish user_holder
wait_marker user_waiter USER_RETURNED
session_finish user_waiter
assert_eq "$(q -c "SELECT count(*) FROM free_claims WHERE user_id='$same_user_user';")" 2 'different actual claims were lost'
assert_eq "$(q -c "SELECT count(*) FROM commerce_free_reward_grants WHERE user_id='$same_user_user';")" 1 'same account acquired duplicate grants'
assert_eq "$(event_count reward.issued)" "$((rewards_before+1))" 'same-account contention duplicated reward events'
assert_claim_events event-user-first 1
assert_claim_events event-user-second 0
pass 'observed same-account contention across different products yields two claims and one issued reward'

consume_all
assert_eq "$(q -c "SELECT count(*) FROM store_omni_events_v1 e LEFT JOIN omni_growth_event_deliveries d ON d.event_id=e.event_id
 WHERE e.event_type IN ('free_claim.created','reward.issued') AND (d.state IS DISTINCT FROM 'completed'
 OR d.event_type IS DISTINCT FROM e.event_type OR d.aggregate_kind IS DISTINCT FROM e.aggregate_kind
 OR d.aggregate_id IS DISTINCT FROM e.aggregate_id OR d.aggregate_revision IS DISTINCT FROM e.aggregate_revision
 OR d.transaction_identity IS DISTINCT FROM e.transaction_identity
 OR d.receipt->>'article_research' IS DISTINCT FROM 'not_applicable'
 OR d.receipt->>'workflow_runs_enqueued' IS DISTINCT FROM '0'
 OR d.receipt->>'evidence' IS DISTINCT FROM 'dispatch_only_not_publication_or_provider_delivery');")" 0 \
 'late-commit new events did not receive the exact existing dispatch-only receipt'
before="$(db_state)"
assert_eq "$(q -c "$service SELECT jsonb_array_length(omni_growth_claim_events(50)->'claims');")" 0 'completed events rediscovered as new work'
assert_eq "$(db_state)" "$before" 'duplicate discovery altered canonical or delivery history'
expect_error omni_workflows_trigger_kind_check "INSERT INTO omni_workflows(name,trigger_kind,condition_kind,actions,actor)
 VALUES('Pending Agent04 adapter','reward.issued','always','[\"order_ledger_snapshot\"]','$admin');"
pass 'late commits are discoverable once; current consumer receipt is dispatch-only and workflow schema remains a deliberate gate'

# One preorder physical claim without policy makes exactly one new canonical
# row. Exercise the actual consumer lease/reclaim protocol without sleeping.
claim_account "$lease_user" "$nopolicy" "$nopolicy_v" event-expired-lease >/dev/null
assert_claim_events event-expired-lease 0
lease_event="$(q -c "SELECT e.event_id FROM store_omni_events_v1 e JOIN free_claims f ON e.aggregate_id=f.id WHERE e.event_type='free_claim.created' AND f.idempotency_key='event-expired-lease';")"
lease_source="$(q -c "SELECT to_jsonb(e) FROM store_omni_events_v1 e WHERE event_id='$lease_event';")"
assert_eq "$(q -c "$service SELECT jsonb_array_length(omni_growth_claim_events(50)->'claims');")" 1 'lease fixture did not isolate one new claim event'
old_token="$(q -c "SELECT lease_token FROM omni_growth_event_deliveries WHERE event_id='$lease_event';")"
q -c "UPDATE omni_growth_event_deliveries SET lease_until=clock_timestamp()-interval '1 second' WHERE event_id='$lease_event';" >/dev/null
assert_eq "$(q -c "$service SELECT jsonb_array_length(omni_growth_claim_events(50)->'claims');")" 1 'expired lease was not reclaimed'
new_token="$(q -c "SELECT lease_token FROM omni_growth_event_deliveries WHERE event_id='$lease_event';")"
[[ "$new_token" != "$old_token" && -n "$new_token" ]] || fail 'lease reclaim did not rotate token'
before="$(db_state)"
assert_eq "$(q -c "$service SELECT omni_growth_dispatch_event('$lease_event','$old_token')->>'state';")" lease_lost 'expired worker could still dispatch'
assert_eq "$(db_state)" "$before" 'expired worker mutated event or delivery state'
assert_eq "$(q -c "$service SELECT omni_growth_dispatch_event('$lease_event','$new_token')->>'state';")" completed 'valid reclaimed worker could not dispatch'
assert_eq "$(q -c "SELECT attempts FROM omni_growth_event_deliveries WHERE event_id='$lease_event';")" 2 'reclaim attempt accounting'
assert_eq "$(q -c "SELECT to_jsonb(e) FROM store_omni_events_v1 e WHERE event_id='$lease_event';")" "$lease_source" 'lease retry rewrote immutable event source'
before="$(db_state)"
assert_eq "$(q -c "$service SELECT omni_growth_dispatch_event('$lease_event','$new_token')->>'state';")" lease_lost 'completed lease was reused'
assert_eq "$(db_state)" "$before" 'completed-lease replay changed state'
pass 'expired leases rotate ownership and replay without changing or duplicating source events'

claim_account "$delete_user" "$src2" "$sv2" event-account-deletion >/dev/null
assert_claim_events event-account-deletion 1
assert_eq "$(q -c "SELECT g.issued_scope IS NOT NULL AND g.issued_scope=p.scope FROM commerce_free_reward_grants g
 JOIN commerce_free_reward_policies p ON p.source_product_id=g.source_product_id WHERE g.user_id='$delete_user';")" t 'actual scoped issuer did not preserve the approved scope snapshot'
deleted_grant="$(q -c "SELECT id FROM commerce_free_reward_grants WHERE user_id='$delete_user';")"
deleted_receipt="$(q -c "SELECT to_jsonb(e) FROM store_omni_events_v1 e WHERE aggregate_kind='reward_grant' AND aggregate_id='$deleted_grant';")"
q -c "DELETE FROM auth.users WHERE id='$delete_user';" >/dev/null
assert_eq "$(q -c "SELECT count(*) FROM commerce_free_reward_grants WHERE id='$deleted_grant';")" 0 'producer broke the existing auth.users cascade'
assert_eq "$(q -c "SELECT to_jsonb(e) FROM store_omni_events_v1 e WHERE aggregate_kind='reward_grant' AND aggregate_id='$deleted_grant';")" "$deleted_receipt" 'source deletion rewrote or deleted canonical history'
pass 'actual scoped issuance preserves its snapshot and account-deletion cascade while event history stays immutable'

assert_eq "$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE
 (event_type='free_claim.created' AND (payload-ARRAY['claim_id','order_id','product_id','variant_id','claimed_at'])<>'{}'::jsonb)
 OR (event_type='reward.issued' AND (payload-ARRAY['grant_id','source_claim_id','source_order_id','source_product_id','policy_revision','issued_at','expires_at'])<>'{}'::jsonb);")" 0 'payload leaked contact, evidence, costs or unrelated terms'
assert_eq "$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE event_type LIKE 'download.%' OR event_type IN ('reward.redeemed','reward.delivered');")" 0 'producer invented redemption, delivery or download semantics'
assert_eq "$(q -c "SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN ('omni_free_claim_created_event_v1','omni_reward_issued_event_v1')
 AND p.prosecdef AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
 AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE') AND NOT has_function_privilege('service_role',p.oid,'EXECUTE');")" 2 'private definer trigger ACLs drifted'
pass 'final payload contract contains only approved source IDs/times/revision and no invented delivery fact'

echo "Native free-reward canonical event checks passed: $checks"
