-- Sessions Phase A+B — fixtures, teams, captains, switch requests

CREATE TABLE IF NOT EXISTS public.session_fixtures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  generated_by uuid NOT NULL REFERENCES auth.users(id),
  generation_method text NOT NULL CHECK (generation_method IN ('manual','balanced_shuffle','ai_smart_balance')),
  generated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz DEFAULT NULL,
  version int NOT NULL DEFAULT 1,
  UNIQUE (session_id, version)
);
CREATE INDEX IF NOT EXISTS session_fixtures_session_idx ON public.session_fixtures(session_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_fixtures TO authenticated;
GRANT ALL ON public.session_fixtures TO service_role;
ALTER TABLE public.session_fixtures ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.session_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fixture_id uuid NOT NULL REFERENCES public.session_fixtures(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  team_index int NOT NULL,
  team_name text NOT NULL,
  team_color text NOT NULL DEFAULT '#10b981',
  captain_user_id uuid REFERENCES auth.users(id) DEFAULT NULL,
  UNIQUE (fixture_id, team_index)
);
CREATE INDEX IF NOT EXISTS session_teams_session_idx ON public.session_teams(session_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_teams TO authenticated;
GRANT ALL ON public.session_teams TO service_role;
ALTER TABLE public.session_teams ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.session_team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  fixture_id uuid NOT NULL REFERENCES public.session_fixtures(id) ON DELETE CASCADE,
  team_id uuid REFERENCES public.session_teams(id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id),
  is_bench boolean NOT NULL DEFAULT false,
  joined_team_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fixture_id, user_id)
);
CREATE INDEX IF NOT EXISTS session_team_members_session_idx ON public.session_team_members(session_id);
CREATE INDEX IF NOT EXISTS session_team_members_user_idx ON public.session_team_members(user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_team_members TO authenticated;
GRANT ALL ON public.session_team_members TO service_role;
ALTER TABLE public.session_team_members ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.session_team_switch_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  fixture_id uuid NOT NULL REFERENCES public.session_fixtures(id) ON DELETE CASCADE,
  requester_user_id uuid NOT NULL REFERENCES auth.users(id),
  from_team_id uuid REFERENCES public.session_teams(id) ON DELETE SET NULL,
  to_team_id uuid NOT NULL REFERENCES public.session_teams(id) ON DELETE CASCADE,
  reason text DEFAULT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','withdrawn')),
  decided_by uuid REFERENCES auth.users(id),
  decided_at timestamptz DEFAULT NULL,
  decision_note text DEFAULT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS session_team_switch_pending_idx
  ON public.session_team_switch_requests(to_team_id, status) WHERE status = 'pending';

GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_team_switch_requests TO authenticated;
GRANT ALL ON public.session_team_switch_requests TO service_role;
ALTER TABLE public.session_team_switch_requests ENABLE ROW LEVEL SECURITY;

-- Helpers
CREATE OR REPLACE FUNCTION public.is_session_host(p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.sessions WHERE id = p_session AND host_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.is_session_participant(p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.session_participants
    WHERE session_id = p_session AND user_id = auth.uid()
      AND status IN ('joined','attended','waitlist')
  );
$$;

-- Policies
CREATE POLICY "fixtures_host_write" ON public.session_fixtures
  FOR ALL TO authenticated
  USING (public.is_session_host(session_id))
  WITH CHECK (public.is_session_host(session_id));
CREATE POLICY "fixtures_participant_read" ON public.session_fixtures
  FOR SELECT TO authenticated
  USING (public.is_session_participant(session_id));

CREATE POLICY "teams_host_write" ON public.session_teams
  FOR ALL TO authenticated
  USING (public.is_session_host(session_id))
  WITH CHECK (public.is_session_host(session_id));
CREATE POLICY "teams_participant_read" ON public.session_teams
  FOR SELECT TO authenticated
  USING (public.is_session_participant(session_id));

CREATE POLICY "team_members_host_write" ON public.session_team_members
  FOR ALL TO authenticated
  USING (public.is_session_host(session_id))
  WITH CHECK (public.is_session_host(session_id));
CREATE POLICY "team_members_participant_read" ON public.session_team_members
  FOR SELECT TO authenticated
  USING (public.is_session_participant(session_id));

CREATE POLICY "switch_create" ON public.session_team_switch_requests
  FOR INSERT TO authenticated
  WITH CHECK (requester_user_id = auth.uid() AND public.is_session_participant(session_id));
CREATE POLICY "switch_read" ON public.session_team_switch_requests
  FOR SELECT TO authenticated
  USING (
    requester_user_id = auth.uid()
    OR public.is_session_host(session_id)
    OR EXISTS (
      SELECT 1 FROM public.session_teams t
      WHERE t.id = session_team_switch_requests.to_team_id AND t.captain_user_id = auth.uid()
    )
  );
CREATE POLICY "switch_decide" ON public.session_team_switch_requests
  FOR UPDATE TO authenticated
  USING (
    public.is_session_host(session_id)
    OR EXISTS (SELECT 1 FROM public.session_teams t WHERE t.id = to_team_id AND t.captain_user_id = auth.uid())
    OR requester_user_id = auth.uid()
  );

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.session_fixtures;
ALTER PUBLICATION supabase_realtime ADD TABLE public.session_teams;
ALTER PUBLICATION supabase_realtime ADD TABLE public.session_team_members;
ALTER PUBLICATION supabase_realtime ADD TABLE public.session_team_switch_requests;
