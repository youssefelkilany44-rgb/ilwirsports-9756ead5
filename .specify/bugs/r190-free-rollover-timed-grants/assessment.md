# Spec036 R190 — Free recurrence and timed membership grants

## Root cause (verified 18 Nov 2026 MYT)
Sunday 15 Nov 13:45–16:00 MYT session ac41c1ef-5a9a-4524-9087-c55d52cefe61 is WEEKLY but has zero children. Host has no paid membership. The existing createSessionCore attempts seven future children in one transaction; the Free host max-two-upcoming database trigger rolls back the series. Existing discovery correctly shows only one current/next occurrence. Six recurring roots: five no children, paid RSX one with seven.

## Owner-confirmed design
For Free, schedule no child immediately. After last occurrence ends, cron creates exactly ONE next occurrence (daily/weekly/biweekly/monthly) as slots allow. Paid hosts retain existing 7 children at creation. Host may cancel; old Aug/Sep roots must not be silently reactivated. Monthly dates retain original anchor. Existing session QR reused; do not duplicate player payments or historical rosters. Future automated sessions must not farm +80 host XP.

Add admin gift periods (1–366 days, 1–12 months including quarters) and one-time 7/14/30-day trials. Grant no charge, no auto-renew; refuse while a HitPay subscription is still active or its recurring ID remains unresolved. Preserve HitPay settings mode for NEW payments and original payment_mode for renewals, refunds and webhooks.

## Source remediation and tests
- sessions.functions.ts; sessions.new.tsx; mcp/tools/host-create-session.ts.
- supabase migrations 20261118021500 and 20261118022000 for Free rollover, audits/XP, timed grants.
- membership-admin.functions.ts; admin.memberships.tsx; StaffUserChip.tsx.
- 036-r190... test, existing recurrence/legacy tests, 8GB TypeScript/main guard, hosted PR.

## Risk and evidence boundaries
No real-money QA charge, no historical session delete, no manual author changes. R189 title fix and auth revision guard must survive. Verified exact public deployment and cron evidence are required before acceptance. Existing session editing, external MCP runtime failures, GSC/AEO/GEO and other Spec036 annotations remain separate.
