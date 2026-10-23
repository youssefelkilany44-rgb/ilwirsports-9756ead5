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
  reviewer_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  host_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stars integer NOT NULL CHECK (stars BETWEEN 1 AND 5),
  tags text[] NOT NULL DEFAULT ARRAY[]::text[],
  review_text text NOT NULL DEFAULT '',
  consent_public boolean NOT NULL DEFAULT false,
  reviewer_kind text NOT NULL DEFAULT 'verified' CHECK (reviewer_kind IN ('verified', 'member', 'guest')),
  verified_attendance boolean NOT NULL DEFAULT false,
  guest_name text CHECK (guest_name IS NULL OR char_length(btrim(guest_name)) BETWEEN 1 AND 80),
  guest_email_hash text CHECK (guest_email_hash IS NULL OR guest_email_hash ~ '^[0-9a-f]{64}$'),
  ip_hash text,
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'flagged', 'pending', 'deleted')),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  host_reply text,
  host_replied_at timestamptz,
  moderated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  moderation_reason text,
  moderated_at timestamptz,
  CONSTRAINT session_reviews_session_reviewer_unique UNIQUE (session_id, reviewer_id),
  CONSTRAINT session_reviews_reviewer_identity_check CHECK (
    (reviewer_kind IN ('verified', 'member') AND reviewer_id IS NOT NULL)
    OR (reviewer_kind = 'guest' AND reviewer_id IS NULL AND guest_name IS NOT NULL AND guest_email_hash IS NOT NULL)
  ),
  CONSTRAINT session_reviews_text_length CHECK (char_length(review_text) <= 500),
  CONSTRAINT session_reviews_tag_count CHECK (cardinality(tags) <= 5),
  CONSTRAINT session_reviews_reply_pair CHECK ((host_reply IS NULL) = (host_replied_at IS NULL))
);

CREATE UNIQUE INDEX session_reviews_guest_session_email_unique
  ON public.session_reviews (session_id, guest_email_hash)
  WHERE guest_email_hash IS NOT NULL;

CREATE INDEX session_reviews_guest_ip_window_idx
  ON public.session_reviews (ip_hash, created_at DESC)
  WHERE ip_hash IS NOT NULL;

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
  _consent_public boolean,
  _allow_unverified_member boolean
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
  v_verified boolean := false;
  v_kind text := 'verified';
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

  SELECT EXISTS (
    SELECT 1
      FROM public.session_participants AS sp
     WHERE sp.session_id = _session_id
       AND sp.user_id = v_reviewer
       AND sp.status::text = 'attended'
       AND sp.attended_at IS NOT NULL
  ) INTO v_verified;

  IF NOT v_verified THEN
    IF NOT COALESCE(_allow_unverified_member, false) THEN
      RAISE EXCEPTION 'qr_verified_attendance_required' USING ERRCODE = '42501';
    END IF;
    v_kind := 'member';
  ELSE
    v_kind := 'verified';
  END IF;

  INSERT INTO public.session_reviews (
    session_id, reviewer_id, host_id, stars, tags, review_text, consent_public,
    reviewer_kind, verified_attendance, status
  ) VALUES (
    _session_id, v_reviewer, v_host, _stars, v_tags, v_text, COALESCE(_consent_public, false),
    v_kind, v_verified, 'visible'
  )
  RETURNING id INTO v_review_id;
  RETURN v_review_id;
END;
$$;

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
BEGIN
  RETURN public.submit_session_review(
    _session_id,
    _stars,
    _tags,
    _review_text,
    _consent_public,
    false
  );
END;
$$;

COMMENT ON FUNCTION public.submit_session_review(uuid, integer, text[], text, boolean) IS
  'Creates a review for the authenticated reviewer only after QR-stamped attendance and within 14 days of session end.';

CREATE OR REPLACE FUNCTION public.submit_member_session_review(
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
BEGIN
  RETURN public.submit_session_review(
    _session_id,
    _stars,
    _tags,
    _review_text,
    _consent_public,
    true
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_guest_session_review(
  _session_id uuid,
  _stars integer,
  _tags text[],
  _review_text text,
  _consent_public boolean,
  _guest_name text,
  _guest_email_hash text,
  _ip_hash text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_host uuid;
  v_end_at timestamptz;
  v_review_id uuid;
  v_text text := COALESCE(_review_text, '');
  v_tags text[] := COALESCE(_tags, ARRAY[]::text[]);
  v_guest_name text := btrim(COALESCE(_guest_name, ''));
  v_email_hash text := btrim(COALESCE(_guest_email_hash, ''));
  v_ip_hash text := NULLIF(btrim(COALESCE(_ip_hash, '')), '');
  v_ip_count integer := 0;
BEGIN
  IF _stars IS NULL OR _stars < 1 OR _stars > 5 THEN
    RAISE EXCEPTION 'invalid_review_stars' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_tags) > 5 THEN
    RAISE EXCEPTION 'too_many_review_tags' USING ERRCODE = '22023';
  END IF;
  IF NOT public.session_review_text_is_safe(v_text) THEN
    RAISE EXCEPTION 'review_text_not_allowed' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_guest_name) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'invalid_guest_name' USING ERRCODE = '22023';
  END IF;
  IF v_email_hash ~ '@' OR v_email_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_guest_email_hash' USING ERRCODE = '22023';
  END IF;

  SELECT s.host_id, s.end_at
    INTO v_host, v_end_at
    FROM public.sessions AS s
   WHERE s.id = _session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_end_at IS NULL OR v_end_at > now() OR now() > v_end_at + interval '14 days' THEN
    RAISE EXCEPTION 'review_window_closed' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(_session_id::text || ':' || v_email_hash));
  IF EXISTS (
    SELECT 1
      FROM public.session_reviews AS sr
     WHERE sr.session_id = _session_id
       AND sr.guest_email_hash = v_email_hash
  ) THEN
    RAISE EXCEPTION 'guest_review_rate_limited' USING ERRCODE = '42900';
  END IF;

  IF v_ip_hash IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('guest_ip:' || v_ip_hash));
    SELECT count(*)::integer
      INTO v_ip_count
      FROM public.session_reviews AS sr
     WHERE sr.ip_hash = v_ip_hash
       AND sr.created_at >= now() - interval '1 hour';
    IF v_ip_count >= 3 THEN
      RAISE EXCEPTION 'guest_review_rate_limited' USING ERRCODE = '42900';
    END IF;
  END IF;

  INSERT INTO public.session_reviews (
    session_id, reviewer_id, host_id, stars, tags, review_text, consent_public,
    reviewer_kind, verified_attendance, guest_name, guest_email_hash, ip_hash, status
  ) VALUES (
    _session_id, NULL, v_host, _stars, v_tags, v_text, COALESCE(_consent_public, false),
    'guest', false, v_guest_name, v_email_hash, v_ip_hash, 'pending'
  )
  RETURNING id INTO v_review_id;
  RETURN v_review_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_session_review_aggregate(_session_id uuid)
RETURNS TABLE (
  review_count integer,
  avg_stars numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    count(*)::integer AS review_count,
    ROUND(AVG(r.stars)::numeric, 2) AS avg_stars
  FROM public.session_reviews AS r
  WHERE r.session_id = _session_id
    AND r.status = 'visible'
    AND r.consent_public = true
    AND r.verified_attendance = true
    AND r.reviewer_kind = 'verified';
$$;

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
  v_session_id uuid;
  v_agg_count integer := 0;
  v_agg_avg numeric := NULL;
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

  IF _status NOT IN ('visible', 'hidden', 'flagged', 'hide', 'restore', 'soft_delete', 'purge') THEN
    RAISE EXCEPTION 'invalid_review_status' USING ERRCODE = '22023';
  END IF;

  IF _status IN ('soft_delete', 'purge') AND NOT v_is_admin THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;

  IF _status IN ('hide', 'restore') AND NOT (v_is_admin OR v_is_mod) THEN
    RAISE EXCEPTION 'staff_only' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_reason) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'moderation_reason_required' USING ERRCODE = '22023';
  END IF;

  IF _status IN ('hide', 'restore', 'soft_delete', 'purge') AND char_length(v_reason) < 8 THEN
    RAISE EXCEPTION 'moderation_reason_too_short' USING ERRCODE = '22023';
  END IF;

  SELECT r.status, r.deleted_at, r.session_id
    INTO v_before, v_deleted_at, v_session_id
    FROM public.session_reviews AS r
   WHERE r.id = _review_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'review_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF _status IN ('hide', 'hidden') THEN
    v_after := 'hidden';
    UPDATE public.session_reviews
       SET status = 'hidden',
           moderated_by = v_actor,
           moderation_reason = v_reason,
           moderated_at = now()
     WHERE id = _review_id;
  ELSIF _status = 'flagged' THEN
    v_after := 'flagged';
    UPDATE public.session_reviews
       SET status = 'flagged',
           moderated_by = v_actor,
           moderation_reason = v_reason,
           moderated_at = now()
     WHERE id = _review_id;
  ELSIF _status IN ('restore', 'visible') THEN
    IF v_deleted_at IS NOT NULL AND v_deleted_at < now() - interval '30 days' THEN
      RAISE EXCEPTION 'restore_window_expired' USING ERRCODE = '22023';
    END IF;
    v_after := 'visible';
    UPDATE public.session_reviews
       SET status = 'visible',
           deleted_at = NULL,
           moderated_by = v_actor,
           moderation_reason = v_reason,
           moderated_at = now()
     WHERE id = _review_id;
  ELSIF _status = 'soft_delete' THEN
    v_after := 'deleted';
    UPDATE public.session_reviews
       SET status = 'deleted',
           deleted_at = now(),
           moderated_by = v_actor,
           moderation_reason = v_reason,
           moderated_at = now()
     WHERE id = _review_id;
  ELSIF _status = 'purge' THEN
    IF v_before <> 'deleted' THEN
      RAISE EXCEPTION 'soft_delete_required_before_purge' USING ERRCODE = '22023';
    END IF;
    v_after := 'purged';
    DELETE FROM public.session_reviews
     WHERE id = _review_id;
  END IF;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (
    v_actor,
    'session_review.moderated',
    'session_review',
    _review_id::text,
    jsonb_build_object(
      'action', _status,
      'status_before', v_before,
      'status_after', v_after,
      'reason', v_reason
    )
  );

  SELECT agg.review_count, agg.avg_stars
    INTO v_agg_count, v_agg_avg
    FROM public.get_session_review_aggregate(v_session_id) AS agg;

  RETURN jsonb_build_object(
    'session_id', v_session_id,
    'status_before', v_before,
    'status_after', v_after,
    'review_count', COALESCE(v_agg_count, 0),
    'avg_stars', v_agg_avg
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
  IF NEW.reviewer_id IS NOT NULL AND NEW.verified_attendance = true THEN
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
REVOKE ALL ON FUNCTION public.submit_session_review(uuid, integer, text[], text, boolean, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.submit_member_session_review(uuid, integer, text[], text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.submit_guest_session_review(uuid, integer, text[], text, boolean, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_session_review_aggregate(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.report_session_review(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reply_session_review(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.moderate_session_review(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.xp_on_session_review_created() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_session_review(uuid, integer, text[], text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_session_review(uuid, integer, text[], text, boolean, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_member_session_review(uuid, integer, text[], text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_guest_session_review(uuid, integer, text[], text, boolean, text, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_session_review_aggregate(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.report_session_review(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reply_session_review(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.moderate_session_review(uuid, text, text) TO authenticated;

COMMENT ON TABLE public.session_reviews IS
  'Session reviews require QR-stamped attendance; public reads require visible status and explicit consent.';
COMMENT ON TABLE public.session_review_reports IS
  'Private review reports. Reporters and staff may read; writes go through report_session_review.';
