
-- 1. Extend session_visibility enum with 'unlisted'
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'session_visibility' AND e.enumlabel = 'unlisted'
  ) THEN
    ALTER TYPE public.session_visibility ADD VALUE 'unlisted';
  END IF;
END$$;

-- 2. session_invites table
CREATE TABLE IF NOT EXISTS public.session_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  created_by uuid NOT NULL,
  invited_user_id uuid,
  token text UNIQUE,
  expires_at timestamptz,
  revoked_at timestamptz,
  used_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT session_invites_target_check
    CHECK (invited_user_id IS NOT NULL OR token IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS session_invites_session_idx ON public.session_invites(session_id);
CREATE INDEX IF NOT EXISTS session_invites_user_idx ON public.session_invites(invited_user_id);

ALTER TABLE public.session_invites ENABLE ROW LEVEL SECURITY;

-- Helper: is the current user the host of a session?
CREATE OR REPLACE FUNCTION public.is_session_host(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sessions WHERE id = _session_id AND host_id = _user_id
  )
$$;

-- Helper: does the user have an active invite for the session?
CREATE OR REPLACE FUNCTION public.has_session_invite(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.session_invites
    WHERE session_id = _session_id
      AND invited_user_id = _user_id
      AND revoked_at IS NULL
      AND (expires_at IS NULL OR expires_at > now())
  )
$$;

-- Policies on session_invites
DROP POLICY IF EXISTS "invites host manage" ON public.session_invites;
CREATE POLICY "invites host manage" ON public.session_invites
  FOR ALL TO authenticated
  USING (is_session_host(session_id, auth.uid()) OR has_role(auth.uid(),'admin'))
  WITH CHECK (is_session_host(session_id, auth.uid()) OR has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "invites read own" ON public.session_invites;
CREATE POLICY "invites read own" ON public.session_invites
  FOR SELECT TO authenticated
  USING (invited_user_id = auth.uid());

-- 3. Update sessions SELECT policy to include invited users
DROP POLICY IF EXISTS "sessions read public" ON public.sessions;
CREATE POLICY "sessions read public" ON public.sessions
  FOR SELECT TO authenticated
  USING (
    visibility = 'public'::session_visibility
    OR host_id = auth.uid()
    OR is_session_participant(id, auth.uid())
    OR (club_id IS NOT NULL AND visibility = 'club'::session_visibility AND is_club_member(club_id, auth.uid()))
    OR has_session_invite(id, auth.uid())
    OR has_role(auth.uid(),'admin')
  );

-- 4. Token-based session lookup (bypasses RLS, returns minimal info)
CREATE OR REPLACE FUNCTION public.get_session_by_invite_token(_token text)
RETURNS TABLE (
  id uuid,
  title text,
  description text,
  start_at timestamptz,
  end_at timestamptz,
  venue_name text,
  venue_address text,
  capacity integer,
  fee_cents integer,
  currency text,
  visibility session_visibility,
  status session_status,
  sport_id uuid,
  host_id uuid,
  lat double precision,
  lng double precision
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT s.id, s.title, s.description, s.start_at, s.end_at,
         s.venue_name, s.venue_address, s.capacity, s.fee_cents,
         s.currency, s.visibility, s.status, s.sport_id, s.host_id,
         s.lat, s.lng
  FROM public.sessions s
  JOIN public.session_invites i ON i.session_id = s.id
  WHERE i.token = _token
    AND i.revoked_at IS NULL
    AND (i.expires_at IS NULL OR i.expires_at > now())
  LIMIT 1;
END$$;

-- 5. Redeem invite token: ensures user becomes joined/waitlist regardless of RLS visibility
CREATE OR REPLACE FUNCTION public.redeem_session_invite(_token text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _sid uuid;
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT session_id INTO _sid FROM public.session_invites
   WHERE token = _token AND revoked_at IS NULL
     AND (expires_at IS NULL OR expires_at > now())
   LIMIT 1;
  IF _sid IS NULL THEN RAISE EXCEPTION 'Invalid or expired invite'; END IF;
  -- Materialize the invite for this user so RLS lets them see the session
  INSERT INTO public.session_invites(session_id, created_by, invited_user_id)
    VALUES (_sid, _uid, _uid)
    ON CONFLICT DO NOTHING;
  UPDATE public.session_invites SET used_count = used_count + 1 WHERE token = _token;
  RETURN _sid;
END$$;
