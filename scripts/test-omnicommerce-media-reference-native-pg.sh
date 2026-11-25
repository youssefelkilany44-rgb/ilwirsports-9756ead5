#!/usr/bin/env bash
# Disposable native PostgreSQL; actual visual page, media library, lineage and reference migrations.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_media_refs_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
# Isolated server: Unix socket by default, or explicitly selected loopback TCP.
# Never change cluster-wide roles used by other agents. Production service_role
# is BYPASSRLS; reproduce it faithfully.
bin="${ILWIR_MEDIA_PG_BINDIR:-$(pg_config --bindir)}"
expected_version="${ILWIR_MEDIA_EXPECTED_PG_VERSION:-17.6}"
trap 'rc=$?; if [[ $rc != 0 ]]; then cat "$tmp/one" "$tmp/two" "$tmp/denied" "$tmp/server.log" 2>/dev/null || true; fi; "$bin/pg_ctl" -D "$tmp/pg" -m fast -w stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
transport="${ILWIR_MEDIA_PG_TRANSPORT:-unix}"
if [[ "$transport" == tcp ]]; then
 port="${ILWIR_MEDIA_PG_PORT:?Set an unused loopback port for the isolated server}"
 if [[ ! "$port" =~ ^[1-9][0-9]{3,4}$ ]] || (( port<1024 || port>65535 )); then
  echo 'Invalid isolated PostgreSQL port' >&2; exit 1
 fi
 server_options="-h 127.0.0.1 -p $port -c unix_socket_directories='' -c shared_buffers=16MB -c max_connections=10"
 export PGHOST=127.0.0.1 PGPORT="$port"
elif [[ "$transport" == unix ]]; then
 server_options="-k $tmp -h '' -c shared_buffers=16MB -c max_connections=10"
 export PGHOST="$tmp"
else
 echo 'Invalid isolated PostgreSQL transport' >&2; exit 1
fi
"$bin/initdb" -D "$tmp/pg" -A trust --no-locale >/dev/null
"$bin/pg_ctl" -D "$tmp/pg" -l "$tmp/server.log" -o "$server_options" -w start >/dev/null
"$bin/createdb" "$db"
q(){ "$bin/psql" -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q -c 'SELECT version();'
actual_version="$(q -c 'SHOW server_version')"
if [[ "$actual_version" != "$expected_version" && "$actual_version" != "$expected_version "* ]]; then
 echo "Refusing PostgreSQL $actual_version; expected $expected_version. Set ILWIR_MEDIA_EXPECTED_PG_VERSION only for an explicitly labelled non-target rehearsal." >&2
 exit 1
fi
echo "Native engine verified: $actual_version (expected $expected_version)"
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
q -f supabase/migrations/20261124223000_omnicommerce_visual_pages.sql >/dev/null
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
CREATE TABLE article_agent_revisions(id uuid PRIMARY KEY,previous_content jsonb);
CREATE TABLE store_product_input_drafts(product_id uuid PRIMARY KEY,draft jsonb);
CREATE TABLE product_seo_drafts(product_id uuid PRIMARY KEY,faq jsonb,pillars jsonb);
CREATE TABLE product_ai_drafts(id uuid PRIMARY KEY,snapshot jsonb);
CREATE TABLE store_audit_log(id uuid PRIMARY KEY,before jsonb,after jsonb);
SQL
q -c "INSERT INTO store_media_assets(id,sha256,path,mime,bytes,name,folder,actor) VALUES('$asset','$sa','library/$sa.png','image/png',12,'source','','$a'); INSERT INTO products(id,thumb_url) VALUES('$p1id','library/$sa.png'),('$p2id','library/$sa.png')" >/dev/null
q -f supabase/migrations/20261124224600_omnicommerce_media_reference_index.sql >/dev/null
test "$(q -c "SELECT inspect_store_media_reference_index('$a','$asset')->>'matchedCount'")" = 0
# Two competing worker connections plus short-lived read-only observations.
# Hold the source transaction open until PostgreSQL confirms that its lock is
# blocking the backfill; scheduling delays alone do not prove contention.
mkfifo "$tmp/source-input"
PGAPPNAME=omni_media_source q <"$tmp/source-input" >"$tmp/one" &
pid1=$!
exec 3>"$tmp/source-input"
printf "BEGIN;\nUPDATE products SET thumb_url='library/%s.png' WHERE id='%s';\n" "$sb" "$p1id" >&3
source_ready=0
for ((attempt=0;attempt<50;attempt++)); do
 source_ready="$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND application_name='omni_media_source' AND state='idle in transaction' AND query LIKE 'UPDATE products SET thumb_url=%'")"
 [[ "$source_ready" == 1 ]] && break
 sleep .02
done
test "$source_ready" = 1
PGAPPNAME=omni_media_backfill q -c "SELECT backfill_store_media_references('$a','products','$r1',1)->>'processed'" >"$tmp/two" &
pid2=$!
blocked_backfill=0
for ((attempt=0;attempt<50;attempt++)); do
 blocked_backfill="$(q -c "SELECT count(*) FROM pg_stat_activity waiter JOIN pg_stat_activity holder ON holder.pid=ANY(pg_blocking_pids(waiter.pid)) WHERE waiter.datname=current_database() AND waiter.application_name='omni_media_backfill' AND waiter.wait_event_type='Lock' AND holder.application_name='omni_media_source'")"
 [[ "$blocked_backfill" == 1 ]] && break
 sleep .02
done
test "$blocked_backfill" = 1
printf 'COMMIT;\n\\q\n' >&3
exec 3>&-
wait "$pid1";wait "$pid2"
processed="$(cat "$tmp/two")"
old_refs="$(q -c "SELECT count(*) FROM store_media_references WHERE source='products' AND record_id='$p1id' AND sha256='$sa'")"
new_refs="$(q -c "SELECT count(*) FROM store_media_references WHERE source='products' AND record_id='$p1id' AND sha256='$sb'")"
test "$processed" = 1
test "$old_refs" = 0
test "$new_refs" = 1
echo "Observed contention: source_ready=$source_ready blocked_backfill=$blocked_backfill processed=$processed old_refs=$old_refs new_refs=$new_refs"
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
# Exercise the real preceding visual-page authority, including its deferred
# revision FK and receipt write, instead of accepting synthetic visual tables.
vp=03000000-0000-4000-8000-000000000090
vr=03000000-0000-4000-8000-000000000190
q -c "SELECT mutate_store_visual_page('$a','$vp',0,'$vr','create','qa-media-native','landing',jsonb_build_object('title','Media reference fixture','nodes','[]'::jsonb,'image','library/$sa.png'))" >/dev/null
test "$(q -c "SELECT count(*) FROM store_media_references WHERE source='store_visual_page_revisions' AND record_id='$vp' AND record_revision=1 AND sha256='$sa'")" = 1
test "$(q -c "SELECT count(*) FROM store_media_references WHERE source='store_visual_page_receipts' AND record_id='$vr' AND field='request' AND sha256='$sa'")" = 1
test "$(q -c "SELECT NOT has_table_privilege('authenticated','store_visual_page_revisions','SELECT')")" = t
echo 'PASS actual visual-page authority revision and request capture with private ACL'
# A forbidden JSON cast provides a real negative control: whole-row JSON
# conversion fails, but unrelated values must not affect reference capture.
q <<'SQL'
CREATE TYPE public.media_ref_unrelated AS RANGE(subtype=integer);
CREATE FUNCTION public.media_ref_forbid_json(public.media_ref_unrelated) RETURNS json LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'unrelated_payload_serialized'; END $$;
CREATE CAST (public.media_ref_unrelated AS json) WITH FUNCTION public.media_ref_forbid_json(public.media_ref_unrelated);
ALTER TABLE public.products ADD COLUMN unrelated_payload public.media_ref_unrelated;
SQL
if q -c "SELECT to_jsonb(ROW('[1,2)'::public.media_ref_unrelated))" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q unrelated_payload_serialized "$tmp/denied"
px=03000000-0000-4000-8000-000000000080
q -c "INSERT INTO products(id,thumb_url,unrelated_payload) VALUES('$px','library/$sa.png','[1,2)'::public.media_ref_unrelated); UPDATE products SET unrelated_payload='[3,4)'::public.media_ref_unrelated WHERE id='$px'; UPDATE products SET thumb_url='library/$sb.png' WHERE id='$px'; UPDATE store_media_reference_sources SET cursor_id=NULL,cursor_revision=0,backfilled=false,scanned=0 WHERE source='products'; SELECT backfill_store_media_references('$a','products','03000000-0000-4000-8000-000000000104',100);" >/dev/null
test "$(q -c "SELECT sha256 FROM store_media_references WHERE source='products' AND record_id='$px'")" = "$sb"
q -c "EXPLAIN (ANALYZE,BUFFERS,COSTS OFF) UPDATE products SET unrelated_payload='[5,6)'::public.media_ref_unrelated WHERE id='$px'"
q -c "DELETE FROM products WHERE id='$px'" >/dev/null
test "$(q -c "SELECT count(*) FROM store_media_references WHERE source='products' AND record_id='$px'")" = 0
echo 'PASS unrelated JSON cast never invoked by capture/update/backfill/delete'
# Stored TOAST compression must not hide an oversized JSONB input.
sx=03000000-0000-4000-8000-000000000081
q -c "INSERT INTO store_versions(id,snapshot) VALUES('$sx',jsonb_build_object('large',repeat('x',2097153),'url','library/$sa.png'))" >/dev/null
test "$(q -c "SELECT pg_column_size(snapshot)<2097152 AND pg_column_size(snapshot #> '{}')>2097152 FROM store_versions WHERE id='$sx'")" = t
test "$(q -c "SELECT count(*) FROM store_media_reference_gaps WHERE source='store_versions' AND record_id='$sx'")" = 1
test "$(q -c "SELECT count(*) FROM store_media_references WHERE source='store_versions' AND record_id='$sx'")" = 0
q -c "UPDATE store_versions SET snapshot=jsonb_build_object('library/$sb.png',false,'nested',jsonb_build_array(jsonb_build_object('url','library/$sa.png')),'numeric','1e100000'::numeric) WHERE id='$sx'" >/dev/null
test "$(q -c "SELECT count(*) FROM store_media_references WHERE source='store_versions' AND record_id='$sx' AND sha256 IN ('$sa','$sb')")" = 2
test "$(q -c "SELECT count(*) FROM store_media_reference_gaps WHERE source='store_versions' AND record_id='$sx'")" = 0
q -c "DELETE FROM store_versions WHERE id='$sx'" >/dev/null
echo 'PASS compressed oversized JSONB gap, nested/key paths and numeric-safe extraction'
q -c "INSERT INTO articles(id,body_md) VALUES('$sx',repeat('x',2097153)||'library/$sa.png')" >/dev/null
test "$(q -c "SELECT count(*) FROM store_media_reference_gaps WHERE source='articles' AND record_id='$sx'")" = 1
q -c "UPDATE articles SET body_md='library/$sa.png' WHERE id='$sx'" >/dev/null
test "$(q -c "SELECT count(*) FROM store_media_reference_gaps WHERE source='articles' AND record_id='$sx'")" = 0
test "$(q -c "SELECT count(*) FROM store_media_references WHERE source='articles' AND record_id='$sx' AND sha256='$sa'")" = 1
q -c "DELETE FROM articles WHERE id='$sx'" >/dev/null
echo 'PASS oversized text bound and replacement recovery'
# Explicit truncation ONLY of the disposable fixture proves the declared event
# clears coverage; no function ever issues TRUNCATE against source tables.
q -c "TRUNCATE products" >/dev/null
test "$(q -c "SELECT count(*) FROM store_media_references WHERE source='products'")" = 0
test "$(q -c "SELECT NOT backfilled FROM store_media_reference_sources WHERE source='products'")" = t
test "$(q -c "SELECT inspect_store_media_reference_index('$a','$asset')->>'physicalDeletionAllowed'")" = false
echo 'PASS source truncation event resets index coverage; no physical deletion authority'
