-- ============================================================================
-- Migration: 20260904120000_club_chat_schema.sql
-- Spec: 002-club-chat (T-CH01, T-CH02)
-- Description: Club Chat schema, RLS policies, mute table, and moderation logs.
-- ============================================================================

-- 1. Channels
CREATE TABLE IF NOT EXISTS public.club_chat_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  retention_days integer NOT NULL DEFAULT 90,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_club_chat_channel_club UNIQUE (club_id)
);

-- 2. Messages
CREATE TABLE IF NOT EXISTS public.club_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.club_chat_channels(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  body text NOT NULL CHECK (char_length(trim(body)) > 0 AND char_length(body) <= 2000),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Reports
CREATE TABLE IF NOT EXISTS public.club_chat_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.club_chat_messages(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text NOT NULL,
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Moderation Logs
CREATE TABLE IF NOT EXISTS public.club_chat_moderation_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  target_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('delete_message', 'mute_member', 'remove_member')),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Member Mutes
CREATE TABLE IF NOT EXISTS public.club_member_mutes (
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  muted_until timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, user_id)
);

-- Indices
CREATE INDEX IF NOT EXISTS idx_club_chat_messages_channel_active
  ON public.club_chat_messages(channel_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_club_chat_messages_sender
  ON public.club_chat_messages(sender_id);

CREATE INDEX IF NOT EXISTS idx_club_member_mutes_active
  ON public.club_member_mutes(club_id, user_id, muted_until);

CREATE INDEX IF NOT EXISTS idx_club_chat_reports_message
  ON public.club_chat_reports(message_id);

CREATE INDEX IF NOT EXISTS idx_club_chat_mod_logs_club
  ON public.club_chat_moderation_logs(club_id, created_at DESC);

-- Enable RLS on all tables
ALTER TABLE public.club_chat_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_chat_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_chat_moderation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_member_mutes ENABLE ROW LEVEL SECURITY;

-- Revoke all from anon/public (Zero unauthenticated access per spec)
REVOKE ALL ON public.club_chat_channels FROM anon, public;
REVOKE ALL ON public.club_chat_messages FROM anon, public;
REVOKE ALL ON public.club_chat_reports FROM anon, public;
REVOKE ALL ON public.club_chat_moderation_logs FROM anon, public;
REVOKE ALL ON public.club_member_mutes FROM anon, public;

-- Grant permissions to authenticated and service_role
GRANT SELECT ON public.club_chat_channels TO authenticated;
GRANT INSERT, UPDATE ON public.club_chat_channels TO authenticated;
GRANT ALL ON public.club_chat_channels TO service_role;

GRANT SELECT, INSERT, UPDATE ON public.club_chat_messages TO authenticated;
GRANT ALL ON public.club_chat_messages TO service_role;

GRANT SELECT, INSERT, UPDATE ON public.club_chat_reports TO authenticated;
GRANT ALL ON public.club_chat_reports TO service_role;

GRANT SELECT, INSERT ON public.club_chat_moderation_logs TO authenticated;
GRANT ALL ON public.club_chat_moderation_logs TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.club_member_mutes TO authenticated;
GRANT ALL ON public.club_member_mutes TO service_role;

-- Policies for club_chat_channels
CREATE POLICY "club_chat_channels_select"
  ON public.club_chat_channels FOR SELECT TO authenticated
  USING ((enabled AND public.is_club_member(club_id, auth.uid())) OR public.is_club_admin(club_id, auth.uid()));

CREATE POLICY "club_chat_channels_admin_modify"
  ON public.club_chat_channels FOR ALL TO authenticated
  USING (public.is_club_admin(club_id, auth.uid()))
  WITH CHECK (public.is_club_admin(club_id, auth.uid()));

-- Policies for club_chat_messages
CREATE POLICY "club_chat_messages_select"
  ON public.club_chat_messages FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.club_chat_channels c
      WHERE c.id = channel_id
        AND (c.enabled OR public.is_club_admin(c.club_id, auth.uid()))
        AND public.is_club_member(c.club_id, auth.uid())
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks ub
      WHERE ub.blocker_id = auth.uid() AND ub.blocked_id = sender_id
    )
  );

CREATE POLICY "club_chat_messages_insert"
  ON public.club_chat_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.club_chat_channels c
      WHERE c.id = channel_id
        AND c.enabled
        AND public.is_club_member(c.club_id, auth.uid())
        AND NOT EXISTS (
          SELECT 1 FROM public.club_member_mutes m
          WHERE m.club_id = c.club_id AND m.user_id = auth.uid() AND m.muted_until > now()
        )
    )
  );

CREATE POLICY "club_chat_messages_soft_delete"
  ON public.club_chat_messages FOR UPDATE TO authenticated
  USING (
    sender_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.club_chat_channels c
      WHERE c.id = channel_id AND public.is_club_admin(c.club_id, auth.uid())
    )
  )
  WITH CHECK (deleted_at IS NOT NULL);

-- Policies for club_chat_reports
CREATE POLICY "club_chat_reports_insert"
  ON public.club_chat_reports FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());

CREATE POLICY "club_chat_reports_select_admin"
  ON public.club_chat_reports FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.club_chat_messages m
      JOIN public.club_chat_channels c ON c.id = m.channel_id
      WHERE m.id = message_id AND public.is_club_admin(c.club_id, auth.uid())
    )
  );

-- Policies for club_chat_moderation_logs
CREATE POLICY "club_chat_mod_logs_select_admin"
  ON public.club_chat_moderation_logs FOR SELECT TO authenticated
  USING (public.is_club_admin(club_id, auth.uid()));

CREATE POLICY "club_chat_mod_logs_insert_admin"
  ON public.club_chat_moderation_logs FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid() AND public.is_club_admin(club_id, auth.uid()));

-- Policies for club_member_mutes
CREATE POLICY "club_member_mutes_select"
  ON public.club_member_mutes FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_club_admin(club_id, auth.uid()));

CREATE POLICY "club_member_mutes_admin_manage"
  ON public.club_member_mutes FOR ALL TO authenticated
  USING (public.is_club_admin(club_id, auth.uid()))
  WITH CHECK (public.is_club_admin(club_id, auth.uid()));
