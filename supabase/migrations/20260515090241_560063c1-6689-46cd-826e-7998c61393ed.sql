
ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS preferred_country text,
  ADD COLUMN IF NOT EXISTS preferred_city text,
  ADD COLUMN IF NOT EXISTS preferred_currency text,
  ADD COLUMN IF NOT EXISTS location_source text;

CREATE TABLE IF NOT EXISTS public.country_sports (
  country text PRIMARY KEY,
  name text NOT NULL,
  top_sports text[] NOT NULL DEFAULT '{}',
  currency text NOT NULL DEFAULT 'USD',
  default_city text,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.country_sports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "country_sports read all"
  ON public.country_sports FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "country_sports admin write"
  ON public.country_sports FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

INSERT INTO public.country_sports (country, name, top_sports, currency, default_city) VALUES
  ('MY','Malaysia',  ARRAY['badminton','futsal','football','basketball'], 'MYR','Kuala Lumpur'),
  ('SG','Singapore', ARRAY['badminton','football','basketball','tennis'], 'SGD','Singapore'),
  ('ID','Indonesia', ARRAY['futsal','badminton','football','basketball'], 'IDR','Jakarta'),
  ('TH','Thailand',  ARRAY['football','badminton','futsal','muaythai'],   'THB','Bangkok'),
  ('PH','Philippines',ARRAY['basketball','football','badminton','volleyball'],'PHP','Manila'),
  ('VN','Vietnam',   ARRAY['football','badminton','futsal'], 'VND','Ho Chi Minh City'),
  ('IN','India',     ARRAY['cricket','football','badminton','basketball'], 'INR','Mumbai'),
  ('PK','Pakistan',  ARRAY['cricket','football','hockey'], 'PKR','Karachi'),
  ('BD','Bangladesh',ARRAY['cricket','football','badminton'],'BDT','Dhaka'),
  ('AE','United Arab Emirates',ARRAY['football','cricket','padel','basketball'],'AED','Dubai'),
  ('SA','Saudi Arabia',ARRAY['football','padel','basketball'],'SAR','Riyadh'),
  ('QA','Qatar',     ARRAY['football','padel','basketball'],'QAR','Doha'),
  ('KW','Kuwait',    ARRAY['football','padel'], 'KWD','Kuwait City'),
  ('OM','Oman',      ARRAY['football','cricket'],'OMR','Muscat'),
  ('BH','Bahrain',   ARRAY['football','padel'],'BHD','Manama'),
  ('EG','Egypt',     ARRAY['football','padel','basketball','squash'],'EGP','Cairo'),
  ('MA','Morocco',   ARRAY['football','padel','basketball'],'MAD','Casablanca'),
  ('TR','Turkey',    ARRAY['football','basketball','volleyball'],'TRY','Istanbul'),
  ('GB','United Kingdom',ARRAY['football','tennis','basketball','cricket'],'GBP','London'),
  ('IE','Ireland',   ARRAY['football','rugby','gaa'],'EUR','Dublin'),
  ('FR','France',    ARRAY['football','tennis','basketball','rugby'],'EUR','Paris'),
  ('DE','Germany',   ARRAY['football','basketball','tennis'],'EUR','Berlin'),
  ('ES','Spain',     ARRAY['football','padel','basketball','tennis'],'EUR','Madrid'),
  ('IT','Italy',     ARRAY['football','padel','basketball','volleyball'],'EUR','Rome'),
  ('NL','Netherlands',ARRAY['football','tennis','field_hockey'],'EUR','Amsterdam'),
  ('PT','Portugal',  ARRAY['football','padel','futsal'],'EUR','Lisbon'),
  ('US','United States',ARRAY['basketball','football','soccer','tennis','baseball'],'USD','New York'),
  ('CA','Canada',    ARRAY['hockey','basketball','soccer'],'CAD','Toronto'),
  ('MX','Mexico',    ARRAY['football','basketball','baseball'],'MXN','Mexico City'),
  ('BR','Brazil',    ARRAY['football','futsal','volleyball','basketball'],'BRL','Sao Paulo'),
  ('AR','Argentina', ARRAY['football','basketball','tennis'],'ARS','Buenos Aires'),
  ('AU','Australia', ARRAY['football','cricket','rugby','basketball'],'AUD','Sydney'),
  ('NZ','New Zealand',ARRAY['rugby','football','cricket'],'NZD','Auckland'),
  ('JP','Japan',     ARRAY['football','baseball','basketball','tennis'],'JPY','Tokyo'),
  ('KR','South Korea',ARRAY['football','baseball','basketball'],'KRW','Seoul'),
  ('CN','China',     ARRAY['basketball','football','badminton','table_tennis'],'CNY','Shanghai'),
  ('HK','Hong Kong', ARRAY['football','basketball','badminton'],'HKD','Hong Kong'),
  ('TW','Taiwan',    ARRAY['baseball','basketball','badminton'],'TWD','Taipei'),
  ('ZA','South Africa',ARRAY['football','rugby','cricket'],'ZAR','Johannesburg'),
  ('NG','Nigeria',   ARRAY['football','basketball'],'NGN','Lagos'),
  ('KE','Kenya',     ARRAY['football','rugby','athletics'],'KES','Nairobi')
ON CONFLICT (country) DO UPDATE SET
  name = EXCLUDED.name,
  top_sports = EXCLUDED.top_sports,
  currency = EXCLUDED.currency,
  default_city = EXCLUDED.default_city,
  updated_at = now();
