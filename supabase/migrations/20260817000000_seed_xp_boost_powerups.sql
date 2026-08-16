-- Seed: XP Boost Power-Ups (digital products)
-- ---------------------------------------------------------------------------
-- Creates 3 purchasable XP Boost products that plug straight into the existing
-- boost engine (migration 20260708195642): on a PAID order, the trigger
-- `orders_activate_xp_boosts` reads products.metadata->'power_up'->>'multiplier'
-- and ->>'duration_hours' and writes/extends an `xp_boosts` row. XP is applied
-- ADDITIVELY by `xp_events_apply_boost` (a companion boost_bonus event) — the
-- core XP engine is never rewritten. (Locked rule respected.)
--
-- Digital: product_kind='power_up' (Cart skips shipping), high stock so the
-- stock gate never blocks, one variant + one image each so they publish and are
-- purchasable. Idempotent by slug — safe to re-run. Prices are starting points;
-- edit freely in /admin/store/products.
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_icon text := 'https://ilwirsports.app/icon-512.png';
  r record;
  v_pid uuid;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      -- slug, title, price_cents, multiplier, duration_hours, description
      (
        'momentum-2x-xp-24h',
        'Momentum — 2× XP · 24 Hours',
        900, 2, 24,
        'Double every point you earn for a full day. Stack a session, host a game, log a streak — Momentum doubles it. Additive boost on top of your normal XP. No ego, just output.'
      ),
      (
        'ascend-2x-xp-7-days',
        'Ascend — 2× XP · 7 Days',
        2900, 2, 168,
        'A full week at double XP. Built for the player chasing the next tier — sessions, MVPs, attendance and streaks all count twice. Additive only; your earned XP is never replaced.'
      ),
      (
        'relentless-3x-xp-30-days',
        'Relentless — 3× XP · 30 Days',
        7900, 3, 720,
        'Thirty days at triple XP for the relentless. The fastest honest climb up the leaderboard — every point you earn, tripled. Additive boost; the grind is still yours.'
      )
    ) AS t(slug, title, price_cents, multiplier, duration_hours, description)
  LOOP
    -- Skip if this Power-Up already exists (idempotent).
    IF EXISTS (SELECT 1 FROM public.products WHERE slug = r.slug) THEN
      CONTINUE;
    END IF;

    INSERT INTO public.products (slug, title, description, price_cents, currency, is_active, status, product_kind, metadata)
    VALUES (
      r.slug,
      r.title,
      r.description,
      r.price_cents,
      'MYR',
      true,
      'published',
      'power_up',
      jsonb_build_object(
        'power_up', jsonb_build_object('multiplier', r.multiplier, 'duration_hours', r.duration_hours),
        'benefits', jsonb_build_array(
          (r.multiplier || '× XP multiplier'),
          'Digital — nothing to ship',
          'Stacks: buying more extends the timer',
          'Additive — never replaces earned XP'
        ),
        'seo_title', left(r.title || ' — ILWIR', 60),
        'seo_description', left(r.description, 155)
      )
    )
    RETURNING id INTO v_pid;

    -- One digital variant (no size/colour). High stock so the gate never blocks.
    INSERT INTO public.product_variants (product_id, size, color, price_cents, stock)
    VALUES (v_pid, NULL, NULL, r.price_cents, 1000000);

    -- Cover image (ILWIR crest placeholder — swap for a branded Power-Up render).
    INSERT INTO public.product_images (product_id, url, alt, position)
    VALUES (v_pid, v_icon, r.title || ' — ILWIR SPORTS Power-Up', 0);
  END LOOP;
END $$;
