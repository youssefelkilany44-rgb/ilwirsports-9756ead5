-- Allow anonymous discovery of public, non-cancelled sessions only.
-- Private/club/unlisted rows remain hidden because the existing
-- "sessions read public" policy is restricted to authenticated and this
-- new policy only matches visibility='public'.
CREATE POLICY "sessions read public anon"
ON public.sessions
FOR SELECT
TO anon
USING (
  visibility = 'public'::session_visibility
  AND status <> 'cancelled'::session_status
);