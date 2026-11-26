#!/usr/bin/env bash
# Local disposable PostgreSQL. Actual integrated migration files, never production.
set -euo pipefail
# Dedicated disposable local PostgreSQL only.
[[ "${ILWIR_ISOLATED_PG_APPROVED:-}" = "1" ]] || { echo 'Explicit isolated PostgreSQL runner approval required' >&2; exit 2; }
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_integrated_${BASHPID}_$(date +%s)"
createdb "$db"
trap 'dropdb --if-exists "$db"' EXIT
q(){ psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
# Exercise the actual worker privilege boundary, not the fixture owner.
worker_q(){ q -q -c "SET ROLE service_role" -c "$1"; }
q <<'SQL' >/dev/null
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $$;
SQL
q -f src/test/fixtures/omnicommerce-event-native-bootstrap.sql >/dev/null
q <<'SQL' >/dev/null
ALTER TABLE products ADD COLUMN early_access_until timestamptz;
ALTER TABLE store_audit_log ADD COLUMN created_at timestamptz DEFAULT now();
CREATE TABLE user_roles(user_id uuid,role text);
INSERT INTO user_roles VALUES ('11111111-1111-4111-8111-111111111111','admin');
CREATE TABLE article_agent_memory(topic_key text PRIMARY KEY,kind text,state text,source_ids jsonb,last_action text,last_reason text);
CREATE TABLE articles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,status text);
SQL
for f in 20261124102700_omnicommerce_article_product_event_receipts 20261124183050_omnicommerce_workflows 20261124223200_omnicommerce_canonical_event_producer 20261124223300_omnicommerce_canonical_event_consumer; do q -f "supabase/migrations/$f.sql" >/dev/null; done
test "$(worker_q 'SELECT current_user')" = service_role
for fn in 'omni_growth_claim_events(integer)' 'omni_growth_dispatch_event(uuid,uuid)' 'omni_workflow_control(uuid,text,jsonb)' 'omni_workflow_tick(integer,boolean,boolean)'; do
  test "$(q -c "SELECT has_function_privilege('service_role','public.$fn','EXECUTE')")" = t
  for role in anon authenticated; do
    test "$(q -c "SELECT has_function_privilege('$role','public.$fn','EXECUTE')")" = f
  done
done
actor=11111111-1111-4111-8111-111111111111
p=22222222-2222-4222-8222-222222222222
w=$(worker_q "SELECT omni_workflow_control('$actor','create',jsonb_build_object('request_id',gen_random_uuid(),'name','Integrated publication','trigger','product.published','condition','product_public','actions',jsonb_build_array('catalog_snapshot')))->>'id'")
test -n "$w"
worker_q "SELECT omni_workflow_control('$actor','activate',jsonb_build_object('request_id',gen_random_uuid(),'id','$w','version',1))" >/dev/null
q -c "INSERT INTO products(id,product_kind,status,is_active,catalog_visible,price_cents,currency,title,slug) VALUES ('$p','physical','draft',false,false,1000,'MYR','fixture','fixture')" >/dev/null
q -c "UPDATE products SET status='published',is_active=true,catalog_visible=true WHERE id='$p'" >/dev/null
test "$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE event_type='product.published'")" = 1
ev=$(q -c "SELECT event_id FROM store_omni_events_v1 WHERE event_type='product.published'")
lease=$(worker_q "SELECT x->>'lease_token' FROM jsonb_array_elements(omni_growth_claim_events(20)->'claims') x WHERE x->>'event_id'='$ev'")
test -n "$ev" && test -n "$lease"
test "$(worker_q "SELECT omni_growth_dispatch_event('$ev','$lease')->>'state'")" = completed
test "$(worker_q "SELECT omni_growth_dispatch_event('$ev','$lease')->>'state'")" = lease_lost
test "$(q -c "SELECT count(*) FROM article_agent_memory WHERE topic_key='product:$p'")" = 1
test "$(q -c "SELECT count(*) FROM omni_workflow_runs WHERE workflow_id='$w'")" = 1
test "$(worker_q "SELECT omni_workflow_tick(20,false,false)->>'completed'")" = 0
test "$(worker_q "SELECT omni_workflow_tick(20,false,true)->>'completed'")" = 1
test "$(worker_q "SELECT omni_workflow_tick(20,false,true)->>'completed'")" = 0
before=$(q -c 'SELECT count(*) FROM store_omni_events_v1')
q -c "BEGIN; UPDATE products SET price_cents=2000 WHERE id='$p'; ROLLBACK" >/dev/null
test "$(q -c 'SELECT count(*) FROM store_omni_events_v1')" = "$before"
test "$(q -c "SELECT has_function_privilege('authenticated','public.omni_growth_claim_events(integer)','EXECUTE')")" = f
echo 'PASS integrated actual producer -> claim -> dispatch -> article research and workflow; replay, rollback, service_role execution and anon/authenticated permission denial'
