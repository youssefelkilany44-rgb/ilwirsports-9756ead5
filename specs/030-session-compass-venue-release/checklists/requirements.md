# Requirements quality checklist — Spec 030

Reviewer-owned requirements-quality gate (not implementation status).

- [x] Every FR names a source (owner message #1–#6, error report, or an existing 028/029 row).
- [x] Every FR has a severity (P0/P1/P2) and maps to at least one task in `tasks.md`.
- [x] Every FR has an independent, named focused test.
- [x] Out of scope is explicit (iOS automatic sensor, prod DB writes, live payments, T014, legacy debt).
- [x] Success metrics are numeric (0 new errors, ≤1 Retry, ≤1 tap, 8 queries configured, 0 P0/P1).
- [x] Empty / loading / error / restricted / offline / success states are described per journey.
- [x] Security: no RLS widening, no new grant, authorization unchanged, visibility revalidated before cache serve.
- [x] Privacy: no raw coordinates in analytics, sensors on-device, no new telemetry, no credentials in files.
- [x] Money: payment/QR/capacity authority untouched; HitPay sandbox only; no card entry by agents.
- [x] i18n / RTL: existing copy reused; no invented locale strings; new strings use the existing `t()` path where available.
- [x] Accessibility: ≥44px targets, `aria-live` bearing, `role="img"`, `prefers-reduced-motion`.
- [x] 375px first: every UI task names its mobile behaviour.
- [x] SSR determinism: no `window`/`navigator` access during render; sensor access only in effects/handlers.
- [x] Migration policy: none planned; if needed, forward-only with 8s lock timeout and owner approval.
- [x] Deploy proof: GitHub SHA + Lovable `latest_commit_sha` + `deployment_id`; `/version.json` explicitly rejected.
- [x] Task contract completeness: Purpose / Surface / Keep / Wrong / UI spec / Test / Skill / Done-when.
- [x] Lane ownership is disjoint; shared route files use the coordinator token.
- [x] R0 audit rule: a box is ticked only with a commit SHA + green focused test.
