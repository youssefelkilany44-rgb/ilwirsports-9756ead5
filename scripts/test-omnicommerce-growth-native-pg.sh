#!/usr/bin/env bash
# Disposable local PostgreSQL only. No provider credentials or production connections.
set -euo pipefail
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_growth_test_$$"
createdb "$db"
tmp="$(mktemp -d)"
trap 'dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
p=(psql -X -v ON_ERROR_STOP=1 -At -d "$db")
"${p[@]}" <<'SQL'
DO $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE TABLE products(id uuid PRIMARY KEY,status text,is_active bool,catalog_visible bool,archived_at timestamptz);
CREATE TABLE article_product_event_receipts(event_id uuid PRIMARY KEY,product_id uuid,consumed_at timestamptz,outcome text);
CREATE TABLE store_audit_log(id uuid PRIMARY KEY,entity_id uuid,entity text,action text,created_at timestamptz);
INSERT INTO products VALUES(gen_random_uuid(),'published',true,true,null);
SQL
"${p[@]}" -f supabase/migrations/20261124183050_omnicommerce_workflows.sql >/dev/null
actor=11111111-1111-4111-8111-111111111111
w=$("${p[@]}" -c "SELECT omni_workflow_control('$actor','create',jsonb_build_object('request_id',gen_random_uuid(),'name','Native rollback','trigger','daily','condition','always','actions',jsonb_build_array('catalog_snapshot')))->>'id'")
"${p[@]}" -c "SELECT omni_workflow_control('$actor','test',jsonb_build_object('request_id',gen_random_uuid(),'id','$w','version',1))" >/dev/null
PGAPPNAME=omni_growth_worker_a "${p[@]}" -c "BEGIN; SELECT omni_workflow_tick(20); SELECT pg_sleep(4); ROLLBACK;" >"$tmp/a" &
a=$!
for i in $(seq 1 60); do
  if [ "$("${p[@]}" -c "SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND application_name='omni_growth_worker_a' AND wait_event='PgSleep'")" = 1 ]; then break; fi
  sleep 0.1
done
test "$("${p[@]}" -c "SELECT omni_workflow_tick(20)->>'state'")" = busy
wait "$a"
test "$("${p[@]}" -c "SELECT state FROM omni_workflow_runs WHERE workflow_id='$w'")" = queued
test "$("${p[@]}" -c "SELECT count(*) FROM omni_workflow_day_usage")" = 0
test "$("${p[@]}" -c "SELECT omni_workflow_tick(20)->>'completed'")" = 1
test "$("${p[@]}" -c "SELECT omni_workflow_tick(20)->>'completed'")" = 0
test "$("${p[@]}" -c "SELECT attempts FROM omni_workflow_day_usage")" = 1
test "$("${p[@]}" -c "SELECT has_function_privilege('authenticated','public.omni_workflow_tick(integer)','EXECUTE')")" = f
echo 'PASS: independent sessions, busy lock, rollback, re-execution, one receipt, durable quota, permission denial'
