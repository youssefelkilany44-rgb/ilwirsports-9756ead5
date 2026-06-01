-- ========== Phase 7: Chat extensions ==========
DO $$ BEGIN
  CREATE TYPE public.chat_kind AS ENUM ('text','image','voice','system');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.session_chat_messages
  ADD COLUMN IF NOT EXISTS kind public.chat_kind NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS media_width int,
  ADD COLUMN IF NOT EXISTS media_height int,
  ADD COLUMN IF NOT EXISTS duration_ms int,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE TABLE IF NOT EXISTS public.session_chat_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.session_chat_messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (message_id, user_id, emoji)
);
ALTER TABLE public.session_chat_reactions ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_chat_reactions_msg ON public.session_chat_reactions(message_id);

DROP POLICY IF EXISTS "reactions read" ON public.session_chat_reactions;
CREATE POLICY "reactions read" ON public.session_chat_reactions FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.session_chat_messages m
  WHERE m.id = message_id AND (
    public.is_session_participant(m.session_id, auth.uid())
    OR EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = m.session_id AND s.host_id = auth.uid())
  )
));
DROP POLICY IF EXISTS "reactions write own" ON public.session_chat_reactions;
CREATE POLICY "reactions write own" ON public.session_chat_reactions FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.session_chat_messages m
    WHERE m.id = message_id AND (
      public.is_session_participant(m.session_id, auth.uid())
      OR EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = m.session_id AND s.host_id = auth.uid())
    )
  )
);
DROP POLICY IF EXISTS "reactions delete own" ON public.session_chat_reactions;
CREATE POLICY "reactions delete own" ON public.session_chat_reactions FOR DELETE TO authenticated
USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.session_chat_reads (
  session_id uuid NOT NULL,
  user_id uuid NOT NULL,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, user_id)
);
ALTER TABLE public.session_chat_reads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "reads read" ON public.session_chat_reads;
CREATE POLICY "reads read" ON public.session_chat_reads FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "reads write own" ON public.session_chat_reads;
CREATE POLICY "reads write own" ON public.session_chat_reads FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "reads update own" ON public.session_chat_reads;
CREATE POLICY "reads update own" ON public.session_chat_reads FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

ALTER PUBLICATION supabase_realtime ADD TABLE public.session_chat_reactions;
ALTER TABLE public.session_chat_reactions REPLICA IDENTITY FULL;

-- chat-media bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('chat-media', 'chat-media', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "chat-media public read" ON storage.objects;
CREATE POLICY "chat-media public read" ON storage.objects FOR SELECT
USING (bucket_id = 'chat-media');

DROP POLICY IF EXISTS "chat-media participant upload" ON storage.objects;
CREATE POLICY "chat-media participant upload" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'chat-media'
  AND auth.uid()::text = (storage.foldername(name))[2]
  AND (
    public.is_session_participant(((storage.foldername(name))[1])::uuid, auth.uid())
    OR EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = ((storage.foldername(name))[1])::uuid AND s.host_id = auth.uid())
  )
);

DROP POLICY IF EXISTS "chat-media own delete" ON storage.objects;
CREATE POLICY "chat-media own delete" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'chat-media' AND auth.uid()::text = (storage.foldername(name))[2]);

-- ========== Phase 8: Clubs ==========
ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_recruiting boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS member_count int NOT NULL DEFAULT 0;

-- Backfill member counts
UPDATE public.clubs c
SET member_count = COALESCE((SELECT count(*) FROM public.club_members m WHERE m.club_id = c.id), 0);

-- Trigger to keep member_count in sync
CREATE OR REPLACE FUNCTION public.club_members_count_sync()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    UPDATE public.clubs SET member_count = member_count + 1 WHERE id = NEW.club_id;
  ELSIF (TG_OP = 'DELETE') THEN
    UPDATE public.clubs SET member_count = GREATEST(member_count - 1, 0) WHERE id = OLD.club_id;
  END IF;
  RETURN NULL;
END $fn$;

DROP TRIGGER IF EXISTS trg_club_members_count ON public.club_members;
CREATE TRIGGER trg_club_members_count
AFTER INSERT OR DELETE ON public.club_members
FOR EACH ROW EXECUTE FUNCTION public.club_members_count_sync();

-- Auto-add creator as owner
CREATE OR REPLACE FUNCTION public.clubs_after_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  INSERT INTO public.club_members(club_id, user_id, role)
  VALUES (NEW.id, NEW.owner_id, 'owner')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $fn$;

DROP TRIGGER IF EXISTS trg_clubs_after_insert ON public.clubs;
CREATE TRIGGER trg_clubs_after_insert
AFTER INSERT ON public.clubs
FOR EACH ROW EXECUTE FUNCTION public.clubs_after_insert();

-- Announcements
CREATE TABLE IF NOT EXISTS public.club_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  author_id uuid NOT NULL,
  title text NOT NULL,
  body text,
  pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.club_announcements ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_club_ann_club ON public.club_announcements(club_id, created_at DESC);

DROP POLICY IF EXISTS "ann read" ON public.club_announcements;
CREATE POLICY "ann read" ON public.club_announcements FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "ann admin write" ON public.club_announcements;
CREATE POLICY "ann admin write" ON public.club_announcements FOR ALL TO authenticated
USING (public.is_club_admin(club_id, auth.uid()) OR public.has_role(auth.uid(),'admin'))
WITH CHECK (public.is_club_admin(club_id, auth.uid()) OR public.has_role(auth.uid(),'admin'));

DROP TRIGGER IF EXISTS trg_club_ann_updated ON public.club_announcements;
CREATE TRIGGER trg_club_ann_updated BEFORE UPDATE ON public.club_announcements
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Rankings
CREATE TABLE IF NOT EXISTS public.club_rankings (
  club_id uuid NOT NULL,
  user_id uuid NOT NULL,
  points int NOT NULL DEFAULT 0,
  wins int NOT NULL DEFAULT 0,
  losses int NOT NULL DEFAULT 0,
  mvp_count int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, user_id)
);
ALTER TABLE public.club_rankings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "rank read" ON public.club_rankings;
CREATE POLICY "rank read" ON public.club_rankings FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "rank admin write" ON public.club_rankings;
CREATE POLICY "rank admin write" ON public.club_rankings FOR ALL TO authenticated
USING (public.is_club_admin(club_id, auth.uid()) OR public.has_role(auth.uid(),'admin'))
WITH CHECK (public.is_club_admin(club_id, auth.uid()) OR public.has_role(auth.uid(),'admin'));

-- Tournament match completion -> ranking updates
CREATE OR REPLACE FUNCTION public.tournament_match_settle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _home_pts int := 0; _away_pts int := 0;
  _u uuid;
BEGIN
  IF NEW.completed_at IS NULL OR (OLD.completed_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  IF NEW.home_score IS NULL OR NEW.away_score IS NULL THEN RETURN NEW; END IF;

  IF NEW.home_score > NEW.away_score THEN _home_pts := 3;
  ELSIF NEW.home_score < NEW.away_score THEN _away_pts := 3;
  ELSE _home_pts := 1; _away_pts := 1; END IF;

  IF NEW.home_club IS NOT NULL THEN
    FOR _u IN SELECT user_id FROM public.club_members WHERE club_id = NEW.home_club LOOP
      INSERT INTO public.club_rankings(club_id, user_id, points, wins, losses)
      VALUES (NEW.home_club, _u, _home_pts, CASE WHEN _home_pts = 3 THEN 1 ELSE 0 END, CASE WHEN _away_pts = 3 THEN 1 ELSE 0 END)
      ON CONFLICT (club_id, user_id) DO UPDATE SET
        points = club_rankings.points + EXCLUDED.points,
        wins = club_rankings.wins + EXCLUDED.wins,
        losses = club_rankings.losses + EXCLUDED.losses,
        updated_at = now();
    END LOOP;
  END IF;
  IF NEW.away_club IS NOT NULL THEN
    FOR _u IN SELECT user_id FROM public.club_members WHERE club_id = NEW.away_club LOOP
      INSERT INTO public.club_rankings(club_id, user_id, points, wins, losses)
      VALUES (NEW.away_club, _u, _away_pts, CASE WHEN _away_pts = 3 THEN 1 ELSE 0 END, CASE WHEN _home_pts = 3 THEN 1 ELSE 0 END)
      ON CONFLICT (club_id, user_id) DO UPDATE SET
        points = club_rankings.points + EXCLUDED.points,
        wins = club_rankings.wins + EXCLUDED.wins,
        losses = club_rankings.losses + EXCLUDED.losses,
        updated_at = now();
    END LOOP;
  END IF;

  IF NEW.mvp_user_id IS NOT NULL THEN
    INSERT INTO public.club_rankings(club_id, user_id, mvp_count, points)
    VALUES (COALESCE(NEW.home_club, NEW.away_club), NEW.mvp_user_id, 1, 1)
    ON CONFLICT (club_id, user_id) DO UPDATE SET
      mvp_count = club_rankings.mvp_count + 1,
      points = club_rankings.points + 1,
      updated_at = now();
  END IF;

  RETURN NEW;
END $fn$;

DROP TRIGGER IF EXISTS trg_match_settle ON public.tournament_matches;
CREATE TRIGGER trg_match_settle
AFTER UPDATE ON public.tournament_matches
FOR EACH ROW EXECUTE FUNCTION public.tournament_match_settle();

-- club-media bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('club-media', 'club-media', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "club-media read" ON storage.objects;
CREATE POLICY "club-media read" ON storage.objects FOR SELECT USING (bucket_id = 'club-media');

DROP POLICY IF EXISTS "club-media admin upload" ON storage.objects;
CREATE POLICY "club-media admin upload" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'club-media'
  AND public.is_club_admin(((storage.foldername(name))[1])::uuid, auth.uid())
);

DROP POLICY IF EXISTS "club-media admin delete" ON storage.objects;
CREATE POLICY "club-media admin delete" ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'club-media'
  AND public.is_club_admin(((storage.foldername(name))[1])::uuid, auth.uid())
);

DROP POLICY IF EXISTS "club-media admin update" ON storage.objects;
CREATE POLICY "club-media admin update" ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'club-media'
  AND public.is_club_admin(((storage.foldername(name))[1])::uuid, auth.uid())
);