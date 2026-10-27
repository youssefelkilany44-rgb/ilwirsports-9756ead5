SET LOCAL lock_timeout = '8s';
GRANT ALL ON TABLE public.session_lineup_settings, public.session_lineup_spots TO service_role;