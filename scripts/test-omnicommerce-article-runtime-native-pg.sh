#!/usr/bin/env bash
# Article Brain policy: actual producer/source/review chain in a disposable native database.
# Off-PC isolated PostgreSQL cluster; no provider calls or shared database.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
producer="${1:-/mnt/d/app/ilwir-omnicommerce-02}"
db="omni_article_runtime_r10_$$"
printf "Isolated database: %s\n" "$db"
tmp="$(mktemp -d)"
bin="${ILWIR_ARTICLE_PG_BINDIR:-$(pg_config --bindir)}"
expected_version="${ILWIR_ARTICLE_EXPECTED_PG_VERSION:-17.6}"
trap 'rc=$?; if [[ $rc != 0 ]]; then cat "$tmp/c1" "$tmp/c2" "$tmp/b1" "$tmp/b2" "$tmp/server.log" 2>/dev/null || true; fi; "$bin/pg_ctl" -D "$tmp/pg" -m fast -w stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
transport="${ILWIR_ARTICLE_PG_TRANSPORT:-unix}"
if [[ "$transport" == tcp ]]; then
 port="${ILWIR_ARTICLE_PG_PORT:?Set an unused loopback port for the isolated server}"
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
 echo "Refusing PostgreSQL $actual_version; expected $expected_version" >&2; exit 1
fi
echo "Native engine verified: $actual_version (expected $expected_version)"
q <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role BYPASSRLS; END IF;
END $$;
SQL
q -f "$producer/src/test/fixtures/omnicommerce-event-native-bootstrap.sql" >/dev/null
q <<'SQL'
ALTER TABLE store_audit_log ADD COLUMN created_at timestamptz DEFAULT now();
ALTER TABLE products ADD COLUMN slug text,ADD COLUMN description text,ADD COLUMN thumb_url text,ADD COLUMN primary_media text,ADD COLUMN early_access_until timestamptz;
ALTER TABLE product_images ADD COLUMN position int;
ALTER TABLE product_variants ADD COLUMN size text,ADD COLUMN package_id uuid;
ALTER TABLE product_packages ADD COLUMN title text;
CREATE TABLE articles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,updated_at timestamptz NOT NULL,status text NOT NULL,slug text,metadata jsonb,body_md text,title text,hero_url text,faq jsonb,published_at timestamptz,excerpt text,seo_title text,meta_description text,author_name text);
CREATE TABLE article_agent_memory(topic_key text PRIMARY KEY,kind text,state text,source_ids jsonb,last_action text,last_reason text,checked_at timestamptz,next_review_at timestamptz);
CREATE TABLE article_agent_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),run_day date,kind text,slot int,status text,detail text,finished_at timestamptz,UNIQUE(run_day,kind,slot));
SQL
q -f supabase/migrations/20261124102700_omnicommerce_article_product_event_receipts.sql >/dev/null
q -f supabase/migrations/20261124183050_omnicommerce_workflows.sql >/dev/null
q -f supabase/migrations/20261124183100_omnicommerce_article_backfill_receipts.sql >/dev/null
q -f "$producer/docs/agentic/omnicommerce/canonical-event-producer-candidate.sql" >/dev/null
q -f specs/omnicommerce-agent04-growth/canonical-consumer.sql >/dev/null
q -f specs/omnicommerce-agent04-growth/article-source-fence.sql >/dev/null
q -f specs/omnicommerce-agent04-growth/article-skill-receipts.sql >/dev/null
q <<'SQL'
INSERT INTO articles(id,updated_at,status,slug,metadata) VALUES('00000000-0000-4000-8000-000000000099',now(),'draft','historic-draft','{"auto":true,"article_agent":"hub","manual_lock":true}');
SQL
q -f specs/omnicommerce-agent04-growth/article-pipeline-policy.sql >/dev/null
q <<'SQL'
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
CREATE TABLE user_roles(user_id uuid,role text);
SQL
q -f specs/omnicommerce-agent04-growth/article-runtime-evidence.sql >/dev/null
q <<'SQL'
UPDATE omni_article_skill_policy SET enabled=true,pipeline_enabled=true,runtime_enabled=true,shortfall_alerts_enabled=true;
CREATE TABLE runtime_test(k text PRIMARY KEY,v jsonb);
INSERT INTO products(id,product_kind,status,is_active,catalog_visible,price_cents,currency,title,slug,description,updated_at,thumb_url)
VALUES('00000000-0000-4000-8000-000000000001','physical','draft',false,false,1000,'MYR','Real kit','real-kit','Supplier evidence for a real training kit',now(),'https://example.com/kit.jpg');
UPDATE products SET status='published',is_active=true,catalog_visible=true;
DO $$ DECLARE events jsonb; claim jsonb; BEGIN
 LOOP events=omni_growth_claim_events(20)->'claims';EXIT WHEN jsonb_array_length(events)=0;
 FOR claim IN SELECT * FROM jsonb_array_elements(events) LOOP PERFORM omni_growth_dispatch_event((claim->>'event_id')::uuid,(claim->>'lease_token')::uuid); END LOOP;END LOOP;
END $$;
DO $$ DECLARE a articles; context jsonb; tick jsonb; report jsonb; stages jsonb; source jsonb; skill jsonb; peer uuid; saved_fingerprint text:=repeat('a',64); BEGIN
 tick=omni_article_pipeline_claim();ASSERT tick IS NOT NULL;INSERT INTO runtime_test VALUES('tick',tick);
 source=omni_article_source_binding('00000000-0000-4000-8000-000000000001');ASSERT source IS NOT NULL;
 INSERT INTO articles(product_id,updated_at,status,slug,title,body_md,hero_url,faq,seo_title,meta_description,author_name,metadata)
 VALUES('00000000-0000-4000-8000-000000000001',clock_timestamp(),'draft','real-kit-guide','Real kit practical guide',
 (SELECT string_agg('specific guidance number '||i||' distinct meaningful advice step '||i,' ') FROM generate_series(1,50) i)||' [Product](/product/real-kit) [Sessions](/sessions)',
 'https://example.com/kit.jpg','[]','A practical kit guide','Use verified training kit facts','ILWIR Editorial',
 jsonb_build_object('auto',true,'article_agent','product','manual_lock',false,'source_binding_required',true,'source_binding',source)) RETURNING * INTO a;
 INSERT INTO runtime_test VALUES('article',jsonb_build_object('id',a.id,'version',a.updated_at));
 context=omni_article_runtime_context(a.id,a.updated_at);ASSERT context->'enabled'='true'::jsonb;ASSERT context->'inventory'->'complete'='true'::jsonb;
 ASSERT context->'inventory'->'similarity'='0'::jsonb;ASSERT context->'heroApproved'='true'::jsonb;
 SELECT jsonb_agg(jsonb_build_object('name',name,'state',CASE WHEN name IN('fact_check','independent_editorial_review') THEN 'pending' ELSE 'passed' END,'reason','fixture')) INTO stages
 FROM unnest(ARRAY['brief_and_intent','cannibalization','fact_check','humanizer','image_accessibility','independent_editorial_review','internal_linking','localization','metadata_schema','originality','research','source_verification']) name;
 report=jsonb_build_object('version','ilwir-article-runtime-1','kind','product','fingerprint',saved_fingerprint,'inputDigest',repeat('b',64),'observedAt',clock_timestamp(),
 'state','prepared','locale','en-MY','geography','MY','styleFlags','[]'::jsonb,'stages',stages,'corpus',context->'inventory',
 'sources',jsonb_build_array(jsonb_build_object('url','https://ilwirsports.app/sessions','observedAt',clock_timestamp(),'digest',repeat('c',64),'kind','internal_route','status',200,'excerpt',repeat('Public session route evidence ',5),'scope','Public route existence, not venue regulations')),
 'verifiedLinks','["https://ilwirsports.app/product/real-kit","https://ilwirsports.app/sessions"]'::jsonb);
 ASSERT omni_article_runtime_record((tick->>'lease')::uuid,a.id,a.updated_at,report);
 ASSERT omni_article_runtime_valid(a);ASSERT omni_article_runtime_link_allowed(a,'/sessions');ASSERT NOT omni_article_runtime_link_allowed(a,'https://attacker.example/');
 ASSERT omni_article_skill_database_gate(a)->'pass'='true'::jsonb;
 skill=omni_article_skill_enqueue(a.id,a.updated_at,repeat('d',64),source->>'fingerprint',jsonb_build_object(
  'fingerprint',repeat('d',64),'version','1.0.0','pass',true,'runtime',report,'results',jsonb_build_array(
   jsonb_build_object('name','product_fact_check','version','1.0.0','pass',true),
   jsonb_build_object('name','editorial_originality','version','1.0.0','pass',true),
   jsonb_build_object('name','source_and_link_check','version','1.0.0','pass',true))));ASSERT skill->>'state'='queued';
 BEGIN UPDATE article_skill_receipts SET state='passed',review='{"score":95,"critical":[],"quality":[]}' WHERE id=(skill->>'id')::uuid;RAISE EXCEPTION 'runtime review bypass';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'article_runtime_review_required' THEN RAISE;END IF;END;
 BEGIN UPDATE article_skill_receipts SET state='passed',review=jsonb_build_object('score',95,'critical','[]'::jsonb,'quality','[]'::jsonb,
  'runtime',jsonb_build_object('version','ilwir-article-runtime-1','fingerprint',saved_fingerprint,'styleFlags','["missing_actor"]'::jsonb,'sourceCoverage','supported')) WHERE id=(skill->>'id')::uuid;RAISE EXCEPTION 'style review bypass';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'article_runtime_review_required' THEN RAISE;END IF;END;
 UPDATE article_skill_receipts SET state='passed',review=jsonb_build_object('score',95,'critical','[]'::jsonb,'quality','[]'::jsonb,
  'runtime',jsonb_build_object('version','ilwir-article-runtime-1','fingerprint',saved_fingerprint,'styleFlags','[]'::jsonb,'sourceCoverage','supported')) WHERE id=(skill->>'id')::uuid;
 UPDATE articles SET status='published',published_at=clock_timestamp(),metadata=metadata||jsonb_build_object('indexable',true,'article_skill_review_required',true,'article_skill_receipt_id',skill->>'id') WHERE id=a.id;
 ASSERT (SELECT status='published' FROM articles WHERE id=a.id);
 UPDATE articles SET status='draft',published_at=NULL WHERE id=a.id;
 SELECT * INTO a FROM articles WHERE id=a.id;

 BEGIN PERFORM omni_article_runtime_record((tick->>'lease')::uuid,a.id,a.updated_at,jsonb_set(report,'{sources,0,url}','"https://attacker.example/"'));RAISE EXCEPTION 'unapproved source accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'article_runtime_source_not_approved' THEN RAISE;END IF;END;
 BEGIN PERFORM omni_article_runtime_record((tick->>'lease')::uuid,a.id,a.updated_at,report-'state');RAISE EXCEPTION 'missing state accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'article_runtime_report_invalid' THEN RAISE;END IF;END;
 BEGIN PERFORM omni_article_runtime_record((tick->>'lease')::uuid,a.id,a.updated_at,jsonb_set(report,'{stages,0,state}','null'));RAISE EXCEPTION 'missing stage state accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'article_runtime_stages_invalid' THEN RAISE;END IF;END;
 -- A manual draft is in the complete corpus and invalidates a prepared proof.
 INSERT INTO articles(updated_at,status,slug,title,body_md,metadata) VALUES(clock_timestamp(),'draft','manual-peer','Different title',a.body_md,'{"auto":false}') RETURNING id INTO peer;
 ASSERT NOT omni_article_runtime_valid(a);context=omni_article_runtime_context(a.id,a.updated_at);ASSERT context->'cached'='null'::jsonb;
 DELETE FROM articles WHERE id=peer;ASSERT omni_article_runtime_valid(a);
 -- Missing or oversized corpus rows are incomplete evidence, never a zero-overlap pass.
 DELETE FROM article_runtime_corpus WHERE article_id=a.id;
 ASSERT NOT omni_article_runtime_valid(a);
 PERFORM omni_article_runtime_corpus_backfill(25);ASSERT omni_article_runtime_valid(a);
 INSERT INTO articles(updated_at,status,slug,title,body_md,metadata)
 VALUES(clock_timestamp(),'draft','oversized-manual-peer','Oversized manual draft',repeat('x',160001),'{"auto":false}') RETURNING id INTO peer;
 ASSERT NOT omni_article_runtime_valid(a);
 context=omni_article_runtime_context(a.id,a.updated_at);ASSERT context->'inventory'->'complete'='false'::jsonb;
 DELETE FROM articles WHERE id=peer;ASSERT omni_article_runtime_valid(a);
 -- Changes to reviewed metadata/author are content changes even if version is not touched.
 UPDATE articles SET author_name='Changed author' WHERE id=a.id;SELECT * INTO a FROM articles WHERE id=a.id;
 ASSERT NOT omni_article_runtime_valid(a);ASSERT NOT omni_article_runtime_link_allowed(a,'/sessions');
 UPDATE articles SET author_name='ILWIR Editorial' WHERE id=a.id;SELECT * INTO a FROM articles WHERE id=a.id;ASSERT omni_article_runtime_valid(a);
 UPDATE article_runtime_evidence SET expires_at=clock_timestamp()-interval '1 second' WHERE article_id=a.id;ASSERT NOT omni_article_runtime_valid(a);ASSERT NOT omni_article_runtime_link_allowed(a,'/sessions');
END $$;
INSERT INTO products(id,product_kind,status,is_active,catalog_visible,price_cents,currency,title,slug,description,updated_at,thumb_url)
VALUES('00000000-0000-4000-8000-000000000002','physical','draft',false,false,1000,'MYR','Capacity kit','capacity-kit','Distinct current training kit',now(),'https://example.com/capacity-kit.jpg');
UPDATE products SET status='published',is_active=true,catalog_visible=true WHERE id='00000000-0000-4000-8000-000000000002';
DO $$ DECLARE events jsonb; claim jsonb; BEGIN
 LOOP events=omni_growth_claim_events(20)->'claims';EXIT WHEN jsonb_array_length(events)=0;
 FOR claim IN SELECT * FROM jsonb_array_elements(events) LOOP PERFORM omni_growth_dispatch_event((claim->>'event_id')::uuid,(claim->>'lease_token')::uuid); END LOOP;END LOOP;
END $$;
DO $$ DECLARE a articles; tick jsonb; b jsonb; source jsonb; result jsonb; BEGIN
 SELECT v INTO tick FROM runtime_test WHERE k='tick';
 UPDATE omni_article_skill_policy SET runtime_enabled=false,pipeline_last_stage='review';
 b=omni_article_pipeline_budget((tick->>'lease')::uuid,'review','review',10,(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);ASSERT b IS NOT NULL;
 source=omni_article_source_binding('00000000-0000-4000-8000-000000000002');ASSERT source IS NOT NULL;
 INSERT INTO articles(product_id,updated_at,status,slug,title,body_md,hero_url,faq,metadata)
 VALUES('00000000-0000-4000-8000-000000000002',clock_timestamp(),'draft','capacity-review','Current in-flight review',repeat('different practical prose ',120)||'[Product](/product/capacity-kit)',
 'https://example.com/capacity-kit.jpg','[]',jsonb_build_object('auto',true,'article_agent','product','source_binding_required',true,'source_binding',source)) RETURNING * INTO a;
 INSERT INTO article_skill_receipts(article_id,article_version,fingerprint,source_fingerprint,content_digest,registry_version,deterministic,state,budget_run_id,lease_until)
 VALUES(a.id,a.updated_at,repeat('e',64),source->>'fingerprint',omni_article_skill_digest(a),'1.0.0','{}','reviewing',(b->>'id')::uuid,clock_timestamp()+interval '1 minute');
 result=omni_article_publication_day((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
 ASSERT result->>'activeReviewBacklog'='1';ASSERT result->>'reviewableBacklog'='0';ASSERT result->>'reviewRemaining'='9';
 ASSERT (result->>'optimisticMaximumPublications')::int=(result->>'published')::int+10;
 UPDATE article_skill_receipts SET state='rejected' WHERE article_id=a.id;
 result=omni_article_publication_day((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
 ASSERT result->>'activeReviewBacklog'='0';ASSERT result->>'reviewRemaining'='9';
 ASSERT (result->>'optimisticMaximumPublications')::int=(result->>'published')::int+9;
 UPDATE omni_article_skill_policy SET runtime_enabled=true;
END $$;
DO $$ DECLARE tick jsonb; claim jsonb; BEGIN
 SELECT v INTO tick FROM runtime_test WHERE k='tick';
 claim=omni_article_runtime_observation_claim((tick->>'lease')::uuid);ASSERT claim->>'kind'='daily';
 ASSERT omni_article_runtime_observation_finish((tick->>'lease')::uuid,claim->>'key','{"version":"ilwir-article-runtime-1","state":"observed"}');
 claim=omni_article_runtime_observation_claim((tick->>'lease')::uuid);ASSERT claim->>'kind'='weekly';
 claim=omni_article_runtime_observation_claim((tick->>'lease')::uuid);ASSERT claim->>'kind'='monthly';
 ASSERT omni_article_runtime_observation_claim((tick->>'lease')::uuid) IS NULL;
 ASSERT NOT has_function_privilege('anon','omni_article_runtime_context(uuid,timestamptz)','execute');
 ASSERT NOT has_function_privilege('authenticated','omni_article_shortfall_claim()','execute');
 ASSERT NOT has_table_privilege('authenticated','article_agent_shortfall_alerts','select');
 ASSERT has_function_privilege('service_role','omni_article_shortfall_claim()','execute');
END $$;
-- A full prior day is a prerequisite; this fixture does not create production evidence.
UPDATE article_agent_policy_windows SET started_at=((clock_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::date-2)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
INSERT INTO auth.users VALUES
('00000000-0000-4000-8000-000000000101','confirmed-admin@example.test',now()),
('00000000-0000-4000-8000-000000000102','unconfirmed@example.test',NULL),
('00000000-0000-4000-8000-000000000103','customer@example.test',now());
INSERT INTO user_roles VALUES('00000000-0000-4000-8000-000000000101','admin'),('00000000-0000-4000-8000-000000000102','admin');
DO $$ DECLARE d jsonb; BEGIN
 d=omni_article_publication_day((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date-1);ASSERT d->'fullDayObserved'='true'::jsonb;ASSERT d->>'optimisticMaximumPublications'='0';ASSERT d->>'unavoidablePublicationDeficit'='10';
END $$;
SQL
q -c 'SELECT omni_article_shortfall_claim()' >"$tmp/c1" & c1=$!
q -c 'SELECT omni_article_shortfall_claim()' >"$tmp/c2" & c2=$!
wait "$c1";wait "$c2"
test "$(cat "$tmp/c1" "$tmp/c2" | sed '/^$/d' | wc -l)" = 1
q <<'SQL'
DO $$ DECLARE r article_agent_shortfall_alerts; BEGIN
 SELECT * INTO r FROM article_agent_shortfall_alerts;ASSERT r.admin_user_id='00000000-0000-4000-8000-000000000101';
 -- Revoking the admin role between claim and send prevents transport.
 DELETE FROM user_roles WHERE user_id=r.admin_user_id;
 ASSERT NOT omni_article_shortfall_start(r.id,r.lease);
 INSERT INTO user_roles VALUES(r.admin_user_id,'admin');ASSERT omni_article_shortfall_claim() IS NULL;
 INSERT INTO auth.users VALUES('00000000-0000-4000-8000-000000000104','second-admin@example.test',now());
 INSERT INTO user_roles VALUES('00000000-0000-4000-8000-000000000104','super_admin');
 PERFORM omni_article_shortfall_claim();SELECT * INTO r FROM article_agent_shortfall_alerts WHERE state='claimed';
 ASSERT omni_article_shortfall_start(r.id,r.lease);ASSERT NOT omni_article_shortfall_start(r.id,r.lease);
 UPDATE article_agent_shortfall_alerts SET lease_until=clock_timestamp()-interval '1 second' WHERE id=r.id;
 ASSERT omni_article_shortfall_claim() IS NULL;ASSERT (SELECT state='uncertain' FROM article_agent_shortfall_alerts WHERE id=r.id);
 ASSERT NOT omni_article_shortfall_finish(r.id,r.lease,'provider_accepted');
 ASSERT (SELECT count(*)=2 FROM article_agent_shortfall_alerts);
END $$;
SQL
echo 'ARTICLE RUNTIME NATIVE PG: OK'
