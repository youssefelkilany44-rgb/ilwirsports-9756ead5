-- Single source of truth for "is this user unlocked on this session?"
CREATE OR REPLACE FUNCTION public.is_session_unlocked(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    EXISTS (
      SELECT 1 FROM public.sessions s
      WHERE s.id = _session_id AND s.host_id = _user_id
    )
    OR EXISTS (
      SELECT 1
      FROM public.session_participants sp
      JOIN public.sessions s ON s.id = sp.session_id
      WHERE sp.session_id = _session_id
        AND sp.user_id = _user_id
        AND sp.status IN ('joined','attended')
        AND (
          COALESCE(s.fee_cents, 0) = 0
          OR EXISTS (
            SELECT 1 FROM public.participant_payments pp
            WHERE pp.session_id = _session_id
              AND pp.user_id = _user_id
              AND pp.status = 'approved'
          )
        )
    );
$$;

-- Make chat access delegate to the unified predicate so they cannot drift apart.
CREATE OR REPLACE FUNCTION public.can_access_session_chat(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.is_session_unlocked(_session_id, _user_id);
$$;
