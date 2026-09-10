---
name: ilwir-logic-audit-2026-07-04
description: "Deep line-by-line LOGIC audit of admin pages (2026-07-04) — math/meaning bugs, not wiring. Partial: many agents hit session limit. Confirmed findings + stale-dump caveat."
metadata:
  node_type: memory
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# Admin LOGIC audit (2026-07-04) — stricter than H10, checks whether numbers MEAN what labels claim

Triggered by the founder catching that `admin.analytics.tsx`'s onboarding funnel (a page H10 had marked "LIVE") has broken math: date filter only affects CSV exports not the on-screen funnel, and "sport picks" counts click-events not unique users. Lesson recorded: **"wired to a real table + gated" is NOT the same as "the computed numbers are correct."**

## CRITICAL CAVEAT — stale dump
This audit ran against the LOCAL dump `very last after bland`, which predates ALL the CHANGE 1-7 / 8-13 fixes that shipped in Lovable cloud afterward. Findings that re-describe already-fixed things (security-findings still on localStorage, webhook-logs "Realtime connected" badge) are STALE — those were fixed in cloud. The findings below are the ones NOT touched by any shipped fix, so they're almost certainly still real in cloud.

## ✅ FIXED 2026-07-05 (all 8 shipped, typecheck clean, verified against `new last for chatgpt` dump)
Findings 1-8 below all shipped in one pass: admin-grant/accept-invite now throw on insert error (+ UI already surfaces e.message); reputation-verify public branch now calls the REAL getPublicReputation; audit-log has server-side from/to + client from>to guard; auth-emails stat cards now apply all filters; email-domains badge replaced with truthful SendActivityBadge; authorization-outcomes category filter + pagination fixed; permissions-test only classifies real RLS errors as "blocked"; users-geo total now uses exact head:true count not capped array length. Bug #1 was re-verified STILL PRESENT in the new dump before fixing (grantAdminByEmail line ~2317 discarded insert result) — so the fix was genuinely needed, not already-done.

## Findings below were the source list (now fixed unless noted)
1. **CRITICAL — silent admin-grant failure**: `grantAdminByEmail` (admin.functions.ts ~2347-2352) and `acceptAdminInvite` (~2270-2274) discard the `user_roles` insert result entirely — on duplicate/FK/RLS/transient failure they still return `{ok:true}` and the UI toasts "Admin role granted" even though nothing was granted. Affects both /admin/roles and /admin/users (same re-exported fns). Revoke paths are correct (they check error). Fix: capture `{error}` and throw before returning ok.
2. **Reputation parity verifier is tautological**: `reputation-verify.functions.ts` (~110-115) calls `computeCanonicalReputation` with IDENTICAL args for both "self" and "public" — same pure fn, same inputs, can never diverge, so "Parity OK" is always true and the page can't catch real self/public drift. Fix: make the public branch call the actual public-path resolver (getPublicReputation's real gating), not the self compute twice.
3. **admin.audit-log.tsx date filter operates on truncated data**: server fn `listAdminAuditLog` accepts only {action, limit(≤500)} — no from/to. UI date pickers filter client-side on the latest-500-only rows, so older matching rows silently look like "no activity." Fix: add from/to to server fn schema + .gte/.lte server-side (mirror listAdminAuditMutations which does this correctly).
4. **admin.auth-emails.tsx stat cards ignore most filters**: `listAuthEmailSendLog`'s statsQ only applies since_hours+recipient; template/status/sender/subject dropdowns filter the table rows but NOT the stat cards above them → same page shows contradictory numbers. Fix: apply same predicates to statsQ as to q.
5. **admin.email-domains.tsx "verified" badge is fake-ish**: badge status = whether an unrelated email_send_log COUNT query succeeded, not actual DNS/SPF/DKIM domain verification. Fix: relabel honestly or wire to real domain-status source.
6. **admin.authorization-outcomes.tsx two bugs**: (a) Category filter applies only to notifications query, payment_audit_logs rows come back unfiltered into the same merged table; (b) merged-source pagination is wrong — both sources .range() independently then concat+sort without re-slicing, so a page can return up to 2×limit rows and page-2 skips/duplicates rows of the true merged timeline.
7. **admin.permissions-test.tsx minor**: `no_others_notifs` step classifies ANY error as "ok/blocked" — a network failure or renamed table reads as "RLS working." Fix: only classify as blocked on RLS/permission-denied error patterns.
8. **admin.users geo 50k cap**: getAdminUsersGeo caps profiles at .limit(50000); "Total users" silently under-counts past that. Low severity now, flag for growth.
9. **Cross-page confusion**: admin.audit.tsx vs admin.audit-log.tsx read the same admin_audit_log table with different implicit scoping (mutations vs login-attempts) with no on-screen label distinguishing them.
10. **admin.webhook-logs minor**: header shows "Realtime connecting…" forever while a 20s poll actually keeps data fresh (may already be addressed by cloud CHANGE 10 which removed the subscription — verify before fixing).
11. ✅ SHIPPED 2026-07-05: admin.analytics.tsx cohort date-windowing (funnel/stats/drop-off all recompute on date change; started-but-not-completed counts as dropped), unique-user counts everywhere (sportPickers Sets), AdminTabGuides on analytics/funnel/perf, per-user lookup now also shows client_errors + personal_motivation_errors inline. Bonus: trend charts, range-compare, per-step drop-off table, CSV cohort-metadata headers, user-debug quick filters.

## CONFIRMED CLEAN by this stricter audit
admin.ai-calls (all filters genuinely threaded server-side, count matches filter), admin.audit.tsx (all 5 filters real, count from same filtered query), admin.sandbox-checklist, admin.auth-email-diagnostics (single-window scoping consistent, dedup correct), admin.email-health (differing scopes disclosed honestly), admin.branding (no logic to get wrong), admin.roles/users route-level mutation wiring (invalidate-refetch, not optimistic-lying — the bug is one layer down, see #1), listAdminUsers (filters all server-side before count).

## NOT YET AUDITED at this stricter bar (agents hit session limit, resets ~2:50am MYT)
admin.index (Mission Control post-merge), perf, errors, personal-motivation-errors, debug, diagnostics, features, funnel, dm-security, venues+coverage+signals, installs — AND the whole money scope (payments, payments-health, orders, payouts, memberships, shipping, sponsors, store.analytics, store.audit) — AND leagues/organizers/competitions-queue/mvp/xp-audit/invite-tokens/invite-analytics/reports — AND notifications campaigns/monitoring/deep-link-tester/push-diagnostics/support/onboarding-diagnostics. Re-run these when session limit resets.

**How to apply:** bundle findings 1-10 into the next fix prompt (item 1 first — it's security-relevant). Cross-check any finding against the latest cloud state before including, since the audited dump is stale.
