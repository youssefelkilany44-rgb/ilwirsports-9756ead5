#!/usr/bin/env bash
# Actual Agent02 producer + Agent04 consumer/source/skill fences, disposable PostgreSQL.
set -euo pipefail
[[ "${ILWIR_ISOLATED_PG_APPROVED:-}" = "1" ]] || { echo 'Explicit isolated PostgreSQL runner approval required' >&2; exit 2; }
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_article_skills_$$"
createdb "$db"
tmp="$(mktemp -d)"
trap 'dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q(){ psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
SQL
q -f src/test/fixtures/omnicommerce-event-native-bootstrap.sql >/dev/null
q <<'SQL'
ALTER TABLE store_audit_log ADD COLUMN created_at timestamptz DEFAULT now();
ALTER TABLE products ADD COLUMN description text,ADD COLUMN thumb_url text,ADD COLUMN primary_media text,ADD COLUMN early_access_until timestamptz;
ALTER TABLE product_images ADD COLUMN position int;
ALTER TABLE product_variants ADD COLUMN size text,ADD COLUMN package_id uuid;
ALTER TABLE product_packages ADD COLUMN title text;
CREATE TABLE articles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,updated_at timestamptz NOT NULL,status text NOT NULL,slug text,metadata jsonb,body_md text,title text,hero_url text,faq jsonb,published_at timestamptz);
CREATE TABLE article_agent_memory(topic_key text PRIMARY KEY,kind text,state text,source_ids jsonb,last_action text,last_reason text,checked_at timestamptz,next_review_at timestamptz);
CREATE TABLE article_agent_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),run_day date,kind text,slot int,status text,detail text,finished_at timestamptz,UNIQUE(run_day,kind,slot));
SQL
q -f supabase/migrations/20261124102700_omnicommerce_article_product_event_receipts.sql >/dev/null
q -f supabase/migrations/20261124183050_omnicommerce_workflows.sql >/dev/null
q -f supabase/migrations/20261124183100_omnicommerce_article_backfill_receipts.sql >/dev/null
q -f supabase/migrations/20261124223200_omnicommerce_canonical_event_producer.sql >/dev/null
q -f supabase/migrations/20261124223300_omnicommerce_canonical_event_consumer.sql >/dev/null
q -f supabase/migrations/20261124223600_omnicommerce_article_source_fence.sql >/dev/null
q -f supabase/migrations/20261124223900_omnicommerce_article_skill_receipts.sql >/dev/null
q -c "UPDATE omni_article_skill_policy SET enabled=true WHERE id" >/dev/null
a=00000000-0000-4000-8000-000000000001
b=00000000-0000-4000-8000-000000000002
p=00000000-0000-4000-8000-000000000003
m=00000000-0000-4000-8000-000000000004
v=2026-11-24T01:00:00Z
photo=https://example.com/kit.jpg
f=$(printf 'a%.0s' {1..64})
q -c "INSERT INTO products(id,product_kind,status,is_active,catalog_visible,price_cents,currency,title,slug,description,updated_at,thumb_url) VALUES ('$p','physical','draft',false,false,1000,'MYR','Kit','kit',repeat('facts ',40),now(),'$photo'); UPDATE products SET status='published',is_active=true,catalog_visible=true WHERE id='$p'; INSERT INTO product_images VALUES ('$m','$p','$photo',0);" >/dev/null
dispatch(){
 q -c "SELECT (x->>'event_id')||' '||(x->>'lease_token') FROM jsonb_array_elements(omni_growth_claim_events(20)->'claims') x" | while read -r eid tok; do
 q -c "SELECT omni_growth_dispatch_event('$eid','$tok')->>'state'" >/dev/null
 done
}
dispatch
binding="$(q -c "SELECT omni_article_source_binding('$p')")"
s="$(q -c "SELECT omni_article_source_binding('$p')->>'fingerprint'")"
test "${#s}" = 64
q -c "INSERT INTO articles(id,product_id,updated_at,status,slug,metadata,body_md,title,hero_url,faq) VALUES ('$a','$p','$v','draft','kit-guide',jsonb_build_object('auto',true,'article_agent','product','source_binding_required',true,'source_binding','$binding'::jsonb),repeat('practical guidance ',160)||'[Product](/product/kit)','title','$photo','[]'),('$b','$p','$v','draft','manual-guide',jsonb_build_object('auto',true,'article_agent','product','manual_lock',true,'source_binding','$binding'::jsonb),'manual','title','$photo','[]')" >/dev/null
report="{\"fingerprint\":\"$f\",\"version\":\"1.0.0\",\"pass\":true,\"results\":[{\"name\":\"product_fact_check\",\"version\":\"1.0.0\",\"pass\":true},{\"name\":\"editorial_originality\",\"version\":\"1.0.0\",\"pass\":true},{\"name\":\"source_and_link_check\",\"version\":\"1.0.0\",\"pass\":true}]}"
enqueue="SELECT omni_article_skill_enqueue('$a','$v','$f','$s','$report'::jsonb)"
if q -c "SELECT omni_article_skill_enqueue('$a','$v','$f','$s','{\"fingerprint\":\"$f\",\"version\":\"1.0.0\",\"pass\":true}')" >"$tmp/invalid" 2>&1; then exit 1; fi
grep -q invalid_skill_report "$tmp/invalid"
test "$(q -c "$enqueue->>'state'")" = queued
test "$(q -c "$enqueue->>'state'")" = queued
test "$(q -c "SELECT count(*) FROM article_skill_receipts")" = 1
bad=$(printf 'd%.0s' {1..64})
q -c "UPDATE articles SET body_md='short' WHERE id='$a'" >/dev/null
badreport="${report//$f/$bad}"
test "$(q -c "SELECT omni_article_skill_enqueue('$a','$v','$bad','$s','$badreport'::jsonb)->>'state'")" = blocked
q -c "UPDATE articles SET body_md=repeat('practical guidance ',160)||'[Product](/product/kit)' WHERE id='$a'" >/dev/null
if q -c "UPDATE articles SET status='published',published_at=now(),metadata=(metadata-'article_skill_review_required')||jsonb_build_object('autopilot_status','published','indexable',true) WHERE id='$a'" >"$tmp/bypass" 2>&1; then exit 1; fi
grep -q article_skill_publication_gate_failed "$tmp/bypass"
test "$(q -c "SELECT omni_article_skill_enqueue('$b','$v','$f','$s','$report'::jsonb)->>'state'")" = stale
id="$(q -c "$enqueue->>'id'")"
# Real independent connections: one claim only.
q -c "SELECT omni_article_skill_claim()->>'lease_token'" >"$tmp/c1" & c1=$!
q -c "SELECT omni_article_skill_claim()->>'lease_token'" >"$tmp/c2" & c2=$!
wait "$c1"; wait "$c2"
token="$(cat "$tmp/c1" "$tmp/c2" | grep -E '^[0-9a-f-]{36}$')"
test "${#token}" = 36
test "$(q -c "SELECT omni_article_skill_claim() IS NULL")" = t
pub="UPDATE articles SET status='published',published_at=now(),metadata=metadata||jsonb_build_object('autopilot_status','published','indexable',true,'article_skill_review_required',true,'article_skill_receipt_id','$id') WHERE id='$a'"
if q -c "$pub" >"$tmp/blocked" 2>&1; then exit 1; fi
grep -q article_skill_publication_gate_failed "$tmp/blocked"
if q -c "SELECT omni_article_skill_finish('$id','$token','passed','{\"score\":89,\"critical\":[],\"quality\":[],\"kind\":\"separate_model_review\",\"model\":\"google/gemini-2.5-flash\"}')" >"$tmp/score" 2>&1; then exit 1; fi
grep -q skill_review_gate_failed "$tmp/score"
verdict='{"score":95,"critical":[],"quality":[],"kind":"separate_model_review","model":"google/gemini-2.5-flash"}'
# Actual source revision changes while the model is running: receipt becomes stale.
q -c "UPDATE product_images SET url='https://example.com/new.jpg' WHERE id='$m'" >/dev/null
dispatch
test "$(q -c "SELECT omni_article_skill_finish('$id','$token','passed','$verdict')->>'state'")" = stale
if q -c "SELECT omni_article_skill_finish('$id','$token','passed','{}')" >"$tmp/duplicate" 2>&1; then exit 1; fi
grep -q skill_review_lease_lost "$tmp/duplicate"
# Fresh revision, following-day budget fixture. Never reuse a claimed slot.
q -c "UPDATE article_agent_runs SET run_day=run_day-1 WHERE id=(SELECT budget_run_id FROM article_skill_receipts WHERE id='$id')" >/dev/null
binding="$(q -c "SELECT omni_article_source_binding('$p')")"
s="$(q -c "SELECT omni_article_source_binding('$p')->>'fingerprint'")"
v=2026-11-24T02:00:00Z
f2=$(printf 'c%.0s' {1..64})
report="${report//$f/$f2}"
q -c "UPDATE articles SET updated_at='$v',metadata=jsonb_set(metadata,'{source_binding}','$binding'::jsonb),hero_url='https://example.com/new.jpg' WHERE id='$a'" >/dev/null
id="$(q -c "SELECT omni_article_skill_enqueue('$a','$v','$f2','$s','$report'::jsonb)->>'id'")"
token="$(q -c "SELECT omni_article_skill_claim()->>'lease_token'")"
test "$(q -c "SELECT omni_article_skill_finish('$id','$token','passed','$verdict')->>'state'")" = passed
pub="UPDATE articles SET status='published',published_at=now(),metadata=metadata||jsonb_build_object('autopilot_status','published','indexable',true,'article_skill_review_required',true,'article_skill_receipt_id','$id') WHERE id='$a'"
if q -c "UPDATE articles SET body_md='changed',status='published',published_at=now(),metadata=metadata||jsonb_build_object('autopilot_status','published','indexable',true,'article_skill_review_required',true,'article_skill_receipt_id','$id') WHERE id='$a'" >"$tmp/changed" 2>&1; then exit 1; fi
grep -q article_skill_publication_gate_failed "$tmp/changed"
q -c "BEGIN; $pub; ROLLBACK;" >/dev/null
test "$(q -c "SELECT status FROM articles WHERE id='$a'")" = draft
q -c "$pub" >/dev/null
test "$(q -c "SELECT count(*) FROM article_product_publication_receipts WHERE article_id='$a' AND source_fingerprint='$s'")" = 1
test "$(q -c "SELECT count(*) FROM article_agent_runs WHERE status='completed'")" = 1
if q -c "SET ROLE authenticated; SELECT omni_article_skill_claim()" >"$tmp/acl" 2>&1; then exit 1; fi
grep -q 'permission denied' "$tmp/acl"
echo 'PASS actual producer/consumer/source/skill receipt: exact replay, manual protection, two connections, daily budget, stale source, review lease, threshold, changed body guard, rollback, CMS receipt, ACL'
