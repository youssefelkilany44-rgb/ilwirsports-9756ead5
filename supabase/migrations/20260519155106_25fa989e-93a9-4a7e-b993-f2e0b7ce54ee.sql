-- Privacy controls on profiles_private
ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS session_visibility text NOT NULL DEFAULT 'public'
    CHECK (session_visibility IN ('public','followers','invite_only','private')),
  ADD COLUMN IF NOT EXISTS online_status_visibility text NOT NULL DEFAULT 'everyone'
    CHECK (online_status_visibility IN ('everyone','followers','nobody')),
  ADD COLUMN IF NOT EXISTS invite_permission text NOT NULL DEFAULT 'open'
    CHECK (invite_permission IN ('open','approval','friends')),
  ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz;

-- Blocked users
CREATE TABLE IF NOT EXISTS public.user_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS user_blocks_blocker_idx ON public.user_blocks(blocker_id);
CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON public.user_blocks(blocked_id);

ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_blocks select own"
  ON public.user_blocks FOR SELECT TO authenticated
  USING (blocker_id = auth.uid());

CREATE POLICY "user_blocks insert own"
  ON public.user_blocks FOR INSERT TO authenticated
  WITH CHECK (blocker_id = auth.uid());

CREATE POLICY "user_blocks delete own"
  ON public.user_blocks FOR DELETE TO authenticated
  USING (blocker_id = auth.uid());