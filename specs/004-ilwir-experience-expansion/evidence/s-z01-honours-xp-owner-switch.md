# S-Z01 / S-Z02 — Honours XP-total owner switch

Status: **OWNER DECISION REQUIRED — no migration has been created or applied.**

## Decision

`public.get_my_total_xp()` currently excludes `xp_events.reason = 'flex_honours'`.
That is a product rule, not a harmless read optimisation: one observed account would
move from 5,168 XP to 26 XP when the predicate is enabled.

Choose exactly one policy:

| Owner choice | `get_my_total_xp()` predicate | Result |
| --- | --- | --- |
| **Include Honours in XP** | omit the `reason` predicate | The total remains the sum of every XP event, including historical `flex_honours`. |
| **Separate Honours from XP** | `AND x.reason::text IS DISTINCT FROM 'flex_honours'` | The total excludes Honours only after the reconciliation and player-notification gate below. |

The implementation switch is deliberately one line in one future A4 migration:

```sql
-- 2026090504HHMM_owner_selected_honours_xp_total_policy.sql
CREATE OR REPLACE FUNCTION public.get_my_total_xp()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(x.amount), 0)::bigint
  FROM public.xp_events AS x
  WHERE x.user_id = (SELECT auth.uid())
  /* OWNER SELECTS ONE:
     -- Include Honours: no additional predicate.
     AND x.reason::text IS DISTINCT FROM 'flex_honours' -- Separate Honours.
  */;
$$;
REVOKE ALL ON FUNCTION public.get_my_total_xp() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_total_xp() TO authenticated;
```

The timestamp is intentionally a placeholder: an actual A4 migration must use the
`...04xxxx` lane suffix and must be created only after the owner selects a policy.

## S-Z02 — a total drop must never be silent

If the owner selects **Separate Honours from XP**, release must include all of these
before the read function changes:

1. Reconcile every affected player’s old and new totals in a dry-run report. Do not
   write live data during the report.
2. Create one durable `create_notification(...)` record per affected player after the
   migration transaction commits. Its body must name both totals and explain that
   competitive Honours are now tracked separately; it must link to the Honours surface.
3. Make the notification idempotent with a stable migration/policy key, so retries do
   not create duplicate notices.
4. Block release if a player’s total decreases and no matching notification record is
   created. A failed notification is a failed cutover, not a best-effort side effect.
5. Preserve the exact reconciliation output and notification counts as deployment
   evidence. A local unit test alone is not player-impact proof.

Suggested notification call shape, for the future selected-policy migration or its
post-commit worker:

```sql
SELECT public.create_notification(
  :user_id,
  'xp_total_reclassified',
  'Your XP total was updated',
  'Your XP total changed from ' || :previous_total || ' to ' || :new_total ||
    '. Competitive Honours are now shown separately.',
  '/honours'
);
```

The notification route and deduplication storage are intentionally not invented here;
both must be verified against the selected implementation before any live change.
