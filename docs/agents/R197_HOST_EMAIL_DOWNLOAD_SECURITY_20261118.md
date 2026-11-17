# R197 — host email privilege boundary and digital download revocation race
**Date:** 2026-11-18 MYT  **Scope:** Spec 036 owner security annotations after A197. **State:** Source fix tested; release/live authenticated acceptance separate.

## Earlier source behavior confirmed
1. Host-composer server allowed "session-cancelled", "session-rescheduled", "venue-update", and "weather-alert" as request-controlled template names. Those names toggled an isCritical exception that bypassed the two-batches/24h cap and participant opt-outs, quiet hours and minimal mode. The React host composer offered those same bypass choices. By contrast, real event-triggered notifications already have separate server-only paths: `src/lib/email/session-auto-email.server.ts` and session edit/cancellation workflows. Picking a template must never create evidence that a verified event occurred.
2. A host-driven retry selected a stored original email using untrusted `ilike(recipient_email, input)`, could replay delivered/critical mail, skipped current membership/preference recheck, and did not preserve original QA-only status.
3. The download route authorizes before signing, but its post-signing update previously matched only `id + downloads_used`. If an entitlement became revoked between initial status read and signed-link creation, the final update could still succeed and return a link. This is a race, independent of the already-reduced 60-second TTL.

## R197 changes
- Pure `session-host-email-policy.ts` distinguishes six host-sendable operational templates from four server-only event-critical templates. Direct server function rejects event-critical names *before* DB or provider access. UI removes their chooser cards and explains verified session edits trigger automated notices.
- All manual requests remain subject to 2/day and user notification preferences. Quota counts `window_key='host'`, not automatically dispatched `auto-edit` critical notices. Existing automatic cancellation/time/venue communication remains intact.
- Host retry now rejects wildcard/cross-session batch keys, uses *exact normalized email equality*, disallows replaying system-critical templates and previously delivered/queued emails, permits only a failed enqueue or confirmed failed/dlq provider status, rechecks active membership and auth email, honors current quiet hours/opt-outs/minimal mode, and carries original QA-only status forward. Provider idempotency key is reused.
- Digital entitlement consumption now compares and swaps on `status='active'` as well as `id + downloads_used`, returning 410/recording revoked if an entitlement flips during object signing. A brand-new link is not returned on that race. Existing 60s limit unchanged, signed links delivered as attachments.
- Correct outdated route/backend text claiming 600s/ten minutes. Do not claim immediate revocation: issued private storage URLs may remain valid for up to 60s after revocation.

## Security review roles actively applied
PC skills from C:\Users\joo\.claude\skills: `agent-codebase-archaeologist` (old/new divergence), `agent-workflow-architect` (host-composer vs verified event route), `engineering-backend-architect` (authority/idempotency/TOCTOU), `engineering-code-reviewer` (access-control blockers), `engineering-frontend-developer` (UI matches server permission), `ai-regression-testing` and `e2e-testing` (negative runtime tests), `automation-audit-ops` (keep cron paths). These are local written skill playbooks used for implementation review, **not a claim that 1779 independently operating cloud agents ran**.

## Tests and acceptance
- Focused: 37/37 PASS across R197 host-email abuse, existing email QA and digital download browser route/library tests, including revoke-between-sign-and-consume race.
- Still need protected pre-push guard, merge, Lovable exact-source import, hosted deploy fingerprint, authorized QA with host/nonhost and recipient opt-out, and low-risk production audit/receipt verification.
- **Residual open risks:** true immediate digital revocation requires no reusable signed URL (authenticated streaming/proxy with entitlement check at each request); historical links remain valid until expiry. Host-email 2/day cap is preflight DB count, not a transactional quota lease across simultaneous requests; future durable atomic claim is needed. Provider delivery, bounce and recipient consent need live confirmation. These two annotations are NOT marked fully accepted merely from local unit tests.

Primary references: OWASP API4 resource consumption and rate limiting https://api-security.owasp.org/editions/2023/en/0xa4-unrestricted-resource-consumption/ ; Supabase pg_net and job monitoring https://supabase.com/kb/troubleshooting/pgcron-debugging-guide-n1KTaz .

Other owner groups (joins/payments, Golden XP, public reviews, store parity, browser mobile acceptance, GSC 404 URL-level recovery, AI Article Brain indexing, AEO/GEO, MCP OAuth) remain open in Spec036.
