# Phase C apply runbook — Spec 018 + Spec 019 (2026-10-11)

Branch `fix/017-launch-blockers`. Lovable project `30f83fcd-12f5-4c50-9ee3-df47d5332543`.
HitPay stays **sandbox**. No secret appears in this file.

## Why this runbook exists

The coordinator measured live state read-only on 2026-10-11, then the session's auto-mode
classifier blocked further database calls for the rest of that conversation. The migrations
were therefore **not** dry-run or applied by the agent. Run the steps below from the Lovable
SQL editor, a fresh agent session, or a session outside auto mode.

## 0. Live state measured 2026-10-11 (read-only)

| Migration | Live state | Applied? |
|---|---|---|
| `20261008230000_d256_league_grants` | `service_role` EXECUTE on `list_public_league_teams` = **false** | no |
| `20261009200000_s019_articles_product_id` | `articles.product_id` absent | no |
| `20261009200100_s019_power_up_free_claim` | `claim_free_product` has no `POWER_UP_REQUIRES_ACCOUNT` | no |
| `20261009200200_s019_scheduled_publish_atomic` | SQL fn still updates products; no `publish-due-products` cron | no |
| `20261009200300_s019_cart_abandon_cron` | 1 hand-made cart-abandon job, not named `ilwir-cart-abandonment` | no |
| `20261009200400_s019_payment_mode_memberships` | `payment_mode` absent on intents and memberships | no |

## 1. ORDER — this is the part that breaks things if wrong

| Step | What | Why this position |
|---|---|---|
| A | Apply `d256`, `…200000`, `…200100`, `…200300`, `…200400` | All additive or same-signature `CREATE OR REPLACE`; the currently live code is unaffected |
| B | **Publish** | |
| C | Apply `…200200` immediately after Publish | It schedules a cron that POSTs to `/api/public/hooks/publish-due-products`, which only exists after B |

**`…200400` MUST be applied before Publish.** The new webhook reads intents with `select("*")`
and new membership checkout INSERTs `payment_mode`. Published without the column:
every membership webhook delivery reads mode `unknown` and is **held**, and every new
membership checkout fails Postgres `42703`. T904 only documented the opposite constraint for
`…200200`; this one was found in Phase C review.

## 2. Pre-flight (read-only)

```sql
-- No platform dump session holding locks (law item 4). Expect 0; if not, wait 3-4 min.
SELECT count(*) FROM pg_stat_activity WHERE state = 'idle in transaction';

-- Articles backfill: how many pairs, and how many would be skipped as ambiguous.
WITH m AS (
  SELECT a.id AS article_id, p.id AS product_id
    FROM public.articles a JOIN public.products p
      ON a.sport_slug = 'store' AND a.product_id IS NULL
     AND a.body_md ~ ('/product/' || regexp_replace(p.slug, '([^A-Za-z0-9])', '\\\1', 'g') || '([^A-Za-z0-9_-]|$)')
)
SELECT count(*) AS pairs,
       count(*) FILTER (WHERE article_id IN (SELECT article_id FROM m GROUP BY 1 HAVING count(*) > 1)) AS ambiguous_article_side,
       count(*) FILTER (WHERE product_id IN (SELECT product_id FROM m GROUP BY 1 HAVING count(*) > 1)) AS ambiguous_product_side
  FROM m;
```

## 3. Dry-run each step-A file (rolled back)

Paste the whole file between these lines. Any error = stop and report it, do not apply.

```sql
BEGIN;
SET LOCAL lock_timeout = '8s';
-- <paste migration file body here>
ROLLBACK;
```

## 4. Apply step A, one file at a time, in this order

`d256` → `…200000` → `…200100` → `…200300` → `…200400`. Each file already sets
`lock_timeout = '8s'`. Re-check `idle in transaction` = 0 between files.

## 5. Publish, then apply `…200200`

## 6. Verify (expect every column = the value shown)

```sql
SELECT
  has_function_privilege('service_role','public.list_public_league_teams(uuid, uuid[])','EXECUTE') AS d256_true,
  (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='articles' AND column_name='product_id') AS m000_1,
  (SELECT count(*) FROM pg_proc WHERE proname='claim_free_product' AND prosrc LIKE '%POWER_UP_REQUIRES_ACCOUNT%') AS m100_1,
  (SELECT count(*) FROM cron.job WHERE command LIKE '%publish-due-products%') AS m200_1,
  (SELECT count(*) FROM pg_proc WHERE proname='process_scheduled_store_publishes' AND prosrc ~* 'update\s+public\.products') AS m200_0,
  (SELECT count(*) FROM cron.job WHERE command LIKE '%hooks/cart-abandonment%') AS m300_1,
  (SELECT count(*) FROM cron.job WHERE jobname='ilwir-cart-abandonment') AS m300_named_1,
  (SELECT count(*) FROM public.membership_billing_intents WHERE payment_mode IS NULL) AS m400_nulls_0,
  (SELECT count(*) FROM public.memberships WHERE payment_mode IS NULL) AS m400_mem_nulls_0;
```

Then the law's post-publish checks: `curl https://ilwirsports.app/version.json` names the pushed
SHA, plus 10 probes each of `/`, `/store`, `/sessions`, `/about` (200, under 5 s).

## Phase C review change to `…200000` (never applied, so editing it is allowed)

The first draft backfilled with `body_md LIKE '%/product/' || slug || '%'`:
- a **prefix** match, so `/product/signal-jersey-pro` also matched product `signal-jersey`;
- the unique index on `product_id` is created **before** the UPDATE, so any product claimed by
  two articles raised `23505` and aborted the whole migration.

Now the slug must end at a non-slug character, and only pairs unambiguous in both directions are
written. Ambiguous ones stay NULL.
