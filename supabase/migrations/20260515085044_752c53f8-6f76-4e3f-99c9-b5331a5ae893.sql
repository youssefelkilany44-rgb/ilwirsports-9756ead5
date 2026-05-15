
-- Helper trigger fn (idempotent)
CREATE OR REPLACE FUNCTION public.tg_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DO $$ BEGIN
  CREATE TYPE public.venue_source AS ENUM ('seed', 'host');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.venues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  address text,
  city text,
  state text,
  country text NOT NULL DEFAULT 'MY',
  lat double precision,
  lng double precision,
  maps_link text,
  indoor boolean NOT NULL DEFAULT false,
  popularity_score integer NOT NULL DEFAULT 0,
  image_url text,
  is_active boolean NOT NULL DEFAULT true,
  source public.venue_source NOT NULL DEFAULT 'seed',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_venues_city ON public.venues(city);
CREATE INDEX IF NOT EXISTS idx_venues_active ON public.venues(is_active);
CREATE INDEX IF NOT EXISTS idx_venues_popularity ON public.venues(popularity_score DESC);

CREATE TABLE IF NOT EXISTS public.venue_sports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  sport_id uuid NOT NULL REFERENCES public.sports(id) ON DELETE CASCADE,
  UNIQUE (venue_id, sport_id)
);

CREATE INDEX IF NOT EXISTS idx_venue_sports_sport ON public.venue_sports(sport_id);
CREATE INDEX IF NOT EXISTS idx_venue_sports_venue ON public.venue_sports(venue_id);

DROP TRIGGER IF EXISTS trg_venues_updated_at ON public.venues;
CREATE TRIGGER trg_venues_updated_at
BEFORE UPDATE ON public.venues
FOR EACH ROW
EXECUTE FUNCTION public.tg_set_updated_at();

ALTER TABLE public.venues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venue_sports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "venues read active"
ON public.venues FOR SELECT
TO authenticated
USING (is_active = true OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "venues insert host"
ON public.venues FOR INSERT
TO authenticated
WITH CHECK (
  source = 'host'
  AND created_by = auth.uid()
  AND NOT is_suspended(auth.uid())
);

CREATE POLICY "venues admin write"
ON public.venues FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "venue_sports read"
ON public.venue_sports FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "venue_sports insert host"
ON public.venue_sports FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.venues v
    WHERE v.id = venue_sports.venue_id
      AND (
        (v.source = 'host' AND v.created_by = auth.uid())
        OR has_role(auth.uid(), 'admin'::app_role)
      )
  )
);

CREATE POLICY "venue_sports admin write"
ON public.venue_sports FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Seed venues
WITH seed(name, slug, city, state, address, lat, lng, indoor, popularity) AS (
  VALUES
  ('Footballhub Central @ Bandar Bukit Puchong','footballhub-central-puchong','Puchong','Selangor','Bandar Bukit Puchong, 47100 Puchong',3.0148,101.6260,false,88),
  ('Footballhub @ Eco Grandeur','footballhub-eco-grandeur','Puncak Alam','Selangor','Eco Grandeur, 42300 Puncak Alam',3.2155,101.4341,false,82),
  ('Footballhub @ Bandar Seri Coalfields','footballhub-seri-coalfields','Sungai Buloh','Selangor','Bandar Seri Coalfields, Sungai Buloh',3.2410,101.4810,false,78),
  ('Footballhub @ Setia Alam','footballhub-setia-alam','Setia Alam','Selangor','Setia Alam, 40170 Shah Alam',3.1080,101.4630,false,80),
  ('Padang Astaka Petaling Jaya','padang-astaka-pj','Petaling Jaya','Selangor','Jalan Selangor, 46050 PJ',3.1041,101.6438,false,72),
  ('Padang Merbok','padang-merbok-kl','Kuala Lumpur','WP Kuala Lumpur','Jalan Parlimen, 50480 KL',3.1530,101.6826,false,70),
  ('Bukit Jalil National Stadium','bukit-jalil-stadium','Bukit Jalil','WP Kuala Lumpur','Jalan Stadium, 57000 KL',3.0540,101.6919,false,98),
  ('Stadium Shah Alam','stadium-shah-alam','Shah Alam','Selangor','Persiaran Sukan, 40100 Shah Alam',3.0721,101.5125,false,90),
  ('Stadium MBPJ Kelana Jaya','stadium-mbpj-kelana-jaya','Petaling Jaya','Selangor','Kelana Jaya, 47301 PJ',3.1005,101.5993,false,85),
  ('Padang MPK Klang','padang-mpk-klang','Klang','Selangor','Jalan Kota Raja, 41000 Klang',3.0440,101.4450,false,68),
  ('SS13 Football Field Subang','ss13-football-subang','Subang Jaya','Selangor','SS13, 47500 Subang Jaya',3.0782,101.5859,false,66),
  ('Padang Sultan Sulaiman JB','padang-sultan-sulaiman-jb','Johor Bahru','Johor','Jalan Skudai, 80300 JB',1.4610,103.7325,false,71),
  ('Padang Bandaran Penang','padang-bandaran-penang','George Town','Penang','Esplanade, 10200 George Town',5.4196,100.3441,false,69),
  ('Futsalhub Ampang','futsalhub-ampang','Ampang','Selangor','Jalan Ampang, 68000 Ampang',3.1577,101.7548,true,84),
  ('Futsalhub Cheras','futsalhub-cheras','Cheras','WP Kuala Lumpur','Jalan Cheras, 56000 KL',3.0570,101.7488,true,80),
  ('Futsal Arena Bukit Jalil','futsal-arena-bukit-jalil','Bukit Jalil','WP Kuala Lumpur','Bukit Jalil, 57000 KL',3.0631,101.6957,true,86),
  ('GoalShot Futsal Shah Alam','goalshot-futsal-shah-alam','Shah Alam','Selangor','Section 23, 40300 Shah Alam',3.0550,101.5180,true,76),
  ('Champion Futsal Kepong','champion-futsal-kepong','Kepong','WP Kuala Lumpur','Jalan Kepong, 52100 KL',3.2184,101.6336,true,72),
  ('Mini Soccer Arena Setia Alam','mini-soccer-setia-alam','Setia Alam','Selangor','Setia Alam, 40170 Shah Alam',3.1099,101.4581,true,74),
  ('Futsal Hub @ JB Sentral','futsalhub-jb-sentral','Johor Bahru','Johor','JB Sentral, 80000 JB',1.4640,103.7642,true,70),
  ('Premier Futsal Penang','premier-futsal-penang','Bayan Lepas','Penang','Bayan Lepas, 11900 Penang',5.3299,100.2762,true,68),
  ('Setia City Badminton Hall','setia-city-badminton','Setia Alam','Selangor','Setia City, 40170 Shah Alam',3.1095,101.4620,true,86),
  ('KLCC Sports Centre','klcc-sports-centre','Kuala Lumpur','WP Kuala Lumpur','KLCC Park, 50088 KL',3.1570,101.7117,true,90),
  ('Stadium Juara Kepong','stadium-juara-kepong','Kepong','WP Kuala Lumpur','Jalan Kepong, 52100 KL',3.2059,101.6362,true,88),
  ('Sport Planet Setia Alam','sport-planet-setia-alam','Setia Alam','Selangor','Setia City Mall, 40170 Shah Alam',3.1098,101.4629,true,84),
  ('Bdmtn Court @ Bandar Sunway','bdmtn-bandar-sunway','Bandar Sunway','Selangor','Bandar Sunway, 47500 Subang',3.0700,101.6037,true,80),
  ('Smash Badminton Academy USJ','smash-badminton-usj','Subang Jaya','Selangor','USJ 1, 47600 Subang Jaya',3.0466,101.5871,true,76),
  ('Powersmash Cheras','powersmash-cheras','Cheras','WP Kuala Lumpur','Cheras Leisure Mall, 56000 KL',3.0792,101.7314,true,78),
  ('GP Badminton Centre Mont Kiara','gp-badminton-mont-kiara','Mont Kiara','WP Kuala Lumpur','Mont Kiara, 50480 KL',3.1722,101.6502,true,82),
  ('Champion Badminton Puchong','champion-badminton-puchong','Puchong','Selangor','Bandar Puchong Jaya, 47100 Puchong',3.0408,101.6126,true,74),
  ('Stadium Badminton Kuala Lumpur Cheras','stadium-badminton-kl-cheras','Cheras','WP Kuala Lumpur','Jalan Cheras, 56100 KL',3.0660,101.7460,true,90),
  ('Penang Badminton Centre','penang-badminton-centre','George Town','Penang','Jelutong, 11600 Penang',5.3892,100.3168,true,72),
  ('Johor Badminton Hub','johor-badminton-hub','Johor Bahru','Johor','Taman Pelangi, 80400 JB',1.4720,103.7585,true,70),
  ('Pickleball Malaysia HQ','pickleball-malaysia-hq','Petaling Jaya','Selangor','SS2, 47300 PJ',3.1175,101.6233,true,86),
  ('PicklePlay Mont Kiara','pickleplay-mont-kiara','Mont Kiara','WP Kuala Lumpur','Mont Kiara, 50480 KL',3.1735,101.6500,true,80),
  ('Smashpickle Damansara','smashpickle-damansara','Damansara','Selangor','Bandar Utama, 47800 PJ',3.1485,101.6157,true,78),
  ('Pickle Court Sunway','pickle-court-sunway','Bandar Sunway','Selangor','Bandar Sunway, 47500 Subang',3.0712,101.6045,true,76),
  ('Pickleball Hub Puchong','pickleball-hub-puchong','Puchong','Selangor','Bandar Puchong Jaya, 47100 Puchong',3.0419,101.6112,true,72),
  ('Pickleball Penang','pickleball-penang','George Town','Penang','Tanjung Tokong, 10470 Penang',5.4540,100.3120,true,68),
  ('Pickle Lab Johor','pickle-lab-johor','Johor Bahru','Johor','Mount Austin, 81100 JB',1.5345,103.7896,true,66),
  ('Time To Tennis Petaling Jaya','time-to-tennis-pj','Petaling Jaya','Selangor','Section 17, 46400 PJ',3.1265,101.6354,false,84),
  ('Canopy Club Setia Eco Park','canopy-club-setia-eco-park','Shah Alam','Selangor','Setia Eco Park, 40170 Shah Alam',3.1038,101.4506,false,82),
  ('Royal Selangor Tennis Club','royal-selangor-tennis','Kuala Lumpur','WP Kuala Lumpur','Jalan Pantai Baharu, 59200 KL',3.1183,101.6708,false,90),
  ('KLGCC Tennis Centre','klgcc-tennis','Bukit Kiara','WP Kuala Lumpur','Bukit Kiara, 60000 KL',3.1541,101.6385,false,86),
  ('Subang Tennis Centre','subang-tennis-centre','Subang Jaya','Selangor','SS15, 47500 Subang Jaya',3.0760,101.5920,false,76),
  ('Penang Sports Club Tennis','penang-sports-club-tennis','George Town','Penang','Western Road, 10350 Penang',5.4189,100.3032,false,80),
  ('JB Tennis Centre','jb-tennis-centre','Johor Bahru','Johor','Larkin, 80350 JB',1.4884,103.7460,false,72),
  ('Bukit Jalil Basketball Arena','bukit-jalil-basketball','Bukit Jalil','WP Kuala Lumpur','National Sports Complex, 57000 KL',3.0556,101.6919,true,90),
  ('MABA Stadium','maba-stadium-kl','Kuala Lumpur','WP Kuala Lumpur','Jalan Hang Jebat, 50150 KL',3.1456,101.6993,true,88),
  ('NS Hoops Cheras','ns-hoops-cheras','Cheras','WP Kuala Lumpur','Taman Connaught, 56000 KL',3.0700,101.7440,true,78),
  ('Sport Arena Damansara','sport-arena-damansara','Damansara','Selangor','Bandar Sri Damansara, 52200 KL',3.1894,101.6113,true,80),
  ('Hoop City Mont Kiara','hoop-city-mont-kiara','Mont Kiara','WP Kuala Lumpur','Mont Kiara, 50480 KL',3.1730,101.6498,true,76),
  ('Penang Basketball Hub','penang-basketball-hub','George Town','Penang','Jelutong, 11600 Penang',5.3925,100.3155,true,68),
  ('Padel Club Kuala Lumpur','padel-club-kl','Sentul','WP Kuala Lumpur','Sentul West, 51000 KL',3.1840,101.6925,false,82),
  ('The Padel Lab PJ','padel-lab-pj','Petaling Jaya','Selangor','Section 13, 46200 PJ',3.1075,101.6395,true,84),
  ('Padel Hub Mont Kiara','padel-hub-mont-kiara','Mont Kiara','WP Kuala Lumpur','Mont Kiara, 50480 KL',3.1718,101.6508,false,80),
  ('Padel Arena Penang','padel-arena-penang','Bayan Lepas','Penang','Bayan Lepas, 11900 Penang',5.3320,100.2780,false,70),
  ('National Squash Centre Bukit Jalil','national-squash-bukit-jalil','Bukit Jalil','WP Kuala Lumpur','National Sports Complex, 57000 KL',3.0552,101.6925,true,88),
  ('KL Squash Centre','kl-squash-centre','Kuala Lumpur','WP Kuala Lumpur','Jalan Duta, 50480 KL',3.1697,101.6655,true,80),
  ('Squash Plus PJ','squash-plus-pj','Petaling Jaya','Selangor','Section 14, 46100 PJ',3.1102,101.6328,true,72),
  ('TT Hub Cheras','tt-hub-cheras','Cheras','WP Kuala Lumpur','Taman Maluri, 55100 KL',3.1240,101.7340,true,74),
  ('Penang Table Tennis Centre','penang-tt-centre','George Town','Penang','Air Itam, 11500 Penang',5.4011,100.2738,true,68),
  ('Spin Academy PJ','spin-academy-pj','Petaling Jaya','Selangor','SS2, 47300 PJ',3.1190,101.6240,true,70),
  ('Sports Arena Setia Alam','sports-arena-setia-alam','Setia Alam','Selangor','Setia Alam, 40170 Shah Alam',3.1100,101.4628,true,90),
  ('Sports Hub Sunway','sports-hub-sunway','Bandar Sunway','Selangor','Bandar Sunway, 47500 Subang',3.0716,101.6042,true,86),
  ('Mega Sports Centre Puchong','mega-sports-puchong','Puchong','Selangor','IOI Mall, 47100 Puchong',3.0421,101.6188,true,84),
  ('JB Sports Complex','jb-sports-complex','Johor Bahru','Johor','Larkin, 80350 JB',1.4889,103.7458,true,82),
  ('Penang International Sports Arena','penang-intl-sports-arena','Batu Kawan','Penang','Batu Kawan, 14110 Penang',5.2266,100.4372,true,86),
  ('Stadium Selayang','stadium-selayang','Selayang','Selangor','Bandar Baru Selayang, 68100 Selayang',3.2630,101.6489,false,72)
)
INSERT INTO public.venues (name, slug, address, city, state, lat, lng, indoor, popularity_score, source)
SELECT s.name, s.slug, s.address, s.city, s.state, s.lat, s.lng, s.indoor, s.popularity, 'seed'::public.venue_source
FROM seed s
ON CONFLICT (slug) DO NOTHING;

WITH seed(slug, sports) AS (
  VALUES
  ('footballhub-central-puchong', ARRAY['football']),
  ('footballhub-eco-grandeur', ARRAY['football']),
  ('footballhub-seri-coalfields', ARRAY['football']),
  ('footballhub-setia-alam', ARRAY['football']),
  ('padang-astaka-pj', ARRAY['football']),
  ('padang-merbok-kl', ARRAY['football']),
  ('bukit-jalil-stadium', ARRAY['football','running']),
  ('stadium-shah-alam', ARRAY['football','running']),
  ('stadium-mbpj-kelana-jaya', ARRAY['football','running']),
  ('padang-mpk-klang', ARRAY['football']),
  ('ss13-football-subang', ARRAY['football']),
  ('padang-sultan-sulaiman-jb', ARRAY['football']),
  ('padang-bandaran-penang', ARRAY['football']),
  ('futsalhub-ampang', ARRAY['futsal']),
  ('futsalhub-cheras', ARRAY['futsal']),
  ('futsal-arena-bukit-jalil', ARRAY['futsal']),
  ('goalshot-futsal-shah-alam', ARRAY['futsal']),
  ('champion-futsal-kepong', ARRAY['futsal']),
  ('mini-soccer-setia-alam', ARRAY['futsal','football']),
  ('futsalhub-jb-sentral', ARRAY['futsal']),
  ('premier-futsal-penang', ARRAY['futsal']),
  ('setia-city-badminton', ARRAY['badminton']),
  ('klcc-sports-centre', ARRAY['badminton','basketball']),
  ('stadium-juara-kepong', ARRAY['badminton']),
  ('sport-planet-setia-alam', ARRAY['badminton','basketball','futsal']),
  ('bdmtn-bandar-sunway', ARRAY['badminton']),
  ('smash-badminton-usj', ARRAY['badminton']),
  ('powersmash-cheras', ARRAY['badminton']),
  ('gp-badminton-mont-kiara', ARRAY['badminton']),
  ('champion-badminton-puchong', ARRAY['badminton']),
  ('stadium-badminton-kl-cheras', ARRAY['badminton']),
  ('penang-badminton-centre', ARRAY['badminton']),
  ('johor-badminton-hub', ARRAY['badminton']),
  ('pickleball-malaysia-hq', ARRAY['pickleball']),
  ('pickleplay-mont-kiara', ARRAY['pickleball']),
  ('smashpickle-damansara', ARRAY['pickleball']),
  ('pickle-court-sunway', ARRAY['pickleball']),
  ('pickleball-hub-puchong', ARRAY['pickleball']),
  ('pickleball-penang', ARRAY['pickleball']),
  ('pickle-lab-johor', ARRAY['pickleball']),
  ('time-to-tennis-pj', ARRAY['tennis']),
  ('canopy-club-setia-eco-park', ARRAY['tennis','swimming']),
  ('royal-selangor-tennis', ARRAY['tennis']),
  ('klgcc-tennis', ARRAY['tennis']),
  ('subang-tennis-centre', ARRAY['tennis']),
  ('penang-sports-club-tennis', ARRAY['tennis']),
  ('jb-tennis-centre', ARRAY['tennis']),
  ('bukit-jalil-basketball', ARRAY['basketball']),
  ('maba-stadium-kl', ARRAY['basketball']),
  ('ns-hoops-cheras', ARRAY['basketball']),
  ('sport-arena-damansara', ARRAY['basketball','badminton','futsal']),
  ('hoop-city-mont-kiara', ARRAY['basketball']),
  ('penang-basketball-hub', ARRAY['basketball']),
  ('padel-club-kl', ARRAY['padel']),
  ('padel-lab-pj', ARRAY['padel']),
  ('padel-hub-mont-kiara', ARRAY['padel']),
  ('padel-arena-penang', ARRAY['padel']),
  ('national-squash-bukit-jalil', ARRAY['squash']),
  ('kl-squash-centre', ARRAY['squash']),
  ('squash-plus-pj', ARRAY['squash']),
  ('tt-hub-cheras', ARRAY['table-tennis']),
  ('penang-tt-centre', ARRAY['table-tennis']),
  ('spin-academy-pj', ARRAY['table-tennis']),
  ('sports-arena-setia-alam', ARRAY['badminton','basketball','futsal','pickleball']),
  ('sports-hub-sunway', ARRAY['badminton','futsal','basketball']),
  ('mega-sports-puchong', ARRAY['badminton','futsal','basketball','pickleball']),
  ('jb-sports-complex', ARRAY['badminton','futsal','basketball','tennis']),
  ('penang-intl-sports-arena', ARRAY['football','badminton','basketball','futsal']),
  ('stadium-selayang', ARRAY['football','running'])
)
INSERT INTO public.venue_sports (venue_id, sport_id)
SELECT v.id, sp.id
FROM seed s
CROSS JOIN LATERAL unnest(s.sports) AS sport_slug
JOIN public.venues v ON v.slug = s.slug
JOIN public.sports sp ON sp.slug = sport_slug
ON CONFLICT (venue_id, sport_id) DO NOTHING;
