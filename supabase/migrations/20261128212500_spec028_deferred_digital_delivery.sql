-- R122: defer allowance consumption until the private byte response is ready.
-- Additive protocol: existing R201 tickets retain their historical reservation.
SET lock_timeout = '8s';
SET statement_timeout = '90s';

ALTER TABLE public.store_download_tickets
  ADD COLUMN IF NOT EXISTS quota_deferred boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS asset_version integer,
  ADD COLUMN IF NOT EXISTS delivery_commit_id uuid,
  ADD COLUMN IF NOT EXISTS issued_user_id uuid;
CREATE INDEX IF NOT EXISTS idx_store_download_ticket_v2_pending
  ON public.store_download_tickets(entitlement_id, expires_at)
  WHERE quota_deferred AND redeemed_at IS NULL;

CREATE OR REPLACE FUNCTION public.issue_store_download_ticket_v2(
  p_ticket uuid, p_entitlement uuid, p_user uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_ent record;
  v_product record;
  v_asset record;
  v_pending bigint;
BEGIN
  IF p_ticket IS NULL OR p_entitlement IS NULL OR p_user IS NULL THEN
    RETURN jsonb_build_object('allowed',false,'reason','not_found');
  END IF;
  SELECT e.id,e.product_id,e.downloads_used,e.status INTO v_ent
    FROM public.product_entitlements e
    WHERE e.id=p_entitlement AND e.user_id=p_user FOR UPDATE;
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM public.product_entitlements WHERE id=p_entitlement) THEN
      INSERT INTO public.product_download_events(entitlement_id,user_id,allowed,reason)
      VALUES(p_entitlement,p_user,false,'not_owner');
    END IF;
    RETURN jsonb_build_object('allowed',false,'reason','not_found');
  END IF;
  IF v_ent.status IS DISTINCT FROM 'active' THEN
    RETURN jsonb_build_object('allowed',false,'reason','revoked');
  END IF;
  SELECT p.download_limit INTO v_product FROM public.products p WHERE p.id=v_ent.product_id FOR SHARE;
  IF NOT FOUND OR v_product.download_limit IS NULL OR v_product.download_limit<1
    OR v_ent.downloads_used>=v_product.download_limit THEN
    RETURN jsonb_build_object('allowed',false,'reason','limit_reached');
  END IF;
  SELECT a.storage_path,a.bytes,a.version INTO v_asset FROM public.product_digital_assets a
    WHERE a.product_id=v_ent.product_id AND a.is_current=true LIMIT 1 FOR SHARE;
  IF NOT FOUND OR v_asset.storage_path IS NULL OR v_asset.version IS NULL
    OR v_asset.bytes IS NULL OR v_asset.bytes<1 OR v_asset.bytes>67108864 THEN
    RETURN jsonb_build_object('allowed',false,'reason','asset_missing');
  END IF;
  -- Per-entitlement bounded outstanding tickets. Expired reservations cost nothing.
  SELECT count(*) INTO v_pending FROM public.store_download_tickets t
    WHERE t.entitlement_id=p_entitlement AND t.quota_deferred
      AND t.redeemed_at IS NULL AND t.expires_at>pg_catalog.now();
  IF v_pending>=8 THEN RETURN jsonb_build_object('allowed',false,'reason','delivery_unavailable'); END IF;
  INSERT INTO public.store_download_tickets(id,entitlement_id,storage_path,expires_at,quota_deferred,asset_version,issued_user_id)
    VALUES(p_ticket,p_entitlement,v_asset.storage_path,pg_catalog.now()+interval '60 seconds',true,v_asset.version,p_user);
  RETURN jsonb_build_object('allowed',true,'expires_in',60);
END;
$$;
REVOKE ALL ON FUNCTION public.issue_store_download_ticket_v2(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.issue_store_download_ticket_v2(uuid,uuid,uuid) TO service_role;

-- Prepare without consuming. Commit only after a bounded private blob and HTTP
-- response are prepared. The fresh nonce is internal to one server request.
-- A lost RPC reply may retry that same nonce; a different request cannot replay.
CREATE OR REPLACE FUNCTION public.authorize_store_download_ticket_v2(
  p_ticket uuid, p_commit_id uuid, p_prepared jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_ticket record;
  v_ent record;
  v_product record;
  v_asset record;
  v_grant jsonb;
  v_recovery boolean;
BEGIN
  IF p_ticket IS NULL OR ((p_commit_id IS NULL) <> (p_prepared IS NULL)) THEN
    RETURN jsonb_build_object('allowed',false,'reason','not_found');
  END IF;
  SELECT t.entitlement_id,t.storage_path,t.asset_version,t.quota_deferred,
    t.expires_at,t.redeemed_at,t.delivery_commit_id,t.issued_user_id INTO v_ticket
    FROM public.store_download_tickets t WHERE t.id=p_ticket FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('allowed',false,'reason','not_found'); END IF;
  IF NOT v_ticket.quota_deferred THEN
    RETURN jsonb_build_object('allowed',false,'reason','legacy_ticket');
  END IF;
  v_recovery := v_ticket.redeemed_at IS NOT NULL AND p_commit_id IS NOT NULL
    AND v_ticket.delivery_commit_id IS NOT DISTINCT FROM p_commit_id;
  IF v_ticket.expires_at<=pg_catalog.now() OR (v_ticket.redeemed_at IS NOT NULL AND NOT v_recovery) THEN
    RETURN jsonb_build_object('allowed',false,'reason','not_found');
  END IF;
  SELECT e.id,e.product_id,e.user_id,e.status,e.downloads_used INTO v_ent
    FROM public.product_entitlements e WHERE e.id=v_ticket.entitlement_id FOR UPDATE;
  IF NOT FOUND OR v_ent.status IS DISTINCT FROM 'active' OR v_ent.user_id IS NULL OR v_ent.user_id IS DISTINCT FROM v_ticket.issued_user_id THEN
    RETURN jsonb_build_object('allowed',false,'reason','revoked');
  END IF;
  SELECT p.download_limit INTO v_product FROM public.products p WHERE p.id=v_ent.product_id FOR SHARE;
  IF NOT FOUND OR v_product.download_limit IS NULL OR v_product.download_limit<1
    OR (NOT v_recovery AND v_ent.downloads_used>=v_product.download_limit) THEN
    RETURN jsonb_build_object('allowed',false,'reason','limit_reached');
  END IF;
  SELECT a.filename,a.mime,a.bytes,a.version INTO v_asset
    FROM public.product_digital_assets a WHERE a.product_id=v_ent.product_id
      AND a.is_current=true AND a.storage_path=v_ticket.storage_path
      AND a.version=v_ticket.asset_version LIMIT 1 FOR SHARE;
  IF NOT FOUND OR v_asset.bytes IS NULL OR v_asset.bytes<1 OR v_asset.bytes>67108864 THEN
    RETURN jsonb_build_object('allowed',false,'reason','asset_changed');
  END IF;
  v_grant := jsonb_build_object('allowed',true,'storage_path',v_ticket.storage_path,
    'filename',v_asset.filename,'mime',coalesce(v_asset.mime,'application/octet-stream'),
    'bytes',v_asset.bytes,'version',v_asset.version);
  IF p_commit_id IS NULL THEN RETURN v_grant; END IF;
  IF v_grant IS DISTINCT FROM p_prepared THEN
    RETURN jsonb_build_object('allowed',false,'reason','asset_changed');
  END IF;
  IF v_recovery THEN RETURN v_grant; END IF;
  UPDATE public.product_entitlements SET downloads_used=v_ent.downloads_used+1 WHERE id=v_ent.id;
  UPDATE public.store_download_tickets SET redeemed_at=pg_catalog.now(),delivery_commit_id=p_commit_id WHERE id=p_ticket;
  INSERT INTO public.product_download_events(entitlement_id,user_id,allowed,reason)
    VALUES(v_ent.id,v_ent.user_id,true,'ok');
  RETURN v_grant;
END;
$$;
REVOKE ALL ON FUNCTION public.authorize_store_download_ticket_v2(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.authorize_store_download_ticket_v2(uuid,uuid,jsonb) TO service_role;

-- Old app deployments must never redeem a new, uncharged ticket.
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
     AND NOT quota_deferred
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

