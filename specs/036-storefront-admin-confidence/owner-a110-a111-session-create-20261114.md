# Spec036 — Owner comments A110 and A111, 14 November 2026 (session creation recovery)

These are **two new screenshot comments on one underlying incident**, following the prior A01–A109 immutable owner registry. They belong to existing **G1 — Sessions/Host Wizard**, not two independent implementation workstreams. The user's accompanying Firebase/FCM request belongs to existing notification push workstream (G2/G8), NOT a third screenshot annotation. This is not a re-numbering of A102–A109.

## A110 — /sessions/new completion scene, screenshot 1

Owner exact comment: "What is that? What is happening? Why this issue? Why it's showing, Why you couldn't confirm your session, bro? Bro, come on. Please, fix the issue. Should be automatically. See how. Okay. See the animation is there, feels broken also. But make sure everything looks perfect also, okay?"

Visible page state: NOT CONFIRMED / Locking in Run It Back 5s / "We lost the connection before the server answered." This proves the client did not obtain a verified creation response; it does not prove server commit, network or validation cause.

Acceptance:
- distinguish definite pre-write refusal from uncertain transport/commit, no duplicate POST;
- recover only a server-verified newly-created **same authenticated host, exact title, exact scheduled start and recent attempt**, using a **read-only check**;
- avoid indefinite celebratory animations for an unknown outcome; retain draft, visible functional recovery;
- collect privacy-safe failure reason diagnostics without leaking title, payment QR, identity or customer facts;
- verify live host with legitimate creation, no synthetic live payment/receipt.

## A111 — /sessions/new recovery notice, screenshot 2

Owner exact comment: "See. See you. What is this, bro?"

Visible page state: "We couldn't confirm your session. The connection dropped before we got an answer. Your session may already exist, so we won't create it again automatically. Your draft is saved." Button "Check my sessions".

Acceptance:
- "Check my sessions" must actually land on `/sessions?tab=mine` (existing code went only to /sessions / Nearby, misleading);
- auto reconcile a lost response when safe, never invent success/absence or create again;
- restore draft and clear it only after a verified server UUID; show clear unconfirmed-not-failed language.

## Live triage 14 Nov MYT

- The production `sessions` table contained 69 total rows, **zero created during the past 24h** at ~23:23 MYT. No current "Run It Back 5s" commit found; historic title matches are May/July 2026 only. Do not conflate historic sessions with new attempt.
- Staff connected error overview has no identifiable `/sessions/new` occurrence. Existing `reportClientError` intentionally skips certain overloaded-backend messages; previous create catch swallowed unrecognized error into unconfirmed without a diagnostic. Current root cause of THIS individual request remains unverified: don't claim a known network outage or mass inability to create for everyone.
- Live secure RPC `create_session_with_host_participant` has authenticated EXECUTE and matches arguments; it atomically creates session+host participant. The new reconciliation uses only authenticated RLS-scoped SELECT and never calls the RPC again.
- Explicit modern Supabase retry docs do NOT automatically retry POST/RPC; safe recovery is not POST retry.
- Current code already had a delayed 8s notice and original-draft retention; R88 corrects missing read-only confirmation and incorrect Nearby destination, rather than duplicating pre-existing protections.
- Firebase/FCM already present `public/firebase-messaging-sw.js`, `src/lib/fcm.ts`, `src/lib/fcm.server.ts`, `src/lib/push-test.functions.ts`; connected staff SW health 48h = 0 reported errors, not proof of actual lock-screen delivered push. Require Android/iOS genuine-device receipt and notification permission/provider configuration; no firebase setup invented.

## R88 Phase A–D
- [x] A: Original screenshot and server/RPC/client recovery reviewed, live DB count, error source/FCM staff tool, official TanStack/Supabase/FCM docs.
- [x] B: read-only current-host exact-match commit check, auto-reconcile after uncertain create response, privacy-safe error class telemetry, known split pre-write refusal handling, direct My Sessions link, calm unknown animation.
- [ ] C: 027 recovery tests + protected TypeScript/prepush, reviewed PR, exact Lovable synced SHA/deploy both domains.
- [ ] D: Authenticated real wizard mobile 320/375/491 no horizontal overflow, verified rollback/error recovery, actual legitimate host create and notification proof. No fake payment, duplicate creation, unattended retry or customer mutation.
- [ ] Root cause: exact HTTP/error code for observed owner failed attempt remains unavailable in saved client error logs. New diagnostics should make next failure observable; cannot declare creation service fully fixed from a simulated lost-response unit test.
