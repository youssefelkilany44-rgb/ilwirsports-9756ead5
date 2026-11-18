# Spec036 R205 — Auth confirmation race at protected session gates
18 November 2026 MYT · P0 follow-up to R202/R203/R204.

## Production read-only evidence
- GitHub main and Lovable source at 667739fab91b8205c10c6d27a8e094a312fc3860 before R205.
- Prior R202 incident: Android OAuth callback no session after redirect. At audit, last-24h events: auth.gate.result confirmed 19/unconfirmed 1; join.deeplink_load ready 14/timeout 1; join_attempt 18, join_success 8, join_failed 10 (PHONE_REQUIRED 6, CATEGORY_RESTRICTED 4); events are NOT unique customers and are NOT payment receipts.
- Two client_error_occurrences since morning for "no session after OAuth redirect". Public RSX join URL HTTP 200; /version.json still reports build unknown.
- ILWIR MCP echo, admin errors and article agent status tools all failed internally; independent Lovable SQL read-only worked. Do not conflate MCP auth with player auth.

## Root cause and minimum scoped change
- src/lib/auth-boot.ts has a 900 ms boot watchdog which intentionally produces ready=true with authConfirmed=false to avoid indefinite UI spinners.
- src/lib/require-auth-client.ts immediately treated that UNKNOWN state as anonymous and threw /login redirect. Existing cold-start test only waited 25 ms and missed the 900 ms boundary.
- R205 waits for an authConfirmed event for at most 3500 ms beyond the initial boot before making a protected-route decision. Confirmed anonymous still redirects promptly. Late SIGNED_IN navigates without losing invite. If auth never confirms, /login?oauth_error=timeout preserves opts.from redirect and presents explicit recovery.
- No private data, RLS, payment or participant authority bypassed. No migrations, dependencies or externally generated files changed.

## Test/acceptance status
- Baseline focused: 8/8 PASS (R202 integrity and cold-start).
- R205 focused: 10/10 PASS (includes delayed SIGNED_IN after watchdog and bounded timeout with preserved invite).
- TypeScript and mandatory pre-push guard: pending until independently checked.
- Live Phase D on actual Android Chrome / WhatsApp in-app / PKCE callback, authorized new account with phone/gender gates, existing member, free/paid QR/pay-at-venue, waitlist, refresh and duplicate taps: OPEN.
- Real bookings/payments/XP must remain untouched in QA. No real customer data was changed during diagnosis.
- Exact deployed source identity: OPEN because /version.json is unknown; HTTP200 alone is not SHA proof.
- Other Spec036 annotations and SEO/GSC/AdSense acceptance remain independently OPEN; do not mark them complete because of R205.

## Next
1. Run TypeScript, review diff, focused session contract as applicable; required pre-push-main-guard must print PRE-PUSH GUARD: OK.
2. Commit and push this isolated feature branch (non-force), open PR; review against latest main and Lovable bot commits. Do not push main without guard/approval and merge verification.
3. After exact source import, publish using Lovable deployment tool (no Lovable AI chat), verify live build fingerprint and do authorized mobile end-to-end tests.
4. Append all findings to canonical Spec036 acceptance matrix and task ledger. Only tick what has evidence.
