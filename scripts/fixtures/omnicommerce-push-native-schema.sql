-- Disposable fixture only. Relevant legacy notification/topic/history columns and grants
-- follow 20260530101525 and 20260530215354; no production data or provider.
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE profiles(id uuid PRIMARY KEY,display_name text,username text);
CREATE TABLE profiles_private(id uuid PRIMARY KEY,preferred_country text,preferred_city text,
 notif_minimal_mode boolean DEFAULT false,notif_sessions boolean DEFAULT true,notif_clubs boolean DEFAULT true,
 notif_messages boolean DEFAULT true,notif_mentions boolean DEFAULT true,notif_nearby boolean DEFAULT true,
 notif_drops boolean DEFAULT true,notif_achievements boolean DEFAULT true,notif_promos boolean DEFAULT true,
 notif_orders boolean DEFAULT true,notif_deen boolean DEFAULT true,notif_host_updates boolean DEFAULT true,
 notif_referrals boolean DEFAULT true,notif_quiet_start time,notif_quiet_end time,reminder_timezone text DEFAULT 'Asia/Kuala_Lumpur');
CREATE TABLE user_roles(user_id uuid,role text);
CREATE TABLE user_sports(user_id uuid,sport_id uuid);
CREATE TABLE memberships(user_id uuid,tier text,status text,period_end timestamptz);
CREATE TABLE orders(user_id uuid,status text,payment_mode text);
CREATE TABLE club_members(user_id uuid,club_id uuid);
CREATE TABLE tournament_teams(captain_id uuid,tournament_id uuid);
CREATE TABLE session_participants(user_id uuid,session_id uuid,status text);
CREATE TABLE push_campaigns(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),title text NOT NULL,body text NOT NULL,url text,icon_url text,image_url text,audience jsonb NOT NULL,
 category text,deep_link_target jsonb,is_test boolean NOT NULL DEFAULT false,scheduled_at timestamptz,sent_at timestamptz,cancelled_at timestamptz,
 sent_count integer NOT NULL DEFAULT 0,delivered_count integer NOT NULL DEFAULT 0,opened_count integer NOT NULL DEFAULT 0,clicked_count integer NOT NULL DEFAULT 0,
 failed_count integer NOT NULL DEFAULT 0,error text,status text NOT NULL DEFAULT 'draft',created_by uuid,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE fcm_tokens(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,token text NOT NULL UNIQUE,platform text NOT NULL DEFAULT 'web',last_seen_at timestamptz DEFAULT now());
CREATE TABLE fcm_topic_subscriptions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,token text NOT NULL,topic text NOT NULL,UNIQUE(token,topic));
CREATE TABLE notification_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,campaign_id uuid,title text NOT NULL,body text NOT NULL,url text,image_url text,icon_url text,
 category text,status text NOT NULL DEFAULT 'delivered',delivered_at timestamptz NOT NULL DEFAULT now(),opened_at timestamptz,clicked_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),dedupe_key text,UNIQUE(user_id,dedupe_key));
CREATE TABLE deep_link_test_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),admin_id uuid NOT NULL,campaign_id uuid,target_type text NOT NULL,target_id text,resolved_route text,event text NOT NULL,platform text,installed boolean,error text,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE promo_delivery_reservations(user_id uuid NOT NULL,event_key text NOT NULL,source text NOT NULL,campaign_id uuid,reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(user_id,event_key));
CREATE TABLE notification_deliveries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,campaign_id uuid,dedup_key text,category text,skipped_reason text,sent_at timestamptz);
GRANT USAGE ON SCHEMA public,auth TO authenticated,anon,service_role;
GRANT SELECT,UPDATE ON notification_history TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON push_campaigns,fcm_tokens,fcm_topic_subscriptions TO authenticated;
ALTER TABLE notification_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_history ON notification_history FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
-- This fixture tests the dispatch boundary. Approval itself has a separate
-- native suite: this narrow fixture authority cannot approve unspecified users.
CREATE TABLE fixture_approved_users(campaign_id uuid,user_id uuid,PRIMARY KEY(campaign_id,user_id));
CREATE FUNCTION public.omni_push_campaign_approved_users(p_campaign_id uuid) RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.fixture_approved_users WHERE campaign_id=p_campaign_id) THEN RAISE EXCEPTION 'approval_missing'; END IF;
 RETURN QUERY SELECT user_id FROM public.fixture_approved_users WHERE campaign_id=p_campaign_id;
END $$;
CREATE TABLE support_delivery_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),message_id uuid,user_id uuid,notification_id uuid,history_id uuid,
 channel text,status text DEFAULT 'queued',attempts integer DEFAULT 0,next_attempt_at timestamptz DEFAULT now(),lease_id uuid,lease_until timestamptz,
 accepted_token_ids uuid[] DEFAULT '{}',last_error text,created_at timestamptz DEFAULT now());
