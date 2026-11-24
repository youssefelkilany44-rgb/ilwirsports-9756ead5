#!/usr/bin/env bash
# Disposable native PostgreSQL; actual two integrated migration files.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_media_lineage_qa_${BASHPID}_$(date +%s)"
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
a=03000000-0000-4000-8000-000000000001
src=03000000-0000-4000-8000-000000000003
lease=03000000-0000-4000-8000-000000000004
old=03000000-0000-4000-8000-000000000005
j1=03000000-0000-4000-8000-000000000009
j2=03000000-0000-4000-8000-000000000010
j3=03000000-0000-4000-8000-000000000011
sa=$(printf 'a%.0s' {1..64})
sb=$(printf 'b%.0s' {1..64})
q -c "INSERT INTO public.store_media_assets(id,sha256,path,mime,bytes,name,folder,actor) VALUES('$src','$sa','library/$sa.png','image/png',12,'source','','$a'); INSERT INTO public.store_media_uploads(id,actor,name,folder,mime,bytes) VALUES('$old','$a','old','','image/png',12);" >/dev/null
q -f supabase/migrations/20261124223750_omnicommerce_media_lineage.sql >/dev/null
test "$(q -c "SELECT origin_kind FROM public.store_media_uploads WHERE id='$old'")" = legacy
test "$(q -c "SELECT NOT public FROM storage.buckets WHERE id='store-media-staging'")" = t
test "$(q -c "SELECT NOT has_function_privilege('anon','public.finish_store_media_upload(uuid,uuid,uuid,text,text)','EXECUTE') AND NOT has_table_privilege('authenticated','public.store_media_assets','SELECT') AND has_function_privilege('service_role','public.finish_store_media_upload(uuid,uuid,uuid,text,text)','EXECUTE')")" = t
echo 'PASS legacy unknown provenance, private staging and ACL'
for j in "$j1" "$j2" "$j3"; do
 q -c "INSERT INTO public.store_media_uploads(id,actor,name,folder,mime,bytes,state,attempts,lease,lease_until,origin_kind,origin_source_id,origin_source_sha,origin_transform,expected_sha256,output_width,output_height) VALUES('$j','$a','derived','derivatives','image/webp',12,'processing',1,'$lease',now()+interval '5 minutes','derivative','$src','$sa','{\"mode\":\"crop\",\"width\":120,\"height\":60,\"focalX\":0.5,\"focalY\":0.5}','$sb',120,60)" >/dev/null
done
if q -c "SELECT public.finish_store_media_upload('$a','$j1','$lease','$sa','library/$sa.webp')" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q media_origin_digest_mismatch "$tmp/denied"
echo 'PASS wrong digest refused'
# Two independent sessions finalize distinct jobs to identical bytes. Hold the
# first transaction open so the second must serialize on unique SHA identity.
q -c "BEGIN; SELECT (public.finish_store_media_upload('$a','$j1','$lease','$sb','library/$sb.webp')).id; SELECT pg_sleep(2); COMMIT;" >"$tmp/one" &
p1=$!
sleep 0.4
q -c "SELECT (public.finish_store_media_upload('$a','$j2','$lease','$sb','library/$sb.webp')).id;" >"$tmp/two" &
p2=$!
wait "$p1"; wait "$p2"
test "$(q -c "SELECT count(*) FROM public.store_media_assets WHERE sha256='$sb'")" = 1
test "$(q -c "SELECT count(*)=2 AND count(DISTINCT asset_id)=1 FROM public.store_media_uploads WHERE id IN ('$j1','$j2') AND state='ready'")" = t
echo 'PASS concurrent dedup produces one asset, two immutable job receipts'
if q -c "UPDATE public.store_media_uploads SET origin_source_sha='$sb' WHERE id='$j1'" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q media_identity_immutable "$tmp/denied"
if q -c "SET ROLE service_role; UPDATE public.store_media_uploads SET state='ready',asset_id='$src',lease=NULL,lease_until=NULL WHERE id='$j3'" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q media_receipt_requires_authority "$tmp/denied"
echo 'PASS immutable source and service direct-ready forgery denied'
q -c "UPDATE public.store_media_assets SET archived=true WHERE id='$src'" >/dev/null
if q -c "SELECT public.finish_store_media_upload('$a','$j3','$lease','$sb','library/$sb.webp')" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q media_origin_source_changed "$tmp/denied"
echo 'PASS archived source fails closed'
