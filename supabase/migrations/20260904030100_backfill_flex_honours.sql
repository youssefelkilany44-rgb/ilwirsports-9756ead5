-- Migration: 20260904030100_backfill_flex_honours.sql
-- Description: Backfill historical flex_honours rows from xp_events into honours_ledger.
-- Spec: specs/004-ilwir-experience-expansion/data-model.md (N2)
-- Tasks: T032, T033, T034

-- Idempotent backfill: copies rows without touching or deleting xp_events historical rows.
-- NOTE: xp_events was created in 20260512084657 with `ref_type text, ref_id uuid`.
-- An earlier revision of this file used the non-existent column names it had invented,
-- failed with 42703 and rolled back in full, so no partial rows were ever written.
-- The owner ran the corrected statement in the SQL editor on 2026-09-02; this file now
-- matches what was run, and ON CONFLICT makes a replay a no-op.
INSERT INTO public.honours_ledger (
    user_id,
    delta,
    reason,
    ref_type,
    ref_id,
    metadata,
    created_at,
    migrated_from_xp_event_id
)
SELECT
    x.user_id,
    x.amount AS delta,
    'flex_honours' AS reason,
    COALESCE(x.ref_type, 'flex_match') AS ref_type,
    COALESCE(x.ref_id, x.id) AS ref_id,
    COALESCE(x.metadata, '{}'::jsonb) AS metadata,
    x.created_at,
    x.id AS migrated_from_xp_event_id
FROM public.xp_events x
WHERE x.reason = 'flex_honours'
ON CONFLICT (user_id, ref_type, ref_id, reason) DO NOTHING;
