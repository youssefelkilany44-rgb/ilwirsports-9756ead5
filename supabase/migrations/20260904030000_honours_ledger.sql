-- Migration: 20260904030000_honours_ledger.sql
-- Description: Honours ledger and balance view for Flex League match results.
-- Spec: specs/004-ilwir-experience-expansion/data-model.md (N1)
-- Tasks: T030, T031

-- 1. Create honours_ledger table
CREATE TABLE IF NOT EXISTS public.honours_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    delta INTEGER NOT NULL,
    reason TEXT NOT NULL,
    ref_type TEXT NOT NULL,
    ref_id UUID NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    migrated_from_xp_event_id UUID NULL,
    CONSTRAINT uq_honours_ledger_entry UNIQUE (user_id, ref_type, ref_id, reason)
);

-- Indexes for efficient lookups
CREATE INDEX IF NOT EXISTS idx_honours_ledger_user_id ON public.honours_ledger(user_id);
CREATE INDEX IF NOT EXISTS idx_honours_ledger_created_at ON public.honours_ledger(created_at DESC);

-- 2. Create honours_balance projection view
CREATE OR REPLACE VIEW public.honours_balance AS
SELECT
    user_id,
    COALESCE(SUM(delta), 0)::BIGINT AS balance,
    COUNT(*)::BIGINT AS transaction_count,
    MAX(created_at) AS last_awarded_at
FROM public.honours_ledger
GROUP BY user_id;

-- 3. RLS Security
ALTER TABLE public.honours_ledger ENABLE ROW LEVEL SECURITY;

-- Allow users to read their own honours transactions
DROP POLICY IF EXISTS "honours_ledger_read_own" ON public.honours_ledger;
CREATE POLICY "honours_ledger_read_own"
    ON public.honours_ledger
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- Allow staff/admins to inspect all honours
DROP POLICY IF EXISTS "honours_ledger_staff_read_all" ON public.honours_ledger;
CREATE POLICY "honours_ledger_staff_read_all"
    ON public.honours_ledger
    FOR SELECT
    TO authenticated
    USING (
        public.has_role(auth.uid(), 'admin') OR
        public.has_role(auth.uid(), 'super_admin') OR
        public.has_role(auth.uid(), 'tournament_manager')
    );

-- Lock down direct client mutations (write through SECURITY DEFINER only)
REVOKE INSERT, UPDATE, DELETE ON public.honours_ledger FROM anon, authenticated;

-- 4. SECURITY DEFINER write function for idempotent awards
CREATE OR REPLACE FUNCTION public.record_honours(
    _user_id UUID,
    _delta INTEGER,
    _reason TEXT,
    _ref_type TEXT,
    _ref_id UUID,
    _metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    _new_id UUID;
BEGIN
    INSERT INTO public.honours_ledger (
        user_id,
        delta,
        reason,
        ref_type,
        ref_id,
        metadata,
        created_at
    ) VALUES (
        _user_id,
        _delta,
        _reason,
        _ref_type,
        _ref_id,
        _metadata,
        NOW()
    )
    ON CONFLICT (user_id, ref_type, ref_id, reason) DO NOTHING
    RETURNING id INTO _new_id;

    RETURN _new_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_honours(UUID, INTEGER, TEXT, TEXT, UUID, JSONB) TO service_role;
