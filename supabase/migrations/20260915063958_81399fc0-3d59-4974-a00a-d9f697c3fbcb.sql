REVOKE SELECT ON public.sessions FROM anon;
REVOKE SELECT ON public.sessions FROM authenticated;

DO $$
DECLARE cols text;
BEGIN
  SELECT string_agg(format('%I', column_name), ', ' ORDER BY ordinal_position)
    INTO cols
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'sessions'
     AND column_name <> 'qr_token';
  EXECUTE format('GRANT SELECT (%s) ON public.sessions TO anon, authenticated', cols);
END $$;