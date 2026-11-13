-- Spec036 A102 security gate, source-only. NOT deployed to production.
-- Split-Halves creation/editing require an expiring single-use certificate
-- issued by the authenticated application server *after* private QR decoding.
-- A browser cannot insert certificates or invoke the unguarded inner RPCs.
--
-- Deployment order: base migration then this migration; keep UI release OFF.
BEGIN;

CREATE TABLE IF NOT EXISTS public.session_split_halves_attestations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('create','edit')),
  session_id uuid NULL,
  payment_qr_url text NULL,
  -- Exact canonical request, including ALL session fields and package tiers.
  -- Without this, a raw client could use a valid QR proof to bypass server
  -- host limits, notifications/hooks, or switch tier prices after verification.
  request_args jsonb NOT NULL CHECK (jsonb_typeof(request_args) = 'object'),
  full_amount_cents integer NOT NULL CHECK (full_amount_cents BETWEEN 0 AND 100000),
  verified_qr_sha256 text NULL CHECK (
    verified_qr_sha256 IS NULL OR verified_qr_sha256 ~ '^[a-f0-9]{64}$'
  ),
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '2 minutes'),
  CONSTRAINT split_attestation_action_session CHECK (
    (action = 'create' AND session_id IS NULL)
    OR (action = 'edit' AND session_id IS NOT NULL)
  ),
  CONSTRAINT split_attestation_paid_qr CHECK (
    full_amount_cents = 0 OR
    (payment_qr_url IS NOT NULL AND verified_qr_sha256 IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_split_halves_attestation_expiry
  ON public.session_split_halves_attestations(expires_at);

ALTER TABLE public.session_split_halves_attestations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.session_split_halves_attestations FROM PUBLIC, anon, authenticated;
-- service_role is server-only, not an end-user role. No client RLS policy.
GRANT SELECT, INSERT, DELETE ON public.session_split_halves_attestations TO service_role;

-- Legacy 4-arg create and update RPCs remain fully revoked for callers.
-- These wrappers are the only authenticated entrypoints. A certificate can
-- be used once, by the exact user, for the exact QR URL and full package fee.
-- The delete and business mutation commit/rollback in ONE SQL transaction.
CREATE OR REPLACE FUNCTION public.create_session_with_split_halves_attested(
  p_data jsonb, p_halves_count smallint, p_segment_minutes_note smallint,
  p_tiers_cents jsonb, p_attestation_id uuid
) RETURNS public.sessions
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog'
AS $$
DECLARE v_full integer; v_affected integer; v_result public.sessions;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501';
  END IF;
  IF NOT public.validate_split_halves_tiers(p_halves_count,p_tiers_cents) THEN
    RAISE EXCEPTION 'SPLIT_HALVES_INVALID_CONFIG' USING ERRCODE='22023';
  END IF;
  v_full := (p_tiers_cents->>p_halves_count::text)::integer;
  DELETE FROM public.session_split_halves_attestations a
   WHERE a.id=p_attestation_id
     AND a.actor_user_id=auth.uid()
     AND a.action='create'
     AND a.session_id IS NULL
     AND a.payment_qr_url IS NOT DISTINCT FROM NULLIF(p_data->>'payment_qr_url','')
     AND a.full_amount_cents=v_full
     AND a.request_args = jsonb_build_object(
       'p_data',p_data,'p_halves_count',p_halves_count,
       'p_segment_minutes_note',p_segment_minutes_note,
       'p_tiers_cents',p_tiers_cents
     )
     AND a.expires_at > now()
     AND (v_full=0 OR a.verified_qr_sha256 IS NOT NULL);
  GET DIAGNOSTICS v_affected=ROW_COUNT;
  IF v_affected <> 1 THEN
    RAISE EXCEPTION 'SPLIT_HALVES_QR_ATTESTATION_REQUIRED' USING ERRCODE='42501';
  END IF;

  v_result := public.create_session_with_split_halves(
    p_data,p_halves_count,p_segment_minutes_note,p_tiers_cents
  );
  RETURN v_result;
END $$;

CREATE OR REPLACE FUNCTION public.update_session_split_halves_attested(
  p_session_id uuid, p_halves_count smallint, p_segment_minutes_note smallint,
  p_tiers_cents jsonb, p_attestation_id uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog'
AS $$
DECLARE v_full integer; v_url text; v_old_fee integer;
  v_affected integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501';
  END IF;
  SELECT s.payment_qr_url,s.fee_cents INTO v_url,v_old_fee
    FROM public.sessions s WHERE s.id=p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE='P0001';
  END IF;
  IF p_halves_count IS NOT NULL AND
      NOT public.validate_split_halves_tiers(p_halves_count,p_tiers_cents) THEN
    RAISE EXCEPTION 'SPLIT_HALVES_INVALID_CONFIG' USING ERRCODE='22023';
  END IF;
  v_full := CASE WHEN p_halves_count IS NULL THEN v_old_fee
    ELSE (p_tiers_cents->>p_halves_count::text)::integer END;
  DELETE FROM public.session_split_halves_attestations a
    WHERE a.id=p_attestation_id
      AND a.actor_user_id=auth.uid()
      AND a.action='edit'
      AND a.session_id=p_session_id
      AND a.payment_qr_url IS NOT DISTINCT FROM v_url
      AND a.full_amount_cents=v_full
      AND a.request_args = jsonb_build_object(
        'p_session_id',p_session_id,'p_halves_count',p_halves_count,
        'p_segment_minutes_note',p_segment_minutes_note,
        'p_tiers_cents',p_tiers_cents
      )
      AND a.expires_at > now()
      AND (v_full=0 OR a.verified_qr_sha256 IS NOT NULL);
  GET DIAGNOSTICS v_affected=ROW_COUNT;
  IF v_affected <> 1 THEN
    RAISE EXCEPTION 'SPLIT_HALVES_QR_ATTESTATION_REQUIRED' USING ERRCODE='42501';
  END IF;
  RETURN public.update_session_split_halves(
    p_session_id,p_halves_count,p_segment_minutes_note,p_tiers_cents
  );
END $$;

REVOKE ALL ON FUNCTION public.create_session_with_split_halves_attested(
  jsonb,smallint,smallint,jsonb,uuid),
  public.update_session_split_halves_attested(uuid,smallint,smallint,jsonb,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_session_with_split_halves_attested(
  jsonb,smallint,smallint,jsonb,uuid),
  public.update_session_split_halves_attested(uuid,smallint,smallint,jsonb,uuid)
  TO authenticated;

-- Storage-API TOCTOU protection. Owner upload paths are otherwise
-- updatable/deletable through permissive manual-payments bucket policies.
-- Restrictive policies intersect with every existing owner policy, so they
-- lock ONLY verified host QR bytes during proof lifetime and while a live
-- split configuration references them. Standard session receipts/QRs remain
-- editable under their existing policy.
CREATE OR REPLACE FUNCTION public.split_halves_qr_path_is_locked(p_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.session_split_halves_attestations a
    WHERE a.payment_qr_url IS NOT NULL
      AND a.expires_at > now()
      AND split_part(split_part(a.payment_qr_url,
          '/storage/v1/object/sign/manual-payments/',2),'?',1) = p_path
  ) OR EXISTS (
    SELECT 1 FROM public.session_split_halves c
    JOIN public.sessions s ON s.id=c.session_id
    WHERE s.payment_qr_url IS NOT NULL
      AND split_part(split_part(s.payment_qr_url,
          '/storage/v1/object/sign/manual-payments/',2),'?',1) = p_path
  );
$$;
REVOKE ALL ON FUNCTION public.split_halves_qr_path_is_locked(text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.split_halves_qr_path_is_locked(text)
  TO authenticated;

CREATE POLICY "split halves verified qr no owner update"
ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
USING (bucket_id <> 'manual-payments' OR
  NOT public.split_halves_qr_path_is_locked(name))
WITH CHECK (bucket_id <> 'manual-payments' OR
  NOT public.split_halves_qr_path_is_locked(name));

CREATE POLICY "split halves verified qr no owner delete"
ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
USING (bucket_id <> 'manual-payments' OR
  NOT public.split_halves_qr_path_is_locked(name));

-- The host's immutable QR was attested on CREATE/EDIT and the pixel bytes
-- are locked by the Storage policies above. A player JOIN cannot set QR,
-- tiers, full-match price, or another user's booking. It only selects their
-- own quantity (1H/2H/FULL) against a DB-locked canonical tier and then
-- executes the original join/lineup authorization+capacity checks atomically.
-- Those functions already reject missing config, invalid tier, kicked users,
-- and re-selection of a different package. Grant them to authenticated
-- players *after* establishing the attested host creation boundary, never
-- to anon/PUBLIC. This is not a release-flag enablement and does not promise
-- individual H1/H2/H3 allocation (host controls rotation separately).
GRANT EXECUTE ON FUNCTION public.join_session_split_halves(uuid,smallint),
  public.join_and_claim_split_halves_spot(uuid,integer,text,smallint)
  TO authenticated;
-- All application release flags remain OFF until real two-player QA.
COMMIT;
