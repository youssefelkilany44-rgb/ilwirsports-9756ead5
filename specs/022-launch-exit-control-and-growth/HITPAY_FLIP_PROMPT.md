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
  Read docs/hitpay-latest.md first (written by T114, accessed 2026-10-22). Then re-check the official HitPay docs
  for anything newer — if the two disagree, the docs win and you write the delta down:
    - live vs sandbox API hosts (api.hit-pay.com / api.sandbox.hit-pay.com; checkout is a THIRD host,
      securecheckout.hit-pay.com — never build it by substitution);
    - payment-request and webhook payload/signature (HMAC-SHA256 of the RAW body, keyed by the endpoint's salt,
      compared to the `Hitpay-Signature` header);
    - the required webhook events (payment_request.completed is the one that marks an order paid);
    - recurring billing for memberships (POST /v1/recurring-billing — NOT /v1/payment-requests);
    - refunds API;
    - account verification needed for live;
    - any CLI, MCP or agent-skill changes.
  Compare them with src/lib/hitpay-mode.ts and src/routes/api.public.webhooks.hitpay.ts. Any mismatch: STOP, write it
  as a P0 and fix it through PROMPT B/C first.
  Known and already settled as of 2026-10-22 (do not re-litigate):
    - the `webhook` parameter on the create call is DEPRECATED and is not sent (T190). Delivery is configured
      ONLY in the dashboard;
    - the repo resolves MULTIPLE per-endpoint salts, which is ahead of the single-salt model the docs describe.
      Keep it.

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
     NOTE for A: none of card, FPX or DuitNow can be exercised in the sandbox on a Malaysian account (the
     payment-methods table marks all three sandbox = No). They are verified in production, once, by the RM 1
     test in step 5. Do not plan a sandbox card test — it does not exist for this market.
  B. Live webhook endpoint https://ilwirsports.app/api/public/webhooks/hitpay with the events listed in the runbook.
     Copy that endpoint's salt. Delivery is configured HERE and nowhere else — the create call sends no webhook
     URL (deprecated, removed in T190).
     Also: if a WAF or firewall fronts the app, whitelist the HitPay production IPs 3.1.13.32 and 52.77.254.34
     (sandbox is 54.179.156.147). A "webhook status: failed" in the dashboard with nothing in the app log is
     this, not a bug.
  C. Lovable → Project → Secrets: add HITPAY_LIVE_API_KEY, HITPAY_LIVE_SALT and HITPAY_LIVE_WEBHOOK_SALT.
     Keep every HITPAY_SANDBOX_* secret (for rollback). Do NOT overwrite the shared HITPAY_API_KEY / HITPAY_SALT
     with live values. HITPAY_DEBUG off.
  D. Refresh /admin/payments-health → "live credentials present: yes".
  E. Set HITPAY_MODE=live in Secrets → press Publish.
  OPTIONAL, owner's own machine only (never a project dependency): the official HitPay CLI,
  `npm install -g @hit-pay/cli`, gives `hitpay listen --forward-to http://localhost:3000/api/webhooks` (tunnel +
  auto-register an endpoint) and `hitpay trigger payment_request.completed` (a SIGNED payload — this exercises
  the HMAC check, which no unit test can do end to end). It defaults to SANDBOX and needs `--env production` to
  touch real money. Beta, v0.1.0.

STEP 5 — Verify (agent)
  - /version.json is unchanged (same SHA) or the expected one.
  - /admin/payments-health mode = live.
  - Start a checkout: it must land on the LIVE HitPay host with no "sandbox" in the URL. Stop at the payment page.
  - The owner pays RM 1 on a real card/DuitNow for a cheap real product. This is the ONLY card test that exists
    for this account — a Malaysian sandbox cannot run one. Run card first, then FPX, then DuitNow QR as three
    separate RM 1 charges if the owner wants all three rails proven (they cannot be proven any other way).
  - Rate limits: 400 req/min general, 70 req/min on payment creation. If anything polls, it is a webhook
    fallback only.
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
