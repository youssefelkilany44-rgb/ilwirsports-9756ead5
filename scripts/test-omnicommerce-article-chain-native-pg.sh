#!/usr/bin/env bash
# Real Agent02 producer SQL + Agent04 consumer and source fence on disposable native PostgreSQL.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
producer="${1:-/mnt/d/app/ilwir-omnicommerce-02}"
db="omni_article_chain_$$"
createdb "$db"
tmp="$(mktemp -d)"
trap 'dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q() { psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q <<'SQL'
DO $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
SQL
q -f "$producer/src/test/fixtures/omnicommerce-event-native-bootstrap.sql" >/dev/null
q <<'SQL'
ALTER TABLE store_audit_log ADD COLUMN created_at timestamptz DEFAULT now();
ALTER TABLE products ADD COLUMN slug text,ADD COLUMN description text,ADD COLUMN thumb_url text,ADD COLUMN primary_media text,ADD COLUMN early_access_until timestamptz;
ALTER TABLE product_images ADD COLUMN position int;
ALTER TABLE product_variants ADD COLUMN size text,ADD COLUMN package_id uuid;
ALTER TABLE product_packages ADD COLUMN title text;
CREATE TABLE articles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,status text,slug text,published_at timestamptz,metadata jsonb,hero_url text,title text DEFAULT 'Kit guide');
CREATE TABLE article_agent_memory(topic_key text PRIMARY KEY,kind text,state text,source_ids jsonb,last_action text,last_reason text,checked_at timestamptz,next_review_at timestamptz);
SQL
q -f supabase/migrations/20261124102700_omnicommerce_article_product_event_receipts.sql >/dev/null
q -f supabase/migrations/20261124183050_omnicommerce_workflows.sql >/dev/null
q -f supabase/migrations/20261124183100_omnicommerce_article_backfill_receipts.sql >/dev/null
q -f "$producer/docs/agentic/omnicommerce/canonical-event-producer-candidate.sql" >/dev/null
q -f specs/omnicommerce-agent04-growth/canonical-consumer.sql >/dev/null
q -f specs/omnicommerce-agent04-growth/article-source-fence.sql >/dev/null
p=00000000-0000-4000-8000-000000000001
a=00000000-0000-4000-8000-000000000002
m=00000000-0000-4000-8000-000000000003
photo=https://example.com/kit.jpg
q -c "INSERT INTO products(id,product_kind,status,is_active,catalog_visible,price_cents,currency,title,slug,description,updated_at,thumb_url) VALUES ('$p','physical','draft',false,false,1000,'MYR','Kit','kit',repeat('facts ',40),now(),'$photo'); UPDATE products SET status='published',is_active=true,catalog_visible=true WHERE id='$p'; INSERT INTO product_images VALUES ('$m','$p','$photo',0);" >/dev/null
test "$(q -c "SELECT omni_article_source_binding('$p') IS NULL")" = t
dispatch() {
 q -c "SELECT (x->>'event_id')||' '||(x->>'lease_token') FROM jsonb_array_elements(omni_growth_claim_events(20)->'claims') x" | while read -r eid tok; do
  q -c "SELECT omni_growth_dispatch_event('$eid','$tok')->>'state'" >/dev/null
 done
}
dispatch
b="$(q -c "SELECT omni_article_source_binding('$p')")"
test -n "$b"
q -c "INSERT INTO articles(id,product_id,status,slug,published_at,metadata,hero_url) VALUES ('$a','$p','draft','kit-guide',null,jsonb_build_object('auto',true,'article_agent','product','indexable',false,'source_binding_required',true,'source_binding','$b'::jsonb),'$photo')" >/dev/null
if q -c "INSERT INTO articles(product_id,status,slug,metadata) VALUES ('$p','draft','duplicate',jsonb_build_object('auto',true,'article_agent','product','source_binding_required',true))" >"$tmp/duplicate" 2>&1; then exit 1; fi
grep -q article_product_duplicate "$tmp/duplicate"
q -c "UPDATE product_images SET url='https://example.com/changed.jpg' WHERE id='$m'" >/dev/null
dispatch
if q -c "UPDATE articles SET status='published',published_at=now(),metadata=metadata||'{\"autopilot_status\":\"published\",\"indexable\":true}' WHERE id='$a'" >"$tmp/stale" 2>&1; then exit 1; fi
grep -q article_bound_source_changed "$tmp/stale"
test "$(q -c 'SELECT count(*) FROM article_product_publication_receipts')" = 0
b="$(q -c "SELECT omni_article_source_binding('$p')")"
q -c "UPDATE articles SET metadata=jsonb_set(metadata,'{source_binding}','$b'::jsonb),hero_url='https://example.com/changed.jpg' WHERE id='$a'" >/dev/null
q -c "BEGIN; UPDATE articles SET status='published',published_at=now(),metadata=metadata||'{\"autopilot_status\":\"published\",\"indexable\":true}' WHERE id='$a'; ROLLBACK;" >/dev/null
test "$(q -c 'SELECT count(*) FROM article_product_publication_receipts')" = 0
q -c "UPDATE articles SET status='published',published_at=now(),metadata=metadata||'{\"autopilot_status\":\"published\",\"indexable\":true}' WHERE id='$a'" >/dev/null
test "$(q -c "SELECT count(*) FROM article_product_publication_receipts r JOIN store_omni_events_v1 e ON e.event_id=r.origin_event_id WHERE r.article_id='$a' AND r.media_revision=2 AND r.source_fingerprint IS NOT NULL")" = 1
probe="$(q -c 'SELECT omni_article_next_public_probe()')"
receipt="$(q -c "SELECT id FROM article_product_publication_receipts WHERE article_id='$a'")"
test -n "$probe"
test "$(q -c "SELECT omni_article_next_public_probe() IS NULL")" = t
q -c "SELECT omni_article_record_public_probe('$receipt',1,'{\"url\":\"https://ilwirsports.app/blog/kit-guide\",\"verified\":false,\"http_status\":404}'::jsonb)" >/dev/null
if q -c "SELECT omni_article_record_public_probe('$receipt',1,'{\"url\":\"https://ilwirsports.app/blog/kit-guide\",\"verified\":true}'::jsonb)" >"$tmp/probe" 2>&1; then exit 1; fi
grep -q public_probe_stale_or_duplicate "$tmp/probe"
test "$(q -c "SELECT public_probe_evidence->>'verified' FROM article_product_publication_receipts WHERE id='$receipt'")" = false
q -c "UPDATE products SET status='draft',catalog_visible=false WHERE id='$p'" >/dev/null
dispatch
test "$(q -c "SELECT omni_article_source_binding('$p') IS NULL")" = t
q -c "UPDATE products SET status='published',catalog_visible=true WHERE id='$p'" >/dev/null
dispatch
test "$(q -c "SELECT omni_article_source_binding('$p')->>'product_revision'")" = 4
if q -c "SET ROLE authenticated; SELECT omni_article_source_binding('$p')" >"$tmp/acl" 2>&1; then exit 1; fi
grep -q 'permission denied' "$tmp/acl"
echo 'PASS actual producer + consumer + CMS fence: committed event, duplicate prevention, media revision, rollback, causal receipt, withdrawal/republication, ACL'
