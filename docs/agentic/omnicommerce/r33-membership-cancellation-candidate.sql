-- REVIEW ONLY: not a migration. Native locking, late-webhook and effective grants review required.
begin;
create or replace function public.membership_cancel_snapshot_v1(p_user_id uuid,p_tier public.membership_tier)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $
declare m public.memberships%rowtype;
begin
 select * into m from public.memberships where user_id=p_user_id and tier=p_tier;
 if not found or m.provider::text<>'hitpay' or m.recurring_billing_id is null or m.payment_mode is null
 or m.payment_mode not in ('sandbox','live') or m.status::text not in ('active','cancelled','past_due') then return null; end if;
 if not exists(select 1 from public.membership_provider_subscriptions s
 join public.membership_billing_intents i on i.id=s.intent_id
 where s.user_id=m.user_id and s.tier=m.tier and s.recurring_billing_id=m.recurring_billing_id
 and s.status::text in ('active','cancelled') and i.user_id=m.user_id and i.tier=m.tier
 and i.recurring_billing_id=m.recurring_billing_id and i.payment_mode=m.payment_mode and i.provider::text='hitpay') then return null; end if;
 return jsonb_build_object('id',m.id,'user_id',m.user_id,'tier',m.tier,'provider',m.provider,
 'recurring_billing_id',m.recurring_billing_id,'payment_mode',m.payment_mode,'updated_at',m.updated_at);
end $;
create or replace function public.membership_finalize_cancel_v1(p_user_id uuid,p_membership_id uuid,p_tier public.membership_tier,
 p_recurring_id text,p_mode text,p_updated_at timestamptz)
returns boolean language plpgsql security definer set search_path=pg_catalog as $
declare m public.memberships%rowtype;
begin
 -- Must reconcile with installed checkout/event/retirement lock order before applying.
 perform pg_advisory_xact_lock(hashtext(p_user_id::text));
 select * into m from public.memberships where id=p_membership_id and user_id=p_user_id and tier=p_tier for update;
 if not found or m.provider::text<>'hitpay' or m.recurring_billing_id is distinct from p_recurring_id
 or m.payment_mode is distinct from p_mode or m.updated_at is distinct from p_updated_at
 or p_mode is null or p_mode not in ('sandbox','live') or m.status::text not in ('active','cancelled','past_due') then return false; end if;
 if public.membership_cancel_snapshot_v1(p_user_id,p_tier) is null then return false; end if;
 update public.membership_provider_subscriptions set status='cancelled' where user_id=p_user_id and tier=p_tier
 and recurring_billing_id=p_recurring_id and status::text in ('active','cancelled');
 if not found then return false; end if;
 update public.memberships set cancel_at_period_end=true,
 status=case when status::text='active' then 'cancelled'::public.membership_status else status end,
 updated_at=clock_timestamp() where id=p_membership_id;
 return true;
end $;
revoke all on function public.membership_cancel_snapshot_v1(uuid,public.membership_tier) from public,anon,authenticated;
revoke all on function public.membership_finalize_cancel_v1(uuid,uuid,public.membership_tier,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.membership_cancel_snapshot_v1(uuid,public.membership_tier) to service_role;
grant execute on function public.membership_finalize_cancel_v1(uuid,uuid,public.membership_tier,text,text,timestamptz) to service_role;
-- Same cutover must close old direct client bypass; audit alternate grants and callers first.
revoke execute on function public.cancel_membership_autorenew(public.membership_tier) from public,anon,authenticated;
commit;
