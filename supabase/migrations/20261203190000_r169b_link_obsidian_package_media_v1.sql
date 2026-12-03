-- R169b: Link ilwir-obsidian-energy package images (Match Kit, Complete Player System, Signal Jersey)
-- Forward-only, idempotent, additive only.

SET lock_timeout = '8s';

DO $$
DECLARE
  v_product_id uuid;
  v_signal_img uuid;
  v_match_img uuid;
  v_complete_img uuid;
  v_signal_url text;
  v_match_url text;
  v_complete_url text;
BEGIN
  SELECT id INTO v_product_id
  FROM public.products
  WHERE slug = 'ilwir-obsidian-energy'
  LIMIT 1;

  IF v_product_id IS NULL THEN
    RETURN;
  END IF;

  SELECT id, url INTO v_match_img, v_match_url
  FROM public.product_images
  WHERE product_id = v_product_id AND url ILIKE '%match-kit%'
  ORDER BY position ASC
  LIMIT 1;

  SELECT id, url INTO v_complete_img, v_complete_url
  FROM public.product_images
  WHERE product_id = v_product_id AND url ILIKE '%complete-player-system%'
  ORDER BY position ASC
  LIMIT 1;

  SELECT id, url INTO v_signal_img, v_signal_url
  FROM public.product_images
  WHERE product_id = v_product_id AND url ILIKE '%signal-jersey%'
  ORDER BY position ASC
  LIMIT 1;

  IF v_match_img IS NOT NULL THEN
    UPDATE public.product_packages
    SET image_id = v_match_img
    WHERE product_id = v_product_id
      AND (code ILIKE '%match%' OR title ILIKE '%match kit%')
      AND image_id IS NULL;

    INSERT INTO public.store_product_media_slots (product_id, slot_key, media_url, alt_text, package_id, position)
    SELECT v_product_id, 'package:match_kit', v_match_url, 'The Match Kit', id, 1
    FROM public.product_packages
    WHERE product_id = v_product_id AND (code ILIKE '%match%' OR title ILIKE '%match kit%')
    LIMIT 1
    ON CONFLICT (product_id, slot_key) DO UPDATE SET media_url = EXCLUDED.media_url, updated_at = now();
  END IF;

  IF v_complete_img IS NOT NULL THEN
    UPDATE public.product_packages
    SET image_id = v_complete_img
    WHERE product_id = v_product_id
      AND (code ILIKE '%complete%' OR title ILIKE '%complete player%')
      AND image_id IS NULL;

    INSERT INTO public.store_product_media_slots (product_id, slot_key, media_url, alt_text, package_id, position)
    SELECT v_product_id, 'package:complete_player_system', v_complete_url, 'Complete Player System', id, 2
    FROM public.product_packages
    WHERE product_id = v_product_id AND (code ILIKE '%complete%' OR title ILIKE '%complete player%')
    LIMIT 1
    ON CONFLICT (product_id, slot_key) DO UPDATE SET media_url = EXCLUDED.media_url, updated_at = now();
  END IF;

  IF v_signal_img IS NOT NULL THEN
    UPDATE public.product_packages
    SET image_id = v_signal_img
    WHERE product_id = v_product_id
      AND (code ILIKE '%signal%' OR title ILIKE '%signal jersey%')
      AND image_id IS NULL;

    INSERT INTO public.store_product_media_slots (product_id, slot_key, media_url, alt_text, package_id, position)
    SELECT v_product_id, 'package:signal_jersey', v_signal_url, 'The Signal Jersey', id, 0
    FROM public.product_packages
    WHERE product_id = v_product_id AND (code ILIKE '%signal%' OR title ILIKE '%signal jersey%')
    LIMIT 1
    ON CONFLICT (product_id, slot_key) DO UPDATE SET media_url = EXCLUDED.media_url, updated_at = now();
  END IF;
END $$;
