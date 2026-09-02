-- Migration: 20260903020500_season_close_scheduler.sql
-- Description: Concurrency-safe scheduled close and retry table and procedures.
-- Gated: DO NOT APPLY WITHOUT OWNER APPROVAL.
--
-- This migration provides:
-- 1. season_close_jobs: Concurrency-safe queue with unique dedupe key
-- 2. process_scheduled_season_close: Advisory-locked runner dispatching season.close
--    to closeLeagueSeason (for team format) or closeFlexSeason (for flex format).

-- Concurrency-safe queue for season close tasks with idempotency dedupe
CREATE TABLE IF NOT EXISTS public.season_close_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    season_id UUID NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
    dedupe_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    attempts INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 3,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for scheduler polling
CREATE INDEX IF NOT EXISTS idx_season_close_jobs_pending 
ON public.season_close_jobs(status, created_at) 
WHERE status = 'pending';

-- Function to enqueue a season close with dedupe
CREATE OR REPLACE FUNCTION public.enqueue_season_close_job(
    _season_id UUID,
    _dedupe_key TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_dedupe TEXT;
    v_job_id UUID;
BEGIN
    -- Derive deterministic dedupe key if not provided: season.close:<season_id>
    v_dedupe := coalesce(_dedupe_key, 'season.close:' || _season_id::text);

    INSERT INTO public.season_close_jobs (season_id, dedupe_key, status)
    VALUES (_season_id, v_dedupe, 'pending')
    ON CONFLICT (dedupe_key) DO UPDATE
        SET updated_at = now()
    RETURNING id INTO v_job_id;

    RETURN v_job_id;
END;
$$;

-- Scheduler worker procedure with transaction advisory lock for concurrency safety.
-- Evaluates whether to dispatch closeLeagueSeason (team format) or closeFlexSeason (flex format).
CREATE OR REPLACE FUNCTION public.claim_season_close_job(
    _worker_id TEXT
)
RETURNS TABLE (
    job_id UUID,
    season_id UUID,
    format TEXT,
    dedupe_key TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_job RECORD;
    v_format TEXT;
BEGIN
    -- Acquire advisory lock for concurrency dedupe
    IF NOT pg_try_advisory_xact_lock(hashtext('season.close.scheduler')) THEN
        RETURN;
    END IF;

    -- Pick the oldest pending job
    SELECT j.id, j.season_id, j.dedupe_key
    INTO v_job
    FROM public.season_close_jobs j
    WHERE j.status = 'pending' AND j.attempts < j.max_attempts
    ORDER BY j.created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;

    IF v_job.id IS NULL THEN
        RETURN;
    END IF;

    -- Look up format to determine whether to call closeLeagueSeason or closeFlexSeason
    SELECT l.format INTO v_format
    FROM public.league_seasons s
    JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = v_job.season_id;

    -- Mark job as processing
    UPDATE public.season_close_jobs
    SET status = 'processing',
        attempts = attempts + 1,
        updated_at = now()
    WHERE id = v_job.id;

    job_id := v_job.id;
    season_id := v_job.season_id;
    format := coalesce(v_format, 'team');
    dedupe_key := v_job.dedupe_key;
    RETURN NEXT;
END;
$$;
