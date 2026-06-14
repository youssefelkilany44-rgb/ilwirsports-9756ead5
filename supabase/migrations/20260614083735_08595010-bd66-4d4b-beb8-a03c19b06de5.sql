
CREATE OR REPLACE FUNCTION public.realtime_topic_authorized(p_topic text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  uid uuid := auth.uid();
  m text[];
BEGIN
  IF uid IS NULL OR p_topic IS NULL OR length(p_topic) = 0 THEN
    RETURN false;
  END IF;

  -- Admin-only channels
  IF p_topic ~ '^(admin[-_:]|ffh_rt$|feature_flags_rt$)' THEN
    RETURN public.has_role(uid, 'admin'::public.app_role);
  END IF;

  -- DM thread channels: dm-<threadId>  (participant only)
  m := regexp_match(p_topic, '^dm-([0-9a-f-]{36})$');
  IF m IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.dm_threads
      WHERE id = m[1]::uuid AND (user_a = uid OR user_b = uid)
    );
  END IF;

  -- DM read receipts: dm-reads-<threadId>-...  (participant only)
  m := regexp_match(p_topic, '^dm-reads-([0-9a-f-]{36})');
  IF m IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.dm_threads
      WHERE id = m[1]::uuid AND (user_a = uid OR user_b = uid)
    );
  END IF;

  -- Session chat: session-chat-<sessionId> (participant or host)
  m := regexp_match(p_topic, '^session-chat-([0-9a-f-]{36})$');
  IF m IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.session_participants
      WHERE session_id = m[1]::uuid AND user_id = uid
    ) OR EXISTS (
      SELECT 1 FROM public.sessions WHERE id = m[1]::uuid AND host_id = uid
    );
  END IF;

  -- Session DM: dm:<sid>:<otherUid> (session participant or host)
  m := regexp_match(p_topic, '^dm:([0-9a-f-]{36}):([0-9a-f-]{36})$');
  IF m IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.session_participants
      WHERE session_id = m[1]::uuid AND user_id = uid
    ) OR EXISTS (
      SELECT 1 FROM public.sessions WHERE id = m[1]::uuid AND host_id = uid
    );
  END IF;

  -- Session DM reads: dm-reads:<sid>:<me>:<peer> (me must equal uid)
  m := regexp_match(p_topic, '^dm-reads:([0-9a-f-]{36}):([0-9a-f-]{36}):([0-9a-f-]{36})$');
  IF m IS NOT NULL THEN
    RETURN m[2]::uuid = uid;
  END IF;

  -- Session-scoped channels (participant or host)
  m := regexp_match(
    p_topic,
    '^(?:session-info:|session-lifecycle:|host-dash:|host-audit:|access-requests:|session_invites:|payments-console-|wizard-slots-|mvp-awards-|sp:|smart-sp:|participation:|detail-|mypay-|pass-)([0-9a-f-]{36})'
  );
  IF m IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.session_participants
      WHERE session_id = m[1]::uuid AND user_id = uid
    ) OR EXISTS (
      SELECT 1 FROM public.sessions WHERE id = m[1]::uuid AND host_id = uid
    );
  END IF;

  -- Self-scoped channels (uid must appear in topic)
  m := regexp_match(
    p_topic,
    '^(?:notifications:|xp-watcher:|xp-detector:|my-xp-live:|xp-feed-|athlete-|tb-access:|tb-notif:|chats-overview-|sessions-mine-host-|my-access-requests:|my-moderation:|my-payments:)([0-9a-f-]{36})'
  );
  IF m IS NOT NULL THEN
    RETURN m[1]::uuid = uid;
  END IF;

  -- General authenticated channels (no PII bound to topic)
  IF p_topic ~ '^t-[0-9a-f-]{36}$'
     OR p_topic ~ '^match-[0-9a-f-]{36}$'
     OR p_topic = 'venue-picker-realtime'
     OR p_topic = 'live-near-you'
     OR p_topic = 'sessions-list-participants'
     OR p_topic = 'settings-privacy-snap'
     OR p_topic = 'settings-data-snap'
     OR p_topic ~ '^sessions-unread-'
     OR p_topic ~ '^support:[0-9a-f-]{36}$' THEN
    RETURN true;
  END IF;

  -- Default deny
  RETURN false;
END;
$fn$;

REVOKE ALL ON FUNCTION public.realtime_topic_authorized(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.realtime_topic_authorized(text) TO authenticated, anon, service_role;

DROP POLICY IF EXISTS "Authenticated can read realtime channels" ON realtime.messages;
DROP POLICY IF EXISTS "Authenticated can write realtime channels" ON realtime.messages;
DROP POLICY IF EXISTS "rt_select_topic_authorized" ON realtime.messages;
DROP POLICY IF EXISTS "rt_insert_topic_authorized" ON realtime.messages;

CREATE POLICY "rt_select_topic_authorized"
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (public.realtime_topic_authorized(realtime.topic()));

CREATE POLICY "rt_insert_topic_authorized"
  ON realtime.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (public.realtime_topic_authorized(realtime.topic()));
