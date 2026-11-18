-- Spec036 R201 (2026-11-18): private, one-use app download tickets.
-- Adds no public storage URLs and does not change existing entitlements or assets.
SET lock_timeout = '8s';
SET statement_timeout = '90s';

CREATE TABLE IF NOT EXISTS public.store_download_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entitlement_id uuid NOT NULL REFERENCES public.product_entitlements(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  redeemed_at timestamptz,
  CONSTRAINT store_download_ticket_path CHECK (
    char_length(storage_path) BETWEEN 1 AND 500
  ),
  CONSTRAINT store_download_ticket_ttl CHECK (
    expires_at > created_at AND expires_at <= created_at + interval '120 seconds'
  )
);
CREATE INDEX IF NOT EXISTS idx_store_download_ticket_expiry
  ON public.store_download_tickets (expires_at);

ALTER TABLE public.store_download_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_download_tickets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_download_tickets TO service_role;

-- A ticket is redeemed atomically once, then the CURRENT entitlement and asset
-- are rechecked under row lock. No client role may invoke this function.
CREATE OR REPLACE FUNCTION public.redeem_store_download_ticket(p_ticket uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_ticket record;
  v_ent record;
  v_asset record;
BEGIN
  IF p_ticket IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'not_found');
  END IF;

  UPDATE public.store_download_tickets
     SET redeemed_at = pg_catalog.now()
   WHERE id = p_ticket
     AND redeemed_at IS NULL
     AND expires_at > pg_catalog.now()
   RETURNING entitlement_id, storage_path INTO v_ticket;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'not_found');
  END IF;

  SELECT e.status, e.product_id
    INTO v_ent
    FROM public.product_entitlements AS e
   WHERE e.id = v_ticket.entitlement_id
   FOR SHARE;
  IF NOT FOUND OR v_ent.status IS DISTINCT FROM 'active' THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'revoked');
  END IF;

  SELECT a.filename, a.mime, a.bytes
    INTO v_asset
    FROM public.product_digital_assets AS a
   WHERE a.product_id = v_ent.product_id
     AND a.is_current = true
     AND a.storage_path = v_ticket.storage_path
   LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'asset_changed');
  END IF;

  -- Limit server-side buffered download to 64 MiB; oversized or unknown
  -- size assets fail closed rather than exhausting SSR worker memory.
  IF v_asset.bytes IS NULL OR v_asset.bytes < 0 OR v_asset.bytes > 67108864 THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'asset_too_large');
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'storage_path', v_ticket.storage_path,
    'filename', v_asset.filename,
    'mime', coalesce(v_asset.mime, 'application/octet-stream'),
    'bytes', v_asset.bytes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_store_download_ticket(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_store_download_ticket(uuid)
  TO service_role;

COMMENT ON TABLE public.store_download_tickets IS
  'R201 service-only single-use app download tickets; revalidate entitlement and asset at redemption, no Supabase signed URL returned to browser.';
COMMENT ON FUNCTION public.redeem_store_download_ticket(uuid) IS
  'R201: service-role-only atomic one-use redemption; verify current entitlement and asset before streaming, deny revoked and reused tickets.';


-- Signed-in issuance is one atomic transaction: lock entitlement, verify true
-- ownership/current product and file, reserve an opaque one-use ticket and
-- consume a download in the SAME transaction. If ticket insert fails, the
-- download count is not lost. No Supabase signed URL is minted.
CREATE OR REPLACE FUNCTION public.issue_store_download_ticket(
  p_ticket uuid, p_entitlement uuid, p_user uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_ent record;
  v_product record;
  v_asset record;
BEGIN
  IF p_ticket IS NULL OR p_entitlement IS NULL OR p_user IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'not_found');
  END IF;
  SELECT e.id, e.product_id, e.downloads_used, e.status
    INTO v_ent
    FROM public.product_entitlements e
   WHERE e.id = p_entitlement AND e.user_id = p_user
   FOR UPDATE;
  IF NOT FOUND THEN
    -- Existing entitlement, wrong owner: anti-enumeration response remains 404,
    -- but staff audit sees an unauthorized attempt as before R201.
    IF EXISTS(SELECT 1 FROM public.product_entitlements WHERE id=p_entitlement) THEN
      INSERT INTO public.product_download_events(entitlement_id,user_id,allowed,reason)
      VALUES(p_entitlement,p_user,false,'not_owner');
    END IF;
    RETURN jsonb_build_object('allowed', false, 'reason', 'not_found');
  END IF;
  IF v_ent.status IS DISTINCT FROM 'active' THEN
    INSERT INTO public.product_download_events(entitlement_id,user_id,allowed,reason)
    VALUES(p_entitlement,p_user,false,'revoked');
    RETURN jsonb_build_object('allowed', false, 'reason', 'revoked');
  END IF;

  SELECT p.download_limit INTO v_product FROM public.products p
   WHERE p.id = v_ent.product_id;
  IF NOT FOUND OR v_product.download_limit IS NULL OR v_product.download_limit < 1 THEN
    INSERT INTO public.product_download_events(entitlement_id,user_id,allowed,reason)
    VALUES(p_entitlement,p_user,false,'limit_reached');
    RETURN jsonb_build_object('allowed', false, 'reason', 'limit_reached');
  END IF;
  IF v_ent.downloads_used >= v_product.download_limit THEN
    INSERT INTO public.product_download_events(entitlement_id,user_id,allowed,reason)
    VALUES(p_entitlement,p_user,false,'limit_reached');
    RETURN jsonb_build_object('allowed', false, 'reason', 'limit_reached');
  END IF;

  SELECT a.storage_path, a.bytes INTO v_asset
    FROM public.product_digital_assets a
   WHERE a.product_id = v_ent.product_id AND a.is_current = true
   LIMIT 1;
  IF NOT FOUND OR v_asset.storage_path IS NULL
    OR v_asset.bytes IS NULL OR v_asset.bytes < 1 OR v_asset.bytes > 67108864
  THEN
    INSERT INTO public.product_download_events(entitlement_id,user_id,allowed,reason)
    VALUES(p_entitlement,p_user,false,'asset_missing');
    RETURN jsonb_build_object('allowed', false, 'reason', 'asset_missing');
  END IF;

  INSERT INTO public.store_download_tickets(id, entitlement_id, storage_path, expires_at)
  VALUES (p_ticket, p_entitlement, v_asset.storage_path,
          pg_catalog.now() + interval '60 seconds');

  UPDATE public.product_entitlements
     SET downloads_used = v_ent.downloads_used + 1
   WHERE id = p_entitlement AND status = 'active';

  INSERT INTO public.product_download_events(entitlement_id, user_id, allowed, reason)
  VALUES (p_entitlement, p_user, true, 'ok');

  RETURN jsonb_build_object('allowed', true, 'expires_in', 60);
END;
$$;

REVOKE ALL ON FUNCTION public.issue_store_download_ticket(uuid,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_store_download_ticket(uuid,uuid,uuid)
  TO service_role;
COMMENT ON FUNCTION public.issue_store_download_ticket(uuid,uuid,uuid) IS
  'R201: service-role-only atomic signed-in owner claim and one-use ticket issuance; download count and audit record commit with ticket.';
