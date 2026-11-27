# R69 payment observability restoration

Scope: bounded incident mitigation on top of cd63da9c67aca17e62ca7bf08151ff2550418496. Preserve PR209, incident freeze, subsequent banner RLS and preview auth edits. No new payment authorization, no live provider calls, no schema or secret mutations.

Production direct Lovable catalog confirms PG17.6, 551 migration rows, revision/readiness and membership-charge v2 absent. Existing admin RLS reads for payments/orders/webhook events/memberships remain supported (has_role admin includes super_admin). admin_membership_kpis exists. Aggregate payment count verification at capture: 0 recorded payment rows today MYT, 1 pending review, 0 webhook failures today; historical counts are not proof of provider readiness, not revenue.

Restore the pre-existing read-only transaction stream and telemetry even while payment authority is missing. Never show failed counts as 0 or unverified mode as active. Restore visible mode and rail settings with disabled controls during explicit freeze, credential metadata presence only, membership counts from existing authenticated KPI API. Preserve MRR as not reconciled. Inline incident alert remains; duplicate global toast suppressed ONLY for opted-in query while query logger remains active and auth errors still handled. No Competition-only changes. Eight focused suites 60/60 passed, scoped lint zero errors and one existing fast-refresh warning; full candidate validation and independent review required.

Full release remains blocked on the approved forward checkout, membership charge and payment authority chain, schema/history parity in isolated staging and sandbox test access. Do not treat this as restoring activation or successful checkout.

Independent first review NO-GO for retained stale counts; explicit success/fetch/refetch/placeholder guards and regression controls added. Corrected test waits for async observer notification. Eight suites 62/62 pass. First full-run acquisition refused insufficient physical headroom; no lease created or heavy build launched.
