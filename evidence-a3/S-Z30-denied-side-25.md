# S-Z30 — the 25 unprobed denied-side rows: reached, classified, partly proven live

Date: 2026-09-05. Lane A3, branch `feat/a3-verify-2026-09-05` from `0df459f46`.

## Correction to the premise (verified before probing)

`requireAdminSession` (`src/lib/admin-guard.ts:20-34`) checks **session presence
only** — any authenticated member passes the shell guard. The denied-side.md
phrase "refusal inferred from the admin shell guard" is therefore wrong in the
interesting direction: for these 25 rows the shell refuses nobody with a
session. The real refusal must live in the data layer (RLS or a role check in
the server function). Rows below are re-classified by actual mechanism.

## Live results (member + admin test tokens, Auth API mint, read-only)

Probe: `hermes-verify-sz30-probe.py`. Statuses + `Content-Range` counts only —
no tokens, ids, emails, or row bodies printed anywhere.

- `admin_audit_log`: member 200, **0 rows** / admin 206, **2241 rows**.
  RLS refuses the member. **NEGATIVE CONTROL SATISFIED**: same table, same
  method, admin role flips 0 → 2241. A check that flips is a check. (No role was
  granted — the vault's dedicated admin test account provides the flip side, so
  zero live writes were needed.)
- `email_send_log`: member 0 rows / admin 218. Direct reads refused.
- `suppressed_emails`: member 0 / admin 3. Direct reads refused.
- `analytics_events`: member **769** / admin 1444. Member reads own-scoped rows
  by design — relevant rows (`import-verify`, `invite-analytics`, `perf`) are
  user-scoped RLS, not admin-only. Their UNVERIFIED status is correct; the
  mechanism is RLS scoping, not refusal.
- `user_roles`: member 1 (own) / admin 54. Same scoping pattern.

HTTP 200 with zero rows is the RLS refusal shape — the first probe run recorded
bare 200s and was re-run with counts before any verdict was written.

## FINDING: `getMailDomainStats` has no role check (member-readable admin stats)

`src/lib/email/dual-domain-health.functions.ts:36-91` — `requireSupabaseAuth`
only (any session passes), then `supabaseAdmin` (service role, bypasses RLS),
**no role check anywhere in the file**. It aggregates `email_send_log`
(status/template counts) and `suppressed_emails` count — the exact two tables
proven above to refuse the member directly (0 rows). The server function is the
only path around that refusal, and its door is open. Exposure is aggregate
counts, not row PII — severity is low, class is real.
Proposed fix (for A2, not applied by this lane): same `user_roles` admin check
as `listAdminAuditLog` (`src/lib/admin/login-audit.functions.ts:74-79`) or
`listSessionEditEvents` (`session-edit-events.functions.ts:93-99`).
Status: UNVERIFIED-live (no service-role key on this machine — fail closed, key
never requested; per-server-fn HTTP also needs client-manifest fn IDs).

## 25-row mechanism table

Role-checked server fn (live-plausible, code-verified): audit-log
(`listAdminAuditLog`), auth-email-diagnostics, email-health x2, onboarding-
diagnostics, reputation-verify, security-findings x2 (+access log), wishlist-
alerts-preview, xp-audit, session-edit-emails (regex-missed `.eq("role",
"admin")`, verified by eye).
Unguarded server fn: email-domains (`getMailDomainStats` — FINDING above).
Direct user-client reads (RLS decides; live-proven above): import-audit
(reference + user-scoped tables), import-verify / invite-analytics / perf
(`analytics_events`, member sees own 769).
No data surface: admin.audit (legacy redirect to audit-log), admin.notifications
(index redirect; children probed separately).
Public-by-necessity: forgot-password / reset-password (no session guard found;
password-reset cannot require admin — likely matrix category error, flagged not
fixed).
Component-mediated, depth-2 (UNVERIFIED-live): leagues, seo-hub-qa, seo-scan
(pure `seo-jsonld-fixes`, no reads), prayer-tz-debug (pure `prayer-next`),
operations-coverage (registry + session guard only), competitions
(MatchExceptionsCenter), seo-dispatch, session-edit-emails route shell,
security/reputation shells.

## What was NOT done

- Granting the member an admin role (live write) — replaced by the strictly
  stronger admin-account flip with zero writes. If the owner wants the literal
  grant-revert cycle, it is one `user_roles` insert/delete on the test member
  by the owner.
- Per-server-fn live execution — blocked on service-role key (absent by design,
  never requested) and fn-ID transport (no browser). Unblocks: run the S-Z18
  job's full suite in CI with the key, or hand the fn IDs from a client manifest.

```
DID: S-Z30 — 25 rows re-classified by mechanism; live member/admin probes; flip control passed; 1 unguarded-fn finding.
EVIDENCE: probe counts (audit_log 0/2241, send_log 0/218, suppressed 0/3, analytics 769/1444, roles 1/54); guard read (session-only); getMailDomainStats:36-91 codeline (auth-only + serviceRole, no role token); session-edit-events:93-99 role check by eye.
FAILED: none.
BLOCKED: per-server-fn live execution (no service key locally — fail closed; no browser for fn IDs).
NOT DONE: depth-2 component rows live; getMailDomainStats live confirmation; forgot/reset-password matrix category fix (A2/owner decision).
NEXT: T011 paid-order null/zero totals; T031-T033 runbook; spec 007.
SKILLS TABLE: | Skill | Invoked how | What it changed |
| fable-verification | skill_view loaded; read admin-guard.ts instead of trusting denied-side.md | overturned the shell-guard premise before probing |
| testing-reality-checker | skill_view loaded; rejected bare HTTP 200 as refusal evidence | forced the count-disambiguated re-probe |
| testing-evidence-collector | skill_view loaded; demanded the flip control | admin-account 0-to-2241 comparison, zero writes |
self-score 9/10 (top of the honest range; live fn execution still missing)
```
