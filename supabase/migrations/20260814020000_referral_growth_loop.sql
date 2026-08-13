-- Growth referral loop + free trial.
-- A trial is just a memberships row (tier='plus', period_end=now()+7d) so the
-- existing get_active_membership_tier() seam returns 'plus' while active, then
-- falls back automatically — NO seam change.
--
-- referral_events tracks one row PER REFEREE (unique) so tracking can never
-- double-count. Inserts happen only via the service-role server fn.

CREATE TABLE IF NOT EXISTS public.referral_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referee_id  uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referrer_rewarded boolean NOT NULL DEFAULT false,
  referee_rewarded  boolean NOT NULL DEFAULT false,
  milestone_paid integer NOT NULL DEFAULT 0, -- highest referrer milestone granted
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (referee_id)                     -- a user can be referred exactly once
);
CREATE INDEX IF NOT EXISTS referral_events_referrer_idx
  ON public.referral_events (referrer_id, created_at DESC);

ALTER TABLE public.referral_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "referral_events read own" ON public.referral_events;
CREATE POLICY "referral_events read own"
  ON public.referral_events FOR SELECT TO authenticated
  USING (referrer_id = auth.uid() OR referee_id = auth.uid());
-- No INSERT/UPDATE policy on purpose: all writes go through the service-role
-- server fn (redeemReferral), which validates + grants atomically.

GRANT SELECT ON public.referral_events TO authenticated;
GRANT ALL    ON public.referral_events TO service_role;

-- Trial-used marker: a memberships row with provider_ref='trial' means the user
-- already consumed their one free trial. Nothing new to add — memberships table
-- already has provider_ref. (Kept here as documentation of the convention.)

-- Atomic membership grant/extend. period_end extends from GREATEST(existing, now)
-- so stacking rewards never shortens an active window. Trials + referral rewards
-- both flow through here. Service-role only (called by the referral server fns).
CREATE OR REPLACE FUNCTION public.grant_membership_days(
  _user uuid, _tier public.membership_tier, _days integer, _ref text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.memberships (user_id, tier, status, period_start, period_end, provider, provider_ref)
  VALUES (_user, _tier, 'active', now(), now() + (_days || ' days')::interval, 'manual', _ref)
  ON CONFLICT (user_id, tier) DO UPDATE SET
    status = 'active',
    period_end = GREATEST(COALESCE(public.memberships.period_end, now()), now()) + (_days || ' days')::interval,
    updated_at = now();
END; $$;
REVOKE ALL ON FUNCTION public.grant_membership_days(uuid, public.membership_tier, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.grant_membership_days(uuid, public.membership_tier, integer, text) TO service_role;

-- referral opt-in notification pref defaults ON for existing users if the column
-- exists but is null (notif_referrals is read by notifyUsers).
UPDATE public.profiles_private SET notif_referrals = true WHERE notif_referrals IS NULL;

NOTIFY pgrst, 'reload schema';
