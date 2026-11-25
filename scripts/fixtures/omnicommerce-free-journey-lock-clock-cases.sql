-- Real independent sessions wait on held locks while only the existing
-- disposable journey clock advances. Production clock functions are unchanged.
CREATE FUNCTION test_clock_wait_seed(case_name text,channel_name text,boundary_name text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s jsonb; lease jsonb; c uuid; cid uuid; reserved timestamptz; quiet_boundary timestamptz;
BEGIN
 UPDATE test_clock SET now_at=date_trunc('day',clock_timestamp())+
  CASE WHEN boundary_name='quiet' THEN interval '13 hours 59 minutes 59 seconds' ELSE interval '2 hours' END;
 IF boundary_name='quiet' AND case_name LIKE '%-history' THEN
  UPDATE test_clock SET now_at=clock_timestamp();
 END IF;
 s:=test_seed(channel_name,CASE WHEN boundary_name='horizon' THEN 20 ELSE 0 END);
 IF boundary_name='quiet' AND case_name LIKE '%-history' THEN
  -- The history case crosses a real custom quiet boundary too, so root's
  -- promotional clock and the disposable journey clock both refuse at start.
  quiet_boundary:=clock_timestamp()+interval '3 seconds';
  UPDATE profiles_private SET notif_quiet_start=(quiet_boundary AT TIME ZONE 'UTC')::time,
   notif_quiet_end=((quiet_boundary+interval '1 minute') AT TIME ZONE 'UTC')::time,reminder_timezone='UTC' WHERE id=(s->>'user')::uuid;
  UPDATE test_clock SET now_at=quiet_boundary-interval '1 second';
  s:=s||jsonb_build_object('quiet_boundary',quiet_boundary);
 END IF;
 IF boundary_name='horizon' THEN
  UPDATE test_clock SET now_at=(SELECT ends_at-interval '1 second' FROM omni_free_journeys WHERE id=(s->>'journey')::uuid);
 END IF;
 c:=test_contact(s,CASE WHEN boundary_name='horizon' THEN 3 ELSE 1 END);
 lease:=omni_claim_free_journey_contact(c);
 PERFORM test_assert(lease->>'state'=CASE WHEN channel_name='push' THEN 'push_ready' ELSE 'ready' END,'clock-wait stage claimed: '||case_name);
 IF channel_name='push' THEN
  cid:=(lease->>'campaign_id')::uuid;
  PERFORM test_approve_push(cid);
  PERFORM omni_finish_free_journey_push_approval(c,cid,(lease->>'lease_token')::uuid);
  PERFORM test_prepare_push(cid,(s->>'user')::uuid);
  SELECT reserved_at INTO STRICT reserved FROM promo_delivery_reservations WHERE campaign_id=cid AND user_id=(s->>'user')::uuid;
  s:=s||jsonb_build_object('cap_reserved_at',reserved);
  IF boundary_name='attempt_lease' THEN
   UPDATE push_delivery_attempts SET lease_until=clock_timestamp()+interval '2 seconds' WHERE campaign_id=cid;
  END IF;
 END IF;
 INSERT INTO test_saved VALUES(case_name,s,lease);
END $$;

CREATE FUNCTION test_clock_wait_start(case_name text,channel_name text,boundary_name text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE saved test_saved; d push_delivery_attempts;
BEGIN
 SELECT * INTO STRICT saved FROM test_saved WHERE name=case_name;
 IF channel_name='email' THEN
  RETURN omni_begin_free_journey_email((saved.lease->>'campaign_id')::uuid,(saved.lease->>'lease_token')::uuid,
   (saved.seed->>'user')::uuid,'fixture-'||(saved.seed->>'user')||'@example.test',true);
 END IF;
 SELECT * INTO STRICT d FROM push_delivery_attempts WHERE campaign_id=(saved.lease->>'campaign_id')::uuid;
 IF boundary_name='attempt_lease' THEN
  -- The exception subtransaction must roll back the linked stage and retiming.
  PERFORM test_error(format('SELECT start_push_delivery(%L,%L)',d.id,d.claim_token),'push_claim_expired_before_provider');
  RETURN false;
 END IF;
 RETURN start_push_delivery(d.id,d.claim_token);
END $$;

CREATE FUNCTION test_clock_wait_assert(case_name text,channel_name text,boundary_name text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE saved test_saved; c omni_free_journey_contacts; stamp timestamptz; expected_reason text;
BEGIN
 SELECT * INTO STRICT saved FROM test_saved WHERE name=case_name;
 SELECT * INTO STRICT c FROM omni_free_journey_contacts WHERE journey_id=(saved.seed->>'journey')::uuid
  AND stage=CASE WHEN boundary_name='horizon' THEN 3 ELSE 1 END;
 SELECT now_at INTO stamp FROM test_clock;
 IF boundary_name='fresh_stamp' THEN
  PERFORM test_assert(c.provider_started_at=stamp,'recorded start uses post-wait time: '||case_name);
  IF channel_name='email' THEN
   PERFORM test_assert((SELECT reserved_at=stamp FROM promo_delivery_reservations WHERE event_key='free_journey:'||c.id::text),'email cap stamp uses post-wait time');
   PERFORM test_assert((SELECT created_at=stamp FROM marketing_email_deliveries WHERE campaign_id=c.id),'email intent stamp uses post-wait time');
  ELSIF case_name LIKE '%-history' THEN
   PERFORM test_assert((SELECT provider_started_count=1 FROM push_campaigns WHERE id=c.push_campaign_id),'valid history wait starts exactly one linked provider attempt');
   PERFORM test_assert((SELECT initial_reserved_at=(saved.seed->>'cap_reserved_at')::timestamptz
    FROM promo_delivery_reservations WHERE campaign_id=c.push_campaign_id AND user_id=(saved.seed->>'user')::uuid),'valid history wait retimes the existing cap once');
   PERFORM test_assert((SELECT push_state='provider_started' AND push_received_at IS NULL AND opened_at IS NOT NULL
    FROM notification_history WHERE campaign_id=c.push_campaign_id AND user_id=(saved.seed->>'user')::uuid),'valid linked start preserves the authenticated inbox action without claiming delivery');
  END IF;
  RETURN;
 END IF;
 PERFORM test_assert(c.provider_started_at IS NULL,'no stage start after boundary: '||case_name);
 IF channel_name='email' THEN
  PERFORM test_assert(NOT EXISTS(SELECT 1 FROM promo_delivery_reservations WHERE user_id=(saved.seed->>'user')::uuid),'no email reservation after boundary: '||case_name);
  PERFORM test_assert(NOT EXISTS(SELECT 1 FROM marketing_email_deliveries WHERE campaign_id=c.id),'no email intent after boundary: '||case_name);
 ELSE
  PERFORM test_assert((SELECT provider_started_count=0 FROM push_campaigns WHERE id=c.push_campaign_id),'no root provider counter after boundary: '||case_name);
  PERFORM test_assert(NOT EXISTS(SELECT 1 FROM push_delivery_attempts WHERE campaign_id=c.push_campaign_id AND provider_started_at IS NOT NULL),'no root attempt start after boundary: '||case_name);
  IF case_name LIKE '%-history' THEN
   PERFORM test_assert((SELECT reserved_at=(saved.seed->>'cap_reserved_at')::timestamptz AND initial_reserved_at IS NULL
    FROM promo_delivery_reservations WHERE campaign_id=c.push_campaign_id AND user_id=(saved.seed->>'user')::uuid),'history denial or atomic lease rollback leaves the original cap untouched');
   PERFORM test_assert((SELECT push_state='claimed' AND push_received_at IS NULL AND opened_at IS NOT NULL
    FROM notification_history WHERE campaign_id=c.push_campaign_id AND user_id=(saved.seed->>'user')::uuid),'authenticated inbox read survives without provider or device receipt');
  END IF;
 END IF;
 IF boundary_name='attempt_lease' THEN
  PERFORM test_assert(c.state='awaiting_push','expired root lease rolls back linked stage start');
  PERFORM test_assert((SELECT bool_and(state='claimed') FROM push_delivery_attempts WHERE campaign_id=c.push_campaign_id),'expired root lease does not manufacture skipped or provider outcome');
 END IF;
END $$;
