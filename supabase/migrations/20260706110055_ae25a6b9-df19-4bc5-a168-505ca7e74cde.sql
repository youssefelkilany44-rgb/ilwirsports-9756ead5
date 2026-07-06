CREATE INDEX IF NOT EXISTS store_offer_evaluations_created_at_id_idx
  ON public.store_offer_evaluations (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS store_offer_evaluations_subtotal_id_idx
  ON public.store_offer_evaluations (subtotal_cents DESC, id DESC);

CREATE INDEX IF NOT EXISTS store_offer_evaluations_barakah_id_idx
  ON public.store_offer_evaluations (barakah_cents DESC, id DESC);

CREATE INDEX IF NOT EXISTS store_offer_evaluations_volume_disc_id_idx
  ON public.store_offer_evaluations (volume_discount_cents DESC, id DESC);

CREATE INDEX IF NOT EXISTS store_offer_evaluations_offer_id_idx
  ON public.store_offer_evaluations (gwp_offer_id)
  WHERE gwp_offer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS store_offer_evaluations_order_id_idx
  ON public.store_offer_evaluations (order_id)
  WHERE order_id IS NOT NULL;