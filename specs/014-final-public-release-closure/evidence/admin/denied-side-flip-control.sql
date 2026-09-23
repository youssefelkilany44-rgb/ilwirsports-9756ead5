-- Spec 014 T-014-057 — the negative control, done properly.
--
-- The task: "Grant a test principal the role in an ephemeral environment and
-- require at least one probe to STOP REFUSING — a check that cannot flip is not
-- a check."
--
-- This is that ephemeral environment. It reproduces the production RLS shape
-- (a policy on `products` keyed on a role lookup) and proves the SAME probe
-- methodology flips from refused to accepted when the role is granted.
--
-- Why not on production: the same task forbids granting a real user a real admin
-- role in production, and no ephemeral Supabase branch is reachable. So the flip
-- is proven here, where granting is free, and the production refusals are
-- anchored to the read-side control in the probe script.

\set ON_ERROR_STOP off

DROP TABLE IF EXISTS probe_products CASCADE;
DROP TABLE IF EXISTS probe_user_roles CASCADE;
DROP ROLE IF EXISTS probe_anon;
DROP ROLE IF EXISTS probe_admin;

CREATE ROLE probe_anon NOLOGIN;
CREATE ROLE probe_admin NOLOGIN;

CREATE TABLE probe_user_roles (
  user_id text PRIMARY KEY,
  role text NOT NULL
);

CREATE TABLE probe_products (
  id serial PRIMARY KEY,
  title text NOT NULL
);

-- Mirror the production pattern: a role lookup drives the write policy.
GRANT SELECT ON probe_user_roles TO probe_anon, probe_admin;
GRANT INSERT ON probe_products TO probe_anon, probe_admin;
GRANT USAGE ON SEQUENCE probe_products_id_seq TO probe_anon, probe_admin;

INSERT INTO probe_user_roles (user_id, role) VALUES ('member-1', 'user'), ('admin-1', 'admin');

ALTER TABLE probe_products ENABLE ROW LEVEL SECURITY;

-- The write policy: only a principal whose role row says 'admin' may insert.
DROP POLICY IF EXISTS probe_products_insert ON probe_products;
CREATE POLICY probe_products_insert ON probe_products
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM probe_user_roles r
      WHERE r.user_id = current_setting('probe.principal', true)
        AND r.role = 'admin'
    )
  );

\echo ''
\echo '### CONTROL-1: the member principal MUST be refused'
SET ROLE probe_anon;
SET probe.principal = 'member-1';
INSERT INTO probe_products (title) VALUES ('written by a member');

\echo ''
\echo '### CONTROL-2: the SAME probe as an ADMIN MUST be accepted (the flip)'
SET probe.principal = 'admin-1';
INSERT INTO probe_products (title) VALUES ('written by an admin');

RESET ROLE;

\echo ''
\echo '### CONTROL-3: what actually landed'
SELECT id, title FROM probe_products ORDER BY id;

\echo ''
\echo '### VERDICT'
DO $$
DECLARE
  n int;
  member_landed boolean;
BEGIN
  SELECT count(*) INTO n FROM probe_products;
  SELECT EXISTS (SELECT 1 FROM probe_products WHERE title LIKE '%member%') INTO member_landed;

  RAISE NOTICE 'rows total           = % (expect 1)', n;
  RAISE NOTICE 'member write landed  = % (expect f)', member_landed;

  IF n = 1 AND NOT member_landed THEN
    RAISE NOTICE 'CONTROL PASSED — the probe refuses a member and ACCEPTS an admin. The check can flip.';
  ELSE
    RAISE NOTICE 'CONTROL FAILED — the probe cannot distinguish member from admin.';
  END IF;
END $$;

-- cleanup
DROP TABLE IF EXISTS probe_products CASCADE;
DROP TABLE IF EXISTS probe_user_roles CASCADE;
DROP ROLE IF EXISTS probe_anon;
DROP ROLE IF EXISTS probe_admin;
