
ALTER TABLE public.sessions ADD COLUMN IF NOT EXISTS country_code text;
ALTER TABLE public.clubs    ADD COLUMN IF NOT EXISTS country_code text;

WITH map(city_lc, cc) AS (
  VALUES
  ('kuala lumpur','my'),('selangor','my'),('johor bahru','my'),('penang','my'),('petaling jaya','my'),('subang','my'),
  ('singapore','sg'),
  ('jakarta','id'),('surabaya','id'),('bandung','id'),('bali','id'),
  ('bangkok','th'),('chiang mai','th'),('phuket','th'),
  ('ho chi minh city','vn'),('hanoi','vn'),('da nang','vn'),
  ('manila','ph'),('cebu','ph'),('davao','ph'),
  ('bandar seri begawan','bn'),
  ('dubai','ae'),('abu dhabi','ae'),('sharjah','ae'),
  ('riyadh','sa'),('jeddah','sa'),('dammam','sa'),
  ('doha','qa'),('kuwait city','kw'),('muscat','om'),
  ('cairo','eg'),('alexandria','eg'),('giza','eg'),
  ('istanbul','tr'),('ankara','tr'),('izmir','tr'),
  ('london','gb'),('manchester','gb'),('birmingham','gb'),
  ('new york','us'),('los angeles','us'),('chicago','us'),('houston','us'),
  ('toronto','ca'),('vancouver','ca'),('montreal','ca'),
  ('sydney','au'),('melbourne','au'),('brisbane','au'),
  ('berlin','de'),('munich','de'),('hamburg','de'),
  ('paris','fr'),('marseille','fr'),('lyon','fr')
)
UPDATE public.sessions s
SET country_code = m.cc
FROM map m
WHERE s.country_code IS NULL
  AND s.city IS NOT NULL
  AND lower(btrim(s.city)) = m.city_lc;

WITH map(city_lc, cc) AS (
  VALUES
  ('kuala lumpur','my'),('selangor','my'),('johor bahru','my'),('penang','my'),('petaling jaya','my'),('subang','my'),
  ('singapore','sg'),
  ('jakarta','id'),('surabaya','id'),('bandung','id'),('bali','id'),
  ('bangkok','th'),('chiang mai','th'),('phuket','th'),
  ('ho chi minh city','vn'),('hanoi','vn'),('da nang','vn'),
  ('manila','ph'),('cebu','ph'),('davao','ph'),
  ('bandar seri begawan','bn'),
  ('dubai','ae'),('abu dhabi','ae'),('sharjah','ae'),
  ('riyadh','sa'),('jeddah','sa'),('dammam','sa'),
  ('doha','qa'),('kuwait city','kw'),('muscat','om'),
  ('cairo','eg'),('alexandria','eg'),('giza','eg'),
  ('istanbul','tr'),('ankara','tr'),('izmir','tr'),
  ('london','gb'),('manchester','gb'),('birmingham','gb'),
  ('new york','us'),('los angeles','us'),('chicago','us'),('houston','us'),
  ('toronto','ca'),('vancouver','ca'),('montreal','ca'),
  ('sydney','au'),('melbourne','au'),('brisbane','au'),
  ('berlin','de'),('munich','de'),('hamburg','de'),
  ('paris','fr'),('marseille','fr'),('lyon','fr')
)
UPDATE public.clubs c
SET country_code = m.cc
FROM map m
WHERE c.country_code IS NULL
  AND c.city IS NOT NULL
  AND lower(btrim(c.city)) = m.city_lc;

CREATE INDEX IF NOT EXISTS sessions_public_country_sport_idx
  ON public.sessions (visibility, country_code, sport_id)
  WHERE visibility = 'public' AND country_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS clubs_public_country_sport_idx
  ON public.clubs (is_public, country_code, sport_id)
  WHERE is_public = true AND country_code IS NOT NULL;
