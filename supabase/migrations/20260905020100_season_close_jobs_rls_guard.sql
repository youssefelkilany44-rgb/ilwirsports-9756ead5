-- Migration: 20260905020100_season_close_jobs_rls_guard.sql
-- Description: Guarded RLS and policy definition for public.season_close_jobs.
-- Uses to_regclass check to avoid "relation does not exist" errors,
-- and public.has_role(auth.uid(), 'admin') instead of inline user_roles queries.
-- PROPOSED ONLY — DO NOT APPLY TO LIVE DB WITHOUT OWNER APPROVAL.

DO $$
BEGIN
    IF to_regclass('public.season_close_jobs') IS NOT NULL THEN
        ALTER TABLE public.season_close_jobs ENABLE ROW LEVEL SECURITY;

        -- 1. service_role: full read/write access (used by server-side workers, cron, and edge functions via supabaseAdmin)
        IF NOT EXISTS (
            SELECT 1 FROM pg_policies 
            WHERE tablename = 'season_close_jobs' AND policyname = 'season_close_jobs_service_role_all'
        ) THEN
            CREATE POLICY season_close_jobs_service_role_all ON public.season_close_jobs
                FOR ALL
                TO service_role
                USING (true)
                WITH CHECK (true);
        END IF;

        -- 2. authenticated admins: read/write visibility for monitoring and manual intervention via public.has_role
        IF NOT EXISTS (
            SELECT 1 FROM pg_policies 
            WHERE tablename = 'season_close_jobs' AND policyname = 'season_close_jobs_admin_all'
        ) THEN
            CREATE POLICY season_close_jobs_admin_all ON public.season_close_jobs
                FOR ALL
                TO authenticated
                USING (public.has_role(auth.uid(), 'admin'))
                WITH CHECK (public.has_role(auth.uid(), 'admin'));
        END IF;
    ELSE
        RAISE NOTICE 'public.season_close_jobs does not exist; skipping RLS enforcement until table is created.';
    END IF;
END $$;
