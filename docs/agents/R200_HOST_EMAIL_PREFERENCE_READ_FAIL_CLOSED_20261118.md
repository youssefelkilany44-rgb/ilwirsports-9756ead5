# Spec036 R200 — Host email recipient preference reads must fail closed
18 November 2026 MYT

## Read-only production evidence and actual defect
After R199 atomic host email quota was verified live (GitHub main 8ee6786795aec545c5fcb7f685920ccfe765e829, Lovable deployment 1c1a37a9-0ab7-41a8-bff3-985c75746548 on both domains), read-only aggregate SQL showed 139 active joined/attended participant rows and **4** without matching profiles_private rows. Private-profile flags are NOT NULL in production (notif_minimal_mode defaults false, notif_sessions / notif_session_emails default true), and quiet-hour times may be NULL.

Source src/lib/email/session-email.functions.ts previously destructured only data from the profiles_private query, used (profs ?? []) on errors, and for each missing profile used prefByUser.get(uid) ?? {}. Because it only checked flags against true/false and null quiet hours, missing or unreadable recipient preferences could silently be treated as permission to send host emails. The provider and R199 reservation logic were otherwise working correctly.

## R200 least-privilege patch
- On the recipient bulk preference query, check both error and Array.isArray(data). A failed or unreadable query returns recipient_preferences_unavailable *before* an R199 quota slot reservation and *before* email-provider side effects.
- If zero valid private profile rows are returned, reject no_eligible_recipients before the quota reservation. Do not consume a host's limited 24h slot for a recipient list with no readable preferences.
- If a particular active recipient lacks a private profile row or required boolean fields, skip **only that recipient** with a persisted session_email_dispatches receipt reason preferences_unavailable. This allows valid recipients from the same batch to be delivered, rather than making sessions with one missing-profile player impossible to contact.
- Existing opt-out, disabled session notifications, minimal mode, quiet-hour gate, QA-only inbox, R197 critical-template server authority, and R199 atomic quota/retry identities are unchanged.
- No new SQL migration required. Do not bulk-create private profile records to make tests pass; missing account rows need their own authorized profile repair.

## Tests and release gates
Extended src/test/036-r199-host-email-reservation-flow.test.ts mocks both query failure and missing recipient profiles, validates zero reservations and zero provider calls for fail-closed errors, individual missing-profile skip receipts with another eligible player sent, invalid consent flags, opt-out, minimal mode and quiet-hours. Existing R199 PGlite and R197 host-abuse tests pass. Focused tests: 24/24 passing with no real email.

Pending: full protected 8GB TypeScript and prepush guard, PR review/merge, exact Lovable source import and dual-domain x-deployment-id proof. True signed-in consented QA recipient/host concurrent delivery tests remain independent; no production real users emailed. R197 previous minted link revoke, R198 role/Gold/XP, Article Brain/GSC, indexing and broader Spec036 remain open.
