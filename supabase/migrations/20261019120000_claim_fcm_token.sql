-- ============================================================================
-- Phase C — claim_fcm_token: device push tokens follow the signed-in account.
--
-- Defect (live, 2026-10-19): "Push notifications couldn't be set up" with the
-- raw text "new row violates row-level security policy (USING expression) for
-- table fcm_tokens". fcm_tokens.token is UNIQUE and clients upsert
-- ON CONFLICT (token). When a second account signs in on the same phone, the
-- token row is still owned by the first account: the INSERT conflicts, the
-- UPDATE half is checked against USING (auth.uid() = user_id) and refused.
-- Push stays broken for that device until the other account signs out.
--
-- Fix: a narrow SECURITY DEFINER function. An FCM registration token is a
-- per-install secret issued to the device; whoever holds it is signed in on
-- that device now, so ownership moves to auth.uid(). The previous owner's topic
-- subscriptions for that token are dropped so they stop receiving pushes on a
-- phone they no longer use. No RLS policy is widened.
--
-- Additive and idempotent. Apply: SET lock_timeout first; no table lock taken.
-- ============================================================================
BEGIN;
SET LOCAL lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.claim_fcm_token(
  _token text,
  _platform text,
  _user_agent text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _plat text := COALESCE(NULLIF(btrim(_platform), ''), 'web');
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;
  IF _token IS NULL OR length(_token) < 20 OR length(_token) > 4096 THEN
    RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE = '22023';
  END IF;
  IF _plat NOT IN ('android-apk', 'android-pwa', 'ios-pwa', 'ios-app', 'ios', 'android', 'desktop', 'web') THEN
    _plat := 'web';
  END IF;

  INSERT INTO public.fcm_tokens AS t (user_id, token, platform, user_agent, last_seen_at)
  VALUES (_uid, _token, _plat, left(_user_agent, 500), now())
  ON CONFLICT (token) DO UPDATE
    SET user_id      = EXCLUDED.user_id,
        -- D-195: a browser-tab registration ("web") never overwrites a known
        -- installed platform for the same token.
        platform     = CASE
                         WHEN EXCLUDED.platform = 'web' AND t.platform IS NOT NULL AND t.platform <> 'web'
                           THEN t.platform
                         ELSE EXCLUDED.platform
                       END,
        user_agent   = EXCLUDED.user_agent,
        last_seen_at = now();

  DELETE FROM public.fcm_topic_subscriptions
   WHERE token = _token AND user_id <> _uid;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_fcm_token(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_fcm_token(text, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- POST-APPLY VERIFICATION (each SHOULD hold):
--   user A claim(T) then user B claim(T)   -> one row, user_id = B, no error
--   anon claim(T)                           -> permission denied
--   claim with 'web' over 'android-pwa'     -> platform stays 'android-pwa'
