-- A real club sat on the slug 'e'.
--
-- "⚽ Kuala Lumpur Football Community 🇲🇾" was created with emoji in its name and
-- the slug generator stripped everything but one letter, so the club's public
-- address became ilwirsports.app/club/e. It has a member and it is one of the
-- pages on the AdSense list, so it gets a readable, keyword-bearing slug.
--
-- The old address keeps working in code: src/lib/club-slug-aliases.ts redirects
-- 'e' to this slug on both the public and the in-app club routes.
UPDATE public.clubs
   SET slug = 'kuala-lumpur-football-community'
 WHERE id = '857dde35-ac08-4ff6-bf12-14a6c424c74a'
   AND slug = 'e';
