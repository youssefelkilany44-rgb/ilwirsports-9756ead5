#!/usr/bin/env bash
# Article Brain policy: actual producer/source/review chain in a disposable native database.
# Run only while holding the shared heavy-validation slot. No provider calls.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
producer="${1:-/mnt/d/app/ilwir-omnicommerce-02}"
db="omni_article_pipeline_r10_$$"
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
UPDATE omni_article_skill_policy SET enabled=true,pipeline_enabled=true;
DO $$ DECLARE article uuid; first_at timestamptz; BEGIN
 INSERT INTO articles(updated_at,status,slug,title,metadata) VALUES(clock_timestamp(),'draft','manual-ownership-history','Manual ownership fixture',
  '{"auto":true,"article_agent":"hub","manual_lock":true,"indexable":true}') RETURNING id INTO article;
 UPDATE articles SET metadata=jsonb_set(metadata,'{auto}','false') WHERE id=article;
 UPDATE articles SET status='published',published_at=clock_timestamp() WHERE id=article;
 SELECT first_published_at INTO first_at FROM article_agent_publication_receipts WHERE article_id=article;
 ASSERT first_at IS NOT NULL;ASSERT (SELECT NOT qualified FROM article_agent_publication_receipts WHERE article_id=article);
 UPDATE articles SET status='draft',published_at=NULL WHERE id=article;
 UPDATE articles SET metadata=jsonb_set(metadata,'{auto}','true') WHERE id=article;
 UPDATE articles SET status='published',published_at=clock_timestamp() WHERE id=article;
 ASSERT (SELECT first_published_at=first_at AND NOT qualified FROM article_agent_publication_receipts WHERE article_id=article);
END $$;
CREATE TABLE pipeline_test_state(k text PRIMARY KEY,v jsonb);
INSERT INTO products(id,product_kind,status,is_active,catalog_visible,price_cents,currency,title,slug,description,updated_at,thumb_url)
SELECT ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'physical','draft',false,false,1000,'MYR','Kit '||i,'kit-'||i,repeat('catalog facts ',40),now(),'https://example.com/kit.jpg' FROM generate_series(1,13) i;
UPDATE products SET status='published',is_active=true,catalog_visible=true;
DO $$ DECLARE events jsonb; claim jsonb; BEGIN
 LOOP
  events=omni_growth_claim_events(20)->'claims';EXIT WHEN jsonb_array_length(events)=0;
  FOR claim IN SELECT * FROM jsonb_array_elements(events) LOOP
   PERFORM omni_growth_dispatch_event((claim->>'event_id')::uuid,(claim->>'lease_token')::uuid);
  END LOOP;
 END LOOP;
END $$;
DO $$ DECLARE a uuid; source jsonb; pending jsonb; bad uuid; owned uuid[]:='{}'; BEGIN
 -- Three older missing/unready/stale sources cannot hide the next eligible
 -- missing-receipt draft. None of these fixture rows may enter the paid queue.
 UPDATE products SET status='draft' WHERE id='00000000-0000-4000-8000-000000000012';
 FOR i IN 1..3 LOOP
  source=CASE WHEN i=3 THEN jsonb_set(omni_article_source_binding('00000000-0000-4000-8000-000000000013'),'{fingerprint}',to_jsonb(repeat('0',64))) ELSE '{}'::jsonb END;
  INSERT INTO articles(product_id,updated_at,status,slug,title,hero_url,metadata)
  VALUES(CASE WHEN i=1 THEN NULL WHEN i=2 THEN '00000000-0000-4000-8000-000000000012'::uuid ELSE '00000000-0000-4000-8000-000000000013'::uuid END,
   clock_timestamp()-interval '2 days'+i*interval '1 second','draft','ineligible-old-'||i,'Ineligible fixture','https://example.com/kit.jpg',
   jsonb_build_object('auto',true,'article_agent','product','manual_lock',false,'source_binding_required',true,'source_binding',source,'autopilot_blockers','article_bound_source_changed')) RETURNING id INTO bad;
  owned=array_append(owned,bad);
 END LOOP;
 source=omni_article_source_binding('00000000-0000-4000-8000-000000000011');ASSERT source IS NOT NULL;
 INSERT INTO articles(product_id,updated_at,status,slug,title,body_md,hero_url,faq,metadata)
 VALUES('00000000-0000-4000-8000-000000000011',clock_timestamp()-interval '1 day','draft','recoverable-valid','Valid recoverable fixture',repeat('practical guidance ',160)||'[Product](/product/kit-11)',
  'https://example.com/kit.jpg','[]',jsonb_build_object('auto',true,'article_agent','product','manual_lock',false,'source_binding_required',true,'source_binding',source)) RETURNING id INTO a;
 owned=array_append(owned,a);
 pending=omni_article_pipeline_pending_products(3);ASSERT jsonb_array_length(pending)=1 AND pending->0->>'id'=a::text;
 UPDATE articles SET metadata=metadata||'{"manual_lock":true}'::jsonb WHERE id=ANY(owned);
 ASSERT jsonb_array_length(omni_article_pipeline_pending_products(3))=0;
 ASSERT (SELECT pipeline_product_cursor_id IS NULL FROM omni_article_skill_policy WHERE id);
END $$;
SQL
# Actual independent sessions contend for the singleton tick lease.
q -c 'SELECT omni_article_pipeline_claim()' >"$tmp/c1" & c1=$!
q -c 'SELECT omni_article_pipeline_claim()' >"$tmp/c2" & c2=$!
wait "$c1"; wait "$c2"
claim="$(cat "$tmp/c1" "$tmp/c2" | sed '/^$/d')"
test "$(printf '%s\n' "$claim" | wc -l)" = 1
q -c "INSERT INTO pipeline_test_state VALUES('first-claim','${claim//\'/\'\'}'::jsonb)" >/dev/null
lease="$(q -c "SELECT v->>'lease' FROM pipeline_test_state WHERE k='first-claim'")"
reserve="SELECT omni_article_pipeline_budget('$lease','product','generation',10,(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)"
q -c "$reserve" >"$tmp/b1" & b1=$!
q -c "$reserve" >"$tmp/b2" & b2=$!
wait "$b1"; wait "$b2"
budget="$(cat "$tmp/b1" "$tmp/b2" | sed '/^$/d')"
test "$(printf '%s\n' "$budget" | wc -l)" = 1
q -c "INSERT INTO pipeline_test_state VALUES('first-budget','${budget//\'/\'\'}'::jsonb)" >/dev/null
q <<'SQL'
DO $$
DECLARE tick jsonb; budget jsonb; review jsonb; source jsonb; report jsonb; probe jsonb; daily jsonb;
 p uuid; a uuid; fingerprint text; verdict jsonb:='{"score":95,"critical":[],"quality":[],"kind":"separate_model_review"}';
BEGIN
 FOR i IN 1..10 LOOP
  p=('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
  IF i=1 THEN SELECT v INTO tick FROM pipeline_test_state WHERE k='first-claim';SELECT v INTO budget FROM pipeline_test_state WHERE k='first-budget';
  ELSE tick=omni_article_pipeline_claim();budget=omni_article_pipeline_budget((tick->>'lease')::uuid,'product','generation',10,(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date); END IF;
  ASSERT tick->>'stage'='generation';ASSERT budget IS NOT NULL;
  ASSERT omni_article_pipeline_provider_start((tick->>'lease')::uuid,(budget->>'id')::uuid);
  ASSERT NOT omni_article_pipeline_provider_start((tick->>'lease')::uuid,(budget->>'id')::uuid);
  source=omni_article_source_binding(p);ASSERT source IS NOT NULL;
  INSERT INTO articles(product_id,updated_at,status,slug,title,body_md,hero_url,faq,metadata)
  VALUES(p,clock_timestamp(),'draft','product-guide-'||i,'Kit guide '||i,repeat('practical guidance ',160)||'[Product](/product/kit-'||i||')','https://example.com/kit.jpg','[]',
   jsonb_build_object('auto',true,'article_agent','product','manual_lock',false,'source_binding_required',true,'source_binding',source)) RETURNING id INTO a;
  ASSERT omni_article_pipeline_budget_finish((tick->>'lease')::uuid,(budget->>'id')::uuid,'completed','generated',a,'{"inputTokens":100,"outputTokens":200,"totalTokens":300}');
  fingerprint=encode(sha256(convert_to(a::text,'UTF8')),'hex');
  report=jsonb_build_object('fingerprint',fingerprint,'version','1.0.0','pass',true,'results',jsonb_build_array(
   jsonb_build_object('name','product_fact_check','version','1.0.0','pass',true),jsonb_build_object('name','editorial_originality','version','1.0.0','pass',true),jsonb_build_object('name','source_and_link_check','version','1.0.0','pass',true)));
  review=omni_article_skill_enqueue(a,(SELECT updated_at FROM articles WHERE id=a),fingerprint,source->>'fingerprint',report);ASSERT review->>'state'='queued';
  PERFORM omni_article_pipeline_finish((tick->>'lease')::uuid,'completed');
  tick=omni_article_pipeline_claim();ASSERT tick->>'stage'='review';
  review=omni_article_pipeline_skill_claim((tick->>'lease')::uuid);ASSERT review->>'state'='reviewing';ASSERT (review->>'article_id')::uuid=a;
  ASSERT omni_article_pipeline_skill_claim((tick->>'lease')::uuid) IS NULL;
  PERFORM omni_article_pipeline_provider_start((tick->>'lease')::uuid,(review->>'budget_run_id')::uuid);
  IF i=1 THEN
   BEGIN PERFORM omni_article_pipeline_skill_finish((review->>'id')::uuid,(review->>'lease_token')::uuid,'passed',jsonb_set(verdict,'{score}','89'));RAISE EXCEPTION 'threshold bypass';
   EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'skill_review_gate_failed' THEN RAISE;END IF;END;
  END IF;
  review=omni_article_pipeline_skill_finish((review->>'id')::uuid,(review->>'lease_token')::uuid,'passed',verdict);ASSERT review->>'state'='passed';
  IF i=1 THEN
   BEGIN
    UPDATE articles SET status='published',published_at=clock_timestamp(),metadata=metadata||jsonb_build_object('indexable',true,'autopilot_status','published','article_skill_receipt_id',review->>'id') WHERE id=a;
    RAISE EXCEPTION 'fixture_rollback';
   EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'fixture_rollback' THEN RAISE;END IF;END;
   ASSERT (SELECT first_published_at IS NULL FROM article_agent_publication_receipts WHERE article_id=a);
  END IF;
  UPDATE articles SET status='published',published_at=clock_timestamp(),metadata=metadata||jsonb_build_object('indexable',true,'autopilot_status','published','article_skill_receipt_id',review->>'id') WHERE id=a;
  -- Metadata changes and withdrawing/republishing the same page add no first publication.
  UPDATE articles SET metadata=metadata||'{"observed":true}' WHERE id=a;
  UPDATE articles SET status='draft',published_at=NULL WHERE id=a;
  UPDATE articles SET status='published',published_at=clock_timestamp() WHERE id=a;
  probe=omni_article_pipeline_next_public_probe((tick->>'lease')::uuid);ASSERT (probe->>'id')::uuid=a;
  daily=omni_article_pipeline_record_public_probe(a,(probe->>'attempt')::int,(probe->>'lease')::uuid,jsonb_build_object(
   'url','https://ilwirsports.app/blog/product-guide-'||i,'canonical','https://ilwirsports.app/blog/product-guide-'||i,'http_status',200,'sitemap_http_status',200,
   'article_heading',true,'article_schema',true,'meta_description',true,'noindex',false,'sitemap_member',true,'hero_observed',true));
  ASSERT daily->'verified'='true'::jsonb;
  PERFORM omni_article_pipeline_finish((tick->>'lease')::uuid,'completed');
 END LOOP;
 daily=omni_article_publication_day((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
 ASSERT daily->'published'='10'::jsonb AND daily->'publiclyVerified'='10'::jsonb AND daily->'attempted'='10'::jsonb AND daily->'generated'='10'::jsonb;
 ASSERT daily->'shortfall'='0'::jsonb AND daily->'generationRemaining'='0'::jsonb AND daily->'reviewRemaining'='0'::jsonb;
 ASSERT daily->'accepted'='false'::jsonb AND daily->'completeDay'='false'::jsonb;
 ASSERT (SELECT count(*) FROM article_agent_runs WHERE kind='review')=10;
 ASSERT (SELECT count(*) FROM article_agent_runs WHERE kind IN('product','hub'))=10;
 ASSERT (SELECT NOT history_known AND first_published_at IS NULL FROM article_agent_publication_receipts WHERE article_id='00000000-0000-4000-8000-000000000099');
 ASSERT jsonb_array_length(omni_article_pipeline_pending_products(3))=0;
 tick=omni_article_pipeline_claim();ASSERT tick->>'stage'='maintenance';
 BEGIN INSERT INTO article_agent_runs(run_day,kind,slot,status) VALUES((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date,'hub',1,'claimed');RAISE EXCEPTION 'legacy bypass';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'article_pipeline_reservation_required' THEN RAISE;END IF;END;
 PERFORM omni_article_pipeline_finish((tick->>'lease')::uuid,'completed');
 -- Clock-independent fixtures: PostgreSQL MYT midnight changes at UTC16:00.
 ASSERT ('2026-11-24T15:59:59.999Z'::timestamptz AT TIME ZONE 'Asia/Kuala_Lumpur')::date='2026-11-24';
 ASSERT ('2026-11-24T16:00:00Z'::timestamptz AT TIME ZONE 'Asia/Kuala_Lumpur')::date='2026-11-25';
 -- Complete-day reconciliation is a fixture only, never an assertion about live output.
 UPDATE article_agent_publication_receipts SET first_publication_day=first_publication_day-1 WHERE first_published_at IS NOT NULL;
 daily=omni_article_publication_day((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date-1);
 ASSERT daily->'accepted'='false'::jsonb AND daily->'fullDayObserved'='false'::jsonb;
 UPDATE article_agent_policy_windows SET started_at=((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date-1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
 daily=omni_article_publication_day((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date-1);
 ASSERT daily->'accepted'='true'::jsonb AND daily->'completeDay'='true'::jsonb;
 ASSERT daily->'generationRemaining'='0'::jsonb AND daily->'reviewRemaining'='0'::jsonb;
END $$;
SQL
q <<'SQL'
-- A second isolated-day fixture covers the actual hub queue, independent
-- receipt, stale revisions, and exclusion of already published queue entries.
UPDATE article_agent_runs SET run_day=run_day-1;
DO $$
DECLARE a uuid; body text; meta jsonb; draft_row public.articles; receipt jsonb; tick jsonb; review jsonb; fingerprint text;
 abandoned_review uuid; abandoned_budget uuid; retry_at timestamptz; review_count int;
 verdict jsonb:='{"score":95,"critical":[],"quality":[],"kind":"separate_model_review"}';
BEGIN
 SELECT string_agg('## Planning step '||i||E'\n\n'||repeat('Example '||i||' lists agreed roles, clear timing, fair rotation and a captain checklist. ',12),E'\n\n')
 INTO body FROM generate_series(1,8) i;
 body=body||E'\n\n[Sessions](/sessions) and [Clubs](/clubs).';
 meta=jsonb_build_object('auto',true,'article_agent','hub','manual_lock',false,'readiness_score',80,'autopilot_status','queued_independent_review',
  'editorial_brief',jsonb_build_object('slug','padel-fixture','title','Padel fixture planning guide','sport','padel','city','Kuala Lumpur','angle','Hypothetical planning example','links',jsonb_build_array('https://ilwirsports.app/sessions','https://ilwirsports.app/clubs')),
  'sources',jsonb_build_array('https://ilwirsports.app/sessions','https://ilwirsports.app/clubs'),'public_sessions_snapshot',jsonb_build_object('sport','padel','observed_at',clock_timestamp(),'public_upcoming',0,'cities','[]'::jsonb),
  'article_style',jsonb_build_object('version','ilwir-plain-language-1','flags','[]'::jsonb,'resultDigest',encode(sha256(convert_to(body,'UTF8')),'hex')));
 INSERT INTO articles(updated_at,status,slug,title,body_md,hero_url,faq,metadata,excerpt,seo_title,meta_description)
 VALUES(clock_timestamp(),'draft','padel-fixture','Padel fixture planning guide',body,'https://ilwirsports.app/og/cards/padel.png',
 (SELECT jsonb_agg(jsonb_build_object('q','Question '||i,'a','Agree with the captain before the example session begins and confirm the plan.')) FROM generate_series(1,4) i),meta,'An illustrative guide.','Padel planning','An illustrative planning fixture for review.') RETURNING * INTO draft_row;
 a=draft_row.id;ASSERT omni_article_editorial_database_gate(draft_row);
 ASSERT jsonb_array_length(omni_article_pipeline_pending_editorial(false,3))=1;
 fingerprint=encode(sha256(convert_to(a::text,'UTF8')),'hex');
 receipt=omni_article_editorial_skill_enqueue(a,draft_row.updated_at,jsonb_build_object('fingerprint',fingerprint,'version','2.0.0','pass',true,'results',jsonb_build_array(jsonb_build_object('name','editorial_source_check','version','2.0.0','pass',true))));
 ASSERT receipt->>'state'='queued';ASSERT jsonb_array_length(omni_article_pipeline_pending_editorial(false,3))=0;
 tick=omni_article_pipeline_claim();ASSERT tick->>'stage'='review';
 review=omni_article_pipeline_skill_claim((tick->>'lease')::uuid);ASSERT review->>'registry_version'='2.0.0';
 PERFORM omni_article_pipeline_provider_start((tick->>'lease')::uuid,(review->>'budget_run_id')::uuid);
 UPDATE articles SET updated_at=clock_timestamp(),body_md=body_md||E'\nA changed source revision.' WHERE id=a;
 review=omni_article_pipeline_skill_finish((review->>'id')::uuid,(review->>'lease_token')::uuid,'passed',verdict);ASSERT review->>'state'='stale';
 PERFORM omni_article_pipeline_finish((tick->>'lease')::uuid,'completed');
 UPDATE articles SET updated_at=clock_timestamp(),body_md=body WHERE id=a RETURNING * INTO draft_row;
 fingerprint=encode(sha256(convert_to(a::text||draft_row.updated_at::text,'UTF8')),'hex');
 receipt=omni_article_editorial_skill_enqueue(a,draft_row.updated_at,jsonb_build_object('fingerprint',fingerprint,'version','2.0.0','pass',true,'results',jsonb_build_array(jsonb_build_object('name','editorial_source_check','version','2.0.0','pass',true))));ASSERT receipt->>'state'='queued';
 tick=omni_article_pipeline_claim();ASSERT tick->>'stage'='generation';PERFORM omni_article_pipeline_finish((tick->>'lease')::uuid,'completed');
 tick=omni_article_pipeline_claim();ASSERT tick->>'stage'='review';
 review=omni_article_pipeline_skill_claim((tick->>'lease')::uuid);PERFORM omni_article_pipeline_provider_start((tick->>'lease')::uuid,(review->>'budget_run_id')::uuid);
 review=omni_article_pipeline_skill_finish((review->>'id')::uuid,(review->>'lease_token')::uuid,'passed',verdict);ASSERT review->>'state'='passed';
 ASSERT jsonb_array_length(omni_article_pipeline_pending_editorial(true,3))=1;
 UPDATE articles SET status='published',published_at=clock_timestamp(),metadata=metadata||jsonb_build_object('indexable',true,'article_skill_receipt_id',review->>'id') WHERE id=a;
 ASSERT jsonb_array_length(omni_article_pipeline_pending_editorial(true,3))=0;
 ASSERT (SELECT qualified FROM article_agent_publication_receipts WHERE article_id=a);
 PERFORM omni_article_pipeline_finish((tick->>'lease')::uuid,'completed');
 -- An uncertain crashed call keeps its original reservation and cannot start twice.
 tick=omni_article_pipeline_claim();ASSERT tick->>'stage'='generation';
 receipt=omni_article_pipeline_budget((tick->>'lease')::uuid,'hub','generation',10,(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
 PERFORM omni_article_pipeline_provider_start((tick->>'lease')::uuid,(receipt->>'id')::uuid);
 UPDATE omni_article_skill_policy SET pipeline_lease_until=clock_timestamp()-interval '1 second';
 tick=omni_article_pipeline_claim();ASSERT (SELECT status='failed' FROM article_agent_runs WHERE id=(receipt->>'id')::uuid);
 ASSERT (SELECT count(*) FROM article_agent_runs WHERE kind='hub' AND run_day=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)=1;
 PERFORM omni_article_pipeline_finish((tick->>'lease')::uuid,'completed');
 -- With writing exhausted, the sole abandoned review must recover without
 -- another queued review selecting the review stage. Its paid slot stays used.
 UPDATE omni_article_skill_policy SET pipeline_policy=pipeline_policy||'{"generationAttempts":1,"revisionAttempts":1}'::jsonb;
 UPDATE articles SET status='draft',published_at=NULL,updated_at=clock_timestamp() WHERE id=a RETURNING * INTO draft_row;
 fingerprint=encode(sha256(convert_to(a::text||draft_row.updated_at::text,'UTF8')),'hex');
 receipt=omni_article_editorial_skill_enqueue(a,draft_row.updated_at,jsonb_build_object('fingerprint',fingerprint,'version','2.0.0','pass',true,'results',jsonb_build_array(jsonb_build_object('name','editorial_source_check','version','2.0.0','pass',true))));
 ASSERT receipt->>'state'='queued';
 tick=omni_article_pipeline_claim();ASSERT tick->>'stage'='review';
 review=omni_article_pipeline_skill_claim((tick->>'lease')::uuid);ASSERT review->>'state'='reviewing';
 abandoned_review=(review->>'id')::uuid;abandoned_budget=(review->>'budget_run_id')::uuid;
 ASSERT omni_article_pipeline_provider_start((tick->>'lease')::uuid,abandoned_budget);
 SELECT count(*) INTO review_count FROM article_agent_runs WHERE kind='review' AND run_day=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
 UPDATE article_skill_receipts SET lease_until=clock_timestamp()-interval '1 second' WHERE id=abandoned_review;
 UPDATE omni_article_skill_policy SET pipeline_lease_until=clock_timestamp()-interval '1 second';
 tick=omni_article_pipeline_claim();ASSERT tick->>'stage'='maintenance';
 ASSERT (SELECT state='retry_wait' AND attempts=1 AND lease_token IS NULL AND lease_until IS NULL FROM article_skill_receipts WHERE id=abandoned_review);
 SELECT available_at INTO retry_at FROM article_skill_receipts WHERE id=abandoned_review;
 ASSERT retry_at>clock_timestamp()+interval '59 minutes';
 ASSERT (SELECT status='failed' AND provider_started_at IS NOT NULL FROM article_agent_runs WHERE id=abandoned_budget);
 ASSERT (SELECT count(*) FROM article_agent_runs WHERE kind='review' AND run_day=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)=review_count;
 PERFORM omni_article_pipeline_finish((tick->>'lease')::uuid,'completed');
 tick=omni_article_pipeline_claim();ASSERT tick->>'stage'='maintenance';
 ASSERT (SELECT available_at=retry_at FROM article_skill_receipts WHERE id=abandoned_review);
 PERFORM omni_article_pipeline_finish((tick->>'lease')::uuid,'completed');
 -- Advance only this disposable fixture's availability, not the real clock.
 UPDATE article_skill_receipts SET available_at=clock_timestamp()-interval '1 second' WHERE id=abandoned_review;
 tick=omni_article_pipeline_claim();ASSERT tick->>'stage'='review';
 review=omni_article_pipeline_skill_claim((tick->>'lease')::uuid);
 ASSERT (review->>'id')::uuid=abandoned_review AND (review->>'attempts')::int=2 AND (review->>'budget_run_id')::uuid<>abandoned_budget;
 ASSERT (SELECT count(*) FROM article_agent_runs WHERE kind='review' AND run_day=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)=review_count+1;
 ASSERT omni_article_pipeline_provider_start((tick->>'lease')::uuid,(review->>'budget_run_id')::uuid);
 review=omni_article_pipeline_skill_finish((review->>'id')::uuid,(review->>'lease_token')::uuid,'passed',verdict);ASSERT review->>'state'='passed';
 PERFORM omni_article_pipeline_finish((tick->>'lease')::uuid,'completed');
END $$;
SQL
if q -c 'SET ROLE authenticated; SELECT omni_article_pipeline_claim()' >"$tmp/acl" 2>&1; then exit 1; fi
grep -q 'permission denied' "$tmp/acl"
if q -c "UPDATE omni_article_skill_policy SET pipeline_policy=pipeline_policy- 'publicationTarget'" >"$tmp/policy" 2>&1; then exit 1; fi
grep -q 'violates check constraint' "$tmp/policy"
printf '%s\n' 'PASS native Article Brain: two real claim/budget connections, ten generations and ten independent review/publication receipts, first-publication replay/history exclusion, rollback, 90 score gate, bounded daily stages, MYT midnight/full-day window, hub review/revision/publication queue, exhausted-writing abandoned-review recovery/backoff/paid-slot retention, uncertain-call reservation, legacy/ACL/policy fail closed'
