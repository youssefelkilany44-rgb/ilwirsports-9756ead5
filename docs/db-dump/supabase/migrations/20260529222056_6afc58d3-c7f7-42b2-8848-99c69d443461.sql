
INSERT INTO storage.buckets (id, name, public) VALUES
  ('club-media', 'club-media', true),
  ('manual-payments', 'manual-payments', false),
  ('store-assets', 'store-assets', true),
  ('gallery-media', 'gallery-media', true),
  ('chat-media', 'chat-media', false),
  ('avatars', 'avatars', true),
  ('venue-photos', 'venue-photos', true),
  ('dm-media', 'dm-media', false)
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;

-- Public read policies for public buckets
DO $$
DECLARE
  b text;
  public_buckets text[] := ARRAY['club-media','store-assets','gallery-media','avatars','venue-photos'];
  private_buckets text[] := ARRAY['manual-payments','chat-media','dm-media'];
BEGIN
  FOREACH b IN ARRAY public_buckets LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON storage.objects',
      'public_read_' || replace(b, '-', '_')
    );
    EXECUTE format(
      'CREATE POLICY %I ON storage.objects FOR SELECT USING (bucket_id = %L)',
      'public_read_' || replace(b, '-', '_'), b
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON storage.objects',
      'auth_write_' || replace(b, '-', '_')
    );
    EXECUTE format(
      'CREATE POLICY %I ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = %L AND auth.uid()::text = (storage.foldername(name))[1])',
      'auth_write_' || replace(b, '-', '_'), b
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON storage.objects',
      'auth_update_' || replace(b, '-', '_')
    );
    EXECUTE format(
      'CREATE POLICY %I ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = %L AND auth.uid()::text = (storage.foldername(name))[1])',
      'auth_update_' || replace(b, '-', '_'), b
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON storage.objects',
      'auth_delete_' || replace(b, '-', '_')
    );
    EXECUTE format(
      'CREATE POLICY %I ON storage.objects FOR DELETE TO authenticated USING (bucket_id = %L AND auth.uid()::text = (storage.foldername(name))[1])',
      'auth_delete_' || replace(b, '-', '_'), b
    );
  END LOOP;

  FOREACH b IN ARRAY private_buckets LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON storage.objects',
      'owner_read_' || replace(b, '-', '_')
    );
    EXECUTE format(
      'CREATE POLICY %I ON storage.objects FOR SELECT TO authenticated USING (bucket_id = %L AND auth.uid()::text = (storage.foldername(name))[1])',
      'owner_read_' || replace(b, '-', '_'), b
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON storage.objects',
      'owner_write_' || replace(b, '-', '_')
    );
    EXECUTE format(
      'CREATE POLICY %I ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = %L AND auth.uid()::text = (storage.foldername(name))[1])',
      'owner_write_' || replace(b, '-', '_'), b
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON storage.objects',
      'owner_update_' || replace(b, '-', '_')
    );
    EXECUTE format(
      'CREATE POLICY %I ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = %L AND auth.uid()::text = (storage.foldername(name))[1])',
      'owner_update_' || replace(b, '-', '_'), b
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON storage.objects',
      'owner_delete_' || replace(b, '-', '_')
    );
    EXECUTE format(
      'CREATE POLICY %I ON storage.objects FOR DELETE TO authenticated USING (bucket_id = %L AND auth.uid()::text = (storage.foldername(name))[1])',
      'owner_delete_' || replace(b, '-', '_'), b
    );
  END LOOP;
END $$;
