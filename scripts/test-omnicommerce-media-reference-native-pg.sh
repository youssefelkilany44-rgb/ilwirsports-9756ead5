#!/usr/bin/env bash
# Disposable native PostgreSQL; actual two integrated migration files.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_media_refs_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
# Separate Unix-socket-only server: never change cluster-wide roles used by
# other agents. Production service_role is BYPASSRLS; reproduce it faithfully.
bin="$(pg_config --bindir)"
trap 'rc=$?; if [[ $rc != 0 ]]; then cat "$tmp/one" "$tmp/two" "$tmp/denied" "$tmp/server.log" 2>/dev/null || true; fi; "$bin/pg_ctl" -D "$tmp/pg" -m fast -w stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
"$bin/initdb" -D "$tmp/pg" -A trust --no-locale >/dev/null
"$bin/pg_ctl" -D "$tmp/pg" -l "$tmp/server.log" -o "-k $tmp -h '' -c shared_buffers=16MB -c max_connections=10" -w start >/dev/null
export PGHOST="$tmp"
createdb "$db"
q(){ psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q -c 'SELECT version();'
q <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role BYPASSRLS; END IF;
 IF NOT (SELECT rolbypassrls FROM pg_roles WHERE rolname='service_role') THEN RAISE EXCEPTION 'native fixture requires BYPASSRLS service role'; END IF;
END $$;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(bucket_id text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE TYPE public.app_role AS ENUM('admin','super_admin','store_manager');
CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE SQL AS $$ SELECT $1='03000000-0000-4000-8000-000000000001'::uuid AND $2='admin'::public.app_role $$;
SQL
q -f supabase/migrations/20261124223100_omnicommerce_media_library.sql >/dev/null
q -f supabase/migrations/20261124223750_omnicommerce_media_lineage.sql >/dev/null
a=03000000-0000-4000-8000-000000000001
asset=03000000-0000-4000-8000-000000000003
p1id=03000000-0000-4000-8000-000000000010
p2id=03000000-0000-4000-8000-000000000020
r1=03000000-0000-4000-8000-000000000100
r2=03000000-0000-4000-8000-000000000101
r3=03000000-0000-4000-8000-000000000102
sa=$(printf 'a%.0s' {1..64})
sb=$(printf 'b%.0s' {1..64})
q <<'SQL'
CREATE TABLE products(id uuid PRIMARY KEY,thumb_url text,video_url text,video_poster_url text,spin_frames jsonb,metadata jsonb,description text,faq jsonb,pillars jsonb,customer_input_schema jsonb,external_url text);
CREATE TABLE product_images(id uuid PRIMARY KEY,url text);
CREATE TABLE store_collections(id uuid PRIMARY KEY,hero_url text,subtitle text);
CREATE TABLE store_homepage_sections(id uuid PRIMARY KEY,payload jsonb);
CREATE TABLE store_versions(id uuid PRIMARY KEY,snapshot jsonb);
CREATE TABLE articles(id uuid PRIMARY KEY,hero_url text,metadata jsonb,body_md text,excerpt text);
CREATE TABLE store_visual_page_revisions(page_id uuid,revision integer,document jsonb,PRIMARY KEY(page_id,revision));
CREATE TABLE store_visual_page_receipts(request_id uuid PRIMARY KEY,request jsonb,result jsonb);
CREATE TABLE article_agent_revisions(id uuid PRIMARY KEY,previous_content jsonb);
CREATE TABLE store_product_input_drafts(product_id uuid PRIMARY KEY,draft jsonb);
CREATE TABLE product_seo_drafts(product_id uuid PRIMARY KEY,faq jsonb,pillars jsonb);
CREATE TABLE product_ai_drafts(id uuid PRIMARY KEY,snapshot jsonb);
CREATE TABLE store_audit_log(id uuid PRIMARY KEY,before jsonb,after jsonb);
SQL
q -c "INSERT INTO store_media_assets(id,sha256,path,mime,bytes,name,folder,actor) VALUES('$asset','$sa','library/$sa.png','image/png',12,'source','','$a'); INSERT INTO products(id,thumb_url) VALUES('$p1id','library/$sa.png'),('$p2id','library/$sa.png')" >/dev/null
q -f supabase/migrations/20261124224600_omnicommerce_media_reference_index.sql >/dev/null
test "$(q -c "SELECT inspect_store_media_reference_index('$a','$asset')->>'matchedCount'")" = 0
# An existing row update holds its row lock while the backfill competes; the
# resulting index must reflect the committed source, not a stale snapshot.
q -c "BEGIN; UPDATE products SET thumb_url='library/$sb.png' WHERE id='$p1id'; SELECT pg_sleep(1); COMMIT" >"$tmp/one" &
pid1=$!
sleep .2
q -c "SELECT backfill_store_media_references('$a','products','$r1',1)->>'processed'" >"$tmp/two" &
pid2=$!
wait "$pid1";wait "$pid2"
test "$(cat "$tmp/two")" = 1
test "$(q -c "SELECT count(*) FROM store_media_references WHERE source='products' AND record_id='$p1id' AND sha256='$sa'")" = 0
test "$(q -c "SELECT count(*) FROM store_media_references WHERE source='products' AND record_id='$p1id' AND sha256='$sb'")" = 1
echo 'PASS concurrent source update and backfill preserve committed reference truth'
test "$(q -c "SELECT backfill_store_media_references('$a','products','$r1',1)->>'processed'")" = 1
test "$(q -c "SELECT scanned FROM store_media_reference_sources WHERE source='products'")" = 1
if q -c "SELECT backfill_store_media_references('$a','products','$r1',2)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q media_reference_request_conflict "$tmp/denied"
test "$(q -c "SELECT backfill_store_media_references('$a','products','$r2',1)->>'processed'")" = 1
test "$(q -c "SELECT backfill_store_media_references('$a','products','$r3',1)->>'backfilled'")" = true
echo 'PASS bounded keyset progress and exact request replay'
q -c "BEGIN; UPDATE products SET thumb_url='library/$sb.png' WHERE id='$p2id'; ROLLBACK;" >/dev/null
test "$(q -c "SELECT count(*) FROM store_media_references WHERE source='products' AND record_id='$p2id' AND sha256='$sa'")" = 1
if q -c "SET ROLE service_role; DELETE FROM store_media_references" >"$tmp/denied" 2>&1; then exit 1; fi
grep -qi 'permission denied' "$tmp/denied"
test "$(q -c "SELECT NOT has_function_privilege('anon','public.inspect_store_media_reference_index(uuid,uuid)','EXECUTE')")" = t
echo 'PASS rollback and direct service-role write denial'
# Explicit truncation ONLY of the disposable fixture proves the declared event
# clears coverage; no function ever issues TRUNCATE against source tables.
q -c "TRUNCATE products" >/dev/null
test "$(q -c "SELECT count(*) FROM store_media_references WHERE source='products'")" = 0
test "$(q -c "SELECT NOT backfilled FROM store_media_reference_sources WHERE source='products'")" = t
test "$(q -c "SELECT inspect_store_media_reference_index('$a','$asset')->>'physicalDeletionAllowed'")" = false
echo 'PASS source truncation event resets index coverage; no physical deletion authority'
