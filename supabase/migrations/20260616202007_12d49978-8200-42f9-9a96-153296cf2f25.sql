
DO $$
DECLARE
  pid uuid;
  prods jsonb := '[
    {"slug":"ilwir-house-jersey-obsidian","title":"House Jersey — Obsidian","price":12000,"img":"https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=70","limited":true,"desc":"Match-grade jersey. Embroidered crest. Numbered drop."},
    {"slug":"ilwir-training-hoodie-gold-crest","title":"Training Hoodie — Gold Crest","price":15500,"img":"https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=70","limited":false,"desc":"Heavyweight loopback fleece with foiled crest."},
    {"slug":"ilwir-leadership-shorts","title":"Leadership Shorts","price":6500,"img":"https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?auto=format&fit=crop&w=900&q=70","limited":false,"desc":"4-way stretch. Hidden zip pocket. Reinforced seams."},
    {"slug":"ilwir-workrate-socks-pack","title":"Workrate Socks — 3 Pack","price":3500,"img":"https://images.unsplash.com/photo-1586350977771-2a1ba2d2d5ec?auto=format&fit=crop&w=900&q=70","limited":false,"desc":"Compression-arch crew socks. Stitched crest cuff."},
    {"slug":"ilwir-ikhlas-cap","title":"Ikhlas Cap — Black/Gold","price":4500,"img":"https://images.unsplash.com/photo-1521369909029-2afed882baee?auto=format&fit=crop&w=900&q=70","limited":true,"desc":"6-panel structured cap. Tonal embroidery."},
    {"slug":"ilwir-respect-duffle","title":"Respect Duffle 35L","price":18000,"img":"https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=70","limited":false,"desc":"Water-resistant nylon. Ventilated boot compartment."}
  ]'::jsonb;
  item jsonb;
BEGIN
  FOR item IN SELECT * FROM jsonb_array_elements(prods) LOOP
    IF NOT EXISTS (SELECT 1 FROM public.products WHERE slug = item->>'slug') THEN
      INSERT INTO public.products (slug, title, description, price_cents, currency, status, is_active, metadata)
      VALUES (
        item->>'slug', item->>'title', item->>'desc',
        (item->>'price')::int, 'USD', 'published', true,
        jsonb_build_object('limited', (item->>'limited')::boolean)
      )
      RETURNING id INTO pid;

      INSERT INTO public.product_images (product_id, url, position)
      VALUES (pid, item->>'img', 0);

      INSERT INTO public.product_variants (product_id, size, color, stock, price_cents, sort)
      VALUES
        (pid, 'M', 'Obsidian', 12, (item->>'price')::int, 0),
        (pid, 'L', 'Obsidian', 8,  (item->>'price')::int, 1);
    END IF;
  END LOOP;
END $$;

INSERT INTO public.store_collections (slug, title, subtitle, hero_url, sort, status)
SELECT 'power-ups', 'Power-Ups', 'Recovery, hydration, performance',
       'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=900&q=70', 0, 'published'
WHERE NOT EXISTS (SELECT 1 FROM public.store_collections WHERE slug = 'power-ups');

INSERT INTO public.store_collections (slug, title, subtitle, hero_url, sort, status)
SELECT 'the-house-kit', 'The House Kit', 'Jerseys · Hoodies · Crested',
       'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=70', 1, 'published'
WHERE NOT EXISTS (SELECT 1 FROM public.store_collections WHERE slug = 'the-house-kit');

INSERT INTO public.store_homepage_sections (kind, title, payload, sort, status)
SELECT 'hero_banner'::store_section_kind, 'Hero Drop',
       jsonb_build_object(
         'headline','The Obsidian Drop',
         'sub','Numbered jerseys, foiled crests, and the new Workrate fleece. Built for the ones who lead.',
         'image_url','https://images.unsplash.com/photo-1517649763962-0c623066013b?auto=format&fit=crop&w=1600&q=70',
         'cta_label','Shop the Drop'
       ), 0, 'published'
WHERE NOT EXISTS (
  SELECT 1 FROM public.store_homepage_sections WHERE kind = 'hero_banner'::store_section_kind AND status = 'published'
);
