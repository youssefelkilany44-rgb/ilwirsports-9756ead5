
-- 1. Profiles: revoke column-level read of payout bank PII from client roles.
REVOKE SELECT (
  payout_bank_name,
  payout_holder_name,
  payout_bank_account_last4,
  payout_bank_verified_at,
  payout_bank_account_encrypted
) ON public.profiles FROM anon, authenticated;

-- 2. chat-media: drop the overlapping owner-only SELECT fallback.
DROP POLICY IF EXISTS "chat-media owner read v2" ON storage.objects;

-- 3. realtime_topic_authorized: restrict support:* to thread owner or admin.
CREATE OR REPLACE FUNCTION public.realtime_topic_authorized(p_topic text)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  m text[];
BEGIN
  IF uid IS NULL OR p_topic IS NULL OR length(p_topic) = 0 THEN
    RETURN false;
  END IF;

  IF p_topic ~ '^(admin[-_:]|ffh_rt$|feature_flags_rt$)' THEN
    RETURN public.has_role(uid, 'admin'::public.app_role);
  END IF;

  m := regexp_match(p_topic, '^dm-([0-9a-f-]{36})$');
  IF m IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.dm_threads
      WHERE id = m[1]::uuid AND (user_a = uid OR user_b = uid)
    );
  END IF;

  m := regexp_match(p_topic, '^dm-reads-([0-9a-f-]{36})');
  IF m IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.dm_threads
      WHERE id = m[1]::uuid AND (user_a = uid OR user_b = uid)
    );
  END IF;

  -- Support thread channels: support:<threadId> (owner or admin only)
  m := regexp_match(p_topic, '^support:([0-9a-f-]{36})$');
  IF m IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.support_threads
      WHERE id = m[1]::uuid
        AND (user_id = uid OR public.has_role(uid, 'admin'::public.app_role))
    );
  END IF;

  -- Session channels: session:<sessionId> (host or participant)
  m := regexp_match(p_topic, '^session:([0-9a-f-]{36})$');
  IF m IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.sessions s
      WHERE s.id = m[1]::uuid
        AND (s.host_id = uid OR EXISTS (
          SELECT 1 FROM public.session_participants sp
          WHERE sp.session_id = s.id AND sp.user_id = uid
        ))
    );
  END IF;

  -- Per-user notification channel: user:<uid>
  m := regexp_match(p_topic, '^user:([0-9a-f-]{36})$');
  IF m IS NOT NULL THEN
    RETURN m[1]::uuid = uid;
  END IF;

  RETURN false;
END;
$function$;
