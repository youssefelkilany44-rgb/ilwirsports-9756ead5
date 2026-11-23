-- Disposable PostgreSQL fixture. Run ONLY on spec037import_agent3_local_qa.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
 SELECT 'service_role'::text
$$;
CREATE TABLE public.products (
  id uuid PRIMARY KEY,
  title text NOT NULL DEFAULT 'QA only',
  slug text NOT NULL DEFAULT 'qa-only',
  is_active boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
