-- =====================================================================
-- Support-only ownership reassignment for Lovable Cloud project.
-- Run as a Postgres superuser on the project database.
--
-- Context: many public objects (tables, views, functions) are owned by
-- the sandbox_exec role from a prior recreation. This blocks migrations
-- and the email infra setup with "ERROR 42501: must be owner of ...".
-- =====================================================================

-- 1. Baseline counts BEFORE
SELECT 'before' AS phase,
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S')
     AND pg_get_userbyid(c.relowner)='sandbox_exec') AS sandbox_relations,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.prokind='f'
     AND pg_get_userbyid(p.proowner)='sandbox_exec') AS sandbox_functions;

-- 2. Reassign
REASSIGN OWNED BY sandbox_exec TO postgres;

-- 3. Targeted ALTERs (defensive — REASSIGN should cover these)
ALTER TABLE IF EXISTS public.achievements         OWNER TO postgres;
ALTER TABLE IF EXISTS public.email_send_log       OWNER TO postgres;
ALTER TABLE IF EXISTS public.email_send_state     OWNER TO postgres;
ALTER TABLE IF EXISTS public.sessions             OWNER TO postgres;
ALTER TABLE IF EXISTS public.session_participants OWNER TO postgres;
ALTER TABLE IF EXISTS public.session_chat_messages OWNER TO postgres;
ALTER TABLE IF EXISTS public.xp_events            OWNER TO postgres;

-- 4. Verify AFTER
SELECT 'after' AS phase,
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S')
     AND pg_get_userbyid(c.relowner)='sandbox_exec') AS sandbox_relations,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.prokind='f'
     AND pg_get_userbyid(p.proowner)='sandbox_exec') AS sandbox_functions;
