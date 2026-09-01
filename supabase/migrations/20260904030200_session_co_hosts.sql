-- Migration: 20260904030200_session_co_hosts.sql
-- Description: Session co-hosts authority and assignment structure.
-- Spec: specs/004-ilwir-experience-expansion/data-model.md (N6)
-- Tasks: T110, T111

CREATE TABLE IF NOT EXISTS public.session_co_hosts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    granted_by UUID NOT NULL REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ NULL,
    CONSTRAINT uq_active_co_host UNIQUE NULLS NOT DISTINCT (session_id, user_id, revoked_at)
);

CREATE INDEX IF NOT EXISTS idx_session_co_hosts_session ON public.session_co_hosts(session_id);
CREATE INDEX IF NOT EXISTS idx_session_co_hosts_user ON public.session_co_hosts(user_id);

-- RLS Security
ALTER TABLE public.session_co_hosts ENABLE ROW LEVEL SECURITY;

-- Read policy: participants, hosts, co-hosts, admins
DROP POLICY IF EXISTS "session_co_hosts_read" ON public.session_co_hosts;
CREATE POLICY "session_co_hosts_read"
    ON public.session_co_hosts
    FOR SELECT
    TO authenticated
    USING (
        auth.uid() = user_id OR
        auth.uid() = granted_by OR
        EXISTS (
            SELECT 1 FROM public.sessions s
            WHERE s.id = session_id AND (s.host_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
        )
    );

-- Write policy: only the primary session host can grant or revoke
DROP POLICY IF EXISTS "session_co_hosts_host_manage" ON public.session_co_hosts;
CREATE POLICY "session_co_hosts_host_manage"
    ON public.session_co_hosts
    FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.sessions s
            WHERE s.id = session_id AND s.host_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.sessions s
            WHERE s.id = session_id AND s.host_id = auth.uid()
        )
    );
