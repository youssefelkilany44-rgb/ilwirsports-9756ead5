-- Migration: 20260904020100_season_close_jobs_rls.sql
-- Description: Enable Row Level Security (RLS) on public.season_close_jobs with explicit policies.
-- Journey: specs/001-connected-competition-platform/journeys.md (J9)
-- Spec: specs/001-connected-competition-platform/spec.md (FR-080)
--
-- Context: public.season_close_jobs was created without RLS or policies in 20260903020500.
-- Enabling RLS prevents unauthenticated (anon) and unauthorized access via PostgREST.
-- The scheduler procedures (enqueue_season_close_job, claim_season_close_job) are SECURITY DEFINER,
-- so they bypass RLS and operate unimpeded.
--
-- PROPOSED ONLY — DO NOT APPLY TO LIVE DB WITHOUT OWNER APPROVAL.

ALTER TABLE public.season_close_jobs ENABLE ROW LEVEL SECURITY;

-- 1. service_role: full read/write access (used by server-side workers, cron, and edge functions via supabaseAdmin)
DO $$
BEGIN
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
END $$;

-- 2. authenticated admins: read/write visibility for monitoring and manual intervention
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'season_close_jobs' AND policyname = 'season_close_jobs_admin_all'
    ) THEN
        CREATE POLICY season_close_jobs_admin_all ON public.season_close_jobs
            FOR ALL
            TO authenticated
            USING (
                EXISTS (
                    SELECT 1 FROM public.user_roles
                    WHERE user_roles.user_id = auth.uid()
                      AND user_roles.role = 'admin'
                )
            )
            WITH CHECK (
                EXISTS (
                    SELECT 1 FROM public.user_roles
                    WHERE user_roles.user_id = auth.uid()
                      AND user_roles.role = 'admin'
                )
            );
    END IF;
END $$;

-- 3. anon: explicitly NO grant / NO policy exists. PostgREST anon queries will be denied (0 rows returned / 42501).
