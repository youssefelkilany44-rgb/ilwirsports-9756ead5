# ILWIR SPORTS — requirements ledger update 2026-10-02 (live-verified facts)

Canonical ledger: [OWNER_REQUIREMENTS_LEDGER.md](OWNER_REQUIREMENTS_LEDGER.md) (S01–S32 remain BLOCKED until the Phase D run on the published build). This file adds facts verified against the live DB on 2026-10-02.

> Rows marked DONE above that lack live evidence (e.g. STR-02/07/08, MEM-02/03/05, PAY-02, TLG-02/03, CLB-02) are **source-tested + DB-applied, NOT yet live-journey proven**. Treat them as PARTIAL until the Phase D run on the published build.

| ID | Requirement | Status 2026-10-02 | Evidence |
|---|---|---|---|
| OPS-01 | DB healthy after outage | DONE | REST 200 in 0.4s; Lovable resized instance to 32GB (bot commit 48c6c9954); 23/60 connections |
| OPS-02 | Pages never hang on slow DB | PARTIAL (needs Publish) | withDeadline on 19 public loaders + 5s query aborts (ef4a041a6) |
| OPS-03 | Activity batched + old rows deleted | DONE | Client batching (da9c395c7); retention migration 20261002120000 applied; nightly pg_cron job; analytics 124k → 64k rows; last-hour writes 15 |
| SES-08 | Host payment QR not readable by anon/users; no direct participant insert | DONE (DB) | Migration 20260930103000 applied 2026-10-02 (fixed auth.sessions name clash); anon_qr=false, auth_qr=false, auth_insert=false; 38 sessions intact |
| STR-16 | Sticky Buy bar flush, no see-through gap (owner screenshot) | PARTIAL (needs Publish) | Rule applied app-wide (PDP, session info/chat, tournaments/new, shared bars) ef4a041a6 |
| STR-17 | Old bag items don't silently block checkout | PARTIAL (needs Publish) | Line-level 'Choose printing / Remove' + summary banner (ef4a041a6) |
| MEM-07 | Bought boost shows immediately | PARTIAL (needs Publish) | Success page invalidates + 5s poll until active (ef4a041a6) |
| ADM-04 | Owner account is staff | DONE | youssefelkilany44@gmail.com has role admin (live user_roles) |
| PAY-06 | HitPay LIVE switch | BLOCKED — owner | Set HITPAY_LIVE_API_KEY + HITPAY_LIVE_SALT, then HITPAY_MODE=live; webhook https://ilwirsports.app/api/public/webhooks/hitpay; resolver refuses partial creds |
| SEC-01 | Lovable security scan: 41 tables 'access rules let everyone through' | NOT DONE | Owner screenshot shows them IGNORED; needs per-table triage (many are intentional public reads e.g. reviews, follows) — do NOT unignore wholesale |
| SEC-02 | 104 known dependency issues | NOT DONE | Lovable dependency review pending |
