#!/usr/bin/env bash
# Source from the END of scripts/test-omnicommerce-free-reward-native-pg.sh,
# after its original-grant equality assertions and immediately before its final
# PASS summary. This adds focused scope cases to the same disposable QA database.
# It intentionally does not edit or source/restart the 25-group base harness.
# Integration dependency: supabase/migrations/20261127100700_omnicommerce_free_reward_scope.sql.
if ! declare -F q >/dev/null || ! declare -F session_open >/dev/null ||
   [[ "${db:-}" != omni_free_reward_qa_* ]]; then
  echo 'Source this addition only from the disposable native free-reward harness.' >&2
  return 1 2>/dev/null || exit 1
fi
[[ -f supabase/migrations/20261127100700_omnicommerce_free_reward_scope.sql ]] || fail 'scope SQL dependency missing'
assert_eq "$(q -c 'SELECT current_database();')" "$db" 'scope fixture database identity'
scope_legacy_grants="$(q -c "SELECT coalesce(jsonb_agg(to_jsonb(g) ORDER BY user_id),'[]') FROM commerce_free_reward_grants g;")"
scope_legacy_policies="$(q -c "SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY source_product_id),'[]') FROM commerce_free_reward_policies p;")"
scope_legacy_orders="$(q -c "SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY id),'[]') FROM orders o;")"
scope_legacy_ledger="$(q -c "SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY user_id),'[]') FROM commerce_welcome_claims c;")"
scope_legacy_audits="$(q -c "SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY id),'[]') FROM store_audit_log a;")"
scope_finalizers_before="$(q -c "SELECT jsonb_build_array(
  pg_get_functiondef('public.finalize_commerce_quote(uuid,jsonb)'::regprocedure),
  pg_get_functiondef('public.finalize_personalized_commerce_quote(uuid,jsonb)'::regprocedure));")"

# Faithful collection columns/enum/FK from migration
# 20260514061054_091672c5-fc96-42da-acdc-b1ce9932f3b0.sql (blob 6f9572d1...).
# No public listing or timestamp-trigger behavior is claimed by this fixture.
q <<'SQL'
DO $$ BEGIN
  CREATE TYPE public.store_entity_status AS ENUM ('draft','scheduled','published','archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE public.store_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL UNIQUE, title text NOT NULL,
  subtitle text, hero_url text, sort integer NOT NULL DEFAULT 0,
  status public.store_entity_status NOT NULL DEFAULT 'draft', publish_at timestamptz,
  draft_of uuid REFERENCES public.store_collections(id) ON DELETE SET NULL,
  version_id uuid, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.store_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ADD CONSTRAINT products_collection_fk
  FOREIGN KEY (collection_id) REFERENCES public.store_collections(id) ON DELETE SET NULL;
SQL
q -f supabase/migrations/20261127100700_omnicommerce_free_reward_scope.sql >/dev/null
assert_eq "$(q -c "SELECT coalesce(jsonb_agg(to_jsonb(g)-'issued_scope' ORDER BY user_id),'[]') FROM commerce_free_reward_grants g;")" "$scope_legacy_grants" 'scope migration rewrote legacy grant fields'
assert_eq "$(q -c "SELECT coalesce(jsonb_agg(to_jsonb(p)-'scope' ORDER BY source_product_id),'[]') FROM commerce_free_reward_policies p;")" "$scope_legacy_policies" 'scope migration rewrote legacy policy fields'
assert_eq "$(q -c "SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY id),'[]') FROM orders o;")" "$scope_legacy_orders" 'scope migration rewrote orders'
assert_eq "$(q -c "SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY user_id),'[]') FROM commerce_welcome_claims c;")" "$scope_legacy_ledger" 'scope migration rewrote welcome ledger'
assert_eq "$(q -c "SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY id),'[]') FROM store_audit_log a;")" "$scope_legacy_audits" 'scope migration rewrote audits'
assert_eq "$(q -c "SELECT jsonb_build_array(
  pg_get_functiondef('public.finalize_commerce_quote(uuid,jsonb)'::regprocedure),
  pg_get_functiondef('public.finalize_personalized_commerce_quote(uuid,jsonb)'::regprocedure));")" "$scope_finalizers_before" 'scope migration replaced an existing finalizer'
assert_eq "$(q -c 'SELECT NOT EXISTS(SELECT 1 FROM commerce_free_reward_grants WHERE issued_scope IS NOT NULL);')" t 'scope migration fabricated historical provenance'
pass 'scope upgrade is additive; legacy variants, grants, receipts and shared ledger remain unchanged'

scope_state() {
  db_state || return
  q -c "SELECT jsonb_build_object(
    'collections',(SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY id),'[]') FROM store_collections c),
    'roles',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY user_id,role),'[]') FROM user_roles r));"
}
scope_expect_error() {
  local pattern=$1 sql=$2 before
  before="$(scope_state)"
  if q -v VERBOSITY=verbose -c "$sql" >"$tmp/scope-denied.log" 2>&1; then
    fail "scope statement unexpectedly succeeded; expected $pattern"
  fi
  matches "$pattern" "$tmp/scope-denied.log" || fail "wrong scope refusal; expected $pattern"
  assert_eq "$(scope_state)" "$before" 'scope refusal changed catalog, terms, stock, ledger or audit'
}
scope_resolve() {
  q -c "$service SELECT resolve_commerce_free_reward_scope_v1('$admin','$src','$1','MYR');"
}
scope_policy_from_resolution() {
  q -c "SELECT jsonb_build_object('enabled',true,'percent',10,'expiry_days',30,'currency','MYR',
    'min_margin_bps',1000,'cost_evidence',' fixture scoped costs approved ',
    'scope','$1'::jsonb->'scope','targets',(SELECT coalesce(jsonb_agg(jsonb_build_object(
      'variant_id',t->'variant_id','unit_cost_cents',500) ORDER BY (t->>'variant_id')::uuid),'[]')
      FROM jsonb_array_elements('$1'::jsonb->'targets') t));"
}
scope_revision() { q -c "SELECT revision FROM commerce_free_reward_policies WHERE source_product_id='$src';"; }
scope_configure() {
  local payload=$1 label=$2 expected
  expected="$(scope_revision)"
  q -c "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$expected','$payload',repeat(md5('$label'),2));"
}
scope_lines() {
  q -c "SELECT jsonb_build_array(jsonb_build_object('variant_id','$1','product_id','$2',
    'quantity',1,'unit_price_cents',1000,'currency','MYR'));"
}
scope_quote_check() {
  local task_user=$1 status=$2 amount=$3 task_variant=$4 task_product=$5 task_lines
  task_lines="$(scope_lines "$task_variant" "$task_product")"
  assert_quote "$task_user" "$status" "$amount" "'$task_lines'::jsonb" "'MYR'"
}
scope_order_quote() {
  # Bash locals intentionally supply the existing quote-construction helper with
  # the scoped fixture line; the database receipt still supplies every binding.
  local lines normal_lines
  lines="$(scope_lines "$2" "$3")"
  normal_lines="$(q -c "SELECT jsonb_build_array(('$lines'::jsonb->0)||jsonb_build_object(
    'inventory_policy','stock','product_kind','physical','preorder',false,
    'base_line_cents',1000,'product_discount_cents',0,'eligible_line_cents',1000));")"
  reward_quote "$1"
}
scope_wait_relation() {
  local waiter=$1 holder=$2 deadline=$((SECONDS+7)) observed
  while :; do
    observed="$(q -c "SELECT EXISTS(SELECT 1 FROM pg_stat_activity w JOIN pg_stat_activity h ON h.datname=w.datname
      WHERE w.datname=current_database() AND w.application_name='free_reward_qa_$waiter'
      AND h.application_name='free_reward_qa_$holder' AND w.wait_event_type='Lock' AND w.wait_event='relation'
      AND h.pid=ANY(pg_blocking_pids(w.pid)) AND h.state='idle in transaction');")"
    [[ "$observed" == t ]] && break
    kill -0 "${session_pids[$waiter]}" 2>/dev/null || fail "$waiter exited before relation-lock wait"
    (( SECONDS < deadline )) || fail "missing observed relation contention: $waiter blocked by $holder"
    sleep 0.05
  done
}

scope_collection_a=00000000-0000-4000-8000-000000000201
scope_collection_b=00000000-0000-4000-8000-000000000202
scope_collection_c=00000000-0000-4000-8000-000000000203
scope_product_a=00000000-0000-4000-8000-000000000211
scope_variant_a=00000000-0000-4000-8000-000000000212
scope_product_b=00000000-0000-4000-8000-000000000213
scope_variant_b=00000000-0000-4000-8000-000000000214
scope_product_new=00000000-0000-4000-8000-000000000215
scope_variant_new=00000000-0000-4000-8000-000000000216
scope_variant_extra=00000000-0000-4000-8000-000000000217
scope_product_many=00000000-0000-4000-8000-000000000218
scope_user_a=00000000-0000-4000-8000-000000000301
scope_user_b=00000000-0000-4000-8000-000000000302
scope_user_disabled=00000000-0000-4000-8000-000000000303
scope_user_after=00000000-0000-4000-8000-000000000304
scope_order_a=00000000-0000-4000-8000-000000000401
q -c "INSERT INTO auth.users VALUES('$scope_user_a'),('$scope_user_b'),('$scope_user_disabled'),('$scope_user_after');
  INSERT INTO store_collections(id,slug,title,status) VALUES
    ('$scope_collection_a','scope-a','Scope A','draft'),
    ('$scope_collection_b','scope-b','Scope B','published'),
    ('$scope_collection_c','scope-c','Scope C','archived');
  INSERT INTO products(id,title,billing_model,product_kind,price_cents,currency,collection_id)
    VALUES('$scope_product_a','Scoped A','one_time','physical',1000,'MYR','$scope_collection_a'),
      ('$scope_product_b','Scoped B','one_time','physical',1000,'MYR','$scope_collection_b'),
      ('$scope_product_many','Scoped many','one_time','physical',1000,'MYR',NULL);
  INSERT INTO product_variants(id,product_id,stock,price_cents)
    VALUES('$scope_variant_a','$scope_product_a',100,1000),('$scope_variant_b','$scope_product_b',100,1000);" >/dev/null
scope_selector="$(q -c "SELECT jsonb_build_object('version',1,'product_ids','[]'::jsonb,
  'collection_ids',jsonb_build_array('$scope_collection_a'));")"
scope_overlap="$(q -c "SELECT jsonb_set('$scope_selector'::jsonb,'{product_ids}',jsonb_build_array('$scope_product_a'));")"
scope_empty='{"version":1,"product_ids":[],"collection_ids":[]}'

scope_expect_error FREE_REWARD_FORBIDDEN "$service SELECT resolve_commerce_free_reward_scope_v1('$u','$src','$scope_selector','MYR');"
scope_expect_error 'permission denied' "$account SELECT resolve_commerce_free_reward_scope_v1('$admin','$src','$scope_selector','MYR');"
scope_expect_error FREE_REWARD_FORBIDDEN "SET ROLE service_role; SET request.jwt.claim.role='authenticated'; SELECT resolve_commerce_free_reward_scope_v1('$admin','$src','$scope_selector','MYR');"
scope_expect_error 'permission denied' "$service SELECT resolve_commerce_free_reward_scope_snapshot_v1('$src','$scope_selector','MYR');"
scope_expect_error FREE_REWARD_INVALID_SCOPE "$service SELECT resolve_commerce_free_reward_scope_v1('$admin','$src','$scope_empty','MYR');"
scope_expect_error FREE_REWARD_SCOPE_ISOLATION_UNSUPPORTED "BEGIN ISOLATION LEVEL REPEATABLE READ; $service SELECT resolve_commerce_free_reward_scope_v1('$admin','$src','$scope_selector','MYR');"
pass 'scope resolver and private helper retain service/admin ACLs, explicit selection and isolation gates'

scope_overlap_result="$(scope_resolve "$scope_overlap")"
assert_eq "$(q -c "SELECT ('$scope_overlap_result'::jsonb->>'target_count')::int=1
  AND '$scope_overlap_result'::jsonb->'targets'->0->'unit_cost_cents'='null'::jsonb
  AND '$scope_overlap_result'::jsonb->'collections'->0->>'status'='draft';")" t 'union resolution guessed a cost, duplicated a variant or invented a published-only filter'
scope_result="$(scope_resolve "$scope_selector")"
scope_policy="$(scope_policy_from_resolution "$scope_result")"
scope_frozen="$(q -c "SELECT '$scope_result'::jsonb->'scope';")"
scope_expected="$(scope_revision)"
scope_bad_cost="$(q -c "SELECT jsonb_set('$scope_policy'::jsonb,'{targets,0,unit_cost_cents}','null');")"
scope_expect_error FREE_REWARD_INVALID_TARGET "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_bad_cost',repeat(md5('scope-unknown-cost'),2));"
assert_quote "$fresh" available 50 "'$lines'::jsonb" "'MYR'"
pass 'scope uses union membership, returns unknown costs as null and blocks only the affected invalid approval'

scope_initial_call="SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_policy',repeat(md5('scope-initial'),2));"
scope_receipt="$(q -c "$service $scope_initial_call")"
assert_eq "$(q -c "SELECT NOT ('$scope_receipt'::jsonb->>'replayed')::boolean
  AND '$scope_receipt'::jsonb->'policy'->'scope'='$scope_frozen'::jsonb;")" t 'scoped approval did not persist exact metadata'
claim_account "$scope_user_a" scope-claim-a >/dev/null
scope_grant_a="$(grant_row "$scope_user_a")"
scope_quote_check "$scope_user_a" available 100 "$scope_variant_a" "$scope_product_a"
scope_wire_lines="$(scope_lines "$scope_variant_a" "$scope_product_a")"
assert_eq "$(q -c "$service SELECT r ?& ARRAY['status','amount_cents','grant_id','source_product_id','source_claim_id','percent','code','expires_at','policy_revision','effective_policy_revision','currency']
  AND (SELECT count(*) FROM jsonb_object_keys(r))=11
  FROM (SELECT commerce_free_reward_quote_v1('$scope_user_a','$scope_wire_lines','MYR') r) x;")" t 'scoped reward changed the customer quote response or exposed private scope/cost fields'
assert_eq "$(q -c "SELECT issued_scope='$scope_frozen'::jsonb AND issued_targets='$scope_policy'::jsonb->'targets'
  FROM commerce_free_reward_grants WHERE user_id='$scope_user_a';")" t 'grant did not copy the complete approved snapshot'
scope_old_quote="$(scope_order_quote "$scope_user_a" "$scope_variant_a" "$scope_product_a")"
pass 'real approval and free claim copy frozen resolved identities and original approved costs'

q -c "UPDATE products SET collection_id='$scope_collection_b' WHERE id='$scope_product_a';
  UPDATE products SET collection_id='$scope_collection_a' WHERE id='$scope_product_b';" >/dev/null
scope_quote_check "$scope_user_a" available 100 "$scope_variant_a" "$scope_product_a"
scope_quote_check "$scope_user_a" ineligible_cart 0 "$scope_variant_b" "$scope_product_b"
claim_account "$scope_user_b" scope-claim-b-after-membership-edit >/dev/null
assert_eq "$(q -c "SELECT issued_scope='$scope_frozen'::jsonb AND issued_targets='$scope_policy'::jsonb->'targets'
  FROM commerce_free_reward_grants WHERE user_id='$scope_user_b';")" t 'later issuance silently refreshed membership'
scope_quote_check "$scope_user_b" available 100 "$scope_variant_a" "$scope_product_a"
scope_quote_check "$scope_user_b" ineligible_cart 0 "$scope_variant_b" "$scope_product_b"
assert_eq "$(grant_row "$scope_user_a")" "$scope_grant_a" 'membership edit changed issued grant'
pass 'membership removal/addition affects neither old grants nor later grants under the same approval'

q -c "DELETE FROM store_collections WHERE id='$scope_collection_a';" >/dev/null
assert_eq "$(q -c "SELECT collection_id IS NULL FROM products WHERE id='$scope_product_b';")" t 'collection fixture did not execute real ON DELETE SET NULL semantics'
scope_quote_check "$scope_user_a" available 100 "$scope_variant_a" "$scope_product_a"
assert_eq "$(q -c "SELECT issued_scope->'resolved_targets'->0->>'collection_id'='$scope_collection_a'
  FROM commerce_free_reward_grants WHERE user_id='$scope_user_a';")" t 'collection deletion erased original provenance'
scope_before="$(scope_state)"
scope_replay="$(q -c "$service $scope_initial_call")"
assert_eq "$(q -c "SELECT '$scope_receipt'::jsonb-'replayed'='$scope_replay'::jsonb-'replayed'
  AND ('$scope_replay'::jsonb->>'replayed')::boolean;")" t 'confirmed receipt failed replay after collection deletion'
assert_eq "$(scope_state)" "$scope_before" 'replay after collection deletion mutated state'
scope_expected="$(scope_revision)"
scope_expect_error FREE_REWARD_SCOPE_COLLECTION_UNAVAILABLE "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_policy',repeat(md5('scope-deleted-new-confirm'),2));"
pass 'collection deletion preserves issued provenance and exact receipt replay; fresh stale confirmation refuses'

scope_disabled="$(q -c "SELECT jsonb_set('$scope_policy'::jsonb,'{enabled}','false');")"
scope_configure "$scope_disabled" scope-disable-after-delete >/dev/null
assert_eq "$(q -c "SELECT NOT enabled AND scope='$scope_frozen'::jsonb FROM commerce_free_reward_policies WHERE source_product_id='$src';")" t 'disable did not preserve exact approved scope'
claim_account "$scope_user_disabled" scope-disabled-claim >/dev/null
assert_eq "$(q -c "SELECT count(*) FROM commerce_free_reward_grants WHERE user_id='$scope_user_disabled';")" 0 'disabled scoped policy issued a grant'
scope_quote_check "$scope_user_a" available 100 "$scope_variant_a" "$scope_product_a"
scope_expected="$(scope_revision)"
scope_expect_error FREE_REWARD_SCOPE_COLLECTION_UNAVAILABLE "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_policy',repeat(md5('scope-reenable-stale'),2));"
scope_without="$(q -c "SELECT '$scope_disabled'::jsonb-'scope';")"
scope_expect_error FREE_REWARD_SCOPE_REQUIRED "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_without',repeat(md5('scope-implicit-downgrade'),2));"
pass 'exact disable needs no re-expansion; stale reenable and implicit provenance downgrade refuse'

scope_expect_error FREE_REWARD_ISSUED_TERMS_IMMUTABLE "UPDATE commerce_free_reward_grants SET issued_scope=NULL WHERE user_id='$scope_user_a';"
scope_expect_error FREE_REWARD_ISSUED_TERMS_IMMUTABLE "UPDATE commerce_free_reward_grants SET issued_scope='$scope_frozen' WHERE user_id='$fresh';"
q -c "UPDATE product_variants SET product_id='$scope_product_b' WHERE id='$scope_variant_a';" >/dev/null
scope_quote_check "$scope_user_a" ineligible_cart 0 "$scope_variant_a" "$scope_product_b"
scope_quote_check "$scope_user_a" ineligible_cart 0 "$scope_variant_a" "$scope_product_a"
q -c "UPDATE product_variants SET product_id='$scope_product_a' WHERE id='$scope_variant_a';" >/dev/null
scope_quote_check "$scope_user_a" available 100 "$scope_variant_a" "$scope_product_a"
assert_eq "$(grant_row "$scope_user_a")" "$scope_grant_a" 'variant reparenting changed granted terms'
new_order "$scope_order_a" "$scope_user_a" "$scope_old_quote"
assert_eq "$(finalize "$scope_order_a" "$scope_old_quote")" "$scope_old_quote" 'old scoped preview failed after collection deletion/policy disable'
scope_before="$(scope_state)"
finalize "$scope_order_a" "$scope_old_quote" >/dev/null
assert_eq "$(scope_state)" "$scope_before" 'scoped finalizer retry mutated state'
pass 'scope cannot be rewritten/backfilled; reparented variants refuse and original scoped preview finalizes once'

# A new approval needs a fresh exact expansion, including relevant insert phantoms.
q -c "UPDATE products SET collection_id='$scope_collection_c' WHERE id='$scope_product_a';" >/dev/null
scope_selector_c="$(q -c "SELECT jsonb_set('$scope_selector'::jsonb,'{collection_ids}',jsonb_build_array('$scope_collection_c'));")"
scope_current_result="$(scope_resolve "$scope_selector_c")"
scope_current_policy="$(scope_policy_from_resolution "$scope_current_result")"
scope_expected="$(scope_revision)"
q -c "INSERT INTO product_variants(id,product_id,stock,price_cents) VALUES('$scope_variant_extra','$scope_product_a',100,1000);" >/dev/null
scope_expect_error FREE_REWARD_SCOPE_STALE "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_current_policy',repeat(md5('scope-variant-phantom'),2));"
q -c "DELETE FROM product_variants WHERE id='$scope_variant_extra';
  UPDATE products SET collection_id='$scope_collection_c' WHERE id='$scope_product_b';" >/dev/null
scope_expect_error FREE_REWARD_SCOPE_STALE "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_current_policy',repeat(md5('scope-membership-phantom'),2));"
q -c "UPDATE products SET collection_id=NULL WHERE id='$scope_product_b';
  INSERT INTO products(id,title,billing_model,product_kind,price_cents,currency,collection_id)
    VALUES('$scope_product_new','Scoped new','one_time','physical',1000,'MYR','$scope_collection_c');
  INSERT INTO product_variants(id,product_id,stock,price_cents) VALUES('$scope_variant_new','$scope_product_new',100,1000);" >/dev/null
scope_expect_error FREE_REWARD_SCOPE_STALE "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_current_policy',repeat(md5('scope-product-phantom'),2));"
q -c "DELETE FROM product_variants WHERE id='$scope_variant_new'; DELETE FROM products WHERE id='$scope_product_new';
  UPDATE store_collections SET title='Scope C renamed' WHERE id='$scope_collection_c';" >/dev/null
scope_expect_error FREE_REWARD_SCOPE_STALE "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_current_policy',repeat(md5('scope-label-stale'),2));"
q -c "UPDATE store_collections SET title='Scope C' WHERE id='$scope_collection_c';" >/dev/null
pass 'variant/product inserts, membership changes and approved labels invalidate a fresh confirmation snapshot'

# Ordinary reservation/stock churn is not scope drift. Actual grant costs never
# come from these mutable stock or price fields.
scope_hash_before="$(q -c "SELECT '$scope_current_result'::jsonb->'scope'->>'catalog_revision';")"
q -c "UPDATE product_variants SET stock=stock+1,reserved=reserved+1 WHERE id='$scope_variant_a';" >/dev/null
scope_stock_result="$(scope_resolve "$scope_selector_c")"
assert_eq "$(q -c "SELECT '$scope_stock_result'::jsonb->'scope'->>'catalog_revision';")" "$scope_hash_before" 'inventory churn incorrectly invalidated scope revision'
q -c "UPDATE product_variants SET stock=stock-1,reserved=reserved-1 WHERE id='$scope_variant_a';" >/dev/null
pass 'catalog scope CAS excludes stock/reserved churn while preserving identities and price'

q -c "INSERT INTO product_variants(id,product_id,stock,price_cents)
  SELECT gen_random_uuid(),'$scope_product_many',100,1000 FROM generate_series(1,51);" >/dev/null
scope_many_selector="$(q -c "SELECT jsonb_build_object('version',1,'product_ids',jsonb_build_array('$scope_product_many'),'collection_ids','[]'::jsonb);")"
scope_expect_error FREE_REWARD_SCOPE_TARGET_LIMIT "$service SELECT resolve_commerce_free_reward_scope_v1('$admin','$src','$scope_many_selector','MYR');"
q -c "DELETE FROM product_variants WHERE id=(SELECT id FROM product_variants WHERE product_id='$scope_product_many' ORDER BY id LIMIT 1);" >/dev/null
scope_many_result="$(scope_resolve "$scope_many_selector")"
assert_eq "$(q -c "SELECT ('$scope_many_result'::jsonb->>'target_count')::int=50
  AND jsonb_array_length('$scope_many_result'::jsonb->'targets')=50
  AND jsonb_array_length('$scope_many_result'::jsonb->'scope'->'resolved_targets')=50;")" t '50-target boundary truncated or diverged'
scope_many_policy="$(scope_policy_from_resolution "$scope_many_result")"
scope_expected="$(scope_revision)"
scope_missing_cost="$(q -c "SELECT jsonb_set('$scope_many_policy'::jsonb,'{targets}',('$scope_many_policy'::jsonb->'targets')-0);")"
scope_expect_error FREE_REWARD_INVALID_SCOPE "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_missing_cost',repeat(md5('scope-incomplete-cost-set'),2));"
scope_forged_subset="$(q -c "SELECT jsonb_set('$scope_missing_cost'::jsonb,'{scope,resolved_targets}',('$scope_missing_cost'::jsonb->'scope'->'resolved_targets')-0);")"
scope_expect_error FREE_REWARD_SCOPE_STALE "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_forged_subset',repeat(md5('scope-cheap-subset'),2));"
scope_configure "$scope_many_policy" scope-fifty-approved >/dev/null
assert_eq "$(q -c "SELECT jsonb_array_length(targets)=50 AND jsonb_array_length(scope->'resolved_targets')=50
  FROM commerce_free_reward_policies WHERE source_product_id='$src';")" t '50-target approval lost exact scope/cost coverage'
pass '51 resolved targets refuse; exactly 50 can be approved with complete numeric cost coverage'

# Writer-first contention: each real writer holds a ROW EXCLUSIVE table lock.
# Confirmation must fail NOWAIT with zero mutation, not approve an old snapshot.
scope_current_result="$(scope_resolve "$scope_selector_c")"
scope_current_policy="$(scope_policy_from_resolution "$scope_current_result")"
for scope_kind in variant product collection; do
  case "$scope_kind" in
    variant)
      scope_relation=product_variants
      scope_write="INSERT INTO product_variants(id,product_id,stock,price_cents) VALUES('$scope_variant_extra','$scope_product_a',100,1000);" ;;
    product)
      scope_relation=products
      scope_write="UPDATE products SET collection_id='$scope_collection_c' WHERE id='$scope_product_b';" ;;
    collection)
      scope_relation=store_collections
      scope_write="UPDATE store_collections SET title='Held collection edit' WHERE id='$scope_collection_c';" ;;
  esac
  scope_worker="scope_writer_$scope_kind"
  scope_expected="$(scope_revision)"
  scope_before="$(scope_state)"
  session_open "$scope_worker"
  session_send "$scope_worker" "BEGIN; $scope_write SELECT 'SCOPE_WRITER_HELD';"
  wait_marker "$scope_worker" SCOPE_WRITER_HELD
  assert_eq "$(q -c "SELECT EXISTS(SELECT 1 FROM pg_stat_activity a JOIN pg_locks l ON l.pid=a.pid
    WHERE a.datname=current_database() AND a.application_name='free_reward_qa_$scope_worker'
      AND a.state='idle in transaction' AND l.relation='public.$scope_relation'::regclass
      AND l.mode='RowExclusiveLock' AND l.granted);")" t 'catalog writer did not hold the expected real relation lock'
  scope_expect_error FREE_REWARD_SCOPE_CATALOG_BUSY "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_current_policy',repeat(md5('scope-busy-$scope_kind'),2));"
  session_send "$scope_worker" "ROLLBACK; SELECT 'SCOPE_WRITER_RELEASED';"
  wait_marker "$scope_worker" SCOPE_WRITER_RELEASED
  session_finish "$scope_worker"
  assert_eq "$(scope_state)" "$scope_before" 'rolled-back catalog writer or denied approval left mutation'
done
pass 'real collection/product/variant writers fence confirmation and release all locks on rollback'

# Confirmation-first contention proves a new variant cannot slip into the range
# after validation but before approval commit. Observe the writer actually wait.
scope_expected="$(scope_revision)"
scope_prior_audits="$(audit_count)"
session_open scope_confirm
session_send scope_confirm "BEGIN; $service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_current_policy',repeat(md5('scope-held-confirm'),2)); SELECT 'SCOPE_CONFIRM_HELD';"
wait_marker scope_confirm SCOPE_CONFIRM_HELD
session_open scope_insert
session_send scope_insert "INSERT INTO product_variants(id,product_id,stock,price_cents) VALUES('$scope_variant_extra','$scope_product_a',100,1000); SELECT 'SCOPE_INSERTED';"
scope_wait_relation scope_insert scope_confirm
assert_eq "$(q -c "SELECT count(*) FROM product_variants WHERE id='$scope_variant_extra';")" 0 'variant phantom became visible before confirmation committed'
session_send scope_confirm "COMMIT; SELECT 'SCOPE_CONFIRM_COMMITTED';"
wait_marker scope_confirm SCOPE_CONFIRM_COMMITTED
wait_marker scope_insert SCOPE_INSERTED
session_finish scope_insert
session_finish scope_confirm
assert_eq "$(audit_count)" "$((scope_prior_audits+1))" 'held confirmation did not write exactly one policy audit'
assert_eq "$(q -c "SELECT scope='$scope_current_policy'::jsonb->'scope' AND targets='$scope_current_policy'::jsonb->'targets'
  FROM commerce_free_reward_policies WHERE source_product_id='$src';")" t 'confirmed scope expanded when writer resumed'
claim_account "$scope_user_after" scope-after-commit-insert >/dev/null
scope_quote_check "$scope_user_after" available 100 "$scope_variant_a" "$scope_product_a"
scope_quote_check "$scope_user_after" ineligible_cart 0 "$scope_variant_extra" "$scope_product_a"
assert_eq "$(q -c "SELECT issued_scope='$scope_current_policy'::jsonb->'scope'
  FROM commerce_free_reward_grants WHERE user_id='$scope_user_after';")" t 'issuance after writer commit silently expanded policy'
pass 'observed relation-lock contention excludes a post-confirmation insert from policy and future grants'

# Role revocation cannot race a privileged approval. It is independent of
# catalog locking, so require the actor-specific busy/forbidden paths.
scope_expected="$(scope_revision)"
scope_before="$(scope_state)"
session_open scope_role_writer
session_send scope_role_writer "BEGIN; DELETE FROM user_roles WHERE user_id='$admin' AND role='admin'; SELECT 'SCOPE_ROLE_HELD';"
wait_marker scope_role_writer SCOPE_ROLE_HELD
scope_expect_error FREE_REWARD_ACTOR_BUSY "$service SELECT resolve_commerce_free_reward_scope_v1('$admin','$src','$scope_selector_c','MYR');"
scope_expect_error FREE_REWARD_ACTOR_BUSY "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_current_policy',repeat(md5('scope-role-busy'),2));"
session_send scope_role_writer "ROLLBACK; SELECT 'SCOPE_ROLE_RELEASED';"
wait_marker scope_role_writer SCOPE_ROLE_RELEASED
session_finish scope_role_writer
assert_eq "$(scope_state)" "$scope_before" 'role-lock refusal or rollback mutated approval state'
q -c "DELETE FROM user_roles WHERE user_id='$admin' AND role='admin';" >/dev/null
scope_expect_error FREE_REWARD_FORBIDDEN "$service SELECT resolve_commerce_free_reward_scope_v1('$admin','$src','$scope_selector_c','MYR');"
scope_expect_error FREE_REWARD_FORBIDDEN "$service SELECT configure_commerce_free_reward_v1('$admin','$src','$scope_expected','$scope_current_policy',repeat(md5('scope-role-revoked'),2));"
q -c "INSERT INTO user_roles(user_id,role) VALUES('$admin','admin');" >/dev/null
pass 'concurrent and completed admin revocation refuse resolution/approval without policy or audit mutation'

assert_eq "$(q -c "SELECT coalesce(jsonb_agg(to_jsonb(g)-'issued_scope' ORDER BY user_id),'[]')
  FROM commerce_free_reward_grants g WHERE user_id IN
    (SELECT (x->>'user_id')::uuid FROM jsonb_array_elements('$scope_legacy_grants'::jsonb) x);")" "$scope_legacy_grants" 'scope suite changed a pre-existing issued grant'
assert_eq "$(q -c "SELECT NOT EXISTS(SELECT 1 FROM commerce_free_reward_grants g WHERE issued_scope IS NOT NULL
  AND user_id IN (SELECT (x->>'user_id')::uuid FROM jsonb_array_elements('$scope_legacy_grants'::jsonb) x));")" t 'scope suite inferred legacy provenance'
assert_eq "$(grant_row "$scope_user_a")" "$scope_grant_a" 'scope suite changed the originally issued scoped grant'
pass 'legacy grants remain explicitly unscoped and issued scoped terms remain immutable through the suite'
