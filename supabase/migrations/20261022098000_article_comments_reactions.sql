-- Spec 022 / RV T145 — article comments and reactions.
-- Forward-only. Comment and reaction writes are RPC-only; public reads expose
-- visible comments on published articles and never expose moderation metadata.
SET lock_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.article_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 1000),
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'flagged', 'deleted')),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  moderated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  moderation_reason text,
  moderated_at timestamptz
);

CREATE INDEX IF NOT EXISTS article_comments_public_idx
  ON public.article_comments (article_id, created_at DESC)
  WHERE status = 'visible';

CREATE TABLE IF NOT EXISTS public.article_reactions (
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (article_id, user_id)
);

CREATE INDEX IF NOT EXISTS article_reactions_article_idx
  ON public.article_reactions (article_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.article_comment_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid NOT NULL REFERENCES public.article_comments(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT article_comment_reports_one_per_user UNIQUE (comment_id, reporter_id)
);

CREATE INDEX IF NOT EXISTS article_comment_reports_comment_idx
  ON public.article_comment_reports (comment_id, created_at DESC);

CREATE INDEX IF NOT EXISTS article_comments_user_idx
  ON public.article_comments (user_id);

-- One hourly bucket per signed-in author. The row is changed only by the
-- submit RPC and is never exposed to browser roles. The counter has no upper
-- bound here: the 6th comment in a window must reach the RPC's own check and
-- raise comment_rate_limited (42900). A table CHECK would raise a check_violation
-- first, which the client cannot tell apart from a server fault.
CREATE TABLE IF NOT EXISTS public.article_comment_rate_limits (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL,
  comment_count integer NOT NULL DEFAULT 0 CHECK (comment_count >= 0),
  PRIMARY KEY (user_id, window_start)
);

-- Re-run safety: an earlier apply created the table with the 0-5 bound.
ALTER TABLE public.article_comment_rate_limits
  DROP CONSTRAINT IF EXISTS article_comment_rate_limits_comment_count_check;
ALTER TABLE public.article_comment_rate_limits
  ADD CONSTRAINT article_comment_rate_limits_comment_count_check CHECK (comment_count >= 0);

ALTER TABLE public.article_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_comment_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_comment_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS article_comments_public_read ON public.article_comments;
CREATE POLICY article_comments_public_read
  ON public.article_comments FOR SELECT TO anon, authenticated
  USING (
    (
      status = 'visible'
      AND EXISTS (
        SELECT 1 FROM public.articles AS a
         WHERE a.id = article_comments.article_id
           AND a.status = 'published'
      )
    )
    OR user_id = (SELECT auth.uid())
    OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'moderator'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'store_manager'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'tournament_manager'::public.app_role)
  );

DROP POLICY IF EXISTS article_reactions_own_or_staff_read ON public.article_reactions;
CREATE POLICY article_reactions_own_or_staff_read
  ON public.article_reactions FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'moderator'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'store_manager'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'tournament_manager'::public.app_role)
  );

DROP POLICY IF EXISTS article_comment_reports_reporter_or_staff_read ON public.article_comment_reports;
CREATE POLICY article_comment_reports_reporter_or_staff_read
  ON public.article_comment_reports FOR SELECT TO authenticated
  USING (
    reporter_id = (SELECT auth.uid())
    OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'moderator'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'store_manager'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'tournament_manager'::public.app_role)
  );

REVOKE ALL ON TABLE public.article_comments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.article_reactions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.article_comment_reports FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.article_comment_rate_limits FROM PUBLIC, anon, authenticated;
-- Keep moderation metadata server-side. Column privileges are separate from
-- RLS: a visible row can be read by browser roles, but the moderation actor,
-- reason, and timestamp must stay available only to service-role callers.
GRANT SELECT (id, article_id, user_id, body, status, created_at)
  ON TABLE public.article_comments TO anon, authenticated;
GRANT SELECT ON TABLE public.article_reactions TO authenticated;
GRANT SELECT ON TABLE public.article_comment_reports TO authenticated;
GRANT ALL ON TABLE public.article_comments, public.article_reactions,
  public.article_comment_reports, public.article_comment_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.article_comment_text_is_safe(_text text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  -- Phone-like: a run of 9 or more digits, where the run may contain single spaces
  -- or dashes between digits. Ordinary dates such as 22/10/2026 pass.
  SELECT char_length(COALESCE(_text, '')) BETWEEN 1 AND 1000
    AND COALESCE(_text, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
    AND COALESCE(_text, '') !~ '[0-9]([ -]?[0-9]){8,}'
    AND COALESCE(_text, '') !~* '\m(fuck|shit|bitch|asshole|damn|crap)\M';
$$;

REVOKE ALL ON FUNCTION public.article_comment_text_is_safe(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.article_comment_text_is_safe(text) TO service_role;

CREATE OR REPLACE FUNCTION public.submit_article_comment(_article_id uuid, _body text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_body text := btrim(COALESCE(_body, ''));
  v_window_start timestamptz := date_trunc('hour', now());
  v_count integer;
  v_comment_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '28000';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.articles AS a
     WHERE a.id = _article_id AND a.status = 'published'
  ) THEN
    RAISE EXCEPTION 'published_article_required' USING ERRCODE = '42501';
  END IF;
  IF NOT public.article_comment_text_is_safe(v_body) THEN
    RAISE EXCEPTION 'comment_text_not_allowed' USING ERRCODE = '22023';
  END IF;

  -- Serialize a user's bucket update so concurrent submits cannot bypass the cap.
  PERFORM pg_advisory_xact_lock(hashtext(v_actor::text));
  INSERT INTO public.article_comment_rate_limits (user_id, window_start, comment_count)
  VALUES (v_actor, v_window_start, 1)
  ON CONFLICT (user_id, window_start) DO UPDATE
    SET comment_count = public.article_comment_rate_limits.comment_count + 1
  RETURNING comment_count INTO v_count;
  IF v_count > 5 THEN
    RAISE EXCEPTION 'comment_rate_limited' USING ERRCODE = '42900';
  END IF;

  INSERT INTO public.article_comments (article_id, user_id, body)
  VALUES (_article_id, v_actor, v_body)
  RETURNING id INTO v_comment_id;
  RETURN v_comment_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.react_to_article(_article_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_inserted boolean;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '28000';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.articles AS a
     WHERE a.id = _article_id AND a.status = 'published'
  ) THEN
    RAISE EXCEPTION 'published_article_required' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.article_reactions (article_id, user_id)
  VALUES (_article_id, v_actor)
  ON CONFLICT (article_id, user_id) DO NOTHING
  RETURNING true INTO v_inserted;
  RETURN COALESCE(v_inserted, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_article_reaction(_article_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '28000';
  END IF;
  DELETE FROM public.article_reactions
   WHERE article_id = _article_id AND user_id = v_actor;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.report_article_comment(_comment_id uuid, _reason text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_status text;
  v_report_id uuid;
  v_reason text := btrim(COALESCE(_reason, ''));
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '28000';
  END IF;
  IF char_length(v_reason) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'report_reason_required' USING ERRCODE = '22023';
  END IF;
  SELECT c.user_id, c.status INTO v_owner, v_status
    FROM public.article_comments AS c
   WHERE c.id = _comment_id;
  IF NOT FOUND OR v_status <> 'visible' THEN
    RAISE EXCEPTION 'comment_not_reportable' USING ERRCODE = '22023';
  END IF;
  IF v_owner = v_actor THEN
    RAISE EXCEPTION 'cannot_report_own_comment' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.article_comment_reports (comment_id, reporter_id, reason)
  VALUES (_comment_id, v_actor, v_reason)
  RETURNING id INTO v_report_id;
  RETURN v_report_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.moderate_article_comment(
  _comment_id uuid,
  _status text,
  _reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_is_admin boolean := false;
  v_is_mod boolean := false;
  v_is_other_staff boolean := false;
  v_before text;
  v_after text;
  v_deleted_at timestamptz;
  v_article_id uuid;
  v_action text;
  v_visible_count integer := 0;
  v_reason text := btrim(COALESCE(_reason, ''));
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '28000';
  END IF;

  v_is_admin :=
    public.has_role(v_actor, 'admin'::public.app_role)
    OR public.has_role(v_actor, 'super_admin'::public.app_role);
  v_is_mod := public.has_role(v_actor, 'moderator'::public.app_role);
  v_is_other_staff :=
    public.has_role(v_actor, 'store_manager'::public.app_role)
    OR public.has_role(v_actor, 'tournament_manager'::public.app_role);

  IF NOT (v_is_admin OR v_is_mod OR v_is_other_staff) THEN
    RAISE EXCEPTION 'staff_only' USING ERRCODE = '42501';
  END IF;

  -- Normalise FIRST: every gate below reads v_action, so an alias cannot skip a
  -- check that its canonical form would have passed. NULL is refused outright.
  IF _status IS NULL THEN
    RAISE EXCEPTION 'invalid_comment_status' USING ERRCODE = '22023';
  END IF;
  v_action := CASE _status
                WHEN 'hidden' THEN 'hide'
                WHEN 'visible' THEN 'restore'
                ELSE _status
              END;
  IF v_action NOT IN ('hide', 'flagged', 'restore', 'soft_delete', 'purge') THEN
    RAISE EXCEPTION 'invalid_comment_status' USING ERRCODE = '22023';
  END IF;

  IF v_action IN ('soft_delete', 'purge') AND NOT v_is_admin THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;

  IF v_action IN ('hide', 'restore') AND NOT (v_is_admin OR v_is_mod) THEN
    RAISE EXCEPTION 'staff_only' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_reason) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'moderation_reason_required' USING ERRCODE = '22023';
  END IF;

  IF v_action IN ('hide', 'restore', 'soft_delete', 'purge') AND char_length(v_reason) < 8 THEN
    RAISE EXCEPTION 'moderation_reason_too_short' USING ERRCODE = '22023';
  END IF;

  SELECT c.status, c.deleted_at, c.article_id
    INTO v_before, v_deleted_at, v_article_id
    FROM public.article_comments AS c
   WHERE c.id = _comment_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'comment_not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Bringing a soft-deleted comment back is an admin decision.
  IF v_action = 'restore' AND v_before = 'deleted' AND NOT v_is_admin THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;

  IF v_action = 'hide' THEN
    v_after := 'hidden';
    UPDATE public.article_comments
       SET status = 'hidden',
           moderated_by = v_actor,
           moderation_reason = v_reason,
           moderated_at = now()
     WHERE id = _comment_id;
  ELSIF v_action = 'flagged' THEN
    v_after := 'flagged';
    UPDATE public.article_comments
       SET status = 'flagged',
           moderated_by = v_actor,
           moderation_reason = v_reason,
           moderated_at = now()
     WHERE id = _comment_id;
  ELSIF v_action = 'restore' THEN
    IF v_deleted_at IS NOT NULL AND v_deleted_at < now() - interval '30 days' THEN
      RAISE EXCEPTION 'restore_window_expired' USING ERRCODE = '22023';
    END IF;
    v_after := 'visible';
    UPDATE public.article_comments
       SET status = 'visible',
           deleted_at = NULL,
           moderated_by = v_actor,
           moderation_reason = v_reason,
           moderated_at = now()
     WHERE id = _comment_id;
  ELSIF v_action = 'soft_delete' THEN
    v_after := 'deleted';
    UPDATE public.article_comments
       SET status = 'deleted',
           deleted_at = now(),
           moderated_by = v_actor,
           moderation_reason = v_reason,
           moderated_at = now()
     WHERE id = _comment_id;
  ELSIF v_action = 'purge' THEN
    IF v_before <> 'deleted' THEN
      RAISE EXCEPTION 'soft_delete_required_before_purge' USING ERRCODE = '22023';
    END IF;
    v_after := 'purged';
    DELETE FROM public.article_comments
     WHERE id = _comment_id;
  END IF;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (
    v_actor,
    'article_comment.moderated',
    'article_comment',
    _comment_id::text,
    jsonb_build_object(
      'action', v_action,
      'status_before', v_before,
      'status_after', v_after,
      'reason', v_reason
    )
  );

  SELECT count(*)::integer
    INTO v_visible_count
    FROM public.article_comments AS c
   WHERE c.article_id = v_article_id
     AND c.status = 'visible';

  RETURN jsonb_build_object(
    'article_id', v_article_id,
    'status_before', v_before,
    'status_after', v_after,
    'visible_comment_count', COALESCE(v_visible_count, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_article_comment(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.react_to_article(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.remove_article_reaction(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_article_comment(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.moderate_article_comment(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_article_comment(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.react_to_article(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_article_reaction(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.report_article_comment(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.moderate_article_comment(uuid, text, text) TO authenticated;

COMMENT ON TABLE public.article_comments IS
  'Authenticated article comments. Writes use submit_article_comment; public reads require visible status and a published article.';
COMMENT ON TABLE public.article_reactions IS
  'One authenticated reaction per article and user. Writes use react_to_article or remove_article_reaction.';
COMMENT ON TABLE public.article_comment_reports IS
  'Private article comment reports. Reports are submitted through report_article_comment and reviewed by staff.';
