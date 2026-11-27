-- Read only, approved isolated target only. Pin reviewed result into grant; never self-authorize.
WITH history AS (
 SELECT jsonb_agg(to_jsonb(h) ORDER BY h.version) AS rows FROM supabase_migrations.schema_migrations h
), finalizers AS (
 SELECT jsonb_agg(jsonb_build_array(p.oid::regprocedure::text,pg_get_functiondef(p.oid),pg_get_userbyid(p.proowner),p.proacl::text,p.proconfig) ORDER BY p.oid::regprocedure::text) AS rows
 FROM pg_proc p WHERE p.oid IN ('public.finalize_commerce_quote(uuid,jsonb)'::regprocedure,'public.finalize_personalized_commerce_quote(uuid,jsonb)'::regprocedure)
)
SELECT CASE WHEN history.rows IS NULL OR finalizers.rows IS NULL THEN NULL ELSE
 encode(sha256(convert_to(jsonb_build_array(current_user,history.rows,finalizers.rows)::text,'UTF8')),'hex') END AS history_sha256
FROM history CROSS JOIN finalizers;
