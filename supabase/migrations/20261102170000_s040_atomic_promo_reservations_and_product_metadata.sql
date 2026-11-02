-- R028-40: one durable, service-only reservation authority for promotional
-- notifications. A reservation is never released after an ambiguous provider
-- result. Campaign, direct store-launch, and enqueue_notification paths share
-- one user/event key and one serialized rolling 24-hour cap. Store/drop campaign
-- categories require notif_drops; all store-launch identities require both
-- notif_promos and notif_drops regardless of source or supplied category.
-- Results are returned as one JSONB
-- array to avoid PostgREST row caps truncating committed reservations.
-- This also repairs product metadata snapshot writes from S-019 publish effects.
-- Forward-only. Do not apply against live traffic from this worktree.
SET lock_timeout = '8s';

CREATE TABLE public.promo_delivery_reservations (
  user_id uuid NOT NULL,
  event_key text NOT NULL CHECK (length(event_key) BETWEEN 1 AND 240),
  source text NOT NULL CHECK (source IN ('campaign_dispatch', 'store_launch_direct', 'enqueue_notification')),
  campaign_id uuid,
  reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, event_key)
);

CREATE INDEX promo_delivery_reservations_user_time_idx
  ON public.promo_delivery_reservations (user_id, reserved_at DESC);

ALTER TABLE public.promo_delivery_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promo_delivery_reservations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.promo_delivery_reservations TO service_role;

COMMENT ON TABLE public.promo_delivery_reservations IS
  'Durable at-most-once promo event reservations. Rows count against the recipient rolling cap even after uncertain provider outcomes.';

CREATE OR REPLACE FUNCTION public.reserve_promo_delivery_slots_rows(
  p_user_ids uuid[],
  p_event_key text,
  p_source text,
  p_campaign_id uuid DEFAULT NULL,
  p_require_store_drops boolean DEFAULT false
)
RETURNS TABLE(user_id uuid, allowed boolean, reason text)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_user_id uuid;
  v_pref public.profiles_private%ROWTYPE;
  v_found boolean;
  v_local_time time;
  v_timezone text;
  v_event_count integer;
  v_event_seen boolean;
  v_require_store_drops boolean;
  v_now timestamptz := clock_timestamp();
BEGIN
  v_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
  IF v_role IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'PROMO_RESERVATION_SERVICE_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_event_key IS NULL OR length(btrim(p_event_key)) = 0
     OR length(p_event_key) > 240
     OR p_source IS NULL
     OR p_source NOT IN ('campaign_dispatch', 'store_launch_direct', 'enqueue_notification')
     OR p_user_ids IS NULL
     OR p_require_store_drops IS NULL THEN
    RAISE EXCEPTION 'PROMO_RESERVATION_INPUT_INVALID' USING ERRCODE = '22023';
  END IF;
  v_require_store_drops := p_require_store_drops
    OR p_source = 'store_launch_direct'
    OR p_event_key LIKE 'store_launch:%'
    OR (p_source = 'enqueue_notification' AND p_event_key LIKE 'enqueue:store_launch:%');

  -- Stable lock order prevents deadlocks for overlapping bulk reservations.
  FOR v_user_id IN
    SELECT DISTINCT u.id
      FROM pg_catalog.unnest(p_user_ids) AS u(id)
     WHERE u.id IS NOT NULL
     ORDER BY u.id
  LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('ilwir.promo_delivery:' || v_user_id::text, 0)
    );

    IF EXISTS (
      SELECT 1 FROM public.promo_delivery_reservations r
       WHERE r.user_id = v_user_id AND r.event_key = p_event_key
    ) THEN
      user_id := v_user_id; allowed := false; reason := 'duplicate'; RETURN NEXT;
      CONTINUE;
    END IF;

    SELECT pp.* INTO v_pref
      FROM public.profiles_private pp
     WHERE pp.id = v_user_id
     FOR SHARE;
    v_found := FOUND;
    IF NOT v_found
       OR v_pref.notif_promos IS DISTINCT FROM true
       OR (v_require_store_drops AND v_pref.notif_drops IS DISTINCT FROM true) THEN
      user_id := v_user_id; allowed := false; reason := 'preference_disabled'; RETURN NEXT;
      CONTINUE;
    END IF;
    IF v_pref.notif_minimal_mode IS DISTINCT FROM false THEN
      user_id := v_user_id; allowed := false; reason := 'minimal_mode'; RETURN NEXT;
      CONTINUE;
    END IF;

    IF (v_pref.notif_quiet_start IS NULL) <> (v_pref.notif_quiet_end IS NULL) THEN
      user_id := v_user_id; allowed := false; reason := 'invalid_quiet_hours'; RETURN NEXT;
      CONTINUE;
    END IF;
    IF v_pref.notif_quiet_start IS NOT NULL AND v_pref.notif_quiet_end IS NOT NULL
       AND v_pref.notif_quiet_start <> v_pref.notif_quiet_end THEN
      v_timezone := coalesce(nullif(v_pref.reminder_timezone, ''), 'Asia/Kuala_Lumpur');
      BEGIN
        v_local_time := (v_now AT TIME ZONE v_timezone)::time;
      EXCEPTION WHEN OTHERS THEN
        user_id := v_user_id; allowed := false; reason := 'invalid_timezone'; RETURN NEXT;
        CONTINUE;
      END;
      IF (v_pref.notif_quiet_start < v_pref.notif_quiet_end
          AND v_local_time >= v_pref.notif_quiet_start
          AND v_local_time < v_pref.notif_quiet_end)
         OR (v_pref.notif_quiet_start > v_pref.notif_quiet_end
          AND (v_local_time >= v_pref.notif_quiet_start
               OR v_local_time < v_pref.notif_quiet_end)) THEN
        user_id := v_user_id; allowed := false; reason := 'quiet_hours'; RETURN NEXT;
        CONTINUE;
      END IF;
    END IF;

    -- Legacy history is consulted during rollout. Campaigns whose old history
    -- rows lacked a dedupe key are normalized through deep_link_target so a
    -- store campaign and store_launch:<product-id> share the same event key.
    WITH historical AS (
      SELECT r.event_key
        FROM public.promo_delivery_reservations r
       WHERE r.user_id = v_user_id
         AND r.reserved_at > v_now - interval '24 hours'
      UNION ALL
      SELECT CASE
        WHEN h.dedupe_key LIKE 'store_launch:%' THEN h.dedupe_key
        WHEN c.deep_link_target ->> 'type' = 'store'
          AND c.deep_link_target ->> 'id' IS NOT NULL
          THEN 'store_launch:' || (c.deep_link_target ->> 'id')
        WHEN h.campaign_id IS NOT NULL THEN 'campaign:' || h.campaign_id::text
        WHEN h.dedupe_key IS NOT NULL THEN 'enqueue:' || h.dedupe_key
        ELSE 'legacy-history:' || h.id::text
      END
        FROM public.notification_history h
        LEFT JOIN public.push_campaigns c ON c.id = h.campaign_id
       WHERE h.user_id = v_user_id
         AND h.category IN ('promo', 'promos', 'store', 'drops')
         AND h.status <> 'cancelled'
         AND h.created_at > v_now - interval '24 hours'
      UNION ALL
      SELECT CASE
        WHEN d.dedup_key LIKE 'store_launch:%' THEN d.dedup_key
        WHEN c.deep_link_target ->> 'type' = 'store'
          AND c.deep_link_target ->> 'id' IS NOT NULL
          THEN 'store_launch:' || (c.deep_link_target ->> 'id')
        WHEN d.campaign_id IS NOT NULL THEN 'campaign:' || d.campaign_id::text
        WHEN d.dedup_key IS NOT NULL THEN 'enqueue:' || d.dedup_key
        ELSE 'legacy-delivery:' || d.id::text
      END
        FROM public.notification_deliveries d
        LEFT JOIN public.push_campaigns c ON c.id = d.campaign_id
       WHERE d.user_id = v_user_id
         AND d.category = 'promo'::public.notification_category
         AND d.skipped_reason IS NULL
         AND d.sent_at > v_now - interval '24 hours'
    )
    SELECT count(DISTINCT h.event_key)::integer
      INTO v_event_count
      FROM historical h;

    -- A pre-migration attempt for this same logical event is a duplicate even
    -- when it is older than the rolling cap window.
    WITH historical AS (
      SELECT CASE
        WHEN h.dedupe_key LIKE 'store_launch:%' THEN h.dedupe_key
        WHEN c.deep_link_target ->> 'type' = 'store'
          AND c.deep_link_target ->> 'id' IS NOT NULL
          THEN 'store_launch:' || (c.deep_link_target ->> 'id')
        WHEN h.campaign_id IS NOT NULL THEN 'campaign:' || h.campaign_id::text
        WHEN h.dedupe_key IS NOT NULL THEN 'enqueue:' || h.dedupe_key
        ELSE 'legacy-history:' || h.id::text
      END AS event_key
        FROM public.notification_history h
        LEFT JOIN public.push_campaigns c ON c.id = h.campaign_id
       WHERE h.user_id = v_user_id
         AND h.category IN ('promo', 'promos', 'store', 'drops')
         AND h.status <> 'cancelled'
      UNION ALL
      SELECT CASE
        WHEN d.dedup_key LIKE 'store_launch:%' THEN d.dedup_key
        WHEN c.deep_link_target ->> 'type' = 'store'
          AND c.deep_link_target ->> 'id' IS NOT NULL
          THEN 'store_launch:' || (c.deep_link_target ->> 'id')
        WHEN d.campaign_id IS NOT NULL THEN 'campaign:' || d.campaign_id::text
        WHEN d.dedup_key IS NOT NULL THEN 'enqueue:' || d.dedup_key
        ELSE 'legacy-delivery:' || d.id::text
      END AS event_key
        FROM public.notification_deliveries d
        LEFT JOIN public.push_campaigns c ON c.id = d.campaign_id
       WHERE d.user_id = v_user_id
         AND d.category = 'promo'::public.notification_category
         AND d.skipped_reason IS NULL
    )
    SELECT EXISTS(SELECT 1 FROM historical h WHERE h.event_key = p_event_key)
      INTO v_event_seen;
    IF v_event_seen THEN
      user_id := v_user_id; allowed := false; reason := 'duplicate'; RETURN NEXT;
      CONTINUE;
    END IF;

    IF coalesce(v_event_count, 0) >= 2 THEN
      user_id := v_user_id; allowed := false; reason := 'cap_reached'; RETURN NEXT;
      CONTINUE;
    END IF;

    INSERT INTO public.promo_delivery_reservations(user_id, event_key, source, campaign_id)
    VALUES (v_user_id, p_event_key, p_source, p_campaign_id);
    user_id := v_user_id; allowed := true; reason := 'reserved'; RETURN NEXT;
  END LOOP;
  RETURN;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_promo_delivery_slots_rows(uuid[], text, text, uuid, boolean)
  FROM PUBLIC, anon, authenticated, service_role;

-- One scalar result row carries the complete recipient decision array. The
-- reservation loop and JSON construction remain one transaction.
CREATE OR REPLACE FUNCTION public.reserve_promo_delivery_slots(
  p_user_ids uuid[],
  p_event_key text,
  p_source text,
  p_campaign_id uuid DEFAULT NULL,
  p_require_store_drops boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
    jsonb_agg(jsonb_build_object(
      'user_id', r.user_id,
      'allowed', r.allowed,
      'reason', r.reason
    ) ORDER BY r.user_id),
    '[]'::jsonb
  )
  FROM public.reserve_promo_delivery_slots_rows(
    p_user_ids, p_event_key, p_source, p_campaign_id, p_require_store_drops
  ) AS r;
$$;

REVOKE ALL ON FUNCTION public.reserve_promo_delivery_slots(uuid[], text, text, uuid, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_promo_delivery_slots(uuid[], text, text, uuid, boolean)
  TO service_role;

-- Keep the legacy enqueue path inside the same promotional consent authority.
CREATE OR REPLACE FUNCTION public._notif_category_allowed(
  _uid uuid,
  _cat public.notification_category
) RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _row public.profiles_private%ROWTYPE;
BEGIN
  SELECT * INTO _row FROM public.profiles_private WHERE id = _uid;
  IF _row.id IS NULL THEN RETURN _cat <> 'promo'; END IF;

  IF _row.notif_minimal_mode AND _cat NOT IN
     ('session_reminder','security','host_op') THEN
    RETURN false;
  END IF;

  RETURN CASE _cat
    WHEN 'session_reminder' THEN COALESCE(_row.notif_sessions, true)
    WHEN 'host_op'          THEN COALESCE(_row.notif_sessions, true)
    WHEN 'club'             THEN COALESCE(_row.notif_clubs, true)
    WHEN 'tournament'       THEN COALESCE(_row.notif_achievements, true)
    WHEN 'mvp'              THEN COALESCE(_row.notif_achievements, true)
    WHEN 'achievement'      THEN COALESCE(_row.notif_achievements, true)
    WHEN 'promo'            THEN COALESCE(_row.notif_promos, false)
    WHEN 'admin_broadcast'  THEN true
    WHEN 'weather'          THEN COALESCE(_row.notif_sessions, true)
    WHEN 'security'         THEN true
    WHEN 'system'           THEN true
    ELSE true
  END;
END $$;

CREATE OR REPLACE FUNCTION public.enqueue_notification(
  _user_id uuid,
  _category public.notification_category,
  _type text,
  _title text,
  _body text DEFAULT NULL,
  _link text DEFAULT NULL,
  _dedup_key text DEFAULT NULL,
  _priority smallint DEFAULT 5,
  _campaign_id uuid DEFAULT NULL,
  _metadata jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _now timestamptz := now();
  _local_time time;
  _quiet_start time;
  _quiet_end time;
  _tz text;
  _streak int;
  _admin_today int;
  _category_recent int;
  _existing int;
  _notif_id uuid;
  _promo_event_key text;
  _promo_allowed boolean;
  _promo_reason text;
BEGIN
  IF _user_id IS NULL THEN
    RETURN jsonb_build_object('sent', false, 'reason', 'no_user');
  END IF;

  IF NOT public._notif_category_allowed(_user_id, _category) THEN
    INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
    VALUES (_user_id, _category, _priority, _dedup_key, 'pref_disabled', _metadata);
    RETURN jsonb_build_object('sent', false, 'reason', 'pref_disabled');
  END IF;

  IF _dedup_key IS NOT NULL THEN
    SELECT count(*) INTO _existing
      FROM public.notification_deliveries
     WHERE user_id = _user_id
       AND category = _category
       AND dedup_key = _dedup_key
       AND skipped_reason IS NULL;
    IF _existing > 0 THEN
      RETURN jsonb_build_object('sent', false, 'reason', 'duplicate');
    END IF;
  END IF;

  SELECT pp.notif_quiet_start, pp.notif_quiet_end, pp.notif_ignored_streak,
         COALESCE(pp.reminder_timezone, 'Asia/Kuala_Lumpur')
    INTO _quiet_start, _quiet_end, _streak, _tz
    FROM public.profiles p
    LEFT JOIN public.profiles_private pp ON pp.id = p.id
   WHERE p.id = _user_id;

  IF _category NOT IN ('security','session_reminder') THEN
    IF COALESCE(_streak, 0) >= 5 AND _priority < 8 THEN
      INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
      VALUES (_user_id, _category, _priority, _dedup_key, 'engagement_decay', _metadata);
      RETURN jsonb_build_object('sent', false, 'reason', 'engagement_decay');
    END IF;

    IF _quiet_start IS NOT NULL AND _quiet_end IS NOT NULL THEN
      _local_time := (_now AT TIME ZONE COALESCE(_tz,'Asia/Kuala_Lumpur'))::time;
      IF (_quiet_start < _quiet_end AND _local_time >= _quiet_start AND _local_time < _quiet_end)
         OR (_quiet_start > _quiet_end AND (_local_time >= _quiet_start OR _local_time < _quiet_end)) THEN
        INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
        VALUES (_user_id, _category, _priority, _dedup_key, 'quiet_hours', _metadata);
        RETURN jsonb_build_object('sent', false, 'reason', 'quiet_hours');
      END IF;
    END IF;

    IF _category = 'admin_broadcast' AND _priority < 9 THEN
      SELECT count(*) INTO _admin_today FROM public.notification_deliveries
       WHERE user_id = _user_id AND category = 'admin_broadcast'
         AND skipped_reason IS NULL AND sent_at > _now - interval '24 hours';
      IF _admin_today >= 1 THEN
        INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
        VALUES (_user_id, _category, _priority, _dedup_key, 'daily_cap', _metadata);
        RETURN jsonb_build_object('sent', false, 'reason', 'daily_cap');
      END IF;
    END IF;

    IF _priority < 8 THEN
      SELECT count(*) INTO _category_recent FROM public.notification_deliveries
       WHERE user_id = _user_id AND category = _category
         AND skipped_reason IS NULL AND sent_at > _now - interval '3 hours';
      IF _category_recent > 0 THEN
        INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
        VALUES (_user_id, _category, _priority, _dedup_key, 'cooldown', _metadata);
        RETURN jsonb_build_object('sent', false, 'reason', 'cooldown');
      END IF;
    END IF;
  END IF;

  IF _category = 'promo' OR _type = 'store_launch' THEN
    IF _type = 'store_launch' AND _dedup_key LIKE 'store_launch:%' THEN
      _promo_event_key := _dedup_key;
    ELSIF _campaign_id IS NOT NULL THEN
      _promo_event_key := 'campaign:' || _campaign_id::text;
    ELSIF _dedup_key IS NOT NULL AND length(btrim(_dedup_key)) > 0 THEN
      _promo_event_key := 'enqueue:' || _dedup_key;
    ELSE
      INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, skipped_reason, metadata)
      VALUES (_user_id, _category, _priority, _dedup_key, 'idempotency_required', _metadata);
      RETURN jsonb_build_object('sent', false, 'reason', 'idempotency_required');
    END IF;

    SELECT r.allowed, r.reason INTO _promo_allowed, _promo_reason
      FROM jsonb_to_recordset(public.reserve_promo_delivery_slots(
        ARRAY[_user_id], _promo_event_key, 'enqueue_notification', _campaign_id,
        (_type = 'store_launch' OR _dedup_key LIKE 'store_launch:%')
      )) AS r(user_id uuid, allowed boolean, reason text);
    IF NOT coalesce(_promo_allowed, false) THEN
      INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, campaign_id, skipped_reason, metadata)
      VALUES (_user_id, _category, _priority, _dedup_key, _campaign_id, _promo_reason, _metadata);
      RETURN jsonb_build_object('sent', false, 'reason', coalesce(_promo_reason, 'reservation_unavailable'));
    END IF;
  END IF;

  INSERT INTO public.notifications(user_id, type, title, body, link)
  VALUES (_user_id, _type, _title, _body, _link)
  RETURNING id INTO _notif_id;

  INSERT INTO public.notification_deliveries(
    user_id, notification_id, category, priority, dedup_key, campaign_id, metadata
  ) VALUES (
    _user_id, _notif_id, _category, _priority, _dedup_key, _campaign_id, _metadata
  );

  RETURN jsonb_build_object('sent', true, 'notification_id', _notif_id);
END $$;

-- Atomic JSONB merge for generated SEO: current owner metadata and field locks
-- are read after acquiring the product row lock, then only empty, unlocked
-- generated keys are added. This prevents stale snapshots from replacing edits.
CREATE OR REPLACE FUNCTION public.apply_product_seo_patch(
  p_product_id uuid,
  p_metadata_patch jsonb,
  p_faq jsonb DEFAULT NULL,
  p_pillars jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_product public.products%ROWTYPE;
  v_metadata jsonb;
  v_locks jsonb;
  v_field text;
  v_value jsonb;
  v_faq_usable boolean := false;
  v_pillars_empty boolean := false;
  v_applied text[] := ARRAY[]::text[];
BEGIN
  v_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
  IF v_role IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'PRODUCT_SEO_SERVICE_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_product_id IS NULL OR jsonb_typeof(p_metadata_patch) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'PRODUCT_SEO_PATCH_INVALID' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_product FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'applied', '[]'::jsonb, 'reason', 'product_not_found');
  END IF;
  v_metadata := CASE WHEN jsonb_typeof(v_product.metadata) = 'object'
    THEN v_product.metadata ELSE '{}'::jsonb END;
  v_locks := CASE WHEN jsonb_typeof(v_metadata -> 'seo_locked') = 'array'
    THEN v_metadata -> 'seo_locked' ELSE '[]'::jsonb END;

  FOREACH v_field IN ARRAY ARRAY['seo_title', 'seo_description', 'seo_keywords'] LOOP
    IF p_metadata_patch ? v_field AND NOT (v_locks ? v_field) THEN
      v_value := v_metadata -> v_field;
      IF v_value IS NULL OR jsonb_typeof(v_value) = 'null'
         OR (jsonb_typeof(v_value) = 'string' AND length(btrim(v_value #>> '{}')) = 0)
         OR (CASE
              WHEN v_field = 'seo_keywords' AND jsonb_typeof(v_value) = 'array'
                THEN jsonb_array_length(v_value) = 0
              ELSE false
            END) THEN
        v_metadata := jsonb_set(v_metadata, ARRAY[v_field], p_metadata_patch -> v_field, true);
        v_applied := array_append(v_applied, v_field);
      END IF;
    END IF;
  END LOOP;

  IF jsonb_typeof(v_product.faq) = 'array' THEN
    SELECT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_product.faq) AS item(value)
       WHERE jsonb_typeof(item.value) = 'object'
         AND length(btrim(coalesce(item.value ->> 'q', ''))) > 0
         AND length(btrim(coalesce(item.value ->> 'a', ''))) > 0
    ) INTO v_faq_usable;
  END IF;
  IF p_faq IS NOT NULL AND NOT (v_locks ? 'faq') AND NOT v_faq_usable THEN
    v_product.faq := p_faq;
    v_applied := array_append(v_applied, 'faq');
  END IF;

  v_pillars_empty := CASE
    WHEN v_product.pillars IS NULL OR jsonb_typeof(v_product.pillars) = 'null' THEN true
    WHEN jsonb_typeof(v_product.pillars) = 'array' THEN jsonb_array_length(v_product.pillars) = 0
    WHEN jsonb_typeof(v_product.pillars) = 'string' THEN length(btrim(v_product.pillars #>> '{}')) = 0
    ELSE false
  END;
  IF p_pillars IS NOT NULL AND NOT (v_locks ? 'pillars') AND v_pillars_empty THEN
    v_product.pillars := p_pillars;
    v_applied := array_append(v_applied, 'pillars');
  END IF;

  UPDATE public.products
     SET metadata = v_metadata,
         faq = v_product.faq,
         pillars = v_product.pillars
   WHERE id = p_product_id;
  RETURN jsonb_build_object('ok', true, 'applied', to_jsonb(v_applied));
END;
$$;

REVOKE ALL ON FUNCTION public.apply_product_seo_patch(uuid, jsonb, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_product_seo_patch(uuid, jsonb, jsonb, jsonb)
  TO service_role;

-- A conditional jsonb_set on the latest locked row claims the launch without
-- replacing unrelated metadata written after the publish snapshot.
CREATE OR REPLACE FUNCTION public.claim_product_launch_announcement(p_product_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_launched_at timestamptz;
  v_product_exists boolean;
BEGIN
  v_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
  IF v_role IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_CLAIM_SERVICE_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_product_id IS NULL THEN
    RAISE EXCEPTION 'PRODUCT_LAUNCH_CLAIM_INPUT_INVALID' USING ERRCODE = '22023';
  END IF;

  UPDATE public.products
     SET metadata = jsonb_set(
       CASE WHEN jsonb_typeof(metadata) = 'object' THEN metadata ELSE '{}'::jsonb END,
       '{launched_at}', to_jsonb(clock_timestamp()), true
     )
   WHERE id = p_product_id
     AND NULLIF(metadata ->> 'launched_at', '') IS NULL
  RETURNING (metadata ->> 'launched_at')::timestamptz INTO v_launched_at;
  IF FOUND THEN
    RETURN jsonb_build_object('claimed', true, 'launched_at', v_launched_at);
  END IF;
  SELECT EXISTS(SELECT 1 FROM public.products WHERE id = p_product_id) INTO v_product_exists;
  RETURN jsonb_build_object(
    'claimed', false,
    'reason', CASE WHEN v_product_exists THEN 'already_claimed' ELSE 'product_not_found' END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_product_launch_announcement(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_product_launch_announcement(uuid)
  TO service_role;
