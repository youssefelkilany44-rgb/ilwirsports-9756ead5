-- 20261022097000_session_reviews.sql — QR-verified session reviews and audited moderation.
-- Forward-only. Review identity and host are derived from auth.uid() and sessions.host_id.
SET lock_timeout = '8s';

ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'review_submitted';

-- T144 — the host's recap write-up. It lives on the session because it is a
-- property of the session, not of any one review. The index/noindex rule for a
-- recap counts its words, so it has to be stored somewhere real rather than
-- assembled from review text at read time.
ALTER TABLE public.sessions ADD COLUMN IF NOT EXISTS recap_text text;

CREATE TABLE public.session_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  reviewer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  host_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stars integer NOT NULL CHECK (stars BETWEEN 1 AND 5),
  tags text[] NOT NULL DEFAULT ARRAY[]::text[],
  review_text text NOT NULL DEFAULT '',
  consent_public boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'flagged')),
  created_at timestamptz NOT NULL DEFAULT now(),
  host_reply text,
  host_replied_at timestamptz,
  moderated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  moderation_reason text,
  moderated_at timestamptz,
  CONSTRAINT session_reviews_session_reviewer_unique UNIQUE (session_id, reviewer_id),
  CONSTRAINT session_reviews_text_length CHECK (char_length(review_text) <= 500),
  CONSTRAINT session_reviews_tag_count CHECK (cardinality(tags) <= 5),
  CONSTRAINT session_reviews_reply_pair CHECK ((host_reply IS NULL) = (host_replied_at IS NULL))
);

CREATE INDEX session_reviews_public_session_idx
  ON public.session_reviews (session_id, created_at DESC)
  WHERE status = 'visible' AND consent_public;

ALTER TABLE public.session_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_reviews_select_own_public_staff
  ON public.session_reviews FOR SELECT TO anon, authenticated
  USING (
    reviewer_id = (SELECT auth.uid())
    OR (status = 'visible' AND consent_public)
    OR (
      (SELECT auth.uid()) IS NOT NULL
      AND (
        public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
        OR public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
        OR public.has_role((SELECT auth.uid()), 'moderator'::public.app_role)
        OR public.has_role((SELECT auth.uid()), 'store_manager'::public.app_role)
        OR public.has_role((SELECT auth.uid()), 'tournament_manager'::public.app_role)
      )
    )
  );

REVOKE ALL ON TABLE public.session_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.session_reviews TO anon, authenticated;
GRANT ALL ON TABLE public.session_reviews TO service_role;

-- A conservative server-side filter for common profanity and direct contact details.
-- Staff moderation remains the authority for context-sensitive content.
CREATE OR REPLACE FUNCTION public.session_review_text_is_safe(_text text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT char_length(COALESCE(_text, '')) <= 500
    AND COALESCE(_text, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
    AND char_length(regexp_replace(COALESCE(_text, ''), '[^0-9]', '', 'g')) < 8
    AND COALESCE(_text, '') !~* '\m(fuck|shit|bitch|asshole|damn|crap)\M'
$$;

REVOKE ALL ON FUNCTION public.session_review_text_is_safe(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.session_review_text_is_safe(text) TO service_role;

CREATE OR REPLACE FUNCTION public.submit_session_review(
  _session_id uuid,
  _stars integer,
  _tags text[],
  _review_text text,
  _consent_public boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reviewer uuid := auth.uid();
  v_host uuid;
  v_end_at timestamptz;
  v_review_id uuid;
  v_text text := COALESCE(_review_text, '');
  v_tags text[] := COALESCE(_tags, ARRAY[]::text[]);
BEGIN
  IF v_reviewer IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '28000';
  END IF;
  IF _stars IS NULL OR _stars < 1 OR _stars > 5 THEN
    RAISE EXCEPTION 'invalid_review_stars' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_tags) > 5 THEN
    RAISE EXCEPTION 'too_many_review_tags' USING ERRCODE = '22023';
  END IF;
  IF NOT public.session_review_text_is_safe(v_text) THEN
    RAISE EXCEPTION 'review_text_not_allowed' USING ERRCODE = '22023';
  END IF;

  SELECT s.host_id, s.end_at
    INTO v_host, v_end_at
    FROM public.sessions AS s
   WHERE s.id = _session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_host = v_reviewer THEN
    RAISE EXCEPTION 'host_cannot_review_own_session' USING ERRCODE = '42501';
  END IF;
  IF v_end_at IS NULL OR v_end_at > now() OR now() > v_end_at + interval '14 days' THEN
    RAISE EXCEPTION 'review_window_closed' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM public.session_participants AS sp
     WHERE sp.session_id = _session_id
       AND sp.user_id = v_reviewer
       AND sp.status::text = 'attended'
       AND sp.attended_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'qr_verified_attendance_required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.session_reviews (
    session_id, reviewer_id, host_id, stars, tags, review_text, consent_public
  ) VALUES (
    _session_id, v_reviewer, v_host, _stars, v_tags, v_text, COALESCE(_consent_public, false)
  )
  RETURNING id INTO v_review_id;
  RETURN v_review_id;
END;
$$;

COMMENT ON FUNCTION public.submit_session_review(uuid, integer, text[], text, boolean) IS
  'Creates a review for the authenticated reviewer only after QR-stamped attendance and within 14 days of session end.';

CREATE TABLE public.session_review_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES public.session_reviews(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT session_review_reports_one_per_user UNIQUE (review_id, reporter_id)
);

CREATE INDEX session_review_reports_review_idx
  ON public.session_review_reports (review_id, created_at DESC);
ALTER TABLE public.session_review_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_review_reports_select_reporter_staff
  ON public.session_review_reports FOR SELECT TO authenticated
  USING (
    reporter_id = (SELECT auth.uid())
    OR (
      (SELECT auth.uid()) IS NOT NULL
      AND (
        public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
        OR public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
        OR public.has_role((SELECT auth.uid()), 'moderator'::public.app_role)
        OR public.has_role((SELECT auth.uid()), 'store_manager'::public.app_role)
        OR public.has_role((SELECT auth.uid()), 'tournament_manager'::public.app_role)
      )
    )
  );
REVOKE ALL ON TABLE public.session_review_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.session_review_reports TO authenticated;
GRANT ALL ON TABLE public.session_review_reports TO service_role;

CREATE OR REPLACE FUNCTION public.report_session_review(_review_id uuid, _reason text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reporter uuid := auth.uid();
  v_reviewer uuid;
  v_status text;
  v_consent boolean;
  v_report_id uuid;
BEGIN
  IF v_reporter IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '28000';
  END IF;
  IF char_length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'report_reason_required' USING ERRCODE = '22023';
  END IF;
  SELECT r.reviewer_id, r.status, r.consent_public
    INTO v_reviewer, v_status, v_consent
    FROM public.session_reviews AS r
   WHERE r.id = _review_id;
  IF NOT FOUND OR v_status <> 'visible' OR NOT v_consent THEN
    RAISE EXCEPTION 'review_not_reportable' USING ERRCODE = '22023';
  END IF;
  IF v_reviewer = v_reporter THEN
    RAISE EXCEPTION 'cannot_report_own_review' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.session_review_reports (review_id, reporter_id, reason)
  VALUES (_review_id, v_reporter, btrim(_reason))
  RETURNING id INTO v_report_id;
  RETURN v_report_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reply_session_review(_review_id uuid, _reply text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_host uuid;
  v_status text;
  v_consent boolean;
  v_existing_reply text;
  v_reply text := btrim(COALESCE(_reply, ''));
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '28000';
  END IF;
  IF v_reply = '' OR NOT public.session_review_text_is_safe(v_reply) THEN
    RAISE EXCEPTION 'reply_text_not_allowed' USING ERRCODE = '22023';
  END IF;
  SELECT r.host_id, r.status, r.consent_public, r.host_reply
    INTO v_host, v_status, v_consent, v_existing_reply
    FROM public.session_reviews AS r
   WHERE r.id = _review_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'review_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_host <> v_actor THEN
    RAISE EXCEPTION 'session_host_only' USING ERRCODE = '42501';
  END IF;
  IF v_status <> 'visible' OR NOT v_consent THEN
    RAISE EXCEPTION 'private_review_cannot_be_replied_to' USING ERRCODE = '42501';
  END IF;
  IF v_existing_reply IS NOT NULL THEN
    RAISE EXCEPTION 'review_reply_already_exists' USING ERRCODE = '23505';
  END IF;
  UPDATE public.session_reviews
     SET host_reply = v_reply, host_replied_at = now()
   WHERE id = _review_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.moderate_session_review(
  _review_id uuid,
  _status text,
  _reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_before text;
  v_reason text := btrim(COALESCE(_reason, ''));
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '28000';
  END IF;
  IF NOT (
    public.has_role(v_actor, 'admin'::public.app_role)
    OR public.has_role(v_actor, 'super_admin'::public.app_role)
    OR public.has_role(v_actor, 'moderator'::public.app_role)
    OR public.has_role(v_actor, 'store_manager'::public.app_role)
    OR public.has_role(v_actor, 'tournament_manager'::public.app_role)
  ) THEN
    RAISE EXCEPTION 'staff_only' USING ERRCODE = '42501';
  END IF;
  IF _status NOT IN ('visible', 'hidden', 'flagged') THEN
    RAISE EXCEPTION 'invalid_review_status' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_reason) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'moderation_reason_required' USING ERRCODE = '22023';
  END IF;

  SELECT r.status INTO v_before
    FROM public.session_reviews AS r
   WHERE r.id = _review_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'review_not_found' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.session_reviews
     SET status = _status,
         moderated_by = v_actor,
         moderation_reason = v_reason,
         moderated_at = now()
   WHERE id = _review_id;
  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (
    v_actor,
    'session_review.moderated',
    'session_review',
    _review_id::text,
    jsonb_build_object('status_before', v_before, 'status_after', _status)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.xp_on_session_review_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.reviewer_id IS NOT NULL THEN
    PERFORM public.award_xp(
      NEW.reviewer_id,
      10,
      'review_submitted'::public.xp_reason,
      'session_review',
      NEW.session_id,
      jsonb_build_object('session_id', NEW.session_id, 'rating_neutral', true)
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER session_review_award_xp
AFTER INSERT ON public.session_reviews
FOR EACH ROW EXECUTE FUNCTION public.xp_on_session_review_created();

REVOKE ALL ON FUNCTION public.submit_session_review(uuid, integer, text[], text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_session_review(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reply_session_review(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.moderate_session_review(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.xp_on_session_review_created() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_session_review(uuid, integer, text[], text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.report_session_review(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reply_session_review(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.moderate_session_review(uuid, text, text) TO authenticated;

COMMENT ON TABLE public.session_reviews IS
  'Session reviews require QR-stamped attendance; public reads require visible status and explicit consent.';
COMMENT ON TABLE public.session_review_reports IS
  'Private review reports. Reporters and staff may read; writes go through report_session_review.';
