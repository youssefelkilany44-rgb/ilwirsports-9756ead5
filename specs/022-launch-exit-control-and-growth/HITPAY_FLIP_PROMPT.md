# HITPAY LIVE FLIP — one-time occasion prompt

**When:** only when the latest Phase D report shows EXIT met: overall 100% of non-owner checks, 0 open P0/P1, error
gate 0, UX ≥ 80.

**Who:** the owner does every secret, dashboard and mode step. The agent prepares, checks and verifies.

**Model:** Opus, or Haiku 5.5 max with Opus review.

Paste everything below into a fresh session:

```
HITPAY LIVE FLIP for ILWIR SPORTS (https://ilwirsports.app).
Repo D:/app/ilwirsports2/_codex_work/phase-c-0929. Lovable project 30f83fcd-12f5-4c50-9ee3-df47d5332543.
Read:
  - AGENTS.md;
  - .specify/memory/constitution.md (Principle VI: swapping HitPay live keys is owner-gated);
  - specs/016-launch-money-and-growth/HITPAY_LIVE_FLIP_RUNBOOK.md;
  - docs/hitpay-live-checklist.md;
  - docs/hitpay-latest.md;
  - src/lib/hitpay-mode.ts.
Load the skills: hitpay, engineering-payments-billing-engineer, security-review.

STEP 1 — Proof Phase D is done
  Open the newest specs/022-*/evidence/phase-d-v5 report. Quote its overall %, open P0/P1 count, error-gate result
  and UX score. If EXIT is not met: STOP and print "NOT READY — run PROMPT D for: <failed lanes>".

STEP 2 — Latest HitPay facts (official sources only, cite URLs and dates)
  Re-check the official HitPay docs:
    - live vs sandbox API hosts;
    - payment-request and webhook payload/signature (HMAC) rules;
    - the required webhook events;
    - recurring billing for memberships;
    - refunds API;
    - account verification needed for live;
    - any CLI, MCP or agent-skill changes.
  Compare them with src/lib/hitpay-mode.ts and src/routes/api.public.webhooks.hitpay.ts. Any mismatch: STOP, write it
  as a P0 and fix it through PROMPT B/C first.

STEP 3 — Preflight (agent, read-only)
  - Runbook gates G1–G6:
    - published SHA = main;
    - no stuck paid-delivery jobs (SELECT);
    - the cron secret has been rotated (the owner confirms);
    - QA admin roles removed from test accounts (SELECT user_roles for the registry emails);
    - one sandbox refund done end to end;
    - one sandbox purchase each of physical, digital and membership.
  - The refund rule is live: paid/fulfilled/partially_refunded only, cumulative ≤ paid (try an over-refund in
    sandbox → refused).
  - The owner confirms a DB backup / point-in-time-restore window exists (Lovable/Supabase dashboard; screenshot or
    "yes").
  - Email deliverability: dual-domain-health shows SPF/DKIM/DMARC passing; one sandbox receipt landed in the Gmail
    inbox (not spam).
  - /admin/payments-health: mode = sandbox, sandbox credentials ready, live credentials present = no (or yes if the
    owner already pasted them). Names only; NEVER print a value.
  Print a GO/NO-GO preflight table.

Research checkpoint (T114, 2026-10-22): read `docs/hitpay-latest.md`. The hosted HitPay MCP is production-only;
do not use it for sandbox QA. Its optional CLI uses `production`, while this app uses `HITPAY_MODE=live`.
Dashboard event signatures cover the raw JSON with the endpoint salt; keep the separate legacy callback path.
Re-check the official sources before the occasion. Documentation is not provider proof.

STEP 4 — Owner steps (print them as a checklist; wait for "done" after each block)
  A. HitPay LIVE dashboard:
     - business verified;
     - Card + FPX + DuitNow QR enabled;
     - currency MYR;
     - Recurring Billing ON.
  B. Live webhook endpoint https://ilwirsports.app/api/public/webhooks/hitpay with the events listed in the runbook.
     Copy that endpoint's salt.
  C. Lovable → Project → Secrets: add HITPAY_LIVE_API_KEY, HITPAY_LIVE_SALT and HITPAY_LIVE_WEBHOOK_SALT.
     Keep every HITPAY_SANDBOX_* secret (for rollback). Do NOT overwrite the shared HITPAY_API_KEY / HITPAY_SALT
     with live values. HITPAY_DEBUG off.
  D. Refresh /admin/payments-health → "live credentials present: yes".
  E. Set HITPAY_MODE=live in Secrets → press Publish.

STEP 5 — Verify (agent)
  - /version.json is unchanged (same SHA) or the expected one.
  - /admin/payments-health mode = live.
  - Start a checkout: it must land on the LIVE HitPay host with no "sandbox" in the URL. Stop at the payment page.
  - The owner pays RM 1 on a real card/DuitNow for a cheap real product.
  - Agent checks:
    - order paid ONLY after a verified webhook (hitpay_webhook_events row, valid HMAC);
    - one stock decrement;
    - one receipt email (Gmail);
    - the order is visible in /admin/orders with payment_mode = live.
  - The owner refunds it from admin. Agent checks: refund row, status partially_refunded/refunded, cumulative ≤ paid,
    a refund email if sent.
  - Membership: the owner buys the cheapest plan on live (or skips with a note). Agent checks: entitlement active,
    recurring id stored, membership-receipt email.
  - Old sandbox orders still show payment_mode = sandbox (no mode_unknown fallback to live).
  - Error gate: admin_errors shows 0 new groups since the preflight.

STEP 6 — Rollback (if anything in step 5 fails)
  The owner sets HITPAY_MODE=sandbox → Publish. Keep HITPAY_LIVE_SALT so in-flight live webhooks still verify.
  Report what failed as a P0.

REPORT (always):
  - PREFLIGHT table, OWNER STEPS (done/not), VERIFY results with evidence (order id, webhook row id, email subject;
    never keys);
  - LIVE: YES/NO;
  - ROLLBACK: needed/not;
  - NEXT:
    1) start the article engine schedule;
    2) apply for AdSense when 15–20 articles are live;
    3) the weekly health prompt (PROMPTS.md).
```
