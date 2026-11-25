-- Disposable adjunct to the real root FCM fixture. No users/products/providers.
CREATE TYPE public.app_role AS ENUM ('admin','super_admin');
CREATE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role::text)
$$;
CREATE TABLE public.products (
 id uuid PRIMARY KEY,title text,slug text,price_cents bigint,currency text,status text,
 is_active boolean,catalog_visible boolean,archived_at timestamptz,draft_of uuid
);
CREATE TABLE public.store_audit_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor uuid NOT NULL,action text NOT NULL,
 entity text NOT NULL,entity_id uuid,after jsonb,created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.mcp_confirm_token_uses(nonce text PRIMARY KEY,actor_id uuid NOT NULL,tool text NOT NULL,used_at timestamptz NOT NULL DEFAULT clock_timestamp());
DROP FUNCTION public.omni_push_campaign_approved_users(uuid);
DROP TABLE public.fixture_approved_users;
CREATE FUNCTION public.test_assert(ok boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'assertion failed: %',label; END IF; END;
$$;
CREATE FUNCTION public.test_error(command text,expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 BEGIN EXECUTE command;
 EXCEPTION WHEN OTHERS THEN IF position(expected in SQLERRM) > 0 THEN RETURN; END IF; RAISE; END;
 RAISE EXCEPTION 'Expected error %, command succeeded',expected;
END;
$$;
INSERT INTO public.profiles(id,display_name,username) VALUES
 ('00000000-0000-4000-8000-000000000001','Fixture Admin','fixture-admin'),
 ('00000000-0000-4000-8000-000000000002','Fixture Recipient','fixture-recipient');
INSERT INTO public.user_roles(user_id,role) VALUES ('00000000-0000-4000-8000-000000000001','admin');
INSERT INTO public.profiles_private(id) SELECT id FROM public.profiles;
INSERT INTO public.fcm_tokens(user_id,token) VALUES
 ('00000000-0000-4000-8000-000000000002','fixture-device-one'),
 ('00000000-0000-4000-8000-000000000002','fixture-device-two');
INSERT INTO public.products VALUES
 ('00000000-0000-4000-8000-000000000010','Training Tee','training-tee',8500,'MYR','published',true,true,NULL,NULL);
