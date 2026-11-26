#!/usr/bin/env bash
# Source only from the wrapper after the unchanged reviewed event harness. No
# database URL, production connection, provider, mailer or browser activity.
if ! declare -F q >/dev/null || ! declare -F expect_error >/dev/null ||
  [[ "${db:-}" != omni_reward_events_qa_* ]]; then
  echo 'Source this only from the disposable event/receipt native wrapper.' >&2
  return 1 2>/dev/null || exit 1
fi
[[ -f supabase/migrations/20261127100900_omnicommerce_free_reward_receipt.sql ]] || fail 'receipt SQL dependency missing'
rr_start_checks=$checks
rr_authorities() {
  q -c "SELECT jsonb_build_object(
    'functions',(SELECT jsonb_agg(jsonb_build_array(p.oid::regprocedure::text,pg_get_functiondef(p.oid),p.proacl) ORDER BY p.oid::regprocedure::text)
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
      AND p.prokind IN ('f','p') AND p.proname<>'commerce_my_free_reward_receipt_v1'),
    'tables',(SELECT jsonb_agg(jsonb_build_array(c.relname,c.relacl,c.relrowsecurity,c.relforcerowsecurity) ORDER BY c.relname)
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','v')),
    'policies',(SELECT jsonb_agg(to_jsonb(p) ORDER BY schemaname,tablename,policyname) FROM pg_policies p WHERE schemaname='public'),
    'triggers',(SELECT jsonb_agg(pg_get_triggerdef(t.oid) ORDER BY t.oid) FROM pg_trigger t WHERE NOT t.tgisinternal));"
}
rr_read() {
  local task_user=$1 task_order=${2:-} order_sql=NULL before result
  [[ -z "$task_order" ]] || order_sql="'$task_order'::uuid"
  before="$(db_state)"
  result="$(q -c "BEGIN READ ONLY; SET ROLE authenticated; SET request.jwt.claim.role='authenticated';
    SET request.jwt.claim.sub='$task_user'; SELECT commerce_my_free_reward_receipt_v1($order_sql); COMMIT;")"
  assert_eq "$(db_state)" "$before" 'receipt read changed rows, grants, welcome ledger or canonical/consumer history'
  printf '%s\n' "$result"
}
rr_expect_unavailable() {
  local task_result
  task_result="$(rr_read "$1" "${2:-}")"
  assert_eq "$(q -c "SELECT '$task_result'::jsonb='{
    \"state\":\"unavailable\",\"cart_eligibility\":\"not_evaluated\"}'::jsonb;")" t 'unverified context was exposed as a grant or absence'
}
rr_status() {
  local task_user=$1 task_status=$2 task_result
  task_result="$(rr_read "$task_user")"
  assert_eq "$(q -c "SELECT ('$task_result'::jsonb->>'state')||'|'||('$task_result'::jsonb->>'status');")" \
    "grant|$task_status" 'current non-cart receipt state'
  assert_eq "$(q -c "$service SELECT commerce_free_reward_quote_v1('$task_user',NULL,NULL)->>'status';")" \
    "$task_status" 'receipt state diverged from the unchanged quote authority on a valid source'
}
rr_configure() {
  local task_policy=$1 task_label=$2 revision
  revision="$(q -c "SELECT coalesce((SELECT quote_literal(revision) FROM commerce_free_reward_policies WHERE source_product_id='$rr_source'),'NULL');")"
  q -c "$service SELECT configure_commerce_free_reward_v1('$admin','$rr_source',$revision,
    '$task_policy'::jsonb,repeat(md5('$task_label'),2));" >/dev/null
}

rr_before="$(db_state)"
rr_authorities_before="$(rr_authorities)"
q -f supabase/migrations/20261127100900_omnicommerce_free_reward_receipt.sql >/dev/null
assert_eq "$(db_state)" "$rr_before" 'receipt migration changed business or canonical data'
assert_eq "$(rr_authorities)" "$rr_authorities_before" 'receipt migration changed an existing function, ACL, RLS or trigger'
assert_eq "$(q -c "SELECT count(*) FROM pg_proc WHERE oid='commerce_my_free_reward_receipt_v1(uuid)'::regprocedure
 AND pronargs=1 AND prosecdef AND provolatile='s'
 AND has_function_privilege('authenticated',oid,'EXECUTE')
 AND NOT has_function_privilege('anon',oid,'EXECUTE') AND NOT has_function_privilege('service_role',oid,'EXECUTE');")" 1 'receipt RPC ACL or volatility is wrong'
pass 'receipt migration adds only a stable authenticated read and preserves all existing authorities/data'

rr_fixture_rows="$(q -c "SELECT label,gen_random_uuid() FROM unnest(ARRAY[
 'rr_actor','rr_other','rr_empty','rr_expired','rr_unusable','rr_source','rr_sv','rr_paid','rr_pv','rr_normal_order']) label;")"
while IFS='|' read -r label fixture_id; do declare "$label=$fixture_id"; done <<<"$rr_fixture_rows"
q -c "INSERT INTO auth.users VALUES('$rr_actor'),('$rr_other'),('$rr_empty'),('$rr_expired'),('$rr_unusable');
 INSERT INTO products(id,billing_model,product_kind,price_cents,free_claim_limit) VALUES
 ('$rr_source','free','physical',0,8),('$rr_paid','one_time','physical',1000,1);
 INSERT INTO product_variants(id,product_id,stock,price_cents)
 VALUES('$rr_sv','$rr_source',100,0),('$rr_pv','$rr_paid',100,1000);" >/dev/null
rr_resolved="$(q -c "$service SELECT resolve_commerce_free_reward_scope_v1('$admin','$rr_source',
 jsonb_build_object('version',1,'product_ids',jsonb_build_array('$rr_paid'::text),'collection_ids','[]'::jsonb),'MYR');")"
rr_policy="$(q -c "SELECT jsonb_build_object('enabled',true,'percent',10,'expiry_days',30,'currency','MYR',
 'min_margin_bps',1000,'targets',jsonb_build_array(jsonb_build_object('variant_id','$rr_pv','unit_cost_cents',500)),
 'cost_evidence','Receipt fixture approved cost','scope','$rr_resolved'::jsonb->'scope');")"
rr_configure "$rr_policy" receipt-original-policy
# Simulate losing the claim transport response; the authenticated receipt read
# must still recover the actual grant, original source order and issue time.
claim_account "$rr_actor" "$rr_source" "$rr_sv" receipt-actor-first >/dev/null
claim_account "$rr_other" "$rr_source" "$rr_sv" receipt-other-first >/dev/null
claim_account "$rr_unusable" "$rr_source" "$rr_sv" receipt-unusable-source >/dev/null
rr_claim="$(q -c "SELECT id FROM free_claims WHERE idempotency_key='receipt-actor-first';")"
rr_order="$(q -c "SELECT order_id FROM free_claims WHERE id='$rr_claim';")"
rr_other_order="$(q -c "SELECT order_id FROM free_claims WHERE idempotency_key='receipt-other-first';")"
rr_original_grant="$(grant_row "$rr_actor")"
rr_account_receipt="$(rr_read "$rr_actor")"
assert_eq "$(q -c "SELECT '$rr_account_receipt'::jsonb=jsonb_build_object(
 'state','grant','status','available','grant_id',g.id,'source_claim_id',g.source_claim_id,
 'source_order_id',f.order_id,'source_product_id',g.source_product_id,'issued_at',g.issued_at,'expires_at',g.expires_at,
 'percent',g.percent,'code','IFR-'||upper(replace(g.id::text,'-','')),'currency',g.currency,'policy_revision',g.policy_revision,
 'claim_order_id',NULL,'claim_relation','not_requested','cart_eligibility','not_evaluated')
 FROM commerce_free_reward_grants g JOIN free_claims f ON f.id=g.source_claim_id WHERE g.user_id='$rr_actor';")" t \
 'receipt did not project the actual immutable grant exactly'
assert_eq "$(q -c "SELECT issued_scope IS NOT NULL FROM commerce_free_reward_grants WHERE user_id='$rr_actor';")" t 'fixture must exercise a genuinely scoped issued grant'
pass 'lost-response own-account read recovers the exact issued public terms and verified source order'

rr_same="$(rr_read "$rr_actor" "$rr_order")"
assert_eq "$(q -c "SELECT ('$rr_same'::jsonb->>'claim_relation')='source_claim'
 AND ('$rr_same'::jsonb->>'source_order_id')='$rr_order' AND ('$rr_same'::jsonb->>'source_claim_id')='$rr_claim';")" t 'true source claim relation'
rr_before="$(db_state)"
claim_account "$rr_actor" "$rr_source" "$rr_sv" receipt-actor-first >/dev/null
assert_eq "$(db_state)" "$rr_before" 'claim retry mutated source grant or history'
assert_eq "$(rr_read "$rr_actor" "$rr_order")" "$rr_same" 'claim replay altered or reissued receipt'
claim_account "$rr_actor" "$rr_source" "$rr_sv" receipt-actor-second >/dev/null
rr_second_order="$(q -c "SELECT order_id FROM free_claims WHERE idempotency_key='receipt-actor-second';")"
rr_second="$(rr_read "$rr_actor" "$rr_second_order")"
assert_eq "$(q -c "SELECT ('$rr_second'::jsonb->>'claim_relation')='other_claim'
 AND ('$rr_second'::jsonb->>'source_order_id')='$rr_order'
 AND ('$rr_second'::jsonb->>'claim_order_id')='$rr_second_order';")" t 'existing grant was presented as newly earned by a different claim'
assert_eq "$(grant_row "$rr_actor")" "$rr_original_grant" 'second claim changed the issued grant'
pass 'source-claim replay stays source-bound while a second actual claim identifies an existing grant'

rr_expect_unavailable "$rr_actor" "$rr_other_order"
rr_expect_unavailable "$rr_other" "$rr_order"
rr_expect_unavailable "$rr_empty" "$rr_order"
rr_expect_unavailable "$rr_actor" "$(q -c 'SELECT gen_random_uuid();')"
rr_guest_order="$(q -c "SELECT order_id FROM free_claims WHERE idempotency_key='event-guest';")"
rr_expect_unavailable "$rr_actor" "$rr_guest_order"
q -c "INSERT INTO orders(id,user_id,status,payment_mode,total_cents,subtotal_cents,shipping_cents)
 VALUES('$rr_normal_order','$rr_actor','pending','sandbox',1000,1000,0);" >/dev/null
rr_expect_unavailable "$rr_actor" "$rr_normal_order"
q -c "DELETE FROM orders WHERE id='$rr_normal_order';" >/dev/null
pass 'foreign, unknown, guest and non-claim order hints yield only unavailable without account/source leakage'

for role in anon service_role; do
  expect_error '42501|permission denied' "SET ROLE $role; SET request.jwt.claim.role='$role';
    SET request.jwt.claim.sub='$rr_actor'; SELECT commerce_my_free_reward_receipt_v1(NULL);"
done
expect_error FREE_REWARD_RECEIPT_FORBIDDEN "SET ROLE authenticated; SET request.jwt.claim.role='authenticated';
 SET request.jwt.claim.sub=''; SELECT commerce_my_free_reward_receipt_v1(NULL);"
expect_error FREE_REWARD_RECEIPT_FORBIDDEN "SET ROLE authenticated; SET request.jwt.claim.role='service_role';
 SET request.jwt.claim.sub='$rr_actor'; SELECT commerce_my_free_reward_receipt_v1(NULL);"
expect_error '42501|permission denied' "SET ROLE authenticated; SELECT * FROM commerce_free_reward_grants;"
expect_error '42883|does not exist' "SET ROLE authenticated; SET request.jwt.claim.role='authenticated';
 SET request.jwt.claim.sub='$rr_actor'; SELECT commerce_my_free_reward_receipt_v1(p_user=>'$rr_other'::uuid);"
pass 'JWT role and subject are mandatory; neither service-role execution nor actor override/private-table access is added'

rr_none="$(rr_read "$rr_empty")"
assert_eq "$(q -c "SELECT '$rr_none'::jsonb='{
 \"state\":\"none\",\"claim_order_id\":null,\"cart_eligibility\":\"not_evaluated\"}'::jsonb;")" t 'verified account absence was not explicit'
rr_changed_policy="$(q -c "SELECT jsonb_set(jsonb_set(jsonb_set('$rr_policy'::jsonb,
 '{enabled}','false'),'{percent}','5'),'{expiry_days}','7');")"
rr_configure "$rr_changed_policy" receipt-policy-edited-disabled
assert_eq "$(rr_read "$rr_actor")" "$rr_account_receipt" 'merchant edits changed an issued receipt'
assert_eq "$(grant_row "$rr_actor")" "$rr_original_grant" 'merchant edits changed original scope/cost/terms'
claim_account "$rr_empty" "$rr_source" "$rr_sv" receipt-no-grant >/dev/null
rr_no_grant_order="$(q -c "SELECT order_id FROM free_claims WHERE idempotency_key='receipt-no-grant';")"
rr_none="$(rr_read "$rr_empty" "$rr_no_grant_order")"
assert_eq "$(q -c "SELECT '$rr_none'::jsonb=jsonb_build_object('state','none','claim_order_id','$rr_no_grant_order'::uuid,
 'cart_eligibility','not_evaluated');")" t 'a successful disabled-policy claim fabricated a reward receipt'
pass 'verified none stays distinct from unavailable; policy edits preserve issued terms and disable only future issuance'

# These ledger/order rows are state-classification fixtures. Existing native
# suites separately test the real reserve/consume/refund business operations.
for pair in pending:reserved pending_review:reserved paid:redeemed refund_requested:redeemed refunded:redeemed failed:reservation_review; do
  rr_order_status=${pair%%:*}; rr_expected_status=${pair#*:}
  rr_ledger_order="$(q -c 'SELECT gen_random_uuid();')"
  q -c "INSERT INTO orders(id,user_id,status,payment_mode,total_cents,subtotal_cents,shipping_cents)
   VALUES('$rr_ledger_order','$rr_actor','$rr_order_status','sandbox',1000,1000,0);
   INSERT INTO commerce_welcome_claims(user_id,order_id) VALUES('$rr_actor','$rr_ledger_order');" >/dev/null
  rr_status "$rr_actor" "$rr_expected_status"
  q -c "DELETE FROM commerce_welcome_claims WHERE user_id='$rr_actor'; DELETE FROM orders WHERE id='$rr_ledger_order';" >/dev/null
done
rr_status "$rr_actor" available
pass 'reserved, redeemed and review states match the shared welcome authority without claiming cart eligibility'

q -c "INSERT INTO orders(id,user_id,status,payment_mode,total_cents,subtotal_cents,shipping_cents)
 VALUES('$rr_normal_order','$rr_actor','paid','sandbox',1000,1000,0);" >/dev/null
rr_status "$rr_actor" not_first_purchase
q -c "DELETE FROM orders WHERE id='$rr_normal_order';
 UPDATE orders SET status='pending' WHERE id=(SELECT order_id FROM free_claims WHERE idempotency_key='receipt-unusable-source');" >/dev/null
rr_status "$rr_unusable" source_unavailable
rr_status "$rr_actor" available
pass 'blocking paid history and unusable source status never become an available purchase promise'

# Historical expired terms are a direct fixture INSERT, not a live grant path or
# a production backfill. The immutable UPDATE guard remains enabled throughout.
claim_account "$rr_expired" "$rr_source" "$rr_sv" receipt-expired-source >/dev/null
q -c "INSERT INTO commerce_free_reward_grants(user_id,source_claim_id,source_product_id,policy_revision,
 issued_targets,issued_min_margin_bps,percent,currency,issued_at,expires_at,issued_scope)
 SELECT '$rr_expired',f.id,g.source_product_id,g.policy_revision,g.issued_targets,g.issued_min_margin_bps,
 g.percent,g.currency,clock_timestamp()-interval '31 days',clock_timestamp()-interval '1 day',g.issued_scope
 FROM commerce_free_reward_grants g CROSS JOIN free_claims f
 WHERE g.user_id='$rr_actor' AND f.idempotency_key='receipt-expired-source';" >/dev/null
rr_status "$rr_expired" expired
pass 'historical expired issued terms remain expired without current-policy repair or lifetime extension'

q -c "UPDATE free_claims SET user_id='$rr_other' WHERE id='$rr_claim';" >/dev/null
rr_expect_unavailable "$rr_actor"
q -c "UPDATE free_claims SET user_id='$rr_actor',product_id='$rr_paid' WHERE id='$rr_claim';" >/dev/null
rr_expect_unavailable "$rr_actor"
q -c "UPDATE free_claims SET product_id='$rr_source' WHERE id='$rr_claim';
 UPDATE orders SET user_id='$rr_other' WHERE id='$rr_order';" >/dev/null
rr_expect_unavailable "$rr_actor"
q -c "UPDATE orders SET user_id='$rr_actor' WHERE id='$rr_order';
 UPDATE free_claims SET order_id='$rr_second_order' WHERE id='$rr_claim';" >/dev/null
rr_expect_unavailable "$rr_actor"
rr_expect_unavailable "$rr_actor" "$rr_second_order"
q -c "UPDATE free_claims SET order_id='$rr_order' WHERE id='$rr_claim';" >/dev/null
assert_eq "$(rr_read "$rr_actor")" "$rr_account_receipt" 'restored authoritative source does not recover the original receipt'
pass 'contradictory holder/product/order or ambiguous claim binding yields unavailable without inferred provenance'

rr_other_receipt="$(rr_read "$rr_other")"
assert_eq "$(q -c "SELECT ('$rr_other_receipt'::jsonb->>'source_order_id')='$rr_other_order'
 AND ('$rr_other_receipt'::jsonb->>'grant_id')<>(SELECT id::text FROM commerce_free_reward_grants WHERE user_id='$rr_actor');")" t \
 'authenticated subject did not isolate its own grant'
assert_eq "$(q -c "SELECT NOT ('$rr_other_receipt'::jsonb ?| ARRAY[
 'user_id','email','email_hash','guest_token','issued_targets','targets','issued_scope','scope','cost_evidence',
 'unit_cost_cents','issued_min_margin_bps','amount_cents','effective_policy_revision']);")" t 'receipt exposed private terms or cart-quote fields'
assert_eq "$(grant_row "$rr_actor")" "$rr_original_grant" 'receipt work changed the issued grant'
pass 'different authenticated accounts receive only their own exact public grant projection with private provenance/costs omitted'

echo "Own-account receipt additions passed: $((checks-rr_start_checks))"
