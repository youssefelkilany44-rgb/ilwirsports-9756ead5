
DO $$ BEGIN
  CREATE TYPE public.account_kind AS ENUM ('real', 'internal', 'test', 'needs_classification');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.account_classifications (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  account_kind public.account_kind NOT NULL DEFAULT 'real',
  classified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  classified_at timestamptz NOT NULL DEFAULT now(),
  reason text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.account_classifications TO authenticated;
GRANT ALL ON public.account_classifications TO service_role;

ALTER TABLE public.account_classifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "staff read classifications"
  ON public.account_classifications FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator'));

CREATE POLICY "staff insert classifications"
  ON public.account_classifications FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator'));

CREATE POLICY "staff update classifications"
  ON public.account_classifications FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator'));

CREATE OR REPLACE FUNCTION public.touch_account_classifications_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

DROP TRIGGER IF EXISTS trg_account_classifications_updated_at ON public.account_classifications;
CREATE TRIGGER trg_account_classifications_updated_at
  BEFORE UPDATE ON public.account_classifications
  FOR EACH ROW EXECUTE FUNCTION public.touch_account_classifications_updated_at();

-- Backfill: profiles whose auth user still exists are classified as `real`.
-- Orphaned profiles are skipped and remain unclassified until reconciled.
INSERT INTO public.account_classifications (user_id, account_kind, classified_by, reason)
SELECT p.id, 'real'::public.account_kind, NULL, 'initial_backfill_no_prior_marker'
FROM public.profiles p
JOIN auth.users u ON u.id = p.id
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.ensure_account_classification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.account_classifications (user_id, account_kind)
  VALUES (NEW.id, 'real')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
EXCEPTION WHEN foreign_key_violation THEN
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_profiles_ensure_classification ON public.profiles;
CREATE TRIGGER trg_profiles_ensure_classification
  AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.ensure_account_classification();

CREATE OR REPLACE FUNCTION public.classify_account(
  _user_id uuid,
  _kind public.account_kind,
  _reason text DEFAULT NULL
) RETURNS public.account_classifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _actor uuid := auth.uid();
  _row public.account_classifications;
BEGIN
  IF _actor IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.has_role(_actor, 'admin') OR public.has_role(_actor, 'moderator')) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.account_classifications (user_id, account_kind, classified_by, classified_at, reason)
  VALUES (_user_id, _kind, _actor, now(), _reason)
  ON CONFLICT (user_id) DO UPDATE
    SET account_kind = EXCLUDED.account_kind,
        classified_by = EXCLUDED.classified_by,
        classified_at = now(),
        reason = EXCLUDED.reason,
        updated_at = now()
  RETURNING * INTO _row;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (_actor, 'account_classified', 'account_classification', _user_id::text,
          jsonb_build_object('account_kind', _kind, 'reason', _reason));

  RETURN _row;
END $$;

REVOKE ALL ON FUNCTION public.classify_account(uuid, public.account_kind, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.classify_account(uuid, public.account_kind, text) TO authenticated;
