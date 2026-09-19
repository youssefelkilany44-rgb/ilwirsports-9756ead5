-- =============================================================================
-- Issue #5 reconciliation REPORT (read-only). Run in production via the SQL
-- editor or psql. This script SELECTs only — it changes nothing.
--
-- For every (user, tier) with more than one distinct provider subscription it
-- shows: the canonical id on the memberships row, every discovered recurring
-- id with its lifecycle status, billing event counts, the current period_end,
-- the mathematically expected period_end (canonical charges only), and the
-- safe corrective action. Hand the output to the owner before any correction.
-- =============================================================================

-- 1. Affected memberships: >1 distinct recurring subscription per (user, tier).
WITH discovered AS (
  SELECT user_id, tier, recurring_billing_id
  FROM public.membership_provider_subscriptions
  UNION
  SELECT user_id, tier, recurring_billing_id
  FROM public.membership_billing_intents
  WHERE recurring_billing_id IS NOT NULL
),
grouped AS (
  SELECT user_id, tier,
         COUNT(DISTINCT recurring_billing_id) AS distinct_subs,
         array_agg(DISTINCT recurring_billing_id) AS recurring_ids
  FROM discovered
  GROUP BY user_id, tier
  HAVING COUNT(DISTINCT recurring_billing_id) > 1
)
SELECT
  g.user_id,
  g.tier,
  g.distinct_subs,
  g.recurring_ids,
  m.status AS membership_status,
  m.period_end AS current_period_end,
  m.recurring_billing_id AS canonical_on_row,
  m.cancel_at_period_end
FROM grouped g
JOIN public.memberships m
  ON m.user_id = g.user_id AND m.tier = g.tier
ORDER BY g.distinct_subs DESC, m.period_end DESC NULLS LAST;

-- 2. Per-subscription lifecycle + billing event counts for the affected rows.
WITH affected AS (
  SELECT user_id, tier
  FROM public.membership_provider_subscriptions
  GROUP BY user_id, tier
  HAVING COUNT(DISTINCT recurring_billing_id) > 1
)
SELECT
  s.user_id,
  s.tier,
  s.recurring_billing_id,
  s.status AS ledger_status,
  s.created_at AS first_seen,
  s.superseded_at,
  s.superseded_by,
  (SELECT COUNT(*) FROM public.membership_billing_events e
    WHERE e.user_id = s.user_id AND e.tier = s.tier
      AND e.provider_ref = s.recurring_billing_id) AS billing_events,
  (SELECT COUNT(*) FROM public.membership_billing_events e
    WHERE e.user_id = s.user_id AND e.tier = s.tier
      AND e.provider_ref = s.recurring_billing_id
      AND e.event_type IN ('charged','completed','succeeded','active')) AS active_events
FROM public.membership_provider_subscriptions s
JOIN affected a USING (user_id, tier)
ORDER BY s.user_id, s.tier, s.created_at;

-- 3. Expected period_end per affected membership (canonical charges only).
--    Math: start from the LATER of (first canonical active event time,
--    membership period_start), add one cycle per canonical active event.
WITH affected AS (
  SELECT user_id, tier
  FROM public.membership_provider_subscriptions
  GROUP BY user_id, tier
  HAVING COUNT(DISTINCT recurring_billing_id) > 1
),
canon AS (
  SELECT m.user_id, m.tier, m.period_start, m.recurring_billing_id AS canonical
  FROM public.memberships m
  JOIN affected a USING (user_id, tier)
)
SELECT
  c.user_id,
  c.tier,
  c.canonical AS canonical_recurring_id,
  (SELECT COUNT(*) FROM public.membership_billing_events e
    WHERE e.user_id = c.user_id AND e.tier = c.tier
      AND e.provider_ref = c.canonical
      AND e.event_type IN ('charged','completed','succeeded','active')) AS canonical_active_events,
  (SELECT COUNT(*) FROM public.membership_billing_events e
    WHERE e.user_id = c.user_id AND e.tier = c.tier
      AND e.provider_ref IS DISTINCT FROM c.canonical
      AND e.event_type IN ('charged','completed','succeeded','active')) AS superseded_active_events,
  (SELECT m.period_end FROM public.memberships m
    WHERE m.user_id = c.user_id AND m.tier = c.tier) AS current_period_end
FROM canon c
ORDER BY c.user_id, c.tier;

-- 4. Safe corrective actions (REVIEWED path only — execute manually, one user
--    at a time, after the owner confirms the canonical id per row):
--    a. On the HitPay dashboard: cancel every NON-canonical recurring
--       subscription (the needs_review / superseded ids from query 2). Never
--       cancel the canonical id while the membership is paid up.
--    b. Mark them in the ledger:
--         UPDATE public.membership_provider_subscriptions
--         SET status='cancelled',
--             notes='retired by owner review <date>, issue #5'
--         WHERE recurring_billing_id = '<NON_CANONICAL_ID>';
--    c. Correct an inflated period_end ONLY via a reviewed delta:
--         -- example: strip exactly the superseded extensions, never below now()
--         UPDATE public.memberships SET period_end = '<EXPECTED_ISO>'
--         WHERE user_id='<UID>' AND tier='<TIER>';
--    d. If the user was charged for months they should not have been, refund
--       the superseded charges through the normal refund rail (provider-confirmed),
--       never by editing money rows.
