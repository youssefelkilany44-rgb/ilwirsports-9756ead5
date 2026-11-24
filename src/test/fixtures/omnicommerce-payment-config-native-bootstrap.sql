-- Local-only Vault and roles fixture, never real credentials.
CREATE SCHEMA vault;
CREATE TABLE vault.secrets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text UNIQUE,description text,secret text);
CREATE VIEW vault.decrypted_secrets AS SELECT id,name,secret AS decrypted_secret FROM vault.secrets;
CREATE FUNCTION vault.create_secret(new_secret text,new_name text DEFAULT NULL,new_description text DEFAULT '') RETURNS uuid LANGUAGE sql AS $$
 INSERT INTO vault.secrets(name,description,secret) VALUES(new_name,new_description,new_secret) RETURNING id $$;
CREATE FUNCTION vault.update_secret(secret_id uuid,new_secret text DEFAULT NULL,new_name text DEFAULT NULL,new_description text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
 UPDATE vault.secrets SET secret=coalesce(new_secret,secret),name=coalesce(new_name,name),description=coalesce(new_description,description) WHERE id=secret_id $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
CREATE TYPE public.app_role AS ENUM ('admin','super_admin','store_manager','user');
CREATE TABLE user_roles(user_id uuid,role app_role);
CREATE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND (role=_role OR (_role='admin' AND role='super_admin'))) $$;
CREATE TABLE admin_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_id uuid NOT NULL,action text NOT NULL,resource_type text NOT NULL,resource_id text,metadata jsonb NOT NULL DEFAULT '{}',created_at timestamptz DEFAULT now());
GRANT USAGE ON SCHEMA public TO service_role,authenticated,anon;
GRANT SELECT ON admin_audit_log TO service_role;

CREATE TABLE public.orders(id uuid PRIMARY KEY,payment_mode text);
CREATE TABLE public.webhook_events(provider text,event_type text,signature_valid boolean,http_status integer,error text,payment_id text,order_id uuid,created_at timestamptz DEFAULT now());
